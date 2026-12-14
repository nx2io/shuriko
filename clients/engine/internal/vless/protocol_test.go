package vless

import (
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"strings"
	"testing"
)

func TestParseUUID(t *testing.T) {
	want := [16]byte{0x11, 0x11, 0x11, 0x11, 0x22, 0x22, 0x33, 0x33, 0x44, 0x44, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55}

	for _, in := range []string{
		"11111111-2222-3333-4444-555555555555",
		"11111111222233334444555555555555",
		"  11111111-2222-3333-4444-555555555555 \n",
		"11111111-2222-3333-4444-555555555555",
	} {
		got, err := ParseUUID(in)
		if err != nil {
			t.Fatalf("ParseUUID(%q): %v", in, err)
		}
		if got != want {
			t.Fatalf("ParseUUID(%q) = %x, want %x", in, got, want)
		}
	}

	if _, err := ParseUUID("1111"); err == nil {
		t.Fatal("expected error for short UUID")
	}
	if _, err := ParseUUID("zzzzzzzz-2222-3333-4444-555555555555"); err == nil {
		t.Fatal("expected error for invalid hex UUID")
	}
}

func TestEncodeRequestHeader(t *testing.T) {
	uuid, err := ParseUUID("11111111-2222-3333-4444-555555555555")
	if err != nil {
		t.Fatalf("ParseUUID: %v", err)
	}

	hdr, err := EncodeRequestHeader(uuid, cmdTCP, "1.1.1.1:443", "xtls-rprx-vision")
	if err != nil {
		t.Fatalf("EncodeRequestHeader: %v", err)
	}
	if hdr[0] != 0x00 {
		t.Fatalf("expected version 0, got %d", hdr[0])
	}
	if !bytes.Equal(hdr[1:17], uuid[:]) {
		t.Fatalf("uuid mismatch in header")
	}
	// addonLen = 2 + len("xtls-rprx-vision") = 18
	if hdr[17] != 18 || hdr[18] != 0x0a || hdr[19] != 16 {
		t.Fatalf("unexpected addon encoding: %x", hdr[17:22])
	}
	if string(hdr[20:36]) != "xtls-rprx-vision" {
		t.Fatalf("unexpected flow string: %q", string(hdr[20:36]))
	}
	// cmdTCP, port 443 (0x01, 0xbb), addrIPv4 (0x01), 1.1.1.1
	tail := hdr[36:]
	wantTail := []byte{0x01, 0x01, 0xbb, 0x01, 1, 1, 1, 1}
	if !bytes.Equal(tail, wantTail) {
		t.Fatalf("tail mismatch: got %x want %x", tail, wantTail)
	}
}

func TestEncodeRequestHeaderVariantsAndErrors(t *testing.T) {
	var uuid [16]byte

	t.Run("ipv6 without flow", func(t *testing.T) {
		hdr, err := EncodeRequestHeader(uuid, cmdTCP, "[2001:db8::1]:8443", "")
		if err != nil {
			t.Fatalf("EncodeRequestHeader IPv6: %v", err)
		}
		if hdr[17] != 0 {
			t.Fatalf("addonLen = %d, want 0", hdr[17])
		}
		// cmdTCP, port 8443 (0x20fb), addrIPv6 (0x03)
		if hdr[18] != cmdTCP || binary.BigEndian.Uint16(hdr[19:21]) != 8443 || hdr[21] != addrIPv6 {
			t.Fatalf("unexpected IPv6 header tail: %x", hdr[18:])
		}
		if len(hdr) != 1+16+1+1+2+1+16 {
			t.Fatalf("unexpected IPv6 header length: %d", len(hdr))
		}
	})

	t.Run("domain with cmdUDP ignores flow", func(t *testing.T) {
		hdr, err := EncodeRequestHeader(uuid, cmdUDP, "dns.google:53", "xtls-rprx-vision")
		if err != nil {
			t.Fatalf("EncodeRequestHeader domain/UDP: %v", err)
		}
		if hdr[17] != 0 {
			t.Fatalf("expected UDP to omit flow addons, got addonLen=%d", hdr[17])
		}
		if hdr[18] != cmdUDP || hdr[21] != addrDomain || hdr[22] != byte(len("dns.google")) {
			t.Fatalf("unexpected domain header: %x", hdr[18:])
		}
		if string(hdr[23:]) != "dns.google" {
			t.Fatalf("domain = %q, want dns.google", string(hdr[23:]))
		}
	})

	t.Run("errors", func(t *testing.T) {
		badCases := []struct {
			name string
			cmd  byte
			dest string
			flow string
		}{
			{"missing port", cmdTCP, "1.1.1.1", ""},
			{"non-numeric port", cmdTCP, "1.1.1.1:http", ""},
			{"port out of range", cmdTCP, "1.1.1.1:70000", ""},
			{"empty host", cmdTCP, ":443", ""},
			{"domain too long", cmdTCP, strings.Repeat("a", 256) + ":443", ""},
			{"flow too long", cmdTCP, "1.1.1.1:443", strings.Repeat("x", 128)},
		}
		for _, tc := range badCases {
			t.Run(tc.name, func(t *testing.T) {
				if _, err := EncodeRequestHeader(uuid, tc.cmd, tc.dest, tc.flow); err == nil {
					t.Fatal("expected error, got nil")
				}
			})
		}
	})
}

