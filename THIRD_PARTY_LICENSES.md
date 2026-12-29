# Third-Party Licenses

This project is licensed under **AGPL-3.0-only** (see [LICENSE](LICENSE)).
Below is the license inventory for npm/Bun, Gradle (Kotlin/Android/Desktop), and Swift (iOS) dependencies, along with AGPL-3.0 compatibility flags.

> **Note on generation:** `license-checker` and the Gradle `licensee` plugin were not pre-installed in the offline build environment; this inventory was extracted directly from installed `node_modules/*/package.json` metadata, Gradle module build files and cached Maven POMs, and iOS Swift source imports.

## AGPL-3.0 Compatibility Summary & Flagged Licenses

| Ecosystem                                       | Status              | Flagged Items                                                                                                                                                                                                       |
| ----------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **npm / Bun** (276 resolved packages)           | Compatible          | None. All 276 packages are MIT, Apache-2.0, ISC, BSD-3-Clause, MPL-2.0 (weak copyleft, AGPL-3.0-compatible per MPL-2.0 §3.3), BlueOak-1.0.0, 0BSD, or dual-licensed with MIT/BSD-2-Clause.                          |
| **Gradle — `clients/core` & `clients/desktop`** | Compatible          | None. `org.json:json` (JSON License, AGPL-incompatible) has been replaced with `kotlinx-serialization-json` (Apache-2.0).                                                                                           |
| **Gradle — `clients/android`**                  | **ACTION REQUIRED** | Proprietary Google / Android SDK License AARs (see [Proprietary Google AARs](#proprietary-google-aars-android-only) below). `junit:junit:4.13.2` (EPL-1.0) has been replaced with `kotlin-test-junit5` (test-only). |
| **Swift — `clients/ios`**                       | Compatible          | None. Zero third-party SPM/CocoaPods dependencies; uses only Apple platform System Libraries (`Foundation`, `SwiftUI`, `Combine`, `CryptoKit`, `NetworkExtension`, `Security`).                                     |

---

## 1. npm / Bun Dependencies

### Resolved License Distribution (276 total packages in `node_modules`)

| SPDX / License                   | Package Count | AGPL-3.0 Compatible?                  |
| -------------------------------- | ------------: | ------------------------------------- |
| `MIT`                            |           183 | Yes                                   |
| `Apache-2.0`                     |            44 | Yes                                   |
| `ISC`                            |            20 | Yes                                   |
| `BSD-3-Clause`                   |            13 | Yes                                   |
| `MPL-2.0`                        |             6 | Yes (MPL-2.0 §3.3; build/web tooling) |
| `BlueOak-1.0.0`                  |             5 | Yes                                   |
| `MIT OR Apache-2.0`              |             2 | Yes                                   |
| `(BSD-2-Clause OR GPL-2.0-only)` |             1 | Yes (under BSD-2-Clause option)       |
| `0BSD`                           |             1 | Yes                                   |
| `(MIT OR CC0-1.0)`               |             1 | Yes                                   |

### Direct Workspace Dependencies

| Workspace                         | Scope             | Package                   | Resolved Version | License             |
| --------------------------------- | ----------------- | ------------------------- | ---------------- | ------------------- |
| `backend/api/package.json`        | `dependencies`    | `@elysiajs/swagger`       | `1.3.1`          | `MIT`               |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/api` | `1.10.0` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/exporter-logs-otlp-http` | `0.301.2` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/exporter-metrics-otlp-http` | `0.301.2` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/exporter-trace-otlp-http` | `0.301.2` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/resources` | `3.1.1` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/sdk-logs` | `3.1.1` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/sdk-metrics` | `3.1.1` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `@opentelemetry/sdk-trace` | `3.1.1` | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `elysia`                  | `1.4.30`         | `MIT`               |
| `backend/api/package.json`        | `dependencies`    | `firebase-admin`          | `14.5.0`         | `Apache-2.0`        |
| `backend/api/package.json`        | `dependencies`    | `stripe`                  | `23.1.0`         | `MIT`               |
| `backend/api/package.json`        | `dependencies`    | `zod`                     | `3.25.76`        | `MIT`               |
| `backend/node-agent/package.json` | `dependencies`    | `elysia`                  | `1.4.30`         | `MIT`               |
| `backend/node-agent/package.json` | `dependencies`    | `zod`                     | `3.25.76`        | `MIT`               |
| `package.json`                    | `devDependencies` | `@biomejs/biome`          | `2.6.3`          | `MIT OR Apache-2.0` |
| `package.json`                    | `devDependencies` | `@types/bun`              | `1.4.4`          | `MIT`               |
| `packages/token/package.json`     | `dependencies`    | `@cloudflare/blindrsa-ts` | `0.4.6`          | `Apache-2.0`        |
| `web/strategy/package.json`       | `dependencies`    | `@google/genai`           | `2.32.0`         | `Apache-2.0`        |
| `web/strategy/package.json`       | `dependencies`    | `elysia`                  | `1.4.30`         | `MIT`               |
| `web/strategy/package.json`       | `dependencies`    | `lucide-react`            | `0.546.0`        | `ISC`               |
| `web/strategy/package.json`       | `dependencies`    | `motion`                  | `12.43.0`        | `MIT`               |
| `web/strategy/package.json`       | `dependencies`    | `react`                   | `19.3.1`         | `MIT`               |
| `web/strategy/package.json`       | `dependencies`    | `react-dom`               | `19.3.1`         | `MIT`               |
| `web/strategy/package.json`       | `devDependencies` | `@tailwindcss/vite`       | `4.3.3`          | `MIT`               |
| `web/strategy/package.json`       | `devDependencies` | `@types/react`            | `19.3.0`         | `MIT`               |
| `web/strategy/package.json`       | `devDependencies` | `@types/react-dom`        | `19.3.0`         | `MIT`               |
| `web/strategy/package.json`       | `devDependencies` | `@vitejs/plugin-react`    | `6.1.2`          | `MIT`               |
| `web/strategy/package.json`       | `devDependencies` | `tailwindcss`             | `4.3.3`          | `MIT`               |
| `web/strategy/package.json`       | `devDependencies` | `typescript`              | `7.0.2`          | `Apache-2.0`        |
| `web/strategy/package.json`       | `devDependencies` | `vite`                    | `8.3.5`          | `MIT`               |
| `web/waitlist/package.json`       | `dependencies`    | `firebase-admin`          | `14.5.0`         | `Apache-2.0`        |
| `web/waitlist/package.json`       | `devDependencies` | `@resvg/resvg-js`         | `2.6.2`          | `MPL-2.0`           |
| `web/waitlist/package.json`       | `devDependencies` | `@tailwindcss/cli`        | `4.3.5`          | `MIT`               |
| `web/waitlist/package.json`       | `devDependencies` | `tailwindcss`             | `4.3.3`          | `MIT`               |

---

## 2. Gradle Dependencies (`clients/`)

### `clients/core` & `clients/desktop` (AGPL-3.0 Compatible)

| Module     | Scope                | Artifact                                                 | License    | Notes                                   |
| ---------- | -------------------- | -------------------------------------------------------- | ---------- | --------------------------------------- |
| `:core`    | `testImplementation` | `org.jetbrains.kotlin:kotlin-test`                       | Apache-2.0 | Test-only (JUnit 5 platform)            |
| `:core`    | `testImplementation` | `org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3` | Apache-2.0 | Replaced `org.json:json` (JSON License) |
| `:desktop` | `implementation`     | `org.jetbrains.compose` (Compose Multiplatform 1.7.3)    | Apache-2.0 | Desktop UI                              |
| `:desktop` | `implementation`     | `org.jetbrains.kotlinx:kotlinx-coroutines-core:1.10.1`   | Apache-2.0 | Coroutines                              |
| `:desktop` | `implementation`     | `org.jetbrains.kotlinx:kotlinx-coroutines-swing:1.10.1`  | Apache-2.0 | Swing dispatcher                        |
| `:desktop` | `testImplementation` | `org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3` | Apache-2.0 | Test-only |
| `:desktop` | `testImplementation` | `org.jetbrains.kotlin:kotlin-test`                       | Apache-2.0 | Test-only                               |

### `clients/android` — Open-Source Dependencies

| Scope                | Artifact                                                                                 | License                                                                   | Notes                            |
| -------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------- |
| `implementation`     | `androidx.compose:compose-bom:2025.01.00` (`ui`, `material3`, `material-icons-extended`) | Apache-2.0                                                                | Jetpack Compose                  |
| `implementation`     | `androidx.activity:activity-compose:1.10.0`                                              | Apache-2.0                                                                | AndroidX                         |
| `implementation`     | `androidx.core:core-splashscreen:1.0.1`                                                  | Apache-2.0                                                                | AndroidX                         |
| `implementation`     | `androidx.lifecycle:lifecycle-runtime-compose:2.8.7`                                     | Apache-2.0                                                                | AndroidX                         |
| `implementation`     | `androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.7`                                       | Apache-2.0                                                                | AndroidX                         |
| `implementation`     | `androidx.credentials:credentials:1.5.0`                                                 | Apache-2.0                                                                | AndroidX Credential Manager      |
| `implementation`     | `androidx.credentials:credentials-play-services-auth:1.5.0`                              | Apache-2.0 (pulls proprietary GMS Play Services Auth AAR transitively)    | See flagged section below        |
| `implementation`     | `org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.1`                                | Apache-2.0                                                                | Coroutines                       |
| `implementation`     | `org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3`                                 | Apache-2.0                                                                | Replaced `org.json`              |
| `implementation`     | `com.wireguard.android:tunnel:1.0.20260102`                                              | Apache-2.0                                                                | WireGuard Android tunnel         |
| `implementation`     | `io.coil-kt:coil-compose:2.7.0` / `coil-svg:2.7.0`                                       | Apache-2.0                                                                | Image loading                    |
| `implementation`     | `org.maplibre.gl:android-sdk-opengl:13.7.1`                                              | BSD-2-Clause                                                              | MapLibre GL                      |
| `implementation`     | `com.revenuecat.purchases:purchases:11.2.1` / `purchases-ui:11.2.1`                      | MIT (pulls proprietary Google Play Billing AAR transitively)              | See flagged section below        |
| `implementation`     | `com.google.firebase:firebase-crashlytics:19.4.1`                                        | Apache-2.0 (pulls proprietary GMS/Firebase measurement AARs transitively) | Disabled by default; opt-in only |
| `testImplementation` | `org.jetbrains.kotlin:kotlin-test` / `kotlin-test-junit5`                                | Apache-2.0 / EPL-2.0 (JUnit 5 engine)                                     | Test-only; never shipped in APK  |

### Proprietary Google AARs (Android Only) — **FLAGGED: AGPL-3.0-Incompatible**

The following Android dependencies (direct or transitive) are distributed under Google's proprietary **Android Software Development Kit License** (not an OSI-approved free software license and **incompatible** with unmodified `AGPL-3.0-only` distribution of compiled binaries):

| Artifact                                                                                                                                               | Direct / Transitive | License                                             | Used For                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| `com.google.firebase:firebase-analytics:22.1.2` (+ `play-services-measurement*`)                                                                       | Direct              | Android SDK License (Proprietary)                   | Opt-in onboarding/paywall analytics (disabled by default) |
| `com.google.firebase:firebase-crashlytics:19.4.1` (+ GMS transitive deps)                                                                              | Direct              | Apache-2.0 wrapper + Proprietary GMS AARs           | Opt-in release crash reporting (disabled by default)      |
| `com.google.firebase:firebase-appcheck-playintegrity:18.0.0` (+ `com.google.android.play:integrity`)                                                   | Direct              | Apache-2.0 wrapper + Proprietary Play Integrity AAR | Device attestation for guest quota protection             |
| `androidx.credentials:credentials-play-services-auth:1.5.0` + `com.google.android.libraries.identity.googleid:googleid:1.1.1` (+ `play-services-auth`) | Direct              | Android SDK License / Proprietary GMS Auth AARs     | Sign in with Google                                       |
| `com.android.billingclient:billing` (pulled by `com.revenuecat.purchases:purchases:11.2.1`)                                                            | Transitive          | Android SDK License (Proprietary)                   | Google Play in-app subscriptions                          |

#### Resolution Options (Do Not Ship Compiled AGPL-3.0 APKs Linking Proprietary AARs Without Choosing One)

1. **Option A — Dedicated `foss` Android Product Flavor (recommended for F-Droid / pure AGPL-3.0):**
   Split `clients/android` into `play` and `foss` product flavors (using a `distribution` flavor dimension) with small interface abstractions for diagnostics, billing, Google Sign-In, and App Check so the `foss` flavor compiles with **zero** Google/Firebase/Play Billing AARs (using email/password + guest auth and web/external billing where permitted).
2. **Option B — Lawyer-Reviewed AGPL-3.0 Section 7 Additional Permission:**
   If the project distributes Play Store binaries under `AGPL-3.0-only`, have qualified legal counsel draft and review a formal AGPL-3.0 Section 7 additional permission specifically authorizing linking the Android client with the enumerated Google Play Services / Firebase / Play Billing SDKs (and verify compatibility with any third-party AGPL-3.0 contributions).

---

## 2A. Go Engine Dependencies (`clients/engine`)

The engine uses the modules recorded in `go.mod` and `go.sum`; its license audit rejects copyleft dependencies. Notable direct dependencies are WireGuard's userspace implementation (MIT), Hysteria 2 (MIT), uTLS (BSD-3-Clause), gVisor (Apache-2.0), and go-winio (MIT).

Windows packages also contain the official signed Wintun 0.14.1 DLL. Wintun source is GPL-2.0, but the signed prebuilt DLL is distributed under the separate WireGuard LLC Prebuilt Binaries License included as `wintun-LICENSE.txt` beside the DLL. The packager downloads only the official archive and verifies its published SHA-256 before bundling it.

---

## 3. Swift / iOS Dependencies (`clients/ios/`)

`clients/ios` has **no third-party Swift Package Manager or CocoaPods dependencies**. It imports only Apple platform frameworks (`Combine`, `CryptoKit`, `Foundation`, `MetricKit`, `NetworkExtension`, `Security`, `SwiftUI`), which qualify as System Libraries under AGPL-3.0 Section 1.
