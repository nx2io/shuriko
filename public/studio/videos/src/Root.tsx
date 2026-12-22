import { Composition, Folder } from "remotion";
import { FounderLaunch } from "./FounderLaunch";
import { CloseScene, FreeScene, OpenScene, StepsScene, WhyScene } from "./launch/scenes";
import { INTRO_DURATION, ShurikoIntro } from "./ShurikoIntro";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="ShurikoIntro"
        component={ShurikoIntro}
        durationInFrames={INTRO_DURATION}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="FounderLaunch"
        component={FounderLaunch}
        durationInFrames={810}
        fps={30}
        width={1920}
        height={1080}
      />
      <Folder name="Launch-scenes">
        <Composition
          id="LaunchOpen"
          component={OpenScene}
          durationInFrames={120}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{
            style: {
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
        <Composition
          id="LaunchWhy"
          component={WhyScene}
          durationInFrames={150}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{
            style: {
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
        <Composition
          id="LaunchSteps"
          component={StepsScene}
          durationInFrames={240}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{
            style: {
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
        <Composition
          id="LaunchFree"
          component={FreeScene}
          durationInFrames={150}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{
            style: {
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
        <Composition
          id="LaunchClose"
          component={CloseScene}
          durationInFrames={150}
          fps={30}
          width={1920}
          height={1080}
          defaultProps={{
            style: {
              justifyContent: "center",
              alignItems: "center",
            },
          }}
        />
      </Folder>
    </>
  );
};
