// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill } from "remotion";
import { BoltIcon, ChipIcon, CodeIcon, EyeOffIcon, GiftIcon, TokenIcon } from "../components/Icons";
import { Rise, SceneFade } from "../components/Scene";
import { COLORS, FONT_BODY, FONT_DISPLAY } from "../theme";

const FEATURES: { icon: React.ReactNode; title: string; body: string }[] = [
  { icon: <BoltIcon />, title: "WireGuard®", body: "Fast, modern tunnel protocol" },
  { icon: <TokenIcon />, title: "Blind tokens", body: "Billing and sessions kept apart" },
  { icon: <ChipIcon />, title: "RAM-only peers", body: "Exit nodes forget on restart" },
  { icon: <EyeOffIcon />, title: "No DNS logs", body: "Local resolver, logging off" },
  { icon: <GiftIcon />, title: "2 GB free", body: "Every month, ad-free" },
  { icon: <CodeIcon />, title: "Open source", body: "AGPL-3.0 — read every line" },
];

export const FeaturesScene: React.FC = () => (
  <SceneFade>
    <AbsoluteFill style={{ alignItems: "center", paddingTop: 120 }}>
      <Rise>
        <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 84, color: COLORS.textPrimary }}>
          Built for privacy. <span style={{ color: COLORS.crimson }}>Built to be fast.</span>
        </div>
      </Rise>
      <div
        style={{
          marginTop: 90,
          display: "grid",
          gridTemplateColumns: "repeat(3, 540px)",
          gap: 36,
        }}
      >
        {FEATURES.map((f, i) => (
          <Rise key={f.title} delay={10 + i * 6}>
            <div
              style={{
                height: 260,
                padding: "40px 44px",
                borderRadius: 28,
                backgroundColor: COLORS.surface,
                border: `2px solid ${COLORS.surfaceHighest}`,
                display: "flex",
                flexDirection: "column",
                gap: 16,
                boxSizing: "border-box",
              }}
            >
              {f.icon}
              <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 44, color: COLORS.textPrimary }}>
                {f.title}
              </div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 30, color: COLORS.textSecondary }}>{f.body}</div>
            </div>
          </Rise>
        ))}
      </div>
    </AbsoluteFill>
  </SceneFade>
);
