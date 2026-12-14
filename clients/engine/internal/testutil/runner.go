package testutil

import (
	"context"
	"sync"
	"sync/atomic"

	"dev.shuriko.vpn/engine/pkg/api"
)

// FakeRunner is a configurable in-memory api.Runner for controller and FFI tests.
type FakeRunner struct {
	Cfg       *api.StartConfig
	Protector api.SocketProtector
	StartErr  error
	CloseErr  error

	Rx uint64
	Tx uint64

	Started atomic.Bool
	Closed  atomic.Bool

	startCount atomic.Int32
	closeCount atomic.Int32

	mu  sync.Mutex
	ctx context.Context
}

func (r *FakeRunner) Start(ctx context.Context) error {
	r.startCount.Add(1)
	r.mu.Lock()
	r.ctx = ctx
	r.mu.Unlock()
	if r.StartErr != nil {
		return r.StartErr
	}
	r.Started.Store(true)
	return nil
}

func (r *FakeRunner) Close() error {
	r.closeCount.Add(1)
	r.Closed.Store(true)
	return r.CloseErr
}

func (r *FakeRunner) Stats() (uint64, uint64) {
	return r.Rx, r.Tx
}

func (r *FakeRunner) StartCount() int32 { return r.startCount.Load() }
func (r *FakeRunner) CloseCount() int32 { return r.closeCount.Load() }
func (r *FakeRunner) Context() context.Context {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.ctx
}

// RecordingFactories creates a full protocol factory map backed by FakeRunners
// and records every created FakeRunner in order.
type RecordingFactories struct {
	mu      sync.Mutex
	Created []*FakeRunner
	OnBuild func(cfg *api.StartConfig, r *FakeRunner) error
}

// Map returns a RunnerFactory map for WireGuard, VLESS, and Hysteria2.
func (rf *RecordingFactories) Map() map[api.Protocol]api.RunnerFactory {
	factory := func(cfg *api.StartConfig, protector api.SocketProtector) (api.Runner, error) {
		r := &FakeRunner{
			Cfg:       cfg,
			Protector: protector,
		}
		if rf.OnBuild != nil {
			if err := rf.OnBuild(cfg, r); err != nil {
				return nil, err
			}
		}
		rf.mu.Lock()
		rf.Created = append(rf.Created, r)
		rf.mu.Unlock()
		return r, nil
	}
	return map[api.Protocol]api.RunnerFactory{
		api.ProtocolWireGuard: factory,
		api.ProtocolVLESS:     factory,
		api.ProtocolHysteria2: factory,
	}
}

// Snapshot returns a copy of the created FakeRunners slice.
func (rf *RecordingFactories) Snapshot() []*FakeRunner {
	rf.mu.Lock()
	defer rf.mu.Unlock()
	out := make([]*FakeRunner, len(rf.Created))
	copy(out, rf.Created)
	return out
}
