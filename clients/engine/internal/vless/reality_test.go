package vless

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ed25519"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/sha512"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"io"
	"math/big"
	"net"
	"strings"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/pkg/api"
	utls "github.com/refraction-networking/utls"
	"golang.org/x/crypto/hkdf"
)

func TestSelectFingerprint(t *testing.T) {
	cases := []struct {
		in   string
		want utls.ClientHelloID
	}{
		{"firefox", utls.HelloFirefox_Auto},
		{"  Safari ", utls.HelloSafari_Auto},
		{"IOS", utls.HelloIOS_Auto},
		{"edge", utls.HelloEdge_Auto},
		{"chrome", utls.HelloChrome_Auto},
		{"", utls.HelloChrome_Auto},
		{"unknown", utls.HelloChrome_Auto},
	}
	for _, tc := range cases {
		if got := selectFingerprint(tc.in); got != tc.want {
			t.Fatalf("selectFingerprint(%q) = %v, want %v", tc.in, got, tc.want)
		}
	}
}

func TestDecodeRealityPublicKey(t *testing.T) {
	raw := make([]byte, 32)
	for i := range raw {
		raw[i] = byte(i + 1)
	}
	for _, enc := range []*base64.Encoding{
		base64.RawURLEncoding,
		base64.URLEncoding,
		base64.RawStdEncoding,
		base64.StdEncoding,
	} {
		got, err := decodeRealityPublicKey(" " + enc.EncodeToString(raw) + " ")
		if err != nil {
			t.Fatalf("decodeRealityPublicKey failed: %v", err)
		}
		if !bytes.Equal(got, raw) {
			t.Fatalf("decoded key mismatch")
		}
	}

	if _, err := decodeRealityPublicKey("not-base64!!!"); err == nil {
		t.Fatal("expected error for invalid base64")
	}
	if _, err := decodeRealityPublicKey(base64.RawURLEncoding.EncodeToString(raw[:16])); err == nil {
		t.Fatal("expected error for wrong key length")
	}
}

func TestDecodeShortID(t *testing.T) {
	if got, err := decodeShortID("   "); err != nil || got != nil {
		t.Fatalf("empty shortID: got=%v err=%v", got, err)
	}
	if got, err := decodeShortID("a1b2c3d4"); err != nil || !bytes.Equal(got, []byte{0xa1, 0xb2, 0xc3, 0xd4}) {
		t.Fatalf("even shortID: got=%x err=%v", got, err)
	}
	if got, err := decodeShortID("abc"); err != nil || !bytes.Equal(got, []byte{0x0a, 0xbc}) {
		t.Fatalf("odd shortID: got=%x err=%v", got, err)
	}
	if _, err := decodeShortID("zz"); err == nil {
		t.Fatal("expected error on invalid hex")
	}
	if _, err := decodeShortID("001122334455667788"); err == nil {
		t.Fatal("expected error on >8 byte shortID")
	}
}

