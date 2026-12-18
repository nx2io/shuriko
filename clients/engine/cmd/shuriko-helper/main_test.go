//go:build linux

package main

import (
	"testing"
)

func TestParseDefaultRouteLine(t *testing.T) {
	gw, dev, err := parseDefaultRouteLine("default via 192.168.1.1 dev wlan0 proto dhcp src 192.168.1.42 metric 600\n")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if gw != "192.168.1.1" || dev != "wlan0" {
		t.Fatalf("got gw=%q dev=%q, want 192.168.1.1 wlan0", gw, dev)
	}

	if _, _, err := parseDefaultRouteLine(""); err == nil {
		t.Fatal("expected error for empty route output")
	}
}

func TestFilterIPv4DNS(t *testing.T) {
	got := filterIPv4DNS([]string{"2606:4700:4700::1111", "1.1.1.1", "invalid", "8.8.8.8"})
	if len(got) != 2 || got[0] != "1.1.1.1" || got[1] != "8.8.8.8" {
		t.Fatalf("unexpected ipv4 dns list: %v", got)
	}

	fallback := filterIPv4DNS([]string{"2606:4700:4700::1111"})
	if len(fallback) != 2 || fallback[0] != "1.1.1.1" {
		t.Fatalf("unexpected fallback dns list: %v", fallback)
	}
}

func TestSanitizeIface(t *testing.T) {
	if got := sanitizeIface("shuriko0"); got != "shuriko0" {
		t.Fatalf("got %q", got)
	}
	if got := sanitizeIface("bad;rm -rf /"); got != "shuriko0" {
		t.Fatalf("expected sanitized fallback, got %q", got)
	}
}
