# Client integration — the VPN connect workflow

This guide is for the app developer. The generated client from `backend/api/openapi.json`
has every **schema** for the control API. This document adds what a schema cannot:
**the order to call things in**, the one call the app makes **directly to a node**, the
**byte-level token protocol**, and **what each error means**.

Everything here is implemented in the reference app; the Android sources are
`clients/android/src/main/kotlin/dev/shuriko/vpn/` (see `MainActivity.kt`,
`api/ControlApi.kt`, `tunnel/WgTunnel.kt`) and the crypto lives in `clients/core`.

---

## 1. Two servers

The product has two HTTP surfaces. Do not confuse them.

| Plane       | Who                    | Base URL                                                               | Credential                      | Purpose                                                   |
| ----------- | ---------------------- | ---------------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------- |
| **Control** | the API (Bun + Elysia) | deployed `https://203.0.113.10`; local override `http://10.0.2.2:3000` | session bearer token, App Check | accounts, billing, ads, server list, token issue and sign |
| **Data**    | one node agent         | `agentUrl` from the server list                                        | the blind token itself          | `POST /v1/session`, then WireGuard                        |

The app talks to the control API over HTTPS, picks a node, redeems a token at that node's
`agentUrl`, and then WireGuard traffic flows to the node's UDP `endpoint`. `agentUrl` is
`https` in production; `http` is accepted only in development.

---

## 2. Headers

| Header                                  | Send it on                                               |
| --------------------------------------- | -------------------------------------------------------- |
| `Authorization: Bearer <session token>` | every control call after sign-in                         |
| `X-Firebase-AppCheck: <token>`          | the endpoints listed in §11, App Check (production only) |
| `content-type: application/json`        | any request with a body                                  |

---

## 3. The workflow at a glance

```mermaid
sequenceDiagram
    autonumber
    participant App
    participant API as Control API
    participant Node as Node agent
    participant WG as WireGuard

    App->>API: POST /v1/accounts  (fallback POST /v1/sessions)
    API-->>App: 201 { token, account }
    App->>API: GET /v1/servers
    API-->>App: { servers:[ { id, label?, endpoint, publicKey, agentUrl, freeTier, load } ] }

    alt free account
        App->>API: POST /v1/ads/nonce
        API-->>App: { nonce, expiresIn }
        App->>App: show rewarded ad
        Note over API: AdMob calls GET /v1/ads/ssv server-to-server
        App->>API: GET /v1/ads/nonce/{id}  (poll → "earned")
    else paid account
        App->>API: POST /v1/billing/play { productId, purchaseToken }
        API-->>App: { plan:"paid", accessExpiresAt }
    end

    App->>API: POST /v1/tokens/grant { nonce? }
    API-->>App: { grantId, info, publicKey, kid }
    App->>App: blind(message, info) → blindedMsg
    App->>API: POST /v1/tokens/sign { grantId, blindedMsg }
    API-->>App: { blindSig }
    App->>App: finalize → signature

    App->>Node: POST /v1/session { message, signature, info, wgPublicKey }
    Node-->>App: { address, dns, serverPublicKey, endpoint, allowedIps, … }
    App->>WG: bring the tunnel up
```

---

## 4. Step 1 — Account and session

Sign up, and if the email already exists fall back to log in (or just log in).

The API owns Firebase Authentication. With a Firebase project configured,
`POST /v1/accounts` creates the Firebase user and `POST /v1/sessions` checks the
password through Firebase Identity Toolkit; both return the API session token.
Do not add a second Firebase client login for email/password, and do not send a
Firebase ID token to the other routes — they require
`Authorization: Bearer <session>`. The Android app tries `POST /v1/sessions`
first and falls back to `POST /v1/accounts` when login returns `401`.

**`POST /v1/accounts`**

```json
{ "email": "ada@example.com", "password": "correct-horse-battery" }
```

`201`

```json
{
  "token": "<session token>",
  "account": { "id": "AbC…", "plan": "free", "accessExpiresAt": null }
}
```

