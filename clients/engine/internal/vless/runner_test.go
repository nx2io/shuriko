package vless

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/pkg/api"
	"golang.org/x/crypto/curve25519"
)

func TestNewDialerValidation(t *testing.T) {
	if _, err := NewDialer(nil, nil); err == nil {
		t.Fatal("expected error for nil VLESSConfig")
	}
	if _, err := NewDialer(&api.VLESSConfig{UUID: "bad"}, nil); err == nil {
		t.Fatal("expected error for invalid UUID")
	}
	d, err := NewDialer(&api.VLESSConfig{
		ServerAddress:   "127.0.0.1:443",
		UUID:            "11111111-2222-3333-4444-555555555555",
		ServerName:      "www.microsoft.com",
		PublicKeyBase64: testutil.TempKeys.RandomBase64URL(32),
	}, &testutil.FakeProtector{})
	if err != nil {
		t.Fatalf("NewDialer: %v", err)
	}
	if d == nil {
		t.Fatal("expected non-nil Dialer")
	}
}

func TestPlainVLESSConn(t *testing.T) {
	cSide, sSide := net.Pipe()
	defer cSide.Close()
	defer sSide.Close()

	c := &plainVLESSConn{
		Conn:       cSide,
		pendingHdr: []byte{0x00, 0x01, 0x02},
	}

	errCh := make(chan error, 1)
	go func() {
		buf := make([]byte, 8)
		if _, err := io.ReadFull(sSide, buf); err != nil {
			errCh <- err
			return
		}
		if !bytes.Equal(buf, []byte{0x00, 0x01, 0x02, 'h', 'e', 'l', 'l', 'o'}) {
			errCh <- io.ErrUnexpectedEOF
			return
		}
		second := make([]byte, 2)
		if _, err := io.ReadFull(sSide, second); err != nil {
			errCh <- err
			return
		}
		if string(second) != "!!" {
			errCh <- io.ErrUnexpectedEOF
			return
		}
		_, err := sSide.Write([]byte{0x00, 0x00, 'O', 'K'})
		errCh <- err
	}()

	if n, err := c.Write([]byte("hello")); err != nil || n != 5 {
		t.Fatalf("first Write: n=%d err=%v", n, err)
	}
	if n, err := c.Write([]byte("!!")); err != nil || n != 2 {
		t.Fatalf("second Write: n=%d err=%v", n, err)
	}
	got := make([]byte, 2)
	if _, err := io.ReadFull(c, got); err != nil || string(got) != "OK" {
		t.Fatalf("Read: got=%q err=%v", got, err)
	}
	if err := <-errCh; err != nil {
		t.Fatalf("server error: %v", err)
	}
}

