# Infrastructure and deployment

This is the operator guide for standing up the service across several servers: which
machine is the control plane, which machines are VPN nodes, what each one runs, and how
a freshly booted node becomes visible to the app.

It matches the code in this repository. Where the code does something surprising, this
document says so instead of smoothing it over.

Read `docs/node-boot.md` next to this file. That document is the RAM-only hardening
checklist. This one is about roles, wiring, and registration.

---

## 1. The mental model in one picture

There are exactly **two kinds of server**. You can run one of each, or one control
plane and many nodes.

```mermaid
flowchart LR
  subgraph Device["Android device"]
    App["VPN app\n(tokens, WireGuard)"]
  end

  subgraph ControlPlane["Control plane server  (1 or few)"]
    Caddy["Caddy\ngateway + TLS"]
    API["api  (Bun + Elysia)\n:3000"]
    Redis[("Redis\nephemeral KV")]
    Prom["Prometheus\n:9090"]
    Caddy --> API
    API --> Redis
    Prom -. scrapes .-> API
  end

  subgraph Firebase["Firebase  (managed, not yours to host)"]
    FS[("Cloud Firestore\naccounts only")]
    FA["Firebase Auth"]
  end

  subgraph Node1["VPN node server  (many, multi-region)"]
    Agent["node-agent  (Bun + Elysia)\n:3001"]
    WG["WireGuard  wg0\nUDP :51820"]
    Unbound["Unbound\n10.8.0.1"]
    NF["nftables NAT"]
  end

  App -- "HTTPS login, tokens,<br/>server list" --> Caddy
  App -- "HTTPS /v1/session" --> Agent
  App -- "WireGuard UDP" --> WG

  API -- "HTTPS, service account" --> FS
  API -- "HTTPS" --> FA

  Agent -- "heartbeat every 30s\n(Bearer NODE_SECRET)" --> API
  Prom -. scrapes .-> Agent
```

Two rules from the project plan drive the whole shape (`VPN Application Project Plan.md`,
section 15):

1. **Firestore and Redis are reachable only from the control plane.** A node never gets
   a Firestore or Redis credential. The node agent exits on startup if it sees one.
2. **A node holds active peers in memory only.** It never sees an email, account id, or
   purchase record.

---

## 2. Which server is which

|                                 | **Control plane server** ("the API")                      | **VPN node server** ("a node")                                 |
| ------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------- |
| Count                           | One is enough to start; scale to a few behind the gateway | One per region/location; scale out freely                      |
| Public entrypoint               | `https://api.example.com` (Caddy → `:3000`)               | `https://fra-1.nodes.example.com` (→ `:3001`) and UDP `:51820` |
| Runs                            | `backend/api`, Redis, Caddy, optional Prometheus          | `backend/node-agent`, WireGuard, Unbound, nftables             |
| Holds accounts                  | Yes (via Firestore)                                       | **No**                                                         |
| Holds the token **private** key | Yes                                                       | No                                                             |
| Holds the token **public** key  | Yes (it can verify)                                       | Yes (only this)                                                |
| Talks to Firestore/Redis        | Yes                                                       | **Never**                                                      |
| Persists anything about users   | No (accounts only)                                        | No (peers in RAM, dropped on reboot)                           |
| OS disk                         | Normal (or container)                                     | RAM-only tmpfs root, no persistent disk                        |

If a machine has `FIREBASE_PROJECT_ID` (or the `FIRESTORE_PROJECT_ID` alias) or `REDIS_URL`
in its environment, it is a control plane machine. If it has `/dev/net/tun`, `NET_ADMIN`, and the `wg` binary, it is
a node. Keep those two sets of environment variables on separate machines.

### What "node" means in this codebase

A **node** is one process of `backend/node-agent` running on a Linux host with WireGuard.
You do **not** hand-register it anywhere. It announces itself to the API every 30
seconds with a shared secret, and the API writes it into the ephemeral KV store. See
section 6.

---

## 3. Services per server

### 3.1 Control plane server

