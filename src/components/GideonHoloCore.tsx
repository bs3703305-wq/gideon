import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface GideonHoloCoreProps {
  state: 'idle' | 'thinking' | 'speaking' | 'live' | 'locked';
  audioLevel?: number; // 0 to 1
  label?: string;
  compact?: boolean;
}

const RADIAL_TICKS = Array.from({ length: 36 }, (_, i) => i * 10);
const VOICE_SECTORS = Array.from({ length: 24 }, (_, i) => i * 15);

export const GideonHoloCore: React.FC<GideonHoloCoreProps> = ({
  state,
  audioLevel = 0,
  label,
  compact = false,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const isFast = state === 'thinking' || state === 'speaking' || state === 'live';
  const isLocked = state === 'locked';
  const primaryColor = isLocked ? '#FB7185' : '#EF4444';
  const secondaryColor = isLocked ? '#F43F5E' : '#38BDF8';
  const ampScale = 1 + Math.min(0.24, audioLevel * 0.28);
  const sizeClass = compact ? 'h-44 w-44' : 'h-60 w-60';

  return (
    <div className="relative flex flex-col items-center justify-center py-6 px-4 overflow-hidden bg-[#04060D] select-none">
      {/* Subtle HUD Grid Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 50% 48%, rgba(59,130,246,0.22) 0%, rgba(239,68,68,0.12) 45%, transparent 74%)',
        }}
      />

      {/* Corner J.A.R.V.I.S. Telemetry Brackets */}
      <div className="pointer-events-none absolute inset-3">
        <span className="absolute top-0 left-0 h-3 w-3 border-t border-l border-sky-500/60" />
        <span className="absolute top-0 right-0 h-3 w-3 border-t border-r border-sky-500/60" />
        <span className="absolute bottom-0 left-0 h-3 w-3 border-b border-l border-red-500/60" />
        <span className="absolute bottom-0 right-0 h-3 w-3 border-b border-r border-red-500/60" />
      </div>

      {/* Top HUD Micro Readout */}
      <div className="mb-2 flex items-center gap-3 font-mono text-[10px] tracking-widest text-slate-400">
        <span>STRATEGIC CORE</span>
        <span aria-hidden="true">·</span>
        <span className={isLocked ? 'text-rose-400' : 'text-sky-400'}>
          {isLocked ? 'BIOMETRIC SEAL' : 'NEURAL LINK'}
        </span>
      </div>

      {/* Multi-Ring J.A.R.V.I.S. / Gideon Arc-Reactor Core */}
      <div className={`relative flex ${sizeClass} items-center justify-center`}>
        {/* Layer 1: Outer Degree Compass Ring */}
        <motion.svg
          viewBox="0 0 260 260"
          className="absolute inset-0 h-full w-full"
          animate={prefersReducedMotion ? undefined : { rotate: 360 }}
          transition={{
            repeat: Infinity,
            ease: 'linear',
            duration: isFast ? 12 : 34,
          }}
        >
          <circle
            cx="130"
            cy="130"
            r="122"
            fill="none"
            stroke={secondaryColor}
            strokeOpacity={0.28}
            strokeWidth="1"
            strokeDasharray="10 6 2 6"
          />
          {RADIAL_TICKS.map((deg) => {
            const major = deg % 30 === 0;
            const rad = (deg * Math.PI) / 180;
            const r1 = major ? 113 : 117;
            const r2 = 122;
            return (
              <line
                key={deg}
                x1={130 + r1 * Math.cos(rad)}
                y1={130 + r1 * Math.sin(rad)}
                x2={130 + r2 * Math.cos(rad)}
                y2={130 + r2 * Math.sin(rad)}
                stroke={major ? primaryColor : secondaryColor}
                strokeOpacity={major ? 0.7 : 0.35}
                strokeWidth={major ? 1.5 : 1}
              />
            );
          })}
        </motion.svg>

        {/* Layer 2: Counter-Rotating Precision Arc Segments */}
        <motion.svg
          viewBox="0 0 260 260"
          className="absolute inset-0 h-full w-full"
          animate={prefersReducedMotion ? undefined : { rotate: -360 }}
          transition={{
            repeat: Infinity,
            ease: 'linear',
            duration: isFast ? 7 : 22,
          }}
        >
          <circle
            cx="130"
            cy="130"
            r="102"
            fill="none"
            stroke={primaryColor}
            strokeOpacity={isFast ? 0.72 : 0.35}
            strokeWidth="2.5"
            strokeDasharray="46 18 14 18"
          />
          <circle cx="130" cy="28" r="3" fill={primaryColor} />
          <circle cx="130" cy="232" r="3" fill={secondaryColor} />
        </motion.svg>

        {/* Layer 3: Inner Rotating Cyan Scanner Ring */}
        <motion.svg
          viewBox="0 0 260 260"
          className="absolute inset-0 h-full w-full"
          animate={prefersReducedMotion ? undefined : { rotate: 360 }}
          transition={{
            repeat: Infinity,
            ease: 'linear',
            duration: isFast ? 4.5 : 14,
          }}
        >
          <circle
            cx="130"
            cy="130"
            r="84"
            fill="none"
            stroke={secondaryColor}
            strokeOpacity={state === 'live' || state === 'speaking' ? 0.85 : 0.45}
            strokeWidth="2"
            strokeDasharray="28 12 6 12"
          />
          <path
            d="M 130 46 A 84 84 0 0 1 214 130"
            fill="none"
            stroke={primaryColor}
            strokeOpacity={isFast ? 0.85 : 0.4}
            strokeWidth="3"
          />
        </motion.svg>

        {/* Layer 4: Voice / Neural Equalizer Spokes */}
        <svg viewBox="0 0 260 260" className="absolute inset-0 h-full w-full">
          {VOICE_SECTORS.map((deg, idx) => {
            const rad = (deg * Math.PI) / 180;
            const pulse =
              state === 'live' || state === 'speaking'
                ? 6 + audioLevel * 18 * Math.abs(Math.sin(idx * 0.9))
                : state === 'thinking'
                ? 7 + 5 * ((idx % 3) + 1) * 0.4
                : 4;
            const rInner = 62;
            const rOuter = rInner + pulse;
            return (
              <line
                key={deg}
                x1={130 + rInner * Math.cos(rad)}
                y1={130 + rInner * Math.sin(rad)}
                x2={130 + rOuter * Math.cos(rad)}
                y2={130 + rOuter * Math.sin(rad)}
                stroke={idx % 2 === 0 ? primaryColor : secondaryColor}
                strokeOpacity={isFast ? 0.85 : 0.42}
                strokeWidth="2"
                strokeLinecap="round"
              />
            );
          })}
        </svg>

        {/* Layer 5: Hexagonal Reactor Frame */}
        <motion.svg
          viewBox="0 0 260 260"
          className="absolute inset-0 h-full w-full"
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  rotate: -360,
                  scale: state === 'live' || state === 'speaking' ? ampScale : 1,
                }
          }
          transition={{
            rotate: { repeat: Infinity, ease: 'linear', duration: isFast ? 10 : 28 },
            scale: { duration: 0.14 },
          }}
        >
          <polygon
            points="130,76 177,103 177,157 130,184 83,157 83,103"
            fill="none"
            stroke={primaryColor}
            strokeOpacity={0.55}
            strokeWidth="1.5"
          />
        </motion.svg>

        {/* Layer 6: Central Pulsing GIDEON SUPER Core Nucleus */}
        <motion.div
          className="relative flex h-24 w-24 items-center justify-center rounded-full border bg-[#060913]"
          style={{
            borderColor: isLocked
              ? 'rgba(244,63,94,0.8)'
              : 'rgba(239,68,68,0.75)',
            boxShadow: isLocked
              ? '0 0 34px rgba(244,63,94,0.38), inset 0 0 20px rgba(251,146,60,0.25)'
              : isFast
              ? '0 0 42px rgba(59,130,246,0.5), inset 0 0 24px rgba(239,68,68,0.4)'
              : '0 0 24px rgba(239,68,68,0.28), inset 0 0 18px rgba(56,189,248,0.22)',
          }}
          animate={
            prefersReducedMotion
              ? undefined
              : {
                  scale:
                    state === 'live' || state === 'speaking'
                      ? 1 + Math.min(0.16, audioLevel * 0.22)
                      : [1, 1.04, 1],
                }
          }
          transition={
            state === 'live' || state === 'speaking'
              ? { duration: 0.1 }
              : { repeat: Infinity, duration: 2.6, ease: 'easeInOut' }
          }
        >
          <div
            className={`h-14 w-14 rounded-full border flex items-center justify-center ${
              isLocked
                ? 'border-rose-400/70 bg-rose-500/15'
                : 'border-sky-400/65 bg-gradient-to-br from-red-500/25 via-blue-500/20 to-transparent'
            }`}
          >
            <div
              className={`h-5 w-5 rounded-full ${
                isLocked
                  ? 'bg-rose-400 shadow-[0_0_16px_#FB7185]'
                  : isFast
                  ? 'bg-sky-300 shadow-[0_0_18px_#38BDF8]'
                  : 'bg-red-500 shadow-[0_0_16px_#EF4444]'
              }`}
            />
          </div>
        </motion.div>
      </div>

      {/* Live State Label */}
      <div className="mt-2 flex items-center gap-2 font-mono text-xs">
        <span
          className={`h-2 w-2 rounded-full ${
            isLocked
              ? 'bg-rose-400 animate-pulse'
              : state === 'live' || state === 'speaking'
              ? 'bg-sky-400 animate-pulse'
              : state === 'thinking'
              ? 'bg-red-400 animate-pulse'
              : 'bg-sky-400'
          }`}
        />
        <span className="text-slate-200 tracking-wide">
          {label ||
            (isLocked
              ? 'Vault Biometric Lock Engaged'
              : state === 'thinking'
              ? 'Synthesizing Neural Matrix'
              : state === 'speaking'
              ? 'Voice Matrix Transmitting'
              : state === 'live'
              ? 'Live Audio Link Active'
              : 'Gideon Super Standby')}
        </span>
      </div>
    </div>
  );
};
