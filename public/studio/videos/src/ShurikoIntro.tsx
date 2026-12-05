// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import { PatternBackground } from "./components/Brand";
import { FeaturesScene } from "./scenes/FeaturesScene";
import { HowItWorksScene } from "./scenes/HowItWorksScene";
import { IntroScene } from "./scenes/IntroScene";
import { OutroScene } from "./scenes/OutroScene";
import { PlatformsScene } from "./scenes/PlatformsScene";
import { ProblemScene } from "./scenes/ProblemScene";
import { loadBrandFonts } from "./theme";

loadBrandFonts();

export const SCENES = [
  { name: "Intro", duration: 120, component: IntroScene },
  { name: "Problem", duration: 150, component: ProblemScene },
  { name: "How it works", duration: 270, component: HowItWorksScene },
  { name: "Features", duration: 180, component: FeaturesScene },
  { name: "Platforms", duration: 120, component: PlatformsScene },
  { name: "Outro", duration: 150, component: OutroScene },
] as const;

export const INTRO_DURATION = SCENES.reduce((sum, s) => sum + s.duration, 0);

export const ShurikoIntro: React.FC = () => {
  const frame = useCurrentFrame();
  let from = 0;
  return (
    <AbsoluteFill style={{ backgroundColor: "#0F1317" }}>
      <PatternBackground drift={frame * 0.4} />
      {SCENES.map(({ name, duration, component: Scene }) => {
        const start = from;
        from += duration;
        return (
          <Sequence key={name} name={name} from={start} durationInFrames={duration}>
            <Scene />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
