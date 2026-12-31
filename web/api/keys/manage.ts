import { FieldValue } from 'firebase-admin/firestore';
import { encryptSecret, isEncryptionConfigured, maskApiKey } from '../_lib/crypto.js';
import {
  AuthError,
  getAdminFirestore,
  isAdminConfigured,
  parseJsonBody,
  setSecureApiHeaders,
  verifyBearerToken,
  type MinimalReq,
  type MinimalRes,
} from '../_lib/firebaseAdmin.js';
import type { CustomProtocol, ProviderId } from '../_lib/providers.js';
import { assertSafeCustomEndpoint } from '../_lib/urlGuard.js';

const VALID_PROVIDERS: ReadonlySet<ProviderId> = new Set(['gemini', 'openai', 'claude', 'custom']);
const DEFAULT_MODELS: Record<ProviderId, string> = {
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  claude: 'claude-3-5-sonnet-latest',
  custom: 'custom-model',
};

interface ManageBody {
  action?: 'save' | 'replace' | 'delete' | 'activate';
  provider?: ProviderId;
  apiKey?: string;
  model?: string;
  customName?: string;
  customEndpoint?: string;
  customProtocol?: CustomProtocol;
  activate?: boolean;
}

function getServerEnvFallbackMap(): Record<ProviderId, boolean> {
  return {
    gemini: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    openai: Boolean((process.env.OPENAI_API_KEY || '').trim()),
    claude: Boolean((process.env.ANTHROPIC_API_KEY || '').trim()),
    custom: Boolean((process.env.CUSTOM_AI_BASE_URL || '').trim()),
  };
}

export default async function handler(req: MinimalReq, res: MinimalRes) {
  setSecureApiHeaders(res);

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
  }

  let uid: string;
  try {
    const decoded = await verifyBearerToken(req);
    uid = decoded.uid;
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.statusCode).json({
        error: err.message,
        serverReady: isAdminConfigured() && isEncryptionConfigured(),
      });
    }
    return res.status(401).json({ error: 'Authentication failed.' });
  }

  if (!isEncryptionConfigured()) {
    return res.status(503).json({
      error: 'CREDENTIAL_ENCRYPTION_KEY is not configured on the server. Add a 32-byte hex/base64 secret once in Vercel Environment Variables.',
      serverReady: false,
    });
  }

  const db = getAdminFirestore();
  const userRef = db.collection('users').doc(uid);
  const credsCol = userRef.collection('aiCredentials');
  const settingsRef = userRef.collection('aiSettings').doc('config');

  try {
    if (req.method === 'GET') {
      const [credsSnap, settingsSnap] = await Promise.all([credsCol.get(), settingsRef.get()]);
      const settings = settingsSnap.data() || {};
      const activeProvider: ProviderId = VALID_PROVIDERS.has(settings.activeProvider)
        ? settings.activeProvider
        : 'gemini';
      const byProvider = new Map<string, Record<string, unknown>>();
      credsSnap.forEach((docSnap) => {
        byProvider.set(docSnap.id, docSnap.data() as Record<string, unknown>);
      });
      const envFallbacks = getServerEnvFallbackMap();

      const providers = (['gemini', 'openai', 'claude', 'custom'] as ProviderId[]).map((id) => {
        const doc = byProvider.get(id);
        return {
          provider: id,
          configured: Boolean(doc?.encrypted),
          serverFallbackAvailable: envFallbacks[id],
          maskedKey: typeof doc?.maskedKey === 'string' ? doc.maskedKey : '',
          model: typeof doc?.model === 'string' && doc.model ? doc.model : DEFAULT_MODELS[id],
          customName: typeof doc?.customName === 'string' ? doc.customName : '',
          customEndpoint: typeof doc?.customEndpoint === 'string' ? doc.customEndpoint : '',
          customProtocol:
            doc?.customProtocol === 'anthropic_compatible' ? 'anthropic_compatible' : 'openai_compatible',
          lastTestAt: typeof doc?.lastTestAt === 'string' ? doc.lastTestAt : '',
          lastTestStatus: typeof doc?.lastTestStatus === 'string' ? doc.lastTestStatus : 'untested',
          lastError: typeof doc?.lastError === 'string' ? doc.lastError : '',
          requestCount: typeof doc?.requestCount === 'number' ? doc.requestCount : 0,
          updatedAt: typeof doc?.updatedAtIso === 'string' ? doc.updatedAtIso : '',
          isActive: activeProvider === id,
        };
      });

      return res.status(200).json({
        serverReady: true,
        activeProvider,
        providers,
      });
    }

    const body = parseJsonBody<ManageBody>(req);
    const action = body.action;
    const provider = body.provider;

    if (!provider || !VALID_PROVIDERS.has(provider)) {
      return res.status(400).json({ error: 'Valid provider is required (gemini, openai, claude, custom).' });
    }

    if (action === 'activate') {
      await settingsRef.set(
        {
          activeProvider: provider,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      return res.status(200).json({ ok: true, activeProvider: provider });
    }

    if (action === 'delete') {
      await credsCol.doc(provider).delete();
      const settingsSnap = await settingsRef.get();
      if (settingsSnap.data()?.activeProvider === provider) {
        // Default safely back to Gemini when removing the active provider.
        await settingsRef.set(
          { activeProvider: 'gemini', updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
      }
      return res.status(200).json({ ok: true, deleted: provider });
    }

    if (action === 'save' || action === 'replace') {
      const rawKey = (body.apiKey || '').trim();
      if (!rawKey) {
        return res.status(400).json({ error: 'API key cannot be empty.' });
      }
      if (rawKey.length > 512) {
        return res.status(400).json({ error: 'API key exceeds maximum supported length.' });
      }

      const model = (body.model || DEFAULT_MODELS[provider]).trim().slice(0, 120);
      let safeEndpoint = '';
      let customName = '';
      let customProtocol: CustomProtocol = 'openai_compatible';

      if (provider === 'custom') {
        try {
          safeEndpoint = await assertSafeCustomEndpoint(body.customEndpoint || '');
        } catch (err) {
          return res.status(400).json({
            error: err instanceof Error ? err.message : 'Invalid custom HTTPS endpoint.',
          });
        }
        customName = (body.customName || 'Custom Provider').trim().slice(0, 60);
        customProtocol =
          body.customProtocol === 'anthropic_compatible' ? 'anthropic_compatible' : 'openai_compatible';
      }

      const encrypted = encryptSecret(rawKey);
      const maskedKey = maskApiKey(rawKey);
      const nowIso = new Date().toISOString();

      await credsCol.doc(provider).set(
        {
          provider,
          encrypted,
          maskedKey,
          model,
          customName,
          customEndpoint: safeEndpoint,
          customProtocol,
          lastTestStatus: 'saved_untested',
          lastError: '',
          updatedAtIso: nowIso,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      if (body.activate !== false) {
        await settingsRef.set(
          {
            activeProvider: provider,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }

      return res.status(200).json({
        ok: true,
        provider,
        maskedKey,
        model,
        customEndpoint: safeEndpoint,
        activated: body.activate !== false,
      });
    }

    return res.status(400).json({ error: 'Unsupported action. Use save, replace, delete, or activate.' });
  } catch {
    return res.status(500).json({ error: 'Unable to update encrypted credential record.' });
  }
}