| Service                         | How it runs                                                                         | Port                            | Notes                                                                                                           |
| ------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `backend/api`                   | `infra/systemd/api/setup.sh` (systemd) or `infra/docker/dockerfiles/api.Dockerfile` | 3000                            | The only process with Firebase credentials                                                                      |
| Redis                           | `redis:7-alpine`, `--save "" --appendonly no`                                       | 6379                            | Ephemeral. Sessions, grants, nonces, rate limits, **and the node registry**. Private.                           |
| Caddy                           | `infra/docker/caddy/Caddyfile`                                                      | 80/443 (compose publishes 8088) | TLS termination. Access logs **off**.                                                                           |
| Prometheus                      | `infra/docker/monitoring/prometheus/prometheus.yml`                                 | 9090                            | Scrapes `/metrics` only. Recording rules in `infra/docker/monitoring/prometheus/rules.yml`. Optional, local.    |
| Grafana                         | `infra/docker/monitoring/grafana/`                                                  | 3030                            | Provisioned "VPN control plane" and "VPN logs" dashboards over Prometheus and Loki. Optional, Compose/local.    |
| Loki                            | `infra/docker/monitoring/loki/loki-config.yml`                                      | 3100                            | Log store, 7-day retention. Optional, Compose/local.                                                            |
| Alloy                           | `infra/docker/monitoring/alloy/config.alloy`                                        | 12345                           | Tails container logs (Docker socket, read-only) and pushes to Loki. Replaces Promtail. Optional, Compose/local. |
| Cloud Firestore + Firebase Auth | managed on firebase.google.com                                                      | —                               | Not self-hosted. Accounts only.                                                                                 |

### 3.2 VPN node server

| Service                               | How it runs                                                                          | Port          | Notes                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------ | ------------- | ----------------------------------------------------------------------- |
| `backend/node-agent`                  | `infra/systemd/node/node.sh` (systemd) or `infra/docker/dockerfiles/node.Dockerfile` | 3001          | Verifies tokens, adds/removes peers, heartbeats                         |
| WireGuard `wg0`                       | host kernel module                                                                   | UDP 51820     | `10.8.0.1/16` on the host. The host brings it up; the agent adds peers. |
| Unbound                               | `infra/systemd/host/unbound.conf`                                                    | `10.8.0.1:53` | Query logging off. Only answers inside the tunnel.                      |
| nftables                              | `infra/systemd/host/nftables.conf`                                                   | —             | Masquerade `10.8.0.0/16`; drop outbound TCP/25                          |
| journald                              | `infra/systemd/host/journald.conf` (`Storage=volatile`)                              | —             | Nothing survives reboot                                                 |
| Caddy (optional, for a TLS agent URL) | out of band                                                                          | 443 → 3001    | In production the `agentUrl` **must** be `https:` (section 6.3)         |

---

## 4. Where each kind of data lives (read this before adding a node)

This is the single most common misconception, so it gets its own section.

| Data                                           | Store                                        | Who can reach it   | Lifetime                               |
| ---------------------------------------------- | -------------------------------------------- | ------------------ | -------------------------------------- |
| Accounts (email, plan, expiry)                 | **Cloud Firestore** `accounts/{id}`          | Control plane only | Until account deletion                 |
| Passwords                                      | Firebase Auth (or Argon2id in a dev process) | Control plane only | Until account deletion                 |
| Sessions, token grants, ad nonces, rate limits | **Redis**                                    | Control plane only | 120s – 30 days, all TTL'd              |
| **The node registry** (`node:{id}`)            | **Redis**                                    | Control plane only | **90 seconds**, refreshed by heartbeat |
| Active WireGuard peers                         | Node process memory                          | The node itself    | Until idle / token expiry / reboot     |

**Nodes are not stored in Firestore, and you never insert a node document by hand.**
Firestore is for accounts. The list of live nodes is a set of short-lived Redis keys that
the nodes themselves keep alive. This is deliberate: a node that dies, is seized, or is
rebooted simply stops heartbeating, and 90 seconds later it is gone from the list with no
cleanup step.

If you were expecting to "add the new node to Firestore", the next section is the part
you actually need.

---

## 5. Deploy the control plane server

### 5.1 Prerequisites (once, external)

These are accounts you create outside this repository. Production boot refuses to start
without them.

- A **Firebase project** on firebase.google.com with Authentication (email/password),
  Cloud Firestore, App Check, and Remote Config enabled. (Optional Remote Config key
  `free_monthly_quota_bytes` overrides the default `5368709120` 5 GiB monthly free cap.)
