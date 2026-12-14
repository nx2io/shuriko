package vless

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ed25519"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/sha512"
	"crypto/x509"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"sync"
	"time"

	"dev.shuriko.vpn/engine/pkg/api"
	utls "github.com/refraction-networking/utls"
	"golang.org/x/crypto/hkdf"
)

// RealityConn wraps an authenticated REALITY uTLS session and its underlying
// TCP socket so xtls-rprx-vision can transition cleanly to raw direct I/O
// without over-reading past TLS record boundaries.
type RealityConn struct {
	tlsConn *utls.UConn
	rawConn net.Conn
	capped  *recordCappedConn
}

func (r *RealityConn) TLSConn() net.Conn { return r.tlsConn }
func (r *RealityConn) RawConn() net.Conn { return r.rawConn }

// EnableRawRead releases the TLS record cap so direct raw reads pass straight
// through to the underlying TCP connection once Vision enters Direct mode.
func (r *RealityConn) EnableRawRead() {
	r.capped.disableCap()
}

func (r *RealityConn) Close() error {
	_ = r.tlsConn.Close()
	return r.rawConn.Close()
}

// DialREALITY establishes a TCP connection to cfg.ServerAddress and completes
// a REALITY TLS 1.3 ClientHello authentication handshake using uTLS.
func DialREALITY(ctx context.Context, cfg *api.VLESSConfig, protector api.SocketProtector) (*RealityConn, error) {
	pubBytes, err := decodeRealityPublicKey(cfg.PublicKeyBase64)
	if err != nil {
		return nil, fmt.Errorf("invalid reality public_key: %w", err)
	}
	serverPub, err := ecdh.X25519().NewPublicKey(pubBytes)
	if err != nil {
		return nil, fmt.Errorf("parse reality x25519 key: %w", err)
	}
	shortID, err := decodeShortID(cfg.ShortIDHex)
	if err != nil {
		return nil, fmt.Errorf("invalid reality short_id: %w", err)
	}

	dialer := &net.Dialer{
		Timeout:   10 * time.Second,
		KeepAlive: 30 * time.Second,
		Control:   api.ControlFunc(protector),
	}
	rawConn, err := dialer.DialContext(ctx, "tcp", strings.TrimSpace(cfg.ServerAddress))
	if err != nil {
		return nil, err
	}

	capped := newRecordCappedConn(rawConn)

	var (
		authKey  []byte
		verified bool
	)

	tlsCfg := &utls.Config{
		ServerName:         strings.TrimSpace(cfg.ServerName),
		InsecureSkipVerify: true, // REALITY authenticates via HMAC-SHA512 on the ephemeral Ed25519 cert.
		VerifyPeerCertificate: func(rawCerts [][]byte, _ [][]*x509.Certificate) error {
			if len(rawCerts) == 0 {
				return errors.New("reality: server sent no certificate")
			}
			cert, err := x509.ParseCertificate(rawCerts[0])
			if err != nil {
				return fmt.Errorf("reality: parse cert: %w", err)
			}
			edPub, ok := cert.PublicKey.(ed25519.PublicKey)
			if !ok {
				// Server presented a real CA cert (rejection or MITM); fail closed.
				return errors.New("reality: authentication failed (non-ed25519 certificate)")
			}
			mac := hmac.New(sha512.New, authKey)
			mac.Write(edPub)
			if !hmac.Equal(mac.Sum(nil), cert.Signature) {
				return errors.New("reality: certificate HMAC mismatch")
			}
			verified = true
			return nil
		},
	}

	helloID := selectFingerprint(cfg.Fingerprint)
	uConn := utls.UClient(capped, tlsCfg, helloID)

	if err := uConn.BuildHandshakeState(); err != nil {
		_ = rawConn.Close()
		return nil, fmt.Errorf("reality: build handshake state: %w", err)
	}

	hello := uConn.HandshakeState.Hello
	if len(hello.Raw) < 71 || len(hello.Random) < 32 {
		_ = rawConn.Close()
		return nil, errors.New("reality: malformed ClientHello buffer")
	}

	// Zero SessionId inside hello.Raw first so the AAD matches the server's verification input.
	hello.SessionId = make([]byte, 32)
	copy(hello.Raw[39:71], hello.SessionId)

	// Plaintext SessionId payload: 3-byte client version, 1-byte reserved, 4-byte Unix timestamp, 8-byte shortId.
	hello.SessionId[0] = 26
	hello.SessionId[1] = 3
	hello.SessionId[2] = 27
	hello.SessionId[3] = 0
	binary.BigEndian.PutUint32(hello.SessionId[4:8], uint32(time.Now().Unix()))
	copy(hello.SessionId[8:16], shortID)

	ecdhe := uConn.HandshakeState.State13.KeyShareKeys.Ecdhe
	if ecdhe == nil {
		ecdhe = uConn.HandshakeState.State13.KeyShareKeys.MlkemEcdhe
	}
	if ecdhe == nil {
		_ = rawConn.Close()
		return nil, errors.New("reality: selected fingerprint lacks TLS 1.3 X25519 keyshare")
	}

	sharedSecret, err := ecdhe.ECDH(serverPub)
	if err != nil {
		_ = rawConn.Close()
		return nil, fmt.Errorf("reality: x25519 ecdh: %w", err)
	}

	authKey = make([]byte, 32)
	if _, err := io.ReadFull(hkdf.New(sha256.New, sharedSecret, hello.Random[:20], []byte("REALITY")), authKey); err != nil {
		_ = rawConn.Close()
		return nil, fmt.Errorf("reality: hkdf: %w", err)
	}

	block, err := aes.NewCipher(authKey)
	if err != nil {
		_ = rawConn.Close()
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		_ = rawConn.Close()
		return nil, err
	}

	// Seal 16-byte plaintext -> 32-byte ciphertext+tag directly into SessionId and hello.Raw[39:71].
	sealed := gcm.Seal(hello.SessionId[:0], hello.Random[20:32], hello.SessionId[:16], hello.Raw)
	copy(hello.Raw[39:71], sealed)

	if err := uConn.HandshakeContext(ctx); err != nil {
		_ = rawConn.Close()
		return nil, fmt.Errorf("reality: tls handshake: %w", err)
	}
	if !verified {
		_ = uConn.Close()
		return nil, errors.New("reality: handshake completed without server authentication")
	}

	return &RealityConn{
		tlsConn: uConn,
		rawConn: rawConn,
		capped:  capped,
	}, nil
}

