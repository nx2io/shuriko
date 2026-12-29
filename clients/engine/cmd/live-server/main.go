// Command live-server runs throwaway WireGuard, VLESS + REALITY and Hysteria 2 servers for the
// live tunnel tests. It writes one engine config per protocol to --out. Every server answers for
// TargetIP and DNSIP itself, so tests need no internet access. Never deploy it.
package main

import (
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"time"

	"dev.shuriko.vpn/engine/pkg/api"
	hyserver "github.com/apernet/hysteria/core/v2/server"
	"golang.org/x/net/dns/dnsmessage"
	"golang.zx2c4.com/wireguard/conn"
	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

const (
	targetIP   = "198.51.100.9"
	dnsIP      = "203.0.113.53"
	resolvedIP = "203.0.113.77"
	camoHost   = "camo.example"
	vlessUUID  = "11111111-2222-3333-4444-555555555555"
	shortID    = "a1b2c3d4"
	hyAuth     = "live-test"

	wireGuardPort = 51820
	vlessPort     = 24443
	hysteriaPort  = 24444
)

func main() {
	host := flag.String("host", "", "server IP address as the client sees it (default: this machine's own address)")
	xray := flag.String("xray", "", "path to the Xray-core binary")
	out := flag.String("out", "", "file that receives the client configs")
	flag.Parse()
	if err := run(*host, *xray, *out); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(host, xray, out string) error {
	if xray == "" || out == "" {
		return errors.New("--xray and --out are required")
	}
	if host == "" {
		c, err := net.Dial("udp4", "192.0.2.1:9") // sends nothing; only selects the outgoing address
		if err != nil {
			return err
		}
		host = c.LocalAddr().(*net.UDPAddr).IP.String()
		_ = c.Close()
	}
	cert, pin, err := selfSignedCert()
	if err != nil {
		return err
	}
	local, err := startTargets(cert)
	if err != nil {
		return err
	}
	wg, err := startWireGuard(host, cert)
	if err != nil {
		return fmt.Errorf("wireguard server: %w", err)
	}
	hy, err := startHysteria(host, cert, pin, local)
	if err != nil {
		return fmt.Errorf("hysteria2 server: %w", err)
	}
	vless, wait, err := startXray(host, xray, local)
	if err != nil {
		return fmt.Errorf("xray server: %w", err)
	}
	raw, err := json.Marshal(map[string]*api.StartConfig{"wireguard": wg, "vless": vless, "hysteria2": hy})
	if err != nil {
		return err
	}
	if err := os.WriteFile(out+".tmp", raw, 0o644); err != nil {
		return err
	}
	if err := os.Rename(out+".tmp", out); err != nil {
		return err
	}
	return wait()
}

func baseConfig(protocol api.Protocol, address string) *api.StartConfig {
	return &api.StartConfig{
		Protocol: protocol, TunFD: -1, TunName: "shuriko0",
		LocalAddress: address, DNS: []string{dnsIP}, MTU: 1280,
	}
}

func selfSignedCert() (tls.Certificate, string, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return tls.Certificate{}, "", err
	}
	template := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: camoHost},
		DNSNames:     []string{camoHost},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(24 * time.Hour),
	}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		return tls.Certificate{}, "", err
	}
	sum := sha256.Sum256(der)
	return tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key}, hex.EncodeToString(sum[:]), nil
}

// targetHandler serves GET /ok, GET /blob?n=<bytes> and POST /sum.
func targetHandler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/ok", func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "tunnel-ok") })
	mux.HandleFunc("/blob", func(w http.ResponseWriter, r *http.Request) {
		n, _ := strconv.Atoi(r.URL.Query().Get("n"))
		w.Header().Set("Content-Length", strconv.Itoa(n))
		block := make([]byte, 32*1024)
		for i := range block {
			block[i] = byte(i % 251)
		}
		for n > 0 {
			size := min(n, len(block))
			if _, err := w.Write(block[:size]); err != nil {
				return
			}
			n -= size
		}
	})
	mux.HandleFunc("/sum", func(w http.ResponseWriter, r *http.Request) {
		h := sha256.New()
		if _, err := io.Copy(h, r.Body); err == nil {
			_, _ = io.WriteString(w, hex.EncodeToString(h.Sum(nil)))
		}
	})
	return mux
}

func tlsConfig(cert tls.Certificate) *tls.Config {
	return &tls.Config{Certificates: []tls.Certificate{cert}, NextProtos: []string{"h2", "http/1.1"}}
}

func serveTargets(plain, secure net.Listener, dns net.PacketConn, cert tls.Certificate) {
	go func() { _ = http.Serve(plain, targetHandler()) }()
	go func() {
		srv := &http.Server{Handler: targetHandler(), TLSConfig: tlsConfig(cert)}
		_ = srv.ServeTLS(secure, "", "")
	}()
	go serveDNS(dns)
}

