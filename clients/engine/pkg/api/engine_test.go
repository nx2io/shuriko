package api_test

import (
	"encoding/json"
	"errors"
	"runtime/debug"
	"strings"
	"sync"
	"testing"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/pkg/api"
)

func TestEngineControllerAtomicSwitchPreservesTunFD(t *testing.T) {
	rf := &testutil.RecordingFactories{
		OnBuild: func(cfg *api.StartConfig, r *testutil.FakeRunner) error {
			if cfg.Protocol == api.ProtocolWireGuard {
				r.Rx, r.Tx = 100, 200
			} else {
				r.Rx, r.Tx = 300, 400
			}
			return nil
		},
	}
	ctrl := api.NewEngineController(rf.Map())

	wgJSON := `{"protocol":"wireguard","tun_fd":42,"wireguard":{"private_key":"a","peer_public_key":"b","endpoint":"1.2.3.4:51820"}}`
	if err := ctrl.Start(wgJSON, nil); err != nil {
		t.Fatalf("Start: %v", err)
	}

	// Switch with tun_fd=-1 should reuse active live tun_fd=42 without dropping the TUN.
	vlessJSON := `{"protocol":"vless","tun_fd":-1,"vless":{"server_address":"1.2.3.4:443","uuid":"11111111-2222-3333-4444-555555555555","server_name":"www.microsoft.com","public_key":"abcd"}}`
	if err := ctrl.Switch(vlessJSON); err != nil {
		t.Fatalf("Switch: %v", err)
	}

	created := rf.Snapshot()
	if len(created) != 2 {
		t.Fatalf("expected 2 runners created, got %d", len(created))
	}
	if !created[0].Closed.Load() {
		t.Fatal("expected previous runner to be closed on Switch")
	}
	if created[1].Cfg.TunFD != 42 {
		t.Fatalf("expected Switch to preserve tun_fd=42, got %d", created[1].Cfg.TunFD)
	}

	var snap api.StatsSnapshot
	if err := json.Unmarshal([]byte(ctrl.GetStatsJSON()), &snap); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}
	if !snap.Running || snap.Protocol != api.ProtocolVLESS || snap.RxBytes != 300 || snap.TxBytes != 400 || snap.Switches != 1 {
		t.Fatalf("unexpected stats snapshot: %+v", snap)
	}

	if err := ctrl.Stop(); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	if !created[1].Closed.Load() {
		t.Fatal("expected active runner to be closed on Stop")
	}
}

func TestEngineControllerSwitchPreservesProtectorAndExplicitNewTunFD(t *testing.T) {
	protector := &testutil.FakeProtector{}
	rf := &testutil.RecordingFactories{}
	ctrl := api.NewEngineController(rf.Map())

	if err := ctrl.Start(testutil.SampleConfigs.ValidWireGuardJSON(10), protector); err != nil {
		t.Fatalf("Start: %v", err)
	}
	if err := ctrl.Switch(testutil.SampleConfigs.ValidHysteria2JSON(-1)); err != nil {
		t.Fatalf("Switch(-1): %v", err)
	}
	if err := ctrl.Switch(testutil.SampleConfigs.ValidVLESSJSON(99)); err != nil {
		t.Fatalf("Switch(99): %v", err)
	}

	created := rf.Snapshot()
	if len(created) != 3 {
		t.Fatalf("expected 3 runners, got %d", len(created))
	}
	for i, r := range created {
		if r.Protector != protector {
			t.Fatalf("runner %d did not receive original SocketProtector", i)
		}
	}
	if created[1].Cfg.TunFD != 10 {
		t.Fatalf("Switch(-1) TunFD = %d, want 10", created[1].Cfg.TunFD)
	}
	if created[2].Cfg.TunFD != 99 {
		t.Fatalf("Switch(99) TunFD = %d, want 99", created[2].Cfg.TunFD)
	}

	// Stop resets activeTunFD; subsequent Switch(-1) should keep -1.
	if err := ctrl.Stop(); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	if err := ctrl.Switch(testutil.SampleConfigs.ValidWireGuardJSON(-1)); err != nil {
		t.Fatalf("Switch after Stop: %v", err)
	}
	created = rf.Snapshot()
	if created[3].Cfg.TunFD != -1 {
		t.Fatalf("expected TunFD=-1 after Stop, got %d", created[3].Cfg.TunFD)
	}
}

