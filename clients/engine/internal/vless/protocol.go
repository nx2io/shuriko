package vless

import (
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
)

const (
	vlessVersion byte = 0x00

	cmdTCP byte = 0x01
	cmdUDP byte = 0x02

	addrIPv4   byte = 0x01
	addrDomain byte = 0x02
	addrIPv6   byte = 0x03
)

// ParseUUID converts a canonical or compact hex UUID string into 16 raw bytes.
func ParseUUID(s string) ([16]byte, error) {
	var out [16]byte
	cleaned := strings.ReplaceAll(strings.TrimSpace(s), "-", "")
	if len(cleaned) != 32 {
		return out, errors.New("invalid UUID length")
	}
	b, err := hex.DecodeString(cleaned)
	if err != nil {
		return out, fmt.Errorf("invalid UUID hex: %w", err)
	}
	copy(out[:], b)
	return out, nil
}

// EncodeRequestHeader serializes a VLESS v0 request header for TCP or UDP.
// When flow is non-empty (e.g. "xtls-rprx-vision"), it encodes the protobuf
// Addons field (field 1, wire type 2: 0x0a <len> <flow>).
func EncodeRequestHeader(uuid [16]byte, cmd byte, destAddr string, flow string) ([]byte, error) {
	host, portStr, err := net.SplitHostPort(destAddr)
	if err != nil {
		return nil, fmt.Errorf("invalid destination address: %w", err)
	}
	portNum, err := strconv.Atoi(portStr)
	if err != nil || portNum < 0 || portNum > 65535 {
		return nil, errors.New("invalid destination port")
	}

	var addons []byte
	if flow != "" && cmd == cmdTCP {
		if len(flow) > 127 {
			return nil, errors.New("vless flow name too long")
		}
		addons = make([]byte, 2+len(flow))
		addons[0] = 0x0a
		addons[1] = byte(len(flow))
		copy(addons[2:], flow)
	}

	var addrPart []byte
	if ip := net.ParseIP(host); ip != nil {
		if ip4 := ip.To4(); ip4 != nil {
			addrPart = make([]byte, 1+4)
			addrPart[0] = addrIPv4
			copy(addrPart[1:], ip4)
		} else {
			ip16 := ip.To16()
			addrPart = make([]byte, 1+16)
			addrPart[0] = addrIPv6
			copy(addrPart[1:], ip16)
		}
	} else {
		if len(host) == 0 || len(host) > 255 {
			return nil, errors.New("invalid domain length")
		}
		addrPart = make([]byte, 2+len(host))
		addrPart[0] = addrDomain
		addrPart[1] = byte(len(host))
		copy(addrPart[2:], host)
	}

	buf := make([]byte, 0, 1+16+1+len(addons)+1+2+len(addrPart))
	buf = append(buf, vlessVersion)
	buf = append(buf, uuid[:]...)
	buf = append(buf, byte(len(addons)))
	buf = append(buf, addons...)
	buf = append(buf, cmd)
	buf = append(buf, byte(portNum>>8), byte(portNum))
	buf = append(buf, addrPart...)
	return buf, nil
}

// ReadResponseHeader consumes the VLESS v0 server response header ([version][addonLen][addons...]).
func ReadResponseHeader(r io.Reader) error {
	var hdr [2]byte
	if _, err := io.ReadFull(r, hdr[:]); err != nil {
		return err
	}
	if hdr[0] != vlessVersion {
		return fmt.Errorf("unexpected vless response version: %d", hdr[0])
	}
	addonLen := int(hdr[1])
	if addonLen > 0 {
		discard := make([]byte, addonLen)
		if _, err := io.ReadFull(r, discard); err != nil {
			return err
		}
	}
	return nil
}

// udpConn wraps a VLESS v0 UDP stream where each datagram is length-prefixed
// with a 2-byte big-endian unsigned length.
type udpConn struct {
	net.Conn
	pendingHdr []byte
	readResp   bool
}

func newUDPConn(base net.Conn, reqHeader []byte) *udpConn {
	return &udpConn{
		Conn:       base,
		pendingHdr: reqHeader,
	}
}

func (u *udpConn) Write(p []byte) (int, error) {
	if len(p) > 65535 {
		return 0, errors.New("udp payload exceeds 65535 bytes")
	}
	frame := make([]byte, 0, len(u.pendingHdr)+2+len(p))
	if len(u.pendingHdr) > 0 {
		frame = append(frame, u.pendingHdr...)
		u.pendingHdr = nil
	}
	var lenBuf [2]byte
	binary.BigEndian.PutUint16(lenBuf[:], uint16(len(p)))
	frame = append(frame, lenBuf[:]...)
	frame = append(frame, p...)
	if _, err := u.Conn.Write(frame); err != nil {
		return 0, err
	}
	return len(p), nil
}

func (u *udpConn) Read(p []byte) (int, error) {
	if !u.readResp {
		if err := ReadResponseHeader(u.Conn); err != nil {
			return 0, err
		}
		u.readResp = true
	}
	var lenBuf [2]byte
	if _, err := io.ReadFull(u.Conn, lenBuf[:]); err != nil {
		return 0, err
	}
	pktLen := int(binary.BigEndian.Uint16(lenBuf[:]))
	if pktLen == 0 {
		return 0, nil
	}
	if pktLen <= len(p) {
		if _, err := io.ReadFull(u.Conn, p[:pktLen]); err != nil {
			return 0, err
		}
		return pktLen, nil
	}
	tmp := make([]byte, pktLen)
	if _, err := io.ReadFull(u.Conn, tmp); err != nil {
		return 0, err
	}
	return copy(p, tmp), nil
}
