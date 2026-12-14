package vless

import (
	"bytes"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"io"
	"math/big"
	"net"
	"sync"
	"sync/atomic"
	"time"
)

const (
	visionCmdContinue byte = 0x00
	visionCmdEnd      byte = 0x01
	visionCmdDirect   byte = 0x02

	maxVisionChunk = 8192 - 21 - 256
)

var (
	tlsClientHelloPrefix = []byte{0x16, 0x03}
	tlsServerHelloPrefix = []byte{0x16, 0x03, 0x03}
	tlsAppDataPrefix     = []byte{0x17, 0x03, 0x03}
	tls13VersionExt      = []byte{0x00, 0x2b, 0x00, 0x02, 0x03, 0x04}
)

// VisionConn implements the xtls-rprx-vision padding and direct-copy splice
// protocol over a RealityConn and VLESS v0 TCP stream.
type VisionConn struct {
	rc   *RealityConn
	uuid [16]byte

	// Uplink state (guarded by writeMu).
	writeMu           sync.Mutex
	pendingReqHeader  []byte
	wroteUUID         bool
	upPadding         bool
	upDirect          bool
	upInnerTLS        bool
	upPacketsFiltered int

	// Shared TLS 1.3 detection flag set by downlink ServerHello inspection.
	innerTLS13 atomic.Bool

	// Downlink state (guarded by readMu).
	readMu          sync.Mutex
	readRespHdr     bool
	downUnpadInit   bool
	downUnpadding   bool
	downDirect      bool
	downCurCmd      byte
	downRemContent  int
	downRemPadding  int
	downPendingBuf  []byte
	downPacketsSeen int
}

// NewVisionConn wraps a RealityConn with VLESS v0 TCP + xtls-rprx-vision framing.
func NewVisionConn(rc *RealityConn, uuid [16]byte, reqHeader []byte) *VisionConn {
	return &VisionConn{
		rc:               rc,
		uuid:             uuid,
		pendingReqHeader: reqHeader,
		upPadding:        true,
	}
}

func (v *VisionConn) Write(p []byte) (int, error) {
	v.writeMu.Lock()
	defer v.writeMu.Unlock()

	if len(p) == 0 {
		return 0, nil
	}
	if v.upDirect {
		return v.rc.RawConn().Write(p)
	}
	if !v.upPadding {
		return v.rc.TLSConn().Write(p)
	}

	// Inspect initial uplink packets to distinguish inner TLS from non-TLS streams.
	if v.upPacketsFiltered < 8 {
		v.upPacketsFiltered++
		if len(p) >= 6 && bytes.HasPrefix(p, tlsClientHelloPrefix) && p[5] == 0x01 {
			v.upInnerTLS = true
		}
	}

	written := 0
	for offset := 0; offset < len(p); {
		end := offset + maxVisionChunk
		if end > len(p) {
			end = len(p)
		}
		chunk := p[offset:end]
		isLast := end == len(p)

		cmd := visionCmdContinue
		longPadding := v.upInnerTLS
		switchToDirect := false

		if !v.upInnerTLS {
			// Plaintext / non-TLS stream: pad the first payload then stop padding.
			if isLast {
				cmd = visionCmdEnd
				v.upPadding = false
			}
		} else if bytes.HasPrefix(chunk, tlsAppDataPrefix) && isLast {
			// Inner TLS ApplicationData started: terminate padding (and splice raw
			// when inner TLS 1.3 was confirmed on the ServerHello).
			if v.innerTLS13.Load() {
				cmd = visionCmdDirect
				switchToDirect = true
			} else {
				cmd = visionCmdEnd
			}
			v.upPadding = false
		} else if v.upPacketsFiltered >= 8 && isLast {
			cmd = visionCmdEnd
			v.upPadding = false
		}

		frame := v.buildPaddedFrame(chunk, cmd, longPadding)
		if len(v.pendingReqHeader) > 0 {
			combined := make([]byte, 0, len(v.pendingReqHeader)+len(frame))
			combined = append(combined, v.pendingReqHeader...)
			combined = append(combined, frame...)
			v.pendingReqHeader = nil
			frame = combined
		}

		if _, err := v.rc.TLSConn().Write(frame); err != nil {
			return written, err
		}
		written += len(chunk)
		offset = end

		if switchToDirect {
			v.upDirect = true
		}
	}
	return written, nil
}

