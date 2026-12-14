package tun

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"gvisor.dev/gvisor/pkg/tcpip"
	"gvisor.dev/gvisor/pkg/tcpip/checksum"
	"gvisor.dev/gvisor/pkg/tcpip/header"
)

type fakeTunnelDialer struct {
	mu       sync.Mutex
	tcpAddrs []string
	udpAddrs []string
	tcpConns []net.Conn
	udpConns []net.Conn
	dialTCP  func(ctx context.Context, addr string) (net.Conn, error)
	dialUDP  func(ctx context.Context, addr string) (net.Conn, error)
}

func (f *fakeTunnelDialer) DialTCP(ctx context.Context, addr string) (net.Conn, error) {
	f.mu.Lock()
	f.tcpAddrs = append(f.tcpAddrs, addr)
	f.mu.Unlock()
	if f.dialTCP != nil {
		c, err := f.dialTCP(ctx, addr)
		if c != nil {
			f.mu.Lock()
			f.tcpConns = append(f.tcpConns, c)
			f.mu.Unlock()
		}
		return c, err
	}
	return nil, errors.New("dial tcp disabled")
}

func (f *fakeTunnelDialer) DialUDP(ctx context.Context, addr string) (net.Conn, error) {
	f.mu.Lock()
	f.udpAddrs = append(f.udpAddrs, addr)
	f.mu.Unlock()
	if f.dialUDP != nil {
		c, err := f.dialUDP(ctx, addr)
		if c != nil {
			f.mu.Lock()
			f.udpConns = append(f.udpConns, c)
			f.mu.Unlock()
		}
		return c, err
	}
	return nil, errors.New("dial udp disabled")
}

func buildIPv4UDPPacket(srcIP, dstIP net.IP, srcPort, dstPort uint16, payload []byte) []byte {
	ipLen := header.IPv4MinimumSize
	udpLen := header.UDPMinimumSize + len(payload)
	totalLen := ipLen + udpLen

	pkt := make([]byte, totalLen)
	ip := header.IPv4(pkt)
	ip.Encode(&header.IPv4Fields{
		TotalLength: uint16(totalLen),
		ID:          1,
		TTL:         64,
		Protocol:    uint8(header.UDPProtocolNumber),
		SrcAddr:     tcpip.AddrFrom4Slice(srcIP.To4()),
		DstAddr:     tcpip.AddrFrom4Slice(dstIP.To4()),
	})
	ip.SetChecksum(^ip.CalculateChecksum())

	udpHdr := header.UDP(pkt[ipLen:])
	udpHdr.Encode(&header.UDPFields{
		SrcPort: srcPort,
		DstPort: dstPort,
		Length:  uint16(udpLen),
	})
	copy(pkt[ipLen+header.UDPMinimumSize:], payload)

	xsum := checksum.Checksum(udpHdr, header.PseudoHeaderChecksum(
		header.UDPProtocolNumber,
		ip.SourceAddress(),
		ip.DestinationAddress(),
		uint16(udpLen),
	))
	udpHdr.SetChecksum(^xsum)
	return pkt
}

func buildIPv4TCPPacket(srcIP, dstIP net.IP, srcPort, dstPort uint16, seq, ack uint32, flags header.TCPFlags, payload []byte) []byte {
	ipLen := header.IPv4MinimumSize
	tcpHdrLen := header.TCPMinimumSize
	totalLen := ipLen + tcpHdrLen + len(payload)

	pkt := make([]byte, totalLen)
	ip := header.IPv4(pkt)
	ip.Encode(&header.IPv4Fields{
		TotalLength: uint16(totalLen),
		ID:          2,
		TTL:         64,
		Protocol:    uint8(header.TCPProtocolNumber),
		SrcAddr:     tcpip.AddrFrom4Slice(srcIP.To4()),
		DstAddr:     tcpip.AddrFrom4Slice(dstIP.To4()),
	})
	ip.SetChecksum(^ip.CalculateChecksum())

	tcpHdr := header.TCP(pkt[ipLen:])
	tcpHdr.Encode(&header.TCPFields{
		SrcPort:    srcPort,
		DstPort:    dstPort,
		SeqNum:     seq,
		AckNum:     ack,
		DataOffset: uint8(tcpHdrLen),
		Flags:      flags,
		WindowSize: 65535,
	})
	copy(pkt[ipLen+tcpHdrLen:], payload)

	xsum := checksum.Checksum(tcpHdr, header.PseudoHeaderChecksum(
		header.TCPProtocolNumber,
		ip.SourceAddress(),
		ip.DestinationAddress(),
		uint16(tcpHdrLen+len(payload)),
	))
	tcpHdr.SetChecksum(^xsum)
	return pkt
}

