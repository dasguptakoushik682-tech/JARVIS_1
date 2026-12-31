import React from 'react';
import type { CoreState } from '../shared/types';

interface Props {
  state: CoreState;
  primary: string;
  secondary: string;
  reducedAnimations?: boolean;
  onClick?: () => void;
}

const STATE_LABELS: Record<CoreState, string> = {
  idle: 'ONLINE • READY',
  listening: 'LISTENING',
  thinking: 'THINKING',
  speaking: 'SPEAKING',
  executing: 'EXECUTING',
  offline: 'OFFLINE',
  muted: 'MUTED',
  error: 'ERROR',
};

export const AiCore: React.FC<Props> = ({ state, primary, secondary, reducedAnimations, onClick }) => {
  const spinClass = reducedAnimations ? '' : 'core-spin';
  const pulseClass = reducedAnimations ? '' : state === 'listening' || state === 'speaking' ? 'core-pulse-fast' : 'core-pulse';

  return (
    <button
      type="button"
      className="ai-core-btn"
      onClick={onClick}
      aria-label={`JARVIS AI Core status: ${STATE_LABELS[state]}`}
      style={{ ['--core-primary' as string]: primary, ['--core-secondary' as string]: secondary }}
    >
      <svg viewBox="0 0 240 240" className="ai-core-svg">
        <defs>
          <radialGradient id="jarvisCoreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={primary} stopOpacity="0.45" />
            <stop offset="70%" stopColor={primary} stopOpacity="0.08" />
            <stop offset="100%" stopColor={primary} stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="120" cy="120" r="112" fill="url(#jarvisCoreGlow)" />
        <circle
          cx="120"
          cy="120"
          r="98"
          fill="none"
          stroke={primary}
          strokeWidth="2"
          strokeDasharray="18 10 6 10"
          opacity="0.7"
          className={spinClass}
        />
        <circle
          cx="120"
          cy="120"
          r="78"
          fill="none"
          stroke={secondary}
          strokeWidth="3"
          strokeDasharray="48 16"
          opacity="0.85"
          className={reducedAnimations ? '' : 'core-spin-reverse'}
        />
        <circle
          cx="120"
          cy="120"
          r="52"
          fill="none"
          stroke={primary}
          strokeWidth="2.5"
          className={pulseClass}
        />
        <circle cx="120" cy="120" r="32" fill={primary} opacity="0.18" className={pulseClass} />
        <circle cx="120" cy="120" r="16" fill={secondary} opacity="0.85" />
      </svg>
      <div className="ai-core-label">
        <strong style={{ color: primary }}>JARVIS</strong>
        <span style={{ color: secondary }}>{STATE_LABELS[state]}</span>
      </div>
    </button>
  );
};
