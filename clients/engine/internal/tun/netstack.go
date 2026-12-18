package tun

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"gvisor.dev/gvisor/pkg/buffer"
	gvlog "gvisor.dev/gvisor/pkg/log"
	"gvisor.dev/gvisor/pkg/tcpip"
	"gvisor.dev/gvisor/pkg/tcpip/adapters/gonet"
	"gvisor.dev/gvisor/pkg/tcpip/header"
	"gvisor.dev/gvisor/pkg/tcpip/link/channel"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv4"
	"gvisor.dev/gvisor/pkg/tcpip/network/ipv6"
	"gvisor.dev/gvisor/pkg/tcpip/stack"
	"gvisor.dev/gvisor/pkg/tcpip/transport/icmp"
	"gvisor.dev/gvisor/pkg/tcpip/transport/tcp"
	"gvisor.dev/gvisor/pkg/tcpip/transport/udp"
	"gvisor.dev/gvisor/pkg/waiter"
)

type noopGvisorEmitter struct{}

func (noopGvisorEmitter) Emit(_ int, _ gvlog.Level, _ time.Time, _ string, _ ...any) {}

func init() {
	// Zero-logging policy: silence both Go stdlib and gVisor loggers so client IPs,
	// destination hosts, and connection metadata are never emitted.
	log.SetOutput(io.Discard)
	gvlog.SetTarget(noopGvisorEmitter{})
	gvlog.SetLevel(gvlog.Warning)
}

// TunnelDialer routes proxied TCP and UDP flows (including DNS on port 53)
// from the gVisor userspace L3 stack through VLESS or Hysteria 2.
type TunnelDialer interface {
	DialTCP(ctx context.Context, addr string) (net.Conn, error)
	DialUDP(ctx context.Context, addr string) (net.Conn, error)
}

// NetstackConfig tunes the gVisor L3 stack for desktop or constrained mobile RAM.
type NetstackConfig struct {
	MTU        int
	MobileMode bool
	DNSServers []string // optional override DNS IPs when redirecting port 53
}

// Netstack bridges a PacketDevice (L3 IP packets) to TCP/UDP streams via gVisor.
type Netstack struct {
	dev     PacketDevice
	dialer  TunnelDialer
	dns     []string
	s       *stack.Stack
	ep      *channel.Endpoint
	rxBytes atomic.Uint64
	txBytes atomic.Uint64

	cancel    context.CancelFunc
	wg        sync.WaitGroup
	closeOnce sync.Once
}

const defaultNICID tcpip.NICID = 1

