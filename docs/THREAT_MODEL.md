# Threat Model — Shuriko VPN

This document describes what the current Shuriko VPN codebase protects against, what it does **not** protect against, and the operational assumptions required for its privacy properties to hold.

> **Important status notice:** Publishing source code does **not** prove that any hosted server runs this exact code, nor does it guarantee how a live deployment is configured. In addition, **no independent third-party security review has been performed** on this codebase.

---

## 1. Architecture Overview

Shuriko VPN splits responsibilities across two services:

- **Control plane (`backend/api`):** Manages user accounts (email/password, Google Sign-In, or Guest sessions), billing entitlements, monthly free-tier quota & Option 3A token-budget ledgers, partially blind RSA signing (`RSAPBSSA-SHA384-PSS-Randomized`, RFC 9474), multi-protocol node discovery, and an atomic central single-use token nullifier check (`POST /v1/internal/tokens/redeem`).
- **Exit node agent (`backend/node-agent`):** Holds only the RSA **public** key (`TOKEN_PUBLIC_KEY_PEM`), has **no** database, Redis, or cloud credentials, verifies unblinded tokens, calls the control plane's central redeem-once endpoint with only `(tokenHash, exp)`, manages temporary WireGuard peers / VLESS UUIDs / Hysteria 2 session credentials in volatile RAM, and runs a local Unbound DNS resolver (`logfile: ""`, `use-syslog: no`).

---

## 2. What Blind Signatures Protect

When the control plane and exit nodes are operated honestly and separately:

- **Cryptographic unlinkability of token contents:** During `POST /v1/tokens/sign`, the API signs one or a batch of blinded messages together with public metadata:
  - `v: 2` (current): `{"exp": <quantized_utc_slot>, "kid": "<kid>", "tier": "free_16m"|"free_256m"|"paid", "v": 2}` — deliberately **omits** node ID (`nid`), protocol, and user identifiers.
  - `v: 1` (legacy WireGuard rollout compatibility): `{"exp": <quantized_utc_slot>, "kid": "<kid>", "tier": "free"|"paid", "v": 1}` — sunset at `LEGACY_V1_SUNSET_AT`.
  The API never sees the client's random secret, the prepared message, or the unblinded signature presented later to the exit node.
- **Coarse expiry quantization:** `info.exp` is quantized to fixed UTC slots (default `TOKEN_EXP_SLOT_SECONDS = 21600`, 6 hours) so tokens minted within the same slot share byte-for-byte identical `info` bytes rather than carrying per-user millisecond timestamps.
- **Credential isolation on exit nodes:** `backend/node-agent` refuses to boot if control-plane credentials (`REDIS_URL`, `FIRESTORE`, `FIREBASE`, `TOKEN_SIGNING_KEY_PEM`, `GOOGLE_SERVICE_ACCOUNT`) are present in its environment, and stores active WireGuard peers, VLESS UUIDs, and Hysteria 2 session credentials in process RAM only.
- **Cross-node, cross-protocol replay protection (`v: 2`):** Before admitting a session, the exit node sends only `(tokenHash = SHA-256(prepared), exp, redemptionId)` to `POST /v1/internal/tokens/redeem`. The control plane runs an atomic Lua script against memory-only `noeviction` Redis:
  - First admission stores `spent:<tokenHash> = "<redemptionId>:<now+15s>"` with `EX <remaining>` (auto-expires at `exp`).
  - If the node drops the HTTP 200 response and retries within 15 seconds with the exact same random 128-bit `redemptionId`, the retry succeeds idempotently without burning the user's token; any other node/attempt (different `redemptionId`) or any retry after 15 seconds receives `409 token_already_spent`.
  - Fails closed (`503`) if Redis is unreachable.
  - **Redis durability & isolation notes:** Redis is memory-only (`save ""`, `appendonly no`, set by `infra/systemd/redis/setup.sh`), so no session, grant, rate-limit, or spent-token record is written to disk. A Redis restart clears them all: users sign in again, and central single-use tracking starts over for tokens that have not yet reached `exp`. Exit nodes keep their own in-memory spent-token records. By default `spent:*` shares `REDIS_URL` with sessions/grants/rate-limits/heartbeats; `REDEEM_REDIS_URL` can point it at a separate Redis instance.

---

## 3. What Blind Signatures Do NOT Protect Against

Blind signatures solve only one narrow problem (hiding the token value from the signer). The following correlation and privacy risks remain in the current design:

1. **Timing and IP correlation between signing (`/v1/tokens/sign`) and redemption (`/v1/internal/tokens/redeem` / `/v1/session`):**
   - If a client mints a token on `/v1/tokens/sign` and immediately redeems it on an exit node, the control plane sees `/v1/tokens/sign` (with account + client IP) followed within ~100–500 ms by `/v1/internal/tokens/redeem` (with no client IP, only `tokenHash` + `exp`), while an upstream network observer seeing both endpoints could also match client IP and timestamp.
   - **Mitigations implemented & planned:**
     - **Batch spare pre-minting (`count: 1..6`):** Clients mint spare tokens in batches during app launch or background refresh and keep them in an encrypted spare pool, decoupling signing time from session-redemption time by minutes to hours.
     - **In-tunnel replenishment:** While connected, clients replenish spare tokens *through the active VPN tunnel* so the control plane sees the shared exit-node IP rather than the user's real ISP IP.
     - **Coarse 6h UTC expiry slots (`TOKEN_EXP_SLOT_SECONDS = 21600`):** Prevents correlating by exact millisecond `exp`.
     - **Application log suppression:** `backend/api` suppresses normal-path stdout logs on both `/v1/tokens/sign` and `/v1/internal/tokens/redeem`, and `backend/node-agent` suppresses per-session stdout logs (plus Xray `access: "none"` / `error: ""` and Hysteria no-access-log).
     - **Future option:** Wrapping `/v1/tokens/grant` and `/v1/tokens/sign` in Oblivious HTTP (OHTTP) would further hide client IP from the control plane on cold starts.
