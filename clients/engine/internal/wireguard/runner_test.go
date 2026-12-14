package wireguard

import (
	"context"
	"encoding/base64"
	"strings"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/pkg/api"
	"golang.zx2c4.com/wireguard/conn"
)

func TestBuildUAPIConfig(t *testing.T) {
	priv := testutil.TempKeys.RandomBase64(32)
	pub := testutil.TempKeys.RandomBase64(32)

	uapi, err := BuildUAPIConfig(&api.WireGuardConfig{
		PrivateKeyBase64: priv,
		PeerPublicKey:    pub,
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

func TestBuildUAPIConfigEdgeCasesAndErrors(t *testing.T) {
	rawPriv := make([]byte, 32)
	rawPub := make([]byte, 32)
	rawPriv[0] = 7
	rawPub[0] = 9

	// RawStdEncoding (no '=') and whitespace trimming, keepalive=0, empty CIDR skipped.
	uapi, err := BuildUAPIConfig(&api.WireGuardConfig{
		PrivateKeyBase64: "  " + base64.RawStdEncoding.EncodeToString(rawPriv) + " ",
		PeerPublicKey:    base64.RawStdEncoding.EncodeToString(rawPub),
		Endpoint:         " 198.51.100.20:51820 ",
		AllowedIPs:       []string{"", " 10.0.0.0/8 ", "   "},
		KeepaliveSeconds: 0,
	})
	if err != nil {
		t.Fatalf("BuildUAPIConfig raw std: %v", err)
	}
	if strings.Contains(uapi, "persistent_keepalive_interval") {
		t.Fatalf("expected keepalive=0 to omit persistent_keepalive_interval:\n%s", uapi)
	}
	if !strings.Contains(uapi, "allowed_ip=10.0.0.0/8\n") {
		t.Fatalf("expected trimmed allowed_ip in uapi:\n%s", uapi)
	}
	if strings.Count(uapi, "allowed_ip=") != 1 {
		t.Fatalf("expected blank allowed_ips to be skipped:\n%s", uapi)
	}

	cases := []struct {
		name string
		cfg  api.WireGuardConfig
		want string
	}{
		{
			name: "invalid private key base64",
			cfg:  api.WireGuardConfig{PrivateKeyBase64: "!!!", PeerPublicKey: testutil.TempKeys.RandomBase64(32), Endpoint: "1.2.3.4:51820"},
			want: "invalid wireguard private_key",
		},
		{
			name: "short private key",
			cfg:  api.WireGuardConfig{PrivateKeyBase64: testutil.TempKeys.RandomBase64(16), PeerPublicKey: testutil.TempKeys.RandomBase64(32), Endpoint: "1.2.3.4:51820"},
			want: "expected 32-byte Curve25519 key, got 16",
		},
		{
			name: "invalid peer key base64",
			cfg:  api.WireGuardConfig{PrivateKeyBase64: testutil.TempKeys.RandomBase64(32), PeerPublicKey: "bad*key", Endpoint: "1.2.3.4:51820"},
			want: "invalid wireguard peer_public_key",
		},
		{
			name: "wrong length peer key",
			cfg:  api.WireGuardConfig{PrivateKeyBase64: testutil.TempKeys.RandomBase64(32), PeerPublicKey: testutil.TempKeys.RandomBase64(24), Endpoint: "1.2.3.4:51820"},
			want: "expected 32-byte Curve25519 key, got 24",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := BuildUAPIConfig(&tc.cfg)
			if err == nil || !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("err = %v, want substring %q", err, tc.want)
			}
		})
	}
}

func TestRunnerLifecycle(t *testing.T) {
	cfg := &api.StartConfig{
		Protocol:     api.ProtocolWireGuard,
		TunFD:        -1,
		LocalAddress: "10.0.0.2/32",
		DNS:          []string{"1.1.1.1"},
		MTU:          1280,
		WireGuard: &api.WireGuardConfig{
			PrivateKeyBase64: testutil.TempKeys.RandomBase64(32),
			PeerPublicKey:    testutil.TempKeys.RandomBase64(32),
			Endpoint:         "127.0.0.1:51820",
			AllowedIPs:       []string{"0.0.0.0/0"},
			KeepaliveSeconds: 25,
		},
	}

	dev := tun.NewMemoryPipeDevice(1280)
	protector := &testutil.FakeProtector{}
	runner := NewRunnerWithDevice(cfg, dev, protector)

	// Stats before Start returns 0, 0.
	if rx, tx := runner.Stats(); rx != 0 || tx != 0 {
		t.Fatalf("pre-start Stats = (%d, %d), want (0, 0)", rx, tx)
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if err := runner.Start(ctx); err != nil {
		t.Fatalf("wireguard runner start failed: %v", err)
	}
	if _, ok := runner.bind.(conn.PeekLookAtSocketFd); ok && protector.Calls() == 0 {
		t.Fatal("expected SocketProtector to be invoked for WireGuard bind socket(s)")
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
	// Idempotent second Close.
	if err := runner.Close(); err != nil {
		t.Fatalf("wireguard runner second close failed: %v", err)
	}
	// Stats after Close returns 0, 0.
	if rx, tx := runner.Stats(); rx != 0 || tx != 0 {
		t.Fatalf("post-close Stats = (%d, %d), want (0, 0)", rx, tx)
	}
}

func TestRunnerContextCancelAndErrors(t *testing.T) {
	t.Run("missing wireguard config", func(t *testing.T) {
		r, err := NewRunner(&api.StartConfig{Protocol: api.ProtocolWireGuard}, nil)
		if err != nil {
			t.Fatalf("NewRunner: %v", err)
		}
		if err := r.Start(context.Background()); err == nil || !strings.Contains(err.Error(), "missing wireguard config") {
			t.Fatalf("unexpected error: %v", err)
		}
		_ = r.Close()
	})

	t.Run("invalid tun fd fails open", func(t *testing.T) {
		r, err := NewRunner(&api.StartConfig{
			Protocol: api.ProtocolWireGuard,
			TunFD:    999999,
			MTU:      1280,
			WireGuard: &api.WireGuardConfig{
				PrivateKeyBase64: testutil.TempKeys.RandomBase64(32),
				PeerPublicKey:    testutil.TempKeys.RandomBase64(32),
				Endpoint:         "127.0.0.1:51820",
			},
		}, nil)
		if err != nil {
			t.Fatalf("NewRunner: %v", err)
		}
		if err := r.Start(context.Background()); err == nil || !strings.Contains(err.Error(), "wireguard open tun") {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("context cancel closes runner", func(t *testing.T) {
		cfg := &api.StartConfig{
			Protocol: api.ProtocolWireGuard,
			MTU:      1280,
			WireGuard: &api.WireGuardConfig{
				PrivateKeyBase64: testutil.TempKeys.RandomBase64(32),
				PeerPublicKey:    testutil.TempKeys.RandomBase64(32),
				Endpoint:         "127.0.0.1:51820",
			},
		}
		dev := tun.NewMemoryPipeDevice(1280)
		runner := NewRunnerWithDevice(cfg, dev, nil)
		ctx, cancel := context.WithCancel(context.Background())
		if err := runner.Start(ctx); err != nil {
			t.Fatalf("Start: %v", err)
		}
		cancel()
		deadline := time.Now().Add(2 * time.Second)
		for time.Now().Before(deadline) {
			runner.mu.Lock()
			closed := runner.closed
			runner.mu.Unlock()
			if closed {
				return
			}
			time.Sleep(10 * time.Millisecond)
		}
		t.Fatal("expected context cancellation to close runner")
	})
}
