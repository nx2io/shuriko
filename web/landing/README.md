# Shuriko VPN — Marketing Landing Page (`web/landing`)

Award-grade SSR marketing landing page for Shuriko VPN built on **Bun.js (`Bun.serve()` + React 19 `renderToReadableStream`)**, **TypeScript**, and **Tailwind CSS v4 (`@tailwindcss/cli`)**. Visual tokens (`Sumi-e` dark & `Washi` light palettes, shoji corner radii `6px–24px`, `Space Grotesk` + `Plus Jakarta Sans` + mono typography, and real cropped client exports in AVIF/WebP) match `clients/android`, `clients/desktop`, and `clients/ios` 1:1.

## Libraries Used

| Library                                      | Role                                                                                                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gsap` + `gsap/ScrollTrigger`                | Hero word-split reveal, scroll parallax, pinned 3-step blind-signature scroll story, mockup tilt, and magnetic button pull                                                                   |
| `lenis`                                      | Smooth inertial wheel scrolling synced to `ScrollTrigger.update` via `gsap.ticker`                                                                                                           |
| `framer-motion`                              | Component UI transitions only: mobile nav drawer, step formula swaps, OS platform tabs (`layoutId`), pricing cadence pill, and FAQ accordion                                                 |
| `animejs` (`v4`)                             | Micro-interactions: viewport number counters, map connection arc drawing & ring pulses, sequential comparison row stagger & self-drawing check marks, and monthly/yearly price interpolation |
| `three` + `@react-three/fiber`               | Lazy-loaded (`React.lazy` + code-split ESM chunk) 3D relay globe in Hero with `<GlobeErrorBoundary>` and `<DeviceMockupPicture name="globe-fallback" />` static fallback                     |
| `d3-geo` + `topojson-client` + `world-atlas` | Public Natural Earth 110m TopoJSON world map (`geoNaturalEarth1`) with projected `[lon, lat]` markers and great-circle GeoJSON connection arcs                                               |

## Where Each Animation Lives & How to Tweak Timings

1. **Smooth Scroll (`src/hooks/useLenisGsap.ts`)**:
    - Adjust wheel inertia via `lerp: 0.095` inside `new Lenis({ ... })` and anchor scroll speed via `lenis.scrollTo(dest, { duration: 1.05 })`.
    - Automatically bypassed when `prefers-reduced-motion: reduce` is enabled.
2. **Smart Navbar (`src/components/Navbar.tsx`)**:
    - Shrinks past hero at `currentY > 520`; hides on downward scroll (`delta > 6 && currentY > 140`) and reveals on upward scroll (`delta < -5`).
3. **Hero Split-Text, Parallax & Magnetic CTAs (`src/components/HeroShowcase.tsx`, `src/components/MagneticButton.tsx`, `src/components/RelayGlobe3D.tsx`)**:
    - Word reveal speed: `duration: 0.72, stagger: 0.065` on `[data-hero-word]`.
    - Parallax scrub speeds: `[data-hero-phone]` (`yPercent: -9`), `[data-chip-fast]` (`-42`), `[data-chip-mid]` (`-24`), `[data-chip-slow]` (`22`).
    - Magnetic pull strength: `strength = 0.28` and GSAP `quickTo` `duration: 0.45` in `MagneticButton.tsx`.
    - 3D Globe spin speed: `delta * 0.16` in `RelayGlobe3D.tsx`.
4. **Stats Bar Counters (`src/components/TrustStrip.tsx`)**:
    - `animejs` counter duration (`duration: 1150, delay: idx * 70, ease: 'outExpo'`) and card stagger (`stagger(70)`).
5. **Pinned Core Breakthrough Scroll Story (`src/components/WhyBlindSection.tsx`)**:
    - Desktop (`>= 1024px` via `gsap.matchMedia()`): adjust pin scroll distance with `end: '+=1650'` and scrub smoothing with `scrub: 0.4`. Mobile (`< 1024px`) and reduced-motion automatically use the non-pinned interactive stepper.
6. **Feature Mockup Tilt & Self-Typing Boot Guard (`src/components/FeatureShowcase.tsx`)**:
    - Mockup tilt angles: `rotateZ: -3 -> 1.5` / `3 -> -1.5` and `yPercent: 8 -> -8`.
    - Terminal typing speed: character interval `18ms` and line pause `170ms` in `BootGuardTerminal`.
7. **Global Network Map (`src/components/GlobalNetworkMap.tsx`)**:
    - Arc draw speed: `duration: 720, delay: stagger(80)`. Marker pulse loop: `duration: 1900, scale: [1, 2.1]`.
8. **Comparison Check-Draw & Pricing Counter (`src/components/ComparisonSection.tsx`, `src/components/PricingSection.tsx`)**:
    - Row stagger & SVG check-mark draw (`createDrawable`): `stagger(80)` and `duration: 520`.
    - Monthly/Yearly price counter tween: `duration: 420` in `PricingSection.tsx`.

## Commands

Run from the repository root:

```sh
bun run build:landing
bun run dev:landing
bun run start:landing
bun run --filter @vpn/landing test
```
