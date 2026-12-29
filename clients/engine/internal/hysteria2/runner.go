package hysteria2

import (
	"context"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"strings"
	"sync"
	"time"

	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/pkg/api"
	hyclient "github.com/apernet/hysteria/core/v2/client"
)

// Runner bridges gVisor L3 packets to a Hysteria 2 (UDP 443 QUIC) upstream.
type Runner struct {
	cfg       *api.StartConfig
	protector api.SocketProtector
	dev       tun.PacketDevice

	mu     sync.Mutex
	client hyclient.Client
	stack  *tun.Netstack
	closed bool
}

// NewRunner constructs a Hysteria 2 runner for the given StartConfig.
func NewRunner(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
	return &Runner{
		cfg:       cfg,
		protector: protector,
	}, nil
}

// NewRunnerWithDevice constructs a Hysteria 2 runner bound to an explicit PacketDevice (for tests).
func NewRunnerWithDevice(cfg *api.StartConfig, dev tun.PacketDevice, protector api.SocketProtector) *Runner {
	return &Runner{
		cfg:       cfg,
		protector: protector,
		dev:       dev,
	}
}

func (r *Runner) Start(ctx context.Context) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	if r.cfg.Hysteria2 == nil {
		return errors.New("missing hysteria2 config")
	}
	hyCfg, err := BuildClientConfig(r.cfg.Hysteria2, r.protector, r.cfg.MobileMemoryMode)
	if err != nil {
		return err
	}

	c, _, err := hyclient.NewClient(hyCfg)
	if err != nil {
		return fmt.Errorf("hysteria2 connect: %w", err)
	}
	r.client = c

	if r.dev == nil {
		opened, err := tun.Open(tun.OpenConfig{
			TunFD:   r.cfg.TunFD,
			TunName: r.cfg.TunName,
			MTU:     r.cfg.MTU,
		})
		if err != nil {
			_ = c.Close()
			r.client = nil
			return fmt.Errorf("hysteria2 open tun: %w", err)
		}
		r.dev = opened
	}

	dialer := &hyTunnelDialer{client: c}
	ns, err := tun.StartNetstack(ctx, r.dev, dialer, tun.NetstackConfig{
		MTU:        r.cfg.MTU,
		MobileMode: r.cfg.MobileMemoryMode,
		DNSServers: r.cfg.DNS,
	})
	if err != nil {
		_ = c.Close()
		r.client = nil
		return fmt.Errorf("hysteria2 netstack: %w", err)
	}
	r.stack = ns
	return nil
}

func (r *Runner) TunName() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	if named, ok := r.dev.(interface{ TunName() string }); ok {
		return named.TunName()
	}
	return r.cfg.TunName
}

func (r *Runner) Stats() (rx, tx uint64) {
	r.mu.Lock()
	ns := r.stack
	r.mu.Unlock()
	if ns == nil {
		return 0, 0
	}
	return ns.Stats()
}

func (r *Runner) Close() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return nil
	}
	r.closed = true
	var firstErr error
	if r.stack != nil {
		if err := r.stack.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
		r.stack = nil
	}
	if r.client != nil {
		if err := r.client.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
		r.client = nil
	}
	return firstErr
}

