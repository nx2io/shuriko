//go:build !windows

package tun

import (
	"encoding/binary"
	"errors"
	"io"
	"os"
	"runtime"
	"sync"
	"syscall"
)

// fdTunDevice wraps a dup'd OS TUN file descriptor so closing a runner during
// atomic protocol Switch() never closes the host's live VpnService / utun fd.
type fdTunDevice struct {
	file      *os.File
	mtu       int
	hasPIHdr  bool // darwin/ios utun prepends 4-byte AF_INET/AF_INET6 header
	closeOnce sync.Once
}

func openFromFD(fd int, mtu int) (PacketDevice, error) {
	if fd < 0 {
		return nil, errors.New("invalid tun fd")
	}
	dupFD, err := syscall.Dup(fd)
	if err != nil {
		return nil, err
	}
	_ = syscall.SetNonblock(dupFD, true)
	return &fdTunDevice{
		file:     os.NewFile(uintptr(dupFD), "shuriko-tun"),
		mtu:      mtu,
		hasPIHdr: runtime.GOOS == "darwin" || runtime.GOOS == "ios",
	}, nil
}

func (d *fdTunDevice) ReadPacket(buf []byte) (int, error) {
	if !d.hasPIHdr {
		return d.file.Read(buf)
	}
	tmp := make([]byte, len(buf)+4)
	n, err := d.file.Read(tmp)
	if err != nil {
		return 0, err
	}
	if n <= 4 {
		return 0, io.ErrShortBuffer
	}
	copied := copy(buf, tmp[4:n])
	return copied, nil
}

func (d *fdTunDevice) WritePacket(pkt []byte) (int, error) {
	if len(pkt) == 0 {
		return 0, nil
	}
	if !d.hasPIHdr {
		return d.file.Write(pkt)
	}
	out := make([]byte, len(pkt)+4)
	var af uint32 = syscall.AF_INET
	if pkt[0]>>4 == 6 {
		af = syscall.AF_INET6
	}
	binary.BigEndian.PutUint32(out[:4], af)
	copy(out[4:], pkt)
	n, err := d.file.Write(out)
	if err != nil {
		return 0, err
	}
	if n > 4 {
		return n - 4, nil
	}
	return 0, nil
}

func (d *fdTunDevice) MTU() int { return d.mtu }

func (d *fdTunDevice) Close() error {
	var err error
	d.closeOnce.Do(func() {
		if d.file != nil {
			err = d.file.Close()
		}
	})
	return err
}