func (v *VisionConn) buildPaddedFrame(content []byte, cmd byte, longPadding bool) []byte {
	contentLen := len(content)
	paddingLen := choosePaddingLen(contentLen, longPadding)

	includeUUID := !v.wroteUUID
	if includeUUID {
		v.wroteUUID = true
	}

	total := 5 + contentLen + paddingLen
	if includeUUID {
		total += 16
	}
	out := make([]byte, total)
	pos := 0
	if includeUUID {
		copy(out[pos:pos+16], v.uuid[:])
		pos += 16
	}
	out[pos] = cmd
	binary.BigEndian.PutUint16(out[pos+1:pos+3], uint16(contentLen))
	binary.BigEndian.PutUint16(out[pos+3:pos+5], uint16(paddingLen))
	pos += 5
	copy(out[pos:pos+contentLen], content)
	pos += contentLen
	if paddingLen > 0 {
		_, _ = rand.Read(out[pos : pos+paddingLen])
	}
	return out
}

func choosePaddingLen(contentLen int, longPadding bool) int {
	var pad int
	if longPadding && contentLen < 900 {
		pad = randInt(500) + 900 - contentLen
	} else {
		pad = randInt(256)
	}
	maxPad := 8192 - 21 - contentLen
	if maxPad < 0 {
		maxPad = 0
	}
	if pad > maxPad {
		pad = maxPad
	}
	if pad < 0 {
		pad = 0
	}
	return pad
}

func randInt(max int) int {
	if max <= 1 {
		return 0
	}
	n, err := rand.Int(rand.Reader, big.NewInt(int64(max)))
	if err != nil {
		return 0
	}
	return int(n.Int64())
}

