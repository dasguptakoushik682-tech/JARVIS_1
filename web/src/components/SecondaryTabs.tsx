import React, { useState } from 'react';
import {
  AppWindow,
  CloudRain,
  CloudSun,
  ExternalLink,
  FolderOpen,
  Globe,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Search,
  SkipForward,
  Sun,
  TrendingUp,
  VolumeX,
  Youtube,
} from 'lucide-react';
import type {
  AllowedRemoteTool,
  JarvisPreferences,
  JarvisThemePalette,
  MarketQuote,
  WeatherSnapshot,
} from '../shared/types';
import { MiniTrendChart } from './MiniTrendChart';

export function pickWeatherIcon(condition: string, size = 18) {
  const c = condition.toLowerCase();
  if (c.includes('rain') || c.includes('shower') || c.includes('storm')) return <CloudRain size={size} />;
  if (c.includes('clear')) return <Sun size={size} />;
  return <CloudSun size={size} />;
}

function safeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

interface CommonProps {
  palette: JarvisThemePalette;
  selectedDeviceId: string;
  onDispatchRemote: (tool: AllowedRemoteTool, target: string, numericValue?: number) => Promise<void>;
  onLogLocalAction: (rawCommand: string, toolName: string, status: string, resultMessage: string) => void;
}

export const AppsView: React.FC<CommonProps> = ({ palette, selectedDeviceId, onDispatchRemote }) => {
  const apps = [
    { id: 'chrome', label: 'Google Chrome', desc: 'Browser & web apps' },
    { id: 'youtube', label: 'YouTube', desc: 'Videos & streams' },
    { id: 'whatsapp', label: 'WhatsApp', desc: 'Messaging' },
    { id: 'spotify', label: 'Spotify', desc: 'Music playback' },
    { id: 'explorer', label: 'File Explorer', desc: 'Windows files' },
    { id: 'vscode', label: 'VS Code', desc: 'Code editor' },
    { id: 'notepad', label: 'Notepad', desc: 'Quick notes' },
  ];

  return (
    <div className="hud-panel">
      <div className="panel-header">
        <h2 className="panel-title"><AppWindow size={14} /> Applications & Windows Control</h2>
        <span className={`pill ${selectedDeviceId ? 'ok' : 'warn'}`}>
          {selectedDeviceId ? `Target: ${selectedDeviceId}` : 'No Windows PC Paired'}
        </span>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>
        Browser consoles cannot launch native PC apps directly. Select a paired Windows 11 device under Settings → Devices & Remote to dispatch validated launch requests.
      </p>
      <div className="cards-grid">
        {apps.map((app) => (
          <div key={app.id} className="glass">
            <div className="between" style={{ marginBottom: 8 }}>
              <strong style={{ color: palette.primary }}>{app.label}</strong>
              <span className="pill">APP</span>
            </div>
            <p className="muted" style={{ margin: '0 0 10px' }}>{app.desc}</p>
            <button className="hud-btn primary" style={{ width: '100%' }} onClick={() => void onDispatchRemote('open_app', app.id)}>
              Launch on PC
            </button>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="hud-btn" onClick={() => void onDispatchRemote('window_minimize', '')}>Minimize Active Window</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('window_maximize', '')}>Maximize Active Window</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('power_lock', 'windows')}>Lock PC</button>
      </div>
    </div>
  );
};

export const MediaView: React.FC<CommonProps> = ({ palette, selectedDeviceId, onDispatchRemote, onLogLocalAction }) => {
  const [ytQuery, setYtQuery] = useState('');

  const openYouTubeSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = ytQuery.trim();
    const url = q
      ? `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`
      : 'https://www.youtube.com';
    window.open(url, '_blank', 'noopener,noreferrer');
    onLogLocalAction(q ? `YouTube search: ${q}` : 'Open YouTube', 'youtube_search', 'ACTION EXECUTED', 'Opened YouTube in a new browser tab.');
  };

  return (
    <div className="hud-panel">
      <div className="panel-header">
        <h2 className="panel-title"><Music2 size={14} /> Media & YouTube Control</h2>
        <span className={`pill ${selectedDeviceId ? 'ok' : ''}`}>
          {selectedDeviceId ? `Remote Ready` : 'Browser Mode'}
        </span>
      </div>
      <form className="row" style={{ flexWrap: 'nowrap', marginBottom: 16 }} onSubmit={openYouTubeSearch}>
        <input
          className="hud-input"
          value={ytQuery}
          onChange={(e) => setYtQuery(e.target.value)}
          placeholder="Search YouTube (music, tutorials, news)…"
        />
        <button type="submit" className="hud-btn primary">
          <Youtube size={16} /> Open
        </button>
      </form>
      <h3 className="panel-title" style={{ marginBottom: 10, color: palette.secondary }}>Paired Windows Playback Controls</h3>
      <div className="row">
        <button className="hud-btn" onClick={() => void onDispatchRemote('media_control', 'play')}><Play size={15} /> Play</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('media_control', 'pause')}><Pause size={15} /> Pause</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('media_control', 'next')}><SkipForward size={15} /> Next Track</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('mute_volume', 'toggle')}><VolumeX size={15} /> Toggle Mute</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('youtube_control', 'fullscreen')}>YT Fullscreen</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('youtube_control', 'subtitles')}>YT Subtitles</button>
      </div>
    </div>
  );
};

