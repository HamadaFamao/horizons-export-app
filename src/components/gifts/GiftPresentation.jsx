import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import LegacyGiftMedia from './LegacyGiftMedia';
import AlphaMatteVideo from '@/components/media/AlphaMatteVideo';
const LiveFaceGiftOverlay = lazy(() => import('@/components/broadcast/LiveFaceGiftOverlay'));
import { useGiftAudio } from '@/contexts/GiftAudioContext';
import { isTrustedSoundUrl, playGiftSound } from '@/lib/giftSoundEngine';
import {
  cinematicStageFrame,
  giftPresentation,
  giftFrame,
  giftProfile,
  resolveGiftStageMode,
  resolveRoomGiftTier,
  resolveVideoAlphaLayout,
  shouldPlayGiftRepeatSound,
  videoStallLimit,
} from '../../lib/giftPresentation.js';

export default function GiftPresentation({
  gift,
  surface = 'room',
  container,
  zIndex,
  muted,
  onComplete,
  onAlphaStats,
}) {
  const { effectiveMuted: ctxMuted } = useGiftAudio();
  const isMuted = typeof muted === 'boolean' ? muted : ctxMuted;

  if (gift?.metadata?.live_ar?.enabled) {
    return (
      <Suspense fallback={null}>
        <LiveFaceGiftOverlay
          gift={gift}
          surface={surface}
          container={container}
          muted={isMuted}
          onComplete={onComplete}
        />
      </Suspense>
    );
  }

  return (
    <StandardGiftPresentation
      gift={gift}
      surface={surface}
      container={container}
      zIndex={zIndex}
      muted={isMuted}
      onComplete={onComplete}
      onAlphaStats={onAlphaStats}
    />
  );
}

const SEAT_GIFT_HOLD_MS = 1800;

const ROOM_VIDEO_SCRIM_GRADIENTS = {
  royal:
    'radial-gradient(ellipse 90% 84% at 50% 50%, rgba(2,6,23,0.94) 0%, rgba(2,6,23,0.88) 60%, rgba(2,6,23,0.72) 100%)',
  large:
    'radial-gradient(ellipse 84% 76% at 50% 50%, rgba(2,6,23,0.92) 0%, rgba(2,6,23,0.80) 58%, rgba(2,6,23,0.56) 100%)',
  medium:
    'radial-gradient(ellipse 74% 66% at 50% 50%, rgba(2,6,23,0.88) 0%, rgba(2,6,23,0.68) 54%, rgba(2,6,23,0.30) 86%, transparent 100%)',
  small:
    'radial-gradient(ellipse 62% 54% at 50% 54%, rgba(2,6,23,0.84) 0%, rgba(2,6,23,0.56) 52%, transparent 82%)',
};

