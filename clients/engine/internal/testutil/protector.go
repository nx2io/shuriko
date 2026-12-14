package testutil

import (
	"sync"
	"sync/atomic"
)

// FakeProtector records SocketProtector calls and protected file descriptors,
// with configurable accept/reject behavior for tests.
type FakeProtector struct {
	Reject bool

	calls atomic.Int32
	mu    sync.Mutex
	fds   []int32
}

// Protect records fd and returns true unless Reject is true or fd < 0.
func (p *FakeProtector) Protect(fd int32) bool {
	p.calls.Add(1)
	p.mu.Lock()
	p.fds = append(p.fds, fd)
	p.mu.Unlock()
	if p.Reject {
		return false
	}
	return fd >= 0
}

// Calls returns the total number of Protect invocations.
func (p *FakeProtector) Calls() int32 {
	return p.calls.Load()
}

// ProtectedFDs returns a copy of all file descriptors passed to Protect.
func (p *FakeProtector) ProtectedFDs() []int32 {
	p.mu.Lock()
	defer p.mu.Unlock()
	out := make([]int32, len(p.fds))
	copy(out, p.fds)
	return out
}
