package hysteria2

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/internal/testutil"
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

func TestBuildClientConfigOptionsAndErrors(t *testing.T) {
	t.Run("invalid server address", func(t *testing.T) {
		_, err := BuildClientConfig(&api.Hysteria2Config{
			ServerAddress: "not-a-host-port",
			Auth:          "sec",
			ServerName:    "hy2.test.local",
		}, nil, false)
		if err == nil || !strings.Contains(err.Error(), "resolve hysteria2 server address") {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("mobile windows, bandwidth math, and cert pin normalization", func(t *testing.T) {
		cert, pinHex := testutil.TempKeys.GenerateSelfSignedCert(t, "hy2.test.local")
		// Format pin as uppercase colon-separated pairs to test normalization.
		var colonPairs []string
		for i := 0; i < len(pinHex); i += 2 {
			colonPairs = append(colonPairs, strings.ToUpper(pinHex[i:i+2]))
		}
		colonPin := strings.Join(colonPairs, ":")

		hyCfg, err := BuildClientConfig(&api.Hysteria2Config{
			ServerAddress: "127.0.0.1:443",
			Auth:          "auth-secret",
			ServerName:    "hy2.test.local",
			CertPinSHA256: colonPin,
			UpMbps:        16,
			DownMbps:      80,
		}, &testutil.FakeProtector{}, true)
		if err != nil {
			t.Fatalf("BuildClientConfig: %v", err)
		}

		if hyCfg.QUICConfig.InitialStreamReceiveWindow != 512*1024 ||
			hyCfg.QUICConfig.MaxStreamReceiveWindow != 1024*1024 ||
			hyCfg.QUICConfig.InitialConnectionReceiveWindow != 1024*1024 ||
			hyCfg.QUICConfig.MaxConnectionReceiveWindow != 2*1024*1024 {
			t.Fatalf("unexpected mobile QUIC windows: %+v", hyCfg.QUICConfig)
		}
		if hyCfg.BandwidthConfig.MaxTx != 16*1000*1000/8 || hyCfg.BandwidthConfig.MaxRx != 80*1000*1000/8 {
			t.Fatalf("unexpected bandwidth config: %+v", hyCfg.BandwidthConfig)
		}
		if !hyCfg.TLSConfig.InsecureSkipVerify || hyCfg.TLSConfig.VerifyPeerCertificate == nil {
			t.Fatal("expected pin mode to configure VerifyPeerCertificate")
		}
		if err := hyCfg.TLSConfig.VerifyPeerCertificate(nil, nil); err == nil {
			t.Fatal("expected empty rawCerts to fail")
		}
		if err := hyCfg.TLSConfig.VerifyPeerCertificate([][]byte{cert.Certificate[0]}, nil); err != nil {
			t.Fatalf("expected matching cert pin to pass: %v", err)
		}
		wrongDER := []byte("different-cert")
		wrongSum := sha256.Sum256(wrongDER)
		if hex.EncodeToString(wrongSum[:]) == pinHex {
			t.Fatal("unexpected hash collision")
		}
		if err := hyCfg.TLSConfig.VerifyPeerCertificate([][]byte{wrongDER}, nil); err == nil {
			t.Fatal("expected mismatched cert pin to fail")
		}
	})
}

func TestProtectedUDPFactoryRejection(t *testing.T) {
	f := &protectedUDPFactory{protector: &testutil.FakeProtector{Reject: true}}
	pc, err := f.New(nil)
	if err == nil {
		_ = pc.Close()
		t.Fatal("expected protectedUDPFactory.New to fail when SocketProtector rejects")
	}
}

func TestRunnerErrorsAndIdempotency(t *testing.T) {
	r, err := NewRunner(&api.StartConfig{Protocol: api.ProtocolHysteria2}, nil)
	if err != nil {
		t.Fatalf("NewRunner: %v", err)
	}
	if rx, tx := r.Stats(); rx != 0 || tx != 0 {
		t.Fatalf("pre-start Stats = (%d, %d), want (0, 0)", rx, tx)
	}
	if err := r.Start(context.Background()); err == nil || !strings.Contains(err.Error(), "missing hysteria2 config") {
		t.Fatalf("unexpected error: %v", err)
	}
	if err := r.Close(); err != nil {
		t.Fatalf("first Close: %v", err)
	}
	if err := r.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
}

type fakeHyUDPConn struct {
	recvData []byte
	recvAddr string
	recvErr  error
	sendErr  error
	closeErr error
	sent     [][]byte
	sentAddr []string
	closed   atomic.Int32
}

func (f *fakeHyUDPConn) Receive() ([]byte, string, error) {
	if f.recvErr != nil {
		return nil, "", f.recvErr
	}
	return f.recvData, f.recvAddr, nil
}

func (f *fakeHyUDPConn) Send(data []byte, addr string) error {
	if f.sendErr != nil {
		return f.sendErr
	}
	cp := make([]byte, len(data))
	copy(cp, data)
	f.sent = append(f.sent, cp)
	f.sentAddr = append(f.sentAddr, addr)
	return nil
}

func (f *fakeHyUDPConn) Close() error {
	f.closed.Add(1)
	return f.closeErr
}

func TestHyUDPNetConn(t *testing.T) {
	fake := &fakeHyUDPConn{recvData: []byte("dns-reply"), recvAddr: "1.1.1.1:53"}
	c := &hyUDPNetConn{udp: fake, targetAddr: "1.1.1.1:53"}

	if _, err := c.Write([]byte("dns-query")); err != nil {
		t.Fatalf("Write: %v", err)
	}
	if len(fake.sent) != 1 || string(fake.sent[0]) != "dns-query" || fake.sentAddr[0] != "1.1.1.1:53" {
		t.Fatalf("unexpected sent datagrams: %+v %+v", fake.sent, fake.sentAddr)
	}

	buf := make([]byte, 32)
	n, err := c.Read(buf)
	if err != nil {
		t.Fatalf("Read: %v", err)
	}
	if string(buf[:n]) != "dns-reply" {
		t.Fatalf("Read got %q, want dns-reply", string(buf[:n]))
	}

	if c.LocalAddr() == nil || c.RemoteAddr() == nil {
		t.Fatal("expected non-nil LocalAddr and RemoteAddr")
	}
	if err := c.SetDeadline(time.Now()); err != nil {
		t.Fatalf("SetDeadline: %v", err)
	}
	if err := c.SetReadDeadline(time.Now()); err != nil {
		t.Fatalf("SetReadDeadline: %v", err)
	}
	if err := c.SetWriteDeadline(time.Now()); err != nil {
		t.Fatalf("SetWriteDeadline: %v", err)
	}

	if err := c.Close(); err != nil {
		t.Fatalf("first Close: %v", err)
	}
	if err := c.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
	if fake.closed.Load() != 1 {
		t.Fatalf("expected underlying udp.Close once, got %d", fake.closed.Load())
	}

	fakeErr := &fakeHyUDPConn{recvErr: errors.New("recv err"), sendErr: errors.New("send err")}
	cErr := &hyUDPNetConn{udp: fakeErr, targetAddr: "1.1.1.1:53"}
	if _, err := cErr.Write([]byte("x")); err == nil {
		t.Fatal("expected Write error")
	}
	if _, err := cErr.Read(buf); err == nil {
		t.Fatal("expected Read error")
	}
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

	// 1b. Local UDP echo server (target behind Hysteria 2).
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

	// 2. Local Hysteria 2 server on ephemeral UDP port.
	cert, pinHex := testutil.TempKeys.GenerateSelfSignedCert(t, "hy2.test.local")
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
	protector := &testutil.FakeProtector{}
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

	if protector.Calls() == 0 {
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

	// 3b. Verify hyTunnelDialer DialUDP end-to-end.
	dialer := &hyTunnelDialer{client: c}
	uStream, err := dialer.DialUDP(context.Background(), udpEchoConn.LocalAddr().String())
	if err != nil {
		t.Fatalf("DialUDP: %v", err)
	}
	defer uStream.Close()
	udpMsg := []byte("hello-shuriko-hy2-udp")
	if _, err := uStream.Write(udpMsg); err != nil {
		t.Fatalf("UDP write: %v", err)
	}
	udpGot := make([]byte, 128)
	un, err := uStream.Read(udpGot)
	if err != nil {
		t.Fatalf("UDP read: %v", err)
	}
	if !bytes.Equal(udpGot[:un], udpMsg) {
		t.Fatalf("UDP echo mismatch: got %q want %q", udpGot[:un], udpMsg)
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
