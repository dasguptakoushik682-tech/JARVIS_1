import type { AllowedRemoteTool, VoiceLanguage } from './types';

export interface ParsedCommandIntent {
  toolName: AllowedRemoteTool | 'daily_briefing' | 'switch_language' | 'greeting';
  target: string;
  numericValue?: number;
  languageHint?: VoiceLanguage;
  replyHint?: string;
}

/**
 * Detects script/language from text for automatic multilingual responses and TTS.
 */
export function detectTextLanguage(text: string): 'en-IN' | 'hi-IN' | 'bn-IN' {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';

  const lower = text.toLowerCase();
  const bnHints = ['ami', 'tumi', 'amar', 'kemon', 'khulo', 'kholo', 'ta kholo', 'bangla', 'bengali', 'korte', 'hobe', 'bolo', 'shuno', 'komao', 'barao'];
  const hiHints = ['mujhe', 'mujhse', 'kaise', 'kya', 'kholo', 'chalao', 'awaz', 'badhao', 'kam karo', 'hindi', 'mein', 'batao', 'sunao', 'band karo'];

  if (bnHints.some((w) => new RegExp(`\\b${w}\\b`).test(lower))) return 'bn-IN';
  if (hiHints.some((w) => new RegExp(`\\b${w}\\b`).test(lower))) return 'hi-IN';
  return 'en-IN';
}

const APP_ALIASES: Record<string, string> = {
  chrome: 'chrome',
  'google chrome': 'chrome',
  ক্রোম: 'chrome',
  क्रोम: 'chrome',
  edge: 'edge',
  youtube: 'youtube',
  'ইউটিউব': 'youtube',
  'यूट्यूब': 'youtube',
  whatsapp: 'whatsapp',
  'হোয়াটসঅ্যাপ': 'whatsapp',
  'व्हाट्सएप': 'whatsapp',
  spotify: 'spotify',
  notepad: 'notepad',
  'নোটপ্যাড': 'notepad',
  'नोटपैड': 'notepad',
  calculator: 'calculator',
  calc: 'calculator',
  vscode: 'vscode',
  'vs code': 'vscode',
  'visual studio code': 'vscode',
  explorer: 'explorer',
  'file explorer': 'explorer',
  files: 'explorer',
  settings: 'settings',
};

function normalizeAppName(raw: string): string {
  const clean = raw
    .toLowerCase()
    .replace(/\b(the|app|application|ta|ti|ko|কে|টা|টি|কো)\b/gi, '')
    .replace(/[.,!?।]+$/g, '')
    .trim();
  return APP_ALIASES[clean] || clean;
}

/**
 * Multilingual intent parser (English, Hindi Roman/Devanagari, Bengali Roman/Bangla).
 * Used for instant structured routing without arbitrary shell execution.
 */
