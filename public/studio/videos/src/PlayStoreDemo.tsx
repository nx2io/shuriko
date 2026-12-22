// SPDX-License-Identifier: AGPL-3.0-only
// Google Play — BIND_VPN_SERVICE Declaration Video
// 16:9 · 1920×1080 · 30fps · ~75 seconds (2250 frames)
// Slide-based presentation explaining what BIND_VPN_SERVICE is,
// why Shuriko uses it, and that VPN is the app's core functionality.
import React from "react";
import {
  AbsoluteFill,
  interpolate,
  Sequence,
  useCurrentFrame,
} from "remotion";
import { PatternBackground, ShurikoSymbol, Wordmark } from "./components/Brand";
import { Rise, SceneFade, useEnter } from "./components/Scene";
import { COLORS, FONT_BODY, FONT_DISPLAY, loadBrandFonts } from "./theme";

loadBrandFonts();

// ─── Timing ──────────────────────────────────────────────────────────────────
// Slide             from   dur   cum    Script timestamp
// S1 Title           0     90    90    0:00–3:00
// S2 WhatIsApp       90   120   210    3:00–7:00
// S3 WhatIsVPN      210   120   330    7:00–11:00
// S4 WhyPermission  330   150   480    11:00–16:00
// S5 HowUsed        480   150   630    16:00–21:00
// S6 Policy         630   120   750    21:00–25:00
// S7 Outro          750    75   825    25:00–27.5s
// Total: 825 frames = 27.5 seconds
export const PLAY_STORE_DEMO_DURATION = 825;
export const PLAY_STORE_DEMO_FPS = 30;

// ─── Shared helpers ───────────────────────────────────────────────────────────
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// A labelled slide header with eyebrow + headline
const SlideHeader: React.FC<{
  eyebrow: string;
  headline: React.ReactNode;
  sub?: string;
}> = ({ eyebrow, headline, sub }) => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-start",
      gap: 18,
    }}
  >
    <Rise>
      <div
        style={{
          fontFamily: FONT_DISPLAY,
          fontWeight: 600,
          fontSize: 28,
          letterSpacing: "0.22em",
          color: COLORS.crimson,
          textTransform: "uppercase",
        }}
      >
        {eyebrow}
      </div>
    </Rise>
    <Rise delay={6}>
      <div
        style={{
          fontFamily: FONT_DISPLAY,
          fontWeight: 700,
          fontSize: 76,
          color: COLORS.textPrimary,
          lineHeight: 1.08,
          maxWidth: 1400,
        }}
      >
        {headline}
      </div>
    </Rise>
    {sub && (
      <Rise delay={14}>
        <div
          style={{
            fontFamily: FONT_BODY,
            fontWeight: 500,
            fontSize: 36,
            color: COLORS.textSecondary,
            lineHeight: 1.5,
            maxWidth: 1200,
            marginTop: 8,
          }}
        >
          {sub}
        </div>
      </Rise>
    )}
  </div>
);

// A single bullet row
const Bullet: React.FC<{ delay?: number; accent?: string; children: React.ReactNode }> = ({
  delay = 0,
  accent = COLORS.crimson,
  children,
}) => (
  <Rise delay={delay}>
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 24,
      }}
    >
      <div
        style={{
          marginTop: 10,
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: accent,
          flexShrink: 0,
        }}
      />
      <div
        style={{
          fontFamily: FONT_BODY,
          fontWeight: 500,
          fontSize: 36,
          color: COLORS.textSecondary,
          lineHeight: 1.5,
          maxWidth: 1300,
        }}
      >
        {children}
      </div>
    </div>
  </Rise>
);

// A highlighted code/permission badge
const PermBadge: React.FC<{ delay?: number }> = ({ delay = 0 }) => (
  <Rise delay={delay}>
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 18,
        padding: "18px 36px",
        background: COLORS.surfaceHigh,
        border: `2px solid ${COLORS.crimson}55`,
        borderRadius: 18,
        marginTop: 8,
      }}
    >
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke={COLORS.crimson} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
        <rect x="6" y="10" width="12" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
      <span
        style={{
          fontFamily: FONT_DISPLAY,
          fontWeight: 700,
          fontSize: 32,
          color: COLORS.textPrimary,
          letterSpacing: "0.04em",
        }}
      >
        android.permission.BIND_VPN_SERVICE
      </span>
    </div>
  </Rise>
);

