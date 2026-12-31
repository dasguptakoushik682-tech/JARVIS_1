import type { VoiceLanguage } from '../shared/types';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechCtor = new () => SpeechRecognitionInstance;

export function isSpeechRecognitionSupported(): boolean {
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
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
    onError('Speech recognition is not supported in this browser. Try Chrome or Edge.');
    return null;
  }
  const recognition = new Ctor();
  recognition.lang = language === 'auto' ? 'en-IN' : language;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.onresult = (event) => {
    const idx = event.results.length - 1;
    if (idx >= 0) {
      const entry = event.results[idx];
      onResult(entry[0].transcript, entry.isFinal);
    }
  };
  recognition.onerror = (event) => onError(`Voice error: ${event.error}`);
  recognition.onend = () => onEnd();
  recognition.start();
  return () => recognition.stop();
}

export function speakBrowserText(text: string, language: VoiceLanguage, rate = 1.0, muted = false): void {
  if (muted || typeof window.speechSynthesis === 'undefined') return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text.slice(0, 800));
  utter.lang = language === 'auto' ? 'en-IN' : language;
  utter.rate = Math.max(0.6, Math.min(1.6, rate));
  window.speechSynthesis.speak(utter);
}

export function stopBrowserSpeech(): void {
  if (typeof window.speechSynthesis !== 'undefined') {
    window.speechSynthesis.cancel();
  }
}
