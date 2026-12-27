// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, test } from 'bun:test';
import { geoNaturalEarth1, geoPath } from 'd3-geo';
import type { FeatureCollection, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldDataJson from 'world-atlas/countries-110m.json';
import { EXIT_NODES } from '../src/data/landingData.ts';
import {
    EXIT_NODE_POSITIONS,
    MAP_HEIGHT,
    MAP_WIDTH,
    WORLD_COUNTRY_PATHS,
} from '../src/data/worldMapPaths.ts';

function roundPath(d: string): string {
    return d.replace(/-?\d+\.\d+/g, (num) => Number(num).toFixed(1));
}

describe('@vpn/landing generate-map-data invariants', () => {
    test('worldMapPaths matches Natural Earth 110m projection excluding Antarctica (010) and without curves', () => {
        expect(MAP_WIDTH).toBe(960);
        expect(MAP_HEIGHT).toBe(480);

        const topology = worldDataJson as unknown as Topology<{
            countries: GeometryCollection<{ name?: string }>;
        }>;
        const allCountries = feature(topology, topology.objects.countries) as FeatureCollection<
            Geometry,
            { name?: string }
        >;
        const filtered = allCountries.features.filter((f) => String(f.id) !== '010');

        expect(WORLD_COUNTRY_PATHS).toHaveLength(filtered.length);
        expect(WORLD_COUNTRY_PATHS.some((p) => p.key === '010')).toBe(false);

        const projection = geoNaturalEarth1().fitExtent(
            [
                [12, 16],
                [MAP_WIDTH - 12, MAP_HEIGHT - 16],
            ],
            { type: 'FeatureCollection', features: filtered },
        );
        const generator = geoPath(projection);

        for (let i = 0; i < filtered.length; i++) {
            const feat = filtered[i];
            const actual = WORLD_COUNTRY_PATHS[i];
            if (!feat || !actual) {
                throw new Error(`missing country feature or path at index ${i}`);
            }
            const expectedPath = roundPath(generator(feat) ?? '');
            expect(actual.key).toBe(String(feat.id ?? i));
            expect(actual.d).toBe(expectedPath);
            expect(actual.d).not.toMatch(/[QqCcTtSsAa]/);
        }

        expect(Object.keys(EXIT_NODE_POSITIONS)).toHaveLength(EXIT_NODES.length);
        for (const node of EXIT_NODES) {
            const pt = projection(node.coordinates) ?? [0, 0];
            const yOffset =
                node.id === 'germany-frankfurt-node-01'
                    ? -4
                    : node.id === 'switzerland-zurich-node-01' || node.id === 'singapore-node-01'
                      ? 4
                      : 0;
            const pos = EXIT_NODE_POSITIONS[node.id];
            if (!pos) {
                throw new Error(`missing node position for ${node.id}`);
            }
            expect(pos).toEqual({
                x: Number(pt[0].toFixed(1)),
                y: Number((pt[1] + yOffset).toFixed(1)),
            });
            expect(pos.x).toBeGreaterThanOrEqual(0);
            expect(pos.x).toBeLessThanOrEqual(MAP_WIDTH);
            expect(pos.y).toBeGreaterThanOrEqual(0);
            expect(pos.y).toBeLessThanOrEqual(MAP_HEIGHT);
        }
    });
});
