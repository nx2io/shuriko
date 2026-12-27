# API

Elysia control plane for accounts, Play Billing, rewarded-ad checks, blind connection tokens, and the server list. It listens on port **3000**. Connection facts (server id, client IP, token value, DNS query) are not stored.

The client-side workflow — how an app signs in, earns access, gets a token, and connects through a node — is in `docs/CLIENT_INTEGRATION.md`.

Run commands from the repository root. Bun loads `.env` from that directory.

## Requirements

- Bun 1.4 or newer
- For a production process: Redis, a Firebase project on firebase.google.com, a Play service account, and a signing key that is not the test fixture

## Run it locally

```sh
bun install
cp backend/api/.env.example backend/api/.env
bun run dev:api
```

The first development boot generates `.data/dev-signing-key.pem` and prints the public key. That takes about a minute. Later boots reuse the file. Leave `FIREBASE_PROJECT_ID` unset to keep accounts in memory. `FIRESTORE_EMULATOR_HOST` is refused.

Accounts, Firebase Authentication, App Check, and Remote Config go through the `firebase-admin` SDK. It authenticates with `GOOGLE_SERVICE_ACCOUNT` (the service-account key, not the web config). `FIREBASE_PROJECT_ID` and `FIREBASE_API_KEY` are the `projectId` and `apiKey` from the Firebase web config; the other web-config fields (`authDomain`, `storageBucket`, `messagingSenderId`, `appId`, `measurementId`) are for the client app and are not used by the API. Password checks still use the Identity Toolkit REST endpoint, because `firebase-admin` cannot verify a password.

A brand-new Firebase project needs three project-side steps first. They are console actions; the API cannot perform them:

1. **Firestore**: enable the Cloud Firestore API and create the `(default)` database.
2. **Authentication**: open _Authentication → Get started_, then enable the **Email/Password** provider.

Until then, sign-up fails with `auth/configuration-not-found` (Auth not initialized) or `PERMISSION_DENIED … Cloud Firestore API has not been used` (Firestore disabled). Accounts are stored in the `accounts` collection.

Check it:

```sh
curl -s http://127.0.0.1:3000/healthz
```

`GET /metrics` returns Prometheus text. Labels are the route template and a status class (`2xx`, `4xx`, `5xx`).

## Call the API

Send JSON as `content-type: application/json`. Authenticated routes take `Authorization: Bearer <session>`. In production, routes that change an account also take `X-Firebase-AppCheck`. Development accepts a missing App Check header. A validation failure is `400` with `{ "error": "invalid_request" }`. The password is not echoed.

A password is 10 to 200 characters. Email is trimmed, lowercased, and must look like `name@host.tld`.

### Account

Sign up. The response is `201`.

```sh
curl -s -D- http://127.0.0.1:3000/v1/accounts \
  -H 'content-type: application/json' \
  -d '{"email":"ada@example.com","password":"correct-horse"}'
```

```json
{ "token": "<session>", "account": { "id": "<uuid>", "plan": "free", "accessExpiresAt": null } }
```

Log in with the same body on `POST /v1/sessions`. A wrong password is `401` `invalid_credentials`. Log out with `DELETE /v1/sessions` and the bearer token.

Delete the account with `DELETE /v1/account` and `{ "password": "correct-horse" }`. That revokes every session.

### Free window and paid plan

Development only. Both return `404` when `APP_ENV=production`.

```sh
curl -s http://127.0.0.1:3000/v1/billing/dev \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"days":30}'
```

`days` is optional (1 to 365, default 30).

`GET /v1/billing/status` returns `{ "plan", "accessExpiresAt", "billingAccountToken" }`. `billingAccountToken` is an opaque UUID. Android passes it to Play as the obfuscated account id. iOS passes it to StoreKit as `appAccountToken`. It is not a purchase token.

Play Billing, any environment: `POST /v1/billing/play` with `{ "productId": "vpn_monthly", "purchaseToken": "<token from Play>" }`. The purchase token is checked, acknowledged when Play still marks it pending, and not stored. An invalid token is `400` `invalid_purchase`. A store outage is `502` `billing_unavailable`.

App Store, any environment: `POST /v1/billing/app-store` with `{ "signedTransaction": "<StoreKit 2 JWS>" }`. The signed transaction is checked and not stored. In development the stub accepts `dev-valid` and `dev-expired`.

Play Real-time developer notifications post to `POST /v1/billing/play/rtdn`. App Store Server Notifications V2 post to `POST /v1/billing/app-store/notifications`. Neither route stores the receipt. A renewal applies only when the notice carries this account's `billingAccountToken`. In production the Play route requires `PLAY_RTDN_AUDIENCE` and a Google OIDC bearer. A bad notification signature is `400` `invalid_notification`.

One rewarded ad grants one window. A second grant inside that window is `409` `window_active`.

```sh
curl -s http://127.0.0.1:3000/v1/ads/nonce \
  -H "authorization: Bearer $TOKEN" -X POST
```

The body is `{ "nonce": "<value>", "expiresIn": 900 }`. The nonce is 32 bytes, base64url, and it is not tied to the account id. Poll `GET /v1/ads/nonce/<id>` for `pending` or `earned`.

In development, mark it earned:

```sh
curl -s http://127.0.0.1:3000/v1/ads/dev-earn \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"nonce":"<value>"}'
```

AdMob calls `GET /v1/ads/ssv` itself. Point the AdMob reward callback at that path. A duplicate transaction is `200` `{ "status": "duplicate" }`.

### Connection token

