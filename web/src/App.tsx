import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  Bell,
  Brain,
  Camera,
  Clock,
  CloudSun,
  Cpu,
  FolderOpen,
  Globe,
  Home,
  KeyRound,
  Laptop,
  LogOut,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MoreHorizontal,
  Music2,
  Palette,
  PauseCircle,
  PlayCircle,
  Send,
  Settings,
  Sparkles,
  Terminal,
  Trash2,
  TrendingUp,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Youtube,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_PREFERENCES,
  SENSITIVE_TOOLS,
  type AiProviderId,
  type AllowedRemoteTool,
  type ChatMessageItem,
  type CommandLogItem,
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
import {
  buildCapabilityAnswer,
  buildTimeGreeting,
  detectExplicitLanguageRequest,
  detectTextLanguage,
  parseMultilingualIntent,
} from './shared/intentParser';
import { THEME_OPTIONS, resolveJarvisPalette } from './shared/themes';
import { AiCore } from './components/AiCore';
import { ApiKeyManager } from './components/ApiKeyManager';
import { VoiceWaveform } from './components/VoiceWaveform';
import { MiniTrendChart } from './components/MiniTrendChart';
import {
  AppsView,
  FilesView,
  MarketView,
  MediaView,
  WeatherView,
  WebView,
  pickWeatherIcon,
} from './components/SecondaryTabs';
import {
  addCloudMemory,
  appendCloudCommand,
  appendCloudMessage,
  deleteCloudMemory,
  getCurrentIdToken,
  isFirebaseConfigured,
  registerWebDevice,
  revokeDeviceAccess,
  sendRemoteCommandRequest,
  signInWithGoogle,
  signOutJarvis,
  subscribeAuth,
  subscribeCommands,
  subscribeDevices,
  subscribeMemories,
  subscribeMessages,
  subscribeRemoteCommands,
  subscribeRoutines,
  syncSafePreferences,
} from './services/firebase';
import { fetchMarkets, fetchWeather } from './services/weatherMarket';
import {
  hasVoiceForLanguage,
  isMediaRecorderSupported,
  isSpeechRecognitionSupported,
  listMicrophones,
  listSpeechVoices,
  speakBrowserText,
  startBrowserListening,
  startCloudWhisperRecording,
  stopBrowserSpeech,
  type MicDevice,
  type VoiceOption,
} from './services/voice';

type NavTab = 'home' | 'apps' | 'media' | 'web' | 'files' | 'market' | 'weather' | 'settings';
type SettingsSubTab = 'keys' | 'memory' | 'devices' | 'appearance';

function shortGreeting(owner: string, lang: VoiceLanguage): string {
  const h = new Date().getHours();
  if (lang === 'bn-IN') {
    if (h >= 5 && h < 12) return `সুপ্রভাত, ${owner}`;
    if (h >= 12 && h < 17) return `শুভ অপরাহ্ণ, ${owner}`;
    if (h >= 17 && h < 21) return `শুভ সন্ধ্যা, ${owner}`;
    return `শুভ রাত্রি, ${owner}`;
  }
  if (lang === 'hi-IN') {
    if (h >= 5 && h < 12) return `सुप्रभात, ${owner}`;
    if (h >= 12 && h < 17) return `शुभ दोपहर, ${owner}`;
    if (h >= 17 && h < 21) return `शुभ संध्या, ${owner}`;
    return `शुभ रात्रि, ${owner}`;
  }
  if (h >= 5 && h < 12) return `Good morning, ${owner}`;
  if (h >= 12 && h < 17) return `Good afternoon, ${owner}`;
  if (h >= 17 && h < 21) return `Good evening, ${owner}`;
  return `Good night, ${owner}`;
}