- `409 { "error": "email_taken" }` → the email is registered; call `POST /v1/sessions`.

**`POST /v1/sessions`** — same body → `200 { token, account }`.

- `401 { "error": "invalid_credentials" }` → wrong email or password.

Keep `token` for the rest of the session. It lasts **30 days** and is unrelated to the
connection token. `account.plan` is `"free"` or `"paid"`; `account.accessExpiresAt` is
milliseconds since epoch, or `null`.

- `DELETE /v1/sessions` → `{ "ok": true }` (log out this device).
- `DELETE /v1/account` with `{ "password": "…" }` → `{ "ok": true }` (delete the account).

---

## 5. Step 2 — Server list

**`GET /v1/servers`**

```json
{
  "servers": [
    {
      "id": "local-1",
      "label": "No-Log",
      "region": "local",
      "country": "ZZ",
      "endpoint": "10.0.2.2:51820",
      "publicKey": "<node WireGuard public key>",
      "load": 5,
      "freeTier": true,
      "agentUrl": "http://10.0.2.2:3001"
    }
  ]
}
```

- `label` is optional. When a node sends one, show it instead of `id`. When it is missing, show `id`.
- Sorted by `load` ascending.
- A **free** account sees only `freeTier: true` nodes; a **paid** account sees all.
- `endpoint` is the WireGuard UDP socket; `agentUrl` is the node's HTTP control address;
  `publicKey` is the node's WireGuard key.
- Nodes stop appearing ~90 s after their last heartbeat.

---

## 6. Step 3 — Entitlement

You need a free window or a paid plan before you can get a token. Paid access can come from Play, the App Store, or Stripe. `GET /v1/billing/status` returns `{ "plan", "accessExpiresAt", "billingAccountToken" }`. Pass `billingAccountToken` to Play as the obfuscated account id and to StoreKit as `appAccountToken` before the purchase. The API uses that UUID to apply a renewal. It does not store the receipt.

### 6a. Free — one rewarded ad buys one window

1. **`POST /v1/ads/nonce`** → `{ "nonce": "…", "expiresIn": 900 }`
   - `409 { "error": "window_active" }` → you already have access. Go to §7 and reuse your token.
     - `429 { "error": "rate_limited" }` → limit of 10 nonces per day.
2. Show the rewarded ad and pass `nonce` as the ad's custom data / SSV user id.
   AdMob then calls **`GET /v1/ads/ssv`** server-to-server; the app does **not** call it.
3. Poll **`GET /v1/ads/nonce/{id}`** until `{ "status": "earned" }` (or time out).
   `{ "status": "pending" }` means the reward has not landed yet.
4. **Dev flavor only:** you can skip the ad and call
   `POST /v1/ads/dev-earn { "nonce": "…" }` → `{ "status": "earned" }`.

The window length is `rewardSeconds` (default **21600 s / 6 h**, Remote Config key
`reward_seconds`).

### 6b. Paid — Google Play subscription

**`POST /v1/billing/play`**

```json
{ "productId": "vpn_monthly", "purchaseToken": "<token from Play Billing>" }
```

`200`

```json
{ "plan": "paid", "accessExpiresAt": 1712345678000 }
```

- `400 { "error": "invalid_purchase" }` → Play rejected the token.
- Send the purchase token once, then discard it. Never store or log it.
- `502 { "error": "billing_unavailable" }` means Play could not be reached or the purchase was not acknowledged. Retry.

### 6c. Paid — App Store subscription

**`POST /v1/billing/app-store`**

```json
{ "signedTransaction": "<StoreKit 2 JWS>" }
```

The response matches Play: `{ "plan", "accessExpiresAt" }`. A bad signature is
`400 { "error": "invalid_purchase" }`. Discard the JWS after a `200`.

Stripe Checkout for desktop and web stays `POST /v1/billing/stripe/checkout`, then
poll `GET /v1/billing/status` after the webhook.

