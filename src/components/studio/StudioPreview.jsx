import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { getFilterCss, overlayFontPx } from '@/lib/postFilters';
import { createLicensedPostPlayer } from '@/lib/studioService';

const KEY_STEP = 0.01;
const clamp01 = (n) => Math.min(1, Math.max(0, n));

/**
 * Live preview of the post: media + CSS filter + draggable text overlays +
 * trim-aware looping playback + isolated licensed-track mix.
 */
const StudioPreview = ({
  kind,
  mediaUrl,
  videoRef,
  filterPreset,
  overlays = [],
  selectedOverlayId,
  onSelectOverlay,
  onMoveOverlay,
  trimStart,
  trimEnd,
  audioTrack,
  audioVolume = 1,
  mixOriginal = true,
}) => {
  const { t } = useTranslation();
  const internalVideoRef = useRef(null);
  const activeVideoRef = videoRef || internalVideoRef;
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const wantAudioRef = useRef(false);
  const dragRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [soundOn, setSoundOn] = useState(false);

  const hasTrack = Boolean(audioTrack?.audio_url);
  const filterCss = getFilterCss(filterPreset);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return undefined;
    setWidth(node.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w) setWidth(w);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [mediaUrl]);

  // Keep video volume consistent with mix settings.
  useEffect(() => {
    const video = activeVideoRef?.current;
    if (!video || kind !== 'video') return;
    if (!soundOn) {
      video.muted = true;
      return;
    }
    video.muted = hasTrack && !mixOriginal;
    video.volume = hasTrack ? 0.35 : 1;
  }, [activeVideoRef, kind, soundOn, hasTrack, mixOriginal, mediaUrl]);

  // Isolated licensed-track preview instance (never touches room music).
  useEffect(() => {
    if (!hasTrack) return undefined;
    const player = createLicensedPostPlayer();
    player.setVolume(clamp01(audioVolume));
    player.onEnded = () => {
      if (wantAudioRef.current) player.playTrack(audioTrack).catch(() => {});
    };
    playerRef.current = player;
    return () => {
      wantAudioRef.current = false;
      player.cleanup();
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasTrack, audioTrack?.id]);

  useEffect(() => {
    playerRef.current?.setVolume(clamp01(audioVolume));
  }, [audioVolume]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const active = kind === 'image' || kind === 'photo' ? soundOn : playing && soundOn;
    wantAudioRef.current = active;
    if (active) {
      player.playTrack(audioTrack).catch(() => {});
    } else {
      player.stop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, playing, soundOn, hasTrack, audioTrack?.id]);

  // Honour trim range while playing.
  useEffect(() => {
    if (kind !== 'video' || !playing) return undefined;
    let frame = 0;
    const tick = () => {
      const video = activeVideoRef?.current;
      if (video) {
        const end = trimEnd ?? video.duration;
        const start = trimStart ?? 0;
        if ((Number.isFinite(end) && video.currentTime >= end - 0.03) || video.currentTime < start - 0.3) {
          video.currentTime = start;
          playerRef.current?.seekTo(0);
        }
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [kind, playing, trimStart, trimEnd, activeVideoRef]);

  useEffect(() => {
    const video = activeVideoRef?.current;
    if (video && kind === 'video' && trimStart != null && !playing) {
      if (video.currentTime < trimStart || (trimEnd != null && video.currentTime > trimEnd)) {
        video.currentTime = trimStart;
      }
    }
  }, [kind, trimStart, trimEnd, playing, activeVideoRef]);

  const togglePlay = useCallback(() => {
    const video = activeVideoRef?.current;
    if (!video) return;
    if (video.paused) {
      setSoundOn(true);
      if (trimStart != null && (video.currentTime < trimStart || video.currentTime >= (trimEnd ?? Infinity))) {
        video.currentTime = trimStart;
      }
      video.play().catch(() => setPlaying(false));
    } else {
      video.pause();
    }
  }, [activeVideoRef, trimStart, trimEnd]);

  const pointerToNormalized = (event) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };
  };

  const handlePointerDown = (event, overlay) => {
    event.stopPropagation();
    onSelectOverlay?.(overlay.id);
    dragRef.current = { id: overlay.id };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event) => {
    if (!dragRef.current) return;
    const point = pointerToNormalized(event);
    if (point) onMoveOverlay?.(dragRef.current.id, point.x, point.y);
  };

  const handlePointerUp = (event) => {
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  };

  const handleOverlayKey = (event, overlay) => {
    const deltas = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, -KEY_STEP],
      ArrowDown: [0, KEY_STEP],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    onMoveOverlay?.(overlay.id, clamp01(overlay.x + delta[0]), clamp01(overlay.y + delta[1]));
  };

  return (
    <div
      ref={containerRef}
      className="relative mx-auto aspect-[9/16] max-h-[60vh] w-full max-w-[320px] overflow-hidden rounded-2xl bg-black"
      onPointerDown={() => onSelectOverlay?.(null)}
    >
      {kind === 'video' ? (
        <video
          ref={activeVideoRef}
          src={mediaUrl}
          className="absolute inset-0 h-full w-full object-contain"
          style={filterCss !== 'none' ? { filter: filterCss } : undefined}
          playsInline
          muted
          preload="auto"
          loop={false}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            const video = activeVideoRef?.current;
            if (video) {
              video.currentTime = trimStart ?? 0;
              video.play().catch(() => {});
            }
          }}
        />
      ) : (
        <img
          src={mediaUrl}
          alt={t('studio.preview.alt', 'Post preview')}
          className="absolute inset-0 h-full w-full object-contain"
          style={filterCss !== 'none' ? { filter: filterCss } : undefined}
          draggable={false}
        />
      )}

      {overlays.map((overlay) => {
        const selected = overlay.id === selectedOverlayId;
        return (
          <div
            key={overlay.id}
            role="button"
            tabIndex={0}
            aria-label={t('studio.text.overlay_aria', {
              defaultValue: 'Overlay: {{text}}',
              text: overlay.text || t('studio.text.placeholder', 'Text'),
            })}
            onPointerDown={(event) => handlePointerDown(event, overlay)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onKeyDown={(event) => handleOverlayKey(event, overlay)}
            onFocus={() => onSelectOverlay?.(overlay.id)}
            className={`absolute max-w-[90%] cursor-grab touch-none select-none whitespace-pre-wrap break-words px-1 text-center leading-tight focus-visible:outline-none active:cursor-grabbing ${
              selected ? 'outline outline-2 outline-dashed outline-rose-400' : ''
            } ${overlay.bg ? 'rounded-md bg-black/55' : ''}`}
            style={{
              left: `${overlay.x * 100}%`,
              top: `${overlay.y * 100}%`,
              transform: 'translate(-50%, -50%)',
              color: overlay.color || '#ffffff',
              fontSize: `${overlayFontPx(overlay, width || 300)}px`,
              fontWeight: overlay.bold === false ? 400 : 700,
              textShadow: overlay.bg ? 'none' : '0 1px 4px rgba(0,0,0,0.7)',
            }}
          >
            {overlay.text || t('studio.text.placeholder', 'Text')}
          </div>
        );
      })}

      {(kind === 'video' || hasTrack) && (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent p-3">
          {kind === 'video' ? (
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={togglePlay}
              aria-label={playing ? t('studio.preview.pause', 'Pause') : t('studio.preview.play', 'Play')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {playing ? (
                <Pause className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Play className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => setSoundOn((v) => !v)}
            aria-label={soundOn ? t('studio.preview.mute', 'Mute') : t('studio.preview.unmute', 'Unmute')}
            aria-pressed={soundOn}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            {soundOn ? (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </div>
  );
};

export default StudioPreview;
