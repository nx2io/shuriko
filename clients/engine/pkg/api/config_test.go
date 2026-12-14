package api_test

import (
	"strings"
	"testing"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/pkg/api"
)

func TestParseStartConfigErrors(t *testing.T) {
	cases := []struct {
		name string
		raw  string
		want string
	}{
		{"empty", "", "engine config is empty"},
		{"whitespace", "   \n\t ", "engine config is empty"},
		{"invalid json", "{not json", "invalid engine config json"},
		{"unsupported protocol", `{"protocol":"openvpn"}`, "unsupported protocol"},
		{"missing wireguard section", `{"protocol":"wireguard"}`, "wireguard config is required"},
		{"missing wireguard fields", `{"protocol":"wireguard","wireguard":{"private_key":"a"}}`, "wireguard private_key, peer_public_key, and endpoint are required"},
		{"missing vless section", `{"protocol":"vless"}`, "vless config is required"},
		{"missing vless fields", `{"protocol":"vless","vless":{"server_address":"1.2.3.4:443","uuid":"u"}}`, "vless server_address, uuid, server_name, and public_key are required"},
		{"missing hysteria2 section", `{"protocol":"hysteria2"}`, "hysteria2 config is required"},
		{"missing hysteria2 fields", `{"protocol":"hysteria2","hysteria2":{"server_address":"1.2.3.4:443","auth":"sec"}}`, "hysteria2 server_address, auth, and server_name are required"},
		{"mtu below min", `{"protocol":"wireguard","mtu":575,"wireguard":{"private_key":"a","peer_public_key":"b","endpoint":"1.2.3.4:51820"}}`, "mtu out of bounds: 575"},
		{"mtu above max", `{"protocol":"wireguard","mtu":9001,"wireguard":{"private_key":"a","peer_public_key":"b","endpoint":"1.2.3.4:51820"}}`, "mtu out of bounds: 9001"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := api.ParseStartConfig(tc.raw)
			if err == nil {
				t.Fatalf("expected error containing %q, got nil", tc.want)
			}
			if !strings.Contains(err.Error(), tc.want) {
				t.Fatalf("error = %q, want substring %q", err.Error(), tc.want)
			}
		})
	}
}

func TestParseStartConfigDefaultsAndBounds(t *testing.T) {
	t.Run("wireguard defaults", func(t *testing.T) {
		cfg, err := api.ParseStartConfig(`{
			"protocol":"wireguard",
			"tun_fd":-1,
			"wireguard":{"private_key":"priv","peer_public_key":"pub","endpoint":"1.2.3.4:51820"}
		}`)
		if err != nil {
			t.Fatalf("ParseStartConfig: %v", err)
		}
		if cfg.MTU != 1280 {
			t.Fatalf("default MTU = %d, want 1280", cfg.MTU)
		}
		if cfg.LocalAddress != "10.0.0.2/32" {
			t.Fatalf("default LocalAddress = %q, want 10.0.0.2/32", cfg.LocalAddress)
		}
		if len(cfg.DNS) != 2 || cfg.DNS[0] != "1.1.1.1" || cfg.DNS[1] != "1.0.0.1" {
			t.Fatalf("default DNS = %v, want [1.1.1.1 1.0.0.1]", cfg.DNS)
		}
		if len(cfg.WireGuard.AllowedIPs) != 2 || cfg.WireGuard.AllowedIPs[0] != "0.0.0.0/0" {
			t.Fatalf("default AllowedIPs = %v", cfg.WireGuard.AllowedIPs)
		}
		if cfg.WireGuard.KeepaliveSeconds != 25 {
			t.Fatalf("default KeepaliveSeconds = %d, want 25", cfg.WireGuard.KeepaliveSeconds)
		}
	})

	t.Run("vless defaults", func(t *testing.T) {
		cfg, err := api.ParseStartConfig(`{
			"protocol":"vless",
			"mtu":576,
			"vless":{"server_address":"1.2.3.4:443","uuid":"u","server_name":"example.com","public_key":"pk"}
		}`)
		if err != nil {
			t.Fatalf("ParseStartConfig: %v", err)
		}
		if cfg.MTU != 576 {
			t.Fatalf("MTU = %d, want 576", cfg.MTU)
		}
		if cfg.VLESS.Flow != "xtls-rprx-vision" {
			t.Fatalf("default Flow = %q, want xtls-rprx-vision", cfg.VLESS.Flow)
		}
		if cfg.VLESS.Fingerprint != "chrome" {
			t.Fatalf("default Fingerprint = %q, want chrome", cfg.VLESS.Fingerprint)
		}
	})

	t.Run("hysteria2 upper mtu bound and custom fields preserved", func(t *testing.T) {
		cfg, err := api.ParseStartConfig(`{
			"protocol":"hysteria2",
			"mtu":9000,
			"local_address":"10.9.0.2/32",
			"dns":["9.9.9.9"],
			"hysteria2":{"server_address":"1.2.3.4:443","auth":"tok","server_name":"hy2.example","up_mbps":50,"down_mbps":200}
		}`)
		if err != nil {
			t.Fatalf("ParseStartConfig: %v", err)
		}
		if cfg.MTU != 9000 || cfg.LocalAddress != "10.9.0.2/32" || len(cfg.DNS) != 1 || cfg.DNS[0] != "9.9.9.9" {
			t.Fatalf("unexpected overrides: %+v", cfg)
		}
		if cfg.Hysteria2.UpMbps != 50 || cfg.Hysteria2.DownMbps != 200 {
			t.Fatalf("unexpected bandwidth config: %+v", cfg.Hysteria2)
		}
	})

	t.Run("sample configs are all valid", func(t *testing.T) {
		for _, raw := range []string{
			testutil.SampleConfigs.ValidWireGuardJSON(-1),
			testutil.SampleConfigs.ValidVLESSJSON(3),
			testutil.SampleConfigs.ValidHysteria2JSON(4),
		} {
			if _, err := api.ParseStartConfig(raw); err != nil {
				t.Fatalf("sample config invalid: %v\nraw=%s", err, raw)
			}
		}
	})
}
