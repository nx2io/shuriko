# Node agent

The process on each VPN edge. It checks a blind token, remembers the WireGuard peer in memory, and tells the API it is alive. It listens on port **3001** by default. It has no Firestore client and no Redis client. If the environment contains `FIRESTORE`, `REDIS_URL`, `TOKEN_SIGNING_KEY_PEM`, or `GOOGLE_APPLICATION_CREDENTIALS`, the process exits.

`NODE_BIND_HOST` sets the bind address (default `0.0.0.0`). In production, set
`NODE_BIND_HOST=127.0.0.1` and `PORT=3002` so Caddy owns public port `3001` and
terminates TLS in front of the agent. See `infra/systemd/node/README.md` or
`infra/docker/README.md`.

Run commands from the repository root unless a block says otherwise.

## Requirements

- Bun 1.4 or newer
- The API's **public** key (`TOKEN_PUBLIC_KEY_PEM`)
- For a real tunnel: Linux, `/dev/net/tun`, `NET_ADMIN`, and the `wg` command

## Run it next to a local API

Start the API first (`backend/api/README.md`) and wait until it prints a public key.

```sh
export TOKEN_PUBLIC_KEY_PEM="$(cat .data/dev-public-key.pem)"
export API_BASE_URL=http://127.0.0.1:3000
export NODE_SECRET=dev-node-secret
bun run dev:node
```

`NODE_SECRET` must match the API. The agent heartbeats every 30 seconds. Until `API_BASE_URL` and `NODE_SECRET` are both set, it still serves sessions, but the API server list stays empty.

The memory driver (`WG_DRIVER` unset or `memory`) does not create a WireGuard interface. Use it to exercise tokens and the server list. A phone or emulator cannot send traffic through it.

## What the phone calls

`POST /v1/session` with JSON:

| Field         | Meaning                                                                    |
| ------------- | -------------------------------------------------------------------------- |
| `message`     | Base64 of the prepared token message                                       |
| `signature`   | Base64 of the unblinded signature                                          |
| `info`        | Base64 of the token metadata the API signed                                |
| `wgPublicKey` | WireGuard public key, 44 characters, standard base64 with one trailing `=` |

A valid new peer returns `200`:

```json
{
  "address": "10.8.0.2/32",
  "dns": "10.8.0.1",
  "serverPublicKey": "<agent key>",
  "endpoint": "127.0.0.1:51820",
  "allowedIps": ["0.0.0.0/0", "::/0"],
  "persistentKeepalive": 25,
  "expiresAt": 1760000000
}
```

Addresses come from `10.8.0.0/16`. `10.8.0.1` is reserved for DNS. The same token and the same WireGuard key can reconnect. A second key for that token is `409` `token_in_use`. Other errors: `401` `invalid_token`, `403` `token_expired`, `503` `pool_exhausted`.

The peer table is process memory. A restart drops it. Every 30 seconds the agent removes a peer whose token has expired, whose handshake is older than `PEER_IDLE_MS` (default 180000), or (for free tier) whose transfer exceeds the hard byte cap. When a peer is evicted before `expiresAt`, the agent retains an in-memory tombstone for `SHA-256(prepared)` until `expiresAt` so the evicted token cannot be redeemed again on that node. The user's endpoint from `wg show` is not stored.

## Token single-use scope and cross-node double-spend protection

Single-use enforcement is **per node and in memory only**:

- Each node tracks active `tokenHash` bindings and spent-token tombstones in process RAM until `expiresAt`.
- A token cannot be reused on the same node with a different WireGuard key or after idle/byte-cap eviction, and tombstones are pruned automatically once `expiresAt` passes.
- A node restart clears RAM, and nodes do not share spent-token state with each other or with the control plane. As a result, a single valid blind token can still be redeemed on **different** VPN nodes concurrently until it expires.

If stronger cross-node single-use enforcement is required, consider these options and their trade-offs:

