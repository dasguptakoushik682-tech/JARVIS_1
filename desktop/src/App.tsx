import React, { useEffect, useRef, useState } from 'react';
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

function DesktopReactor({ primary, secondary, status }: { primary: string; secondary: string; status: string }) {
  return (
    <div className="reactor-wrap">
      <svg viewBox="0 0 280 280" width="210" height="210" aria-label={`JARVIS Core ${status}`}>
        <defs>
          <radialGradient id="dBg" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={primary} stopOpacity="0.4" />
            <stop offset="65%" stopColor={primary} stopOpacity="0.06" />
            <stop offset="100%" stopColor={primary} stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="140" cy="140" r="130" fill="url(#dBg)" />
        <circle
          cx="140"
          cy="140"
          r="116"
          fill="none"
          stroke={primary}
          strokeWidth="3.5"
          strokeDasharray="60 22 36 22"
          className="reactor-spin-slow"
        />
        <circle
          cx="140"
          cy="140"
          r="94"
          fill="none"
          stroke={secondary}
          strokeWidth="2"
          strokeDasharray="16 8 4 8"
          className="reactor-spin-rev"
        />
        <circle cx="140" cy="140" r="64" fill="rgba(3, 12, 28, 0.85)" stroke={primary} strokeWidth="2" />
        <polygon
          points="140,180 174,118 106,118"
          fill="rgba(0, 212, 255, 0.16)"
          stroke={secondary}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        <circle cx="140" cy="142" r="7" fill="#FFFFFF" />
      </svg>
      <div style={{ fontSize: 10, letterSpacing: '0.24em', color: primary, marginTop: -8 }}>{status}</div>
    </div>
  );
}

