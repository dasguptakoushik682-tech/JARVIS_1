import type { VoiceLanguage } from '../shared/types';
import { getCurrentIdToken } from './firebase';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

export interface VoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
}

export interface MicDevice {
  deviceId: string;
  label: string;
}

export function isSpeechRecognitionSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function isMediaRecorderSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';
}

export async function listMicrophones(): Promise<MicDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs
      .filter((d) => d.kind === 'audioinput')
      .map((d, idx) => ({
        deviceId: d.deviceId,
        label: d.label || `Microphone ${idx + 1}`,
      }));
  } catch {
    return [];
  }
}

export function listSpeechVoices(): VoiceOption[] {
  if (typeof window.speechSynthesis === 'undefined') return [];
  return window.speechSynthesis.getVoices().map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
  }));
}

export function hasVoiceForLanguage(langCode: string): boolean {
  if (typeof window.speechSynthesis === 'undefined') return false;
  const prefix = langCode.split('-')[0].toLowerCase();
  return window.speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(prefix));
}

export function startBrowserListening(
  language: VoiceLanguage,
  onResult: (text: string, isFinal: boolean) => void,
  onError: (msg: string) => void,
  onEnd: () => void
): (() => void) | null {
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    onError('Browser speech recognition is unavailable here. Use Groq/OpenAI cloud voice mode or Chrome/Edge.');
    return null;
  }
  const recognition = new Ctor();
  recognition.lang = language === 'auto' ? 'en-IN' : language;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 2;
  recognition.onresult = (event) => {
    const idx = event.results.length - 1;
    if (idx >= 0) {
      const entry = event.results[idx];
      onResult(entry[0].transcript, entry.isFinal);
    }
  };
  recognition.onerror = (event) => {
    if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
      onError('Microphone permission denied. Allow microphone access in browser settings.');
    } else if (event.error === 'no-speech') {
      onError('No speech detected. Try speaking closer to the microphone.');
    } else if (event.error === 'network') {
      onError('Network unavailable for browser speech recognition.');
    } else {
      onError(`Voice recognition error: ${event.error}`);
    }
  };
  recognition.onend = () => onEnd();
  try {
    recognition.start();
    return () => {
      try {
        recognition.stop();
      } catch {
        // already stopped
      }
    };
  } catch {
    onError('Could not start microphone listener.');
    return null;
  }
}

/**
 * Records a short audio clip from the selected microphone and sends it to /api/ai/transcribe
 * (Groq Whisper / OpenAI Whisper) for reliable English, Hindi, and Bengali transcription.
 */
export async function startCloudWhisperRecording(options: {
  language: VoiceLanguage;
  deviceId?: string;
  onStop?: () => void;
}): Promise<{ stopAndTranscribe: () => Promise<{ ok: boolean; text: string; language?: string; error?: string }> } | { error: string }> {
  if (!isMediaRecorderSupported()) {
    return { error: 'Microphone recording is not supported in this browser.' };
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: options.deviceId ? { deviceId: { exact: options.deviceId } } : true,
    });
  } catch {
    return { error: 'Microphone permission denied or no microphone found.' };
  }

  const preferredMime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'].find((m) =>
    MediaRecorder.isTypeSupported(m)
  );
  const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  recorder.start();

  const stopAndTranscribe = async (): Promise<{ ok: boolean; text: string; language?: string; error?: string }> => {
    return new Promise((resolve) => {
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        options.onStop?.();
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          resolve({ ok: false, text: '', error: 'Recording was too short. Hold and speak clearly.' });
          return;
        }
        try {
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let binary = '';
          for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          }
          const audioBase64 = btoa(binary);
          const idToken = await getCurrentIdToken();
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (idToken) headers.Authorization = `Bearer ${idToken}`;
          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
              language: options.language,
            }),
          });
          const data = (await res.json()) as { ok?: boolean; text?: string; language?: string; error?: string };
          if (!res.ok || !data.ok) {
            resolve({ ok: false, text: '', error: data.error || `Transcription failed (HTTP ${res.status}).` });
            return;
          }
          resolve({ ok: true, text: data.text || '', language: data.language });
        } catch {
          resolve({ ok: false, text: '', error: 'Could not reach /api/ai/transcribe in this environment.' });
        }
      };
      try {
        recorder.stop();
      } catch {
        stream.getTracks().forEach((t) => t.stop());
        resolve({ ok: false, text: '', error: 'Recorder already stopped.' });
      }
    });
  };

  return { stopAndTranscribe };
}

export interface SpeakResult {
  started: boolean;
  warning?: string;
}

export function speakBrowserText(
  text: string,
  targetLangBcp47: string,
  options: {
    rate?: number;
    volume?: number;
    muted?: boolean;
    preferredVoiceURI?: string;
    onStart?: () => void;
    onEnd?: () => void;
  } = {}
): SpeakResult {
  if (options.muted) {
    return { started: false };
  }
  if (typeof window.speechSynthesis === 'undefined') {
    return { started: false, warning: 'Text-to-speech is not supported in this browser.' };
  }
  window.speechSynthesis.cancel();

  const clean = text
    .replace(/[*#`_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
  if (!clean) return { started: false };

  const voices = window.speechSynthesis.getVoices();
  const langPrefix = targetLangBcp47.split('-')[0].toLowerCase();
  const preferred = options.preferredVoiceURI
    ? voices.find((v) => v.voiceURI === options.preferredVoiceURI)
    : undefined;
  const matchingLang =
    preferred && preferred.lang.toLowerCase().startsWith(langPrefix)
      ? preferred
      : voices.find((v) => v.lang.toLowerCase() === targetLangBcp47.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langPrefix));

  // HONEST reporting: never silently fake Hindi/Bengali with an English voice!
  if (!matchingLang && (langPrefix === 'bn' || langPrefix === 'hi')) {
    const label = langPrefix === 'bn' ? 'Bengali (bn-IN)' : 'Hindi (hi-IN)';
    return {
      started: false,
      warning: `No ${label} TTS voice is installed on this browser/OS. Install a ${label} system voice or use Edge/Chrome with Indian language voices.`,
    };
  }

  const utter = new SpeechSynthesisUtterance(clean);
  if (matchingLang) {
    utter.voice = matchingLang;
    utter.lang = matchingLang.lang;
  } else {
    utter.lang = targetLangBcp47;
  }
  utter.rate = Math.max(0.6, Math.min(1.6, options.rate ?? 1.0));
  utter.volume = Math.max(0, Math.min(1, options.volume ?? 1.0));
  utter.onstart = () => options.onStart?.();
  utter.onend = () => options.onEnd?.();
  utter.onerror = () => options.onEnd?.();
  window.speechSynthesis.speak(utter);
  return { started: true };
}

export function stopBrowserSpeech(): void {
  if (typeof window.speechSynthesis !== 'undefined') {
    window.speechSynthesis.cancel();
  }
}
