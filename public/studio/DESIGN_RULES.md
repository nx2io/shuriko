# Shuriko VPN — Brand, Color & Design Rules (`public/studio`)

Single source of truth for all generated marketing images, banners, store graphics, and studio videos under `public/`. Programmatic tokens live in [`tokens.mjs`](tokens.mjs).

---

## 1. Color System (Obsidian & Crimson)

### Dark Theme (Primary — Obsidian)
| Token | Hex | Usage |
| --- | --- | --- |
| `canvas` | `#0B0E11` | Primary dark background |
| `surfaceLow` | `#0F1317` | Deep cards & dark pattern base |
| `surface` | `#13181D` | Elevated surfaces |
| `surfaceHigh` | `#1A2128` | Interactive containers |
| `surfaceHighest` | `#232C35` | Highlighted states |
| `patternLine` | `#1E242D` | Subtle dark-on-dark `asanoha` / `seigaiha` stroke |
| `crimson` | `#D93829` | Primary brand accent |
| `crimsonLogo` | `#CC392B` | Official vector mark fill (`symbol-red.svg`) |
| `crimsonBright` | `#FF4D3D` | High-contrast accent / badges |
| `emerald` | `#00E676` | Protected / connected / verified status |
| `amber` | `#FFAB00` | Warnings / quota notices |
| `textPrimary` | `#F0F4F8` | Primary headings & wordmark (`SHURIKO`) |
| `textSecondary` | `#8292A0` | Subtitles & metadata |
| `textMuted` | `#52616E` | Fine print / subtle dividers |

### Light Theme (Washi / Paper)
| Token | Hex | Usage |
| --- | --- | --- |
| `canvas` | `#F5F7F9` | UI light background |
| `washiBg` | `#F5F1E8` | Warm paper marketing background |
| `washiLine` | `#E5E1D8` | Subtle light `asanoha` / `seigaiha` stroke |
| `crimson` | `#C5281A` | Primary accent on light backgrounds |
| `textPrimary` | `#10151A` | Primary headings & wordmark |
| `textSecondary` | `#4A5968` | Subtitles & body copy |

---

## 2. Typography

All studio generators **must** load the repository's bundled TrueType fonts from `web/waitlist/public/fonts/`:

| Role | Font Family | Weights | Usage |
| --- | --- | --- | --- |
| **Display / Wordmark** | `Space Grotesk` | `500`, `600`, `700` | `SHURIKO VPN` wordmark, hero headlines, technical badges |
| **Body / Subtitle** | `Plus Jakarta Sans` | `400`, `500`, `600`, `700` | Subtitles, descriptions, UI captions |

- **Wordmark lockup:** `SHURIKO` in `Space Grotesk` Bold (`700`, `textPrimary`, slight tracking `+0.04em`) paired with `VPN` in `Space Grotesk` Medium (`500`, `crimson`).

---

## 3. Logo Usage (`public/logos/`)

Always source the symbol directly from `public/logos/` (never redraw approximate shapes):
- `public/logos/symbol-red.svg` — Default on dark (`#0B0E11`–`#0F1317`) and light (`#F5F1E8`–`#FFFFFF`) canvases.
- `public/logos/symbol-white.svg` — Monochrome on dark or crimson backgrounds.
- `public/logos/symbol-black.svg` — Monochrome on light backgrounds.
- **Clearspace:** Maintain at least `0.25 × symbolHeight` clearspace around the mark.
- **No distortion:** Preserve the native square aspect ratio (`viewBox="227 220 1476 1476"`).

---

## 4. Geometric Patterns & Visual Discipline

- **Approved patterns:** Japanese `asanoha` (hemp-leaf geometric lattice) and `seigaiha` (concentric ocean waves).
- **Strict Zero-Glow Rule:**
  - **No radial glow, spotlight, bloom, or colored vignette** behind logos, text, or patterns.
  - Background color and pattern stroke opacity must remain **completely flat and uniform** across the entire canvas.
- **Subtlety:** Pattern strokes must stay low-contrast (`#1E242D` on `#0F1317` for dark; `#E5E1D8` on `#F5F1E8` for light) so typography and the crimson symbol remain the sole focal point.

---

## 5. Export Specifications

| Asset | Aspect Ratio | Resolution | Format | Generator |
| --- | --- | --- | --- | --- |
| GitHub / README Banner | `3:1` | `3840 × 1280` (4K) | Lossless PNG | `bun public/studio/images/generate-banner.mjs` |
| Landscape Wallpapers | `16:9` | `3840 × 2160` (4K) | Lossless PNG | `public/marketing/shuriko_*_16x9.png` |
| Portrait / Story Wallpapers | `9:16` | `2160 × 3840` (4K) | Lossless PNG | `public/marketing/shuriko_*_9x16.png` |