export const WebView: React.FC<CommonProps> = ({ palette, onDispatchRemote, onLogLocalAction }) => {
  const [urlInput, setUrlInput] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [notice, setNotice] = useState('');

  const handleOpenUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const safe = safeExternalUrl(urlInput);
    if (!safe) {
      setNotice('Enter a valid http:// or https:// website URL.');
      return;
    }
    setNotice('');
    window.open(safe, '_blank', 'noopener,noreferrer');
    onLogLocalAction(`Open URL: ${safe}`, 'browser_open', 'ACTION EXECUTED', 'Opened in a new browser tab.');
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (!q) return;
    window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
    onLogLocalAction(`Search: ${q}`, 'browser_search', 'ACTION EXECUTED', 'Opened Google Search in a new tab.');
  };

  return (
    <div className="hud-panel">
      <div className="panel-header">
        <h2 className="panel-title"><Globe size={14} /> Web Command Console</h2>
      </div>
      <div className="cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <div className="glass">
          <strong style={{ color: palette.primary }}>Search the Web</strong>
          <form className="row" style={{ flexWrap: 'nowrap', marginTop: 10 }} onSubmit={handleSearch}>
            <input className="hud-input" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} placeholder="Search query…" />
            <button type="submit" className="hud-btn primary"><Search size={15} /></button>
          </form>
        </div>
        <div className="glass">
          <strong style={{ color: palette.primary }}>Open Website</strong>
          <form className="row" style={{ flexWrap: 'nowrap', marginTop: 10 }} onSubmit={handleOpenUrl}>
            <input className="hud-input" value={urlInput} onChange={(e) => setUrlInput(e.target.value)} placeholder="https://example.com" />
            <button type="submit" className="hud-btn primary"><ExternalLink size={15} /></button>
          </form>
          {notice && <p style={{ color: palette.danger, fontSize: 12, margin: '8px 0 0' }}>{notice}</p>}
        </div>
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="hud-btn" onClick={() => void onDispatchRemote('browser_tab', 'new')}>Remote: New Tab</button>
        <button className="hud-btn" onClick={() => void onDispatchRemote('open_app', 'chrome')}>Remote: Open Chrome</button>
      </div>
    </div>
  );
};

