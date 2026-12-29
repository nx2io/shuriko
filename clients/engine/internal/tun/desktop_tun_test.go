package tun

import (
	"bytes"
	"errors"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	wgtun "golang.zx2c4.com/wireguard/tun"
)

type fakeWGTunDevice struct {
	mtu       int
	readData  []byte
	readCount int
	readErr   error
	writeErr  error
	shortWr   bool
	written   [][]byte
	events    chan wgtun.Event
	closes    atomic.Int32
	closeErr  error
}

func (f *fakeWGTunDevice) File() *os.File { return nil }

func (f *fakeWGTunDevice) Read(bufs [][]byte, sizes []int, offset int) (int, error) {
	if f.readErr != nil {
		return 0, f.readErr
	}
	if f.readCount == 0 && len(f.readData) == 0 {
		sizes[0] = 0
		return 0, nil
	}
	n := copy(bufs[0][offset:], f.readData)
	sizes[0] = n
	return 1, nil
}

func (f *fakeWGTunDevice) Write(bufs [][]byte, offset int) (int, error) {
	if f.writeErr != nil {
		return 0, f.writeErr
	}
	if f.shortWr {
		return 0, nil
	}
	for _, b := range bufs {
		cp := append([]byte(nil), b[offset:]...)
		f.written = append(f.written, cp)
	}
	return len(bufs), nil
}

func (f *fakeWGTunDevice) MTU() (int, error)          { return f.mtu, nil }
func (f *fakeWGTunDevice) Name() (string, error)      { return "fake0", nil }
func (f *fakeWGTunDevice) Events() <-chan wgtun.Event { return f.events }
func (f *fakeWGTunDevice) BatchSize() int             { return 1 }
func (f *fakeWGTunDevice) Close() error {
	f.closes.Add(1)
	return f.closeErr
}

func TestDesktopTunDeviceReadWriteClose(t *testing.T) {
	fake := &fakeWGTunDevice{
		mtu:      1280,
		readData: []byte("ip-packet-payload"),
		events:   make(chan wgtun.Event, 1),
	}
	d := newDesktopTunDevice(fake, 1280)
	d.writeBuf = make([]byte, wgTunOffset+8) // intentionally small to exercise resize

	if d.MTU() != 1280 {
		t.Fatalf("MTU = %d, want 1280", d.MTU())
	}

	buf := make([]byte, 64)
	n, err := d.ReadPacket(buf)
	if err != nil || string(buf[:n]) != "ip-packet-payload" {
		t.Fatalf("ReadPacket: n=%d data=%q err=%v", n, buf[:n], err)
	}

	// Zero-count read returns (0, nil).
	fake.readData = nil
	n, err = d.ReadPacket(buf)
	if err != nil || n != 0 {
		t.Fatalf("empty ReadPacket: n=%d err=%v", n, err)
	}

	// Read error propagation.
	fake.readErr = errors.New("read failed")
	if _, err := d.ReadPacket(buf); !errors.Is(err, fake.readErr) {
		t.Fatalf("expected read error, got %v", err)
	}

	// Write empty packet is no-op.
	if n, err := d.WritePacket(nil); err != nil || n != 0 {
		t.Fatalf("empty WritePacket: n=%d err=%v", n, err)
	}

	// Write larger than initial writeBuf resizes and offsets properly.
	payload := bytes.Repeat([]byte{0x45}, 40)
	if n, err := d.WritePacket(payload); err != nil || n != len(payload) {
		t.Fatalf("WritePacket: n=%d err=%v", n, err)
	}
	if len(fake.written) != 1 || !bytes.Equal(fake.written[0], payload) {
		t.Fatalf("written packet mismatch")
	}

	// Short write error (n == 0).
	fake.shortWr = true
	if _, err := d.WritePacket([]byte{0x45}); err == nil || !strings.Contains(err.Error(), "short write") {
		t.Fatalf("expected short write error, got %v", err)
	}
	fake.shortWr = false

	// Write error propagation.
	fake.writeErr = errors.New("write failed")
	if _, err := d.WritePacket([]byte{0x45}); !errors.Is(err, fake.writeErr) {
		t.Fatalf("expected write error, got %v", err)
	}

	// Close is idempotent.
	if err := d.Close(); err != nil {
		t.Fatalf("first Close: %v", err)
	}
	if err := d.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
	if fake.closes.Load() != 1 {
		t.Fatalf("expected underlying dev.Close once, got %d", fake.closes.Load())
	}
}

type batchWGTunDevice struct {
	fakeWGTunDevice
	batches [][]string
	err     error
}

func (f *batchWGTunDevice) BatchSize() int { return 4 }

func (f *batchWGTunDevice) Read(bufs [][]byte, sizes []int, offset int) (int, error) {
	if len(f.batches) == 0 {
		return 0, os.ErrClosed
	}
	batch := f.batches[0]
	f.batches = f.batches[1:]
	if len(batch) > len(bufs) {
		return 0, wgtun.ErrTooManySegments
	}
	for i, p := range batch {
		sizes[i] = copy(bufs[i][offset:], p)
	}
	return len(batch), f.err
}

func TestDesktopTunDeviceDeliversEverySegmentOfABatch(t *testing.T) {
	dev := &batchWGTunDevice{
		batches: [][]string{{"a", "bb", "ccc"}, {"d"}},
		err:     wgtun.ErrTooManySegments, // must not end the read loop
	}
	d := newDesktopTunDevice(dev, 1280)
	buf := make([]byte, 64)
	for _, want := range []string{"a", "bb", "ccc", "d"} {
		n, err := d.ReadPacket(buf)
		if err != nil || string(buf[:n]) != want {
			t.Fatalf("got %q, %v; want %q", buf[:n], err, want)
		}
	}
	if _, err := d.ReadPacket(buf); !errors.Is(err, os.ErrClosed) {
		t.Fatalf("expected closed error, got %v", err)
	}
}

func TestOpenDesktopTUNWithoutPrivilegesReturnsCleanError(t *testing.T) {
	// On CI/unprivileged Linux without CAP_NET_ADMIN, openDesktopTUN must fail
	// cleanly rather than panicking; if running as root, close immediately.
	dev, err := openDesktopTUN("", 1280)
	if err == nil {
		_ = dev.Close()
		return
	}
	if dev != nil {
		t.Fatal("expected nil PacketDevice when openDesktopTUN fails")
	}
}