func selectFingerprint(name string) utls.ClientHelloID {
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "firefox":
		return utls.HelloFirefox_Auto
	case "safari":
		return utls.HelloSafari_Auto
	case "ios":
		return utls.HelloIOS_Auto
	case "edge":
		return utls.HelloEdge_Auto
	default:
		return utls.HelloChrome_Auto
	}
}

func decodeRealityPublicKey(s string) ([]byte, error) {
	s = strings.TrimSpace(s)
	decoders := []*base64.Encoding{
		base64.RawURLEncoding,
		base64.URLEncoding,
		base64.RawStdEncoding,
		base64.StdEncoding,
	}
	for _, enc := range decoders {
		if b, err := enc.DecodeString(s); err == nil && len(b) == 32 {
			return b, nil
		}
	}
	return nil, errors.New("expected 32-byte base64url/base64 key")
}

func decodeShortID(hexStr string) ([]byte, error) {
	hexStr = strings.TrimSpace(hexStr)
	if hexStr == "" {
		return nil, nil
	}
	if len(hexStr)%2 != 0 {
		hexStr = "0" + hexStr
	}
	b, err := hex.DecodeString(hexStr)
	if err != nil {
		return nil, err
	}
	if len(b) > 8 {
		return nil, errors.New("short_id exceeds 8 bytes")
	}
	return b, nil
}

// recordCappedConn ensures uTLS never reads past the boundary of a single TLS
// record, so when xtls-rprx-vision switches downlink to CommandPaddingDirect
// (0x02), zero raw inner-TLS bytes are stranded inside uTLS's internal buffer.
type recordCappedConn struct {
	net.Conn
	mu        sync.Mutex
	bypass    bool
	remHeader int
	remBody   int
	hdrBuf    [5]byte
	hdrOff    int
}

func newRecordCappedConn(c net.Conn) *recordCappedConn {
	return &recordCappedConn{
		Conn:      c,
		remHeader: 5,
	}
}

func (c *recordCappedConn) disableCap() {
	c.mu.Lock()
	c.bypass = true
	c.mu.Unlock()
}

func (c *recordCappedConn) Read(p []byte) (int, error) {
	c.mu.Lock()
	bypass := c.bypass
	c.mu.Unlock()
	if bypass || len(p) == 0 {
		return c.Conn.Read(p)
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	if c.bypass {
		return c.Conn.Read(p)
	}

	if c.remHeader > 0 {
		want := c.remHeader
		if want > len(p) {
			want = len(p)
		}
		n, err := c.Conn.Read(p[:want])
		if n > 0 {
			copy(c.hdrBuf[c.hdrOff:], p[:n])
			c.hdrOff += n
			c.remHeader -= n
			if c.remHeader == 0 {
				c.remBody = int(binary.BigEndian.Uint16(c.hdrBuf[3:5]))
				c.hdrOff = 0
				if c.remBody == 0 {
					c.remHeader = 5
				}
			}
		}
		return n, err
	}

	want := c.remBody
	if want > len(p) {
		want = len(p)
	}
	n, err := c.Conn.Read(p[:want])
	if n > 0 {
		c.remBody -= n
		if c.remBody == 0 {
			c.remHeader = 5
		}
	}
	return n, err
}
