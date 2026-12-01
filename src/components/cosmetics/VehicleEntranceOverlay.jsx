import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { getCatalogItemName, STORE_COLLECTION } from '@/features/accessories/catalog';
import { useGiftAudio } from '@/contexts/GiftAudioContext';
import { isTrustedSoundUrl, playGiftSound } from '@/lib/giftSoundEngine';
import { CosmeticAvatar } from '@/features/inventory/CosmeticAppearance';
import LegacyGiftMedia from '@/components/gifts/LegacyGiftMedia';
import AlphaMatteVideo from '@/components/media/AlphaMatteVideo';
import { resolveVideoAlphaLayout } from '@/lib/giftPresentation';
import './vehicle-entrance.css';

const TONE_GLOW = {
  gold: 'rgba(245, 158, 11, 0.36)',
  rose: 'rgba(244, 114, 182, 0.36)',
  teal: 'rgba(45, 212, 191, 0.36)',
  neon: 'rgba(34, 211, 238, 0.42)',
  sapphire: 'rgba(56, 189, 248, 0.36)',
  emerald: 'rgba(16, 185, 129, 0.36)',
  silver: 'rgba(203, 213, 225, 0.36)',
  violet: 'rgba(168, 85, 247, 0.36)',
  obsidian: 'rgba(212, 175, 55, 0.32)',
};

function isLocalPilotEnvironment() {
  if (typeof window === 'undefined') return false;
  const host = String(window.location?.hostname || '').toLowerCase();
  if (!host && window.location?.protocol !== 'http:' && window.location?.protocol !== 'https:') {
    return true;
  }
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return true;
  }
  return Boolean(import.meta.env?.DEV) || globalThis?.process?.env?.NODE_ENV === 'test';
}

