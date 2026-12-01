import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGiftAudio } from '@/contexts/GiftAudioContext';
import { isTrustedSoundUrl, playGiftSound } from '@/lib/giftSoundEngine';

let lottieLoaderPromise = null;
let cachedLottieComponent = null;

function loadLottieComponent() {
  if (cachedLottieComponent) {
    return Promise.resolve(cachedLottieComponent);
  }
  if (!lottieLoaderPromise) {
    lottieLoaderPromise = import('lottie-react')
      .then((mod) => {
        cachedLottieComponent = mod?.default || mod;
        return cachedLottieComponent;
      })
      .catch((err) => {
        lottieLoaderPromise = null;
        throw err;
      });
  }
  return lottieLoaderPromise;
}

const LOTTIE_BASE_WIDTH = 360;
const LOTTIE_BASE_HEIGHT = 400;
const IMPACT_ANCHOR_X_RATIO = 260 / LOTTIE_BASE_WIDTH;
const IMPACT_ANCHOR_Y_RATIO = 202 / LOTTIE_BASE_HEIGHT;
const MAX_SIMULTANEOUS_SEAT_TARGETS = 12;

const lottieJsonCache = new Map();
let activeSlapSoundHandle = null;

export function clearSeatSlapLottieCache() {
  lottieJsonCache.clear();
  try {
    activeSlapSoundHandle?.stop?.();
  } catch {
    // Ignore teardown errors in tests
  }
  activeSlapSoundHandle = null;
}

const SLAP_FALLBACK_KEYFRAMES = `
@keyframes famoSeatSlapFallback {
  0% {
    opacity: 0;
    transform: translate3d(-46px, 10px, 0) scale(0.82);
  }
  16% {
    opacity: 1;
    transform: translate3d(-8px, 0, 0) scale(0.98);
  }
  23% {
    opacity: 1;
    transform: translate3d(12px, 0, 0) scale(0.95);
  }
  29% {
    opacity: 1;
    transform: translate3d(-6px, 0, 0) scale(1);
  }
  35% {
    opacity: 1;
    transform: translate3d(12px, 0, 0) scale(0.95);
  }
  41% {
    opacity: 1;
    transform: translate3d(-6px, 0, 0) scale(1);
  }
  47% {
    opacity: 1;
    transform: translate3d(12px, 0, 0) scale(0.95);
  }
  53% {
    opacity: 1;
    transform: translate3d(-6px, 0, 0) scale(1);
  }
  58% {
    opacity: 1;
    transform: translate3d(12px, 0, 0) scale(0.95);
  }
  66% {
    opacity: 1;
    transform: translate3d(0, 0, 0) scale(1);
  }
  84% {
    opacity: 1;
    transform: translate3d(0, 26px, 0) scale(0.96);
  }
  100% {
    opacity: 0;
    transform: translate3d(0, 72px, 0) scale(0.9);
  }
}

@media (prefers-reduced-motion: reduce) {
  .famo-seat-slap-fallback-img {
    animation: none !important;
  }
}
`;

function cloneLottieData(data) {
  if (!data || typeof data !== 'object') return null;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(data);
    } catch {
      // Fallback below
    }
  }
  try {
    return JSON.parse(JSON.stringify(data));
  } catch {
    return { ...data };
  }
}

function loadLottieJson(url) {
  if (!url) return Promise.reject(new Error('missing_lottie_url'));
  const cached = lottieJsonCache.get(url);
  if (cached && cached.data) {
    return Promise.resolve(cached.data);
  }
  if (cached && cached.promise) {
    return cached.promise;
  }
  const promise = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error('lottie_fetch_failed');
      return res.json();
    })
    .then((data) => {
      lottieJsonCache.set(url, { data });
      return data;
    })
    .catch((err) => {
      lottieJsonCache.delete(url);
      throw err;
    });
  lottieJsonCache.set(url, { promise });
  return promise;
}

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

function uniqueStringIds(values) {
  const seen = new Set();
  const out = [];
  for (const val of values || []) {
    if (val === null || val === undefined || val === '') continue;
    const str = String(val);
    if (!seen.has(str)) {
      seen.add(str);
      out.push(str);
    }
  }
  return out;
}

/**
 * Resolve responsive, resize-aware overlay frames anchored to each seated recipient's avatar.
 */
