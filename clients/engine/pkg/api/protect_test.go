package api_test

import (
	"errors"
	"net"
	"strings"
	"syscall"
	"testing"

	"dev.shuriko.vpn/engine/internal/testutil"
	"dev.shuriko.vpn/engine/pkg/api"
)

type fakeRawConn struct {
	fd         uintptr
	controlErr error
}

func (f *fakeRawConn) Control(fn func(fd uintptr)) error {
	if f.controlErr != nil {
		return f.controlErr
	}
	fn(f.fd)
	return nil
}

func (f *fakeRawConn) Read(func(fd uintptr) bool) error  { return nil }
func (f *fakeRawConn) Write(func(fd uintptr) bool) error { return nil }

func TestControlFuncNilProtector(t *testing.T) {
	if fn := api.ControlFunc(nil); fn != nil {
		t.Fatal("expected ControlFunc(nil) to return nil")
	}
}

func TestControlFuncAcceptAndRejectWithRawConn(t *testing.T) {
	t.Run("accepts socket fd", func(t *testing.T) {
		p := &testutil.FakeProtector{}
		ctrl := api.ControlFunc(p)
		if err := ctrl("tcp", "127.0.0.1:443", &fakeRawConn{fd: 77}); err != nil {
			t.Fatalf("expected nil error, got %v", err)
		}
		if p.Calls() != 1 {
			t.Fatalf("Protect calls = %d, want 1", p.Calls())
		}
		fds := p.ProtectedFDs()
		if len(fds) != 1 || fds[0] != 77 {
			t.Fatalf("ProtectedFDs = %v, want [77]", fds)
		}
	})

	t.Run("rejects when protector returns false", func(t *testing.T) {
		p := &testutil.FakeProtector{Reject: true}
		ctrl := api.ControlFunc(p)
		err := ctrl("udp", "127.0.0.1:443", &fakeRawConn{fd: 88})
		if err == nil || !strings.Contains(err.Error(), "socket protection rejected by host") {
			t.Fatalf("unexpected error: %v", err)
		}
	})

	t.Run("propagates RawConn.Control error", func(t *testing.T) {
		wantErr := errors.New("raw control failure")
		p := &testutil.FakeProtector{}
		ctrl := api.ControlFunc(p)
		var rc syscall.RawConn = &fakeRawConn{fd: 99, controlErr: wantErr}
		if err := ctrl("tcp", "127.0.0.1:443", rc); !errors.Is(err, wantErr) {
			t.Fatalf("got err %v, want %v", err, wantErr)
		}
		if p.Calls() != 0 {
			t.Fatalf("expected Protect not to be called when RawConn.Control fails")
		}
	})
}

func TestControlFuncWithLiveLoopbackSocket(t *testing.T) {
	acceptProtector := &testutil.FakeProtector{}
	lc := net.ListenConfig{Control: api.ControlFunc(acceptProtector)}
	ln, err := lc.Listen(t.Context(), "tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("Listen with accepting protector failed: %v", err)
	}
	_ = ln.Close()
	if acceptProtector.Calls() == 0 {
		t.Fatal("expected accepting protector to be called on socket creation")
	}
	for _, fd := range acceptProtector.ProtectedFDs() {
		if fd < 0 {
			t.Fatalf("expected non-negative socket fd, got %d", fd)
		}
	}

	rejectProtector := &testutil.FakeProtector{Reject: true}
	lcReject := net.ListenConfig{Control: api.ControlFunc(rejectProtector)}
	if ln2, err := lcReject.Listen(t.Context(), "tcp", "127.0.0.1:0"); err == nil {
		_ = ln2.Close()
		t.Fatal("expected Listen with rejecting protector to fail")
	}
}