export function safeVehicleMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/(\.\.|\\|%2e%2e)/i.test(trimmed) || trimmed.startsWith('//')) {
    return '';
  }
  if (trimmed.startsWith('/__alpha-pilot/') && isLocalPilotEnvironment()) {
    return trimmed;
  }
  if (trimmed.startsWith('/accessories/') || trimmed.startsWith('/gifts/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const decodedPath = decodeURIComponent(parsed.pathname);
    if (decodedPath.includes('..') || decodedPath.includes('\\')) {
      return '';
    }
    if (
      parsed.protocol === 'https:' &&
      parsed.hostname.endsWith('.supabase.co') &&
      parsed.hostname.length > '.supabase.co'.length &&
      parsed.pathname.startsWith('/storage/v1/object/public/')
    ) {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

export function vehicleMediaKind(url) {
  if (!url) return 'image';
  if (/\.(mp4|webm)([?#]|$)/i.test(url)) return 'video';
  if (/\.(json|lottie)([?#]|$)/i.test(url)) return 'legacy';
  return 'image';
}

export default function VehicleEntranceOverlay({
  entrance,
  appearance = null,
  container = null,
  muted,
  paused = false,
  onComplete,
  onAlphaStats,
}) {
  const { t, i18n } = useTranslation();
  const { effectiveMuted: ctxMuted } = useGiftAudio();
  const isMuted = typeof muted === 'boolean' ? muted : ctxMuted;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const doneRef = useRef(onComplete);
  doneRef.current = onComplete;
  const videoRef = useRef(null);
  const soundRef = useRef(null);
  const autoplayFallbackMutedRef = useRef(false);
  const finishedRef = useRef(false);
  const playPendingRef = useRef(false);
  const loadWatchdogRef = useRef(null);
  const stallIntervalRef = useRef(null);
  const lastProgressRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const videoReadyRef = useRef(false);
  const [videoReady, setVideoReady] = useState(false);
  const [autoplayMuted, setAutoplayMuted] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [alphaAspect, setAlphaAspect] = useState(16 / 9);

  const effectiveAppearance = appearance || entrance?.appearance || null;

  const matched = entrance
    ? STORE_COLLECTION.find(
        (x) =>
          (entrance.item_code && x.id === entrance.item_code) ||
          (entrance.item_id && x.catalog_id === entrance.item_id) ||
          (entrance.id && x.id === entrance.id)
      ) || null
    : null;

  const primaryMediaUrl = entrance
    ? safeVehicleMediaUrl(entrance.style_meta?.video_url) ||
      safeVehicleMediaUrl(entrance.video_url) ||
      safeVehicleMediaUrl(entrance.image_url) ||
      safeVehicleMediaUrl(matched?.style_meta?.video_url) ||
      safeVehicleMediaUrl(matched?.image_url)
    : '';
  const entranceKey = entrance
    ? String(
        entrance.key ||
          entrance.id ||
          entrance.item_code ||
          entrance.item_id ||
          primaryMediaUrl ||
          'active'
      )
    : '';
  const fallbackImageUrl = entrance
    ? safeVehicleMediaUrl(entrance.image_url) || safeVehicleMediaUrl(matched?.image_url)
    : '';
  const canFallbackFromVideo =
    Boolean(fallbackImageUrl) &&
    fallbackImageUrl !== primaryMediaUrl &&
    vehicleMediaKind(fallbackImageUrl) !== 'video';

  const mediaUrl =
    videoFailed && canFallbackFromVideo ? fallbackImageUrl : primaryMediaUrl;
  const mediaKind = vehicleMediaKind(mediaUrl);
  const videoAlphaLayout =
    mediaKind === 'video'
      ? resolveVideoAlphaLayout({
          ...(matched || {}),
          ...(entrance || {}),
          metadata: entrance?.metadata || matched?.metadata,
          alpha_layout:
            entrance?.video_alpha_layout ??
            entrance?.alpha_layout ??
            entrance?.style_meta?.alpha_layout ??
            matched?.video_alpha_layout ??
            matched?.alpha_layout ??
            matched?.style_meta?.alpha_layout,
        })
      : 'none';
  const isAlphaMatteVideo = videoAlphaLayout === 'sbs_rgb_alpha';

  const rawSoundCandidate = entrance
    ? entrance.style_meta?.sound_url ||
      entrance.style_meta?.sound_key ||
      matched?.style_meta?.sound_url ||
      matched?.style_meta?.sound_key ||
      ''
    : '';
  const soundSource =
    mediaKind !== 'video' && isTrustedSoundUrl(rawSoundCandidate)
      ? rawSoundCandidate
      : '';

  const clearVideoWatchdogs = () => {
    clearTimeout(loadWatchdogRef.current);
    loadWatchdogRef.current = null;
    clearInterval(stallIntervalRef.current);
    stallIntervalRef.current = null;
  };

  useEffect(() => {
    finishedRef.current = false;
    playPendingRef.current = false;
    autoplayFallbackMutedRef.current = false;
    videoReadyRef.current = false;
    setAutoplayMuted(false);
    setVideoFailed(false);
    setVideoReady(false);
    setAlphaAspect(16 / 9);
  }, [entranceKey, primaryMediaUrl]);

  const finishEntrance = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    playPendingRef.current = false;
    autoplayFallbackMutedRef.current = false;
    setAutoplayMuted(false);
    clearVideoWatchdogs();
    soundRef.current?.stop?.();
    soundRef.current = null;
    const videoEl = videoRef.current;
    if (videoEl) {
      try {
        videoEl.pause?.();
        videoEl.removeAttribute?.('src');
        videoEl.load?.();
      } catch {
        // Ignore teardown failures in headless DOM shims
      }
    }
    doneRef.current?.();
  };

  const handleVideoError = () => {
    clearVideoWatchdogs();
    playPendingRef.current = false;
    autoplayFallbackMutedRef.current = false;
    setAutoplayMuted(false);
    if (canFallbackFromVideo && !videoFailed) {
      setVideoFailed(true);
    } else {
      finishEntrance();
    }
  };

  const handleVideoPlaying = () => {
    if (finishedRef.current || pausedRef.current) return;
    clearTimeout(loadWatchdogRef.current);
    loadWatchdogRef.current = null;
    videoReadyRef.current = true;
    setVideoReady(true);
    clearInterval(stallIntervalRef.current);
    lastProgressRef.current =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    lastVideoTimeRef.current = videoRef.current?.currentTime ?? 0;
    stallIntervalRef.current = setInterval(() => {
      if (finishedRef.current || pausedRef.current) return;
      const video = videoRef.current;
      if (!video) return;
      if (video.ended) {
        finishEntrance();
        return;
      }
      const nowMs =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (video.currentTime > lastVideoTimeRef.current + 0.01) {
        lastVideoTimeRef.current = video.currentTime;
        lastProgressRef.current = nowMs;
      } else if (nowMs - lastProgressRef.current >= 5000) {
        handleVideoError();
      }
    }, 500);
  };

  const playVideoSafely = async () => {
    const video = videoRef.current;
    if (!video || finishedRef.current || pausedRef.current) return;
    if (!video.paused) {
      handleVideoPlaying();
      return;
    }
    if (playPendingRef.current) return;
    playPendingRef.current = true;
    const wantMuted = Boolean(isMutedRef.current);
    video.muted = wantMuted;
    autoplayFallbackMutedRef.current = false;
    try {
      const p = video.play();
      if (p && typeof p.then === 'function') await p;
      playPendingRef.current = false;
      if (!finishedRef.current && !pausedRef.current && videoRef.current && !videoRef.current.paused) {
        handleVideoPlaying();
      }
    } catch {
      playPendingRef.current = false;
      if (finishedRef.current || pausedRef.current || !videoRef.current) return;
      if (!wantMuted) {
        try {
          videoRef.current.muted = true;
          autoplayFallbackMutedRef.current = true;
          setAutoplayMuted(true);
          playPendingRef.current = true;
          const p2 = videoRef.current.play();
          if (p2 && typeof p2.then === 'function') await p2;
          playPendingRef.current = false;
          if (!finishedRef.current && !pausedRef.current && videoRef.current && !videoRef.current.paused) {
            handleVideoPlaying();
          }
          return;
        } catch {
          playPendingRef.current = false;
          autoplayFallbackMutedRef.current = false;
          setAutoplayMuted(false);
          handleVideoError();
          return;
        }
      }
      handleVideoError();
    }
  };

  useEffect(() => {
    if (!entranceKey || paused || typeof window === 'undefined') return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ms =
      mediaKind === 'video'
        ? isAlphaMatteVideo
          ? reduced
            ? 9000
            : 18000
          : reduced
            ? 6000
            : 12000
        : reduced
          ? 2300
          : 4200;
    const timer = setTimeout(() => {
      finishEntrance();
    }, ms);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entranceKey, mediaKind, isAlphaMatteVideo, paused]);

  useEffect(() => {
    if (!entranceKey || paused || typeof window === 'undefined' || !soundSource) return undefined;
    soundRef.current?.stop?.();
    soundRef.current = playGiftSound(soundSource, { muted: isMutedRef.current });
    return () => {
      soundRef.current?.stop?.();
      soundRef.current = null;
    };
  }, [entranceKey, paused, soundSource]);

  useEffect(() => {
    if (!entranceKey || paused || mediaKind !== 'video' || !mediaUrl || isAlphaMatteVideo || typeof window === 'undefined') {
      return undefined;
    }
    if (videoReadyRef.current) return undefined;
    clearTimeout(loadWatchdogRef.current);
    loadWatchdogRef.current = setTimeout(() => {
      if (!finishedRef.current && !pausedRef.current && !videoReadyRef.current) {
        handleVideoError();
      }
    }, 8000);
    return () => {
      clearTimeout(loadWatchdogRef.current);
      loadWatchdogRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entranceKey, paused, mediaKind, mediaUrl]);

  useEffect(() => {
    const videoEl = videoRef.current;
    return () => {
      clearVideoWatchdogs();
      playPendingRef.current = false;
      autoplayFallbackMutedRef.current = false;
      if (videoEl) {
        try {
          videoEl.pause?.();
          videoEl.removeAttribute?.('src');
          videoEl.load?.();
        } catch {
          // Ignore teardown failures in headless DOM shims
        }
      }
    };
  }, [entranceKey, mediaUrl]);

  useEffect(() => {
    if (!entranceKey) return undefined;
    if (paused) {
      autoplayFallbackMutedRef.current = false;
      setAutoplayMuted(false);
      clearVideoWatchdogs();
      if (videoRef.current) {
        try {
          videoRef.current.pause?.();
        } catch {
          // Ignore pause failures in headless DOM shims
        }
      }
      soundRef.current?.stop?.();
      soundRef.current = null;
      return undefined;
    }
    const video = videoRef.current;
    if (
      mediaKind === 'video' &&
      video &&
      !finishedRef.current &&
      Number(video.readyState || 0) >= 2 &&
      video.paused &&
      !video.ended
    ) {
      void playVideoSafely();
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, entranceKey, mediaKind]);

  const effectiveMuted = isMuted || autoplayMuted;
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = effectiveMuted;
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
      const video = videoRef.current;
      if (
        autoplayFallbackMutedRef.current &&
        !isMutedRef.current &&
        !pausedRef.current &&
        video &&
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

  useEffect(() => {
    if (!entranceKey || paused || typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
      return undefined;
    }
    const handleVisibilityChange = () => {
      if (document.hidden && !finishedRef.current && !pausedRef.current) {
        finishEntrance();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entranceKey, paused]);

  if (!entrance || paused || typeof document === 'undefined') return null;

  const motion =
    entrance.style_meta?.motion ||
    matched?.style_meta?.motion ||
    'hyper_drift';
  const tone = entrance.tone || matched?.tone || 'gold';
  const accent = entrance.style_meta?.accent || matched?.style_meta?.accent || '#f59e0b';
  const glow = TONE_GLOW[tone] || TONE_GLOW.gold;
  const blendMode =
    (entrance.style_meta?.blend_mode || matched?.style_meta?.blend_mode) === 'normal'
      ? 'normal'
      : 'screen';
  const vehicleTitle =
    getCatalogItemName({ ...matched, ...entrance }) ||
    entrance.name_ar ||
    entrance.name ||
    '';

  const target = container instanceof Element ? container : document.body;
  const scoped = target !== document.body;

  const videoBlendStyle = {
    opacity: videoReady ? 1 : 0,
    transition: 'opacity 150ms ease',
    mixBlendMode: blendMode === 'normal' ? 'normal' : 'screen',
    ...(blendMode === 'screen'
      ? {
          WebkitMaskImage:
            'radial-gradient(ellipse 94% 94% at 50% 50%, #000 76%, transparent 100%)',
          maskImage:
            'radial-gradient(ellipse 94% 94% at 50% 50%, #000 76%, transparent 100%)',
        }
      : {}),
  };

  return createPortal(
    <>
      {mediaKind === 'video' && mediaUrl && (
        <>
          {!isAlphaMatteVideo && (
            <div
              data-testid="vehicle-video-scrim"
              className={`famo-vehicle-video-scrim${
                scoped ? ' famo-vehicle-video-scrim--scoped' : ''
              }`}
              style={{ opacity: videoReady ? 1 : 0 }}
              aria-hidden="true"
            />
          )}
          <div
            className={`famo-vehicle-video-layer${
              scoped ? ' famo-vehicle-video-layer--scoped' : ''
            }`}
            style={{ mixBlendMode: isAlphaMatteVideo || blendMode === 'normal' ? 'normal' : 'screen' }}
            aria-hidden="true"
          >
            {isAlphaMatteVideo ? (
              <AlphaMatteVideo
                key={mediaUrl}
                src={mediaUrl}
                layout={videoAlphaLayout}
                muted={isMuted}
                paused={paused}
                className="famo-vehicle-craft famo-vehicle-craft--video famo-vehicle-craft--alpha"
                style={{
                  opacity: videoReady ? 1 : 0,
                  transition: 'opacity 150ms ease',
                  aspectRatio: `${alphaAspect}`,
                }}
                testId="vehicle-alpha-video"
                onReady={({ aspect }) => {
                  if (finishedRef.current || pausedRef.current) return;
                  videoReadyRef.current = true;
                  setVideoReady(true);
                  if (aspect > 0) setAlphaAspect(aspect);
                }}
                onEnded={finishEntrance}
                onError={handleVideoError}
                onStats={onAlphaStats || entrance?.onAlphaStats}
              />
            ) : (
              <video
                key={mediaUrl}
                ref={videoRef}
                src={mediaUrl}
                className="famo-vehicle-craft famo-vehicle-craft--video"
                autoPlay
                playsInline
                muted={effectiveMuted}
                preload="auto"
                style={videoBlendStyle}
                onPlaying={handleVideoPlaying}
                onEnded={finishEntrance}
                onError={handleVideoError}
                onLoadedData={playVideoSafely}
                onCanPlay={playVideoSafely}
              />
            )}
          </div>
        </>
      )}
      <div
        className={`famo-vehicle-stage famo-vehicle-stage--${motion}${
          mediaKind === 'video' ? ' famo-vehicle-stage--video' : ''
        }${isAlphaMatteVideo ? ' famo-vehicle-stage--alpha' : ''}${
          scoped ? ' famo-vehicle-stage--scoped' : ''
        }`}
        style={{ '--veh-accent': accent, '--veh-glow': glow }}
        dir={i18n.dir()}
        role="status"
        aria-live="polite"
      >
        <div className="famo-vehicle-backdrop" />
        <div className="famo-vehicle-track">
          <div className="famo-vehicle-streaks" aria-hidden="true" />
          <div className="famo-vehicle-streaks famo-vehicle-streaks--2" aria-hidden="true" />
          {mediaKind === 'legacy' && mediaUrl && (
            <div className="famo-vehicle-craft">
              <LegacyGiftMedia
                src={mediaUrl}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                onReady={() => {}}
                onComplete={finishEntrance}
                onError={finishEntrance}
              />
            </div>
          )}
          {mediaKind === 'image' && mediaUrl && (
            <img
              src={mediaUrl}
              alt={vehicleTitle}
              className="famo-vehicle-craft"
              draggable="false"
            />
          )}
          <button
            type="button"
            onClick={finishEntrance}
            className="famo-vehicle-banner"
          >
            {entrance.user_avatar ? (
              effectiveAppearance ? (
                <CosmeticAvatar compact appearance={effectiveAppearance}>
                  <img src={entrance.user_avatar} alt={entrance.user_name || ''} />
                </CosmeticAvatar>
              ) : (
                <img src={entrance.user_avatar} alt={entrance.user_name || ''} />
              )
            ) : null}
            <span className="famo-vehicle-banner-text">
              <strong>{entrance.user_name || t('phase8.vehicle.arriving_guest')}</strong>
              <span>
                {t('phase8.vehicle.entered_with', {
                  vehicle: vehicleTitle,
                })}
              </span>
            </span>
          </button>
        </div>
      </div>
    </>,
    target
  );
}
