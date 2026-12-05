// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { ShurikoSymbol, Wordmark } from "../components/Brand";
import { Rise, SceneFade, useEnter } from "../components/Scene";
import { COLORS, FONT_BODY } from "../theme";

export const IntroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const spin = useEnter(0, 18);
  const settle = useEnter(0, 200);
  const rotation = interpolate(spin, [0, 1], [-720, 0]);
  const lineWidth = interpolate(useEnter(38), [0, 1], [0, 520]);

  return (
    <SceneFade>
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <ShurikoSymbol
            size={300}
            style={{ transform: `scale(${settle}) rotate(${rotation + frame * 0.15}deg)` }}
          />
          <Rise delay={22} style={{ marginTop: 64 }}>
            <Wordmark fontSize={132} />
          </Rise>
          <div
            style={{
              width: lineWidth,
              height: 4,
              backgroundColor: COLORS.crimson,
              marginTop: 36,
              borderRadius: 2,
            }}
          />
          <Rise delay={46} style={{ marginTop: 36 }}>
            <div
              style={{
                fontFamily: FONT_BODY,
                fontWeight: 500,
                fontSize: 46,
                color: COLORS.textSecondary,
                letterSpacing: "0.02em",
              }}
            >
              The unlinkable WireGuard VPN
            </div>
          </Rise>
        </div>
      </AbsoluteFill>
    </SceneFade>
  );
};
