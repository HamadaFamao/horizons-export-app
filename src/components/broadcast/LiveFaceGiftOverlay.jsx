import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import { renderLiveGiftArFrame } from '@/lib/faceArEngine';
import { useGiftAudio } from '@/contexts/GiftAudioContext';
import { isTrustedSoundUrl, playGiftSound } from '@/lib/giftSoundEngine';

export default function LiveFaceGiftOverlay({
  gift,
  surface = 'broadcast',
  container,
  muted,
  onComplete,
}) {
  const { t, i18n } = useTranslation();
  const { effectiveMuted: ctxMuted } = useGiftAudio();
  const isMuted = typeof muted === 'boolean' ? muted : ctxMuted;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');
  const canvasRef = useRef(null);
  const doneRef = useRef(onComplete);
  doneRef.current = onComplete;
  const soundRef = useRef(null);

  const liveAr = gift?.metadata?.live_ar || {};
  const preset = liveAr.preset || 'royal_crown';
  const durationMs = Math.min(
    15000,
    Math.max(4000, Number(liveAr.durationMs || gift?.animation_duration_ms || 8000))
  );

  const recipientId = gift?.recipient_id || gift?.receiver_id || '';
  const targetTile =
    typeof document === 'undefined'
      ? null
      : surface === 'broadcast'
        ? (recipientId &&
            document.querySelector(`[data-participant-id="${recipientId}"]`)) ||
          document.querySelector('.broadcast-main') ||
          container ||
          document.querySelector('.broadcast-stage')
        : container || document.body;

  useEffect(() => {
    if (!gift || typeof document === 'undefined' || !targetTile) return undefined;
    const soundSource = gift?.sound_key;
    if (!isTrustedSoundUrl(soundSource)) return undefined;
    soundRef.current?.stop?.();
    soundRef.current = playGiftSound(soundSource, {
      muted: isMutedRef.current,
      volume: 0.5,
    });
    return () => {
      soundRef.current?.stop?.();
      soundRef.current = null;
    };
  }, [gift, targetTile]);

  useEffect(() => {
    soundRef.current?.setMuted?.(isMuted);
  }, [isMuted]);

  useEffect(() => {
    if (!gift || typeof document === 'undefined' || !targetTile) return undefined;
    let rafId = 0;
    let active = true;
    const startedAt = performance.now();

    const finishTimer = setTimeout(() => {
      soundRef.current?.stop?.();
      soundRef.current = null;
      if (active) doneRef.current?.();
    }, durationMs);

    const drawLoop = (now) => {
      if (!active) return;
      const canvas = canvasRef.current;
      if (canvas) {
        const rect = canvas.parentElement?.getBoundingClientRect();
        const w = Math.max(240, Math.round(rect?.width || 360));
        const h = Math.max(240, Math.round(rect?.height || 480));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const videoEl =
            targetTile instanceof Element
              ? targetTile.querySelector('video.broadcast-video')
              : null;
          const elapsed = now - startedAt;
          renderLiveGiftArFrame(ctx, videoEl, w, h, preset, {
            timeSec: now / 1000,
            progress: Math.min(1, elapsed / durationMs),
          });
        }
      }
      rafId = requestAnimationFrame(drawLoop);
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      clearTimeout(finishTimer);
    };
  }, [gift, preset, durationMs, targetTile]);

  if (!gift || typeof document === 'undefined' || !targetTile) return null;

  const giftTitle = isAr
    ? gift.name_ar || gift.gift_name || gift.name_en || ''
    : gift.name_en || gift.gift_name || gift.name_ar || '';
  const giftIcon = gift.icon_url || gift.overlay_image_url;

  return createPortal(
    <div
      className={
        surface === 'broadcast'
          ? 'pointer-events-none absolute inset-0 z-[36] overflow-hidden'
          : 'pointer-events-none fixed inset-0 z-[94] overflow-hidden flex items-center justify-center'
      }
      dir={i18n.dir()}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full block"
        aria-hidden="true"
      />
      <div className="absolute top-3 inset-x-3 flex justify-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-950/80 backdrop-blur-md border border-amber-400/60 px-3 py-1.5 text-white shadow-lg max-w-full">
          {giftIcon ? (
            <img src={giftIcon} alt="" className="w-6 h-6 object-contain shrink-0" />
          ) : (
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
          )}
          <div className="min-w-0 text-xs">
            <span className="font-bold text-amber-200">{gift.sender_name}</span>
            <span className="mx-1 text-white/70">→</span>
            <span className="font-bold text-white truncate">{giftTitle}</span>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-fuchsia-500/80 text-white shrink-0">
            {t('phase8.ar.live_badge')}
          </span>
        </div>
      </div>
    </div>,
    targetTile
  );
}
