import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CosmeticAvatar, CosmeticBadge } from '@/features/inventory/CosmeticAppearance';
import { FALLBACK_AVATAR } from '@/components/room/ludoUtils';

const LAYER_KEYFRAMES = `
@keyframes famoGiftFlightOrb {
  0% {
    opacity: 0;
    transform: translate3d(var(--famo-flight-start-x, 50vw), var(--famo-flight-start-y, 84vh), 0) translate(-50%, -50%) scale(0.55);
  }
  18% {
    opacity: 1;
    transform: translate3d(
      calc(var(--famo-flight-start-x, 50vw) * 0.72 + var(--famo-flight-end-x, 50vw) * 0.28),
      calc(var(--famo-flight-start-y, 84vh) * 0.72 + var(--famo-flight-end-y, 84vh) * 0.28 - 22px),
      0
    ) translate(-50%, -50%) scale(1.14);
  }
  84% {
    opacity: 1;
    transform: translate3d(var(--famo-flight-end-x, 50vw), var(--famo-flight-end-y, 50vh), 0) translate(-50%, -50%) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--famo-flight-end-x, 50vw), var(--famo-flight-end-y, 50vh), 0) translate(-50%, -50%) scale(1.36);
  }
}

@keyframes famoComboPunch {
  0% {
    transform: scale(0.78);
  }
  52% {
    transform: scale(1.26);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes famoComboSlideIn {
  0% {
    opacity: 0;
    transform: translate3d(-14px, 6px, 0) scale(0.95);
  }
  100% {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .famo-gift-flight-orb,
  .famo-combo-badge,
  .famo-combo-card {
    animation: none !important;
  }
}
`;

const FLIGHT_PALETTES = {
  royal: {
    core: '#fde047',
    ring: '#38bdf8',
    glow: 'rgba(251, 191, 36, 0.58)',
  },
  large: {
    core: '#fbbf24',
    ring: '#fb7185',
    glow: 'rgba(244, 63, 94, 0.5)',
  },
  medium: {
    core: '#f59e0b',
    ring: '#c084fc',
    glow: 'rgba(192, 132, 252, 0.45)',
  },
  small: {
    core: '#fcd34d',
    ring: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.4)',
  },
};

function readPrefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function formatCssCoord(value, fallback) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `${value}px`;
  }
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  return fallback;
}

function isMediaUrl(value) {
  return typeof value === 'string' && /^(https?:|\/|data:)/i.test(value.trim());
}

function resolveComboBadgeStyle(quantity) {
  if (quantity >= 50) {
    return {
      key: 'imperial',
      cardBorder: 'border-cyan-300/75 shadow-[0_8px_28px_rgba(34,211,238,0.28)]',
      badgeClass:
        'bg-gradient-to-r from-cyan-300 via-fuchsia-400 to-amber-300 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.78)] ring-1 ring-white/80',
    };
  }
  if (quantity >= 10) {
    return {
      key: 'rose',
      cardBorder: 'border-rose-400/65 shadow-[0_8px_24px_rgba(244,63,94,0.25)]',
      badgeClass:
        'bg-gradient-to-r from-rose-500 via-pink-500 to-amber-400 text-white shadow-[0_0_16px_rgba(244,63,94,0.68)] ring-1 ring-rose-200/50',
    };
  }
  if (quantity >= 5) {
    return {
      key: 'orange',
      cardBorder: 'border-orange-400/55 shadow-[0_6px_20px_rgba(249,115,22,0.22)]',
      badgeClass:
        'bg-gradient-to-r from-orange-400 via-amber-500 to-orange-600 text-white shadow-[0_0_14px_rgba(249,115,22,0.6)] ring-1 ring-amber-200/40',
    };
  }
  return {
    key: 'amber',
    cardBorder: 'border-amber-400/40 shadow-[0_6px_18px_rgba(245,158,11,0.18)]',
    badgeClass:
      'bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-500 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.45)]',
  };
}

function renderGiftThumbnail(icon, label, sizeClass = 'w-7 h-7', emojiClass = 'text-lg') {
  if (isMediaUrl(icon)) {
    return (
      <img
        src={icon}
        alt={label}
        className={`${sizeClass} object-contain shrink-0 drop-shadow-sm`}
      />
    );
  }
  return (
    <span className={`${emojiClass} leading-none shrink-0`} aria-hidden="true">
      {icon || '🎁'}
    </span>
  );
}

/**
 * Renders lightweight pointer-events-none overlays for seat gift flight orbs and live combo banners.
 */
