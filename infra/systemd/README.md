# Native `systemd` Deployment (`infra/systemd`)

Bare-metal **Ubuntu 24.04 LTS** provisioning using self-contained Bash scripts and hardened `systemd` units — **no Docker required**.

Designed for minimal footprint (~60–100 MB RAM per exit node), volatile RAM-only logging, and strict separation between control-plane hosts and WireGuard exit nodes.

---

## Components

| Component                  | Path                   | Script(s)                                        | Guide                                          |
| -------------------------- | ---------------------- | ------------------------------------------------ | ---------------------------------------------- |
| **Redis (Ephemeral)**      | `infra/systemd/redis/` | `setup.sh`                                       | [`redis/README.md`](redis/README.md)           |
| **Control Plane API**      | `infra/systemd/api/`   | `setup.sh`, `.env.example`                       | [`api/README.md`](api/README.md)               |
| **WireGuard Exit Node**    | `infra/systemd/node/`  | `launch.sh`, `node.sh`, `.env.example`           | [`node/README.md`](node/README.md)             |
| **Reference Host Configs** | `infra/systemd/host/`  | `unbound.conf`, `nftables.conf`, `journald.conf` | [`docs/node-boot.md`](../../docs/node-boot.md) |

---

## Recommended Production Topology

Separate the **Control Plane** (Firebase credentials + RSA signing key + Redis) from **Exit Nodes** (RSA public key only + WireGuard + local Unbound DNS):

1. **Control Plane Host (Ubuntu 24.04):**

   ```sh
   # 1. Install & harden ephemeral Redis (no RDB/AOF)
   sudo ./infra/systemd/redis/setup.sh

   # 2. Configure & install shuriko-api.service + Caddy HTTPS
   cp infra/systemd/api/.env.example infra/systemd/api/.env
   chmod 600 infra/systemd/api/.env
   # Edit infra/systemd/api/.env (paste REDIS_URL from step 1, signing key path, Firebase & billing keys)
   sudo ./infra/systemd/api/setup.sh
   ```

2. **Exit Node Host(s) (Ubuntu 24.04 — repeat per region):**

   ```sh
   # Optional on AWS Lightsail: paste infra/systemd/node/launch.sh as the instance Launch Script
   # Generate a validated node .env locally:
   bun run node:config --full

   # On the exit node:
   chmod 600 infra/systemd/node/.env
   sudo ./infra/systemd/node/node.sh
   ```

   `node.sh` configures:
   - Volatile RAM-only `systemd-journald` (`Storage=volatile`)
   - Kernel WireGuard (`wg-quick@wg0.service` on `51820/udp`, `10.8.0.1/16`)
   - `nftables.service` (NAT masquerading + outbound TCP/25 drop, zero log rules)
   - Local zero-log `unbound.service` (`10.8.0.1:53`)
   - Unprivileged `shuriko-node.service` (`127.0.0.1:3002`, `CAP_NET_ADMIN` only)
   - `caddy.service` (HTTPS on `:3001`, access logs discarded)

---

## Reference Host Hardening Files (`infra/systemd/host/`)

If you provision a host manually instead of using `node.sh`, apply the reference configs directly:

- [`host/journald.conf`](host/journald.conf) → `/etc/systemd/journald.conf.d/shuriko-volatile.conf`
- [`host/nftables.conf`](host/nftables.conf) → `/etc/nftables.conf`
- [`host/unbound.conf`](host/unbound.conf) → `/etc/unbound/unbound.conf.d/shuriko-vpn.conf`

See [`docs/node-boot.md`](../../docs/node-boot.md) and [`docs/DEPLOYMENT.md`](../../docs/DEPLOYMENT.md) for the full multi-server checklist.
