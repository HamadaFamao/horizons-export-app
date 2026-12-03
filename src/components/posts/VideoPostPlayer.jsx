import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Eye, Loader2, MessageSquare, Play, Volume2, VolumeX } from 'lucide-react';
import { ensureStudioSvgFilters, getFilterCss } from '@/lib/postFilters';
import { getTextOverlayDomStyle } from '@/lib/studioLayersEngine';
import { formatCount, recordViewProgress, safeMediaUrl } from '@/lib/postsService';
import { nextViewCount } from '@/lib/postMedia';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import {
  claimPlayback,
  releasePlayback,
  stopAllPostPlayback,
  postAudioPlayer,
  useFeedSound,
  usePageVisible,
  useVoiceRoomActive,
  useElementSize,
} from '@/components/posts/postPlayback';
import { cn } from '@/lib/utils';

const MUSIC_MIX_VIDEO_VOLUME = 0.35;
const FIRST_REPORT_MS = 3000;
const REPORT_EVERY_MS = 10000;
const MIN_FINAL_REPORT_MS = 1500;

function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function InteractiveMediaOverlays({
  overlays = [],
  overlayWidth = 360,
  onBeforeNavigate,
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  if (!Array.isArray(overlays) || overlays.length === 0) return null;

  const textItems = overlays.filter((o) => !o.kind || o.kind === 'text');
  const interactiveItems = overlays.filter(
    (o) => o.kind === 'source_post' || o.kind === 'comment_reply'
  );

  const handleJump = (event, path) => {
    event.preventDefault();
    event.stopPropagation();
    if (!path) return;
    stopAllPostPlayback();
    onBeforeNavigate?.();
    navigate(path);
  };

  return (
    <>
      {textItems.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-[6] overflow-hidden" aria-hidden="true">
          {textItems.map((overlay) => (
            <span
              key={overlay.id}
              dir="auto"
              className="absolute whitespace-pre-wrap break-words text-center leading-tight"
              style={getTextOverlayDomStyle(overlay, overlayWidth)}
            >
              {overlay.text}
            </span>
          ))}
        </div>
      )}

      {interactiveItems.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-[15] overflow-hidden">
          {interactiveItems.map((item) => {
            if (item.kind === 'source_post' && item.targetPostId) {
              const targetPath = `/post/${item.targetPostId}`;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => handleJump(e, targetPath)}
                  onPointerDown={(e) => e.stopPropagation()}
                  aria-label={t('studio_ai.interactive.open_source_post_aria', {
                    author: item.authorName || 'Famo',
                    defaultValue: `الانتقال إلى المنشور الأصلي لـ ${item.authorName || 'Famo'}`,
                  })}
                  style={{
                    left: `${(item.x ?? 0.74) * 100}%`,
                    top: `${(item.y ?? 0.24) * 100}%`,
                    width: `${Math.max(0.2, Math.min(1, item.w ?? 0.34)) * 100}%`,
                    height: `${Math.max(0.18, Math.min(1, item.h ?? 0.34)) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="group/src pointer-events-auto absolute flex items-end justify-start rounded-2xl border border-white/25 bg-transparent p-1.5 text-start transition hover:border-fuchsia-400/90 hover:bg-fuchsia-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
                >
                  <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white shadow-md backdrop-blur-md transition group-hover/src:bg-fuchsia-600">
                    <span className="truncate">
                      🎬 @{item.authorName || 'Famo'} ·{' '}
                      {t('studio_ai.interactive.view_original_video', {
                        defaultValue: 'الفيديو الأصلي',
                      })}
                    </span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </span>
                </button>
              );
            }

            if (item.kind === 'comment_reply' && item.targetPostId) {
              const query = item.targetCommentId
                ? `?comment=${encodeURIComponent(item.targetCommentId)}`
                : '';
              const targetPath = `/post/${item.targetPostId}${query}`;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => handleJump(e, targetPath)}
                  onPointerDown={(e) => e.stopPropagation()}
                  aria-label={t('studio_ai.interactive.open_original_comment_aria', {
                    author: item.authorName || 'Famo',
                    defaultValue: `عرض تعليق ${item.authorName || 'Famo'} في الفيديو الأصلي`,
                  })}
                  style={{
                    left: `${(item.x ?? 0.5) * 100}%`,
                    top: `${(item.y ?? 0.22) * 100}%`,
                    width: `${Math.max(0.45, Math.min(0.92, item.w ?? 0.72)) * 100}%`,
                    minHeight: `${Math.max(0.12, Math.min(0.45, item.h ?? 0.16)) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className={cn(
                    'group/cmt pointer-events-auto absolute rounded-2xl text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400',
                    item.bakedInVideo
                      ? 'flex items-end justify-end p-1 hover:ring-2 hover:ring-white/60'
                      : 'border border-white/40 bg-white/92 p-2.5 text-slate-900 shadow-xl backdrop-blur-md hover:scale-[1.01]'
                  )}
                >
                  {!item.bakedInVideo && (
                    <div className="mb-1.5 flex items-start gap-2">
                      <img
                        src={item.authorAvatar || '/default-avatar.svg'}
                        alt=""
                        className="h-7 w-7 shrink-0 rounded-full object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-bold text-rose-600">
                          {t('studio_ai.interactive.reply_to_badge', {
                            author: item.authorName || 'Famo',
                            defaultValue: `رد على @${item.authorName || 'Famo'}`,
                          })}
                        </p>
                        <p className="line-clamp-3 text-xs font-semibold text-slate-800" dir="auto">
                          {item.commentText || item.text}
                        </p>
                      </div>
                    </div>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-600/90 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-md backdrop-blur-sm transition group-hover/cmt:bg-rose-500">
                    <MessageSquare className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {t('studio_ai.interactive.view_original_comment', {
                        defaultValue: 'عرض التعليق والفيديو الأصلي',
                      })}
                    </span>
                  </span>
                </button>
              );
            }

            return null;
          })}
        </div>
      )}
    </>
  );
}

function MediaOverlayBox({ aspect, fit = 'contain', overlays = [], onBeforeNavigate, children }) {
  const [setRef, size] = useElementSize();

  let box = null;
  if (fit === 'contain' && aspect && size.width > 0 && size.height > 0) {
    const containerAspect = size.width / size.height;
    box =
      containerAspect > aspect
        ? { width: size.height * aspect, height: size.height }
        : { width: size.width, height: size.width / aspect };
  }

  const boxStyle = box ? { width: box.width, height: box.height } : { width: '100%', height: '100%' };
  const overlayWidth = box ? box.width : size.width || 360;

  return (
    <div ref={setRef} className="absolute inset-0 flex items-center justify-center overflow-hidden">
      <div className="relative" style={boxStyle}>
        {children}
        <InteractiveMediaOverlays
          overlays={overlays}
          overlayWidth={overlayWidth}
          onBeforeNavigate={onBeforeNavigate}
        />
      </div>
    </div>
  );
}

/**
 * Video player for feed cards and Reels (`variant="reel"`).
 * Muted autoplay first, tap-to-unmute, honours trim + loop, CSS filter + text overlays,
 * mixes licensed audio track, pauses when voice room is active, and reports watch progress.
 */
export default function VideoPostPlayer({
  post,
  active,
  preload = 'metadata',
  variant = 'card',
  fit,
  className,
  onBeforeNavigate,
  onViewCountChange = null,
  showViewCount = true,
}) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';
  const videoRef = useRef(null);
  const progressRef = useRef(null);
  const [soundOn, setSoundOn] = useFeedSound();
  const voiceActive = useVoiceRoomActive();
  const pageVisible = usePageVisible();

  const [userPaused, setUserPaused] = useState(false);
  const [aspect, setAspect] = useState(null);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scrubTime, setScrubTime] = useState({ current: 0, duration: 0 });
  const [isScrubbing, setIsScrubbing] = useState(false);
  const lastClockSyncRef = useRef(0);
  const [viewCount, setViewCount] = useState(() =>
    Math.max(0, Number(post.view_count ?? post.viewCount ?? post.viewsCount ?? 0))
  );
  const prevPostIdRef = useRef(post.id);
  const viewTriggeredForRef = useRef(null);
  const onViewCountChangeRef = useRef(onViewCountChange);
  onViewCountChangeRef.current = onViewCountChange;

  useEffect(() => {
    const incoming = Math.max(0, Number(post.view_count ?? post.viewCount ?? post.viewsCount ?? 0));
    if (String(prevPostIdRef.current) !== String(post.id)) {
      prevPostIdRef.current = post.id;
      viewTriggeredForRef.current = null;
      setViewCount(incoming);
    } else if (incoming > 0) {
      setViewCount((prev) => Math.max(prev, incoming));
    }
  }, [post.id, post.view_count, post.viewCount, post.viewsCount]);

  useEffect(() => {
    const onViewUpdated = (event) => {
      const detail = event?.detail;
      if (!detail || String(detail.postId) !== String(post.id)) return;
      const next = Number(detail.viewCount);
      if (Number.isFinite(next) && next >= 0) {
        setViewCount((prev) => (next === 0 && prev > 0 ? prev : Math.max(prev, next)));
      }
    };
    window.addEventListener('famo-post-view-updated', onViewUpdated);
    return () => window.removeEventListener('famo-post-view-updated', onViewUpdated);
  }, [post.id]);

  useEffect(() => {
    ensureStudioSvgFilters();
  }, []);

  const src = safeMediaUrl(post.mediaUrl ?? post.media_url);
  const poster = safeMediaUrl(post.thumbnailUrl ?? post.thumbnail_url) || undefined;
  const musicUrl = post.audio?.audioUrl || post.audio?.audio_url || null;
  const rawTrimStart = post.trimStart ?? post.trim_start_sec ?? null;
  const rawTrimEnd = post.trimEnd ?? post.trim_end_sec ?? null;
  const hasTrim = rawTrimStart != null || rawTrimEnd != null;
  const trimStart = Math.max(0, Number(rawTrimStart) || 0);
  const filterCss = getFilterCss(post.filterPreset ?? post.filter_preset);
  const overlays = Array.isArray(post.textOverlays) ? post.textOverlays : Array.isArray(post.text_overlays) ? post.text_overlays : [];
  const isMoment = (post.contentKind ?? post.content_kind) === 'moment';
  const effectiveFit = fit || (isMoment ? 'cover' : overlays.length > 0 || (aspect && aspect > 1.05) ? 'contain' : 'cover');
  const shouldPlay = Boolean(active && !userPaused && pageVisible && src && !failed);
  const effectiveSoundOn = soundOn && !voiceActive;
  const originalAudio = post.originalAudio ?? post.original_audio ?? true;
  const audioVolume = post.audioVolume ?? post.audio_volume ?? 1;

  // ---- watch-progress reporting -------------------------------------------------------
  const watchRef = useRef({ watched: 0, lastTime: null, sent: 0, lastSentAt: 0, loops: 0, completed: false });
  const postIdRef = useRef(post.id);
  postIdRef.current = post.id;

  const applyServerViewResult = useCallback((res) => {
    if (!res?.success) return;
    setViewCount((current) => {
      const computed = nextViewCount(current, res);
      const resolved = computed === 0 && current > 0 ? current : Math.max(current, computed);
      if (resolved !== current || (res.view_count != null && Number.isFinite(Number(res.view_count)))) {
        onViewCountChangeRef.current?.(postIdRef.current, resolved);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('famo-post-view-updated', {
              detail: { postId: postIdRef.current, viewCount: resolved },
            })
          );
        }
      }
      return resolved;
    });
  }, []);

  const triggerVideoViewCount = useCallback(async () => {
    const targetId = postIdRef.current;
    if (!user?.id || !targetId) return;
    if (String(viewTriggeredForRef.current) === String(targetId)) return;
    viewTriggeredForRef.current = targetId;
    try {
      const { data, error: viewErr } = await supabase.rpc('increment_post_view_with_cooldown', {
        p_post_id: targetId,
        p_user_id: user.id,
      });
      if (!viewErr && data?.success) {
        applyServerViewResult(data);
      }
    } catch {
      /* ignore view telemetry errors */
    }
  }, [user?.id, applyServerViewResult]);

  const flushWatch = useCallback(
    (force) => {
      const state = watchRef.current;
      const video = videoRef.current;
      const durSec = (rawTrimEnd ?? video?.duration) || post.durationSeconds || post.duration_seconds || 0;
      const durationMs = Math.round((durSec - trimStart) * 1000);
      const newWatch = state.watched - state.sent;
      const now = Date.now();
      const due =
        state.sent === 0
          ? state.watched >= FIRST_REPORT_MS
          : newWatch >= REPORT_EVERY_MS && now - state.lastSentAt >= REPORT_EVERY_MS;
      const final = force && state.watched >= MIN_FINAL_REPORT_MS && newWatch > 400;
      if (!due && !final) return;
      state.sent = state.watched;
      state.lastSentAt = now;
      void recordViewProgress(postIdRef.current, {
        watchMs: state.watched,
        durationMs: Math.max(0, durationMs),
        completed: state.completed,
      });
    },
    [rawTrimEnd, post.durationSeconds, post.duration_seconds, trimStart]
  );

  const flushRef = useRef(flushWatch);
  useEffect(() => {
    flushRef.current = flushWatch;
  }, [flushWatch]);

  useEffect(() => {
    if (!active) return undefined;
    watchRef.current = { watched: 0, lastTime: null, sent: 0, lastSentAt: 0, loops: 0, completed: false };
    return () => flushRef.current(true);
  }, [active]);

  useEffect(() => {
    if (!active || pageVisible) return;
    flushRef.current(true);
  }, [active, pageVisible]);

  // ---- element volume / mute ----------------------------------------------------------
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const mutedByMix = Boolean(musicUrl) && originalAudio === false;
    video.muted = !effectiveSoundOn || mutedByMix;
    video.volume = musicUrl && originalAudio !== false ? MUSIC_MIX_VIDEO_VOLUME : 1;
  }, [effectiveSoundOn, musicUrl, originalAudio, active]);

  // ---- play / pause -------------------------------------------------------------------
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    const pause = () => {
      try {
        video.pause();
      } catch {
        /* ignore */
      }
    };

    if (!shouldPlay) {
      pause();
      releasePlayback(post.id);
      return undefined;
    }

    claimPlayback(post.id, pause);
    const attempt = video.play();
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(() => {
        if (!video.muted) {
          video.muted = true;
          setSoundOn(false);
          video.play().catch(() => {});
        }
      });
    }
    return () => {
      pause();
      releasePlayback(post.id);
    };
  }, [shouldPlay, post.id, setSoundOn]);

  // ---- licensed music mix -------------------------------------------------------------
  useEffect(() => {
    if (!shouldPlay || !effectiveSoundOn || !musicUrl) return undefined;
    void postAudioPlayer.play(musicUrl, audioVolume);
    return () => postAudioPlayer.pause();
  }, [shouldPlay, effectiveSoundOn, musicUrl, audioVolume]);

  useEffect(() => {
    const video = videoRef.current;
    return () => {
      if (video) {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  // ---- video events -------------------------------------------------------------------
  const handleLoadedMetadata = (event) => {
    const video = event.currentTarget;
    if (video.videoWidth && video.videoHeight) setAspect(video.videoWidth / video.videoHeight);
    if (trimStart > 0 && video.currentTime < trimStart) video.currentTime = trimStart;
    const trimEnd = rawTrimEnd != null && Number(rawTrimEnd) > trimStart ? Number(rawTrimEnd) : null;
    const end = trimEnd ?? video.duration;
    if (Number.isFinite(end) && end > trimStart) {
      setScrubTime({ current: 0, duration: end - trimStart });
    }
  };

  const handleTimeUpdate = (event) => {
    const video = event.currentTarget;
    const current = video.currentTime;
    const trimEnd = rawTrimEnd != null && Number(rawTrimEnd) > trimStart ? Number(rawTrimEnd) : null;
    const end = trimEnd ?? video.duration;
    const state = watchRef.current;

    if (state.lastTime != null && !video.paused) {
      const delta = (current - state.lastTime) * 1000;
      if (delta > 0 && delta < 2000) state.watched += delta;
    }
    state.lastTime = current;

    if (hasTrim && Number.isFinite(end) && current >= end - 0.05) {
      state.loops += 1;
      state.completed = true;
      state.lastTime = null;
      video.currentTime = trimStart;
      postAudioPlayer.restart();
      if (!video.paused) video.play().catch(() => {});
    }

    if (Number.isFinite(end) && end > trimStart) {
      const clipDur = end - trimStart;
      const clipCur = Math.min(clipDur, Math.max(0, current - trimStart));
      const pct = Math.min(1, Math.max(0, clipCur / clipDur));
      if (progressRef.current) {
        progressRef.current.style.transform = `scaleX(${pct})`;
      }
      if (pct > 0.9) state.completed = true;
      const now = Date.now();
      if (!isScrubbing && now - lastClockSyncRef.current >= 250) {
        lastClockSyncRef.current = now;
        setScrubTime({ current: clipCur, duration: clipDur });
      }
    }
    if (active) flushWatch(false);
  };

  const handleSeekChange = (event) => {
    event.stopPropagation();
    const video = videoRef.current;
    if (!video || scrubTime.duration <= 0) return;
    const nextOffset = Math.min(scrubTime.duration, Math.max(0, Number(event.target.value) || 0));
    video.currentTime = trimStart + nextOffset;
    setScrubTime((prev) => ({ ...prev, current: nextOffset }));
    if (progressRef.current) {
      const pct = Math.min(1, Math.max(0, nextOffset / scrubTime.duration));
      progressRef.current.style.transform = `scaleX(${pct})`;
    }
  };

  const handleEnded = (event) => {
    const video = event.currentTarget;
    const state = watchRef.current;
    state.completed = true;
    state.loops += 1;
    state.lastTime = null;
    video.currentTime = trimStart;
    postAudioPlayer.restart();
    if (shouldPlay) video.play().catch(() => {});
  };

  const handleTap = () => {
    if (!effectiveSoundOn && !voiceActive && active && !userPaused) {
      setSoundOn(true);
      return;
    }
    setUserPaused((prev) => !prev);
  };

  const handleKeyDown = (event) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      handleTap();
    }
  };

  const isReel = variant === 'reel';

  return (
    <div
      className={cn('absolute inset-0 bg-black', className)}
      role="button"
      tabIndex={0}
      aria-label={userPaused ? t('feed.video.play', 'Play video') : t('feed.video.pause', 'Pause video')}
      onClick={handleTap}
      onKeyDown={handleKeyDown}
    >
      {poster && (
        <img
          src={poster}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-2xl"
          loading="lazy"
          decoding="async"
        />
      )}
      <MediaOverlayBox
        aspect={aspect}
        fit={effectiveFit}
        overlays={overlays}
        onBeforeNavigate={onBeforeNavigate}
      >
        {src && !failed ? (
          <video
            ref={videoRef}
            src={src}
            poster={poster}
            className={cn('h-full w-full', effectiveFit === 'contain' ? 'object-contain' : 'object-cover')}
            style={filterCss !== 'none' ? { filter: filterCss } : undefined}
            playsInline
            muted
            loop={!hasTrim}
            preload={preload}
            disablePictureInPicture
            controlsList="nodownload noremoteplayback"
            onLoadedMetadata={handleLoadedMetadata}
            onPlay={() => {
              void triggerVideoViewCount();
            }}
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleEnded}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onCanPlay={() => setBuffering(false)}
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-sm text-white/70">
            {t('feed.video.unavailable', 'Video unavailable')}
          </div>
        )}
      </MediaOverlayBox>

      {buffering && active && !failed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="h-9 w-9 animate-spin text-white/80" aria-hidden="true" />
        </div>
      )}

      {userPaused && !failed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black/45 text-white">
            <Play className="ms-1 h-8 w-8" aria-hidden="true" />
          </span>
        </div>
      )}

      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          if (voiceActive) return;
          setSoundOn(!soundOn);
        }}
        className={cn(
          'absolute z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition hover:bg-black/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
          isReel ? 'end-3 top-16' : 'end-3 top-3'
        )}
        aria-label={effectiveSoundOn ? t('feed.video.mute', 'Mute') : t('feed.video.unmute', 'Unmute')}
        aria-pressed={effectiveSoundOn}
      >
        {effectiveSoundOn ? (
          <Volume2 className="h-5 w-5" aria-hidden="true" />
        ) : (
          <VolumeX className="h-5 w-5" aria-hidden="true" />
        )}
      </button>

      {showViewCount && (
        <div
          className={cn(
            'pointer-events-none absolute z-10 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur-sm',
            isReel ? 'end-14 top-[4.15rem]' : 'end-14 top-3'
          )}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{formatCount(viewCount, activeLocale)}</span>
        </div>
      )}

      {!effectiveSoundOn && active && !failed && (
        <span
          className={cn(
            'pointer-events-none absolute start-3 z-10 max-w-[60%] rounded-full bg-black/55 px-3 py-1 text-xs font-medium text-white',
            isReel ? 'top-16' : 'top-3'
          )}
        >
          {voiceActive
            ? t('feed.video.muted_voice_room', 'Muted – voice room active')
            : t('feed.video.tap_to_unmute', 'Tap to unmute')}
        </span>
      )}

      {isReel && scrubTime.duration > 0 ? (
        <div
          className="group/seek absolute inset-x-0 bottom-0 z-20 flex flex-col justify-end px-2 pb-1 pt-3"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {(isScrubbing || !isMoment || scrubTime.duration >= 30) && (
            <span className="pointer-events-none mb-1 self-start rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white/90 backdrop-blur-sm">
              {formatClock(scrubTime.current)} / {formatClock(scrubTime.duration)}
            </span>
          )}
          <div className="relative flex h-3 items-center">
            <div className="pointer-events-none relative h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/seek:h-1.5">
              <div
                ref={progressRef}
                className="h-full w-full origin-left bg-rose-500 rtl:origin-right"
                style={{ transform: 'scaleX(0)' }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, scrubTime.duration)}
              step={0.1}
              value={Math.min(scrubTime.duration, scrubTime.current)}
              onChange={handleSeekChange}
              onPointerDown={(e) => {
                e.stopPropagation();
                setIsScrubbing(true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setIsScrubbing(false);
              }}
              onPointerCancel={() => setIsScrubbing(false)}
              aria-label={t('feed.video.seek', 'Seek video')}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </div>
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/20" aria-hidden="true">
          <div
            ref={progressRef}
            className="h-full w-full origin-left bg-white/90 rtl:origin-right"
            style={{ transform: 'scaleX(0)' }}
          />
        </div>
      )}
    </div>
  );
}
