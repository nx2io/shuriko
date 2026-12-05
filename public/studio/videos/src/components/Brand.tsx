// SPDX-License-Identifier: AGPL-3.0-only
import React from "react";
import { AbsoluteFill } from "remotion";
import { COLORS, FONT_DISPLAY } from "../theme";

// Exact path from public/logos/symbol-red.svg (viewBox 227 220 1476 1476).
const SYMBOL_PATH =
  "M777.0 700.0C880.0 585.0 930.0 430.0 965.0 220.0C1000.0 430.0 1050.0 585.0 1157.0 700.0L1157.6 700.6C1136.6 706.4 1114.0 721.1 1095.5 743.1C1060.7 784.6 1053.8 836.1 1080.0 858.1C1106.2 880.1 1155.7 864.3 1190.5 822.9C1206.5 803.8 1216.6 782.7 1220.3 763.3L1222.0 765.0L1219.8 766.7L1223.0 770.0C1338.0 873.0 1493.0 923.0 1703.0 958.0C1493.0 993.0 1338.0 1043.0 1223.0 1150.0L1222.4 1150.6C1216.6 1129.6 1201.9 1107.0 1179.9 1088.5C1138.4 1053.7 1086.9 1046.8 1064.9 1073.0C1042.9 1099.2 1058.7 1148.7 1100.1 1183.5C1119.2 1199.5 1140.3 1209.6 1159.7 1213.3L1158.0 1215.0L1156.3 1212.8L1153.0 1216.0C1050.0 1331.0 1000.0 1486.0 965.0 1696.0C930.0 1486.0 880.0 1331.0 773.0 1216.0L772.4 1215.4C793.4 1209.6 816.0 1194.9 834.5 1172.9C869.3 1131.4 876.2 1079.9 850.0 1057.9C823.8 1035.9 774.3 1051.7 739.5 1093.1C723.5 1112.2 713.4 1133.3 709.7 1152.7L708.0 1151.0L710.2 1149.3L707.0 1146.0C592.0 1043.0 437.0 993.0 227.0 958.0C437.0 923.0 592.0 873.0 707.0 766.0L707.6 765.4C713.4 786.4 728.1 809.0 750.1 827.5C791.6 862.3 843.1 869.2 865.1 843.0C887.1 816.8 871.3 767.3 829.9 732.5C810.8 716.5 789.7 706.4 770.3 702.7L772.0 701.0L773.7 703.2ZM1068.0 958.0C1068.0 901.1 1021.9 855.0 965.0 855.0C908.1 855.0 862.0 901.1 862.0 958.0C862.0 1014.9 908.1 1061.0 965.0 1061.0C1021.9 1061.0 1068.0 1014.9 1068.0 958.0Z";

export const ShurikoSymbol: React.FC<{
  size: number;
  color?: string;
  rotation?: number;
  style?: React.CSSProperties;
}> = ({ size, color = COLORS.crimsonLogo, rotation = 0, style }) => (
  <svg
    viewBox="227 220 1476 1476"
    width={size}
    height={size}
    style={{ transform: `rotate(${rotation}deg)`, ...style }}
  >
    <path fill={color} fillRule="evenodd" d={SYMBOL_PATH} />
  </svg>
);

export const Wordmark: React.FC<{ fontSize: number; style?: React.CSSProperties }> = ({
  fontSize,
  style,
}) => (
  <div
    style={{
      fontFamily: FONT_DISPLAY,
      fontSize,
      lineHeight: 1,
      display: "flex",
      gap: fontSize * 0.28,
      ...style,
    }}
  >
    <span style={{ fontWeight: 700, color: COLORS.textPrimary, letterSpacing: "0.04em" }}>
      SHURIKO
    </span>
    <span style={{ fontWeight: 500, color: COLORS.crimson }}>VPN</span>
  </div>
);

// Flat, zero-glow asanoha (hemp-leaf) lattice, ported from public/studio/tokens.mjs.
const asanohaPath = (size: number) => {
  const w = size;
  const h = size * Math.sqrt(3);
  const hw = w / 2;
  const hh = h / 2;
  const y1 = h / 6;
  const y2 = h / 3;
  const y4 = (2 * h) / 3;
  const y5 = (5 * h) / 6;
  const lines = [
    [0, 0, hw, hh], [w, 0, hw, hh], [0, h, hw, hh], [w, h, hw, hh],
    [0, 0, 0, h], [hw, 0, hw, h], [w, 0, w, h], [0, hh, w, hh],
    [0, 0, hw, y1], [w, 0, hw, y1], [hw, 0, hw, y1], [0, hh, hw, y1], [w, hh, hw, y1],
    [0, h, hw, y5], [w, h, hw, y5], [hw, h, hw, y5], [0, hh, hw, y5], [w, hh, hw, y5],
    [0, y2, hw, hh], [0, y2, 0, hh], [0, y2, hw, 0],
    [w, y2, hw, hh], [w, y2, w, hh], [w, y2, hw, 0],
    [0, y4, hw, hh], [0, y4, 0, hh], [0, y4, hw, h],
    [w, y4, hw, hh], [w, y4, w, hh], [w, y4, hw, h],
  ];
  return {
    w,
    h,
    d: lines
      .map(([x1, ya, x2, yb]) => `M${x1.toFixed(2)} ${ya.toFixed(2)}L${x2.toFixed(2)} ${yb.toFixed(2)}`)
      .join(" "),
  };
};

export const PatternBackground: React.FC<{ drift?: number }> = ({ drift = 0 }) => {
  const { w, h, d } = asanohaPath(144);
  return (
    <AbsoluteFill style={{ backgroundColor: COLORS.surfaceLow }}>
      <svg width="100%" height="100%">
        <defs>
          <pattern
            id="asanoha"
            width={w}
            height={h}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${drift % w} ${(drift * 0.5) % h})`}
          >
            <path
              d={d}
              fill="none"
              stroke={COLORS.patternLine}
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#asanoha)" />
      </svg>
    </AbsoluteFill>
  );
};
