# Docker Deployment (`infra/docker`)

Containerized deployment for **local development** (with full Prometheus/Grafana/Loki/Alloy observability) and **standalone production** (minimal hardened stack with no log collectors or dashboards).

---

## Files

| Path                              | Purpose                                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker-compose.yml`              | Local development stack (includes `docker-compose.api.yml`, in-memory node, Unbound, Caddy, Prometheus, Grafana, Loki, Alloy).                  |
| `docker-compose.api.yml`          | Dev API + ephemeral Redis base.                                                                                                                 |
| `docker-compose.prod.yml`         | Standalone production stack (Redis with password, API, host-network WireGuard node, Caddy HTTPS). **Do not** combine with `docker-compose.yml`. |
| `docker-compose.server.yml`       | Alias that includes `docker-compose.prod.yml`.                                                                                                  |
| `dockerfiles/api.Dockerfile`      | Bun control plane image (`backend/api`, port `3000`).                                                                                           |
| `dockerfiles/node.Dockerfile`     | Bun exit node agent + `wireguard-tools` (`dockerfiles/node-entrypoint.sh`).                                                                     |
| `dockerfiles/unbound.Dockerfile`  | Alpine Unbound recursive DNS image.                                                                                                             |
| `dockerfiles/waitlist.Dockerfile` | Standalone waitlist & compliance portal image (`web/waitlist`, port `4000`).                                                                    |
| `caddy/Caddyfile`                 | Local dev reverse proxy (`:80` on host `8088`, access logs off).                                                                                |
| `caddy/Caddyfile.server`          | Production HTTPS Caddy config (`PUBLIC_HOST`, access logs off).                                                                                 |
| `unbound/unbound.compose.conf`    | Compose Unbound configuration.                                                                                                                  |
| `monitoring/`                     | Local-only Prometheus (`prometheus/`), Grafana (`grafana/`), Loki (`loki/`), and Alloy (`alloy/`).                                              |

---

## 1. Local Development Stack

From the repository root:

```sh
docker compose -f infra/docker/docker-compose.yml up --build
```

Or via `package.json`:

```sh
bun run docker:start
bun run docker:stop
```

First API boot writes a dev signing key into the `devkeys` volume (~1 minute); the node entrypoint waits up to 180s for `/keys/dev-public-key.pem`.

| Host Port | Service      | Notes                                                                                             |
| --------- | ------------ | ------------------------------------------------------------------------------------------------- |
| `3000`    | API (direct) | Convenient for `curl` without Caddy                                                               |
| `8088`    | Caddy        | Reverse proxy to API (no access log)                                                              |
| `3001`    | Node agent   | In-memory WireGuard driver                                                                        |
| `9090`    | Prometheus   | Scrapes `/metrics` with rules in `monitoring/prometheus/rules.yml`                                |
| `3030`    | Grafana      | Provisioned "VPN control plane" & "VPN logs" dashboards (anonymous viewer; edit: `admin`/`admin`) |
| `3100`    | Loki         | 7-day log store (`monitoring/loki/loki-config.yml`)                                               |
| `12345`   | Alloy        | Container log collector UI (`monitoring/alloy/config.alloy`)                                      |

### Optional: Real WireGuard Interface Locally

```sh
docker compose -f infra/docker/docker-compose.yml --profile wg up --build
```

Starts `node-wg` with `NET_ADMIN` and `/dev/net/tun` (`WG_DRIVER=cli`).

---

## 2. Production Stack (`docker-compose.prod.yml`)

Run standalone — **never** layer on top of `docker-compose.yml`:

```sh
docker compose -f infra/docker/docker-compose.prod.yml up -d --build
```

Security guarantees in `docker-compose.prod.yml`:

- Excludes Loki, Alloy, and Grafana completely.
- Only WireGuard (`51820/udp`) and Caddy (`80/tcp`, `443/tcp`, `3001/tcp`) are publicly bound.
- API (`127.0.0.1:3000`) and node-agent (`127.0.0.1:3002`) bind to loopback only.
- Redis is internal-only, requires `REDIS_PASSWORD`, and disables RDB/AOF persistence.

Required environment variables (copy `infra/docker/.env.example` to `infra/docker/.env` and fill in):
`REDIS_PASSWORD`, `NODE_SECRET`, `TOKEN_SIGNING_KEY_PEM`, `TOKEN_PUBLIC_KEY_PEM`, `IP_HASH_SALT`, `FIREBASE_PROJECT_ID`, `FIREBASE_API_KEY`, `APP_CHECK_PROJECT_NUMBER`, `GOOGLE_SERVICE_ACCOUNT_FILE`, `PUBLIC_HOST`, `PUBLIC_API_BASE_URL`, `API_BASE_URL`, `NODE_ID`, `NODE_REGION`, `NODE_COUNTRY`, `NODE_HOSTNAME`, `NODE_AGENT_URL`, plus at least one live billing provider.

---

## 3. Standalone Waitlist & Legal Portal Image

Not part of Compose. Build and run from the repository root:

```sh
docker build -f infra/docker/dockerfiles/waitlist.Dockerfile -t shuriko-waitlist .
docker run --rm -p 4000:4000 shuriko-waitlist
```

## 4. Smoke Test

`tests/compose.test.ts` skips unless `VPN_COMPOSE_SMOKE=1` is set against a running stack.
