import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ROOM_EMOJIS } from '@/lib/roomEmojis';
import { RoomEmojiAsset } from '@/components/room/RoomChat';
import {
  FALLBACK_AVATAR,
  PLAYER_COLORS,
  getPlayerColorIndex,
} from '@/components/room/ludoUtils';

export const LUDO_EMOJI_IDS = [
  'fist',
  'bottle',
  'kissing',
  'kiss',
  'alarm_clock',
  'clinking',
  'clap',
  'dancer',
  'donkey',
  'laughing',
  'running',
  'money_face',
];

export const LUDO_EMOJIS = LUDO_EMOJI_IDS
  .map((id) => ROOM_EMOJIS.find((e) => e.id === id))
  .filter(Boolean);

const SPARKLE_ANGLES = [0, 60, 120, 180, 240, 300];
const SPARKLE_COLORS = ['#fde047', '#fb7185', '#38bdf8', '#34d399', '#fbbf24', '#c084fc'];

function resolveEmojiEntry(emojiInput) {
  if (!emojiInput) return null;
  if (typeof emojiInput === 'object' && emojiInput.src) return emojiInput;
  const id = typeof emojiInput === 'object' ? emojiInput.id : String(emojiInput);
  return (
    LUDO_EMOJIS.find((e) => e.id === id) ||
    ROOM_EMOJIS.find((e) => e.id === id) ||
    null
  );
}

function getAnchorMap(anchorRefs) {
  if (!anchorRefs) return {};
  if (anchorRefs.current && typeof anchorRefs.current === 'object') {
    return anchorRefs.current;
  }
  return typeof anchorRefs === 'object' ? anchorRefs : {};
}

function getSafeCenter(el, stageRect) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return null;
  const rect = el.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0 && rect.left === 0 && rect.top === 0)) {
    return null;
  }
  return {
    x: rect.left + rect.width / 2 - stageRect.left,
    y: rect.top + rect.height / 2 - stageRect.top,
  };
}

/**
 * Parabolic flying emoji overlay rendered above the Ludo board.
 * Each effect item: { id, emoji, senderUserId, targetUserId, isAll?, spreadIndex?, spreadTotal? }
 */
