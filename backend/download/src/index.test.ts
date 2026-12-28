import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import {
    createServer as createHttpServer,
    request as httpRequest,
    type IncomingHttpHeaders,
    type Server,
} from 'node:http';
import { S3Client } from 'bun';
import { createDownloadHandler } from './index';

const objects = new Map<string, { body: Buffer; type: string }>([
    [
        'v1/android.apk',
        { body: Buffer.alloc(1024, 0x41), type: 'application/vnd.android.package-archive' },
    ],
    ['v1/empty.bin', { body: Buffer.alloc(0), type: 'application/octet-stream' }],
    ['v1/releases.json', { body: Buffer.from('{"version":"1.0.0"}'), type: 'application/json' }],
]);

let mock: Server;
let app: Server;
let appPort = 0;

function closeServer(server: Server): Promise<void> {
    return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
    });
}

function request(path: string, options: { method?: string; host?: string } = {}) {
    const { method = 'GET', host = 'dl.shuriko.cc' } = options;
    return new Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }>(
        (resolve, reject) => {
            const req = httpRequest(
                {
                    host: '127.0.0.1',
                    port: appPort,
                    path,
                    method,
                    headers: { host, connection: 'close' },
                },
                (res) => {
                    const chunks: Buffer[] = [];
                    res.on('data', (chunk) => chunks.push(chunk as Buffer));
                    res.on('end', () => {
                        resolve({
                            status: res.statusCode ?? 500,
                            headers: res.headers,
                            body: Buffer.concat(chunks),
                        });
                    });
                },
            );
            req.on('error', reject);
            req.end();
        },
    );
}

beforeAll(async () => {
    mock = createHttpServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://127.0.0.1');
        const key = decodeURIComponent(
            url.pathname.replace(/^\/+/, '').replace(/^test-bucket\//, ''),
        );
        const object = objects.get(key);

        if (req.method === 'HEAD') {
            if (!object) {
                res.writeHead(404);
                res.end();
                return;
            }
            res.writeHead(200, {
                // R2 omits the length on HEAD for text it may compress.
                ...(object.type === 'application/json'
                    ? {}
                    : { 'content-length': String(object.body.length) }),
                etag: `"etag-${key}"`,
                'last-modified': 'Wed, 01 Jan 2025 00:00:00 GMT',
                'content-type': object.type,
            });
            res.end();
            return;
        }

        if (req.method === 'GET') {
            if (!object) {
                res.writeHead(404);
                res.end();
                return;
            }
            res.writeHead(200, {
                'content-length': String(object.body.length),
                etag: `"etag-${key}"`,
                'last-modified': 'Wed, 01 Jan 2025 00:00:00 GMT',
                'content-type': object.type,
            });
            res.end(object.body);
            return;
        }

        res.writeHead(405);
        res.end();
    });

    await new Promise<void>((resolve) => mock.listen(0, '127.0.0.1', resolve));
    const mockPort = (mock.address() as { port: number }).port;

    const client = new S3Client({
        accessKeyId: 'test',
        secretAccessKey: 'test',
        bucket: 'test-bucket',
        endpoint: `http://127.0.0.1:${mockPort}`,
    });

    app = createHttpServer(createDownloadHandler(client));
    await new Promise<void>((resolve) => app.listen(0, '127.0.0.1', resolve));
    appPort = (app.address() as { port: number }).port;
});

afterAll(async () => {
    await closeServer(app);
    await closeServer(mock);
});

describe('download proxy', () => {
    it('serves a file with its content-length', async () => {
        const response = await request('/v1/android.apk');

        expect(response.status).toBe(200);
        expect(response.headers['content-length']).toBe('1024');
        expect(response.body.length).toBe(1024);
        const expected = objects.get('v1/android.apk');
        if (!expected) throw new Error('missing test fixture');
        expect(response.body.equals(expected.body)).toBe(true);
        expect(response.headers['content-type']).toBe('application/vnd.android.package-archive');
        expect(response.headers.etag).toBe('"etag-v1/android.apk"');
        expect(response.headers['last-modified']).toBe('2025-01-01T00:00:00.000Z');
        expect(response.headers['access-control-allow-origin']).toBe('*');
    });

    it('returns 404 for the root path instead of an S3 path error', async () => {
        const response = await request('/');

        expect(response.status).toBe(404);
        expect(response.body.toString()).toBe('Not Found');
    });

    it('returns 404 for missing objects', async () => {
        const response = await request('/v1/missing.apk');

        expect(response.status).toBe(404);
    });

    it('serves HEAD with content-length and no body', async () => {
        const response = await request('/v1/android.apk', { method: 'HEAD' });

        expect(response.status).toBe(200);
        expect(response.headers['content-length']).toBe('1024');
        expect(response.body.length).toBe(0);
    });

    it('rejects requests with a foreign host', async () => {
        const response = await request('/v1/android.apk', { host: 'evil.test' });

        expect(response.status).toBe(404);
    });

    it('serves healthz for any host', async () => {
        const response = await request('/healthz', { host: '127.0.0.1' });

        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toContain('application/json');
        expect(JSON.parse(response.body.toString())).toEqual({ ok: true });
    });

    it('serves the whole body when storage reports no length', async () => {
        const res = await request('/v1/releases.json');
        expect(res.status).toBe(200);
        expect(res.body.toString()).toBe('{"version":"1.0.0"}');
        expect(res.headers['content-length']).toBe('19');

        const head = await request('/v1/releases.json', { method: 'HEAD' });
        expect(head.headers['content-length']).toBe('19');
    });
});
