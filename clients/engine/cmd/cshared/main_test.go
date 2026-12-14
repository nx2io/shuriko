package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/pkg/api"
)

func TestCSharedControllerDefaultWiringAndValidation(t *testing.T) {
	if controller == nil {
		t.Fatal("expected package-level cshared controller to be initialized")
	}

	// Verify all supported protocols are registered (invalid config fails at validation,
	// not "protocol is not registered") and invalid payloads are rejected cleanly.
	if err := controller.Start("", nil); err == nil {
		t.Fatal("expected error for empty config")
	}
	if err := controller.Start(`{"protocol":"unknown"}`, nil); err == nil || !strings.Contains(err.Error(), "unsupported protocol") {
		t.Fatalf("unexpected error for unknown protocol: %v", err)
	}
	if err := controller.Switch(`{"protocol":"vless"}`); err == nil {
		t.Fatal("expected error for incomplete vless config")
	}
	if err := controller.Stop(); err != nil {
		t.Fatalf("Stop when idle: %v", err)
	}

	var snap api.StatsSnapshot
	if err := json.Unmarshal([]byte(controller.GetStatsJSON()), &snap); err != nil {
		t.Fatalf("GetStatsJSON invalid JSON: %v", err)
	}
	if snap.Running || snap.Switches != 0 {
		t.Fatalf("expected idle stats snapshot, got %+v", snap)
	}
}

func TestCSharedControllerLifecycleWithFakeRunners(t *testing.T) {
	orig := controller
	defer func() { controller = orig }()

	rf := &testutil.RecordingFactories{
		OnBuild: func(cfg *api.StartConfig, r *testutil.FakeRunner) error {
			r.Rx, r.Tx = 1024, 2048
			return nil
		},
	}
	controller = api.NewEngineController(rf.Map())

	if err := controller.Start(testutil.SampleConfigs.ValidWireGuardJSON(7), nil); err != nil {
		t.Fatalf("Start: %v", err)
	}
	if err := controller.Switch(testutil.SampleConfigs.ValidVLESSJSON(-1)); err != nil {
		t.Fatalf("Switch to VLESS: %v", err)
	}
	if err := controller.Switch(testutil.SampleConfigs.ValidHysteria2JSON(-1)); err != nil {
		t.Fatalf("Switch to Hysteria2: %v", err)
	}

	created := rf.Snapshot()
	if len(created) != 3 {
		t.Fatalf("expected 3 runners created, got %d", len(created))
	}
	if !created[0].Closed.Load() || !created[1].Closed.Load() {
		t.Fatal("expected prior runners to be closed on Switch")
	}
	if created[2].Cfg.TunFD != 7 {
		t.Fatalf("expected TunFD=7 preserved across switches, got %d", created[2].Cfg.TunFD)
	}

	var snap api.StatsSnapshot
	if err := json.Unmarshal([]byte(controller.GetStatsJSON()), &snap); err != nil {
		t.Fatalf("GetStatsJSON: %v", err)
	}
	if !snap.Running || snap.Protocol != api.ProtocolHysteria2 || snap.RxBytes != 1024 || snap.TxBytes != 2048 || snap.Switches != 2 {
		t.Fatalf("unexpected stats snapshot: %+v", snap)
	}

	if err := controller.Stop(); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	if !created[2].Closed.Load() {
		t.Fatal("expected active runner closed on Stop")
	}
}

func TestCSharedExportsAndNullGuardsPresent(t *testing.T) {
	src, err := os.ReadFile("main.go")
	if err != nil {
		t.Fatalf("read main.go: %v", err)
	}
	text := string(src)
	for _, sym := range []string{
		"//export ShurikoEngineStart",
		"//export ShurikoEngineSwitch",
		"//export ShurikoEngineStop",
		"//export ShurikoEngineGetStatsJSON",
		"//export ShurikoEngineFreeString",
		`C.CString("configJSON is null")`,
	} {
		if !strings.Contains(text, sym) {
			t.Fatalf("main.go missing expected symbol/guard %q", sym)
		}
	}
}

func TestCSharedBuildSmoke(t *testing.T) {
	t.Run("[STAGING]", func(t *testing.T) {
		if os.Getenv("SHURIKO_TEST_CSHARED_BUILD") != "1" {
			t.Skip("[STAGING] SHURIKO_TEST_CSHARED_BUILD!=1; skipping c-shared archive build smoke check")
		}
		outPath := filepath.Join(t.TempDir(), "libshuriko_engine_test.so")
		cmd := exec.Command("go", "build", "-buildmode=c-shared", "-o", outPath, ".")
		cmd.Env = append(os.Environ(), "CGO_ENABLED=1")
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("go build -buildmode=c-shared failed: %v\n%s", err, string(out))
		}
	})
}
