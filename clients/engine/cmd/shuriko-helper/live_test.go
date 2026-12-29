package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/user"
	"runtime"
	"slices"
	"testing"
	"time"
)

// TestLiveTunnel drives the helper binary in SHURIKO_LIVE_HELPER with a real TUN adapter,
// routes and DNS against cmd/live-server. On macOS and Windows it installs the service first,
// as the app does. It changes the machine's network while it runs and needs administrator
// rights, so it only runs when SHURIKO_LIVE_CONFIG names the server's config file.
func TestLiveTunnel(t *testing.T) {
	path := os.Getenv("SHURIKO_LIVE_CONFIG")
	if path == "" {
		t.Skip("SHURIKO_LIVE_CONFIG is not set")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var configs map[string]json.RawMessage
	if err := json.Unmarshal(raw, &configs); err != nil {
		t.Fatal(err)
	}
	helper := openLiveHelper(t, os.Getenv("SHURIKO_LIVE_HELPER"))
	// The same adapter names as DesktopTunnelDriver.
	tunName := map[string]string{"darwin": "utun", "windows": "Shuriko"}[runtime.GOOS]
	if tunName == "" {
		tunName = "shuriko0"
	}
	for _, protocol := range []string{"wireguard", "vless", "hysteria2"} {
		t.Run(protocol, func(t *testing.T) {
			var config map[string]any
			if err := json.Unmarshal(configs[protocol], &config); err != nil {
				t.Fatal(err)
			}
			config["tun_name"] = tunName
			raw, _ := json.Marshal(config)
			testLiveProtocol(t, helper, string(raw))
		})
	}
	t.Run("server bypass", func(t *testing.T) {
		var config map[string]any
		if err := json.Unmarshal(configs["wireguard"], &config); err != nil {
			t.Fatal(err)
		}
		config["tun_name"] = tunName
		testServerBypass(t, helper, config)
	})
}

// testServerBypass checks that traffic to the VPN server avoids the tunnel while everything else
// enters it. 1.1.1.1 stands in for the server: no VPN answers there, but its HTTPS port does.
func testServerBypass(t *testing.T, helper io.ReadWriter, config map[string]any) {
	const server, other = "1.1.1.1:443", "8.8.8.8:443"
	reachable := func(addr string) bool {
		c, err := net.DialTimeout("tcp", addr, 5*time.Second)
		if err == nil {
			_ = c.Close()
		}
		return err == nil
	}
	if !reachable(server) || !reachable(other) {
		t.Skip("needs internet access")
	}
	config["wireguard"].(map[string]any)["endpoint"] = "1.1.1.1:51820"
	raw, _ := json.Marshal(config)
	call := liveCaller(t, helper)
	defer call("stop", nil)
	call("start", engineStartParams{ConfigJSON: string(raw)})
	time.Sleep(2 * time.Second)
	if !reachable(server) {
		t.Error("server traffic does not bypass the tunnel")
	}
	if reachable(other) {
		t.Error("other traffic does not enter the tunnel")
	}
	call("stop", nil)
	if !reachable(other) {
		t.Error("the network is not restored after stop")
	}
	if _, err := net.LookupHost("example.com"); err != nil {
		t.Errorf("DNS is not restored after stop: %v", err)
	}
}

func liveCaller(t *testing.T, helper io.ReadWriter) func(string, any) json.RawMessage {
	responses := json.NewDecoder(helper)
	return func(method string, params any) json.RawMessage {
		t.Helper()
		raw, _ := json.Marshal(params)
		if err := json.NewEncoder(helper).Encode(rpcRequest{Method: method, Params: raw}); err != nil {
			t.Fatalf("%s: %v", method, err)
		}
		var res struct {
			OK     bool            `json:"ok"`
			Result json.RawMessage `json:"result"`
			Error  string          `json:"error"`
		}
		if err := responses.Decode(&res); err != nil {
			t.Fatalf("%s: %v", method, err)
		}
		if !res.OK {
			t.Fatalf("%s: %s", method, res.Error)
		}
		return res.Result
	}
}

func openLiveHelper(t *testing.T, path string) io.ReadWriter {
	t.Helper()
	install := func(args ...string) {
		t.Helper()
		if out, err := exec.Command(path, append([]string{"--install"}, args...)...).CombinedOutput(); err != nil {
			t.Fatalf("install helper: %v: %s", err, out)
		}
	}
	dial := func(open func() (io.ReadWriteCloser, error)) io.ReadWriter {
		t.Helper()
		var err error
		for range 40 {
			var c io.ReadWriteCloser
			if c, err = open(); err == nil {
				t.Cleanup(func() { _ = c.Close() })
				return c
			}
			time.Sleep(250 * time.Millisecond)
		}
		t.Fatalf("connect to the installed helper: %v", err)
		return nil
	}
	switch runtime.GOOS {
	case "darwin":
		install("--owner-uid", "0", "--owner-gid", "0")
		return dial(func() (io.ReadWriteCloser, error) { return net.Dial("unix", "/var/run/shuriko-helper-0.sock") })
	case "windows":
		current, err := user.Current()
		if err != nil {
			t.Fatal(err)
		}
		install("--user-sid", current.Uid)
		return dial(func() (io.ReadWriteCloser, error) {
			return os.OpenFile(`\\.\pipe\ShurikoVPN-`+current.Uid, os.O_RDWR, 0)
		})
	}
	cmd := exec.Command(path)
	cmd.Stderr = os.Stderr
	stdin, err := cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = stdin.Close()
		_ = cmd.Wait()
	})
	return struct {
		io.Reader
		io.Writer
	}{stdout, stdin}
}

