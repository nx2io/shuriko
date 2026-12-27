# Privacy Policy — Shuriko VPN

This policy describes what the Shuriko VPN application (`dev.shuriko.vpn`), control plane (`backend/api`), WireGuard® exit nodes (`backend/node-agent`), and web compliance portal (`web/landing`: `/privacy`, `/terms`, `/delete-account`, `/data-safety`) store and transmit in the current codebase. For cryptographic and operational limits, see [docs/THREAT_MODEL.md](THREAT_MODEL.md).

## Who we are

**KYRAZO LLC** (`OPERATOR_LEGAL_NAME`, default `KYRAZO LLC`), a company registered in Montana, United States, operates the Shuriko VPN service.

- Privacy contact: `privacy@shuriko.cc` (`OPERATOR_CONTACT_EMAIL`)
- Support contact: `support@shuriko.cc` (`OPERATOR_SUPPORT_EMAIL`)
- Governing law: `Montana, United States` (`OPERATOR_JURISDICTION`)

## Android VpnService disclosure

On Android, Shuriko VPN uses the system `android.net.VpnService` (`android.permission.BIND_VPN_SERVICE`) API as its core functionality to create a local encrypted WireGuard® TUN interface between your device and VPN exit servers. `VpnService` is not used to inspect, record, redirect, or monetize user browsing traffic.

## What the control plane stores

The control plane stores an account document (`accounts/{randomId}`) in Cloud Firestore to authenticate sign-in, enforce monthly free-tier allowances, and verify paid entitlements:

- Email address (trimmed and lowercased; omitted for Guest accounts)
- Password hash (managed by Firebase Authentication in production, or Argon2id in local memory development)
- Google subject identifier (`googleSub`, only if you use Sign in with Google)
- Plan (`free` or `paid`)
- Entitlement expiry (`accessExpiresAt`: subscription end for paid accounts, or quantized UTC slot boundary when rewarded-ad mode is enabled; unset for default ad-free free accounts)
- Monthly free quota counter (`freeQuotaMonth` in `YYYY-MM` UTC and aggregate `freeQuotaUsedBytes`, reported by the client without server IDs or destination addresses)
- Server-salted HMAC-SHA256 device quota key (`guestDeviceKey` on Guest accounts and `device_quotas/{month}:{key}` ledger, derived from a SHA-256 hash of Android ID to prevent trivial Guest quota resets)
- Opaque billing account token (`billingAccountToken`: random UUID passed to RevenueCat / Google Play / App Store for renewal matching without sharing your email)
- Per-provider expiry timestamps (`providerExpiresAt`)
- Account creation time (`createdAt`)

The application does **not** store browsing history, destination IPs, DNS queries, or the unblinded connection tokens (`RSAPBSSA-SHA384-PSS`, RFC 9474) presented to exit nodes.

Short-lived operational state (login sessions, single-use blind-signing grants, rate-limit buckets, and node heartbeats) is stored in memory-only Redis (`save ""`, `appendonly no`) with automatic TTL expiration.

## Exit node handling

VPN exit nodes keep active WireGuard® peer sessions and spent-token hash tombstones in volatile process RAM only; restarting a node clears them. Each node runs a local Unbound recursive DNS resolver with query logging disabled (`logfile: ""`, `use-syslog: no`). The application suppresses per-request stdout logs on `/v1/tokens/sign` and `/v1/session`, and `backend/node-agent` refuses to start if Firestore, Firebase, Redis, or signing-key credentials are present in its environment.

## Free tier & 5 GB monthly allowance

- Free accounts receive **5 GB (5,368,709,120 bytes)** of encrypted VPN data per UTC calendar month on designated Free Tier exit nodes, with zero advertising SDKs bundled in the Android client (`ADS_ENABLED=false` by default).
- Clients periodically report aggregate encrypted byte deltas to `POST /v1/quota/report` and flush pending bytes on disconnect/logout.
- When the 5 GB monthly allowance is reached, the tunnel disconnects until you upgrade to Shuriko Pro or the UTC month rolls over.

## Paid tier

Shuriko Pro is available on Monthly and Yearly plans. Android in-app subscriptions are sold through **Google Play Billing** and managed via **RevenueCat** (using only your opaque `billingAccountToken` UUID, not your email address). iOS subscriptions use the **Apple App Store**. Desktop and web subscriptions use **Stripe**. The payment provider knows that you purchased a subscription. We store only the resulting plan, expiry timestamps, and opaque `billingAccountToken`—not raw purchase tokens or signed receipts.

## Optional Android analytics & crash reporting (off by default)

The Android app bundles **Firebase Analytics** and **Firebase Crashlytics** (Google), both disabled by default in the app manifest (`firebase_analytics_collection_enabled=false`, `firebase_crashlytics_collection_enabled=false`) and in app settings across all build types. Neither SDK is initialized unless you explicitly turn on **Settings → Legal & Privacy → Optional Analytics & Crash Reports**.

