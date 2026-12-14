package api

import (
	"context"
	"encoding/json"
	"sync/atomic"
	"testing"
)

type fakeRunner struct {
	started atomic.Bool
	closed  atomic.Bool
	tunFD   int
	rx, tx  uint64
}

func (f *fakeRunner) Start(_ context.Context) error {
	f.started.Store(true)
	return nil
}

func (f *fakeRunner) Close() error {
	f.closed.Store(true)
	return nil
}

func (f *fakeRunner) Stats() (uint64, uint64) { return f.rx, f.tx }

func TestEngineControllerAtomicSwitchPreservesTunFD(t *testing.T) {
	var created []*fakeRunner
	ctrl := NewEngineController(map[Protocol]RunnerFactory{
		ProtocolWireGuard: func(cfg *StartConfig, _ SocketProtector) (Runner, error) {
			r := &fakeRunner{tunFD: cfg.TunFD, rx: 100, tx: 200}
			created = append(created, r)
			return r, nil
		},
		ProtocolVLESS: func(cfg *StartConfig, _ SocketProtector) (Runner, error) {
			r := &fakeRunner{tunFD: cfg.TunFD, rx: 300, tx: 400}
			created = append(created, r)
			return r, nil
		},
	})

	wgJSON := `{"protocol":"wireguard","tun_fd":42,"wireguard":{"private_key":"a","peer_public_key":"b","endpoint":"1.2.3.4:51820"}}`
	if err := ctrl.Start(wgJSON, nil); err != nil {
		t.Fatalf("Start: %v", err)
	}

	// Switch with tun_fd=-1 should reuse active live tun_fd=42 without dropping the TUN.
	vlessJSON := `{"protocol":"vless","tun_fd":-1,"vless":{"server_address":"1.2.3.4:443","uuid":"11111111-2222-3333-4444-555555555555","server_name":"www.microsoft.com","public_key":"abcd"}}`
	if err := ctrl.Switch(vlessJSON); err != nil {
		t.Fatalf("Switch: %v", err)
	}

	if len(created) != 2 {
		t.Fatalf("expected 2 runners created, got %d", len(created))
	}
	if !created[0].closed.Load() {
		t.Fatal("expected previous runner to be closed on Switch")
	}
	if created[1].tunFD != 42 {
		t.Fatalf("expected Switch to preserve tun_fd=42, got %d", created[1].tunFD)
	}

	var snap StatsSnapshot
	if err := json.Unmarshal([]byte(ctrl.GetStatsJSON()), &snap); err != nil {
		t.Fatalf("unmarshal stats: %v", err)
	}
	if !snap.Running || snap.Protocol != ProtocolVLESS || snap.RxBytes != 300 || snap.TxBytes != 400 || snap.Switches != 1 {
		t.Fatalf("unexpected stats snapshot: %+v", snap)
	}

	if err := ctrl.Stop(); err != nil {
		t.Fatalf("Stop: %v", err)
	}
	if !created[1].closed.Load() {
		t.Fatal("expected active runner to be closed on Stop")
	}
}