- A **RevenueCat** project linked to Google Play Console with entitlement `shuriko_pro`
  and default Offering containing `yearly` (`$rc_annual`) and `monthly` (`$rc_monthly`)
  packages, a published Paywall template, and Customer Center enabled. Configure the
  RevenueCat Webhook URL to `https://api.example.com/v1/billing/revenuecat/webhook` with
  a strong `Authorization` header matching `REVENUECAT_WEBHOOK_AUTH`, and set
  `REVENUECAT_SECRET_KEY` for immediate post-purchase `POST /v1/billing/revenuecat/sync`
  verification. Supply the Android public API key via `REVENUECAT_API_KEY` in AI Studio
  Secrets or `clients/.env`.
- A **Play Console** app with subscriptions `vpn-monthly` and `vpn-yearly` (connected to
  RevenueCat). Legacy direct Play RTDN (`POST /v1/billing/play/rtdn`) remains available
  if needed.
- An **App Store Connect** API key (Issuer ID, Key ID, and the `.p8`) when iOS sells
  the subscription. The product id defaults to `vpn_monthly`. Point App Store Server
  Notifications V2 at `POST /v1/billing/app-store/notifications`.
- **Stripe** monthly and discounted yearly Price IDs (`STRIPE_PRICE_ID_MONTHLY` and
  `STRIPE_PRICE_ID_YEARLY`) when desktop, web, or fallback Android billing sells the
  subscription. Live localized pricing and yearly savings are fetched dynamically via
  `GET /v1/billing/plans` with zero hardcoded fallbacks.
- **AdMob (Dormant / Optional)**: Rewarded ads are disabled by default (`ADS_ENABLED=false`,
  `ADS_MODE=disabled`). You do **not** need an AdMob app or SSV callback to boot in
  production. When you later reach scale and choose to re-enable rewarded ads, set
  `ADS_ENABLED=true`, `ADS_MODE=live`, and point the AdMob SSV callback at
  `https://api.example.com/v1/ads/ssv`.
- A **signing key** that is not the test fixture. Generate one:

```sh
cd packages/token && bun scripts/generate-signing-key.ts
```

`packages/token/testdata/signing-key.pem` is a **test** key. Never deploy it.

### 5.2 Environment

Copy `backend/api/.env.example` (or `infra/systemd/api/.env.example` / `infra/docker/.env.example`) and fill it in. The API refuses to boot
until every value is real (`backend/api/src/config.ts`). Accounts, Authentication, App Check,
and Remote Config are reached through the `firebase-admin` SDK, which the API initializes
from `GOOGLE_SERVICE_ACCOUNT`; `FIREBASE_PROJECT_ID` and `FIREBASE_API_KEY` are the
`projectId` and `apiKey` from the Firebase web config (the other web-config fields are for
the client app and are unused here). `FIRESTORE_PROJECT_ID` is still accepted as an alias
for `FIREBASE_PROJECT_ID`.

```sh
APP_ENV=production
PORT=3000
TOKEN_SIGNING_KEY_PEM="-----BEGIN RSA PRIVATE KEY-----..."   # private key
REVENUECAT_BILLING_MODE=live
REVENUECAT_WEBHOOK_AUTH=<strong-random-webhook-secret>
REVENUECAT_SECRET_KEY=sk_...
REVENUECAT_ENTITLEMENT_ID=shuriko_pro
STRIPE_BILLING_MODE=live
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_ID_MONTHLY=price_...
STRIPE_PRICE_ID_YEARLY=price_...
FREE_MONTHLY_QUOTA_BYTES=5368709120                           # 5 GiB/month hard cap
ADS_ENABLED=false                                             # ad-free default
ADS_MODE=disabled
GOOGLE_SERVICE_ACCOUNT=/etc/vpn/service-account.json          # service-account key, not the web config
APP_CHECK_PROJECT_NUMBER=123456789
REDIS_URL=redis://127.0.0.1:6379
FIREBASE_PROJECT_ID=your-project-id                           # projectId from the web config
FIREBASE_API_KEY=your-web-api-key
NODE_SECRET=<at-least-32-random-characters>                   # shared with every node
IP_HASH_SALT=<random>
```

`NODE_SECRET` is the shared secret between the control plane and every node. It must be
at least 32 characters and must not be `dev-node-secret`, or production boot fails.
Generate it once and copy it to every node:

```sh
openssl rand -hex 32
```

