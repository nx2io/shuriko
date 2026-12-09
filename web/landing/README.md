# Shuriko VPN — Commercial Landing Page (`web/landing`)

Customer-facing SSR commercial landing page for **Shuriko VPN** built on **Bun.js (`Bun.serve()` + React 19 `renderToReadableStream`)**, **TypeScript**, and **Tailwind CSS v4 (`@tailwindcss/cli`)**. Styled with Shuriko's **Sumi-e** dark and **Washi** light palettes, `Space Grotesk` + `Plus Jakarta Sans` typography, and pure CSS/SVG interactive showcases.

## Architecture & Visual Stack

| Library / System                             | Role                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `tailwindcss` (`@tailwindcss/cli`)           | Tailwind CSS v4 utilities plus `@layer components` spacing-system primitives (`--space-2xs` through `--space-3xl`) |
| `gsap` + `gsap/ScrollTrigger`                | Smooth hero reveals and scroll choreography (bypassed when `prefers-reduced-motion: reduce`)                       |
| `lenis`                                      | Smooth inertial wheel scrolling synced to `ScrollTrigger.update`                                                   |
| `framer-motion`                              | Component transitions: mobile nav drawer, privacy stepper, OS download tabs, pricing cadence toggle, FAQ accordion |
| `animejs` (`v4`)                             | Viewport counters, map connection arcs, comparison row reveals, and pricing interpolation                          |
| `d3-geo` + `topojson-client` + `world-atlas` | Interactive Natural Earth 110m vector world map (`geoNaturalEarth1`) with 10 global server regions                 |

## Spacing System (`src/styles/main.css`)

- Root spacing scale tokens (`--space-2xs: 2px` through `--space-3xl: 64px`) are defined unconditionally on `:root` for both light and dark themes.
- Interactive primitives (`.btn-lg`, `.btn-md`, `.btn-tab`, `.btn-sm`, `.btn-icon`, `.segmented-track`, `.badge-pill`, `.bento-card`) live inside `@layer components` so responsive Tailwind utilities (`hidden`, `sm:inline-flex`, `w-full`) always take precedence.

## Commands

Run inside `/home/nxion/The Forge/Projects/shuriko/web/landing` (using Bun 1.4.4):

```sh
bun run build:css
bun run build:client
bun run build
bun run start
bun test ./test/landing.test.ts
```
