package testutil

import (
	"encoding/json"

	"dev.shuriko.vpn/engine/pkg/api"
)

// SampleConfigs holds valid minimal JSON payloads and structs for all supported protocols.
var SampleConfigs = struct {
	ValidWireGuardJSON func(tunFD int) string
	ValidVLESSJSON     func(tunFD int) string
	ValidHysteria2JSON func(tunFD int) string
}{
	ValidWireGuardJSON: func(tunFD int) string {
		b, _ := json.Marshal(api.StartConfig{
			Protocol: api.ProtocolWireGuard,
			TunFD:    tunFD,
			MTU:      1280,
			WireGuard: &api.WireGuardConfig{
				PrivateKeyBase64: TempKeys.RandomBase64(32),
				PeerPublicKey:    TempKeys.RandomBase64(32),
				Endpoint:         "127.0.0.1:51820",
				AllowedIPs:       []string{"0.0.0.0/0", "::/0"},
				KeepaliveSeconds: 25,
			},
		})
		return string(b)
	},
	ValidVLESSJSON: func(tunFD int) string {
		_, pubB64 := TempKeys.GenerateX25519Keypair()
		b, _ := json.Marshal(api.StartConfig{
			Protocol: api.ProtocolVLESS,
			TunFD:    tunFD,
			MTU:      1280,
			VLESS: &api.VLESSConfig{
				ServerAddress:   "127.0.0.1:443",
				UUID:            "11111111-2222-3333-4444-555555555555",
				Flow:            "xtls-rprx-vision",
				ServerName:      "www.microsoft.com",
				PublicKeyBase64: pubB64,
				ShortIDHex:      "a1b2c3d4",
				Fingerprint:     "chrome",
			},
		})
		return string(b)
	},
	ValidHysteria2JSON: func(tunFD int) string {
		b, _ := json.Marshal(api.StartConfig{
			Protocol: api.ProtocolHysteria2,
			TunFD:    tunFD,
			MTU:      1280,
			Hysteria2: &api.Hysteria2Config{
				ServerAddress: "127.0.0.1:443",
				Auth:          "shuriko-ephemeral-secret",
				ServerName:    "hy2.test.local",
				Insecure:      true,
			},
		})
		return string(b)
	},
}
