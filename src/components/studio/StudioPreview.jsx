import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Maximize2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { ensureStudioSvgFilters, getFilterCss } from '@/lib/postFilters';
import { createLicensedPostPlayer } from '@/lib/studioService';
import {
  drawCanvasWithBackground,
  resolveCustomBgUrl,
} from '@/components/studio/VirtualBackgroundPicker';
import { ensurePersonSegmenter } from '@/lib/virtualBackgroundSegmenter';
import {
  ensureFaceLandmarker,
  getStyleEffectCssFilter,
  hasActiveArEffects,
  preloadFaceLandmarkerIdle,
  renderArEffectsOnCanvas,
  resetFaceArState,
  subscribeFaceLandmarker,
} from '@/lib/faceArEngine';
import {
  DEFAULT_COMPOSITION_CONFIG,
  drawReplyCommentStickerOnCanvas,
  drawSourceVideoComposition,
  resolveCompositionBox,
} from '@/lib/videoComposition';
import {
  drawImageLayersOnCanvas,
  getTextOverlayDomStyle,
  hitTestLayerBoxes,
} from '@/lib/studioLayersEngine';
import { formatDuration } from '@/lib/mediaProcessing';

const KEY_STEP = 0.01;
const clamp01 = (n) => Math.min(1, Math.max(0, n));

/**
 * Live preview of the post: media + real-time AI Person Segmentation Virtual Background +
 * Face AR Makeup/Accessories/Styles + Multi-Layer Image Overlays + Imported Video Overlay / Video Comment PiP +
 * Creator Reply Sticker + CSS filter + styled draggable text overlays + playback speed + trim-aware looping playback.
 */
