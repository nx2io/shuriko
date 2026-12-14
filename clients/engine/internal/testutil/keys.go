package testutil

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"math/big"
	"testing"
	"time"

	"golang.org/x/crypto/curve25519"
)

// TempKeys provides ephemeral cryptographic key and certificate helpers for tests.
var TempKeys = struct {
	RandomBase64           func(n int) string
	RandomBase64URL        func(n int) string
	GenerateX25519Keypair  func() (privB64URL, pubB64URL string)
	GenerateSelfSignedCert func(t testing.TB, dnsName string) (tls.Certificate, string)
}{
	RandomBase64: func(n int) string {
		b := make([]byte, n)
		_, _ = rand.Read(b)
		return base64.StdEncoding.EncodeToString(b)
	},
	RandomBase64URL: func(n int) string {
		b := make([]byte, n)
		_, _ = rand.Read(b)
		return base64.RawURLEncoding.EncodeToString(b)
	},
	GenerateX25519Keypair: func() (string, string) {
		var priv [32]byte
		_, _ = rand.Read(priv[:])
		priv[0] &= 248
		priv[31] &= 127
		priv[31] |= 64
		pub, _ := curve25519.X25519(priv[:], curve25519.Basepoint)
		return base64.RawURLEncoding.EncodeToString(priv[:]), base64.RawURLEncoding.EncodeToString(pub)
	},
	GenerateSelfSignedCert: func(t testing.TB, dnsName string) (tls.Certificate, string) {
		t.Helper()
		key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		tmpl := &x509.Certificate{
			SerialNumber: big.NewInt(1),
			Subject:      pkix.Name{CommonName: dnsName},
			DNSNames:     []string{dnsName},
			NotBefore:    time.Now().Add(-time.Hour),
			NotAfter:     time.Now().Add(24 * time.Hour),
			KeyUsage:     x509.KeyUsageDigitalSignature,
			ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		}
		der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
		if err != nil {
			t.Fatal(err)
		}
		sum := sha256.Sum256(der)
		return tls.Certificate{
			Certificate: [][]byte{der},
			PrivateKey:  key,
		}, hex.EncodeToString(sum[:])
	},
}
