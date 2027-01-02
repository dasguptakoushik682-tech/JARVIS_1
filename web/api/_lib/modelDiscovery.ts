import { assertSafeCustomEndpoint } from './urlGuard.js';

export type ProviderId = 'gemini' | 'groq' | 'openai' | 'claude' | 'custom';
export type CustomProtocol = 'openai_compatible' | 'anthropic_compatible';

export interface DiscoveredModelsResult {
  ok: boolean;
  models: string[];
  preferredOrder: string[];
  errorCode?: 'invalid_key' | 'quota_exceeded' | 'rate_limited' | 'invalid_endpoint' | 'network_error' | 'no_models';
  errorMessage?: string;
}

const EXCLUDED_MODEL_SUBSTRINGS = [
  'whisper',
  'tts',
  'playai',
  'embed',
  'moderation',
  'guard',
  'prompt-guard',
  'dall-e',
  'gpt-image',
  'realtime',
  'transcribe',
  'audio',
  'rerank',
  'sora',
  'imagen',
  'veo',
  'aqa',
  'bison',
  'gecko',
  'text-embedding',
  'distil-whisper',
  'canopylabs/orpheus',
  'safeguard',
];

function isChatCompatibleId(provider: ProviderId, rawId: string): boolean {
  const id = rawId.trim().toLowerCase();
  if (!id) return false;
  if (EXCLUDED_MODEL_SUBSTRINGS.some((s) => id.includes(s))) return false;
  if (provider === 'openai') {
    return (
      id.startsWith('gpt-') ||
      id.startsWith('o1') ||
      id.startsWith('o3') ||
      id.startsWith('o4') ||
      id.startsWith('chatgpt-')
    );
  }
  if (provider === 'claude') {
    return id.includes('claude');
  }
  if (provider === 'gemini') {
    return id.includes('gemini');
  }
  return true;
}

function scoreModel(provider: ProviderId, rawId: string, savedModel?: string): number {
  const id = rawId.trim().toLowerCase();
  let score = 0;

  // Preserve the user's already-working saved model when it is still live!
  if (savedModel && rawId.trim() === savedModel.trim()) {
    score += 500;
  }

  // Avoid expensive flagship/pro models unless nothing else is available
  if (id.includes('opus') || id.includes('o1-pro') || id.includes('o3-pro') || id.includes('4.5-preview')) {
    score -= 80;
  }
  if (id.includes('preview') || id.includes('exp')) {
    score -= 12;
  }
  if (id.includes('legacy') || id.includes('deprecated')) {
    score -= 60;
  }

  if (provider === 'groq') {
    if (id === 'openai/gpt-oss-20b') score += 160;
    if (id.includes('llama-3.3-70b')) score += 140;
    if (id.includes('llama-3.1-8b-instant')) score += 135;
    if (id.includes('qwen')) score += 115;
    if (id.includes('gemma')) score += 100;
    if (id.includes('gpt-oss')) score += 120;
    if (id.includes('llama')) score += 90;
    if (id.includes('mixtral')) score += 70;
    if (id.includes('versatile') || id.includes('instant')) score += 20;
    if (id.includes('120b')) score -= 15; // prefer lower-latency 20b/70b/8b first
  } else if (provider === 'gemini') {
    if (id.includes('flash') && !id.includes('lite')) score += 140;
    if (id.includes('flash-lite')) score += 120;
    if (id.includes('2.5')) score += 40;
    if (id.includes('2.0')) score += 20;
    if (id.includes('pro')) score += 30;
    if (id.includes('thinking')) score -= 25;
  } else if (provider === 'openai') {
    if (id.includes('mini')) score += 140;
    if (id.includes('nano')) score += 115;
    if (id.startsWith('gpt-4.1-mini')) score += 30;
    if (id.startsWith('gpt-4o-mini')) score += 25;
    if (id.startsWith('gpt-4o')) score += 80;
    if (id.startsWith('gpt-5-mini')) score += 35;
    if (id.includes('codex')) score -= 50;
  } else if (provider === 'claude') {
    if (id.includes('sonnet')) score += 130;
    if (id.includes('haiku')) score += 120;
    if (id.includes('3-7') || id.includes('3-5') || id.includes('4')) score += 25;
  } else {
    if (id.includes('instruct') || id.includes('chat')) score += 50;
    if (id.includes('gpt-oss-20b')) score += 120;
    if (id.includes('llama') || id.includes('qwen') || id.includes('flash') || id.includes('mini')) score += 70;
  }

  return score;
}

export function rankCompatibleModels(provider: ProviderId, rawIds: string[], savedModel?: string): string[] {
  const unique = Array.from(new Set(rawIds.map((m) => m.trim()).filter(Boolean)));
  const compatible = unique.filter((id) => isChatCompatibleId(provider, id));
  compatible.sort((a, b) => scoreModel(provider, b, savedModel) - scoreModel(provider, a, savedModel));
  return compatible;
}

