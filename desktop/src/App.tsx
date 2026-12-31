import React, { useEffect, useState } from 'react';
import { AI_PROVIDERS, DEFAULT_PREFERENCES, type JarvisThemeId } from '@shared/types';
import { THEME_OPTIONS, resolveJarvisPalette } from '@shared/themes';
import type { JarvisDesktopBridge } from '../electron/preload';

declare global {
  interface Window {
    jarvisDesktop?: JarvisDesktopBridge;
  }
}

function getLocalGreeting(owner = 'Koushik'): string {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return `Good morning, ${owner}!`;
  if (h >= 12 && h < 17) return `Good afternoon, ${owner}!`;
  if (h >= 17 && h < 21) return `Good evening, ${owner}!`;
  return `Good night, ${owner}!`;
}

export default function App() {
  const [themeId, setThemeId] = useState<JarvisThemeId>(DEFAULT_PREFERENCES.themeId);
  const [showWelcome, setShowWelcome] = useState(true);
  const [agentOnline, setAgentOnline] = useState(false);
  const [paused, setPaused] = useState(false);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [autoStart, setAutoStart] = useState(false);
  const [volume, setVolume] = useState(60);
  const [brightness, setBrightness] = useState(70);
  const [lastResult, setLastResult] = useState('Ready — connected to local Windows 11 agent.');
  const [telemetry, setTelemetry] = useState<Record<string, unknown>>({});
  const [pendingPower, setPendingPower] = useState<'power_restart' | 'power_shutdown' | null>(null);
  const [secretStatus, setSecretStatus] = useState({ gemini: false, openai: false, claude: false, custom: false, dpapiAvailable: false });
  const [keyInput, setKeyInput] = useState('');
  const [keySlot, setKeySlot] = useState<'gemini_key' | 'openai_key' | 'claude_key' | 'custom_key'>('gemini_key');

  const palette = resolveJarvisPalette({
    ...DEFAULT_PREFERENCES,
    themeId,
  });

  useEffect(() => {
    const timer = setTimeout(() => setShowWelcome(false), 2000);
    window.jarvisDesktop?.onTrayState((s) => {
      setPaused(s.paused);
    });
    const poll = async () => {
      if (!window.jarvisDesktop) return;
      const health = await window.jarvisDesktop.agentHealth();
      setAgentOnline(Boolean(health.ok));
      setPaused(Boolean(health.paused));
      setScreenEnabled(Boolean(health.screenCaptureEnabled));
      const t = await window.jarvisDesktop.agentTelemetry();
      if (t && typeof t === 'object' && 'data' in t) {
        setTelemetry((t as { data: Record<string, unknown> }).data);
      }
      setSecretStatus(await window.jarvisDesktop.getSecretStatus());
      setAutoStart(await window.jarvisDesktop.getAutoStart());
    };
    void poll();
    const id = setInterval(poll, 5000);
    return () => {
      clearTimeout(timer);
      clearInterval(id);
    };
  }, []);

  async function exec(toolName: string, target = '', numericValue?: number, confirmed = false) {
    if (!window.jarvisDesktop) {
      setLastResult('Preview mode: launch via Electron on Windows 11 for native execution.');
      return;
    }
    const res = await window.jarvisDesktop.agentExecute({ toolName, target, numericValue, confirmed });
    setLastResult(`${String(res.status || 'INFO')}: ${String(res.message || '')}`);
  }

  return (
    <div
      className="hud-shell"
      style={{
        ['--bg' as string]: palette.background,
        ['--surface' as string]: palette.surface,
        ['--primary' as string]: palette.primary,
        ['--secondary' as string]: palette.secondary,
        ['--text' as string]: palette.onBackground,
        ['--muted' as string]: palette.onSurfaceMuted,
        ['--border' as string]: palette.borderGlow,
      }}
    >
      {showWelcome && (
        <div className="welcome-overlay">
          <div className="core-ring">
            <strong style={{ color: palette.primary, letterSpacing: 4 }}>JARVIS</strong>
            <span style={{ fontSize: 11, color: palette.secondary }}>INITIALIZING</span>
          </div>
          <h1 style={{ color: palette.primary, marginBottom: 4 }}>{getLocalGreeting('Koushik')}</h1>
          <p style={{ color: palette.onSurfaceMuted }}>Siliguri, West Bengal, India • Windows 11 Command Center</p>
        </div>
      )}

      <header className="hud-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong style={{ letterSpacing: 3, color: palette.primary }}>JARVIS DESKTOP</strong>
          <span style={{ fontSize: 12, color: agentOnline ? palette.success : palette.warning }}>
            ● Agent {agentOnline ? 'Connected (127.0.0.1:8765)' : 'Offline'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select className="hud-btn" value={themeId} onChange={(e) => setThemeId(e.target.value as JarvisThemeId)}>
            {THEME_OPTIONS.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
          <button
            className="hud-btn danger"
            onClick={async () => {
              const next = !paused;
              setPaused(next);
              await window.jarvisDesktop?.agentSafety({ paused: next });
            }}
          >
            {paused ? 'Resume' : 'Emergency Pause'}
          </button>
          <button className="hud-btn" onClick={() => window.jarvisDesktop?.quit()}>Exit</button>
        </div>
      </header>

      <main className="hud-grid">
        {/* Left: System Monitor & Safety */}
        <section className="glass-panel">
          <h3 style={{ color: palette.primary, marginTop: 0 }}>System Monitor</h3>
          <p>OS: {String(telemetry.os || 'Windows 11')}</p>
          <p>CPU: {telemetry.cpuPercent != null ? `${telemetry.cpuPercent}%` : 'Waiting for agent'}</p>
          <p>RAM: {telemetry.ramUsedGb != null ? `${telemetry.ramUsedGb} / ${telemetry.ramTotalGb} GB` : '—'}</p>
          <p>Storage: {telemetry.storageUsedGb != null ? `${telemetry.storageUsedGb} / ${telemetry.storageTotalGb} GB` : '—'}</p>
          <p>Battery: {telemetry.batteryPercent != null ? `${telemetry.batteryPercent}%` : 'AC / N/A'}</p>
          {telemetry.gpu && (
            <p>GPU: {String((telemetry.gpu as Record<string, unknown>).name)} ({String((telemetry.gpu as Record<string, unknown>).utilizationPercent)}%)</p>
          )}
          <hr style={{ borderColor: palette.borderGlow }} />
          <label style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <span>Start on Windows Sign-In</span>
            <input
              type="checkbox"
              checked={autoStart}
              onChange={async (e) => {
                const updated = await window.jarvisDesktop?.setAutoStart(e.target.checked);
                setAutoStart(Boolean(updated));
              }}
            />
          </label>
          <label style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Screen Capture / OCR Permission</span>
            <input
              type="checkbox"
              checked={screenEnabled}
              onChange={async (e) => {
                setScreenEnabled(e.target.checked);
                await window.jarvisDesktop?.agentSafety({ allowScreenCapture: e.target.checked });
              }}
            />
          </label>
        </section>

        {/* Center: AI Core & Validated Controls */}
        <section className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="core-ring">
            <strong style={{ color: palette.primary, letterSpacing: 3 }}>{paused ? 'PAUSED' : 'ONLINE'}</strong>
            <span style={{ fontSize: 11, color: palette.secondary }}>GEMINI DEFAULT</span>
          </div>
          <div style={{ textAlign: 'center', fontSize: 13, color: palette.secondary }}>{lastResult}</div>

          <h4 style={{ margin: '8px 0 4px', color: palette.primary }}>Apps & Windows</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {['chrome', 'youtube', 'whatsapp', 'spotify', 'explorer', 'vscode', 'notepad'].map((app) => (
              <button key={app} className="hud-btn" onClick={() => void exec('open_app', app)}>Open {app}</button>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button className="hud-btn" onClick={() => void exec('window_minimize', '')}>Minimize Active</button>
            <button className="hud-btn" onClick={() => void exec('window_maximize', '')}>Maximize Active</button>
            <button className="hud-btn" onClick={() => void exec('media_control', 'play')}>Play / Pause</button>
            <button className="hud-btn" onClick={() => void exec('youtube_control', 'fullscreen')}>YT Fullscreen</button>
            <button className="hud-btn" onClick={() => void exec('youtube_control', 'subtitles')}>YT Subtitles</button>
            <button className="hud-btn" onClick={() => void exec('browser_tab', 'new')}>New Tab</button>
          </div>

          <h4 style={{ margin: '8px 0 4px', color: palette.primary }}>Volume ({volume}%) & Brightness ({brightness}%)</h4>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} style={{ flex: 1 }} />
            <button className="hud-btn" onClick={() => void exec('set_volume', 'master', volume)}>Set Vol</button>
            <button className="hud-btn" onClick={() => void exec('mute_volume', 'toggle')}>Mute</button>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="range" min={5} max={100} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} style={{ flex: 1 }} />
            <button className="hud-btn" onClick={() => void exec('set_brightness', 'display', brightness)}>Set Bright</button>
          </div>

          <h4 style={{ margin: '8px 0 4px', color: palette.primary }}>Power Controls (Protected)</h4>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="hud-btn" onClick={() => void exec('power_lock', 'windows')}>Lock</button>
            <button className="hud-btn" onClick={() => void exec('power_sleep', 'windows')}>Sleep</button>
            <button className="hud-btn danger" onClick={() => setPendingPower('power_restart')}>Restart…</button>
            <button className="hud-btn danger" onClick={() => setPendingPower('power_shutdown')}>Shutdown…</button>
          </div>
        </section>

        {/* Right: DPAPI API Key Vault (No Ollama) */}
        <section className="glass-panel">
          <h3 style={{ color: palette.primary, marginTop: 0 }}>AI Vault (No Ollama)</h3>
          <p style={{ fontSize: 12, color: palette.onSurfaceMuted }}>
            Keys encrypted with Windows DPAPI via Electron safeStorage: {secretStatus.dpapiAvailable ? 'Active' : 'Unavailable'}.
          </p>
          {AI_PROVIDERS.map((p) => {
            const configured = p.id === 'gemini' ? secretStatus.gemini : p.id === 'openai' ? secretStatus.openai : p.id === 'claude' ? secretStatus.claude : secretStatus.custom;
            return (
              <div key={p.id} style={{ padding: 8, marginBottom: 8, border: `1px solid ${palette.borderGlow}`, borderRadius: 8 }}>
                <strong>{p.displayName}</strong>
                <div style={{ fontSize: 11, color: configured ? palette.success : palette.warning }}>
                  {configured ? 'Key saved in OS Vault' : 'Not configured'}
                </div>
              </div>
            );
          })}
          <select className="hud-input" value={keySlot} onChange={(e) => setKeySlot(e.target.value as typeof keySlot)} style={{ marginBottom: 8 }}>
            <option value="gemini_key">Google Gemini Key</option>
            <option value="openai_key">OpenAI Key</option>
            <option value="claude_key">Anthropic Claude Key</option>
            <option value="custom_key">Custom HTTPS Key</option>
          </select>
          <input
            type="password"
            className="hud-input"
            placeholder="Paste API key (encrypted locally)"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            style={{ marginBottom: 8 }}
          />
          <button
            className="hud-btn"
            style={{ width: '100%' }}
            onClick={async () => {
              await window.jarvisDesktop?.setSecret(keySlot, keyInput.trim());
              setKeyInput('');
              setSecretStatus((await window.jarvisDesktop?.getSecretStatus()) ?? secretStatus);
              setLastResult('API key saved encrypted in OS credential storage.');
            }}
          >
            Save to DPAPI Vault
          </button>
        </section>
      </main>

      {pendingPower && (
        <div className="welcome-overlay">
          <div className="glass-panel" style={{ maxWidth: 420, textAlign: 'center' }}>
            <h3 style={{ color: palette.danger }}>Confirm {pendingPower === 'power_shutdown' ? 'Shutdown' : 'Restart'}</h3>
            <p>Are you sure you want to {pendingPower === 'power_shutdown' ? 'shut down' : 'restart'} this Windows 11 PC?</p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
              <button className="hud-btn" onClick={() => setPendingPower(null)}>Cancel</button>
              <button
                className="hud-btn danger"
                onClick={() => {
                  const cmd = pendingPower;
                  setPendingPower(null);
                  void exec(cmd, 'windows', undefined, true);
                }}
              >
                Confirm & Execute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