// StartNetstack starts a gVisor TCP/UDP stack reading from dev and forwarding
// all flows through dialer.
func StartNetstack(parentCtx context.Context, dev PacketDevice, dialer TunnelDialer, cfg NetstackConfig) (*Netstack, error) {
	if dev == nil || dialer == nil {
		return nil, errors.New("netstack requires both device and dialer")
	}
	mtu := cfg.MTU
	if mtu <= 0 {
		mtu = dev.MTU()
	}
	if mtu <= 0 {
		mtu = 1280
	}

	s := stack.New(stack.Options{
		NetworkProtocols: []stack.NetworkProtocolFactory{
			ipv4.NewProtocol,
			ipv6.NewProtocol,
		},
		TransportProtocols: []stack.TransportProtocolFactory{
			tcp.NewProtocol,
			udp.NewProtocol,
			icmp.NewProtocol4,
			icmp.NewProtocol6,
		},
	})

	chanSize := 256
	rcvWnd := 256 * 1024
	maxInFlight := 256
	if cfg.MobileMode {
		chanSize = 64
		rcvWnd = 64 * 1024
		maxInFlight = 64
	}

	ep := channel.New(chanSize, uint32(mtu), "")
	if tcpErr := s.CreateNIC(defaultNICID, ep); tcpErr != nil {
		s.Close()
		return nil, fmt.Errorf("gvisor CreateNIC: %s", tcpErr.String())
	}
	if tcpErr := s.SetPromiscuousMode(defaultNICID, true); tcpErr != nil {
		s.Close()
		return nil, fmt.Errorf("gvisor SetPromiscuousMode: %s", tcpErr.String())
	}
	if tcpErr := s.SetSpoofing(defaultNICID, true); tcpErr != nil {
		s.Close()
		return nil, fmt.Errorf("gvisor SetSpoofing: %s", tcpErr.String())
	}

	s.SetRouteTable([]tcpip.Route{
		{Destination: header.IPv4EmptySubnet, NIC: defaultNICID},
		{Destination: header.IPv6EmptySubnet, NIC: defaultNICID},
	})

	ctx, cancel := context.WithCancel(parentCtx)
	ns := &Netstack{
		dev:    dev,
		dialer: dialer,
		dns:    append([]string(nil), cfg.DNSServers...),
		s:      s,
		ep:     ep,
		cancel: cancel,
	}

	tcpFwd := tcp.NewForwarder(s, rcvWnd, maxInFlight, func(r *tcp.ForwarderRequest) {
		ns.handleTCP(ctx, r)
	})
	s.SetTransportProtocolHandler(tcp.ProtocolNumber, tcpFwd.HandlePacket)

	udpFwd := udp.NewForwarder(s, func(r *udp.ForwarderRequest) bool {
		return ns.handleUDP(ctx, r)
	})
	s.SetTransportProtocolHandler(udp.ProtocolNumber, udpFwd.HandlePacket)

	// Start packet processing loops
	readySignal := make(chan struct{}, 2)
	ns.wg.Add(2)
	go func() {
		readySignal <- struct{}{}
		ns.readTUNLoop(ctx, mtu)
	}()
	go func() {
		readySignal <- struct{}{}
		ns.writeTUNLoop(ctx)
	}()

	// Wait for both goroutines to actually start before returning
	// to ensure packet processing is ready when routes are configured
	<-readySignal
	<-readySignal

	return ns, nil
}

// Stats returns cumulative tunnel rx and tx payload bytes.
func (n *Netstack) Stats() (rx, tx uint64) {
	return n.rxBytes.Load(), n.txBytes.Load()
}

// Close stops the gVisor stack and closes the underlying PacketDevice.
func (n *Netstack) Close() error {
	var err error
	n.closeOnce.Do(func() {
		n.cancel()
		err = n.dev.Close()
		n.ep.Close()
		n.s.Close()
		n.wg.Wait()
	})
	return err
}

func (n *Netstack) readTUNLoop(ctx context.Context, mtu int) {
	defer n.wg.Done()
	buf := make([]byte, mtu+128)
	for {
		select {
		case <-ctx.Done():
			return
		default:
		}
		nr, err := n.dev.ReadPacket(buf)
		if err != nil {
			return
		}
		if nr <= 0 {
			continue
		}
		var proto tcpip.NetworkProtocolNumber
		switch buf[0] >> 4 {
		case 4:
			proto = ipv4.ProtocolNumber
		case 6:
			proto = ipv6.ProtocolNumber
		default:
			continue
		}
		pktBuf := make([]byte, nr)
		copy(pktBuf, buf[:nr])
		pkt := stack.NewPacketBuffer(stack.PacketBufferOptions{
			Payload: buffer.MakeWithData(pktBuf),
		})
		n.ep.InjectInbound(proto, pkt)
		pkt.DecRef()
	}
}

func (n *Netstack) writeTUNLoop(ctx context.Context) {
	defer n.wg.Done()
	for {
		pkt := n.ep.ReadContext(ctx)
		if pkt == nil {
			return
		}
		view := pkt.ToView()
		data := view.AsSlice()
		_, err := n.dev.WritePacket(data)
		view.Release()
		pkt.DecRef()
		if err != nil {
			return
		}
	}
}

func (n *Netstack) handleTCP(ctx context.Context, r *tcp.ForwarderRequest) {
	id := r.ID()
	destAddr := net.JoinHostPort(id.LocalAddress.String(), strconv.Itoa(int(id.LocalPort)))

	var wq waiter.Queue
	ep, tcpErr := r.CreateEndpoint(&wq)
	if tcpErr != nil {
		r.Complete(true)
		return
	}
	r.Complete(false)

	localConn := gonet.NewTCPConn(&wq, ep)

	go func() {
		defer localConn.Close()

		dialCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
		remoteConn, err := n.dialer.DialTCP(dialCtx, destAddr)
		cancel()
		if err != nil {
			return
		}
		defer remoteConn.Close()

		n.relayBidirectional(ctx, localConn, remoteConn)
	}()
}

