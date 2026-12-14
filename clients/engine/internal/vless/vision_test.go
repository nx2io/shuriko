package vless

import (
	"bytes"
	"crypto/tls"
	"encoding/binary"
	"io"
	"net"
	"testing"
	"time"

	"dev.shuriko.vpn/engine/internal/testutil"
	utls "github.com/refraction-networking/utls"
)

func newTestRealityPair(t *testing.T) (*RealityConn, net.Conn, net.Conn) {
	t.Helper()
	clientPipe, serverPipe := net.Pipe()
	capped := newRecordCappedConn(clientPipe)

	cert, _ := testutil.TempKeys.GenerateSelfSignedCert(t, "vision.test.local")
	srvTLS := tls.Server(serverPipe, &tls.Config{
		Certificates: []tls.Certificate{cert},
		MinVersion:   tls.VersionTLS13,
		MaxVersion:   tls.VersionTLS13,
	})
	cliUTLS := utls.UClient(capped, &utls.Config{
		ServerName:         "vision.test.local",
		InsecureSkipVerify: true,
	}, utls.HelloGolang)

	errCh := make(chan error, 1)
	go func() {
		errCh <- srvTLS.Handshake()
	}()
	if err := cliUTLS.Handshake(); err != nil {
		_ = clientPipe.Close()
		_ = serverPipe.Close()
		t.Fatalf("uTLS handshake failed: %v", err)
	}
	if err := <-errCh; err != nil {
		_ = clientPipe.Close()
		_ = serverPipe.Close()
		t.Fatalf("server TLS handshake failed: %v", err)
	}

	rc := &RealityConn{
		tlsConn: cliUTLS,
		rawConn: clientPipe,
		capped:  capped,
	}
	t.Cleanup(func() {
		// Unblock any pending TLS close_notify writes on synchronous net.Pipe().
		_ = clientPipe.Close()
		_ = serverPipe.Close()
		_ = srvTLS.Close()
		_ = rc.Close()
	})
	return rc, srvTLS, serverPipe
}

func TestChoosePaddingLenBounds(t *testing.T) {
	for _, longPad := range []bool{false, true} {
		for _, contentLen := range []int{0, 10, 500, 900, maxVisionChunk, 8192} {
			pad := choosePaddingLen(contentLen, longPad)
			if pad < 0 {
				t.Fatalf("negative padding %d for contentLen=%d", pad, contentLen)
			}
			maxAllowed := 8192 - 21 - contentLen
			if maxAllowed < 0 {
				maxAllowed = 0
			}
			if pad > maxAllowed {
				t.Fatalf("padding %d exceeds max %d for contentLen=%d", pad, maxAllowed, contentLen)
			}
		}
	}
}