### 5.3 Run it

With systemd (recommended), from a checkout at `/opt/vpn`:

```ini
# /etc/systemd/system/vpn-api.service
[Unit]
Description=VPN control plane
After=network-online.target redis.service
Wants=network-online.target

[Service]
WorkingDirectory=/opt/vpn
EnvironmentFile=/etc/vpn/api.env
ExecStart=/usr/local/bin/bun run backend/api/src/index.ts
Restart=always
RestartSec=2
User=vpn
# No access logs to a file; logs go to volatile journald.

[Install]
WantedBy=multi-user.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now vpn-api
```

Or with Compose for a quick stand-up (local stack, not the RAM-only node shape):

```sh
docker compose -f infra/docker/docker-compose.yml up --build
```

### 5.4 Verify

```sh
curl -s http://127.0.0.1:3000/healthz     # {"ok":true}
curl -s http://127.0.0.1:3000/metrics      # Prometheus text
curl -s https://api.example.com/healthz    # through Caddy
```

---

## Optional: error reports and page speed to Instatus

Everything here is off until you set a value. Never commit the values.

| Part | Setting | When it is read |
| ---- | ------- | --------------- |
| API | `INSTATUS_API_KEY`, `INSTATUS_SITE_ID` in `/etc/shuriko/api.env` | At start |
| VPN node | `INSTATUS_DSN` in `/etc/shuriko-node/node.env` | At start |
| Website errors | `INSTATUS_DSN` (Docker: `--build-arg`) | When the site is built |
| Website visits and speed | `INSTATUS_BROWSER_KEY` (`ib_...`) on the website server | At start |
| Desktop | `INSTATUS_DSN` in the packaging environment | When the app is packaged |
| iOS | `InstatusDSN` in the app's Info.plist | In the app |

`INSTATUS_RELEASE` is optional for the API, node, and website. Keep the API key on the API
server only: a node refuses to start with it. The DSN can only add errors, and it is readable in
the website and the apps. The browser key can only add page views and errors, and it is readable in
the website.

## 6. Deploy a VPN node server

### 6.1 Host preparation

Follow `docs/node-boot.md` for the RAM-only image. In short, on the host:

- WireGuard interface `wg0` at `10.8.0.1/16`.
- Unbound on `10.8.0.1` from `infra/systemd/host/unbound.conf`.
- nftables rules from `infra/systemd/host/nftables.conf`.
- journald `Storage=volatile` from `infra/systemd/host/journald.conf`.
- SSH by key only. No persistent OS disk.

> **Caveat that the code does not hide:** on startup the agent generates a fresh
> WireGuard key pair and reports its **public** key in every heartbeat
> (`backend/node-agent/src/infra/wireguard.ts`, `generateWireGuardKeyPair`). The `wg` CLI
> driver only adds/removes peers; it does not set the interface's own private key. The
> host is what brings up `wg0`. Make sure the interface key the host installs is the one
> the app will be told about, and re-check this whenever the agent restarts, because the
> reported key is regenerated per process. (Peers are in memory too, so a node restart
> also drops all live tunnels.)

### 6.2 Node environment

Give the node **only** the token public key and the shared node secret. The agent exits
immediately if `FIRESTORE`, `FIREBASE`, `REDIS_URL`, `TOKEN_SIGNING_KEY_PEM`,
`GOOGLE_SERVICE_ACCOUNT`, `GOOGLE_APPLICATION_CREDENTIALS`, or `INSTATUS_API_KEY` appear
anywhere in its environment (`backend/node-agent/src/shared/env.ts`).

```sh
# /etc/vpn/node.env
TOKEN_PUBLIC_KEY_PEM="-----BEGIN PUBLIC KEY-----..."   # from the API's signer, public only
API_BASE_URL=https://api.example.com                   # where heartbeats go
NODE_SECRET=<the same 32+ char secret as the API>

NODE_ID=fra-1                # [a-z0-9-]{1,64}; this is the Redis key suffix
NODE_REGION=North America    # 1-32 letters, digits, spaces, or hyphens
NODE_COUNTRY=DE              # exactly two uppercase letters
NODE_HOSTNAME=…              # the address clients use for the WireGuard UDP tunnel
NODE_PORT=51820              # WireGuard UDP port
NODE_AGENT_URL=https://fra-1.nodes.example.com   # must be https in production
NODE_FREE_TIER=true          # false makes it paid-only
FREE_PEER_MAX_BYTES=5368709120  # 5 GiB hard-cap eviction for free peers (paid peers uncapped)

WG_DRIVER=cli
WG_INTERFACE=wg0
PORT=3001
```

