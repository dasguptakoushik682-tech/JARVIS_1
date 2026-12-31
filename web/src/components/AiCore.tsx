import React, { useEffect, useRef } from 'react';
import type { CoreState } from '../shared/types';

interface Props {
  state: CoreState;
  primary: string;
  secondary: string;
  success: string;
  danger: string;
  audioLevel?: number; // 0..1 real mic level when listening
  reducedAnimations?: boolean;
  size?: number;
  onClick?: () => void;
}

const STATE_LABELS: Record<CoreState, string> = {
  idle: 'STANDBY • READY',
  listening: 'LISTENING',
  thinking: 'PROCESSING',
  speaking: 'SPEAKING',
  executing: 'EXECUTING',
  success: 'CONFIRMED',
  offline: 'OFFLINE',
  muted: 'MIC MUTED',
  error: 'ALERT',
};

export const AiCore: React.FC<Props> = ({
  state,
  primary,
  secondary,
  success,
  danger,
  audioLevel = 0,
  reducedAnimations = false,
  size = 340,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const activeColor =
    state === 'success'
      ? success
      : state === 'error'
        ? danger
        : state === 'muted' || state === 'offline'
          ? '#64748b'
          : primary;

  const secondaryColor =
    state === 'success'
      ? success
      : state === 'error'
        ? '#ff8598'
        : state === 'muted' || state === 'offline'
          ? '#475569'
          : secondary;

  // Performant orbital particle halo — pauses automatically when tab is hidden or reducedMotion is on.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reducedAnimations) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const dim = 420;
    canvas.width = dim * dpr;
    canvas.height = dim * dpr;
    ctx.scale(dpr, dpr);

    const particles = Array.from({ length: 42 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 42 + Math.random() * 0.4,
      radius: 112 + (i % 5) * 18 + Math.random() * 8,
      speed: (i % 2 === 0 ? 1 : -1) * (0.002 + (i % 4) * 0.0012),
      size: 1.2 + (i % 3) * 0.7,
      alpha: 0.25 + (i % 5) * 0.14,
    }));

    let rafId = 0;
    let hidden = document.hidden;
    const onVis = () => {
      hidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVis);

    const speedMult =
      state === 'thinking' || state === 'executing'
        ? 2.8
        : state === 'listening' || state === 'speaking'
          ? 1.9
          : state === 'offline' || state === 'muted'
            ? 0.25
            : 1.0;

    const draw = () => {
      if (!hidden) {
        ctx.clearRect(0, 0, dim, dim);
        const cx = dim / 2;
        const cy = dim / 2;
        const boost = state === 'listening' ? audioLevel * 14 : 0;

        for (const p of particles) {
          p.angle += p.speed * speedMult;
          const r = p.radius + boost;
          const x = cx + Math.cos(p.angle) * r;
          const y = cy + Math.sin(p.angle) * r;
          ctx.beginPath();
          ctx.arc(x, y, p.size, 0, Math.PI * 2);
          ctx.fillStyle = activeColor;
          ctx.globalAlpha = state === 'offline' ? p.alpha * 0.35 : p.alpha;
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [activeColor, audioLevel, reducedAnimations, state]);

  const speedClass =
    reducedAnimations || state === 'offline' || state === 'muted'
      ? ''
      : state === 'thinking' || state === 'executing'
        ? 'reactor-spin-fast'
        : 'reactor-spin-slow';

  const reverseClass =
    reducedAnimations || state === 'offline' || state === 'muted'
      ? ''
      : state === 'thinking' || state === 'executing'
        ? 'reactor-spin-rev-fast'
        : 'reactor-spin-rev-slow';

  const pulseScale = state === 'listening' ? 1 + audioLevel * 0.14 : 1;

  // Radial calibration ticks around outer ring
  const ticks = Array.from({ length: 48 }, (_, i) => i * 7.5);

  return (
    <div className="reactor-stage" style={{ width: size, maxWidth: '100%' }}>
      <button
        type="button"
        className="reactor-btn"
        onClick={onClick}
        aria-label={`JARVIS AI Core: ${STATE_LABELS[state]}`}
        style={{
          ['--core-c' as string]: activeColor,
          ['--core-s' as string]: secondaryColor,
          transform: `scale(${pulseScale})`,
        }}
      >
        <canvas ref={canvasRef} className="reactor-particles" />

        <svg viewBox="0 0 360 360" className="reactor-svg">
          <defs>
            <radialGradient id="reactorBg" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={activeColor} stopOpacity={state === 'offline' ? '0.12' : '0.42'} />
              <stop offset="48%" stopColor={activeColor} stopOpacity="0.1" />
              <stop offset="85%" stopColor={secondaryColor} stopOpacity="0.03" />
              <stop offset="100%" stopColor={activeColor} stopOpacity="0" />
            </radialGradient>
            <filter id="neonBlur" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Outer atmospheric halo */}
          <circle cx="180" cy="180" r="170" fill="url(#reactorBg)" />

          {/* Outer dashed holographic frame */}
          <circle
            cx="180"
            cy="180"
            r="160"
            fill="none"
            stroke={activeColor}
            strokeWidth="1.2"
            strokeDasharray="6 6 24 8"
            opacity="0.55"
            className={speedClass}
          />

          {/* Calibration tick marks */}
          <g className={reverseClass} opacity="0.62">
            {ticks.map((deg) => {
              const major = deg % 30 === 0;
              return (
                <line
                  key={deg}
                  x1="180"
                  y1={major ? '24' : '29'}
                  x2="180"
                  y2={major ? '38' : '35'}
                  stroke={major ? secondaryColor : activeColor}
                  strokeWidth={major ? '2.2' : '1'}
                  transform={`rotate(${deg} 180 180)`}
                />
              );
            })}
          </g>

          {/* Thick segmented energy arcs */}
          <g filter="url(#neonBlur)" className={speedClass}>
            <circle
              cx="180"
              cy="180"
              r="130"
              fill="none"
              stroke={activeColor}
              strokeWidth="4.5"
              strokeDasharray="78 32 46 28"
              opacity="0.88"
            />
          </g>

          {/* Counter-rotating precision geometric ring */}
          <g className={reverseClass}>
            <circle
              cx="180"
              cy="180"
              r="112"
              fill="none"
              stroke={secondaryColor}
              strokeWidth="2"
              strokeDasharray="16 8 4 8"
              opacity="0.8"
            />
            <polygon
              points="180,74 272,226 88,226"
              fill="none"
              stroke={activeColor}
              strokeWidth="1.2"
              opacity="0.3"
            />
          </g>

          {/* Orbital glowing arc ring */}
          <g filter="url(#neonBlur)" className={speedClass}>
            <circle
              cx="180"
              cy="180"
              r="90"
              fill="none"
              stroke={secondaryColor}
              strokeWidth="3"
              strokeDasharray="120 68 38 68"
              opacity="0.92"
            />
          </g>

          {/* Inner reactor core glass */}
          <circle
            cx="180"
            cy="180"
            r="68"
            fill="rgba(3, 12, 28, 0.78)"
            stroke={activeColor}
            strokeWidth="2.5"
            opacity="0.95"
          />

          {/* Glowing inner Arc-Reactor Triangle Symbol */}
          <g filter="url(#neonBlur)" className={reducedAnimations ? '' : 'reactor-breathe'}>
            <polygon
              points="180,224 222,150 138,150"
              fill="rgba(0, 212, 255, 0.14)"
              stroke={secondaryColor}
              strokeWidth="3.2"
              strokeLinejoin="round"
            />
            <polygon
              points="180,206 206,160 154,160"
              fill={activeColor}
              fillOpacity="0.28"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <circle cx="180" cy="176" r="8" fill="#FFFFFF" opacity="0.92" />
          </g>
        </svg>

        <div className="reactor-status-badge" style={{ borderColor: activeColor, color: activeColor }}>
          {STATE_LABELS[state]}
        </div>
      </button>

      {/* Holographic Circular Projection Platform beneath the core */}
      <div
        className="reactor-platform"
        style={{
          ['--core-c' as string]: activeColor,
          opacity: state === 'offline' ? 0.35 : 0.9,
        }}
      >
        <div className="platform-ring r1" />
        <div className="platform-ring r2" />
        <div className="platform-beam" />
      </div>
    </div>
  );
};