export default function App() {
  const [tab, setTab] = useState<NavTab>('home');
  const [settingsTab, setSettingsTab] = useState<SettingsSubTab>('keys');
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState('');
  const [prefs, setPrefs] = useState<JarvisPreferences>(DEFAULT_PREFERENCES);
  const [showWelcome, setShowWelcome] = useState(true);

  const [now, setNow] = useState(() => new Date());
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [openPopover, setOpenPopover] = useState<'notifications' | 'volume' | null>(null);

  const [coreState, setCoreState] = useState<CoreState>('idle');
  const [paused, setPaused] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [ttsVolume, setTtsVolume] = useState(1.0);
  const [preferredVoiceURI, setPreferredVoiceURI] = useState('');
  const [selectedMicId, setSelectedMicId] = useState('');
  const [useCloudStt, setUseCloudStt] = useState(true);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [mics, setMics] = useState<MicDevice[]>([]);
  const [voiceWarning, setVoiceWarning] = useState('');
  const [lastTranscript, setLastTranscript] = useState('');
  const [mediaContextActive, setMediaContextActive] = useState(false);

  const [listening, setListening] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const stopListenRef = useRef<(() => void) | null>(null);
  const whisperSessionRef = useRef<{
    stopAndTranscribe: () => Promise<{ ok: boolean; text: string; language?: string; error?: string }>;
  } | null>(null);
  const isSpeakingRef = useRef(false);
  const greetedRef = useRef(false);
  const seenRemoteStatusRef = useRef<Map<string, string>>(new Map());

  const [prompt, setPrompt] = useState('');
  const [localMessages, setLocalMessages] = useState<ChatMessageItem[]>([]);
  const [cloudMessages, setCloudMessages] = useState<ChatMessageItem[]>([]);
  const [localCommands, setLocalCommands] = useState<CommandLogItem[]>([]);
  const [cloudCommands, setCloudCommands] = useState<CommandLogItem[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [routines, setRoutines] = useState<RoutineItem[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [remoteCommands, setRemoteCommands] = useState<RemoteCommandRequest[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [weatherError, setWeatherError] = useState('');
  const [markets, setMarkets] = useState<MarketQuote[]>([]);
  const [marketUpdated, setMarketUpdated] = useState('');

  // Track active provider synced from the server vault (null until loaded so we never force Gemini!).
  const [vaultActiveProvider, setVaultActiveProvider] = useState<AiProviderId | null>(null);
  const [memKey, setMemKey] = useState('');
  const [memVal, setMemVal] = useState('');
  const [remoteStatus, setRemoteStatus] = useState('');

  const palette = useMemo(() => resolveJarvisPalette(prefs), [prefs]);
  const messages = user ? cloudMessages : localMessages;
  const recentCommands = user ? cloudCommands : localCommands;
  const windowsDevices = devices.filter((d) => d.platform === 'windows' && d.paired);
  const windowsOnline = windowsDevices.some((d) => d.status === 'online');
  const displayProviderLabel = (vaultActiveProvider || prefs.defaultAiProvider || 'AUTO').toUpperCase();

  const topIndices = useMemo(() => {
    const wanted = ['NIFTY 50', 'SENSEX', 'BANK NIFTY'];
    const found = wanted.map((n) => markets.find((q) => q.name.toUpperCase() === n)).filter(Boolean) as MarketQuote[];
    return found.length > 0 ? found : markets.slice(0, 3);
  }, [markets]);

  const notifications = useMemo(() => {
    const list: string[] = [];
    if (!isOnline) list.push('Browser is offline — live AI, weather, and market feeds are paused.');
    if (!user) list.push('Sign in with Google to sync memory, commands, and your encrypted AI API keys.');
    if (user && windowsDevices.length === 0) list.push('No Windows 11 PC paired yet. PC hardware telemetry is unavailable.');
    if (voiceWarning) list.push(voiceWarning);
    if (remoteStatus) list.push(remoteStatus);
    const awaiting = remoteCommands.filter((c) => c.status === 'awaiting_confirmation').length;
    if (awaiting > 0) list.push(`${awaiting} sensitive remote action(s) awaiting confirmation on Windows.`);
    return list;
  }, [isOnline, user, windowsDevices.length, voiceWarning, remoteStatus, remoteCommands]);

  // Populate real installed TTS voices and microphones
  useEffect(() => {
    const refreshVoices = () => setVoices(listSpeechVoices());
    refreshVoices();
    if (typeof window.speechSynthesis !== 'undefined') {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
    void listMicrophones().then(setMics);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setShowWelcome(false), prefs.welcomeAnimationEnabled ? 1500 : 0);
    return () => clearTimeout(t);
  }, [prefs.welcomeAnimationEnabled]);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onNet = () => setIsOnline(navigator.onLine);
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      if (u) {
        void registerWebDevice(u.uid);
      } else {
        setVaultActiveProvider(null);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsubs = [
      subscribeMessages(user.uid, setCloudMessages),
      subscribeCommands(user.uid, setCloudCommands),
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

  const loadWeather = useCallback(async () => {
    setWeatherError('');
    try {
      setWeather(await fetchWeather(prefs.locationName, prefs.locationLat, prefs.locationLon));
    } catch (err) {
      setWeatherError(String(err));
    }
  }, [prefs.locationName, prefs.locationLat, prefs.locationLon]);

  const loadMarkets = useCallback(async () => {
    const base = await fetchMarkets();
    try {
      const r = await fetch('/api/markets');
      if (r.ok) {
        const data = (await r.json()) as { quotes?: MarketQuote[] };
        if (data.quotes && data.quotes.length > 0) {
          const cryptoOnly = base.filter((q) => q.group === 'Crypto');
          setMarkets([...data.quotes, ...cryptoOnly]);
          setMarketUpdated(new Date().toLocaleTimeString());
          return;
        }
      }
    } catch {
      // Running locally without /api/markets — keep honest base quotes
    }
    setMarkets(base);
    setMarketUpdated(new Date().toLocaleTimeString());
  }, []);

  useEffect(() => {
    void loadWeather();
    void loadMarkets();
  }, [loadWeather, loadMarkets]);

  const logCommand = useCallback(
    (rawCommand: string, toolName: string, status: string, resultMessage: string) => {
      if (user) {
        void appendCloudCommand(user.uid, rawCommand, toolName, status, resultMessage);
      } else {
        setLocalCommands((prev) =>
          [
            {
              id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              userId: 'local',
              rawCommand,
              toolName,
              status,
              resultMessage,
              createdAt: Date.now(),
            },
            ...prev,
          ].slice(0, 20)
        );
      }
    },
    [user]
  );

  // Sync real Windows/Android companion execution outcomes back into Recent Commands honestly!
  useEffect(() => {
    for (const c of remoteCommands) {
      const prev = seenRemoteStatusRef.current.get(c.id);
      if (prev === c.status) continue;
      seenRemoteStatusRef.current.set(c.id, c.status);
      if (!prev) continue;
      if (c.status === 'executed') {
        logCommand(`${c.toolName} ${c.target}`.trim(), c.toolName, 'ACTION EXECUTED', c.resultMessage || 'Confirmed by Windows agent.');
      } else if (c.status === 'failed') {
        logCommand(`${c.toolName} ${c.target}`.trim(), c.toolName, 'FAILED', c.resultMessage || 'Execution failed on companion.');
      } else if (c.status === 'rejected') {
        logCommand(`${c.toolName} ${c.target}`.trim(), c.toolName, 'CANCELLED', c.resultMessage || 'Rejected or cancelled.');
      } else if (c.status === 'awaiting_confirmation') {
        logCommand(`${c.toolName} ${c.target}`.trim(), c.toolName, 'PERMISSION REQUIRED', c.resultMessage || 'Confirm on Windows PC.');
      }
    }
  }, [remoteCommands, logCommand]);

  // Centralized multilingual TTS with self-echo guard & honest missing-voice warning
  const speakText = useCallback(
    (text: string, overrideLang?: 'en-IN' | 'hi-IN' | 'bn-IN', force = false) => {
      if ((!autoSpeak && !force) || speakerMuted) return;
      const targetLang =
        overrideLang ||
        (prefs.voiceLanguage === 'auto' ? detectTextLanguage(text) : prefs.voiceLanguage);

      // Stop mic before speaking so JARVIS never transcribes its own voice!
      if (listening) {
        stopListenRef.current?.();
        setListening(false);
      }

      const result = speakBrowserText(text, targetLang, {
        rate: prefs.speechRate,
        volume: ttsVolume,
        muted: speakerMuted,
        preferredVoiceURI,
        onStart: () => {
          isSpeakingRef.current = true;
          setCoreState('speaking');
        },
        onEnd: () => {
          isSpeakingRef.current = false;
          setCoreState(paused ? 'muted' : 'idle');
          // Continuous conversation mode: re-arm listener after speaking only if enabled and unmuted
          if (prefs.continuousMode && !paused && !micMuted && isSpeechRecognitionSupported()) {
            setTimeout(() => {
              if (!isSpeakingRef.current && !paused && !micMuted) {
                startBrowserMic();
              }
            }, 350);
          }
        },
      });

      if (result.warning) {
        setVoiceWarning(result.warning);
        setCoreState(paused ? 'muted' : 'idle');
      } else {
        setVoiceWarning('');
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [autoSpeak, speakerMuted, prefs.voiceLanguage, prefs.speechRate, prefs.continuousMode, ttsVolume, preferredVoiceURI, listening, paused, micMuted]
  );

  // Automatic time-based greeting once per launch when enabled (never repeats on rerender)
  useEffect(() => {
    if (showWelcome || greetedRef.current || !prefs.voiceGreetingEnabled || speakerMuted) return;
    greetedRef.current = true;
    const lang = prefs.voiceLanguage === 'auto' ? 'en-IN' : prefs.voiceLanguage;
    const greeting = buildTimeGreeting(prefs.ownerName, lang);
    speakText(greeting, lang, true);
  }, [showWelcome, prefs.voiceGreetingEnabled, prefs.voiceLanguage, prefs.ownerName, speakerMuted, speakText]);

  function updatePref<K extends keyof JarvisPreferences>(key: K, value: JarvisPreferences[K]) {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      if (user) void syncSafePreferences(user.uid, next);
      return next;
    });
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setRemoteStatus('Fullscreen mode is blocked by your browser.');
    }
  }

  async function dispatchRemote(
    toolName: AllowedRemoteTool,
    target: string,
    numericValue?: number
  ): Promise<{ message: string; statusLabel: string; executed: boolean }> {
    if (!user) {
      const msg = 'Windows companion not connected. Please sign in and pair your laptop.';
      setRemoteStatus(msg);
      logCommand(`${toolName} ${target}`.trim(), toolName, 'AGENT DISCONNECTED', msg);
      return { message: msg, statusLabel: 'AGENT DISCONNECTED', executed: false };
    }
    const targetDevice = devices.find((d) => d.deviceId === selectedDeviceId && d.platform === 'windows' && d.paired);
    if (!selectedDeviceId || !targetDevice) {
      const msg = 'Windows companion not connected. Please pair your laptop.';
      setRemoteStatus(msg);
      logCommand(`${toolName} ${target}`.trim(), toolName, 'AGENT DISCONNECTED', msg);
      return { message: msg, statusLabel: 'AGENT DISCONNECTED', executed: false };
    }
    if (targetDevice.status !== 'online') {
      const msg = `Windows companion (${targetDevice.name}) is offline. Please start the Windows agent and try again.`;
      setRemoteStatus(msg);
      logCommand(`${toolName} ${target}`.trim(), toolName, 'AGENT DISCONNECTED', msg);
      return { message: msg, statusLabel: 'AGENT DISCONNECTED', executed: false };
    }
    const sensitive = SENSITIVE_TOOLS.has(toolName);
    await sendRemoteCommandRequest(user.uid, selectedDeviceId, toolName, target, numericValue);
    const statusLabel = sensitive ? 'PERMISSION REQUIRED' : 'PENDING AGENT';
    const msg = sensitive
      ? `Permission required: confirm '${toolName}' on your Windows 11 PC before execution.`
      : `Sent '${toolName}' to ${targetDevice.name}. Waiting for execution confirmation from the Windows agent.`;
    setRemoteStatus(msg);
    logCommand(`${toolName} ${target}`.trim(), toolName, statusLabel, msg);
    return { message: msg, statusLabel, executed: false };
  }

  function speakBriefing() {
    const lang = prefs.voiceLanguage === 'auto' ? 'en-IN' : prefs.voiceLanguage;
    const greeting = buildTimeGreeting(prefs.ownerName, lang);
    const weatherPart = weather
      ? `Current weather in ${weather.locationName.split(',')[0]} is ${weather.temperatureC.toFixed(0)} degrees Celsius and ${weather.condition}, with ${weather.rainProbPercent} percent rain chance.`
      : 'Live weather data is currently unavailable.';
    const firstMarket = topIndices.find((m) => m.available && m.price != null);
    const marketPart = firstMarket
      ? `${firstMarket.name} is at ${firstMarket.price?.toFixed(0)} (${firstMarket.changePercent?.toFixed(2) ?? '0'} percent).`
      : 'Market quotes are delayed or unavailable.';
    const reminderPart =
      memories.length > 0 ? `You have ${memories.length} saved memories and reminders.` : '';
    const text = `${greeting} ${weatherPart} ${marketPart} ${reminderPart}`.trim();
    logCommand('Speak daily briefing', 'briefing', 'spoken', text.slice(0, 200));
    speakText(text, lang, true);
  }

  async function appendAssistantNote(text: string, label: string, tag: string, speakLang?: 'en-IN' | 'hi-IN' | 'bn-IN') {
    if (user) {
      await appendCloudMessage(user.uid, 'assistant', text, label, tag);
    } else {
      setLocalMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, userId: 'local', role: 'assistant', content: text, providerLabel: label, statusTag: tag },
      ]);
    }
    speakText(text, speakLang);
  }

  async function routeExecutableTool(
    rawCommand: string,
    toolName: AllowedRemoteTool,
    target: string,
    numericValue?: number
  ) {
    if (toolName === 'youtube_control') {
      setMediaContextActive(true);
      if (target === 'open') {
        window.open('https://www.youtube.com', '_blank', 'noopener,noreferrer');
        logCommand(rawCommand, 'youtube_control', 'ACTION EXECUTED', 'Opened YouTube in a new browser tab.');
        await appendAssistantNote('Opened YouTube in a new browser tab.', 'YOUTUBE', 'ACTION EXECUTED');
        return;
      }
      if (target.startsWith('search:')) {
        const q = target.slice(7);
        window.open(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
        logCommand(rawCommand, 'youtube_control', 'ACTION EXECUTED', `Opened YouTube search for "${q}".`);
        await appendAssistantNote(`Opened YouTube search for "${q}".`, 'YOUTUBE', 'ACTION EXECUTED');
        return;
      }
      const res = await dispatchRemote('youtube_control', target, numericValue);
      await appendAssistantNote(res.message, 'YOUTUBE', res.statusLabel);
      return;
    }

    if (toolName === 'browser_open') {
      if (!/^https?:\/\//i.test(target)) {
        logCommand(rawCommand, 'browser_open', 'FAILED', 'Only http/https URLs are allowed.');
        await appendAssistantNote('Only http:// or https:// links can be opened.', 'BROWSER', 'FAILED');
        return;
      }
      window.open(target, '_blank', 'noopener,noreferrer');
      logCommand(rawCommand, 'browser_open', 'ACTION EXECUTED', target);
      await appendAssistantNote(`Opened ${target}.`, 'BROWSER', 'ACTION EXECUTED');
      return;
    }

    if (toolName === 'browser_search') {
      window.open(`https://www.google.com/search?q=${encodeURIComponent(target)}`, '_blank', 'noopener,noreferrer');
      logCommand(rawCommand, 'browser_search', 'ACTION EXECUTED', target);
      await appendAssistantNote(`Searching the web for "${target}".`, 'BROWSER', 'ACTION EXECUTED');
      return;
    }

    setCoreState('executing');
    const res = await dispatchRemote(toolName, target, numericValue);
    await appendAssistantNote(res.message, 'AUTOMATION', res.statusLabel);
    setCoreState(res.statusLabel === 'AGENT DISCONNECTED' ? 'offline' : 'idle');
    setTimeout(() => setCoreState(paused ? 'muted' : 'idle'), 1400);
  }

  async function sendChat(text: string) {
    const clean = text.trim();
    if (!clean) return;
    if (paused) {
      logCommand(clean, 'system', 'CANCELLED', 'Assistant is paused.');
      return;
    }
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

    const explicitLang = detectExplicitLanguageRequest(clean);
    const detectedLang = explicitLang || (prefs.voiceLanguage === 'auto' ? detectTextLanguage(clean) : prefs.voiceLanguage);

    // Step 1: Check fast deterministic multilingual command intents & capability questions first
    const intent = parseMultilingualIntent(clean, mediaContextActive);
    if (intent) {
      if (intent.toolName === 'capability_query') {
        const answer = buildCapabilityAnswer(intent.target, windowsOnline, detectedLang);
        await appendAssistantNote(answer, 'CAPABILITY CHECK', 'AI ANSWERED', detectedLang);
        logCommand(clean, `capability:${intent.target}`, 'AI ANSWERED', windowsOnline ? 'Companion online' : 'Companion disconnected');
        return;
      }

      if (intent.toolName === 'switch_language' && intent.languageHint) {
        updatePref('voiceLanguage', intent.languageHint);
        const ack =
          intent.languageHint === 'bn-IN'
            ? 'অবশ্যই, এখন থেকে আমি বাংলায় কথা বলবো। বলুন, আপনাকে কীভাবে সাহায্য করতে পারি?'
            : intent.languageHint === 'hi-IN'
              ? 'ज़रूर, अब मैं आपसे हिंदी में बात करूँगा। बताइए, मैं आपकी क्या मदद कर सकता हूँ?'
              : 'Sure, I will respond in English now. How can I help you?';
        await appendAssistantNote(ack, 'LANGUAGE', 'ACTION EXECUTED', intent.languageHint === 'auto' ? 'en-IN' : intent.languageHint);
        logCommand(clean, 'switch_language', 'ACTION EXECUTED', `Switched to ${intent.languageHint}`);
        return;
      }

      if (intent.toolName === 'daily_briefing') {
        speakBriefing();
        return;
      }

      if (intent.toolName !== 'greeting' && intent.toolName !== 'switch_language') {
        await routeExecutableTool(clean, intent.toolName, intent.target, intent.numericValue);
        return;
      }
    }

    // Step 2: Free-form conversation or complex natural-language command → active provider (Groq/etc.)
    setCoreState('thinking');
    try {
      const idToken = user ? await getCurrentIdToken() : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          // Never force Gemini or model ID — server ALWAYS routes to the active saved provider!
          ownerName: prefs.ownerName,
          language: detectedLang,
          windowsConnected: windowsOnline,
          memorySummary: memories.slice(0, 12).map((m) => `- ${m.memoryKey}: ${m.memoryValue}`).join('\n'),
          messages: [...messages.slice(-10), userMsg].map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = (await res.json()) as {
        text?: string;
        error?: string;
        provider?: AiProviderId;
        keySource?: string;
        intentType?: 'conversation' | 'tool_call';
        toolCall?: { toolName: AllowedRemoteTool; target: string; numericValue?: number; reply?: string } | null;
      };

      if (res.ok && data.provider) {
        setVaultActiveProvider(data.provider);
      }

      // If Groq/active AI classified a natural-language command as an executable tool, route it safely!
      if (res.ok && data.intentType === 'tool_call' && data.toolCall) {
        await routeExecutableTool(
          clean,
          data.toolCall.toolName,
          data.toolCall.target || '',
          data.toolCall.numericValue
        );
        return;
      }

      const replyText = res.ok
        ? data.text || 'Empty response.'
        : data.error || 'AI request failed. Check your active provider under Settings → MY AI API KEYS.';
      const sourceTag = data.keySource === 'user_vault' ? 'VAULT' : 'SERVER';
      const label = res.ok
        ? `${(data.provider || 'AI').toUpperCase()} • AUTO • ${sourceTag}`
        : 'CONFIG REQUIRED';
      const tag = res.ok ? 'AI ANSWERED' : 'FAILED';
      if (user) {
        await appendCloudMessage(user.uid, 'assistant', replyText, label, tag);
      } else {
        setLocalMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, userId: 'local', role: 'assistant', content: replyText, providerLabel: label, statusTag: tag },
        ]);
      }
      logCommand(clean, 'ai_chat', tag, res.ok ? label : replyText.slice(0, 160));
      if (res.ok) {
        setCoreState('success');
        const replyLang = explicitLang || detectTextLanguage(replyText);
        setTimeout(() => speakText(replyText, replyLang), 350);
      } else {
        setCoreState('error');
      }
    } catch {
      const msg =
        'The /api/ai/chat endpoint is unreachable in this preview. Deploy to Vercel to use your active encrypted provider.';
      if (user) {
        await appendCloudMessage(user.uid, 'assistant', msg, 'PROXY OFFLINE', 'FAILED');
      } else {
        setLocalMessages((prev) => [
          ...prev,
          { id: `a_${Date.now()}`, userId: 'local', role: 'assistant', content: msg, providerLabel: 'PROXY OFFLINE', statusTag: 'FAILED' },
        ]);
      }
      logCommand(clean, 'ai_chat', 'FAILED', msg);
      setCoreState('offline');
    }
  }

  function startBrowserMic() {
    if (!isSpeechRecognitionSupported()) {
      setVoiceWarning('Browser speech recognition is unavailable here. Enable Cloud Whisper STT with your Groq/OpenAI key.');
      return;
    }
    stopBrowserSpeech();
    setListening(true);
    setVoiceWarning('');
    setCoreState('listening');
    stopListenRef.current = startBrowserListening(
      prefs.voiceLanguage,
      (transcript, isFinal) => {
        setPrompt(transcript);
        setLastTranscript(transcript);
        if (isFinal) {
          setListening(false);
          setCoreState('idle');
          void sendChat(transcript);
        }
      },
      (err) => {
        setListening(false);
        setCoreState('error');
        setVoiceWarning(err);
      },
      () => {
        setListening(false);
        if (!isSpeakingRef.current && !paused) setCoreState('idle');
      }
    );
  }

  async function toggleVoice() {
    if (listening) {
      if (whisperSessionRef.current) {
        const session = whisperSessionRef.current;
        whisperSessionRef.current = null;
        setListening(false);
        setCoreState('thinking');
        const res = await session.stopAndTranscribe();
        if (!res.ok) {
          setVoiceWarning(res.error || 'Voice transcription failed.');
          setCoreState('error');
          return;
        }
        setPrompt(res.text);
        setLastTranscript(res.text);
        if (res.text.trim()) {
          await sendChat(res.text);
        } else {
          setCoreState('idle');
        }
        return;
      }
      stopListenRef.current?.();
      setListening(false);
      setCoreState('idle');
      return;
    }

    if (micMuted || paused) return;
    stopBrowserSpeech();
    setVoiceWarning('');

    // Prefer Cloud Whisper STT (Groq/OpenAI) when signed in & enabled — far better Hindi/Bengali accuracy!
    if (useCloudStt && user && isMediaRecorderSupported()) {
      const started = await startCloudWhisperRecording({
        language: prefs.voiceLanguage,
        deviceId: selectedMicId || undefined,
      });
      if ('error' in started) {
        // Fallback transparently to browser SpeechRecognition if mic recording failed
        setVoiceWarning(started.error);
        if (isSpeechRecognitionSupported()) startBrowserMic();
        return;
      }
      whisperSessionRef.current = started;
      setListening(true);
      setCoreState('listening');
      return;
    }

    startBrowserMic();
  }

  const handleActiveProviderChanged = useCallback((provider: AiProviderId) => {
    setVaultActiveProvider(provider);
    setPrefs((prev) => (prev.defaultAiProvider === provider ? prev : { ...prev, defaultAiProvider: provider }));
  }, []);

  const rootStyle: React.CSSProperties = {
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
  };

  const dockItems: Array<{ id: NavTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home size={16} /> },
    { id: 'apps', label: 'Apps', icon: <AppWindow size={16} /> },
    { id: 'media', label: 'Media', icon: <Music2 size={16} /> },
    { id: 'web', label: 'Web', icon: <Globe size={16} /> },
    { id: 'files', label: 'Files', icon: <FolderOpen size={16} /> },
    { id: 'market', label: 'Market', icon: <TrendingUp size={16} /> },
    { id: 'weather', label: 'Weather', icon: <CloudSun size={16} /> },
    { id: 'settings', label: 'Settings', icon: <Settings size={16} /> },
  ];

  const ownerInitial = (prefs.ownerName.trim()[0] || 'K').toUpperCase();

  return (
    <div className="jarvis-hud" style={rootStyle}>
      {showWelcome && prefs.welcomeAnimationEnabled && (
        <div className="welcome-screen">
          <AiCore
            state="executing"
            primary={palette.primary}
            secondary={palette.secondary}
            success={palette.success}
            danger={palette.danger}
            size={280}
          />
          <h1 className="jarvis-wordmark" style={{ fontSize: 28 }}>{prefs.assistantName}</h1>
          <p className="muted">{shortGreeting(prefs.ownerName, prefs.voiceLanguage)} • {prefs.locationName}</p>
        </div>
      )}

      {/* TOP ILLUMINATED HEADER */}
      <header className="hud-header">
        <div className="header-left">
          <div className="avatar-hex" aria-hidden="true">{ownerInitial}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              Welcome Back, {prefs.ownerName}
            </div>
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <span className={`connection-dot ${user && isOnline ? 'online' : 'offline'}`} />
              <span className="muted" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                {user
                  ? windowsOnline
                    ? 'Cloud Sync • PC Online'
                    : 'Cloud Sync • PC Standby'
                  : isFirebaseConfigured
                    ? 'Guest Console'
                    : 'Firebase Setup Pending'}
              </span>
            </div>
          </div>
        </div>

        <div className="header-center">
          <h1 className="jarvis-wordmark">JARVIS</h1>
          <div className="jarvis-subtitle">PERSONAL AI ASSISTANT</div>
        </div>

        <div className="header-right">
          <div className="popover-anchor">
            <button
              className="hud-btn icon-only"
              onClick={() => setOpenPopover((p) => (p === 'notifications' ? null : 'notifications'))}
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell size={16} />
            </button>
            {openPopover === 'notifications' && (
              <div className="hud-popover">
                <div className="between" style={{ marginBottom: 8 }}>
                  <span className="panel-title">Alerts ({notifications.length})</span>
                  <button className="hud-btn" style={{ minHeight: 24, padding: '2px 8px', fontSize: 11 }} onClick={() => setOpenPopover(null)}>
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>All systems nominal.</p>
                ) : (
                  notifications.map((n, idx) => (
                    <div key={idx} className="cmd-log-item" style={{ fontSize: 12 }}>{n}</div>
                  ))
                )}
              </div>
            )}
          </div>

          <span
            className="hud-btn icon-only"
            title={isOnline ? 'Network Online' : 'Network Offline'}
            aria-label={isOnline ? 'Network Online' : 'Network Offline'}
          >
            {isOnline ? <Wifi size={16} color={palette.success} /> : <WifiOff size={16} color={palette.danger} />}
          </span>

          <div className="popover-anchor">
            <button
              className="hud-btn icon-only"
              onClick={() => setOpenPopover((p) => (p === 'volume' ? null : 'volume'))}
              title="Voice Output Volume"
              aria-label="Voice Output Volume"
            >
              {speakerMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            {openPopover === 'volume' && (
              <div className="hud-popover">
                <div className="between" style={{ marginBottom: 8 }}>
                  <span className="panel-title">Voice Output</span>
                  <button
                    className={`hud-btn ${speakerMuted ? 'danger' : ''}`}
                    style={{ minHeight: 26, padding: '2px 8px', fontSize: 11 }}
                    onClick={() => {
                      setSpeakerMuted((s) => {
                        if (!s) stopBrowserSpeech();
                        return !s;
                      });
                    }}
                  >
                    {speakerMuted ? 'Unmute' : 'Mute'}
                  </button>
                </div>
                <label className="muted" style={{ fontSize: 12 }}>Volume: {Math.round(ttsVolume * 100)}%</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ttsVolume}
                  onChange={(e) => setTtsVolume(Number(e.target.value))}
                  style={{ width: '100%', marginBottom: 8 }}
                />
                <label className="muted" style={{ fontSize: 12 }}>Speed: {prefs.speechRate.toFixed(1)}x</label>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.1}
                  value={prefs.speechRate}
                  onChange={(e) => updatePref('speechRate', Number(e.target.value))}
                  style={{ width: '100%' }}
                />
              </div>
            )}
          </div>

          <button
            className="hud-btn icon-only"
            onClick={() => {
              setTab('settings');
              setOpenPopover(null);
            }}
            title="Settings"
            aria-label="Settings"
          >
            <Settings size={16} />
          </button>

          <button
            className="hud-btn icon-only"
            onClick={() => void toggleFullscreen()}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>

          {user ? (
            <button className="hud-btn" onClick={() => void signOutJarvis()}>
              <LogOut size={15} /> Sign Out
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
              Sign In
            </button>
          )}
        </div>
      </header>

      {authError && (
        <div style={{ padding: '6px 20px', color: palette.danger, fontSize: 13, textAlign: 'center' }}>{authError}</div>
      )}

      {/* MAIN HOLOGRAPHIC WORKSPACE */}
      <main className="hud-workspace">
        {tab === 'home' && (
          <div className="command-grid">
            {/* LEFT COLUMN: 4 ANGULAR HUD PANELS */}
            <div className="hud-col">
              {/* 1. System Status */}
              <section className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><Cpu size={13} /> System Status</h2>
                  <span className={`pill ${windowsOnline ? 'ok' : 'warn'}`}>
                    {windowsOnline ? 'PC LIVE' : 'STANDBY'}
                  </span>
                </div>
                {['CPU', 'GPU', 'RAM', 'Storage', 'Battery'].map((label) => (
                  <div key={label} className="metric-row">
                    <div className="metric-label">
                      <span>{label}</span>
                      <span className="mono muted">{windowsOnline ? 'Polling…' : 'N/A'}</span>
                    </div>
                    <div className="metric-track">
                      <div className="metric-fill" style={{ width: '0%' }} />
                    </div>
                  </div>
                ))}
                <p className="muted" style={{ margin: '6px 0 0', fontSize: 11 }}>
                  {windowsOnline
                    ? 'Connected to Windows 11 companion agent.'
                    : 'Windows agent disconnected. Pair JARVIS Desktop for live PC metrics.'}
                </p>
              </section>

              {/* 2. Market Update */}
              <section className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><TrendingUp size={13} /> Market Update</h2>
                  <button
                    className="hud-btn"
                    style={{ minHeight: 24, padding: '2px 8px', fontSize: 10 }}
                    onClick={() => setTab('market')}
                  >
                    All
                  </button>
                </div>
                {topIndices.map((q) => (
                  <div key={q.symbol} className="market-line">
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{q.name}</div>
                      <div className="muted" style={{ fontSize: 10 }}>{q.available ? q.delayedLabel : 'Delayed / N/A'}</div>
                    </div>
                    <MiniTrendChart
                      changePercent={q.changePercent}
                      positiveColor={palette.success}
                      negativeColor={palette.danger}
                      mutedColor={palette.onSurfaceMuted}
                    />
                    <div style={{ textAlign: 'right' }}>
                      <div className="mono" style={{ fontSize: 12 }}>
                        {q.available && q.price != null ? `${q.currency === 'INR' ? '₹' : '$'}${q.price.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : '—'}
                      </div>
                      <div
                        className="mono"
                        style={{
                          fontSize: 10,
                          color: q.changePercent == null ? palette.onSurfaceMuted : q.changePercent >= 0 ? palette.success : palette.danger,
                        }}
                      >
                        {q.changePercent != null ? `${q.changePercent >= 0 ? '+' : ''}${q.changePercent.toFixed(2)}%` : '—'}
                      </div>
                    </div>
                  </div>
                ))}
                <div className="muted" style={{ fontSize: 10, marginTop: 4 }}>Updated: {marketUpdated || '—'}</div>
              </section>

              {/* 3. Weather */}
              <section className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><CloudSun size={13} /> Weather</h2>
                  <span className="pill">{prefs.locationName.split(',')[0]}</span>
                </div>
                {weather ? (
                  <>
                    <div className="between">
                      <div className="row" style={{ gap: 10 }}>
                        <span style={{ color: palette.secondary }}>{pickWeatherIcon(weather.condition, 28)}</span>
                        <div>
                          <div className="orbitron" style={{ fontSize: 24, color: palette.primary }}>
                            {weather.temperatureC.toFixed(0)}°C
                          </div>
                          <div className="muted" style={{ fontSize: 12 }}>{weather.condition}</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right', fontSize: 11 }} className="muted mono">
                        <div>HUM {weather.humidityPercent}%</div>
                        <div>RAIN {weather.rainProbPercent}%</div>
                      </div>
                    </div>
                    <div className="forecast-strip">
                      {weather.daily.slice(0, 5).map((d) => (
                        <div key={d.date} className="forecast-mini">
                          <div className="muted" style={{ fontSize: 9 }}>
                            {d.label === 'Today' ? 'TDY' : d.label === 'Tomorrow' ? 'TMR' : d.date.slice(5)}
                          </div>
                          <div style={{ margin: '2px 0', color: palette.secondary }}>{pickWeatherIcon(d.condition, 13)}</div>
                          <div className="mono">{d.maxC.toFixed(0)}°</div>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="muted" style={{ margin: 0 }}>{weatherError || 'Loading Open-Meteo feed…'}</p>
                )}
              </section>

              {/* 4. Time & Date */}
              <section className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><Clock size={13} /> Time & Date</h2>
                  <span className="pill">{now.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase()}</span>
                </div>
                <div className="clock-display">
                  {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                </div>
                <div className="muted" style={{ marginTop: 4 }}>
                  {now.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}
                </div>
                <div style={{ fontSize: 12, color: palette.secondary, marginTop: 2 }}>
                  {shortGreeting(prefs.ownerName, prefs.voiceLanguage)}
                </div>
              </section>
            </div>

            {/* CENTER COLUMN: HOLOGRAPHIC AI CORE, VOICE DECK & TERMINAL */}
            <div className="center-stage">
              <AiCore
                state={coreState}
                primary={palette.primary}
                secondary={palette.secondary}
                success={palette.success}
                danger={palette.danger}
                audioLevel={audioLevel}
                reducedAnimations={prefs.reducedAnimations}
                size={330}
                onClick={() => void toggleVoice()}
              />

              <div className="voice-deck">
                <div className="row" style={{ gap: 14, justifyContent: 'center' }}>
                  <button
                    className={`hud-btn icon-only ${micMuted ? 'danger' : ''}`}
                    onClick={() => setMicMuted((m) => !m)}
                    title={micMuted ? 'Unmute Mic' : 'Mute Mic'}
                    aria-label={micMuted ? 'Unmute Mic' : 'Mute Mic'}
                  >
                    {micMuted ? <MicOff size={16} /> : <Mic size={16} />}
                  </button>

                  <button
                    type="button"
                    className={`mic-orb ${listening ? 'active' : ''} ${micMuted ? 'muted' : ''}`}
                    onClick={() => void toggleVoice()}
                    disabled={paused}
                    aria-label={listening ? 'Stop and transcribe' : 'Push to talk'}
                  >
                    {micMuted ? <MicOff size={24} /> : <Mic size={24} />}
                  </button>

                  <button
                    className={`hud-btn icon-only ${paused ? 'danger' : ''}`}
                    onClick={() => {
                      setPaused((p) => {
                        setCoreState(!p ? 'muted' : 'idle');
                        return !p;
                      });
                    }}
                    title={paused ? 'Resume JARVIS' : 'Pause JARVIS'}
                    aria-label={paused ? 'Resume JARVIS' : 'Pause JARVIS'}
                  >
                    {paused ? <PlayCircle size={16} /> : <PauseCircle size={16} />}
                  </button>
                </div>

                <VoiceWaveform
                  active={listening}
                  muted={micMuted}
                  speaking={coreState === 'speaking'}
                  primary={palette.primary}
                  secondary={palette.secondary}
                  onLevelChange={setAudioLevel}
                />

                <div className="muted" style={{ fontSize: 12, textAlign: 'center' }}>
                  {listening
                    ? useCloudStt && user
                      ? 'Recording for multilingual Whisper… tap mic again to send'
                      : 'Listening… speak in English, Hindi, or Bengali'
                    : paused
                      ? 'Assistant paused — tap Resume to continue'
                      : 'Say "Hey Jarvis" or tap mic to talk (EN / हिंदी / বাংলা)'}
                </div>
                {lastTranscript && (
                  <div className="muted" style={{ fontSize: 11, textAlign: 'center', maxWidth: 440, color: palette.secondary }}>
                    Transcript: &ldquo;{lastTranscript}&rdquo;
                  </div>
                )}
                {voiceWarning && (
                  <div style={{ fontSize: 11, color: palette.warning, textAlign: 'center', maxWidth: 420 }}>
                    {voiceWarning}
                  </div>
                )}
              </div>

              {/* Compact AI Conversation Terminal */}
              <section className="hud-panel" style={{ width: '100%' }}>
                <div className="panel-header">
                  <h2 className="panel-title"><Terminal size={13} /> Command Terminal</h2>
                  <span className="pill">{displayProviderLabel} • {prefs.voiceLanguage.toUpperCase()}</span>
                </div>

                <div className="chat-feed">
                  {messages.length === 0 && (
                    <p className="muted" style={{ margin: 0 }}>
                      Ask JARVIS in English, Hindi (हिंदी), or Bengali (বাংলা). Example: &quot;Chrome kholo&quot;, &quot;Chrome ta kholo&quot;, or &quot;Introduce yourself in Bengali.&quot;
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
                  style={{ flexWrap: 'nowrap' }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendChat(prompt);
                  }}
                >
                  <input
                    className="hud-input"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Type a command or ask anything…"
                  />
                  <button type="submit" className="hud-btn primary" disabled={paused}>
                    <Send size={15} /> Send
                  </button>
                </form>
              </section>
            </div>

            {/* RIGHT COLUMN: 3 ANGULAR HUD PANELS */}
            <div className="hud-col right-col">
              {/* 1. Quick Actions */}
              <section className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><Zap size={13} /> Quick Actions</h2>
                </div>
                <div className="quick-grid">
                  <button className="quick-tile" onClick={() => setTab('apps')}>
                    <AppWindow size={18} /> Open App
                  </button>
                  <button className="quick-tile" onClick={() => setTab('media')}>
                    <Youtube size={18} /> YouTube
                  </button>
                  <button className="quick-tile" onClick={() => setTab('web')}>
                    <Globe size={18} /> Browser
                  </button>
                  <button className="quick-tile" onClick={() => setTab('files')}>
                    <FolderOpen size={18} /> Files
                  </button>
                  <button className="quick-tile" onClick={() => void dispatchRemote('media_control', 'play')}>
                    <Music2 size={18} /> Music
                  </button>
                  <button className="quick-tile" onClick={() => setTab('settings')}>
                    <Settings size={18} /> Settings
                  </button>
                  <button className="quick-tile" onClick={() => void dispatchRemote('screen_analyze', 'capture')}>
                    <Camera size={18} /> Screenshot
                  </button>
                  <button
                    className="quick-tile"
                    onClick={() => {
                      setTab('settings');
                      setSettingsTab('devices');
                    }}
                  >
                    <MoreHorizontal size={18} /> More
                  </button>
                </div>
              </section>

              {/* 2. Today's Briefing */}
              <section className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><Sparkles size={13} /> Today&apos;s Briefing</h2>
                  <button
                    className="hud-btn"
                    style={{ minHeight: 24, padding: '2px 8px', fontSize: 10 }}
                    onClick={speakBriefing}
                  >
                    <Volume2 size={12} /> Speak
                  </button>
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                  <div style={{ color: palette.primary, fontWeight: 700 }}>
                    {shortGreeting(prefs.ownerName, prefs.voiceLanguage)}
                  </div>
                  <div className="muted">
                    {now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })} •{' '}
                    {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  <div style={{ marginTop: 6 }}>
                    <strong>Weather:</strong>{' '}
                    {weather
                      ? `${weather.temperatureC.toFixed(0)}°C, ${weather.condition} (${weather.rainProbPercent}% rain)`
                      : 'Unavailable right now.'}
                  </div>
                  <div>
                    <strong>Markets:</strong>{' '}
                    {topIndices.some((q) => q.available)
                      ? topIndices
                          .filter((q) => q.available && q.price != null)
                          .slice(0, 2)
                          .map((q) => `${q.name} ${q.changePercent != null && q.changePercent >= 0 ? '+' : ''}${q.changePercent?.toFixed(1) ?? '0'}%`)
                          .join(' • ')
                      : 'Quotes delayed / unavailable.'}
                  </div>
                  <div>
                    <strong>Reminders:</strong> {memories.length > 0 ? `${memories.length} saved in memory` : 'None yet'}
                  </div>
                </div>
              </section>

              {/* 3. Recent Commands */}
              <section className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><Activity size={13} /> Recent Commands</h2>
                  <span className="pill">{recentCommands.length}</span>
                </div>
                {recentCommands.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>
                    No commands recorded yet. Actions you run here will appear automatically.
                  </p>
                ) : (
                  recentCommands.slice(0, 5).map((cmd) => (
                    <div key={cmd.id} className="cmd-log-item">
                      <div className="between" style={{ gap: 6 }}>
                        <strong style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {cmd.rawCommand}
                        </strong>
                        <span className="pill" style={{ fontSize: 9 }}>{cmd.status}</span>
                      </div>
                      <div className="muted" style={{ fontSize: 11 }}>{cmd.toolName}</div>
                    </div>
                  ))
                )}
              </section>
            </div>
          </div>
        )}

        {tab === 'apps' && (
          <AppsView palette={palette} selectedDeviceId={selectedDeviceId} onDispatchRemote={async (t, g, v) => { await dispatchRemote(t, g, v); }} onLogLocalAction={logCommand} />
        )}

        {tab === 'media' && (
          <MediaView palette={palette} selectedDeviceId={selectedDeviceId} onDispatchRemote={async (t, g, v) => { await dispatchRemote(t, g, v); }} onLogLocalAction={logCommand} />
        )}

        {tab === 'web' && (
          <WebView palette={palette} selectedDeviceId={selectedDeviceId} onDispatchRemote={async (t, g, v) => { await dispatchRemote(t, g, v); }} onLogLocalAction={logCommand} />
        )}

        {tab === 'files' && (
          <FilesView palette={palette} selectedDeviceId={selectedDeviceId} onDispatchRemote={async (t, g, v) => { await dispatchRemote(t, g, v); }} onLogLocalAction={logCommand} />
        )}

        {tab === 'market' && (
          <MarketView palette={palette} markets={markets} marketUpdated={marketUpdated} onRefresh={() => void loadMarkets()} />
        )}

        {tab === 'weather' && (
          <WeatherView palette={palette} prefs={prefs} weather={weather} weatherError={weatherError} onRefresh={() => void loadWeather()} />
        )}

        {tab === 'settings' && (
          <div>
            <div className="subtab-strip">
              <button className={`subtab-btn ${settingsTab === 'keys' ? 'active' : ''}`} onClick={() => setSettingsTab('keys')}>
                <KeyRound size={14} /> MY AI API KEYS
              </button>
              <button className={`subtab-btn ${settingsTab === 'memory' ? 'active' : ''}`} onClick={() => setSettingsTab('memory')}>
                <Brain size={14} /> Memory &amp; Routines
              </button>
              <button className={`subtab-btn ${settingsTab === 'devices' ? 'active' : ''}`} onClick={() => setSettingsTab('devices')}>
                <Laptop size={14} /> Devices &amp; Remote
              </button>
              <button className={`subtab-btn ${settingsTab === 'appearance' ? 'active' : ''}`} onClick={() => setSettingsTab('appearance')}>
                <Palette size={14} /> Appearance &amp; Voice
              </button>
            </div>

            {settingsTab === 'keys' && (
              <ApiKeyManager
                user={user}
                palette={palette}
                activeProvider={vaultActiveProvider || prefs.defaultAiProvider}
                onActiveProviderChanged={handleActiveProviderChanged}
              />
            )}

            {settingsTab === 'memory' && (
              <div className="cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
                <div className="hud-panel">
                  <h3 className="panel-title" style={{ marginBottom: 12 }}>Add Memory</h3>
                  <input className="hud-input" placeholder="Key (e.g. Favorite app)" value={memKey} onChange={(e) => setMemKey(e.target.value)} style={{ marginBottom: 8 }} />
                  <input className="hud-input" placeholder="Value (e.g. Chrome & VS Code)" value={memVal} onChange={(e) => setMemVal(e.target.value)} style={{ marginBottom: 10 }} />
                  <button
                    className="hud-btn primary"
                    style={{ width: '100%' }}
                    onClick={async () => {
                      if (!user || !memKey.trim() || !memVal.trim()) return;
                      await addCloudMemory(user.uid, 'preference', memKey, memVal);
                      logCommand(`Remember ${memKey}`, 'memory_add', 'saved', memVal);
                      setMemKey('');
                      setMemVal('');
                    }}
                    disabled={!user}
                  >
                    Save to Synced Memory
                  </button>
                  {!user && <p className="muted">Sign in with Google to sync memory across Android, Windows, and Web.</p>}
                </div>

                <div className="hud-panel">
                  <h3 className="panel-title" style={{ marginBottom: 12 }}>Synced Memories ({memories.length}) &amp; Routines ({routines.length})</h3>
                  {memories.map((m) => (
                    <div key={m.id} className="between glass" style={{ padding: 10, marginBottom: 8 }}>
                      <div>
                        <strong>{m.memoryKey}</strong>
                        <div className="muted">{m.memoryValue}</div>
                      </div>
                      {user && (
                        <button className="hud-btn danger icon-only" onClick={() => void deleteCloudMemory(user.uid, m.id)} aria-label="Delete memory">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  ))}
                  <h4 className="panel-title" style={{ marginTop: 14, color: palette.secondary }}>Synced Routines</h4>
                  {routines.length === 0 ? (
                    <p className="muted">No synced routines yet. Create routines on Android or Windows.</p>
                  ) : (
                    routines.map((r) => (
                      <div key={r.id} className="glass" style={{ padding: 10, marginBottom: 8 }}>
                        <strong>{r.name}</strong> <span className="pill">&quot;{r.voiceTrigger}&quot;</span>
                        <div className="muted">{r.description}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {settingsTab === 'devices' && (
              <div className="hud-panel">
                <div className="panel-header">
                  <h2 className="panel-title"><Laptop size={14} /> Connected Devices &amp; Windows Companion Setup</h2>
                </div>
                <div className="glass" style={{ marginBottom: 14 }}>
                  <strong style={{ color: palette.primary }}>Beginner Windows 11 Pairing Steps</strong>
                  <ol className="muted" style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
                    <li>Open the <code>windows-agent/</code> folder and run <code>start_jarvis_agent.bat</code> (or launch the Electron JARVIS Desktop app).</li>
                    <li>Sign in with the same Google account on Windows and Web so your PC appears below.</li>
                    <li>Select your paired Windows 11 PC and test Chrome, Notepad, or volume control below.</li>
                    <li>Sensitive commands (Shutdown, Restart, Delete) always require confirmation on the PC.</li>
                  </ol>
                </div>
                {remoteStatus && <p style={{ color: palette.secondary }}>{remoteStatus}</p>}

                <div className="cards-grid" style={{ marginBottom: 16 }}>
                  {devices.length === 0 && <p className="muted">Sign in on Android, Windows Desktop, and Web to see connected devices.</p>}
                  {devices.map((d) => (
                    <div key={d.id} className="glass">
                      <div className="between">
                        <strong>{d.name}</strong>
                        <span className={`pill ${d.paired && d.status === 'online' ? 'ok' : ''}`}>
                          {d.platform.toUpperCase()} • {d.paired ? d.status : 'revoked'}
                        </span>
                      </div>
                      <div className="muted mono" style={{ margin: '6px 0', fontSize: 11 }}>ID: {d.deviceId}</div>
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

                <h3 className="panel-title" style={{ color: palette.secondary, marginBottom: 10 }}>
                  Quick Remote Tests (Target: {selectedDeviceId || 'None'})
                </h3>
                <div className="row" style={{ marginBottom: 16 }}>
                  <button className="hud-btn" onClick={() => void dispatchRemote('open_app', 'chrome')}>Open Chrome</button>
                  <button className="hud-btn" onClick={() => void dispatchRemote('open_app', 'notepad')}>Open Notepad</button>
                  <button className="hud-btn" onClick={() => void dispatchRemote('youtube_control', 'open')}>Open YouTube</button>
                  <button className="hud-btn" onClick={() => void dispatchRemote('set_volume', 'master', 60)}>Volume 60%</button>
                  <button className="hud-btn" onClick={() => void dispatchRemote('media_control', 'pause')}>Pause Media</button>
                  <button className="hud-btn" onClick={() => void dispatchRemote('power_lock', 'windows')}>Lock PC</button>
                  <button className="hud-btn danger" onClick={() => void dispatchRemote('power_shutdown', 'windows')}>Request Shutdown…</button>
                </div>

                <h4 className="panel-title" style={{ marginBottom: 8 }}>Recent Remote Command Queue</h4>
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

            {settingsTab === 'appearance' && (
              <div className="hud-panel" style={{ maxWidth: 680 }}>
                <div className="panel-header">
                  <h2 className="panel-title"><Palette size={14} /> Appearance, Multilingual Voice &amp; Speech</h2>
                </div>
                <label className="muted">Owner Name</label>
                <input
                  className="hud-input"
                  value={prefs.ownerName}
                  onChange={(e) => updatePref('ownerName', e.target.value)}
                  style={{ marginBottom: 10 }}
                />

                <label className="muted">Theme (7 JARVIS Presets)</label>
                <select
                  className="hud-select"
                  value={prefs.themeId}
                  onChange={(e) => updatePref('themeId', e.target.value as JarvisThemeId)}
                  style={{ marginBottom: 10 }}
                >
                  {THEME_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>

                <label className="muted">Voice Language (English, Hindi, Bengali)</label>
                <select
                  className="hud-select"
                  value={prefs.voiceLanguage}
                  onChange={(e) => updatePref('voiceLanguage', e.target.value as VoiceLanguage)}
                  style={{ marginBottom: 10 }}
                >
                  <option value="auto">Auto-Detect (EN / HI / BN)</option>
                  <option value="en-IN">English (en-IN)</option>
                  <option value="hi-IN">Hindi (hi-IN / हिंदी)</option>
                  <option value="bn-IN">Bengali (bn-IN / বাংলা)</option>
                </select>

                <label className="muted">Microphone Input</label>
                <select
                  className="hud-select"
                  value={selectedMicId}
                  onChange={(e) => setSelectedMicId(e.target.value)}
                  style={{ marginBottom: 10 }}
                >
                  <option value="">System Default Microphone</option>
                  {mics.map((m) => (
                    <option key={m.deviceId} value={m.deviceId}>{m.label}</option>
                  ))}
                </select>

                <label className="muted">Text-to-Speech Voice</label>
                <select
                  className="hud-select"
                  value={preferredVoiceURI}
                  onChange={(e) => setPreferredVoiceURI(e.target.value)}
                  style={{ marginBottom: 10 }}
                >
                  <option value="">Auto-Match Response Language</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>
                  ))}
                </select>

                <div className="between" style={{ marginBottom: 8 }}>
                  <label className="muted">Speaking Speed: {prefs.speechRate.toFixed(1)}x</label>
                  <span className="muted" style={{ fontSize: 11 }}>Test Voices:</span>
                </div>
                <div className="row" style={{ marginBottom: 10 }}>
                  <button
                    className="hud-btn"
                    onClick={() => speakText(buildTimeGreeting(prefs.ownerName, 'en-IN'), 'en-IN', true)}
                  >
                    <Volume2 size={14} /> English {hasVoiceForLanguage('en-IN') ? '✓' : '(Fallback)'}
                  </button>
                  <button
                    className="hud-btn"
                    onClick={() => speakText(buildTimeGreeting(prefs.ownerName, 'hi-IN'), 'hi-IN', true)}
                  >
                    <Volume2 size={14} /> Hindi (हिंदी) {hasVoiceForLanguage('hi-IN') ? '✓' : '(Missing)'}
                  </button>
                  <button
                    className="hud-btn"
                    onClick={() => speakText(buildTimeGreeting(prefs.ownerName, 'bn-IN'), 'bn-IN', true)}
                  >
                    <Volume2 size={14} /> Bengali (বাংলা) {hasVoiceForLanguage('bn-IN') ? '✓' : '(Missing)'}
                  </button>
                </div>
                {voiceWarning && (
                  <p style={{ color: palette.warning, fontSize: 12, marginTop: 0 }}>{voiceWarning}</p>
                )}
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.1}
                  value={prefs.speechRate}
                  onChange={(e) => updatePref('speechRate', Number(e.target.value))}
                  style={{ width: '100%', marginBottom: 10 }}
                />

                <label className="muted">Voice Volume: {Math.round(ttsVolume * 100)}%</label>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ttsVolume}
                  onChange={(e) => setTtsVolume(Number(e.target.value))}
                  style={{ width: '100%', marginBottom: 12 }}
                />

                <label className="between" style={{ marginBottom: 8 }}>
                  <span>Cloud Whisper STT (Groq/OpenAI — Best HI/BN)</span>
                  <input type="checkbox" checked={useCloudStt} onChange={(e) => setUseCloudStt(e.target.checked)} />
                </label>
                <label className="between" style={{ marginBottom: 8 }}>
                  <span>Automatic Spoken Responses</span>
                  <input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} />
                </label>
                <label className="between" style={{ marginBottom: 8 }}>
                  <span>Automatic Spoken Startup Greeting</span>
                  <input
                    type="checkbox"
                    checked={prefs.voiceGreetingEnabled}
                    onChange={(e) => updatePref('voiceGreetingEnabled', e.target.checked)}
                  />
                </label>
                <label className="between" style={{ marginBottom: 8 }}>
                  <span>Continuous Two-Way Conversation Mode</span>
                  <input
                    type="checkbox"
                    checked={prefs.continuousMode}
                    onChange={(e) => updatePref('continuousMode', e.target.checked)}
                  />
                </label>
                <label className="between" style={{ marginBottom: 8 }}>
                  <span>Reduced Animations</span>
                  <input
                    type="checkbox"
                    checked={prefs.reducedAnimations}
                    onChange={(e) => updatePref('reducedAnimations', e.target.checked)}
                  />
                </label>
                <label className="between">
                  <span>Startup Welcome Screen</span>
                  <input
                    type="checkbox"
                    checked={prefs.welcomeAnimationEnabled}
                    onChange={(e) => updatePref('welcomeAnimationEnabled', e.target.checked)}
                  />
                </label>
              </div>
            )}
          </div>
        )}
      </main>

      {/* BOTTOM ILLUMINATED NAVIGATION DOCK */}
      <nav className="bottom-dock" aria-label="Primary Navigation">
        <div className="dock-inner">
          {dockItems.map((item) => (
            <button
              key={item.id}
              className={`dock-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
