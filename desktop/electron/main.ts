import { app, BrowserWindow, Tray, Menu, ipcMain, safeStorage, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';

const AGENT_PORT = Number(process.env.JARVIS_AGENT_PORT || 8765);
const AGENT_HOST = '127.0.0.1';
const AGENT_URL = `http://${AGENT_HOST}:${AGENT_PORT}`;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let agentProcess: ChildProcess | null = null;
let agentRestartTimer: NodeJS.Timeout | null = null;
let agentRestartAttempts = 0;
let isQuitting = false;
let micMuted = false;
let speakerMuted = false;
let paused = false;

const secretsFile = () => path.join(app.getPath('userData'), 'jarvis-secrets.enc.json');

function loadSecrets(): Record<string, string> {
  try {
    if (!fs.existsSync(secretsFile())) return {};
    const raw = JSON.parse(fs.readFileSync(secretsFile(), 'utf8')) as Record<string, string>;
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (safeStorage.isEncryptionAvailable()) {
        result[k] = safeStorage.decryptString(Buffer.from(v, 'base64'));
      }
    }
    return result;
  } catch {
    return {};
  }
}

function saveSecret(slot: string, value: string): boolean {
  if (!safeStorage.isEncryptionAvailable()) return false;
  const current = fs.existsSync(secretsFile())
    ? (JSON.parse(fs.readFileSync(secretsFile(), 'utf8')) as Record<string, string>)
    : {};
  if (!value) {
    delete current[slot];
  } else {
    current[slot] = safeStorage.encryptString(value).toString('base64');
  }
  fs.writeFileSync(secretsFile(), JSON.stringify(current, null, 2), 'utf8');
  return true;
}

const agentToken: string = (() => {
  const existing = loadSecrets().windows_agent_token;
  if (existing && existing.length >= 24) return existing;
  const fresh = crypto.randomBytes(32).toString('base64url');
  saveSecret('windows_agent_token', fresh);
  return fresh;
})();