func TestStartNetstackValidation(t *testing.T) {
	dev := NewMemoryPipeDevice(1280)
	defer dev.Close()
	dialer := &fakeTunnelDialer{}

	if _, err := StartNetstack(context.Background(), nil, dialer, NetstackConfig{}); err == nil {
		t.Fatal("expected error for nil device")
	}
	if _, err := StartNetstack(context.Background(), dev, nil, NetstackConfig{}); err == nil {
		t.Fatal("expected error for nil dialer")
	}

	ns, err := StartNetstack(context.Background(), dev, dialer, NetstackConfig{MobileMode: true})
	if err != nil {
		t.Fatalf("StartNetstack: %v", err)
	}
	if err := ns.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if err := ns.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
}

func TestNetstackDNSInterceptionUDPAndCleanTeardown(t *testing.T) {
	baseline := runtime.NumGoroutine()

	dev := NewMemoryPipeDevice(1280)
	var remoteClosed atomic.Bool
	dialer := &fakeTunnelDialer{
		dialUDP: func(_ context.Context, _ string) (net.Conn, error) {
			clientEnd, serverEnd := net.Pipe()
			go func() {
				defer func() {
					_ = serverEnd.Close()
					remoteClosed.Store(true)
				}()
				buf := make([]byte, 512)
				n, err := serverEnd.Read(buf)
				if err != nil {
					return
				}
				_, _ = serverEnd.Write(append([]byte("resp:"), buf[:n]...))
			}()
			return clientEnd, nil
		},
	}

	ns, err := StartNetstack(context.Background(), dev, dialer, NetstackConfig{
		MTU:        1280,
		MobileMode: true,
		DNSServers: []string{"1.1.1.1", "1.0.0.1"},
	})
	if err != nil {
		t.Fatalf("StartNetstack: %v", err)
	}

	// Inject garbage non-IP packet (must be ignored safely).
	_ = dev.InjectInbound([]byte{0x00, 0x01, 0x02})

	// Inject DNS UDP query aimed at link-local 169.254.1.1:53 -> must normalize to 1.1.1.1:53.
	dnsQuery := buildIPv4UDPPacket(
		net.ParseIP("10.0.0.2"),
		net.ParseIP("169.254.1.1"),
		54321,
		53,
		[]byte("dns-q"),
	)
	if err := dev.InjectInbound(dnsQuery); err != nil {
		t.Fatalf("InjectInbound: %v", err)
	}

	// Read outbound UDP response packet from gVisor back through TUN.
	outCh := make(chan []byte, 1)
	go func() {
		pkt, err := dev.ReadOutbound()
		if err == nil {
			outCh <- pkt
		}
	}()

	select {
	case outPkt := <-outCh:
		ip := header.IPv4(outPkt)
		if ip.Protocol() != uint8(header.UDPProtocolNumber) {
			t.Fatalf("expected UDP response packet, proto=%d", ip.Protocol())
		}
		udpHdr := header.UDP(ip.Payload())
		if string(udpHdr.Payload()) != "resp:dns-q" {
			t.Fatalf("unexpected UDP payload: %q", string(udpHdr.Payload()))
		}
	case <-time.After(3 * time.Second):
		t.Fatal("timed out waiting for outbound DNS UDP response")
	}

	dialer.mu.Lock()
	udpAddrs := append([]string(nil), dialer.udpAddrs...)
	dialer.mu.Unlock()
	if len(udpAddrs) != 1 || udpAddrs[0] != "1.1.1.1:53" {
		t.Fatalf("expected DNS normalization to 1.1.1.1:53, got %v", udpAddrs)
	}

	rx, tx := ns.Stats()
	if tx != uint64(len("dns-q")) || rx != uint64(len("resp:dns-q")) {
		t.Fatalf("unexpected stats rx=%d tx=%d", rx, tx)
	}

	if err := ns.Close(); err != nil {
		t.Fatalf("ns.Close: %v", err)
	}

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if remoteClosed.Load() && runtime.NumGoroutine() <= baseline+4 {
			return
		}
		runtime.Gosched()
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("leak after ns.Close(): remoteClosed=%v goroutines=%d baseline=%d",
		remoteClosed.Load(), runtime.NumGoroutine(), baseline)
}

