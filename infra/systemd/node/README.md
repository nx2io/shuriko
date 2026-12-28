# Bare-Metal Ubuntu 24.04 VPN Node Setup (`infra/systemd/node`)

This directory contains the bare-metal bootstrap script (`node.sh`) and environment template (`.env.example`) for provisioning a fresh **Ubuntu Server 24.04 LTS** machine as a production Shuriko VPN exit node without Docker.

All services run natively under `systemd` with volatile RAM-only logging, keeping total host memory consumption around **60–100 MB**.

---

## Architecture Overview

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    Ubuntu Server 24.04 LTS (Host OS)                    │
│                                                                         │
│  ┌──────────────────────┐       ┌────────────────────────────────────┐  │
│  │ systemd-journald     │       │ sysctl (net.ipv4.ip_forward = 1)   │  │
│  │ Storage = volatile   │       │ nftables.service (NAT + Drop :25)  │  │
│  └──────────────────────┘       └─────────────────┬──────────────────┘  │
│                                                   │                     │
│  ┌────────────────────────────────────────────────▼──────────────────┐  │
│  │ wg-quick@wg0.service (Kernel WireGuard Interface)                 │  │
│  │ • UDP :51820 (Public)   • Tunnel Gateway: 10.8.0.1/16             │  │
│  └──────────────────┬─────────────────────────────┬──────────────────┘  │
│                     │                             │                     │
│        Requires/After                Requires/After                     │
│                     ▼                             ▼                     │
│  ┌────────────────────────────────┐ ┌────────────────────────────────┐  │
│  │ unbound.service                │ │ shuriko-node.service (Bun)     │  │
│  │ • Binds: 10.8.0.1:53           │ │ • Binds: 127.0.0.1:3002        │  │
│  │ • Zero-log recursive resolver  │ │ • WG_DRIVER=cli (wg set wg0)   │  │
│  └────────────────────────────────┘ │ • Heartbeats ──► API_BASE_URL  │  │
│                                     └─────────────▲──────────────────┘  │
│                                                   │                     │
│                                      Reverse Proxy (Loopback)           │
│                                                   │                     │
│                                     ┌─────────────┴──────────────────┐  │
│                                     │ caddy.service                  │  │
│                                     │ • Public TCP :80 (ACME HTTP-01)│  │
│                                     │ • Public TLS :3001 (/v1/session│  │
│                                     │   /healthz, /metrics)          │  │
│                                     └────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Prerequisites