Field-by-field where the code enforces a format (`backend/api/src/modules/servers/servers.schema.ts`):

| Variable         | Rule                                                                   |
| ---------------- | ---------------------------------------------------------------------- |
| `NODE_ID`        | `^[a-z0-9-]{1,64}$`. Must be unique per node.                          |
| `NODE_REGION`    | 1–32 letters, digits, spaces, or hyphens. Example: `North America`, `europe`, `us-central`. |
| `NODE_COUNTRY`   | `^[A-Z]{2}$`                                                           |
| `NODE_HOSTNAME`  | 1–255 chars. Must be an address a **client** can reach over UDP.       |
| `NODE_PORT`      | 1–65535 (WireGuard UDP)                                                |
| `NODE_AGENT_URL` | 8–200 chars, valid URL, no userinfo. **Production requires `https:`.** |

### 6.3 Run it

```ini
# /etc/systemd/system/vpn-node.service
[Unit]
Description=VPN node agent
After=network-online.target wg-quick@wg0.service unbound.service
Wants=network-online.target
Requires=wg-quick@wg0.service unbound.service

[Service]
WorkingDirectory=/opt/vpn
EnvironmentFile=/etc/vpn/node.env
ExecStart=/usr/local/bin/bun run backend/node-agent/src/index.ts
Restart=always
RestartSec=2
User=root               # needs to run `wg set` and manage peers
AmbientCapabilities=CAP_NET_ADMIN
[Install]
WantedBy=multi-user.target
```

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now vpn-node
```

For a real interface with the tunnel, the driver must be `cli` and `wg0` must already
exist. The in-memory driver (`WG_DRIVER=memory`) runs the token and directory logic but
carries no traffic; use it only to exercise the API handshake.

### 6.4 Verify

```sh
curl -s http://127.0.0.1:3001/healthz     # {"ok":true}
curl -s http://127.0.0.1:3001/metrics      # wireguard_peers{node_id="fra-1",region="fra"} N
sudo journalctl -u vpn-node -n 20          # request/heartbeat lines only, no endpoints
sudo wg show                               # empty until a user connects
```

---

## 7. How a new node becomes "available" (the registration flow)

You do not add anything to Firestore. The node registers itself.

```mermaid
sequenceDiagram
  autonumber
  participant Agent as node-agent
  participant API as api
  participant KV as Redis node registry
  participant App as Android app

  Agent->>API: POST /v1/internal/nodes/heartbeat<br/>Authorization: Bearer NODE_SECRET<br/>{nodeId, region, country, hostname, port,<br/> publicKey, load, activePeers, freeTier, agentUrl}
  API->>API: safeEqual(secret, config.nodeSecret)?
  API->>API: validate schema + agentOrigin(https)
  API->>KV: SET node:{id} = {...} EX 90
  API-->>Agent: {"ok":true}

  Note over Agent,KV: repeats every 30 seconds; TTL is 90s

  App->>API: GET /v1/servers (Bearer session)
  API->>KV: KEYS node:*
  KV-->>API: live nodes
  API->>API: free → only freeTier; paid → all<br/>sort by load, then id
  API-->>App: { servers: [...] }
  App->>Agent: POST /v1/session + token + wgPublicKey
  Agent-->>App: address, dns, serverPublicKey, endpoint, expiresAt
