<p align="center">
  <img src="./public/marketing/shuriko_banner_3x1_4k.png" alt="Shuriko VPN — Unlinkable WireGuard VPN with RFC 9474 Blind Signatures" width="100%" />
</p>

# Shuriko VPN

WireGuard VPN with partially blind RSA connection tokens (`RSAPBSSA-SHA384-PSS-Randomized`, RFC 9474) designed to separate account billing from exit-node session verification. The control plane and node agent are Bun and Elysia. Accounts support email/password, Google Sign-In, or Guest mode. Free access provides a 5 GB/month ad-free allowance by default (`ADS_ENABLED=false`). Paid access supports Google Play (via RevenueCat), Apple App Store, and Stripe subscriptions.

This repository is the application and a local stack. It does not provision servers, create Firebase, Play, or payment accounts, or choose a jurisdiction.

## Guides

| Project                                        | README                           |
| ---------------------------------------------- | -------------------------------- |
| **Client integration (the connect workflow)**  | **`docs/CLIENT_INTEGRATION.md`** |
| **Threat model & privacy limits**              | **`docs/THREAT_MODEL.md`**       |
| **Security policy**                            | **`SECURITY.md`**                |
| **Contributing & SPDX policy**                 | **`CONTRIBUTING.md`**            |
| **Additional terms & trademarks**              | **`ADDITIONAL_TERMS.md`**        |
| **Third-party licenses**                       | **`THIRD_PARTY_LICENSES.md`**    |
| API                                            | `backend/api/README.md`          |
| Node edge                                      | `backend/node-agent/README.md`   |
| Android app, desktop app, shared core, and iOS | `clients/README.md`              |
| Blind-token package                            | `packages/token/README.md`       |
| Infrastructure (Docker & native `systemd`)     | `infra/README.md`                |
| Multi-server deployment                        | `docs/DEPLOYMENT.md`             |
| Web landing & legal compliance portal          | `web/landing/README.md`          |

Shortest local start, from this directory:

```sh
bun install
bun run dev:api
```

In a second shell, after the API prints a public key:

```sh
TOKEN_PUBLIC_KEY_PEM="$(cat .data/dev-public-key.pem)" \
API_BASE_URL=http://127.0.0.1:3000 \
NODE_SECRET=dev-node-secret \
bun run dev:node
```

## Tests

```sh
bun test
```

The suite covers signup, login, deletion, Play parsing, ad callbacks, the free window, blind sign and verify, the node agent, and a log allowlist. Logs must not contain an email, a client IP, a token, or a WireGuard key. Kotlin tests are in `clients/README.md`.

## External accounts still required

A real device cannot connect until each of these exists:

- **Firebase** project on firebase.google.com. Use Authentication (email and password), Cloud Firestore, Cloud Storage, App Check, and Remote Config. Cloud Storage is the object store. This app does not upload files. There is no self-hosted Firestore and no Amazon S3. The Android client bundles Firebase Analytics and Firebase Crashlytics, but both are disabled by default in the manifest and app preferences and are not initialized unless the user explicitly opts in via Settings (sending onboarding/paywall events and release crash stack traces to Google only if enabled). The API reaches Firestore, Auth, App Check, and Remote Config through the `firebase-admin` SDK, authenticated with a service-account key; `FIREBASE_PROJECT_ID` and `FIREBASE_API_KEY` come from the Firebase web config.
- **Google Play Console** app with the subscription `vpn_monthly`, and a service account the API uses for `purchases.subscriptionsv2.get`.
- **AdMob** _(optional — disabled by default with `ADS_ENABLED=false`)_: only required if you enable rewarded-ad extensions, with server-side verification pointed at `GET /v1/ads/ssv`.
- **A Linux node** with WireGuard, Unbound (`infra/systemd/host/unbound.conf`), and nftables (`infra/systemd/host/nftables.conf`), or automated via `infra/systemd/node/node.sh`. `docs/node-boot.md` is the RAM-only checklist. This repo does not build that image.

`google-services.json` is gitignored. The `dev` flavor calls `/v1/ads/dev-earn` and `/v1/billing/dev`. By default, Android ships with zero advertising SDKs (`ADS_ENABLED=false`) and a 5 GB/month free tier.

