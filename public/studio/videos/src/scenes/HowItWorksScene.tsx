// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import { CheckIcon, DeviceIcon, GlobeIcon, ServerIcon } from "../components/Icons";
import { Rise, SceneFade, useEnter } from "../components/Scene";
import { COLORS, FONT_BODY, FONT_DISPLAY } from "../theme";

const DEVICE = { x: 380, y: 670 };
const SIGNER = { x: 960, y: 540 };
const EXIT = { x: 1540, y: 670 };

// Timeline (frames within this scene)
const T = {
  tokenIn: 20,
  blind: 36,
  toSigner: [52, 88] as const,
  stamp: 96,
  toDevice: [118, 150] as const,
  unblind: 158,
  toExit: [176, 210] as const,
  verified: 214,
};

const STEPS: { from: number; num: string; text: React.ReactNode }[] = [
  { from: 0, num: "01", text: "Your device creates a connection token and blinds it." },
  {
    from: T.toSigner[0],
    num: "02",
    text: (
      <>
        The account server signs it — <b style={{ color: COLORS.textPrimary }}>without seeing it</b>.
      </>
    ),
  },
  { from: T.unblind - 8, num: "03", text: "Your device unblinds the signed token." },
  {
    from: T.toExit[0] + 12,
    num: "04",
    text: (
      <>
        The exit node verifies it —{" "}
        <b style={{ color: COLORS.textPrimary }}>without knowing who you are</b>.
      </>
    ),
  },
];

const Node: React.FC<{
  pos: { x: number; y: number };
  icon: React.ReactNode;
  label: string;
  sub: string;
  delay: number;
  active?: boolean;
  accent?: string;
}> = ({ pos, icon, label, sub, delay, active, accent = COLORS.crimson }) => {
  const p = useEnter(delay);
  return (
    <div
      style={{
        position: "absolute",
        left: pos.x - 230,
        top: pos.y - 90,
        width: 460,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        opacity: p,
        transform: `scale(${0.8 + 0.2 * p})`,
      }}
    >
      <div
        style={{
          width: 180,
          height: 180,
          borderRadius: 40,
          backgroundColor: COLORS.surface,
          border: `3px solid ${active ? accent : COLORS.surfaceHighest}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </div>
      <div
        style={{
          marginTop: 24,
          fontFamily: FONT_DISPLAY,
          fontWeight: 700,
          fontSize: 40,
          color: COLORS.textPrimary,
        }}
      >
        {label}
      </div>
      <div style={{ fontFamily: FONT_BODY, fontSize: 28, color: COLORS.textSecondary }}>{sub}</div>
    </div>
  );
};

const ease = { easing: Easing.inOut(Easing.cubic), extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const tokenPosition = (frame: number) => {
  const lift = 190;
  const x = interpolate(
    frame,
    [T.toSigner[0], T.toSigner[1], T.toDevice[0], T.toDevice[1], T.toExit[0], T.toExit[1]],
    [DEVICE.x, SIGNER.x, SIGNER.x, DEVICE.x, DEVICE.x, EXIT.x],
    ease,
  );
  const y = interpolate(
    frame,
    [T.toSigner[0], T.toSigner[1], T.toDevice[0], T.toDevice[1], T.toExit[0], T.toExit[1]],
    [DEVICE.y, SIGNER.y, SIGNER.y, DEVICE.y, DEVICE.y, EXIT.y],
    ease,
  );
  return { x, y: y - lift };
};

const SCRAMBLE = "▚▞▙▟▛▜";

const Token: React.FC = () => {
  const frame = useCurrentFrame();
  const appear = useEnter(T.tokenIn, 14);
  const stamp = useEnter(T.stamp, 12);
  const { x, y } = tokenPosition(frame);

  const blinded = frame >= T.blind && frame < T.unblind;
  const verified = frame >= T.verified;
  const label = blinded
    ? Array.from({ length: 6 }, (_, i) => SCRAMBLE[(i + Math.floor(frame / 3)) % SCRAMBLE.length]).join("")
    : "TOKEN";
  const border = verified ? COLORS.emerald : blinded ? COLORS.crimson : COLORS.textSecondary;
  const signed = frame >= T.stamp;

  return (
    <div
      style={{
        position: "absolute",
        left: x - 120,
        top: y - 38,
        width: 240,
        height: 76,
        borderRadius: 38,
        backgroundColor: COLORS.surfaceHigh,
        border: `3px ${blinded ? "dashed" : "solid"} ${border}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        opacity: appear,
        transform: `scale(${appear})`,
      }}
    >
      <span
        style={{
          fontFamily: FONT_DISPLAY,
          fontWeight: 700,
          fontSize: 32,
          letterSpacing: "0.12em",
          color: blinded ? COLORS.crimsonBright : COLORS.textPrimary,
        }}
      >
        {label}
      </span>
      {signed ? (
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: verified ? COLORS.emerald : COLORS.crimson,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            transform: `scale(${stamp})`,
          }}
        >
          <CheckIcon size={30} color={COLORS.canvas} />
        </div>
      ) : null}
    </div>
  );
};

