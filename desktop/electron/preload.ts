import { contextBridge, ipcRenderer } from 'electron';

export interface JarvisDesktopBridge {
  agentHealth: () => Promise<Record<string, unknown>>;
  agentTelemetry: () => Promise<Record<string, unknown>>;
  agentExecute: (payload: {
    toolName: string;
    target?: string;
    numericValue?: number;
    params?: Record<string, unknown>;
    confirmed?: boolean;
  }) => Promise<Record<string, unknown>>;
  agentSafety: (payload: { paused?: boolean; allowScreenCapture?: boolean }) => Promise<Record<string, unknown>>;
  setSecret: (slot: 'gemini_key' | 'groq_key' | 'openai_key' | 'claude_key' | 'custom_key', value: string) => Promise<boolean>;
  getSecretStatus: () => Promise<{ gemini: boolean; groq: boolean; openai: boolean; claude: boolean; custom: boolean; dpapiAvailable: boolean }>;
  getAutoStart: () => Promise<boolean>;
  setAutoStart: (enabled: boolean) => Promise<boolean>;
  quit: () => Promise<void>;
  onTrayState: (callback: (state: { micMuted: boolean; speakerMuted: boolean; paused: boolean }) => void) => void;
}

const bridge: JarvisDesktopBridge = {
  agentHealth: () => ipcRenderer.invoke('jarvis:agent-health'),
  agentTelemetry: () => ipcRenderer.invoke('jarvis:agent-telemetry'),
  agentExecute: (payload) => ipcRenderer.invoke('jarvis:agent-execute', payload),
  agentSafety: (payload) => ipcRenderer.invoke('jarvis:agent-safety', payload),
  setSecret: (slot, value) => ipcRenderer.invoke('jarvis:secret-set', slot, value),
  getSecretStatus: () => ipcRenderer.invoke('jarvis:secret-status'),
  getAutoStart: () => ipcRenderer.invoke('jarvis:autostart-get'),
  setAutoStart: (enabled) => ipcRenderer.invoke('jarvis:autostart-set', enabled),
  quit: () => ipcRenderer.invoke('jarvis:quit'),
  onTrayState: (callback) => {
    ipcRenderer.on('jarvis:tray-state', (_event, data) => callback(data));
  },
};

contextBridge.exposeInMainWorld('jarvisDesktop', bridge);