func (v *VisionConn) Read(p []byte) (int, error) {
	v.readMu.Lock()
	defer v.readMu.Unlock()

	if len(p) == 0 {
		return 0, nil
	}

	if len(v.downPendingBuf) > 0 {
		n := copy(p, v.downPendingBuf)
		v.downPendingBuf = v.downPendingBuf[n:]
		return n, nil
	}

	if v.downDirect {
		return v.rc.RawConn().Read(p)
	}

	if !v.readRespHdr {
		if err := ReadResponseHeader(v.rc.TLSConn()); err != nil {
			return 0, err
		}
		v.readRespHdr = true
	}

	if v.downUnpadInit && !v.downUnpadding {
		return v.rc.TLSConn().Read(p)
	}

	for {
		// Initialize Vision downlink unpadding by inspecting the first block for the 16-byte UUID.
		if !v.downUnpadInit {
			var probe [21]byte
			n, err := v.rc.TLSConn().Read(probe[:])
			if n == 0 && err != nil {
				return 0, err
			}
			// If we received at least 16 bytes starting with UUID, read the full 21-byte Vision header.
			if n < 21 && (n <= 16 && bytes.Equal(probe[:n], v.uuid[:n]) || (n > 16 && bytes.Equal(probe[:16], v.uuid[:]))) {
				if err != nil {
					return 0, err
				}
				if _, err2 := io.ReadFull(v.rc.TLSConn(), probe[n:21]); err2 != nil {
					return 0, err2
				}
				n = 21
			}
			v.downUnpadInit = true
			if n >= 21 && bytes.Equal(probe[:16], v.uuid[:]) {
				v.downUnpadding = true
				v.downCurCmd = probe[16]
				v.downRemContent = int(binary.BigEndian.Uint16(probe[17:19]))
				v.downRemPadding = int(binary.BigEndian.Uint16(probe[19:21]))
			} else {
				// Server did not use Vision padding on downlink; pass through directly.
				v.downUnpadding = false
				copied := copy(p, probe[:n])
				if copied < n {
					v.downPendingBuf = append(v.downPendingBuf[:0], probe[copied:n]...)
				}
				v.inspectDownlinkTLS13(p[:copied])
				return copied, err
			}
		}

		// Read remaining content bytes for current padded frame.
		if v.downRemContent > 0 {
			want := v.downRemContent
			if want > len(p) {
				want = len(p)
			}
			n, err := v.rc.TLSConn().Read(p[:want])
			if n > 0 {
				v.downRemContent -= n
				v.inspectDownlinkTLS13(p[:n])
				// If content finished, immediately discard trailing padding and apply end/direct transition.
				if v.downRemContent == 0 {
					if derr := v.finishCurrentDownFrame(); derr != nil && err == nil {
						return n, derr
					}
				}
				return n, err
			}
			if err != nil {
				return 0, err
			}
			continue
		}

		// Zero-content padding frame (e.g. initial length-hiding padding frame).
		if err := v.finishCurrentDownFrame(); err != nil {
			return 0, err
		}
		if v.downDirect {
			return v.rc.RawConn().Read(p)
		}
		if !v.downUnpadding {
			return v.rc.TLSConn().Read(p)
		}

		// Read the next 5-byte Vision frame header.
		var hdr [5]byte
		if _, err := io.ReadFull(v.rc.TLSConn(), hdr[:]); err != nil {
			return 0, err
		}
		v.downCurCmd = hdr[0]
		v.downRemContent = int(binary.BigEndian.Uint16(hdr[1:3]))
		v.downRemPadding = int(binary.BigEndian.Uint16(hdr[3:5]))
	}
}

func (v *VisionConn) finishCurrentDownFrame() error {
	if v.downRemPadding > 0 {
		if _, err := io.CopyN(io.Discard, v.rc.TLSConn(), int64(v.downRemPadding)); err != nil {
			return err
		}
		v.downRemPadding = 0
	}
	switch v.downCurCmd {
	case visionCmdContinue:
		return nil
	case visionCmdEnd:
		v.downUnpadding = false
		return nil
	case visionCmdDirect:
		v.downUnpadding = false
		v.downDirect = true
		v.rc.EnableRawRead()
		return nil
	default:
		return errors.New("vision: unknown padding command")
	}
}

func (v *VisionConn) inspectDownlinkTLS13(data []byte) {
	if v.innerTLS13.Load() || v.downPacketsSeen >= 8 {
		return
	}
	v.downPacketsSeen++
	if len(data) >= 6 && bytes.HasPrefix(data, tlsServerHelloPrefix) && data[5] == 0x02 {
		if bytes.Contains(data, tls13VersionExt) {
			v.innerTLS13.Store(true)
		}
	}
}

func (v *VisionConn) Close() error {
	return v.rc.Close()
}

func (v *VisionConn) LocalAddr() net.Addr  { return v.rc.RawConn().LocalAddr() }
func (v *VisionConn) RemoteAddr() net.Addr { return v.rc.RawConn().RemoteAddr() }
func (v *VisionConn) SetDeadline(t time.Time) error {
	_ = v.rc.TLSConn().SetDeadline(t)
	return v.rc.RawConn().SetDeadline(t)
}
func (v *VisionConn) SetReadDeadline(t time.Time) error {
	_ = v.rc.TLSConn().SetReadDeadline(t)
	return v.rc.RawConn().SetReadDeadline(t)
}
func (v *VisionConn) SetWriteDeadline(t time.Time) error {
	_ = v.rc.TLSConn().SetWriteDeadline(t)
	return v.rc.RawConn().SetWriteDeadline(t)
}