export function LudoEmojiStage({
  effects = [],
  anchorRefs = null,
  stageRef = null,
  className = '',
}) {
  const internalStageRef = useRef(null);
  const resolvedRef = stageRef || internalStageRef;

  const computedFlights = useMemo(() => {
    const list = Array.isArray(effects) ? effects : [];
    if (!list.length) return [];

    const stageEl = resolvedRef?.current;
    const rawStageRect =
      stageEl && typeof stageEl.getBoundingClientRect === 'function'
        ? stageEl.getBoundingClientRect()
        : null;
    const stageRect =
      rawStageRect && rawStageRect.width > 0 && rawStageRect.height > 0
        ? rawStageRect
        : { left: 0, top: 0, width: 320, height: 320 };

    const anchors = getAnchorMap(anchorRefs);
    const centerX = stageRect.width * 0.5;
    const centerY = stageRect.height * 0.5;

    return list
      .map((item, idx) => {
        const em = resolveEmojiEntry(item?.emoji);
        if (!em) return null;

        const senderEl = anchors[String(item.senderUserId || '')];
        const isAllBroadcast =
          String(item.targetUserId || '') === 'all' || Boolean(item.isAll);
        const targetEl = !isAllBroadcast
          ? anchors[String(item.targetUserId || '')]
          : null;

        const start = getSafeCenter(senderEl, stageRect) || {
          x: centerX,
          y: stageRect.height * 0.88,
        };

        let end;
        if (isAllBroadcast) {
          const total = Math.max(1, Number(item.spreadTotal || 1));
          const spreadIdx = Number.isFinite(Number(item.spreadIndex))
            ? Number(item.spreadIndex)
            : idx;
          if (total === 1) {
            end = { x: centerX, y: centerY };
          } else {
            const angle = (spreadIdx / total) * Math.PI * 2 - Math.PI / 2;
            const spreadR = Math.min(stageRect.width, stageRect.height) * 0.22;
            end = {
              x: centerX + Math.cos(angle) * spreadR,
              y: centerY + Math.sin(angle) * spreadR,
            };
          }
        } else {
          end = getSafeCenter(targetEl, stageRect) || {
            x: centerX,
            y: stageRect.height * 0.22,
          };
        }

        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const dist = Math.hypot(dx, dy);
        const safeMaxY = Math.max(48, stageRect.height - 48);
        const rawMidY = start.y + dy * 0.5 - Math.min(64, Math.max(24, dist * 0.16));
        const clampedMidY = Math.max(48, Math.min(safeMaxY, rawMidY));
        const arcY = clampedMidY - start.y;
        const rawLaunchY = start.y + dy * 0.14 - 10;
        const clampedLaunchY = Math.max(40, Math.min(Math.max(40, stageRect.height - 40), rawLaunchY));
        const launchY = clampedLaunchY - start.y;

        return {
          id: item.id || `${item.senderUserId}-${item.targetUserId}-${idx}`,
          em,
          startX: start.x,
          startY: start.y,
          endX: end.x,
          endY: end.y,
          dx,
          dy,
          midDx: dx * 0.5,
          arcY,
          launchY,
        };
      })
      .filter(Boolean);
  }, [effects, anchorRefs, resolvedRef]);

  return (
    <div
      ref={resolvedRef}
      data-testid="ludo-emoji-stage"
      className={`pointer-events-none absolute inset-0 z-40 overflow-visible ${className}`.trim()}
      aria-hidden="true"
    >
      <style>{`
        @keyframes ludoEmojiArcFlight {
          0% {
            opacity: 0;
            transform: translate(-50%, -50%) translate3d(0px, 0px, 0) scale(0.35) rotate(-14deg);
          }
          14% {
            opacity: 1;
            transform: translate(-50%, -50%) translate3d(calc(var(--dx) * 0.14), var(--launch-y), 0) scale(1.18) rotate(10deg);
          }
          36% {
            opacity: 1;
            transform: translate(-50%, -50%) translate3d(var(--mid-dx), var(--arc-y), 0) scale(1.06) rotate(-8deg);
          }
          56% {
            opacity: 1;
            transform: translate(-50%, -50%) translate3d(var(--dx), var(--dy), 0) scale(1.22) rotate(6deg);
          }
          68% {
            opacity: 1;
            transform: translate(-50%, -50%) translate3d(var(--dx), var(--dy), 0) scale(0.96) rotate(0deg);
          }
          86% {
            opacity: 1;
            transform: translate(-50%, -50%) translate3d(var(--dx), var(--dy), 0) scale(1.04) rotate(0deg);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -50%) translate3d(var(--dx), calc(var(--dy) - 10px), 0) scale(0.84) rotate(0deg);
          }
        }
        @keyframes ludoEmojiImpactRing {
          0% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(0.3);
          }
          18% {
            opacity: 0.95;
            transform: translate(-50%, -50%) scale(0.92);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(1.75);
          }
        }
        @keyframes ludoEmojiSparkDot {
          0% {
            opacity: 0;
            transform: translate(-50%, -50%) translate3d(0px, 0px, 0) scale(0.4);
          }
          22% {
            opacity: 1;
            transform: translate(-50%, -50%) translate3d(calc(var(--sx) * 0.65), calc(var(--sy) * 0.65), 0) scale(1.1);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -50%) translate3d(var(--sx), var(--sy), 0) scale(0.35);
          }
        }
      `}</style>

      {computedFlights.map((flight) => (
        <React.Fragment key={flight.id}>
          {/* Parabolic flying emoji */}
          <div
            data-testid="ludo-flying-emoji"
            className="pointer-events-none absolute"
            style={{
              left: `${flight.startX.toFixed(1)}px`,
              top: `${flight.startY.toFixed(1)}px`,
              '--dx': `${flight.dx.toFixed(1)}px`,
              '--dy': `${flight.dy.toFixed(1)}px`,
              '--mid-dx': `${flight.midDx.toFixed(1)}px`,
              '--arc-y': `${flight.arcY.toFixed(1)}px`,
              '--launch-y': `${flight.launchY.toFixed(1)}px`,
              animation: 'ludoEmojiArcFlight 2.2s cubic-bezier(0.22, 0.85, 0.36, 1) forwards',
              willChange: 'transform, opacity',
            }}
          >
            <RoomEmojiAsset
              src={flight.em.src}
              alt={flight.em.label}
              className="w-14 h-14 object-contain"
              style={{ transform: flight.em.flip ? 'scaleX(-1)' : undefined }}
              loop={false}
            />
          </div>

          {/* Landing impact burst ring + 6 radiating vector sparkle dots */}
          <div
            className="pointer-events-none absolute"
            style={{
              left: `${flight.endX.toFixed(1)}px`,
              top: `${flight.endY.toFixed(1)}px`,
            }}
          >
            <svg
              width="72"
              height="72"
              viewBox="-36 -36 72 72"
              className="pointer-events-none overflow-visible"
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                opacity: 0,
                animation: 'ludoEmojiImpactRing 620ms ease-out 1.15s forwards',
                willChange: 'transform, opacity',
              }}
            >
              <circle
                cx="0"
                cy="0"
                r="22"
                fill="rgba(251,191,36,0.16)"
                stroke="#fde047"
                strokeWidth="2.8"
              />
              <circle
                cx="0"
                cy="0"
                r="30"
                fill="none"
                stroke="#fb7185"
                strokeWidth="1.8"
                strokeDasharray="6 6"
              />
            </svg>

            {SPARKLE_ANGLES.map((deg, sIdx) => {
              const rad = (deg * Math.PI) / 180;
              const sx = Math.cos(rad) * 34;
              const sy = Math.sin(rad) * 34;
              return (
                <svg
                  key={deg}
                  width="10"
                  height="10"
                  viewBox="0 0 10 10"
                  className="pointer-events-none"
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    opacity: 0,
                    '--sx': `${sx.toFixed(1)}px`,
                    '--sy': `${sy.toFixed(1)}px`,
                    animation: 'ludoEmojiSparkDot 560ms ease-out 1.16s forwards',
                    willChange: 'transform, opacity',
                  }}
                >
                  <circle cx="5" cy="5" r="3.6" fill={SPARKLE_COLORS[sIdx % SPARKLE_COLORS.length]} />
                </svg>
              );
            })}
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * Clean non-blurred dark royal emoji picker popover with target avatar chips,
 * "All" broadcast toggle, and 800ms send cooldown.
 */
export function LudoEmojiPickerButton({
  players = [],
  viewerUserId = null,
  maxPlayers = 4,
  initialTargetUserId = null,
  onSendEmoji,
  disabled = false,
  cooldownMs = 800,
  compact = false,
  popoverPlacement = 'top',
  open: controlledOpen,
  onOpenChange,
  className = '',
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n?.dir?.() === 'rtl';
  const containerRef = useRef(null);
  const cooldownTimerRef = useRef(null);

  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = typeof controlledOpen === 'boolean';
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const setOpenState = (next) => {
    const val = typeof next === 'function' ? next(isOpen) : next;
    if (!isControlled) setInternalOpen(val);
    onOpenChange?.(val);
  };

  const targetPlayers = useMemo(() => {
    const list = Array.isArray(players) ? players : [];
    return list.filter(
      (p) => p && !p.refunded_at && String(p.user_id) !== String(viewerUserId)
    );
  }, [players, viewerUserId]);

  const [selectedTarget, setSelectedTarget] = useState(() => {
    if (initialTargetUserId) return String(initialTargetUserId);
    return targetPlayers[0] ? String(targetPlayers[0].user_id) : 'all';
  });
  const [coolingDown, setCoolingDown] = useState(false);

  useEffect(() => {
    if (initialTargetUserId) {
      setSelectedTarget(String(initialTargetUserId));
    }
  }, [initialTargetUserId]);

  useEffect(() => {
    if (selectedTarget === 'all') return;
    const stillPresent = targetPlayers.some((p) => String(p.user_id) === String(selectedTarget));
    if (!stillPresent) {
      setSelectedTarget(targetPlayers[0] ? String(targetPlayers[0].user_id) : 'all');
    }
  }, [targetPlayers, selectedTarget]);

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpenState(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setOpenState(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePickEmoji = (em) => {
    if (disabled || coolingDown || !em) return;
    const target = selectedTarget || 'all';
    onSendEmoji?.(target, em);
    setOpenState(false);

    setCoolingDown(true);
    if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = setTimeout(() => {
      setCoolingDown(false);
      cooldownTimerRef.current = null;
    }, Math.max(0, Number(cooldownMs) || 800));
  };

  const buttonTitle = t('s2.ludoGame.sendEmoji', { defaultValue: 'Send reaction' });
  const allLabel = t('s2.ludoGame.sendToAll', { defaultValue: 'All' });
  const popoverVerticalClass =
    popoverPlacement === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2';
  const popoverAlignClass = isRtl ? 'left-0' : 'right-0';

  return (
    <div ref={containerRef} className={`relative inline-flex shrink-0 ${className}`.trim()}>
      <button
        type="button"
        data-testid="ludo-emoji-picker-btn"
        disabled={disabled || coolingDown}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled || coolingDown) return;
          setOpenState((v) => !v);
        }}
        title={buttonTitle}
        aria-label={buttonTitle}
        aria-expanded={isOpen}
        className={`relative inline-flex items-center justify-center rounded-xl border border-amber-400/35 bg-slate-900/95 text-amber-300 shadow-md transition active:scale-95 hover:border-amber-300/70 hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed ${
          compact ? 'w-9 h-9' : 'w-11 h-11'
        }`}
      >
        <svg viewBox="0 0 24 24" className={compact ? 'w-5 h-5' : 'w-6 h-6'} aria-hidden="true">
          <circle cx="12" cy="12" r="9.2" fill="#f59e0b" fillOpacity="0.18" stroke="#fbbf24" strokeWidth="1.8" />
          <circle cx="9" cy="10" r="1.35" fill="#fef08a" />
          <circle cx="15" cy="10" r="1.35" fill="#fef08a" />
          <path
            d="M 8.4 13.8 C 9.4 16 14.6 16 15.6 13.8"
            fill="none"
            stroke="#fef08a"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path d="M 19.2 3.2 L 19.9 5 L 21.7 5.7 L 19.9 6.4 L 19.2 8.2 L 18.5 6.4 L 16.7 5.7 L 18.5 5 Z" fill="#fde047" />
        </svg>
      </button>

      {isOpen ? (
        <div
          data-testid="ludo-emoji-picker-popover"
          dir={isRtl ? 'rtl' : 'ltr'}
          className={`absolute ${popoverVerticalClass} ${popoverAlignClass} z-[120] w-[268px] max-w-[calc(100vw-24px)] rounded-2xl border border-amber-400/30 bg-slate-950 p-2.5 shadow-2xl`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Target selector chips: All + individual opponents */}
          <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
            <button
              type="button"
              data-testid="ludo-emoji-target-all"
              onClick={() => setSelectedTarget('all')}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition ${
                selectedTarget === 'all'
                  ? 'border-amber-300 bg-amber-500/25 text-amber-100'
                  : 'border-white/15 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {allLabel}
            </button>

            {targetPlayers.map((p) => {
              const uid = String(p.user_id);
              const isSelected = selectedTarget === uid;
              const colorIdx = getPlayerColorIndex(p, maxPlayers);
              const shortName = String(p.name || 'Player').trim().split(/\s+/)[0].slice(0, 8);
              return (
                <button
                  key={uid}
                  type="button"
                  data-testid={`ludo-emoji-target-${uid}`}
                  onClick={() => setSelectedTarget(uid)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2 text-[11px] font-bold transition ${
                    isSelected
                      ? 'border-amber-300 bg-slate-800 text-white'
                      : 'border-white/15 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <img
                    src={p.avatar_url || FALLBACK_AVATAR}
                    alt={shortName}
                    className="h-5 w-5 rounded-full object-cover"
                    style={{ border: `1.5px solid ${PLAYER_COLORS[colorIdx]}` }}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_AVATAR;
                    }}
                  />
                  <span className="max-w-[56px] truncate">{shortName}</span>
                </button>
              );
            })}
          </div>

          {/* 12 Ludo Emoji Grid */}
          <div className="grid grid-cols-4 gap-1.5">
            {LUDO_EMOJIS.map((em) => {
              const label = t(`s2.ludoGame.emoji_${em.id}`, { defaultValue: em.label });
              return (
                <button
                  key={em.id}
                  type="button"
                  data-testid={`ludo-emoji-option-${em.id}`}
                  onClick={() => handlePickEmoji(em)}
                  title={label}
                  aria-label={label}
                  className="flex h-12 w-full items-center justify-center rounded-xl border border-white/10 bg-slate-900/90 transition hover:border-amber-400/45 hover:bg-slate-800 active:scale-90"
                >
                  <RoomEmojiAsset
                    src={em.src}
                    alt={label}
                    className="w-10 h-10 object-contain pointer-events-none"
                    style={{ transform: em.flip ? 'scaleX(-1)' : undefined }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default LudoEmojiStage;