**Dev flavor only:** `POST /v1/billing/dev { "days": 30 }` (default 30) →
`{ "plan": "paid", "accessExpiresAt": … }`.

---

## 7. Step 4 — Connection token (blind signature)

This is the only part that is not a plain JSON read. The API signs an **expiry** and a
**tier** without seeing the token, which is what lets a node accept it with no call back
to the API.

### 7a. Ask for a grant

**`POST /v1/tokens/grant`**

| Account         | Body               | Result               |
| --------------- | ------------------ | -------------------- |
| free, ad earned | `{ "nonce": "…" }` | grant, `tier:"free"` |
| paid, active    | `{}`               | grant, `tier:"paid"` |

`200`

```json
{
  "grantId": "<opaque, single-use, 120 s>",
  "info": "<base64 of the signed metadata>",
  "publicKey": "-----BEGIN PUBLIC KEY-----\n…",
  "kid": "1"
}
```

`info` decodes to canonical JSON:

```json
{ "exp": 1712345678, "kid": "1", "tier": "free", "v": 1 }
```

`exp` is Unix **seconds**.

| Error                       | Meaning                                            |
| --------------------------- | -------------------------------------------------- |
| `403 reward_required`       | free account, missing or unearned nonce            |
| `409 window_active`         | you already have access — reuse the token you hold |
| `402 subscription_inactive` | paid plan lapsed; the user must renew              |

### 7b. Blind it on the device

```text
message    = 32 random bytes        # the token secret; only its blind form leaves the device
modulus    = RSA modulus from publicKey
prepared, blindedMsg, inverse = blind(modulus, message, info)
signature  = finalize(blindSig, inverse)   # after 7c
```

Use a CSPRNG for every random value. `clients/core` (`BlindToken`) and
`packages/token` implement this exact scheme: **RSAPBSSA-SHA384-PSS-Randomized**.

### 7c. Ask the API to sign the blind value

**`POST /v1/tokens/sign`**

```json
{ "grantId": "<from 7a>", "blindedMsg": "<base64 of blindedMsg>" }
```

`200` → `{ "blindSig": "<base64>" }`

- `blindedMsg` must be exactly the modulus length (**256 bytes** for the 2048-bit key);
  any other length is `400 invalid_request`.
- `400 invalid_grant` — expired, unknown, already used, or another account's grant.
- `403 not_entitled` — the account is inactive or the tier does not match.
- `429 rate_limited` — 20 signs per hour.

### 7d. Finalize

`signature = finalize(blindSig, inverse)`. Optionally verify locally before connecting.
The signature is a 256-byte value; base64-encode it for the node.

---

## 8. Step 5 — Redeem at the node

This call goes to the node agent's `agentUrl`, **not** to the control API. It is not in
`backend/api/openapi.json`.

**`POST {agentUrl}/v1/session`**

```json
{
  "message": "<base64 of prepared>",
  "signature": "<base64 of signature>",
  "info": "<the base64 info, unchanged>",
  "wgPublicKey": "<44-char WireGuard public key>"
}
```

`200`

```json
{
  "address": "10.8.0.2/32",
  "dns": "10.8.0.1",
  "serverPublicKey": "<node WireGuard public key>",
  "endpoint": "10.0.2.2:51820",
  "allowedIps": ["0.0.0.0/0", "::/0"],
  "persistentKeepalive": 25,
  "expiresAt": 1712345678
}
```

- `wgPublicKey` must match `^[A-Za-z0-9+/]{43}=$`. The WireGuard **private** key is
  generated on the device and never leaves it.
- The node assigns an address from `10.8.0.0/16`.
- **Idempotent reconnect:** the same token with the same `wgPublicKey` returns the same
  assignment. The same token with a **different** `wgPublicKey` is `409 token_in_use` —
  one token, one peer.

| Error                 | Meaning                             |
| --------------------- | ----------------------------------- |
| `400 invalid_request` | body shape or `wgPublicKey` invalid |
| `401 invalid_token`   | signature did not verify            |
| `403 token_expired`   | `info.exp` is in the past           |
| `409 token_in_use`    | token already bound to another peer |
| `503 pool_exhausted`  | node has no free address            |