export function parseMultilingualIntent(
  rawInput: string,
  mediaContextActive = false
): ParsedCommandIntent | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  const cleaned = raw
    .replace(/^(hey\s+|ok\s+|hi\s+|hello\s+)?jarvis[,:\s]*/i, '')
    .replace(/[.,!?।]+$/g, '')
    .trim();
  const lower = cleaned.toLowerCase();
  if (!lower) return null;

  // Explicit language switching requests
  if (/(talk|speak|respond|reply|introduce).*(bengali|bangla)|বাংলায়\s*(বলো|কথা)/.test(lower)) {
    return { toolName: 'switch_language', target: 'bn-IN', languageHint: 'bn-IN' };
  }
  if (/(talk|speak|respond|reply|introduce).*(hindi)|hindi\s+mein\s+baat|हिंदी\s*में\s*(बोलो|बात)/.test(lower)) {
    return { toolName: 'switch_language', target: 'hi-IN', languageHint: 'hi-IN' };
  }
  if (/(talk|speak|respond|reply).*(english)|english\s+mein\s+baat/.test(lower)) {
    return { toolName: 'switch_language', target: 'en-IN', languageHint: 'en-IN' };
  }

  // Daily briefing
  if (/(daily\s+briefing|today'?s\s+briefing|brief\s+me|ব্রিফিং|ब्रिफिंग)/.test(lower)) {
    return { toolName: 'daily_briefing', target: 'today' };
  }

  // Power controls (sensitive restart/shutdown always require explicit target confirmation)
  if (/\b(shut\s*down|shutdown|power\s*off)\b/.test(lower)) {
    return { toolName: 'power_shutdown', target: 'windows' };
  }
  if (/\b(restart|reboot)\b/.test(lower)) {
    return { toolName: 'power_restart', target: 'windows' };
  }
  if (/\block\s*(pc|laptop|computer|windows|screen)?\b/.test(lower)) {
    return { toolName: 'power_lock', target: 'windows' };
  }
  if (/\bsleep\s*(pc|laptop|computer|windows)?\b/.test(lower)) {
    return { toolName: 'power_sleep', target: 'windows' };
  }

  // Volume controls (EN / HI / BN)
  if (/(volume|sound|awaz|आवाज़|आवाज|वॉल्यूम|ভলিউম|আওয়াজ)/.test(lower)) {
    if (/(unmute|আনমিউট|अनम्यूट)/.test(lower)) return { toolName: 'mute_volume', target: 'off' };
    if (/(mute|মিউট|म्यूट)/.test(lower)) return { toolName: 'mute_volume', target: 'on' };
    const numMatch = lower.match(/(\d{1,3})/);
    if (numMatch) {
      const pct = Math.max(0, Math.min(100, Number(numMatch[1])));
      return { toolName: 'set_volume', target: 'master', numericValue: pct };
    }
    if (/(up|increase|higher|badhao|barao|বাড়াও|बढ़ाओ)/.test(lower)) {
      return { toolName: 'adjust_volume', target: 'master', numericValue: 15 };
    }
    if (/(down|decrease|lower|kam|komao|কমাও|कम)/.test(lower)) {
      return { toolName: 'adjust_volume', target: 'master', numericValue: -15 };
    }
  }
  if (lower === 'mute' || lower === 'mute audio') return { toolName: 'mute_volume', target: 'on' };
  if (lower === 'unmute' || lower === 'unmute audio') return { toolName: 'mute_volume', target: 'off' };

  // Brightness controls
  if (/(brightness|ব্রাইটনেস|ब्राइटनेस|screen\s+light)/.test(lower)) {
    const numMatch = lower.match(/(\d{1,3})/);
    if (numMatch) {
      const pct = Math.max(5, Math.min(100, Number(numMatch[1])));
      return { toolName: 'set_brightness', target: 'display', numericValue: pct };
    }
  }

  // YouTube & Media Context Commands
  const ytSearchEn = cleaned.match(/^(?:search|play|find)\s+(?:on\s+youtube\s+)?(.+?)(?:\s+on\s+youtube|\s+in\s+youtube)?$/i);
  if (ytSearchEn && (/youtube|ইউটিউব|यूट्यूब/i.test(lower) || /^play\s+/i.test(cleaned))) {
    const q = ytSearchEn[1].replace(/^(?:the\s+)?(?:first\s+video\s*)$/i, '').replace(/youtube/gi, '').trim();
    if (/first\s+video|prothom\s+video|pehla\s+video/i.test(lower)) {
      return { toolName: 'youtube_control', target: 'play_first' };
    }
    if (q) {
      return { toolName: 'youtube_control', target: `search:${q}` };
    }
  }
  if (/youtube\s+(?:pe|par|e|search|chalao)/i.test(lower)) {
    const q = cleaned.replace(/.*youtube\s+(?:pe|par|e|search|chalao)\s*/i, '').replace(/\s*(chalao|play|search)$/i, '').trim();
    if (q) return { toolName: 'youtube_control', target: `search:${q}` };
  }
  if (/exit\s+full\s*screen|leave\s+full\s*screen/.test(lower)) {
    return { toolName: 'youtube_control', target: 'exit_fullscreen' };
  }
  if (/(make\s+)?full\s*screen/.test(lower)) {
    return { toolName: 'youtube_control', target: 'fullscreen' };
  }
  if (/^(rewind|skip\s+back|go\s+back)/.test(lower)) {
    return { toolName: 'youtube_control', target: 'rewind' };
  }
  if (/^(skip|forward|skip\s+forward)/.test(lower)) {
    return { toolName: mediaContextActive ? 'youtube_control' : 'media_control', target: 'skip' };
  }
  if (/^(pause|pause\s+video|pause\s+music)$/.test(lower)) {
    return { toolName: mediaContextActive ? 'youtube_control' : 'media_control', target: 'pause' };
  }
  if (/^(resume|continue\s+playing|play\s+again)$/.test(lower)) {
    return { toolName: mediaContextActive ? 'youtube_control' : 'media_control', target: 'resume' };
  }
  if (/^(next|next\s+song|next\s+track)$/.test(lower)) {
    return { toolName: 'media_control', target: 'next' };
  }

  // English / Hindi / Bengali App Open
  // Examples: "open Chrome", "Chrome kholo", "Chrome ta kholo", "ক্রোম খোলো", "क्रोम खोलो"
  const openEn = cleaned.match(/^(?:open|launch|start)\s+(.+)$/i);
  if (openEn) {
    const rawTarget = openEn[1].trim();
    if (/^https?:\/\//i.test(rawTarget) || /\.(com|in|org|net|io)$/i.test(rawTarget)) {
      const safe = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;
      return { toolName: 'browser_open', target: safe };
    }
    const norm = normalizeAppName(rawTarget);
    if (norm === 'youtube') return { toolName: 'youtube_control', target: 'open' };
    return { toolName: 'open_app', target: norm };
  }

  const openHiBn = cleaned.match(/^(.+?)\s+(?:ta\s+|ti\s+|ko\s+|টা\s+|টি\s+|को\s+)?(?:kholo|khol|khul|chalao|খোলো|খুলো|খুল|खोलो|चलाओ)$/i);
  if (openHiBn) {
    const norm = normalizeAppName(openHiBn[1]);
    if (norm === 'youtube') return { toolName: 'youtube_control', target: 'open' };
    return { toolName: 'open_app', target: norm };
  }

  // Close app
  const closeMatch = cleaned.match(/^(?:close|quit|exit)\s+(.+)$/i);
  if (closeMatch) {
    return { toolName: 'close_app', target: normalizeAppName(closeMatch[1]) };
  }

  // File search
  const fileSearchMatch = cleaned.match(/^(?:find|search)\s+(?:file|files|document)\s+(.+)$/i);
  if (fileSearchMatch) {
    return { toolName: 'file_search', target: fileSearchMatch[1].trim() };
  }

  // Web search
  const webSearch = cleaned.match(/^(?:search|google)\s+(?:for\s+)?(.+)$/i);
  if (webSearch) {
    return { toolName: 'browser_search', target: webSearch[1].trim() };
  }

  // Window actions
  if (/^minimize(\s+window)?$/.test(lower)) return { toolName: 'window_minimize', target: '' };
  if (/^maximize(\s+window)?$/.test(lower)) return { toolName: 'window_maximize', target: '' };

  return null;
}