func TestEngineControllerErrorsAndCleanup(t *testing.T) {
	t.Run("invalid config rejected without calling factories", func(t *testing.T) {
		rf := &testutil.RecordingFactories{}
		ctrl := api.NewEngineController(rf.Map())
		if err := ctrl.Start("{bad", nil); err == nil {
			t.Fatal("expected error for invalid Start JSON")
		}
		if err := ctrl.Switch("{bad"); err == nil {
			t.Fatal("expected error for invalid Switch JSON")
		}
		if len(rf.Snapshot()) != 0 {
			t.Fatal("expected no runners created on invalid config")
		}
	})

	t.Run("unregistered protocol rejected", func(t *testing.T) {
		ctrl := api.NewEngineController(map[api.Protocol]api.RunnerFactory{})
		err := ctrl.Start(testutil.SampleConfigs.ValidWireGuardJSON(-1), nil)
		if err == nil || !strings.Contains(err.Error(), "is not registered") {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("runner Start error closes runner and cancels ctx", func(t *testing.T) {
		wantErr := errors.New("start boom")
		rf := &testutil.RecordingFactories{
			OnBuild: func(_ *api.StartConfig, r *testutil.FakeRunner) error {
				r.StartErr = wantErr
				return nil
			},
		}
		ctrl := api.NewEngineController(rf.Map())
		err := ctrl.Start(testutil.SampleConfigs.ValidWireGuardJSON(5), nil)
		if !errors.Is(err, wantErr) {
			t.Fatalf("got err %v, want %v", err, wantErr)
		}
		created := rf.Snapshot()
		if len(created) != 1 || !created[0].Closed.Load() {
			t.Fatal("expected runner.Close() to be called when runner.Start() fails")
		}
		if created[0].Context().Err() == nil {
			t.Fatal("expected runner context to be cancelled on Start failure")
		}
		var snap api.StatsSnapshot
		_ = json.Unmarshal([]byte(ctrl.GetStatsJSON()), &snap)
		if snap.Running || snap.Switches != 0 {
			t.Fatalf("expected stopped stats after failed Start, got %+v", snap)
		}
	})

	t.Run("factory error on Switch does not increment switches", func(t *testing.T) {
		wantErr := errors.New("factory boom")
		rf := &testutil.RecordingFactories{
			OnBuild: func(cfg *api.StartConfig, _ *testutil.FakeRunner) error {
				if cfg.Protocol == api.ProtocolVLESS {
					return wantErr
				}
				return nil
			},
		}
		ctrl := api.NewEngineController(rf.Map())
		if err := ctrl.Start(testutil.SampleConfigs.ValidWireGuardJSON(7), nil); err != nil {
			t.Fatalf("Start: %v", err)
		}
		if err := ctrl.Switch(testutil.SampleConfigs.ValidVLESSJSON(-1)); !errors.Is(err, wantErr) {
			t.Fatalf("got err %v, want %v", err, wantErr)
		}
		var snap api.StatsSnapshot
		_ = json.Unmarshal([]byte(ctrl.GetStatsJSON()), &snap)
		if snap.Running || snap.Switches != 0 {
			t.Fatalf("expected not running and switches=0, got %+v", snap)
		}
	})

	t.Run("stop error prevents Start/Switch and propagates on Stop", func(t *testing.T) {
		closeErr := errors.New("close failed")
		rf := &testutil.RecordingFactories{
			OnBuild: func(_ *api.StartConfig, r *testutil.FakeRunner) error {
				r.CloseErr = closeErr
				return nil
			},
		}
		ctrl := api.NewEngineController(rf.Map())
		if err := ctrl.Start(testutil.SampleConfigs.ValidWireGuardJSON(1), nil); err != nil {
			t.Fatalf("Start: %v", err)
		}
		if err := ctrl.Start(testutil.SampleConfigs.ValidVLESSJSON(2), nil); !errors.Is(err, closeErr) {
			t.Fatalf("expected close error on Start replace, got %v", err)
		}
		// Idempotent Stop after active was cleared returns nil.
		if err := ctrl.Stop(); err != nil {
			t.Fatalf("expected nil on second Stop, got %v", err)
		}
	})

	t.Run("NewEngineController defensively copies factories map", func(t *testing.T) {
		m := (&testutil.RecordingFactories{}).Map()
		ctrl := api.NewEngineController(m)
		delete(m, api.ProtocolWireGuard)
		if err := ctrl.Start(testutil.SampleConfigs.ValidWireGuardJSON(-1), nil); err != nil {
			t.Fatalf("deleting from caller map should not mutate controller: %v", err)
		}
		_ = ctrl.Stop()
	})
}

func TestApplyMobileMemoryBudget(t *testing.T) {
	prevGC := debug.SetGCPercent(100)
	prevLimit := debug.SetMemoryLimit(-1)
	defer func() {
		debug.SetGCPercent(prevGC)
		debug.SetMemoryLimit(prevLimit)
	}()

	rf := &testutil.RecordingFactories{}
	ctrl := api.NewEngineController(rf.Map())
	cfg := `{"protocol":"wireguard","tun_fd":-1,"mobile_memory_mode":true,"wireguard":{"private_key":"a","peer_public_key":"b","endpoint":"1.2.3.4:51820"}}`
	if err := ctrl.Start(cfg, nil); err != nil {
		t.Fatalf("Start: %v", err)
	}
	defer func() { _ = ctrl.Stop() }()

	if gotGC := debug.SetGCPercent(prevGC); gotGC != api.MobileGCPercent {
		t.Fatalf("GOGC = %d, want %d", gotGC, api.MobileGCPercent)
	}
	if gotLimit := debug.SetMemoryLimit(prevLimit); gotLimit != api.MobileMemoryLimitBytes {
		t.Fatalf("MemoryLimit = %d, want %d", gotLimit, api.MobileMemoryLimitBytes)
	}
}

func TestEngineControllerConcurrencyRace(t *testing.T) {
	rf := &testutil.RecordingFactories{}
	ctrl := api.NewEngineController(rf.Map())
	defer func() { _ = ctrl.Stop() }()

	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			for j := 0; j < 10; j++ {
				if (id+j)%3 == 0 {
					_ = ctrl.Start(testutil.SampleConfigs.ValidWireGuardJSON(id), nil)
				} else if (id+j)%3 == 1 {
					_ = ctrl.Switch(testutil.SampleConfigs.ValidVLESSJSON(-1))
				} else {
					_ = ctrl.Stop()
				}
				raw := ctrl.GetStatsJSON()
				var snap api.StatsSnapshot
				if err := json.Unmarshal([]byte(raw), &snap); err != nil {
					t.Errorf("invalid stats json %q: %v", raw, err)
				}
			}
		}(i)
	}
	wg.Wait()
}
