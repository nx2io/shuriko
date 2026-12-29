package wireguard

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"

	"dev.shuriko.vpn/engine/internal/tun"
	"dev.shuriko.vpn/engine/pkg/api"
	"golang.zx2c4.com/wireguard/conn"
	"golang.zx2c4.com/wireguard/device"
)

// Runner executes a direct L3 wireguard-go tunnel over a TUN device without gVisor.
type Runner struct {
	cfg       *api.StartConfig
	protector api.SocketProtector
	dev       tun.PacketDevice
	wgDev     *device.Device
	bind      conn.Bind
	mu        sync.Mutex
	closed    bool
}

// NewRunner creates a WireGuard Runner that opens a TUN from cfg (fd or desktop).
func NewRunner(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
	return &Runner{
		cfg:       cfg,
		protector: protector,
	}, nil
}

// NewRunnerWithDevice creates a WireGuard Runner bound to an explicit PacketDevice (for tests).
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

	if r.cfg.WireGuard == nil {
		return errors.New("missing wireguard config")
	}
	uapiConf, err := BuildUAPIConfig(r.cfg.WireGuard)
	if err != nil {
		return err
	}

	if r.dev == nil {
		opened, err := tun.Open(tun.OpenConfig{
			TunFD:   r.cfg.TunFD,
			TunName: r.cfg.TunName,
			MTU:     r.cfg.MTU,
		})
		if err != nil {
			return fmt.Errorf("wireguard open tun: %w", err)
		}
		r.dev = opened
	}

	wgTun := tun.WrapAsWGTun(r.dev, r.cfg.TunName)
	if r.bind == nil {
		r.bind = conn.NewDefaultBind()
	}
	// Zero-logging policy: silence wireguard-go completely.
	logger := device.NewLogger(device.LogLevelSilent, "")
	r.wgDev = device.NewDevice(wgTun, r.bind, logger)

	// Open and protect the sockets before the peer is known. Adding the peer sends the first
	// handshake, and from an unprotected socket it would enter this tunnel and be lost.
	if err := r.wgDev.Up(); err != nil {
		r.wgDev.Close()
		r.wgDev = nil
		return fmt.Errorf("wireguard Up: %w", err)
	}

	if r.protector != nil {
		if peeker, ok := r.bind.(conn.PeekLookAtSocketFd); ok {
			if fd4, err := peeker.PeekLookAtSocketFd4(); err == nil && fd4 >= 0 {
				_ = r.protector.Protect(int32(fd4))
			}
			if fd6, err := peeker.PeekLookAtSocketFd6(); err == nil && fd6 >= 0 {
				_ = r.protector.Protect(int32(fd6))
			}
		}
	}
	if err := r.wgDev.IpcSet(uapiConf); err != nil {
		r.wgDev.Close()
		r.wgDev = nil
		return fmt.Errorf("wireguard IpcSet: %w", err)
	}

	go func() {
		<-ctx.Done()
		_ = r.Close()
	}()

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
	wgDev := r.wgDev
	r.mu.Unlock()
	if wgDev == nil {
		return 0, 0
	}
	raw, err := wgDev.IpcGet()
	if err != nil {
		return 0, 0
	}
	for _, line := range strings.Split(raw, "\n") {
		if v, ok := strings.CutPrefix(line, "rx_bytes="); ok {
			if parsed, err := strconv.ParseUint(strings.TrimSpace(v), 10, 64); err == nil {
				rx += parsed
			}
		} else if v, ok := strings.CutPrefix(line, "tx_bytes="); ok {
			if parsed, err := strconv.ParseUint(strings.TrimSpace(v), 10, 64); err == nil {
				tx += parsed
			}
		}
	}
	return rx, tx
}

func (r *Runner) Close() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return nil
	}
	r.closed = true
	if r.wgDev != nil {
		r.wgDev.Close()
		r.wgDev = nil
	} else if r.dev != nil {
		_ = r.dev.Close()
	}
	return nil
}

// BuildUAPIConfig formats a wireguard-go UAPI string using hex-encoded keys.
func BuildUAPIConfig(cfg *api.WireGuardConfig) (string, error) {
	privHex, err := base64KeyToHex(cfg.PrivateKeyBase64)
	if err != nil {
		return "", fmt.Errorf("invalid wireguard private_key: %w", err)
	}
	pubHex, err := base64KeyToHex(cfg.PeerPublicKey)
	if err != nil {
		return "", fmt.Errorf("invalid wireguard peer_public_key: %w", err)
	}

	var b strings.Builder
	b.WriteString("private_key=")
	b.WriteString(privHex)
	b.WriteString("\nreplace_peers=true\npublic_key=")
	b.WriteString(pubHex)
	b.WriteString("\nendpoint=")
	b.WriteString(strings.TrimSpace(cfg.Endpoint))
	b.WriteByte('\n')
	for _, cidr := range cfg.AllowedIPs {
		cidr = strings.TrimSpace(cidr)
		if cidr != "" {
			b.WriteString("allowed_ip=")
			b.WriteString(cidr)
			b.WriteByte('\n')
		}
	}
	if cfg.KeepaliveSeconds > 0 {
		b.WriteString("persistent_keepalive_interval=")
		b.WriteString(strconv.Itoa(cfg.KeepaliveSeconds))
		b.WriteByte('\n')
	}
	return b.String(), nil
}

func base64KeyToHex(key string) (string, error) {
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(key))
	if err != nil {
		raw, err = base64.RawStdEncoding.DecodeString(strings.TrimSpace(key))
		if err != nil {
			return "", err
		}
	}
	if len(raw) != 32 {
		return "", fmt.Errorf("expected 32-byte Curve25519 key, got %d", len(raw))
	}
	return hex.EncodeToString(raw), nil
}