func TestRecordCappedConn(t *testing.T) {
	clientSide, serverSide := net.Pipe()
	defer clientSide.Close()
	defer serverSide.Close()

	capped := newRecordCappedConn(clientSide)

	rec1 := append([]byte{0x17, 0x03, 0x03, 0x00, 0x04}, []byte("ABCD")...)
	rec2 := []byte{0x17, 0x03, 0x03, 0x00, 0x00} // 0-length body
	rec3 := append([]byte{0x17, 0x03, 0x03, 0x00, 0x03}, []byte("XYZ")...)
	trailingRaw := []byte("RAW-DIRECT-TAIL")

	go func() {
		var stream bytes.Buffer
		stream.Write(rec1)
		stream.Write(rec2)
		stream.Write(rec3)
		stream.Write(trailingRaw)
		_, _ = serverSide.Write(stream.Bytes())
	}()

	// Read rec1 header in two small chunks, then body.
	buf := make([]byte, 32)
	n, err := capped.Read(buf[:3])
	if err != nil || n != 3 || !bytes.Equal(buf[:n], rec1[:3]) {
		t.Fatalf("rec1 hdr part 1: n=%d err=%v data=%x", n, err, buf[:n])
	}
	n, err = capped.Read(buf)
	if err != nil || n != 2 || !bytes.Equal(buf[:n], rec1[3:5]) {
		t.Fatalf("rec1 hdr part 2: n=%d err=%v data=%x", n, err, buf[:n])
	}
	// Body read must be capped at 4 bytes even though caller passed 32-byte buffer.
	n, err = capped.Read(buf)
	if err != nil || n != 4 || string(buf[:n]) != "ABCD" {
		t.Fatalf("rec1 body: n=%d err=%v data=%q", n, err, buf[:n])
	}

	// Zero-length record header (rec2).
	n, err = capped.Read(buf)
	if err != nil || n != 5 || !bytes.Equal(buf[:n], rec2) {
		t.Fatalf("rec2 hdr: n=%d err=%v data=%x", n, err, buf[:n])
	}

	// rec3 header then body.
	n, err = capped.Read(buf)
	if err != nil || n != 5 || !bytes.Equal(buf[:n], rec3[:5]) {
		t.Fatalf("rec3 hdr: n=%d err=%v data=%x", n, err, buf[:n])
	}
	n, err = capped.Read(buf)
	if err != nil || n != 3 || string(buf[:n]) != "XYZ" {
		t.Fatalf("rec3 body: n=%d err=%v data=%q", n, err, buf[:n])
	}

	// Disable cap and confirm raw trailing bytes pass straight through.
	capped.disableCap()
	n, err = capped.Read(buf)
	if err != nil || string(buf[:n]) != string(trailingRaw) {
		t.Fatalf("raw after disableCap: n=%d err=%v data=%q", n, err, buf[:n])
	}
}

func TestDialREALITYValidationAndHandshake(t *testing.T) {
	_, pubB64 := testutil.TempKeys.GenerateX25519Keypair()

	t.Run("bad key and short_id", func(t *testing.T) {
		if _, err := DialREALITY(context.Background(), &api.VLESSConfig{
			PublicKeyBase64: "bad",
			ShortIDHex:      "a1b2",
		}, nil); err == nil {
			t.Fatal("expected error for invalid public key")
		}
		if _, err := DialREALITY(context.Background(), &api.VLESSConfig{
			PublicKeyBase64: pubB64,
			ShortIDHex:      "001122334455667788",
		}, nil); err == nil {
			t.Fatal("expected error for >8 byte short_id")
		}
	})

	t.Run("protector rejection fails dial", func(t *testing.T) {
		ln, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		defer ln.Close()

		_, err = DialREALITY(context.Background(), &api.VLESSConfig{
			ServerAddress:   ln.Addr().String(),
			ServerName:      "camo.local",
			PublicKeyBase64: pubB64,
		}, &testutil.FakeProtector{Reject: true})
		if err == nil || !strings.Contains(err.Error(), "socket protection rejected") {
			t.Fatalf("expected protector rejection error, got %v", err)
		}
	})

	t.Run("non-ed25519 cert fails closed", func(t *testing.T) {
		cert, _ := testutil.TempKeys.GenerateSelfSignedCert(t, "camo.local")
		ln, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{
			Certificates: []tls.Certificate{cert},
			MinVersion:   tls.VersionTLS13,
		})
		if err != nil {
			t.Fatal(err)
		}
		defer ln.Close()
		go func() {
			for {
				c, err := ln.Accept()
				if err != nil {
					return
				}
				go func(conn net.Conn) {
					defer conn.Close()
					_ = conn.(*tls.Conn).Handshake()
				}(c)
			}
		}()

		_, err = DialREALITY(context.Background(), &api.VLESSConfig{
			ServerAddress:   ln.Addr().String(),
			ServerName:      "camo.local",
			PublicKeyBase64: pubB64,
			ShortIDHex:      "a1b2c3d4",
			Fingerprint:     "chrome",
		}, nil)
		if err == nil || !strings.Contains(err.Error(), "non-ed25519 certificate") {
			t.Fatalf("expected non-ed25519 failure, got %v", err)
		}
	})

	t.Run("loopback reality handshake authenticates ed25519 hmac cert and rejects bad hmac", func(t *testing.T) {
		runCase := func(t *testing.T, tamperHMAC bool) error {
			t.Helper()
			privB64, srvPubB64 := testutil.TempKeys.GenerateX25519Keypair()
			privRaw, err := base64.RawURLEncoding.DecodeString(privB64)
			if err != nil {
				t.Fatal(err)
			}
			srvPriv, err := ecdh.X25519().NewPrivateKey(privRaw)
			if err != nil {
				t.Fatal(err)
			}

			ln, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer ln.Close()

			srvErrCh := make(chan error, 1)
			go func() {
				rawConn, err := ln.Accept()
				if err != nil {
					srvErrCh <- err
					return
				}
				defer rawConn.Close()
				srvErrCh <- serveMockRealityTLS13(rawConn, srvPriv, []byte{0xa1, 0xb2, 0xc3, 0xd4}, tamperHMAC)
			}()

			protector := &testutil.FakeProtector{}
			rc, err := DialREALITY(context.Background(), &api.VLESSConfig{
				ServerAddress:   ln.Addr().String(),
				ServerName:      "camo.local",
				PublicKeyBase64: srvPubB64,
				ShortIDHex:      "a1b2c3d4",
				Fingerprint:     "chrome",
			}, protector)
			if err != nil {
				<-srvErrCh
				return err
			}
			defer rc.Close()

			if protector.Calls() == 0 {
				t.Fatal("expected protector to be invoked")
			}
			got := make([]byte, 10)
			if _, err := io.ReadFull(rc.TLSConn(), got); err != nil {
				t.Fatalf("read from RealityConn: %v", err)
			}
			if string(got) != "REALITY-OK" {
				t.Fatalf("got %q, want REALITY-OK", string(got))
			}
			if srvErr := <-srvErrCh; srvErr != nil {
				t.Fatalf("server error: %v", srvErr)
			}
			return nil
		}

		if err := runCase(t, false); err != nil {
			t.Fatalf("expected valid REALITY handshake to succeed, got: %v", err)
		}
		err := runCase(t, true)
		if err == nil || !strings.Contains(err.Error(), "certificate HMAC mismatch") {
			t.Fatalf("expected certificate HMAC mismatch on tampered cert, got: %v", err)
		}
	})
}

