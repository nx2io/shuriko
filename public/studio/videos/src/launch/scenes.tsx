// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { Easing, Interactive, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ShurikoSymbol, Wordmark } from "../components/Brand";

const fade = {
  extrapolateLeft: "clamp" as const,
  extrapolateRight: "clamp" as const,
  easing: Easing.bezier(0.16, 1, 0.3, 1),
};

const OpenInner: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <>
      <Interactive.Div
        name="Open card"
        style={{
          width: 1600,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 28,
          opacity: interpolate(frame, [0, 12, durationInFrames - 12, durationInFrames], [0, 1, 1, 0], fade),
          translate: interpolate(frame, [0, 16], ["0px 28px", "0px 0px"], fade),
        }}
      >
        <Interactive.Div
          name="Open kicker"
          style={{
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 600,
            fontSize: 36,
            letterSpacing: "0.22em",
            color: "#D93829",
          }}
        >
          TODAY
        </Interactive.Div>
        <Interactive.Div
          name="Open line"
          style={{
            fontFamily: "Space Grotesk",
            fontWeight: 700,
            fontSize: 128,
            lineHeight: 1.02,
            color: "#F0F4F8",
          }}
        >
          I shipped a VPN.
        </Interactive.Div>
      </Interactive.Div>
    </>
  );
};

export const OpenScene = Interactive.create({
  Component: OpenInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
  },
});

const WhyInner: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <>
      <Interactive.Div
        name="Why card"
        style={{
          width: 1680,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 20,
          opacity: interpolate(frame, [0, 12, durationInFrames - 12, durationInFrames], [0, 1, 1, 0], fade),
        }}
      >
        <Interactive.Div
          name="Why kicker"
          style={{
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 600,
            fontSize: 36,
            letterSpacing: "0.22em",
            color: "#D93829",
            marginBottom: 8,
          }}
        >
          THE POINT
        </Interactive.Div>
        <Interactive.Div
          name="Why line"
          style={{
            fontFamily: "Space Grotesk",
            fontWeight: 700,
            fontSize: 104,
            lineHeight: 1.05,
            color: "#F0F4F8",
            opacity: interpolate(frame, [6, 18], [0, 1], fade),
            translate: interpolate(frame, [6, 20], ["0px 24px", "0px 0px"], fade),
          }}
        >
          It checks your plan.
        </Interactive.Div>
        <Interactive.Div
          name="Why follow"
          style={{
            fontFamily: "Space Grotesk",
            fontWeight: 500,
            fontSize: 72,
            lineHeight: 1.1,
            color: "#8292A0",
            opacity: interpolate(frame, [28, 42], [0, 1], fade),
            translate: interpolate(frame, [28, 44], ["0px 24px", "0px 0px"], fade),
          }}
        >
          Then it forgets who you are.
        </Interactive.Div>
      </Interactive.Div>
    </>
  );
};

export const WhyScene = Interactive.create({
  Component: WhyInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
  },
});

