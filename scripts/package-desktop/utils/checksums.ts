import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

export function findFilesWithExtensions(dir: string, extensions: string[]): string[] {
    if (!existsSync(dir)) return [];
    const results: string[] = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...findFilesWithExtensions(fullPath, extensions));
        } else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
            results.push(fullPath);
        }
    }
    return results;
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const mb = bytes / (1024 * 1024);
    if (mb >= 1) return `${mb.toFixed(1)} MB`;
    return `${(bytes / 1024).toFixed(1)} KB`;
}

export function sha256File(filePath: string): string {
    return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

export function writeSha256Sums(outDir: string, artifacts: string[]): string {
    const sumsPath = join(outDir, 'SHA256SUMS.txt');
    const entries = new Map<string, string>();

    if (existsSync(sumsPath)) {
        for (const line of readFileSync(sumsPath, 'utf8').split(/\r?\n/)) {
            const match = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
            if (!match) continue;
            const [, hash, fileName] = match;
            if (existsSync(join(outDir, fileName))) {
                entries.set(fileName, hash.toLowerCase());
            }
        }
    }

    for (const artifact of artifacts) {
        if (!existsSync(artifact)) continue;
        entries.set(basename(artifact), sha256File(artifact));
    }

    const lines = [...entries.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([fileName, hash]) => `${hash}  ${fileName}`);

    writeFileSync(sumsPath, `${lines.join('\n')}\n`, 'utf8');
    return sumsPath;
}
