// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { ShurikoSymbol, Wordmark } from "../components/Brand";
import { Rise, SceneFade, useEnter } from "../components/Scene";
import { COLORS, FONT_BODY } from "../theme";

export const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const spin = useEnter(0, 22);
  const rotation = interpolate(spin, [0, 1], [-360, 0]) + frame * 0.2;

  return (
    <SceneFade fadeOut={false}>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 56 }}>
          <ShurikoSymbol size={220} style={{ transform: `scale(${spin}) rotate(${rotation}deg)` }} />
          <Rise delay={10} distance={0}>
            <Wordmark fontSize={150} />
          </Rise>
        </div>
        <Rise delay={24} style={{ marginTop: 72 }}>
          <div
            style={{
              fontFamily: FONT_BODY,
              fontWeight: 600,
              fontSize: 54,
              color: COLORS.textPrimary,
            }}
          >
            Your account. Your traffic. <span style={{ color: COLORS.crimson }}>Never linked.</span>
          </div>
        </Rise>
        <Rise delay={40} style={{ marginTop: 40 }}>
          <div style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 34, color: COLORS.textSecondary }}>
            Start free — 2 GB every month
          </div>
        </Rise>
      </AbsoluteFill>
    </SceneFade>
  );
};