const StepsInner: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <>
      <Interactive.Div
        name="Steps card"
        style={{
          width: 1560,
          display: "flex",
          flexDirection: "column",
          gap: 28,
          opacity: interpolate(frame, [0, 10, durationInFrames - 12, durationInFrames], [0, 1, 1, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          }),
        }}
      >
        <Interactive.Div
          name="Steps kicker"
          style={{
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 600,
            fontSize: 32,
            letterSpacing: "0.22em",
            color: "#D93829",
          }}
        >
          HOW
        </Interactive.Div>
        <Interactive.Div
          name="Step one"
          style={{
            display: "flex",
            gap: 28,
            alignItems: "flex-start",
            opacity: interpolate(frame, [8, 22], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
            translate: interpolate(frame, [8, 24], ["0px 22px", "0px 0px"], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
          }}
        >
          <Interactive.Div
            name="Step one index"
            style={{
              width: 110,
              fontFamily: "Space Grotesk",
              fontWeight: 700,
              fontSize: 48,
              color: "#D93829",
            }}
          >
            01
          </Interactive.Div>
          <Interactive.Div
            name="Step one line"
            style={{
              flex: 1,
              fontFamily: "Plus Jakarta Sans",
              fontWeight: 500,
              fontSize: 44,
              lineHeight: 1.25,
              color: "#F0F4F8",
            }}
          >
            Your device seals a connection pass.
          </Interactive.Div>
        </Interactive.Div>
        <Interactive.Div
          name="Step two"
          style={{
            display: "flex",
            gap: 28,
            alignItems: "flex-start",
            opacity: interpolate(frame, [78, 92], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
            translate: interpolate(frame, [78, 94], ["0px 22px", "0px 0px"], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
          }}
        >
          <Interactive.Div
            name="Step two index"
            style={{
              width: 110,
              fontFamily: "Space Grotesk",
              fontWeight: 700,
              fontSize: 48,
              color: "#D93829",
            }}
          >
            02
          </Interactive.Div>
          <Interactive.Div
            name="Step two line"
            style={{
              flex: 1,
              fontFamily: "Plus Jakarta Sans",
              fontWeight: 500,
              fontSize: 44,
              lineHeight: 1.25,
              color: "#F0F4F8",
            }}
          >
            Shuriko signs the seal, and never sees the pass.
          </Interactive.Div>
        </Interactive.Div>
        <Interactive.Div
          name="Step three"
          style={{
            display: "flex",
            gap: 28,
            alignItems: "flex-start",
            opacity: interpolate(frame, [148, 162], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
            translate: interpolate(frame, [148, 164], ["0px 22px", "0px 0px"], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            }),
          }}
        >
          <Interactive.Div
            name="Step three index"
            style={{
              width: 110,
              fontFamily: "Space Grotesk",
              fontWeight: 700,
              fontSize: 48,
              color: "#D93829",
            }}
          >
            03
          </Interactive.Div>
          <Interactive.Div
            name="Step three line"
            style={{
              flex: 1,
              fontFamily: "Plus Jakarta Sans",
              fontWeight: 500,
              fontSize: 44,
              lineHeight: 1.25,
              color: "#F0F4F8",
            }}
          >
            A RAM-only server opens the tunnel. No user database.
          </Interactive.Div>
        </Interactive.Div>
      </Interactive.Div>
    </>
  );
};

export const StepsScene = Interactive.create({
  Component: StepsInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
  },
});

const FreeInner: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <>
      <Interactive.Div
        name="Free card"
        style={{
          width: 1600,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 16,
          opacity: interpolate(frame, [0, 12, durationInFrames - 12, durationInFrames], [0, 1, 1, 0], fade),
        }}
      >
        <Interactive.Div
          name="Free kicker"
          style={{
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 600,
            fontSize: 36,
            letterSpacing: "0.22em",
            color: "#D93829",
            marginBottom: 8,
          }}
        >
          THE FREE PLAN
        </Interactive.Div>
        <Interactive.Div
          name="Free line"
          style={{
            fontFamily: "Space Grotesk",
            fontWeight: 700,
            fontSize: 96,
            lineHeight: 1.05,
            color: "#F0F4F8",
            opacity: interpolate(frame, [8, 20], [0, 1], fade),
          }}
        >
          Same privacy.
        </Interactive.Div>
        <Interactive.Div
          name="Free amount"
          style={{
            fontFamily: "Space Grotesk",
            fontWeight: 700,
            fontSize: 96,
            lineHeight: 1.05,
            color: "#F0F4F8",
            opacity: interpolate(frame, [16, 28], [0, 1], fade),
          }}
        >
          5 GB a month.
        </Interactive.Div>
        <Interactive.Div
          name="Free detail"
          style={{
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 500,
            fontSize: 44,
            lineHeight: 1.3,
            color: "#8292A0",
            opacity: interpolate(frame, [26, 40], [0, 1], fade),
          }}
        >
          No ads. No email. No credit card.
        </Interactive.Div>
      </Interactive.Div>
    </>
  );
};

export const FreeScene = Interactive.create({
  Component: FreeInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
  },
});

const CloseInner: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <>
      <Interactive.Div
        name="Close card"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          gap: 28,
          opacity: interpolate(frame, [0, 14, durationInFrames - 10, durationInFrames], [0, 1, 1, 1], fade),
          translate: interpolate(frame, [0, 18], ["0px 20px", "0px 0px"], fade),
        }}
      >
        <Interactive.Div
          name="Close kicker"
          style={{
            fontFamily: "Plus Jakarta Sans",
            fontWeight: 600,
            fontSize: 32,
            letterSpacing: "0.22em",
            color: "#D93829",
          }}
        >
          IT'S LIVE
        </Interactive.Div>
        <ShurikoSymbol size={180} />
        <Wordmark fontSize={80} />
        <Interactive.Div
          name="Close url"
          style={{
            marginTop: 8,
            fontFamily: "Space Grotesk",
            fontWeight: 500,
            fontSize: 52,
            color: "#F0F4F8",
            opacity: interpolate(frame, [18, 32], [0, 1], fade),
          }}
        >
          shuriko.cc
        </Interactive.Div>
      </Interactive.Div>
    </>
  );
};

export const CloseScene = Interactive.create({
  Component: CloseInner,
  layout: "absolute-fill",
  schema: {
    ...Interactive.backgroundSchema,
  },
});
