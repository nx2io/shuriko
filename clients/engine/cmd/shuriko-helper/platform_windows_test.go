//go:build windows

package main

import "testing"

func TestParseWindowsDefaultRoute(t *testing.T) {
	gw, index, err := parseWindowsDefaultRoute(`{"NextHop":"192.168.1.1","InterfaceIndex":12}`)
	if err != nil || gw != "192.168.1.1" || index != 12 {
		t.Fatalf("got gateway=%q index=%d error=%v", gw, index, err)
	}
}

func TestWindowsLocalAddress(t *testing.T) {
	ip, prefix := windowsLocalAddress("10.8.0.2/32")
	if ip != "10.8.0.2" || prefix != 32 {
		t.Fatalf("got %s/%d", ip, prefix)
	}
	ip, prefix = windowsLocalAddress("invalid")
	if ip != "10.8.0.2" || prefix != 24 {
		t.Fatalf("fallback got %s/%d", ip, prefix)
	}
}

func TestWindowsPipeIsPerUser(t *testing.T) {
	sid := "S-1-5-21-1001"
	if got := windowsPipePath(sid); got != `\\.\pipe\ShurikoVPN-`+sid {
		t.Fatalf("unexpected pipe %q", got)
	}
}
