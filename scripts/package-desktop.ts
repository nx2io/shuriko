#!/usr/bin/env bun
/**
 * Backward-compatible entry shim forwarding to `scripts/package-desktop/index.ts`.
 */
import { runPackager } from './package-desktop/index';

runPackager().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`\n[package-desktop] ERROR: ${message}`);
    process.exit(1);
});