func TestNetstackTCPRelayAndGoroutineCleanup(t *testing.T) {
	baseline := runtime.NumGoroutine()
	dev := NewMemoryPipeDevice(1280)

	remoteDone := make(chan struct{})
	dialer := &fakeTunnelDialer{
		dialTCP: func(_ context.Context, _ string) (net.Conn, error) {
			clientEnd, serverEnd := net.Pipe()
			go func() {
				defer close(remoteDone)
				defer serverEnd.Close()
				buf := make([]byte, 64)
				n, err := serverEnd.Read(buf)
				if err != nil {
					return
				}
				_, _ = serverEnd.Write(bytes.ToUpper(buf[:n]))
			}()
			return clientEnd, nil
		},
	}

	ns, err := StartNetstack(context.Background(), dev, dialer, NetstackConfig{MTU: 1280})
	if err != nil {
		t.Fatalf("StartNetstack: %v", err)
	}

	srcIP := net.ParseIP("10.0.0.2")
	dstIP := net.ParseIP("93.184.216.34")
	var srcPort uint16 = 41000
	var dstPort uint16 = 80
	var cliSeq uint32 = 1000

	// 1. Send SYN.
	if err := dev.InjectInbound(buildIPv4TCPPacket(srcIP, dstIP, srcPort, dstPort, cliSeq, 0, header.TCPFlagSyn, nil)); err != nil {
		t.Fatal(err)
	}
	cliSeq++

	// 2. Wait for SYN-ACK from gVisor.
	var srvSeq uint32
	deadline := time.After(3 * time.Second)
	for {
		select {
		case <-deadline:
			t.Fatal("timed out waiting for SYN-ACK")
		default:
		}
		pkt, err := dev.ReadOutbound()
		if err != nil {
			t.Fatalf("ReadOutbound: %v", err)
		}
		ip := header.IPv4(pkt)
		if ip.Protocol() != uint8(header.TCPProtocolNumber) {
			continue
		}
		tcpHdr := header.TCP(ip.Payload())
		if tcpHdr.Flags().Contains(header.TCPFlagSyn | header.TCPFlagAck) {
			srvSeq = tcpHdr.SequenceNumber() + 1
			break
		}
	}

	// 3. Send ACK + payload "hello-tcp".
	payload := []byte("hello-tcp")
	if err := dev.InjectInbound(buildIPv4TCPPacket(srcIP, dstIP, srcPort, dstPort, cliSeq, srvSeq, header.TCPFlagAck|header.TCPFlagPsh, payload)); err != nil {
		t.Fatal(err)
	}

	// 4. Read echoed uppercase payload from gVisor.
	var received bytes.Buffer
	readDeadline := time.After(3 * time.Second)
	for received.Len() < len(payload) {
		select {
		case <-readDeadline:
			t.Fatalf("timed out waiting for TCP reply, got %q", received.String())
		default:
		}
		pkt, err := dev.ReadOutbound()
		if err != nil {
			t.Fatalf("ReadOutbound: %v", err)
		}
		ip := header.IPv4(pkt)
		if ip.Protocol() != uint8(header.TCPProtocolNumber) {
			continue
		}
		tcpHdr := header.TCP(ip.Payload())
		if len(tcpHdr.Payload()) > 0 {
			received.Write(tcpHdr.Payload())
		}
	}
	if received.String() != "HELLO-TCP" {
		t.Fatalf("TCP reply = %q, want HELLO-TCP", received.String())
	}

	var rx, tx uint64
	statDeadline := time.Now().Add(1 * time.Second)
	for time.Now().Before(statDeadline) {
		rx, tx = ns.Stats()
		if rx > 0 && tx > 0 {
			break
		}
		time.Sleep(5 * time.Millisecond)
	}
	if rx == 0 || tx == 0 {
		t.Fatalf("expected non-zero TCP stats, got rx=%d tx=%d", rx, tx)
	}

	// Close stack and verify remote conn closes and goroutines drain.
	if err := ns.Close(); err != nil {
		t.Fatalf("ns.Close: %v", err)
	}
	select {
	case <-remoteDone:
	case <-time.After(2 * time.Second):
		t.Fatal("remote TCP connection was not closed on ns.Close()")
	}

	leakDeadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(leakDeadline) {
		if runtime.NumGoroutine() <= baseline+4 {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("goroutine leak after TCP teardown: got=%d baseline=%d", runtime.NumGoroutine(), baseline)
}

type shortWriter struct{}

func (shortWriter) Write(p []byte) (int, error) {
	if len(p) > 1 {
		return len(p) - 1, nil
	}
	return len(p), nil
}

func TestCopyCounting(t *testing.T) {
	var count atomic.Uint64
	var dst bytes.Buffer
	n, err := copyCounting(&dst, bytes.NewBufferString("abcdef"), &count)
	if err != nil || n != 6 || count.Load() != 6 || dst.String() != "abcdef" {
		t.Fatalf("copyCounting normal: n=%d err=%v count=%d dst=%q", n, err, count.Load(), dst.String())
	}

	count.Store(0)
	if _, err := copyCounting(shortWriter{}, bytes.NewBufferString("abcd"), &count); !errors.Is(err, io.ErrShortWrite) {
		t.Fatalf("expected ErrShortWrite, got %v", err)
	}
}