const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom: 110, height: 70 }}>
      {STEPS.map((s, i) => {
        const next = STEPS[i + 1]?.from ?? 100000;
        const opacity = Math.min(
          interpolate(frame, [s.from, s.from + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          interpolate(frame, [next - 8, next], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
        );
        return (
          <div
            key={s.num}
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: 24,
              opacity,
              transform: `translateY(${(1 - opacity) * 16}px)`,
            }}
          >
            <span
              style={{
                fontFamily: FONT_DISPLAY,
                fontWeight: 700,
                fontSize: 40,
                color: COLORS.crimson,
              }}
            >
              {s.num}
            </span>
            <span style={{ fontFamily: FONT_BODY, fontWeight: 500, fontSize: 40, color: COLORS.textSecondary }}>
              {s.text}
            </span>
          </div>
        );
      })}
    </div>
  );
};

export const HowItWorksScene: React.FC = () => {
  const frame = useCurrentFrame();
  const atSigner = frame >= T.toSigner[1] - 4 && frame < T.toDevice[0] + 6;
  const verified = frame >= T.verified;

  return (
    <SceneFade>
      <AbsoluteFill>
        <div
          style={{
            position: "absolute",
            top: 90,
            width: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <Rise>
            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontWeight: 600,
                fontSize: 30,
                letterSpacing: "0.22em",
                color: COLORS.crimson,
              }}
            >
              RFC 9474 · BLIND SIGNATURES
            </div>
          </Rise>
          <Rise delay={6} style={{ marginTop: 18 }}>
            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontWeight: 700,
                fontSize: 72,
                color: COLORS.textPrimary,
              }}
            >
              Pay as yourself. Connect as no one.
            </div>
          </Rise>
        </div>

        <Node
          pos={DEVICE}
          delay={8}
          icon={<DeviceIcon size={96} color={COLORS.textPrimary} />}
          label="Your device"
          sub="Blinds & unblinds"
          active={frame >= T.blind && frame < T.toSigner[0] + 4}
        />
        <Node
          pos={SIGNER}
          delay={12}
          icon={<ServerIcon size={96} color={COLORS.textPrimary} />}
          label="Account server"
          sub="Knows you, not your token"
          active={atSigner}
        />
        <Node
          pos={EXIT}
          delay={16}
          icon={<GlobeIcon size={96} color={verified ? COLORS.emerald : COLORS.textPrimary} />}
          label={verified ? "Connected" : "Exit node"}
          sub="Knows the token, not you"
          active={verified}
          accent={COLORS.emerald}
        />

        <Token />
        <Captions />
      </AbsoluteFill>
    </SceneFade>
  );
};
