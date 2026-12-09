// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const DELETION_REQUESTS_COLLECTION = 'deletion_requests';
export const FIREBASE_LANDING_APP_NAME = 'shuriko-landing-legal';

export type DeletionScope = 'account' | 'waitlist' | 'both';

const ALLOWED_DELETION_SCOPES = new Set<string>(['account', 'waitlist', 'both']);

export interface DeletionRequestInput {
    email?: unknown;
    scope?: unknown;
    reason?: unknown;
}

export interface SanitizedDeletionInput {
    email: string;
    scope: DeletionScope;
    reason: string;
}

export interface DeletionRequestRecord {
    ticketId: string;
    email: string;
    accountId: string | null;
    scope: DeletionScope;
    reason: string;
    accountDeleted: boolean;
    status: string;
    createdAtIso: string;
}

export interface DeletionRequestResult {
    ok: true;
    ticketId: string;
    status: string;
    accountDeleted: boolean;
    storage: 'firestore' | 'memory';
    record: DeletionRequestRecord;
}

export interface DeletionStore {
    mode: string;
    requestDeletion: (rawPayload: DeletionRequestInput) => Promise<DeletionRequestResult>;
}

interface FirestoreDocRefLike {
    id?: string;
}

interface FirestoreTxLike {
    set: (ref: FirestoreDocRefLike, data: Record<string, unknown>) => void;
}

export interface FirestoreLike {
    collection: (name: string) => {
        doc: (id: string) => FirestoreDocRefLike;
    };
    runTransaction: <T>(fn: (tx: FirestoreTxLike) => Promise<T>) => Promise<T>;
}

interface TimestampClassLike {
    fromMillis: (ms: number) => unknown;
}

class InputValidationError extends Error {
    statusCode: number;
    constructor(message: string, statusCode = 400) {
        super(message);
        this.statusCode = statusCode;
    }
}

let firebaseAdminCache: {
    applicationDefault: typeof import('firebase-admin/app').applicationDefault;
    cert: typeof import('firebase-admin/app').cert;
    getApps: typeof import('firebase-admin/app').getApps;
    initializeApp: typeof import('firebase-admin/app').initializeApp;
    getFirestore: typeof import('firebase-admin/firestore').getFirestore;
    Timestamp: typeof import('firebase-admin/firestore').Timestamp;
} | null = null;

async function loadFirebaseAdmin() {
    if (firebaseAdminCache) return firebaseAdminCache;
    const [appMod, firestoreMod] = await Promise.all([
        import('firebase-admin/app'),
        import('firebase-admin/firestore'),
    ]);
    firebaseAdminCache = {
        applicationDefault: appMod.applicationDefault,
        cert: appMod.cert,
        getApps: appMod.getApps,
        initializeApp: appMod.initializeApp,
        getFirestore: firestoreMod.getFirestore,
        Timestamp: firestoreMod.Timestamp,
    };
    return firebaseAdminCache;
}

export function normalizeEmail(rawEmail: unknown): string {
    return String(rawEmail || '')
        .trim()
        .toLowerCase();
}

export function isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export function emailToDocId(email: string): string {
    return createHash('sha256').update(normalizeEmail(email)).digest('hex');
}

export function emailToDeletionTicketId(email: string): string {
    const hashHex = createHash('sha256')
        .update(`deletion:${normalizeEmail(email)}`)
        .digest('hex')
        .slice(0, 8)
        .toUpperCase();
    return `DEL-${hashHex}`;
}

export function sanitizeDeletionInput(payload: DeletionRequestInput = {}): SanitizedDeletionInput {
    const email = normalizeEmail(payload.email);
    if (!isValidEmail(email)) {
        throw new InputValidationError(
            'Please enter the valid email address associated with your account.',
            400,
        );
    }

    const rawScope = String(payload.scope || 'account')
        .trim()
        .toLowerCase();
    const scope: DeletionScope = ALLOWED_DELETION_SCOPES.has(rawScope)
        ? (rawScope as DeletionScope)
        : 'account';
    const reason = String(payload.reason || '')
        .trim()
        .slice(0, 500);

    return { email, scope, reason };
}

export function parseServiceAccountJson(text: string): {
    clientEmail: string;
    privateKey: string;
    projectId?: string;
} {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const clientEmail = parsed.clientEmail ?? parsed.client_email;
    const privateKey = parsed.privateKey ?? parsed.private_key;
    const projectId = parsed.projectId ?? parsed.project_id;
    if (typeof clientEmail !== 'string' || typeof privateKey !== 'string') {
        throw new Error('Service account JSON is missing client_email or private_key');
    }
    return {
        clientEmail,
        privateKey,
        projectId: typeof projectId === 'string' ? projectId : undefined,
    };
}

function discoverServiceAccountText(env: Record<string, string | undefined>): string | null {
    const rawEnv = env.GOOGLE_SERVICE_ACCOUNT || env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (rawEnv) {
        const trimmed = rawEnv.trim();
        if (trimmed.startsWith('{')) {
            return trimmed;
        }
        if (existsSync(trimmed)) {
            return readFileSync(trimmed, 'utf8');
        }
    }

    const candidateDirs = [process.cwd(), resolve(process.cwd(), '../..'), '/app'];
    for (const dir of candidateDirs) {
        try {
            if (!existsSync(dir)) continue;
            const files = readdirSync(dir);
            const match = files.find((f) => f.includes('firebase-adminsdk') && f.endsWith('.json'));
            if (match) {
                return readFileSync(join(dir, match), 'utf8');
            }
        } catch {
            // Ignore unreadable directories
        }
    }

    return null;
}

