//go:build windows

package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"dev.shuriko.vpn/engine/pkg/api"
	winio "github.com/Microsoft/go-winio"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/mgr"
)

const windowsServiceName = "ShurikoVPNHelper"

type windowsRouteState struct {
	defaultGW      string
	defaultIfIndex int
	tunnelIfIndex  int
}

func runHelperPlatform(srv *helperServer, opts platformOptions) {
	if opts.install {
		if err := installWindowsService(opts); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if _, err := windows.StringToSid(opts.userSID); err != nil {
		fmt.Fprintln(os.Stderr, "a valid --user-sid is required")
		os.Exit(2)
	}
	handler := &windowsServiceHandler{srv: srv, userSID: opts.userSID}
	if err := svc.Run(windowsServiceName, handler); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

type windowsServiceHandler struct {
	srv     *helperServer
	userSID string
}

func (h *windowsServiceHandler) Execute(_ []string, requests <-chan svc.ChangeRequest, status chan<- svc.Status) (bool, uint32) {
	status <- svc.Status{State: svc.StartPending}
	ln, err := winio.ListenPipe(windowsPipePath(h.userSID), &winio.PipeConfig{
		SecurityDescriptor: "D:P(A;;GA;;;SY)(A;;GA;;;BA)(A;;GA;;;" + h.userSID + ")",
	})
	if err != nil {
		return true, 1
	}
	status <- svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			h.srv.serve(conn, conn)
			conn.Close()
		}
	}()
	for {
		select {
		case <-done:
			h.srv.cleanupAll()
			return true, 1
		case req := <-requests:
			if req.Cmd == svc.Stop || req.Cmd == svc.Shutdown {
				status <- svc.Status{State: svc.StopPending}
				ln.Close()
				h.srv.cleanupAll()
				<-done
				return false, 0
			}
		}
	}
}

func windowsPipePath(userSID string) string {
	return `\\.\pipe\ShurikoVPN-` + userSID
}

func installWindowsService(opts platformOptions) error {
	if _, err := windows.StringToSid(opts.userSID); err != nil {
		return errors.New("a valid Windows user SID is required")
	}
	src, err := os.Executable()
	if err != nil {
		return err
	}
	programFiles := os.Getenv("ProgramFiles")
	if programFiles == "" {
		programFiles = `C:\Program Files`
	}
	installDir := filepath.Join(programFiles, "ShurikoVPN", "Helper")
	dest := filepath.Join(installDir, "shuriko-helper.exe")

	m, err := mgr.Connect()
	if err != nil {
		return fmt.Errorf("open Windows service manager: %w", err)
	}
	defer m.Disconnect()
	if existing, err := m.OpenService(windowsServiceName); err == nil {
		_, _ = existing.Control(svc.Stop)
		for i := 0; i < 30; i++ {
			status, qerr := existing.Query()
			if qerr == nil && status.State == svc.Stopped {
				break
			}
			time.Sleep(100 * time.Millisecond)
		}
		_ = existing.Delete()
		existing.Close()
	}
	if err := copyExecutable(src, dest, 0o755); err != nil {
		return err
	}
	if err := copyExecutable(filepath.Join(filepath.Dir(src), "wintun.dll"), filepath.Join(installDir, "wintun.dll"), 0o644); err != nil {
		return fmt.Errorf("install wintun.dll: %w", err)
	}
	service, err := m.CreateService(windowsServiceName, dest, mgr.Config{
		StartType:   mgr.StartAutomatic,
		DisplayName: "Shuriko VPN Helper",
		Description: "Creates and manages Shuriko VPN tunnels without the WireGuard CLI.",
	}, "--service", "--user-sid", opts.userSID)
	if err != nil {
		return fmt.Errorf("create Windows helper service: %w", err)
	}
	defer service.Close()
	if err := service.Start(); err != nil {
		return fmt.Errorf("start Windows helper service: %w", err)
	}
	return nil
}

func applyPlatformNftables(_ string) error { return errPlatformUnsupported }