func TestVisionConnPlaintextWriteAndNonVisionDownlinkPassthrough(t *testing.T) {
	rc, srvTLS, _ := newTestRealityPair(t)

	uuid, _ := ParseUUID("11111111-2222-3333-4444-555555555555")
	reqHdr := []byte{0x00, 0xaa, 0xbb}
	vc := NewVisionConn(rc, uuid, reqHdr)

	// Zero-length write and read are no-ops.
	if n, err := vc.Write(nil); err != nil || n != 0 {
		t.Fatalf("empty Write: n=%d err=%v", n, err)
	}
	if n, err := vc.Read(nil); err != nil || n != 0 {
		t.Fatalf("empty Read: n=%d err=%v", n, err)
	}

	done := make(chan error, 1)
	go func() {
		// 1. Expect reqHdr + UUID(16) + cmdEnd(1) + contentLen(2) + padLen(2) + "hello" + pad
		hdr := make([]byte, len(reqHdr)+21)
		if _, err := io.ReadFull(srvTLS, hdr); err != nil {
			done <- err
			return
		}
		if !bytes.Equal(hdr[:len(reqHdr)], reqHdr) {
			done <- io.ErrUnexpectedEOF
			return
		}
		vHdr := hdr[len(reqHdr):]
		if !bytes.Equal(vHdr[:16], uuid[:]) || vHdr[16] != visionCmdEnd {
			done <- io.ErrShortWrite
			return
		}
		cLen := int(binary.BigEndian.Uint16(vHdr[17:19]))
		pLen := int(binary.BigEndian.Uint16(vHdr[19:21]))
		body := make([]byte, cLen+pLen)
		if _, err := io.ReadFull(srvTLS, body); err != nil {
			done <- err
			return
		}
		if string(body[:cLen]) != "hello" {
			done <- io.ErrUnexpectedEOF
			return
		}

		// 2. Subsequent write must pass through unpadded.
		second := make([]byte, 5)
		if _, err := io.ReadFull(srvTLS, second); err != nil {
			done <- err
			return
		}
		if string(second) != "world" {
			done <- io.ErrUnexpectedEOF
			return
		}

		// 3. Server responds WITHOUT Vision UUID framing (tests downPendingBuf passthrough).
		_, err := srvTLS.Write([]byte{0x00, 0x00})
		if err == nil {
			_, err = srvTLS.Write([]byte("PLAIN-SERVER-REPLY"))
		}
		done <- err
	}()

	if n, err := vc.Write([]byte("hello")); err != nil || n != 5 {
		t.Fatalf("first Write: n=%d err=%v", n, err)
	}
	if n, err := vc.Write([]byte("world")); err != nil || n != 5 {
		t.Fatalf("second Write: n=%d err=%v", n, err)
	}

	// Read with tiny buffer first to exercise downPendingBuf, then read rest.
	small := make([]byte, 6)
	n, err := vc.Read(small)
	if err != nil || string(small[:n]) != "PLAIN-" {
		t.Fatalf("first Read: n=%d data=%q err=%v", n, small[:n], err)
	}
	rest := make([]byte, 32)
	n, err = vc.Read(rest)
	if err != nil || string(rest[:n]) != "SERVER-REPLY" {
		t.Fatalf("second Read: n=%d data=%q err=%v", n, rest[:n], err)
	}

	if err := <-done; err != nil {
		t.Fatalf("server error: %v", err)
	}
}