---

## 9. Step 6 — Configure WireGuard

Build the tunnel from the response:

```ini
[Interface]
PrivateKey = <device private key>
Address = 10.8.0.2/32
DNS = 10.8.0.1

[Peer]
PublicKey = <serverPublicKey>
Endpoint = 10.0.2.2:51820
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
```

Use `allowedIps` and `persistentKeepalive` from the response instead of hard-coding them
when present (the values above are the current defaults). Bring the tunnel up only after
`/v1/session` returns `200`.

**Kill switch:** keep the TUN up when the path drops, but tear it down on an explicit user
disconnect or when the token expires. See `shouldTearDown` in `clients/core`.

---

## 10. Step 7 — Reconnect, reuse, renew

Decide locally from the token `exp` and the plan (reference: `connectStep` in
`clients/core`), with a 15-minute warning band:

| Plan     | Token usable, > 15 min left | Token usable, ≤ 15 min left            | No usable token        |
| -------- | --------------------------- | -------------------------------------- | ---------------------- |
| **free** | **Connect** (reuse)         | **Watch ad** (preload the next window) | **Watch ad**           |
| **paid** | **Connect** (reuse)         | **Refresh** paid token                 | **Refresh** paid token |

- **Reuse** = re-POST the stored token to `/v1/session`. No new grant, no API call.
- A free window is `rewardSeconds` (6 h); a new window needs a new ad.
- A paid token expires at `min(accessExpiresAt, now + 24 h)`. Refresh near the end.
- Never initialise the ads SDK for a paid account (`mayInitializeAds`).

---

## 11. App Check (production)

`X-Firebase-AppCheck` is **verified** here:

| Endpoint                                                                    | App Check        |
| --------------------------------------------------------------------------- | ---------------- |
| `POST /v1/accounts`, `DELETE /v1/account`                                   | **yes**          |
| `POST /v1/ads/nonce`, `POST /v1/billing/play`, `POST /v1/billing/app-store` | **yes**          |
| `POST /v1/tokens/grant`, `POST /v1/tokens/sign`                             | **yes**          |
| `POST /v1/sessions`, `DELETE /v1/sessions`, `GET /v1/servers`               | no               |
| `GET /v1/token-key`, `GET /v1/ads/nonce/{id}`                               | no               |
| `GET /v1/ads/ssv` (AdMob → API)                                             | no               |
| `POST /v1/billing/play/rtdn`, `POST /v1/billing/app-store/notifications`    | no (store → API) |
| `POST /v1/ads/dev-earn`, `POST /v1/billing/dev`                             | no (dev only)    |

`401 { "error": "app_check_required" }` means the header was missing or the token was
stale. Obtain and attach a fresh token **before signup and before connect**, not just
around the connect flow.

---

## 12. Error reference

Every error body is `{ "error": "<code>" }`. HTTP status is meaningful on its own.

| Status | Codes                                                                                               | What the app should do                            |
| ------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 400    | `invalid_request`, `invalid_grant`, `invalid_purchase`, `invalid_signature`, `invalid_notification` | fix the request; do not retry blindly             |
| 401    | `unauthorized`, `invalid_credentials`, `app_check_required`                                         | re-authenticate, or refresh the App Check token   |
| 402    | `subscription_inactive`                                                                             | send the user to Play to renew                    |
| 403    | `reward_required`, `not_entitled`, `token_expired`                                                  | show an ad, or refresh/re-grant                   |
| 404    | `not_found`, `unknown_nonce`                                                                        | dev-only route, or an expired nonce               |
| 409    | `email_taken`, `window_active`, `token_in_use`                                                      | log in instead; reuse the token; mint a new token |
| 429    | `rate_limited`                                                                                      | back off and retry later                          |
| 500    | `internal`                                                                                          | transient; retry with backoff                     |
| 502    | `billing_unavailable`, `stripe_checkout_failed`                                                     | the store was unreachable; retry with backoff     |
| 503    | `pool_exhausted`                                                                                    | pick another server                               |