func (n *Netstack) handleUDP(ctx context.Context, r *udp.ForwarderRequest) bool {
	id := r.ID()
	destHost := id.LocalAddress.String()
	destPort := int(id.LocalPort)
	// Ensure DNS queries (port 53) are routed through the tunnel and optionally
	// normalized to the configured tunnel DNS server if targeting an unreachable
	// link-local/private resolver.
	if destPort == 53 && len(n.dns) > 0 {
		if ip := net.ParseIP(destHost); ip != nil && (ip.IsLoopback() || ip.IsLinkLocalUnicast()) {
			destHost = n.dns[0]
		}
	}
	destAddr := net.JoinHostPort(destHost, strconv.Itoa(destPort))

	var wq waiter.Queue
	ep, tcpErr := r.CreateEndpoint(&wq)
	if tcpErr != nil {
		return false
	}

	localConn := gonet.NewUDPConn(&wq, ep)

	go func() {
		defer localConn.Close()

		dialCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
		remoteConn, err := n.dialer.DialUDP(dialCtx, destAddr)
		cancel()
		if err != nil {
			return
		}
		defer remoteConn.Close()

		idleTimeout := 60 * time.Second
		if destPort == 53 {
			idleTimeout = 15 * time.Second
		}
		n.relayDatagrams(ctx, localConn, remoteConn, idleTimeout)
	}()

	return true
}

func (n *Netstack) relayBidirectional(ctx context.Context, local, remote net.Conn) {
	done := make(chan struct{}, 2)
	go func() {
		copied, _ := copyCounting(remote, local, &n.txBytes)
		_ = copied
		if cw, ok := remote.(interface{ CloseWrite() error }); ok {
			_ = cw.CloseWrite()
		}
		done <- struct{}{}
	}()
	go func() {
		copied, _ := copyCounting(local, remote, &n.rxBytes)
		_ = copied
		if cw, ok := local.(interface{ CloseWrite() error }); ok {
			_ = cw.CloseWrite()
		}
		done <- struct{}{}
	}()

	select {
	case <-ctx.Done():
		_ = local.Close()
		_ = remote.Close()
	case <-done:
		// Wait briefly for the half-closed direction, then close both cleanly.
		select {
		case <-done:
		case <-time.After(2 * time.Second):
		case <-ctx.Done():
		}
	}
}

func (n *Netstack) relayDatagrams(ctx context.Context, local, remote net.Conn, idle time.Duration) {
	done := make(chan struct{}, 2)

	pump := func(dst, src net.Conn, counter *atomic.Uint64) {
		defer func() { done <- struct{}{} }()
		buf := make([]byte, 4096)
		for {
			_ = src.SetReadDeadline(time.Now().Add(idle))
			nr, err := src.Read(buf)
			if nr > 0 {
				counter.Add(uint64(nr))
				if _, werr := dst.Write(buf[:nr]); werr != nil {
					return
				}
			}
			if err != nil {
				return
			}
		}
	}

	go pump(remote, local, &n.txBytes)
	go pump(local, remote, &n.rxBytes)

	select {
	case <-ctx.Done():
	case <-done:
	}
}

func copyCounting(dst io.Writer, src io.Reader, counter *atomic.Uint64) (int64, error) {
	buf := make([]byte, 16*1024)
	var total int64
	for {
		nr, rerr := src.Read(buf)
		if nr > 0 {
			nw, werr := dst.Write(buf[:nr])
			if nw > 0 {
				total += int64(nw)
				counter.Add(uint64(nw))
			}
			if werr != nil {
				return total, werr
			}
			if nw != nr {
				return total, io.ErrShortWrite
			}
		}
		if rerr != nil {
			if errors.Is(rerr, io.EOF) {
				return total, nil
			}
			return total, rerr
		}
	}
}
