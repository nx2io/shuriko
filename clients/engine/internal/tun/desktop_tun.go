package tun

import (
	"errors"
	"runtime"
	"sync"

	wgtun "golang.zx2c4.com/wireguard/tun"
)

const wgTunOffset = 16

type desktopTunDevice struct {
	dev       wgtun.Device
	mtu       int
	closeOnce sync.Once
	readMu    sync.Mutex
	writeMu   sync.Mutex
	readBufs  [][]byte
	readSizes []int
	readNext  int
	readCount int
	writeBuf  []byte
}

func openDesktopTUN(name string, mtu int) (PacketDevice, error) {
	if name == "" {
		switch runtime.GOOS {
		case "darwin":
			name = "utun"
		default:
			name = "shuriko0"
		}
	}
	dev, err := wgtun.CreateTUN(name, mtu)
	if err != nil {
		return nil, err
	}
	actualMTU, err := dev.MTU()
	if err != nil || actualMTU <= 0 {
		actualMTU = mtu
	}
	return newDesktopTunDevice(dev, actualMTU), nil
}

func newDesktopTunDevice(dev wgtun.Device, mtu int) *desktopTunDevice {
	batch := max(dev.BatchSize(), 1)
	d := &desktopTunDevice{
		dev:       dev,
		mtu:       mtu,
		readBufs:  make([][]byte, batch),
		readSizes: make([]int, batch),
		writeBuf:  make([]byte, wgTunOffset+mtu+128),
	}
	for i := range d.readBufs {
		d.readBufs[i] = make([]byte, wgTunOffset+mtu+128)
	}
	return d
}

// ReadPacket returns one packet at a time. A single Linux read can yield many packets
// because the kernel hands over large TCP sends as one segment to split.
func (d *desktopTunDevice) ReadPacket(buf []byte) (int, error) {
	d.readMu.Lock()
	defer d.readMu.Unlock()

	if d.readNext >= d.readCount {
		d.readNext, d.readCount = 0, 0
		n, err := d.dev.Read(d.readBufs, d.readSizes, wgTunOffset)
		// Packets that did not fit are dropped and retransmitted; the device stays usable.
		if err != nil && !errors.Is(err, wgtun.ErrTooManySegments) {
			return 0, err
		}
		if n <= 0 {
			return 0, nil
		}
		d.readCount = n
	}
	i := d.readNext
	d.readNext++
	return copy(buf, d.readBufs[i][wgTunOffset:wgTunOffset+d.readSizes[i]]), nil
}

func (d *desktopTunDevice) WritePacket(pkt []byte) (int, error) {
	if len(pkt) == 0 {
		return 0, nil
	}
	d.writeMu.Lock()
	defer d.writeMu.Unlock()

	needed := wgTunOffset + len(pkt)
	if len(d.writeBuf) < needed {
		d.writeBuf = make([]byte, needed)
	}
	copy(d.writeBuf[wgTunOffset:needed], pkt)
	n, err := d.dev.Write([][]byte{d.writeBuf[:needed]}, wgTunOffset)
	if err != nil {
		return 0, err
	}
	if n == 0 {
		return 0, errors.New("desktop tun short write")
	}
	return len(pkt), nil
}

func (d *desktopTunDevice) MTU() int { return d.mtu }

func (d *desktopTunDevice) TunName() string {
	name, err := d.dev.Name()
	if err != nil {
		return ""
	}
	return name
}

func (d *desktopTunDevice) Close() error {
	var err error
	d.closeOnce.Do(func() {
		err = d.dev.Close()
	})
	return err
}
