package api

import (
	"errors"
	"syscall"
)

// SocketProtector excludes outbound tunnel sockets from VPN routing loops
// (Android VpnService.protect(fd), desktop NIC binding, iOS exclusion).
type SocketProtector interface {
	Protect(fd int32) bool
}

// ControlFunc returns a net.Dialer / net.ListenConfig Control callback that
// protects newly created sockets before connect/bind.
func ControlFunc(protector SocketProtector) func(network, address string, c syscall.RawConn) error {
	if protector == nil {
		return nil
	}
	return func(network, address string, c syscall.RawConn) error {
		var protectErr error
		err := c.Control(func(fd uintptr) {
			if !protector.Protect(int32(fd)) {
				protectErr = errors.New("socket protection rejected by host")
			}
		})
		if err != nil {
			return err
		}
		return protectErr
	}
}
