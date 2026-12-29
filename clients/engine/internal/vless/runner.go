package vless

import (
	"context"
	"errors"
	"fmt"
	"net"
	"strings"
	"sync"

	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/pkg/api"
)

// Dialer dials VLESS + REALITY (+ xtls-rprx-vision for TCP) connections.
type Dialer struct {
	cfg       *api.VLESSConfig
	uuid      [16]byte
	protector api.SocketProtector
}

// NewDialer validates cfg and returns a reusable VLESS + REALITY dialer.
func NewDialer(cfg *api.VLESSConfig, protector api.SocketProtector) (*Dialer, error) {
	if cfg == nil {
		return nil, errors.New("vless config is required")
	}
	uuid, err := ParseUUID(cfg.UUID)
	if err != nil {
		return nil, err
	}
	return &Dialer{
		cfg:       cfg,
		uuid:      uuid,
		protector: protector,
	}, nil
}

// DialTCP opens a REALITY-authenticated VLESS v0 TCP stream (with xtls-rprx-vision when configured).
func (d *Dialer) DialTCP(ctx context.Context, destAddr string) (net.Conn, error) {
	rc, err := DialREALITY(ctx, d.cfg, d.protector)
	if err != nil {
		return nil, err
	}
	reqHdr, err := EncodeRequestHeader(d.uuid, cmdTCP, destAddr, d.cfg.Flow)
	if err != nil {
		_ = rc.Close()
		return nil, err
	}
	if d.cfg.Flow == "xtls-rprx-vision" {
		return NewVisionConn(rc, d.uuid, reqHdr), nil
	}
	return &plainVLESSConn{
		Conn:       rc.TLSConn(),
		pendingHdr: reqHdr,
	}, nil
}

// DialUDP opens a REALITY-authenticated VLESS v0 length-framed UDP tunnel for destAddr.
func (d *Dialer) DialUDP(ctx context.Context, destAddr string) (net.Conn, error) {
	rc, err := DialREALITY(ctx, d.cfg, d.protector)
	if err != nil {
		return nil, err
	}
	reqHdr, err := EncodeRequestHeader(d.uuid, cmdUDP, destAddr, "")
	if err != nil {
		_ = rc.Close()
		return nil, err
	}
	return newUDPConn(rc.TLSConn(), reqHdr), nil
}

type plainVLESSConn struct {
	net.Conn
	pendingHdr []byte
	readResp   bool
}

func (c *plainVLESSConn) Write(p []byte) (int, error) {
	if len(c.pendingHdr) > 0 {
		combined := make([]byte, 0, len(c.pendingHdr)+len(p))
		combined = append(combined, c.pendingHdr...)
		combined = append(combined, p...)
		c.pendingHdr = nil
		if _, err := c.Conn.Write(combined); err != nil {
			return 0, err
		}
		return len(p), nil
	}
	return c.Conn.Write(p)
}

func (c *plainVLESSConn) Read(p []byte) (int, error) {
	if !c.readResp {
		if err := ReadResponseHeader(c.Conn); err != nil {
			return 0, err
		}
		c.readResp = true
	}
	return c.Conn.Read(p)
}

// Runner bridges gVisor L3 packets to a VLESS + REALITY + Vision upstream.
type Runner struct {
	cfg       *api.StartConfig
	protector api.SocketProtector
	dev       tun.PacketDevice

	mu     sync.Mutex
	stack  *tun.Netstack
	closed bool
}

// NewRunner constructs a VLESS + REALITY Runner for StartConfig.
func NewRunner(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
	return &Runner{
		cfg:       cfg,
		protector: protector,
	}, nil
}

// NewRunnerWithDevice constructs a VLESS Runner bound to an explicit PacketDevice (for tests).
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

	if r.cfg.VLESS == nil {
		return errors.New("missing vless config")
	}
	dialer, err := NewDialer(r.cfg.VLESS, r.protector)
	if err != nil {
		return err
	}

	// The host can protect sockets but not name lookups. A lookup would enter the tunnel
	// that is waiting for it, so the tunnel would look connected and pass no traffic.
	if r.protector != nil && !hasNumericHost(r.cfg.VLESS.ServerAddress) {
		return errors.New("vless server_address must be an IP address when sockets are protected")
	}

	if r.dev == nil {
		opened, err := tun.Open(tun.OpenConfig{
			TunFD:   r.cfg.TunFD,
			TunName: r.cfg.TunName,
			MTU:     r.cfg.MTU,
		})
		if err != nil {
			return fmt.Errorf("vless open tun: %w", err)
		}
		r.dev = opened
	}

	ns, err := tun.StartNetstack(ctx, r.dev, dialer, tun.NetstackConfig{
		MTU:        r.cfg.MTU,
		MobileMode: r.cfg.MobileMemoryMode,
		DNSServers: r.cfg.DNS,
	})
	if err != nil {
		return fmt.Errorf("vless netstack: %w", err)
	}
	r.stack = ns
	return nil
}

func hasNumericHost(addr string) bool {
	host, _, err := net.SplitHostPort(strings.TrimSpace(addr))
	return err == nil && net.ParseIP(host) != nil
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
	if r.stack != nil {
		err := r.stack.Close()
		r.stack = nil
		return err
	}
	return nil
}
