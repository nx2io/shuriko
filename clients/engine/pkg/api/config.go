package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// Protocol identifies a VPN transport protocol supported by the engine.
type Protocol string

const (
	ProtocolWireGuard Protocol = "wireguard"
	ProtocolVLESS     Protocol = "vless"
	ProtocolHysteria2 Protocol = "hysteria2"
)

// StartConfig is the narrow, sanitized JSON configuration passed from
// Android, iOS, or Desktop clients into the unified Go engine.
// Sensitive fields (keys, UUIDs, auth tokens) must never be logged.
type StartConfig struct {
	Protocol Protocol `json:"protocol"`

	// TunFD is an OS-provided TUN file descriptor (Android VpnService / iOS utun).
	// When TunFD < 0, the engine creates a desktop TUN device using TunName.
	TunFD   int    `json:"tun_fd"`
	TunName string `json:"tun_name,omitempty"`

	// Local interface parameters.
	LocalAddress string   `json:"local_address"`
	DNS          []string `json:"dns"`
	MTU          int      `json:"mtu"`

	// MobileMemoryMode applies strict iOS/Android GC limits (28 MiB / GOGC=20).
	MobileMemoryMode bool `json:"mobile_memory_mode,omitempty"`

	// Protocol-specific sections (exactly one populated matching Protocol).
	WireGuard *WireGuardConfig `json:"wireguard,omitempty"`
	VLESS     *VLESSConfig     `json:"vless,omitempty"`
	Hysteria2 *Hysteria2Config `json:"hysteria2,omitempty"`
}

// WireGuardConfig configures a direct L3 wireguard-go tunnel on the TUN device.
type WireGuardConfig struct {
	PrivateKeyBase64 string   `json:"private_key"`
	PeerPublicKey    string   `json:"peer_public_key"`
	Endpoint         string   `json:"endpoint"`
	AllowedIPs       []string `json:"allowed_ips,omitempty"`
	KeepaliveSeconds int      `json:"keepalive_seconds,omitempty"`
}

// VLESSConfig configures a VLESS + REALITY + xtls-rprx-vision TCP 443 tunnel.
type VLESSConfig struct {
	ServerAddress   string `json:"server_address"` // host:port (typically ip:443)
	UUID            string `json:"uuid"`
	Flow            string `json:"flow,omitempty"` // default "xtls-rprx-vision"
	ServerName      string `json:"server_name"`    // REALITY SNI camouflage host
	PublicKeyBase64 string `json:"public_key"`     // base64url (raw or std) 32-byte X25519 key
	ShortIDHex      string `json:"short_id"`       // 0..16 hex chars
	Fingerprint     string `json:"fingerprint,omitempty"`
}

// Hysteria2Config configures a Hysteria 2 QUIC/UDP 443 tunnel.
type Hysteria2Config struct {
	ServerAddress string `json:"server_address"` // host:port (typically ip:443)
	Auth          string `json:"auth"`           // ephemeral session secret
	ServerName    string `json:"server_name"`    // TLS SNI (required)
	CertPinSHA256 string `json:"cert_pin_sha256,omitempty"`
	UpMbps        uint64 `json:"up_mbps,omitempty"`
	DownMbps      uint64 `json:"down_mbps,omitempty"`
	Insecure      bool   `json:"insecure,omitempty"` // test-only; production uses ACME or pin
}

// StatsSnapshot is returned by EngineController.GetStatsJSON().
type StatsSnapshot struct {
	Running  bool     `json:"running"`
	Protocol Protocol `json:"protocol,omitempty"`
	TunName  string   `json:"tun_name,omitempty"`
	RxBytes  uint64   `json:"rx_bytes"`
	TxBytes  uint64   `json:"tx_bytes"`
	Switches uint64   `json:"switches"`
}

// ParseStartConfig parses and validates a JSON configuration payload.
func ParseStartConfig(raw string) (*StartConfig, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, errors.New("engine config is empty")
	}
	var cfg StartConfig
	if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
		return nil, fmt.Errorf("invalid engine config json: %w", err)
	}
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	return &cfg, nil
}

// Validate checks required fields and applies safe defaults.
func (c *StartConfig) Validate() error {
	if c.MTU <= 0 {
		c.MTU = 1280
	}
	if c.MTU < 576 || c.MTU > 9000 {
		return fmt.Errorf("mtu out of bounds: %d", c.MTU)
	}
	if strings.TrimSpace(c.LocalAddress) == "" {
		c.LocalAddress = "10.0.0.2/32"
	}
	if len(c.DNS) == 0 {
		c.DNS = []string{"1.1.1.1", "1.0.0.1"}
	}

	switch c.Protocol {
	case ProtocolWireGuard:
		if c.WireGuard == nil {
			return errors.New("wireguard config is required")
		}
		if strings.TrimSpace(c.WireGuard.PrivateKeyBase64) == "" ||
			strings.TrimSpace(c.WireGuard.PeerPublicKey) == "" ||
			strings.TrimSpace(c.WireGuard.Endpoint) == "" {
			return errors.New("wireguard private_key, peer_public_key, and endpoint are required")
		}
		if len(c.WireGuard.AllowedIPs) == 0 {
			c.WireGuard.AllowedIPs = []string{"0.0.0.0/0", "::/0"}
		}
		if c.WireGuard.KeepaliveSeconds <= 0 {
			c.WireGuard.KeepaliveSeconds = 25
		}
	case ProtocolVLESS:
		if c.VLESS == nil {
			return errors.New("vless config is required")
		}
		if strings.TrimSpace(c.VLESS.ServerAddress) == "" ||
			strings.TrimSpace(c.VLESS.UUID) == "" ||
			strings.TrimSpace(c.VLESS.ServerName) == "" ||
			strings.TrimSpace(c.VLESS.PublicKeyBase64) == "" {
			return errors.New("vless server_address, uuid, server_name, and public_key are required")
		}
		if strings.TrimSpace(c.VLESS.Flow) == "" {
			c.VLESS.Flow = "xtls-rprx-vision"
		}
		if strings.TrimSpace(c.VLESS.Fingerprint) == "" {
			c.VLESS.Fingerprint = "chrome"
		}
	case ProtocolHysteria2:
		if c.Hysteria2 == nil {
			return errors.New("hysteria2 config is required")
		}
		if strings.TrimSpace(c.Hysteria2.ServerAddress) == "" ||
			strings.TrimSpace(c.Hysteria2.Auth) == "" ||
			strings.TrimSpace(c.Hysteria2.ServerName) == "" {
			return errors.New("hysteria2 server_address, auth, and server_name are required")
		}
	default:
		return fmt.Errorf("unsupported protocol: %q", c.Protocol)
	}
	return nil
}