```

What the API does with each heartbeat (`backend/api/src/modules/servers/servers.controller.ts`):

1. Reads `Authorization: Bearer <NODE_SECRET>` and compares it to `config.nodeSecret`
   with a constant-time compare. Wrong secret → `401 unauthorized`.
2. Validates the body against `heartbeatSchema`. A bad `nodeId`, `region`, `country`,
   port, or key format → `400 invalid_request`.
3. Runs the `agentUrl` through `agentOrigin`, which rejects URLs with userinfo and, in
   production, rejects anything that is not `https:`. Bad URL → `400 invalid_request`.
4. Writes `node:{nodeId}` into the KV store with a **90-second TTL** (`NODE_TTL`).

A node is **available for use** when all of these hold:

- Its heartbeat is accepted (secret matches, schema valid, `agentUrl` is `https:`).
- It has heartbeated within the last 90 seconds.
- If the account is free, the node has `freeTier: true`.

Everything else — the node appearing in `GET /v1/servers`, being sorted by load, being
served to the app — follows from those keys being present. Nothing else to configure.

`load` is derived from `/proc/loadavg` (0–100, first field × 100). `activePeers` is the
current in-memory peer count. When `NODE_FREE_TIER=false`, free accounts never see the
node.

### 7.1 Why nothing is in Firestore

The node directory is intentionally ephemeral. A row in Firestore would be a durable
record of "server X existed at time Y", which the privacy model avoids. A 90-second
Redis key means a node's presence disappears on its own if it stops reporting, with no
operator step and no historical trace.

---

## 8. Adding a second (or Nth) node — checklist

1. Provision the host and apply `docs/node-boot.md` (RAM-only, `wg0`, Unbound, nftables,
   volatile journald).
2. Copy `TOKEN_PUBLIC_KEY_PEM` and `NODE_SECRET` from the control plane. Never copy the
   private key, Redis URL, or Firebase credentials.
3. Write `/etc/vpn/node.env` with a **unique** `NODE_ID`, correct `NODE_REGION` and
   `NODE_COUNTRY`, the client-reachable `NODE_HOSTNAME`, and an `https` `NODE_AGENT_URL`.
4. Put a TLS terminator in front of `:3001` so `NODE_AGENT_URL` is `https:`. The app
   calls `agentUrl + "/v1/session"` directly.
5. Enable and start the service:

```sh
sudo systemctl enable --now vpn-node
```

6. Confirm the heartbeat landed. On the control plane:

```sh
redis-cli --scan --pattern 'node:*'
redis-cli TTL node:fra-1        # should be > 0 and never 0 for long
redis-cli GET node:fra-1        # the JSON record
```

7. Confirm the app sees it. Two ways:

```sh
# a) through the API, with a real session bearer
curl -s https://api.example.com/v1/servers -H "authorization: Bearer $SESSION"

