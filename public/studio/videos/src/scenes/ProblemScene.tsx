// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { GlobeIcon, UserIcon } from "../components/Icons";
import { Rise, SceneFade, useEnter } from "../components/Scene";
import { COLORS, FONT_BODY, FONT_DISPLAY } from "../theme";

const BREAK_AT = 78;

const InfoCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  lines: string[];
  delay: number;
}> = ({ icon, title, lines, delay }) => (
  <Rise delay={delay}>
    <div
      style={{
        width: 520,
        padding: "44px 48px",
        borderRadius: 28,
        backgroundColor: COLORS.surface,
        border: `2px solid ${COLORS.surfaceHighest}`,
        display: "flex",
        flexDirection: "column",
        gap: 18,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        {icon}
        <div
          style={{
            fontFamily: FONT_DISPLAY,
            fontWeight: 700,
            fontSize: 46,
            color: COLORS.textPrimary,
          }}
        >
          {title}
        </div>
      </div>
      {lines.map((l) => (
        <div
          key={l}
          style={{ fontFamily: FONT_BODY, fontSize: 32, color: COLORS.textSecondary }}
        >
          {l}
        </div>
      ))}
    </div>
  </Rise>
);

export const ProblemScene: React.FC = () => {
  const frame = useCurrentFrame();
  const draw = useEnter(28);
  const broken = useEnter(BREAK_AT, 14);
  const gap = interpolate(broken, [0, 1], [0, 90]);
  const linkColor = frame < BREAK_AT ? COLORS.amber : COLORS.crimson;

  const firstHeadline = interpolate(frame, [BREAK_AT - 8, BREAK_AT + 4], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const secondHeadline = interpolate(frame, [BREAK_AT, BREAK_AT + 12], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const headline: React.CSSProperties = {
    position: "absolute",
    width: "100%",
    textAlign: "center",
    fontFamily: FONT_DISPLAY,
    fontWeight: 700,
    fontSize: 84,
    color: COLORS.textPrimary,
  };

  const halfWidth = 140 * draw;

  return (
    <SceneFade>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 150 }}>
        <div style={{ position: "relative", width: "100%", height: 110 }}>
          <div style={{ ...headline, opacity: firstHeadline }}>
            Most VPNs can <span style={{ color: COLORS.amber }}>link</span> you to your traffic.
          </div>
          <div style={{ ...headline, opacity: secondHeadline }}>
            Shuriko <span style={{ color: COLORS.crimson }}>breaks</span> that link.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", marginTop: 130 }}>
          <InfoCard
            delay={8}
            icon={<UserIcon size={60} color={COLORS.textPrimary} />}
            title="Your account"
            lines={["Email & payment", "Subscription status"]}
          />
          <div
            style={{
              width: 340,
              height: 40,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap,
            }}
          >
            <div
              style={{
                width: halfWidth,
                height: 6,
                borderRadius: 3,
                backgroundColor: linkColor,
                transform: `rotate(${-14 * broken}deg)`,
              }}
            />
            <div
              style={{
                width: halfWidth,
                height: 6,
                borderRadius: 3,
                backgroundColor: linkColor,
                transform: `rotate(${14 * broken}deg)`,
              }}
            />
          </div>
          <InfoCard
            delay={16}
            icon={<GlobeIcon size={60} color={COLORS.textPrimary} />}
            title="Your traffic"
            lines={["VPN session", "Exit node connection"]}
          />
        </div>
      </AbsoluteFill>
    </SceneFade>
  );
};
