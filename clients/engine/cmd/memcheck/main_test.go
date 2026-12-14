package main

import (
	"encoding/base64"
	"encoding/json"
	"runtime"
	"runtime/debug"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/internal/vless"
	"dev.shuriko.vpn/engine/internal/wireguard"
	"dev.shuriko.vpn/engine/pkg/api"
)

func TestRandomKeyHelpers(t *testing.T) {
	b64 := randomB64(32)
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		t.Fatalf("randomB64 decode failed: %v", err)
	}
	if len(raw) != 32 {
		t.Fatalf("randomB64 length = %d, want 32", len(raw))
	}

	b64url := randomB64URL(32)
	rawURL, err := base64.RawURLEncoding.DecodeString(b64url)
	if err != nil {
		t.Fatalf("randomB64URL decode failed: %v", err)
	}
	if len(rawURL) != 32 {
		t.Fatalf("randomB64URL length = %d, want 32", len(rawURL))
	}

	if randomB64(32) == randomB64(32) {
		t.Fatal("expected randomB64 to produce distinct outputs")
	}
}

func TestReadLinuxProcStatus(t *testing.T) {
	vmHWM, vmRSS, rssAnon := readLinuxProcStatus()
	if runtime.GOOS == "linux" {
		if vmHWM == "" || vmRSS == "" || rssAnon == "" || vmRSS == "n/a" {
			t.Fatalf("expected Linux /proc/self/status fields, got vmHWM=%q vmRSS=%q rssAnon=%q", vmHWM, vmRSS, rssAnon)
		}
	} else {
		if vmHWM != "n/a" || vmRSS != "n/a" || rssAnon != "n/a" {
			t.Fatalf("expected n/a on non-Linux, got %q %q %q", vmHWM, vmRSS, rssAnon)
		}
	}
}

func TestMemcheck20SwitchNoGoroutineLeak(t *testing.T) {
	prevGC := debug.SetGCPercent(100)
	prevLimit := debug.SetMemoryLimit(-1)
	defer func() {
		debug.SetGCPercent(prevGC)
		debug.SetMemoryLimit(prevLimit)
	}()

	api.ApplyMobileMemoryBudget()

	factories := map[api.Protocol]api.RunnerFactory{
		api.ProtocolWireGuard: func(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
			return wireguard.NewRunnerWithDevice(cfg, tun.NewMemoryPipeDevice(cfg.MTU), protector), nil
		},
		api.ProtocolVLESS: func(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
			return vless.NewRunnerWithDevice(cfg, tun.NewMemoryPipeDevice(cfg.MTU), protector), nil
		},
	}

	ctrl := api.NewEngineController(factories)
	wgCfg := testutil.SampleConfigs.ValidWireGuardJSON(-1)
	vlessCfg := testutil.SampleConfigs.ValidVLESSJSON(-1)

	if err := ctrl.Start(wgCfg, nil); err != nil {
		t.Fatalf("initial Start: %v", err)
	}

	baselineGoroutines := runtime.NumGoroutine()
	const totalSwitches = 20

	for i := 1; i <= totalSwitches; i++ {
		nextCfg := vlessCfg
		if i%2 == 0 {
			nextCfg = wgCfg
		}
		if err := ctrl.Switch(nextCfg); err != nil {
			t.Fatalf("Switch %d: %v", i, err)
		}
	}

	if err := ctrl.Stop(); err != nil {
		t.Fatalf("Stop: %v", err)
	}

	runtime.GC()
	debug.FreeOSMemory()
	time.Sleep(100 * time.Millisecond)

	var snap api.StatsSnapshot
	if err := json.Unmarshal([]byte(ctrl.GetStatsJSON()), &snap); err != nil {
		t.Fatalf("GetStatsJSON: %v", err)
	}
	if snap.Running || snap.Switches != totalSwitches {
		t.Fatalf("unexpected stats after 20 switches + stop: %+v", snap)
	}

	finalGoroutines := runtime.NumGoroutine()
	if finalGoroutines > baselineGoroutines+12 {
		t.Fatalf("suspected goroutine leak: final=%d baseline=%d", finalGoroutines, baselineGoroutines)
	}
}
