//go:build darwin

package main

import (
	"errors"
	"fmt"
	"net"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"dev.shuriko.vpn/engine/pkg/api"
)

const (
	darwinHelperLabel = "dev.shuriko.vpn.helper"
	darwinHelperPath  = "/Library/PrivilegedHelperTools/dev.shuriko.vpn.helper"
	darwinPlistPath   = "/Library/LaunchDaemons/dev.shuriko.vpn.helper.plist"
)

type darwinRouteState struct {
	defaultGW     string
	defaultDev    string
	dnsService    string
	originalDNS   []string
	dnsWasEmpty   bool
	dnsConfigured bool
}

func runHelperPlatform(srv *helperServer, opts platformOptions) {
	if opts.install {
		if err := installDarwinDaemon(opts); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if opts.socket == "" || opts.ownerUID < 0 || opts.ownerGID < 0 {
		fmt.Fprintln(os.Stderr, "macOS helper requires --socket, --owner-uid and --owner-gid")
		os.Exit(2)
	}
	if os.Geteuid() != 0 {
		fmt.Fprintln(os.Stderr, "macOS helper must run as root")
		os.Exit(1)
	}
	_ = os.Remove(opts.socket)
	ln, err := net.Listen("unix", opts.socket)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := os.Chown(opts.socket, opts.ownerUID, opts.ownerGID); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err := os.Chmod(opts.socket, 0o600); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigCh
		srv.cleanupAll()
		ln.Close()
		os.Exit(0)
	}()
	defer os.Remove(opts.socket)
	for {
		conn, err := ln.Accept()
		if err != nil {
			srv.cleanupAll()
			return
		}
		srv.serve(conn, conn)
		conn.Close()
	}
}

