package tun

import (
	"bytes"
	"errors"
	"io"
	"os"
	"runtime"
	"testing"

	wgtun "golang.zx2c4.com/wireguard/tun"
)

func TestMemoryPipeDeviceBidirectionalAndClose(t *testing.T) {
	// Default MTU fallback when <= 0.
	defDev := NewMemoryPipeDevice(0)
	if defDev.MTU() != 1280 {
		t.Fatalf("default MTU = %d, want 1280", defDev.MTU())
	}
	_ = defDev.Close()

	m := NewMemoryPipeDevice(1420)
	if m.MTU() != 1420 {
		t.Fatalf("MTU = %d, want 1420", m.MTU())
	}

	inPkt := []byte{0x45, 0x00, 0x00, 0x14}
	if err := m.InjectInbound(inPkt); err != nil {
		t.Fatalf("InjectInbound: %v", err)
	}
	buf := make([]byte, 64)
	n, err := m.ReadPacket(buf)
	if err != nil || !bytes.Equal(buf[:n], inPkt) {
		t.Fatalf("ReadPacket: n=%d err=%v data=%x", n, err, buf[:n])
	}

	outPkt := []byte{0x60, 0x00, 0x00, 0x00}
	if n, err := m.WritePacket(outPkt); err != nil || n != len(outPkt) {
		t.Fatalf("WritePacket: n=%d err=%v", n, err)
	}
	gotOut, err := m.ReadOutbound()
	if err != nil || !bytes.Equal(gotOut, outPkt) {
		t.Fatalf("ReadOutbound: data=%x err=%v", gotOut, err)
	}

	// Close must reject all subsequent writes with io.ErrClosedPipe deterministically
	// and unblock/reject reads with io.EOF.
	if err := m.Close(); err != nil {
		t.Fatalf("first Close: %v", err)
	}
	if err := m.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
	for i := 0; i < 8; i++ {
		if err := m.InjectInbound(inPkt); !errors.Is(err, io.ErrClosedPipe) {
			t.Fatalf("InjectInbound after Close (iter %d) = %v, want ErrClosedPipe", i, err)
		}
		if _, err := m.WritePacket(outPkt); !errors.Is(err, io.ErrClosedPipe) {
			t.Fatalf("WritePacket after Close (iter %d) = %v, want ErrClosedPipe", i, err)
		}
	}
	if _, err := m.ReadPacket(buf); !errors.Is(err, io.EOF) {
		t.Fatalf("ReadPacket after Close = %v, want EOF", err)
	}
	if _, err := m.ReadOutbound(); !errors.Is(err, io.EOF) {
		t.Fatalf("ReadOutbound after Close = %v, want EOF", err)
	}
}

func TestWrapAsWGTunAdapter(t *testing.T) {
	pipe := NewMemoryPipeDevice(1380)
	wg := WrapAsWGTun(pipe, "")
	defer wg.Close()

	if wg.File() != nil {
		t.Fatal("expected File() == nil")
	}
	name, err := wg.Name()
	if err != nil || name != "shuriko0" {
		t.Fatalf("Name() = (%q, %v), want (shuriko0, nil)", name, err)
	}
	mtu, err := wg.MTU()
	if err != nil || mtu != 1380 {
		t.Fatalf("MTU() = (%d, %v), want (1380, nil)", mtu, err)
	}
	if wg.BatchSize() != 1 {
		t.Fatalf("BatchSize() = %d, want 1", wg.BatchSize())
	}

	select {
	case ev := <-wg.Events():
		if ev != wgtun.EventUp {
			t.Fatalf("first event = %v, want EventUp", ev)
		}
	default:
		t.Fatal("expected initial EventUp in Events channel")
	}

	// Offset validation errors.
	if _, err := wg.Read([][]byte{make([]byte, 16)}, []int{0}, -1); err == nil {
		t.Fatal("expected error for negative read offset")
	}
	if _, err := wg.Read([][]byte{make([]byte, 16)}, []int{0}, 16); err == nil {
		t.Fatal("expected error for out-of-bounds read offset")
	}
	if n, err := wg.Read(nil, nil, 0); err != nil || n != 0 {
		t.Fatalf("empty bufs Read = (%d, %v), want (0, nil)", n, err)
	}
	if _, err := wg.Write([][]byte{make([]byte, 8)}, -1); err == nil {
		t.Fatal("expected error for negative write offset")
	}

	// Valid Read & Write with offset=16.
	_ = pipe.InjectInbound([]byte("hello-wg"))
	readBuf := make([]byte, 64)
	sizes := []int{0}
	cnt, err := wg.Read([][]byte{readBuf}, sizes, 16)
	if err != nil || cnt != 1 || string(readBuf[16:16+sizes[0]]) != "hello-wg" {
		t.Fatalf("wg.Read = (%d, %d, %v), data=%q", cnt, sizes[0], err, readBuf[16:16+sizes[0]])
	}

	writeBuf := append(make([]byte, 16), []byte("outbound-wg")...)
	wcnt, err := wg.Write([][]byte{writeBuf}, 16)
	if err != nil || wcnt != 1 {
		t.Fatalf("wg.Write = (%d, %v)", wcnt, err)
	}
	out, err := pipe.ReadOutbound()
	if err != nil || string(out) != "outbound-wg" {
		t.Fatalf("ReadOutbound = (%q, %v)", out, err)
	}

	// Close closes events channel and is idempotent.
	if err := wg.Close(); err != nil {
		t.Fatalf("first Close: %v", err)
	}
	if err := wg.Close(); err != nil {
		t.Fatalf("second Close: %v", err)
	}
	if _, ok := <-wg.Events(); ok {
		t.Fatal("expected Events channel to be closed after wg.Close()")
	}
}

func TestOpenFromFDDupPreservesOriginalFD(t *testing.T) {
	if runtime.GOOS == "windows" {
		_, err := Open(OpenConfig{TunFD: 3, MTU: 1280})
		if err == nil {
			t.Fatal("expected Windows Open(TunFD>=0) to return error")
		}
		return
	}

	r, w, err := os.Pipe()
	if err != nil {
		t.Fatalf("os.Pipe: %v", err)
	}
	defer r.Close()
	defer w.Close()

	dev, err := Open(OpenConfig{TunFD: int(r.Fd()), MTU: 0})
	if err != nil {
		t.Fatalf("Open(TunFD): %v", err)
	}
	if dev.MTU() != 1280 {
		t.Fatalf("default MTU = %d, want 1280", dev.MTU())
	}

	// Closing dev must only close the dup'd fd, leaving original r usable.
	if err := dev.Close(); err != nil {
		t.Fatalf("dev.Close: %v", err)
	}
	// Idempotent second Close.
	if err := dev.Close(); err != nil {
		t.Fatalf("second dev.Close: %v", err)
	}

	if _, err := w.Write([]byte("still-open")); err != nil {
		t.Fatalf("write to pipe: %v", err)
	}
	buf := make([]byte, 16)
	n, err := r.Read(buf)
	if err != nil || string(buf[:n]) != "still-open" {
		t.Fatalf("original fd broken after dev.Close: n=%d data=%q err=%v", n, buf[:n], err)
	}
}
