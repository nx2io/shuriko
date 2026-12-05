# Threat Model — Shuriko VPN

This document describes what the current Shuriko VPN codebase protects against, what it does **not** protect against, and the operational assumptions required for its privacy properties to hold.

> **Important status notice:** Publishing source code does **not** prove that any hosted server runs this exact code, nor does it guarantee how a live deployment is configured. In addition, **no independent third-party security review has been performed** on this codebase.

---

## 1. Architecture Overview

Shuriko VPN splits responsibilities across two services:

- **Control plane (`backend/api`):** Manages user accounts (email/password, Google Sign-In, or Guest sessions), billing entitlements, monthly free-tier quota ledgers, and partially blind RSA signing (`RSAPBSSA-SHA384-PSS-Randomized`, RFC 9474).
- **Exit node agent (`backend/node-agent`):** Holds only the RSA **public** key (`TOKEN_PUBLIC_KEY_PEM`), verifies unblinded tokens on `POST /v1/session`, manages WireGuard peers in volatile RAM, and runs a local Unbound DNS resolver (`logfile: ""`, `use-syslog: no`).

---

## 2. What Blind Signatures Protect

When the control plane and exit nodes are operated honestly and separately:

- **Cryptographic unlinkability of token contents:** During `POST /v1/tokens/sign`, the API signs a blinded message together with public metadata `info = {"exp": <quantized_utc_slot>, "kid": "<kid>", "tier": "free"|"paid", "v": 1}`. The API never sees the client's random secret, the prepared message, or the unblinded signature presented later to the exit node.
- **Coarse expiry quantization:** `info.exp` is quantized to fixed UTC slots (default `TOKEN_EXP_SLOT_SECONDS = 21600`, 6 hours) so tokens minted within the same slot share byte-for-byte identical `info` bytes rather than carrying per-user millisecond timestamps.
- **Credential isolation on exit nodes:** `backend/node-agent` refuses to boot if control-plane credentials (`REDIS_URL`, `FIRESTORE`, `FIREBASE`, `TOKEN_SIGNING_KEY_PEM`, `GOOGLE_SERVICE_ACCOUNT`) are present in its environment, and stores active WireGuard peers and spent-token tombstones in process RAM only.
- **Per-node replay protection:** Once a token is redeemed on a node, its `SHA-256(prepared)` digest is bound to one WireGuard public key and kept in an in-memory tombstone until `expiresAt` even if the peer is evicted for idleness or hitting the free-tier byte cap.

---

## 3. What Blind Signatures Do NOT Protect Against

Blind signatures solve only one narrow problem (hiding the token value from the signer). The following correlation and privacy risks remain in the current design:

1. **Same-IP timing correlation between signing and session setup:**
   If a client calls `POST /v1/tokens/sign` on the control plane and shortly afterward calls `POST /v1/session` on an exit node from the **same client IP address**, an observer who sees both endpoints (or a colluding operator) can link the account to the VPN session by matching source IP and timestamp.
2. **Colluding or co-hosted control plane and exit nodes:**
   If the control plane and an exit node share a host, network path, load balancer, or operator willing to correlate live traffic or memory state, blind signatures cannot prevent linking a user's account to their WireGuard session.
3. **Small cohorts per `(tier, kid, slot)`:**
   Because `info` is public metadata, the hiding set for a token is only the set of users who mint a token with the same `(tier, kid, exp)` slot. During low-traffic periods, right after a key rotation (`kid` change), or on a sparsely used tier, that cohort can be small enough to narrow down a user's identity.
4. **Reverse-proxy, cloud-provider, and host logs outside the application:**
   Although `backend/api` suppresses per-request stdout logs on `/v1/tokens/sign` and `backend/node-agent` suppresses per-request stdout logs on `/v1/session`, upstream infrastructure outside the application (Caddy access logs if enabled, cloud load balancers, Railway/GCP ingress logs, ISP NetFlow/IPFIX, or host firewalls) may still record client IP addresses and request timestamps.
5. **Client-reported quota bytes and disconnect timing:**
   Free-tier clients periodically report aggregate `deltaBytes` to `POST /v1/quota/report` and flush trailing bytes on logout/disconnect. An operator observing quota-report timestamps and byte deltas on the control plane alongside WireGuard peer byte counters and disconnect times on an exit node could correlate a free-tier account with a specific session.
6. **Accounts with email, Google Sign-In, billing, and device quota keys:**
   - Registered accounts store email addresses, authentication credentials (Firebase Auth or Argon2id), `googleSub` (for Google Sign-In), plan status, `billingAccountToken`, and provider expiry timestamps in Cloud Firestore.
   - Guest accounts bind monthly free-tier usage to a server-salted HMAC-SHA256 `guestDeviceKey` derived from the hashed Android ID (`device_quotas` collection).
   - Payment processors (Google Play, RevenueCat, Apple App Store, Stripe) know that a user purchased a subscription.
   - If the user explicitly enables the opt-in Android diagnostics toggle, Firebase Analytics and Crashlytics transmit onboarding/paywall events and crash stack traces to Google.
7. **End-to-end network traffic correlation:**
   A global or ISP-level passive observer watching encrypted packets entering a WireGuard exit node and decrypted packets leaving it can still perform timing and packet-size correlation.

---

## 4. Per-Node (In-Memory) Double-Spend Limitation

Spent-token enforcement in `backend/node-agent` is **per node and in memory only**:

- Each exit node tracks active `tokenHash` bindings and spent-token tombstones in process RAM until `expiresAt`.
- A token cannot be replayed on the **same** node with a different WireGuard key or after idle/byte-cap eviction.
- However, exit nodes do not share spent-token state with each other or with the control plane, and a node restart clears RAM. Consequently, a single valid blind token can be redeemed concurrently on **different** exit nodes (or on the same node after a restart) until `expiresAt`.
- Architectural options and privacy trade-offs for cross-node double-spend protection (node-bound metadata, edge-only nullifier stores, async edge gossip, or shorter TTLs) are documented in [backend/node-agent/README.md](../backend/node-agent/README.md).

---

## 5. Verification & Trust Boundaries

- **Server code integrity is not cryptographically attested:** Even though this repository is open source, clients cannot verify that a remote control plane or exit node is running an unmodified build of this repository without reproducible builds plus hardware remote attestation (which are not implemented).
- **No independent assessment:** No third-party security firm or cryptographer has conducted an independent assessment of this codebase, its blind-signature implementations, or its deployment infrastructure.