func serveMockRealityTLS13(conn net.Conn, srvStatic *ecdh.PrivateKey, wantShortID []byte, tamperHMAC bool) error {
	var hdr [5]byte
	if _, err := io.ReadFull(conn, hdr[:]); err != nil {
		return err
	}
	recLen := int(binary.BigEndian.Uint16(hdr[3:5]))
	hsBody := make([]byte, recLen)
	if _, err := io.ReadFull(conn, hsBody); err != nil {
		return err
	}
	if len(hsBody) < 71 {
		return errors.New("short client hello")
	}
	random := hsBody[6:38]
	sessionID := append([]byte(nil), hsBody[39:71]...)

	ch := utls.UnmarshalClientHello(hsBody)
	if ch == nil {
		return errors.New("failed to unmarshal ClientHello")
	}
	var clientPubBytes []byte
	for _, ks := range ch.KeyShares {
		if ks.Group == utls.X25519 || len(ks.Data) == 32 {
			clientPubBytes = ks.Data
			break
		}
	}
	if len(clientPubBytes) != 32 {
		return errors.New("no X25519 keyshare in ClientHello")
	}
	clientPub, err := ecdh.X25519().NewPublicKey(clientPubBytes)
	if err != nil {
		return err
	}

	sharedAuth, err := srvStatic.ECDH(clientPub)
	if err != nil {
		return err
	}
	authKey := make([]byte, 32)
	if _, err := io.ReadFull(hkdf.New(sha256.New, sharedAuth, random[:20], []byte("REALITY")), authKey); err != nil {
		return err
	}

	aad := append([]byte(nil), hsBody...)
	for i := 39; i < 71; i++ {
		aad[i] = 0
	}
	authBlock, err := aes.NewCipher(authKey)
	if err != nil {
		return err
	}
	authGCM, err := cipher.NewGCM(authBlock)
	if err != nil {
		return err
	}
	plainSID, err := authGCM.Open(nil, random[20:32], sessionID, aad)
	if err != nil {
		return err
	}
	if !bytes.Equal(plainSID[8:8+len(wantShortID)], wantShortID) {
		return errors.New("short_id mismatch")
	}

	// Mint ephemeral Ed25519 cert with REALITY HMAC-SHA512 signature.
	edPub, edPriv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject:      pkix.Name{CommonName: "camo.local"},
		DNSNames:     []string{"camo.local"},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, edPub, edPriv)
	if err != nil {
		return err
	}
	parsedCert, err := x509.ParseCertificate(der)
	if err != nil {
		return err
	}
	mac := hmac.New(sha512.New, authKey)
	mac.Write(edPub)
	hmacSig := mac.Sum(nil)
	if tamperHMAC {
		hmacSig[0] ^= 0xff
	}
	patchedDER := bytes.Replace(der, parsedCert.Signature, hmacSig, 1)

	// Minimal TLS 1.3 server handshake (TLS_AES_128_GCM_SHA256 + X25519 + Ed25519).
	sEphPriv, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	sharedHS, err := sEphPriv.ECDH(clientPub)
	if err != nil {
		return err
	}

	transcript := sha256.New()
	transcript.Write(hsBody)

	var srvRandom [32]byte
	_, _ = rand.Read(srvRandom[:])
	shMsg := buildTLS13ServerHello(srvRandom[:], sessionID, sEphPriv.PublicKey().Bytes())
	transcript.Write(shMsg)

	var out bytes.Buffer
	writeTLSRecord(&out, 0x16, shMsg)
	writeTLSRecord(&out, 0x14, []byte{0x01}) // middlebox compat CCS

	zeros32 := make([]byte, 32)
	emptyHash := sha256.Sum256(nil)
	earlySecret := hkdf.Extract(sha256.New, zeros32, nil)
	derivedEarly := tls13ExpandLabel(earlySecret, "derived", emptyHash[:], 32)
	hsSecret := hkdf.Extract(sha256.New, sharedHS, derivedEarly)
	hsTranscript := transcript.Sum(nil)
	sHsTraffic := tls13ExpandLabel(hsSecret, "s hs traffic", hsTranscript, 32)
	sHsKey := tls13ExpandLabel(sHsTraffic, "key", nil, 16)
	sHsIV := tls13ExpandLabel(sHsTraffic, "iv", nil, 12)

	sHsBlock, _ := aes.NewCipher(sHsKey)
	sHsGCM, _ := cipher.NewGCM(sHsBlock)
	var sSeq uint64

	eeMsg := []byte{0x08, 0x00, 0x00, 0x02, 0x00, 0x00}
	transcript.Write(eeMsg)
	writeTLS13EncryptedRecord(&out, sHsGCM, sHsIV, &sSeq, 0x16, eeMsg)

	certMsg := buildTLS13Certificate(patchedDER)
	transcript.Write(certMsg)
	writeTLS13EncryptedRecord(&out, sHsGCM, sHsIV, &sSeq, 0x16, certMsg)

	var cvInput bytes.Buffer
	cvInput.Write(bytes.Repeat([]byte{0x20}, 64))
	cvInput.WriteString("TLS 1.3, server CertificateVerify")
	cvInput.WriteByte(0x00)
	cvInput.Write(transcript.Sum(nil))
	cvSig := ed25519.Sign(edPriv, cvInput.Bytes())
	cvMsg := make([]byte, 4+4+len(cvSig))
	cvMsg[0] = 0x0f
	cvMsg[1], cvMsg[2], cvMsg[3] = byte((4+len(cvSig))>>16), byte((4+len(cvSig))>>8), byte(4+len(cvSig))
	binary.BigEndian.PutUint16(cvMsg[4:6], 0x0807) // Ed25519
	binary.BigEndian.PutUint16(cvMsg[6:8], uint16(len(cvSig)))
	copy(cvMsg[8:], cvSig)
	transcript.Write(cvMsg)
	writeTLS13EncryptedRecord(&out, sHsGCM, sHsIV, &sSeq, 0x16, cvMsg)

	finKey := tls13ExpandLabel(sHsTraffic, "finished", nil, 32)
	finMac := hmac.New(sha256.New, finKey)
	finMac.Write(transcript.Sum(nil))
	finVerify := finMac.Sum(nil)
	finMsg := append([]byte{0x14, 0x00, 0x00, 0x20}, finVerify...)
	transcript.Write(finMsg)
	writeTLS13EncryptedRecord(&out, sHsGCM, sHsIV, &sSeq, 0x16, finMsg)

	derivedHS := tls13ExpandLabel(hsSecret, "derived", emptyHash[:], 32)
	masterSecret := hkdf.Extract(sha256.New, zeros32, derivedHS)
	sAppTraffic := tls13ExpandLabel(masterSecret, "s ap traffic", transcript.Sum(nil), 32)
	sAppKey := tls13ExpandLabel(sAppTraffic, "key", nil, 16)
	sAppIV := tls13ExpandLabel(sAppTraffic, "iv", nil, 12)
	sAppBlock, _ := aes.NewCipher(sAppKey)
	sAppGCM, _ := cipher.NewGCM(sAppBlock)
	var sAppSeq uint64
	writeTLS13EncryptedRecord(&out, sAppGCM, sAppIV, &sAppSeq, 0x17, []byte("REALITY-OK"))

	if _, err := conn.Write(out.Bytes()); err != nil {
		return err
	}
	return nil
}