func configurePlatformTunRoutes(tunName string, cfg *api.StartConfig, serverIP string) (*netRouteState, error) {
	gw, ifIndex, err := detectWindowsDefaultRoute()
	if err != nil {
		return nil, err
	}
	var tunnelIfIndex int
	for i := 0; i < 30; i++ {
		tunnelIfIndex, err = windowsInterfaceIndex(tunName)
		if err == nil {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if err != nil {
		return nil, fmt.Errorf("find Windows TUN adapter: %w", err)
	}
	localIP, prefix := windowsLocalAddress(cfg.LocalAddress)
	mask := net.IP(net.CIDRMask(prefix, 32)).String()
	if _, err := runCmd("", "netsh", "interface", "ipv4", "set", "address", "name="+tunName, "source=static", "address="+localIP, "mask="+mask, "gateway=none"); err != nil {
		return nil, fmt.Errorf("assign Windows TUN address: %w", err)
	}
	if _, err := runCmd("", "netsh", "interface", "ipv4", "set", "interface", tunName, "mtu="+strconv.Itoa(cfg.MTU), "store=active"); err != nil {
		return nil, fmt.Errorf("set Windows TUN MTU: %w", err)
	}
	state := &netRouteState{tunName: tunName, serverIP: serverIP, data: &windowsRouteState{defaultGW: gw, defaultIfIndex: ifIndex, tunnelIfIndex: tunnelIfIndex}}
	if serverIP != "" {
		_, _ = runCmd("", "route", "DELETE", serverIP)
		if _, err := runCmd("", "route", "ADD", serverIP, "MASK", "255.255.255.255", gw, "METRIC", "1", "IF", strconv.Itoa(ifIndex)); err != nil {
			return nil, fmt.Errorf("add Windows server bypass: %w", err)
		}
	}
	if err := addWindowsSplitRoute("0.0.0.0", tunnelIfIndex); err != nil {
		teardownPlatformRoutes(state)
		return nil, err
	}
	if err := addWindowsSplitRoute("128.0.0.0", tunnelIfIndex); err != nil {
		teardownPlatformRoutes(state)
		return nil, err
	}
	dns := filterIPv4DNS(cfg.DNS)
	if _, err := runCmd("", "netsh", "interface", "ipv4", "set", "dnsservers", "name="+tunName, "source=static", "address="+dns[0], "register=none", "validate=no"); err != nil {
		teardownPlatformRoutes(state)
		return nil, fmt.Errorf("set Windows DNS: %w", err)
	}
	for i, server := range dns[1:] {
		if _, err := runCmd("", "netsh", "interface", "ipv4", "add", "dnsservers", "name="+tunName, "address="+server, "index="+strconv.Itoa(i+2), "validate=no"); err != nil {
			teardownPlatformRoutes(state)
			return nil, err
		}
	}
	return state, nil
}

func windowsLocalAddress(configured string) (string, int) {
	ip, network, err := net.ParseCIDR(strings.TrimSpace(configured))
	if err == nil && ip.To4() != nil {
		prefix, _ := network.Mask.Size()
		return ip.String(), prefix
	}
	return "10.8.0.2", 24
}

func detectWindowsDefaultRoute() (string, int, error) {
	out, err := runCmd("", "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", "Get-NetRoute -DestinationPrefix '0.0.0.0/0' | Where-Object { $_.NextHop -ne '0.0.0.0' } | Sort-Object RouteMetric | Select-Object -First 1 NextHop,InterfaceIndex | ConvertTo-Json -Compress")
	if err != nil {
		return "", 0, err
	}
	return parseWindowsDefaultRoute(out)
}

func parseWindowsDefaultRoute(out string) (string, int, error) {
	var route struct {
		NextHop        string `json:"NextHop"`
		InterfaceIndex int    `json:"InterfaceIndex"`
	}
	if err := json.Unmarshal([]byte(strings.TrimSpace(out)), &route); err != nil {
		return "", 0, fmt.Errorf("parse Windows default route: %w", err)
	}
	if net.ParseIP(route.NextHop) == nil || route.InterfaceIndex <= 0 {
		return "", 0, errors.New("no IPv4 default gateway found")
	}
	return route.NextHop, route.InterfaceIndex, nil
}

func windowsInterfaceIndex(name string) (int, error) {
	out, err := runCmd("", "powershell.exe", "-NoProfile", "-NonInteractive", "-Command", "(Get-NetAdapter -InterfaceAlias '"+sanitizeIface(name)+"' -ErrorAction Stop).ifIndex")
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(strings.TrimSpace(out))
}

func addWindowsSplitRoute(address string, ifIndex int) error {
	_, _ = runCmd("", "route", "DELETE", address, "MASK", "128.0.0.0")
	_, err := runCmd("", "route", "ADD", address, "MASK", "128.0.0.0", "0.0.0.0", "METRIC", "1", "IF", strconv.Itoa(ifIndex))
	return err
}

func teardownPlatformRoutes(state *netRouteState) {
	routeState, _ := state.data.(*windowsRouteState)
	_, _ = runCmd("", "route", "DELETE", "0.0.0.0", "MASK", "128.0.0.0")
	_, _ = runCmd("", "route", "DELETE", "128.0.0.0", "MASK", "128.0.0.0")
	if routeState != nil && state.serverIP != "" {
		_, _ = runCmd("", "route", "DELETE", state.serverIP, "MASK", "255.255.255.255", routeState.defaultGW)
	}
}