function MetricBar({ label, valueText, percent }: { label: string; valueText: string; percent: number | null }) {
  const pct = percent == null ? 0 : Math.max(0, Math.min(100, percent));
  return (
    <div className="metric-row">
      <div className="metric-label">
        <span>{label}</span>
        <span style={{ color: 'var(--muted)' }}>{valueText}</span>
      </div>
      <div className="metric-track">
        <div className="metric-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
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
  const [secretStatus, setSecretStatus] = useState({ gemini: false, groq: false, openai: false, claude: false, custom: false, dpapiAvailable: false });
  const [keyInput, setKeyInput] = useState('');
  const [keySlot, setKeySlot] = useState<'gemini_key' | 'groq_key' | 'openai_key' | 'claude_key' | 'custom_key'>('groq_key');
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [greetingEnabled, setGreetingEnabled] = useState(() => {
    try {
      return localStorage.getItem('jarvis_desktop_greeting_enabled') !== 'false';
    } catch {
      return true;
    }
  });
  const greetedRef = useRef(false);

  const palette = resolveJarvisPalette({
    ...DEFAULT_PREFERENCES,
    themeId,
  });

  async function buildBriefingSpeech(): Promise<string> {
    const nowTime = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    let weatherSentence = 'Live weather data is currently unavailable.';
    let marketSentence = 'Live market data is currently unavailable.';
    try {
      const wResp = await fetch(
        'https://api.open-meteo.com/v1/forecast?latitude=26.7271&longitude=88.3953&current=temperature_2m,precipitation_probability'
      );
      if (wResp.ok) {
        const w = (await wResp.json()) as { current?: { temperature_2m?: number; precipitation_probability?: number } };
        if (typeof w.current?.temperature_2m === 'number') {
          weatherSentence = `In Siliguri, it is ${w.current.temperature_2m.toFixed(0)} degrees Celsius${typeof w.current.precipitation_probability === 'number' ? ` with ${w.current.precipitation_probability}% rain chance` : ''}.`;
        }
      }
    } catch {
      // Offline fallback sentence preserved
    }
    try {
      const mResp = await fetch(
        'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true'
      );
      if (mResp.ok) {
        const m = (await mResp.json()) as { bitcoin?: { usd?: number; usd_24h_change?: number } };
        if (typeof m.bitcoin?.usd === 'number') {
          const chg = typeof m.bitcoin.usd_24h_change === 'number' ? m.bitcoin.usd_24h_change.toFixed(1) : '0';
          marketSentence = `Bitcoin is at $${Math.round(m.bitcoin.usd).toLocaleString()} (${chg}% 24h).`;
        }
      }
    } catch {
      // Offline fallback sentence preserved
    }
    return `${getLocalGreeting('Koushik')} It is ${nowTime}. ${weatherSentence} ${marketSentence}`;
  }

  function speakDesktopText(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || speakerMuted) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch {
      // SpeechSynthesis unavailable on host
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => setShowWelcome(false), 1800);
    if (!greetedRef.current && greetingEnabled) {
      greetedRef.current = true;
      void buildBriefingSpeech().then((briefing) => {
        if (!speakerMuted) speakDesktopText(briefing);
      });
    }
    window.jarvisDesktop?.onTrayState((s) => {
      setPaused(s.paused);
      setSpeakerMuted(s.speakerMuted);
      setMicMuted(s.micMuted);
      if (s.speakerMuted && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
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

  const cpuPct = typeof telemetry.cpuPercent === 'number' ? telemetry.cpuPercent : null;
  const ramUsed = typeof telemetry.ramUsedGb === 'number' ? telemetry.ramUsedGb : null;
  const ramTotal = typeof telemetry.ramTotalGb === 'number' ? telemetry.ramTotalGb : null;
  const ramPct = ramUsed != null && ramTotal ? (ramUsed / ramTotal) * 100 : null;
  const storUsed = typeof telemetry.storageUsedGb === 'number' ? telemetry.storageUsedGb : null;
  const storTotal = typeof telemetry.storageTotalGb === 'number' ? telemetry.storageTotalGb : null;
  const storPct = storUsed != null && storTotal ? (storUsed / storTotal) * 100 : null;
  const batPct = typeof telemetry.batteryPercent === 'number' ? telemetry.batteryPercent : null;
  const gpuObj = telemetry.gpu && typeof telemetry.gpu === 'object' ? (telemetry.gpu as Record<string, unknown>) : null;
  const gpuPct = gpuObj && typeof gpuObj.utilizationPercent === 'number' ? gpuObj.utilizationPercent : null;

  return (
    <div
      className="hud-shell"
      style={{
        ['--bg' as string]: palette.background,
        ['--surface' as string]: palette.surface,
        ['--primary' as string]: palette.primary,
        ['--secondary' as string]: palette.secondary,
        ['--accent' as string]: palette.accent,
        ['--text' as string]: palette.onBackground,
        ['--muted' as string]: palette.onSurfaceMuted,
        ['--border' as string]: palette.borderGlow,
        ['--success' as string]: palette.success,
        ['--warning' as string]: palette.warning,
        ['--danger' as string]: palette.danger,
      }}
    >
      {showWelcome && (
        <div className="welcome-overlay">
          <DesktopReactor primary={palette.primary} secondary={palette.secondary} status="INITIALIZING" />
          <h1 style={{ color: palette.primary, marginBottom: 4 }}>{getLocalGreeting('Koushik')}</h1>
          <p style={{ color: palette.onSurfaceMuted }}>Siliguri, West Bengal, India • Windows 11 Command Center</p>
        </div>
      )}

      <header className="hud-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 12, color: agentOnline ? palette.success : palette.warning }}>
            ● Agent {agentOnline ? 'Connected (127.0.0.1:8765)' : 'Offline'}
          </span>
          {(micMuted || speakerMuted) && (
            <span style={{ fontSize: 11, color: palette.warning }}>
              {micMuted ? 'MIC MUTED' : ''}{micMuted && speakerMuted ? ' • ' : ''}{speakerMuted ? 'SPEAKER MUTED' : ''}
            </span>
          )}
        </div>
        <div>
          <h1 className="wordmark">JARVIS</h1>
          <div className="wordmark-sub">WINDOWS 11 COMMAND CENTER</div>
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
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
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button className="hud-btn" onClick={() => window.jarvisDesktop?.quit()}>Exit</button>
        </div>
      </header>

      <main className="hud-grid">
        {/* Left: System Status & Safety */}
        <section className="hud-panel">
          <h3 className="panel-title">System Status</h3>
          <p style={{ fontSize: 12, color: palette.onSurfaceMuted, marginTop: 0 }}>{String(telemetry.os || 'Windows 11')}</p>
          <MetricBar label="CPU" valueText={cpuPct != null ? `${cpuPct}%` : 'Waiting'} percent={cpuPct} />
          <MetricBar
            label="GPU"
            valueText={gpuObj ? `${String(gpuObj.name)} (${gpuPct ?? 0}%)` : 'Waiting'}
            percent={gpuPct}
          />
          <MetricBar
            label="RAM"
            valueText={ramUsed != null && ramTotal != null ? `${ramUsed} / ${ramTotal} GB` : '—'}
            percent={ramPct}
          />
          <MetricBar
            label="Storage"
            valueText={storUsed != null && storTotal != null ? `${storUsed} / ${storTotal} GB` : '—'}
            percent={storPct}
          />
          <MetricBar
            label="Battery"
            valueText={batPct != null ? `${batPct}%` : 'AC / N/A'}
            percent={batPct}
          />
          <hr style={{ borderColor: palette.borderGlow, margin: '12px 0' }} />
          <label style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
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
          <label style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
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
          <label style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
            <span>Spoken Greeting &amp; Briefing on Launch</span>
            <input
              type="checkbox"
              checked={greetingEnabled}
              onChange={(e) => {
                setGreetingEnabled(e.target.checked);
                try {
                  localStorage.setItem('jarvis_desktop_greeting_enabled', String(e.target.checked));
                } catch {
                  // ignore storage errors
                }
              }}
            />
          </label>
          <button
            className="hud-btn"
            style={{ width: '100%', marginTop: 6 }}
            onClick={() => void buildBriefingSpeech().then(speakDesktopText)}
          >
            Speak Time, Weather &amp; Market Briefing
          </button>
        </section>

        {/* Center: Arc Reactor & Validated Controls */}
        <section className="hud-panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <DesktopReactor primary={palette.primary} secondary={palette.secondary} status={paused ? 'PAUSED' : 'ONLINE • READY'} />
          <div style={{ textAlign: 'center', fontSize: 13, color: palette.secondary }}>{lastResult}</div>

          <h4 className="panel-title" style={{ marginTop: 6 }}>Apps & Windows</h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {['chrome', 'youtube', 'whatsapp', 'spotify', 'explorer', 'vscode', 'notepad'].map((app) => (
              <button key={app} className="hud-btn" onClick={() => void exec('open_app', app)}>Open {app}</button>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button className="hud-btn" onClick={() => void exec('window_minimize', '')}>Minimize</button>
            <button className="hud-btn" onClick={() => void exec('window_maximize', '')}>Maximize</button>
            <button className="hud-btn" onClick={() => void exec('media_control', 'play')}>Play / Pause</button>
            <button className="hud-btn" onClick={() => void exec('youtube_control', 'fullscreen')}>YT Fullscreen</button>
            <button className="hud-btn" onClick={() => void exec('youtube_control', 'subtitles')}>YT Subtitles</button>
            <button className="hud-btn" onClick={() => void exec('browser_tab', 'new')}>New Tab</button>
          </div>

          <h4 className="panel-title" style={{ marginTop: 6 }}>Volume ({volume}%) & Brightness ({brightness}%)</h4>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} style={{ flex: 1 }} />
            <button className="hud-btn" onClick={() => void exec('set_volume', 'master', volume)}>Set Vol</button>
            <button className="hud-btn" onClick={() => void exec('mute_volume', 'toggle')}>Mute</button>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <input type="range" min={5} max={100} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} style={{ flex: 1 }} />
            <button className="hud-btn" onClick={() => void exec('adjust_brightness', 'display', -10)}>−</button>
            <button className="hud-btn" onClick={() => void exec('adjust_brightness', 'display', 10)}>+</button>
            <button className="hud-btn" onClick={() => void exec('set_brightness', 'display', brightness)}>Set Bright</button>
            <button
              className="hud-btn"
              onClick={async () => {
                if (!window.jarvisDesktop) return;
                const res = await window.jarvisDesktop.agentExecute({ toolName: 'get_brightness' });
                const data = res && typeof res === 'object' && 'data' in res ? (res.data as Record<string, unknown>) : null;
                if (data && typeof data.brightnessPercent === 'number') setBrightness(data.brightnessPercent);
                setLastResult(`${String(res.status || 'INFO')}: ${String(res.message || '')}`);
              }}
            >
              Read
            </button>
          </div>

          <h4 className="panel-title" style={{ marginTop: 6 }}>Power Controls (Protected)</h4>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="hud-btn" onClick={() => void exec('power_lock', 'windows')}>Lock</button>
            <button className="hud-btn" onClick={() => void exec('power_sleep', 'windows')}>Sleep</button>
            <button className="hud-btn danger" onClick={() => setPendingPower('power_restart')}>Restart…</button>
            <button className="hud-btn danger" onClick={() => setPendingPower('power_shutdown')}>Shutdown…</button>
          </div>
        </section>

        {/* Right: DPAPI API Key Vault (No Ollama) */}
        <section className="hud-panel">
          <h3 className="panel-title">My AI API Keys</h3>
          <p style={{ fontSize: 12, color: palette.onSurfaceMuted, marginTop: 0 }}>
            Encrypted with Windows DPAPI: {secretStatus.dpapiAvailable ? 'Active' : 'Unavailable'}. Model selection is managed automatically by JARVIS.
          </p>
          {AI_PROVIDERS.map((p) => {
            const configured =
              p.id === 'gemini'
                ? secretStatus.gemini
                : p.id === 'groq'
                  ? secretStatus.groq
                  : p.id === 'openai'
                    ? secretStatus.openai
                    : p.id === 'claude'
                      ? secretStatus.claude
                      : secretStatus.custom;
            return (
              <div key={p.id} style={{ padding: 8, marginBottom: 8, border: `1px solid ${palette.borderGlow}` }}>
                <strong>{p.displayName}</strong>
                <div style={{ fontSize: 11, color: configured ? palette.success : palette.warning }}>
                  {configured ? 'Key saved in OS Vault • Auto Model' : 'Not configured'}
                </div>
              </div>
            );
          })}
          <select className="hud-input" value={keySlot} onChange={(e) => setKeySlot(e.target.value as typeof keySlot)} style={{ marginBottom: 8 }}>
            <option value="groq_key">Groq API Key</option>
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

      <footer className="desktop-dock">
        <span>HOME</span> • <span>APPS</span> • <span>MEDIA</span> • <span>WEB</span> • <span>SYSTEM</span> • <span>AI VAULT</span>
      </footer>

      {pendingPower && (
        <div className="welcome-overlay">
          <div className="hud-panel" style={{ maxWidth: 420, textAlign: 'center' }}>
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