func TestVisionConnDownlinkCommandsAndDirectSplice(t *testing.T) {
	rc, srvTLS, srvRaw := newTestRealityPair(t)

	uuid, _ := ParseUUID("11111111-2222-3333-4444-555555555555")
	vc := NewVisionConn(rc, uuid, nil)

	// Verify NetConn metadata/deadline passthrough.
	if vc.LocalAddr() == nil || vc.RemoteAddr() == nil {
		t.Fatal("expected non-nil LocalAddr/RemoteAddr")
	}
	_ = vc.SetDeadline(time.Now().Add(5 * time.Second))
	_ = vc.SetReadDeadline(time.Now().Add(5 * time.Second))
	_ = vc.SetWriteDeadline(time.Now().Add(5 * time.Second))

	errCh := make(chan error, 1)
	go func() {
		// Read inner TLS ClientHello frame (with UUID + visionCmdContinue)
		var vHdr [21]byte
		if _, err := io.ReadFull(srvTLS, vHdr[:]); err != nil {
			errCh <- err
			return
		}
		cLen := int(binary.BigEndian.Uint16(vHdr[17:19]))
		pLen := int(binary.BigEndian.Uint16(vHdr[19:21]))
		if _, err := io.CopyN(io.Discard, srvTLS, int64(cLen+pLen)); err != nil {
			errCh <- err
			return
		}

		// Send VLESS response header + Vision UUID + visionCmdContinue with TLS 1.3 ServerHello payload.
		serverHello := append([]byte{0x16, 0x03, 0x03, 0x00, 0x0c, 0x02}, tls13VersionExt...)
		var frame1 bytes.Buffer
		frame1.Write([]byte{0x00, 0x00}) // VLESS response header
		frame1.Write(uuid[:])
		frame1.WriteByte(visionCmdContinue)
		_ = binary.Write(&frame1, binary.BigEndian, uint16(len(serverHello)))
		_ = binary.Write(&frame1, binary.BigEndian, uint16(4)) // 4 bytes padding
		frame1.Write(serverHello)
		frame1.Write([]byte{1, 2, 3, 4})

		// Frame 2: zero-content padding frame with visionCmdDirect -> switches downlink to raw!
		frame1.WriteByte(visionCmdDirect)
		_ = binary.Write(&frame1, binary.BigEndian, uint16(0))
		_ = binary.Write(&frame1, binary.BigEndian, uint16(3))
		frame1.Write([]byte{9, 9, 9})
		if _, err := srvTLS.Write(frame1.Bytes()); err != nil {
			errCh <- err
			return
		}

		// Expect uplink inner TLS AppData frame with visionCmdDirect (since innerTLS13 was detected!).
		var hdr2 [5]byte
		if _, err := io.ReadFull(srvTLS, hdr2[:]); err != nil {
			errCh <- err
			return
		}
		if hdr2[0] != visionCmdDirect {
			errCh <- io.ErrUnexpectedEOF
			return
		}
		cLen2 := int(binary.BigEndian.Uint16(hdr2[1:3]))
		pLen2 := int(binary.BigEndian.Uint16(hdr2[3:5]))
		if _, err := io.CopyN(io.Discard, srvTLS, int64(cLen2+pLen2)); err != nil {
			errCh <- err
			return
		}

		// Now BOTH directions are in direct raw mode on srvRaw/clientPipe!
		rawUp := make([]byte, 10)
		if _, err := io.ReadFull(srvRaw, rawUp); err != nil {
			errCh <- err
			return
		}
		if string(rawUp) != "RAW-UPLINK" {
			errCh <- io.ErrUnexpectedEOF
			return
		}
		_, err := srvRaw.Write([]byte("RAW-DOWNLINK"))
		errCh <- err
	}()

	// 1. Send inner TLS ClientHello to trigger upInnerTLS = true.
	clientHello := []byte{0x16, 0x03, 0x01, 0x00, 0x04, 0x01, 0xaa, 0xbb, 0xcc}
	if _, err := vc.Write(clientHello); err != nil {
		t.Fatalf("Write ClientHello: %v", err)
	}

	// 2. Read ServerHello (sets innerTLS13 = true).
	shBuf := make([]byte, 32)
	n, err := vc.Read(shBuf)
	if err != nil || n != 12 {
		t.Fatalf("Read ServerHello: n=%d err=%v", n, err)
	}
	if !vc.innerTLS13.Load() {
		t.Fatal("expected innerTLS13 to be detected from ServerHello")
	}

	// 3. Send inner TLS AppData -> transitions uplink to Direct (visionCmdDirect).
	if _, err := vc.Write([]byte{0x17, 0x03, 0x03, 0x00, 0x02, 'O', 'K'}); err != nil {
		t.Fatalf("Write AppData: %v", err)
	}
	if !vc.upDirect {
		t.Fatal("expected upDirect to be true after inner TLS 1.3 AppData")
	}

	// 4. Write raw uplink and read raw downlink after zero-content visionCmdDirect frame.
	if _, err := vc.Write([]byte("RAW-UPLINK")); err != nil {
		t.Fatalf("Write raw uplink: %v", err)
	}
	rawDown := make([]byte, 12)
	if _, err := io.ReadFull(vc, rawDown); err != nil {
		t.Fatalf("Read raw downlink: %v", err)
	}
	if string(rawDown) != "RAW-DOWNLINK" {
		t.Fatalf("got %q, want RAW-DOWNLINK", string(rawDown))
	}
	if err := <-errCh; err != nil {
		t.Fatalf("server error: %v", err)
	}
}

