// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill } from "remotion";
import { Rise, SceneFade } from "../components/Scene";
import { COLORS, FONT_BODY, FONT_DISPLAY } from "../theme";

const PLATFORMS = ["Android", "iOS", "Windows", "macOS", "Linux"];

export const PlatformsScene: React.FC = () => (
  <SceneFade>
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
      <Rise>
        <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 96, color: COLORS.textPrimary }}>
          One account. <span style={{ color: COLORS.crimson }}>Every device.</span>
        </div>
      </Rise>
      <div style={{ display: "flex", gap: 32, marginTop: 90 }}>
        {PLATFORMS.map((p, i) => (
          <Rise key={p} delay={10 + i * 5}>
            <div
              style={{
                padding: "28px 52px",
                borderRadius: 999,
                backgroundColor: COLORS.surface,
                border: `2px solid ${COLORS.surfaceHighest}`,
                fontFamily: FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 48,
                color: COLORS.textPrimary,
              }}
            >
              {p}
            </div>
          </Rise>
        ))}
      </div>
      <Rise delay={42} style={{ marginTop: 80 }}>
        <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 38, color: COLORS.textSecondary }}>
          Sign in with email, Google — or stay a Guest.
        </div>
      </Rise>
    </AbsoluteFill>
  </SceneFade>
);