export function computeSeatSlapLayout({
  recipientIds = [],
  micSeatRefs,
  viewportWidth,
  viewportHeight,
}) {
  const vw = Math.max(
    1,
    Number(viewportWidth) ||
      (typeof document !== 'undefined' ? document.documentElement?.clientWidth : 0) ||
      (typeof window !== 'undefined' ? window.innerWidth : 0) ||
      390
  );
  const vh = Math.max(
    1,
    Number(viewportHeight) ||
      (typeof document !== 'undefined' ? document.documentElement?.clientHeight : 0) ||
      (typeof window !== 'undefined' ? window.innerHeight : 0) ||
      844
  );

  const uniqueIds = uniqueStringIds(recipientIds).slice(0, MAX_SIMULTANEOUS_SEAT_TARGETS);
  const resolved = [];

  for (const uid of uniqueIds) {
    let seatEl = micSeatRefs?.current?.[uid];
    if (
      (!seatEl ||
        (seatEl.isConnected === false) ||
        typeof seatEl.getBoundingClientRect !== 'function' ||
        seatEl.getBoundingClientRect().width <= 0) &&
      typeof document !== 'undefined' &&
      typeof document.querySelector === 'function'
    ) {
      const escapedUid = uid.replace(/"/g, '\\"');
      seatEl = document.querySelector(`[data-seat-user-id="${escapedUid}"]`);
    }
    if (!seatEl || typeof seatEl.getBoundingClientRect !== 'function') {
      continue;
    }
    const avatarEl =
      typeof seatEl.querySelector === 'function'
        ? seatEl.querySelector('[data-seat-avatar="true"]') || seatEl.querySelector('img') || seatEl
        : seatEl;
    const avatarRect =
      typeof avatarEl.getBoundingClientRect === 'function'
        ? avatarEl.getBoundingClientRect()
        : seatEl.getBoundingClientRect();
    const seatRect = seatEl.getBoundingClientRect();
    if (!seatRect || seatRect.width <= 0 || seatRect.height <= 0) {
      continue;
    }

    const rect =
      avatarRect && avatarRect.width > 0 && avatarRect.height > 0 ? avatarRect : seatRect;
    const seatX = rect.left + rect.width / 2;
    const seatY = rect.top + rect.height / 2;

    const isDesktopViewport = vw >= 1024;
    const boxW = Math.round(
      isDesktopViewport
        ? Math.min(168, Math.max(116, Math.max(seatRect.width * 1.45, rect.width * 2.2)))
        : Math.min(
            216,
            Math.max(144, Math.min(vw * 0.46, Math.max(seatRect.width * 2.0, rect.width * 2.75)))
          )
    );
    const boxH = Math.round(boxW * (LOTTIE_BASE_HEIGHT / LOTTIE_BASE_WIDTH));
    const flipped = seatX < boxW * 0.62;
    const anchorX = flipped ? 1 - IMPACT_ANCHOR_X_RATIO : IMPACT_ANCHOR_X_RATIO;

    const rawLeft = seatX - boxW * anchorX;
    const rawTop = seatY - boxH * IMPACT_ANCHOR_Y_RATIO;
    const left = Math.round(Math.min(vw - boxW + 16, Math.max(-16, rawLeft)));
    const top = Math.round(Math.min(vh - boxH - 4, Math.max(4, rawTop)));

    resolved.push({
      uid,
      left,
      top,
      width: boxW,
      height: boxH,
      seatX,
      seatY,
      flipped,
      fallback: false,
    });
  }

  if (resolved.length === 0) {
    const boxW = Math.round(Math.min(208, Math.max(152, vw * 0.44)));
    const boxH = Math.round(boxW * (LOTTIE_BASE_HEIGHT / LOTTIE_BASE_WIDTH));
    const centerX = vw * 0.5;
    const centerY = vh * 0.38;
    resolved.push({
      uid: uniqueIds[0] || 'room',
      left: Math.round(centerX - boxW * IMPACT_ANCHOR_X_RATIO),
      top: Math.round(centerY - boxH * IMPACT_ANCHOR_Y_RATIO),
      width: boxW,
      height: boxH,
      seatX: centerX,
      seatY: centerY,
      flipped: false,
      fallback: true,
    });
  }

  return resolved;
}

function SeatSlapBurstRunner({
  burst,
  micSeatRefs,
  muted,
  reducedMotion,
  viewport,
  LottieComponent,
  lottieLoadFailed,
  onBurstComplete,
}) {
  const [lottieData, setLottieData] = useState(() => {
    const cached = burst.animationUrl ? lottieJsonCache.get(burst.animationUrl) : null;
    return cached?.data || null;
  });
  const [lottieFailed, setLottieFailed] = useState(() => !burst.animationUrl);

  const isMutedRef = useRef(Boolean(muted));
  isMutedRef.current = Boolean(muted);
  const doneRef = useRef(onBurstComplete);
  doneRef.current = onBurstComplete;
  const completedFlagRef = useRef(false);
  const audioStartedRef = useRef(false);
  const soundHandleRef = useRef(null);
  const finishedTargetsRef = useRef(new Set());
  const finishTimerRef = useRef(null);
  const [layoutTick, setLayoutTick] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      return undefined;
    }
    const rafId = window.requestAnimationFrame(() => setLayoutTick((n) => n + 1));
    return () => window.cancelAnimationFrame?.(rafId);
  }, [burst.id]);

  const targets = useMemo(
    () =>
      layoutTick >= 0
        ? computeSeatSlapLayout({
            recipientIds: burst.recipientIds,
            micSeatRefs,
            viewportWidth: viewport.width,
            viewportHeight: viewport.height,
          })
        : [],
    [burst.recipientIds, micSeatRefs, viewport.width, viewport.height, layoutTick]
  );

  const clonedAnimations = useMemo(() => {
    if (!lottieData) return [];
    return targets.map(() => cloneLottieData(lottieData));
  }, [lottieData, targets]);

  const stopBurstAudio = () => {
    const handle = soundHandleRef.current;
    if (handle) {
      try {
        handle.stop?.();
      } catch {
        // Ignore teardown errors
      }
      if (activeSlapSoundHandle === handle) {
        activeSlapSoundHandle = null;
      }
      soundHandleRef.current = null;
    }
  };

  const finishBurst = () => {
    if (completedFlagRef.current) return;
    completedFlagRef.current = true;
    clearTimeout(finishTimerRef.current);
    finishTimerRef.current = null;
    stopBurstAudio();
    doneRef.current?.(burst.id);
  };

  const ensureAudioSyncedStart = () => {
    if (completedFlagRef.current || audioStartedRef.current) return;
    audioStartedRef.current = true;
    if (!burst.playAudio) return;
    const candidate = burst.soundUrl || '';
    if (!isTrustedSoundUrl(candidate)) return;
    try {
      activeSlapSoundHandle?.stop?.();
    } catch {
      // Ignore prior sound stop errors
    }
    activeSlapSoundHandle = null;
    const handle = playGiftSound(candidate, {
      muted: isMutedRef.current,
      volume: 0.7,
    });
    soundHandleRef.current = handle;
    activeSlapSoundHandle = handle;
  };

  useEffect(() => {
    soundHandleRef.current?.setMuted?.(Boolean(muted));
  }, [muted]);

  useEffect(() => {
    let cancelled = false;
    const playMs = Math.max(Number(burst.durationMs) || 2000, 2000);
    if (!burst.animationUrl || reducedMotion) {
      setLottieFailed(true);
      ensureAudioSyncedStart();
      const ms = reducedMotion ? 900 : playMs;
      finishTimerRef.current = setTimeout(finishBurst, ms + 60);
      return () => {
        cancelled = true;
        clearTimeout(finishTimerRef.current);
        stopBurstAudio();
      };
    }

    // Wait up to 4s for Lottie JSON download, then reset timeout to full playback duration + buffer.
    finishTimerRef.current = setTimeout(finishBurst, playMs + 4000);

    loadLottieJson(burst.animationUrl)
      .then((data) => {
        if (cancelled || completedFlagRef.current) return;
        clearTimeout(finishTimerRef.current);
        finishTimerRef.current = setTimeout(finishBurst, playMs + 450);
        setLottieData(data);
        setLottieFailed(false);
      })
      .catch(() => {
        if (cancelled || completedFlagRef.current) return;
        clearTimeout(finishTimerRef.current);
        finishTimerRef.current = setTimeout(finishBurst, playMs + 100);
        setLottieFailed(true);
        ensureAudioSyncedStart();
      });

    return () => {
      cancelled = true;
      clearTimeout(finishTimerRef.current);
      stopBurstAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [burst.id]);

  useEffect(() => {
    if (lottieLoadFailed && !completedFlagRef.current) {
      ensureAudioSyncedStart();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lottieLoadFailed]);

  const handleTargetComplete = (targetIdx) => {
    finishedTargetsRef.current.add(targetIdx);
    if (finishedTargetsRef.current.size >= targets.length) {
      finishBurst();
    }
  };

  return targets.map((target, idx) => {
    const animData = clonedAnimations[idx];
    return (
      <div
        key={`${burst.id}-${target.uid}-${idx}`}
        data-testid="seat-slap-gift-item"
        data-recipient-id={target.uid}
        data-gift-code={burst.giftCode || ''}
        data-flipped={target.flipped ? 'true' : 'false'}
        data-play-audio={burst.playAudio ? 'true' : 'false'}
        data-fallback-position={target.fallback ? 'true' : 'false'}
        className="fixed pointer-events-none select-none"
        style={{
          left: `${target.left}px`,
          top: `${target.top}px`,
          width: `${target.width}px`,
          height: `${target.height}px`,
          transform: target.flipped ? 'scaleX(-1)' : undefined,
          transformOrigin: 'center center',
          filter: 'drop-shadow(0 3px 6px rgba(0, 0, 0, 0.34))',
        }}
      >
        {!lottieFailed && !lottieLoadFailed && LottieComponent && animData && !reducedMotion ? (
          <LottieComponent
            animationData={animData}
            autoplay
            loop={false}
            style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
            rendererSettings={{ preserveAspectRatio: 'xMidYMid meet' }}
            onDOMLoaded={() => {
              ensureAudioSyncedStart();
            }}
            onComplete={() => {
              handleTargetComplete(idx);
            }}
            onDataFailed={() => {
              setLottieFailed(true);
              ensureAudioSyncedStart();
            }}
          />
        ) : burst.fallbackIconUrl ? (
          <div className="w-full h-full flex items-center justify-center pointer-events-none">
            <img
              src={burst.fallbackIconUrl}
              alt=""
              draggable="false"
              className="famo-seat-slap-fallback-img w-[52%] h-[52%] object-contain"
              style={{
                animation: reducedMotion
                  ? undefined
                  : `famoSeatSlapFallback ${Math.max(Number(burst.durationMs) || 2000, 2000)}ms cubic-bezier(0.22, 1, 0.36, 1) forwards`,
              }}
            />
          </div>
        ) : null}
      </div>
    );
  });
}

/**
 * Renders lightweight pointer-events-none overlays anchored directly to mic seats for slap gifts.
 */
export default function SeatSlapGiftLayer({
  bursts = [],
  micSeatRefs,
  muted,
  onBurstComplete,
}) {
  const { effectiveMuted: ctxMuted } = useGiftAudio();
  const isMuted = typeof muted === 'boolean' ? muted : ctxMuted;
  const [reducedMotion, setReducedMotion] = useState(readPrefersReducedMotion);
  const [viewport, setViewport] = useState(() => ({
    width:
      (typeof document !== 'undefined' ? document.documentElement?.clientWidth : 0) ||
      (typeof window !== 'undefined' ? window.innerWidth : 0) ||
      390,
    height:
      (typeof document !== 'undefined' ? document.documentElement?.clientHeight : 0) ||
      (typeof window !== 'undefined' ? window.innerHeight : 0) ||
      844,
  }));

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

  const activeBursts = Array.isArray(bursts) ? bursts.filter(Boolean) : [];
  const hasBursts = activeBursts.length > 0;
  const [LottieComponent, setLottieComponent] = useState(() => cachedLottieComponent);
  const [lottieLoadFailed, setLottieLoadFailed] = useState(false);

  useEffect(() => {
    if (!hasBursts) return undefined;
    if (cachedLottieComponent) {
      setLottieComponent((prev) => prev || cachedLottieComponent);
      setLottieLoadFailed(false);
      return undefined;
    }
    let cancelled = false;
    loadLottieComponent()
      .then((Comp) => {
        if (!cancelled) {
          setLottieComponent(() => Comp);
          setLottieLoadFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLottieLoadFailed(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hasBursts]);

  useLayoutEffect(() => {
    if (!hasBursts || typeof window === 'undefined') return undefined;
    const syncViewport = () => {
      const width =
        (typeof document !== 'undefined' ? document.documentElement?.clientWidth : 0) ||
        window.innerWidth ||
        390;
      const height =
        (typeof document !== 'undefined' ? document.documentElement?.clientHeight : 0) ||
        window.innerHeight ||
        844;
      setViewport((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
    };
  }, [hasBursts]);

  if (!hasBursts || typeof document === 'undefined' || !document.body) {
    return null;
  }

  return createPortal(
    <>
      <style>{SLAP_FALLBACK_KEYFRAMES}</style>
      <div
        data-testid="seat-slap-gift-layer"
        aria-hidden="true"
        className="fixed inset-0 z-[78] pointer-events-none overflow-hidden"
      >
        {activeBursts.map((burst) => (
          <SeatSlapBurstRunner
            key={burst.id}
            burst={burst}
            micSeatRefs={micSeatRefs}
            muted={isMuted}
            reducedMotion={reducedMotion}
            viewport={viewport}
            LottieComponent={LottieComponent}
            lottieLoadFailed={lottieLoadFailed}
            onBurstComplete={onBurstComplete}
          />
        ))}
      </div>
    </>,
    document.body
  );
}
