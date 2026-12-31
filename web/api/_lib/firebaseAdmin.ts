import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export interface MinimalReq {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface MinimalRes {
  status: (code: number) => MinimalRes;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const DEFAULT_DATABASE_ID = 'ai-studio-android-jarvis-5e02155b-0bac-4be0-a57f-409737fef1dc';

export function isAdminConfigured(): boolean {
  return Boolean(
    (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim() ||
      (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim()
  );
}

function getAdminApp(): App {
  const existing = getApps();
  if (existing.length > 0) return existing[0];

  const saJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (saJson) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(saJson) as Record<string, unknown>;
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
    }
    return initializeApp({
      credential: cert(parsed),
      projectId: String(parsed.project_id || process.env.VITE_FIREBASE_PROJECT_ID || 'gen-lang-client-0599956093'),
    });
  }

  return initializeApp({
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || 'gen-lang-client-0599956093',
  });
}

export function getAdminFirestore(): Firestore {
  const app = getAdminApp();
  const databaseId = (process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || DEFAULT_DATABASE_ID).trim();
  return getFirestore(app, databaseId);
}

export async function verifyBearerToken(req: MinimalReq): Promise<DecodedIdToken> {
  if (!isAdminConfigured()) {
    throw new AuthError(
      503,
      'FIREBASE_SERVICE_ACCOUNT_JSON is not configured on the server. Add it once in Vercel Environment Variables to enable encrypted cloud API key storage.'
    );
  }
  const rawHeader = req.headers?.authorization ?? req.headers?.Authorization;
  const header = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AuthError(401, 'Sign in with Google is required to access your saved API keys.');
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    throw new AuthError(401, 'Missing Firebase authentication token.');
  }
  try {
    const app = getAdminApp();
    return await getAuth(app).verifyIdToken(token, true);
  } catch {
    throw new AuthError(401, 'Invalid or expired Firebase session. Please sign in again.');
  }
}

export class AuthError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
  }
}

export function setSecureApiHeaders(res: MinimalRes): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function parseJsonBody<T>(req: MinimalReq): T {
  if (typeof req.body === 'string') {
    return JSON.parse(req.body) as T;
  }
  return ((req.body as T) ?? ({} as T));
}