// BuildClientConfig converts Shuriko's narrow Hysteria2Config into an apernet/hysteria/core/v2 Config.
func BuildClientConfig(cfg *api.Hysteria2Config, protector api.SocketProtector, mobileMode bool) (*hyclient.Config, error) {
	udpAddr, err := net.ResolveUDPAddr("udp", strings.TrimSpace(cfg.ServerAddress))
	if err != nil {
		return nil, fmt.Errorf("resolve hysteria2 server address: %w", err)
	}

	tlsCfg := hyclient.TLSConfig{
		ServerName:         strings.TrimSpace(cfg.ServerName),
		InsecureSkipVerify: cfg.Insecure,
	}
	if pin := strings.TrimSpace(cfg.CertPinSHA256); pin != "" {
		normPin := strings.ToLower(strings.ReplaceAll(pin, ":", ""))
		// When pinning a specific leaf cert SHA-256, verify the pin directly.
		tlsCfg.InsecureSkipVerify = true
		tlsCfg.VerifyPeerCertificate = func(rawCerts [][]byte, _ [][]*x509.Certificate) error {
			if len(rawCerts) == 0 {
				return errors.New("hysteria2 server presented no certificates")
			}
			sum := sha256.Sum256(rawCerts[0])
			if hex.EncodeToString(sum[:]) != normPin {
				return errors.New("hysteria2 certificate SHA-256 pin mismatch")
			}
			return nil
		}
	}

	quicCfg := hyclient.QUICConfig{
		MaxIdleTimeout:  30 * time.Second,
		KeepAlivePeriod: 10 * time.Second,
	}
	if mobileMode {
		// Keep QUIC receive buffers compact for the iOS 50 MiB Jetsam limit.
		quicCfg.InitialStreamReceiveWindow = 512 * 1024
		quicCfg.MaxStreamReceiveWindow = 1024 * 1024
		quicCfg.InitialConnectionReceiveWindow = 1024 * 1024
		quicCfg.MaxConnectionReceiveWindow = 2 * 1024 * 1024
	}

	bwCfg := hyclient.BandwidthConfig{}
	if cfg.UpMbps > 0 {
		bwCfg.MaxTx = cfg.UpMbps * 1000 * 1000 / 8
	}
	if cfg.DownMbps > 0 {
		bwCfg.MaxRx = cfg.DownMbps * 1000 * 1000 / 8
	}

	return &hyclient.Config{
		ConnFactory:     &protectedUDPFactory{protector: protector},
		ServerAddr:      udpAddr,
		Auth:            cfg.Auth,
		TLSConfig:       tlsCfg,
		QUICConfig:      quicCfg,
		BandwidthConfig: bwCfg,
		FastOpen:        true,
	}, nil
}

type protectedUDPFactory struct {
	protector api.SocketProtector
}

func (f *protectedUDPFactory) New(_ net.Addr) (net.PacketConn, error) {
	lc := net.ListenConfig{
		Control: api.ControlFunc(f.protector),
	}
	return lc.ListenPacket(context.Background(), "udp", "")
}

type hyTunnelDialer struct {
	client hyclient.Client
}

func (d *hyTunnelDialer) DialTCP(_ context.Context, addr string) (net.Conn, error) {
	return d.client.TCP(addr)
}

func (d *hyTunnelDialer) DialUDP(_ context.Context, addr string) (net.Conn, error) {
	u, err := d.client.UDP()
	if err != nil {
		return nil, err
	}
	return &hyUDPNetConn{udp: u, targetAddr: addr}, nil
}

// hyUDPNetConn adapts Hysteria 2's HyUDPConn into a connected net.Conn for gVisor.
type hyUDPNetConn struct {
	udp        hyclient.HyUDPConn
	targetAddr string
	closed     sync.Once
}

func (c *hyUDPNetConn) Read(p []byte) (int, error) {
	data, _, err := c.udp.Receive()
	if err != nil {
		return 0, err
	}
	n := copy(p, data)
	return n, nil
}

func (c *hyUDPNetConn) Write(p []byte) (int, error) {
	if err := c.udp.Send(p, c.targetAddr); err != nil {
		return 0, err
	}
	return len(p), nil
}

func (c *hyUDPNetConn) Close() error {
	var err error
	c.closed.Do(func() {
		err = c.udp.Close()
	})
	return err
}

func (c *hyUDPNetConn) LocalAddr() net.Addr                { return &net.UDPAddr{} }
func (c *hyUDPNetConn) RemoteAddr() net.Addr               { return &net.UDPAddr{} }
func (c *hyUDPNetConn) SetDeadline(_ time.Time) error      { return nil }
func (c *hyUDPNetConn) SetReadDeadline(_ time.Time) error  { return nil }
func (c *hyUDPNetConn) SetWriteDeadline(_ time.Time) error { return nil }
