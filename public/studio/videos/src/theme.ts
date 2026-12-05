// SPDX-License-Identifier: AGPL-3.0-only
// Brand tokens mirrored from public/studio/DESIGN_RULES.md (Obsidian & Crimson).
import { continueRender, delayRender, staticFile } from "remotion";

export const COLORS = {
  canvas: "#0B0E11",
  surfaceLow: "#0F1317",
  surface: "#13181D",
  surfaceHigh: "#1A2128",
  surfaceHighest: "#232C35",
  patternLine: "#1E242D",
  crimson: "#D93829",
  crimsonLogo: "#CC392B",
  crimsonBright: "#FF4D3D",
  emerald: "#00E676",
  amber: "#FFAB00",
  textPrimary: "#F0F4F8",
  textSecondary: "#8292A0",
  textMuted: "#52616E",
} as const;

export const FONT_DISPLAY = "Space Grotesk";
export const FONT_BODY = "Plus Jakarta Sans";

const FONT_FILES: { family: string; file: string; weight: string }[] = [
  { family: FONT_DISPLAY, file: "fonts/space_grotesk.ttf", weight: "400" },
  { family: FONT_DISPLAY, file: "fonts/space_grotesk_medium.ttf", weight: "500" },
  { family: FONT_DISPLAY, file: "fonts/space_grotesk_semibold.ttf", weight: "600" },
  { family: FONT_DISPLAY, file: "fonts/space_grotesk_bold.ttf", weight: "700" },
  { family: FONT_BODY, file: "fonts/plus_jakarta_sans.ttf", weight: "400" },
  { family: FONT_BODY, file: "fonts/plus_jakarta_sans_medium.ttf", weight: "500" },
  { family: FONT_BODY, file: "fonts/plus_jakarta_sans_semibold.ttf", weight: "600" },
  { family: FONT_BODY, file: "fonts/plus_jakarta_sans_bold.ttf", weight: "700" },
];

let fontsLoaded = false;

export const loadBrandFonts = () => {
  if (fontsLoaded || typeof document === "undefined") {
    return;
  }
  fontsLoaded = true;
  const handle = delayRender("Loading brand fonts");
  Promise.all(
    FONT_FILES.map(async ({ family, file, weight }) => {
      const face = new FontFace(family, `url(${staticFile(file)})`, { weight });
      await face.load();
      document.fonts.add(face);
    }),
  )
    .then(() => continueRender(handle))
    .catch((err) => {
      console.error(err);
      continueRender(handle);
    });
};