func TestReadResponseHeader(t *testing.T) {
	if err := ReadResponseHeader(bytes.NewReader([]byte{0x00, 0x00})); err != nil {
		t.Fatalf("zero-addon header: %v", err)
	}
	if err := ReadResponseHeader(bytes.NewReader([]byte{0x00, 0x03, 0xaa, 0xbb, 0xcc})); err != nil {
		t.Fatalf("3-byte addon header: %v", err)
	}
	if err := ReadResponseHeader(bytes.NewReader([]byte{0x01, 0x00})); err == nil {
		t.Fatal("expected error on bad version")
	}
	if err := ReadResponseHeader(bytes.NewReader([]byte{0x00, 0x05, 0x01})); !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("expected ErrUnexpectedEOF on truncated addons, got %v", err)
	}
}

func TestUDPConnFraming(t *testing.T) {
	clientSide, serverSide := net.Pipe()
	defer clientSide.Close()
	defer serverSide.Close()

	reqHdr := []byte{0x00, 0x01, 0x02}
	u := newUDPConn(clientSide, reqHdr)

	// Payload > 65535 must fail immediately.
	if _, err := u.Write(make([]byte, 65536)); err == nil {
		t.Fatal("expected error for >65535 UDP payload")
	}

	errCh := make(chan error, 1)
	go func() {
		// Expect reqHdr + 2-byte len + "ping"
		buf := make([]byte, len(reqHdr)+2+4)
		if _, err := io.ReadFull(serverSide, buf); err != nil {
			errCh <- err
			return
		}
		if !bytes.Equal(buf[:len(reqHdr)], reqHdr) {
			errCh <- errors.New("missing request header")
			return
		}
		if binary.BigEndian.Uint16(buf[len(reqHdr):len(reqHdr)+2]) != 4 || string(buf[len(reqHdr)+2:]) != "ping" {
			errCh <- errors.New("bad first datagram")
			return
		}

		// Send VLESS response header + zero-len packet + "pong" + oversized "abcdef"
		var resp bytes.Buffer
		resp.Write([]byte{0x00, 0x00})             // response header
		resp.Write([]byte{0x00, 0x00})             // 0-length packet
		resp.Write([]byte{0x00, 0x04})             // 4-byte packet
		resp.WriteString("pong")                   // payload
		resp.Write([]byte{0x00, 0x06})             // 6-byte packet
		resp.WriteString("abcdef")                 // payload
		_, err := serverSide.Write(resp.Bytes())
		errCh <- err
	}()

	if n, err := u.Write([]byte("ping")); err != nil || n != 4 {
		t.Fatalf("Write: n=%d err=%v", n, err)
	}

	buf := make([]byte, 4)
	// First read gets zero-length packet.
	n, err := u.Read(buf)
	if err != nil || n != 0 {
		t.Fatalf("first Read (zero len): n=%d err=%v", n, err)
	}
	// Second read gets "pong".
	n, err = u.Read(buf)
	if err != nil || string(buf[:n]) != "pong" {
		t.Fatalf("second Read: n=%d data=%q err=%v", n, buf[:n], err)
	}
	// Third read into 4-byte buffer drains 6-byte frame and truncates cleanly to 4 bytes.
	n, err = u.Read(buf)
	if err != nil || string(buf[:n]) != "abcd" {
		t.Fatalf("third Read: n=%d data=%q err=%v", n, buf[:n], err)
	}

	if err := <-errCh; err != nil {
		t.Fatalf("server goroutine error: %v", err)
	}
}