export const FilesView: React.FC<CommonProps> = ({ palette, selectedDeviceId, onDispatchRemote, onLogLocalAction }) => {
  const [selectedFiles, setSelectedFiles] = useState<Array<{ name: string; size: number; type: string }>>([]);
  const [remoteQuery, setRemoteQuery] = useState('');

  const onPickFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []).map((f) => ({
      name: f.name,
      size: f.size,
      type: f.type || 'unknown',
    }));
    setSelectedFiles(list);
    if (list.length > 0) {
      onLogLocalAction(`Inspect ${list.length} local file(s)`, 'file_preview', 'ready', 'Inspected locally in browser (never uploaded).');
    }
  };

  return (
    <div className="hud-panel">
      <div className="panel-header">
        <h2 className="panel-title"><FolderOpen size={14} /> File Access & Remote Search</h2>
        <span className={`pill ${selectedDeviceId ? 'ok' : 'warn'}`}>
          {selectedDeviceId ? 'Windows Search Ready' : 'Local Read-Only'}
        </span>
      </div>
      <div className="cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
        <div className="glass">
          <strong style={{ color: palette.primary }}>Inspect Local Files (Zero Upload)</strong>
          <p className="muted" style={{ margin: '6px 0 10px' }}>
            Files selected here stay purely in browser memory and are never uploaded to any server.
          </p>
          <input type="file" multiple className="hud-input" onChange={onPickFiles} />
          {selectedFiles.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {selectedFiles.map((f, idx) => (
                <div key={`${f.name}-${idx}`} className="cmd-log-item between">
                  <span style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                  <span className="muted mono">{(f.size / 1024).toFixed(1)} KB</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="glass">
          <strong style={{ color: palette.primary }}>Search Paired Windows PC</strong>
          <p className="muted" style={{ margin: '6px 0 10px' }}>
            Send a validated search query to your paired Windows 11 companion agent.
          </p>
          <form
            className="row"
            style={{ flexWrap: 'nowrap' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!remoteQuery.trim()) return;
              void onDispatchRemote('file_search', remoteQuery.trim());
            }}
          >
            <input className="hud-input" value={remoteQuery} onChange={(e) => setRemoteQuery(e.target.value)} placeholder="Filename or extension…" />
            <button type="submit" className="hud-btn primary"><Search size={15} /></button>
          </form>
        </div>
      </div>
    </div>
  );
};

interface MarketViewProps {
  palette: JarvisThemePalette;
  markets: MarketQuote[];
  marketUpdated: string;
  onRefresh: () => void;
}

export const MarketView: React.FC<MarketViewProps> = ({ palette, markets, marketUpdated, onRefresh }) => (
  <div className="hud-panel">
    <div className="panel-header">
      <h2 className="panel-title"><TrendingUp size={14} /> Market Dashboard</h2>
      <button className="hud-btn" onClick={onRefresh}>
        <RefreshCw size={15} /> Refresh
      </button>
    </div>
    <p className="muted" style={{ marginTop: 0 }}>
      Real delayed quotes via Vercel /api/markets & CoinGecko (never fabricated). Updated {marketUpdated || '—'}
    </p>
    <div className="cards-grid">
      {markets.map((q) => (
        <div key={q.symbol} className="glass">
          <div className="between">
            <strong>{q.name}</strong>
            <span className="pill">{q.group}</span>
          </div>
          <div className="between" style={{ margin: '8px 0' }}>
            <div className="mono" style={{ fontSize: 19, color: q.available ? palette.primary : palette.onSurfaceMuted }}>
              {q.available && q.price != null ? `${q.currency === 'INR' ? '₹' : '$'}${q.price.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : 'Unavailable'}
            </div>
            <MiniTrendChart
              changePercent={q.changePercent}
              positiveColor={palette.success}
              negativeColor={palette.danger}
              mutedColor={palette.onSurfaceMuted}
            />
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
);

interface WeatherViewProps {
  palette: JarvisThemePalette;
  prefs: JarvisPreferences;
  weather: WeatherSnapshot | null;
  weatherError: string;
  onRefresh: () => void;
}

export const WeatherView: React.FC<WeatherViewProps> = ({ palette, prefs, weather, weatherError, onRefresh }) => (
  <div className="hud-panel">
    <div className="panel-header">
      <h2 className="panel-title"><CloudSun size={14} /> Live Weather Forecast • {prefs.locationName}</h2>
      <button className="hud-btn" onClick={onRefresh}>
        <RefreshCw size={15} /> Refresh
      </button>
    </div>
    {weatherError && <p style={{ color: palette.danger }}>{weatherError}</p>}
    {weather ? (
      <>
        <div className="cards-grid" style={{ marginBottom: 16 }}>
          <div className="glass"><strong>Temperature</strong><div className="orbitron" style={{ fontSize: 28, color: palette.primary }}>{weather.temperatureC.toFixed(1)}°C</div></div>
          <div className="glass"><strong>Condition</strong><div className="row" style={{ marginTop: 6, fontSize: 18 }}>{pickWeatherIcon(weather.condition, 20)} {weather.condition}</div></div>
          <div className="glass"><strong>Humidity</strong><div className="mono" style={{ fontSize: 24 }}>{weather.humidityPercent}%</div></div>
          <div className="glass"><strong>Wind / Rain</strong><div className="mono" style={{ fontSize: 17 }}>{weather.windKmh} km/h • {weather.rainProbPercent}%</div></div>
        </div>
        <div className="cards-grid">
          {weather.daily.map((d) => (
            <div key={d.date} className="glass">
              <div className="between">
                <strong style={{ color: palette.secondary }}>{d.label}</strong>
                {pickWeatherIcon(d.condition, 16)}
              </div>
              <div style={{ margin: '4px 0' }}>{d.condition}</div>
              <div className="muted mono">{d.minC.toFixed(0)}°C – {d.maxC.toFixed(0)}°C • Rain {d.rainProbPercent}%</div>
            </div>
          ))}
        </div>
        <p className="muted" style={{ marginTop: 12 }}>Source: {weather.source} • Updated {weather.updatedAt}</p>
      </>
    ) : (
      <p className="muted">Loading real weather data from Open-Meteo…</p>
    )}
  </div>
);
