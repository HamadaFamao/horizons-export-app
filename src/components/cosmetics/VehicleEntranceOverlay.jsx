import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { getCatalogItemName, STORE_COLLECTION } from '@/features/accessories/catalog';
import { useGiftAudio } from '@/contexts/GiftAudioContext';
import { isTrustedSoundUrl, playGiftSound } from '@/lib/giftSoundEngine';
import { CosmeticAvatar } from '@/features/inventory/CosmeticAppearance';
import LegacyGiftMedia from '@/components/gifts/LegacyGiftMedia';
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

export function safeVehicleMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/(\.\.|\\|%2e%2e)/i.test(trimmed) || trimmed.startsWith('//')) {
    return '';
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
  container = null,
  muted,
  paused = false,
  onComplete,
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
  const [videoFailed, setVideoFailed] = useState(false);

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
      safeVehicleMediaUrl(entrance.image_url) ||
      safeVehicleMediaUrl(matched?.style_meta?.video_url) ||
      safeVehicleMediaUrl(matched?.image_url)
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

  useEffect(() => {
    setVideoFailed(false);
    autoplayFallbackMutedRef.current = false;
  }, [entrance, primaryMediaUrl]);

  const finishEntrance = () => {
    autoplayFallbackMutedRef.current = false;
    soundRef.current?.stop?.();
    soundRef.current = null;
    doneRef.current?.();
  };

  useEffect(() => {
    if (!entrance || typeof window === 'undefined') return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const ms =
      mediaKind === 'video' ? (reduced ? 6000 : 12000) : reduced ? 2300 : 4200;
    const timer = setTimeout(() => {
      autoplayFallbackMutedRef.current = false;
      soundRef.current?.stop?.();
      soundRef.current = null;
      doneRef.current?.();
    }, ms);
    return () => clearTimeout(timer);
  }, [entrance, mediaKind]);

  useEffect(() => {
    if (!entrance || paused || typeof window === 'undefined' || !soundSource) return undefined;
    soundRef.current?.stop?.();
    soundRef.current = playGiftSound(soundSource, { muted: isMutedRef.current });
    return () => {
      soundRef.current?.stop?.();
      soundRef.current = null;
    };
  }, [entrance, paused, soundSource]);

  useEffect(() => {
    if (paused) {
      autoplayFallbackMutedRef.current = false;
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
    const videoEl = videoRef.current;
    return () => {
      if (videoEl) {
        try {
          videoEl.pause?.();
        } catch {
          // Ignore pause failures in headless DOM shims
        }
      }
    };
  }, [paused, entrance, mediaUrl]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = isMuted;
    }
    if (isMuted) {
      autoplayFallbackMutedRef.current = false;
    }
    soundRef.current?.setMuted?.(isMuted);
  }, [isMuted]);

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
      }
    };
    window.addEventListener('famo-audio-unlocked', handleAudioUnlocked);
    return () => {
      window.removeEventListener('famo-audio-unlocked', handleAudioUnlocked);
    };
  }, []);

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

  const handleVideoCanPlay = async () => {
    const video = videoRef.current;
    if (!video || !video.paused || pausedRef.current) return;
    const wantMuted = Boolean(isMutedRef.current);
    video.muted = wantMuted;
    autoplayFallbackMutedRef.current = false;
    try {
      const p = video.play();
      if (p && typeof p.then === 'function') await p;
    } catch {
      if (!videoRef.current) return;
      if (!wantMuted) {
        try {
          videoRef.current.muted = true;
          autoplayFallbackMutedRef.current = true;
          const p2 = videoRef.current.play();
          if (p2 && typeof p2.then === 'function') await p2;
          return;
        } catch {
          autoplayFallbackMutedRef.current = false;
          handleVideoError();
          return;
        }
      }
      handleVideoError();
    }
  };

  const handleVideoError = () => {
    if (canFallbackFromVideo && !videoFailed) {
      setVideoFailed(true);
    } else {
      finishEntrance();
    }
  };

  const videoBlendStyle = {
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
          <div
            className={`famo-vehicle-video-scrim${
              scoped ? ' famo-vehicle-video-scrim--scoped' : ''
            }`}
            aria-hidden="true"
          />
          <div
            className={`famo-vehicle-video-layer${
              scoped ? ' famo-vehicle-video-layer--scoped' : ''
            }`}
            style={{ mixBlendMode: blendMode === 'normal' ? 'normal' : 'screen' }}
            aria-hidden="true"
          >
            <video
              ref={videoRef}
              src={mediaUrl}
              className="famo-vehicle-craft famo-vehicle-craft--video"
              autoPlay
              playsInline
              muted={isMuted}
              preload="auto"
              style={videoBlendStyle}
              onEnded={finishEntrance}
              onError={handleVideoError}
              onCanPlay={handleVideoCanPlay}
            />
          </div>
        </>
      )}
      <div
        className={`famo-vehicle-stage famo-vehicle-stage--${motion}${
          mediaKind === 'video' ? ' famo-vehicle-stage--video' : ''
        }${scoped ? ' famo-vehicle-stage--scoped' : ''}`}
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
              entrance.appearance ? (
                <CosmeticAvatar compact appearance={entrance.appearance}>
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
