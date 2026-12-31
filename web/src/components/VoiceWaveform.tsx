import React, { useEffect, useState } from 'react';

interface Props {
  active: boolean;
  muted: boolean;
  speaking: boolean;
  primary: string;
  secondary: string;
  onLevelChange?: (level: number) => void;
}

const BAR_COUNT = 22;

/**
 * Real Web Audio API waveform visualizer.
 * Captures live microphone frequency magnitudes ONLY while `active && !muted`.
 * Never fakes microphone input when idle or muted.
 */
export const VoiceWaveform: React.FC<Props> = ({
  active,
  muted,
  speaking,
  primary,
  secondary,
  onLevelChange,
}) => {
  const [bars, setBars] = useState<number[]>(() => Array(BAR_COUNT).fill(0.08));

  useEffect(() => {
    if (!active || muted) {
      setBars(Array(BAR_COUNT).fill(0.08));
      onLevelChange?.(0);
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;

    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new Ctor();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(data);
          const next: number[] = [];
          let sum = 0;
          for (let i = 0; i < BAR_COUNT; i++) {
            const val = (data[i % data.length] || 0) / 255;
            next.push(Math.max(0.08, val));
            sum += val;
          }
          setBars(next);
          onLevelChange?.(Math.min(1, sum / BAR_COUNT));
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        // Permission denied or no mic hardware — keep calm baseline, never fake activity.
        setBars(Array(BAR_COUNT).fill(0.08));
        onLevelChange?.(0);
      }
    };

    void start();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
      void audioCtx?.close();
    };
  }, [active, muted, onLevelChange]);

  return (
    <div className="waveform-bars" aria-label={active && !muted ? 'Live microphone waveform' : speaking ? 'Voice output active' : 'Microphone idle'}>
      {bars.map((val, idx) => {
        const speakingPulse = speaking && !active ? 0.25 + ((idx % 4) * 0.14) : val;
        const px = Math.round(4 + speakingPulse * 28);
        return (
          <div
            key={idx}
            className="waveform-bar"
            style={{
              height: `${px}px`,
              background: `linear-gradient(180deg, ${secondary}, ${primary})`,
              opacity: active || speaking ? 0.95 : 0.35,
            }}
          />
        );
      })}
    </div>
  );
};