1. **Node-bound metadata (`info.nid` or region-bound metadata):** Include the target node ID in the signed public metadata (`info`) so a token is cryptographically valid on only one node. _Pros:_ zero cross-node state, preserves node isolation and low latency. _Cons:_ the control plane learns which node the client selected (shrinking the anonymity set to that node) and switching nodes requires a new token.
2. **Edge-only spent-nullifier store (dedicated Redis / etcd / Raft cluster shared only by nodes):** Nodes atomically check-and-insert `SHA-256(prepared)` with TTL `expiresAt - now` into an edge-only store that the control plane cannot access. _Pros:_ strict cross-node single-use without revealing node choice to the API. _Cons:_ adds cross-region network latency on `/v1/session`, a shared availability dependency, and requires strict isolation from the control-plane Redis.
3. **Asynchronous edge gossip (epoch-scoped Bloom/Cuckoo filters or CRDT set):** Nodes periodically broadcast spent `tokenHash` digests to peer nodes. _Pros:_ local-only verification path with no synchronous cross-region dependency. _Cons:_ leaves a brief propagation window for simultaneous multi-node replay, and Bloom filters introduce a small tunable false-positive rate.
4. **Short token lifetimes (operational mitigation):** Keeping token expiry windows short limits the duration of any cross-node reuse without introducing shared state, though it must be balanced against the coarse UTC expiry slot size used to protect unlinkability.

`GET /healthz` returns `{ "ok": true }`. `GET /metrics` is a Prometheus gauge, `wireguard_peers`, labeled with `node_id` and `region`.

## Reachable from the Android emulator or a phone

The API stores `agentUrl` and returns it in `GET /v1/servers`. The app then calls `agentUrl + "/v1/session"`. It also uses `endpoint` (`NODE_HOSTNAME`:`NODE_PORT`) as the WireGuard UDP address.

`127.0.0.1` inside the emulator is the emulator, not your computer. For the Android emulator:

```sh
export TOKEN_PUBLIC_KEY_PEM="$(cat .data/dev-public-key.pem)"
export API_BASE_URL=http://127.0.0.1:3000
export NODE_SECRET=dev-node-secret
export NODE_AGENT_URL=http://10.0.2.2:3001
export NODE_HOSTNAME=10.0.2.2
export NODE_PORT=51820
export PORT=3001
bun run dev:node
```

For a phone on the same Wi-Fi, use the computer's LAN address in `xx` and `NODE_HOSTNAME` (for example `192.168.1.20`). Open TCP 3001 and UDP 51820 on the host firewall for that interface.

`NODE_COUNTRY` must be two uppercase letters and defaults to `ZZ`. `NODE_FREE_TIER` defaults to true. Set `NODE_FREE_TIER=false` for a paid-only node. `NODE_ID` defaults to `local-1`. `NODE_REGION` defaults to `local`.

## Real WireGuard

```sh
export WG_DRIVER=cli
export WG_INTERFACE=wg0
```

The host must already have `wg0` at `10.8.0.1/16`, Unbound on `10.8.0.1`, and the nftables rules in `infra/systemd/host/nftables.conf` (or provisioned via `infra/systemd/node/node.sh`). The checklist is `docs/node-boot.md`. This package does not configure the interface.

Compose can start that shape with the `wg` profile. See `infra/README.md`.

## Environment that must stay off this process

Do not set `TOKEN_SIGNING_KEY_PEM`, `REDIS_URL`, `FIREBASE_PROJECT_ID`, `FIRESTORE_PROJECT_ID`, `FIRESTORE_EMULATOR_HOST`, `FIREBASE_API_KEY`, `GOOGLE_SERVICE_ACCOUNT`, or `GOOGLE_APPLICATION_CREDENTIALS` in the node environment. Give the node only `TOKEN_PUBLIC_KEY_PEM`.

## Tests

From the repository root:

```sh
bun test backend/node-agent
```

## Image

`infra/docker/dockerfiles/node.Dockerfile` runs `infra/docker/dockerfiles/node-entrypoint.sh`. If `TOKEN_PUBLIC_KEY_PEM` is empty, the script waits up to 180 seconds for `/keys/dev-public-key.pem`, which the API writes on first development boot.
