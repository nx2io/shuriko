// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */

export type MockupAssetName =
    | 'screen-home'
    | 'screen-locations'
    | 'screen-settings'
    | 'screen-auth'
    | 'screen-disclosure'
    | 'globe-fallback';

interface DeviceMockupPictureProps {
    name: MockupAssetName;
    alt: string;
    priority?: boolean;
    width?: number;
    height?: number;
    className?: string;
}

export function DeviceMockupPicture({
    name,
    alt,
    priority = false,
    width = 560,
    height = 1243,
    className = 'w-full h-auto block select-none',
}: DeviceMockupPictureProps) {
    return (
        <picture>
            <source srcSet={`/images/${name}.avif`} type="image/avif" />
            <source srcSet={`/images/${name}.webp`} type="image/webp" />
            <img
                src={`/images/${name}.png`}
                alt={alt}
                width={width}
                height={height}
                loading={priority ? 'eager' : 'lazy'}
                decoding="async"
                fetchPriority={priority ? 'high' : 'auto'}
                className={className}
            />
        </picture>
    );
}

export default DeviceMockupPicture;
