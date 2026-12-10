// SPDX-License-Identifier: AGPL-3.0-only

export interface LogoSvgData {
    viewBox: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    inner: string;
}

export interface ThemePalette {
    canvas: string;
    surface: string;
    patternLine: string;
    crimson: string;
    crimsonLogo: string;
    crimsonBright: string;
    emerald: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    border: string;
}

export declare const REPO_ROOT: string;
export declare const PUBLIC_DIR: string;
export declare const LOGOS_DIR: string;
export declare const MARKETING_DIR: string;
export declare const FONTS_DIR: string;
export declare const FONT_FILES: string[];

export declare const FONTS: {
    display: string;
    sans: string;
};

export declare const COLORS: {
    dark: ThemePalette;
    light: ThemePalette;
};

export declare function loadLogoSvg(variant?: 'red' | 'white' | 'black'): Promise<LogoSvgData>;
export declare function asanohaPatternDef(
    id: string,
    strokeColor: string,
    size?: number,
    strokeWidth?: number,
): string;
export declare function seigaihaPatternDef(
    id: string,
    bgColor: string,
    strokeColor: string,
    radius?: number,
    strokeWidth?: number,
): string;