`GET /v1/token-key` needs no session. It returns `{ "kid", "publicKey" }`.

`POST /v1/tokens/grant` with `{ "nonce": "<earned nonce>" }` for a free account. Omit `nonce` for an active paid account. The response carries `grantId`, `info`, `publicKey`, and `kid`. The grant lives for 120 seconds.

Blind that `info` in the client (`@vpn/token` or the Android `token-client` module). Then:

```sh
curl -s http://127.0.0.1:3000/v1/tokens/sign \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"grantId":"<id>","blindedMsg":"<base64>"}'
```

The response is `{ "blindSig": "<base64>" }`. The grant is deleted only after the signature is made. Unblind `blindSig` on the client. The API never sees the token secret.

### Server list

`GET /v1/servers` with the session. Free accounts see `freeTier` nodes. An active paid account sees every node. The list is sorted by load, then id. Each item has `id`, `region`, `country`, `endpoint`, `publicKey`, `load`, `freeTier`, and `agentUrl`.

Nodes appear only after they POST a heartbeat. See `backend/node-agent/README.md`.

## Production

Copy `backend/api/.env.example` to `backend/api/.env` and fill in the production sections. Boot refuses to start until all of these are set:

| Variable                      | Role                                                                                      |
| ----------------------------- | ----------------------------------------------------------------------------------------- |
| `APP_ENV=production`          | Turns off dev routes and stub modes                                                       |
| `TOKEN_SIGNING_KEY_PEM`       | Private key. Not `packages/token/testdata/signing-key.pem`                                |
| `PLAY_BILLING_MODE=live`      | Real Play subscription checks. At least one billing mode must be live                     |
| `STRIPE_BILLING_MODE=live`    | Stripe Checkout. Requires `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID` |
| `APP_STORE_BILLING_MODE=live` | App Store Server API. Requires the `APPLE_*` values below                                 |
| `PLAY_RTDN_AUDIENCE`          | OIDC audience for `POST /v1/billing/play/rtdn`. Unset notices are rejected                |
| `ADS_MODE=live`               | Real AdMob signature checks                                                               |
| `ADS_SSV_BYPASS=false`        | Optional (`true` bypasses AdMob SSV wait for public test unit IDs; default `false`)       |
| `GOOGLE_SERVICE_ACCOUNT`      | JSON text or a path to the service-account file (used by `firebase-admin` and Play)       |
| `APP_CHECK_PROJECT_NUMBER`    | Firebase App Check project number                                                         |
| `REDIS_URL`                   | Ephemeral sessions, grants, nonces, rate limits                                           |
| `FIREBASE_PROJECT_ID`         | Firebase project id. `FIRESTORE_PROJECT_ID` is accepted as an alias                       |
| `FIREBASE_API_KEY`            | Web API key for Firebase Authentication                                                   |
| `NODE_SECRET`                 | At least 32 characters, and not `dev-node-secret`                                         |

`PLAY_PACKAGE_NAME` defaults to `dev.shuriko.vpn`. `TOKEN_KEY_ID` defaults to `1`. `REWARD_SECONDS` defaults to 21600. `PAID_TOKEN_CAP_SECONDS` defaults to 86400. Sessions last 30 days (`SESSION_TTL_SECONDS`).

Passwords for a configured Firebase project are stored by Firebase Authentication. Firestore keeps email, plan, `accessExpiresAt`, `billingAccountToken`, the per-store expiry map, and `createdAt`. Purchase tokens and StoreKit signatures are not stored.

`APPLE_BUNDLE_ID`, `APPLE_ISSUER_ID`, `APPLE_KEY_ID`, and `APPLE_PRIVATE_KEY` are required when `APP_STORE_BILLING_MODE=live`. `APPLE_PRODUCT_ID` defaults to `vpn_monthly`. `APPLE_PRIVATE_KEY` is the App Store Connect `.p8` text or a path to that file.

## Unused guest cleanup

`scripts/cleanup-unused-guests.ts` removes old records from Firestore. It only counts unless you add `--delete`.

```sh
# On a host set up with infra/systemd/api/setup.sh
cd /opt/shuriko-api/backend/api
sudo bun --env-file=/etc/shuriko/api.env run scripts/cleanup-unused-guests.ts
sudo bun --env-file=/etc/shuriko/api.env run scripts/cleanup-unused-guests.ts --delete
```

- **Guest accounts:** free guests created more than 3 months ago with no quota month, and no change to the record, in the last 3 months. An account with an email, a password, a Google sign-in, or any store entitlement now or in the past is never selected.
- **Device usage records:** `device_quotas` documents from past UTC months.
- **Old field:** clears `updatedAt` from current `device_quotas` documents. The API no longer writes it.

A record that changes while the command runs is left alone. Deletion is permanent, so read the counts first.

## Tests

From the repository root:

```sh
bun test backend/api
```

The OpenAPI file is `openapi.json`. The route list in this README matches that file.

## End-to-end smoke test

`tests/local-api.ts` drives a real API over HTTP: sign-up, the rewarded-ad flow, the
blind connection token (sign, unblind, verify), `billing/dev`, a wrong-password check, and
account deletion. Development only. It creates and then deletes a Firebase Auth user and a
Firestore document.

```sh
bun run dev:api                                          # terminal 1
API_BASE=http://127.0.0.1:3000 bun run tests/local-api.ts  # terminal 2
```

## Image

`infra/docker/dockerfiles/api.Dockerfile` runs this package with Bun. The Compose file publishes it through Caddy on port 8088. See `infra/docker/README.md` (or `infra/systemd/api/README.md` for native systemd).