func TestVisionConnDirectRawBidirectionalAndUnknownCommand(t *testing.T) {
	t.Run("raw bidirectional after direct", func(t *testing.T) {
		rc, srvTLS, srvRaw := newTestRealityPair(t)

		uuid, _ := ParseUUID("11111111-2222-3333-4444-555555555555")
		vc := NewVisionConn(rc, uuid, nil)

		errCh := make(chan error, 1)
		go func() {
			var vHdr [21]byte
			if _, err := io.ReadFull(srvTLS, vHdr[:]); err != nil {
				errCh <- err
				return
			}
			cLen := int(binary.BigEndian.Uint16(vHdr[17:19]))
			pLen := int(binary.BigEndian.Uint16(vHdr[19:21]))
			if _, err := io.CopyN(io.Discard, srvTLS, int64(cLen+pLen)); err != nil {
				errCh <- err
				return
			}

			serverHello := append([]byte{0x16, 0x03, 0x03, 0x00, 0x0c, 0x02}, tls13VersionExt...)
			var frame bytes.Buffer
			frame.Write([]byte{0x00, 0x00})
			frame.Write(uuid[:])
			frame.WriteByte(visionCmdDirect)
			_ = binary.Write(&frame, binary.BigEndian, uint16(len(serverHello)))
			_ = binary.Write(&frame, binary.BigEndian, uint16(0))
			frame.Write(serverHello)
			if _, err := srvTLS.Write(frame.Bytes()); err != nil {
				errCh <- err
				return
			}

			var hdr2 [5]byte
			if _, err := io.ReadFull(srvTLS, hdr2[:]); err != nil {
				errCh <- err
				return
			}
			cLen2 := int(binary.BigEndian.Uint16(hdr2[1:3]))
			pLen2 := int(binary.BigEndian.Uint16(hdr2[3:5]))
			if _, err := io.CopyN(io.Discard, srvTLS, int64(cLen2+pLen2)); err != nil {
				errCh <- err
				return
			}

			rawUp := make([]byte, 10)
			if _, err := io.ReadFull(srvRaw, rawUp); err != nil {
				errCh <- err
				return
			}
			if string(rawUp) != "RAW-UPLINK" {
				errCh <- io.ErrUnexpectedEOF
				return
			}
			_, err := srvRaw.Write([]byte("RAW-DOWNLINK"))
			errCh <- err
		}()

		if _, err := vc.Write([]byte{0x16, 0x03, 0x01, 0x00, 0x04, 0x01, 1, 2, 3}); err != nil {
			t.Fatalf("Write ClientHello: %v", err)
		}
		shBuf := make([]byte, 32)
		if _, err := vc.Read(shBuf); err != nil {
			t.Fatalf("Read ServerHello: %v", err)
		}
		if _, err := vc.Write([]byte{0x17, 0x03, 0x03, 0x00, 0x01, 'A'}); err != nil {
			t.Fatalf("Write AppData: %v", err)
		}
		if _, err := vc.Write([]byte("RAW-UPLINK")); err != nil {
			t.Fatalf("Write raw uplink: %v", err)
		}
		rawDown := make([]byte, 12)
		if _, err := io.ReadFull(vc, rawDown); err != nil {
			t.Fatalf("Read raw downlink: %v", err)
		}
		if string(rawDown) != "RAW-DOWNLINK" {
			t.Fatalf("got %q, want RAW-DOWNLINK", string(rawDown))
		}
		if err := <-errCh; err != nil {
			t.Fatalf("server error: %v", err)
		}
	})

	t.Run("unknown command returns error", func(t *testing.T) {
		rc, srvTLS, _ := newTestRealityPair(t)

		uuid, _ := ParseUUID("11111111-2222-3333-4444-555555555555")
		vc := NewVisionConn(rc, uuid, nil)

		go func() {
			var frame bytes.Buffer
			frame.Write([]byte{0x00, 0x00})
			frame.Write(uuid[:])
			frame.WriteByte(0x7f) // unknown cmd
			_ = binary.Write(&frame, binary.BigEndian, uint16(1))
			_ = binary.Write(&frame, binary.BigEndian, uint16(0))
			frame.WriteByte('X')
			_, _ = srvTLS.Write(frame.Bytes())
		}()

		buf := make([]byte, 8)
		if _, err := vc.Read(buf); err == nil {
			t.Fatal("expected error for unknown vision command")
		}
	})
}
