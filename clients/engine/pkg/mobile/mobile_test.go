package mobile

import (
	"encoding/json"
	"runtime/debug"
	"testing"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/pkg/api"
)

func TestMobileInitAppliedMemoryBudget(t *testing.T) {
	gotGC := debug.SetGCPercent(api.MobileGCPercent)
	defer debug.SetGCPercent(gotGC)
	if gotGC != api.MobileGCPercent {
		t.Fatalf("init() GOGC = %d, want %d", gotGC, api.MobileGCPercent)
	}

	gotLimit := debug.SetMemoryLimit(api.MobileMemoryLimitBytes)
	defer debug.SetMemoryLimit(gotLimit)
	if gotLimit != api.MobileMemoryLimitBytes {
		t.Fatalf("init() MemoryLimit = %d, want %d", gotLimit, api.MobileMemoryLimitBytes)
	}
}

func TestMobileProductionControllerRejectsInvalidConfigs(t *testing.T) {
	if err := Start("", nil); err == nil {
		t.Fatal("expected empty config error")
	}
	if err := Start(`{"protocol":"unknown"}`, nil); err == nil {
		t.Fatal("expected unsupported protocol error")
	}
	if err := Switch(`{"protocol":"wireguard"}`); err == nil {
		t.Fatal("expected missing wireguard config error")
	}
	if err := Stop(); err != nil {
		t.Fatalf("Stop when idle: %v", err)
	}
	var snap api.StatsSnapshot
	if err := json.Unmarshal([]byte(GetStatsJSON()), &snap); err != nil {
		t.Fatalf("GetStatsJSON invalid JSON: %v", err)
	}
	if snap.Running {
		t.Fatal("expected running=false when idle")
	}
}

func TestMobileStartSwitchStopStatsLifecycle(t *testing.T) {
	orig := controller
	defer func() { controller = orig }()

	rf := &testutil.RecordingFactories{
		OnBuild: func(cfg *api.StartConfig, r *testutil.FakeRunner) error {
			if cfg.Protocol == api.ProtocolHysteria2 {
				r.Rx, r.Tx = 555, 777
			}
			return nil
		},
	}
	controller = api.NewEngineController(rf.Map())

	protector := &testutil.FakeProtector{}
	if err := Start(testutil.SampleConfigs.ValidWireGuardJSON(12), protector); err != nil {
		t.Fatalf("Start: %v", err)
	}
	if err := Switch(testutil.SampleConfigs.ValidHysteria2JSON(-1)); err != nil {
		t.Fatalf("Switch: %v", err)
	}

	created := rf.Snapshot()
	if len(created) != 2 {
		t.Fatalf("expected 2 runners created, got %d", len(created))
	}
	if !created[0].Closed.Load() {
		t.Fatal("expected first runner closed after Switch")
	}
	if created[1].Cfg.TunFD != 12 {
		t.Fatalf("expected Switch to preserve tun_fd=12, got %d", created[1].Cfg.TunFD)
	}
	if created[1].Protector == nil {
		t.Fatal("expected protector to be forwarded through mobile.Start -> Switch")
	}
	if !created[1].Protector.Protect(9) || protector.Calls() != 1 {
		t.Fatal("expected mobile.SocketProtector wrapper to forward Protect calls")
	}

	var snap api.StatsSnapshot
	if err := json.Unmarshal([]byte(GetStatsJSON()), &snap); err != nil {
		t.Fatalf("GetStatsJSON: %v", err)
	}
	if !snap.Running || snap.Protocol != api.ProtocolHysteria2 || snap.RxBytes != 555 || snap.TxBytes != 777 || snap.Switches != 1 {
		t.Fatalf("unexpected stats snapshot: %+v", snap)
	}

	if err := Stop(); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	if !created[1].Closed.Load() {
		t.Fatal("expected active runner closed on Stop")
	}
}

func TestMobileStartWithNilProtectorDoesNotWrapTypedNil(t *testing.T) {
	orig := controller
	defer func() { controller = orig }()

	rf := &testutil.RecordingFactories{}
	controller = api.NewEngineController(rf.Map())

	if err := Start(testutil.SampleConfigs.ValidVLESSJSON(5), nil); err != nil {
		t.Fatalf("Start: %v", err)
	}
	defer func() { _ = Stop() }()

	created := rf.Snapshot()
	if len(created) != 1 {
		t.Fatalf("expected 1 runner, got %d", len(created))
	}
	if created[0].Protector != nil {
		t.Fatalf("expected nil api.SocketProtector when mobile.Start receives nil, got %#v", created[0].Protector)
	}
}
