import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(
    new URL('../.github/workflows/release-android.yml', import.meta.url),
    'utf8',
);
const { jobs } = Bun.YAML.parse(workflow) as {
    jobs: {
        release: {
            steps: {
                uses?: string;
                run?: string;
                with?: Record<string, string>;
                env?: Record<string, string>;
            }[];
        };
    };
};
const steps = jobs.release.steps;

test('Android releases expose only the APK and its checksum', () => {
    expect(workflow).not.toMatch(/\baab\b|:android:bundle/i);
    const build = steps.find((step) => step.run?.includes(':android:assembleProdRelease'))?.run;
    expect(build).toContain('"$apksigner" verify');
    expect(build).toMatch(/sha256sum "shuriko-[^"]+\.apk" > \.\.\/SHA256SUMS-android\.txt/);
    expect(
        steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'))?.with?.path,
    ).toBe('dist/android/*.apk');
    expect(
        steps
            .find((step) => step.uses?.startsWith('softprops/action-gh-release@'))
            ?.with?.files.trim()
            .split('\n'),
    ).toEqual(['dist/android/*.apk', 'dist/SHA256SUMS-android.txt']);
    // The storage publisher scans every file, unlike the two glob-based actions.
    expect(steps.find((step) => step.run?.includes('publish-s3-release.ts'))?.env?.ASSETS_DIR).toBe(
        'dist/android',
    );
    expect(build).toContain('mkdir dist/android\n');
});
