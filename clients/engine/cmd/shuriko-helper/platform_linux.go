//go:build linux

package main

import (
	"errors"
	"fmt"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"dev.shuriko.vpn/engine/pkg/api"
)

type linuxRouteState struct {
	defaultGW     string
	defaultDev    string
	dnsConfigured bool
}

func runHelperPlatform(srv *helperServer, _ platformOptions) {
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigCh
		srv.cleanupAll()
		os.Exit(0)
	}()
	srv.serve(os.Stdin, os.Stdout)
	srv.cleanupAll()
}

func applyPlatformNftables(rules string) error {
	_, err := runCmd(rules, "nft", "-f", "-")
	return err
}

func configurePlatformTunRoutes(tunName string, cfg *api.StartConfig, serverIP string) (*netRouteState, error) {
	tunName = sanitizeIface(tunName)
	localAddr := strings.TrimSpace(cfg.LocalAddress)
	if localAddr == "" || localAddr == "10.0.0.2/32" {
		localAddr = "10.8.0.2/24"
	}
	if !strings.Contains(localAddr, "/") {
		localAddr += "/24"
	}
	gw, dev, err := detectDefaultRoute()
	if err != nil {
		return nil, fmt.Errorf("detect default route: %w", err)
	}

	var linkUpErr error
	for i := 0; i < 20; i++ {
		if _, checkErr := runCmd("", "ip", "link", "show", "dev", tunName); checkErr == nil {
			linkUpErr = nil
			break
		}
		linkUpErr = fmt.Errorf("tun device %s not found after 2s", tunName)
		time.Sleep(100 * time.Millisecond)
	}
	if linkUpErr != nil {
		return nil, linkUpErr
	}
	if _, err := runCmd("", "ip", "link", "set", "dev", tunName, "mtu", fmt.Sprintf("%d", cfg.MTU), "up"); err != nil {
		return nil, fmt.Errorf("bring up %s: %w", tunName, err)
	}
	if _, err := runCmd("", "ip", "addr", "replace", localAddr, "dev", tunName); err != nil {
		return nil, fmt.Errorf("assign address to %s: %w", tunName, err)
	}

	state := &netRouteState{
		tunName:  tunName,
		serverIP: serverIP,
		data:     &linuxRouteState{defaultGW: gw, defaultDev: dev},
	}
	if serverIP != "" {
		if _, err := runCmd("", "ip", "route", "replace", serverIP+"/32", "via", gw, "dev", dev); err != nil {
			return nil, fmt.Errorf("add server bypass route: %w", err)
		}
	}
	if _, err := runCmd("", "ip", "route", "replace", "0.0.0.0/1", "dev", tunName); err != nil {
		teardownPlatformRoutes(state)
		return nil, fmt.Errorf("add lower split route: %w", err)
	}
	if _, err := runCmd("", "ip", "route", "replace", "128.0.0.0/1", "dev", tunName); err != nil {
		teardownPlatformRoutes(state)
		return nil, fmt.Errorf("add upper split route: %w", err)
	}

	ipv4DNS := filterIPv4DNS(cfg.DNS)
	args := append([]string{"dns", tunName}, ipv4DNS...)
	linuxState := state.data.(*linuxRouteState)
	if _, err := runCmd("", "resolvectl", args...); err == nil {
		_, _ = runCmd("", "resolvectl", "domain", tunName, "~.")
		linuxState.dnsConfigured = true
	} else {
		var lines []string
		for _, d := range ipv4DNS {
			lines = append(lines, "nameserver "+d)
		}
		if _, rerr := runCmd(strings.Join(lines, "\n")+"\n", "resolvconf", "-a", tunName, "-m", "0", "-x"); rerr == nil {
			linuxState.dnsConfigured = true
		}
	}
	return state, nil
}

func teardownPlatformRoutes(state *netRouteState) {
	linuxState, _ := state.data.(*linuxRouteState)
	if linuxState != nil && linuxState.dnsConfigured {
		_, _ = runCmd("", "resolvectl", "revert", state.tunName)
		_, _ = runCmd("", "resolvconf", "-d", state.tunName)
	}
	_, _ = runCmd("", "ip", "route", "del", "0.0.0.0/1", "dev", state.tunName)
	_, _ = runCmd("", "ip", "route", "del", "128.0.0.0/1", "dev", state.tunName)
	if linuxState != nil && state.serverIP != "" {
		_, _ = runCmd("", "ip", "route", "del", state.serverIP+"/32", "via", linuxState.defaultGW, "dev", linuxState.defaultDev)
	}
}

func detectDefaultRoute() (gw, dev string, err error) {
	out, err := runCmd("", "ip", "-4", "route", "show", "default")
	if err != nil {
		return "", "", err
	}
	return parseDefaultRouteLine(out)
}

func parseDefaultRouteLine(out string) (gw, dev string, err error) {
	for _, line := range strings.Split(out, "\n") {
		fields := strings.Fields(line)
		for i := 0; i < len(fields)-1; i++ {
			switch fields[i] {
			case "via":
				if gw == "" {
					gw = fields[i+1]
				}
			case "dev":
				if dev == "" {
					dev = fields[i+1]
				}
			}
		}
		if gw != "" && dev != "" {
			return gw, dev, nil
		}
	}
	return "", "", errors.New("no IPv4 default gateway found")
}
