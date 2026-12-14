package main

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"runtime"
	"runtime/debug"
	"strings"
	"time"

	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/internal/vless"
	"dev.shuriko.vpn/engine/internal/wireguard"
	"dev.shuriko.vpn/engine/pkg/api"
)

func main() {
	api.ApplyMobileMemoryBudget()

	// Exercise 20 rapid protocol switches across WireGuard and VLESS+gVisor runners
	// using in-memory TUN pipes under iOS mobile GC limits (GOMEMLIMIT=28MiB, GOGC=20).
	factories := map[api.Protocol]api.RunnerFactory{
		api.ProtocolWireGuard: func(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
			return wireguard.NewRunnerWithDevice(cfg, tun.NewMemoryPipeDevice(cfg.MTU), protector), nil
		},
		api.ProtocolVLESS: func(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
			return vless.NewRunnerWithDevice(cfg, tun.NewMemoryPipeDevice(cfg.MTU), protector), nil
		},
	}

	ctrl := api.NewEngineController(factories)

	wgKey := randomB64(32)
	peerKey := randomB64(32)
	realityPub := randomB64URL(32)

	wgCfgBytes, _ := json.Marshal(api.StartConfig{
		Protocol:         api.ProtocolWireGuard,
		TunFD:            -1,
		LocalAddress:     "10.0.0.2/32",
		DNS:              []string{"1.1.1.1"},
		MTU:              1280,
		MobileMemoryMode: true,
		WireGuard: &api.WireGuardConfig{
			PrivateKeyBase64: wgKey,
			PeerPublicKey:    peerKey,
			Endpoint:         "127.0.0.1:51820",
			AllowedIPs:       []string{"0.0.0.0/0"},
		},
	})
	vlessCfgBytes, _ := json.Marshal(api.StartConfig{
		Protocol:         api.ProtocolVLESS,
		TunFD:            -1,
		LocalAddress:     "10.0.0.2/32",
		DNS:              []string{"1.1.1.1"},
		MTU:              1280,
		MobileMemoryMode: true,
		VLESS: &api.VLESSConfig{
			ServerAddress:   "127.0.0.1:443",
			UUID:            "11111111-2222-3333-4444-555555555555",
			Flow:            "xtls-rprx-vision",
			ServerName:      "www.microsoft.com",
			PublicKeyBase64: realityPub,
			ShortIDHex:      "a1b2c3d4",
			Fingerprint:     "chrome",
		},
	})

	if err := ctrl.Start(string(wgCfgBytes), nil); err != nil {
		fmt.Fprintf(os.Stderr, "initial start failed: %v\n", err)
		os.Exit(1)
	}

	baselineGoroutines := runtime.NumGoroutine()
	const totalSwitches = 20

	for i := 1; i <= totalSwitches; i++ {
		nextCfg := string(vlessCfgBytes)
		if i%2 == 0 {
			nextCfg = string(wgCfgBytes)
		}
		if err := ctrl.Switch(nextCfg); err != nil {
			fmt.Fprintf(os.Stderr, "switch %d failed: %v\n", i, err)
			os.Exit(1)
		}
	}

	if err := ctrl.Stop(); err != nil {
		fmt.Fprintf(os.Stderr, "stop failed: %v\n", err)
		os.Exit(1)
	}

	runtime.GC()
	debug.FreeOSMemory()
	time.Sleep(100 * time.Millisecond)

	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	finalGoroutines := runtime.NumGoroutine()
	vmHWM, vmRSS, rssAnon := readLinuxProcStatus()

	fmt.Printf("memcheck switches=%d stats=%s\n", totalSwitches, ctrl.GetStatsJSON())
	fmt.Printf("HeapAlloc=%.2f MiB HeapInuse=%.2f MiB Sys=%.2f MiB Goroutines=%d (baseline=%d)\n",
		float64(ms.HeapAlloc)/(1024*1024),
		float64(ms.HeapInuse)/(1024*1024),
		float64(ms.Sys)/(1024*1024),
		finalGoroutines, baselineGoroutines)
	fmt.Printf("Linux /proc/self/status: VmHWM=%s VmRSS=%s RssAnon=%s\n", vmHWM, vmRSS, rssAnon)

	if finalGoroutines > baselineGoroutines+12 {
		fmt.Fprintf(os.Stderr, "FAIL: suspected goroutine leak: %d vs baseline %d\n", finalGoroutines, baselineGoroutines)
		os.Exit(1)
	}
	_ = context.Background()
}

func randomB64(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.StdEncoding.EncodeToString(b)
}

func randomB64URL(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func readLinuxProcStatus() (vmHWM, vmRSS, rssAnon string) {
	data, err := os.ReadFile("/proc/self/status")
	if err != nil {
		return "n/a", "n/a", "n/a"
	}
	for _, line := range strings.Split(string(data), "\n") {
		switch {
		case strings.HasPrefix(line, "VmHWM:"):
			vmHWM = strings.TrimSpace(strings.TrimPrefix(line, "VmHWM:"))
		case strings.HasPrefix(line, "VmRSS:"):
			vmRSS = strings.TrimSpace(strings.TrimPrefix(line, "VmRSS:"))
		case strings.HasPrefix(line, "RssAnon:"):
			rssAnon = strings.TrimSpace(strings.TrimPrefix(line, "RssAnon:"))
		}
	}
	return vmHWM, vmRSS, rssAnon
}
