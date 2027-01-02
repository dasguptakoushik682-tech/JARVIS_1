import {
  discoverModels,
  type CustomProtocol,
  type ProviderId,
} from './modelDiscovery.js';
import { assertSafeCustomEndpoint } from './urlGuard.js';

export type { CustomProtocol, ProviderId };

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

export interface ProviderCallInput {
  provider: ProviderId;
  apiKey: string;
  model?: string;
  customEndpoint?: string;
  customProtocol?: CustomProtocol;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  timeoutMs?: number;
}

export interface ProviderCallResult {
  ok: boolean;
  provider: ProviderId;
  model: string;
  text: string;
  latencyMs: number;
  errorCode?:
    | 'invalid_key'
    | 'model_unavailable'
    | 'quota_exceeded'
    | 'rate_limited'
    | 'provider_unavailable'
    | 'network_error'
    | 'invalid_endpoint';
  errorMessage?: string;
}

export function scrubPotentialKey(text: string, apiKey: string): string {
  if (!text) return '';
  let out = text.slice(0, 320);
  if (apiKey && apiKey.length >= 6) {
    out = out.split(apiKey).join('[REDACTED]');
  }
  return out;
}

function classifyHttpError(status: number, bodyText: string, apiKey: string): {
  code: NonNullable<ProviderCallResult['errorCode']>;
  message: string;
} {
  const lower = bodyText.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('incorrect api key')
  ) {
    return { code: 'invalid_key', message: 'Invalid API key or unauthorized access.' };
  }
  if (
    status === 404 ||
    lower.includes('model not found') ||
    lower.includes('does not exist') ||
    lower.includes('decommissioned') ||
    lower.includes('deprecated') ||
    lower.includes('not supported for generatecontent') ||
    lower.includes('model_not_found')
  ) {
    return { code: 'model_unavailable', message: 'Selected model is unavailable for this API key or endpoint.' };
  }
  if (lower.includes('insufficient_quota') || lower.includes('quota') || lower.includes('billing') || status === 402) {
    return { code: 'quota_exceeded', message: 'Quota exceeded or billing required on this provider account.' };
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('resource_exhausted')) {
    return { code: 'rate_limited', message: 'Rate limit exceeded. Wait briefly and try again.' };
  }
  if (status >= 500) {
    return { code: 'provider_unavailable', message: `Provider service unavailable (HTTP ${status}).` };
  }
  return {
    code: 'provider_unavailable',
    message: `Provider returned HTTP ${status}: ${scrubPotentialKey(bodyText, apiKey)}`,
  };
}

export async function invokeProvider(input: ProviderCallInput): Promise<ProviderCallResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 20000);

  try {
    const model = (input.model || '').trim();
    if (!model) {
      return {
        ok: false,
        provider: input.provider,
        model: '',
        text: '',
        latencyMs: Date.now() - started,
        errorCode: 'model_unavailable',
        errorMessage: 'No compatible model available yet. Run automatic discovery first.',
      };
    }

    const safeMessages = input.messages.slice(-12).map((m) => ({
      role: m.role,
      content: String(m.content || '').slice(0, 8000),
    }));

    if (input.provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': input.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemPrompt }] },
          contents: safeMessages.map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      if (!res.ok) {
        const err = classifyHttpError(res.status, raw, input.apiKey);
        return { ok: false, provider: 'gemini', model, text: '', latencyMs: Date.now() - started, errorCode: err.code, errorMessage: err.message };
      }
      const data = JSON.parse(raw) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response text returned.';
      return { ok: true, provider: 'gemini', model, text, latencyMs: Date.now() - started };
    }

    if (input.provider === 'groq') {
      const res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: input.systemPrompt }, ...safeMessages],
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      if (!res.ok) {
        const err = classifyHttpError(res.status, raw, input.apiKey);
        return { ok: false, provider: 'groq', model, text: '', latencyMs: Date.now() - started, errorCode: err.code, errorMessage: err.message };
      }
      const data = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content || 'No response text returned.';
      return { ok: true, provider: 'groq', model, text, latencyMs: Date.now() - started };
    }

    if (input.provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${input.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: input.systemPrompt }, ...safeMessages],
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      if (!res.ok) {
        const err = classifyHttpError(res.status, raw, input.apiKey);
        return { ok: false, provider: 'openai', model, text: '', latencyMs: Date.now() - started, errorCode: err.code, errorMessage: err.message };
      }
      const data = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content || 'No response text returned.';
      return { ok: true, provider: 'openai', model, text, latencyMs: Date.now() - started };
    }

    if (input.provider === 'claude') {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': input.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: 1024,
          system: input.systemPrompt,
          messages: safeMessages.map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          })),
        }),
        signal: controller.signal,
      });
      const raw = await res.text();
      if (!res.ok) {
        const err = classifyHttpError(res.status, raw, input.apiKey);
        return { ok: false, provider: 'claude', model, text: '', latencyMs: Date.now() - started, errorCode: err.code, errorMessage: err.message };
      }
      const data = JSON.parse(raw) as { content?: Array<{ text?: string }> };
      const text = data.content?.[0]?.text || 'No response text returned.';
      return { ok: true, provider: 'claude', model, text, latencyMs: Date.now() - started };
    }

    // Custom HTTPS provider with SSRF protection
    let safeBase: string;
    try {
      safeBase = await assertSafeCustomEndpoint(input.customEndpoint || '');
    } catch (err) {
      return {
        ok: false,
        provider: 'custom',
        model,
        text: '',
        latencyMs: Date.now() - started,
        errorCode: 'invalid_endpoint',
        errorMessage: err instanceof Error ? err.message : 'Invalid custom endpoint.',
      };
    }

    const isAnthropic = input.customProtocol === 'anthropic_compatible';
    const endpoint = isAnthropic ? `${safeBase}/messages` : `${safeBase}/chat/completions`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (isAnthropic) {
      if (input.apiKey) headers['x-api-key'] = input.apiKey;
      headers['anthropic-version'] = '2023-06-01';
    } else if (input.apiKey) {
      headers.Authorization = `Bearer ${input.apiKey}`;
    }

    const payload = isAnthropic
      ? {
          model,
          max_tokens: 1024,
          system: input.systemPrompt,
          messages: safeMessages.map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          })),
        }
      : {
          model,
          messages: [{ role: 'system', content: input.systemPrompt }, ...safeMessages],
        };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      redirect: 'error',
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      const err = classifyHttpError(res.status, raw, input.apiKey);
      return { ok: false, provider: 'custom', model, text: '', latencyMs: Date.now() - started, errorCode: err.code, errorMessage: err.message };
    }
    const parsed = JSON.parse(raw) as {
      choices?: Array<{ message?: { content?: string } }>;
      content?: Array<{ text?: string }>;
    };
    const text = isAnthropic
      ? parsed.content?.[0]?.text || 'No response text returned.'
      : parsed.choices?.[0]?.message?.content || 'No response text returned.';
    return { ok: true, provider: 'custom', model, text, latencyMs: Date.now() - started };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      provider: input.provider,
      model: input.model || '',
      text: '',
      latencyMs: Date.now() - started,
      errorCode: 'network_error',
      errorMessage: isAbort ? 'Connection timed out while contacting the provider.' : 'Network error while contacting the provider.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Automatic model discovery + verified compatibility probe/failover.
 * Never invents model identifiers — queries the live provider catalog when needed.
 */
