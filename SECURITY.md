# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities, cryptographic flaws, privacy leaks, or infrastructure misconfigurations.

Report vulnerabilities privately through either of the following channels:

1. **GitHub Security Advisories (preferred):** Use the repository's **Security → Advisories → Report a vulnerability** form to open a private draft advisory directly with the maintainers.
2. **Email:** Send an encrypted or plain-text report to **`security@shuriko.dev`** with the subject prefix `[SECURITY]`.

### What to Include

- Affected component and commit hash or release version (`backend/api`, `backend/node-agent`, `packages/token`, `clients/*`, `web/landing`, `infra`).
- Clear reproduction steps or a minimal proof of concept.
- Security or privacy impact assessment (for example: token linkability, replay, privilege escalation, or secret exposure).

## Response Timeline

- **Acknowledgment:** Within **48 hours** of receiving your report.
- **Initial triage & severity assessment:** Within **7 calendar days**.
- **Fix & coordinated disclosure:** We aim to patch confirmed Critical and High issues within **14–30 days** and coordinate public disclosure within **90 days** (or earlier once a fix is deployed and released).

## Scope

In scope:

- Blind-signature cryptography (`packages/token`, `clients/core`, `clients/ios`) — unforgeability, unlinkability, replay/double-spend, and key-handling flaws.
- Control plane (`backend/api`) and exit node agent (`backend/node-agent`) — authentication, authorization, rate limiting, and unintended persistence or exposure of user metadata.
- Clients (`clients/android`, `clients/desktop`, `clients/ios`) — WireGuard tunnel configuration, kill switch, credential storage, and opt-in diagnostics enforcement.
- Deployment templates (`infra/`) and landing/compliance portal (`web/landing`).

Out of scope:

- Findings in third-party hosted services (Firebase, Google Play, Apple App Store, Stripe, RevenueCat) that do not stem from Shuriko's integration.
- Denial-of-service attacks requiring volumetric network flooding.
- Known architectural limitations already documented in [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Independent Review Status

This codebase has **not** undergone an independent third-party security review. Treat all cryptographic and privacy properties as unverified by external assessors until a formal public assessment report is published.