export function buildTimeGreeting(owner: string, lang: 'en-IN' | 'hi-IN' | 'bn-IN', date = new Date()): string {
  const h = date.getHours();
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  if (lang === 'bn-IN') {
    const sal =
      h >= 5 && h < 12
        ? 'সুপ্রভাত'
        : h >= 12 && h < 17
          ? 'শুভ অপরাহ্ণ'
          : h >= 17 && h < 21
            ? 'শুভ সন্ধ্যা'
            : 'শুভ রাত্রি';
    return `${sal}, ${owner}! স্বাগতম। এখন সময় ${timeStr}। আপনার সিস্টেম প্রস্তুত।`;
  }

  if (lang === 'hi-IN') {
    const sal =
      h >= 5 && h < 12
        ? 'सुप्रभात'
        : h >= 12 && h < 17
          ? 'नमस्ते, शुभ दोपहर'
          : h >= 17 && h < 21
            ? 'शुभ संध्या'
            : 'शुभ रात्रि';
    return `${sal}, ${owner}! आपका स्वागत है। अभी समय ${timeStr} है। आपका सिस्टम तैयार है।`;
  }

  const sal =
    h >= 5 && h < 12
      ? 'Good morning'
      : h >= 12 && h < 17
        ? 'Good afternoon'
        : h >= 17 && h < 21
          ? 'Good evening'
          : 'Good night';
  return `${sal}, ${owner}! Welcome back. It's ${timeStr}. Your system is ready.`;
}
