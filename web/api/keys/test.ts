import { FieldValue } from 'firebase-admin/firestore';
import { decryptSecret, isEncryptionConfigured, type EncryptedEnvelope } from '../_lib/crypto.js';
import {
  AuthError,
  getAdminFirestore,
  parseJsonBody,
  setSecureApiHeaders,
  verifyBearerToken,
  type MinimalReq,
  type MinimalRes,
} from '../_lib/firebaseAdmin.js';
import { isGroqEndpoint } from '../_lib/modelDiscovery.js';
import {
  GROQ_BASE_URL,
  invokeWithAutoModel,
  type CustomProtocol,
  type ProviderId,
} from '../_lib/providers.js';

const VALID_PROVIDERS: ReadonlySet<ProviderId> = new Set(['gemini', 'groq', 'openai', 'claude', 'custom']);

interface TestBody {
  provider?: ProviderId;
  apiKey?: string;
  customEndpoint?: string;
  customProtocol?: CustomProtocol;
  useSavedKey?: boolean;
}

export default async function handler(req: MinimalReq, res: MinimalRes) {
  setSecureApiHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  let uid: string;
  try {
    const decoded = await verifyBearerToken(req);
    uid = decoded.uid;
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    return res.status(401).json({ error: 'Authentication failed.' });
  }

  const body = parseJsonBody<TestBody>(req);
  const provider = body.provider;
  if (!provider || !VALID_PROVIDERS.has(provider)) {
    return res.status(400).json({ error: 'Valid provider is required.' });
  }

  let apiKey = (body.apiKey || '').trim();
  let savedModel = '';
  let customEndpoint = provider === 'groq' ? GROQ_BASE_URL : (body.customEndpoint || '').trim();
  let customProtocol: CustomProtocol =
    body.customProtocol === 'anthropic_compatible' ? 'anthropic_compatible' : 'openai_compatible';
  let testedSavedKey = false;
  let docIdToUpdate: ProviderId = provider;

  if (!apiKey || body.useSavedKey) {
    if (!isEncryptionConfigured()) {
      return res.status(503).json({
        ok: false,
        errorCode: 'config_missing',
        message: 'CREDENTIAL_ENCRYPTION_KEY is not configured on the server.',
      });
    }
    const db = getAdminFirestore();
    const credsCol = db.collection('users').doc(uid).collection('aiCredentials');
    let docSnap = await credsCol.doc(provider).get();
    let doc = docSnap.data();

    // Seamlessly test preserved legacy Groq key saved under 'custom'
    if (provider === 'groq' && !doc?.encrypted) {
      const customSnap = await credsCol.doc('custom').get();
      const customDoc = customSnap.data();
      if (
        customDoc?.encrypted &&
        typeof customDoc.customEndpoint === 'string' &&
        isGroqEndpoint(customDoc.customEndpoint)
      ) {
        doc = customDoc;
        docIdToUpdate = 'custom';
      }
    }

    if (!doc?.encrypted) {
      return res.status(400).json({
        ok: false,
        errorCode: 'invalid_key',
        message: 'No saved key found for this provider. Paste an API key first.',
      });
    }
    try {
      apiKey = decryptSecret(doc.encrypted as EncryptedEnvelope);
      testedSavedKey = true;
    } catch {
      return res.status(500).json({
        ok: false,
        errorCode: 'config_missing',
        message: 'Stored credential could not be decrypted with the current server encryption key.',
      });
    }
    if (typeof doc.model === 'string') savedModel = doc.model;
    if (provider !== 'groq' && !customEndpoint && typeof doc.customEndpoint === 'string') {
      customEndpoint = doc.customEndpoint;
    }
    if (doc.customProtocol === 'anthropic_compatible') customProtocol = 'anthropic_compatible';
  }

  const result = await invokeWithAutoModel({
    provider,
    apiKey,
    savedModel,
    customEndpoint,
    customProtocol,
    systemPrompt: 'Connection verification probe.',
    messages: [{ role: 'user', content: 'Reply with exactly: JARVIS OK' }],
    timeoutMs: 18000,
  });

  if (testedSavedKey) {
    const db = getAdminFirestore();
    const patch: Record<string, unknown> = {
      lastTestAt: new Date().toISOString(),
      lastTestStatus: result.ok ? 'connected' : result.errorCode || 'error',
      lastError: result.ok ? '' : result.errorMessage || 'Connection failed.',
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (result.ok && result.model) {
      patch.model = result.model;
    }
    await db
      .collection('users')
      .doc(uid)
      .collection('aiCredentials')
      .doc(docIdToUpdate)
      .set(patch, { merge: true });
  }

  if (!result.ok) {
    return res.status(200).json({
      ok: false,
      provider,
      autoModel: result.model,
      latencyMs: result.latencyMs,
      errorCode: result.errorCode || 'provider_unavailable',
      message: result.errorMessage || 'Connection test failed.',
    });
  }

  return res.status(200).json({
    ok: true,
    provider,
    autoModel: result.model,
    discoveredCount: result.discoveredCount,
    latencyMs: result.latencyMs,
    message: `Connected automatically in ${result.latencyMs}ms.`,
  });
}