export async function discoverModels(input: {
  provider: ProviderId;
  apiKey: string;
  customEndpoint?: string;
  customProtocol?: CustomProtocol;
  savedModel?: string;
  timeoutMs?: number;
}): Promise<DiscoveredModelsResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 12000);

  try {
    let url = '';
    const headers: Record<string, string> = {};

    if (input.provider === 'gemini') {
      url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
      headers['x-goog-api-key'] = input.apiKey;
    } else if (input.provider === 'groq') {
      url = 'https://api.groq.com/openai/v1/models';
      headers.Authorization = `Bearer ${input.apiKey}`;
    } else if (input.provider === 'openai') {
      url = 'https://api.openai.com/v1/models';
      headers.Authorization = `Bearer ${input.apiKey}`;
    } else if (input.provider === 'claude') {
      url = 'https://api.anthropic.com/v1/models?limit=50';
      headers['x-api-key'] = input.apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else {
      let safeBase: string;
      try {
        safeBase = await assertSafeCustomEndpoint(input.customEndpoint || '');
      } catch (err) {
        return {
          ok: false,
          models: [],
          preferredOrder: [],
          errorCode: 'invalid_endpoint',
          errorMessage: err instanceof Error ? err.message : 'Invalid custom HTTPS endpoint.',
        };
      }
      url = `${safeBase}/models`;
      if (input.customProtocol === 'anthropic_compatible') {
        if (input.apiKey) headers['x-api-key'] = input.apiKey;
        headers['anthropic-version'] = '2023-06-01';
      } else if (input.apiKey) {
        headers.Authorization = `Bearer ${input.apiKey}`;
      }
    }

    const res = await fetch(url, {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: controller.signal,
    });
    const rawText = await res.text();

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          models: [],
          preferredOrder: [],
          errorCode: 'invalid_key',
          errorMessage: 'Invalid API key or unauthorized access.',
        };
      }
      if (res.status === 429) {
        return {
          ok: false,
          models: [],
          preferredOrder: [],
          errorCode: 'rate_limited',
          errorMessage: 'Rate limit exceeded while listing available models.',
        };
      }
      if (res.status === 402) {
        return {
          ok: false,
          models: [],
          preferredOrder: [],
          errorCode: 'quota_exceeded',
          errorMessage: 'Billing required or quota exceeded on this account.',
        };
      }
      return {
        ok: false,
        models: [],
        preferredOrder: [],
        errorCode: 'no_models',
        errorMessage: `Provider model listing returned HTTP ${res.status}.`,
      };
    }

    let rawIds: string[] = [];
    if (input.provider === 'gemini') {
      const parsed = JSON.parse(rawText) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      rawIds = (parsed.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);
    } else {
      const parsed = JSON.parse(rawText) as {
        data?: Array<{ id?: string; active?: boolean }>;
      };
      rawIds = (parsed.data || [])
        .filter((m) => m.active !== false && typeof m.id === 'string')
        .map((m) => String(m.id));
    }

    const ranked = rankCompatibleModels(input.provider, rawIds, input.savedModel);
    if (ranked.length === 0) {
      return {
        ok: false,
        models: rawIds,
        preferredOrder: [],
        errorCode: 'no_models',
        errorMessage: 'No compatible chat models were returned for this API key.',
      };
    }

    return {
      ok: true,
      models: rawIds,
      preferredOrder: ranked,
    };
  } catch (err) {
    return {
      ok: false,
      models: [],
      preferredOrder: [],
      errorCode: 'network_error',
      errorMessage: err instanceof Error && err.name === 'AbortError'
        ? 'Timed out while discovering available models.'
        : 'Network error while discovering available models.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function discoverTranscriptionModel(
  provider: 'groq' | 'openai',
  apiKey: string
): Promise<string | null> {
  const res = await discoverModels({ provider, apiKey, timeoutMs: 10000 });
  const all = res.models.map((m) => m.trim()).filter(Boolean);
  if (provider === 'groq') {
    const turbo = all.find((id) => id.toLowerCase().includes('whisper-large-v3-turbo'));
    if (turbo) return turbo;
    const large = all.find((id) => id.toLowerCase().includes('whisper-large-v3'));
    if (large) return large;
    const anyWhisper = all.find((id) => id.toLowerCase().includes('whisper'));
    return anyWhisper || null;
  }
  const openaiWhisper =
    all.find((id) => id.toLowerCase() === 'gpt-4o-mini-transcribe') ||
    all.find((id) => id.toLowerCase() === 'whisper-1') ||
    all.find((id) => id.toLowerCase().includes('transcribe') || id.toLowerCase().includes('whisper'));
  return openaiWhisper || null;
}

export function isGroqEndpoint(url: string): boolean {
  const clean = (url || '').trim().toLowerCase();
  return clean.includes('api.groq.com');
}
