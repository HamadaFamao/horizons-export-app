import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Clock, Coins, Gem, Lock, Sparkles, Star } from 'lucide-react';
import { SeasonalSymbolIcon } from './symbols';

const SCRATCH_THRESHOLD = 0.45;

let sharedAudioCtx = null;

function getSafeAudioContext() {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playScratchRustle(isMuted) {
  if (isMuted) return;
  try {
    const ctx = getSafeAudioContext();
    if (!ctx) return;
    const bufferSize = Math.floor(ctx.sampleRate * 0.045);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1900;
    filter.Q.value = 1.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.025, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.045);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  } catch {
    // WebAudio may be blocked by browser policy; never fail scratching.
  }
}

function playRevealChime(isMuted, isWinner = false) {
  if (isMuted) return;
  try {
    const ctx = getSafeAudioContext();
    if (!ctx) return;
    const notes = isWinner ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25];
    const now = ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isWinner ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);

      gain.gain.setValueAtTime(0.001, now + idx * 0.065);
      gain.gain.linearRampToValueAtTime(isWinner ? 0.055 : 0.038, now + idx * 0.065 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.26);
    });
  } catch {
    // Ignore blocked audio contexts cleanly.
  }
}

function getWinningCornerValue(corners, instantWinAmount) {
  if (!Array.isArray(corners) || corners.length < 3) return null;
  const counts = new Map();
  corners.forEach((raw) => {
    const n = Number(raw);
    if (Number.isFinite(n)) {
      counts.set(n, (counts.get(n) || 0) + 1);
    }
  });
  const target = Number(instantWinAmount || 0);
  if (target > 0 && (counts.get(target) || 0) >= 3) {
    return target;
  }
  for (const [val, count] of counts.entries()) {
    if (count >= 3 && val > 0) return val;
  }
  return null;
}

function paintMetallicFoil(canvas, { day, themePreset, isRamadanLastTen, scratchPrompt, isRtl }) {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(120, Math.round(rect.width || 170));
  const height = Math.max(120, Math.round(rect.height || 176));
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;

  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  const grad = ctx.createLinearGradient(0, 0, width, height);
  if (isRamadanLastTen || themePreset === 'ramadan_lanterns') {
    if (isRamadanLastTen) {
      grad.addColorStop(0, '#c88f18');
      grad.addColorStop(0.32, '#fef08a');
      grad.addColorStop(0.6, '#d69e2e');
      grad.addColorStop(0.84, '#fde68a');
      grad.addColorStop(1, '#a97014');
    } else {
      grad.addColorStop(0, '#a67c32');
      grad.addColorStop(0.35, '#eed284');
      grad.addColorStop(0.68, '#b98d3e');
      grad.addColorStop(1, '#8c6420');
    }
  } else {
    grad.addColorStop(0, '#9db2cc');
    grad.addColorStop(0.3, '#eef4fb');
    grad.addColorStop(0.62, '#b8cae0');
    grad.addColorStop(0.86, '#f6f9fd');
    grad.addColorStop(1, '#8ea6c4');
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle metallic brushed foil grain lines
  ctx.lineWidth = 1;
  for (let y = 4; y < height; y += 5) {
    ctx.strokeStyle = y % 10 === 0 ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.06)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y - 6);
    ctx.stroke();
  }

  // Festive inner metallic frame
  ctx.strokeStyle =
    isRamadanLastTen || themePreset === 'ramadan_lanterns'
      ? 'rgba(120, 53, 15, 0.34)'
      : 'rgba(30, 58, 95, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(7, 7, width - 14, height - 14);

  // Decorative corner sparkle dots
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  [
    [16, height - 16],
    [width - 16, height - 16],
    [width - 18, 20],
  ].forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Day badge pill inside foil
  const badgeW = 34;
  const badgeH = 22;
  const badgeX = isRtl ? width - badgeW - 11 : 11;
  const badgeY = 11;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 11);
    ctx.fill();
  } else {
    ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
  }
  ctx.fillStyle = '#fef9c3';
  ctx.font = '700 11px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(day).padStart(2, '0'), badgeX + badgeW / 2, badgeY + badgeH / 2 + 0.5);

  // Central "SCRATCH" / "اخدش" label
  ctx.fillStyle =
    isRamadanLastTen || themePreset === 'ramadan_lanterns' ? '#451a03' : '#13284a';
  ctx.font = '800 15px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(scratchPrompt, width / 2, height / 2 + 2);

  // Micro sparkle line beneath prompt
  ctx.fillStyle =
    isRamadanLastTen || themePreset === 'ramadan_lanterns'
      ? 'rgba(120, 53, 15, 0.72)'
      : 'rgba(19, 40, 74, 0.65)';
  ctx.font = '700 10px Inter, system-ui, sans-serif';
  ctx.fillText('✦  ✦  ✦', width / 2, height / 2 + 22);
}