func tls13ExpandLabel(secret []byte, label string, context []byte, length int) []byte {
	fullLabel := "tls13 " + label
	info := make([]byte, 0, 2+1+len(fullLabel)+1+len(context))
	info = append(info, byte(length>>8), byte(length))
	info = append(info, byte(len(fullLabel)))
	info = append(info, fullLabel...)
	info = append(info, byte(len(context)))
	info = append(info, context...)
	out := make([]byte, length)
	_, _ = io.ReadFull(hkdf.Expand(sha256.New, secret, info), out)
	return out
}

func buildTLS13ServerHello(random, sessionID, pubKey []byte) []byte {
	var ext bytes.Buffer
	// supported_versions: TLS 1.3 (0x0304)
	ext.Write([]byte{0x00, 0x2b, 0x00, 0x02, 0x03, 0x04})
	// key_share: X25519 (0x001d), 32 bytes
	ext.Write([]byte{0x00, 0x33, 0x00, 0x24, 0x00, 0x1d, 0x00, 0x20})
	ext.Write(pubKey)

	var body bytes.Buffer
	body.Write([]byte{0x03, 0x03})
	body.Write(random)
	body.WriteByte(byte(len(sessionID)))
	body.Write(sessionID)
	body.Write([]byte{0x13, 0x01}) // TLS_AES_128_GCM_SHA256
	body.WriteByte(0x00)
	_ = binary.Write(&body, binary.BigEndian, uint16(ext.Len()))
	body.Write(ext.Bytes())

	msg := make([]byte, 4+body.Len())
	msg[0] = 0x02
	msg[1], msg[2], msg[3] = byte(body.Len()>>16), byte(body.Len()>>8), byte(body.Len())
	copy(msg[4:], body.Bytes())
	return msg
}

