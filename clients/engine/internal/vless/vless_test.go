package vless

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/pkg/api"
	"golang.org/x/crypto/curve25519"
)

func TestEncodeRequestHeader(t *testing.T) {
	uuid, err := ParseUUID("11111111-2222-3333-4444-555555555555")
	if err != nil {
		t.Fatalf("ParseUUID: %v", err)
	}

	hdr, err := EncodeRequestHeader(uuid, cmdTCP, "1.1.1.1:443", "xtls-rprx-vision")
	if err != nil {
		t.Fatalf("EncodeRequestHeader: %v", err)
	}
	if hdr[0] != 0x00 {
		t.Fatalf("expected version 0, got %d", hdr[0])
	}
	if !bytes.Equal(hdr[1:17], uuid[:]) {
		t.Fatalf("uuid mismatch in header")
	}
	// addonLen = 2 + len("xtls-rprx-vision") = 18
	if hdr[17] != 18 || hdr[18] != 0x0a || hdr[19] != 16 {
		t.Fatalf("unexpected addon encoding: %x", hdr[17:22])
	}
	if string(hdr[20:36]) != "xtls-rprx-vision" {
		t.Fatalf("unexpected flow string: %q", string(hdr[20:36]))
	}
	// cmdTCP, port 443 (0x01, 0xbb), addrIPv4 (0x01), 1.1.1.1
	tail := hdr[36:]
	wantTail := []byte{0x01, 0x01, 0xbb, 0x01, 1, 1, 1, 1}
	if !bytes.Equal(tail, wantTail) {
		t.Fatalf("tail mismatch: got %x want %x", tail, wantTail)
	}
}

type recordingProtector struct {
	calls atomic.Int32
}

func (p *recordingProtector) Protect(fd int32) bool {
	p.calls.Add(1)
	return fd >= 0
}

func TestVLESSRealityVisionAgainstRealXray(t *testing.T) {
	xrayBin := strings.TrimSpace(os.Getenv("SHURIKO_TEST_XRAY_BIN"))
	if xrayBin == "" {
		if found, err := exec.LookPath("xray"); err == nil {
			xrayBin = found
		}
	}
	if xrayBin == "" {
		t.Skip("SHURIKO_TEST_XRAY_BIN not set and xray not in PATH; skipping live Xray-core integration test")
	}

	// 1. Start a local TLS 1.3 camouflage destination server for REALITY fallback/target.
	camoCert := makeLocalSelfSignedCert(t, "camo.shuriko.local")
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
	innerCert := makeLocalSelfSignedCert(t, "inner.shuriko.local")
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
			map[string]any{"protocol": "freedom"},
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

	protector := &recordingProtector{}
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
		_ = conn.SetDeadline(time.Now().Add(3 * time.Second))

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
		// Send multiple application-data flights to confirm Vision raw-splice stays synced.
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

	// Test D: Wrong REALITY short_id must fail closed (server falls back to camo cert -> HMAC mismatch).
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

	if protector.calls.Load() < 3 {
		t.Fatalf("expected SocketProtector calls >= 3, got %d", protector.calls.Load())
	}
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

func makeLocalSelfSignedCert(t *testing.T, dnsName string) tls.Certificate {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: dnsName},
		DNSNames:     []string{dnsName},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(24 * time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	return tls.Certificate{
		Certificate: [][]byte{der},
		PrivateKey:  key,
	}
}