export async function invokeWithAutoModel(
  input: Omit<ProviderCallInput, 'model'> & { savedModel?: string }
): Promise<ProviderCallResult & { modelChanged: boolean; discoveredCount: number }> {
  const started = Date.now();
  const saved = (input.savedModel || '').trim();

  // Fast path: reuse previously verified/saved model (e.g. Groq openai/gpt-oss-20b) directly.
  if (saved) {
    const firstTry = await invokeProvider({ ...input, model: saved });
    if (firstTry.ok) {
      return { ...firstTry, modelChanged: false, discoveredCount: 0 };
    }
    // Fail fast on auth/quota/endpoint errors — changing models won't fix a bad key.
    if (
      firstTry.errorCode === 'invalid_key' ||
      firstTry.errorCode === 'quota_exceeded' ||
      firstTry.errorCode === 'invalid_endpoint'
    ) {
      return { ...firstTry, modelChanged: false, discoveredCount: 0 };
    }
  }

  const discovery = await discoverModels({
    provider: input.provider,
    apiKey: input.apiKey,
    customEndpoint: input.customEndpoint,
    customProtocol: input.customProtocol,
    savedModel: saved,
  });

  if (!discovery.ok || discovery.preferredOrder.length === 0) {
    return {
      ok: false,
      provider: input.provider,
      model: saved,
      text: '',
      latencyMs: Date.now() - started,
      errorCode:
        discovery.errorCode === 'invalid_key'
          ? 'invalid_key'
          : discovery.errorCode === 'quota_exceeded'
            ? 'quota_exceeded'
            : discovery.errorCode === 'rate_limited'
              ? 'rate_limited'
              : discovery.errorCode === 'invalid_endpoint'
                ? 'invalid_endpoint'
                : 'model_unavailable',
      errorMessage: discovery.errorMessage || 'No compatible AI models were discovered for this provider.',
      modelChanged: false,
      discoveredCount: discovery.models.length,
    };
  }

  // Probe up to top 5 ranked live models, skipping one we already tried above.
  const candidates = discovery.preferredOrder.filter((m) => m !== saved).slice(0, 5);
  const toTry = candidates.length > 0 ? candidates : discovery.preferredOrder.slice(0, 5);
  let lastResult: ProviderCallResult | null = null;

  for (const candidate of toTry) {
    const res = await invokeProvider({ ...input, model: candidate });
    if (res.ok) {
      return {
        ...res,
        modelChanged: candidate !== saved,
        discoveredCount: discovery.preferredOrder.length,
      };
    }
    lastResult = res;
    if (res.errorCode === 'invalid_key' || res.errorCode === 'quota_exceeded' || res.errorCode === 'invalid_endpoint') {
      break;
    }
  }

  return {
    ...(lastResult || {
      ok: false,
      provider: input.provider,
      model: '',
      text: '',
      latencyMs: Date.now() - started,
      errorCode: 'model_unavailable' as const,
      errorMessage: 'No compatible model passed the live verification check.',
    }),
    modelChanged: false,
    discoveredCount: discovery.preferredOrder.length,
  };
}