Production boot refuses to start if the signing key, the Firebase service account, App Check, Redis, Cloud Firestore, or the Firebase web API key are missing, or if `ADS_ENABLED=true` while ads are still stubbed, or if Play, RevenueCat, Stripe, and the App Store are all still in stub mode. At least one billing provider must be live. `FIRESTORE_EMULATOR_HOST` is refused. See `backend/api/.env.example` (and each service's own `.env.example`). `FIREBASE_PROJECT_ID` is the `projectId` from the web config; `FIRESTORE_PROJECT_ID` still works as an alias.

## Signing keys

`packages/token/testdata/signing-key.pem` is a **test** key. It is in the repo so the blind-signature tests and the Kotlin vector stay stable. Do not deploy it.

Generate a different key for a real API:

```sh
cd packages/token && bun scripts/generate-signing-key.ts --out /secure/path/signing-key.pem
```

Put the PEM in `TOKEN_SIGNING_KEY_PEM`. Give nodes only the public key (`TOKEN_PUBLIC_KEY_PEM`). The generator uses safe primes. A WebCrypto RSA key is not enough: some token metadata cannot be signed if the factors are not safe primes.

## Privacy & Threat Model

See [docs/PRIVACY_POLICY.md](docs/PRIVACY_POLICY.md), [docs/DATA_INVENTORY.md](docs/DATA_INVENTORY.md), and [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) for exact disclosures of what the code stores and what it does not protect against:

- **Stored on the control plane (Cloud Firestore):** Account documents (`accounts/{id}`) store email (omitted for Guest accounts), `googleSub` (for Google Sign-In), plan, quantized entitlement expiry, aggregate monthly free-tier byte counters (`freeQuotaMonth`, `freeQuotaUsedBytes`), `billingAccountToken`, `providerExpiresAt`, `guestDeviceKey` (HMAC-SHA256 of the hashed Android ID for Guest quota enforcement, also tracked in `device_quotas`), and `createdAt`. Passwords live in Firebase Authentication (or Argon2id in memory for local dev). Ephemeral login sessions, blind-signing grants, and rate-limit counters live in memory-only Redis with TTLs.
- **Kept in volatile RAM on exit nodes:** Active WireGuard peers and spent-token tombstones live in process RAM only and are cleared on restart. Local Unbound DNS logging is disabled (`logfile: ""`, `use-syslog: no`). Per-request stdout logs are suppressed on `/v1/tokens/sign` and `/v1/session`.
- **Optional Android diagnostics (off by default):** Firebase Analytics and Crashlytics are bundled in the Android client, disabled by default in the manifest and app preferences, and initialized only if the user explicitly opts in via Settings.
- **Known limits:** Blind signatures do **not** prevent IP/timing correlation between signing and session requests, colluding or co-hosted servers, small `(tier, kid, slot)` cohorts, external reverse-proxy/host/ISP logs, quota-byte correlation, or payment-provider records. Publishing this code does not prove a hosted server runs it, and no independent third-party security review has been performed.

## Layout

| Path                 | What                                                                                                                                                                                                                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/api`        | Elysia control plane. Each endpoint is a folder under `src/modules` (`*.router.ts`, `*.controller.ts`, `*.service.ts`, `*.schema.ts`). Shared helpers are `src/shared`. Firestore, Auth, App Check, Remote Config (via `firebase-admin`), Redis, Play, and AdMob live in `src/infra`. OpenAPI is `backend/api/openapi.json`. |
| `backend/node-agent` | Same feature folders. Token check, in-memory peer table, heartbeat. No Firestore and no Redis client.                                                                                                                                                                                                                        |
| `packages/token`     | Metadata codec, blind sign, local verify.                                                                                                                                                                                                                                                                                    |
| `clients/core`       | Shared Kotlin core: blind token, connect rules, WireGuard config and native drivers.                                                                                                                                                                                                                                         |
| `clients/android`    | Compose UI, WireGuard `VpnService`, Play Billing, ads.                                                                                                                                                                                                                                                                       |
| `clients/desktop`    | Compose Multiplatform desktop app for Windows, Linux, and macOS.                                                                                                                                                                                                                                                             |
| `clients/ios`        | Native SwiftUI app and `NEPacketTunnelProvider`.                                                                                                                                                                                                                                                                             |
| `infra`              | Dual deployment tracks: Docker (`infra/docker/`) and native Ubuntu `systemd` scripts (`infra/systemd/`).                                                                                                                                                                                                                     |

## License

Shuriko VPN is licensed under the **GNU Affero General Public License v3.0 only** (`AGPL-3.0-only`). See [LICENSE](LICENSE) for the full text and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for third-party dependency notices.

Copyright (C) 2026 KYRAZO LLC and contributors. Additional terms under section 7 of the license cover notices, origin, and the Shuriko name and logo. See [ADDITIONAL_TERMS.md](ADDITIONAL_TERMS.md).
