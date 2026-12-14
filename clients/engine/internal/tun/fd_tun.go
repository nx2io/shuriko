package tun

import (
	"errors"
	"io"
	"os"
	"sync"

	wgtun "golang.zx2c4.com/wireguard/tun"
)

// PacketDevice is a minimal L3 IP packet interface shared across Android/iOS
// TUN fds, desktop TUN adapters, wireguard-go, gVisor netstack, and unit tests.
type PacketDevice interface {
	ReadPacket(buf []byte) (int, error)
	WritePacket(pkt []byte) (int, error)
	MTU() int
	Close() error
}

// OpenConfig selects either an OS-provided TUN fd (mobile) or creates a
// platform TUN interface (desktop).
type OpenConfig struct {
	TunFD   int
	TunName string
	MTU     int
}

// Open opens a PacketDevice from an OS-provided fd (when TunFD >= 0) or
// creates a desktop TUN device (when TunFD < 0).
func Open(cfg OpenConfig) (PacketDevice, error) {
	mtu := cfg.MTU
	if mtu <= 0 {
		mtu = 1280
	}
	if cfg.TunFD >= 0 {
		return openFromFD(cfg.TunFD, mtu)
	}
	return openDesktopTUN(cfg.TunName, mtu)
}

// WrapAsWGTun adapts a PacketDevice to wireguard-go's tun.Device interface.
func WrapAsWGTun(dev PacketDevice, name string) wgtun.Device {
	if name == "" {
		name = "shuriko0"
	}
	events := make(chan wgtun.Event, 4)
	events <- wgtun.EventUp
	return &wgTunAdapter{
		dev:    dev,
		name:   name,
		events: events,
	}
}

type wgTunAdapter struct {
	dev       PacketDevice
	name      string
	events    chan wgtun.Event
	closeOnce sync.Once
}

func (a *wgTunAdapter) File() *os.File { return nil }

func (a *wgTunAdapter) Read(bufs [][]byte, sizes []int, offset int) (int, error) {
	if len(bufs) == 0 {
		return 0, nil
	}
	if offset < 0 || offset >= len(bufs[0]) {
		return 0, errors.New("invalid tun read offset")
	}
	n, err := a.dev.ReadPacket(bufs[0][offset:])
	if err != nil {
		return 0, err
	}
	sizes[0] = n
	return 1, nil
}

func (a *wgTunAdapter) Write(bufs [][]byte, offset int) (int, error) {
	written := 0
	for _, b := range bufs {
		if offset < 0 || offset > len(b) {
			return written, errors.New("invalid tun write offset")
		}
		if _, err := a.dev.WritePacket(b[offset:]); err != nil {
			return written, err
		}
		written++
	}
	return written, nil
}

func (a *wgTunAdapter) MTU() (int, error) { return a.dev.MTU(), nil }

func (a *wgTunAdapter) Name() (string, error) { return a.name, nil }

func (a *wgTunAdapter) Events() <-chan wgtun.Event { return a.events }

func (a *wgTunAdapter) Close() error {
	var err error
	a.closeOnce.Do(func() {
		err = a.dev.Close()
		close(a.events)
	})
	return err
}

func (a *wgTunAdapter) BatchSize() int { return 1 }

// MemoryPipeDevice is an in-memory PacketDevice for unit and memory tests.
type MemoryPipeDevice struct {
	in        chan []byte
	out       chan []byte
	mtu       int
	closed    chan struct{}
	closeOnce sync.Once
}

// NewMemoryPipeDevice creates a bidirectional in-memory L3 packet pipe.
func NewMemoryPipeDevice(mtu int) *MemoryPipeDevice {
	if mtu <= 0 {
		mtu = 1280
	}
	return &MemoryPipeDevice{
		in:     make(chan []byte, 64),
		out:    make(chan []byte, 64),
		mtu:    mtu,
		closed: make(chan struct{}),
	}
}

func (m *MemoryPipeDevice) InjectInbound(pkt []byte) error {
	select {
	case <-m.closed:
		return io.ErrClosedPipe
	default:
	}
	cp := make([]byte, len(pkt))
	copy(cp, pkt)
	select {
	case m.in <- cp:
		return nil
	case <-m.closed:
		return io.ErrClosedPipe
	}
}

func (m *MemoryPipeDevice) ReadOutbound() ([]byte, error) {
	select {
	case pkt := <-m.out:
		return pkt, nil
	case <-m.closed:
		return nil, io.EOF
	}
}

func (m *MemoryPipeDevice) ReadPacket(buf []byte) (int, error) {
	select {
	case pkt := <-m.in:
		n := copy(buf, pkt)
		return n, nil
	case <-m.closed:
		return 0, io.EOF
	}
}

func (m *MemoryPipeDevice) WritePacket(pkt []byte) (int, error) {
	select {
	case <-m.closed:
		return 0, io.ErrClosedPipe
	default:
	}
	cp := make([]byte, len(pkt))
	copy(cp, pkt)
	select {
	case m.out <- cp:
		return len(pkt), nil
	case <-m.closed:
		return 0, io.ErrClosedPipe
	}
}

func (m *MemoryPipeDevice) MTU() int { return m.mtu }

func (m *MemoryPipeDevice) Close() error {
	m.closeOnce.Do(func() {
		close(m.closed)
	})
	return nil
}