---

## 13. Implementation notes

- **Encoding.** Token fields (`message`, `signature`, `info`, `blindedMsg`, `blindSig`) are
  **standard base64**. The session `token` is base64url. Do not mix them up.
- **Crypto.** RSA 2048, `RSAPBSSA-SHA384-PSS-Randomized`. `BlindToken` (Kotlin,
  BouncyCastle) and `packages/token` (TypeScript) are the two finished halves; use one,
  do not reimplement.
- **The token is unlinkable, not hidden from the node.** The API only ever sees the blinded
  value, so it cannot tie a redemption to an account. The node receives `prepared` (which
  contains `message`) but holds no account data. Never log `message` or `prepared`.
- **`info` is signed byte-for-byte.** Decode it for display only; send it back verbatim.
- **Get the key with `GET /v1/token-key`** if you need `kid`/`publicKey` up front; the grant
  also returns both.
- **Do not store:** the purchase token, the StoreKit JWS, the plaintext `message`, or anything linking an
  account to a connection.

---

## 14. Reference flow (TypeScript)

```ts
// api(), base64(), base64decode(), sleep(), showRewardedAd() and wgPublicKey are app helpers.
// prepareAndBlind / finalizeToken / importPublicKeyPem come from the @vpn/token package.

// 1. session
let res = await api('POST', '/v1/accounts', { email, password })
if (res.status === 409) res = await api('POST', '/v1/sessions', { email, password })
const { token: session } = await res.json()

// 2. server
const { servers } = await (await api('GET', '/v1/servers', null, session)).json()
const node = servers[0]

// 3. entitlement (free shown; paid is POST /v1/billing/play)
const { nonce } = await (await api('POST', '/v1/ads/nonce', {}, session)).json()
await showRewardedAd(nonce) // AdMob SSV marks it earned
while (
  (await (await api('GET', `/v1/ads/nonce/${nonce}`, null, session)).json()).status !== 'earned'
) {
  await sleep(1000)
}

// 4. grant + blind + sign
const grant = await (await api('POST', '/v1/tokens/grant', { nonce }, session)).json()
const info = base64decode(grant.info)
const message = crypto.getRandomValues(new Uint8Array(32))
const publicKey = await importPublicKeyPem(grant.publicKey)
const { prepared, blindedMsg, inv } = await prepareAndBlind(publicKey, message, info)
const { blindSig } = await (
  await api(
    'POST',
    '/v1/tokens/sign',
    { grantId: grant.grantId, blindedMsg: base64(blindedMsg) },
    session,
  )
).json()
const signature = await finalizeToken(publicKey, base64decode(blindSig), inv)

// 5. redeem at the node
const session200 = await (
  await fetch(`${node.agentUrl}/v1/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      message: base64(prepared),
      signature: base64(signature),
      info: grant.info,
      wgPublicKey,
    }),
  })
).json()

// 6. tunnel up with session200.address / dns / serverPublicKey / endpoint
```

The reference Android implementation is `obtainToken()` and `openTunnel()` in
`clients/android/src/main/kotlin/dev/shuriko/vpn/MainActivity.kt`.

---

## 15. Try it locally

From the repository root (`infra/README.md` and `backend/api/README.md` have the detail):

```sh
sudo docker compose -f infra/docker/docker-compose.yml up -d   # API on :3000, node on :3001
bun run tests/local-api.ts                              # drives account → nonce → grant → sign
```

Both flavours default to the deployed HTTPS API at `https://203.0.113.10`. For a local
API, build with `-PvpnApiBase=http://10.0.2.2:3000` (the emulator's name for the host).
The `dev` build uses `POST /v1/ads/dev-earn` and `POST /v1/billing/dev` to skip AdMob and Play.
A full end-to-end smoke test with every byte of the token round-trip is `tests/local-api.ts`.
