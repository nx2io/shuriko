import { S3Client } from 'bun';

const S3_ENDPOINT = process.env.S3_ENDPOINT;
const S3_ACCESS_KEY_ID = process.env.S3_ACCESS_KEY_ID;
const S3_SECRET_ACCESS_KEY = process.env.S3_SECRET_ACCESS_KEY;
const S3_BUCKET = process.env.S3_BUCKET;
const PORT = Number(process.env.PORT ?? 3000);
const ALLOWED_HOST = 'dl.shuriko.cc';

if (!S3_ENDPOINT) {
    throw new Error('S3_ENDPOINT environment variable is required');
}
if (!S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) {
    throw new Error('S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY are required');
}
if (!S3_BUCKET) {
    throw new Error('S3_BUCKET environment variable is required');
}

const client = new S3Client({
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
    bucket: S3_BUCKET,
    endpoint: S3_ENDPOINT,
});

const server = Bun.serve({
    port: PORT,
    hostname: '0.0.0.0',
    async fetch(req) {
        const url = new URL(req.url);
        const key = url.pathname.replace(/^\/+/, '');

        if (key === 'healthz') {
            return new Response(JSON.stringify({ ok: true }), {
                status: 200,
                headers: { 'content-type': 'application/json' },
            });
        }

        const host = req.headers.get('host') ?? '';
        const hostname = host.split(':')[0];

        if (hostname !== ALLOWED_HOST) {
            return new Response('Not Found', { status: 404 });
        }

        const s3file = client.file(key);

        if (!(await s3file.exists())) {
            return new Response('Not Found', { status: 404 });
        }

        const headers = new Headers();
        headers.set('access-control-allow-origin', '*');
        headers.set('access-control-allow-methods', 'GET, HEAD, OPTIONS');
        headers.set('access-control-allow-headers', 'Range, Content-Type');

        try {
            const stat = await s3file.stat();
            if (stat.size !== undefined) headers.set('content-length', String(stat.size));
            if (stat.etag) headers.set('etag', stat.etag);
            if (stat.lastModified) headers.set('last-modified', stat.lastModified.toISOString());
            if (stat.type) headers.set('content-type', stat.type);
        } catch {}

        if (req.method === 'HEAD') {
            return new Response(null, { status: 200, headers });
        }

        return new Response(s3file.stream(), { status: 200, headers });
    },
});

console.log(
    `Download proxy listening on http://${server.hostname}:${server.port} -> ${S3_ENDPOINT} (bucket: ${S3_BUCKET})`,
);
