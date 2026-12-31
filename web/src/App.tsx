import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Brain,
  CloudSun,
  Laptop,
  LogOut,
  Mic,
  MicOff,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  TrendingUp,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  AI_PROVIDERS,
  DEFAULT_PREFERENCES,
  SENSITIVE_TOOLS,
  type AiProviderId,
  type AllowedRemoteTool,
  type ChatMessageItem,
  type CoreState,
  type DeviceRecord,
  type JarvisPreferences,
  type JarvisThemeId,
  type MarketQuote,
  type MemoryItem,
  type RemoteCommandRequest,
  type RoutineItem,
  type VoiceLanguage,
  type WeatherSnapshot,
} from './shared/types';
import { THEME_OPTIONS, resolveJarvisPalette } from './shared/themes';
import { AiCore } from './components/AiCore';
import {
  addCloudMemory,
  appendCloudMessage,
  deleteCloudMemory,
  isFirebaseConfigured,
  registerWebDevice,
  revokeDeviceAccess,
  sendRemoteCommandRequest,
  signInWithGoogle,
  signOutJarvis,
  subscribeAuth,
  subscribeDevices,
  subscribeMemories,
  subscribeMessages,
  subscribeRemoteCommands,
  subscribeRoutines,
  syncSafePreferences,
} from './services/firebase';
import { fetchMarkets, fetchWeather } from './services/weatherMarket';
import { isSpeechRecognitionSupported, speakBrowserText, startBrowserListening, stopBrowserSpeech } from './services/voice';

type NavTab = 'dashboard' | 'weather' | 'markets' | 'memory' | 'devices' | 'settings';

function localGreeting(owner: string): string {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return `Good morning, ${owner}!`;
  if (h >= 12 && h < 17) return `Good afternoon, ${owner}!`;
  if (h >= 17 && h < 21) return `Good evening, ${owner}!`;
  return `Good night, ${owner}!`;
}

