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
