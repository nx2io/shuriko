// Package mobile exposes a minimal gomobile-compatible surface for Android (.aar)
// and iOS (.xcframework).
package mobile

import (
	"dev.shuriko.vpn/engine/internal/hysteria2"
	"dev.shuriko.vpn/engine/internal/vless"
	"dev.shuriko.vpn/engine/internal/wireguard"
	"dev.shuriko.vpn/engine/pkg/api"
)

// SocketProtector is implemented by Android VpnService.protect(fd) or iOS exclusion hooks.
type SocketProtector interface {
	Protect(fd int32) bool
}

var controller = api.NewEngineController(map[api.Protocol]api.RunnerFactory{
	api.ProtocolWireGuard: wireguard.NewRunner,
	api.ProtocolVLESS:     vless.NewRunner,
	api.ProtocolHysteria2: hysteria2.NewRunner,
})

func init() {
	// Mobile builds enforce strict 28 MiB soft memory limit and aggressive GC
	// to stay comfortably below iOS's 50 MiB NetworkExtension Jetsam ceiling.
	api.ApplyMobileMemoryBudget()
}

// Start parses configJSON and starts the requested VPN protocol runner.
func Start(configJSON string, protector SocketProtector) error {
	var p api.SocketProtector
	if protector != nil {
		p = protector
	}
	return controller.Start(configJSON, p)
}

// Switch atomically swaps the active protocol runner on the existing live TUN fd.
func Switch(configJSON string) error {
	return controller.Switch(configJSON)
}

// Stop stops the active VPN runner and returns unused memory to the OS.
func Stop() error {
	return controller.Stop()
}

// GetStatsJSON returns JSON stats: {"running":bool,"protocol":string,"rx_bytes":u64,"tx_bytes":u64,"switches":u64}.
func GetStatsJSON() string {
	return controller.GetStatsJSON()
}