func serveDNS(pc net.PacketConn) {
	buf := make([]byte, 2048)
	for {
		n, addr, err := pc.ReadFrom(buf)
		if err != nil {
			return
		}
		var msg dnsmessage.Message
		if msg.Unpack(buf[:n]) != nil || len(msg.Questions) == 0 {
			continue
		}
		q := msg.Questions[0]
		reply := dnsmessage.Message{
			Header:    dnsmessage.Header{ID: msg.ID, Response: true, RecursionDesired: true, RecursionAvailable: true},
			Questions: msg.Questions[:1],
		}
		if q.Type == dnsmessage.TypeA {
			reply.Answers = []dnsmessage.Resource{{
				Header: dnsmessage.ResourceHeader{Name: q.Name, Type: q.Type, Class: q.Class, TTL: 1},
				Body:   &dnsmessage.AResource{A: netip.MustParseAddr(resolvedIP).As4()},
			}}
		}
		if packed, err := reply.Pack(); err == nil {
			_, _ = pc.WriteTo(packed, addr)
		}
	}
}

// localTargets are the loopback listeners behind the VLESS and Hysteria 2 servers.
type localTargets struct{ http, https, dns string }

func (l localTargets) forAddress(addr string) (string, error) {
	_, port, err := net.SplitHostPort(addr)
	if err != nil {
		return "", err
	}
	switch port {
	case "80":
		return l.http, nil
	case "443":
		return l.https, nil
	case "53":
		return l.dns, nil
	}
	return "", errors.New("port is not served by the live test")
}

func startTargets(cert tls.Certificate) (localTargets, error) {
	plain, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return localTargets{}, err
	}
	secure, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return localTargets{}, err
	}
	dns, err := net.ListenPacket("udp", "127.0.0.1:0")
	if err != nil {
		return localTargets{}, err
	}
	serveTargets(plain, secure, dns, cert)
	return localTargets{plain.Addr().String(), secure.Addr().String(), dns.LocalAddr().String()}, nil
}

func startWireGuard(host string, cert tls.Certificate) (*api.StartConfig, error) {
	server, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	client, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	addrs := []netip.Addr{netip.MustParseAddr(targetIP), netip.MustParseAddr(dnsIP)}
	tunDev, stack, err := netstack.CreateNetTUN(addrs, nil, 1280)
	if err != nil {
		return nil, err
	}
	dev := device.NewDevice(tunDev, conn.NewDefaultBind(), device.NewLogger(device.LogLevelError, "live wireguard: "))
	if err := dev.IpcSet(fmt.Sprintf("private_key=%x\nlisten_port=%d\npublic_key=%x\nallowed_ip=10.8.0.2/32\n",
		server.Bytes(), wireGuardPort, client.PublicKey().Bytes())); err != nil {
		return nil, err
	}
	if err := dev.Up(); err != nil {
		return nil, err
	}
	plain, err := stack.ListenTCP(&net.TCPAddr{IP: net.ParseIP(targetIP), Port: 80})
	if err != nil {
		return nil, err
	}
	secure, err := stack.ListenTCP(&net.TCPAddr{IP: net.ParseIP(targetIP), Port: 443})
	if err != nil {
		return nil, err
	}
	dns, err := stack.ListenUDP(&net.UDPAddr{IP: net.ParseIP(dnsIP), Port: 53})
	if err != nil {
		return nil, err
	}
	serveTargets(plain, secure, dns, cert)

	cfg := baseConfig(api.ProtocolWireGuard, "10.8.0.2/32")
	cfg.WireGuard = &api.WireGuardConfig{
		PrivateKeyBase64: base64.StdEncoding.EncodeToString(client.Bytes()),
		PeerPublicKey:    base64.StdEncoding.EncodeToString(server.PublicKey().Bytes()),
		Endpoint:         net.JoinHostPort(host, strconv.Itoa(wireGuardPort)),
		AllowedIPs:       []string{"0.0.0.0/0"},
		KeepaliveSeconds: 25,
	}
	return cfg, nil
}

type hyAuthenticator struct{}

func (hyAuthenticator) Authenticate(_ net.Addr, auth string, _ uint64) (bool, string) {
	return auth == hyAuth, "live"
}

type hyOutbound struct{ local localTargets }

func (o hyOutbound) TCP(_ *hyserver.RequestInfo, addr string) (net.Conn, error) {
	target, err := o.local.forAddress(addr)
	if err != nil {
		return nil, err
	}
	return net.Dial("tcp", target)
}

