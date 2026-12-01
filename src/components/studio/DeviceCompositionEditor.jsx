import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Film,
  GripVertical,
  ImagePlus,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COMPOSITION_SECONDS,
  composeOnDevice,
  deviceCompositionSupported,
  drawSlideshowSlideFrame,
  photoTimeline,
  validatePhotos,
} from '../../lib/audioStudio/deviceComposition.mjs';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import StudioOverlaysPanel from '@/components/studio/StudioOverlaysPanel';
import { materializeLicensedTrackFile, licenseLabel } from '@/lib/studioService';
import {
  drawImageLayersOnCanvas,
  drawTextOverlaysOnCanvas,
  hitTestLayerBoxes,
} from '@/lib/studioLayersEngine';
import {
  DEFAULT_COMPOSITION_CONFIG,
  drawSourceVideoComposition,
  resolveCompositionBox,
} from '@/lib/videoComposition';
import { formatDuration } from '@/lib/mediaProcessing';
import { useVisualViewportKeyboard } from '@/hooks/useVisualViewportKeyboard';
import { cn } from '@/lib/utils';

const PX_PER_SEC = 48;

function hydrateImageLayers(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((layer) => {
      if (!layer) return null;
      if (layer.file instanceof Blob) {
        return { ...layer, url: URL.createObjectURL(layer.file) };
      }
      if (layer.url && !String(layer.url).startsWith('blob:')) {
        return layer;
      }
      return null;
    })
    .filter(Boolean);
}

function hydrateVideoOverlay(ov) {
  if (!ov) return null;
  if (ov.file instanceof Blob) {
    return { ...ov, url: URL.createObjectURL(ov.file) };
  }
  if (ov.url && !String(ov.url).startsWith('blob:')) {
    return ov;
  }
  return null;
}