function measureErasedRatio(canvas) {
  if (!canvas || !canvas.width || !canvas.height) return 0;
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0;
    const { width, height } = canvas;
    const { data } = ctx.getImageData(0, 0, width, height);
    const step = Math.max(4, Math.floor(Math.min(width, height) / 28));
    let sampled = 0;
    let erased = 0;
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const idx = (y * width + x) * 4 + 3;
        sampled += 1;
        if (data[idx] < 128) erased += 1;
      }
    }
    return sampled > 0 ? erased / sampled : 0;
  } catch {
    return 0;
  }
}

export default function ScratchWindowCanvas({
  day,
  status = 'ready',
  unlockDate = '',
  isRamadanLastTen = false,
  themePreset = 'winter_advent',
  cardTier = 'premium',
  corners = [],
  instantWinAmount = 0,
  symbolKey = 'seasonal_spark',
  symbolImageUrl = '',
  symbolLabel = '',
  isMuted = false,
  isBusy = false,
  isDemo = false,
  onReveal,
}) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language?.startsWith('ar');
  const isRtl = i18n.dir() === 'rtl' || isAr;
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const canvasRef = useRef(null);
  const isDrawingRef = useRef(false);
  const lastPtRef = useRef(null);
  const moveTickRef = useRef(0);
  const lastSoundRef = useRef(0);
  const revealTriggeredRef = useRef(false);
  const prevStatusRef = useRef(status);

  const [scratchedPercent, setScratchedPercent] = useState(0);
  const [revealing, setRevealing] = useState(false);

  const isScratched = status === 'scratched';
  const isReady = status === 'ready';
  const isLocked = status === 'locked';
  const isExpired = status === 'expired';

  const scratchPrompt = t('s3.seasonal.window.scratchPrompt', {
    defaultValue: isAr ? 'اخدش' : 'SCRATCH',
  });

  const winningCornerVal = useMemo(
    () => getWinningCornerValue(corners, instantWinAmount),
    [corners, instantWinAmount]
  );

  const hasInstantWin = isScratched && Number(instantWinAmount || 0) > 0;
  const isLoyaltyCard = cardTier === 'loyalty_free';

  // Reset internal reveal guard whenever window switches back to ready (e.g. demo reset or card switch)
  useEffect(() => {
    if (status === 'ready') {
      revealTriggeredRef.current = false;
      setRevealing(false);
      setScratchedPercent(0);
    }
  }, [status, day, cardTier]);

  // Play winner chime when a real card finishes revealing via server RPC
  useEffect(() => {
    if (prevStatusRef.current !== 'scratched' && status === 'scratched') {
      playRevealChime(isMuted, Number(instantWinAmount || 0) > 0);
    }
    prevStatusRef.current = status;
  }, [status, instantWinAmount, isMuted]);

  const paintFoil = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !isReady) return;
    paintMetallicFoil(canvas, {
      day,
      themePreset,
      isRamadanLastTen,
      scratchPrompt,
      isRtl,
    });
  }, [day, isRamadanLastTen, isReady, isRtl, scratchPrompt, themePreset]);

  useEffect(() => {
    if (!isReady) return undefined;
    paintFoil();

    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      if (!isDrawingRef.current && !revealTriggeredRef.current) {
        paintFoil();
      }
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [isReady, paintFoil]);

  const triggerReveal = useCallback(async () => {
    if (!isReady || revealTriggeredRef.current || isBusy) return;
    revealTriggeredRef.current = true;
    setRevealing(true);
    setScratchedPercent(100);

    if (isDemo) {
      playRevealChime(isMuted, Number(instantWinAmount || 0) > 0);
    } else {
      playRevealChime(isMuted, false);
    }

    try {
      const ok = await onReveal?.(day);
      if (ok === false) {
        revealTriggeredRef.current = false;
        setRevealing(false);
        setScratchedPercent(0);
        paintFoil();
      }
    } catch {
      revealTriggeredRef.current = false;
      setRevealing(false);
      setScratchedPercent(0);
      paintFoil();
    }
  }, [day, instantWinAmount, isBusy, isDemo, isMuted, isReady, onReveal, paintFoil]);

  const eraseStroke = useCallback(
    (clientX, clientY, isStart = false) => {
      const canvas = canvasRef.current;
      if (!canvas || !isReady || revealTriggeredRef.current) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const width = Math.max(120, rect.width || 170);
      const height = Math.max(120, rect.height || 176);
      const dpr = canvas.width / width || 1;
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'destination-out';
      const brush = Math.max(24, Math.min(width, height) * 0.19);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = brush;

      if (!isStart && lastPtRef.current) {
        ctx.beginPath();
        ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, brush * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      lastPtRef.current = { x, y };

      const now = Date.now();
      if (now - lastSoundRef.current > 95) {
        lastSoundRef.current = now;
        playScratchRustle(isMuted);
      }

      moveTickRef.current += 1;
      if (moveTickRef.current % 5 === 0) {
        const ratio = measureErasedRatio(canvas);
        setScratchedPercent(Math.round(ratio * 100));
        if (ratio >= SCRATCH_THRESHOLD) {
          void triggerReveal();
        }
      }
    },
    [isMuted, isReady, triggerReveal]
  );

  const handlePointerDown = (e) => {
    if (!isReady || revealTriggeredRef.current || isBusy) return;
    e.preventDefault();
    isDrawingRef.current = true;
    moveTickRef.current = 0;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore unsupported pointer capture
    }
    eraseStroke(e.clientX, e.clientY, true);
  };

  const handlePointerMove = (e) => {
    if (!isDrawingRef.current || !isReady || revealTriggeredRef.current) return;
    e.preventDefault();
    eraseStroke(e.clientX, e.clientY, false);
  };

  const finishStroke = (e) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPtRef.current = null;
    try {
      e?.currentTarget?.releasePointerCapture?.(e.pointerId);
    } catch {
      // Ignore
    }
    const canvas = canvasRef.current;
    if (canvas && !revealTriggeredRef.current) {
      const ratio = measureErasedRatio(canvas);
      setScratchedPercent(Math.round(ratio * 100));
      if (ratio >= SCRATCH_THRESHOLD) {
        void triggerReveal();
      }
    }
  };

  const cornerPositions = ['tl', 'tr', 'bl', 'br'];

  return (
    <article
      className={[
        'seasonal-window',
        `seasonal-window--${status}`,
        isRamadanLastTen ? 'seasonal-window--last-ten' : '',
        hasInstantWin ? 'seasonal-window--winner' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={t('s3.seasonal.window.ariaLabel', {
        day,
        defaultValue: `Day ${day}`,
      })}
    >
      <div
        className={[
          'seasonal-window-stage',
          isRamadanLastTen ? 'seasonal-window-stage--ramadan-last-ten' : '',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div className="seasonal-window-underlay">
          {isScratched || (isDemo && corners.length === 4) ? (
            <>
              {cornerPositions.map((pos, idx) => {
                const rawVal = corners[idx];
                const numVal = Number(rawVal || 0);
                const isMatch = winningCornerVal !== null && numVal === winningCornerVal;
                return (
                  <span
                    key={pos}
                    dir="ltr"
                    className={`seasonal-corner seasonal-corner--${pos}${
                      isMatch ? ' seasonal-corner--match' : ''
                    }`}
                  >
                    {numVal > 0 ? (
                      <span className="inline-flex items-center gap-0.5">
                        <span>{numVal.toLocaleString(locale)}</span>
                        {isLoyaltyCard ? (
                          <Gem
                            size={10}
                            aria-hidden="true"
                            className={isMatch ? 'text-current shrink-0' : 'text-emerald-600 dark:text-emerald-300 shrink-0'}
                          />
                        ) : (
                          <Coins
                            size={10}
                            aria-hidden="true"
                            className={isMatch ? 'text-current shrink-0' : 'text-amber-600 dark:text-amber-300 shrink-0'}
                          />
                        )}
                      </span>
                    ) : (
                      '—'
                    )}
                  </span>
                );
              })}
              <div className="seasonal-center-symbol">
                <SeasonalSymbolIcon
                  symbolKey={symbolKey || 'seasonal_spark'}
                  imageUrl={symbolImageUrl}
                  size={44}
                  alt={symbolLabel || ''}
                />
                <span className="seasonal-symbol-label">
                  {symbolLabel || t('s3.seasonal.window.symbolFallback', { defaultValue: 'Spark' })}
                </span>
              </div>
            </>
          ) : isReady ? (
            <div className="seasonal-mystery-underlay" aria-hidden="true">
              <Sparkles size={24} />
              <span>
                {revealing || isBusy
                  ? t('s3.seasonal.window.revealing', { defaultValue: 'Revealing...' })
                  : t('s3.seasonal.window.mysteryHint', { defaultValue: 'Scratch foil' })}
              </span>
            </div>
          ) : null}
        </div>

        {isReady && !revealing && (
          <canvas
            ref={canvasRef}
            className="seasonal-foil-canvas"
            style={{ touchAction: 'none' }}
            role="img"
            aria-label={t('s3.seasonal.window.foilAria', {
              day,
              defaultValue: `Scratchable metallic foil for day ${day}`,
            })}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
          />
        )}

        {isLocked && (
          <div className="seasonal-locked-overlay">
            <span className="seasonal-day-chip">{String(day).padStart(2, '0')}</span>
            <Lock size={19} aria-hidden="true" />
            <span className="text-[11px] font-semibold">
              {unlockDate ||
                t('s3.seasonal.window.lockedLabel', { defaultValue: 'Locked' })}
            </span>
          </div>
        )}

        {isExpired && (
          <div className="seasonal-locked-overlay">
            <span className="seasonal-day-chip">{String(day).padStart(2, '0')}</span>
            <Clock size={19} aria-hidden="true" />
            <span className="text-[11px] font-semibold">
              {t('s3.seasonal.window.expiredLabel', { defaultValue: 'Closed' })}
            </span>
          </div>
        )}
      </div>

      <div className="seasonal-window-foot">
        {isReady ? (
          <button
            type="button"
            className="seasonal-quick-reveal-btn"
            disabled={revealing || isBusy}
            onClick={() => void triggerReveal()}
            aria-label={t('s3.seasonal.window.quickRevealAria', {
              day,
              defaultValue: `Quick reveal day ${day}`,
            })}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>
              {revealing || isBusy
                ? t('s3.seasonal.window.revealing', { defaultValue: 'Revealing...' })
                : scratchedPercent > 0
                  ? `${t('s3.seasonal.window.quickReveal', { defaultValue: 'Quick Reveal' })} (${scratchedPercent}%)`
                  : t('s3.seasonal.window.quickReveal', { defaultValue: 'Quick Reveal' })}
            </span>
          </button>
        ) : isScratched ? (
          <div className="flex items-center justify-between gap-1.5 w-full text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={13} aria-hidden="true" />
              <span>#{String(day).padStart(2, '0')}</span>
            </span>
            {hasInstantWin ? (
              <span
                dir="ltr"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
              >
                <Star size={11} aria-hidden="true" />
                <span>+{Number(instantWinAmount).toLocaleString(locale)}</span>
                {isLoyaltyCard ? (
                  <Gem size={11} aria-hidden="true" className="text-emerald-600 dark:text-emerald-300" />
                ) : (
                  <Coins size={11} aria-hidden="true" className="text-amber-600 dark:text-amber-300" />
                )}
              </span>
            ) : isRamadanLastTen ? (
              <span className="seasonal-last-ten-tag">
                <Star size={11} aria-hidden="true" />
                {t('s3.seasonal.window.lastTenBadge', { defaultValue: 'Last 10 Nights' })}
              </span>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                {t('s3.seasonal.window.openedLabel', { defaultValue: 'Opened' })}
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-1.5 w-full text-[11px] text-muted-foreground">
            <span>#{String(day).padStart(2, '0')}</span>
            {isRamadanLastTen ? (
              <span className="seasonal-last-ten-tag">
                <Star size={11} aria-hidden="true" />
                {t('s3.seasonal.window.lastTenBadge', { defaultValue: 'Last 10 Nights' })}
              </span>
            ) : (
              <span>
                {isLocked
                  ? t('s3.seasonal.window.unlocksSoon', { defaultValue: 'Unlocks' })
                  : t('s3.seasonal.window.expiredLabel', { defaultValue: 'Closed' })}
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
