# Desktop Go engine testing

The desktop app routes WireGuard, Hysteria 2 and VLESS + REALITY through the same Go engine. It does not call `wg`, `wg-quick` or `wireguard.exe`.

## Build locally

Use `develop` for local builds. For a native CI test build, the maintainer may approve an `exp-*` tag and a `Verify Desktop Build` run against that tag. Experimental tags do not publish a release. Never push a `v*` tag without separate maintainer approval: it starts a public release.

```bash
bun install --frozen-lockfile
bun run scripts/package-desktop/index.ts --format deb,rpm,appimage   # Linux
bun run scripts/package-desktop/index.ts --format exe,msi            # Windows
bun run scripts/package-desktop/index.ts --format dmg                # macOS
```

The packager requires Go from `clients/engine/go.mod`, Bun and the JDK described by the packager. It builds the helper and fails if it is missing. Windows also downloads the official signed Wintun 0.14.1 archive and verifies its published SHA-256 before including `wintun.dll` and its redistribution license.

Installers are written to `dist/desktop`.

## First connection

- **Linux:** approve the `pkexec` prompt. The helper runs for the app session.
- **macOS:** approve the administrator prompt once. The app installs `dev.shuriko.vpn.helper` as a launchd service and talks to it through a per-user Unix socket.
- **Windows:** approve the UAC prompt once. The app installs `ShurikoVPNHelper` under Program Files and talks to it through a per-user named pipe.

On macOS and Linux, jpackage resources are not executable. The app makes a SHA-256-versioned private copy under `~/.shuriko-vpn/bin` and runs that copy. No VPN keys or session secrets are written there.

## Connection checklist

Test every protocol individually and through Automatic mode:

1. Connect and confirm the app reports Active.
2. Open several HTTPS sites and confirm the public IP changes to the exit node.
3. Resolve new DNS names and check for DNS leaks.
4. Switch protocols and nodes; confirm traffic resumes without restarting the app.
5. Disconnect; confirm the original IP and DNS return.
6. Reconnect; confirm no second helper installation prompt on macOS or Windows.
7. Test Local Network both on and off.
8. Test kill switch during startup, active use, protocol switching and disconnect.
9. Quit and reopen the app; check that an orphaned tunnel is cleaned up.
10. Confirm WireGuard CLI tools are not installed or called. Wintun is still required on Windows, but it is bundled and is not the WireGuard CLI.

For a failure, record the OS, app version, selected protocol, whether Local Network and kill switch were enabled, and the error shown by the app. Do not attach engine JSON or session secrets.

## Live tunnel test

`scripts/live-tunnel.sh` starts throwaway WireGuard, VLESS + REALITY and Hysteria 2 servers (`clients/engine/cmd/live-server`), then connects to each with the built helper and checks HTTP, HTTPS, DNS, uploads, downloads, reconnect and disconnect. It changes the machine's routes and DNS while it runs, so use it on CI or a spare machine. CI runs it on Linux, Windows and macOS after packaging. The Android emulator job in `Verify Desktop Build` runs the same servers against `LiveTunnelTest`.

These tests do not cover production nodes, the kill switch or IPv6.

## Native checks

`Verify Desktop Build` runs the helper tests on the native GitHub runner for each OS before packaging. It uploads build artifacts but does not publish a release. `Release Desktop Installers` uses the same required helper build when a real release is later approved.
