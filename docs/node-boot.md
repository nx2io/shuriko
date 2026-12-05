# Node boot checklist

Version 1 does not ship a Packer image and does not claim a diskless appliance was proven here. This is the operator checklist for a RAM-only WireGuard node.

## Image

- Build a signed image whose root is tmpfs. The bootloader checks the signature before mounting it.
- Do not attach a persistent disk for the operating system, container writable layer, or logs.
- SSH is by key only. Password login is off. The host key is part of the signed image or is injected at boot from a place that is not the node disk.
- The node process has the token **public** key. It does not have `TOKEN_SIGNING_KEY_PEM`, Firestore credentials, or a Redis URL. The agent refuses those environment names.

## On the host

- WireGuard interface `wg0`, address `10.8.0.1/16`.
- Unbound listens on `10.8.0.1` with `log-queries: no` and `verbosity: 0`. Use `infra/systemd/host/unbound.conf`.
- nftables from `infra/systemd/host/nftables.conf`: masquerade `10.8.0.0/16`, drop outbound TCP/25 from that subnet, and add no `log` rules.
- journald `Storage=volatile` from `infra/systemd/host/journald.conf`.
- Prometheus scrapes `/metrics` only. Do not add a log scraper that stores peer endpoints.

## Each boot

1. Mount the signed image as tmpfs root.
2. Start Unbound, then nftables, then the node agent with `WG_DRIVER=cli`.
3. Confirm the agent heartbeats and that `wg show` is empty until a user connects.
4. Confirm a reboot leaves no peer list, no Redis dump, and no journal on disk.

## What not to enable

- Docker json-file logging to a disk, Caddy access logs, Unbound query logs, nftables `log` rules, or a WireGuard `tcpdump` capture.
- A backup of `/proc` or `wg show dump`. Column 3 of a WireGuard dump is the user's endpoint. The agent parser drops that column and does not store it.
