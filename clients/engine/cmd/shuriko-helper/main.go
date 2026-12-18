//go:build linux

package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"

	"dev.shuriko.vpn/engine/internal/hysteria2"
	"dev.shuriko.vpn/engine/internal/vless"
	"dev.shuriko.vpn/engine/internal/wireguard"
	"dev.shuriko.vpn/engine/pkg/api"
)

type rpcRequest struct {
	ID     int64           `json:"id"`
	Method string          `json:"method"`
	Params json.RawMessage `json:"params,omitempty"`
}

type rpcResponse struct {
	ID     int64  `json:"id"`
	OK     bool   `json:"ok"`
	Result any    `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

type engineStartParams struct {
	ConfigJSON string `json:"config_json"`
}

type wgUpParams struct {
	ConfigText    string `json:"config_text"`
	InterfaceName string `json:"interface_name"`
}

type wgIfaceParams struct {
	InterfaceName string `json:"interface_name"`
}

type nftablesParams struct {
	Rules string `json:"rules"`
}

type netRouteState struct {
	tunName       string
	serverIP      string
	defaultGW     string
	defaultDev    string
	dnsConfigured bool
}

type helperServer struct {
	mu           sync.Mutex
	controller   *api.EngineController
	routeState   *netRouteState
	activeWgConf string
	activeWgIf   string
}

func newHelperServer() *helperServer {
	return &helperServer{
		controller: api.NewEngineController(map[api.Protocol]api.RunnerFactory{
			api.ProtocolWireGuard: wireguard.NewRunner,
			api.ProtocolVLESS:     vless.NewRunner,
			api.ProtocolHysteria2: hysteria2.NewRunner,
		}),
	}
}

func main() {
	srv := newHelperServer()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigCh
		srv.cleanupAll()
		os.Exit(0)
	}()

	scanner := bufio.NewScanner(os.Stdin)
	scanner.Buffer(make([]byte, 64*1024), 4*1024*1024)
	enc := json.NewEncoder(os.Stdout)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var req rpcRequest
		if err := json.Unmarshal([]byte(line), &req); err != nil {
			_ = enc.Encode(rpcResponse{OK: false, Error: fmt.Sprintf("invalid json: %v", err)})
			continue
		}

		res, shouldExit, err := srv.handle(req)
		if err != nil {
			_ = enc.Encode(rpcResponse{ID: req.ID, OK: false, Error: err.Error()})
		} else {
			_ = enc.Encode(rpcResponse{ID: req.ID, OK: true, Result: res})
		}
		if shouldExit {
			break
		}
	}

	srv.cleanupAll()
}

func (s *helperServer) handle(req rpcRequest) (any, bool, error) {
	switch req.Method {
	case "ping":
		return map[string]any{"euid": os.Geteuid()}, false, nil
	case "start":
		var p engineStartParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid start params: %w", err)
		}
		err := s.startEngine(p.ConfigJSON)
		return nil, false, err
	case "switch":
		var p engineStartParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid switch params: %w", err)
		}
		err := s.switchEngine(p.ConfigJSON)
		return nil, false, err
	case "stop":
		err := s.stopEngine()
		return nil, false, err
	case "stats":
		return json.RawMessage(s.controller.GetStatsJSON()), false, nil
	case "wg_up":
		var p wgUpParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid wg_up params: %w", err)
		}
		err := s.wgUp(p.InterfaceName, p.ConfigText)
		return nil, false, err
	case "wg_down":
		var p wgIfaceParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid wg_down params: %w", err)
		}
		err := s.wgDown(p.InterfaceName)
		return nil, false, err
	case "wg_show_transfer":
		var p wgIfaceParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid wg_show_transfer params: %w", err)
		}
		out, err := runCmd("", "wg", "show", sanitizeIface(p.InterfaceName), "transfer")
		return map[string]string{"stdout": out}, false, err
	case "wg_show_latest_handshakes":
		var p wgIfaceParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid wg_show_latest_handshakes params: %w", err)
		}
		out, err := runCmd("", "wg", "show", sanitizeIface(p.InterfaceName), "latest-handshakes")
		return map[string]string{"stdout": out}, false, err
	case "apply_nftables":
		var p nftablesParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid apply_nftables params: %w", err)
		}
		_, err := runCmd(p.Rules, "nft", "-f", "-")
		return nil, false, err
	case "shutdown":
		s.cleanupAll()
		return nil, true, nil
	default:
		return nil, false, fmt.Errorf("unknown method %q", req.Method)
	}
}

func (s *helperServer) startEngine(configJSON string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	cfg, err := api.ParseStartConfig(configJSON)
	if err != nil {
		return err
	}

	s.teardownRoutesLocked()

	serverIP, err := resolveServerIPv4(cfg)
	if err != nil {
		return err
	}
	gw, dev, err := detectDefaultRoute()
	if err != nil {
		return fmt.Errorf("detect default route: %w", err)
	}

	if err := s.controller.Start(configJSON, nil); err != nil {
		return err
	}

	tunName := cfg.TunName
	if strings.TrimSpace(tunName) == "" {
		tunName = "shuriko0"
	}

	state, err := configureLinuxTunRoutes(tunName, cfg, serverIP, gw, dev)
	if err != nil {
		_ = s.controller.Stop()
		s.teardownRoutesLocked()
		return err
	}
	s.routeState = state
	return nil
}

func (s *helperServer) switchEngine(configJSON string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	cfg, err := api.ParseStartConfig(configJSON)
	if err != nil {
		return err
	}

	serverIP, err := resolveServerIPv4(cfg)
	if err != nil {
		return err
	}
	var gw, dev string
	if s.routeState != nil && s.routeState.defaultGW != "" {
		gw, dev = s.routeState.defaultGW, s.routeState.defaultDev
	} else {
		gw, dev, err = detectDefaultRoute()
		if err != nil {
			return fmt.Errorf("detect default route: %w", err)
		}
	}

	s.teardownRoutesLocked()

	if err := s.controller.Switch(configJSON); err != nil {
		return err
	}

	tunName := cfg.TunName
	if strings.TrimSpace(tunName) == "" {
		tunName = "shuriko0"
	}
	state, err := configureLinuxTunRoutes(tunName, cfg, serverIP, gw, dev)
	if err != nil {
		_ = s.controller.Stop()
		s.teardownRoutesLocked()
		return err
	}
	s.routeState = state
	return nil
}

func (s *helperServer) stopEngine() error {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.teardownRoutesLocked()
	return s.controller.Stop()
}

func (s *helperServer) teardownRoutesLocked() {
	st := s.routeState
	if st == nil {
		return
	}
	if st.dnsConfigured {
		_, _ = runCmd("", "resolvectl", "revert", st.tunName)
		_, _ = runCmd("", "resolvconf", "-d", st.tunName)
	}
	_, _ = runCmd("", "ip", "route", "del", "0.0.0.0/1", "dev", st.tunName)
	_, _ = runCmd("", "ip", "route", "del", "128.0.0.0/1", "dev", st.tunName)
	if st.serverIP != "" && st.defaultGW != "" && st.defaultDev != "" {
		_, _ = runCmd("", "ip", "route", "del", st.serverIP+"/32", "via", st.defaultGW, "dev", st.defaultDev)
	}
	s.routeState = nil
}

func (s *helperServer) wgUp(iface, configText string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	iface = sanitizeIface(iface)
	if strings.TrimSpace(configText) == "" {
		return errors.New("wg config_text is empty")
	}
	dir := filepath.Join(os.TempDir(), "shuriko-vpn")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	confPath := filepath.Join(dir, iface+".conf")
	if err := os.WriteFile(confPath, []byte(configText), 0o600); err != nil {
		return err
	}
	if _, err := runCmd("", "wg-quick", "up", confPath); err != nil {
		shredFile(confPath)
		return err
	}
	s.activeWgConf = confPath
	s.activeWgIf = iface
	return nil
}

func (s *helperServer) wgDown(iface string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	iface = sanitizeIface(iface)
	target := iface
	if s.activeWgConf != "" {
		target = s.activeWgConf
	} else {
		candidate := filepath.Join(os.TempDir(), "shuriko-vpn", iface+".conf")
		if _, err := os.Stat(candidate); err == nil {
			target = candidate
		}
	}

	_, err := runCmd("", "wg-quick", "down", target)
	if err != nil {
		_, _ = runCmd("", "ip", "link", "delete", "dev", iface)
	}
	if s.activeWgConf != "" {
		shredFile(s.activeWgConf)
		s.activeWgConf = ""
	}
	s.activeWgIf = ""
	return err
}

func (s *helperServer) cleanupAll() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.teardownRoutesLocked()
	_ = s.controller.Stop()
	if s.activeWgConf != "" || s.activeWgIf != "" {
		target := s.activeWgConf
		if target == "" {
			target = s.activeWgIf
		}
		_, _ = runCmd("", "wg-quick", "down", target)
		if s.activeWgConf != "" {
			shredFile(s.activeWgConf)
			s.activeWgConf = ""
		}
		s.activeWgIf = ""
	}
}

func configureLinuxTunRoutes(tunName string, cfg *api.StartConfig, serverIP, gw, dev string) (*netRouteState, error) {
	localAddr := strings.TrimSpace(cfg.LocalAddress)
	if localAddr == "" || localAddr == "10.0.0.2/32" {
		localAddr = "10.8.0.2/24"
	}
	if !strings.Contains(localAddr, "/") {
		localAddr += "/24"
	}

	// Wait briefly for the TUN device to be created by the Go engine
	var linkUpErr error
	for i := 0; i < 10; i++ {
		if _, checkErr := runCmd("", "ip", "link", "show", "dev", tunName); checkErr == nil {
			break
		}
		if i < 9 {
			time.Sleep(100 * time.Millisecond)
		} else {
			linkUpErr = fmt.Errorf("tun device %s not found after 1s", tunName)
		}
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

	// Give the kernel a moment to fully initialize the interface after bringing it up
	// and assigning addresses, ensuring packet handling is ready before routing traffic
	time.Sleep(200 * time.Millisecond)

	state := &netRouteState{
		tunName:    tunName,
		serverIP:   serverIP,
		defaultGW:  gw,
		defaultDev: dev,
	}

	if serverIP != "" && gw != "" && dev != "" {
		if _, err := runCmd("", "ip", "route", "replace", serverIP+"/32", "via", gw, "dev", dev); err != nil {
			return nil, fmt.Errorf("add server bypass route: %w", err)
		}
	}

	if _, err := runCmd("", "ip", "route", "replace", "0.0.0.0/1", "dev", tunName); err != nil {
		return nil, fmt.Errorf("add lower split route: %w", err)
	}
	if _, err := runCmd("", "ip", "route", "replace", "128.0.0.0/1", "dev", tunName); err != nil {
		return nil, fmt.Errorf("add upper split route: %w", err)
	}

	ipv4DNS := filterIPv4DNS(cfg.DNS)
	if len(ipv4DNS) > 0 {
		args := append([]string{"dns", tunName}, ipv4DNS...)
		if _, err := runCmd("", "resolvectl", args...); err == nil {
			_, _ = runCmd("", "resolvectl", "domain", tunName, "~.")
			state.dnsConfigured = true
		} else {
			var lines []string
			for _, d := range ipv4DNS {
				lines = append(lines, "nameserver "+d)
			}
			if _, rerr := runCmd(strings.Join(lines, "\n")+"\n", "resolvconf", "-a", tunName, "-m", "0", "-x"); rerr == nil {
				state.dnsConfigured = true
			}
		}
	}

	return state, nil
}

func resolveServerIPv4(cfg *api.StartConfig) (string, error) {
	var endpoint string
	switch cfg.Protocol {
	case api.ProtocolVLESS:
		endpoint = cfg.VLESS.ServerAddress
	case api.ProtocolHysteria2:
		endpoint = cfg.Hysteria2.ServerAddress
	case api.ProtocolWireGuard:
		endpoint = cfg.WireGuard.Endpoint
	}
	host, _, err := net.SplitHostPort(strings.TrimSpace(endpoint))
	if err != nil {
		host = strings.TrimSpace(endpoint)
	}
	if ip := net.ParseIP(host); ip != nil {
		if ip4 := ip.To4(); ip4 != nil {
			return ip4.String(), nil
		}
		return "", fmt.Errorf("server %q is IPv6-only, which is not supported on IPv4-only Linux TUN routes", host)
	}
	ips, err := net.LookupIP(host)
	if err != nil {
		return "", fmt.Errorf("resolve server %q: %w", host, err)
	}
	for _, ip := range ips {
		if ip4 := ip.To4(); ip4 != nil {
			return ip4.String(), nil
		}
	}
	return "", fmt.Errorf("no IPv4 address found for server %q", host)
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

func filterIPv4DNS(dns []string) []string {
	var out []string
	for _, entry := range dns {
		trimmed := strings.TrimSpace(entry)
		ip := net.ParseIP(trimmed)
		if ip != nil && ip.To4() != nil {
			out = append(out, ip.To4().String())
		}
	}
	if len(out) == 0 {
		return []string{"1.1.1.1", "1.0.0.1"}
	}
	return out
}

func sanitizeIface(iface string) string {
	trimmed := strings.TrimSpace(iface)
	if trimmed == "" {
		return "shuriko0"
	}
	for _, r := range trimmed {
		if !((r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_') {
			return "shuriko0"
		}
	}
	return trimmed
}

func shredFile(path string) {
	if info, err := os.Stat(path); err == nil && info.Mode().IsRegular() {
		zeros := make([]byte, info.Size())
		_ = os.WriteFile(path, zeros, 0o600)
	}
	_ = os.Remove(path)
}

func runCmd(stdin string, name string, args ...string) (string, error) {
	cmd := exec.Command(name, args...)
	if stdin != "" {
		cmd.Stdin = strings.NewReader(stdin)
	}
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		errMsg := strings.TrimSpace(stderr.String())
		if errMsg == "" {
			errMsg = err.Error()
		}
		return stdout.String(), fmt.Errorf("%s %s: %s", name, strings.Join(args, " "), errMsg)
	}
	return stdout.String(), nil
}