2. **Short session resume privacy tradeoff (`30m` idle / `6h` max TTL):**
   - To make the Option 3A free-tier budget (`16 MiB × 128 + 256 MiB × 20 = 7.00 GiB` worst-case ceiling for a 5 GiB advertised cap) deliver a full 5 GiB even on flaky mobile networks without burning a new token on every brief sleep/handoff, exit nodes keep an admitted ephemeral session credential (`wgPublicKey`, `vlessUuid`, or Hysteria 2 ephemeral secret) alive for up to 30 minutes of idleness (capped at 6 hours total for free / 24 hours for paid).
   - **Cost:** During that window, if a device roams across networks (e.g., Home Wi-Fi → 5G), the exit node can observe the same ephemeral credential arriving from multiple client IPs, and recently idle sessions remain in exit-node RAM for up to 30 minutes instead of 3 minutes. Explicit user Disconnect wipes the ephemeral credential immediately, and no user account identity is ever linked.
3. **Colluding or co-hosted control plane and exit nodes:**
   If the control plane and an exit node share a host, network path, load balancer, or operator willing to correlate live traffic or memory state, blind signatures cannot prevent linking a user's account to their VPN session.
4. **Small cohorts per `(tier, kid, slot)`:**
   Because `info` is public metadata, the hiding set for a token is the set of users who mint a token with the same `(tier, kid, exp)` slot (`free_16m`, `free_256m`, or `paid`). During low-traffic periods or right after a key rotation (`kid` change), that cohort can be small. Every free user starts sessions on `free_16m` and upgrades to `free_256m` only on continuous transfers to maximize cohort size.
5. **Reverse-proxy, cloud-provider, and host logs outside the application:**
   Although `backend/api` suppresses per-request stdout logs on `/v1/tokens/sign` and `/v1/internal/tokens/redeem` and `backend/node-agent` suppresses per-request stdout logs on `/v1/session`, upstream infrastructure outside the application (Caddy access logs if enabled, cloud load balancers, ingress logs, ISP NetFlow/IPFIX, or host firewalls) may still record client IP addresses and request timestamps.
6. **Client-reported quota bytes and disconnect timing:**
   Free-tier clients periodically report aggregate `deltaBytes` to `POST /v1/quota/report` and flush trailing bytes on logout/disconnect. An operator observing quota-report timestamps and byte deltas on the control plane alongside exit-node peer byte counters could correlate a free-tier account with a specific session.
7. **Accounts with email, Google Sign-In, billing, and device quota keys:**
   - Registered accounts store email addresses, authentication credentials (Firebase Auth or Argon2id), `googleSub` (for Google Sign-In), plan status, `billingAccountToken`, and provider expiry timestamps in Cloud Firestore.
   - Guest accounts bind monthly free-tier byte quota (`device_quotas`) and monthly free-tier Option 3A token budgets (`tokbudget:<month>:dev:<guestDeviceKey>:<tier>`) to a server-salted HMAC-SHA256 `guestDeviceKey`.
   - Payment processors (Google Play, RevenueCat, Apple App Store, Stripe) know that a user purchased a subscription.
   - If the user explicitly enables the opt-in Android diagnostics toggle, Firebase Analytics and Crashlytics transmit onboarding/paywall events and crash stack traces to Google.
   - Where Instatus reporting is configured, the website and opted-in desktop and iOS apps send error reports straight to Instatus, which can see the sender's IP address and the time of the report. Where Real users is configured, the website's public pages also send page views with a random visit id straight to Instatus. Checkout, account deletion, and legal pages do not. The API sends 5-minute request totals; sign-in, token, quota, and session routes are never traced or logged there.
8. **End-to-end network traffic correlation:**
   A global or ISP-level passive observer watching encrypted packets entering an exit node and decrypted packets leaving it can still perform timing and packet-size correlation.

---

## 4. Legacy `v: 1` WireGuard Rollout Window

During rollout of multi-protocol `v: 2` tokens and central redemption:

- Legacy `v: 1` WireGuard clients remain supported until `LEGACY_V1_SUNSET_AT` is reached.
- Until `LEGACY_V1_SUNSET_AT`, existing `v: 1` exit nodes that have not been upgraded to call `/v1/internal/tokens/redeem` enforce spent tokens in local process RAM only, meaning **cross-node or post-restart replay of `v: 1` tokens remains possible until all nodes enforce central redemption and `LEGACY_V1_SUNSET_AT` expires**.
- Once `LEGACY_V1_SUNSET_AT` passes, both `POST /v1/tokens/grant`, `POST /v1/tokens/sign`, and `POST /v1/internal/tokens/redeem` reject `v: 1` tokens with `403 legacy_token_sunset`.

---

## 5. Verification & Trust Boundaries

- **Server code integrity is not cryptographically attested:** Even though this repository is open source, clients cannot verify that a remote control plane or exit node is running an unmodified build of this repository without reproducible builds plus hardware remote attestation (which are not implemented).
- **No independent assessment:** No third-party security firm or cryptographer has conducted an independent assessment of this codebase, its blind-signature implementations, or its deployment infrastructure.
