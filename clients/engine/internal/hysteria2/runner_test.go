package hysteria2

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/hex"
	"io"
	"math/big"
	"net"
	"sync/atomic"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/pkg/api"
	hyclient "github.com/apernet/hysteria/core/v2/client"
	hyserver "github.com/apernet/hysteria/core/v2/server"
)

type staticAuthenticator struct {
	expected string
}

func (a staticAuthenticator) Authenticate(_ net.Addr, auth string, _ uint64) (bool, string) {
	if auth == a.expected {
		return true, "ephemeral-user"
	}
	return false, ""
}

type recordingProtector struct {
	calls atomic.Int32
}

func (p *recordingProtector) Protect(fd int32) bool {
	p.calls.Add(1)
	return fd >= 0
}

func generateSelfSignedCert(t *testing.T, dnsName string) (tls.Certificate, string) {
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
	sum := sha256.Sum256(der)
	return tls.Certificate{
		Certificate: [][]byte{der},
		PrivateKey:  key,
	}, hex.EncodeToString(sum[:])
}

func TestHysteria2EndToEndTCPAndCertPin(t *testing.T) {
	// 1. Local TCP echo server (target behind Hysteria 2).
	echoLn, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer echoLn.Close()
	go func() {
		for {
			c, err := echoLn.Accept()
			if err != nil {
				return
			}
			go func(conn net.Conn) {
				defer conn.Close()
				_, _ = io.Copy(conn, conn)
			}(c)
		}
	}()

	// 2. Local Hysteria 2 server on ephemeral UDP port.
	cert, pinHex := generateSelfSignedCert(t, "hy2.test.local")
	udpConn, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: 0})
	if err != nil {
		t.Fatal(err)
	}
	defer udpConn.Close()

	srv, err := hyserver.NewServer(&hyserver.Config{
		TLSConfig:     hyserver.TLSConfig{Certificates: []tls.Certificate{cert}},
		Conn:          udpConn,
		Authenticator: staticAuthenticator{expected: "shuriko-ephemeral-secret"},
	})
	if err != nil {
		t.Fatalf("hyserver.NewServer: %v", err)
	}
	defer srv.Close()
	go func() { _ = srv.Serve() }()

	// 3. Connect using our BuildClientConfig with SHA-256 cert pin and SocketProtector.
	protector := &recordingProtector{}
	hyCfg, err := BuildClientConfig(&api.Hysteria2Config{
		ServerAddress: udpConn.LocalAddr().String(),
		Auth:          "shuriko-ephemeral-secret",
		ServerName:    "hy2.test.local",
		CertPinSHA256: pinHex,
	}, protector, true)
	if err != nil {
		t.Fatalf("BuildClientConfig: %v", err)
	}

	c, _, err := hyclient.NewClient(hyCfg)
	if err != nil {
		t.Fatalf("hysteria2 NewClient: %v", err)
	}
	defer c.Close()

	if protector.calls.Load() == 0 {
		t.Fatal("expected SocketProtector to be called for Hysteria 2 UDP socket")
	}

	stream, err := c.TCP(echoLn.Addr().String())
	if err != nil {
		t.Fatalf("hysteria2 TCP dial: %v", err)
	}
	defer stream.Close()

	msg := []byte("hello-shuriko-hysteria2-over-quic")
	if _, err := stream.Write(msg); err != nil {
		t.Fatalf("write: %v", err)
	}
	got := make([]byte, len(msg))
	if _, err := io.ReadFull(stream, got); err != nil {
		t.Fatalf("read: %v", err)
	}
	if !bytes.Equal(got, msg) {
		t.Fatalf("echo mismatch: got %q want %q", got, msg)
	}

	// 4. Verify wrong cert pin fails closed.
	badCfg, err := BuildClientConfig(&api.Hysteria2Config{
		ServerAddress: udpConn.LocalAddr().String(),
		Auth:          "shuriko-ephemeral-secret",
		ServerName:    "hy2.test.local",
		CertPinSHA256: "0000000000000000000000000000000000000000000000000000000000000000",
	}, nil, true)
	if err != nil {
		t.Fatal(err)
	}
	if badClient, _, err := hyclient.NewClient(badCfg); err == nil {
		_ = badClient.Close()
		t.Fatal("expected bad cert pin to fail closed, but connection succeeded")
	}

	// 5. Verify full Runner start + close lifecycle with MemoryPipeDevice.
	dev := tun.NewMemoryPipeDevice(1280)
	runner := NewRunnerWithDevice(&api.StartConfig{
		Protocol:         api.ProtocolHysteria2,
		TunFD:            -1,
		LocalAddress:     "10.0.0.2/32",
		DNS:              []string{"1.1.1.1"},
		MTU:              1280,
		MobileMemoryMode: true,
		Hysteria2: &api.Hysteria2Config{
			ServerAddress: udpConn.LocalAddr().String(),
			Auth:          "shuriko-ephemeral-secret",
			ServerName:    "hy2.test.local",
			CertPinSHA256: pinHex,
		},
	}, dev, protector)

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if err := runner.Start(ctx); err != nil {
		t.Fatalf("hysteria2 runner Start: %v", err)
	}
	if err := runner.Close(); err != nil {
		t.Fatalf("hysteria2 runner Close: %v", err)
	}
}