1. **OS**: Fresh Ubuntu Server 24.04 LTS (`root` or `sudo` access).
2. **Firewall / Cloud Security Group**: Configure the inbound rules listed in [Firewall Rules (Ports to Open)](#firewall-rules-ports-to-open) below before running `node.sh` (Let's Encrypt requires port `80/tcp` reachable during bootstrap).
3. **Repository Checkout**: Clone or copy this repository onto the host.

---

## Firewall Rules (Ports to Open)

Configure your cloud provider firewall / security group (for example, **AWS Lightsail → Networking → IPv4/IPv6 Firewall**) before starting the node. Only the ports in the tables below need to be reachable from the internet; everything else must stay closed.

### Required Inbound Ports

| Application             | Protocol | Port                            | Allowed Source                     | Purpose                                                                                                                                                              |
| :---------------------- | :------- | :------------------------------ | :--------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **SSH**                 | TCP      | `22`                            | Your admin IP _(or Any IPv4/IPv6)_ | Server administration (restrict to your IP in production)                                                                                                            |
| **HTTP**                | TCP      | `80`                            | Any IPv4 / IPv6                    | Required by Caddy for Let's Encrypt **HTTP-01** TLS certificate issuance & renewal (mandatory for IP-literal `shortlived` certificates because TLS-ALPN is disabled) |
| **Custom (Node Agent)** | TCP      | `3001` _(or `NODE_AGENT_PORT`)_ | Any IPv4 / IPv6                    | Public HTTPS Node Agent served by Caddy (`/v1/session`, `/healthz`, `/metrics`)                                                                                      |
| **Custom (WireGuard)**  | UDP      | `51820` _(or `NODE_PORT`)_      | Any IPv4 / IPv6                    | Encrypted WireGuard VPN tunnel traffic                                                                                                                               |

### Optional Inbound Ports (Multi-Protocol Transports)

Open these **only** when the matching transport is enabled in `.env`. Both transports default to port `443` (one TCP, one UDP) and can be moved with `VLESS_PORT` / `HYSTERIA2_PORT`.

| Application              | Protocol | Port                          | Allowed Source  | Purpose                                                         |
| :----------------------- | :------- | :---------------------------- | :-------------- | :-------------------------------------------------------------- |
| **Xray VLESS + REALITY** | TCP      | `443` _(or `VLESS_PORT`)_     | Any IPv4 / IPv6 | Required when `VLESS_ENABLED=true` (REALITY fallback transport) |
| **Hysteria 2**           | UDP      | `443` _(or `HYSTERIA2_PORT`)_ | Any IPv4 / IPv6 | Required when `HYSTERIA2_ENABLED=true` (QUIC-based transport)   |

> `nftables` always accepts `VLESS_PORT` and `HYSTERIA2_PORT`, so keep the cloud firewall rule closed when a transport is disabled — nothing will be listening on that port. Do not set `NODE_AGENT_PORT=443` while VLESS (TCP) or Hysteria 2 (UDP) uses `443`.

### Ports That Must Stay Closed

These are bound to `127.0.0.1` or the WireGuard tunnel and must never be exposed publicly:

| Port                                 | Protocol  | Why It Stays Closed                                                                                               |
| :----------------------------------- | :-------- | :---------------------------------------------------------------------------------------------------------------- |
| `3002` _(or `INTERNAL_AGENT_PORT`)_  | TCP       | Internal Bun Node Agent binds to loopback (`127.0.0.1`) behind Caddy                                              |
| `3003` _(or `HYSTERIA2_AUTH_PORT`)_  | TCP       | Hysteria 2 HTTP auth endpoint served by the Node Agent on `127.0.0.1`                                             |
| `9999` _(or `HYSTERIA2_STATS_PORT`)_ | TCP       | Hysteria 2 traffic-stats API on `127.0.0.1`                                                                       |
| `10085` _(or `XRAY_API_ENDPOINT`)_   | TCP       | Xray-core gRPC stats/API on `127.0.0.1`                                                                           |
| `53`                                 | UDP / TCP | Unbound DNS resolver binds only to `10.8.0.1` inside the WireGuard tunnel (must never be an open public resolver) |

### Outbound Traffic & Host `nftables`

- **Cloud outbound firewall**: Allow all outbound TCP/UDP/ICMP traffic so connected VPN clients can reach the internet and the node can send heartbeats to `API_BASE_URL`.
- **Host-level `nftables`**: `node.sh` automatically configures NAT masquerading for `10.8.0.0/16` and drops outbound **TCP port `25`** (SMTP) to prevent spam abuse without logging any traffic.

> **AWS Lightsail Quick Checklist**: Keep the default `SSH (TCP 22)` rule, keep `HTTP (TCP 80)` open, add `Custom TCP 3001`, and add `Custom UDP 51820`. If you enable the optional transports, also add `Custom TCP 443` (VLESS) and `Custom UDP 443` (Hysteria 2).

---

## Quick Start (First-Time Server Setup)

### 0. Optional: First-Boot Clone via AWS Lightsail Launch Script (`launch.sh`)

When creating a fresh **Ubuntu 24.04 LTS** instance in AWS Lightsail, you can paste `infra/systemd/node/launch.sh` into the **Add launch script** box to automatically prepare SSH access and clone this repository on first boot:

1. Copy the contents of `infra/systemd/node/launch.sh` into Lightsail's **Launch script** field.
2. Replace `GIT_REPO_SSH_URL` with your repository SSH URL (e.g. `git@github.com:org/vpn.git`) and paste your unencrypted deploy RSA private key into the `SSH_PRIVATE_KEY` block.
3. Launch the instance. On first boot, `launch.sh` installs the private key to `/home/ubuntu/.ssh/id_rsa` (`0600`), derives `/home/ubuntu/.ssh/id_rsa.pub` via `ssh-keygen -y -f`, trusts the Git host in `known_hosts`, and clones the repo to `/home/ubuntu/vpn` owned by `ubuntu`.
4. SSH in as `ubuntu`, `cd ~/vpn`, create `infra/systemd/node/.env`, and run `sudo ./infra/systemd/node/node.sh`. _(Check `/var/log/cloud-init-output.log` if you need first-boot diagnostics.)_

> **Security Note:** Never commit a real private key into `infra/systemd/node/launch.sh` in Git. Paste your deploy key only inside the Lightsail console when creating the instance.

> **Key format:** generate the deploy key unencrypted and in PEM form, so `ssh-keygen -y` can read it on Ubuntu 24.04:
>
> ```sh
> ssh-keygen -t rsa -b 4096 -m PEM -N "" -f deploy_key
> ```
>
> Paste the whole `deploy_key` file into `SSH_PRIVATE_KEY` and add `deploy_key.pub` as a read-only Deploy key in GitHub. If `launch.sh` reports `error in libcrypto`, the pasted key is passphrase-protected, is a legacy `Proc-Type: 4,ENCRYPTED` PEM that OpenSSL 3 refuses, or was mangled by the console paste; `launch.sh` now names the exact cause. When running it manually under `sudo`, pass the variable through with `sudo -E`, since `sudo` strips the environment by default.

> **IPv6-only instances:** `github.com` and `ssh.github.com` publish no `AAAA` record, so an instance without IPv4 egress cannot reach the repository at all. Either attach a public IPv4 address, provide NAT64/DNS64, or set `SSH_HOST_KEYS` to `known_hosts` lines scanned from a reachable machine to skip the host-key scan:
>
> ```sh
> ssh-keyscan -H github.com
> ```

### 1. Configure Environment Variables

Copy the example environment file and populate the required values:

```sh
cp infra/systemd/node/.env.example infra/systemd/node/.env
chmod 600 infra/systemd/node/.env
nano infra/systemd/node/.env
```

Alternatively, export the variables directly in your shell or pass a custom file path via `ENV_FILE=/path/to/node.env`.

#### Required Variables

| Variable                                              | Description                                                          | Example                                |
| :---------------------------------------------------- | :------------------------------------------------------------------- | :------------------------------------- |
| `NODE_ID`                                             | Unique identifier for this VPN exit node                             | `us-dal-01`                            |
| `NODE_REGION`                                         | Geographic region label                                              | `us-central`                           |
| `NODE_COUNTRY`                                        | 2-letter ISO-3166 country code                                       | `US`                                   |
| `NODE_HOSTNAME`                                       | Public IPv4/IPv6 literal or DNS domain name                          | `203.0.113.10` or `dal01.example.com`  |
| `API_BASE_URL`                                        | Control plane API base URL (HTTPS)                                   | `https://203.0.113.10`                 |
| `NODE_SECRET`                                         | Shared bearer token for `/v1/internal/nodes/heartbeat`               | `prod-node-secret-...`                 |
| `TOKEN_PUBLIC_KEY_FILE` _(or `TOKEN_PUBLIC_KEY_PEM`)_ | RSA-PSS blind-token SPKI public key (file path or inline PEM string) | `/etc/shuriko-node/signing-public.pem` |

> **Security Note:** `node.sh` and the Node Agent strictly reject any environment variable containing `FIRESTORE`, `FIREBASE`, `REDIS_URL`, `TOKEN_SIGNING_KEY_PEM`, `GOOGLE_SERVICE_ACCOUNT`, or `GOOGLE_APPLICATION_CREDENTIALS`. Never place control-plane private keys or database credentials on a VPN exit node.

#### Optional Variables

| Variable              | Default                                       | Description                                                                                                                                                                                              |
| :-------------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_LABEL`          | _(empty — apps show `NODE_ID`)_               | Human-readable label shown in the apps instead of `NODE_ID` (1–48 characters, no quotes or control characters). Example: `No-Log`                                                                        |
| `NODE_PORT`           | `51820`                                       | Public UDP port for WireGuard (`wg0`)                                                                                                                                                                    |
| `NODE_AGENT_PORT`     | `3001`                                        | Public HTTPS port served by Caddy                                                                                                                                                                        |
| `INTERNAL_AGENT_PORT` | `3002`                                        | Loopback HTTP port bound by the Bun Node Agent                                                                                                                                                           |
| `NODE_BIND_HOST`      | `127.0.0.1`                                   | Loopback interface bound by the Node Agent                                                                                                                                                               |
| `NODE_AGENT_URL`      | `https://${NODE_HOSTNAME}:${NODE_AGENT_PORT}` | Public URL advertised to clients via the control API                                                                                                                                                     |
| `NODE_FREE_TIER`      | `true`                                        | Whether free-tier users can connect to this node (`true` or `false`)                                                                                                                                     |
| `MAX_PEERS`           | `500`                                         | Maximum concurrent WireGuard peers accepted before returning `503 node_at_capacity` (`1`–`65000`); also determines the `0`–`100%` `load` reported in heartbeats (`round(activePeers / MAX_PEERS * 100)`) |
| `FREE_PEER_MAX_BYTES` | `5368709120`                                  | Per-peer hard transfer cap (bytes) for free-tier sessions (`5 GiB` default)                                                                                                                              |
| `PEER_IDLE_MS`        | `180000`                                      | Inactivity timeout (ms) before idle WireGuard peers are swept                                                                                                                                            |
| `WG_INTERFACE`        | `wg0`                                         | Kernel WireGuard interface name                                                                                                                                                                          |
| `WG_ADDRESS`          | `10.8.0.1/16`                                 | Tunnel gateway address & prefix                                                                                                                                                                          |
| `WG_SUBNET`           | `10.8.0.0/16`                                 | Tunnel client CIDR masqueraded by `nftables`                                                                                                                                                             |
| `NODE_DNS`            | `10.8.0.1`                                    | DNS server returned to VPN clients (matches local Unbound)                                                                                                                                               |
| `BUN_VERSION`         | `1.4.2`                                       | Bun runtime version installed to `/usr/local/bin/bun`                                                                                                                                                    |

---

### 2. Run the Bootstrap Script

From the repository root:

```sh
chmod +x infra/systemd/node/node.sh
sudo ./infra/systemd/node/node.sh
```

Or with a custom environment file location:

```sh
sudo ENV_FILE=/root/node.env ./infra/systemd/node/node.sh
```

### What `node.sh` Does Step by Step

1. **`[1/8]` Preflight & Validation**: Verifies `root` privileges, loads `.env`, checks for prohibited secrets, and validates all required variables and the RSA-PSS public key.
2. **`[2/8]` Package & Runtime Installation**: Installs `wireguard-tools`, `iproute2`, `nftables`, `unbound`, official `caddy`, and `bun` (`v1.4.2`).
3. **`[3/8]` Zero-Log OS Hardening**: Configures `/etc/systemd/journald.conf.d/shuriko-volatile.conf` (`Storage=volatile`), deletes `/var/log/journal` so logs never touch disk, and enables `net.ipv4.ip_forward = 1`.
4. **`[4/8]` WireGuard Interface (`wg0`)**: Generates `/etc/wireguard/wg0.key` and `/etc/wireguard/wg0.pub` (`chmod 600`, preserved across re-runs), writes `/etc/wireguard/wg0.conf` (`SaveConfig = false`), and starts `wg-quick@wg0.service`.
5. **`[5/8]` Firewall (`nftables`) & DNS (`unbound`)**:
   - Writes `/etc/nftables.conf` to masquerade `10.8.0.0/16` and drop outbound TCP port 25 (SMTP spam prevention) with zero packet logs.
   - Writes `/etc/unbound/unbound.conf.d/shuriko-vpn.conf` bound to `10.8.0.1` (`log-queries: no`, `verbosity: 0`, `qname-minimisation: yes`) with a systemd dependency on `wg-quick@wg0.service`.
6. **`[6/8]` Shuriko Node Agent (`shuriko-node.service`)**:
   - Installs the workspace into `/opt/shuriko-node` (`bun install --frozen-lockfile`).
   - Writes `/etc/shuriko-node/node.env` and `/etc/shuriko-node/token-public-key.pem` (`chmod 0640`, owned by `root:shuriko-node`).
   - Registers and starts `shuriko-node.service` as an unprivileged `shuriko-node` system user with `CAP_NET_ADMIN` ambient capability and `StandardOutput=null`.
7. **`[7/8]` Caddy TLS Proxy (`caddy.service`)**:
   - Auto-detects whether `NODE_HOSTNAME` is an IP literal or a DNS domain name.
   - For IP literals, configures Let's Encrypt's `shortlived` ACME profile with `default_sni` and HTTP-01 challenge.
   - For domain names, configures standard automatic HTTPS.
   - Proxies `https://${NODE_HOSTNAME}:${NODE_AGENT_PORT}` to `127.0.0.1:3002`.
   - Excludes per-request error logs. Startup, configuration, and certificate errors are still logged.
8. **`[8/8]` Post-Boot Health Verification**: Confirms all 5 systemd services are `active` and verifies `http://127.0.0.1:3002/healthz` returns `{"ok":true}`.

---

## Updating Running Nodes

From your own computer, list the nodes once in `infra/systemd/node/servers.txt` (one `user@host` per line, gitignored), then run:

```sh
bash infra/systemd/node/update-all.sh
```

It pulls `main` in `~/shuriko` on each node, removes any `FREE_PEER_MAX_BYTES` override from `.env`, and runs `node.sh`. Nodes are updated one at a time and the run stops at the first failure. Each node's VPN connections drop while its services restart.

---

## Remote Prometheus Scraping (External Monitoring Server)

Because Grafana, Loki, Alloy, and Prometheus run on a separate monitoring server, no observability containers are installed on the VPN node.

On your **monitoring server**, add the VPN node's public HTTPS endpoint to your `prometheus.yml`:

```yaml
scrape_configs:
  - job_name: vpn-nodes
    metrics_path: /metrics
    scheme: https
    static_configs:
      - targets:
          - '<NODE_HOSTNAME>:3001'
```

The node exposes `wireguard_peers{node_id="<NODE_ID>",region="<NODE_REGION>"}` without exposing any peer IP addresses or session identifiers.

---

## Useful Operations & Troubleshooting Commands

```sh
# Check status of all VPN node services
sudo systemctl status wg-quick@wg0 nftables unbound shuriko-node caddy

# Inspect active WireGuard interface & peer handshakes
sudo wg show wg0

# Test local and public health endpoints
curl -fsS http://127.0.0.1:3002/healthz
curl -fsS https://<NODE_HOSTNAME>:3001/healthz

# Test Unbound DNS resolution on the tunnel gateway IP
dig @10.8.0.1 cloudflare.com +short

# Check active nftables ruleset
sudo nft list ruleset

# View volatile in-memory error logs for the Node Agent or Caddy
sudo journalctl -u shuriko-node -n 50 --no-pager
sudo journalctl -u caddy -n 50 --no-pager
```
