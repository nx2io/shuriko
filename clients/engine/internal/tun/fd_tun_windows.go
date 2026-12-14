//go:build windows

package tun

import "errors"

func openFromFD(fd int, mtu int) (PacketDevice, error) {
	return nil, errors.New("raw TUN fd mode is not supported on Windows; use desktop WinTun mode (tun_fd < 0)")
}