export async function initFirebaseFirestore(
    env: Record<string, string | undefined> = process.env,
): Promise<{ db: FirestoreLike; Timestamp: TimestampClassLike } | null> {
    const saText = discoverServiceAccountText(env);
    const envProjectId = env.FIREBASE_PROJECT_ID || env.FIRESTORE_PROJECT_ID || env.GCLOUD_PROJECT;

    if (!saText && !env.GOOGLE_APPLICATION_CREDENTIALS) {
        return null;
    }

    const { applicationDefault, cert, getApps, initializeApp, getFirestore, Timestamp } =
        await loadFirebaseAdmin();

    const existing = getApps().find((a) => a.name === FIREBASE_LANDING_APP_NAME);
    if (existing) {
        return { db: getFirestore(existing) as unknown as FirestoreLike, Timestamp };
    }

    if (saText) {
        const account = parseServiceAccountJson(saText);
        const projectId = envProjectId || account.projectId || 'your-firebase-project';
        const app = initializeApp(
            {
                credential: cert({
                    projectId,
                    clientEmail: account.clientEmail,
                    privateKey: account.privateKey,
                }),
                projectId,
            },
            FIREBASE_LANDING_APP_NAME,
        );
        return { db: getFirestore(app) as unknown as FirestoreLike, Timestamp };
    }

    const app = initializeApp(
        {
            credential: applicationDefault(),
            projectId: envProjectId || 'your-firebase-project',
        },
        FIREBASE_LANDING_APP_NAME,
    );
    return { db: getFirestore(app) as unknown as FirestoreLike, Timestamp };
}

export class FirestoreDeletionStore implements DeletionStore {
    db: FirestoreLike;
    deletionCollectionName: string;
    timestampClass: TimestampClassLike | null;
    mode = 'firestore';

    constructor(
        db: FirestoreLike,
        timestampClass: TimestampClassLike | null = null,
        deletionCollectionName = DELETION_REQUESTS_COLLECTION,
    ) {
        this.db = db;
        this.timestampClass = timestampClass;
        this.deletionCollectionName = deletionCollectionName;
    }

    async requestDeletion(rawPayload: DeletionRequestInput): Promise<DeletionRequestResult> {
        const clean = sanitizeDeletionInput(rawPayload);
        const docId = emailToDocId(clean.email);
        const ticketId = emailToDeletionTicketId(clean.email);
        const nowMs = Date.now();
        const createdAtIso = new Date(nowMs).toISOString();
        const createdAtVal =
            this.timestampClass && typeof this.timestampClass.fromMillis === 'function'
                ? this.timestampClass.fromMillis(nowMs)
                : new Date(nowMs);

        const deletionRef = this.db.collection(this.deletionCollectionName).doc(docId);
        const status = 'received';
        const accountDeleted = false;

        await this.db.runTransaction(async (tx) => {
            tx.set(deletionRef, {
                ticketId,
                email: clean.email,
                accountId: null,
                scope: clean.scope,
                reason: clean.reason,
                accountDeleted,
                status,
                source: 'web-compliance-portal',
                createdAt: createdAtVal,
            });
        });

        const record: DeletionRequestRecord = {
            ticketId,
            email: clean.email,
            accountId: null,
            scope: clean.scope,
            reason: clean.reason,
            accountDeleted,
            status,
            createdAtIso,
        };

        return {
            ok: true,
            ticketId,
            status,
            accountDeleted,
            storage: 'firestore',
            record,
        };
    }
}

export class MemoryDeletionStore implements DeletionStore {
    deletionRequests = new Map<string, DeletionRequestRecord>();
    mode = 'memory';

    async requestDeletion(rawPayload: DeletionRequestInput): Promise<DeletionRequestResult> {
        const clean = sanitizeDeletionInput(rawPayload);
        const docId = emailToDocId(clean.email);
        const ticketId = emailToDeletionTicketId(clean.email);
        const status = 'received';
        const accountDeleted = false;

        const record: DeletionRequestRecord = {
            ticketId,
            email: clean.email,
            accountId: null,
            scope: clean.scope,
            reason: clean.reason,
            accountDeleted,
            status,
            createdAtIso: new Date().toISOString(),
        };
        this.deletionRequests.set(docId, record);

        return {
            ok: true,
            ticketId,
            status,
            accountDeleted,
            storage: 'memory',
            record,
        };
    }
}

export function createDeletionStore(options?: {
    store?: DeletionStore;
    db?: FirestoreLike;
    timestampClass?: TimestampClassLike | null;
    deletionCollectionName?: string;
    env?: Record<string, string | undefined>;
}): DeletionStore {
    if (options?.store) return options.store;
    if (options?.db) {
        return new FirestoreDeletionStore(
            options.db,
            options.timestampClass ?? null,
            options.deletionCollectionName || DELETION_REQUESTS_COLLECTION,
        );
    }

    const fallbackStore = new MemoryDeletionStore();
    let resolvedStorePromise: Promise<DeletionStore> | null = null;

    async function getBackingStore(): Promise<DeletionStore> {
        if (!resolvedStorePromise) {
            resolvedStorePromise = (async () => {
                try {
                    const initialized = await initFirebaseFirestore(options?.env || process.env);
                    if (initialized?.db) {
                        return new FirestoreDeletionStore(
                            initialized.db,
                            initialized.Timestamp,
                            options?.deletionCollectionName || DELETION_REQUESTS_COLLECTION,
                        );
                    }
                } catch (err) {
                    console.warn(
                        '[Shuriko Landing] Using in-memory deletion store:',
                        err instanceof Error ? err.message : String(err),
                    );
                }
                return fallbackStore;
            })();
        }
        return resolvedStorePromise;
    }

    return {
        mode: 'auto',
        async requestDeletion(payload: DeletionRequestInput): Promise<DeletionRequestResult> {
            const store = await getBackingStore();
            return store.requestDeletion(payload);
        },
    };
}
