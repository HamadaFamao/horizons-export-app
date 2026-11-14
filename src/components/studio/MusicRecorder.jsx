import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Check,
  Clock,
  Crown,
  FlipHorizontal2,
  LayoutGrid,
  Mic,
  MicOff,
  Music,
  Palette,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { RECORDING_STOP_BYTES, VIDEO_MAX_BYTES, videoSizeAllowed } from '../../lib/audioStudio/videoLimits.mjs';
import { createCameraSession } from '../../lib/audioStudio/cameraSession.mjs';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import FilterPicker from '@/components/studio/FilterPicker';
import FaceEffectsPicker from '@/components/studio/FaceEffectsPicker';
import CompositionLayoutPicker from '@/components/studio/CompositionLayoutPicker';
import VirtualBackgroundPicker, { drawCanvasWithBackground } from '@/components/studio/VirtualBackgroundPicker';
import { FILTER_PRESETS, getFilterCss } from '@/lib/postFilters';
import { materializeLicensedTrackFile, licenseLabel } from '@/lib/studioService';
import { detectAudioFileDuration } from '@/lib/audioLibraryClient';
import { ensurePersonSegmenter } from '@/lib/virtualBackgroundSegmenter';
import {
  DEFAULT_AR_EFFECTS,
  ensureFaceLandmarker,
  getStyleEffectCssFilter,
  hasActiveArEffects,
  preloadFaceLandmarkerIdle,
  renderArEffectsOnCanvas,
  resetFaceArState,
} from '@/lib/faceArEngine';
import {
  DEFAULT_COMPOSITION_CONFIG,
  drawReplyCommentStickerOnCanvas,
  drawSourceVideoComposition,
  resolveCompositionBox,
} from '@/lib/videoComposition';
import { formatDuration } from '@/lib/mediaProcessing';
import { cn } from '@/lib/utils';

function pickSupportedRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return (
    ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) =>
      MediaRecorder.isTypeSupported(m)
    ) || ''
  );
}

function localizedCameraError(err, t) {
  if (['NotAllowedError', 'SecurityError'].includes(err?.name)) {
    return t('studio_ai.recorder.err_camera_denied');
  }
  if (err?.name === 'NotFoundError') {
    return t('studio_ai.recorder.err_camera_not_found');
  }
  if (err?.name === 'NotReadableError') {
    return t('studio_ai.recorder.err_camera_busy');
  }
  return t('studio_ai.recorder.err_camera_generic');
}

async function createPausableAudioMix({
  cameraStream,
  musicBlob,
  offset = 0,
  level = 0.7,
  microphone = true,
  sourceVideoElement = null,
  includeSourceAudio = false,
  sourceMuted = false,
}) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) throw new Error('WebAudio unavailable');
  const context = new AudioCtx();
  const nodes = [];
  let closed = false;
  let startedAt = null;
  let pausedAt = null;
  let pausedTotal = 0;
  let source = null;
  let destination = null;

  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      source?.stop();
    } catch {
      /* ignore */
    }
    nodes.forEach((n) => {
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    });
    destination?.stream.getTracks().forEach((tr) => tr.stop());
    if (context.state !== 'closed') {
      await context.close().catch(() => {});
    }
  };

  try {
    if (context.state === 'suspended') await context.resume();
    destination = context.createMediaStreamDestination();

    const wantSourceAudio = Boolean(sourceVideoElement && includeSourceAudio);
    let decoded = null;

    if (musicBlob || wantSourceAudio) {
      const safeLevel = musicBlob ? Math.min(1, Math.max(0, Number(level) || 0)) : 0;
      const divisor = Math.max(1, (microphone ? 1 : 0) + safeLevel + (wantSourceAudio ? 0.6 : 0));
      let vidGain = null;
      const baseVidGain = 0.65 / divisor;
      let capturedSourceAudio = false;

      if (musicBlob) {
        decoded = await context.decodeAudioData(await musicBlob.arrayBuffer());
        const safeOffset = Math.min(Math.max(0, Number(offset) || 0), Math.max(0, decoded.duration - 0.05));
        source = context.createBufferSource();
        source.buffer = decoded;
        const gain = context.createGain();
        gain.gain.value = safeLevel / divisor;
        source.connect(gain);
        gain.connect(destination);
        gain.connect(context.destination);
        nodes.push(source, gain);

        source.__safeOffset = safeOffset;
      }

      if (microphone && cameraStream.getAudioTracks().length > 0) {
        const micSrc = context.createMediaStreamSource(cameraStream);
        const micGain = context.createGain();
        micGain.gain.value = 1 / divisor;
        micSrc.connect(micGain);
        micGain.connect(destination);
        nodes.push(micSrc, micGain);
      }

      if (wantSourceAudio) {
        try {
          const vidSrc = context.createMediaElementSource(sourceVideoElement);
          vidGain = context.createGain();
          vidGain.gain.value = sourceMuted ? 0 : baseVidGain;
          vidSrc.connect(vidGain);
          vidGain.connect(destination);
          vidGain.connect(context.destination);
          nodes.push(vidSrc, vidGain);
          capturedSourceAudio = true;
        } catch {
          /* Cross-origin media fallback keeps mic & music intact */
        }
      }

      return {
        audioTracks: destination.stream.getAudioTracks(),
        hasCapturedSourceAudio: capturedSourceAudio,
        setSourceMuted(muted) {
          if (vidGain && !closed) {
            vidGain.gain.value = muted ? 0 : baseVidGain;
          }
        },
        start() {
          if (closed) return;
          startedAt = context.currentTime;
          if (source) {
            source.start(startedAt, source.__safeOffset || 0);
          }
        },
        async pause() {
          if (closed || pausedAt !== null) return;
          pausedAt = context.currentTime;
          await context.suspend().catch(() => {});
        },
        async resume() {
          if (closed || pausedAt === null) return;
          await context.resume().catch(() => {});
          pausedTotal += Math.max(0, context.currentTime - pausedAt);
          pausedAt = null;
        },
        position() {
          if (!decoded || startedAt === null) return Number(offset) || 0;
          const now = pausedAt !== null ? pausedAt : context.currentTime;
          return Math.min(
            decoded.duration,
            (source?.__safeOffset || 0) + Math.max(0, now - startedAt - pausedTotal)
          );
        },
        close,
      };
    }

    // Standalone microphone path
    return {
      audioTracks: microphone ? cameraStream.getAudioTracks() : [],
      hasCapturedSourceAudio: false,
      setSourceMuted() {},
      start() {},
      async pause() {},
      async resume() {},
      position() {
        return 0;
      },
      close,
    };
  } catch (err) {
    await close();
    throw err;
  }
}