// A green "checkmark" highlight row
const Check: React.FC<{ delay?: number; children: React.ReactNode }> = ({ delay = 0, children }) => (
  <Bullet delay={delay} accent={COLORS.emerald}>
    <span style={{ color: COLORS.textPrimary, fontWeight: 600 }}>{children}</span>
  </Bullet>
);

// ─── Slide 1 — Title ─────────────────────────────────────────────────────────
const TitleSlide: React.FC = () => {
  const frame = useCurrentFrame();
  const spin = useEnter(0, 16);
  const settle = useEnter(0, 220);
  const rotation = interpolate(spin, [0, 1], [-540, 0]);
  const opacity = useFadeScene();

  return (
    <SceneFade>
      <AbsoluteFill
        style={{
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: 32,
          opacity,
        }}
      >
        <ShurikoSymbol
          size={180}
          style={{ transform: `scale(${settle}) rotate(${rotation + frame * 0.08}deg)` }}
        />
        <div style={{ opacity: settle }}>
          <Wordmark fontSize={96} />
        </div>
        <Rise delay={22}>
          <div
            style={{
              fontFamily: FONT_BODY,
              fontWeight: 500,
              fontSize: 42,
              color: COLORS.textSecondary,
              letterSpacing: "0.02em",
            }}
          >
            BIND_VPN_SERVICE — Permission Declaration
          </div>
        </Rise>
        <Rise delay={34}>
          <div
            style={{
              fontFamily: FONT_BODY,
              fontWeight: 400,
              fontSize: 30,
              color: COLORS.textMuted,
            }}
          >
            Submitted for Google Play policy review
          </div>
        </Rise>
      </AbsoluteFill>
    </SceneFade>
  );
};

// ─── Slide 2 — What is Shuriko? ───────────────────────────────────────────────
const WhatIsAppSlide: React.FC = () => (
  <SceneFade>
    <AbsoluteFill style={{ padding: "90px 140px", flexDirection: "column", justifyContent: "center", gap: 48 }}>
      <SlideHeader
        eyebrow="About the app"
        headline={<>Shuriko is a <span style={{ color: COLORS.crimson }}>WireGuard VPN</span> application.</>}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 16 }}>
        <Bullet delay={18}>
          Shuriko is a full-featured VPN client. Its <strong style={{ color: COLORS.textPrimary }}>sole purpose</strong> is to create an encrypted, private tunnel between the user's device and a remote exit server.
        </Bullet>
        <Bullet delay={28}>
          It supports <strong style={{ color: COLORS.textPrimary }}>WireGuard</strong>, <strong style={{ color: COLORS.textPrimary }}>Hysteria 2</strong>, and <strong style={{ color: COLORS.textPrimary }}>VLESS/REALITY</strong> protocols — all standard VPN transport layers.
        </Bullet>
        <Bullet delay={38}>
          There are no secondary features that exist independently of VPN. Every screen, every setting, and every API call in the app exists to establish, monitor, or manage the VPN tunnel.
        </Bullet>
      </div>
    </AbsoluteFill>
  </SceneFade>
);

// ─── Slide 3 — What is BIND_VPN_SERVICE? ─────────────────────────────────────
const WhatIsVpnSlide: React.FC = () => (
  <SceneFade>
    <AbsoluteFill style={{ padding: "90px 140px", flexDirection: "column", justifyContent: "center", gap: 48 }}>
      <SlideHeader
        eyebrow="Android permission"
        headline={<>What is <span style={{ color: COLORS.crimson }}>BIND_VPN_SERVICE</span>?</>}
      />
      <PermBadge delay={18} />
      <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 8 }}>
        <Bullet delay={28}>
          Android's <strong style={{ color: COLORS.textPrimary }}>VpnService</strong> API is the only official mechanism for a device-level, full-traffic VPN tunnel on Android. Any app that creates a secure tunnel must extend this class.
        </Bullet>
        <Bullet delay={38}>
          The <code style={{ fontFamily: FONT_DISPLAY, color: COLORS.textPrimary }}>BIND_VPN_SERVICE</code> permission is required by the Android operating system to bind to and control a <code style={{ fontFamily: FONT_DISPLAY, color: COLORS.textPrimary }}>VpnService</code> component. It is declared automatically alongside any <code style={{ fontFamily: FONT_DISPLAY, color: COLORS.textPrimary }}>VpnService</code> subclass registered in the manifest.
        </Bullet>
        <Bullet delay={48}>
          Without this permission, Android will not allow the app to create a TUN interface — the virtual network adapter that routes device traffic through the tunnel.
        </Bullet>
      </div>
    </AbsoluteFill>
  </SceneFade>
);

