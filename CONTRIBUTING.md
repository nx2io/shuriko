# Contributing to Shuriko VPN

Thank you for your interest in contributing to Shuriko VPN.

## License & SPDX Header Policy

This repository is licensed under the **GNU Affero General Public License v3.0 only** (`AGPL-3.0-only`). See [LICENSE](LICENSE) for the full text and [ADDITIONAL_TERMS.md](ADDITIONAL_TERMS.md) for the additional terms under section 7.

- By submitting a pull request, you agree that your contributions are licensed under `AGPL-3.0-only`, and you authorize KYRAZO LLC to apply the terms in [ADDITIONAL_TERMS.md](ADDITIONAL_TERMS.md) to them.
- **Additional-terms notice:** below the SPDX line in each new source file, add the two lines shown in [ADDITIONAL_TERMS.md](ADDITIONAL_TERMS.md#notice-for-source-files).
- **SPDX headers for new and substantially modified source files:** Include a standard SPDX license identifier header at the top of every **new** source file (and any file you substantially rewrite):
  - Kotlin / Swift / TypeScript / JavaScript / CSS:
    ```text
    // SPDX-License-Identifier: AGPL-3.0-only
    ```
  - Shell / YAML / Dockerfile / Properties:
    ```text
    # SPDX-License-Identifier: AGPL-3.0-only
    ```
- **Do not mass-edit existing files** solely to insert SPDX headers; add headers incrementally as files are created or substantially modified.
- **Third-party dependencies:** Any new dependency must be compatible with `AGPL-3.0-only`. Update [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) when adding, removing, or upgrading dependencies. Do **not** add dependencies under AGPL-incompatible licenses (such as the JSON License or proprietary/non-free licenses) to core modules.

## Branches

Work on `develop` and open pull requests against it. `main` is production: it changes only through a release pull request from `develop`. See [AGENTS.md](AGENTS.md).

## Development & Testing

Run the relevant test suites before opening a pull request:

```sh
# Backend, blind-token package, and end-to-end flow tests
bun test

# Shared Kotlin core and Android unit tests
cd clients && ./gradlew :core:test :android:testDevDebugUnitTest
```

## Security & Privacy Rules

- Never commit secrets, `.env` files (other than `.env.example` with placeholders), keystores, PEM private keys, `google-services.json`, or `GoogleService-Info.plist`.
- Never log client IP addresses, emails, blind tokens, or WireGuard keys.
- Never add analytics, crash reporting, or telemetry that is enabled by default.
- Review [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) when modifying authentication, blind-token signing, quota reporting, or exit-node session handling.
- Report security vulnerabilities privately following [SECURITY.md](SECURITY.md) rather than opening a public issue.