export default function App() {
  const [tab, setTab] = useState<NavTab>('dashboard');
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [prefs, setPrefs] = useState<JarvisPreferences>(DEFAULT_PREFERENCES);
  const [showWelcome, setShowWelcome] = useState(true);

  const [coreState, setCoreState] = useState<CoreState>('idle');
  const [paused, setPaused] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [listening, setListening] = useState(false);
  const stopListenRef = useRef<(() => void) | null>(null);

  const [prompt, setPrompt] = useState('');
  const [localMessages, setLocalMessages] = useState<ChatMessageItem[]>([]);
  const [cloudMessages, setCloudMessages] = useState<ChatMessageItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [remoteCommands, setRemoteCommands] = useState<RemoteCommandRequest[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherError, setWeatherError] = useState('');
  const [markets, setMarkets] = useState<MarketQuote[]>([]);
  const [marketUpdated, setMarketUpdated] = useState('');

  const [selectedModel, setSelectedModel] = useState('gemini-2.5-flash');
  const [providerTestMsg, setProviderTestMsg] = useState('');
  const [memKey, setMemKey] = useState('');
  const [memVal, setMemVal] = useState('');
  const [remoteStatus, setRemoteStatus] = useState('');

  const palette = useMemo(() => resolveJarvisPalette(prefs), [prefs]);
  const messages = user ? cloudMessages : localMessages;
  const windowsDevices = devices.filter((d) => d.platform === 'windows' && d.paired);

  useEffect(() => {
    const t = setTimeout(() => setShowWelcome(false), prefs.welcomeAnimationEnabled ? 1600 : 0);
    return () => clearTimeout(t);
  }, [prefs.welcomeAnimationEnabled]);

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      if (u) {
        void registerWebDevice(u.uid);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsubs = [
      subscribeMessages(user.uid, setCloudMessages),
      subscribeMemories(user.uid, setMemories),
      subscribeRoutines(user.uid, setRoutines),
      subscribeDevices(user.uid, (list) => {
        setDevices(list);
        if (!selectedDeviceId) {
          const firstWin = list.find((d) => d.platform === 'windows' && d.paired);
          if (firstWin) setSelectedDeviceId(firstWin.deviceId);
        }
      }),
      subscribeRemoteCommands(user.uid, setRemoteCommands),
    ];
    return () => unsubs.forEach((u) => u());
  }, [user, selectedDeviceId]);

  useEffect(() => {
    void loadWeather();
    void loadMarkets();
  }, [prefs.locationName, prefs.locationLat, prefs.locationLon]);

  async function loadWeather() {
    setWeatherError('');
    try {
      setWeather(await fetchWeather(prefs.locationName, prefs.locationLat, prefs.locationLon));
    } catch (err) {
      setWeatherError(String(err));
    }
  }

  async function loadMarkets() {
    // Prefer Vercel serverless /api/markets for India/US/Commodities; gracefully merge CoinGecko
    const base = await fetchMarkets();
    try {
      const r = await fetch('/api/markets');
      if (r.ok) {
        const data = (await r.json()) as { quotes?: MarketQuote[]; updatedAt?: string };
        if (data.quotes && data.quotes.length > 0) {
          const cryptoOnly = base.filter((q) => q.group === 'Crypto');
          setMarkets([...data.quotes, ...cryptoOnly]);
          setMarketUpdated(new Date().toLocaleTimeString());
          return;
        }
      }
    } catch {
      // Running locally with Vite dev server or without /api route — keep honest base quotes
    }
    setMarkets(base);
    setMarketUpdated(new Date().toLocaleTimeString());
  }

  function updatePref<K extends keyof JarvisPreferences>(key: K, value: JarvisPreferences[K]) {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      if (user) void syncSafePreferences(user.uid, next);
      return next;
    });
  }

  async function sendChat(text: string) {
    const clean = text.trim();
    if (!clean || paused) return;
    setPrompt('');

    const userMsg: ChatMessageItem = {
      id: `u_${Date.now()}`,
      userId: user?.uid || 'local',
      role: 'user',
      content: clean,
      providerLabel: '',
      statusTag: '',
    };
    if (user) {
      await appendCloudMessage(user.uid, 'user', clean, '', '');
    } else {
      setLocalMessages((prev) => [...prev, userMsg]);
    }

    setCoreState('thinking');
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: prefs.defaultAiProvider,
          model: selectedModel,
          ownerName: prefs.ownerName,
          language: prefs.voiceLanguage,
          memorySummary: memories.slice(0, 12).map((m) => `- ${m.memoryKey}: ${m.memoryValue}`).join('\n'),
          messages: [...messages.slice(-10), userMsg].map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string; provider?: string; model?: string };
      const replyText = res.ok
        ? data.text || 'Empty response.'
        : `Server AI proxy (${prefs.defaultAiProvider}): ${data.error || `HTTP ${res.status}`}. Configure ${prefs.defaultAiProvider.toUpperCase()} API key in Vercel Environment Variables.`;
      const label = res.ok ? `${(data.provider || prefs.defaultAiProvider).toUpperCase()} • ${data.model || selectedModel}` : 'CONFIG REQUIRED';
      const tag = res.ok ? 'SUCCESS' : 'UNAVAILABLE';
      if (user) {
        await appendCloudMessage(user.uid, 'assistant', replyText, label, tag);
      } else {
        setLocalMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, userId: 'local', role: 'assistant', content: replyText, providerLabel: label, statusTag: tag },
        ]);
      }
      if (res.ok) {
        setCoreState('speaking');
        speakBrowserText(replyText, prefs.voiceLanguage, prefs.speechRate, speakerMuted);
        setTimeout(() => setCoreState(paused ? 'muted' : 'idle'), 1800);
      } else {
        setCoreState('error');
      }
    } catch {
      const msg =
        'The /api/ai/chat serverless proxy is not reachable in local preview. Deploy to Vercel with GEMINI_API_KEY configured (never commit private API keys to browser code).';
      if (user) {
        await appendCloudMessage(user.uid, 'assistant', msg, 'PROXY OFFLINE', 'OFFLINE');
      } else {
        setLocalMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, userId: 'local', role: 'assistant', content: msg, providerLabel: 'PROXY OFFLINE', statusTag: 'OFFLINE' },
        ]);
      }
      setCoreState('offline');
    }
  }

  function toggleVoice() {
    if (listening) {
      stopListenRef.current?.();
      setListening(false);
      setCoreState('idle');
      return;
    }
    if (micMuted || paused) return;
    setListening(true);
    setCoreState('listening');
    stopListenRef.current = startBrowserListening(
      prefs.voiceLanguage,
      (transcript, isFinal) => {
        setPrompt(transcript);
        if (isFinal) {
          setListening(false);
          setCoreState('idle');
          void sendChat(transcript);
        }
      },
      (err) => {
        setListening(false);
        setCoreState('error');
        setRemoteStatus(err);
      },
      () => {
        setListening(false);
        if (!paused) setCoreState('idle');
      }
    );
  }

  async function dispatchRemote(toolName: AllowedRemoteTool, target: string, numericValue?: number) {
    if (!user) {
      setRemoteStatus('Sign in with Google to send authenticated remote commands.');
      return;
    }
    if (!selectedDeviceId) {
      setRemoteStatus('No paired Windows 11 device selected yet. Start JARVIS Desktop on Windows and sign in.');
      return;
    }
    const sensitive = SENSITIVE_TOOLS.has(toolName);
    await sendRemoteCommandRequest(user.uid, selectedDeviceId, toolName, target, numericValue);
    setRemoteStatus(
      sensitive
        ? `Queued '${toolName}' — awaiting explicit confirmation on your Windows 11 PC.`
        : `Queued validated command '${toolName}' for ${selectedDeviceId}.`
    );
  }

  async function testProvider() {
    setProviderTestMsg('Testing serverless provider endpoint…');
    try {
      const r = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: prefs.defaultAiProvider, model: selectedModel, testOnly: true }),
      });
      const data = (await r.json()) as { text?: string; error?: string };
      setProviderTestMsg(r.ok ? `Connected: ${data.text}` : `Error: ${data.error || r.status}`);
    } catch {
      setProviderTestMsg('Serverless /api/ai/chat is only active on Vercel deployment (or vercel dev).');
    }
  }

  const rootStyle: React.CSSProperties = {
    ['--bg' as string]: palette.background,
    ['--surface' as string]: palette.surface,
    ['--primary' as string]: palette.primary,
    ['--secondary' as string]: palette.secondary,
    ['--text' as string]: palette.onBackground,
    ['--muted' as string]: palette.onSurfaceMuted,
    ['--border' as string]: palette.borderGlow,
    ['--success' as string]: palette.success,
    ['--warning' as string]: palette.warning,
    ['--danger' as string]: palette.danger,
  };

  return (
    <div className="jarvis-app" style={rootStyle}>
      {showWelcome && prefs.welcomeAnimationEnabled && (
        <div className="welcome-screen">
          <AiCore state="executing" primary={palette.primary} secondary={palette.secondary} />
          <h1 style={{ color: palette.primary, margin: 0 }}>{localGreeting(prefs.ownerName)}</h1>
          <p className="muted">JARVIS Web Command Center • {prefs.locationName}</p>
        </div>
      )}

      <header className="topbar">
        <div className="brand">
          <h1 className="brand-title">JARVIS</h1>
          <span className={`pill ${user ? 'ok' : 'warn'}`}>
            {user ? `Synced • ${user.email || 'Signed In'}` : isFirebaseConfigured ? 'Local Guest Mode' : 'Firebase Env Needed'}
          </span>
          <span className={`pill ${windowsDevices.length > 0 ? 'ok' : ''}`}>
            {windowsDevices.length > 0 ? `${windowsDevices.length} Windows PC Paired` : 'No Windows PC Paired'}
          </span>
        </div>

        <div className="row">
          <button
            className="hud-btn"
            onClick={() => setMicMuted((m) => !m)}
            title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
          >
            {micMuted ? <MicOff size={16} /> : <Mic size={16} />}
          </button>
          <button
            className="hud-btn"
            onClick={() => {
              setSpeakerMuted((s) => {
                if (!s) stopBrowserSpeech();
                return !s;
              });
            }}
            title={speakerMuted ? 'Unmute Speaker' : 'Mute Speaker'}
          >
            {speakerMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            className={`hud-btn ${paused ? 'danger' : ''}`}
            onClick={() => {
              setPaused((p) => {
                setCoreState(!p ? 'muted' : 'idle');
                return !p;
              });
            }}
          >
            {paused ? <PlayCircle size={16} /> : <PauseCircle size={16} />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          {user ? (
            <button className="hud-btn" onClick={() => void signOutJarvis()}>
              <LogOut size={16} /> Sign Out
            </button>
          ) : (
            <button
              className="hud-btn primary"
              onClick={async () => {
                setAuthError('');
                try {
                  await signInWithGoogle();
                } catch (err) {
                  setAuthError(String(err));
                }
              }}
            >
              Sign in with Google
            </button>
          )}
        </div>
      </header>

      {authError && (
        <div style={{ padding: '8px 20px', color: palette.danger, fontSize: 13 }}>{authError}</div>
      )}

      <nav className="nav-strip">
        {[
          { id: 'dashboard', label: 'Command Center', icon: <Activity size={16} /> },
          { id: 'weather', label: 'Weather', icon: <CloudSun size={16} /> },
          { id: 'markets', label: 'Markets', icon: <TrendingUp size={16} /> },
          { id: 'memory', label: 'Memory & Routines', icon: <Brain size={16} /> },
          { id: 'devices', label: 'Devices & Remote', icon: <Laptop size={16} /> },
          { id: 'settings', label: 'AI Providers & Settings', icon: <Settings size={16} /> },
        ].map((item) => (
          <button
            key={item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id as NavTab)}
          >
            {item.icon} {item.label}
          </button>
        ))}
      </nav>

      <main className="content">
        {tab === 'dashboard' && (
          <div className="dashboard-grid">
            <aside className="glass" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <AiCore
                state={coreState}
                primary={palette.primary}
                secondary={palette.secondary}
                reducedAnimations={prefs.reducedAnimations}
                onClick={toggleVoice}
              />
              <div>
                <h2 style={{ margin: '4px 0', fontSize: 18, color: palette.primary }}>{localGreeting(prefs.ownerName)}</h2>
                <p className="muted" style={{ margin: 0 }}>
                  Default AI: {prefs.defaultAiProvider.toUpperCase()} • No Ollama
                </p>
              </div>
              {weather && (
                <div className="glass" style={{ padding: 12, textAlign: 'left' }}>
                  <div className="between">
                    <strong>{weather.locationName.split(',')[0]}</strong>
                    <span style={{ color: palette.secondary }}>{weather.temperatureC.toFixed(1)}°C</span>
                  </div>
                  <div className="muted">{weather.condition} • Rain {weather.rainProbPercent}%</div>
                </div>
              )}
              <p className="muted" style={{ fontSize: 11, margin: 0 }}>
                Browser console cannot directly control Windows hardware. Pair your Windows 11 JARVIS Desktop app for authorized remote actions.
              </p>
            </aside>

            <section className="glass" style={{ display: 'flex', flexDirection: 'column' }}>
              <div className="between" style={{ marginBottom: 12 }}>
                <strong style={{ color: palette.primary }}>AI Conversation</strong>
                <span className="pill">{prefs.voiceLanguage.toUpperCase()}</span>
              </div>

              <div className="chat-feed">
                {messages.length === 0 && (
                  <p className="muted">
                    Ask JARVIS anything in English, Hindi (हिंदी), or Bengali (বাংলা). Example: "What is the weather in Siliguri?" or "Explain my plan for today."
                  </p>
                )}
                {messages.map((m) => (
                  <div key={m.id} className={`bubble ${m.role}`}>
                    {m.content}
                    {(m.providerLabel || m.statusTag) && (
                      <span className="bubble-meta">{m.providerLabel} {m.statusTag ? `• ${m.statusTag}` : ''}</span>
                    )}
                  </div>
                ))}
              </div>

              <form
                className="row"
                style={{ marginTop: 'auto', flexWrap: 'nowrap' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendChat(prompt);
                }}
              >
                <input
                  className="hud-input"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Type a message or tap mic to speak…"
                />
                <button
                  type="button"
                  className={`hud-btn ${listening ? 'danger' : ''}`}
                  onClick={toggleVoice}
                  disabled={!isSpeechRecognitionSupported() || micMuted}
                  title="Push-to-talk"
                >
                  <Mic size={16} />
                </button>
                <button type="submit" className="hud-btn primary" disabled={paused}>
                  <Send size={16} /> Send
                </button>
              </form>
            </section>
          </div>
        )}

        {tab === 'weather' && (
          <div className="glass">
            <div className="between" style={{ marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, color: palette.primary }}>Live Weather Forecast</h2>
                <p className="muted" style={{ margin: 0 }}>{prefs.locationName}</p>
              </div>
              <button className="hud-btn" onClick={() => void loadWeather()}>
                <RefreshCw size={15} /> Refresh
              </button>
            </div>
            {weatherError && <p style={{ color: palette.danger }}>{weatherError}</p>}
            {weather ? (
              <>
                <div className="cards-grid" style={{ marginBottom: 16 }}>
                  <div className="glass"><strong>Temperature</strong><div style={{ fontSize: 28, color: palette.primary }}>{weather.temperatureC.toFixed(1)}°C</div></div>
                  <div className="glass"><strong>Condition</strong><div style={{ fontSize: 20 }}>{weather.condition}</div></div>
                  <div className="glass"><strong>Humidity</strong><div style={{ fontSize: 24 }}>{weather.humidityPercent}%</div></div>
                  <div className="glass"><strong>Wind / Rain</strong><div style={{ fontSize: 18 }}>{weather.windKmh} km/h • {weather.rainProbPercent}%</div></div>
                </div>
                <div className="cards-grid">
                  {weather.daily.map((d) => (
                    <div key={d.date} className="glass">
                      <strong style={{ color: palette.secondary }}>{d.label}</strong>
                      <div>{d.condition}</div>
                      <div className="muted">{d.minC.toFixed(0)}°C – {d.maxC.toFixed(0)}°C • Rain {d.rainProbPercent}%</div>
                    </div>
                  ))}
                </div>
                <p className="muted" style={{ marginTop: 12 }}>Source: {weather.source} • Updated {weather.updatedAt}</p>
              </>
            ) : (
              <p className="muted">Loading real weather data from Open-Meteo…</p>
            )}
          </div>
        )}

        {tab === 'markets' && (
          <div className="glass">
            <div className="between" style={{ marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, color: palette.primary }}>Market Dashboard</h2>
                <p className="muted" style={{ margin: 0 }}>Real delayed quotes via Vercel /api/markets & CoinGecko (never fabricated). Updated {marketUpdated}</p>
              </div>
              <button className="hud-btn" onClick={() => void loadMarkets()}>
                <RefreshCw size={15} /> Refresh
              </button>
            </div>
            <div className="cards-grid">
              {markets.map((q) => (
                <div key={q.symbol} className="glass">
                  <div className="between">
                    <strong>{q.name}</strong>
                    <span className="pill">{q.group}</span>
                  </div>
                  <div style={{ fontSize: 22, margin: '8px 0', color: q.available ? palette.primary : palette.onSurfaceMuted }}>
                    {q.available && q.price != null ? `${q.currency === 'INR' ? '₹' : '$'}${q.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : 'Unavailable'}
                  </div>
                  <div className="between muted">
                    <span style={{ color: q.changePercent == null ? palette.onSurfaceMuted : q.changePercent >= 0 ? palette.success : palette.danger }}>
                      {q.changePercent != null ? `${q.changePercent >= 0 ? '+' : ''}${q.changePercent.toFixed(2)}%` : '—'}
                    </span>
                    <span style={{ fontSize: 11 }}>{q.delayedLabel}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'memory' && (
          <div className="dashboard-grid">
            <div className="glass">
              <h3 style={{ marginTop: 0, color: palette.primary }}>Add Memory</h3>
              <input className="hud-input" placeholder="Key (e.g. Favorite app)" value={memKey} onChange={(e) => setMemKey(e.target.value)} style={{ marginBottom: 8 }} />
              <input className="hud-input" placeholder="Value (e.g. Chrome & VS Code)" value={memVal} onChange={(e) => setMemVal(e.target.value)} style={{ marginBottom: 10 }} />
              <button
                className="hud-btn primary"
                style={{ width: '100%' }}
                onClick={async () => {
                  if (!user || !memKey.trim() || !memVal.trim()) return;
                  await addCloudMemory(user.uid, 'preference', memKey, memVal);
                  setMemKey('');
                  setMemVal('');
                }}
                disabled={!user}
              >
                Save to Synced Memory
              </button>
              {!user && <p className="muted">Sign in with Google to sync memory across Android, Windows, and Web.</p>}
            </div>

            <div className="glass">
              <h3 style={{ marginTop: 0, color: palette.primary }}>Synced Memories ({memories.length}) & Routines ({routines.length})</h3>
              {memories.map((m) => (
                <div key={m.id} className="between glass" style={{ padding: 10, marginBottom: 8 }}>
                  <div>
                    <strong>{m.memoryKey}</strong>
                    <div className="muted">{m.memoryValue}</div>
                  </div>
                  {user && (
                    <button className="hud-btn danger" onClick={() => void deleteCloudMemory(user.uid, m.id)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
              <h4 style={{ color: palette.secondary }}>Synced Routines</h4>
              {routines.length === 0 ? (
                <p className="muted">No synced routines yet. Create routines on Android or Windows.</p>
              ) : (
                routines.map((r) => (
                  <div key={r.id} className="glass" style={{ padding: 10, marginBottom: 8 }}>
                    <strong>{r.name}</strong> <span className="pill">"{r.voiceTrigger}"</span>
                    <div className="muted">{r.description}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {tab === 'devices' && (
          <div className="glass">
            <h2 style={{ marginTop: 0, color: palette.primary }}>Connected Devices & Remote Requests</h2>
            <p className="muted">
              Web never executes local PC commands directly. Remote actions are queued in Firestore under your authenticated account and validated by your paired Windows 11 agent. Shutdown, restart, and file delete always require confirmation on the target PC.
            </p>
            {remoteStatus && <p style={{ color: palette.secondary }}>{remoteStatus}</p>}

            <div className="cards-grid" style={{ marginBottom: 16 }}>
              {devices.length === 0 && <p className="muted">Sign in on Android, Windows Desktop, and Web to see connected devices.</p>}
              {devices.map((d) => (
                <div key={d.id} className="glass">
                  <div className="between">
                    <strong>{d.name}</strong>
                    <span className={`pill ${d.paired && d.status === 'online' ? 'ok' : ''}`}>{d.platform.toUpperCase()} • {d.paired ? d.status : 'revoked'}</span>
                  </div>
                  <div className="muted" style={{ margin: '6px 0' }}>ID: {d.deviceId}</div>
                  <div className="row">
                    {d.platform === 'windows' && d.paired && (
                      <button className="hud-btn primary" onClick={() => setSelectedDeviceId(d.deviceId)}>
                        {selectedDeviceId === d.deviceId ? 'Selected' : 'Select Target'}
                      </button>
                    )}
                    {user && d.paired && (
                      <button className="hud-btn danger" onClick={() => void revokeDeviceAccess(user.uid, d.deviceId)}>
                        Revoke
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <h3 style={{ color: palette.secondary }}>Quick Remote Requests (Target: {selectedDeviceId || 'None'})</h3>
            <div className="row" style={{ marginBottom: 16 }}>
              <button className="hud-btn" onClick={() => void dispatchRemote('open_app', 'chrome')}>Open Chrome</button>
              <button className="hud-btn" onClick={() => void dispatchRemote('open_app', 'youtube')}>Open YouTube</button>
              <button className="hud-btn" onClick={() => void dispatchRemote('set_volume', 'master', 60)}>Volume 60%</button>
              <button className="hud-btn" onClick={() => void dispatchRemote('media_control', 'pause')}>Pause Media</button>
              <button className="hud-btn" onClick={() => void dispatchRemote('power_lock', 'windows')}>Lock PC</button>
              <button className="hud-btn danger" onClick={() => void dispatchRemote('power_shutdown', 'windows')}>Request Shutdown…</button>
            </div>

            <h4 style={{ color: palette.primary }}>Recent Remote Command Queue</h4>
            {remoteCommands.map((c) => (
              <div key={c.id} className="between glass" style={{ padding: 10, marginBottom: 6 }}>
                <div>
                  <strong>{c.toolName}</strong> → <span className="muted">{c.target || '(default)'}</span>
                  <div className="muted">{c.resultMessage}</div>
                </div>
                <span className="pill">{c.status}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'settings' && (
          <div className="dashboard-grid">
            <div className="glass">
              <h3 style={{ marginTop: 0, color: palette.primary }}>Appearance & Multilingual Voice</h3>
              <label className="muted">Theme (7 JARVIS Presets)</label>
              <select className="hud-select" value={prefs.themeId} onChange={(e) => updatePref('themeId', e.target.value as JarvisThemeId)} style={{ marginBottom: 10 }}>
                {THEME_OPTIONS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>

              <label className="muted">Voice Language (English, Hindi, Bengali)</label>
              <select className="hud-select" value={prefs.voiceLanguage} onChange={(e) => updatePref('voiceLanguage', e.target.value as VoiceLanguage)} style={{ marginBottom: 10 }}>
                <option value="auto">Auto (English India)</option>
                <option value="en-IN">English (India)</option>
                <option value="hi-IN">Hindi (हिंदी)</option>
                <option value="bn-IN">Bengali (বাংলা)</option>
              </select>

              <label className="muted">Speaking Speed: {prefs.speechRate.toFixed(1)}x</label>
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.1}
                value={prefs.speechRate}
                onChange={(e) => updatePref('speechRate', Number(e.target.value))}
                style={{ width: '100%', marginBottom: 12 }}
              />

              <label className="between" style={{ marginBottom: 8 }}>
                <span>Reduced Animations</span>
                <input type="checkbox" checked={prefs.reducedAnimations} onChange={(e) => updatePref('reducedAnimations', e.target.checked)} />
              </label>
              <label className="between">
                <span>Startup Welcome Screen</span>
                <input type="checkbox" checked={prefs.welcomeAnimationEnabled} onChange={(e) => updatePref('welcomeAnimationEnabled', e.target.checked)} />
              </label>
            </div>

            <div className="glass">
              <div className="between" style={{ marginBottom: 8 }}>
                <h3 style={{ margin: 0, color: palette.primary }}>AI Providers & Security</h3>
                <span className="pill ok"><ShieldCheck size={12} /> NO OLLAMA</span>
              </div>
              <p className="muted">
                Private API keys are NEVER embedded in browser code or Firestore. Set <code>GEMINI_API_KEY</code>, <code>OPENAI_API_KEY</code>, <code>ANTHROPIC_API_KEY</code>, or <code>CUSTOM_AI_BASE_URL</code> in Vercel Environment Variables.
              </p>
              <label className="muted">Active Cloud AI Provider (Default: Google Gemini)</label>
              <select
                className="hud-select"
                value={prefs.defaultAiProvider}
                onChange={(e) => {
                  const id = e.target.value as AiProviderId;
                  updatePref('defaultAiProvider', id);
                  const found = AI_PROVIDERS.find((p) => p.id === id);
                  if (found) setSelectedModel(found.defaultModel);
                }}
                style={{ marginBottom: 10 }}
              >
                {AI_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
              </select>

              <label className="muted">Model Selection</label>
              <input className="hud-input" value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)} style={{ marginBottom: 10 }} />

              <button className="hud-btn primary" onClick={() => void testProvider()}>Test Provider Connection</button>
              {providerTestMsg && <p style={{ color: palette.secondary, marginTop: 8 }}>{providerTestMsg}</p>}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
