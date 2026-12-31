import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { AI_PROVIDERS, type AiProviderId, type JarvisThemePalette } from '../shared/types';
import {
  activateProvider,
  deleteApiKey,
  fetchKeyVaultStatus,
  saveApiKey,
  testProviderKey,
  type CustomProtocol,
  type ProviderVaultStatus,
} from '../services/apiKeys';

interface Props {
  user: User | null;
  palette: JarvisThemePalette;
  activeProvider: AiProviderId;
  onActiveProviderChanged: (provider: AiProviderId, model: string) => void;
}

interface DraftState {
  apiKey: string;
  showKey: boolean;
  model: string;
  customName: string;
  customEndpoint: string;
  customProtocol: CustomProtocol;
  replacing: boolean;
  busy: boolean;
  feedback: { ok: boolean; text: string } | null;
}

function emptyDraft(provider: AiProviderId): DraftState {
  const meta = AI_PROVIDERS.find((p) => p.id === provider);
  return {
    apiKey: '',
    showKey: false,
    model: meta?.defaultModel || 'gemini-2.5-flash',
    customName: '',
    customEndpoint: '',
    customProtocol: 'openai_compatible',
    replacing: false,
    busy: false,
    feedback: null,
  };
}

export const ApiKeyManager: React.FC<Props> = ({
  user,
  palette,
  activeProvider,
  onActiveProviderChanged,
}) => {
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [vaultError, setVaultError] = useState('');
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<Record<AiProviderId, ProviderVaultStatus | undefined>>({
    gemini: undefined,
    openai: undefined,
    claude: undefined,
    custom: undefined,
  });

  const [drafts, setDrafts] = useState<Record<AiProviderId, DraftState>>({
    gemini: emptyDraft('gemini'),
    openai: emptyDraft('openai'),
    claude: emptyDraft('claude'),
    custom: emptyDraft('custom'),
  });

  const updateDraft = (id: AiProviderId, patch: Partial<DraftState>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const loadVault = useCallback(async () => {
    if (!user) {
      setServerReady(null);
      setVaultError('');
      return;
    }
    setLoading(true);
    setVaultError('');
    try {
      const resp = await fetchKeyVaultStatus();
      setServerReady(resp.serverReady);
      if (resp.error) {
        setVaultError(resp.error);
      } else {
        const mapped: Record<AiProviderId, ProviderVaultStatus | undefined> = {
          gemini: undefined,
          openai: undefined,
          claude: undefined,
          custom: undefined,
        };
        for (const p of resp.providers) {
          mapped[p.provider] = p;
          setDrafts((prev) => ({
            ...prev,
            [p.provider]: {
              ...prev[p.provider],
              model: p.model || prev[p.provider].model,
              customName: p.customName || prev[p.provider].customName,
              customEndpoint: p.customEndpoint || prev[p.provider].customEndpoint,
              customProtocol: p.customProtocol || prev[p.provider].customProtocol,
            },
          }));
        }
        setRecords(mapped);
        const activeMeta = mapped[resp.activeProvider];
        onActiveProviderChanged(resp.activeProvider, activeMeta?.model || 'gemini-2.5-flash');
      }
    } catch (err) {
      setServerReady(false);
      setVaultError(
        err instanceof Error
          ? err.message
          : 'Vault API unreachable. Deploy to Vercel with CREDENTIAL_ENCRYPTION_KEY and FIREBASE_SERVICE_ACCOUNT_JSON.'
      );
    } finally {
      setLoading(false);
    }
  }, [user, onActiveProviderChanged]);

  useEffect(() => {
    void loadVault();
  }, [loadVault]);

  const activeRecord = records[activeProvider];
  const activeMeta = AI_PROVIDERS.find((p) => p.id === activeProvider);

  const handleTest = async (id: AiProviderId) => {
    const d = drafts[id];
    const rec = records[id];
    const hasNewKey = d.apiKey.trim().length > 0;
    if (!hasNewKey && !rec?.configured) {
      updateDraft(id, { feedback: { ok: false, text: 'Paste an API key first to test the connection.' } });
      return;
    }
    updateDraft(id, { busy: true, feedback: { ok: true, text: 'Testing real provider connection…' } });
    try {
      const res = await testProviderKey({
        provider: id,
        apiKey: hasNewKey ? d.apiKey.trim() : undefined,
        model: d.model,
        customEndpoint: id === 'custom' ? d.customEndpoint : undefined,
        customProtocol: id === 'custom' ? d.customProtocol : undefined,
        useSavedKey: !hasNewKey,
      });
      updateDraft(id, { busy: false, feedback: { ok: res.ok, text: res.message } });
      if (!hasNewKey) void loadVault();
    } catch (err) {
      updateDraft(id, { busy: false, feedback: { ok: false, text: String(err) } });
    }
  };

  const handleSave = async (id: AiProviderId) => {
    const d = drafts[id];
    const rec = records[id];
    if (!d.apiKey.trim()) {
      updateDraft(id, { feedback: { ok: false, text: 'Enter an API key before saving.' } });
      return;
    }
    updateDraft(id, { busy: true, feedback: null });
    try {
      const res = await saveApiKey({
        action: rec?.configured ? 'replace' : 'save',
        provider: id,
        apiKey: d.apiKey.trim(),
        model: d.model.trim(),
        customName: id === 'custom' ? d.customName.trim() : undefined,
        customEndpoint: id === 'custom' ? d.customEndpoint.trim() : undefined,
        customProtocol: id === 'custom' ? d.customProtocol : undefined,
        activate: true,
      });
      if (!res.ok) {
        updateDraft(id, { busy: false, feedback: { ok: false, text: res.error || 'Could not save API key.' } });
        return;
      }
      // Immediately clear plaintext key from React memory after encrypted server save!
      updateDraft(id, {
        apiKey: '',
        showKey: false,
        replacing: false,
        busy: false,
        feedback: { ok: true, text: `Saved & activated (${res.maskedKey || 'encrypted'}).` },
      });
      onActiveProviderChanged(id, d.model.trim());
      await loadVault();
    } catch (err) {
      updateDraft(id, { busy: false, feedback: { ok: false, text: String(err) } });
    }
  };

  const handleActivate = async (id: AiProviderId) => {
    updateDraft(id, { busy: true, feedback: null });
    const res = await activateProvider(id);
    if (res.ok) {
      updateDraft(id, { busy: false, feedback: { ok: true, text: 'Activated for AI conversations.' } });
      onActiveProviderChanged(id, drafts[id].model);
      await loadVault();
    } else {
      updateDraft(id, { busy: false, feedback: { ok: false, text: res.error || 'Activation failed.' } });
    }
  };

  const handleDelete = async (id: AiProviderId) => {
    updateDraft(id, { busy: true, feedback: null });
    const res = await deleteApiKey(id);
    if (res.ok) {
      updateDraft(id, { apiKey: '', replacing: false, busy: false, feedback: { ok: true, text: 'Saved key deleted securely.' } });
      await loadVault();
    } else {
      updateDraft(id, { busy: false, feedback: { ok: false, text: res.error || 'Delete failed.' } });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* API Status Dashboard */}
      <div className="glass">
        <div className="between" style={{ marginBottom: 10 }}>
          <div className="row">
            <ShieldCheck size={18} color={palette.primary} />
            <h3 style={{ margin: 0, color: palette.primary }}>API STATUS DASHBOARD</h3>
          </div>
          <div className="row">
            <span className="pill ok">NO OLLAMA</span>
            {user && (
              <button className="hud-btn" onClick={() => void loadVault()} disabled={loading}>
                <RefreshCw size={14} /> Refresh
              </button>
            )}
          </div>
        </div>

        <div className="cards-grid">
          <div className="glass" style={{ padding: 12 }}>
            <div className="muted">Active Provider</div>
            <strong style={{ color: palette.primary, fontSize: 16 }}>
              {activeMeta?.displayName || activeProvider.toUpperCase()}
            </strong>
          </div>
          <div className="glass" style={{ padding: 12 }}>
            <div className="muted">Active Model</div>
            <strong style={{ color: palette.secondary, fontSize: 14 }}>
              {activeRecord?.model || drafts[activeProvider].model}
            </strong>
          </div>
          <div className="glass" style={{ padding: 12 }}>
            <div className="muted">Connection Status</div>
            <strong
              style={{
                color:
                  activeRecord?.configured || activeRecord?.serverFallbackAvailable
                    ? palette.success
                    : palette.warning,
              }}
            >
              {activeRecord?.lastTestStatus === 'connected'
                ? 'Connected (Verified)'
                : activeRecord?.configured
                  ? 'Saved (Encrypted)'
                  : activeRecord?.serverFallbackAvailable
                    ? 'Server Fallback Active'
                    : 'Disconnected'}
            </strong>
          </div>
          <div className="glass" style={{ padding: 12 }}>
            <div className="muted">Requests (This Account)</div>
            <strong>{activeRecord?.requestCount ?? 0}</strong>
          </div>
        </div>

        {activeRecord?.lastTestAt && (
          <p className="muted" style={{ marginTop: 10, marginBottom: 0 }}>
            Last test: {new Date(activeRecord.lastTestAt).toLocaleString()} ({activeRecord.lastTestStatus})
          </p>
        )}
        {activeRecord?.lastError && (
          <p style={{ color: palette.danger, fontSize: 12, marginTop: 6, marginBottom: 0 }}>
            Last error: {activeRecord.lastError}
          </p>
        )}
      </div>

      {/* Section Title */}
      <div className="between">
        <div className="row">
          <KeyRound size={18} color={palette.primary} />
          <h3 style={{ margin: 0, color: palette.primary }}>MY AI API KEYS</h3>
        </div>
        <span className="pill">AES-256-GCM Server Vault</span>
      </div>

      <p className="muted" style={{ margin: 0 }}>
        Save your own Google Gemini (default), OpenAI, Anthropic Claude, or compatible HTTPS AI keys directly inside JARVIS — no manual Vercel variable edits required per user key. Keys are encrypted on the server, never saved in browser storage, never returned as plaintext, and permanently blocked from direct client Firestore reads.
      </p>

      {!user && (
        <div className="glass" style={{ borderColor: palette.warning }}>
          <div className="row">
            <AlertTriangle size={18} color={palette.warning} />
            <strong>Sign in with Google required</strong>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            Your encrypted API keys are strictly bound to your verified Google account. Sign in from the top bar to manage your keys across Web, Windows, and Android.
          </p>
        </div>
      )}

      {user && vaultError && (
        <div className="glass" style={{ borderColor: palette.warning }}>
          <div className="row">
            <AlertTriangle size={18} color={palette.warning} />
            <strong>Backend Vault Setup Notice</strong>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            {vaultError}
            {serverReady === false && (
              <>
                <br />
                One-time Vercel secrets required (NOT per user key): <code>CREDENTIAL_ENCRYPTION_KEY</code> (32-byte hex/base64) and <code>FIREBASE_SERVICE_ACCOUNT_JSON</code>. Browser storage is intentionally NOT used as an insecure fallback.
              </>
            )}
          </p>
        </div>
      )}

      {/* Provider Cards */}
      <div className="cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))' }}>
        {AI_PROVIDERS.map((meta) => {
          const rec = records[meta.id];
          const d = drafts[meta.id];
          const isAct = activeProvider === meta.id;
          const showInput = !rec?.configured || d.replacing;
          const statusLabel =
            rec?.lastTestStatus === 'connected'
              ? 'CONNECTED'
              : rec?.configured
                ? 'SAVED'
                : rec?.serverFallbackAvailable
                  ? 'FALLBACK'
                  : 'NOT SET';

          return (
            <div
              key={meta.id}
              className="glass"
              style={{
                borderColor: isAct ? palette.primary : palette.borderGlow,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div className="between">
                <div>
                  <strong style={{ fontSize: 15, color: palette.onBackground }}>
                    {meta.displayName} {meta.id === 'gemini' ? '(Default)' : ''}
                  </strong>
                  <div className="muted" style={{ fontSize: 11 }}>{meta.description}</div>
                </div>
                <span className={`pill ${rec?.configured ? 'ok' : rec?.serverFallbackAvailable ? 'warn' : ''}`}>
                  {statusLabel}
                </span>
              </div>

              {rec?.configured && (
                <div className="between" style={{ fontSize: 12, color: palette.secondary }}>
                  <span>Stored key: {rec.maskedKey}</span>
                  {isAct && (
                    <span className="row" style={{ gap: 4, color: palette.success }}>
                      <CheckCircle2 size={14} /> Active
                    </span>
                  )}
                </div>
              )}

              {meta.id === 'custom' && (
                <>
                  <input
                    className="hud-input"
                    placeholder="Provider display name"
                    value={d.customName}
                    onChange={(e) => updateDraft(meta.id, { customName: e.target.value })}
                    disabled={!user || d.busy}
                  />
                  <input
                    className="hud-input"
                    placeholder="https://api.example.com/v1"
                    value={d.customEndpoint}
                    onChange={(e) => updateDraft(meta.id, { customEndpoint: e.target.value })}
                    disabled={!user || d.busy}
                  />
                  <select
                    className="hud-select"
                    value={d.customProtocol}
                    onChange={(e) => updateDraft(meta.id, { customProtocol: e.target.value as CustomProtocol })}
                    disabled={!user || d.busy}
                  >
                    <option value="openai_compatible">OpenAI-Compatible (/chat/completions)</option>
                    <option value="anthropic_compatible">Anthropic-Compatible (/messages)</option>
                  </select>
                </>
              )}

              <label className="muted" style={{ fontSize: 11 }}>Model Selection</label>
              {meta.models.length > 1 ? (
                <select
                  className="hud-select"
                  value={d.model}
                  onChange={(e) => updateDraft(meta.id, { model: e.target.value })}
                  disabled={!user || d.busy}
                >
                  {meta.models.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="hud-input"
                  placeholder="Model identifier"
                  value={d.model}
                  onChange={(e) => updateDraft(meta.id, { model: e.target.value })}
                  disabled={!user || d.busy}
                />
              )}

              {showInput && (
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input
                    type={d.showKey ? 'text' : 'password'}
                    autoComplete="off"
                    spellCheck={false}
                    className="hud-input"
                    placeholder={`Paste ${meta.displayName} API key`}
                    value={d.apiKey}
                    onChange={(e) => updateDraft(meta.id, { apiKey: e.target.value })}
                    disabled={!user || d.busy}
                  />
                  <button
                    type="button"
                    className="hud-btn"
                    onClick={() => updateDraft(meta.id, { showKey: !d.showKey })}
                    aria-label={d.showKey ? 'Hide API key' : 'Show API key'}
                    disabled={!user || d.busy}
                  >
                    {d.showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              )}

              <div className="row">
                <button
                  type="button"
                  className="hud-btn"
                  onClick={() => void handleTest(meta.id)}
                  disabled={!user || d.busy}
                >
                  Test Connection
                </button>
                {showInput ? (
                  <button
                    type="button"
                    className="hud-btn primary"
                    onClick={() => void handleSave(meta.id)}
                    disabled={!user || d.busy || !d.apiKey.trim()}
                  >
                    Save & Activate
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="hud-btn"
                      onClick={() => updateDraft(meta.id, { replacing: true, apiKey: '', feedback: null })}
                      disabled={!user || d.busy}
                    >
                      Replace Key
                    </button>
                    {!isAct && (
                      <button
                        type="button"
                        className="hud-btn primary"
                        onClick={() => void handleActivate(meta.id)}
                        disabled={!user || d.busy}
                      >
                        Activate
                      </button>
                    )}
                  </>
                )}
                {rec?.configured && (
                  <button
                    type="button"
                    className="hud-btn danger"
                    onClick={() => void handleDelete(meta.id)}
                    disabled={!user || d.busy}
                    title="Delete saved key"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                )}
              </div>

              {d.feedback && (
                <div style={{ fontSize: 12, color: d.feedback.ok ? palette.success : palette.danger }}>
                  {d.feedback.text}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
