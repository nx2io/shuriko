package wireguard

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"strings"
	"testing"

	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/pkg/api"
)

func TestBuildUAPIConfig(t *testing.T) {
	priv := make([]byte, 32)
	pub := make([]byte, 32)
	_, _ = rand.Read(priv)
	_, _ = rand.Read(pub)

	uapi, err := BuildUAPIConfig(&api.WireGuardConfig{
		PrivateKeyBase64: base64.StdEncoding.EncodeToString(priv),
		PeerPublicKey:    base64.StdEncoding.EncodeToString(pub),
		Endpoint:         "198.51.100.10:51820",
		AllowedIPs:       []string{"0.0.0.0/0", "::/0"},
		KeepaliveSeconds: 25,
	})
	if err != nil {
		t.Fatalf("BuildUAPIConfig error: %v", err)
	}
	for _, want := range []string{"private_key=", "public_key=", "endpoint=198.51.100.10:51820", "allowed_ip=0.0.0.0/0", "persistent_keepalive_interval=25"} {
		if !strings.Contains(uapi, want) {
			t.Fatalf("missing %q in uapi:\n%s", want, uapi)
		}
	}
}

func TestRunnerLifecycle(t *testing.T) {
	priv := make([]byte, 32)
	pub := make([]byte, 32)
	_, _ = rand.Read(priv)
	_, _ = rand.Read(pub)

	cfg := &api.StartConfig{
		Protocol:     api.ProtocolWireGuard,
		TunFD:        -1,
		LocalAddress: "10.0.0.2/32",
		DNS:          []string{"1.1.1.1"},
		MTU:          1280,
		WireGuard: &api.WireGuardConfig{
			PrivateKeyBase64: base64.StdEncoding.EncodeToString(priv),
			PeerPublicKey:    base64.StdEncoding.EncodeToString(pub),
			Endpoint:         "127.0.0.1:51820",
			AllowedIPs:       []string{"0.0.0.0/0"},
			KeepaliveSeconds: 25,
		},
	}

	dev := tun.NewMemoryPipeDevice(1280)
	runner := NewRunnerWithDevice(cfg, dev, nil)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if err := runner.Start(ctx); err != nil {
		t.Fatalf("wireguard runner start failed: %v", err)
	}
	rx, tx := runner.Stats()
	if rx != 0 {
		t.Fatalf("expected 0 initial rx bytes, got rx=%d tx=%d", rx, tx)
	}
	if tx != 0 && tx != 148 {
		t.Fatalf("expected 0 or 148 (keepalive handshake) initial tx bytes, got tx=%d", tx)
	}
	if err := runner.Close(); err != nil {
		t.Fatalf("wireguard runner close failed: %v", err)
	}
}
