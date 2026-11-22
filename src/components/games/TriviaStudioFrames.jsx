import React, { useId } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';

const OPTION_BADGE_STYLES = {
  A: 'bg-sky-500/25 text-sky-200 border-sky-300/55',
  B: 'bg-indigo-500/25 text-indigo-200 border-indigo-300/55',
  C: 'bg-amber-500/25 text-amber-200 border-amber-300/55',
  D: 'bg-violet-500/25 text-violet-200 border-violet-300/55',
};

function sanitizeId(rawId) {
  return String(rawId || 'tf').replace(/[^a-zA-Z0-9_-]/g, '');
}

/**
 * Pointed-hex beveled metallic-gold studio frame for the active question card.
 * Features left/right horizontal metallic-gold side beams and a luminous pearl-ivory body.
 */
export function TriviaQuestionFrame({ children, className = '', isRtl = false }) {
  const uid = sanitizeId(useId());
  const goldRimId = `tsf-q-goldRim-${uid}`;
  const ivoryBodyId = `tsf-q-ivoryBody-${uid}`;
  const beamId = `tsf-q-beam-${uid}`;

  return (
    <div
      data-testid="trivia-question-card"
      data-frame-style="interlocking-gold"
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`relative w-full min-w-0 px-6 sm:px-7 py-3.5 text-[#0f172a] ${className}`.trim()}
    >
      <svg
        viewBox="0 0 400 148"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <defs>
          <linearGradient id={goldRimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="32%" stopColor="#f59e0b" />
            <stop offset="64%" stopColor="#fffbeb" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={beamId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#b45309" />
            <stop offset="35%" stopColor="#fde68a" />
            <stop offset="55%" stopColor="#fffbeb" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={ivoryBodyId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="48%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#eef2f7" />
          </linearGradient>
        </defs>

        {/* Horizontal metallic-gold side connector bars extending to frame edges */}
        <rect x="0" y="67" width="16" height="14" rx="2" fill="#451a03" />
        <rect x="0" y="69" width="16" height="10" rx="1.5" fill={`url(#${beamId})`} />
        <line x1="0" y1="74" x2="13" y2="74" stroke="#fffbeb" strokeOpacity="0.8" strokeWidth="1" />

        <rect x="384" y="67" width="16" height="14" rx="2" fill="#451a03" />
        <rect x="384" y="69" width="16" height="10" rx="1.5" fill={`url(#${beamId})`} />
        <line x1="387" y1="74" x2="400" y2="74" stroke="#fffbeb" strokeOpacity="0.8" strokeWidth="1" />

        {/* Outer dark bronze drop contour for sharp contrast on sheer backgrounds */}
        <polygon
          points="8,74 23,5 377,5 392,74 377,143 23,143"
          fill="rgba(2, 6, 23, 0.45)"
          stroke="#451a03"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />

        {/* Luminous pearl-ivory interior with outer beveled metallic-gold border */}
        <polygon
          points="10,74 24,7 376,7 390,74 376,141 24,141"
          fill={`url(#${ivoryBodyId})`}
          stroke={`url(#${goldRimId})`}
          strokeWidth="4.2"
          strokeLinejoin="round"
        />

        {/* Crisp inner hairline bronze-gold accent & top specular gleam */}
        <polygon
          points="14.5,74 26.5,11 373.5,11 385.5,74 373.5,137 26.5,137"
          fill="none"
          stroke="#d97706"
          strokeOpacity="0.45"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <polygon
          points="28,13 372,13 379,34 21,34"
          fill="rgba(255, 255, 255, 0.65)"
        />

        {/* Left & right diamond anchor studs locking into the side bars */}
        <polygon points="10,74 15,69 20,74 15,79" fill="#fde68a" stroke="#78350f" strokeWidth="1" />
        <polygon points="380,74 385,69 390,74 385,79" fill="#fde68a" stroke="#78350f" strokeWidth="1" />
      </svg>

      <div className="relative z-10 space-y-2 min-w-0">{children}</div>
    </div>
  );
}

/**
 * Beveled metallic-gold pointed-hex option wing framing each answer in a 2x2 studio dial.
 * Interlocks symmetrically around the central timer orb using cornerPosition ('tl'|'tr'|'bl'|'br').
 */
export function TriviaOptionFrame({
  optionKey,
  letterLabel,
  text,
  state = 'idle',
  selected = false,
  disabled = false,
  isRtl = false,
  cornerPosition = 'tl',
  distribution = null,
  onClick,
}) {
  const uid = sanitizeId(useId());
  const goldRimId = `tsf-o-goldRim-${uid}`;
  const wingBodyId = `tsf-o-wingBody-${uid}`;
  const selectedBodyId = `tsf-o-selectedBody-${uid}`;
  const emeraldBodyId = `tsf-o-emeraldBody-${uid}`;
  const emeraldRimId = `tsf-o-emeraldRim-${uid}`;
  const rubyBodyId = `tsf-o-rubyBody-${uid}`;
  const rubyRimId = `tsf-o-rubyRim-${uid}`;
  const dimmedBodyId = `tsf-o-dimmedBody-${uid}`;
  const dimmedRimId = `tsf-o-dimmedRim-${uid}`;

  const resolvedState = state !== 'idle' ? state : selected ? 'selected' : 'idle';
  const isCorrect = resolvedState === 'correct';
  const isWrong = resolvedState === 'wrong';
  const isSelected = resolvedState === 'selected';
  const isDimmed = resolvedState === 'dimmed';

  const isLeftCol = cornerPosition === 'tl' || cornerPosition === 'bl';
  const isTopRow = cornerPosition === 'tl' || cornerPosition === 'tr';

  // Mirror canonical 'tl' geometry (outer LEFT, inner RIGHT, orb corner BOTTOM-RIGHT) to all 4 slots
  let mirrorTransform;
  if (cornerPosition === 'tr') {
    mirrorTransform = 'translate(200, 0) scale(-1, 1)';
  } else if (cornerPosition === 'bl') {
    mirrorTransform = 'translate(0, 100) scale(1, -1)';
  } else if (cornerPosition === 'br') {
    mirrorTransform = 'translate(200, 100) scale(-1, -1)';
  }

  let bodyFillId = wingBodyId;
  let rimStrokeId = goldRimId;
  let innerAccent = '#fbbf24';
  let gemFill = '#fef08a';
  let gemStroke = '#92400e';
  let textToneClass = 'text-white';

  if (isCorrect) {
    bodyFillId = emeraldBodyId;
    rimStrokeId = emeraldRimId;
    innerAccent = '#6ee7b7';
    gemFill = '#a7f3d0';
    gemStroke = '#065f46';
    textToneClass = 'text-white';
  } else if (isWrong) {
    bodyFillId = rubyBodyId;
    rimStrokeId = rubyRimId;
    innerAccent = '#fda4af';
    gemFill = '#fecdd3';
    gemStroke = '#9f1239';
    textToneClass = 'text-white';
  } else if (isSelected) {
    bodyFillId = selectedBodyId;
    rimStrokeId = goldRimId;
    innerAccent = '#fef08a';
    gemFill = '#fffbeb';
    gemStroke = '#b45309';
    textToneClass = 'text-amber-50';
  } else if (isDimmed) {
    bodyFillId = dimmedBodyId;
    rimStrokeId = dimmedRimId;
    innerAccent = '#94a3b8';
    gemFill = '#cbd5e1';
    gemStroke = '#475569';
    textToneClass = 'text-white/60';
  }

  // Asymmetric inner-corner clearance prevents badge/text/icon overlap with the central timer orb
  const horizPadClass = isLeftCol ? '!pl-[18px] !pr-7' : '!pl-7 !pr-[18px]';
  const vertPadClass = isTopRow ? '!pt-2.5 !pb-3.5' : '!pt-3.5 !pb-2.5';

  const badgeClass = isCorrect
    ? 'bg-emerald-500/30 text-emerald-100 border-emerald-300/75'
    : isWrong
      ? 'bg-rose-400/30 text-rose-100 border-rose-300/75'
      : isSelected
        ? 'bg-amber-400/30 text-amber-100 border-amber-300/80'
        : OPTION_BADGE_STYLES[optionKey] || OPTION_BADGE_STYLES.A;

  const distCount = distribution ? Number(distribution.count || 0) : 0;
  const distPct = distribution
    ? Math.max(0, Math.min(100, Number(distribution.pct || 0)))
    : 0;

  return (
    <button
      type="button"
      data-testid={`trivia-option-${optionKey}`}
      data-frame-style="interlocking-gold"
      data-option-state={resolvedState}
      data-corner={cornerPosition}
      dir={isRtl ? 'rtl' : 'ltr'}
      disabled={disabled}
      onClick={onClick}
      className={`group relative w-full min-h-[84px] sm:min-h-[90px] !bg-transparent !border-0 !rounded-none flex flex-col justify-between transition-transform enabled:hover:scale-[1.01] active:scale-[0.98] disabled:cursor-default overflow-visible min-w-0 ${
        isRtl ? 'text-right' : 'text-left'
      } ${horizPadClass} ${vertPadClass} ${textToneClass}`}
    >
      <svg
        viewBox="0 0 200 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <defs>
          <linearGradient id={goldRimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef3c7" />
            <stop offset="48%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={wingBodyId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(15, 23, 42, 0.80)" />
            <stop offset="100%" stopColor="rgba(30, 27, 75, 0.84)" />
          </linearGradient>
          <linearGradient id={selectedBodyId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(49, 46, 129, 0.90)" />
            <stop offset="55%" stopColor="rgba(67, 56, 202, 0.86)" />
            <stop offset="100%" stopColor="rgba(120, 53, 15, 0.84)" />
          </linearGradient>
          <linearGradient id={emeraldBodyId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(6, 78, 59, 0.90)" />
            <stop offset="100%" stopColor="rgba(4, 120, 87, 0.88)" />
          </linearGradient>
          <linearGradient id={emeraldRimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#a7f3d0" />
            <stop offset="50%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <linearGradient id={rubyBodyId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(127, 29, 29, 0.90)" />
            <stop offset="100%" stopColor="rgba(159, 18, 57, 0.88)" />
          </linearGradient>
          <linearGradient id={rubyRimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fecdd3" />
            <stop offset="50%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#be123c" />
          </linearGradient>
          <linearGradient id={dimmedBodyId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(15, 23, 42, 0.56)" />
            <stop offset="100%" stopColor="rgba(15, 23, 42, 0.62)" />
          </linearGradient>
          <linearGradient id={dimmedRimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#94a3b8" />
            <stop offset="50%" stopColor="#64748b" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>
        </defs>

        <g transform={mirrorTransform}>
          {/* Horizontal outer metallic-gold edge connector bar */}
          <rect x="0" y="44" width="10" height="12" rx="1.5" fill="#451a03" />
          <rect x="0" y="46" width="10" height="8" rx="1" fill={`url(#${rimStrokeId})`} />

          {/* Dark metallic under-contour */}
          <polygon
            points="7,50 18,4 191,4 196,15 196,68 172,96 18,96"
            fill="rgba(2, 6, 23, 0.36)"
            stroke="#451a03"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />

          {/* Main pointed-hex wing body & beveled metallic-gold rim */}
          <polygon
            points="8,50 19,5.5 190,5.5 195,15.5 195,68 171.5,94.5 19,94.5"
            fill={`url(#${bodyFillId})`}
            stroke={`url(#${rimStrokeId})`}
            strokeWidth={isSelected || isCorrect || isWrong ? '3.4' : '2.8'}
            strokeLinejoin="round"
          />

          {/* Inner jewel hairline & subtle glass highlight */}
          <polygon
            points="12,50 21,9 188,9 192,17 192,66.5 170,91 21,91"
            fill="none"
            stroke={innerAccent}
            strokeOpacity={isSelected ? '0.68' : isDimmed ? '0.2' : '0.32'}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <polygon
            points="22,10 187,10 191,24 17,24"
            fill={isDimmed ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.08)'}
          />

          {/* Crisp diamond gem marker (◆) on the inner bevel pointing toward center orb */}
          <polygon
            points="183.5,73 189.5,81 183.5,89 177.5,81"
            fill={gemFill}
            stroke={gemStroke}
            strokeWidth="1.2"
          />
          {/* Outer wing tip stud */}
          <polygon
            points="8,50 12.5,45.5 17,50 12.5,54.5"
            fill={gemFill}
            stroke={gemStroke}
            strokeWidth="1"
          />
        </g>
      </svg>

      {/* Foreground Option Content */}
      <div className="relative z-10 flex flex-col justify-between gap-1.5 w-full flex-1 min-w-0">
        <div className="flex items-start justify-between gap-1.5 w-full min-w-0">
          <span
            className={`inline-flex items-center justify-center w-6 h-6 rounded-lg border text-xs font-black shrink-0 ${badgeClass}`}
          >
            {letterLabel}
          </span>
          {isCorrect ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          ) : isWrong ? (
            <XCircle className="w-4 h-4 text-rose-300 shrink-0" />
          ) : null}
        </div>

        <div className="text-xs sm:text-sm font-bold leading-snug break-words w-full min-w-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
          {text}
        </div>

        {distribution ? (
          <div className="w-full space-y-1 pt-0.5 min-w-0">
            <div
              className="flex items-center justify-between text-[10px] font-bold text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
              dir="ltr"
            >
              <span>{distCount}</span>
              <span>{distPct}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  isCorrect ? 'bg-emerald-400' : isWrong ? 'bg-rose-400' : 'bg-amber-300/80'
                }`}
                style={{ width: `${distPct}%` }}
              />
            </div>
          </div>
        ) : null}
      </div>
    </button>
  );
}

/**
 * Central double-ring metallic-gold countdown orb sitting at the intersection of the 2x2 option wings.
 * Always pointer-events-none so option buttons remain 100% clickable across their full hit target.
 */
export function TriviaCenterTimerOrb({ seconds = 0, totalSeconds = 15 }) {
  const uid = sanitizeId(useId());
  const orbRimId = `tsf-c-orbRim-${uid}`;
  const orbCoreId = `tsf-c-orbCore-${uid}`;

  const safeTotal = Math.max(1, Number(totalSeconds) || 15);
  const safeSeconds = Math.max(0, Number(seconds) || 0);
  const pct = Math.max(0, Math.min(100, (safeSeconds / safeTotal) * 100));
  const isUrgent = safeSeconds <= 5;

  const radius = 18.5;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - pct / 100);

  return (
    <div
      data-testid="trivia-center-timer-orb"
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-11 h-11 flex items-center justify-center select-none"
    >
      <svg viewBox="0 0 64 64" className="w-full h-full">
        <defs>
          <linearGradient id={orbRimId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="35%" stopColor="#fde68a" />
            <stop offset="70%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <radialGradient id={orbCoreId} cx="42%" cy="35%" r="68%">
            <stop offset="0%" stopColor="#312e81" />
            <stop offset="58%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#020617" />
          </radialGradient>
        </defs>

        {/* Outer metallic bronze shadow collar + sculpted double gold bezel */}
        <circle cx="32" cy="32" r="30.5" fill="#090d1a" stroke="#451a03" strokeWidth="1.5" />
        <circle cx="32" cy="32" r="27.5" fill="none" stroke={`url(#${orbRimId})`} strokeWidth="3.8" />
        <circle cx="32" cy="32" r="23.5" fill={`url(#${orbCoreId})`} stroke="#fbbf24" strokeOpacity="0.5" strokeWidth="1" />

        {/* 4 cardinal diamond accents */}
        <polygon points="32,2 34.5,5 32,8 29.5,5" fill="#fffbeb" />
        <polygon points="62,32 59,34.5 56,32 59,29.5" fill="#fde68a" />
        <polygon points="32,62 29.5,59 32,56 34.5,59" fill="#fde68a" />
        <polygon points="2,32 5,29.5 8,32 5,34.5" fill="#fde68a" />

        {/* Countdown track & progress arc */}
        <circle cx="32" cy="32" r={radius} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="3.2" />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={isUrgent ? '#fb7185' : '#fbbf24'}
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 32 32)"
        />
      </svg>

      <span
        dir="ltr"
        className={`absolute text-xs font-black tabular-nums leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] ${
          isUrgent ? 'text-rose-300' : 'text-amber-100'
        }`}
      >
        {safeSeconds}
      </span>
    </div>
  );
}