func (o hyOutbound) UDP(_ *hyserver.RequestInfo, addr string) (hyserver.UDPConn, error) {
	target, err := o.local.forAddress(addr)
	if err != nil {
		return nil, err
	}
	c, err := net.Dial("udp", target)
	if err != nil {
		return nil, err
	}
	return &hyUDPConn{Conn: c, addr: addr}, nil
}

func (o hyOutbound) CheckUDP(_ *hyserver.RequestInfo, addr string) error {
	_, err := o.local.forAddress(addr)
	return err
}

type hyUDPConn struct {
	net.Conn
	addr string
}

func (c *hyUDPConn) ReadFrom(b []byte) (int, string, error) {
	n, err := c.Read(b)
	return n, c.addr, err
}

func (c *hyUDPConn) WriteTo(b []byte, _ string) (int, error) { return c.Write(b) }

func startHysteria(host string, cert tls.Certificate, pin string, local localTargets) (*api.StartConfig, error) {
	pc, err := net.ListenPacket("udp4", fmt.Sprintf(":%d", hysteriaPort))
	if err != nil {
		return nil, err
	}
	srv, err := hyserver.NewServer(&hyserver.Config{
		TLSConfig:     hyserver.TLSConfig{Certificates: []tls.Certificate{cert}},
		Conn:          pc,
		Outbound:      hyOutbound{local},
		Authenticator: hyAuthenticator{},
	})
	if err != nil {
		return nil, err
	}
	go func() { _ = srv.Serve() }()

	cfg := baseConfig(api.ProtocolHysteria2, "10.0.0.2/32")
	cfg.Hysteria2 = &api.Hysteria2Config{
		ServerAddress: net.JoinHostPort(host, strconv.Itoa(hysteriaPort)),
		Auth:          hyAuth, ServerName: camoHost, CertPinSHA256: pin,
	}
	return cfg, nil
}

func startXray(host, bin string, local localTargets) (*api.StartConfig, func() error, error) {
	key, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return nil, nil, err
	}
	redirect := func(tag, target string) map[string]any {
		return map[string]any{"tag": tag, "protocol": "freedom", "settings": map[string]any{
			"redirect":   target,
			"finalRules": []any{map[string]any{"action": "allow"}},
		}}
	}
	rule := func(port, tag string) map[string]any {
		return map[string]any{"type": "field", "port": port, "outboundTag": tag}
	}
	raw, err := json.Marshal(map[string]any{
		"log": map[string]any{"loglevel": "warning"},
		"inbounds": []any{map[string]any{
			"listen": "0.0.0.0", "port": vlessPort, "protocol": "vless",
			"settings": map[string]any{
				"clients":    []any{map[string]any{"id": vlessUUID, "flow": "xtls-rprx-vision"}},
				"decryption": "none",
			},
			"streamSettings": map[string]any{
				"network": "tcp", "security": "reality",
				"realitySettings": map[string]any{
					"dest": local.https, "serverNames": []string{camoHost},
					"privateKey": base64.RawURLEncoding.EncodeToString(key.Bytes()),
					"shortIds":   []string{shortID},
				},
			},
		}},
		"outbounds": []any{
			map[string]any{"tag": "block", "protocol": "blackhole"},
			redirect("http", local.http), redirect("https", local.https), redirect("dns", local.dns),
		},
		"routing": map[string]any{"rules": []any{rule("80", "http"), rule("443", "https"), rule("53", "dns")}},
	})
	if err != nil {
		return nil, nil, err
	}
	dir, err := os.MkdirTemp("", "shuriko-live")
	if err != nil {
		return nil, nil, err
	}
	path := filepath.Join(dir, "xray.json")
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		return nil, nil, err
	}
	cmd := exec.CommandContext(context.Background(), bin, "run", "-c", path)
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Start(); err != nil {
		return nil, nil, err
	}
	for i := 0; ; i++ {
		c, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", vlessPort), time.Second)
		if err == nil {
			_ = c.Close()
			break
		}
		if i == 50 {
			return nil, nil, fmt.Errorf("not listening: %w", err)
		}
		time.Sleep(200 * time.Millisecond)
	}

	cfg := baseConfig(api.ProtocolVLESS, "10.0.0.2/32")
	cfg.VLESS = &api.VLESSConfig{
		ServerAddress: net.JoinHostPort(host, strconv.Itoa(vlessPort)),
		UUID:          vlessUUID, Flow: "xtls-rprx-vision", ServerName: camoHost,
		PublicKeyBase64: base64.RawURLEncoding.EncodeToString(key.PublicKey().Bytes()),
		ShortIDHex:      shortID, Fingerprint: "chrome",
	}
	return cfg, cmd.Wait, nil
}
