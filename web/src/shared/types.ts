export type JarvisThemeId =
  | 'stark_blue'
  | 'iron_red'
  | 'matrix_green'
  | 'cyberpunk_purple'
  | 'minimal_white'
  | 'dark_black'
  | 'custom';

export type VoiceLanguage = 'auto' | 'en-IN' | 'hi-IN' | 'bn-IN';

export type AiProviderId = 'gemini' | 'openai' | 'claude' | 'custom';

export type DevicePlatform = 'android' | 'windows' | 'web';

export type DeviceStatus = 'online' | 'offline' | 'busy' | 'paused';

export type CommandStatus =
  | 'pending'
  | 'awaiting_confirmation'
  | 'approved'
  | 'executing'
  | 'executed'
  | 'failed'
  | 'rejected';

export type CoreState =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'executing'
  | 'success'
  | 'offline'
  | 'muted'
  | 'error';

export const ALLOWED_REMOTE_TOOLS = [
  'open_app',
  'close_app',
  'window_minimize',
  'window_maximize',
  'window_restore',
  'window_switch',
  'set_volume',
  'adjust_volume',
  'mute_volume',
  'set_brightness',
  'media_control',
  'youtube_control',
  'browser_open',
  'browser_search',
  'browser_tab',
  'file_search',
  'file_open',
  'file_copy',
  'file_move',
  'file_rename',
  'file_organize',
  'file_preview',
  'file_delete',
  'screen_analyze',
  'screen_ocr',
  'system_status',
  'run_routine',
  'power_lock',
  'power_sleep',
  'power_restart',
  'power_shutdown',
] as const;

export type AllowedRemoteTool = (typeof ALLOWED_REMOTE_TOOLS)[number];

export const SENSITIVE_TOOLS: ReadonlySet<AllowedRemoteTool> = new Set([
  'power_restart',
  'power_shutdown',
  'file_delete',
]);

export const DEVICE_CAPABILITIES = [
  'apps',
  'windows',
  'volume',
  'brightness',
  'media',
  'youtube',
  'browser',
  'files',
  'screen',
  'power',
  'voice',
  'routines',
] as const;

export type DeviceCapability = (typeof DEVICE_CAPABILITIES)[number];

export interface JarvisThemePalette {
  id: JarvisThemeId;
  displayName: string;
  isDark: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  primary: string;
  secondary: string;
  accent: string;
  onBackground: string;
  onSurfaceMuted: string;
  borderGlow: string;
  success: string;
  warning: string;
  danger: string;
}

export interface JarvisPreferences {
  ownerName: string;
  assistantName: string;
  themeId: JarvisThemeId;
  customPrimaryHex: string;
  customSecondaryHex: string;
  customAccentHex: string;
  customBgHex: string;
  voiceLanguage: VoiceLanguage;
  speechRate: number;
  wakeWordEnabled: boolean;
  continuousMode: boolean;
  welcomeAnimationEnabled: boolean;
  voiceGreetingEnabled: boolean;
  dailyBriefingEnabled: boolean;
  reducedAnimations: boolean;
  memoryEnabled: boolean;
  locationName: string;
  locationLat: number;
  locationLon: number;
  defaultAiProvider: AiProviderId;
  fallbackAiProvider: AiProviderId | null;
}

export interface AiProviderInfo {
  id: AiProviderId;
  displayName: string;
  defaultModel: string;
  models: string[];
  defaultEndpoint: string;
  requiresKey: boolean;
  description: string;
}

export const AI_PROVIDERS: AiProviderInfo[] = [
  {
    id: 'gemini',
    displayName: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta',
    requiresKey: true,
    description: 'Default cloud AI provider. Configured via server/native secure storage.',
  },
  {
    id: 'openai',
    displayName: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    defaultEndpoint: 'https://api.openai.com/v1',
    requiresKey: true,
    description: 'Optional OpenAI cloud provider.',
  },
  {
    id: 'claude',
    displayName: 'Anthropic Claude',
    defaultModel: 'claude-3-5-sonnet-latest',
    models: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest'],
    defaultEndpoint: 'https://api.anthropic.com/v1',
    requiresKey: true,
    description: 'Optional Anthropic Claude provider.',
  },
  {
    id: 'custom',
    displayName: 'Custom HTTPS API',
    defaultModel: 'custom-model',
    models: ['custom-model'],
    defaultEndpoint: '',
    requiresKey: false,
    description: 'OpenAI-compatible HTTPS endpoint (no local insecure HTTP or Ollama required).',
  },
];

export interface DeviceRecord {
  id: string;
  userId: string;
  deviceId: string;
  name: string;
  platform: DevicePlatform;
  status: DeviceStatus;
  capabilities: DeviceCapability[];
  paired: boolean;
  lastSeenAt?: number;
  createdAt?: number;
}

export interface RemoteCommandRequest {
  id: string;
  userId: string;
  sourceDeviceId: string;
  targetDeviceId: string;
  toolName: AllowedRemoteTool;
  target: string;
  numericValue?: number;
  paramsJson: string;
  status: CommandStatus;
  requiresConfirmation: boolean;
  confirmedByTarget: boolean;
  resultMessage: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface MemoryItem {
  id: string;
  userId: string;
  category: string;
  memoryKey: string;
  memoryValue: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface RoutineItem {
  id: string;
  userId: string;
  name: string;
  voiceTrigger: string;
  description: string;
  targetVolumePercent?: number;
  targetBrightnessPercent?: number;
  launchUrl: string;
  launchPackage: string;
  enabled: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export interface ChatMessageItem {
  id: string;
  userId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  providerLabel: string;
  statusTag: string;
  createdAt?: number;
}

export interface CommandLogItem {
  id: string;
  userId: string;
  rawCommand: string;
  toolName: string;
  status: string;
  resultMessage: string;
  createdAt?: number;
}

export interface WeatherSnapshot {
  locationName: string;
  temperatureC: number;
  humidityPercent: number;
  windKmh: number;
  rainProbPercent: number;
  condition: string;
  updatedAt: string;
  source: string;
  daily: Array<{
    date: string;
    label: string;
    minC: number;
    maxC: number;
    rainProbPercent: number;
    condition: string;
  }>;
}

export interface MarketQuote {
  symbol: string;
  name: string;
  group: 'India' | 'US' | 'Crypto' | 'Commodities';
  price: number | null;
  changePercent: number | null;
  currency: string;
  available: boolean;
  source: string;
  delayedLabel: string;
  updatedAt: string;
}

export const DEFAULT_PREFERENCES: JarvisPreferences = {
  ownerName: 'Koushik',
  assistantName: 'JARVIS',
  themeId: 'stark_blue',
  customPrimaryHex: '#00D4FF',
  customSecondaryHex: '#38F6FF',
  customAccentHex: '#7C3AED',
  customBgHex: '#030A18',
  voiceLanguage: 'auto',
  speechRate: 1.0,
  wakeWordEnabled: false,
  continuousMode: false,
  welcomeAnimationEnabled: true,
  voiceGreetingEnabled: false,
  dailyBriefingEnabled: true,
  reducedAnimations: false,
  memoryEnabled: true,
  locationName: 'Siliguri, West Bengal, India',
  locationLat: 26.7271,
  locationLon: 88.3953,
  defaultAiProvider: 'gemini',
  fallbackAiProvider: null,
};
