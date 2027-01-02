/**
 * Vercel Serverless Function: /api/ai/transcribe
 *
 * Multilingual speech-to-text proxy (English / Hindi / Bengali / Mixed)
 * using the user's encrypted Groq (Whisper) or OpenAI key stored in Firestore.
 * Never exposes API keys to the browser.
 */

import { decryptSecret, isEncryptionConfigured, type EncryptedEnvelope } from '../_lib/crypto.js';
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
import { discoverTranscriptionModel, isGroqEndpoint } from '../_lib/modelDiscovery.js';
import { GROQ_BASE_URL, scrubPotentialKey } from '../_lib/providers.js';

interface TranscribeBody {
  audioBase64?: string;
  mimeType?: string;
  language?: string; // 'auto' | 'en-IN' | 'hi-IN' | 'bn-IN'
}

const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // 4 MB limit

export default async function handler(req: MinimalReq, res: MinimalRes) {
  setSecureApiHeaders(res);
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const body = parseJsonBody<TranscribeBody>(req);
  const b64 = (body.audioBase64 || '').trim();
  if (!b64) {
    return res.status(400).json({ error: 'Audio payload is required.' });
  }

  let audioBuffer: Buffer;
  try {
    audioBuffer = Buffer.from(b64, 'base64');
  } catch {
    return res.status(400).json({ error: 'Invalid base64 audio payload.' });
  }
  if (audioBuffer.length < 100 || audioBuffer.length > MAX_AUDIO_BYTES) {
    return res.status(400).json({ error: 'Audio clip is empty or exceeds the 4 MB limit.' });
  }

  let uid: string | null = null;
  if (isAdminConfigured() && req.headers?.authorization) {
    try {
      const decoded = await verifyBearerToken(req);
      uid = decoded.uid;
    } catch (err) {
      if (err instanceof AuthError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return res.status(401).json({ error: 'Authentication failed.' });
    }
  }

  let sttProvider: 'groq' | 'openai' | null = null;
  let apiKey = '';

  if (uid && isEncryptionConfigured()) {
    const db = getAdminFirestore();
    const credsCol = db.collection('users').doc(uid).collection('aiCredentials');
    const [groqSnap, customSnap, openaiSnap] = await Promise.all([
      credsCol.doc('groq').get(),
      credsCol.doc('custom').get(),
      credsCol.doc('openai').get(),
    ]);

    const groqDoc = groqSnap.data();
    const customDoc = customSnap.data();
    const openaiDoc = openaiSnap.data();

    try {
      if (groqDoc?.encrypted) {
        apiKey = decryptSecret(groqDoc.encrypted as EncryptedEnvelope);
        sttProvider = 'groq';
      } else if (
        customDoc?.encrypted &&
        typeof customDoc.customEndpoint === 'string' &&
        isGroqEndpoint(customDoc.customEndpoint)
      ) {
        apiKey = decryptSecret(customDoc.encrypted as EncryptedEnvelope);
        sttProvider = 'groq';
      } else if (openaiDoc?.encrypted) {
        apiKey = decryptSecret(openaiDoc.encrypted as EncryptedEnvelope);
        sttProvider = 'openai';
      }
    } catch {
      return res.status(500).json({ error: 'Could not decrypt saved API key for speech transcription.' });
    }
  }

  if (!apiKey) {
    if (process.env.GROQ_API_KEY?.trim()) {
      apiKey = process.env.GROQ_API_KEY.trim();
      sttProvider = 'groq';
    } else if (process.env.OPENAI_API_KEY?.trim()) {
      apiKey = process.env.OPENAI_API_KEY.trim();
      sttProvider = 'openai';
    }
  }

  if (!sttProvider || !apiKey) {
    return res.status(503).json({
      error: 'Connect a Groq or OpenAI key in Settings → MY AI API KEYS for cloud multilingual transcription.',
      errorCode: 'stt_unavailable',
    });
  }

  const model = await discoverTranscriptionModel(sttProvider, apiKey);
  if (!model) {
    return res.status(502).json({
      error: `No compatible speech-transcription model is available on your ${sttProvider.toUpperCase()} account.`,
      errorCode: 'model_unavailable',
    });
  }

  const mime = (body.mimeType || 'audio/webm').split(';')[0].trim();
  const ext = mime.includes('wav') ? 'wav' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(audioBuffer)], { type: mime }), `voice.${ext}`);
  form.append('model', model);
  form.append('response_format', 'verbose_json');

  const rawLang = (body.language || 'auto').toLowerCase();
  if (rawLang.startsWith('hi')) form.append('language', 'hi');
  else if (rawLang.startsWith('bn')) form.append('language', 'bn');
  else if (rawLang.startsWith('en')) form.append('language', 'en');

  const endpoint =
    sttProvider === 'groq'
      ? `${GROQ_BASE_URL}/audio/transcriptions`
      : 'https://api.openai.com/v1/audio/transcriptions';

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    const raw = await resp.text();
    if (!resp.ok) {
      return res.status(resp.status === 429 ? 429 : 502).json({
        error: `Transcription failed (HTTP ${resp.status}): ${scrubPotentialKey(raw, apiKey)}`,
      });
    }
    const parsed = JSON.parse(raw) as { text?: string; language?: string };
    return res.status(200).json({
      ok: true,
      text: (parsed.text || '').trim(),
      language: parsed.language || rawLang,
      provider: sttProvider,
      model,
    });
  } catch {
    return res.status(502).json({ error: 'Network error while transcribing audio.' });
  }
}
