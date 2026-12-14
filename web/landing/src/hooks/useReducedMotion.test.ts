// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useReducedMotionSafe } from './useReducedMotion.ts';

type EffectCleanup = (() => void) | undefined;
type ChangeListener = (event: MediaQueryListEvent) => void;

const invokeReducedMotionHook = useReducedMotionSafe;

function Probe() {
    const reduced = useReducedMotionSafe();
    return React.createElement('span', null, String(reduced));
}

function runHookWithDispatcher(
    setupWindow: boolean,
    initialMatches: boolean,
): {
    initialValue: boolean;
    updatedValue: boolean | null;
    listeners: Set<ChangeListener>;
    triggerChange: (matches: boolean) => void;
    unmount: () => void;
} {
    const internals = (
        React as unknown as {
            __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: {
                H: unknown;
            };
        }
    ).__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
    const prevDispatcher = internals.H;
    const prevWindow = globalThis.window;

    let stateValue = false;
    let updatedValue: boolean | null = null;
    let effectCallback: (() => EffectCleanup) | null = null;
    let cleanupFn: EffectCleanup;
    const listeners = new Set<ChangeListener>();

    if (setupWindow) {
        (globalThis as unknown as { window: unknown }).window = {
            matchMedia: (query: string) => {
                expect(query).toBe('(prefers-reduced-motion: reduce)');
                return {
                    matches: initialMatches,
                    addEventListener: (type: string, cb: ChangeListener) => {
                        expect(type).toBe('change');
                        listeners.add(cb);
                    },
                    removeEventListener: (type: string, cb: ChangeListener) => {
                        expect(type).toBe('change');
                        listeners.delete(cb);
                    },
                };
            },
        };
    } else {
        (globalThis as unknown as { window: unknown }).window = undefined;
    }

    internals.H = {
        useState(initial: boolean) {
            stateValue = initial;
            return [
                stateValue,
                (next: boolean) => {
                    updatedValue = next;
                },
            ];
        },
        useEffect(cb: () => EffectCleanup) {
            effectCallback = cb;
        },
    };

    let initialValue = false;
    try {
        initialValue = invokeReducedMotionHook();
        if (effectCallback) {
            cleanupFn = (effectCallback as () => EffectCleanup)();
        }
    } finally {
        internals.H = prevDispatcher;
        if (!setupWindow) {
            (globalThis as unknown as { window: unknown }).window = prevWindow;
        }
    }

    return {
        initialValue,
        get updatedValue() {
            return updatedValue;
        },
        listeners,
        triggerChange: (matches: boolean) => {
            for (const listener of listeners) {
                listener({ matches } as MediaQueryListEvent);
            }
        },
        unmount: () => {
            try {
                cleanupFn?.();
            } finally {
                (globalThis as unknown as { window: unknown }).window = prevWindow;
            }
        },
    };
}

describe('@vpn/landing useReducedMotionSafe', () => {
    test('defaults to false during SSR when window is unavailable', () => {
        expect(renderToStaticMarkup(React.createElement(Probe))).toBe('<span>false</span>');

        const noWindow = runHookWithDispatcher(false, false);
        expect(noWindow.initialValue).toBe(false);
        expect(noWindow.updatedValue).toBeNull();
        noWindow.unmount();
    });

    test('reads matchMedia, subscribes to change events, and cleans up listener on unmount', () => {
        const harness = runHookWithDispatcher(true, true);
        expect(harness.initialValue).toBe(false);
        expect(harness.updatedValue).toBe(true);
        expect(harness.listeners.size).toBe(1);

        harness.triggerChange(false);
        expect(harness.updatedValue).toBe(false);

        harness.unmount();
        expect(harness.listeners.size).toBe(0);
    });
});
