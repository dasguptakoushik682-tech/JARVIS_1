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
import { invokeProvider, type CustomProtocol, type ProviderId } from '../_lib/providers.js';

const VALID_PROVIDERS: ReadonlySet<ProviderId> = new Set(['gemini', 'openai', 'claude', 'custom']);

interface TestBody {
  provider?: ProviderId;
  apiKey?: string;
  model?: string;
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
  let model = (body.model || '').trim();
  let customEndpoint = (body.customEndpoint || '').trim();
  let customProtocol: CustomProtocol =
    body.customProtocol === 'anthropic_compatible' ? 'anthropic_compatible' : 'openai_compatible';
  let testedSavedKey = false;

  if (!apiKey || body.useSavedKey) {
    if (!isEncryptionConfigured()) {
      return res.status(503).json({
        ok: false,
        errorCode: 'config_missing',
        message: 'CREDENTIAL_ENCRYPTION_KEY is not configured on the server.',
      });
    }
    const db = getAdminFirestore();
    const docSnap = await db.collection('users').doc(uid).collection('aiCredentials').doc(provider).get();
    const doc = docSnap.data();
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
    if (!model && typeof doc.model === 'string') model = doc.model;
    if (!customEndpoint && typeof doc.customEndpoint === 'string') customEndpoint = doc.customEndpoint;
    if (doc.customProtocol === 'anthropic_compatible') customProtocol = 'anthropic_compatible';
  }

  const result = await invokeProvider({
    provider,
    apiKey,
    model,
    customEndpoint,
    customProtocol,
    systemPrompt: 'Connection verification probe.',
    messages: [{ role: 'user', content: 'Reply with exactly: JARVIS OK' }],
    timeoutMs: 15000,
  });

  if (testedSavedKey) {
    const db = getAdminFirestore();
    await db
      .collection('users')
      .doc(uid)
      .collection('aiCredentials')
      .doc(provider)
      .set(
        {
          lastTestAt: new Date().toISOString(),
          lastTestStatus: result.ok ? 'connected' : result.errorCode || 'error',
          lastError: result.ok ? '' : result.errorMessage || 'Connection failed.',
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
  }

  if (!result.ok) {
    return res.status(200).json({
      ok: false,
      provider,
      model: result.model,
      latencyMs: result.latencyMs,
      errorCode: result.errorCode || 'provider_unavailable',
      message: result.errorMessage || 'Connection test failed.',
    });
  }

  return res.status(200).json({
    ok: true,
    provider,
    model: result.model,
    latencyMs: result.latencyMs,
    message: `Connection successful (${result.latencyMs}ms).`,
  });
}
