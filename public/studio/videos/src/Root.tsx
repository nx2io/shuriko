import { Composition } from "remotion";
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
    </>
  );
};
