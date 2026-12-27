# Native systemd Control Plane API (`infra/systemd/api`)

Provisions an **Ubuntu 24.04 LTS** host to run `backend/api` natively under `systemd` behind a zero-access-log Caddy HTTPS reverse proxy (no Docker).

## Architecture

- **`shuriko-api.service`** — Runs `backend/api` via Bun under an unprivileged `shuriko-api` user (`ProtectSystem=strict`, `NoNewPrivileges=true`, `PrivateTmp=true`), bound to `127.0.0.1:3000`.
- **`caddy.service`** — Terminates public HTTPS on `:443` (and ACME HTTP-01 on `:80`) for `PUBLIC_HOST` with access logs discarded (`output discard`) and per-request error logs excluded. Startup, configuration, and certificate errors are still logged.
- **Secrets** — Stored in `/etc/shuriko/` (`0750 root:shuriko-api`):
  - `/etc/shuriko/api.env` (`0640`)
  - `/etc/shuriko/signing-key.pem` (`0640`)
  - `/etc/shuriko/firebase-service-account.json` (`0640`)

## Quick Start

1. Provision Redis first (on the same host or a dedicated Redis host):
   ```sh
   sudo ./infra/systemd/redis/setup.sh
   ```
2. Copy the environment template and fill in your production values:
   ```sh
   cp infra/systemd/api/.env.example infra/systemd/api/.env
   chmod 600 infra/systemd/api/.env
   ```
3. Run the bootstrap script:
   ```sh
   sudo ./infra/systemd/api/setup.sh
   ```

## Firewall Rules

| Port   | Protocol | Source            | Purpose                                     |
| ------ | -------- | ----------------- | ------------------------------------------- |
| `22`   | TCP      | Admin IP          | SSH                                         |
| `80`   | TCP      | Any               | Let's Encrypt ACME HTTP-01 & HTTPS redirect |
| `443`  | TCP      | Any               | Public HTTPS Control Plane API              |
| `3000` | TCP      | Closed externally | Loopback-only Bun API behind Caddy          |

## Verification & Operations

```sh
sudo systemctl status shuriko-api.service caddy.service
sudo journalctl -u shuriko-api.service -n 50 --no-pager
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS https://<PUBLIC_HOST>/healthz
```
