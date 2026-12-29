//go:build darwin

package main

import "testing"

func TestParseDarwinDefaultRoute(t *testing.T) {
	gw, dev, err := parseDarwinDefaultRoute("    gateway: 192.168.1.1\n    interface: en0\n")
	if err != nil || gw != "192.168.1.1" || dev != "en0" {
		t.Fatalf("got gateway=%q device=%q error=%v", gw, dev, err)
	}
}

func TestParseDarwinServiceForDevice(t *testing.T) {
	out := "Hardware Port: Wi-Fi\nDevice: en0\n\nHardware Port: Ethernet\nDevice: en1\n"
	service, err := parseDarwinServiceForDevice(out, "en0")
	if err != nil || service != "Wi-Fi" {
		t.Fatalf("got service=%q error=%v", service, err)
	}
}

func TestDarwinSocketIsPerUser(t *testing.T) {
	if got := darwinSocketPath(501); got != "/var/run/shuriko-helper-501.sock" {
		t.Fatalf("unexpected socket %q", got)
	}
}