const StudioPreview = ({
  kind,
  mediaUrl,
  videoRef,
  filterPreset,
  bgPreset = 'none',
  customBgUrl = '',
  arEffects = null,
  imageLayers = [],
  selectedImageId = null,
  onMoveImageLayer,
  onSelectImageLayer,
  onScaleImageLayer,
  customVideoOverlay = null,
  onMoveCustomVideo,
  onScaleVideoOverlay,
  sourceVideoPost = null,
  compositionConfig = null,
  onMoveComposition,
  sourceControlRef = null,
  onSourceStatusChange,
  replyCommentSticker = null,
  onMoveReplySticker,
  fullscreen = false,
  aspectClass = 'aspect-[9/16] max-w-[320px]',
  fit = 'contain',
  overlays = [],
  selectedOverlayId,
  onSelectOverlay,
  onMoveOverlay,
  onScaleOverlay,
  playbackSpeed = 1,
  trimStart,
  trimEnd,
  audioTrack,
  audioVolume = 1,
  mixOriginal = true,
}) => {
  const { t } = useTranslation();
  const internalVideoRef = useRef(null);
  const sourceVideoElRef = useRef(null);
  const sourceThumbImgRef = useRef(null);
  const replyAvatarImgRef = useRef(null);
  const lastReplyBoxRef = useRef(null);
  const imageMapRef = useRef(new Map());
  const lastImageBoxesRef = useRef([]);
  const imgRef = useRef(null);
  const bgCanvasRef = useRef(null);
  const customBgImgRef = useRef(null);
  const activeVideoRef = videoRef || internalVideoRef;
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const wantAudioRef = useRef(false);
  const dragRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const [width, setWidth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const [sourceTime, setSourceTime] = useState(0);
  const [sourceDuration, setSourceDuration] = useState(0);
  const sourceManualPauseRef = useRef(false);
  const [soundOn, setSoundOn] = useState(false);
  const [segmenterTick, setSegmenterTick] = useState(0);

  const hasTrack = Boolean(audioTrack?.audio_url || audioTrack?.file_url);
  const baseFilterCss = getFilterCss(filterPreset);
  const styleFilterCss = getStyleEffectCssFilter(arEffects?.styleEffect);
  const filterCss =
    [baseFilterCss && baseFilterCss !== 'none' ? baseFilterCss : '', styleFilterCss || '']
      .filter(Boolean)
      .join(' ') || 'none';
  const baseCanvasFilterCss = getFilterCss(filterPreset, { forCanvas: true });
  const canvasFilterCss =
    [baseCanvasFilterCss && baseCanvasFilterCss !== 'none' ? baseCanvasFilterCss : '', styleFilterCss || '']
      .filter(Boolean)
      .join(' ') || 'none';

  const activeImportedVideoUrl = customVideoOverlay?.url || sourceVideoPost?.media_url || '';
  const activeImportedComp = customVideoOverlay || compositionConfig || DEFAULT_COMPOSITION_CONFIG;
  const isImportedVideoVisible = customVideoOverlay
    ? customVideoOverlay.visible !== false
    : Boolean(sourceVideoPost);

  const hasVirtualBg = Boolean(bgPreset && bgPreset !== 'none');
  const hasAr = hasActiveArEffects(arEffects);
  const hasImages = Array.isArray(imageLayers) && imageLayers.some((l) => l && l.visible !== false);
  const hasCanvasComposite = Boolean(
    hasVirtualBg ||
      hasAr ||
      hasImages ||
      Boolean(activeImportedVideoUrl && isImportedVideoVisible) ||
      (replyCommentSticker && !replyCommentSticker.bakedInVideo)
  );
  const cleanCustomBgUrl = resolveCustomBgUrl(customBgUrl);
  const objectFitClass = fit === 'cover' ? 'object-cover' : 'object-contain';
  const compactHud = !fullscreen && width > 0 && width < 210;

  useEffect(() => {
    ensureStudioSvgFilters();
    preloadFaceLandmarkerIdle();
    return subscribeFaceLandmarker(() => {
      setSegmenterTick((n) => n + 1);
    });
  }, []);

  useEffect(() => {
    if (hasTrack) {
      setSoundOn(true);
    }
  }, [hasTrack, audioTrack?.id]);

  // Preload custom background image
  useEffect(() => {
    if (!cleanCustomBgUrl) {
      customBgImgRef.current = null;
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!cancelled) {
        customBgImgRef.current = img;
        setSegmenterTick((n) => n + 1);
      }
    };
    img.src = cleanCustomBgUrl;
    return () => {
      cancelled = true;
    };
  }, [cleanCustomBgUrl]);

  // Preload source post thumbnail + reply avatar
  useEffect(() => {
    if (!sourceVideoPost?.thumbnail_url) {
      sourceThumbImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      sourceThumbImgRef.current = img;
      setSegmenterTick((n) => n + 1);
    };
    img.src = sourceVideoPost.thumbnail_url;
  }, [sourceVideoPost?.thumbnail_url]);

  useEffect(() => {
    if (!replyCommentSticker?.authorAvatar) {
      replyAvatarImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      replyAvatarImgRef.current = img;
      setSegmenterTick((n) => n + 1);
    };
    img.src = replyCommentSticker.authorAvatar;
  }, [replyCommentSticker?.authorAvatar]);

  // Preload Image Overlays into HTMLImageElement cache
  useEffect(() => {
    const activeIds = new Set((imageLayers || []).map((l) => l.id));
    for (const key of imageMapRef.current.keys()) {
      if (!activeIds.has(key)) imageMapRef.current.delete(key);
    }
    for (const layer of imageLayers || []) {
      if (!layer?.url || imageMapRef.current.has(layer.id)) continue;
      const img = new Image();
      if (/^https?:\/\//i.test(layer.url)) img.crossOrigin = 'anonymous';
      img.onload = () => {
        imageMapRef.current.set(layer.id, img);
        setSegmenterTick((n) => n + 1);
      };
      img.src = layer.url;
    }
    setSegmenterTick((n) => n + 1);
  }, [imageLayers]);

  useEffect(() => {
    if (!hasVirtualBg) return undefined;
    let cancelled = false;
    ensurePersonSegmenter().then(() => {
      if (!cancelled) setSegmenterTick((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [hasVirtualBg]);

  useEffect(() => {
    if (!hasAr) {
      resetFaceArState();
      return undefined;
    }
    let cancelled = false;
    ensureFaceLandmarker()
      .then(() => {
        if (!cancelled) setSegmenterTick((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasAr]);

  // Apply Playback Speed to main video
  useEffect(() => {
    const video = activeVideoRef?.current;
    if (!video || kind !== 'video') return;
    const safeSpeed = Math.max(0.5, Math.min(2, Number(playbackSpeed) || 1));
    video.playbackRate = safeSpeed;
  }, [activeVideoRef, kind, playbackSpeed, mediaUrl]);

  // Synchronize imported video playback with main preview video unless manually controlled by creator
  useEffect(() => {
    const sv = sourceVideoElRef.current;
    if (!sv || !activeImportedVideoUrl) return;
    sv.muted = !soundOn || Boolean(activeImportedComp?.sourceMuted);
    if (playing && !sourceManualPauseRef.current) {
      sv.play().catch(() => {});
    } else if (!playing && !sourcePlaying) {
      sv.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, soundOn, activeImportedComp?.sourceMuted, activeImportedVideoUrl]);

  const toggleSourcePlay = useCallback(() => {
    const sv = sourceVideoElRef.current;
    if (!sv || !activeImportedVideoUrl) return;
    if (sv.paused) {
      sourceManualPauseRef.current = false;
      sv.muted = !soundOn || Boolean(activeImportedComp?.sourceMuted);
      sv.play().catch(() => {});
    } else {
      sourceManualPauseRef.current = true;
      sv.pause();
    }
  }, [activeImportedVideoUrl, soundOn, activeImportedComp?.sourceMuted]);

  const restartSourcePlay = useCallback(() => {
    const sv = sourceVideoElRef.current;
    if (!sv || !activeImportedVideoUrl) return;
    sv.currentTime = Number(customVideoOverlay?.startOffset) || 0;
    setSourceTime(sv.currentTime);
    setSegmenterTick((n) => n + 1);
    if (!sourceManualPauseRef.current) {
      sv.play().catch(() => {});
    }
  }, [activeImportedVideoUrl, customVideoOverlay?.startOffset]);

  const seekSourcePlay = useCallback(
    (sec) => {
      const sv = sourceVideoElRef.current;
      if (!sv || !activeImportedVideoUrl) return;
      const safe = Math.max(0, Math.min(Number(sec) || 0, Math.max(0, (sv.duration || sourceDuration || 0) - 0.05)));
      sv.currentTime = safe;
      setSourceTime(safe);
      setSegmenterTick((n) => n + 1);
    },
    [activeImportedVideoUrl, sourceDuration]
  );

  useEffect(() => {
    if (sourceControlRef) {
      sourceControlRef.current = {
        togglePlay: toggleSourcePlay,
        restart: restartSourcePlay,
        seek: seekSourcePlay,
      };
    }
  }, [sourceControlRef, toggleSourcePlay, restartSourcePlay, seekSourcePlay]);

  useEffect(() => {
    onSourceStatusChange?.({
      playing: sourcePlaying,
      currentTime: sourceTime,
      duration: sourceDuration,
    });
  }, [onSourceStatusChange, sourcePlaying, sourceTime, sourceDuration]);

  // Live Canvas compositor for Virtual Background, Face AR, Image Overlays, Imported Video PiP, and Reply Sticker
  useEffect(() => {
    if (!hasCanvasComposite) return undefined;
    const canvas = bgCanvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return undefined;

    let rafId = 0;
    let stopped = false;

    const renderOnce = () => {
      const mediaEl = kind === 'video' ? activeVideoRef?.current : imgRef.current;
      if (!mediaEl) return;
      const ready =
        kind === 'video'
          ? mediaEl.readyState >= 2 && mediaEl.videoWidth > 0
          : mediaEl.complete && mediaEl.naturalWidth > 0;
      if (!ready) return;

      const srcW = kind === 'video' ? mediaEl.videoWidth : mediaEl.naturalWidth;
      const srcH = kind === 'video' ? mediaEl.videoHeight : mediaEl.naturalHeight;
      const isPortraitFrame =
        fit === 'cover' && (fullscreen || String(aspectClass).includes('9/16'));
      const targetW = 540;
      const targetH = isPortraitFrame
        ? Math.round((targetW * 16) / 9)
        : Math.max(360, Math.round((targetW * srcH) / Math.max(1, srcW)));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const nowSec = kind === 'video' ? mediaEl.currentTime || 0 : performance.now() / 1000;

      drawCanvasWithBackground(
        ctx,
        mediaEl,
        canvas.width,
        canvas.height,
        bgPreset,
        customBgImgRef.current || cleanCustomBgUrl,
        canvasFilterCss,
        { timeSec: nowSec }
      );

      if (hasAr) {
        renderArEffectsOnCanvas(ctx, canvas.width, canvas.height, arEffects, { timeSec: nowSec });
      }

      if (activeImportedVideoUrl && isImportedVideoVisible) {
        drawSourceVideoComposition(
          ctx,
          sourceVideoElRef.current,
          customVideoOverlay ? null : sourceThumbImgRef.current,
          canvas.width,
          canvas.height,
          activeImportedComp,
          {
            authorName: customVideoOverlay
              ? ''
              : sourceVideoPost?.author?.name || sourceVideoPost?.author_name || '',
          }
        );
      }

      if (imageLayers?.length > 0) {
        lastImageBoxesRef.current = drawImageLayersOnCanvas(
          ctx,
          imageLayers,
          imageMapRef.current,
          canvas.width,
          canvas.height
        );
      } else {
        lastImageBoxesRef.current = [];
      }

      if (replyCommentSticker && !replyCommentSticker.bakedInVideo) {
        const box = drawReplyCommentStickerOnCanvas(
          ctx,
          replyCommentSticker,
          replyAvatarImgRef.current,
          canvas.width,
          canvas.height
        );
        if (box) lastReplyBoxRef.current = box;
      }
    };

    const needsLoop = kind === 'video' || hasAr || sourcePlaying;
    const loop = () => {
      if (stopped) return;
      renderOnce();
      if (needsLoop) {
        rafId = window.requestAnimationFrame(loop);
      }
    };

    renderOnce();
    if (needsLoop) {
      rafId = window.requestAnimationFrame(loop);
    }

    return () => {
      stopped = true;
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [
    hasCanvasComposite,
    hasAr,
    arEffects,
    imageLayers,
    customVideoOverlay,
    activeImportedVideoUrl,
    isImportedVideoVisible,
    activeImportedComp,
    sourceVideoPost,
    replyCommentSticker,
    fullscreen,
    kind,
    mediaUrl,
    bgPreset,
    cleanCustomBgUrl,
    canvasFilterCss,
    fit,
    aspectClass,
    playing,
    sourcePlaying,
    segmenterTick,
    activeVideoRef,
  ]);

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
  }, [mediaUrl, fullscreen]);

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
  }, [hasTrack, audioTrack?.id, audioTrack?.audio_url]);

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
  }, [kind, playing, soundOn, hasTrack, audioTrack?.id, audioTrack?.audio_url]);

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

  const resolvedAspectClass =
    fullscreen && aspectClass === 'aspect-[9/16] max-w-[320px]' ? 'w-full h-full' : aspectClass;

  const beginPinchIfReady = () => {
    if (pointersRef.current.size !== 2) return false;
    const pts = Array.from(pointersRef.current.values());
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    if (dist < 12) return false;

    const selText = (overlays || []).find((o) => o.id === selectedOverlayId && o.visible !== false);
    if (selText && onScaleOverlay) {
      pinchRef.current = { kind: 'overlay', id: selText.id, startDist: dist, baseVal: selText.size || 0.065 };
      dragRef.current = null;
      return true;
    }
    const selImg =
      (imageLayers || []).find((l) => l.id === selectedImageId && l.visible !== false) ||
      [...(imageLayers || [])].reverse().find((l) => l && l.visible !== false);
    if (selImg && onScaleImageLayer) {
      pinchRef.current = { kind: 'image', id: selImg.id, startDist: dist, baseVal: selImg.scale ?? 0.36 };
      dragRef.current = null;
      return true;
    }
    if (activeImportedVideoUrl && isImportedVideoVisible && onScaleVideoOverlay) {
      const ratio = String(aspectClass).includes('16/9') ? '16:9' : '9:16';
      const box = resolveCompositionBox(activeImportedComp, ratio);
      pinchRef.current = { kind: 'video', startDist: dist, baseVal: Number(activeImportedComp?.scale) || box.rw || 0.34 };
      dragRef.current = null;
      return true;
    }
    return false;
  };

  const handleContainerPointerDown = (event) => {
    if (fullscreen) {
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (beginPinchIfReady()) {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        return;
      }
    }

    onSelectOverlay?.(null);
    const point = pointerToNormalized(event);
    if (!point) return;

    if (replyCommentSticker && !replyCommentSticker.bakedInVideo && onMoveReplySticker) {
      const box = lastReplyBoxRef.current || {
        x: replyCommentSticker.x ?? 0.5,
        y: replyCommentSticker.y ?? 0.22,
        w: 0.72,
        h: 0.2,
      };
      if (Math.abs(point.x - box.x) <= box.w / 2 + 0.04 && Math.abs(point.y - box.y) <= box.h / 2 + 0.04) {
        dragRef.current = { kind: 'reply', startX: event.clientX, startY: event.clientY, startAt: Date.now(), moved: false };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        return;
      }
    }

    const hitImg = hitTestLayerBoxes(lastImageBoxesRef.current, point.x, point.y, 0.03);
    if (hitImg && onMoveImageLayer) {
      onSelectImageLayer?.(hitImg.id);
      dragRef.current = {
        kind: 'image',
        id: hitImg.id,
        startX: event.clientX,
        startY: event.clientY,
        startAt: Date.now(),
        moved: false,
      };
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }

    if (activeImportedVideoUrl && isImportedVideoVisible) {
      const ratio = String(aspectClass).includes('16/9') ? '16:9' : '9:16';
      const compBox = resolveCompositionBox(activeImportedComp, ratio);
      if (
        point.x >= compBox.rx - 0.03 &&
        point.x <= compBox.rx + compBox.rw + 0.03 &&
        point.y >= compBox.ry - 0.03 &&
        point.y <= compBox.ry + compBox.rh + 0.03
      ) {
        dragRef.current = {
          kind: compBox.isSplit ? 'split_source' : 'pip',
          startX: event.clientX,
          startY: event.clientY,
          startAt: Date.now(),
          moved: false,
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
    }
  };

  const handlePointerDown = (event, overlay) => {
    event.stopPropagation();
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    onSelectOverlay?.(overlay.id);
    if (beginPinchIfReady()) {
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }
    dragRef.current = { kind: 'overlay', id: overlay.id, startX: event.clientX, startY: event.clientY, startAt: Date.now(), moved: true };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const startCornerScale = (event, targetKind, id, baseVal) => {
    event.stopPropagation();
    event.preventDefault();
    dragRef.current = {
      kind: targetKind,
      id,
      startX: event.clientX,
      startY: event.clientY,
      baseVal,
      moved: true,
    };
    containerRef.current?.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event) => {
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }
    if (pinchRef.current && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const factor = Math.max(0.35, Math.min(2.8, dist / Math.max(12, pinchRef.current.startDist)));
      const p = pinchRef.current;
      if (p.kind === 'overlay') {
        onScaleOverlay?.(p.id, Number(Math.max(0.03, Math.min(0.16, p.baseVal * factor)).toFixed(3)));
      } else if (p.kind === 'image') {
        onScaleImageLayer?.(p.id, Number(Math.max(0.12, Math.min(0.9, p.baseVal * factor)).toFixed(2)));
      } else if (p.kind === 'video') {
        onScaleVideoOverlay?.(Number(Math.max(0.16, Math.min(0.85, p.baseVal * factor)).toFixed(2)));
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'scale_overlay' || drag.kind === 'scale_image' || drag.kind === 'scale_video') {
      const rectW = Math.max(220, containerRef.current?.clientWidth || 320);
      const delta = ((event.clientX - drag.startX) + (event.clientY - drag.startY)) / rectW;
      if (drag.kind === 'scale_overlay') {
        const nextSize = Math.max(0.03, Math.min(0.16, drag.baseVal * (1 + delta * 1.45)));
        onScaleOverlay?.(drag.id, Number(nextSize.toFixed(3)));
      } else if (drag.kind === 'scale_image') {
        const nextScale = Math.max(0.12, Math.min(0.9, drag.baseVal + delta * 0.95));
        onScaleImageLayer?.(drag.id, Number(nextScale.toFixed(2)));
      } else if (drag.kind === 'scale_video') {
        const nextScale = Math.max(0.16, Math.min(0.85, drag.baseVal + delta * 0.95));
        onScaleVideoOverlay?.(Number(nextScale.toFixed(2)));
      }
      return;
    }

    if (drag.startX != null && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= 7 && !drag.moved) {
      return;
    }
    drag.moved = true;
    if (drag.kind === 'split_source') return;

    const point = pointerToNormalized(event);
    if (!point) return;
    if (drag.kind === 'overlay') {
      onMoveOverlay?.(drag.id, point.x, point.y);
    } else if (drag.kind === 'image') {
      onMoveImageLayer?.(drag.id, point.x, point.y);
    } else if (drag.kind === 'pip') {
      if (customVideoOverlay && onMoveCustomVideo) {
        onMoveCustomVideo(point.x, point.y);
      }
      onMoveComposition?.(point.x, point.y);
    } else if (drag.kind === 'reply') {
      onMoveReplySticker?.(point.x, point.y);
    }
  };

  const handlePointerUp = (event) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    const drag = dragRef.current;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    containerRef.current?.releasePointerCapture?.(event.pointerId);
    if (drag && (drag.kind === 'pip' || drag.kind === 'split_source') && !drag.moved && Date.now() - drag.startAt < 400) {
      toggleSourcePlay();
    }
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

  const visibleTextOverlays = (overlays || []).filter(
    (o) => o.kind !== 'source_post' && o.kind !== 'comment_reply' && o.visible !== false
  );

  const activeSelectedImg =
    (imageLayers || []).find((l) => l && l.id === selectedImageId && l.visible !== false) ||
    ((imageLayers || []).filter((l) => l && l.visible !== false).length === 1
      ? (imageLayers || []).find((l) => l && l.visible !== false)
      : null);

  const pipRatio = String(aspectClass).includes('16/9') ? '16:9' : '9:16';
  const activePipBox =
    activeImportedVideoUrl && isImportedVideoVisible
      ? resolveCompositionBox(activeImportedComp, pipRatio)
      : null;

  return (
    <div
      ref={containerRef}
      className={`relative mx-auto w-full overflow-hidden bg-black ${
        fullscreen
          ? `touch-none h-full ${resolvedAspectClass}`
          : `touch-pan-y max-h-[72vh] rounded-2xl ${resolvedAspectClass}`
      }`}
      onPointerDown={handleContainerPointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      {activeImportedVideoUrl && (
        <video
          key={activeImportedVideoUrl}
          ref={sourceVideoElRef}
          src={activeImportedVideoUrl}
          crossOrigin={/^https?:\/\//i.test(activeImportedVideoUrl) ? 'anonymous' : undefined}
          hidden
          loop={customVideoOverlay ? customVideoOverlay.loop !== false : true}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          onPlay={() => setSourcePlaying(true)}
          onPause={() => setSourcePlaying(false)}
          onLoadedData={() => setSegmenterTick((n) => n + 1)}
          onLoadedMetadata={(e) => {
            const d = Number(e.currentTarget.duration);
            if (Number.isFinite(d) && d > 0) setSourceDuration(d);
            if (customVideoOverlay?.startOffset) {
              e.currentTarget.currentTime = Number(customVideoOverlay.startOffset) || 0;
            }
            setSegmenterTick((n) => n + 1);
          }}
          onTimeUpdate={(e) => {
            setSourceTime(e.currentTarget.currentTime || 0);
          }}
          onSeeked={() => setSegmenterTick((n) => n + 1)}
        />
      )}

      {kind === 'video' ? (
        <video
          ref={activeVideoRef}
          src={mediaUrl}
          className={`absolute inset-0 h-full w-full ${objectFitClass} ${
            hasCanvasComposite ? 'opacity-0 pointer-events-none' : ''
          }`}
          style={!hasCanvasComposite && filterCss !== 'none' ? { filter: filterCss } : undefined}
          playsInline
          muted
          preload="auto"
          loop={false}
          onLoadedData={() => setSegmenterTick((n) => n + 1)}
          onSeeked={() => setSegmenterTick((n) => n + 1)}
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
          ref={imgRef}
          src={mediaUrl}
          alt={t('studio.preview.alt', 'Post preview')}
          className={`absolute inset-0 h-full w-full ${objectFitClass} ${
            hasCanvasComposite ? 'opacity-0 pointer-events-none' : ''
          }`}
          style={!hasCanvasComposite && filterCss !== 'none' ? { filter: filterCss } : undefined}
          draggable={false}
          onLoad={() => setSegmenterTick((n) => n + 1)}
        />
      )}

      {hasCanvasComposite && (
        <canvas
          ref={bgCanvasRef}
          className={`absolute inset-0 h-full w-full ${objectFitClass} pointer-events-none`}
          aria-hidden="true"
        />
      )}

      {/* On-Screen Interactive Scale Handle for Selected Image Layer */}
      {activeSelectedImg && onScaleImageLayer && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-10 rounded-xl border border-dashed border-indigo-400/80"
          style={{
            left: `${(activeSelectedImg.x ?? 0.5) * 100}%`,
            top: `${(activeSelectedImg.y ?? 0.36) * 100}%`,
            width: `${Math.round((activeSelectedImg.scale ?? 0.36) * 100)}%`,
            aspectRatio: activeSelectedImg.shape === 'circle' ? '1 / 1' : '4 / 4',
            transform: 'translate(-50%, -50%)',
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            title={t('studio_ai.layers.drag_to_scale', { defaultValue: 'اسحب لتكبير أو تصغير الطبقة' })}
            onPointerDown={(e) =>
              startCornerScale(e, 'scale_image', activeSelectedImg.id, activeSelectedImg.scale ?? 0.36)
            }
            className="pointer-events-auto absolute -bottom-3 -right-3 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white shadow-lg touch-none cursor-nwse-resize"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* On-Screen Interactive Scale Handle for Imported Video PiP Layer */}
      {activePipBox && !activePipBox.isSplit && onScaleVideoOverlay && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-10 rounded-xl border border-dashed border-fuchsia-400/75"
          style={{
            left: `${activePipBox.rx * 100}%`,
            top: `${activePipBox.ry * 100}%`,
            width: `${activePipBox.rw * 100}%`,
            height: `${activePipBox.rh * 100}%`,
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            title={t('studio_ai.layers.drag_to_scale', { defaultValue: 'اسحب لتكبير أو تصغير الطبقة' })}
            onPointerDown={(e) =>
              startCornerScale(
                e,
                'scale_video',
                'pip',
                Number(activeImportedComp?.scale) || activePipBox.rw || 0.34
              )
            }
            className="pointer-events-auto absolute -bottom-3 -right-3 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-fuchsia-600 text-white shadow-lg touch-none cursor-nwse-resize"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {visibleTextOverlays.map((overlay) => {
        const selected = overlay.id === selectedOverlayId;
        const domStyle = getTextOverlayDomStyle(overlay, width || 300);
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
            className={`absolute cursor-grab touch-none select-none whitespace-pre-wrap break-words focus-visible:outline-none active:cursor-grabbing ${
              selected ? 'outline outline-2 outline-dashed outline-amber-400' : ''
            }`}
            style={domStyle}
          >
            {overlay.text || t('studio.text.placeholder', 'Text')}
            {selected && onScaleOverlay && (
              <button
                type="button"
                tabIndex={-1}
                title={t('studio_ai.layers.drag_to_scale', { defaultValue: 'اسحب لتكبير أو تصغير الطبقة' })}
                onPointerDown={(e) =>
                  startCornerScale(e, 'scale_overlay', overlay.id, overlay.size || 0.065)
                }
                className="absolute -bottom-3.5 -right-3.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-white shadow-lg touch-none cursor-nwse-resize"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      })}

      {/* Independent Imported Video Transport Bar during Video Preparation (Pause/Play/Restart/Scrub!) */}
      {activeImportedVideoUrl && isImportedVideoVisible && !compactHud && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute inset-x-2.5 z-15 mx-auto flex max-w-md items-center gap-2 rounded-xl border border-indigo-400/40 bg-slate-950/88 px-2.5 py-1.5 text-white shadow-xl backdrop-blur-md ${
            fullscreen ? 'bottom-28' : 'bottom-14'
          }`}
        >
          <button
            type="button"
            onClick={toggleSourcePlay}
            aria-pressed={sourcePlaying}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold text-white transition cursor-pointer ${
              sourcePlaying ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            {sourcePlaying ? (
              <>
                <Pause className="h-3 w-3 fill-current" aria-hidden="true" />
                <span>{t('studio_ai.composition.pause_source', { defaultValue: 'إيقاف المقطع' })}</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                <span>{t('studio_ai.composition.play_source', { defaultValue: 'تشغيل المقطع' })}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={restartSourcePlay}
            title={t('studio_ai.composition.restart_source', { defaultValue: 'إعادة المقطع من البداية' })}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
          </button>

          <input
            type="range"
            min="0"
            max={Math.max(1, sourceDuration || 1)}
            step="0.1"
            value={Math.min(sourceTime, Math.max(1, sourceDuration || 1))}
            onChange={(e) => seekSourcePlay(Number(e.target.value))}
            aria-label={t('studio_ai.composition.scrub_source', { defaultValue: 'تقديم أو إرجاع الفيديو المستورد' })}
            className="h-1 min-w-0 flex-1 cursor-pointer accent-indigo-400"
          />

          <span className="shrink-0 text-[10px] font-semibold text-white/80">
            {formatDuration(sourceTime)}
          </span>
        </div>
      )}

      {(kind === 'video' || hasTrack || activeImportedVideoUrl) && (
        <div
          className={`absolute inset-x-0 z-10 flex items-center justify-between gap-2 bg-gradient-to-t from-black/75 to-transparent ${
            fullscreen ? 'bottom-16 px-4 py-3' : compactHud ? 'bottom-0 p-2' : 'bottom-0 p-3'
          }`}
        >
          <div className="flex items-center gap-2">
            {kind === 'video' && (
              <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={togglePlay}
                aria-label={playing ? t('studio.preview.pause', 'Pause') : t('studio.preview.play', 'Play')}
                className={`flex items-center justify-center rounded-full bg-white/25 text-white backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer ${
                  compactHud ? 'h-8 w-8' : 'h-10 w-10'
                }`}
              >
                {playing ? (
                  <Pause className={compactHud ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
                ) : (
                  <Play className={compactHud ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
                )}
              </button>
            )}
            {playbackSpeed !== 1 && kind === 'video' && (
              <span className="rounded-full bg-cyan-500/80 px-2 py-0.5 text-[10px] font-extrabold text-white">
                {playbackSpeed}x
              </span>
            )}
            {activeImportedVideoUrl && compactHud && (
              <button
                type="button"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={toggleSourcePlay}
                className="inline-flex items-center gap-1 rounded-full border border-indigo-400/50 bg-indigo-600/85 px-2 py-1 text-[10px] font-bold text-white backdrop-blur cursor-pointer"
              >
                {sourcePlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              </button>
            )}
          </div>
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => setSoundOn((v) => !v)}
            aria-label={soundOn ? t('studio.preview.mute', 'Mute') : t('studio.preview.unmute', 'Unmute')}
            aria-pressed={soundOn}
            className={`flex items-center justify-center rounded-full bg-white/25 text-white backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer ${
              compactHud ? 'h-8 w-8' : 'h-10 w-10'
            }`}
          >
            {soundOn ? (
              <Volume2 className={compactHud ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
            ) : (
              <VolumeX className={compactHud ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
            )}
          </button>
        </div>
      )}
    </div>
  );
};

export default StudioPreview;
