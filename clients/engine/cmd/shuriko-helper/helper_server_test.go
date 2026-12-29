package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestHelperRejectsInvalidConfigBeforeTouchingNetwork(t *testing.T) {
	srv := newHelperServer()
	_, _, err := srv.handle(rpcRequest{ID: 1, Method: "start", Params: []byte(`{"config_json":"not-json"}`)})
	if err == nil || !strings.Contains(err.Error(), "invalid engine config") {
		t.Fatalf("expected invalid config error, got %v", err)
	}
	if srv.routeState != nil {
		t.Fatal("invalid config must not create route state")
	}
}

func TestHelperStatsAndShutdownDoNotRequireActiveTunnel(t *testing.T) {
	srv := newHelperServer()
	result, _, err := srv.handle(rpcRequest{ID: 1, Method: "stats"})
	if err != nil || !strings.Contains(string(result.(json.RawMessage)), `"running":false`) {
		t.Fatalf("unexpected stats result %v, %v", result, err)
	}
	_, shouldExit, err := srv.handle(rpcRequest{ID: 2, Method: "shutdown"})
	if err != nil || !shouldExit {
		t.Fatalf("shutdown should close only the current RPC stream: %v, %v", shouldExit, err)
	}
}

func TestPrepareConfigPinsServerHostnameToIPv4(t *testing.T) {
	cases := map[string]string{
		"wireguard": `{"protocol":"wireguard","tun_fd":-1,"wireguard":{"private_key":"a","peer_public_key":"b","endpoint":"localhost:51820"}}`,
		"vless":     `{"protocol":"vless","tun_fd":-1,"vless":{"server_address":"localhost:51820","uuid":"u","server_name":"camo.example","public_key":"k"}}`,
		"hysteria2": `{"protocol":"hysteria2","tun_fd":-1,"hysteria2":{"server_address":"localhost:51820","auth":"a","server_name":"camo.example"}}`,
	}
	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			cfg, pinned, serverIP, err := prepareConfig(raw)
			if err != nil {
				t.Fatal(err)
			}
			if serverIP != "127.0.0.1" || *serverEndpoint(cfg) != "127.0.0.1:51820" {
				t.Fatalf("server IP %q, endpoint %q", serverIP, *serverEndpoint(cfg))
			}
			if !strings.Contains(pinned, `"127.0.0.1:51820"`) || strings.Contains(pinned, "localhost") {
				t.Fatal("engine config still contains the server hostname")
			}
			if name != "wireguard" && !strings.Contains(pinned, `"server_name":"camo.example"`) {
				t.Fatal("pinning must preserve the TLS server name")
			}
		})
	}
}