function StandardGiftPresentation({
  gift,
  surface = 'room',
  container,
  zIndex,
  muted = false,
  onComplete,
  onAlphaStats,
}) {
  const { t, i18n } = useTranslation();
  const isMuted = Boolean(muted);
  const spec = giftPresentation(gift);
  const [source, setSource] = useState({ url: spec.url, kind: spec.kind });
  const initialAlphaLayout = resolveVideoAlphaLayout(gift);
  const videoAlphaLayout =
    source.kind === 'video' ? resolveVideoAlphaLayout(gift) : 'none';
  const isAlphaMatteVideo = videoAlphaLayout === 'sbs_rgb_alpha';
  const stageMode = source.kind === 'video' ? resolveGiftStageMode(gift) : 'standard';
  const isCinematicStage =
    source.kind === 'video' && stageMode === 'cinematic_stage' && !isAlphaMatteVideo;
  const [playbackUrl, setPlaybackUrl] = useState(null);
  const [ready, setReady] = useState(false);
  const [seatHolding, setSeatHolding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(false);
  const [aspect, setAspect] = useState(initialAlphaLayout === 'sbs_rgb_alpha' ? 16 / 9 : 1);
  const [frame, setFrame] = useState({ size: 0, left: 0, top: 0 });
  const callback = useRef(onComplete);
  callback.current = onComplete;
  const stall = useRef(null);
  const lastProgress = useRef(0);
  const lastTime = useRef(-1);
  const frameElement = useRef(null);
  const entrance = useRef(null);
  const completed = useRef(false);
  const loaded = useRef(false);
  const timer = useRef(null);
  const holdTimer = useRef(null);
  const media = useRef(null);
  const soundRef = useRef(null);
  const lastQtyRef = useRef(Math.max(1, Number(gift?.quantity || 1) || 1));
  const autoplayFallbackMutedRef = useRef(false);
  const playPendingRef = useRef(false);
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  const roomTier = surface === 'room' ? resolveRoomGiftTier(gift) : null;
  const effectLevel = String(gift?.effect_level || 'small').toLowerCase();
  const animType = String(gift?.animation_type || 'floating').toLowerCase();
  const isGrandTier =
    roomTier === 'royal' ||
    roomTier === 'large' ||
    animType === 'fullscreen' ||
    effectLevel === 'global' ||
    effectLevel === 'large';
  const isMediumTier =
    !isGrandTier &&
    (roomTier === 'medium' ||
      animType === 'burst' ||
      animType === 'sparkle' ||
      effectLevel === 'medium');
  const isRoyalAlphaStage = isAlphaMatteVideo && (isGrandTier || isMediumTier);
  const hasSeatTarget =
    surface === 'room' &&
    source.kind !== 'video' &&
    gift?.targetPosition &&
    Number.isFinite(Number(gift.targetPosition.x)) &&
    Number.isFinite(Number(gift.targetPosition.y));
  const isSeatTargetedGift =
    hasSeatTarget && (source.kind === 'legacy' || roomTier === 'small');

  const stopSound = () => {
    soundRef.current?.stop?.();
    soundRef.current = null;
  };

  const finish = () => {
    if (completed.current) return;
    completed.current = true;
    playPendingRef.current = false;
    autoplayFallbackMutedRef.current = false;
    setAutoplayMuted(false);
    clearInterval(stall.current);
    entrance.current?.cancel();
    clearTimeout(timer.current);
    clearTimeout(holdTimer.current);
    stopSound();
    setDone(true);
    callback.current?.();
  };

  const triggerFadeAndFinish = () => {
    if (completed.current) return;
    clearTimeout(timer.current);
    clearTimeout(holdTimer.current);
    setLeaving(true);
    holdTimer.current = setTimeout(finish, 320);
  };

  const handleLegacyComplete = () => {
    if (completed.current) return;
    if (isSeatTargetedGift) {
      clearTimeout(timer.current);
      clearTimeout(holdTimer.current);
      setSeatHolding(true);
      holdTimer.current = setTimeout(triggerFadeAndFinish, SEAT_GIFT_HOLD_MS);
      return;
    }
    finish();
  };

  const fail = () => {
    if (completed.current) return;
    playPendingRef.current = false;
    autoplayFallbackMutedRef.current = false;
    setAutoplayMuted(false);
    clearInterval(stall.current);
    entrance.current?.cancel();
    clearTimeout(holdTimer.current);
    stopSound();
    if (spec.fallback && source.url !== spec.fallback) {
      clearTimeout(timer.current);
      loaded.current = false;
      setReady(false);
      setSeatHolding(false);
      setLeaving(false);
      setPlaybackUrl(null);
      setSource({ url: spec.fallback, kind: 'image' });
    } else {
      finish();
    }
  };

  const start = (metrics) => {
    if (loaded.current || completed.current) return;
    loaded.current = true;
    clearTimeout(timer.current);
    clearTimeout(holdTimer.current);
    setSeatHolding(false);
    setLeaving(false);
    setReady(true);
    const soundUrl = gift?.metadata?.sound_url || gift?.sound_key || '';
    if (source.kind !== 'video' && isTrustedSoundUrl(soundUrl)) {
      stopSound();
      soundRef.current = playGiftSound(soundUrl, { muted: isMutedRef.current });
    }
    const measuredAspect = Number(metrics?.aspect);
    if (measuredAspect > 0) {
      setAspect(measuredAspect);
    } else {
      const width = media.current?.naturalWidth || media.current?.videoWidth;
      const height = media.current?.naturalHeight || media.current?.videoHeight;
      if (width && height) setAspect(width / height);
    }
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const keyframes =
        isCinematicStage
          ? [
              { opacity: 0, transform: 'translate(-50%, -50%) scale(1.04)' },
              { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
            ]
          : source.kind === 'video'
            ? [
                { opacity: 0, transform: 'translate(-50%, -50%) scale(0.96)' },
                { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
              ]
          : isSeatTargetedGift
            ? [
                { opacity: 0, transform: 'translate(-50%, -44%) scale(0.72)', offset: 0 },
                { opacity: 1, transform: 'translate(-50%, -50%) scale(1.04)', offset: 0.72 },
                { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 1 },
              ]
            : isGrandTier
              ? [
                  { opacity: 0, transform: 'translate(-50%, -44%) scale(0.62)', offset: 0 },
                  { opacity: 1, transform: 'translate(-50%, -52%) scale(1.14)', offset: 0.16 },
                  { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.3 },
                  { opacity: 1, transform: 'translate(-50%, -51%) scale(1.05)', offset: 0.78 },
                  { opacity: 0, transform: 'translate(-50%, -56%) scale(0.96)', offset: 1 },
                ]
              : isMediumTier
                ? [
                    { opacity: 0, transform: 'translate(-50%, -42%) scale(0.74)', offset: 0 },
                    { opacity: 1, transform: 'translate(-50%, -51%) scale(1.08)', offset: 0.18 },
                    { opacity: 1, transform: 'translate(-50%, -50%) scale(1)', offset: 0.8 },
                    { opacity: 0, transform: 'translate(-50%, -58%) scale(0.92)', offset: 1 },
                  ]
                : [
                    { opacity: 0, transform: 'translate(-50%, -35%) scale(0.84)', offset: 0 },
                    { opacity: 1, transform: 'translate(-50%, -50%) scale(1.03)', offset: 0.16 },
                    { opacity: 1, transform: 'translate(-50%, -54%) scale(1)', offset: 0.8 },
                    { opacity: 0, transform: 'translate(-50%, -68%) scale(0.94)', offset: 1 },
                  ];
      entrance.current = frameElement.current?.animate?.(keyframes, {
        duration:
          isCinematicStage
            ? 420
            : source.kind === 'video'
              ? 140
              : isSeatTargetedGift
                ? 220
                : spec.durationMs,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
    }
    if (source.kind === 'video') {
      if (isAlphaMatteVideo || isCinematicStage) {
        timer.current = setTimeout(
          isCinematicStage ? triggerFadeAndFinish : finish,
          Math.max(22000, spec.durationMs + 5000)
        );
      } else {
        lastProgress.current = performance.now();
        lastTime.current = media.current?.currentTime ?? 0;
        stall.current = setInterval(() => {
          const video = media.current;
          if (video?.ended) {
            finish();
            return;
          }
          if (video && video.currentTime > lastTime.current + 0.01) {
            lastTime.current = video.currentTime;
            lastProgress.current = performance.now();
          } else if (performance.now() - lastProgress.current >= videoStallLimit(spec.durationMs)) {
            fail();
          }
        }, 500);
        timer.current = setTimeout(finish, Math.max(15000, spec.durationMs + 5000));
      }
    } else if (isSeatTargetedGift) {
      const waitMs =
        source.kind === 'legacy'
          ? Math.max(spec.durationMs, 2000) + SEAT_GIFT_HOLD_MS + 600
          : Math.max(spec.durationMs, 2000) + SEAT_GIFT_HOLD_MS;
      timer.current = setTimeout(triggerFadeAndFinish, waitMs);
    } else {
      timer.current = setTimeout(finish, spec.durationMs);
    }
  };

  useLayoutEffect(() => {
    const measure = () => {
      const bounds = container?.getBoundingClientRect();
      const vw = bounds?.width ?? document.documentElement.clientWidth;
      const vh = bounds?.height ?? document.documentElement.clientHeight;
      if (isSeatTargetedGift && gift?.targetPosition) {
        const safeTop = Math.min(84, vh * 0.14);
        const safeBottom = vh - Math.min(110, vh * 0.18);
        const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
        const baseW = Math.min(248, Math.max(180, Math.min(vw * 0.50, 240)));
        const maxH = Math.min(260, vh * 0.36);
        let frameWidth = baseW;
        let frameHeight = frameWidth / ratio;
        if (frameHeight > maxH) {
          frameHeight = maxH;
          frameWidth = frameHeight * ratio;
        }
        const rawX = Number(gift.targetPosition.x) - (bounds?.left ?? 0);
        const rawY = Number(gift.targetPosition.y) - (bounds?.top ?? 0);
        const minLeft = frameWidth / 2 + 8;
        const maxLeft = Math.max(minLeft, vw - frameWidth / 2 - 8);
        const minTop = Math.max(12, safeTop - 28) + frameHeight / 2;
        const maxTop = Math.max(minTop, safeBottom - frameHeight / 2);
        setFrame({
          size: Math.min(frameWidth, frameHeight),
          width: frameWidth,
          height: frameHeight,
          left: Math.min(maxLeft, Math.max(minLeft, rawX)),
          top: Math.min(maxTop, Math.max(minTop, rawY)),
          safeTop,
          safeBottom,
        });
        return;
      }
      let bottomInset = 0;
      if (surface === 'broadcast' && bounds) {
        for (const element of document.querySelectorAll(
          '.classic-chat-composer, .classic-chat-stream, [data-gift-safe-bottom]'
        )) {
          const box = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          if (
            box.width &&
            box.height &&
            style.visibility !== 'hidden' &&
            style.display !== 'none' &&
            box.left < bounds.left + bounds.width / 2 &&
            box.right > bounds.left + bounds.width / 2 &&
            box.top < bounds.bottom &&
            box.bottom > bounds.top
          ) {
            bottomInset = Math.max(bottomInset, bounds.bottom - box.top + 8);
          }
        }
      }
      let chatBounds = null;
      let seatsBounds = null;
      if (surface === 'room' && typeof document !== 'undefined') {
        const chatEl = document.querySelector('[data-room-chat-stage="true"]');
        if (chatEl) {
          const cb = chatEl.getBoundingClientRect();
          if (cb.width > 0 && cb.height > 0) {
            chatBounds = {
              left: cb.left - (bounds?.left ?? 0),
              top: cb.top - (bounds?.top ?? 0),
              width: cb.width,
              height: cb.height,
            };
          }
        }
        const seatsEl = document.querySelector('[data-room-seats-stage="true"]');
        if (seatsEl) {
          const sb = seatsEl.getBoundingClientRect();
          if (sb.width > 0 && sb.height > 0) {
            seatsBounds = {
              left: sb.left - (bounds?.left ?? 0),
              top: sb.top - (bounds?.top ?? 0),
              bottom: sb.bottom - (bounds?.top ?? 0),
              width: sb.width,
              height: sb.height,
            };
          }
        }
      }
      if (isCinematicStage) {
        setFrame(
          cinematicStageFrame(vw, vh, surface, aspect, roomTier || 'large', chatBounds, seatsBounds)
        );
        return;
      }
      setFrame(
        giftFrame(
          vw,
          vh,
          spec.animated || isGrandTier || isMediumTier,
          surface,
          aspect,
          giftProfile(gift, aspect),
          bottomInset,
          roomTier
        )
      );
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(container || document.documentElement);
    if (surface === 'broadcast') {
      document
        .querySelectorAll('.classic-chat-composer, .classic-chat-stream, [data-gift-safe-bottom]')
        .forEach((element) => observer?.observe(element));
    } else if (surface === 'room') {
      document
        .querySelectorAll('[data-room-seats-stage="true"], [data-room-chat-stage="true"]')
        .forEach((element) => observer?.observe(element));
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [
    container,
    surface,
    spec.animated,
    isGrandTier,
    isMediumTier,
    aspect,
    gift,
    roomTier,
    isSeatTargetedGift,
    isCinematicStage,
    gift?.targetPosition?.x,
    gift?.targetPosition?.y,
  ]);

  const effectiveMuted = isMuted || autoplayMuted;
  useEffect(() => {
    if (media.current?.tagName === 'VIDEO') {
      media.current.muted = effectiveMuted;
    }
    if (isMuted) {
      autoplayFallbackMutedRef.current = false;
      setAutoplayMuted(false);
    }
    soundRef.current?.setMuted?.(isMuted);
  }, [isMuted, effectiveMuted]);

  useEffect(() => {
    const nextQty = Math.max(1, Number(gift?.quantity || 1) || 1);
    if (nextQty <= lastQtyRef.current) return;
    lastQtyRef.current = nextQty;
    const soundUrl = gift?.metadata?.sound_url || gift?.sound_key || '';
    if (
      loaded.current &&
      !completed.current &&
      source.kind !== 'video' &&
      shouldPlayGiftRepeatSound(gift) &&
      isTrustedSoundUrl(soundUrl)
    ) {
      try {
        soundRef.current?.stop?.();
      } catch {}
      soundRef.current = playGiftSound(soundUrl, { muted: isMutedRef.current });
    }
  }, [gift?.quantity, gift, source.kind]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return undefined;
    }
    const handleAudioUnlocked = () => {
      const video = media.current;
      if (
        autoplayFallbackMutedRef.current &&
        !isMutedRef.current &&
        video &&
        video.tagName === 'VIDEO' &&
        !video.ended
      ) {
        video.muted = false;
        autoplayFallbackMutedRef.current = false;
        setAutoplayMuted(false);
      }
    };
    window.addEventListener('famo-audio-unlocked', handleAudioUnlocked);
    return () => {
      window.removeEventListener('famo-audio-unlocked', handleAudioUnlocked);
    };
  }, []);

  const playVideoSafely = async () => {
    const video = media.current;
    if (!video || completed.current) return;
    if (!video.paused) {
      if (Number(video.readyState ?? 2) >= 2) {
        start();
      }
      return;
    }
    if (playPendingRef.current) return;
    playPendingRef.current = true;
    const wantMuted = Boolean(isMutedRef.current);
    video.muted = wantMuted;
    autoplayFallbackMutedRef.current = false;
    try {
      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === 'function') {
        await playPromise;
      }
      playPendingRef.current = false;
      if (!completed.current && media.current && !media.current.paused) {
        start();
      }
    } catch {
      playPendingRef.current = false;
      if (completed.current || !media.current) return;
      if (!wantMuted) {
        try {
          media.current.muted = true;
          autoplayFallbackMutedRef.current = true;
          setAutoplayMuted(true);
          playPendingRef.current = true;
          const fallbackPromise = media.current.play();
          if (fallbackPromise && typeof fallbackPromise.then === 'function') {
            await fallbackPromise;
          }
          playPendingRef.current = false;
          if (!completed.current && media.current && !media.current.paused) {
            start();
          }
          return;
        } catch {
          playPendingRef.current = false;
          autoplayFallbackMutedRef.current = false;
          setAutoplayMuted(false);
          if (!completed.current) fail();
          return;
        }
      }
      fail();
    }
  };

  useEffect(() => {
    if (done) return;
    if (!source.url || document.hidden) {
      finish();
      return;
    }
    const element = media.current;
    const controller = new AbortController();
    let disposed = false;
    let objectUrl;
    const isGif =
      /\.gif([?#]|$)/i.test(source.url) ||
      (source.url === spec.url && /^(image\/)?gif$/i.test(gift.animation_asset_type || ''));
    timer.current = setTimeout(fail, source.kind === 'video' ? 12000 : 5000);
    if (isGif) {
      fetch(source.url, { signal: controller.signal, credentials: 'omit', cache: 'force-cache' })
        .then((response) => {
          if (!response.ok) throw new Error('gift_media_unavailable');
          return response.blob();
        })
        .then((blob) => {
          if (disposed) return;
          objectUrl = URL.createObjectURL(blob);
          setPlaybackUrl(objectUrl);
        })
        .catch(() => {
          if (!disposed) fail();
        });
    } else {
      setPlaybackUrl(source.url);
      if (source.kind === 'video' && element?.tagName === 'VIDEO' && Number(element.readyState || 0) >= 2 && element.paused) {
        void playVideoSafely();
      }
    }
    const hidden = () => {
      if (document.hidden) finish();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      disposed = true;
      playPendingRef.current = false;
      autoplayFallbackMutedRef.current = false;
      clearInterval(stall.current);
      entrance.current?.cancel();
      controller.abort();
      clearTimeout(timer.current);
      clearTimeout(holdTimer.current);
      loaded.current = false;
      stopSound();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      document.removeEventListener('visibilitychange', hidden);
      if (element?.tagName === 'VIDEO') {
        element.pause();
        element.removeAttribute('src');
        element.load();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source.url, done]);

  if (done || !source.url) return null;

  const style = {
    display: 'block',
    width: '100%',
    height: '100%',
    objectFit: 'contain',
    objectPosition: 'center',
    borderRadius: 0,
  };
  const rawBlendMode =
    gift?.metadata?.presentation?.blend_mode || gift?.metadata?.blend_mode;
  const blendMode = rawBlendMode === 'normal' ? 'normal' : 'screen';
  const isVideoScreen =
    source.kind === 'video' && blendMode === 'screen' && !isAlphaMatteVideo && !isCinematicStage;
  const videoStyle = {
    ...style,
    objectFit: isCinematicStage ? 'cover' : 'contain',
    objectPosition: isCinematicStage ? 'center center' : 'center',
    mixBlendMode: isCinematicStage ? 'normal' : blendMode,
    ...(isCinematicStage
      ? {
          WebkitMaskImage:
            'linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.48) 5%, #000 14%, #000 84%, rgba(0,0,0,0.48) 95%, transparent 100%)',
          maskImage:
            'linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.48) 5%, #000 14%, #000 84%, rgba(0,0,0,0.48) 95%, transparent 100%)',
        }
      : isVideoScreen
        ? {
            WebkitMaskImage:
              'radial-gradient(ellipse 94% 94% at 50% 50%, #000 74%, transparent 100%)',
            maskImage:
              'radial-gradient(ellipse 94% 94% at 50% 50%, #000 74%, transparent 100%)',
          }
        : {}),
  };
  const alt =
    (i18n.dir() === 'rtl' && gift.name_ar
      ? gift.name_ar
      : gift.gift_name || gift.name_en) || t('s2.chatGifts.giftFallback');
  const senderLabel =
    gift?.sender_name || gift?.senderName || gift?.from_name || '';
  const recipientLabel =
    gift?.recipient_name || gift?.receiver_name || gift?.recipientName || '';
  const tierAccent =
    roomTier === 'royal' || effectLevel === 'global'
      ? {
          border: 'rgba(251, 191, 36, 0.72)',
          glow: '0 0 52px rgba(245, 158, 11, 0.45), 0 24px 68px rgba(0, 0, 0, 0.78)',
          aura:
            'radial-gradient(ellipse 78% 72% at 50% 50%, rgba(245,158,11,0.30) 0%, rgba(99,102,241,0.22) 48%, rgba(2,6,23,0.92) 86%)',
        }
      : isGrandTier
        ? {
            border: 'rgba(192, 132, 252, 0.65)',
            glow: '0 0 42px rgba(168, 85, 247, 0.42), 0 20px 56px rgba(0, 0, 0, 0.72)',
            aura:
              'radial-gradient(ellipse 76% 70% at 50% 50%, rgba(168,85,247,0.28) 0%, rgba(245,158,11,0.18) 50%, rgba(2,6,23,0.88) 88%)',
          }
        : {
            border: 'rgba(56, 189, 248, 0.58)',
            glow: '0 0 34px rgba(56, 189, 248, 0.35), 0 18px 46px rgba(0, 0, 0, 0.65)',
            aura:
              'radial-gradient(ellipse 74% 68% at 50% 50%, rgba(56,189,248,0.24) 0%, rgba(99,102,241,0.20) 52%, rgba(2,6,23,0.82) 90%)',
          };

  const scrimBackground =
    ROOM_VIDEO_SCRIM_GRADIENTS[roomTier] || ROOM_VIDEO_SCRIM_GRADIENTS.medium;

  const showCinemaRibbon =
    (isCinematicStage || isRoyalAlphaStage) && (Boolean(senderLabel) || Boolean(alt));

  return createPortal(
    <>
      {surface === 'room' && (isVideoScreen || isCinematicStage) && (
        <div
          data-testid="gift-video-scrim"
          aria-hidden="true"
          style={{
            position: container ? 'absolute' : 'fixed',
            inset: 0,
            zIndex: 74,
            pointerEvents: 'none',
            background: isCinematicStage
              ? 'linear-gradient(180deg, rgba(2,6,23,0.18) 0%, rgba(2,6,23,0.46) 50%, rgba(2,6,23,0.22) 100%)'
              : scrimBackground,
            opacity: ready && !leaving ? 1 : 0,
            transition: 'opacity 320ms ease',
          }}
        />
      )}
      <div
        data-gift-presentation={surface}
        data-gift-profile={giftProfile(gift, aspect)}
        data-gift-tier={roomTier || undefined}
        data-gift-stage-mode={isCinematicStage ? 'cinematic_stage' : isRoyalAlphaStage ? 'royal_alpha' : 'standard'}
        aria-label={alt}
        style={{
          position: container ? 'absolute' : 'fixed',
          inset: 0,
          zIndex: zIndex ?? (surface === 'room' ? 75 : 20),
          pointerEvents: 'none',
          overflow: 'hidden',
          mixBlendMode: isVideoScreen ? 'screen' : undefined,
          background:
            isGrandTier && !isVideoScreen && !isSeatTargetedGift && !isAlphaMatteVideo && !isCinematicStage
              ? 'radial-gradient(circle at 50% 48%, rgba(245,158,11,0.22), rgba(15,23,42,0.34) 55%, transparent 85%)'
              : undefined,
        }}
      >
        <div
          ref={frameElement}
          data-gift-frame
          data-testid={isCinematicStage ? 'gift-cinematic-stage' : undefined}
          data-seat-targeted={isSeatTargetedGift ? 'true' : undefined}
          style={{
            position: 'absolute',
            width: frame.width ?? frame.size,
            height: frame.height ?? frame.size,
            left: frame.left,
            top: frame.top,
            transform: 'translate(-50%, -50%)',
            display: seatHolding && spec.fallback ? 'flex' : undefined,
            alignItems: seatHolding && spec.fallback ? 'center' : undefined,
            justifyContent: seatHolding && spec.fallback ? 'center' : undefined,
            opacity: ready && !leaving ? 1 : 0,
            transition: isSeatTargetedGift || isCinematicStage || isRoyalAlphaStage ? 'opacity 320ms ease' : undefined,
            borderRadius: isCinematicStage ? 0 : undefined,
            overflow: isCinematicStage ? 'hidden' : undefined,
            background: isCinematicStage ? 'transparent' : undefined,
            filter:
              source.kind === 'video'
                ? undefined
                : isSeatTargetedGift || source.kind === 'legacy'
                  ? 'drop-shadow(0 2px 5px rgba(0, 0, 0, 0.28))'
                  : isGrandTier
                    ? 'drop-shadow(0 0 26px rgba(251, 191, 36, 0.55))'
                    : isMediumTier
                      ? 'drop-shadow(0 0 16px rgba(192, 132, 252, 0.42))'
                      : 'drop-shadow(0 2px 6px rgba(0, 0, 0, 0.28))',
          }}
        >
          {isRoyalAlphaStage && (
            <div
              data-testid="gift-royal-alpha-backdrop"
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                background: tierAccent.aura,
                backdropFilter: 'blur(6px)',
                pointerEvents: 'none',
                zIndex: 0,
              }}
            />
          )}
          {(isGrandTier || isMediumTier) && source.kind === 'image' && !isSeatTargetedGift && (
            <div
              aria-hidden="true"
              className={`absolute -inset-6 rounded-full pointer-events-none ${
                isGrandTier
                  ? 'bg-gradient-to-tr from-amber-400/25 via-rose-400/15 to-cyan-300/25 blur-xl animate-pulse'
                  : 'bg-purple-400/20 blur-lg animate-pulse'
              }`}
            />
          )}
          {source.kind === 'legacy' ? (
            seatHolding && spec.fallback ? (
              <img
                data-testid="seat-gift-hold-art"
                src={spec.fallback}
                alt={alt}
                style={{
                  display: 'block',
                  width: '62%',
                  height: '62%',
                  objectFit: 'contain',
                  objectPosition: 'center',
                }}
              />
            ) : (
              <LegacyGiftMedia
                src={source.url}
                style={style}
                onReady={start}
                onComplete={handleLegacyComplete}
                onError={fail}
              />
            )
          ) : source.kind === 'video' && isAlphaMatteVideo ? (
            <div style={{ position: 'relative', zIndex: 1, width: '100%', height: '100%' }}>
              <AlphaMatteVideo
                key={source.url}
                src={source.url}
                layout={videoAlphaLayout}
                muted={isMuted}
                paused={done}
                style={{ width: '100%', height: '100%' }}
                testId="gift-alpha-video"
                onReady={start}
                onEnded={isRoyalAlphaStage ? triggerFadeAndFinish : finish}
                onError={fail}
                onStats={onAlphaStats || gift?.onAlphaStats}
              />
            </div>
          ) : source.kind === 'video' ? (
            <video
              key={source.url}
              ref={media}
              src={playbackUrl || source.url}
              aria-label={alt}
              style={videoStyle}
              autoPlay
              muted={effectiveMuted}
              playsInline
              preload="auto"
              onPlaying={start}
              onEnded={isCinematicStage ? triggerFadeAndFinish : finish}
              onError={fail}
              onLoadedData={playVideoSafely}
              onCanPlay={playVideoSafely}
            />
          ) : (
            <img
              key={source.url}
              ref={media}
              src={playbackUrl || undefined}
              alt={alt}
              style={{ ...style, position: 'relative' }}
              loading="eager"
              onLoad={start}
              onError={fail}
            />
          )}
          {showCinemaRibbon && (
            <div
              data-testid="gift-cinematic-caption"
              dir={i18n.dir()}
              style={{
                position: 'absolute',
                left: '50%',
                bottom: isCinematicStage ? 12 : 8,
                transform: 'translateX(-50%)',
                maxWidth: '92%',
                zIndex: 3,
                pointerEvents: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 14px',
                borderRadius: 999,
                background: 'rgba(5, 8, 20, 0.56)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                backdropFilter: 'blur(8px)',
                color: '#fef3c7',
                fontSize: 12,
                fontWeight: 800,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                boxShadow: '0 6px 22px rgba(0,0,0,0.45)',
              }}
            >
              <span aria-hidden="true">{roomTier === 'royal' ? '👑' : '✨'}</span>
              {senderLabel ? (
                <span style={{ color: '#fde68a' }}>{senderLabel}</span>
              ) : null}
              {senderLabel ? (
                <span style={{ opacity: 0.7, fontWeight: 600 }}>→</span>
              ) : null}
              <span style={{ color: '#ffffff' }}>{alt}</span>
              {recipientLabel ? (
                <>
                  <span style={{ opacity: 0.7, fontWeight: 600 }}>•</span>
                  <span style={{ color: '#bae6fd' }}>{recipientLabel}</span>
                </>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </>,
    container || document.body
  );
}