func testLiveProtocol(t *testing.T, helper io.ReadWriter, config string) {
	const target = "198.51.100.9"
	call := liveCaller(t, helper)
	defer call("stop", nil)
	client := &http.Client{Timeout: 60 * time.Second, Transport: &http.Transport{
		DisableKeepAlives: true,
		TLSClientConfig:   &tls.Config{InsecureSkipVerify: true},
	}}
	body := func(res *http.Response, err error) ([]byte, error) {
		if err != nil {
			return nil, err
		}
		defer res.Body.Close()
		return io.ReadAll(res.Body)
	}
	expectOK := func(step string) {
		t.Helper()
		// The first request can wait for the adapter, or for Xray to probe its camouflage site.
		var got []byte
		var err error
		for range 3 {
			if got, err = body(client.Get("http://" + target + "/ok")); err == nil && string(got) == "tunnel-ok" {
				return
			}
			time.Sleep(time.Second)
		}
		if runtime.GOOS == "windows" {
			for _, args := range [][]string{{"ipv4", "show", "route"}, {"ipv4", "show", "config"}, {"ipv4", "show", "interfaces"}} {
				out, _ := exec.Command("netsh", append([]string{"interface"}, args...)...).CombinedOutput()
				t.Logf("%s", out)
			}
		}
		t.Fatalf("%s: %q, %v", step, got, err)
	}

	call("start", engineStartParams{ConfigJSON: config})
	expectOK("HTTP")

	resolvers := map[string]*net.Resolver{"tunnel": {PreferGo: true, Dial: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "udp", "203.0.113.53:53")
	}}}
	if os.Getenv("SHURIKO_LIVE_SKIP_SYSTEM_DNS") == "" {
		resolvers["system"] = &net.Resolver{}
	}
	for kind, resolver := range resolvers {
		var addrs []string
		var err error
		// The OS can take a moment to adopt new DNS servers. A new name avoids cached failures.
		for range 5 {
			ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
			addrs, err = resolver.LookupHost(ctx, fmt.Sprintf("tunnel-%d.example.com", time.Now().UnixNano()))
			cancel()
			if err == nil {
				break
			}
			t.Logf("%s DNS is not ready: %v", kind, err)
			time.Sleep(time.Second)
		}
		if err != nil || !slices.Contains(addrs, "203.0.113.77") {
			t.Errorf("%s DNS: %v, %v", kind, addrs, err)
		}
	}

	const size = 20 << 20
	upload := make([]byte, size)
	_, _ = rand.Read(upload)
	sum := sha256.Sum256(upload)
	for _, scheme := range []string{"http", "https"} {
		got, err := body(client.Get(fmt.Sprintf("%s://%s/blob?n=%d", scheme, target, size)))
		if err != nil || len(got) != size {
			t.Errorf("%s download: %d bytes, %v", scheme, len(got), err)
		}
		got, err = body(client.Post(scheme+"://"+target+"/sum", "application/octet-stream", bytes.NewReader(upload)))
		if err != nil || string(got) != hex.EncodeToString(sum[:]) {
			t.Errorf("%s upload: %q, %v", scheme, got, err)
		}
	}

	var stats struct {
		Rx uint64 `json:"rx_bytes"`
		Tx uint64 `json:"tx_bytes"`
	}
	_ = json.Unmarshal(call("stats", nil), &stats)
	if stats.Rx < 2*size || stats.Tx < 2*size {
		t.Errorf("stats do not count the traffic: %+v", stats)
	}

	call("switch", engineStartParams{ConfigJSON: config})
	expectOK("HTTP after reconnect")
	call("stop", nil)
	if c, err := net.DialTimeout("tcp", target+":80", 3*time.Second); err == nil {
		_ = c.Close()
		t.Error("target is still reachable after stop")
	}
}
