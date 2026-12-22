// SPDX-License-Identifier: AGPL-3.0-only
import { Audio } from "@remotion/media";
import React from "react";
import { AbsoluteFill, staticFile, Track, useVideoConfig } from "remotion";
import { CloseScene, FreeScene, OpenScene, StepsScene, WhyScene } from "./launch/scenes";
import { loadBrandFonts } from "./theme";

loadBrandFonts();

export const FounderLaunch: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: "#0B0E11" }}>
      <Track name="Scenes">
        <OpenScene
          name="Open"
          durationInFrames={4 * fps}
          style={{
            justifyContent: "center",
            alignItems: "center",
          }}
        />
        <WhyScene
          name="Why"
          from={4 * fps}
          durationInFrames={5 * fps}
          style={{
            justifyContent: "center",
            alignItems: "center",
          }}
        />
        <StepsScene
          name="How"
          from={9 * fps}
          durationInFrames={8 * fps}
          style={{
            justifyContent: "center",
            alignItems: "center",
          }}
        />
        <FreeScene
          name="Free plan"
          from={17 * fps}
          durationInFrames={5 * fps}
          style={{
            justifyContent: "center",
            alignItems: "center",
          }}
        />
        <CloseScene
          name="Close"
          from={22 * fps}
          durationInFrames={5 * fps}
          style={{
            justifyContent: "center",
            alignItems: "center",
          }}
        />
      </Track>
      <Track name="Music">
        <Audio name="Bed" src={staticFile("launch/bed.wav")} volume={0.9} />
      </Track>
      <Track name="Effects">
        <Audio name="Open hit" src={staticFile("launch/hit.wav")} volume={0.55} />
        <Audio name="Why hit" src={staticFile("launch/hit.wav")} from={4 * fps} volume={0.42} />
        <Audio name="How hit" src={staticFile("launch/hit.wav")} from={9 * fps} volume={0.42} />
        <Audio name="Step two" src={staticFile("launch/hit.wav")} from={9 * fps + 78} volume={0.26} />
        <Audio name="Step three" src={staticFile("launch/hit.wav")} from={9 * fps + 148} volume={0.26} />
        <Audio name="Free hit" src={staticFile("launch/hit.wav")} from={17 * fps} volume={0.42} />
        <Audio
          name="Close chime"
          src={staticFile("launch/chime.wav")}
          from={22 * fps}
          volume={0.7}
        />
      </Track>
    </AbsoluteFill>
  );
};
