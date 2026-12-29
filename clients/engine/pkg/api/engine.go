package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"runtime/debug"
	"sync"
	"sync/atomic"
)

const (
	// MobileMemoryLimitBytes enforces strict iOS 50 MiB Jetsam headroom.
	MobileMemoryLimitBytes = 28 << 20
	// MobileGCPercent keeps Go heap reclamation aggressive on mobile devices.
	MobileGCPercent = 20
)

// Runner is a single active transport backend (WireGuard, VLESS, or Hysteria 2).
type Runner interface {
	Start(ctx context.Context) error
	Close() error
	Stats() (rx, tx uint64)
}

// RunnerFactory constructs a Runner for a validated StartConfig.
type RunnerFactory func(cfg *StartConfig, protector SocketProtector) (Runner, error)

// EngineController owns the single active Runner and guarantees atomic
// protocol switching without leaking traffic or dropping OS TUN protection.
type EngineController struct {
	mu        sync.Mutex
	factories map[Protocol]RunnerFactory

	active      Runner
	activeProto Protocol
	activeTunFD int
	protector   SocketProtector
	cancel      context.CancelFunc
	switches    atomic.Uint64
	mobileMode  bool
}

// NewEngineController creates a controller with the given protocol factories.
func NewEngineController(factories map[Protocol]RunnerFactory) *EngineController {
	copied := make(map[Protocol]RunnerFactory, len(factories))
	for k, v := range factories {
		copied[k] = v
	}
	return &EngineController{
		factories:   copied,
		activeTunFD: -1,
	}
}

// ApplyMobileMemoryBudget configures Go's GC and soft memory limit for iOS/Android.
func ApplyMobileMemoryBudget() {
	debug.SetGCPercent(MobileGCPercent)
	debug.SetMemoryLimit(MobileMemoryLimitBytes)
}

// Start launches the configured protocol runner. If a runner is already active,
// it is closed cleanly before starting the new runner.
func (e *EngineController) Start(configJSON string, protector SocketProtector) error {
	cfg, err := ParseStartConfig(configJSON)
	if err != nil {
		return err
	}

	e.mu.Lock()
	defer e.mu.Unlock()

	if cfg.MobileMemoryMode {
		ApplyMobileMemoryBudget()
		e.mobileMode = true
	}

	if err := e.stopLocked(); err != nil {
		return err
	}
	e.protector = protector
	return e.startLocked(cfg)
}

// Switch atomically replaces the active protocol runner using the existing
// SocketProtector (and preserving the live TUN fd when cfg.TunFD < 0 and an
// active TUN fd exists). Memory is returned to the OS immediately on switch.
func (e *EngineController) Switch(configJSON string) error {
	cfg, err := ParseStartConfig(configJSON)
	if err != nil {
		return err
	}

	e.mu.Lock()
	defer e.mu.Unlock()

	if cfg.MobileMemoryMode {
		ApplyMobileMemoryBudget()
		e.mobileMode = true
	}
	if cfg.TunFD < 0 && e.activeTunFD >= 0 {
		cfg.TunFD = e.activeTunFD
	}

	if err := e.stopLocked(); err != nil {
		return err
	}
	if err := e.startLocked(cfg); err != nil {
		return err
	}
	e.switches.Add(1)
	return nil
}

// Stop terminates the active runner and releases memory back to the OS.
func (e *EngineController) Stop() error {
	e.mu.Lock()
	defer e.mu.Unlock()
	err := e.stopLocked()
	e.activeTunFD = -1
	return err
}

// TunName returns the actual interface created by the active desktop runner.
// It matters on macOS, where the system assigns names such as utun4.
func (e *EngineController) TunName() string {
	e.mu.Lock()
	defer e.mu.Unlock()
	if named, ok := e.active.(interface{ TunName() string }); ok {
		return named.TunName()
	}
	return ""
}

// GetStatsJSON returns a JSON-encoded StatsSnapshot (safe to call concurrently).
func (e *EngineController) GetStatsJSON() string {
	e.mu.Lock()
	runner := e.active
	proto := e.activeProto
	tunName := ""
	if named, ok := runner.(interface{ TunName() string }); ok {
		tunName = named.TunName()
	}
	e.mu.Unlock()

	snap := StatsSnapshot{
		Running:  runner != nil,
		Protocol: proto,
		TunName:  tunName,
		Switches: e.switches.Load(),
	}
	if runner != nil {
		snap.RxBytes, snap.TxBytes = runner.Stats()
	}
	data, err := json.Marshal(snap)
	if err != nil {
		return `{"running":false,"rx_bytes":0,"tx_bytes":0,"switches":0}`
	}
	return string(data)
}

func (e *EngineController) startLocked(cfg *StartConfig) error {
	factory, ok := e.factories[cfg.Protocol]
	if !ok {
		return fmt.Errorf("protocol %q is not registered", cfg.Protocol)
	}
	runner, err := factory(cfg, e.protector)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithCancel(context.Background())
	if err := runner.Start(ctx); err != nil {
		cancel()
		_ = runner.Close()
		return err
	}

	e.active = runner
	e.activeProto = cfg.Protocol
	e.activeTunFD = cfg.TunFD
	e.cancel = cancel
	return nil
}

func (e *EngineController) stopLocked() error {
	if e.cancel != nil {
		e.cancel()
		e.cancel = nil
	}
	var closeErr error
	if e.active != nil {
		closeErr = e.active.Close()
		e.active = nil
		e.activeProto = ""
	}
	debug.FreeOSMemory()
	return closeErr
}

// ErrNoActiveRunner is returned when an operation requires a running engine.
var ErrNoActiveRunner = errors.New("no active engine runner")
