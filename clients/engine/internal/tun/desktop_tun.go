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
	readBuf   []byte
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
	return &desktopTunDevice{
		dev:      dev,
		mtu:      actualMTU,
		readBuf:  make([]byte, wgTunOffset+actualMTU+128),
		writeBuf: make([]byte, wgTunOffset+actualMTU+128),
	}, nil
}

func (d *desktopTunDevice) ReadPacket(buf []byte) (int, error) {
	d.readMu.Lock()
	defer d.readMu.Unlock()

	if len(d.readBuf) < wgTunOffset+len(buf) {
		d.readBuf = make([]byte, wgTunOffset+len(buf))
	}
	bufs := [][]byte{d.readBuf[:wgTunOffset+len(buf)]}
	sizes := []int{0}
	n, err := d.dev.Read(bufs, sizes, wgTunOffset)
	if err != nil {
		return 0, err
	}
	if n == 0 || sizes[0] <= 0 {
		return 0, nil
	}
	copied := copy(buf, d.readBuf[wgTunOffset:wgTunOffset+sizes[0]])
	return copied, nil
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
