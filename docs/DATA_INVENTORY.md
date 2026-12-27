# Data inventory

This is the list behind the Google Play Data Safety form. It matches the code in this repository. The service keeps no browsing or activity logs. It is not anonymous, and it is not untraceable: a registered account has an email, and Google Play / RevenueCat know when someone buys a subscription.

## Stored on the account

Firestore document `accounts/{randomId}`:

| Field                 | Why                                                                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`               | Login. Trimmed and lowercased (absent for temporary Guest accounts).                                                                                |
| `passwordHash`        | Empty when Firebase Authentication holds the password. A development process with no Firebase project stores an Argon2id hash here, in memory only. |
| `isGuest`             | Whether the account was created via one-tap Guest Mode.                                                                                             |
| `plan`                | `free` or `paid`. Derived from the latest store expiry that is still in the future.                                                                 |
| `accessExpiresAt`     | Subscription end, or the current free window.                                                                                                       |
| `freeQuotaMonth`      | Active UTC calendar month (`YYYY-MM`) for the 5 GB monthly Free Tier allowance.                                                                     |
| `freeQuotaUsedBytes`  | Aggregate bytes transferred on the Free Tier during `freeQuotaMonth` (no destination IPs, domains, or server IDs).                                  |
| `guestDeviceKey`      | Server-salted HMAC-SHA256 digest of a client-hashed app-scoped device identifier (present on Guest accounts only; cleared on upgrade).              |
| `billingAccountToken` | Opaque UUID passed to RevenueCat, Google Play, and the App Store so renewals match this account without sharing your email. Not a receipt.          |
| `providerExpiresAt`   | Expiry reported by RevenueCat, Play, App Store, and Stripe. One store going inactive does not clear the others.                                     |
| `createdAt`           | When the account was created.                                                                                                                       |

Firestore document `device_quotas/{YYYY-MM}:{deviceKey}`:

- Stores only `month`, `deviceKey` (keyed HMAC-SHA256 digest; raw Android ID never leaves the device), and aggregate `usedBytes` to enforce the monthly Free Tier cap across Guest Mode logouts, guest account deletions, and app reinstalls without storing any traffic or browsing logs. Automatically rolls over to a fresh monthly key each UTC month.

Firestore document `deletion_requests/{ticketId}`:

- Created only when a user submits a passwordless web deletion ticket at `/delete-account`. Stores `ticketId`, `email`, optional `accountId`, `scope`, `reason`, `status`, and `createdAt` until the deletion request is fulfilled and purged.

Not stored on the account: purchase token, StoreKit signature, order id, client IP, raw Android ID, last login time, server id, token value, DNS query, or a connection timestamp.

## Short-lived operational keys

Redis is ephemeral (`save ""`, `appendonly no`). Every key has a TTL.

| Key             | Value                                                     | TTL                            |
| --------------- | --------------------------------------------------------- | ------------------------------ |
| `session:{id}`  | Account id                                                | 30 days                        |
| `grant:{id}`    | Account id and the exact token metadata                   | 120 seconds, deleted when used |
| `rate:{bucket}` | Counter. The bucket is a salted SHA-256 hash, not raw IP. | Minutes to a day               |
| `node:{id}`     | Region, endpoint, WireGuard public key, load, `freeTier`  | 90 seconds                     |

## On a VPN node

Active WireGuard peers live in process and kernel memory only. A reboot drops them. The node does not receive an email, an account id, or a purchase record. It does not write the user's real IP to a log. Peer handshake and transfer counters are read in memory only to drop idle peers or enforce the free-tier session byte cap. Local Unbound DNS runs on `10.8.0.1` with `logfile: ""`, `use-syslog: no`, and `log-queries: no`.

## On the device

The Android app encrypts the session bearer token, the WireGuard private key, and the current blind-signed connection token at rest using Android Keystore (`AES/GCM/NoPadding`) with `android:allowBackup="false"` and device-transfer exclusions. Installed package names queried for per-app Split Tunneling remain strictly on-device and are never transmitted.

## What other companies see

- **Zero Advertising SDKs:** Google AdMob is not bundled in the Android app. No Advertising IDs are collected or shared.
- **Google Play & RevenueCat:** Android in-app subscriptions are processed exclusively through Google Play Billing via RevenueCat using the opaque `billingAccountToken` UUID (never your email address).
- **Apple / Stripe:** Apple knows when an iOS purchase occurs; Stripe knows when a desktop/web purchase occurs (Stripe is not used for Android Play purchases and does not receive the account email from our API).
- **Google Firebase:** Used for Firebase Authentication, Cloud Firestore, Firebase App Check (Play Integrity device attestation to prevent automated abuse), and Firebase Remote Config. The Android app also bundles **Firebase Analytics** and **Firebase Crashlytics**, both **disabled by default** in the manifest (`firebase_analytics_collection_enabled=false`, `firebase_crashlytics_collection_enabled=false`) and not initialized unless the user explicitly opts in via **Settings → Legal & Privacy → Optional Analytics & Crash Reports**. If enabled, onboarding/paywall funnel events and release-build crash stack traces (with app flavor/version; emails, IPs, and bearer tokens redacted; Advertising ID and SSAID disabled) are sent to Google; toggling it off stops collection immediately and deletes unsent crash reports.
- **Instatus:** Error and health reports and website page views, sent only where a DSN, browser key, or API key is configured. Kept for up to 30 days (depends on the Instatus plan).

  | Source | Sent | Turned on by |
  | ------ | ---- | ------------ |
  | Website errors | Error type, filtered message, script file and line, site version | `INSTATUS_DSN` at build time |
  | Website visits (home, platform, guide, and location pages) | Page path without query or fragment, linking host, load times with the element or file behind them, connection class, random visit id from session storage. Instatus adds country, browser, and device | `INSTATUS_BROWSER_KEY` on the website server |
  | API | Filtered errors, memory, uptime, request counts, traces of the health check and node heartbeat, Redis and Firestore reconnect lines | `INSTATUS_API_KEY` and `INSTATUS_SITE_ID` |
  | VPN node | Error type, code, stack frames, node id | `INSTATUS_DSN` |
  | Desktop app | Exception class names, stack frames, app version, OS name | `INSTATUS_DSN` at build time **and** the Settings switch (default off) |
  | iOS app | Signal, stack offsets, app version, iOS version, device model | `InstatusDSN` in Info.plist **and** the Settings switch (default off) |

  Never sent: account id, email, device id, token or its hash, client IP, DNS query, traffic data, query strings, or the address of a checkout, account, or legal page. Error reports hold no page address. The website and apps connect to Instatus directly, so Instatus sees the sender's IP address. Android does not use Instatus.
- Someone who can observe traffic on both sides of the network can still attempt timing or volume correlation. This service does not claim to prevent that.

## Logs and metrics

Request logs allow only `msg`, `route`, `status`, `durationMs`, `err`, and, for a billing or reconnect line, `provider`, `operation`, `outcome`, and attempt count. Prometheus labels are route, status class, node id, region, and the billing provider and outcome. They are never an account, email, IP, or token. In production, `/swagger` is disabled and `/metrics` requires Bearer authentication.
