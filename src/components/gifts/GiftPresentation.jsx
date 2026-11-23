import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import LegacyGiftMedia from './LegacyGiftMedia';
import LiveFaceGiftOverlay from '@/components/broadcast/LiveFaceGiftOverlay';
import { useGiftAudio } from '@/contexts/GiftAudioContext';
import { isTrustedSoundUrl, playGiftSound } from '@/lib/giftSoundEngine';
import {
  giftPresentation,
  giftFrame,
  giftProfile,
  resolveRoomGiftTier,
  videoStallLimit,
} from '../../lib/giftPresentation.js';

export default function GiftPresentation({ gift, surface = 'room', container, muted, onComplete }) {
  const { effectiveMuted: ctxMuted } = useGiftAudio();
  const isMuted = typeof muted === 'boolean' ? muted : ctxMuted;

  if (gift?.metadata?.live_ar?.enabled) {
    return (
      <LiveFaceGiftOverlay
        gift={gift}
        surface={surface}
        container={container}
        muted={isMuted}
        onComplete={onComplete}
      />
    );
  }

  return (
    <StandardGiftPresentation
      gift={gift}
      surface={surface}
      container={container}
      muted={isMuted}
      onComplete={onComplete}
    />
  );
}

function StandardGiftPresentation({ gift, surface = 'room', container, muted = false, onComplete }) {
  const { t, i18n } = useTranslation();
  const isMuted = Boolean(muted);
  const spec = giftPresentation(gift);
  const [source, setSource] = useState({ url: spec.url, kind: spec.kind });
  const [playbackUrl, setPlaybackUrl] = useState(null);
  const [ready, setReady] = useState(false);
  const [done, setDone] = useState(false);
  const [aspect, setAspect] = useState(1);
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
  const media = useRef(null);
  const soundRef = useRef(null);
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
    stopSound();
    setDone(true);
    callback.current?.();
  };

  const fail = () => {
    if (completed.current) return;
    playPendingRef.current = false;
    autoplayFallbackMutedRef.current = false;
    setAutoplayMuted(false);
    clearInterval(stall.current);
    entrance.current?.cancel();
    stopSound();
    if (spec.fallback && source.url !== spec.fallback) {
      clearTimeout(timer.current);
      loaded.current = false;
      setReady(false);
      setPlaybackUrl(null);
      setSource({ url: spec.fallback, kind: 'image' });
    } else {
      finish();
    }
  };

  const start = () => {
    if (loaded.current || completed.current) return;
    loaded.current = true;
    clearTimeout(timer.current);
    setReady(true);
    const soundUrl = gift?.metadata?.sound_url || gift?.sound_key || '';
    if (source.kind !== 'video' && isTrustedSoundUrl(soundUrl)) {
      stopSound();
      soundRef.current = playGiftSound(soundUrl, { muted: isMutedRef.current });
    }
    const width = media.current?.naturalWidth || media.current?.videoWidth;
    const height = media.current?.naturalHeight || media.current?.videoHeight;
    if (width && height) setAspect(width / height);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const keyframes =
        source.kind === 'video'
          ? [
              { opacity: 0, transform: 'translate(-50%, -50%) scale(0.96)' },
              { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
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
        duration: source.kind === 'video' ? 140 : spec.durationMs,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
    }
    if (source.kind === 'video') {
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
      timer.current = setTimeout(finish, 15000);
    } else {
      timer.current = setTimeout(finish, spec.durationMs);
    }
  };

  useLayoutEffect(() => {
    const measure = () => {
      const bounds = container?.getBoundingClientRect();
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
      setFrame(
        giftFrame(
          bounds?.width ?? document.documentElement.clientWidth,
          bounds?.height ?? document.documentElement.clientHeight,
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
    }
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [container, surface, spec.animated, isGrandTier, isMediumTier, aspect, gift, roomTier]);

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
  const isVideoScreen = source.kind === 'video' && blendMode === 'screen';
  const videoStyle = {
    ...style,
    mixBlendMode: blendMode,
    ...(isVideoScreen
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

  return createPortal(
    <>
      {surface === 'room' && roomTier === 'royal' && isVideoScreen && (
        <div
          aria-hidden="true"
          style={{
            position: container ? 'absolute' : 'fixed',
            inset: 0,
            zIndex: 64,
            pointerEvents: 'none',
            background:
              'radial-gradient(circle at 50% 48%, rgba(2,6,23,0.18), rgba(2,6,23,0.44) 85%)',
            opacity: ready ? 1 : 0,
            transition: 'opacity 220ms ease',
          }}
        />
      )}
      <div
        data-gift-presentation={surface}
        data-gift-profile={giftProfile(gift, aspect)}
        data-gift-tier={roomTier || undefined}
        aria-label={alt}
        style={{
          position: container ? 'absolute' : 'fixed',
          inset: 0,
          zIndex: surface === 'room' ? 65 : 20,
          pointerEvents: 'none',
          overflow: 'hidden',
          mixBlendMode: isVideoScreen ? 'screen' : undefined,
          background:
            isGrandTier && !isVideoScreen
              ? 'radial-gradient(circle at 50% 48%, rgba(245,158,11,0.22), rgba(15,23,42,0.34) 55%, transparent 85%)'
              : undefined,
        }}
      >
        <div
          ref={frameElement}
          data-gift-frame
          style={{
            position: 'absolute',
            width: frame.width ?? frame.size,
            height: frame.height ?? frame.size,
            left: frame.left,
            top: frame.top,
            transform: 'translate(-50%, -50%)',
            opacity: ready ? 1 : 0,
            filter:
              source.kind === 'video'
                ? undefined
                : isGrandTier
                  ? 'drop-shadow(0 0 26px rgba(251, 191, 36, 0.55))'
                  : isMediumTier
                    ? 'drop-shadow(0 0 16px rgba(192, 132, 252, 0.42))'
                    : 'drop-shadow(0 2px 6px rgba(0, 0, 0, 0.28))',
          }}
        >
          {(isGrandTier || isMediumTier) && source.kind === 'image' && (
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
            <LegacyGiftMedia
              src={source.url}
              style={style}
              onReady={start}
              onComplete={finish}
              onError={fail}
            />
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
              onEnded={finish}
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
        </div>
      </div>
    </>,
    container || document.body
  );
}
