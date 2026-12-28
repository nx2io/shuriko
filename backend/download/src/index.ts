import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { S3Client } from 'bun';

const S3_ENDPOINT = process.env.S3_ENDPOINT;
const S3_BUCKET = process.env.S3_BUCKET;
const PORT = Number(process.env.PORT ?? 3000);
const ALLOWED_HOST = 'dl.shuriko.cc';

const CORS_HEADERS: Record<string, string> = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, HEAD, OPTIONS',
    'access-control-allow-headers': 'Range, Content-Type',
};

function required(name: string): string {
    const value = process.env[name];
    if (!value) throw new Error(`${name} environment variable is required`);
    return value;
}

function createS3Client(): S3Client {
    return new S3Client({
        accessKeyId: required('S3_ACCESS_KEY_ID'),
        secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
        bucket: required('S3_BUCKET'),
        endpoint: required('S3_ENDPOINT'),
    });
}

function isInvalidPathError(error: unknown): boolean {
    if (!(error instanceof Error)) return false;
    const code = (error as Error & { code?: string }).code;
    return code === 'ERR_S3_INVALID_PATH' || error.message === 'Invalid S3 bucket, key combination';
}

function sendText(
    res: ServerResponse,
    status: number,
    body: string,
    headers: Record<string, string> = {},
) {
    res.writeHead(status, {
        'content-type': 'text/plain;charset=utf-8',
        'content-length': String(Buffer.byteLength(body)),
        ...CORS_HEADERS,
        ...headers,
    });
    res.end(body);
}

export function createDownloadHandler(s3Client: S3Client, allowedHost: string = ALLOWED_HOST) {
    return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
        try {
            const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
            const key = url.pathname.replace(/^\/+/, '');

            if (key === 'healthz') {
                const body = JSON.stringify({ ok: true });
                res.writeHead(200, {
                    'content-type': 'application/json',
                    'content-length': String(Buffer.byteLength(body)),
                    ...CORS_HEADERS,
                });
                res.end(body);
                return;
            }

            const host = (req.headers.host ?? '').split(':')[0];
            if (host !== allowedHost) {
                sendText(res, 404, 'Not Found');
                return;
            }

            if (req.method === 'OPTIONS') {
                res.writeHead(204, CORS_HEADERS);
                res.end();
                return;
            }

            if (key === '') {
                sendText(res, 404, 'Not Found');
                return;
            }

            if (req.method !== 'GET' && req.method !== 'HEAD') {
                res.writeHead(405, { allow: 'GET, HEAD, OPTIONS', ...CORS_HEADERS });
                res.end();
                return;
            }

            const s3file = s3Client.file(key);

            let exists: boolean;
            try {
                exists = await s3file.exists();
            } catch (error) {
                if (isInvalidPathError(error)) {
                    sendText(res, 404, 'Not Found');
                    return;
                }
                console.error('Failed to check S3 object:', key, error);
                sendText(res, 502, 'Bad Gateway');
                return;
            }

            if (!exists) {
                sendText(res, 404, 'Not Found');
                return;
            }

            let stat: Awaited<ReturnType<typeof s3file.stat>>;
            try {
                stat = await s3file.stat();
            } catch (error) {
                console.error('Failed to stat S3 object:', key, error);
                sendText(res, 502, 'Bad Gateway');
                return;
            }

            if (typeof stat.size !== 'number' || stat.size < 0) {
                console.error('S3 object is missing a size:', key, stat);
                sendText(res, 502, 'Bad Gateway');
                return;
            }

            // R2 omits the length on HEAD for text it may compress, which reads as 0 here.
            const small = stat.size === 0 ? await s3file.bytes() : null;

            const headers: Record<string, string> = {
                ...CORS_HEADERS,
                'content-length': String(small?.byteLength ?? stat.size),
            };
            if (stat.etag) headers.etag = stat.etag;
            if (stat.lastModified) headers['last-modified'] = stat.lastModified.toISOString();
            if (stat.type) headers['content-type'] = stat.type;

            if (req.method === 'HEAD') {
                res.writeHead(200, headers);
                res.end();
                return;
            }

            if (small) {
                res.writeHead(200, headers);
                res.end(small);
                return;
            }

            const body = s3file.stream();
            res.on('close', () => {
                if (!res.writableEnded) void body.cancel().catch(() => {});
            });

            res.writeHead(200, headers);

            const source = Readable.from(
                (async function* () {
                    const reader = body.getReader();
                    try {
                        while (true) {
                            const { done, value } = await reader.read();
                            if (done) return;
                            yield value;
                        }
                    } finally {
                        reader.releaseLock();
                    }
                })(),
            );

            try {
                await pipeline(source, res);
            } catch (error) {
                if (res.writableEnded || res.destroyed) return;
                console.error('Failed to stream S3 object:', key, error);
                if (!res.headersSent) sendText(res, 502, 'Bad Gateway');
                else res.destroy();
            }
        } catch (error) {
            console.error('Download proxy error:', error);
            if (!res.headersSent) sendText(res, 500, 'Internal Server Error');
            else res.destroy();
        }
    };
}

if (import.meta.main) {
    const server = createServer(createDownloadHandler(createS3Client()));
    server.listen(PORT, '0.0.0.0', () => {
        console.log(
            `Download proxy listening on http://0.0.0.0:${PORT} -> ${S3_ENDPOINT} (bucket: ${S3_BUCKET})`,
        );
    });
}