func TestVLESSRunnerLifecycleAndErrors(t *testing.T) {
	t.Run("missing config", func(t *testing.T) {
		r, err := NewRunner(&api.StartConfig{Protocol: api.ProtocolVLESS}, nil)
		if err != nil {
			t.Fatalf("NewRunner: %v", err)
		}
		if rx, tx := r.Stats(); rx != 0 || tx != 0 {
			t.Fatalf("pre-start Stats = (%d, %d), want (0, 0)", rx, tx)
		}
		if err := r.Start(context.Background()); err == nil || !strings.Contains(err.Error(), "missing vless config") {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("invalid uuid", func(t *testing.T) {
		r := NewRunnerWithDevice(&api.StartConfig{
			Protocol: api.ProtocolVLESS,
			VLESS:    &api.VLESSConfig{UUID: "invalid"},
		}, tun.NewMemoryPipeDevice(1280), nil)
		if err := r.Start(context.Background()); err == nil {
			t.Fatal("expected invalid UUID error")
		}
	})

	t.Run("server name with a protector is refused", func(t *testing.T) {
		start := func(addr string, protector api.SocketProtector) error {
			r := NewRunnerWithDevice(&api.StartConfig{
				Protocol: api.ProtocolVLESS,
				MTU:      1280,
				VLESS: &api.VLESSConfig{
					ServerAddress:   addr,
					UUID:            "11111111-2222-3333-4444-555555555555",
					ServerName:      "www.microsoft.com",
					PublicKeyBase64: testutil.TempKeys.RandomBase64URL(32),
				},
			}, tun.NewMemoryPipeDevice(1280), protector)
			defer r.Close()
			return r.Start(context.Background())
		}
		if err := start("node.shuriko.invalid:443", &testutil.FakeProtector{}); err == nil {
			t.Fatal("expected a server name to be refused when sockets are protected")
		}
		for _, addr := range []string{"203.0.113.10:443", "[2001:db8::1]:443"} {
			if err := start(addr, &testutil.FakeProtector{}); err != nil {
				t.Fatalf("Start(%q): %v", addr, err)
			}
		}
		if err := start("node.shuriko.invalid:443", nil); err != nil {
			t.Fatalf("server name without a protector: %v", err)
		}
	})

	t.Run("invalid tun fd fails open", func(t *testing.T) {
		r, err := NewRunner(&api.StartConfig{
			Protocol: api.ProtocolVLESS,
			TunFD:    999999,
			MTU:      1280,
			VLESS: &api.VLESSConfig{
				ServerAddress:   "127.0.0.1:443",
				UUID:            "11111111-2222-3333-4444-555555555555",
				ServerName:      "www.microsoft.com",
				PublicKeyBase64: testutil.TempKeys.RandomBase64URL(32),
			},
		}, nil)
		if err != nil {
			t.Fatalf("NewRunner: %v", err)
		}
		if err := r.Start(context.Background()); err == nil || !strings.Contains(err.Error(), "vless open tun") {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("start stats and idempotent close with MemoryPipeDevice", func(t *testing.T) {
		_, pub := testutil.TempKeys.GenerateX25519Keypair()
		dev := tun.NewMemoryPipeDevice(1280)
		r := NewRunnerWithDevice(&api.StartConfig{
			Protocol:         api.ProtocolVLESS,
			MTU:              1280,
			DNS:              []string{"1.1.1.1"},
			MobileMemoryMode: true,
			VLESS: &api.VLESSConfig{
				ServerAddress:   "127.0.0.1:443",
				UUID:            "11111111-2222-3333-4444-555555555555",
				Flow:            "xtls-rprx-vision",
				ServerName:      "www.microsoft.com",
				PublicKeyBase64: pub,
				ShortIDHex:      "a1b2c3d4",
			},
		}, dev, &testutil.FakeProtector{})

		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()
		if err := r.Start(ctx); err != nil {
			t.Fatalf("Start: %v", err)
		}
		if rx, tx := r.Stats(); rx != 0 || tx != 0 {
			t.Fatalf("initial Stats = (%d, %d), want (0, 0)", rx, tx)
		}
		if err := r.Close(); err != nil {
			t.Fatalf("first Close: %v", err)
		}
		if err := r.Close(); err != nil {
			t.Fatalf("second Close: %v", err)
		}
	})
}

func TestSTAGING_VLESSRealityVisionAgainstRealXray(t *testing.T) {
	t.Run("[STAGING]", func(t *testing.T) {
		xrayBin := strings.TrimSpace(os.Getenv("SHURIKO_TEST_XRAY_BIN"))
		if xrayBin == "" {
			t.Skip("[STAGING] SHURIKO_TEST_XRAY_BIN not set; skipping live Xray-core integration test")
		}

		// 1. Start a local TLS 1.3 camouflage destination server for REALITY fallback/target.
		camoCert, _ := testutil.TempKeys.GenerateSelfSignedCert(t, "camo.shuriko.local")
		camoLn, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{
			Certificates: []tls.Certificate{camoCert},
			MinVersion:   tls.VersionTLS13,
		})
		if err != nil {
			t.Fatal(err)
		}
		defer camoLn.Close()
		go func() {
			for {
				c, err := camoLn.Accept()
				if err != nil {
					return
				}
				go func(conn net.Conn) {
					defer conn.Close()
					_, _ = conn.Write([]byte("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nOK"))
				}(c)
			}
		}()

		// 2. Start a local plaintext TCP echo server (target behind Xray).
		tcpEchoLn, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		defer tcpEchoLn.Close()
		go func() {
			for {
				c, err := tcpEchoLn.Accept()
				if err != nil {
					return
				}
				go func(conn net.Conn) {
					defer conn.Close()
					_, _ = io.Copy(conn, conn)
				}(c)
			}
		}()

		// 3. Start a local TLS 1.3 echo server to exercise Vision CommandPaddingDirect (0x02) raw splice!
		innerCert, _ := testutil.TempKeys.GenerateSelfSignedCert(t, "inner.shuriko.local")
		tlsEchoLn, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{
			Certificates: []tls.Certificate{innerCert},
			MinVersion:   tls.VersionTLS13,
		})
		if err != nil {
			t.Fatal(err)
		}
		defer tlsEchoLn.Close()
		go func() {
			for {
				c, err := tlsEchoLn.Accept()
				if err != nil {
					return
				}
				go func(conn net.Conn) {
					defer conn.Close()
					_, _ = io.Copy(conn, conn)
				}(c)
			}
		}()

		// 4. Start a local UDP echo server to verify VLESS UDP framing.
		udpEchoConn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: 0})
		if err != nil {
			t.Fatal(err)
		}
		defer udpEchoConn.Close()
		go func() {
			buf := make([]byte, 2048)
			for {
				n, addr, err := udpEchoConn.ReadFromUDP(buf)
				if err != nil {
					return
				}
				_, _ = udpEchoConn.WriteToUDP(buf[:n], addr)
			}
		}()

		// 5. Generate REALITY X25519 keypair + shortId + UUID and start real Xray-core.
		var privKey [32]byte
		if _, err := rand.Read(privKey[:]); err != nil {
			t.Fatal(err)
		}
		privKey[0] &= 248
		privKey[31] &= 127
		privKey[31] |= 64
		pubKey, err := curve25519.X25519(privKey[:], curve25519.Basepoint)
		if err != nil {
			t.Fatal(err)
		}

		privB64 := base64.RawURLEncoding.EncodeToString(privKey[:])
		pubB64 := base64.RawURLEncoding.EncodeToString(pubKey)
		shortID := "a1b2c3d4"
		testUUID := "11111111-2222-3333-4444-555555555555"

		xrayPort := reserveFreeTCPPort(t)
		xrayLogLevel := "none"
		if os.Getenv("SHURIKO_TEST_DEBUG") == "1" {
			xrayLogLevel = "debug"
		}
		xrayCfg := map[string]any{
			"log": map[string]any{"loglevel": xrayLogLevel},
			"inbounds": []any{
				map[string]any{
					"listen":   "127.0.0.1",
					"port":     xrayPort,
					"protocol": "vless",
					"settings": map[string]any{
						"clients": []any{
							map[string]any{"id": testUUID, "flow": "xtls-rprx-vision"},
						},
						"decryption": "none",
					},
					"streamSettings": map[string]any{
						"network":  "tcp",
						"security": "reality",
						"realitySettings": map[string]any{
							"show":        false,
							"dest":        camoLn.Addr().String(),
							"xver":        0,
							"serverNames": []string{"camo.shuriko.local"},
							"privateKey":  privB64,
							"shortIds":    []string{shortID},
						},
					},
				},
			},
			"outbounds": []any{
				// Xray blocks private destinations by default, which includes the local echo servers.
				map[string]any{"protocol": "freedom", "settings": map[string]any{
					"finalRules": []any{map[string]any{"action": "allow"}},
				}},
			},
		}

		cfgPath := filepath.Join(t.TempDir(), "xray-test.json")
		rawCfg, _ := json.MarshalIndent(xrayCfg, "", "  ")
		if err := os.WriteFile(cfgPath, rawCfg, 0o600); err != nil {
			t.Fatal(err)
		}

		ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()

		cmd := exec.CommandContext(ctx, xrayBin, "run", "-c", cfgPath)
		var xrayOut bytes.Buffer
		cmd.Stdout = &xrayOut
		cmd.Stderr = &xrayOut
		if err := cmd.Start(); err != nil {
			t.Fatalf("start xray: %v", err)
		}
		defer func() {
			_ = cmd.Process.Kill()
			_ = cmd.Wait()
		}()

		xrayAddr := fmt.Sprintf("127.0.0.1:%d", xrayPort)
		waitForTCP(t, xrayAddr, 5*time.Second)

		protector := &testutil.FakeProtector{}
		dialer, err := NewDialer(&api.VLESSConfig{
			ServerAddress:   xrayAddr,
			UUID:            testUUID,
			Flow:            "xtls-rprx-vision",
			ServerName:      "camo.shuriko.local",
			PublicKeyBase64: pubB64,
			ShortIDHex:      shortID,
			Fingerprint:     "chrome",
		}, protector)
		if err != nil {
			t.Fatalf("NewDialer: %v", err)
		}

		// Test A: Plaintext TCP echo over VLESS + REALITY + Vision.
		t.Run("PlaintextTCP", func(t *testing.T) {
			conn, err := dialer.DialTCP(ctx, tcpEchoLn.Addr().String())
			if err != nil {
				t.Fatalf("DialTCP: %v (xray=%s)", err, xrayOut.String())
			}
			defer conn.Close()
			// A freshly started Xray can hold the first login for 5 seconds while it probes dest.
			_ = conn.SetDeadline(time.Now().Add(10 * time.Second))

			payload := []byte("shuriko-vless-reality-vision-plaintext-echo-1234567890")
			if _, err := conn.Write(payload); err != nil {
				t.Fatalf("Write: %v", err)
			}
			got := make([]byte, len(payload))
			if _, err := io.ReadFull(conn, got); err != nil {
				t.Fatalf("ReadFull: %v (xray=%s)", err, xrayOut.String())
			}
			if !bytes.Equal(got, payload) {
				t.Fatalf("echo mismatch: got %q want %q", got, payload)
			}
		})

		// Test B: Nested TLS 1.3 over VLESS + REALITY + Vision (exercises Vision CommandPaddingDirect 0x02!).
		t.Run("NestedTLS13VisionDirect", func(t *testing.T) {
			rawTunnel, err := dialer.DialTCP(ctx, tlsEchoLn.Addr().String())
			if err != nil {
				t.Fatalf("DialTCP for inner TLS 1.3: %v", err)
			}
			defer rawTunnel.Close()

			innerTLS := tls.Client(rawTunnel, &tls.Config{
				ServerName:         "inner.shuriko.local",
				InsecureSkipVerify: true,
				MinVersion:         tls.VersionTLS13,
				MaxVersion:         tls.VersionTLS13,
			})
			if err := innerTLS.HandshakeContext(ctx); err != nil {
				t.Fatalf("inner TLS 1.3 handshake failed: %v", err)
			}
			for i := 0; i < 4; i++ {
				msg := []byte(fmt.Sprintf("nested-tls13-vision-direct-flight-%d-%s", i, strings.Repeat("Z", 1024)))
				if _, err := innerTLS.Write(msg); err != nil {
					t.Fatalf("innerTLS Write flight %d: %v", i, err)
				}
				got := make([]byte, len(msg))
				if _, err := io.ReadFull(innerTLS, got); err != nil {
					t.Fatalf("innerTLS Read flight %d: %v", i, err)
				}
				if !bytes.Equal(got, msg) {
					t.Fatalf("innerTLS mismatch on flight %d", i)
				}
			}
		})

		// Test C: UDP echo over VLESS + REALITY.
		t.Run("UDPEcho", func(t *testing.T) {
			uConn, err := dialer.DialUDP(ctx, udpEchoConn.LocalAddr().String())
			if err != nil {
				t.Fatalf("DialUDP: %v", err)
			}
			defer uConn.Close()

			msg := []byte("shuriko-vless-udp-dns-payload")
			if _, err := uConn.Write(msg); err != nil {
				t.Fatalf("UDP Write: %v", err)
			}
			got := make([]byte, 128)
			n, err := uConn.Read(got)
			if err != nil {
				t.Fatalf("UDP Read: %v", err)
			}
			if !bytes.Equal(got[:n], msg) {
				t.Fatalf("UDP echo mismatch: got %q want %q", got[:n], msg)
			}
		})

		// Test D: Wrong REALITY short_id must fail closed.
		t.Run("WrongShortIDFailsClosed", func(t *testing.T) {
			badDialer, err := NewDialer(&api.VLESSConfig{
				ServerAddress:   xrayAddr,
				UUID:            testUUID,
				Flow:            "xtls-rprx-vision",
				ServerName:      "camo.shuriko.local",
				PublicKeyBase64: pubB64,
				ShortIDHex:      "deadbeef",
				Fingerprint:     "chrome",
			}, nil)
			if err != nil {
				t.Fatal(err)
			}
			if c, err := badDialer.DialTCP(ctx, tcpEchoLn.Addr().String()); err == nil {
				_ = c.Close()
				t.Fatal("expected wrong short_id to fail closed")
			}
		})

		if protector.Calls() < 3 {
			t.Fatalf("expected SocketProtector calls >= 3, got %d", protector.Calls())
		}
	})
}

func reserveFreeTCPPort(t *testing.T) int {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	_ = ln.Close()
	return port
}

func waitForTCP(t *testing.T, addr string, timeout time.Duration) {
	t.Helper()
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		c, err := net.DialTimeout("tcp", addr, 150*time.Millisecond)
		if err == nil {
			_ = c.Close()
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Fatalf("timed out waiting for %s", addr)
}