# b) quick loop on the node's own metrics
curl -s http://127.0.0.1:3001/metrics
```

The node now appears in `GET /v1/servers`. Free accounts see it only if
`NODE_FREE_TIER=true`. Paid accounts see every live node, sorted by load.

8. Test the round trip: get a token, blind-sign, and open a session against
   `NODE_AGENT_URL + "/v1/session"` (see `backend/node-agent/README.md` for the request
   shape).

### Retiring or draining a node

There is no delete API and no document to remove. Stop the service and wait 90 seconds:

```sh
sudo systemctl stop vpn-node
# 90s later the node:fra-1 key expires and the node leaves every server list
```

To drain without cutting current users, set `NODE_FREE_TIER=false` first (or point new
traffic away), let existing peers age out (peers are dropped after `PEER_IDLE_MS`,
default 180000 ms, or when the token expires), then stop the service.

---

## 9. Scaling notes

- **Many nodes, one control plane.** Add nodes with unique `NODE_ID`s. The API needs no
  change; it lists whatever is heartbeating. The app sorts by `load` ascending, then id,
  so lightly loaded nodes are offered first.
- **Many control planes.** The API is stateless except for Redis and Firestore. Run
  several `backend/api` processes behind one Caddy (or a load balancer). They must share
  one Redis, because that is where sessions, grants, nonces, and the node registry live.
- **Regions.** Set `NODE_REGION`/`NODE_COUNTRY` per host. Group free-tier capacity with
  `NODE_FREE_TIER=true`; keep premium capacity `false`.
- **Monitoring.** Point Prometheus at each node's `/metrics` and the API's `/metrics`.
  Labels are only node id, region, route, and status class — never an account, email,
  IP, or token (`docs/DATA_INVENTORY.md`).
- **Logs.** Ship container stdout/stderr to Loki with Alloy (`infra/docker/monitoring/alloy/config.alloy`)
  and read them from Grafana. The same rule applies: log lines are whatever the process
  already prints, which the code keeps free of accounts, emails, IPs, and tokens.
- **AWS Budgets & Billing Alerts ($200 Credit Runway).** With a $200 AWS credit balance and
  two `$12/month` Lightsail/EC2 VPN nodes (~16 node-months, ~8 months of runway), configure
  **AWS Budgets** before inviting external testers so credits never run out silently:
  1. Open **AWS Billing and Cost Management → Budgets → Create budget** (Monthly cost budget,
     e.g., `$30/month`, plus a one-time total credit-burn budget of `$200`).
  2. Add email / SNS alert thresholds at **50% ($100)**, **75% ($150)**, and **90% ($180)**
     of total credits, plus a **forecasted spend > $35/month** alert to catch unexpected egress
     spikes early.
  3. Monitor aggregate free-tier byte consumption during the 14-day closed test before
     adjusting `FREE_MONTHLY_QUOTA_BYTES` or finalizing Play Console / Stripe subscription
     pricing.

---

## 10. Troubleshooting

| Symptom                                     | Likely cause                                                                                 | Check                                                                                                                              |
| ------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Node never appears in `/v1/servers`         | `API_BASE_URL` or `NODE_SECRET` unset on the node                                            | The agent heartbeats only when both are set (`backend/node-agent/src/index.ts`)                                                    |
| Heartbeat returns `401`                     | `NODE_SECRET` differs from the API's                                                         | Compare the two env files; watch for trailing whitespace                                                                           |
| Heartbeat returns `400`                     | Bad `NODE_ID`/`NODE_REGION`/`NODE_COUNTRY`/key format, or non-https `agentUrl` in production | `backend/api/src/modules/servers/servers.schema.ts`, `agentOrigin`                                                                 |
| Node appears, then vanishes                 | Heartbeats are failing or slower than the 90s TTL                                            | `journalctl -u vpn-node                                                                                                            | grep heartbeat` |
| Node appears but free accounts don't see it | `NODE_FREE_TIER=false`                                                                       | Set it to `true` for free capacity                                                                                                 |
| App can't open a session                    | `agentUrl` not reachable / not TLS; or `NODE_HOSTNAME` not a client-reachable UDP address    | `curl -s $NODE_AGENT_URL/healthz`                                                                                                  |
| Peer disappears after ~3 min idle           | `PEER_IDLE_MS` sweep (default 180000)                                                        | Expected; the client reconnects                                                                                                    |
| Agent exits immediately                     | A denied env var is present                                                                  | Remove `FIRESTORE*`, `FIREBASE*`, `REDIS_URL`, `TOKEN_SIGNING_KEY_PEM`, `GOOGLE_SERVICE_ACCOUNT`, `GOOGLE_APPLICATION_CREDENTIALS` |
| API won't boot in production                | Missing/placeholder production env                                                           | `backend/api/src/config.ts` lists every required value                                                                             |

---

## 11. Privacy guardrails to keep while deploying

These are not optional; they are the product.

- No access logs on Caddy, no JSON-file Docker logging to disk, no Unbound query logs,
  no nftables `log` rules, no `wg`: the node writes nothing about a user.
- The control plane holds accounts; nodes hold peers. Never put `FIRESTORE_*`,
  `FIREBASE_*`, or `REDIS_URL` on a node.
- Monitoring stores counts, never identifiers.
- Cite "no activity logs", never "anonymous" or "untraceable".

See `docs/DATA_INVENTORY.md`, `docs/PRIVACY_POLICY.md`, and `docs/node-boot.md`.

---

## 12. Quick command reference

| Goal                            | Command (repo root)                                                         |
| ------------------------------- | --------------------------------------------------------------------------- |
| Install workspaces              | `bun install`                                                               |
| Run the API locally             | `bun run dev:api`                                                           |
| Run a node locally              | `bun run dev:node`                                                          |
| Full tests                      | `bun test`                                                                  |
| Generate a signing key          | `cd packages/token && bun scripts/generate-signing-key.ts`                  |
| Local stack (Compose)           | `docker compose -f infra/docker/docker-compose.yml up --build`              |
| Local stack + real WireGuard    | `docker compose -f infra/docker/docker-compose.yml --profile wg up --build` |
| New `NODE_SECRET`               | `openssl rand -hex 32`                                                      |
| List live nodes (control plane) | `redis-cli --scan --pattern 'node:*'`                                       |
| Inspect a node record           | `redis-cli GET node:<id>`                                                   |
| Node TTL remaining              | `redis-cli TTL node:<id>`                                                   |