export default function MusicRecorder({
  editorState,
  draftSaved = true,
  onChange,
  onRecorded,
  onCancel,
  reviewTools = false,
  mixOnDevice = true,
  onBusyChange,
  maxDurationSec = 180,
  maxSizeBytes = RECORDING_STOP_BYTES,
  defaultAspectRatio = '9:16',
  lockAspectRatio = false,
  compact = false,
  autoOpenCamera = false,
  sourceVideoPost = null,
  compositionConfig = null,
  onCompositionChange,
  replyToComment = null,
  replyStickerPos = null,
  onReplyStickerPosChange,
}) {
  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const [sound, setSound] = useState(editorState?.sound || null);
  const [offset, setOffset] = useState(editorState?.mix?.offset || 0);
  const [level, setLevel] = useState(editorState?.mix?.added ?? 0.7);
  const [mic, setMic] = useState(() =>
    editorState?.sound ? Boolean(editorState?.mix?.original ?? true) : true
  );
  const [facing, setFacing] = useState('user');
  const [aspectRatioState, setAspectRatio] = useState(lockAspectRatio ? '9:16' : defaultAspectRatio);
  const aspectRatio = lockAspectRatio ? '9:16' : aspectRatioState;
  const [countdownEnabled, setCountdownEnabled] = useState(false);
  const [countdownRemaining, setCountdownRemaining] = useState(0);

  const [liveFilter, setLiveFilter] = useState('none');
  const [bgPreset, setBgPreset] = useState('none');
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [arEffects, setArEffects] = useState(DEFAULT_AR_EFFECTS);
  const [localComposition, setLocalComposition] = useState(
    () => compositionConfig || DEFAULT_COMPOSITION_CONFIG
  );
  const effectiveComposition = compositionConfig || localComposition;
  const updateComposition = useCallback(
    (next) => {
      setLocalComposition(next);
      onCompositionChange?.(next);
    },
    [onCompositionChange]
  );

  const [localReplyPos, setLocalReplyPos] = useState(() => replyStickerPos || { x: 0.5, y: 0.22, scale: 0.72 });
  const effectiveReplyPos = replyStickerPos || localReplyPos;
  const updateReplyPos = useCallback(
    (next) => {
      setLocalReplyPos(next);
      onReplyStickerPosChange?.(next);
    },
    [onReplyStickerPosChange]
  );

  // 'none' | 'ar' | 'filters' | 'bg' | 'composition' | 'music_trim'
  const [activeTool, setActiveTool] = useState('none');

  const [licensedOpen, setLicensedOpen] = useState(false);
  const [selectedLicensed, setSelectedLicensed] = useState(null);
  const [soundUrl, setSoundUrl] = useState('');
  const [musicTime, setMusicTime] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const [sourceTime, setSourceTime] = useState(0);
  const [sourceDuration, setSourceDuration] = useState(0);
  const [sourceMediaKey, setSourceMediaKey] = useState(0);

  // Phases: 'idle' | 'opening' | 'ready' | 'countdown' | 'recording' | 'paused' | 'finishing' | 'take' | 'saving'
  const [phase, setPhase] = useState('idle');
  const [error, setError] = useState('');
  const [take, setTake] = useState(null);
  const [takeUrl, setTakeUrl] = useState('');

  const session = useRef(null);
  if (!session.current && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    session.current = createCameraSession((c) => navigator.mediaDevices.getUserMedia(c));
  }

  const operation = useRef(0);
  const liveMix = useRef(null);
  const camera = useRef(null);
  const sourceVideoRef = useRef(null);
  const sourcePausedByUserRef = useRef(false);
  const sourceScrubbedByUserRef = useRef(false);
  const sourceMediaBoundRef = useRef(false);
  const sourceThumbImgRef = useRef(null);
  const replyAvatarImgRef = useRef(null);
  const lastReplyBoxRef = useRef(null);
  const renderCanvasRef = useRef(null);
  const canvasLoopRef = useRef(null);
  const canvasStreamRef = useRef(null);
  const customBgImgRef = useRef(null);
  const canvasDragRef = useRef(null);

  const music = useRef(null);
  const soundLoadingRef = useRef(false);
  const stream = useRef(null);
  const recorder = useRef(null);
  const alive = useRef(true);
  const timer = useRef(null);
  const countdownTimerRef = useRef(null);
  const recordWallStartRef = useRef(0);
  const recordAccumSecRef = useRef(0);
  const locked = useRef(false);
  const chunks = useRef([]);
  const bytes = useRef(0);
  const discard = useRef(false);

  const bgPresetRef = useRef(bgPreset);
  bgPresetRef.current = bgPreset;
  const liveFilterRef = useRef(liveFilter);
  liveFilterRef.current = liveFilter;
  const facingRef = useRef(facing);
  facingRef.current = facing;
  const arEffectsRef = useRef(arEffects);
  arEffectsRef.current = arEffects;
  const compositionRef = useRef(effectiveComposition);
  compositionRef.current = effectiveComposition;
  const replyPosRef = useRef(effectiveReplyPos);
  replyPosRef.current = effectiveReplyPos;
  const sourcePostRef = useRef(sourceVideoPost);
  sourcePostRef.current = sourceVideoPost;
  const replyCommentRef = useRef(replyToComment);
  replyCommentRef.current = replyToComment;

  const supported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const buildEditorState = useCallback(
    (s = sound, o = offset, l = level) => ({
      sound: s,
      mix: { original: mic ? 1 : 0, added: s ? l : 0, offset: o, sound: Boolean(s) },
      filterPreset: liveFilter,
      backgroundPreset: bgPreset,
      arEffects,
      compositionConfig: sourceVideoPost ? effectiveComposition : null,
      replyStickerBox: replyToComment ? lastReplyBoxRef.current || effectiveReplyPos : null,
      replyStickerBaked: Boolean(replyToComment),
      pendingJob: null,
    }),
    [sound, offset, level, mic, liveFilter, bgPreset, arEffects, sourceVideoPost, effectiveComposition, replyToComment, effectiveReplyPos]
  );

  const persistOptional = useCallback(
    async (nextState) => {
      if (typeof onChange === 'function') {
        await onChange(nextState);
      }
    },
    [onChange]
  );

  useEffect(() => {
    onBusyChange?.(!['idle'].includes(phase));
  }, [phase, onBusyChange]);

  useEffect(() => {
    if (!take) {
      setTakeUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(take);
    setTakeUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [take]);

  useEffect(() => {
    if (!sound?.originalBlob) {
      setSoundUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(sound.originalBlob);
    setSoundUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [sound]);

  useEffect(() => {
    if (bgPreset && bgPreset !== 'none') {
      void ensurePersonSegmenter();
    }
  }, [bgPreset]);

  useEffect(() => {
    if (hasActiveArEffects(arEffects)) {
      void ensureFaceLandmarker().catch(() => null);
    } else {
      resetFaceArState();
    }
  }, [arEffects]);

  // Preload source video thumbnail and reply comment avatar for canvas composition
  useEffect(() => {
    if (!sourceVideoPost?.thumbnail_url) {
      sourceThumbImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      sourceThumbImgRef.current = img;
    };
    img.src = sourceVideoPost.thumbnail_url;
  }, [sourceVideoPost?.thumbnail_url]);

  useEffect(() => {
    if (!replyToComment?.authorAvatar) {
      replyAvatarImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      replyAvatarImgRef.current = img;
    };
    img.src = replyToComment.authorAvatar;
  }, [replyToComment?.authorAvatar]);

  useEffect(() => {
    const isMuted = Boolean(effectiveComposition?.sourceMuted);
    liveMix.current?.setSourceMuted?.(isMuted);
    const sv = sourceVideoRef.current;
    if (!sv) return;
    if (liveMix.current?.hasCapturedSourceAudio) {
      sv.muted = false;
    } else {
      sv.muted = isMuted || !['recording'].includes(phase);
    }
  }, [effectiveComposition?.sourceMuted, phase]);

  const toggleSourceVideoPlayback = useCallback(() => {
    const sv = sourceVideoRef.current;
    if (!sv || !sourceVideoPost?.media_url) return;
    if (sv.paused) {
      sourcePausedByUserRef.current = false;
      void sv.play().catch(() => {});
    } else {
      sourcePausedByUserRef.current = true;
      sv.pause();
    }
  }, [sourceVideoPost?.media_url]);

  const restartSourceVideo = useCallback(() => {
    const sv = sourceVideoRef.current;
    if (!sv || !sourceVideoPost?.media_url) return;
    sv.currentTime = 0;
    setSourceTime(0);
    sourceScrubbedByUserRef.current = true;
    if (!sourcePausedByUserRef.current) {
      void sv.play().catch(() => {});
    }
  }, [sourceVideoPost?.media_url]);

  const seekSourceVideo = useCallback(
    (nextSec) => {
      const sv = sourceVideoRef.current;
      if (!sv || !sourceVideoPost?.media_url) return;
      const safe = Math.max(0, Math.min(Number(nextSec) || 0, Math.max(0, (sv.duration || sourceDuration || 0) - 0.05)));
      sv.currentTime = safe;
      setSourceTime(safe);
      sourceScrubbedByUserRef.current = true;
    },
    [sourceVideoPost?.media_url, sourceDuration]
  );

  const toggleSourceMute = useCallback(() => {
    updateComposition({
      ...effectiveComposition,
      sourceMuted: !effectiveComposition?.sourceMuted,
    });
  }, [effectiveComposition, updateComposition]);

  const ownedBgBlobRef = useRef('');
  useEffect(
    () => () => {
      if (ownedBgBlobRef.current) URL.revokeObjectURL(ownedBgBlobRef.current);
    },
    []
  );

  const handleCustomBgSelect = (urlOrFile) => {
    if (!urlOrFile) return;
    let url = '';
    if (typeof urlOrFile === 'string') {
      url = urlOrFile;
    } else if (urlOrFile instanceof Blob) {
      if (ownedBgBlobRef.current) URL.revokeObjectURL(ownedBgBlobRef.current);
      url = URL.createObjectURL(urlOrFile);
      ownedBgBlobRef.current = url;
    }
    if (!url) return;
    setCustomBgUrl(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      customBgImgRef.current = img;
    };
    img.src = url;
  };

  const stopCanvasPipeline = useCallback(() => {
    if (canvasLoopRef.current) {
      cancelAnimationFrame(canvasLoopRef.current);
      canvasLoopRef.current = null;
    }
    if (canvasStreamRef.current) {
      canvasStreamRef.current.getTracks().forEach((tr) => tr.stop());
      canvasStreamRef.current = null;
    }
  }, []);

  const release = useCallback(() => {
    operation.current += 1;
    stopCanvasPipeline();
    void liveMix.current?.close();
    liveMix.current = null;
    session.current?.close();
    clearTimeout(timer.current);
    clearInterval(countdownTimerRef.current);
    music.current?.pause();
    sourceVideoRef.current?.pause?.();
    if (sourceMediaBoundRef.current) {
      sourceMediaBoundRef.current = false;
      setSourceMediaKey((k) => k + 1);
    }
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    if (camera.current) camera.current.srcObject = null;
  }, [stopCanvasPipeline]);

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    clearInterval(countdownTimerRef.current);
    if (recorder.current && ['recording', 'paused'].includes(recorder.current.state)) {
      recorder.current.stop();
      setPhase('finishing');
    }
    void liveMix.current?.close();
    liveMix.current = null;
    music.current?.pause();
    sourceVideoRef.current?.pause?.();
  }, []);

  const cameraVisible = ['ready', 'countdown', 'recording', 'paused', 'finishing'].includes(phase);
  const fullscreenPortalOpen = cameraVisible || ['take', 'saving'].includes(phase);

  // Lock body scroll while Fullscreen Studio Portal is open
  useEffect(() => {
    if (!fullscreenPortalOpen || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreenPortalOpen]);

  // Continuous live canvas loop (Virtual Background + Color Filter + AR Makeup/Accessories/Toon + Video Comment PiP + Reply Sticker)
  useEffect(() => {
    if (!['ready', 'countdown', 'recording', 'paused'].includes(phase)) return undefined;
    const canvas = renderCanvasRef.current;
    const videoEl = camera.current;
    if (!canvas || !videoEl) return undefined;

    const targetW = aspectRatio === '16:9' ? 960 : aspectRatio === '1:1' ? 640 : 540;
    const targetH = aspectRatio === '16:9' ? 540 : aspectRatio === '1:1' ? 640 : 960;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return undefined;

    let rafId = null;
    const startTs = performance.now();
    const paint = () => {
      const elapsed = (performance.now() - startTs) / 1000;
      if (videoEl.readyState >= 2) {
        const baseCss = getFilterCss(liveFilterRef.current, { forCanvas: true });
        const styleCss = getStyleEffectCssFilter(arEffectsRef.current?.styleEffect);
        const combinedCss =
          [baseCss && baseCss !== 'none' ? baseCss : '', styleCss || ''].filter(Boolean).join(' ') ||
          'none';

        drawCanvasWithBackground(
          ctx,
          videoEl,
          canvas.width,
          canvas.height,
          bgPresetRef.current,
          customBgImgRef.current,
          combinedCss,
          {
            mirror: facingRef.current === 'user',
            timeSec: elapsed,
          }
        );

        if (hasActiveArEffects(arEffectsRef.current)) {
          renderArEffectsOnCanvas(ctx, canvas.width, canvas.height, arEffectsRef.current, {
            timeSec: elapsed,
          });
        }

        const srcPost = sourcePostRef.current;
        if (srcPost) {
          drawSourceVideoComposition(
            ctx,
            sourceVideoRef.current,
            sourceThumbImgRef.current,
            canvas.width,
            canvas.height,
            compositionRef.current,
            {
              authorName: srcPost.author?.name || srcPost.author_name || '',
            }
          );
        }

        const replyCmt = replyCommentRef.current;
        if (replyCmt) {
          const box = drawReplyCommentStickerOnCanvas(
            ctx,
            {
              ...replyCmt,
              x: replyPosRef.current?.x ?? 0.5,
              y: replyPosRef.current?.y ?? 0.22,
              scale: replyPosRef.current?.scale ?? 0.72,
            },
            replyAvatarImgRef.current,
            canvas.width,
            canvas.height
          );
          if (box) lastReplyBoxRef.current = box;
        }
      }
      rafId = requestAnimationFrame(paint);
    };
    rafId = requestAnimationFrame(paint);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [phase, aspectRatio]);

  // Live elapsed clock + music position
  useEffect(() => {
    if (phase !== 'recording') return undefined;
    const tick = setInterval(() => {
      const currentRun = Math.max(0, (Date.now() - recordWallStartRef.current) / 1000);
      const total = recordAccumSecRef.current + currentRun;
      setElapsedSec(total);
      if (sound) {
        setMusicTime(liveMix.current?.position?.() ?? music.current?.currentTime ?? 0);
      }
      if (total >= maxDurationSec) {
        stop();
      }
    }, 150);
    return () => clearInterval(tick);
  }, [phase, sound, maxDurationSec, stop]);

  useEffect(() => {
    alive.current = true;
    const hide = () => {
      if (document.hidden) {
        if (recorder.current && ['recording', 'paused'].includes(recorder.current.state)) {
          stop();
        } else {
          release();
          locked.current = false;
          if (alive.current) {
            setPhase((p) => (['opening', 'ready', 'countdown'].includes(p) ? 'idle' : p));
          }
        }
      }
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      alive.current = false;
      discard.current = true;
      if (recorder.current && ['recording', 'paused'].includes(recorder.current.state)) {
        recorder.current.stop();
      }
      release();
      document.removeEventListener('visibilitychange', hide);
    };
  }, [release, stop]);

  useEffect(() => {
    const warn = (e) => {
      if (['recording', 'paused', 'finishing', 'take', 'saving'].includes(phase)) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [phase]);

  const openCamera = useCallback(
    async (nextFacing = facing, nextMic = mic) => {
      if (locked.current || !session.current) return;
      locked.current = true;
      release();
      preloadFaceLandmarkerIdle();
      const own = operation.current;
      setError('');
      setTake(null);
      setElapsedSec(0);
      recordAccumSecRef.current = 0;
      sourcePausedByUserRef.current = false;
      sourceScrubbedByUserRef.current = false;
      setPhase('opening');

      try {
        const s = await session.current.open(nextFacing, nextMic);
        if (!s || !alive.current || own !== operation.current) return;
        stream.current = s;
        s.getVideoTracks().forEach((tr) => {
          tr.onended = () => {
            if (recorder.current && ['recording', 'paused'].includes(recorder.current.state)) {
              stop();
            } else if (alive.current) {
              release();
              setPhase('idle');
              setError(t('studio_ai.recorder.err_camera_disconnected'));
            }
          };
        });
        if (camera.current) {
          camera.current.srcObject = s;
          await camera.current.play();
        }
        if (sourceVideoPost?.media_url && sourceVideoRef.current) {
          sourceVideoRef.current.muted = true;
          sourceVideoRef.current.currentTime = 0;
          void sourceVideoRef.current.play().catch(() => {});
        }
        if (own !== operation.current) return;
        setFacing(nextFacing);
        const actual = s.getVideoTracks()[0]?.getSettings?.().facingMode;
        if (actual && actual !== nextFacing) {
          setError(t('studio_ai.recorder.warn_fallback_camera'));
        }
        setPhase('ready');
      } catch (err) {
        if (alive.current && own === operation.current) {
          release();
          setError(localizedCameraError(err, t));
          setPhase('idle');
        }
      } finally {
        if (own === operation.current || !stream.current) locked.current = false;
      }
    },
    [facing, mic, release, stop, t, sourceVideoPost?.media_url]
  );

  useEffect(() => {
    if (autoOpenCamera && supported && phase === 'idle') {
      void openCamera('user', mic);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function selectSoundFile(file, customProvenance = null) {
    if (!file || soundLoadingRef.current || ['recording', 'finishing'].includes(phase)) return;
    soundLoadingRef.current = true;
    setError('');
    try {
      if (file.size > 50 * 1024 * 1024) {
        throw new Error(t('studio_ai.recorder.err_sound_size'));
      }
      const fallbackDur = Math.max(1, Number(customProvenance?.durationSec) || 30);
      const detectedDur = await detectAudioFileDuration(file, fallbackDur);
      const safeDur = Math.max(1, Math.min(7200, Number(detectedDur) || fallbackDur));

      const nextSound = {
        name: file.name,
        duration: safeDur,
        originalBlob: file,
        previewBlob: file,
        provenance: customProvenance || { source: 'device', rights: 'unverified' },
      };
      await persistOptional(buildEditorState(nextSound, 0, level));
      if (alive.current) {
        setSound(nextSound);
        setOffset(0);
        if (!customProvenance) setSelectedLicensed(null);
      }
    } catch (err) {
      if (alive.current) setError(err?.message || t('studio_ai.recorder.err_sound_unplayable'));
    } finally {
      soundLoadingRef.current = false;
    }
  }

  async function handleLicensedSelect(track) {
    if (!track) {
      await clearSelectedSound();
      return;
    }
    setSelectedLicensed(track);
    setError('');
    try {
      const file = await materializeLicensedTrackFile(track);
      const extMatch = /\.([a-z0-9]{2,5})$/i.exec(file.name || '');
      const extSuffix = extMatch ? `.${extMatch[1]}` : '.mp3';
      const displayFile = new File(
        [file],
        `${track.title || 'Famo'} — ${track.artist_name || 'Famo'}${extSuffix}`,
        { type: file.type }
      );
      await selectSoundFile(displayFile, {
        source: 'famo_licensed',
        trackId: track.id,
        licenseType: track.license_type,
        durationSec: track.duration_sec,
        rights: 'verified',
      });
    } catch (err) {
      if (alive.current) {
        setError(err?.message || t('studio_ai.recorder.err_licensed_prepare'));
      }
    }
  }

  async function clearSelectedSound() {
    music.current?.pause();
    setSound(null);
    setSelectedLicensed(null);
    setOffset(0);
    await persistOptional(buildEditorState(null, 0, level)).catch(() => {});
  }

  async function configureSoundTiming(nextOffset, nextLevel) {
    setOffset(nextOffset);
    setLevel(nextLevel);
    try {
      await persistOptional(buildEditorState(sound, nextOffset, nextLevel));
    } catch {
      setError(t('studio_ai.recorder.err_save_settings'));
    }
  }

  async function toggleMicWhileReady() {
    const nextMic = !mic;
    setMic(nextMic);
    if (phase === 'ready') {
      await openCamera(facing, nextMic);
    }
  }

  async function beginRecordingNow() {
    if (locked.current || !stream.current) return;
    music.current?.pause();
    locked.current = true;
    const own = operation.current;
    setError('');
    setActiveTool('none');

    try {
      await persistOptional(buildEditorState());
      if (!alive.current || own !== operation.current) return;

      const mime = pickSupportedRecorderMime();
      if (!mime) throw new Error(t('studio_ai.recorder.err_format_unsupported'));

      discard.current = false;
      chunks.current = [];
      bytes.current = 0;
      recordAccumSecRef.current = 0;
      setElapsedSec(0);

      const canvasEl = renderCanvasRef.current;
      const videoSourceStream = canvasEl?.captureStream
        ? canvasEl.captureStream(30)
        : stream.current;
      if (videoSourceStream !== stream.current) {
        canvasStreamRef.current = videoSourceStream;
      }

      const hasSourceVideo = Boolean(sourceVideoPost?.media_url && sourceVideoRef.current);
      const isSourceMuted = Boolean(effectiveComposition?.sourceMuted);

      let audioTracks = [];
      if ((sound && mixOnDevice) || hasSourceVideo) {
        const mixed = await createPausableAudioMix({
          cameraStream: stream.current,
          musicBlob: sound && mixOnDevice ? sound.originalBlob : null,
          offset,
          level,
          microphone: mic,
          sourceVideoElement: sourceVideoRef.current,
          includeSourceAudio: hasSourceVideo,
          sourceMuted: isSourceMuted,
        });
        if (!alive.current || own !== operation.current) {
          await mixed.close();
          return;
        }
        sourceMediaBoundRef.current = Boolean(mixed.hasCapturedSourceAudio);
        liveMix.current = mixed;
        audioTracks = mixed.audioTracks;
      } else if (mic && stream.current.getAudioTracks().length > 0) {
        audioTracks = stream.current.getAudioTracks();
      }

      const combinedStream = new MediaStream([
        ...videoSourceStream.getVideoTracks(),
        ...audioTracks,
      ]);

      const videoBitsPerSecond = maxDurationSec > 240 ? 1_450_000 : 2_600_000;
      const stopBytes = Math.max(10_000_000, maxSizeBytes || RECORDING_STOP_BYTES);

      const r = new MediaRecorder(combinedStream, {
        mimeType: mime,
        videoBitsPerSecond,
      });
      recorder.current = r;

      r.ondataavailable = (ev) => {
        if (ev.data?.size) {
          chunks.current.push(ev.data);
          bytes.current += ev.data.size;
          if (bytes.current >= stopBytes) stop();
        }
      };

      r.onerror = () => {
        discard.current = true;
        release();
        if (alive.current) {
          setError(t('studio_ai.recorder.err_recording_failed'));
          setPhase('idle');
        }
      };

      r.onstop = () => {
        release();
        if (!alive.current || discard.current) return;
        const ext = mime.includes('mp4') ? 'mp4' : 'webm';
        const recordedFile = new File(chunks.current, `famo-recorded-${Date.now()}.${ext}`, {
          type: mime,
        });
        const allowed =
          maxSizeBytes > VIDEO_MAX_BYTES
            ? recordedFile.size > 0 && recordedFile.size <= maxSizeBytes + 2_000_000
            : videoSizeAllowed(recordedFile);
        if (!allowed) {
          setError(t('studio_ai.recorder.err_file_too_large'));
          setPhase('idle');
          return;
        }
        setTake(recordedFile);
        setPhase('take');
      };

      if (liveMix.current) {
        r.onstart = () => {
          try {
            liveMix.current?.start();
            if (sourceVideoPost?.media_url && sourceVideoRef.current) {
              if (!sourcePausedByUserRef.current && !sourceScrubbedByUserRef.current) {
                sourceVideoRef.current.currentTime = 0;
              }
              sourceVideoRef.current.muted = liveMix.current?.hasCapturedSourceAudio
                ? false
                : Boolean(effectiveComposition?.sourceMuted);
              if (!sourcePausedByUserRef.current) {
                void sourceVideoRef.current.play().catch(() => {});
              }
            }
          } catch {
            discard.current = true;
            stop();
            release();
            setPhase('idle');
            setError(t('studio_ai.recorder.err_music_mix_failed'));
          }
        };
      } else {
        if (sourceVideoPost?.media_url && sourceVideoRef.current) {
          if (!sourcePausedByUserRef.current && !sourceScrubbedByUserRef.current) {
            sourceVideoRef.current.currentTime = 0;
          }
          sourceVideoRef.current.muted = Boolean(effectiveComposition?.sourceMuted);
          if (!sourcePausedByUserRef.current) {
            void sourceVideoRef.current.play().catch(() => {});
          }
        }
        if (sound && music.current) {
          music.current.currentTime = offset;
          music.current.volume = level;
          await music.current.play();
        }
      }

      if (!alive.current || own !== operation.current) {
        music.current?.pause();
        return;
      }

      recordWallStartRef.current = Date.now();
      r.start(300);
      setPhase('recording');
    } catch (err) {
      if (alive.current && own === operation.current) {
        music.current?.pause();
        void liveMix.current?.close();
        liveMix.current = null;
        setError(err.message || t('studio_ai.recorder.err_recording_failed'));
        setPhase(stream.current ? 'ready' : 'idle');
      }
    } finally {
      if (own === operation.current) locked.current = false;
    }
  }

  function handleStartClick() {
    if (phase !== 'ready' || !draftSaved) return;
    setActiveTool('none');
    if (!countdownEnabled) {
      void beginRecordingNow();
      return;
    }
    setCountdownRemaining(3);
    setPhase('countdown');
    let left = 3;
    countdownTimerRef.current = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdownRemaining(0);
        void beginRecordingNow();
      } else {
        setCountdownRemaining(left);
      }
    }, 1000);
  }

  async function handlePauseResume() {
    const rec = recorder.current;
    if (!rec) return;
    if (rec.state === 'recording' && typeof rec.pause === 'function') {
      rec.pause();
      recordAccumSecRef.current += Math.max(0, (Date.now() - recordWallStartRef.current) / 1000);
      setElapsedSec(recordAccumSecRef.current);
      await liveMix.current?.pause?.();
      music.current?.pause();
      sourceVideoRef.current?.pause?.();
      setPhase('paused');
    } else if (rec.state === 'paused' && typeof rec.resume === 'function') {
      recordWallStartRef.current = Date.now();
      await liveMix.current?.resume?.();
      if (sound && !mixOnDevice && music.current) {
        void music.current.play().catch(() => {});
      }
      if (sourceVideoPost?.media_url && sourceVideoRef.current && !sourcePausedByUserRef.current) {
        void sourceVideoRef.current.play().catch(() => {});
      }
      rec.resume();
      setPhase('recording');
    }
  }

  async function keepTake() {
    if (!take || locked.current) return;
    locked.current = true;
    setPhase('saving');
    try {
      const nextMeta =
        sound && mixOnDevice
          ? {
              ...buildEditorState(),
              embeddedAudio: true,
              bakedVisuals: true,
              mix: { original: 1, added: 0, offset: 0, sound: false },
              pendingJob: null,
            }
          : {
              ...buildEditorState(),
              embeddedAudio: true,
              bakedVisuals: true,
            };
      await onRecorded(take, nextMeta);
    } catch {
      setError(t('studio_ai.recorder.err_keep_retry'));
      setPhase('take');
    } finally {
      locked.current = false;
    }
  }

  // Interactive pointer drag or quick-tap Play/Pause on canvas for Reply Sticker or Video Comment PiP/Split box
  const handleCanvasPointerDown = (e) => {
    const canvas = renderCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (replyToComment) {
      const box = lastReplyBoxRef.current || {
        x: effectiveReplyPos.x ?? 0.5,
        y: effectiveReplyPos.y ?? 0.22,
        w: 0.72,
        h: 0.2,
      };
      if (Math.abs(nx - box.x) <= box.w / 2 + 0.04 && Math.abs(ny - box.y) <= box.h / 2 + 0.04) {
        canvasDragRef.current = { kind: 'reply', startX: e.clientX, startY: e.clientY, startAt: Date.now(), moved: false };
        e.currentTarget.setPointerCapture?.(e.pointerId);
        return;
      }
    }

    if (sourceVideoPost) {
      const compBox = resolveCompositionBox(effectiveComposition, aspectRatio);
      if (
        nx >= compBox.rx - 0.03 &&
        nx <= compBox.rx + compBox.rw + 0.03 &&
        ny >= compBox.ry - 0.03 &&
        ny <= compBox.ry + compBox.rh + 0.03
      ) {
        canvasDragRef.current = {
          kind: compBox.isSplit ? 'split_source' : 'pip',
          startX: e.clientX,
          startY: e.clientY,
          startAt: Date.now(),
          moved: false,
        };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
    }
  };

  const handleCanvasPointerMove = (e) => {
    const drag = canvasDragRef.current;
    if (!drag) return;
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 8 && !drag.moved) {
      return;
    }
    drag.moved = true;
    if (drag.kind === 'split_source') return;

    const canvas = renderCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.08, Math.min(0.82, (e.clientY - rect.top) / rect.height));

    if (drag.kind === 'reply') {
      updateReplyPos({ ...effectiveReplyPos, x: nx, y: ny });
    } else if (drag.kind === 'pip') {
      updateComposition({ ...effectiveComposition, customX: nx, customY: ny });
    }
  };

  const handleCanvasPointerUp = (e) => {
    const drag = canvasDragRef.current;
    if (!drag) return;
    canvasDragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    if ((drag.kind === 'pip' || drag.kind === 'split_source') && !drag.moved && Date.now() - drag.startAt < 400) {
      toggleSourceVideoPlayback();
    }
  };

  const busy = ['opening', 'finishing', 'saving'].includes(phase);
  const maxMinutesLabel = Math.max(1, Math.round(maxDurationSec / 60));
  const arActive = hasActiveArEffects(arEffects);

  const fullscreenOverlay =
    fullscreenPortalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black text-white select-none overflow-hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t('studio_ai.recorder.fullscreen_studio_aria', {
              defaultValue: 'استوديو تسجيل وتحرير الفيديو بشاشة كاملة',
            })}
          >
            {/* Stage Container matching final aspect ratio */}
            <div
              className={cn(
                'relative flex items-center justify-center overflow-hidden bg-black shadow-2xl',
                aspectRatio === '9:16'
                  ? 'h-[100dvh] w-[100vw] sm:h-[96dvh] sm:w-auto sm:aspect-[9/16] sm:rounded-3xl sm:border sm:border-white/15'
                  : 'h-[100dvh] w-[100vw] flex-col'
              )}
            >
              {/* Live Fullscreen Canvas */}
              {cameraVisible && (
                <canvas
                  ref={renderCanvasRef}
                  aria-label={t('studio_ai.recorder.live_preview_aria')}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  className={cn(
                    'block touch-none',
                    aspectRatio === '9:16'
                      ? 'h-full w-full object-cover'
                      : 'max-h-[82dvh] w-full max-w-[96vw] aspect-video object-contain rounded-2xl'
                  )}
                />
              )}

              {/* Fullscreen Recorded Take Review */}
              {['take', 'saving'].includes(phase) && take && (
                <video
                  aria-label={t('studio_ai.recorder.recorded_preview_aria')}
                  src={takeUrl || undefined}
                  controls
                  autoPlay
                  loop
                  playsInline
                  preload="auto"
                  className={cn(
                    'block',
                    aspectRatio === '9:16'
                      ? 'h-full w-full object-cover'
                      : 'max-h-[82dvh] w-full max-w-[96vw] aspect-video object-contain rounded-2xl'
                  )}
                />
              )}

              {/* Top Studio HUD */}
              <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 bg-gradient-to-b from-black/80 via-black/35 to-transparent px-3.5 pb-6 pt-[max(0.85rem,env(safe-area-inset-top))]">
                <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 min-w-0">
                  {['recording', 'paused'].includes(phase) ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 border border-white/15 px-3 py-1.5 text-xs font-extrabold backdrop-blur-md">
                      <span
                        className={cn(
                          'h-2.5 w-2.5 rounded-full',
                          phase === 'recording' ? 'animate-pulse bg-red-500' : 'bg-amber-400'
                        )}
                      />
                      {formatDuration(elapsedSec)} / {formatDuration(maxDurationSec)}
                    </span>
                  ) : ['take', 'saving'].includes(phase) ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/85 px-3 py-1 text-xs font-extrabold backdrop-blur-md">
                      ✓ {t('studio_ai.recorder.review_fullscreen_badge', { defaultValue: 'معاينة التسجيل الكاملة' })}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/60 border border-white/15 px-3 py-1 text-xs font-bold backdrop-blur-md">
                      {t('studio_ai.recorder.status_ready')} · {aspectRatio}
                    </span>
                  )}

                  {sound && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTool((v) => (v === 'music_trim' ? 'none' : 'music_trim'))
                      }
                      className="inline-flex max-w-[11rem] items-center gap-1 truncate rounded-full bg-rose-600/90 px-2.5 py-1 text-[11px] font-bold text-white shadow backdrop-blur-md cursor-pointer"
                    >
                      <Music className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{sound.name}</span>
                      <SlidersHorizontal className="h-3 w-3 shrink-0 opacity-80" aria-hidden="true" />
                    </button>
                  )}

                  {sourceVideoPost && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600/85 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                      🎬 {t('feed_moments.video_reply.commenting_on_badge', { defaultValue: 'تعليق بفيديو' })}
                    </span>
                  )}

                  {replyToComment && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-600/85 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md">
                      💬 {t('feed_moments.video_reply.replying_badge', { defaultValue: 'رد بفيديو على تعليق' })}
                    </span>
                  )}
                </div>

                {/* Top Right Camera Actions */}
                <div className="pointer-events-auto flex shrink-0 items-center gap-2">
                  {phase === 'ready' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void toggleMicWhileReady()}
                        aria-pressed={mic}
                        aria-label={t('studio_ai.recorder.toggle_mic_aria')}
                        className={cn(
                          'flex h-10 w-10 items-center justify-center rounded-full border border-white/15 backdrop-blur-md transition cursor-pointer',
                          mic ? 'bg-emerald-500/85 text-white' : 'bg-black/65 text-white/75'
                        )}
                      >
                        {mic ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void openCamera(facing === 'user' ? 'environment' : 'user', mic)}
                        aria-label={t('studio_ai.recorder.switch_camera_btn')}
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md hover:bg-black/85 cursor-pointer"
                      >
                        <FlipHorizontal2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  {!['recording', 'finishing', 'saving'].includes(phase) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTake(null);
                        release();
                        setPhase('idle');
                        onCancel?.();
                      }}
                      aria-label={t('studio_ai.recorder.close_camera_btn')}
                      className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-md hover:bg-white/20 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Right Floating Pro Studio Tool Rail (During Live Viewfinder) */}
              {cameraVisible && (
                <div className="absolute end-3 top-20 z-20 flex flex-col items-end gap-2">
                  {!['recording', 'paused', 'countdown'].includes(phase) && (
                    <button
                      type="button"
                      onClick={() => setLicensedOpen(true)}
                      className={cn(
                        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                        sound
                          ? 'border-rose-400 bg-rose-600/90 text-white'
                          : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                      )}
                    >
                      <Music className="h-4 w-4" aria-hidden="true" />
                      <span>{t('studio_ai.uploader.tab_music', 'موسيقى')}</span>
                    </button>
                  )}

                  {/* Makeup, AR Accessories & Presenter Styles */}
                  <button
                    type="button"
                    onClick={() => setActiveTool((v) => (v === 'ar' ? 'none' : 'ar'))}
                    aria-pressed={activeTool === 'ar'}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                      activeTool === 'ar' || arActive
                        ? 'border-fuchsia-400 bg-gradient-to-br from-fuchsia-600 to-indigo-600 text-white'
                        : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                    )}
                  >
                    <Crown className="h-4 w-4" aria-hidden="true" />
                    <span>{t('studio_ai.ar.rail_btn', { defaultValue: 'مؤثرات' })}</span>
                  </button>

                  {/* Color Filters */}
                  <button
                    type="button"
                    onClick={() => setActiveTool((v) => (v === 'filters' ? 'none' : 'filters'))}
                    aria-pressed={activeTool === 'filters'}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                      activeTool === 'filters' || liveFilter !== 'none'
                        ? 'border-purple-400 bg-purple-600/90 text-white'
                        : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                    )}
                  >
                    <Palette className="h-4 w-4" aria-hidden="true" />
                    <span>{t('studio_ai.recorder.filters_btn')}</span>
                  </button>

                  {/* Virtual Backgrounds */}
                  <button
                    type="button"
                    onClick={() => setActiveTool((v) => (v === 'bg' ? 'none' : 'bg'))}
                    aria-pressed={activeTool === 'bg'}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                      activeTool === 'bg' || bgPreset !== 'none'
                        ? 'border-indigo-400 bg-indigo-600/90 text-white'
                        : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                    )}
                  >
                    <span className="text-sm leading-none" aria-hidden="true">
                      🌌
                    </span>
                    <span>{t('studio_ai.recorder.backgrounds_btn')}</span>
                  </button>

                  {/* Composition Selector (when creating a Video Comment) */}
                  {sourceVideoPost && (
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTool((v) => (v === 'composition' ? 'none' : 'composition'))
                      }
                      aria-pressed={activeTool === 'composition'}
                      className={cn(
                        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                        activeTool === 'composition'
                          ? 'border-cyan-400 bg-cyan-600/90 text-white'
                          : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                      )}
                    >
                      <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                      <span>{t('studio_ai.composition.short_btn', { defaultValue: 'التنسيق' })}</span>
                    </button>
                  )}

                  {!['recording', 'paused', 'countdown'].includes(phase) && (
                    <button
                      type="button"
                      onClick={() => setCountdownEnabled((v) => !v)}
                      aria-pressed={countdownEnabled}
                      className={cn(
                        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2.5 py-2 min-w-[58px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                        countdownEnabled
                          ? 'border-amber-300 bg-amber-500 text-white'
                          : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                      )}
                    >
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      <span>3s</span>
                    </button>
                  )}

                  {!lockAspectRatio && !['recording', 'paused', 'countdown'].includes(phase) && (
                    <button
                      type="button"
                      onClick={() => setAspectRatio((r) => (r === '9:16' ? '16:9' : '9:16'))}
                      className="flex flex-col items-center justify-center rounded-2xl border border-white/15 bg-black/60 px-2.5 py-2 min-w-[58px] text-[11px] font-extrabold text-white shadow-lg backdrop-blur-md hover:bg-black/80 cursor-pointer"
                    >
                      {aspectRatio}
                    </button>
                  )}
                </div>
              )}

              {/* Floating Dark-Glass Tool Sheet Above Bottom Shutter */}
              {cameraVisible && activeTool !== 'none' && (
                <div className="absolute inset-x-3 bottom-24 z-30 max-h-[42dvh] overflow-y-auto rounded-2xl border border-white/20 bg-slate-950/92 p-3 text-white shadow-2xl backdrop-blur-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-white/95">
                      {activeTool === 'ar'
                        ? t('studio_ai.ar.drawer_title', {
                            defaultValue: 'مكياج تفاعلي · إكسسوارات · ستايل كرتوني',
                          })
                        : activeTool === 'filters'
                          ? t('studio_ai.recorder.filters_btn')
                          : activeTool === 'bg'
                            ? t('studio_ai.recorder.backgrounds_btn')
                            : activeTool === 'composition'
                              ? t('studio_ai.composition.title', {
                                  defaultValue: 'تنسيق ومكان الفيديو المستورد',
                                })
                              : t('studio_ai.uploader.tab_music', 'ضبط الموسيقى')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTool('none')}
                      className="rounded-full bg-white/10 p-1 text-white/80 hover:bg-white/20 cursor-pointer"
                      aria-label={t('common.close', 'Close')}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {activeTool === 'ar' && (
                    <FaceEffectsPicker
                      dark
                      compact
                      value={arEffects}
                      onChange={setArEffects}
                    />
                  )}

                  {activeTool === 'filters' && (
                    <div className="rounded-xl bg-white p-2 text-gray-900">
                      <FilterPicker
                        compact
                        value={liveFilter}
                        onChange={(val) =>
                          setLiveFilter(FILTER_PRESETS.some((p) => p.id === val) ? val : 'none')
                        }
                      />
                    </div>
                  )}

                  {activeTool === 'bg' && (
                    <div className="rounded-xl bg-white p-2 text-gray-900">
                      <VirtualBackgroundPicker
                        compact
                        value={bgPreset}
                        onChange={setBgPreset}
                        customBgUrl={customBgUrl}
                        onCustomBgChange={handleCustomBgSelect}
                      />
                    </div>
                  )}

                  {activeTool === 'composition' && sourceVideoPost && (
                    <CompositionLayoutPicker
                      dark
                      value={effectiveComposition}
                      onChange={updateComposition}
                      sourcePost={sourceVideoPost}
                    />
                  )}

                  {activeTool === 'music_trim' && sound && (
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-semibold">
                          🎵 {sound.name}
                          {sound.provenance?.source === 'famo_licensed'
                            ? ` · ✓ ${licenseLabel(sound.provenance.licenseType)}`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={clearSelectedSound}
                          className="rounded-lg bg-rose-500/25 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/40 cursor-pointer"
                        >
                          {t('studio_ai.recorder.remove_sound_aria', 'إزالة')}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="block text-[11px] text-white/85">
                          {t('studio_ai.recorder.music_start', { seconds: offset.toFixed(1) })}
                          <input
                            type="range"
                            min="0"
                            max={Math.max(0, sound.duration - 0.1)}
                            step="0.1"
                            value={offset}
                            onChange={(e) => void configureSoundTiming(Number(e.target.value), level)}
                            className="mt-1 w-full accent-rose-500"
                          />
                        </label>
                        <label className="block text-[11px] text-white/85">
                          {t('studio_ai.recorder.music_level', { percent: Math.round(level * 100) })}
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={level}
                            onChange={(e) => void configureSoundTiming(offset, Number(e.target.value))}
                            className="mt-1 w-full accent-rose-500"
                          />
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 3-2-1 Countdown Overlay */}
              {phase === 'countdown' && countdownRemaining > 0 && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/45 text-white backdrop-blur-[2px]">
                  <span className="text-8xl font-black drop-shadow-2xl">{countdownRemaining}</span>
                  <button
                    type="button"
                    onClick={() => {
                      clearInterval(countdownTimerRef.current);
                      countdownTimerRef.current = null;
                      setCountdownRemaining(0);
                      setPhase('ready');
                    }}
                    className="mt-5 rounded-full bg-white/20 px-5 py-2 text-xs font-bold text-white hover:bg-white/30 cursor-pointer"
                  >
                    {t('studio_ai.recorder.cancel_countdown_btn')}
                  </button>
                </div>
              )}

              {/* Floating Imported Source Video Independent Transport Bar (Play/Pause/Scrub/Mute before & DURING recording!) */}
              {cameraVisible && sourceVideoPost?.media_url && activeTool === 'none' && (
                <div className="pointer-events-auto absolute inset-x-3 bottom-24 z-25 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-indigo-400/35 bg-slate-950/90 px-3 py-2 text-white shadow-2xl backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={toggleSourceVideoPlayback}
                    aria-pressed={sourcePlaying}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold shadow transition touch-manipulation active:scale-95 cursor-pointer',
                      sourcePlaying
                        ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                        : 'bg-emerald-500 text-white hover:bg-emerald-400'
                    )}
                  >
                    {sourcePlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>
                          {t('studio_ai.composition.pause_source', { defaultValue: 'إيقاف المقطع' })}
                        </span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span>
                          {t('studio_ai.composition.play_source', { defaultValue: 'تشغيل المقطع' })}
                        </span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={restartSourceVideo}
                    title={t('studio_ai.composition.restart_source', { defaultValue: 'إعادة المقطع من البداية' })}
                    aria-label={t('studio_ai.composition.restart_source', { defaultValue: 'إعادة المقطع من البداية' })}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white/90 hover:bg-white/20 touch-manipulation active:scale-95 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 px-1">
                    <input
                      type="range"
                      min="0"
                      max={Math.max(1, sourceDuration || 1)}
                      step="0.1"
                      value={Math.min(sourceTime, Math.max(1, sourceDuration || 1))}
                      onChange={(e) => seekSourceVideo(Number(e.target.value))}
                      aria-label={t('studio_ai.composition.scrub_source', { defaultValue: 'تقديم أو إرجاع الفيديو المستورد' })}
                      className="h-1.5 w-full cursor-pointer accent-indigo-400"
                    />
                    <div className="flex items-center justify-between text-[10px] font-semibold text-white/70">
                      <span>{formatDuration(sourceTime)}</span>
                      <span className="truncate px-1 text-[9px] text-indigo-300">
                        {t('studio_ai.composition.tap_pip_hint', { defaultValue: 'أو المس المقطع للإيقاف/التشغيل' })}
                      </span>
                      <span>{formatDuration(sourceDuration || 0)}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={toggleSourceMute}
                    aria-pressed={!effectiveComposition?.sourceMuted}
                    aria-label={
                      effectiveComposition?.sourceMuted
                        ? t('studio_ai.composition.unmute_source', { defaultValue: 'تشغيل صوت المقطع' })
                        : t('studio_ai.composition.mute_source', { defaultValue: 'كتم صوت المقطع' })
                    }
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition touch-manipulation active:scale-95 cursor-pointer',
                      effectiveComposition?.sourceMuted
                        ? 'border-rose-400/40 bg-rose-500/25 text-rose-200'
                        : 'border-white/15 bg-white/10 text-white'
                    )}
                  >
                    {effectiveComposition?.sourceMuted ? (
                      <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}

              {/* Bottom Camera Shutter / Fullscreen Take Action Bar */}
              <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-center gap-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-8">
                {phase === 'ready' && (
                  <button
                    type="button"
                    disabled={!draftSaved}
                    onClick={handleStartClick}
                    className="inline-flex items-center gap-2.5 rounded-full bg-rose-600 px-7 py-3.5 text-sm font-extrabold text-white shadow-2xl ring-4 ring-white/35 transition hover:bg-rose-500 active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    <span className="h-3 w-3 rounded-full bg-white" aria-hidden="true" />
                    {sound
                      ? t('studio_ai.recorder.start_with_music_btn')
                      : t('studio_ai.recorder.start_btn')}
                  </button>
                )}

                {['recording', 'paused'].includes(phase) && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handlePauseResume()}
                      className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-4 py-3 text-xs font-extrabold text-white backdrop-blur-md hover:bg-white/25 cursor-pointer"
                    >
                      {phase === 'paused' ? (
                        <>
                          <Play className="h-4 w-4" aria-hidden="true" />
                          {t('studio_ai.recorder.resume_btn')}
                        </>
                      ) : (
                        <>
                          <Pause className="h-4 w-4" aria-hidden="true" />
                          {t('studio_ai.recorder.pause_btn')}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={stop}
                      className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-6 py-3 text-sm font-extrabold text-white shadow-2xl ring-4 ring-white/40 hover:bg-rose-500 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      {t('studio_ai.recorder.stop_btn')}
                    </button>
                  </>
                )}

                {['take', 'saving'].includes(phase) && take && (
                  <div className="flex w-full max-w-md items-center gap-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setTake(null);
                        void openCamera(facing, mic);
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-white/25 bg-black/65 px-4 py-3.5 text-xs sm:text-sm font-bold text-white backdrop-blur-md hover:bg-white/15 disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      {t('studio_ai.recorder.retake_btn')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void keepTake()}
                      className="inline-flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 py-3.5 text-sm font-extrabold text-white shadow-xl hover:opacity-95 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      {t('studio_ai.recorder.use_clip_btn')}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <section
      className={cn(
        'famo-studio-modern panel rounded-2xl border border-gray-200 bg-white shadow-sm',
        compact ? 'space-y-2 p-2.5 sm:p-3' : 'space-y-3 p-3.5'
      )}
      aria-label={t('studio_ai.recorder.section_aria')}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-purple-100 text-purple-700">
            <Video className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-xs font-bold text-gray-900 sm:text-sm">
              {t('studio_ai.recorder.title')}
              {reviewTools ? ` · ${t('studio_ai.recorder.local_review_badge')}` : ''}
            </h2>
            {!compact && (
              <p className="truncate text-[11px] text-gray-500">
                {t('studio_ai.recorder.subtitle', { minutes: maxMinutesLabel })}
              </p>
            )}
          </div>
        </div>
        {onCancel && phase === 'idle' && (
          <button
            type="button"
            onClick={() => {
              release();
              onCancel();
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {t('studio_ai.recorder.close_btn')}
          </button>
        )}
      </div>

      {!supported && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          {t('studio_ai.recorder.unsupported_browser')}
        </p>
      )}

      {/* Pre-Camera Launch Card (before Fullscreen Camera opens) */}
      {phase === 'idle' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLicensedOpen(true)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer',
                sound
                  ? 'border-rose-500 bg-rose-500 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <Music className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="max-w-[9rem] truncate">
                {sound ? sound.name : t('studio_ai.recorder.pick_music_optional')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'ar' ? 'none' : 'ar'))}
              aria-pressed={activeTool === 'ar'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer',
                activeTool === 'ar' || arActive
                  ? 'border-fuchsia-600 bg-fuchsia-600 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              {t('studio_ai.ar.rail_btn', { defaultValue: 'مكياج ومؤثرات AR' })}
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'filters' ? 'none' : 'filters'))}
              aria-pressed={activeTool === 'filters'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer',
                activeTool === 'filters' || liveFilter !== 'none'
                  ? 'border-purple-600 bg-purple-600 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              {t('studio_ai.recorder.filters_btn')}
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'bg' ? 'none' : 'bg'))}
              aria-pressed={activeTool === 'bg'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer',
                activeTool === 'bg' || bgPreset !== 'none'
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <span aria-hidden="true">🌌</span>
              {t('studio_ai.recorder.backgrounds_btn')}
            </button>

            {sourceVideoPost && (
              <button
                type="button"
                onClick={() => setActiveTool((v) => (v === 'composition' ? 'none' : 'composition'))}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer',
                  activeTool === 'composition'
                    ? 'border-cyan-600 bg-cyan-600 text-white'
                    : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                {t('studio_ai.composition.short_btn', { defaultValue: 'التنسيق' })}
              </button>
            )}
          </div>

          {activeTool === 'ar' && (
            <FaceEffectsPicker compact value={arEffects} onChange={setArEffects} />
          )}

          {activeTool === 'filters' && (
            <div className="rounded-xl border border-purple-100 bg-purple-50/40 p-2">
              <FilterPicker
                compact
                value={liveFilter}
                onChange={(val) => setLiveFilter(FILTER_PRESETS.some((p) => p.id === val) ? val : 'none')}
              />
            </div>
          )}

          {activeTool === 'bg' && (
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-2">
              <VirtualBackgroundPicker
                compact
                value={bgPreset}
                onChange={setBgPreset}
                customBgUrl={customBgUrl}
                onCustomBgChange={handleCustomBgSelect}
              />
            </div>
          )}

          {activeTool === 'composition' && sourceVideoPost && (
            <CompositionLayoutPicker
              value={effectiveComposition}
              onChange={updateComposition}
              sourcePost={sourceVideoPost}
            />
          )}

          <button
            type="button"
            disabled={!supported || !draftSaved}
            onClick={() => void openCamera(facing, mic)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-fuchsia-600 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            {sound
              ? t('studio_ai.recorder.open_camera_with_music')
              : t('studio_ai.recorder.open_fullscreen_camera', {
                  defaultValue: 'فتح استوديو الكاميرا بشاشة كاملة',
                })}
          </button>
        </div>
      )}

      {/* Hidden media elements feeding the live canvas */}
      <video ref={camera} hidden muted playsInline autoPlay aria-hidden="true" />
      {sourceVideoPost?.media_url && (
        <video
          key={`src-${sourceVideoPost.id || 'v'}-${sourceMediaKey}`}
          ref={sourceVideoRef}
          src={sourceVideoPost.media_url}
          crossOrigin="anonymous"
          hidden
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          onPlay={() => setSourcePlaying(true)}
          onPause={() => setSourcePlaying(false)}
          onLoadedMetadata={(e) => {
            const d = Number(e.currentTarget.duration);
            if (Number.isFinite(d) && d > 0) setSourceDuration(d);
          }}
          onTimeUpdate={(e) => {
            setSourceTime(e.currentTarget.currentTime || 0);
          }}
        />
      )}

      {phase === 'opening' && (
        <div className="flex items-center justify-between rounded-xl bg-gray-50 p-3 text-xs text-gray-700">
          <span role="status">{t('studio_ai.recorder.status_opening')}</span>
          <button
            type="button"
            onClick={() => {
              release();
              locked.current = false;
              setPhase('idle');
            }}
            className="font-semibold text-rose-600 hover:underline cursor-pointer"
          >
            {t('studio_ai.recorder.cancel_camera_btn')}
          </button>
        </div>
      )}

      <audio
        ref={music}
        src={soundUrl || undefined}
        preload="auto"
        hidden
        onTimeUpdate={(e) => {
          if (phase !== 'recording') setMusicTime(e.target.currentTime);
        }}
      />

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {fullscreenOverlay}

      <AudioPickerSheet
        open={licensedOpen}
        onOpenChange={setLicensedOpen}
        selectedTrack={selectedLicensed}
        hideMixControls
        autoCloseOnSelect
        onLocalFileSelect={(f) => selectSoundFile(f)}
        onSelect={handleLicensedSelect}
        onSelectTrack={handleLicensedSelect}
      />
    </section>
  );
}
