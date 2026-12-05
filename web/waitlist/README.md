# Shuriko VPN — Web Waitlist & Store Compliance Portal (`web/waitlist`)

Modular SSR JSX waitlist, interactive Android interface preview, and Google Play Store compliance portal (`/privacy`, `/terms`, `/delete-account`, `/data-safety`) for Shuriko VPN, styled and organized with **Tailwind CSS v4** (`src/styles/main.css` -> `public/styles.css`).

Sign-ups are persisted to the Cloud Firestore `waitlist` collection via `firebase-admin` (`POST /api/waitlist`) and cached locally in `localStorage` (`shuriko_waitlist_entries_v1`) for instant pass restoration.

## Architecture (`src/`)

- **SSR JSX (`tsconfig.json` + `src/jsx/jsx-runtime.js` + `jsx-loader.mjs`)**: Compiles `.jsx` components natively in Bun or Node.js with zero external UI framework dependencies.
- **Tailwind CSS v4 (`src/styles/main.css` -> `public/styles.css`)**:
  - Uses `@import "tailwindcss";` and `@theme` tokens mapped to Shuriko's Obsidian Dark (`#0b0e11`) and Alabaster Light (`#f5f7f9`) design variables (`--canvas`, `--surface`, `--crimson`, `--emerald`, `--radius-inner`, `--radius-card`, `--radius-section`).
- **Modular Client Hooks (`src/client.js` -> `public/app.js`)**:
  - Bundled via `scripts/build.mjs` from modular hooks in `src/` so `public/app.js` stays in sync with `src/`.
- **Server Routes (`server.mjs` + `src/infra/`)**:
  - `GET /` & `GET /index.html`: Live SSR waitlist & Android simulator page.
  - `GET /privacy`, `GET /terms`, `GET /delete-account`, `GET /data-safety`: Live SSR Google Play Store compliance pages.
  - `GET /healthz`: Readiness endpoint (`{"ok":true}`).
  - `GET /api/waitlist/stats`: Live reservation count from the Firestore `waitlist` collection.
  - `POST /api/waitlist`: Validates email, honeypot, and per-IP rate limits, and stores reservations in Firestore (`waitlist/{emailHash}`).
  - `POST /api/account-deletion`: Purges waitlist records and logs or executes account deletion requests (`account_deletion_requests`).
- **Feature-Based Folder Structure**:
  - `src/styles/main.css` (Tailwind v4 theme tokens, fonts, and component rules)
  - `src/features/waitlist/` (`WaitlistHeroSection.jsx`, `WaitlistForm.jsx`, `ReservationPass.jsx`, `SpecPillarGrid.jsx`, `useWaitlistForm.js`)
  - `src/features/simulator/` (`SimulatorSection.jsx`, `EnsoDial.jsx`, `TelemetryDeck.jsx`, `SimulatorOverlays.jsx`, `useSimulator.js`)
  - `src/features/trust-walkthrough/` (`BlindWalkthroughSection.jsx`, `WalkthroughStepCard.jsx`, `useBlindWalkthrough.js`)
  - `src/features/architecture-faq/` (`ArchitectureExplorerSection.jsx`, `ZeroLogSpecGrid.jsx`, `ThreatModelTable.jsx`, `FaqAccordionList.jsx`)
  - `src/features/legal/` (`LegalCompliancePage.jsx`, `PrivacyPolicyContent.jsx`, `TermsOfUseContent.jsx`, `AccountDeletionContent.jsx`, `DataSafetyContent.jsx`, `useLegalCompliance.js`)
  - `src/hooks/` (`useTheme.js`, `useTabs.js`, `useSmoothScrollNavigation.js`)

## Build & Run Locally

```sh
bun run --filter @vpn/waitlist build
bun run --filter @vpn/waitlist test
bun run dev:waitlist
```

The server serves the rendered JSX pages and `web/waitlist/public` assets at `http://127.0.0.1:4000`.

From the repo root, `bun run dev:waitlist` does the same serve and refreshes the open tab. It rebuilds `public/styles.css` and `public/app.js` when CSS or client source under `src/` changes. A JSX save restarts the process after that rebuild, then the tab reloads. Production still serves the built files in `public/` with no reload script.
