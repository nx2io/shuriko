# Infrastructure (`infra/`)

Shuriko VPN supports **two deployment tracks**, cleanly separated under `infra/`:

| Track                       | Path                                  | Best For                                                                                    | Services Included                                                                                                                           |
| --------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Docker / Compose**        | [`infra/docker/`](docker/README.md)   | Local development, CI, and containerized single-host or cloud deployments                   | Dev stack (API, Redis, Node, Unbound, Caddy, Prometheus, Grafana, Loki, Alloy) & standalone Prod stack (API, Redis, Node, Caddy)            |
| **Native `systemd` (Bash)** | [`infra/systemd/`](systemd/README.md) | Low-overhead bare-metal Ubuntu 24.04 LTS VPS/Lightsail hosts (~60–100 MB RAM per exit node) | Bash bootstrap scripts for Redis (`redis/setup.sh`), Control Plane API (`api/setup.sh`), and Exit Nodes (`node/node.sh` + `node/launch.sh`) |

---

## Directory Layout

```text
infra/
├── README.md                     # This overview
├── docker/                       # Track 1: Docker & Docker Compose
│   ├── README.md                 # Full Docker deployment guide
│   ├── docker-compose.yml        # Local dev stack (with monitoring)
│   ├── docker-compose.api.yml    # Dev API + Redis base
│   ├── docker-compose.prod.yml   # Standalone production stack (no monitoring)
│   ├── docker-compose.server.yml # Alias for docker-compose.prod.yml
│   ├── dockerfiles/              # api, node, unbound, waitlist Dockerfiles + entrypoint
│   ├── caddy/                    # Caddyfile (dev) & Caddyfile.server (prod HTTPS)
│   ├── unbound/                  # unbound.compose.conf (Compose DNS)
│   └── monitoring/               # Local Prometheus, Grafana, Loki, Alloy configs
└── systemd/                      # Track 2: Native bare-metal systemd (Ubuntu 24.04)
    ├── README.md                 # Full native systemd deployment guide
    ├── redis/                    # setup.sh + README.md (ephemeral passworded Redis)
    ├── api/                      # setup.sh + .env.example + README.md (Control Plane API + Caddy)
    ├── node/                     # launch.sh + node.sh + .env.example + README.md (WireGuard Exit Node)
    └── host/                     # Reference host configs (unbound.conf, nftables.conf, journald.conf)
```

---

## Quick Start

### Option 1: Docker (Local Dev)

```sh
docker compose -f infra/docker/docker-compose.yml up --build
```

See [`infra/docker/README.md`](docker/README.md) for production Compose (`docker-compose.prod.yml`), WireGuard profile, monitoring dashboards, and the waitlist image.

### Option 2: Native `systemd` (Ubuntu 24.04 Bare Metal)

1. **Redis host:** `sudo ./infra/systemd/redis/setup.sh`
2. **API host:** `cp infra/systemd/api/.env.example infra/systemd/api/.env && sudo ./infra/systemd/api/setup.sh`
3. **Exit node(s):** `bun run node:config --full` → `sudo ./infra/systemd/node/node.sh`

See [`infra/systemd/README.md`](systemd/README.md) for architecture diagrams, firewall rules, and operational commands.