export default function RoomGiftInteractionLayer({
  combos = [],
  flights = [],
  appearanceMap = {},
  pauseBackdropBlur = false,
}) {
  const { t } = useTranslation();
  const [reducedMotion, setReducedMotion] = useState(readPrefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    let mq;
    try {
      mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      return undefined;
    }
    const sync = () => setReducedMotion(Boolean(mq.matches));
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(sync);
      return () => mq.removeListener(sync);
    }
    return undefined;
  }, []);

  const activeFlights = Array.isArray(flights) ? flights : [];
  const activeCombos = Array.isArray(combos) ? combos.slice(-2) : [];

  if (activeFlights.length === 0 && activeCombos.length === 0) {
    return null;
  }

  return (
    <>
      <style>{LAYER_KEYFRAMES}</style>

      {!reducedMotion && activeFlights.length > 0 && (
        <div
          data-testid="room-gift-flights-layer"
          aria-hidden="true"
          className="fixed inset-0 z-[62] pointer-events-none overflow-hidden"
        >
          {activeFlights.map((flight) => {
            if (!flight) return null;
            const palette = FLIGHT_PALETTES[flight.tier] || FLIGHT_PALETTES.small;
            const targets = Array.isArray(flight.targets)
              ? flight.targets.filter((pt) => pt && pt.x != null && pt.y != null).slice(0, 12)
              : [];
            return targets.map((target, idx) => {
              const delayMs = Math.min(idx * 45, 220);
              return (
                <div
                  key={`${flight.id || 'flight'}-${idx}`}
                  data-testid="room-gift-flight-orb"
                  className="famo-gift-flight-orb fixed left-0 top-0 pointer-events-none flex items-center justify-center"
                  style={{
                    '--famo-flight-start-x': '50vw',
                    '--famo-flight-start-y': '84vh',
                    '--famo-flight-end-x': formatCssCoord(target.x, '50vw'),
                    '--famo-flight-end-y': formatCssCoord(target.y, '42vh'),
                    willChange: 'transform, opacity',
                    animation: `famoGiftFlightOrb 650ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms both`,
                  }}
                >
                  <div
                    className={`relative w-10 h-10 rounded-full flex items-center justify-center ${
                      pauseBackdropBlur ? 'bg-slate-950/85' : 'bg-slate-950/65 backdrop-blur-sm'
                    }`}
                    style={{
                      boxShadow: `0 0 18px ${palette.glow}`,
                      border: `1.5px solid ${palette.ring}`,
                    }}
                  >
                    <svg
                      viewBox="0 0 40 40"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-hidden="true"
                    >
                      <circle
                        cx="20"
                        cy="20"
                        r="18"
                        fill="none"
                        stroke={palette.core}
                        strokeOpacity="0.65"
                        strokeWidth="1.5"
                        strokeDasharray="6 4"
                      />
                      <circle cx="8" cy="12" r="1.8" fill={palette.core} />
                      <circle cx="32" cy="28" r="1.4" fill={palette.ring} />
                    </svg>
                    {renderGiftThumbnail(flight.giftIcon, '', 'w-6 h-6', 'text-base')}
                  </div>
                </div>
              );
            });
          })}
        </div>
      )}

      {activeCombos.length > 0 && (
        <div
          data-testid="room-gift-combo-banners"
          className="fixed lg:absolute start-2 sm:start-3 bottom-[calc(env(safe-area-inset-bottom,0px)+5.25rem)] z-[72] flex flex-col gap-2 pointer-events-none max-w-[min(280px,78vw)]"
        >
          {activeCombos.map((combo) => {
            if (!combo) return null;
            const quantity = Math.max(1, Number(combo.quantity || 1) || 1);
            const pulseCount = Math.max(1, Number(combo.pulseCount || quantity) || 1);
            const recipientCount = Math.max(
              1,
              Number(combo.recipientCount || combo.recipientIds?.length || 1) || 1
            );
            const tierStyle = resolveComboBadgeStyle(quantity);
            const senderAppearance =
              appearanceMap?.[combo.senderId] ||
              appearanceMap?.[String(combo.senderId)] ||
              null;
            const senderName =
              combo.senderName || t('s2.roomChat.someone', { defaultValue: 'Someone' });
            const recipientLabel =
              combo.recipientMode === 'mic'
                ? t('s2.roomChat.allOnMicCount', {
                    count: recipientCount,
                    defaultValue: `all on mic (${recipientCount})`,
                  })
                : combo.recipientMode === 'all'
                  ? t('s2.roomChat.everyoneCount', {
                      count: recipientCount,
                      defaultValue: `everyone (${recipientCount})`,
                    })
                  : combo.receiverName || t('s2.roomChat.someone', { defaultValue: 'Someone' });
            const giftLabel =
              combo.giftName || t('s2.roomChat.giftAlt', { defaultValue: 'Gift' });

            return (
              <div
                key={combo.id || combo.comboKey}
                data-testid="room-combo-banner"
                className={`famo-combo-card flex items-center gap-2 rounded-2xl px-2.5 py-1.5 border text-white ${
                  pauseBackdropBlur ? 'bg-slate-950/92' : 'bg-slate-950/78 backdrop-blur-md'
                } ${tierStyle.cardBorder}`}
                style={{
                  animation: reducedMotion ? 'none' : 'famoComboSlideIn 220ms ease-out',
                }}
              >
                <div className="shrink-0">
                  <CosmeticAvatar compact appearance={senderAppearance}>
                    <img
                      src={combo.senderAvatar || FALLBACK_AVATAR}
                      alt={senderName}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_AVATAR;
                      }}
                      className="w-8 h-8 rounded-full object-cover border border-amber-300/70 bg-slate-800"
                    />
                  </CosmeticAvatar>
                </div>

                <div className="min-w-0 flex-1 leading-tight">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[11px] font-extrabold text-amber-200 truncate">
                      {senderName}
                    </span>
                    <CosmeticBadge appearance={senderAppearance} />
                  </div>
                  <div className="text-[10px] text-white/75 truncate">
                    {t('s2.roomChat.toPreposition', { defaultValue: 'to' })}{' '}
                    <span className="font-semibold text-white/95">{recipientLabel}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {renderGiftThumbnail(combo.giftIcon, giftLabel, 'w-7 h-7', 'text-lg')}
                  <span
                    key={`${combo.id || combo.comboKey}-pulse-${pulseCount}`}
                    data-testid="room-combo-counter"
                    data-combo-tier={tierStyle.key}
                    className={`famo-combo-badge inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-black tracking-tight ${tierStyle.badgeClass}`}
                    style={{
                      animation: reducedMotion
                        ? 'none'
                        : 'famoComboPunch 320ms cubic-bezier(0.34, 1.56, 0.64, 1)',
                    }}
                  >
                    ×{quantity}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