function startPythonAgent(): void {
  const devPath = path.resolve(__dirname, '../../windows-agent/server.py');
  const prodPath = path.join(process.resourcesPath, 'windows-agent', 'server.py');
  const scriptPath = app.isPackaged ? prodPath : devPath;
  if (!fs.existsSync(scriptPath)) return;

  agentProcess = spawn(process.platform === 'win32' ? 'python' : 'python3', [scriptPath], {
    env: {
      ...process.env,
      JARVIS_AGENT_HOST: AGENT_HOST,
      JARVIS_AGENT_PORT: String(AGENT_PORT),
      JARVIS_AGENT_TOKEN: agentToken,
      JARVIS_ALLOWED_ORIGINS: 'http://localhost:5174,http://127.0.0.1:5174,http://localhost:5173',
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  agentProcess.on('spawn', () => {
    agentRestartAttempts = 0;
  });

  agentProcess.on('exit', () => {
    agentProcess = null;
    if (!isQuitting && agentRestartAttempts < 5) {
      agentRestartAttempts += 1;
      const delayMs = Math.min(15000, 1500 * agentRestartAttempts);
      if (agentRestartTimer) clearTimeout(agentRestartTimer);
      agentRestartTimer = setTimeout(() => {
        agentRestartTimer = null;
        if (!isQuitting) startPythonAgent();
      }, delayMs);
    }
  });
}

function stopPythonAgent(): void {
  if (agentRestartTimer) {
    clearTimeout(agentRestartTimer);
    agentRestartTimer = null;
  }
  if (agentProcess) {
    agentProcess.kill();
    agentProcess = null;
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#030A18',
    title: 'JARVIS Command Center',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  // Background mode: closing hides to system tray instead of killing JARVIS.
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });
}

function createTray(): void {
  const iconDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVQ4T2NkoBAwUqifYdQAhtEwCkbBKAkMDAyM/6GYEUMcWY5BDaNBgGEYGwYgawQ2OcgG4NKNz3ZkDUgaw2kAbgOwGYBNL1j9SAaQ7AaU5xFjAAMDAwMAwR8P/eW9b+wAAAAASUVORK5CYII=';
  tray = new Tray(nativeImage.createFromDataURL(iconDataUrl));
  tray.setToolTip('JARVIS Windows 11 Assistant');
  refreshTrayMenu();
  tray.on('double-click', () => {
    mainWindow?.show();
    mainWindow?.focus();
  });
}

function refreshTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Show JARVIS', click: () => mainWindow?.show() },
    { type: 'separator' },
    {
      label: micMuted ? 'Unmute Microphone' : 'Mute Microphone',
      click: () => {
        micMuted = !micMuted;
        mainWindow?.webContents.send('jarvis:tray-state', { micMuted, speakerMuted, paused });
        refreshTrayMenu();
      },
    },
    {
      label: speakerMuted ? 'Unmute Speaker' : 'Mute Speaker',
      click: () => {
        speakerMuted = !speakerMuted;
        mainWindow?.webContents.send('jarvis:tray-state', { micMuted, speakerMuted, paused });
        refreshTrayMenu();
      },
    },
    {
      label: paused ? 'Resume Automation' : 'Pause Automation (Emergency Stop)',
      click: () => {
        paused = !paused;
        void sendAgentRequest('/safety', 'POST', { paused });
        mainWindow?.webContents.send('jarvis:tray-state', { micMuted, speakerMuted, paused });
        refreshTrayMenu();
      },
    },
    {
      label: 'Launch on Windows Sign-In',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked });
      },
    },
    { type: 'separator' },
    {
      label: 'Exit JARVIS Completely',
      click: () => {
        isQuitting = true;
        stopPythonAgent();
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

async function sendAgentRequest(route: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown> {
  const res = await fetch(`${AGENT_URL}${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${agentToken}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

ipcMain.handle('jarvis:agent-health', async () => {
  try {
    const res = await fetch(`${AGENT_URL}/health`);
    return await res.json();
  } catch {
    return { ok: false, error: 'Local Python automation agent is offline.' };
  }
});

ipcMain.handle('jarvis:agent-telemetry', async () => {
  try {
    return await sendAgentRequest('/telemetry', 'GET');
  } catch (err) {
    return { status: 'OFFLINE', message: String(err) };
  }
});

ipcMain.handle(
  'jarvis:agent-execute',
  async (
    _event,
    payload: { toolName: string; target?: string; numericValue?: number; params?: Record<string, unknown>; confirmed?: boolean }
  ) => {
    try {
      return await sendAgentRequest('/execute', 'POST', payload);
    } catch (err) {
      return { status: 'FAILED', message: `Agent connection failed: ${String(err)}` };
    }
  }
);

ipcMain.handle(
  'jarvis:agent-safety',
  async (_event, payload: { paused?: boolean; allowScreenCapture?: boolean }) => {
    if (typeof payload.paused === 'boolean') {
      paused = payload.paused;
      refreshTrayMenu();
    }
    try {
      return await sendAgentRequest('/safety', 'POST', payload);
    } catch (err) {
      return { status: 'FAILED', message: String(err) };
    }
  }
);

ipcMain.handle('jarvis:secret-set', (_event, slot: string, value: string) => {
  if (!['gemini_key', 'groq_key', 'openai_key', 'claude_key', 'custom_key'].includes(slot)) {
    throw new Error('Disallowed secret slot.');
  }
  return saveSecret(slot, value);
});

ipcMain.handle('jarvis:secret-status', () => {
  const all = loadSecrets();
  return {
    gemini: Boolean(all.gemini_key),
    groq: Boolean(all.groq_key),
    openai: Boolean(all.openai_key),
    claude: Boolean(all.claude_key),
    custom: Boolean(all.custom_key),
    dpapiAvailable: safeStorage.isEncryptionAvailable(),
  };
});

ipcMain.handle('jarvis:autostart-get', () => app.getLoginItemSettings().openAtLogin);
ipcMain.handle('jarvis:autostart-set', (_event, enabled: boolean) => {
  app.setLoginItemSettings({ openAtLogin: enabled });
  refreshTrayMenu();
  return app.getLoginItemSettings().openAtLogin;
});

ipcMain.handle('jarvis:quit', () => {
  isQuitting = true;
  stopPythonAgent();
  app.quit();
});

app.whenReady().then(() => {
  startPythonAgent();
  createWindow();
  createTray();
});

app.on('before-quit', () => {
  isQuitting = true;
  stopPythonAgent();
});

app.on('window-all-closed', () => {
  if (isQuitting) app.quit();
});
