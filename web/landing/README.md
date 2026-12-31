# Shuriko VPN — Landing & Legal Compliance Portal (`web/landing`)

Customer-facing SSR commercial landing page and Google Play / store legal compliance portal for **Shuriko VPN** built on **Bun.js (`Bun.serve()` + React 19 `renderToReadableStream`)**, **TypeScript**, and **Tailwind CSS v4 (`@tailwindcss/cli`)**. Styled with Shuriko's **Sumi-e** dark and **Washi** light palettes, `Space Grotesk` + `Plus Jakarta Sans` typography, and zero-JS CSS interactions.

## Routes

- `GET /` & `GET /index.html`: Commercial landing page with a working blind-signature pass, network and Kill Switch demos, a precomputed Natural Earth 110m vector map with live location status, OS-aware downloads, pricing, threat model, and FAQ.
- `GET /privacy` (`/privacy.html`, `/privacy-policy`): Privacy Policy & Android `VpnService` disclosure.
- `GET /terms` (`/terms.html`, `/terms-of-use`): Terms of Use & Acceptable Use Policy.
- `GET /delete-account` (`/delete-account.html`, `/account-deletion`): Account & Data Deletion portal.
- `GET /data-safety` (`/data-safety.html`): Google Play Data Safety matrix & Android permissions audit.
- `POST /api/account-deletion`: Proxies password-verified deletion to `${API_BASE_URL}/v1/accounts/deletion-request` or persists passwordless deletion tickets to Firestore (`deletion_requests`) with rate limiting and honeypot protection.
- `GET /download/:platform` and `GET /download/:platform/:package`: Cookieless 302 redirects. Package links come from `SHURIKO_RELEASE_INDEX_URL` (default `https://dl.shuriko.cc/releases.json`). A null iOS URL renders "Not available yet". `SHURIKO_DOWNLOAD_<PLATFORM>_URL` still overrides the bare platform redirect. Android `.aab` bundles never appear as downloads, and `play.google.com` entries are dropped unless Google Play is enabled (below), so the primary Android action always installs the signed APK directly.
- `GET /healthz` & `GET /api/status`: Runtime status and node metadata.

## Environment Variables

Copy [`web/landing/.env.example`](.env.example) to `web/landing/.env` (never commit `.env`):

- `PORT`, `HOST`: HTTP listen port (`4100`) and host (`0.0.0.0`).
- `OPERATOR_LEGAL_NAME`, `OPERATOR_CONTACT_EMAIL`, `OPERATOR_SUPPORT_EMAIL`, `OPERATOR_ABUSE_EMAIL`, `OPERATOR_JURISDICTION`, `EFFECTIVE_DATE`, `APP_NAME`, `ANDROID_PACKAGE_NAME`: Dynamic legal entity and contact metadata rendered across all compliance pages.
- `API_BASE_URL` (or `CONTROL_API_BASE_URL`): Control Plane API URL for password-verified `/api/account-deletion` proxying.
- `GOOGLE_SERVICE_ACCOUNT` (or `FIREBASE_SERVICE_ACCOUNT_JSON` / `GOOGLE_APPLICATION_CREDENTIALS`) & `FIREBASE_PROJECT_ID`: Firebase Admin SDK credentials for persisting passwordless deletion tickets in Firestore (`deletion_requests`).
- `SHURIKO_RELEASE_INDEX_URL`: Release index JSON. Defaults to `https://dl.shuriko.cc/releases.json`. Empty disables it.
- `SHURIKO_STATUS_PAGE_URL`: Instatus page read by the server (`/summary.json` and `/v2/components.json`) and linked from every page. Defaults to `https://status.shuriko.cc`. Empty turns off live lookups and keeps the link. Components must be named `<Country> Nodes` to show up on the map.
- `SHURIKO_DOWNLOAD_ANDROID_URL`, `SHURIKO_DOWNLOAD_IOS_URL`, `SHURIKO_DOWNLOAD_MACOS_URL`, `SHURIKO_DOWNLOAD_WINDOWS_URL`, `SHURIKO_DOWNLOAD_LINUX_URL`: Optional overrides for `GET /download/:platform`.
- `SHURIKO_GOOGLE_PLAY_ENABLED` (`false` by default) and `SHURIKO_GOOGLE_PLAY_URL`: Controls Google Play download links. The Play listing is not live yet, so every `play.google.com` entry from the release index is hidden and `/download/android/play` returns 404. Set `SHURIKO_GOOGLE_PLAY_ENABLED=true` (or set `SHURIKO_GOOGLE_PLAY_URL` to the listing URL) once the app is listed to restore the link; the direct APK stays the primary install action either way.
- `INSTATUS_BROWSER_KEY`: Public Instatus browser key (`ib_...`), read at start. Turns on Real users (page views and speed scores) on the home, platform, guide, and location pages. Never loaded on checkout, account deletion, or legal pages. Off when empty. The site sends no Content Security Policy; if your proxy adds one, allow `https://api.instatus.com` in `script-src` and `connect-src`.

## Commands

Run inside `web/landing`:

```sh
bun run build:css
bun run build:client
bun run build
bun run start
bun test ./test/landing.test.ts
```
