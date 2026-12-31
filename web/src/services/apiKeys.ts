import type { AiProviderId } from '../shared/types';
import { getCurrentIdToken } from './firebase';

export type CustomProtocol = 'openai_compatible' | 'anthropic_compatible';

export interface ProviderVaultStatus {
  provider: AiProviderId;
  configured: boolean;
  serverFallbackAvailable: boolean;
  maskedKey: string;
  model: string;
  customName: string;
  customEndpoint: string;
  customProtocol: CustomProtocol;
  lastTestAt: string;
  lastTestStatus: string;
  lastError: string;
  requestCount: number;
  updatedAt: string;
  isActive: boolean;
}

export interface VaultListResponse {
  serverReady: boolean;
  activeProvider: AiProviderId;
  providers: ProviderVaultStatus[];
  error?: string;
}

export interface KeyTestResult {
  ok: boolean;
  provider: AiProviderId;
  model?: string;
  latencyMs?: number;
  errorCode?: string;
  message: string;
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getCurrentIdToken();
  if (!token) {
    throw new Error('Sign in with Google first to manage your encrypted API keys.');
  }
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchKeyVaultStatus(): Promise<VaultListResponse> {
  const headers = await authHeaders();
  const res = await fetch('/api/keys/manage', { method: 'GET', headers });
  const data = (await res.json()) as Partial<VaultListResponse> & { error?: string };
  if (!res.ok) {
    return {
      serverReady: false,
      activeProvider: 'gemini',
      providers: [],
      error: data.error || `Server responded HTTP ${res.status}.`,
    };
  }
  return {
    serverReady: Boolean(data.serverReady),
    activeProvider: data.activeProvider || 'gemini',
    providers: data.providers || [],
  };
}

export async function saveApiKey(params: {
  action: 'save' | 'replace';
  provider: AiProviderId;
  apiKey: string;
  model: string;
  customName?: string;
  customEndpoint?: string;
  customProtocol?: CustomProtocol;
  activate?: boolean;
}): Promise<{ ok: boolean; maskedKey?: string; error?: string }> {
  const headers = await authHeaders();
  const res = await fetch('/api/keys/manage', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as { ok?: boolean; maskedKey?: string; error?: string };
  if (!res.ok) {
    return { ok: false, error: data.error || `Save failed (HTTP ${res.status}).` };
  }
  return { ok: true, maskedKey: data.maskedKey };
}

export async function activateProvider(provider: AiProviderId): Promise<{ ok: boolean; error?: string }> {
  const headers = await authHeaders();
  const res = await fetch('/api/keys/manage', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'activate', provider }),
  });
  const data = (await res.json()) as { error?: string };
  return res.ok ? { ok: true } : { ok: false, error: data.error || `Activation failed (HTTP ${res.status}).` };
}

export async function deleteApiKey(provider: AiProviderId): Promise<{ ok: boolean; error?: string }> {
  const headers = await authHeaders();
  const res = await fetch('/api/keys/manage', {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'delete', provider }),
  });
  const data = (await res.json()) as { error?: string };
  return res.ok ? { ok: true } : { ok: false, error: data.error || `Delete failed (HTTP ${res.status}).` };
}

export async function testProviderKey(params: {
  provider: AiProviderId;
  apiKey?: string;
  model?: string;
  customEndpoint?: string;
  customProtocol?: CustomProtocol;
  useSavedKey?: boolean;
}): Promise<KeyTestResult> {
  const headers = await authHeaders();
  const res = await fetch('/api/keys/test', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as Partial<KeyTestResult> & { error?: string };
  return {
    ok: Boolean(data.ok),
    provider: params.provider,
    model: data.model,
    latencyMs: data.latencyMs,
    errorCode: data.errorCode,
    message: data.message || data.error || `Test returned HTTP ${res.status}.`,
  };
}