export default function DeviceCompositionEditor({
  sourceFile,
  initialEditorState,
  commitEditorState,
  onCommit,
  onCancel,
  draftSaved = true,
  onBusyChange = () => {},
  inline = false,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const { keyboardHeight, viewportHeight, isKeyboardOpen } = useVisualViewportKeyboard();

  const initial = initialEditorState?.composition;
  const [photos, setPhotos] = useState(() => initial?.photos || []);
  const [seconds, setSeconds] = useState(() => initial?.seconds || 3);
  const [fitMode, setFitMode] = useState(() => initial?.fitMode || 'cover');
  const [sound, setSound] = useState(
    () => initial?.sound || initialEditorState?.sound?.originalBlob || null
  );
  const [soundName, setSoundName] = useState(
    () => initial?.soundName || initialEditorState?.sound?.name || ''
  );
  const [mix, setMix] = useState(
    () =>
      initial?.mix || {
        original: sourceFile ? 0.8 : 0,
        added: 0.8,
        offset: initialEditorState?.mix?.offset || 0,
      }
  );
  const [audioDuration, setAudioDuration] = useState(0);
  const [segments, setSegments] = useState(() => initial?.segments || []);

  // Live Studio Layers inside Slideshow Editor (Images, Video Overlay, Text Overlays)
  const [imageLayers, setImageLayers] = useState(() => hydrateImageLayers(initial?.imageLayers));
  const [selectedImageId, setSelectedImageId] = useState(null);
  const [customVideoOverlay, setCustomVideoOverlay] = useState(() =>
    hydrateVideoOverlay(initial?.customVideoOverlay)
  );
  const [compositionConfig, setCompositionConfig] = useState(
    () => initial?.compositionConfig || DEFAULT_COMPOSITION_CONFIG
  );
  const [textOverlays, setTextOverlays] = useState(() =>
    Array.isArray(initial?.textOverlays) ? initial.textOverlays : []
  );
  const [selectedTextId, setSelectedTextId] = useState(null);
  const [restoredBannerVisible, setRestoredBannerVisible] = useState(() =>
    Boolean(
      initial?.photos?.length ||
        initial?.sound ||
        initial?.textOverlays?.length ||
        initial?.imageLayers?.length ||
        initial?.customVideoOverlay?.file
    )
  );

  // Imported Video Overlay live status
  const [overlayVidPlaying, setOverlayVidPlaying] = useState(false);
  const [overlayVidTime, setOverlayVidTime] = useState(0);
  const [overlayVidDuration, setOverlayVidDuration] = useState(0);

  // UI & Synchronized Timeline State
  const [activeTool, setActiveTool] = useState('none'); // 'none' | 'photos' | 'music' | 'layers'
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [licensedOpen, setLicensedOpen] = useState(false);
  const [selectedLicensed, setSelectedLicensed] = useState(null);
  const [loadingLicensed, setLoadingLicensed] = useState(false);

  const stageCanvasRef = useRef(null);
  const audioElRef = useRef(null);
  const overlayVideoElRef = useRef(null);
  const photosInputRef = useRef(null);
  const soundInputRef = useRef(null);
  const controllerRef = useRef(null);
  const aliveRef = useRef(true);
  const lockRef = useRef(false);
  const playheadRef = useRef(0);
  const isScrubbingRef = useRef(false);
  const timelineScrollRef = useRef(null);
  const hadDraftContentRef = useRef(
    Boolean(
      initial?.photos?.length ||
        initial?.sound ||
        initial?.textOverlays?.length ||
        initial?.imageLayers?.length ||
        initial?.customVideoOverlay?.file
    )
  );

  // Decoded HTMLImageElement caches for smooth 30fps preview
  const slideImagesRef = useRef([]);
  const [slideThumbs, setSlideThumbs] = useState([]);
  const layerImageMapRef = useRef(new Map());
  const lastTextBoxesRef = useRef([]);
  const lastImageBoxesRef = useRef([]);
  const dragRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);

  // Lock body scroll in fullscreen studio mode
  useEffect(() => {
    if (inline || typeof document === 'undefined') return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [inline]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      controllerRef.current?.abort();
      imageLayersRef.current?.forEach((l) => {
        if (l?.url?.startsWith('blob:')) URL.revokeObjectURL(l.url);
      });
      if (customVideoRef.current?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(customVideoRef.current.url);
      }
    };
  }, []);

  // Build object URLs & preloaded HTMLImageElements for selected slide photos
  useEffect(() => {
    if (!photos.length) {
      slideImagesRef.current = [];
      setSlideThumbs([]);
      return undefined;
    }
    const urls = photos.map((f) => URL.createObjectURL(f));
    setSlideThumbs(urls);
    const imgs = urls.map((u) => {
      const im = new Image();
      im.src = u;
      return im;
    });
    slideImagesRef.current = imgs;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [photos]);

  // Preload image overlay layers into HTMLImageElement Map
  useEffect(() => {
    const activeIds = new Set(imageLayers.map((l) => l.id));
    for (const k of layerImageMapRef.current.keys()) {
      if (!activeIds.has(k)) layerImageMapRef.current.delete(k);
    }
    for (const layer of imageLayers) {
      if (!layer?.url || layerImageMapRef.current.has(layer.id)) continue;
      const im = new Image();
      if (/^https?:\/\//i.test(layer.url)) im.crossOrigin = 'anonymous';
      im.onload = () => {
        layerImageMapRef.current.set(layer.id, im);
      };
      im.src = layer.url;
    }
  }, [imageLayers]);

  // Sound object URL for live preview `<audio>`
  const [soundUrl, setSoundUrl] = useState('');
  useEffect(() => {
    if (!(sound instanceof Blob)) {
      setSoundUrl('');
      setAudioDuration(0);
      return undefined;
    }
    const u = URL.createObjectURL(sound);
    setSoundUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [sound]);

  // Persist optional draft state (strips ephemeral blob: URLs while preserving Blob/File payloads)
  const persistRef = useRef(commitEditorState);
  persistRef.current = commitEditorState;
  useEffect(() => {
    if (!persistRef.current) return;
    const hasActiveContent = Boolean(
      photos.length > 0 ||
        sound ||
        textOverlays.length > 0 ||
        imageLayers.length > 0 ||
        customVideoOverlay
    );
    if (!hasActiveContent && !hadDraftContentRef.current) return;
    hadDraftContentRef.current = hasActiveContent;
    const nextComp = hasActiveContent
      ? {
          photos,
          seconds,
          fitMode,
          sound,
          soundName,
          mix,
          segments,
          textOverlays,
          imageLayers: imageLayers.map(({ url: _u, ...rest }) => rest),
          customVideoOverlay: customVideoOverlay
            ? (({ url: _u, ...rest }) => rest)(customVideoOverlay)
            : null,
          compositionConfig,
        }
      : null;
    Promise.resolve(
      persistRef.current({
        ...(initialEditorState || {}),
        composition: nextComp,
        compositionAssembled: false,
        sound: nextComp ? initialEditorState?.sound || null : null,
        pendingJob: null,
      })
    ).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos, seconds, fitMode, sound, soundName, mix, segments, textOverlays, imageLayers, customVideoOverlay, compositionConfig]);

  const computedTimeline = useMemo(() => {
    if (!photos.length) return [];
    let cursor = 0;
    return photos.map((_, i) => {
      const dur = Math.round(Math.max(1, Math.min(10, Number(segments[i]?.duration ?? seconds) || 3)) * 10) / 10;
      const audioStart = Math.max(0, Number(mix.offset || 0) + cursor);
      const entry = { start: cursor, duration: dur, audioStart };
      cursor += dur;
      return entry;
    });
  }, [photos, segments, seconds, mix.offset]);

  const totalDuration = useMemo(
    () => Math.round(computedTimeline.reduce((acc, item) => acc + item.duration, 0) * 10) / 10,
    [computedTimeline]
  );

  // Keep playhead & selectedSlideIdx bounded when slides change
  useEffect(() => {
    if (selectedSlideIdx >= photos.length) {
      setSelectedSlideIdx(Math.max(0, photos.length - 1));
    }
    if (totalDuration > 0 && playheadRef.current > totalDuration) {
      playheadRef.current = Math.max(0, totalDuration - 0.05);
      setPlayheadSec(playheadRef.current);
    } else if (!photos.length) {
      playheadRef.current = 0;
      setPlayheadSec(0);
    }
  }, [photos.length, totalDuration, selectedSlideIdx]);

  const seekSlideshowTo = useCallback(
    (targetSec, syncAudio = true) => {
      const clamped =
        totalDuration > 0
          ? Math.max(0, Math.min(totalDuration - 0.001, Number(targetSec) || 0))
          : 0;
      playheadRef.current = clamped;
      setPlayheadSec(clamped);
      const idx = computedTimeline.findLastIndex((seg) => clamped >= seg.start);
      if (idx >= 0) setSelectedSlideIdx(idx);
      const a = audioElRef.current;
      if (syncAudio && a && soundUrl) {
        const rawOffset = (mix.offset || 0) + clamped;
        try {
          a.currentTime = audioDuration > 0.2 ? rawOffset % audioDuration : rawOffset;
        } catch {
          /* ignore metadata race */
        }
      }
    },
    [totalDuration, computedTimeline, soundUrl, mix.offset, audioDuration]
  );

  // Resync audio position if mix.offset changes
  useEffect(() => {
    const a = audioElRef.current;
    if (!a || !soundUrl || audioDuration <= 0.2) return;
    const expected = ((mix.offset || 0) + playheadRef.current) % audioDuration;
    if (Math.abs((a.currentTime || 0) - expected) > 0.35) {
      try {
        a.currentTime = expected;
      } catch {
        /* ignore */
      }
    }
  }, [mix.offset, soundUrl, audioDuration]);

  // Sync live preview audio with `previewPlaying`
  useEffect(() => {
    const a = audioElRef.current;
    if (!a || !soundUrl) return;
    a.volume = Math.max(0, Math.min(1, Number(mix.added ?? 0.8)));
    if (previewPlaying && photos.length > 0 && !busy) {
      if (audioDuration > 0.2) {
        const expected = ((mix.offset || 0) + playheadRef.current) % audioDuration;
        if (Math.abs((a.currentTime || 0) - expected) > 0.35) {
          try {
            a.currentTime = expected;
          } catch {
            /* ignore */
          }
        }
      }
      a.play().catch(() => {});
    } else {
      a.pause();
    }
  }, [previewPlaying, soundUrl, photos.length, busy, mix.added, mix.offset, audioDuration]);

  // Sync imported video overlay element
  useEffect(() => {
    const v = overlayVideoElRef.current;
    if (!v || !customVideoOverlay?.url) return;
    v.muted = Boolean(customVideoOverlay.sourceMuted) || busy;
    if (previewPlaying && !busy && customVideoOverlay.visible !== false) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [customVideoOverlay?.url, customVideoOverlay?.sourceMuted, customVideoOverlay?.visible, previewPlaying, busy]);

  // Keep latest layer refs for live animation loop & final `composeOnDevice` callback
  const imageLayersRef = useRef(imageLayers);
  imageLayersRef.current = imageLayers;
  const textOverlaysRef = useRef(textOverlays);
  textOverlaysRef.current = textOverlays;
  const customVideoRef = useRef(customVideoOverlay);
  customVideoRef.current = customVideoOverlay;
  const compConfigRef = useRef(compositionConfig);
  compConfigRef.current = compositionConfig;

  const drawLiveOverlaysOnCanvas = useCallback(
    (ctx, w, h, includeText = true) => {
      const cv = customVideoRef.current;
      if (cv?.url && cv.visible !== false && overlayVideoElRef.current) {
        drawSourceVideoComposition(
          ctx,
          overlayVideoElRef.current,
          null,
          w,
          h,
          cv || compConfigRef.current,
          { authorName: '' }
        );
      }
      if (imageLayersRef.current?.length > 0) {
        lastImageBoxesRef.current = drawImageLayersOnCanvas(
          ctx,
          imageLayersRef.current,
          layerImageMapRef.current,
          w,
          h
        );
      } else {
        lastImageBoxesRef.current = [];
      }
      if (includeText && textOverlaysRef.current?.length > 0) {
        lastTextBoxesRef.current = drawTextOverlaysOnCanvas(
          ctx,
          textOverlaysRef.current,
          w,
          h
        );
      } else if (includeText) {
        lastTextBoxesRef.current = [];
      }
    },
    []
  );

  // Continuous 30fps Live 9:16 Stage Canvas Loop (Synchronized with Playhead & Audio)
  useEffect(() => {
    if (!photos.length) return undefined;
    const canvas = stageCanvasRef.current;
    if (!canvas) return undefined;
    if (canvas.width !== 540 || canvas.height !== 960) {
      canvas.width = 540;
      canvas.height = 960;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return undefined;

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSyncTs = 0;

    const paint = (ts) => {
      const dt = Math.min(0.1, Math.max(0, (ts - lastTs) / 1000));
      lastTs = ts;
      if (previewPlaying && !busy && !isScrubbingRef.current && totalDuration > 0) {
        const prevPos = playheadRef.current;
        const nextPos = prevPos + dt;
        const wrapped = nextPos >= totalDuration;
        playheadRef.current = wrapped ? nextPos % totalDuration : nextPos;

        const a = audioElRef.current;
        if (a && soundUrl && audioDuration > 0.2) {
          const expectedAudio = ((mix.offset || 0) + playheadRef.current) % audioDuration;
          const drift = Math.abs((a.currentTime || 0) - expectedAudio);
          const wrapAdjustedDrift = Math.min(drift, Math.abs(audioDuration - drift));
          if (wrapped || (wrapAdjustedDrift > 0.35 && !a.paused)) {
            try {
              a.currentTime = expectedAudio;
            } catch {
              /* ignore metadata race */
            }
          }
        }

        if (ts - lastUiSyncTs >= 55) {
          lastUiSyncTs = ts;
          setPlayheadSec(playheadRef.current);
        }
      }

      const pos = playheadRef.current;
      const imgs = slideImagesRef.current;
      const idx = Math.max(
        0,
        computedTimeline.findLastIndex((seg) => pos >= seg.start)
      );
      const seg = computedTimeline[idx] || computedTimeline[0];
      const slideProg = seg ? (pos - seg.start) / Math.max(0.1, seg.duration) : 0;
      const activeImg = imgs[idx] || imgs[0];

      if (activeImg && (activeImg.naturalWidth || activeImg.width)) {
        drawSlideshowSlideFrame(ctx, activeImg, canvas.width, canvas.height, slideProg, fitMode);
      } else {
        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      drawLiveOverlaysOnCanvas(ctx, canvas.width, canvas.height, true);
      rafId = requestAnimationFrame(paint);
    };

    rafId = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(rafId);
  }, [
    photos.length,
    computedTimeline,
    totalDuration,
    fitMode,
    previewPlaying,
    busy,
    soundUrl,
    audioDuration,
    mix.offset,
    drawLiveOverlaysOnCanvas,
  ]);

  const handleAddPhotos = (e) => {
    const incoming = Array.from(e.target.files || []).filter((f) =>
      ['image/jpeg', 'image/png', 'image/webp'].includes(f.type)
    );
    e.target.value = '';
    if (!incoming.length) return;
    setError('');
    setPhotos((prev) => {
      const combined = [...prev, ...incoming].slice(0, 12);
      try {
        validatePhotos(combined, Math.min(seconds, Math.max(1, Math.floor(60 / combined.length))));
      } catch (err) {
        setError(err.message);
        return prev;
      }
      if (combined.length * seconds > 60) {
        setSeconds(Math.max(1, Math.floor(60 / combined.length)));
      }
      return combined;
    });
  };

  const removeSlide = (idx) => {
    setPhotos((prev) => prev.filter((_, i) => i !== idx));
    setSegments((prev) => prev.filter((_, i) => i !== idx));
    setSelectedSlideIdx((cur) => (cur > idx ? cur - 1 : Math.max(0, cur)));
  };

  const moveSlide = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= photos.length) return;
    setPhotos((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
    setSegments(() => {
      const copy = computedTimeline.map((s) => ({ duration: s.duration }));
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
    setSelectedSlideIdx(target);
  };

  const updateSlideDuration = (idx, nextDur) => {
    const otherTotal = computedTimeline.reduce((sum, s, i) => (i === idx ? sum : sum + s.duration), 0);
    const maxForSlide = Math.min(10, Math.max(1, COMPOSITION_SECONDS - otherTotal));
    const safeDur = Math.round(Math.max(1, Math.min(maxForSlide, Number(nextDur) || 3)) * 10) / 10;
    setSegments(
      computedTimeline.map((s, i) => ({
        duration: i === idx ? safeDur : s.duration,
      }))
    );
    return safeDur;
  };

  const applyGlobalSeconds = (val) => {
    const safe = Math.max(1, Math.min(10, Number(val) || 3));
    setSeconds(safe);
    setSegments([]);
  };

  const handleResetSlideshowProject = useCallback(() => {
    if (busy) return;
    audioElRef.current?.pause();
    overlayVideoElRef.current?.pause();
    imageLayersRef.current?.forEach((l) => {
      if (l?.url?.startsWith('blob:')) URL.revokeObjectURL(l.url);
    });
    if (customVideoRef.current?.url?.startsWith('blob:')) {
      URL.revokeObjectURL(customVideoRef.current.url);
    }
    hadDraftContentRef.current = false;
    setPhotos([]);
    setSegments([]);
    setSeconds(3);
    setFitMode('cover');
    setSound(null);
    setSoundName('');
    setSelectedLicensed(null);
    setMix({ original: sourceFile ? 0.8 : 0, added: 0.8, offset: 0 });
    setImageLayers([]);
    setSelectedImageId(null);
    setCustomVideoOverlay(null);
    setCompositionConfig(DEFAULT_COMPOSITION_CONFIG);
    setTextOverlays([]);
    setSelectedTextId(null);
    setSelectedSlideIdx(0);
    playheadRef.current = 0;
    setPlayheadSec(0);
    setActiveTool('none');
    setRestoredBannerVisible(false);
    setError('');
    Promise.resolve(
      persistRef.current?.({
        ...(initialEditorState || {}),
        composition: null,
        sound: null,
        pendingJob: null,
      })
    ).catch(() => {});
  }, [busy, sourceFile, initialEditorState]);

  const handleLocalAudioFile = (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    setError('');
    setSelectedLicensed(null);
    setSound(picked);
    setSoundName(picked.name || t('studio_ai.composition.audio_file_btn', 'ملف صوتي'));
    setMix((m) => ({ ...m, offset: 0 }));
  };

  const handleLicensedSelect = async (track) => {
    if (!track) {
      setSelectedLicensed(null);
      return;
    }
    setSelectedLicensed(track);
    setLoadingLicensed(true);
    setError('');
    try {
      const file = await materializeLicensedTrackFile(track);
      if (!aliveRef.current) return;
      setSound(file);
      setSoundName(track.title || file.name);
      setMix((m) => ({ ...m, offset: 0 }));
      setLicensedOpen(false);
    } catch (err) {
      if (aliveRef.current) {
        setError(err?.message || t('studio_ai.composition.err_licensed_prepare'));
      }
    } finally {
      if (aliveRef.current) setLoadingLicensed(false);
    }
  };

  // Interactive Pointer Drag + 2-Finger Pinch-to-Scale + Corner Scale Handles on Stage Canvas
  const startCornerScale = (e, targetKind, id, baseVal) => {
    e.stopPropagation();
    e.preventDefault();
    dragRef.current = {
      kind: targetKind,
      id,
      startX: e.clientX,
      startY: e.clientY,
      baseVal,
      moved: true,
    };
    stageCanvasRef.current?.setPointerCapture?.(e.pointerId);
  };

  const handleStagePointerDown = (e) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (dist >= 12) {
        const selText =
          textOverlays.find((o) => o.id === selectedTextId && o.visible !== false) ||
          textOverlays[textOverlays.length - 1];
        const selImg =
          imageLayers.find((l) => l.id === selectedImageId && l.visible !== false) ||
          imageLayers[imageLayers.length - 1];
        if (selText) {
          pinchRef.current = { kind: 'text', id: selText.id, startDist: dist, baseVal: selText.size || 0.065 };
        } else if (selImg) {
          pinchRef.current = { kind: 'image', id: selImg.id, startDist: dist, baseVal: selImg.scale ?? 0.36 };
        } else if (customVideoOverlay?.url && customVideoOverlay.visible !== false) {
          const box = resolveCompositionBox(customVideoOverlay, '9:16');
          pinchRef.current = { kind: 'video', startDist: dist, baseVal: Number(customVideoOverlay.scale) || box.rw || 0.34 };
        }
        dragRef.current = null;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        return;
      }
    }

    const canvas = stageCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    const hitText = hitTestLayerBoxes(lastTextBoxesRef.current, nx, ny, 0.035);
    if (hitText) {
      setSelectedTextId(hitText.id);
      dragRef.current = { kind: 'text', id: hitText.id, startX: e.clientX, startY: e.clientY, startAt: Date.now(), moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }

    const hitImg = hitTestLayerBoxes(lastImageBoxesRef.current, nx, ny, 0.035);
    if (hitImg) {
      setSelectedImageId(hitImg.id);
      dragRef.current = { kind: 'image', id: hitImg.id, startX: e.clientX, startY: e.clientY, startAt: Date.now(), moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }

    if (customVideoOverlay?.url && customVideoOverlay.visible !== false) {
      const box = resolveCompositionBox(customVideoOverlay, '9:16');
      if (nx >= box.rx - 0.03 && nx <= box.rx + box.rw + 0.03 && ny >= box.ry - 0.03 && ny <= box.ry + box.rh + 0.03) {
        dragRef.current = { kind: box.isSplit ? 'split_vid' : 'pip_vid', startX: e.clientX, startY: e.clientY, startAt: Date.now(), moved: false };
        e.currentTarget.setPointerCapture?.(e.pointerId);
        return;
      }
    }

    dragRef.current = { kind: 'stage_tap', startX: e.clientX, startY: e.clientY, startAt: Date.now(), moved: false };
  };

  const handleStagePointerMove = (e) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinchRef.current && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const factor = Math.max(0.35, Math.min(2.8, dist / Math.max(12, pinchRef.current.startDist)));
      const p = pinchRef.current;
      if (p.kind === 'text') {
        const nextSize = Number(Math.max(0.03, Math.min(0.16, p.baseVal * factor)).toFixed(3));
        setTextOverlays((prev) => prev.map((o) => (o.id === p.id ? { ...o, size: nextSize } : o)));
      } else if (p.kind === 'image') {
        const nextScale = Number(Math.max(0.12, Math.min(0.9, p.baseVal * factor)).toFixed(2));
        setImageLayers((prev) => prev.map((l) => (l.id === p.id ? { ...l, scale: nextScale } : l)));
      } else if (p.kind === 'video') {
        const nextScale = Number(Math.max(0.16, Math.min(0.85, p.baseVal * factor)).toFixed(2));
        setCustomVideoOverlay((prev) => (prev ? { ...prev, scale: nextScale } : prev));
        setCompositionConfig((prev) => ({ ...prev, scale: nextScale }));
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'scale_text' || drag.kind === 'scale_image' || drag.kind === 'scale_video') {
      const rectW = Math.max(220, stageCanvasRef.current?.clientWidth || 340);
      const delta = ((e.clientX - drag.startX) + (e.clientY - drag.startY)) / rectW;
      if (drag.kind === 'scale_text') {
        const nextSize = Number(Math.max(0.03, Math.min(0.16, drag.baseVal * (1 + delta * 1.45))).toFixed(3));
        setTextOverlays((prev) => prev.map((o) => (o.id === drag.id ? { ...o, size: nextSize } : o)));
      } else if (drag.kind === 'scale_image') {
        const nextScale = Number(Math.max(0.12, Math.min(0.9, drag.baseVal + delta * 0.95)).toFixed(2));
        setImageLayers((prev) => prev.map((l) => (l.id === drag.id ? { ...l, scale: nextScale } : l)));
      } else if (drag.kind === 'scale_video') {
        const nextScale = Number(Math.max(0.16, Math.min(0.85, drag.baseVal + delta * 0.95)).toFixed(2));
        setCustomVideoOverlay((prev) => (prev ? { ...prev, scale: nextScale } : prev));
        setCompositionConfig((prev) => ({ ...prev, scale: nextScale }));
      }
      return;
    }

    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 7 && !drag.moved) return;
    drag.moved = true;
    if (drag.kind === 'split_vid' || drag.kind === 'stage_tap') return;

    const canvas = stageCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.06, Math.min(0.88, (e.clientY - rect.top) / rect.height));

    if (drag.kind === 'text') {
      setTextOverlays((prev) => prev.map((o) => (o.id === drag.id ? { ...o, x: nx, y: ny } : o)));
    } else if (drag.kind === 'image') {
      setImageLayers((prev) => prev.map((l) => (l.id === drag.id ? { ...l, x: nx, y: ny } : l)));
    } else if (drag.kind === 'pip_vid') {
      setCustomVideoOverlay((prev) => (prev ? { ...prev, customX: nx, customY: ny } : prev));
      setCompositionConfig((prev) => ({ ...prev, customX: nx, customY: ny }));
    }
  };

  const handleStagePointerUp = (e) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    const drag = dragRef.current;
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    stageCanvasRef.current?.releasePointerCapture?.(e.pointerId);
    if (!drag) return;
    if ((drag.kind === 'pip_vid' || drag.kind === 'split_vid') && !drag.moved && Date.now() - drag.startAt < 380) {
      const v = overlayVideoElRef.current;
      if (v) {
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      }
    } else if (drag.kind === 'stage_tap' && !drag.moved && Date.now() - drag.startAt < 320) {
      if (activeTool !== 'none') setActiveTool('none');
      else setPreviewPlaying((p) => !p);
    }
  };

  // Synchronized Dual-Track Timeline Scrub & Edge-Drag Resize Handlers
  const timelineInnerRef = useRef(null);
  const resizeDragRef = useRef(null);
  const scrubActiveRef = useRef(false);

  const clientXToTimelineSec = useCallback(
    (clientX) => {
      const el = timelineInnerRef.current;
      if (!el || totalDuration <= 0) return 0;
      const rect = el.getBoundingClientRect();
      return Math.max(0, Math.min(totalDuration - 0.001, (clientX - rect.left) / PX_PER_SEC));
    },
    [totalDuration]
  );

  const handleTimelineScrubDown = (e) => {
    if (busy || totalDuration <= 0 || resizeDragRef.current) return;
    e.stopPropagation();
    scrubActiveRef.current = true;
    isScrubbingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    seekSlideshowTo(clientXToTimelineSec(e.clientX), true);
  };

  const handleTimelineScrubMove = (e) => {
    if (!scrubActiveRef.current) return;
    seekSlideshowTo(clientXToTimelineSec(e.clientX), true);
  };

  const handleTimelineScrubUp = (e) => {
    if (!scrubActiveRef.current) return;
    scrubActiveRef.current = false;
    isScrubbingRef.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const startSlideEdgeResize = (e, idx, currentDur) => {
    e.stopPropagation();
    e.preventDefault();
    const startStart = computedTimeline[idx]?.start || 0;
    resizeDragRef.current = {
      idx,
      startX: e.clientX,
      startDur: currentDur,
      startStart,
    };
    isScrubbingRef.current = true;
    setSelectedSlideIdx(idx);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const moveSlideEdgeResize = (e) => {
    const drag = resizeDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const deltaSec = (e.clientX - drag.startX) / PX_PER_SEC;
    const appliedDur = updateSlideDuration(drag.idx, drag.startDur + deltaSec);
    const previewPos = Math.max(drag.startStart, drag.startStart + appliedDur - 0.04);
    playheadRef.current = previewPos;
    setPlayheadSec(previewPos);
  };

  const endSlideEdgeResize = (e) => {
    const drag = resizeDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    resizeDragRef.current = null;
    isScrubbingRef.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    seekSlideshowTo(playheadRef.current, true);
  };

  const handleAssembleAndContinue = async () => {
    if (lockRef.current || !photos.length) return;
    if (!deviceCompositionSupported()) {
      setError(t('studio_ai.composition.unsupported_notice', 'متصفحك لا يدعم تجميع الفيديو محلياً.'));
      return;
    }
    try {
      photoTimeline(photos, segments.length ? segments : undefined, seconds, mix.offset || 0);
    } catch (err) {
      setError(err.message);
      return;
    }

    lockRef.current = true;
    setError('');
    setActiveTool('none');
    audioElRef.current?.pause();
    controllerRef.current = new AbortController();
    setBusy(true);
    onBusyChange(true);
    setProgress(0.02);

    // Restart overlay video from startOffset if present so it records cleanly
    if (overlayVideoElRef.current && customVideoOverlay?.url && customVideoOverlay.visible !== false) {
      overlayVideoElRef.current.currentTime = Number(customVideoOverlay.startOffset) || 0;
      overlayVideoElRef.current.muted = true;
      overlayVideoElRef.current.play().catch(() => {});
    }

    try {
      const videoFile = await composeOnDevice({
        photos,
        photoSegments: segments.length ? segments : undefined,
        secondsPerPhoto: seconds,
        soundFile: sound instanceof Blob ? sound : null,
        mix,
        fitMode,
        // Bake Image Layers & Video Overlay directly onto the 720x1280 video frames,
        // while handing `textOverlays` forward as crisp editable overlays in PostUploader!
        onDrawOverlay: (painter, cw, ch) => {
          drawLiveOverlaysOnCanvas(painter, cw, ch, false);
        },
        signal: controllerRef.current.signal,
        onProgress: setProgress,
      });

      if (!aliveRef.current) return;
      overlayVideoElRef.current?.pause?.();

      const nextMeta = {
        embeddedAudio: Boolean(sound),
        compositionAssembled: true,
        composition: {
          photos,
          seconds,
          fitMode,
          sound,
          soundName,
          mix,
          segments,
          textOverlays,
          imageLayers: imageLayers.map(({ url: _u, ...rest }) => rest),
          customVideoOverlay: customVideoOverlay
            ? (({ url: _u, ...rest }) => rest)(customVideoOverlay)
            : null,
          compositionConfig,
        },
        initialLayers: {
          textOverlays: textOverlays.filter((o) => String(o?.text || '').trim().length > 0),
        },
        pendingJob: null,
      };

      await onCommit?.(videoFile, nextMeta);
    } catch (err) {
      if (aliveRef.current) {
        setError(err?.message || t('studio_ai.ai.err_generation_failed', 'تعذر تجهيز الفيديو، حاول مرة أخرى.'));
      }
    } finally {
      lockRef.current = false;
      if (aliveRef.current) {
        setBusy(false);
        onBusyChange(false);
      }
    }
  };

  const layersCount =
    imageLayers.length + (customVideoOverlay?.url ? 1 : 0) + textOverlays.length;
  const hasAnySlideshowContent = photos.length > 0 || Boolean(sound) || layersCount > 0;
  const waveBarCount = Math.max(18, Math.round(totalDuration * 3.5));

  const studioContent = (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={cn(
        'flex items-center justify-center bg-black text-white select-none overflow-hidden',
        inline ? 'relative h-[88dvh] w-full rounded-3xl' : 'fixed inset-0 z-[85]'
      )}
      role="dialog"
      aria-modal={!inline}
      aria-label={t('studio_ai.composition.title', { defaultValue: 'استوديو صور + موسيقى بشاشة كاملة' })}
    >
      {/* Hidden File Inputs & Media Elements */}
      <input
        ref={photosInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={handleAddPhotos}
        className="hidden"
      />
      <input
        ref={soundInputRef}
        type="file"
        accept="audio/*"
        onChange={handleLocalAudioFile}
        className="hidden"
      />
      {soundUrl && (
        <audio
          ref={audioElRef}
          src={soundUrl}
          loop
          hidden
          onLoadedMetadata={(e) => {
            const d = Number(e.currentTarget.duration);
            if (Number.isFinite(d) && d > 0) setAudioDuration(d);
          }}
        />
      )}
      {customVideoOverlay?.url && (
        <video
          key={customVideoOverlay.url}
          ref={overlayVideoElRef}
          src={customVideoOverlay.url}
          loop={customVideoOverlay.loop !== false}
          muted
          playsInline
          preload="auto"
          hidden
          onPlay={() => setOverlayVidPlaying(true)}
          onPause={() => setOverlayVidPlaying(false)}
          onLoadedMetadata={(e) => {
            const d = Number(e.currentTarget.duration);
            if (Number.isFinite(d) && d > 0) setOverlayVidDuration(d);
          }}
          onTimeUpdate={(e) => setOverlayVidTime(e.currentTarget.currentTime || 0)}
        />
      )}

      {/* Fullscreen 9:16 Stage Frame */}
      <div className="relative flex h-[100dvh] w-[100vw] items-center justify-center overflow-hidden bg-black sm:h-[96dvh] sm:w-auto sm:aspect-[9/16] sm:rounded-3xl sm:border sm:border-white/15 sm:shadow-2xl">
        {/* Stage Content: Either Empty Launcher or Live 9:16 Slideshow Canvas */}
        {photos.length === 0 ? (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-slate-950 via-indigo-950/50 to-slate-950 px-6 text-center">
            <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl border border-indigo-400/30 bg-indigo-500/20 text-indigo-300 shadow-2xl shadow-indigo-600/20">
              <ImagePlus className="h-10 w-10" />
            </div>
            <h2 className="text-xl font-black text-white">
              {t('studio_ai.entry.mode_photos', { defaultValue: 'صور + موسيقى (Slideshow)' })}
            </h2>
            <p className="mt-2 max-w-xs text-xs leading-relaxed text-white/70">
              {t('studio_ai.composition.fullscreen_intro', {
                defaultValue:
                  'اختر من 1 إلى 12 صورة لإنشاء فيديو طولي احترافي بمقاس 9:16 مع شريط زمني متزامن للموسيقى وطبقات نصوص وملصقات قابلة للتكبير والتحريك.',
              })}
            </p>

            <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5">
              <button
                type="button"
                onClick={() => photosInputRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-5 py-3.5 text-sm font-extrabold text-white shadow-xl shadow-indigo-600/30 transition hover:brightness-110 active:scale-[0.99] cursor-pointer"
              >
                <ImagePlus className="h-5 w-5" />
                <span>
                  {t('studio_ai.composition.select_photos_cta', {
                    defaultValue: 'اختيار الصور من الجهاز (1–12)',
                  })}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLicensedOpen(true)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-xs font-bold text-white backdrop-blur-md transition hover:bg-white/15 cursor-pointer"
              >
                <Music className="h-4 w-4 text-rose-400" />
                <span>
                  {soundName
                    ? `🎵 ${soundName}`
                    : t('studio_ai.composition.music_library_btn', {
                        defaultValue: 'اختيار موسيقى من المكتبة (اختياري)',
                      })}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <canvas
              ref={stageCanvasRef}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              className="block h-full w-full object-cover touch-none"
            />

            {/* On-Screen Interactive Scale Handles (`⤡`) for Layers */}
            {!busy && (() => {
              const selText =
                textOverlays.find((o) => o.id === selectedTextId && o.visible !== false) ||
                (textOverlays.filter((o) => o.visible !== false).length === 1
                  ? textOverlays.find((o) => o.visible !== false)
                  : null);
              const selImg =
                imageLayers.find((l) => l.id === selectedImageId && l.visible !== false) ||
                (imageLayers.filter((l) => l.visible !== false).length === 1
                  ? imageLayers.find((l) => l.visible !== false)
                  : null);
              const pipBox =
                customVideoOverlay?.url && customVideoOverlay.visible !== false
                  ? resolveCompositionBox(customVideoOverlay, '9:16')
                  : null;

              return (
                <>
                  {selText && (
                    <button
                      type="button"
                      tabIndex={-1}
                      title={t('studio_ai.layers.drag_to_scale', { defaultValue: 'اسحب لتكبير أو تصغير النص' })}
                      onPointerDown={(e) =>
                        startCornerScale(e, 'scale_text', selText.id, selText.size || 0.065)
                      }
                      onPointerMove={handleStagePointerMove}
                      onPointerUp={handleStagePointerUp}
                      style={{
                        left: `${Math.min(92, (selText.x ?? 0.5) * 100 + 18)}%`,
                        top: `${Math.min(82, (selText.y ?? 0.48) * 100 + 4)}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="absolute z-15 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-amber-500 text-white shadow-lg touch-none cursor-nwse-resize"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {selImg && (
                    <button
                      type="button"
                      tabIndex={-1}
                      title={t('studio_ai.layers.drag_to_scale', { defaultValue: 'اسحب لتكبير أو تصغير الصورة' })}
                      onPointerDown={(e) =>
                        startCornerScale(e, 'scale_image', selImg.id, selImg.scale ?? 0.36)
                      }
                      onPointerMove={handleStagePointerMove}
                      onPointerUp={handleStagePointerUp}
                      style={{
                        left: `${Math.min(94, ((selImg.x ?? 0.5) + (selImg.scale ?? 0.36) * 0.45) * 100)}%`,
                        top: `${Math.min(82, ((selImg.y ?? 0.36) + (selImg.scale ?? 0.36) * 0.35) * 100)}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="absolute z-15 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-indigo-600 text-white shadow-lg touch-none cursor-nwse-resize"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {pipBox && !pipBox.isSplit && (
                    <button
                      type="button"
                      tabIndex={-1}
                      title={t('studio_ai.layers.drag_to_scale', { defaultValue: 'اسحب لتكبير أو تصغير الفيديو' })}
                      onPointerDown={(e) =>
                        startCornerScale(
                          e,
                          'scale_video',
                          'pip',
                          Number(customVideoOverlay?.scale) || pipBox.rw || 0.34
                        )
                      }
                      onPointerMove={handleStagePointerMove}
                      onPointerUp={handleStagePointerUp}
                      style={{
                        left: `${Math.min(95, (pipBox.rx + pipBox.rw) * 100)}%`,
                        top: `${Math.min(82, (pipBox.ry + pipBox.rh) * 100)}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                      className="absolute z-15 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-fuchsia-600 text-white shadow-lg touch-none cursor-nwse-resize"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              );
            })()}
          </>
        )}

        {/* TOP FLOATING STUDIO HEADER */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 bg-gradient-to-b from-black/85 via-black/40 to-transparent px-3.5 pb-6 pt-[max(0.85rem,env(safe-area-inset-top))]">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 min-w-0">
            {onCancel && !busy && (
              <button
                type="button"
                onClick={onCancel}
                aria-label={t('common.close', 'إغلاق')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-md hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3 py-1 text-xs font-extrabold text-white backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              <span>
                {photos.length > 0
                  ? `${photos.length} ${t('studio_ai.composition.slides_unit', { defaultValue: 'صور' })} · ${totalDuration}s · 9:16`
                  : '9:16 Studio'}
              </span>
            </span>

            {hasAnySlideshowContent && !busy && (
              <button
                type="button"
                onClick={handleResetSlideshowProject}
                title={t('studio_ai.uploader.clear_pending_draft', {
                  defaultValue: 'مسح المشروع والبدء من جديد',
                })}
                className="inline-flex items-center gap-1 rounded-full border border-rose-400/50 bg-rose-600/85 px-2.5 py-1 text-[11px] font-bold text-white shadow backdrop-blur-md transition hover:bg-rose-500 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3 shrink-0" />
                <span>
                  {t('studio_ai.uploader.new_project_btn', { defaultValue: 'مشروع جديد' })}
                </span>
              </button>
            )}
          </div>

          {photos.length > 0 && !busy && (
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewPlaying((p) => !p)}
                aria-label={previewPlaying ? 'Pause' : 'Play'}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md hover:bg-white/20 cursor-pointer"
              >
                {previewPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => setFitMode((m) => (m === 'cover' ? 'contain_blur' : 'cover'))}
                className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/65 px-2.5 py-1.5 text-[11px] font-bold text-white backdrop-blur-md hover:bg-white/15 cursor-pointer"
              >
                {fitMode === 'cover' ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5 text-indigo-300" />
                    <span>{t('studio_ai.uploader.fit_contain_btn', { defaultValue: 'احتواء' })}</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5 text-indigo-300" />
                    <span>{t('studio_ai.uploader.fit_cover_btn', { defaultValue: 'ملء 9:16' })}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* RESTORED UNFINISHED PROJECT BANNER (One-Tap Clear vs Continue) */}
        {restoredBannerVisible && hasAnySlideshowContent && !busy && (
          <div className="pointer-events-auto absolute inset-x-3 top-14 z-25 flex items-center justify-between gap-2 rounded-xl border border-amber-300/45 bg-slate-950/88 px-3 py-1.5 text-[11px] text-amber-100 shadow-lg backdrop-blur-md">
            <span className="truncate font-semibold">
              {t('studio_ai.composition.restored_project_hint', {
                defaultValue: 'تم استعادة مشروعك المعلق',
              })}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetSlideshowProject}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[10px] font-extrabold text-white hover:bg-rose-500 cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>
                  {t('studio_ai.uploader.clear_pending_draft', {
                    defaultValue: 'مسح والبدء من جديد',
                  })}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRestoredBannerVisible(false)}
                aria-label={t('common.close', 'إغلاق')}
                className="rounded-lg bg-white/10 p-1 text-white/75 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          </div>
        )}

        {/* ERROR BANNER */}
        {error && (
          <div
            role="alert"
            className="absolute inset-x-3 top-24 z-30 flex items-center justify-between gap-2 rounded-xl border border-rose-400/50 bg-rose-950/90 px-3 py-2 text-xs font-semibold text-rose-100 shadow-lg backdrop-blur-md"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError('')}
              className="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {/* RIGHT FLOATING VERTICAL PRO TOOL RAIL */}
        {photos.length > 0 && !busy && (
          <div className="pointer-events-auto absolute end-3 top-[34%] z-20 flex -translate-y-1/2 flex-col items-center gap-2">
            {/* 1. Photos & Presets Toggle */}
            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'photos' ? 'none' : 'photos'))}
              className={cn(
                'relative flex flex-col items-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                activeTool === 'photos'
                  ? 'border-indigo-400 bg-indigo-600/90 text-white'
                  : 'border-white/15 bg-black/65 text-white hover:bg-black/80'
              )}
            >
              <ImagePlus className="h-4 w-4" />
              <span>{t('studio_ai.composition.rail_photos', { defaultValue: 'الصور' })}</span>
              <span className="absolute -top-1.5 -end-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-500 px-1 text-[9px] font-black text-white">
                {photos.length}
              </span>
            </button>

            {/* 2. Music */}
            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'music' ? 'none' : 'music'))}
              className={cn(
                'relative flex flex-col items-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                activeTool === 'music' || sound
                  ? 'border-rose-400 bg-rose-600/90 text-white'
                  : 'border-white/15 bg-black/65 text-white hover:bg-black/80'
              )}
            >
              <Music className="h-4 w-4" />
              <span>{t('studio_ai.uploader.tab_music', { defaultValue: 'موسيقى' })}</span>
            </button>

            {/* 3. Layers (Images + Video + Text + Scale!) */}
            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'layers' ? 'none' : 'layers'))}
              className={cn(
                'relative flex flex-col items-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                activeTool === 'layers' || layersCount > 0
                  ? 'border-amber-300 bg-gradient-to-b from-amber-500/90 to-orange-600/90 text-white'
                  : 'border-white/15 bg-black/65 text-white hover:bg-black/80'
              )}
            >
              <Layers className="h-4 w-4" />
              <span>{t('studio_ai.layers.rail_btn', { defaultValue: 'طبقات' })}</span>
              {layersCount > 0 && (
                <span className="absolute -top-1.5 -end-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[9px] font-black text-orange-700">
                  {layersCount}
                </span>
              )}
            </button>

            {/* 4. Quick Slide Speed Cycle */}
            <button
              type="button"
              onClick={() => {
                const steps = [2, 3, 4, 5];
                const next = steps[(steps.indexOf(seconds) + 1) % steps.length] || 3;
                applyGlobalSeconds(next);
              }}
              title={t('studio_ai.composition.seconds_per_photo', { defaultValue: 'مدة كل صورة' })}
              className="flex flex-col items-center gap-0.5 rounded-2xl border border-white/15 bg-black/65 px-2.5 py-2 min-w-[58px] text-[10px] font-extrabold text-white shadow-lg backdrop-blur-md hover:bg-black/80 cursor-pointer"
            >
              <Clock className="h-4 w-4 text-cyan-300" />
              <span>{seconds}s/صورة</span>
            </button>
          </div>
        )}

        {/* KEYBOARD-SAFE FLOATING DRAWER (Music & Layers — Photos lives directly in the Unified Timeline Dock!) */}
        {photos.length > 0 && !busy && (activeTool === 'music' || activeTool === 'layers') && (
          <div
            style={
              isKeyboardOpen
                ? {
                    bottom: `${keyboardHeight + 10}px`,
                    maxHeight: `${Math.max(175, viewportHeight - 68)}px`,
                  }
                : undefined
            }
            className="pointer-events-auto absolute inset-x-3 bottom-24 z-30 max-h-[50dvh] overflow-y-auto rounded-2xl border border-white/20 bg-slate-950/94 p-3 text-white shadow-2xl backdrop-blur-xl transition-[bottom,max-height] duration-150"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold text-white/95">
                {activeTool === 'music'
                  ? t('studio_ai.uploader.tab_music', { defaultValue: 'موسيقى وموازنة الصوت' })
                  : t('studio_ai.layers.drawer_title', {
                      defaultValue: 'طبقات الفيديو (صور · فيديو · نصوص مع تحكم بالحجم)',
                    })}
              </span>
              <button
                type="button"
                onClick={() => setActiveTool('none')}
                className="rounded-full bg-white/10 p-1 text-white/80 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* MUSIC DRAWER */}
            {activeTool === 'music' && (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLicensedOpen(true)}
                    disabled={loadingLicensed}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white shadow hover:bg-rose-500 cursor-pointer"
                  >
                    <Music className="h-3.5 w-3.5" />
                    <span>
                      {loadingLicensed
                        ? t('studio_ai.composition.preparing_music', { defaultValue: 'جاري تجهيز المقطع...' })
                        : t('studio_ai.composition.music_library_btn', { defaultValue: 'مكتبة الموسيقى' })}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => soundInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {t('studio_ai.composition.audio_file_btn', { defaultValue: 'رفع صوت من الجهاز' })}
                    </span>
                  </button>

                  {sound && (
                    <button
                      type="button"
                      onClick={() => {
                        setSound(null);
                        setSoundName('');
                        setSelectedLicensed(null);
                      }}
                      className="rounded-xl bg-rose-500/20 px-2.5 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/35 cursor-pointer"
                    >
                      {t('common.remove', { defaultValue: 'إزالة' })}
                    </button>
                  )}
                </div>

                {selectedLicensed && (
                  <p className="text-[11px] font-semibold text-emerald-300">
                    ✓ {selectedLicensed.title} · {licenseLabel(selectedLicensed.license_type)}
                  </p>
                )}

                {sound && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-white/10 bg-black/40 p-2.5">
                    <label className="block space-y-1">
                      <span className="flex justify-between text-[11px] text-white/80">
                        <span>{t('studio_ai.composition.music_volume_label', { defaultValue: 'مستوى الموسيقى' })}</span>
                        <span className="font-mono font-bold text-rose-300">
                          {Math.round((mix.added ?? 0.8) * 100)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.05"
                        value={mix.added ?? 0.8}
                        onChange={(e) => setMix((m) => ({ ...m, added: Number(e.target.value) }))}
                        className="h-1.5 w-full accent-rose-500 cursor-pointer"
                      />
                    </label>

                    {audioDuration > 1 && (
                      <label className="block space-y-1">
                        <span className="flex justify-between text-[11px] text-white/80">
                          <span>{t('studio_ai.composition.music_start_label', { defaultValue: 'بداية المقطع' })}</span>
                          <span className="font-mono font-bold text-rose-300">
                            {formatDuration(mix.offset || 0)}
                          </span>
                        </span>
                        <input
                          type="range"
                          min="0"
                          max={Math.max(0, audioDuration - 1)}
                          step="0.5"
                          value={Math.min(mix.offset || 0, Math.max(0, audioDuration - 1))}
                          onChange={(e) => setMix((m) => ({ ...m, offset: Number(e.target.value) }))}
                          className="h-1.5 w-full accent-rose-500 cursor-pointer"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* LAYERS DRAWER (Images + Video Overlay + Keyboard-Safe Text + Scale!) */}
            {activeTool === 'layers' && (
              <StudioOverlaysPanel
                dark
                liveMode
                allowVideoLayer
                imageLayers={imageLayers}
                onImageLayersChange={setImageLayers}
                selectedImageId={selectedImageId}
                onSelectImage={setSelectedImageId}
                videoOverlay={customVideoOverlay}
                onVideoOverlayChange={setCustomVideoOverlay}
                compositionConfig={compositionConfig}
                onCompositionChange={setCompositionConfig}
                videoPlaying={overlayVidPlaying}
                videoCurrentTime={overlayVidTime}
                videoDuration={overlayVidDuration}
                onToggleVideoPlay={() => {
                  const v = overlayVideoElRef.current;
                  if (!v) return;
                  if (v.paused) v.play().catch(() => {});
                  else v.pause();
                }}
                onRestartVideo={() => {
                  const v = overlayVideoElRef.current;
                  if (!v) return;
                  v.currentTime = 0;
                  v.play().catch(() => {});
                }}
                onSeekVideo={(sec) => {
                  const v = overlayVideoElRef.current;
                  if (!v) return;
                  v.currentTime = Math.max(0, Number(sec) || 0);
                  setOverlayVidTime(v.currentTime);
                }}
                textOverlays={textOverlays}
                onTextOverlaysChange={setTextOverlays}
                selectedTextId={selectedTextId}
                onSelectText={setSelectedTextId}
              />
            )}
          </div>
        )}

        {/* BOTTOM DOCK: UNIFIED PHOTO + MUSIC DRAG TIMELINE + FINAL CTA */}
        {photos.length > 0 && (
          <div className="pointer-events-auto absolute inset-x-0 bottom-0 z-20 flex flex-col gap-2 bg-gradient-to-t from-black/95 via-black/82 to-transparent px-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] pt-4">
            {!busy && activeTool !== 'layers' && activeTool !== 'music' && (
              <div className="rounded-2xl border border-white/15 bg-slate-950/90 p-2.5 text-white shadow-2xl backdrop-blur-xl">
                {/* Transport & Selected Slide Controls Header */}
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewPlaying((p) => !p)}
                      aria-label={previewPlaying ? 'Pause' : 'Play'}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-500 cursor-pointer"
                    >
                      {previewPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => seekSlideshowTo(0, true)}
                      aria-label={t('studio_ai.composition.restart_preview', { defaultValue: 'إعادة من البداية' })}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white/90 hover:bg-white/20 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                    <span className="font-mono text-[10px] font-bold text-white/90 px-1">
                      {playheadSec.toFixed(1)}s / {totalDuration.toFixed(1)}s
                    </span>
                  </div>

                  {/* Music Quick Trigger + Selected Slide Reorder / Delete */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => (sound ? setActiveTool('music') : setLicensedOpen(true))}
                      className={cn(
                        'inline-flex max-w-[9.5rem] items-center gap-1 truncate rounded-full border px-2 py-1 text-[10px] font-bold cursor-pointer',
                        sound
                          ? 'border-rose-400/50 bg-rose-600/80 text-white'
                          : 'border-white/20 bg-white/10 text-white/85 hover:bg-white/20'
                      )}
                    >
                      <Music className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {soundName ||
                          t('studio_ai.composition.add_music_short', { defaultValue: '+ موسيقى' })}
                      </span>
                    </button>

                    {photos.length > 1 && (
                      <>
                        <button
                          type="button"
                          disabled={selectedSlideIdx <= 0}
                          onClick={() => moveSlide(selectedSlideIdx, -1)}
                          aria-label={t('studio_ai.composition.move_slide_prev', { defaultValue: 'تقديم الصورة' })}
                          className="flex h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white disabled:opacity-30 hover:bg-white/20 cursor-pointer"
                        >
                          <ArrowRight className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={selectedSlideIdx >= photos.length - 1}
                          onClick={() => moveSlide(selectedSlideIdx, 1)}
                          aria-label={t('studio_ai.composition.move_slide_next', { defaultValue: 'تأخير الصورة' })}
                          className="flex h-6 w-6 items-center justify-center rounded-md border border-white/15 bg-white/10 text-white disabled:opacity-30 hover:bg-white/20 cursor-pointer"
                        >
                          <ArrowLeft className="h-3 w-3" />
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => removeSlide(selectedSlideIdx)}
                      aria-label={t('common.delete', 'حذف الصورة المحددة')}
                      title={t('common.delete', 'حذف الصورة المحددة')}
                      className="flex h-6 w-6 items-center justify-center rounded-md border border-rose-400/40 bg-rose-600/75 text-white hover:bg-rose-500 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Expanded Global Presets Row when `activeTool === 'photos'` is toggled */}
                {activeTool === 'photos' && (
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-950/50 px-2 py-1 text-[10px]">
                    <span className="text-indigo-200 font-bold">
                      {t('studio_ai.composition.drag_edge_hint', {
                        defaultValue: 'اسحب الحافة (↔) لضبط مدة كل صورة مع الموسيقى',
                      })}
                    </span>
                    <div className="flex items-center gap-1">
                      {[2, 3, 4, 5].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => applyGlobalSeconds(sec)}
                          className={cn(
                            'rounded px-1.5 py-0.5 font-bold cursor-pointer',
                            seconds === sec && !segments.length
                              ? 'bg-indigo-500 text-white'
                              : 'bg-white/10 text-white/80 hover:bg-white/20'
                          )}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Unified Horizontal Dual-Track Timeline (Photos Top + Synchronized Music Waveform Bottom) */}
                <div
                  ref={timelineScrollRef}
                  dir="ltr"
                  className="relative overflow-x-auto pb-0.5 [scrollbar-width:thin]"
                >
                  <div
                    ref={timelineInnerRef}
                    className="relative select-none"
                    style={{
                      width: `${Math.max(Math.round(totalDuration * PX_PER_SEC) + 28, 250)}px`,
                    }}
                  >
                    {/* Row 1: Interactive Second Ruler */}
                    <div
                      role="slider"
                      aria-label={t('studio_ai.composition.timeline_scrub_aria', {
                        defaultValue: 'شريط تمرير الوقت المتزامن',
                      })}
                      aria-valuemin={0}
                      aria-valuemax={totalDuration}
                      aria-valuenow={Number(playheadSec.toFixed(1))}
                      onPointerDown={handleTimelineScrubDown}
                      onPointerMove={handleTimelineScrubMove}
                      onPointerUp={handleTimelineScrubUp}
                      onPointerCancel={handleTimelineScrubUp}
                      className="relative mb-1 h-4 cursor-pointer touch-none border-b border-white/10"
                    >
                      {Array.from({ length: Math.floor(totalDuration / 2) + 1 }).map((_, k) => {
                        const secMark = k * 2;
                        return (
                          <span
                            key={secMark}
                            style={{ left: `${secMark * PX_PER_SEC}px` }}
                            className="absolute top-0 -translate-x-1/2 font-mono text-[9px] text-white/60"
                          >
                            {secMark}s
                          </span>
                        );
                      })}
                    </div>

                    {/* Row 2: Proportional Photo Clips Strip with Drag-to-Resize Right Edge Handles */}
                    <div className="flex h-12 items-stretch">
                      {computedTimeline.map((seg, idx) => {
                        const wPx = Math.max(44, Math.round(seg.duration * PX_PER_SEC));
                        const isSelected = selectedSlideIdx === idx;
                        return (
                          <div
                            key={`${idx}-${photos[idx]?.name || 'slide'}`}
                            style={{ width: `${wPx}px` }}
                            className={cn(
                              'relative flex shrink-0 overflow-hidden rounded-lg border-2 bg-slate-900 transition-colors',
                              isSelected
                                ? 'border-amber-400 shadow-[0_0_0_1px_rgba(251,191,36,0.6)]'
                                : 'border-white/25'
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedSlideIdx(idx);
                                seekSlideshowTo(seg.start, true);
                              }}
                              className="relative flex-1 overflow-hidden text-left cursor-pointer"
                            >
                              {slideThumbs[idx] && (
                                <img
                                  src={slideThumbs[idx]}
                                  alt=""
                                  draggable={false}
                                  className="h-full w-full object-cover"
                                />
                              )}
                              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/45" />
                              <span className="pointer-events-none absolute left-1 top-0.5 rounded bg-black/75 px-1 text-[9px] font-black text-white">
                                #{idx + 1}
                              </span>
                              <span className="pointer-events-none absolute bottom-0.5 left-1 font-mono text-[9px] font-extrabold text-amber-200">
                                {seg.duration.toFixed(1)}s
                              </span>
                            </button>

                            {/* Tactile Right-Edge Drag Handle to Resize Slide Duration Against Music */}
                            <div
                              role="separator"
                              aria-orientation="vertical"
                              aria-label={t('studio_ai.composition.drag_edge_to_resize', {
                                defaultValue: 'اسحب الحافة لتغيير مدة الصورة',
                              })}
                              title={t('studio_ai.composition.drag_edge_to_resize', {
                                defaultValue: 'اسحب لتكبير أو تقليل مدة الصورة',
                              })}
                              onPointerDown={(e) => startSlideEdgeResize(e, idx, seg.duration)}
                              onPointerMove={moveSlideEdgeResize}
                              onPointerUp={endSlideEdgeResize}
                              onPointerCancel={endSlideEdgeResize}
                              className="flex w-4 shrink-0 cursor-ew-resize touch-none items-center justify-center border-l border-white/30 bg-indigo-600/90 text-white hover:bg-indigo-500 active:bg-amber-500"
                            >
                              <GripVertical className="h-3 w-3" />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Row 3: Synchronized Music Waveform Bar Directly Under Photo Clips */}
                    <div className="mt-1">
                      {sound ? (
                        <div
                          style={{ width: `${Math.max(88, Math.round(totalDuration * PX_PER_SEC))}px` }}
                          onPointerDown={handleTimelineScrubDown}
                          onPointerMove={handleTimelineScrubMove}
                          onPointerUp={handleTimelineScrubUp}
                          onPointerCancel={handleTimelineScrubUp}
                          className="relative flex h-6 cursor-pointer touch-none items-center overflow-hidden rounded-lg border border-rose-400/45 bg-gradient-to-r from-rose-600/35 via-fuchsia-600/30 to-rose-600/35 px-1.5"
                        >
                          <div className="pointer-events-none absolute inset-0 flex items-center justify-between gap-0.5 px-1 opacity-45">
                            {Array.from({ length: waveBarCount }).map((_, wi) => {
                              const pct = 28 + ((wi * 37) % 62);
                              return (
                                <span
                                  key={wi}
                                  style={{ height: `${pct}%` }}
                                  className="w-0.5 rounded-full bg-rose-300"
                                />
                              );
                            })}
                          </div>
                          <span className="relative z-10 flex items-center gap-1 truncate text-[10px] font-bold text-white drop-shadow">
                            <Music className="h-3 w-3 shrink-0 text-rose-200" />
                            <span className="truncate">{soundName}</span>
                            <span className="font-mono text-[9px] text-rose-100/90">
                              ({formatDuration(mix.offset || 0)} → {formatDuration((mix.offset || 0) + totalDuration)})
                            </span>
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setLicensedOpen(true)}
                          style={{ width: `${Math.max(180, Math.round(totalDuration * PX_PER_SEC))}px` }}
                          className="flex h-6 items-center gap-1.5 rounded-lg border border-dashed border-white/25 bg-white/5 px-2 text-[10px] font-semibold text-white/75 hover:border-rose-400/60 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Music className="h-3 w-3 text-rose-300" />
                          <span>
                            {t('studio_ai.composition.music_sync_track', {
                              defaultValue: '+ أضف موسيقى لمزامنة مدة الصور بالسحب',
                            })}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Shared Vertical Playhead Line + Draggable Knob Spanning Photos + Music */}
                    <div
                      style={{ left: `${Math.round(playheadSec * PX_PER_SEC)}px` }}
                      className="pointer-events-none absolute bottom-0 top-0 z-20"
                    >
                      <div
                        onPointerDown={handleTimelineScrubDown}
                        onPointerMove={handleTimelineScrubMove}
                        onPointerUp={handleTimelineScrubUp}
                        onPointerCancel={handleTimelineScrubUp}
                        className="pointer-events-auto -translate-x-1/2 h-3.5 w-3.5 cursor-ew-resize touch-none rounded-full border-2 border-white bg-rose-500 shadow"
                      />
                      <div className="h-full w-0.5 -translate-x-1/2 bg-rose-400 shadow-[0_0_8px_#fb7185]" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {busy ? (
              <div className="space-y-2 rounded-2xl border border-indigo-400/40 bg-slate-950/90 p-3 backdrop-blur-md">
                <div className="flex items-center justify-between text-xs font-extrabold text-white">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    {t('studio_ai.composition.preparing_pct', {
                      percent: Math.round(progress * 100),
                      defaultValue: `جاري دمج الصور وإنشاء الفيديو ${Math.round(progress * 100)}%`,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => controllerRef.current?.abort()}
                    className="rounded-lg bg-rose-500/25 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/40 cursor-pointer"
                  >
                    {t('studio_ai.composition.stop_btn', { defaultValue: 'إيقاف' })}
                  </button>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-fuchsia-500 transition-all duration-150"
                    style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => photosInputRef.current?.click()}
                  disabled={photos.length >= 12}
                  title={t('studio_ai.composition.add_more_photos', 'إضافة صور')}
                  className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-2xl border border-white/20 bg-white/10 px-3 text-xs font-bold text-white backdrop-blur-md hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4 text-indigo-300" />
                  <span>+{photos.length}</span>
                </button>

                <button
                  type="button"
                  disabled={!draftSaved || photos.length === 0}
                  onClick={handleAssembleAndContinue}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-4 text-sm font-extrabold text-white shadow-xl shadow-indigo-600/30 transition hover:brightness-110 active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                >
                  <Film className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {t('studio_ai.composition.assemble_continue_cta', {
                      defaultValue: 'إنشاء الفيديو والمتابعة للنشر',
                    })}
                  </span>
                  <Check className="h-4 w-4 shrink-0" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Licensed Music Library Sheet */}
      <AudioPickerSheet
        open={licensedOpen}
        onOpenChange={setLicensedOpen}
        selectedTrack={selectedLicensed}
        onSelect={handleLicensedSelect}
      />
    </div>
  );

  if (inline || typeof document === 'undefined') {
    return studioContent;
  }

  return createPortal(studioContent, document.body);
}