func installDarwinDaemon(opts platformOptions) error {
	if os.Geteuid() != 0 {
		return errors.New("installing the macOS helper requires administrator privileges")
	}
	if opts.ownerUID < 0 || opts.ownerGID < 0 {
		return errors.New("installing the macOS helper requires owner uid and gid")
	}
	src, err := os.Executable()
	if err != nil {
		return err
	}
	_, _ = runCmd("", "launchctl", "bootout", "system/"+darwinHelperLabel)
	if err := copyExecutable(src, darwinHelperPath, 0o755); err != nil {
		return err
	}
	plist := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>%s</string>
<key>ProgramArguments</key><array>
<string>%s</string><string>--service</string>
<string>--socket</string><string>%s</string>
<string>--owner-uid</string><string>%d</string>
<string>--owner-gid</string><string>%d</string>
</array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>/dev/null</string>
<key>StandardErrorPath</key><string>/dev/null</string>
</dict></plist>`, darwinHelperLabel, darwinHelperPath, darwinSocketPath(opts.ownerUID), opts.ownerUID, opts.ownerGID)
	if err := os.WriteFile(darwinPlistPath, []byte(plist), 0o644); err != nil {
		return err
	}
	if err := os.Chown(darwinPlistPath, 0, 0); err != nil {
		return err
	}
	if _, err := runCmd("", "launchctl", "bootstrap", "system", darwinPlistPath); err != nil {
		return fmt.Errorf("start macOS helper: %w", err)
	}
	return nil
}

func darwinSocketPath(uid int) string {
	return filepath.Join("/var/run", "shuriko-helper-"+strconv.Itoa(uid)+".sock")
}

func applyPlatformNftables(_ string) error { return errPlatformUnsupported }

func configurePlatformTunRoutes(tunName string, cfg *api.StartConfig, serverIP string) (*netRouteState, error) {
	gw, dev, err := detectDarwinDefaultRoute()
	if err != nil {
		return nil, err
	}
	localIP := strings.Split(strings.TrimSpace(cfg.LocalAddress), "/")[0]
	if net.ParseIP(localIP) == nil || net.ParseIP(localIP).To4() == nil {
		localIP = "10.8.0.2"
	}
	for i := 0; i < 20; i++ {
		if _, err := runCmd("", "ifconfig", tunName); err == nil {
			break
		} else if i == 19 {
			return nil, fmt.Errorf("TUN interface %s was not created", tunName)
		}
		time.Sleep(100 * time.Millisecond)
	}
	if _, err := runCmd("", "ifconfig", tunName, "mtu", fmt.Sprintf("%d", cfg.MTU)); err != nil {
		return nil, err
	}
	if _, err := runCmd("", "ifconfig", tunName, "inet", localIP, localIP, "netmask", "255.255.255.255", "up"); err != nil {
		return nil, fmt.Errorf("assign macOS TUN address: %w", err)
	}
	state := &netRouteState{tunName: tunName, serverIP: serverIP, data: &darwinRouteState{defaultGW: gw, defaultDev: dev}}
	if serverIP != "" {
		if _, err := runCmd("", "route", "-n", "add", "-host", serverIP, gw, "-ifp", dev); err != nil {
			return nil, fmt.Errorf("add macOS server bypass: %w", err)
		}
	}
	if _, err := runCmd("", "route", "-n", "add", "-net", "0.0.0.0/1", "-interface", tunName); err != nil {
		teardownPlatformRoutes(state)
		return nil, err
	}
	if _, err := runCmd("", "route", "-n", "add", "-net", "128.0.0.0/1", "-interface", tunName); err != nil {
		teardownPlatformRoutes(state)
		return nil, err
	}
	if err := configureDarwinDNS(state, filterIPv4DNS(cfg.DNS)); err != nil {
		teardownPlatformRoutes(state)
		return nil, err
	}
	return state, nil
}

func detectDarwinDefaultRoute() (gw, dev string, err error) {
	out, err := runCmd("", "route", "-n", "get", "default")
	if err != nil {
		return "", "", err
	}
	return parseDarwinDefaultRoute(out)
}

func parseDarwinDefaultRoute(out string) (gw, dev string, err error) {
	for _, line := range strings.Split(out, "\n") {
		fields := strings.Fields(line)
		if len(fields) != 2 {
			continue
		}
		switch fields[0] {
		case "gateway:":
			gw = fields[1]
		case "interface:":
			dev = fields[1]
		}
	}
	if gw == "" || dev == "" {
		return "", "", errors.New("no IPv4 default gateway found")
	}
	return gw, dev, nil
}

func configureDarwinDNS(state *netRouteState, dns []string) error {
	routeState := state.data.(*darwinRouteState)
	service, err := darwinServiceForDevice(routeState.defaultDev)
	if err != nil {
		return err
	}
	old, err := runCmd("", "networksetup", "-getdnsservers", service)
	if err != nil {
		return err
	}
	var original []string
	for _, line := range strings.Split(old, "\n") {
		if ip := net.ParseIP(strings.TrimSpace(line)); ip != nil {
			original = append(original, ip.String())
		}
	}
	routeState.dnsService = service
	routeState.originalDNS = original
	routeState.dnsWasEmpty = len(original) == 0
	args := append([]string{"-setdnsservers", service}, dns...)
	if _, err := runCmd("", "networksetup", args...); err != nil {
		return fmt.Errorf("set macOS DNS: %w", err)
	}
	routeState.dnsConfigured = true
	flushDarwinDNS()
	return nil
}

// flushDarwinDNS makes mDNSResponder drop answers from the previous DNS servers.
func flushDarwinDNS() {
	_, _ = runCmd("", "dscacheutil", "-flushcache")
	_, _ = runCmd("", "killall", "-HUP", "mDNSResponder")
}

func darwinServiceForDevice(device string) (string, error) {
	out, err := runCmd("", "networksetup", "-listallhardwareports")
	if err != nil {
		return "", err
	}
	return parseDarwinServiceForDevice(out, device)
}

func parseDarwinServiceForDevice(out, device string) (string, error) {
	var service string
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "Hardware Port: ") {
			service = strings.TrimPrefix(line, "Hardware Port: ")
		} else if line == "Device: "+device && service != "" {
			return service, nil
		}
	}
	return "", fmt.Errorf("no macOS network service found for %s", device)
}

func teardownPlatformRoutes(state *netRouteState) {
	routeState, _ := state.data.(*darwinRouteState)
	if routeState != nil && routeState.dnsConfigured {
		args := []string{"-setdnsservers", routeState.dnsService}
		if routeState.dnsWasEmpty {
			args = append(args, "Empty")
		} else {
			args = append(args, routeState.originalDNS...)
		}
		_, _ = runCmd("", "networksetup", args...)
		flushDarwinDNS()
	}
	_, _ = runCmd("", "route", "-n", "delete", "-net", "0.0.0.0/1", "-interface", state.tunName)
	_, _ = runCmd("", "route", "-n", "delete", "-net", "128.0.0.0/1", "-interface", state.tunName)
	if routeState != nil && state.serverIP != "" {
		_, _ = runCmd("", "route", "-n", "delete", "-host", state.serverIP, routeState.defaultGW)
	}
}
