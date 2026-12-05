// SPDX-License-Identifier: AGPL-3.0-only
/** @jsxImportSource react */
import { Canvas, useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { EXIT_NODES } from '../data/landingData.ts';

function lonLatToVec3(lon: number, lat: number, radius: number): THREE.Vector3 {
    const phi = (90 - lat) * (Math.PI / 180);
    const theta = (lon + 180) * (Math.PI / 180);
    return new THREE.Vector3(
        -(radius * Math.sin(phi) * Math.cos(theta)),
        radius * Math.cos(phi),
        radius * Math.sin(phi) * Math.sin(theta),
    );
}

const ARC_PAIRS: [string, string][] = [
    ['ch-zrh-01', 'jp-tyo-01'],
    ['ch-zrh-01', 'us-nyc-01'],
    ['is-rek-01', 'se-sto-01'],
    ['de-fra-02', 'sg-sin-01'],
    ['gb-lon-01', 'ro-otp-01'],
    ['nl-ams-01', 'us-nyc-01'],
];

function GlobeMesh({ theme }: { theme: 'dark' | 'light' }) {
    const groupRef = useRef<THREE.Group | null>(null);

    const sceneGroup = useMemo(() => {
        const root = new THREE.Group();
        const radius = 1.68;

        const wireColor = theme === 'dark' ? '#3b332e' : '#cfc5b4';
        const crimsonColor = theme === 'dark' ? '#f04e3e' : '#bf2d1f';
        const emeraldColor = theme === 'dark' ? '#2ecc8a' : '#15804d';
        const coreColor = theme === 'dark' ? '#141210' : '#f5f1e8';

        // Inner occluded Sumi-e / Washi sphere
        const coreGeo = new THREE.SphereGeometry(radius * 0.985, 32, 24);
        const coreMat = new THREE.MeshBasicMaterial({
            color: coreColor,
            transparent: true,
            opacity: theme === 'dark' ? 0.82 : 0.72,
        });
        root.add(new THREE.Mesh(coreGeo, coreMat));

        // Architectural wireframe meridian/parallel cage
        const wireGeo = new THREE.SphereGeometry(radius, 24, 16);
        const wireMat = new THREE.MeshBasicMaterial({
            color: wireColor,
            wireframe: true,
            transparent: true,
            opacity: theme === 'dark' ? 0.34 : 0.45,
        });
        root.add(new THREE.Mesh(wireGeo, wireMat));

        // 10 Relay markers
        const markerGeo = new THREE.SphereGeometry(0.042, 12, 12);
        const freeMat = new THREE.MeshBasicMaterial({ color: emeraldColor });
        const proMat = new THREE.MeshBasicMaterial({ color: crimsonColor });

        const nodeMap = new Map<string, THREE.Vector3>();
        for (const node of EXIT_NODES) {
            const pos = lonLatToVec3(node.coordinates[0], node.coordinates[1], radius * 1.01);
            nodeMap.set(node.id, pos);
            const dot = new THREE.Mesh(markerGeo, node.freeTier ? freeMat : proMat);
            dot.position.copy(pos);
            root.add(dot);
        }

        // Great-circle elevated bezier arcs between relays
        const arcMat = new THREE.LineBasicMaterial({
            color: crimsonColor,
            transparent: true,
            opacity: 0.78,
        });

        for (const [fromId, toId] of ARC_PAIRS) {
            const start = nodeMap.get(fromId);
            const end = nodeMap.get(toId);
            if (!start || !end) continue;
            const mid = start.clone().add(end).multiplyScalar(0.5);
            const dist = start.distanceTo(end);
            mid.normalize().multiplyScalar(radius + dist * 0.34);

            const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
            const points = curve.getPoints(36);
            const arcGeo = new THREE.BufferGeometry().setFromPoints(points);
            root.add(new THREE.Line(arcGeo, arcMat));
        }

        root.rotation.x = 0.32;
        root.rotation.y = -0.6;
        return root;
    }, [theme]);

    useEffect(() => {
        groupRef.current = sceneGroup;
        return () => {
            sceneGroup.traverse((obj) => {
                if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
                    obj.geometry.dispose();
                    if (Array.isArray(obj.material)) {
                        for (const m of obj.material) m.dispose();
                    } else {
                        obj.material.dispose();
                    }
                }
            });
        };
    }, [sceneGroup]);

    useFrame((_state, delta) => {
        if (groupRef.current) {
            groupRef.current.rotation.y += delta * 0.16;
        }
    });

    return <primitive object={sceneGroup} />;
}

export function RelayGlobe3D({ theme }: { theme: 'dark' | 'light' }) {
    return (
        <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [0, 0, 4.5], fov: 42 }}
            gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        >
            <GlobeMesh theme={theme} />
        </Canvas>
    );
}

export default RelayGlobe3D;