- **If enabled:** Sends onboarding/paywall funnel events (step viewed/completed/skipped, paywall viewed/dismissed, trial/purchase/restore outcomes) and release-build crash/non-fatal stack traces (with app flavor/version; emails, IP addresses, and bearer tokens redacted; Advertising ID and SSAID disabled) to **Google**.
- **If disabled:** Collection stops immediately and unsent local Crashlytics reports are deleted. Browsing history, DNS queries, destination IPs, and tunnel traffic are never collected regardless of this setting.

## Error and health reports (Instatus)

We use **Instatus** (Instatus, Inc., United States) to find errors. Where reporting is turned on, it receives:

- **Website errors:** the error type, a filtered error message, the script file and line, and the site version. No page address, clicks, or visitor ID.
- **API server:** filtered errors, memory use and uptime, request counts, and traces of the health check and VPN server heartbeats. Sign-in, account, quota, token, and server-list requests are only counted together, never logged or traced one by one.
- **VPN servers:** the error type, code location, and server name when our software fails. No error message, session, or traffic data.
- **Desktop and iOS apps:** crash type, code location, app version, and system version (plus the device model on iOS). **Off by default.** Sent only after you turn on crash reports in Settings.

We remove IP addresses, emails, account and device IDs, tokens, and web addresses from error text before sending it. DNS queries and VPN traffic are never part of a report.

### Website visits and page speed

Where this is turned on, the home, download, guide, and location pages load a script from Instatus that counts visits and measures how fast pages load, so we can find and fix slow pages.

- **Instatus receives:** the page address without anything after a `?` or `#`, the name of the website that linked to us, load times and which page element or file caused them, the connection speed class, and the browser and device type. It works out the country from the connection.
- **Visit ID:** a random ID in the browser's session storage, not a cookie. It is replaced after 30 minutes without activity or 4 hours at most, and removed when the tab is closed. We do not link it to an account.
- **Never loaded on:** the checkout, account deletion, and legal pages. It is not used for ads.

### Your IP address and retention

Your browser and our apps connect straight to Instatus, so Instatus can see the IP address each report or page visit comes from. We do not add it to the data. While the VPN is connected, this is normally the VPN server's address. Reports from our API and VPN servers show only our servers' addresses.

Instatus keeps reports and visit data for up to 30 days. The Android app does not use Instatus.

## What this architecture does not guarantee

- **Account & billing identity:** Email/Google Sign-In accounts, Guest device quota keys, and store/Stripe purchases remain linkable to you at the control plane or payment provider.
- **Network & timing correlation:** Calling `/v1/tokens/sign` and `/v1/session` from the same IP address close in time, co-hosted or colluding servers, small `(tier, kid, slot)` cohorts, quota-byte reporting timing, or reverse-proxy/cloud/ISP logs outside the application can still correlate sessions.
- **Verification status:** Open-source code does not prove what a hosted server executes, and no independent third-party security review has been performed. See [docs/THREAT_MODEL.md](THREAT_MODEL.md).

## Sharing

Data is shared only with infrastructure and payment processors required to operate the service:

- **RevenueCat & Google Play**, for Android in-app subscription paywalls and entitlement verification via opaque `billingAccountToken`
- **Apple**, for iOS App Store subscription verification
- **Stripe**, for desktop and web subscription verification
- **Google Firebase**, for Authentication, Cloud Firestore (account, quota, and waitlist records), App Check, Remote Config, and—only if you explicitly opt in—Android Analytics and Crashlytics
- **Instatus**, for error and health reports and website visit measurement, as described above

We do not sell personal information.

## Retention and deletion

- **In-App Deletion:** Delete your account anytime in Android (`Settings → Account & Access → Delete Account Permanently`), which erases your `accounts/{id}` document and revokes active Redis sessions.
- **Kept after Guest deletion:** The `device_quotas/{month}:{key}` record (salted device hash, month, aggregate bytes, no email) stays after a Guest account is deleted, so the monthly allowance does not restart. It is no longer used when the UTC month ends, and past months are removed in periodic cleanups.
- **Unused Guest accounts:** Free Guest accounts with no use for 3 months are deleted in periodic cleanups. Accounts with an email, Google Sign-In, or a past or current paid plan are not included.
- **Web Deletion Portal:** Request account and/or waitlist deletion at `/delete-account` (writes to the `deletion_requests` collection or proxies to `/v1/accounts/deletion-request`).
- **VPN Nodes:** Active peer state and spent-token tombstones exist only in volatile RAM and expire automatically.

## Contact

`privacy@shuriko.cc` (configurable via `OPERATOR_CONTACT_EMAIL`)