// ─── Slide 4 — Why does Shuriko need it? ─────────────────────────────────────
const WhyPermissionSlide: React.FC = () => (
  <SceneFade>
    <AbsoluteFill style={{ padding: "90px 140px", flexDirection: "column", justifyContent: "center", gap: 48 }}>
      <SlideHeader
        eyebrow="Why we use it"
        headline={<>VPN is the app's <span style={{ color: COLORS.crimson }}>core functionality</span>.</>}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 16 }}>
        <Check delay={18}>
          Shuriko's <strong>ShurikoVpnService</strong> extends <strong>android.net.VpnService</strong> to own the TUN interface and route all device traffic through an encrypted WireGuard or multi-protocol tunnel.
        </Check>
        <Check delay={30}>
          The service implements an <strong>atomic zero-gap TUN replacement</strong> — the new TUN fd is established before the old one is closed, so there is never an unprotected leak window when switching servers.
        </Check>
        <Check delay={42}>
          A <strong>kill-switch lockdown mode</strong> routes all IPv4/IPv6 traffic and DNS into a blackhole when the tunnel drops, preventing any leaks while the app recovers a new session token.
        </Check>
        <Check delay={54}>
          The app also registers <strong>GoBackend$VpnService</strong> (from the WireGuard Android library) which independently requires BIND_VPN_SERVICE.
        </Check>
      </div>
    </AbsoluteFill>
  </SceneFade>
);

// ─── Slide 5 — How it is used in-app ─────────────────────────────────────────
// Visual: a simple flow diagram — Device → VPN Service → Exit Node
const FLOW_NODES = [
  { label: "User Device", sub: "Android TUN fd", icon: "M8 2h8v4H8zM4 6h16v2H4zM6 20V8h12v12H6z", color: COLORS.textPrimary },
  { label: "ShurikoVpnService", sub: "BIND_VPN_SERVICE", icon: "M12 2l3 7h7l-5.5 4 2 7L12 16l-6.5 4 2-7L2 9h7z", color: COLORS.crimson },
  { label: "Exit Server", sub: "WireGuard / VLESS", icon: "M3 12h18M3 6h18M3 18h18", color: COLORS.emerald },
];

const FlowDiagram: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 0,
        marginTop: 24,
      }}
    >
      {FLOW_NODES.map((node, i) => {
        const p = useEnter(16 + i * 14, 200);
        return (
          <React.Fragment key={node.label}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 16,
                opacity: p,
                transform: `translateY(${(1 - p) * 24}px)`,
              }}
            >
              <div
                style={{
                  width: 110,
                  height: 110,
                  borderRadius: 28,
                  background: COLORS.surfaceHigh,
                  border: `3px solid ${node.color}55`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke={node.color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
                  <path d={node.icon} />
                </svg>
              </div>
              <div style={{ textAlign: "center" }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 30, color: COLORS.textPrimary }}>
                  {node.label}
                </div>
                <div style={{ fontFamily: FONT_BODY, fontSize: 24, color: COLORS.textSecondary, marginTop: 4 }}>
                  {node.sub}
                </div>
              </div>
            </div>
            {i < FLOW_NODES.length - 1 && (
              <div
                style={{
                  flex: 1,
                  height: 3,
                  background: `linear-gradient(90deg, ${FLOW_NODES[i].color}99, ${FLOW_NODES[i + 1].color}99)`,
                  margin: "0 20px",
                  marginBottom: 60,
                  opacity: interpolate(frame, [24 + i * 14, 36 + i * 14], [0, 1], clamp),
                }}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};

const HowUsedSlide: React.FC = () => (
  <SceneFade>
    <AbsoluteFill style={{ padding: "90px 140px", flexDirection: "column", justifyContent: "center", gap: 40 }}>
      <SlideHeader
        eyebrow="How it's used"
        headline={<>Device traffic routes through <span style={{ color: COLORS.crimson }}>VpnService</span>.</>}
      />
      <FlowDiagram />
      <div style={{ display: "flex", flexDirection: "column", gap: 22, marginTop: 8 }}>
        <Bullet delay={52}>
          The user opens the app and taps <strong style={{ color: COLORS.textPrimary }}>Connect</strong>. Android shows the system VPN permission dialog.
        </Bullet>
        <Bullet delay={62}>
          Once granted, <strong style={{ color: COLORS.textPrimary }}>ShurikoVpnService</strong> establishes a TUN interface and all device traffic is encrypted and tunnelled to the chosen exit server.
        </Bullet>
      </div>
    </AbsoluteFill>
  </SceneFade>
);

// ─── Slide 6 — Policy compliance ─────────────────────────────────────────────
const PolicySlide: React.FC = () => (
  <SceneFade>
    <AbsoluteFill style={{ padding: "90px 140px", flexDirection: "column", justifyContent: "center", gap: 48 }}>
      <SlideHeader
        eyebrow="Policy compliance"
        headline={<>Shuriko <span style={{ color: COLORS.emerald }}>meets</span> the permitted-use requirements.</>}
      />
      <div style={{ display: "flex", flexDirection: "column", gap: 28, marginTop: 16 }}>
        <Check delay={18}>
          VPN <strong>is</strong> the core functionality — the app does nothing else.
        </Check>
        <Check delay={30}>
          The service creates a secure device-level tunnel to a remote server — exactly the permitted use described in the Google Play policy.
        </Check>
        <Check delay={42}>
          The app does <strong>not</strong> use the VPN service for ad injection, traffic interception for analytics, parental controls, or any purpose beyond user-initiated encrypted tunnelling.
        </Check>
        <Check delay={54}>
          The app is open-source (AGPL-3.0). The full VpnService implementation is publicly auditable at the repository linked in the Play Console listing.
        </Check>
      </div>
    </AbsoluteFill>
  </SceneFade>
);

// ─── Slide 7 — Outro ──────────────────────────────────────────────────────────
const OutroSlide: React.FC = () => {
  const p = useEnter(6, 220);
  return (
    <SceneFade>
      <AbsoluteFill
        style={{
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: 24,
        }}
      >
        <ShurikoSymbol size={140} style={{ transform: `scale(${p})` }} />
        <div style={{ opacity: p }}>
          <Wordmark fontSize={80} />
        </div>
        <Rise delay={18}>
          <div
            style={{
              fontFamily: FONT_BODY,
              fontWeight: 500,
              fontSize: 36,
              color: COLORS.textSecondary,
              marginTop: 8,
            }}
          >
            WireGuard VPN — BIND_VPN_SERVICE is essential and legitimate.
          </div>
        </Rise>
        <Rise delay={30}>
          <div
            style={{
              padding: "14px 40px",
              border: `2px solid ${COLORS.emerald}55`,
              borderRadius: 14,
              fontFamily: FONT_DISPLAY,
              fontWeight: 600,
              fontSize: 28,
              color: COLORS.emerald,
              letterSpacing: "0.06em",
              marginTop: 8,
            }}
          >
            VPN IS CORE FUNCTIONALITY
          </div>
        </Rise>
      </AbsoluteFill>
    </SceneFade>
  );
};

// ─── useFadeScene ─────────────────────────────────────────────────────────────
// Not actually used as a hook for the outer canvas — just a plain opacity. Kept
// here as a placeholder; actual fade is handled by SceneFade inside each slide.
function useFadeScene() {
  return 1;
}

// ─── Root composition ─────────────────────────────────────────────────────────
export const PlayStoreDemo: React.FC = () => (
  <AbsoluteFill style={{ background: COLORS.canvas }}>
    {/* <PatternBackground /> */}
    <Sequence name="Title" from={0} durationInFrames={90}>
      <TitleSlide />
    </Sequence>
    <Sequence name="WhatIsApp" from={90} durationInFrames={120}>
      <WhatIsAppSlide />
    </Sequence>
    <Sequence name="WhatIsVPN" from={210} durationInFrames={120}>
      <WhatIsVpnSlide />
    </Sequence>
    <Sequence name="WhyPermission" from={330} durationInFrames={150}>
      <WhyPermissionSlide />
    </Sequence>
    <Sequence name="HowUsed" from={480} durationInFrames={150}>
      <HowUsedSlide />
    </Sequence>
    <Sequence name="Policy" from={630} durationInFrames={120}>
      <PolicySlide />
    </Sequence>
    <Sequence name="Outro" from={750} durationInFrames={75}>
      <OutroSlide />
    </Sequence>
  </AbsoluteFill>
);