func buildTLS13Certificate(der []byte) []byte {
	entryLen := 3 + len(der) + 2
	listLen := entryLen
	bodyLen := 1 + 3 + listLen
	msg := make([]byte, 4+bodyLen)
	msg[0] = 0x0b
	msg[1], msg[2], msg[3] = byte(bodyLen>>16), byte(bodyLen>>8), byte(bodyLen)
	msg[4] = 0x00 // request context len = 0
	msg[5], msg[6], msg[7] = byte(listLen>>16), byte(listLen>>8), byte(listLen)
	msg[8], msg[9], msg[10] = byte(len(der)>>16), byte(len(der)>>8), byte(len(der))
	copy(msg[11:11+len(der)], der)
	// extensions len = 0 at tail (already zero)
	return msg
}

func writeTLSRecord(w *bytes.Buffer, recType byte, payload []byte) {
	w.WriteByte(recType)
	w.Write([]byte{0x03, 0x03})
	_ = binary.Write(w, binary.BigEndian, uint16(len(payload)))
	w.Write(payload)
}

func writeTLS13EncryptedRecord(w *bytes.Buffer, aead cipher.AEAD, iv []byte, seq *uint64, innerType byte, payload []byte) {
	nonce := make([]byte, 12)
	copy(nonce, iv)
	var seqBuf [8]byte
	binary.BigEndian.PutUint64(seqBuf[:], *seq)
	for i := 0; i < 8; i++ {
		nonce[4+i] ^= seqBuf[i]
	}
	*seq++

	plain := make([]byte, len(payload)+1)
	copy(plain, payload)
	plain[len(payload)] = innerType

	ctLen := len(plain) + aead.Overhead()
	aad := []byte{0x17, 0x03, 0x03, byte(ctLen >> 8), byte(ctLen)}
	ct := aead.Seal(nil, nonce, plain, aad)
	w.Write(aad)
	w.Write(ct)
}
