# Multiplatform Clients Workspace (`clients/`)

All five Shuriko VPN client platforms (**Android, Windows, Linux, macOS, and iOS**) and their Gradle build configurations live inside `/clients`, keeping the monorepo root `/` and `/backend` cleanly separated.

## 1. Directory Structure (`/clients`)

```
clients/
├── settings.gradle.kts      # Registers :core, :desktop and (when an SDK is available) :android
├── gradle.properties        # Gradle properties scoped to /clients
├── gradlew                  # Gradle wrapper (run everything from /clients)
├── local.properties         # Local SDK path; gitignored, never committed
├── core/                    # Shared Kotlin/JVM core (:core)
│   └── src/                 # BlindToken (RSAPBSSA-SHA384-PSS), WgKeyPair (X25519),
│                            # ConnectPolicy, WireGuardShared, DesktopWgCliDriver,
│                            # DesktopVpnClient, StripeBillingParser
├── android/                 # Android Jetpack Compose App (:android)
│   ├── playstore/           # Google Play Store listing & icon assets
│   └── src/                 # Android UI, WgTunnel (VpnService), StripeBilling
├── desktop/                 # Windows, Linux & macOS Compose Multiplatform App (:desktop)
│   └── src/                 # Main.kt (System Tray) & DesktopComposeUi.kt
└── ios/                     # Native SwiftUI iOS App + NetworkExtension
    └── ShurikoVpnIos/       # ShurikoVpnIosApp.swift, ShurikoIosVpnManager.swift,
                             # BlindTokenIos.swift, PacketTunnelProvider.swift
```

`:core` is a plain Kotlin/JVM library, so it is consumed by both `:android` and
`:desktop`. The old `:token-client` module was merged into `:core`; the packages
(`dev.shuriko.vpn.token`, `dev.shuriko.vpn.connect`, `dev.shuriko.vpn.desktop`) are
unchanged.

## 2. Prerequisites

- JDK 17+ (the wrapper is pinned to Gradle 9.1.0; `gradle/gradle-daemon-jvm.properties`
  selects Java 21).
- Android SDK for `:android`. Point Gradle at it with **either** `local.properties`
  or `ANDROID_HOME`:

  ```properties
  # clients/local.properties
  sdk.dir=/path/to/Android/Sdk
  ```

  Do not set `ANDROID_HOME` and `ANDROID_SDK_ROOT` to different paths; AGP refuses to
  configure the Android module when they disagree.

Do **not** run Gradle with `sudo`. The desktop app elevates only the WireGuard
commands it needs (`pkexec`/`osascript`), and root-owned build output breaks later runs.

## 3. Platform Targets & Native WireGuard Drivers

| Platform        | Folder / Module                | UI Framework          | Tunnel Driver                                                                                                     | Billing Flow                                                           |
| :-------------- | :----------------------------- | :-------------------- | :---------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| **Shared Core** | `clients/core` (`:core`)       | Headless Kotlin       | `WireGuardShared` + `DesktopWgCliDriver`                                                                          | `StripeBillingParser`                                                  |
| **Android**     | `clients/android` (`:android`) | Jetpack Compose       | `WgTunnel` (`com.wireguard.android:tunnel` + `VpnService`)                                                        | `StripeBilling` (`/v1/billing/stripe/checkout` + `/v1/billing/status`) |
| **Windows**     | `clients/desktop` (`:desktop`) | Compose Multiplatform | `DesktopWgCliDriver` (`wireguard.exe /installtunnelservice` + `wg.exe show`)                                      | `DesktopVpnClient.launchStripeCheckout()`                              |
| **Linux**       | `clients/desktop` (`:desktop`) | Compose Multiplatform | `DesktopWgCliDriver` (`pkexec wg-quick up/down` + `wg show` with `0600` shredded `.conf`)                         | `DesktopVpnClient.launchStripeCheckout()`                              |
| **macOS**       | `clients/desktop` (`:desktop`) | Compose Multiplatform | `DesktopWgCliDriver` (`/opt/homebrew/bin/wg-quick` or `/usr/local/bin/wg-quick` + `osascript` elevation fallback) | `DesktopVpnClient.launchStripeCheckout()`                              |
| **iOS**         | `clients/ios/ShurikoVpnIos`    | Native SwiftUI        | `PacketTunnelProvider` (`NEPacketTunnelProvider` + `NETunnelProviderManager`)                                     | `ShurikoIosVpnManager.createStripeCheckoutUrl()`                       |

## 4. Build, Test & Package Commands

Run from the monorepo root:

```bash
# Shared core unit tests (BlindToken, connect policy, WireGuard config)
bun run core:test

# Android test app on a phone connected by cable: builds the Go engine, then builds and installs
# the app. It lists anything missing (Go, Android Studio, NDK, phone) before it starts.
bun run app:install:dev

# Android debug APK only. It has the Go engine only if one is already in clients/android/libs.
bun run app:assemble:dev

# Android production release App Bundle (.aab), APK, and device install.
# app:install:prod installs the release-signed prod APK (same upload key and v1–v4 schemes as the AAB).
bun run app:bundle:prod
bun run app:release:prod
bun run app:install:prod

# Launch the Compose Desktop GUI on Windows, Linux, or macOS
bun run desktop:run

# Package native desktop installers (.msi/.exe on Windows, .deb/.rpm on Linux, .dmg on macOS)
bun run desktop:package
```

Or directly from `clients/`:

```bash
cd clients
./gradlew :core:test
./gradlew :android:assembleDevDebug
./gradlew :android:installDevDebug
./gradlew :android:bundleProdRelease
./gradlew :android:installProdRelease
./gradlew :desktop:run
./gradlew :desktop:packageDistributionForCurrentOS
```

The `dev` app talks to the live API and does not need `google-services.json`. Sign in with an email
and password: the live API accepts Android guests only from the Google Play version (App Check).

The Android app has `dev` and `prod` flavors, so `./gradlew :android:assembleDebug` or `:android:bundleRelease`
builds both; use `:android:bundleProdRelease` (or `bun run app:bundle:prod`) to build the production Google Play bundle at:
`clients/android/build/outputs/bundle/prodRelease/android-prod-release.aab`.

Release signing reads `KEYSTORE_PATH`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, and `KEY_PASSWORD` from environment variables, `clients/.env`, or `-P` Gradle properties (`keystorePath`, `keystorePassword`, `keyAlias`, `keyPassword`). When unset, release builds remain unsigned for local R8 verification and print a prominent warning banner.

## 5. Blind-token vectors

`packages/token/src/vector.test.ts` writes the shared test vector to
`clients/core/src/test/resources/vector.json`. Run it before `:core:test` when the
token format changes:

```bash
bun test packages/token
cd clients && ./gradlew :core:test
```
