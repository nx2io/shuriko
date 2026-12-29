package main

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"strings"
	"sync"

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

type nftablesParams struct {
	Rules string `json:"rules"`
}

type netRouteState struct {
	tunName  string
	serverIP string
	data     any
}

type helperServer struct {
	mu         sync.Mutex
	controller *api.EngineController
	routeState *netRouteState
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

type platformOptions struct {
	install  bool
	service  bool
	socket   string
	ownerUID int
	ownerGID int
	userSID  string
}

func main() {
	var opts platformOptions
	flag.BoolVar(&opts.install, "install", false, "install and start the privileged desktop helper")
	flag.BoolVar(&opts.service, "service", false, "run inside the operating system service manager")
	flag.StringVar(&opts.socket, "socket", "", "Unix socket used by the macOS helper")
	flag.IntVar(&opts.ownerUID, "owner-uid", -1, "desktop user allowed to access the helper")
	flag.IntVar(&opts.ownerGID, "owner-gid", -1, "desktop group allowed to access the helper")
	flag.StringVar(&opts.userSID, "user-sid", "", "Windows user allowed to access the helper")
	flag.Parse()
	runHelperPlatform(newHelperServer(), opts)
}

// serve handles one JSON-RPC stream. A service accepts another stream after
// this returns, so closing the app does not tear down its active tunnel.
func (s *helperServer) serve(input io.Reader, output io.Writer) {
	scanner := bufio.NewScanner(input)
	scanner.Buffer(make([]byte, 64*1024), 4*1024*1024)
	enc := json.NewEncoder(output)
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
		res, shouldExit, err := s.handle(req)
		if err != nil {
			_ = enc.Encode(rpcResponse{ID: req.ID, OK: false, Error: err.Error()})
		} else {
			_ = enc.Encode(rpcResponse{ID: req.ID, OK: true, Result: res})
		}
		if shouldExit {
			return
		}
	}
}

func (s *helperServer) handle(req rpcRequest) (any, bool, error) {
	switch req.Method {
	case "ping":
		return map[string]any{"euid": os.Geteuid(), "sha256": executableSHA256()}, false, nil
	case "start":
		var p engineStartParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid start params: %w", err)
		}
		return nil, false, s.startEngine(p.ConfigJSON)
	case "switch":
		var p engineStartParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid switch params: %w", err)
		}
		return nil, false, s.switchEngine(p.ConfigJSON)
	case "stop":
		return nil, false, s.stopEngine()
	case "stats":
		return json.RawMessage(s.controller.GetStatsJSON()), false, nil
	case "apply_nftables":
		var p nftablesParams
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return nil, false, fmt.Errorf("invalid apply_nftables params: %w", err)
		}
		return nil, false, applyPlatformNftables(p.Rules)
	case "shutdown":
		s.cleanupAll()
		return nil, true, nil
	default:
		return nil, false, fmt.Errorf("unknown method %q", req.Method)
	}
}

// executableSHA256 lets the app notice that an installed service predates the bundled helper.
var executableSHA256 = sync.OnceValue(func() string {
	path, err := os.Executable()
	if err != nil {
		return ""
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
})

func (s *helperServer) startEngine(configJSON string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	cfg, configJSON, serverIP, err := prepareConfig(configJSON)
	if err != nil {
		return err
	}
	s.teardownRoutesLocked()
	if err := s.controller.Start(configJSON, nil); err != nil {
		return err
	}
	if err := s.configureRoutesLocked(cfg, serverIP); err != nil {
		_ = s.controller.Stop()
		s.teardownRoutesLocked()
		return err
	}
	return nil
}

func (s *helperServer) switchEngine(configJSON string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	cfg, configJSON, serverIP, err := prepareConfig(configJSON)
	if err != nil {
		return err
	}
	s.teardownRoutesLocked()
	if err := s.controller.Switch(configJSON); err != nil {
		return err
	}
	if err := s.configureRoutesLocked(cfg, serverIP); err != nil {
		_ = s.controller.Stop()
		s.teardownRoutesLocked()
		return err
	}
	return nil
}

func (s *helperServer) configureRoutesLocked(cfg *api.StartConfig, serverIP string) error {
	tunName := s.controller.TunName()
	if strings.TrimSpace(tunName) == "" {
		tunName = cfg.TunName
	}
	state, err := configurePlatformTunRoutes(tunName, cfg, serverIP)
	if err != nil {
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
	if s.routeState == nil {
		return
	}
	teardownPlatformRoutes(s.routeState)
	s.routeState = nil
}

func (s *helperServer) cleanupAll() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.teardownRoutesLocked()
	_ = s.controller.Stop()
}

// prepareConfig resolves the server once, so the engine dials the same IPv4 address
// that the bypass route covers. wireguard-go also rejects hostnames in endpoints.
func prepareConfig(configJSON string) (*api.StartConfig, string, string, error) {
	cfg, err := api.ParseStartConfig(configJSON)
	if err != nil {
		return nil, "", "", err
	}
	endpoint := serverEndpoint(cfg)
	serverIP, err := resolveServerIPv4(*endpoint)
	if err != nil {
		return nil, "", "", err
	}
	_, port, err := net.SplitHostPort(strings.TrimSpace(*endpoint))
	if err != nil {
		return nil, "", "", fmt.Errorf("invalid server address %q: %w", *endpoint, err)
	}
	*endpoint = net.JoinHostPort(serverIP, port)
	pinned, err := json.Marshal(cfg)
	if err != nil {
		return nil, "", "", fmt.Errorf("encode engine config: %w", err)
	}
	return cfg, string(pinned), serverIP, nil
}

func serverEndpoint(cfg *api.StartConfig) *string {
	switch cfg.Protocol {
	case api.ProtocolVLESS:
		return &cfg.VLESS.ServerAddress
	case api.ProtocolHysteria2:
		return &cfg.Hysteria2.ServerAddress
	default:
		return &cfg.WireGuard.Endpoint
	}
}

func resolveServerIPv4(endpoint string) (string, error) {
	host, _, err := net.SplitHostPort(strings.TrimSpace(endpoint))
	if err != nil {
		host = strings.TrimSpace(endpoint)
	}
	if ip := net.ParseIP(host); ip != nil {
		if ip4 := ip.To4(); ip4 != nil {
			return ip4.String(), nil
		}
		return "", fmt.Errorf("server %q is IPv6-only, which is not supported by desktop IPv4 routes", host)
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
			errMsg = strings.TrimSpace(stdout.String()) // netsh reports errors here
		}
		if errMsg == "" {
			errMsg = err.Error()
		}
		return stdout.String(), fmt.Errorf("%s %s: %s", name, strings.Join(args, " "), errMsg)
	}
	return stdout.String(), nil
}

var errPlatformUnsupported = errors.New("operation is not supported on this desktop platform")
