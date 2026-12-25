import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Check,
  Clock,
  Crown,
  FileText,
  FlipHorizontal,
  FlipHorizontal2,
  Layers,
  LayoutGrid,
  Lightbulb,
  Maximize2,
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
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { RECORDING_STOP_BYTES, VIDEO_MAX_BYTES, videoSizeAllowed } from '../../lib/audioStudio/videoLimits.mjs';
import { createCameraSession } from '../../lib/audioStudio/cameraSession.mjs';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import FilterPicker from '@/components/studio/FilterPicker';
import ProArStudioPanel from '@/components/studio/ProArStudioPanel';
import CompositionLayoutPicker from '@/components/studio/CompositionLayoutPicker';
import StudioOverlaysPanel from '@/components/studio/StudioOverlaysPanel';
import VirtualBackgroundPicker, {
  drawCanvasWithBackground,
  resolveDeepArBgImageUrl,
} from '@/components/studio/VirtualBackgroundPicker';
import { FILTER_PRESETS, getFilterCss } from '@/lib/postFilters';
import { materializeLicensedTrackFile, licenseLabel } from '@/lib/studioService';
import { detectAudioFileDuration } from '@/lib/audioLibraryClient';
import {
  ensurePersonSegmenter,
  getChromaKeyConfig,
  subscribeChromaKeyConfig,
} from '@/lib/virtualBackgroundSegmenter';
import {
  PRO_ACCESSORY_CATALOG,
  createDefaultProArState,
  createProArEngine,
  getDeepArLicenseKey,
  getProStyleCssFilter,
  hasActiveProArState,
  hasActiveProBeauty,
  isProArStudioEnabled,
  isSnapCameraKitConfigured,
  mergeArEffectCatalog,
} from '@/lib/proArEngine';
import { listActiveStudioArEffects } from '@/lib/arEffectsClient';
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
  drawImageLayersOnCanvas,
  drawTextOverlaysOnCanvas,
  hitTestLayerBoxes,
} from '@/lib/studioLayersEngine';
import {
  DEFAULT_COMPOSITION_CONFIG,
  drawReplyCommentStickerOnCanvas,
  drawSourceVideoComposition,
  resolveCompositionBox,
} from '@/lib/videoComposition';
import { formatDuration } from '@/lib/mediaProcessing';
import { useVisualViewportKeyboard } from '@/hooks/useVisualViewportKeyboard';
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

function getDeepArCanvasSize(ratio) {
  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
  if (ratio === '16:9') {
    return isMobileViewport ? { width: 768, height: 432 } : { width: 960, height: 540 };
  }
  if (ratio === '1:1') {
    return isMobileViewport ? { width: 512, height: 512 } : { width: 640, height: 640 };
  }
  return isMobileViewport ? { width: 432, height: 768 } : { width: 540, height: 960 };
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
  const aspectRatioRef = useRef(aspectRatio);
  aspectRatioRef.current = aspectRatio;
  const [isLandscapeViewport, setIsLandscapeViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > window.innerHeight : false
  );
  const [cameraZoom, setCameraZoom] = useState(1);
  const cameraZoomRef = useRef(1);
  const digitalZoomRef = useRef(1);
  const [hwZoomCaps, setHwZoomCaps] = useState({
    supported: false,
    min: 1,
    max: 3,
    step: 0.1,
  });
  const hwZoomCapsRef = useRef({
    supported: false,
    min: 1,
    max: 3,
    step: 0.1,
  });

  const applyCameraZoom = useCallback((rawZoom) => {
    const hw = hwZoomCapsRef.current;
    const minCap = hw.supported ? Math.max(0.5, hw.min) : 1;
    const maxCap = hw.supported ? Math.min(5, Math.max(3, hw.max)) : 3.0;
    const next = Number(Math.max(minCap, Math.min(maxCap, Number(rawZoom) || 1)).toFixed(2));
    cameraZoomRef.current = next;
    setCameraZoom(next);

    const track = stream.current?.getVideoTracks?.()[0];
    if (hw.supported && track && typeof track.applyConstraints === 'function') {
      const hwTarget = Math.max(hw.min, Math.min(hw.max, next));
      track.applyConstraints({ advanced: [{ zoom: hwTarget }] }).catch(() => {});
      digitalZoomRef.current = Number(Math.max(1, next / Math.max(0.01, hwTarget)).toFixed(3));
    } else {
      digitalZoomRef.current = Math.max(1, next);
    }
  }, []);

  const [countdownSec, setCountdownSec] = useState(0); // 0 | 3 | 10
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [targetDurationSec, setTargetDurationSec] = useState(maxDurationSec);
  const [mirrorFront, setMirrorFront] = useState(true);
  const [lightEnabled, setLightEnabled] = useState(false);

  // Live Multi-Layer Overlays (Image + Device Video + Text) BEFORE & DURING Recording
  const [imageLayers, setImageLayers] = useState([]);
  const [selectedImageId, setSelectedImageId] = useState(null);
  const [customVideoOverlay, setCustomVideoOverlay] = useState(null);
  const [liveTextOverlays, setLiveTextOverlays] = useState([]);
  const [selectedTextId, setSelectedTextId] = useState(null);

  // Smart Floating Teleprompter (HUD-only: invisible in recorded video!)
  const [teleprompterOpen, setTeleprompterOpen] = useState(false);
  const [teleprompterText, setTeleprompterText] = useState('');
  const [teleprompterSpeed, setTeleprompterSpeed] = useState(1);
  const [teleprompterScrolling, setTeleprompterScrolling] = useState(false);
  const teleprompterScrollRef = useRef(null);

  useEffect(() => {
    setTargetDurationSec(maxDurationSec);
  }, [maxDurationSec]);

  const proArEnabled = isProArStudioEnabled();
  const deeparAvailable = Boolean(getDeepArLicenseKey());
  const snapAvailable = isSnapCameraKitConfigured();
  const [activeArEngine, setActiveArEngine] = useState(() =>
    deeparAvailable ? 'deepar' : snapAvailable ? 'snap' : 'deepar'
  );
  const [liveFilter, setLiveFilter] = useState('none');
  const [bgPreset, setBgPreset] = useState('none');
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [arEffects, setArEffects] = useState(DEFAULT_AR_EFFECTS);
  const [arAccessoryCatalog, setArAccessoryCatalog] = useState(PRO_ACCESSORY_CATALOG);
  const [applyingAccessoryId, setApplyingAccessoryId] = useState(null);
  const [proArState, setProArState] = useState(() => createDefaultProArState());
  const [proArStatus, setProArStatus] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [proArError, setProArError] = useState('');
  const [proArRetryTick, setProArRetryTick] = useState(0);
  const [snapLenses, setSnapLenses] = useState([]);
  const [selectedSnapLensId, setSelectedSnapLensId] = useState('none');
  const [applyingSnapLensId, setApplyingSnapLensId] = useState(null);
  const [snapStatus, setSnapStatus] = useState('idle'); // 'idle' | 'loading' | 'ready' | 'error'
  const [snapError, setSnapError] = useState('');
  const [snapRetryTick, setSnapRetryTick] = useState(0);
  const arHistoryRef = useRef([]);
  const lastArHistoryAtRef = useRef(0);
  const lastArHistoryKindRef = useRef('');
  const [arUndoDepth, setArUndoDepth] = useState(0);
  const [chromaMode, setChromaMode] = useState(() => getChromaKeyConfig().mode || 'ai');

  const pushArHistory = useCallback((kind, prevState, prevSnapLens) => {
    const now = Date.now();
    // Coalesce continuous rapid slider drags on the same state kind within 600ms into 1 undo step
    if (kind === lastArHistoryKindRef.current && now - lastArHistoryAtRef.current < 600 && arHistoryRef.current.length > 0) {
      lastArHistoryAtRef.current = now;
      return;
    }
    const nextStack = [
      ...arHistoryRef.current.slice(-19),
      {
        proArState: JSON.parse(JSON.stringify(prevState)),
        selectedSnapLensId: prevSnapLens,
      },
    ];
    arHistoryRef.current = nextStack;
    lastArHistoryKindRef.current = kind;
    lastArHistoryAtRef.current = now;
    setArUndoDepth(nextStack.length);
  }, []);

  const updateProArStateWithHistory = useCallback(
    (nextState) => {
      const prev = proArStateRef.current;
      const kind =
        prev.accessoryId !== nextState.accessoryId
          ? 'acc'
          : prev.styleId !== nextState.styleId
            ? 'style'
            : prev.activeLookId !== nextState.activeLookId
              ? 'look'
              : 'beauty';
      pushArHistory(kind, prev, selectedSnapLensId);
      setProArState(nextState);
    },
    [pushArHistory, selectedSnapLensId]
  );

  const selectSnapLensWithHistory = useCallback(
    (nextLensId) => {
      const normalized = String(nextLensId || 'none');
      setSelectedSnapLensId((prev) => {
        if (prev === normalized) return prev;
        pushArHistory('snap', proArStateRef.current, prev);
        return normalized;
      });
    },
    [pushArHistory]
  );

  const handleUndoProAr = useCallback(() => {
    const stack = arHistoryRef.current;
    if (!stack.length) return;
    const prevEntry = stack[stack.length - 1];
    const remaining = stack.slice(0, -1);
    arHistoryRef.current = remaining;
    lastArHistoryKindRef.current = '';
    setArUndoDepth(remaining.length);
    if (prevEntry.proArState) setProArState(prevEntry.proArState);
    if (prevEntry.selectedSnapLensId !== undefined) setSelectedSnapLensId(prevEntry.selectedSnapLensId);
  }, []);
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

  const activeOverlayVideoUrl = customVideoOverlay?.url || sourceVideoPost?.media_url || '';
  const activeOverlayComp = customVideoOverlay || effectiveComposition;

  const [localReplyPos, setLocalReplyPos] = useState(() => replyStickerPos || { x: 0.5, y: 0.22, scale: 0.72 });
  const effectiveReplyPos = replyStickerPos || localReplyPos;
  const updateReplyPos = useCallback(
    (next) => {
      setLocalReplyPos(next);
      onReplyStickerPosChange?.(next);
    },
    [onReplyStickerPosChange]
  );

  // 'none' | 'layers' | 'teleprompter' | 'ar' | 'filters' | 'bg' | 'composition' | 'music_trim'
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

  useEffect(() => {
    if (lockAspectRatio) return;
    if (['recording', 'paused', 'countdown'].includes(phase)) return;
    if (defaultAspectRatio === '16:9' || defaultAspectRatio === '9:16' || defaultAspectRatio === '1:1') {
      setAspectRatio(defaultAspectRatio);
    }
  }, [defaultAspectRatio, lockAspectRatio, phase]);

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
  const imageMapRef = useRef(new Map());
  const lastImageBoxesRef = useRef([]);
  const lastTextBoxesRef = useRef([]);
  const renderCanvasRef = useRef(null);
  const canvasLoopRef = useRef(null);
  const canvasStreamRef = useRef(null);
  const customBgImgRef = useRef(null);
  const canvasDragRef = useRef(null);
  const pointersRef = useRef(new Map());
  const pinchRef = useRef(null);
  const { keyboardHeight, viewportHeight, isKeyboardOpen } = useVisualViewportKeyboard();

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
  const mirrorFrontRef = useRef(mirrorFront);
  mirrorFrontRef.current = mirrorFront;
  const arEffectsRef = useRef(arEffects);
  arEffectsRef.current = arEffects;
  const proArStateRef = useRef(proArState);
  proArStateRef.current = proArState;
  const chromaModeRef = useRef(chromaMode);
  chromaModeRef.current = chromaMode;
  const deeparDriverRef = useRef(null);
  const deeparCanvasRef = useRef(null);
  const deeparReadyRef = useRef(false);
  const deeparInitPromiseRef = useRef(null);
  const needsDeepArPipelineRef = useRef(false);
  const activeArEngineRef = useRef(activeArEngine);
  activeArEngineRef.current = activeArEngine;
  const snapDriverRef = useRef(null);
  const snapCanvasRef = useRef(null);
  const snapReadyRef = useRef(false);
  const snapInitPromiseRef = useRef(null);
  const needsSnapPipelineRef = useRef(false);
  const compositionRef = useRef(activeOverlayComp);
  compositionRef.current = activeOverlayComp;
  const replyPosRef = useRef(effectiveReplyPos);
  replyPosRef.current = effectiveReplyPos;
  const sourcePostRef = useRef(sourceVideoPost);
  sourcePostRef.current = sourceVideoPost;
  const customVideoRef = useRef(customVideoOverlay);
  customVideoRef.current = customVideoOverlay;
  const imageLayersRef = useRef(imageLayers);
  imageLayersRef.current = imageLayers;
  const liveTextsRef = useRef(liveTextOverlays);
  liveTextsRef.current = liveTextOverlays;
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
      liveLayersBaked: Boolean(
        imageLayers.length > 0 || customVideoOverlay?.url || liveTextOverlays.length > 0
      ),
      pendingJob: null,
    }),
    [
      sound,
      offset,
      level,
      mic,
      liveFilter,
      bgPreset,
      arEffects,
      sourceVideoPost,
      effectiveComposition,
      replyToComment,
      effectiveReplyPos,
      imageLayers.length,
      customVideoOverlay?.url,
      liveTextOverlays.length,
    ]
  );

  // Preload live Image Overlays into HTMLImageElement cache
  useEffect(() => {
    const activeIds = new Set(imageLayers.map((l) => l.id));
    for (const key of imageMapRef.current.keys()) {
      if (!activeIds.has(key)) imageMapRef.current.delete(key);
    }
    for (const layer of imageLayers) {
      if (!layer?.url || imageMapRef.current.has(layer.id)) continue;
      const img = new Image();
      if (/^https?:\/\//i.test(layer.url)) img.crossOrigin = 'anonymous';
      img.onload = () => {
        imageMapRef.current.set(layer.id, img);
      };
      img.src = layer.url;
    }
  }, [imageLayers]);

  // Clean up live layer blob URLs on unmount
  useEffect(
    () => () => {
      imageLayersRef.current?.forEach((l) => {
        if (l?.url?.startsWith('blob:')) URL.revokeObjectURL(l.url);
      });
      if (customVideoRef.current?.url?.startsWith('blob:')) {
        URL.revokeObjectURL(customVideoRef.current.url);
      }
    },
    []
  );

  // Hardware Torch (Rear Camera) / Selfie Screen Ring-Light (Front Camera)
  const toggleStudioLight = useCallback(async () => {
    const next = !lightEnabled;
    setLightEnabled(next);
    if (facingRef.current === 'environment' && stream.current) {
      const vTrack = stream.current.getVideoTracks?.()?.[0];
      if (vTrack?.applyConstraints) {
        try {
          await vTrack.applyConstraints({ advanced: [{ torch: next }] });
        } catch {
          /* Device lacks hardware torch — screen glow fallback remains active */
        }
      }
    }
  }, [lightEnabled]);

  // Auto-scroll Smart Teleprompter smoothly when recording starts or manual scroll is enabled
  useEffect(() => {
    if (phase === 'recording' && teleprompterText.trim()) {
      setTeleprompterScrolling(true);
    } else if (phase === 'paused' || phase === 'take') {
      setTeleprompterScrolling(false);
    }
  }, [phase, teleprompterText]);

  useEffect(() => {
    if (!teleprompterScrolling || !teleprompterText.trim()) return undefined;
    let raf = 0;
    let lastTs = performance.now();
    const step = (ts) => {
      const dt = Math.min(0.1, (ts - lastTs) / 1000);
      lastTs = ts;
      const node = teleprompterScrollRef.current;
      if (node) {
        node.scrollTop += dt * 22 * (teleprompterSpeed || 1);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [teleprompterScrolling, teleprompterSpeed, teleprompterText]);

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

  useEffect(() => subscribeChromaKeyConfig((next) => setChromaMode(next?.mode || 'ai')), []);

  useEffect(() => {
    if (!proArEnabled && bgPreset && bgPreset !== 'none') {
      void ensurePersonSegmenter();
    }
  }, [proArEnabled, bgPreset]);

  useEffect(() => {
    if (proArEnabled) return;
    if (hasActiveArEffects(arEffects)) {
      void ensureFaceLandmarker().catch(() => null);
    } else {
      resetFaceArState();
    }
  }, [proArEnabled, arEffects]);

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
    const isMuted = Boolean(activeOverlayComp?.sourceMuted);
    liveMix.current?.setSourceMuted?.(isMuted);
    const sv = sourceVideoRef.current;
    if (!sv) return;
    if (liveMix.current?.hasCapturedSourceAudio) {
      sv.muted = false;
    } else {
      sv.muted = isMuted || !['recording'].includes(phase);
    }
  }, [activeOverlayComp?.sourceMuted, phase]);

  // Auto-start newly imported device video overlay in viewfinder preview
  useEffect(() => {
    const isCamLive = ['ready', 'countdown', 'recording', 'paused', 'finishing'].includes(phase);
    if (!customVideoOverlay?.url || !isCamLive) return;
    sourcePausedByUserRef.current = false;
    sourceScrubbedByUserRef.current = false;
    const sv = sourceVideoRef.current;
    if (sv) {
      sv.muted = !['recording'].includes(phase) || Boolean(customVideoOverlay.sourceMuted);
      sv.currentTime = 0;
      void sv.play().catch(() => {});
    }
  }, [customVideoOverlay?.url, phase, customVideoOverlay?.sourceMuted]);

  const toggleSourceVideoPlayback = useCallback(() => {
    const sv = sourceVideoRef.current;
    if (!sv || !activeOverlayVideoUrl) return;
    if (sv.paused) {
      sourcePausedByUserRef.current = false;
      void sv.play().catch(() => {});
    } else {
      sourcePausedByUserRef.current = true;
      sv.pause();
    }
  }, [activeOverlayVideoUrl]);

  const restartSourceVideo = useCallback(() => {
    const sv = sourceVideoRef.current;
    if (!sv || !activeOverlayVideoUrl) return;
    sv.currentTime = 0;
    setSourceTime(0);
    sourceScrubbedByUserRef.current = true;
    if (!sourcePausedByUserRef.current) {
      void sv.play().catch(() => {});
    }
  }, [activeOverlayVideoUrl]);

  const seekSourceVideo = useCallback(
    (nextSec) => {
      const sv = sourceVideoRef.current;
      if (!sv || !activeOverlayVideoUrl) return;
      const safe = Math.max(0, Math.min(Number(nextSec) || 0, Math.max(0, (sv.duration || sourceDuration || 0) - 0.05)));
      sv.currentTime = safe;
      setSourceTime(safe);
      sourceScrubbedByUserRef.current = true;
    },
    [activeOverlayVideoUrl, sourceDuration]
  );

  const toggleSourceMute = useCallback(() => {
    const nextMuted = !activeOverlayComp?.sourceMuted;
    if (customVideoOverlay) {
      setCustomVideoOverlay((prev) => (prev ? { ...prev, sourceMuted: nextMuted } : prev));
    }
    updateComposition({
      ...effectiveComposition,
      sourceMuted: nextMuted,
    });
  }, [activeOverlayComp?.sourceMuted, customVideoOverlay, effectiveComposition, updateComposition]);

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

  const destroyDeepArEngine = useCallback(() => {
    deeparReadyRef.current = false;
    needsDeepArPipelineRef.current = false;
    deeparInitPromiseRef.current = null;
    const driver = deeparDriverRef.current;
    deeparDriverRef.current = null;
    deeparCanvasRef.current = null;
    if (driver) {
      void driver.destroy?.();
    }
    if (alive.current) {
      setProArStatus('idle');
      setProArError('');
    }
  }, []);

  const destroySnapEngine = useCallback(() => {
    snapReadyRef.current = false;
    needsSnapPipelineRef.current = false;
    snapInitPromiseRef.current = null;
    const driver = snapDriverRef.current;
    snapDriverRef.current = null;
    snapCanvasRef.current = null;
    if (driver) {
      void driver.destroy?.();
    }
    if (alive.current) {
      setSnapStatus('idle');
      setSnapError('');
    }
  }, []);

  const release = useCallback(() => {
    operation.current += 1;
    stopCanvasPipeline();
    destroyDeepArEngine();
    destroySnapEngine();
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
  }, [stopCanvasPipeline, destroyDeepArEngine, destroySnapEngine]);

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

  const proBeautyOrAccessoryActive = Boolean(
    hasActiveProBeauty(proArState?.beauty) ||
      (proArState?.accessoryId && proArState.accessoryId !== 'none')
  );
  const deepArBgRequested = Boolean(deeparAvailable && bgPreset !== 'none' && chromaMode === 'ai');
  const needsDeepArEngine = Boolean(
    deeparAvailable &&
      cameraVisible &&
      activeArEngine === 'deepar' &&
      (proBeautyOrAccessoryActive || deepArBgRequested || activeTool === 'ar')
  );
  needsDeepArPipelineRef.current = Boolean(
    deeparAvailable &&
      cameraVisible &&
      activeArEngine === 'deepar' &&
      (proBeautyOrAccessoryActive || deepArBgRequested)
  );

  const needsSnapEngine = Boolean(
    snapAvailable &&
      cameraVisible &&
      activeArEngine === 'snap' &&
      (activeTool === 'ar' || (selectedSnapLensId && selectedSnapLensId !== 'none'))
  );
  needsSnapPipelineRef.current = Boolean(
    snapAvailable &&
      cameraVisible &&
      activeArEngine === 'snap' &&
      selectedSnapLensId &&
      selectedSnapLensId !== 'none'
  );

  // Strict mutual exclusion between DeepAR and Snap Camera Kit WebGL contexts
  useEffect(() => {
    if (activeArEngine === 'snap' && deeparDriverRef.current) {
      destroyDeepArEngine();
    } else if (activeArEngine === 'deepar' && snapDriverRef.current) {
      destroySnapEngine();
    }
  }, [activeArEngine, destroyDeepArEngine, destroySnapEngine]);

  // Lazy-initialize DeepAR Web SDK + GPU canvas only when DeepAR mode or GPU Background is needed
  useEffect(() => {
    if (!needsDeepArEngine || deeparDriverRef.current || deeparInitPromiseRef.current) return undefined;
    const videoEl = camera.current;
    if (!videoEl) return undefined;

    let cancelled = false;
    setProArStatus('loading');
    setProArError('');

    const offscreen = document.createElement('canvas');
    const initSize = getDeepArCanvasSize(aspectRatioRef.current);
    offscreen.width = initSize.width;
    offscreen.height = initSize.height;

    const p = createProArEngine({
      provider: 'deepar',
      canvas: offscreen,
      additionalOptions: {
        cameraConfig: { disableDefaultCamera: true },
      },
    })
      .then((driver) => {
        if (cancelled || !alive.current) {
          void driver.destroy?.();
          return;
        }
        deeparDriverRef.current = driver;
        deeparCanvasRef.current = driver.getCanvas?.() || offscreen;
        deeparReadyRef.current = true;
        deeparInitPromiseRef.current = null;
        driver.setVideoElement?.(videoEl, facingRef.current === 'user' ? mirrorFrontRef.current : false);
        setProArStatus('ready');
      })
      .catch((err) => {
        deeparInitPromiseRef.current = null;
        if (!cancelled && alive.current) {
          setProArStatus('error');
          setProArError(String(err?.message || err || 'DeepAR initialization failed'));
        }
      });

    deeparInitPromiseRef.current = p;
    return () => {
      cancelled = true;
    };
  }, [needsDeepArEngine, proArRetryTick]);

  // Lazy-initialize Snap Camera Kit Web SDK (Staging) on demand
  useEffect(() => {
    if (!needsSnapEngine || snapDriverRef.current || snapInitPromiseRef.current) return undefined;
    const currentStream = stream.current;
    if (!currentStream) return undefined;

    let cancelled = false;
    setSnapStatus('loading');
    setSnapError('');

    const offscreen = document.createElement('canvas');
    const w = aspectRatioRef.current === '16:9' ? 960 : aspectRatioRef.current === '1:1' ? 640 : 540;
    const h = aspectRatioRef.current === '16:9' ? 540 : aspectRatioRef.current === '1:1' ? 640 : 960;
    offscreen.width = w;
    offscreen.height = h;

    const p = createProArEngine({
      provider: 'snap',
      canvas: offscreen,
      mediaStream: currentStream,
      mirror: facingRef.current === 'user' ? mirrorFrontRef.current : false,
      facingMode: facingRef.current,
      width: w,
      height: h,
    })
      .then((driver) => {
        if (cancelled || !alive.current) {
          void driver.destroy?.();
          return;
        }
        snapDriverRef.current = driver;
        snapCanvasRef.current = driver.getCanvas?.() || offscreen;
        snapReadyRef.current = true;
        snapInitPromiseRef.current = null;
        const lenses = driver.getLenses?.() || [];
        setSnapLenses(lenses);
        setSnapStatus('ready');
      })
      .catch((err) => {
        snapInitPromiseRef.current = null;
        if (!cancelled && alive.current) {
          setSnapStatus('error');
          setSnapError(String(err?.message || err || 'Snap Camera Kit initialization failed'));
        }
      });

    snapInitPromiseRef.current = p;
    return () => {
      cancelled = true;
    };
  }, [needsSnapEngine, snapRetryTick, cameraVisible]);

  // Keep Snap Camera Kit stream & mirroring synced on facing/mirror changes
  useEffect(() => {
    const driver = snapDriverRef.current;
    const currentStream = stream.current;
    if (!driver || !snapReadyRef.current || !cameraVisible || !currentStream || snapStatus !== 'ready') return;
    const w = aspectRatio === '16:9' ? 960 : aspectRatio === '1:1' ? 640 : 540;
    const h = aspectRatio === '16:9' ? 540 : aspectRatio === '1:1' ? 640 : 960;
    void driver.setStream?.(currentStream, {
      mirror: facing === 'user' ? mirrorFront : false,
      facingMode: facing,
      width: w,
      height: h,
    });
  }, [cameraVisible, facing, mirrorFront, snapStatus, aspectRatio]);

  // Sync selected Snap AR Lens with instant visual spinner feedback
  useEffect(() => {
    const driver = snapDriverRef.current;
    if (!driver || !snapReadyRef.current || snapStatus !== 'ready') return undefined;
    const targetId = selectedSnapLensId || 'none';
    let cancelled = false;
    if (targetId !== 'none') setApplyingSnapLensId(targetId);
    Promise.resolve(driver.applyLens?.(targetId))
      .catch(() => {})
      .finally(() => {
        if (!cancelled && alive.current) setApplyingSnapLensId(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSnapLensId, snapStatus]);

  // Clean up Snap driver when camera closes
  useEffect(() => {
    if (!cameraVisible && snapDriverRef.current) {
      destroySnapEngine();
    }
  }, [cameraVisible, destroySnapEngine]);

  // Keep DeepAR input video element & mirroring synced with camera facing/mirror state
  useEffect(() => {
    const driver = deeparDriverRef.current;
    const videoEl = camera.current;
    if (!driver || !deeparReadyRef.current || !cameraVisible || !videoEl) return;
    driver.setVideoElement?.(videoEl, facing === 'user' ? mirrorFront : false);
  }, [cameraVisible, facing, mirrorFront, proArStatus]);

  // Split DeepAR effects so Style CSS changes execute in 0ms without touching DeepAR SDK
  useEffect(() => {
    const driver = deeparDriverRef.current;
    if (!driver || !deeparReadyRef.current || proArStatus !== 'ready') return;
    void driver.applyBeauty?.(proArState.beauty, {
      compareOriginal: Boolean(proArState.compareOriginal),
    });
  }, [proArState.beauty, proArState.compareOriginal, proArStatus]);

  // Load admin-managed active DeepAR 3D effects (falls back seamlessly to built-in catalog)
  useEffect(() => {
    if (!proArEnabled) return undefined;
    let cancelled = false;
    listActiveStudioArEffects('deepar')
      .then((items) => {
        if (!cancelled && Array.isArray(items) && items.length > 0) {
          setArAccessoryCatalog(mergeArEffectCatalog(items, PRO_ACCESSORY_CATALOG));
        }
      })
      .catch(() => {
        /* Fallback cleanly to PRO_ACCESSORY_CATALOG */
      });
    return () => {
      cancelled = true;
    };
  }, [proArEnabled]);

  // Pre-warm lightweight 3D DeepAR effects into Cache API once DeepAR is ready
  useEffect(() => {
    const driver = deeparDriverRef.current;
    if (!driver || !deeparReadyRef.current || proArStatus !== 'ready') return;
    void driver.prewarmAccessories?.(arAccessoryCatalog);
  }, [proArStatus, arAccessoryCatalog]);

  useEffect(() => {
    const driver = deeparDriverRef.current;
    if (!driver || !deeparReadyRef.current || proArStatus !== 'ready') return undefined;
    const nextId = proArState.accessoryId || 'none';
    let cancelled = false;
    if (nextId !== 'none') {
      setApplyingAccessoryId(nextId);
    } else {
      setApplyingAccessoryId(null);
    }
    Promise.resolve(driver.applyAccessory?.(nextId, arAccessoryCatalog)).finally(() => {
      if (!cancelled && alive.current) {
        setApplyingAccessoryId((prev) => (prev === nextId ? null : prev));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [proArState.accessoryId, arAccessoryCatalog, proArStatus]);

  // Sync DeepAR core GPU Background Blur / Replacement (raw frame passed through for Chroma Key)
  useEffect(() => {
    const driver = deeparDriverRef.current;
    if (!driver || !deeparReadyRef.current || proArStatus !== 'ready') return;
    if (chromaMode === 'ai' && bgPreset === 'blur') {
      void driver.setBackground?.({ mode: 'blur', blurStrength: 7 });
    } else if (chromaMode === 'ai' && bgPreset !== 'none') {
      const imageUrl = resolveDeepArBgImageUrl(bgPreset, customBgUrl);
      if (imageUrl) {
        void driver.setBackground?.({ mode: 'replace', imageUrl });
      } else {
        void driver.setBackground?.({ mode: 'none' });
      }
    } else {
      void driver.setBackground?.({ mode: 'none' });
    }
  }, [bgPreset, customBgUrl, chromaMode, proArStatus]);

  // Resize DeepAR offscreen canvas cleanly if aspect ratio changes
  useEffect(() => {
    const c = deeparCanvasRef.current;
    if (!c) return;
    const { width: nextW, height: nextH } = getDeepArCanvasSize(aspectRatio);
    if (c.width !== nextW || c.height !== nextH) {
      c.width = nextW;
      c.height = nextH;
    }
  }, [aspectRatio]);

  // Clean up DeepAR driver when camera closes
  useEffect(() => {
    if (!cameraVisible && deeparDriverRef.current) {
      destroyDeepArEngine();
    }
  }, [cameraVisible, destroyDeepArEngine]);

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
    let lastArPaintTs = 0;
    const startTs = performance.now();
    const paint = () => {
      const now = performance.now();
      const elapsed = (now - startTs) / 1000;
      if (videoEl.readyState >= 2) {
        const useSnapFrame = Boolean(
          snapAvailable &&
            snapReadyRef.current &&
            snapCanvasRef.current &&
            activeArEngineRef.current === 'snap' &&
            needsSnapPipelineRef.current
        );
        const useDeepArFrame = Boolean(
          !useSnapFrame &&
            deeparAvailable &&
            deeparReadyRef.current &&
            deeparCanvasRef.current &&
            needsDeepArPipelineRef.current
        );
        // Throttle 2D<-WebGL canvas readback to ~30fps when AR WebGL engine is active
        if ((useSnapFrame || useDeepArFrame) && now - lastArPaintTs < 32) {
          rafId = requestAnimationFrame(paint);
          return;
        }
        lastArPaintTs = now;

        const baseCss = getFilterCss(liveFilterRef.current, { forCanvas: true });
        const styleCss = proArEnabled
          ? getProStyleCssFilter(proArStateRef.current?.styleId)
          : getStyleEffectCssFilter(arEffectsRef.current?.styleEffect);
        const combinedCss =
          [baseCss && baseCss !== 'none' ? baseCss : '', styleCss || ''].filter(Boolean).join(' ') ||
          'none';

        const sourceEl = useSnapFrame
          ? snapCanvasRef.current
          : useDeepArFrame
            ? deeparCanvasRef.current
            : videoEl;
        const effectiveMirror =
          useSnapFrame || useDeepArFrame
            ? false
            : facingRef.current === 'user'
              ? mirrorFrontRef.current
              : false;
        const effectiveBgPreset =
          useDeepArFrame && chromaModeRef.current === 'ai' ? 'none' : bgPresetRef.current;

        drawCanvasWithBackground(
          ctx,
          sourceEl,
          canvas.width,
          canvas.height,
          effectiveBgPreset,
          customBgImgRef.current,
          combinedCss,
          {
            mirror: effectiveMirror,
            timeSec: elapsed,
            fit: 'cover',
            zoom: digitalZoomRef.current,
          }
        );

        if (!proArEnabled && hasActiveArEffects(arEffectsRef.current)) {
          renderArEffectsOnCanvas(ctx, canvas.width, canvas.height, arEffectsRef.current, {
            timeSec: elapsed,
          });
        }

        const customVid = customVideoRef.current;
        const srcPost = sourcePostRef.current;
        if (customVid?.url && customVid.visible !== false) {
          drawSourceVideoComposition(
            ctx,
            sourceVideoRef.current,
            null,
            canvas.width,
            canvas.height,
            customVid,
            { authorName: '' }
          );
        } else if (srcPost) {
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

        if (imageLayersRef.current?.length > 0) {
          lastImageBoxesRef.current = drawImageLayersOnCanvas(
            ctx,
            imageLayersRef.current,
            imageMapRef.current,
            canvas.width,
            canvas.height
          );
        } else {
          lastImageBoxesRef.current = [];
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

        if (liveTextsRef.current?.length > 0) {
          lastTextBoxesRef.current = drawTextOverlaysOnCanvas(
            ctx,
            liveTextsRef.current,
            canvas.width,
            canvas.height
          );
        } else {
          lastTextBoxesRef.current = [];
        }
      }
      rafId = requestAnimationFrame(paint);
    };
    rafId = requestAnimationFrame(paint);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [phase, aspectRatio]);

  // Live elapsed clock + music position + smart auto-stop target duration
  const effectiveMaxStopSec = Math.min(maxDurationSec, Math.max(5, Number(targetDurationSec) || maxDurationSec));
  useEffect(() => {
    if (phase !== 'recording') return undefined;
    const tick = setInterval(() => {
      const currentRun = Math.max(0, (Date.now() - recordWallStartRef.current) / 1000);
      const total = recordAccumSecRef.current + currentRun;
      setElapsedSec(total);
      if (sound) {
        setMusicTime(liveMix.current?.position?.() ?? music.current?.currentTime ?? 0);
      }
      if (total >= effectiveMaxStopSec) {
        stop();
      }
    }, 150);
    return () => clearInterval(tick);
  }, [phase, sound, effectiveMaxStopSec, stop]);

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
        const initTrack = s.getVideoTracks()[0];
        if (initTrack) {
          const caps =
            typeof initTrack.getCapabilities === 'function'
              ? initTrack.getCapabilities()
              : null;
          const z = caps?.zoom;
          if (z && Number.isFinite(z.min) && Number.isFinite(z.max) && z.max > z.min) {
            const nextCaps = {
              supported: true,
              min: z.min,
              max: z.max,
              step: Number.isFinite(z.step) && z.step > 0 ? z.step : 0.1,
            };
            hwZoomCapsRef.current = nextCaps;
            setHwZoomCaps(nextCaps);
            const initialZoom = Number(Math.max(0.5, z.min).toFixed(2));
            initTrack.applyConstraints?.({ advanced: [{ zoom: z.min }] }).catch(() => {});
            cameraZoomRef.current = initialZoom;
            digitalZoomRef.current = 1;
            setCameraZoom(initialZoom);
          } else {
            const fallbackCaps = { supported: false, min: 1, max: 3, step: 0.1 };
            hwZoomCapsRef.current = fallbackCaps;
            setHwZoomCaps(fallbackCaps);
            cameraZoomRef.current = 1;
            digitalZoomRef.current = 1;
            setCameraZoom(1);
          }

          if (typeof initTrack.applyConstraints === 'function') {
            const curAspect = aspectRatioRef.current;
            const landscapeNow =
              typeof window !== 'undefined' && window.innerWidth > window.innerHeight;
            if (landscapeNow) {
              initTrack
                .applyConstraints({
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  aspectRatio: { ideal: 16 / 9 },
                })
                .catch(() => {});
            } else if (curAspect === '1:1') {
              initTrack
                .applyConstraints({
                  width: { ideal: 960 },
                  height: { ideal: 960 },
                })
                .catch(() => {});
            }
          }
        }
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
        if (activeOverlayVideoUrl && sourceVideoRef.current) {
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
    [facing, mic, lockAspectRatio, release, stop, t, activeOverlayVideoUrl]
  );

  useEffect(() => {
    if (autoOpenCamera && supported && phase === 'idle') {
      void openCamera('user', mic);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Respond dynamically when the user rotates the phone or switches 16:9 / 9:16 / 1:1
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOrientation = () => {
      const landscape = window.innerWidth > window.innerHeight;
      setIsLandscapeViewport(landscape);
      if (
        !lockAspectRatio &&
        landscape &&
        !['recording', 'paused', 'countdown'].includes(phase)
      ) {
        setAspectRatio((prev) => (prev === '9:16' ? '16:9' : prev));
      }
      const track = stream.current?.getVideoTracks?.()[0];
      if (track && typeof track.applyConstraints === 'function') {
        if (landscape) {
          track
            .applyConstraints({
              width: { ideal: 1280 },
              height: { ideal: 720 },
              aspectRatio: { ideal: 16 / 9 },
            })
            .catch(() => {});
        } else {
          track
            .applyConstraints({
              width: { ideal: 1280 },
              height: { ideal: 960 },
            })
            .catch(() => {});
        }
      }
    };
    handleOrientation();
    window.addEventListener('resize', handleOrientation);
    window.addEventListener('orientationchange', handleOrientation);
    window.screen?.orientation?.addEventListener?.('change', handleOrientation);
    return () => {
      window.removeEventListener('resize', handleOrientation);
      window.removeEventListener('orientationchange', handleOrientation);
      window.screen?.orientation?.removeEventListener?.('change', handleOrientation);
    };
  }, [lockAspectRatio, phase, aspectRatio]);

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

      const hasSourceVideo = Boolean(activeOverlayVideoUrl && sourceVideoRef.current);
      const isSourceMuted = Boolean(activeOverlayComp?.sourceMuted);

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
            if (activeOverlayVideoUrl && sourceVideoRef.current) {
              if (!sourcePausedByUserRef.current && !sourceScrubbedByUserRef.current) {
                sourceVideoRef.current.currentTime = 0;
              }
              sourceVideoRef.current.muted = liveMix.current?.hasCapturedSourceAudio
                ? false
                : Boolean(activeOverlayComp?.sourceMuted);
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
        if (activeOverlayVideoUrl && sourceVideoRef.current) {
          if (!sourcePausedByUserRef.current && !sourceScrubbedByUserRef.current) {
            sourceVideoRef.current.currentTime = 0;
          }
          sourceVideoRef.current.muted = Boolean(activeOverlayComp?.sourceMuted);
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
    if (!countdownSec || countdownSec <= 0) {
      void beginRecordingNow();
      return;
    }
    setCountdownRemaining(countdownSec);
    setPhase('countdown');
    let left = countdownSec;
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
      if (activeOverlayVideoUrl && sourceVideoRef.current && !sourcePausedByUserRef.current) {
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
              recordedAspectRatio: aspectRatio,
              embeddedAudio: true,
              bakedVisuals: true,
              mix: { original: 1, added: 0, offset: 0, sound: false },
              pendingJob: null,
            }
          : {
              ...buildEditorState(),
              recordedAspectRatio: aspectRatio,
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

  const startLiveCornerScale = (e, targetKind, id, baseVal) => {
    e.stopPropagation();
    e.preventDefault();
    canvasDragRef.current = {
      kind: targetKind,
      id,
      startX: e.clientX,
      startY: e.clientY,
      baseVal,
      moved: true,
    };
    renderCanvasRef.current?.setPointerCapture?.(e.pointerId);
  };

  // Interactive pointer drag, 2-finger pinch-to-scale, or quick-tap Play/Pause on canvas for Text, Image, Reply Sticker, or Imported Video PiP/Split box
  const handleCanvasPointerDown = (e) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (dist >= 12) {
        const selText = liveTextOverlays.find((o) => o.id === selectedTextId && o.visible !== false) || liveTextOverlays[liveTextOverlays.length - 1];
        const selImg = imageLayers.find((l) => l.id === selectedImageId && l.visible !== false) || imageLayers[imageLayers.length - 1];
        const hasVid = (customVideoOverlay?.url && customVideoOverlay.visible !== false) || Boolean(sourceVideoPost);
        if (selText) {
          pinchRef.current = { kind: 'text', id: selText.id, startDist: dist, baseVal: selText.size || 0.065 };
        } else if (selImg) {
          pinchRef.current = { kind: 'image', id: selImg.id, startDist: dist, baseVal: selImg.scale ?? 0.36 };
        } else if (hasVid) {
          const box = resolveCompositionBox(activeOverlayComp, aspectRatio);
          pinchRef.current = { kind: 'video', startDist: dist, baseVal: Number(activeOverlayComp?.scale) || box.rw || 0.34 };
        } else {
          pinchRef.current = { kind: 'camera_zoom', startDist: dist, baseVal: cameraZoomRef.current };
        }
        canvasDragRef.current = null;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        return;
      }
    }

    const canvas = renderCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    // 1. Hit-test live Text Overlays (topmost z-order)
    const hitText = hitTestLayerBoxes(lastTextBoxesRef.current, nx, ny, 0.03);
    if (hitText) {
      setSelectedTextId(hitText.id);
      canvasDragRef.current = {
        kind: 'text',
        id: hitText.id,
        startX: e.clientX,
        startY: e.clientY,
        startAt: Date.now(),
        moved: false,
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }

    // 2. Hit-test Creator Reply Comment Sticker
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

    // 3. Hit-test live Image Overlays
    const hitImg = hitTestLayerBoxes(lastImageBoxesRef.current, nx, ny, 0.03);
    if (hitImg) {
      setSelectedImageId(hitImg.id);
      canvasDragRef.current = {
        kind: 'image',
        id: hitImg.id,
        startX: e.clientX,
        startY: e.clientY,
        startAt: Date.now(),
        moved: false,
      };
      e.currentTarget.setPointerCapture?.(e.pointerId);
      return;
    }

    // 4. Hit-test Imported Video Overlay (Device Video or Video Comment Source Post)
    const hasVisibleVid =
      (customVideoOverlay?.url && customVideoOverlay.visible !== false) || Boolean(sourceVideoPost);
    if (hasVisibleVid) {
      const compBox = resolveCompositionBox(activeOverlayComp, aspectRatio);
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
        setLiveTextOverlays((prev) => prev.map((o) => (o.id === p.id ? { ...o, size: nextSize } : o)));
      } else if (p.kind === 'image') {
        const nextScale = Number(Math.max(0.12, Math.min(0.9, p.baseVal * factor)).toFixed(2));
        setImageLayers((prev) => prev.map((l) => (l.id === p.id ? { ...l, scale: nextScale } : l)));
      } else if (p.kind === 'video') {
        const nextScale = Number(Math.max(0.16, Math.min(0.85, p.baseVal * factor)).toFixed(2));
        if (customVideoOverlay) {
          setCustomVideoOverlay((prev) => (prev ? { ...prev, scale: nextScale } : prev));
        }
        updateComposition({ ...effectiveComposition, scale: nextScale });
      } else if (p.kind === 'camera_zoom') {
        applyCameraZoom(p.baseVal * (dist / Math.max(12, p.startDist)));
      }
      return;
    }

    const drag = canvasDragRef.current;
    if (!drag) return;

    if (drag.kind === 'scale_text' || drag.kind === 'scale_image' || drag.kind === 'scale_video') {
      const rectW = Math.max(220, renderCanvasRef.current?.clientWidth || 340);
      const delta = ((e.clientX - drag.startX) + (e.clientY - drag.startY)) / rectW;
      if (drag.kind === 'scale_text') {
        const nextSize = Number(Math.max(0.03, Math.min(0.16, drag.baseVal * (1 + delta * 1.45))).toFixed(3));
        setLiveTextOverlays((prev) => prev.map((o) => (o.id === drag.id ? { ...o, size: nextSize } : o)));
      } else if (drag.kind === 'scale_image') {
        const nextScale = Number(Math.max(0.12, Math.min(0.9, drag.baseVal + delta * 0.95)).toFixed(2));
        setImageLayers((prev) => prev.map((l) => (l.id === drag.id ? { ...l, scale: nextScale } : l)));
      } else if (drag.kind === 'scale_video') {
        const nextScale = Number(Math.max(0.16, Math.min(0.85, drag.baseVal + delta * 0.95)).toFixed(2));
        if (customVideoOverlay) {
          setCustomVideoOverlay((prev) => (prev ? { ...prev, scale: nextScale } : prev));
        }
        updateComposition({ ...effectiveComposition, scale: nextScale });
      }
      return;
    }

    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 8 && !drag.moved) {
      return;
    }
    drag.moved = true;
    if (drag.kind === 'split_source') return;

    const canvas = renderCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.06, Math.min(0.88, (e.clientY - rect.top) / rect.height));

    if (drag.kind === 'text') {
      setLiveTextOverlays((prev) =>
        prev.map((o) => (o.id === drag.id ? { ...o, x: nx, y: ny } : o))
      );
    } else if (drag.kind === 'image') {
      setImageLayers((prev) =>
        prev.map((l) => (l.id === drag.id ? { ...l, x: nx, y: ny } : l))
      );
    } else if (drag.kind === 'reply') {
      updateReplyPos({ ...effectiveReplyPos, x: nx, y: ny });
    } else if (drag.kind === 'pip') {
      if (customVideoOverlay) {
        setCustomVideoOverlay((prev) => (prev ? { ...prev, customX: nx, customY: ny } : prev));
      }
      updateComposition({ ...effectiveComposition, customX: nx, customY: ny });
    }
  };

  const handleCanvasPointerUp = (e) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    const drag = canvasDragRef.current;
    if (!drag) return;
    canvasDragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    renderCanvasRef.current?.releasePointerCapture?.(e.pointerId);
    if ((drag.kind === 'pip' || drag.kind === 'split_source') && !drag.moved && Date.now() - drag.startAt < 400) {
      toggleSourceVideoPlayback();
    }
  };

  const busy = ['opening', 'finishing', 'saving'].includes(phase);
  const maxMinutesLabel = Math.max(1, Math.round(maxDurationSec / 60));
  const arActive = proArEnabled
    ? hasActiveProArState(proArState) || selectedSnapLensId !== 'none'
    : hasActiveArEffects(arEffects);
  const layersCount =
    imageLayers.length + (customVideoOverlay?.url ? 1 : 0) + liveTextOverlays.length;
  const hasDirtyCameraProject = Boolean(
    take ||
      sound ||
      imageLayers.length > 0 ||
      customVideoOverlay?.url ||
      liveTextOverlays.length > 0 ||
      liveFilter !== 'none' ||
      bgPreset !== 'none' ||
      arActive ||
      teleprompterText.trim()
  );

  const handleResetCameraProject = useCallback(() => {
    if (['recording', 'countdown', 'finishing', 'saving'].includes(phase)) return;
    music.current?.pause();
    if (music.current) music.current.currentTime = 0;
    imageLayersRef.current?.forEach((l) => {
      if (l?.url?.startsWith('blob:')) URL.revokeObjectURL(l.url);
    });
    if (customVideoRef.current?.url?.startsWith('blob:')) {
      URL.revokeObjectURL(customVideoRef.current.url);
    }
    const wasTake = phase === 'take';
    setTake(null);
    setSound(null);
    setSelectedLicensed(null);
    setOffset(0);
    setLevel(0.7);
    setImageLayers([]);
    setSelectedImageId(null);
    setCustomVideoOverlay(null);
    setLiveTextOverlays([]);
    setSelectedTextId(null);
    setLiveFilter('none');
    setBgPreset('none');
    setCustomBgUrl('');
    setArEffects(DEFAULT_AR_EFFECTS);
    setProArState(createDefaultProArState());
    setSelectedSnapLensId('none');
    arHistoryRef.current = [];
    lastArHistoryKindRef.current = '';
    setArUndoDepth(0);
    setTeleprompterText('');
    setTeleprompterOpen(false);
    setActiveTool('none');
    setError('');
    onChange?.(null);
    if (wasTake) {
      void openCamera(facing, mic);
    }
  }, [phase, onChange, openCamera, facing, mic]);

  const cycleTargetDuration = () => {
    const steps = [15, 30, 60, maxDurationSec].filter(
      (val, idx, arr) => val <= maxDurationSec && arr.indexOf(val) === idx
    );
    if (steps.length <= 1) return;
    const curIdx = steps.indexOf(targetDurationSec);
    const nextVal = steps[(curIdx + 1) % steps.length];
    setTargetDurationSec(nextVal);
  };

  const cycleCountdown = () => {
    setCountdownSec((cur) => (cur === 0 ? 3 : cur === 3 ? 10 : 0));
  };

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
                      : isLandscapeViewport
                      ? 'h-[100dvh] w-auto max-w-[100vw] aspect-video object-cover rounded-xl'
                      : 'w-full max-w-[98vw] max-h-[82dvh] aspect-video object-cover rounded-2xl'
                  )}
                />
              )}

              {/* Warm Selfie Studio Ring-Light Glow (HUD only — illuminates presenter face, invisible in video!) */}
              {cameraVisible && lightEnabled && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-15 rounded-[inherit] border-[18px] border-amber-50/95 shadow-[inset_0_0_65px_24px_rgba(255,251,235,0.85)]"
                />
              )}

              {/* Subtle Snap AR Attribution Badge (kept clear of bottom tool drawer) */}
              {cameraVisible && activeArEngine === 'snap' && selectedSnapLensId !== 'none' && (
                <div className="pointer-events-none absolute start-3 top-16 z-20 inline-flex items-center gap-1 rounded-full border border-yellow-400/45 bg-black/55 px-2.5 py-0.5 text-[10px] font-bold text-yellow-200 backdrop-blur-md">
                  <span aria-hidden="true">👻</span>
                  <span>Powered by Snap AR</span>
                </div>
              )}

              {/* Smart Floating Teleprompter Near Top Camera Lens (HUD only — invisible in recorded video!) */}
              {cameraVisible && teleprompterOpen && teleprompterText.trim() && (
                <div className="pointer-events-auto absolute inset-x-4 top-16 z-25 mx-auto max-w-sm rounded-2xl border border-amber-300/35 bg-slate-950/72 p-2.5 text-white shadow-2xl backdrop-blur-md">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[10px] font-bold text-amber-300">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3 w-3" />
                      {t('studio_ai.teleprompter.hud_badge', {
                        defaultValue: 'الملقن الذكي (مخفي عن المشاهد)',
                      })}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setTeleprompterScrolling((v) => !v)}
                        className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-extrabold text-white hover:bg-white/25 cursor-pointer"
                      >
                        {teleprompterScrolling ? '⏸' : '▶'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (teleprompterScrollRef.current) {
                            teleprompterScrollRef.current.scrollTop = 0;
                          }
                        }}
                        className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] text-white hover:bg-white/25 cursor-pointer"
                      >
                        ↺
                      </button>
                      <button
                        type="button"
                        onClick={() => setTeleprompterOpen(false)}
                        className="rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] text-white/80 hover:bg-white/25 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div
                    ref={teleprompterScrollRef}
                    dir="auto"
                    className="max-h-28 overflow-y-auto px-1 py-1 text-center text-sm font-bold leading-relaxed text-white/95"
                  >
                    <div className="py-2 whitespace-pre-wrap">{teleprompterText}</div>
                    <div className="h-12" />
                  </div>
                </div>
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
                      : isLandscapeViewport
                      ? 'h-[100dvh] w-auto max-w-[100vw] aspect-video object-cover rounded-xl'
                      : 'w-full max-w-[98vw] max-h-[82dvh] aspect-video object-cover rounded-2xl'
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
                      {formatDuration(elapsedSec)} / {formatDuration(effectiveMaxStopSec)}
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
                <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
                  {hasDirtyCameraProject && !['recording', 'countdown', 'finishing', 'saving'].includes(phase) && (
                    <button
                      type="button"
                      onClick={handleResetCameraProject}
                      title={t('studio_ai.uploader.clear_pending_draft', {
                        defaultValue: 'مسح المشروع والبدء من جديد',
                      })}
                      className="inline-flex h-9 items-center gap-1 rounded-full border border-rose-400/50 bg-rose-600/85 px-2.5 text-[11px] font-bold text-white shadow backdrop-blur-md transition hover:bg-rose-500 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                      <span className="hidden xs:inline sm:inline">
                        {t('studio_ai.uploader.new_project_btn', { defaultValue: 'مشروع جديد' })}
                      </span>
                    </button>
                  )}

                  {cameraVisible && (
                    <button
                      type="button"
                      onClick={() => void toggleStudioLight()}
                      aria-pressed={lightEnabled}
                      title={t('studio_ai.recorder.light_btn', { defaultValue: 'إضاءة سيلفي / فلاش' })}
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-full border border-white/15 backdrop-blur-md transition cursor-pointer',
                        lightEnabled
                          ? 'bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/40'
                          : 'bg-black/65 text-white/85 hover:bg-black/85'
                      )}
                    >
                      <Lightbulb className="h-4 w-4" />
                    </button>
                  )}

                  {cameraVisible && facing === 'user' && (
                    <button
                      type="button"
                      onClick={() => setMirrorFront((m) => !m)}
                      aria-pressed={mirrorFront}
                      title={t('studio_ai.recorder.mirror_btn', { defaultValue: 'عكس مرآة الكاميرا الأمامية' })}
                      className={cn(
                        'flex h-9 w-9 items-center justify-center rounded-full border border-white/15 backdrop-blur-md transition cursor-pointer',
                        !mirrorFront
                          ? 'bg-cyan-500 text-white'
                          : 'bg-black/65 text-white/85 hover:bg-black/85'
                      )}
                    >
                      <FlipHorizontal className="h-4 w-4" />
                    </button>
                  )}

                  {phase === 'ready' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void toggleMicWhileReady()}
                        aria-pressed={mic}
                        aria-label={t('studio_ai.recorder.toggle_mic_aria')}
                        className={cn(
                          'flex h-9 w-9 items-center justify-center rounded-full border border-white/15 backdrop-blur-md transition cursor-pointer',
                          mic ? 'bg-emerald-500/85 text-white' : 'bg-black/65 text-white/75'
                        )}
                      >
                        {mic ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void openCamera(facing === 'user' ? 'environment' : 'user', mic)}
                        aria-label={t('studio_ai.recorder.switch_camera_btn')}
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white backdrop-blur-md hover:bg-black/85 cursor-pointer"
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
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-md hover:bg-white/20 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Right Floating Pro Studio Tool Rail (During Live Viewfinder & Recording!) */}
              {cameraVisible && (
                <div className="absolute end-2.5 top-16 z-20 flex max-h-[70dvh] flex-col items-end gap-1.5 overflow-y-auto py-1">
                  {!['recording', 'paused', 'countdown'].includes(phase) && (
                    <button
                      type="button"
                      onClick={() => setLicensedOpen(true)}
                      className={cn(
                        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                        sound
                          ? 'border-rose-400 bg-rose-600/90 text-white'
                          : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                      )}
                    >
                      <Music className="h-4 w-4" aria-hidden="true" />
                      <span>{t('studio_ai.uploader.tab_music', 'موسيقى')}</span>
                    </button>
                  )}

                  {/* LIVE OVERLAYS (Photos + Imported Video + Text Banners — works BEFORE & DURING recording!) */}
                  <button
                    type="button"
                    onClick={() => setActiveTool((v) => (v === 'layers' ? 'none' : 'layers'))}
                    aria-pressed={activeTool === 'layers'}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                      activeTool === 'layers' || layersCount > 0
                        ? 'border-amber-400 bg-gradient-to-br from-amber-500 to-rose-600 text-white'
                        : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                    )}
                  >
                    <Layers className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {t('studio_ai.layers.rail_btn', { defaultValue: 'طبقات' })}
                      {layersCount > 0 ? ` (${layersCount})` : ''}
                    </span>
                  </button>

                  {/* Smart Teleprompter (Script Reader near Camera Lens) */}
                  <button
                    type="button"
                    onClick={() =>
                      setActiveTool((v) => (v === 'teleprompter' ? 'none' : 'teleprompter'))
                    }
                    aria-pressed={activeTool === 'teleprompter'}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                      activeTool === 'teleprompter' || (teleprompterOpen && teleprompterText.trim())
                        ? 'border-emerald-400 bg-emerald-600/90 text-white'
                        : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                    )}
                  >
                    <FileText className="h-4 w-4" aria-hidden="true" />
                    <span>{t('studio_ai.teleprompter.rail_btn', { defaultValue: 'ملقن' })}</span>
                  </button>

                  {/* Makeup, AR Accessories & Presenter Styles (hidden until Pro AR SDK key is active) */}
                  {isProArStudioEnabled() && (
                    <button
                      type="button"
                      onClick={() => setActiveTool((v) => (v === 'ar' ? 'none' : 'ar'))}
                      aria-pressed={activeTool === 'ar'}
                      className={cn(
                        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                        activeTool === 'ar' || arActive
                          ? 'border-fuchsia-400 bg-gradient-to-br from-fuchsia-600 to-indigo-600 text-white'
                          : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                      )}
                    >
                      <Crown className="h-4 w-4" aria-hidden="true" />
                      <span>{t('studio_ai.ar.rail_btn', { defaultValue: 'Effects' })}</span>
                    </button>
                  )}

                  {/* Color Filters */}
                  <button
                    type="button"
                    onClick={() => setActiveTool((v) => (v === 'filters' ? 'none' : 'filters'))}
                    aria-pressed={activeTool === 'filters'}
                    className={cn(
                      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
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
                      'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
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
                        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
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
                      onClick={cycleCountdown}
                      aria-pressed={countdownSec > 0}
                      className={cn(
                        'flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-bold shadow-lg backdrop-blur-md transition cursor-pointer',
                        countdownSec > 0
                          ? 'border-amber-300 bg-amber-500 text-white'
                          : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                      )}
                    >
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{countdownSec > 0 ? `${countdownSec}s` : '0s'}</span>
                    </button>
                  )}

                  {!['recording', 'paused', 'countdown'].includes(phase) && maxDurationSec >= 30 && (
                    <button
                      type="button"
                      onClick={cycleTargetDuration}
                      title={t('studio_ai.recorder.target_duration_hint', {
                        defaultValue: 'مدة الإيقاف التلقائي للمقطع',
                      })}
                      className={cn(
                        'flex flex-col items-center justify-center rounded-2xl border px-2 py-1.5 min-w-[56px] text-[10px] font-extrabold shadow-lg backdrop-blur-md transition cursor-pointer',
                        targetDurationSec < maxDurationSec
                          ? 'border-cyan-400 bg-cyan-600/90 text-white'
                          : 'border-white/15 bg-black/60 text-white hover:bg-black/80'
                      )}
                    >
                      <span>
                        {targetDurationSec < 120
                          ? `${targetDurationSec}s`
                          : `${Math.round(targetDurationSec / 60)}m`}
                      </span>
                    </button>
                  )}

                  {!lockAspectRatio && !['recording', 'paused', 'countdown'].includes(phase) && (
                    <button
                      type="button"
                      onClick={() => setAspectRatio((r) => (r === '9:16' ? '16:9' : '9:16'))}
                      className="flex flex-col items-center justify-center rounded-2xl border border-white/15 bg-black/60 px-2 py-1.5 min-w-[56px] text-[11px] font-extrabold text-white shadow-lg backdrop-blur-md hover:bg-black/80 cursor-pointer"
                    >
                      {aspectRatio}
                    </button>
                  )}
                </div>
              )}

              {/* On-Screen Interactive Corner Scale Handles for Live Layers */}
              {cameraVisible && (() => {
                const selText =
                  liveTextOverlays.find((o) => o.id === selectedTextId && o.visible !== false) ||
                  (liveTextOverlays.filter((o) => o.visible !== false).length === 1
                    ? liveTextOverlays.find((o) => o.visible !== false)
                    : null);
                const selImg =
                  imageLayers.find((l) => l.id === selectedImageId && l.visible !== false) ||
                  (imageLayers.filter((l) => l.visible !== false).length === 1
                    ? imageLayers.find((l) => l.visible !== false)
                    : null);
                const hasVid =
                  (customVideoOverlay?.url && customVideoOverlay.visible !== false) || Boolean(sourceVideoPost);
                const pipBox = hasVid ? resolveCompositionBox(activeOverlayComp, aspectRatio) : null;

                return (
                  <>
                    {selText && (
                      <button
                        type="button"
                        tabIndex={-1}
                        title={t('studio_ai.layers.drag_to_scale', { defaultValue: 'اسحب لتكبير أو تصغير النص' })}
                        onPointerDown={(e) =>
                          startLiveCornerScale(e, 'scale_text', selText.id, selText.size || 0.065)
                        }
                        onPointerMove={handleCanvasPointerMove}
                        onPointerUp={handleCanvasPointerUp}
                        style={{
                          left: `${Math.min(92, (selText.x ?? 0.5) * 100 + 18)}%`,
                          top: `${Math.min(86, (selText.y ?? 0.48) * 100 + 4)}%`,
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
                          startLiveCornerScale(e, 'scale_image', selImg.id, selImg.scale ?? 0.36)
                        }
                        onPointerMove={handleCanvasPointerMove}
                        onPointerUp={handleCanvasPointerUp}
                        style={{
                          left: `${Math.min(94, ((selImg.x ?? 0.5) + (selImg.scale ?? 0.36) * 0.45) * 100)}%`,
                          top: `${Math.min(86, ((selImg.y ?? 0.36) + (selImg.scale ?? 0.36) * 0.35) * 100)}%`,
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
                          startLiveCornerScale(
                            e,
                            'scale_video',
                            'pip',
                            Number(activeOverlayComp?.scale) || pipBox.rw || 0.34
                          )
                        }
                        onPointerMove={handleCanvasPointerMove}
                        onPointerUp={handleCanvasPointerUp}
                        style={{
                          left: `${Math.min(95, (pipBox.rx + pipBox.rw) * 100)}%`,
                          top: `${Math.min(88, (pipBox.ry + pipBox.rh) * 100)}%`,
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

              {/* Floating Tool Sheet — ultra-compact & translucent for AR/Filters/BG so user's face stays fully visible! */}
              {cameraVisible && activeTool !== 'none' && (() => {
                const isCompactVisualTool = ['ar', 'filters', 'bg'].includes(activeTool);
                return (
                <div
                  style={
                    isKeyboardOpen
                      ? {
                          bottom: `${keyboardHeight + 10}px`,
                          maxHeight: `${Math.max(175, viewportHeight - 68)}px`,
                        }
                      : undefined
                  }
                  className={cn(
                    'absolute z-30 overflow-y-auto rounded-2xl text-white transition-[bottom,max-height] duration-150',
                    isCompactVisualTool
                      ? 'inset-x-2 bottom-[70px] max-h-[30dvh] border border-white/15 bg-slate-950/68 p-2 shadow-xl backdrop-blur-md'
                      : 'inset-x-3 bottom-24 max-h-[48dvh] border border-white/20 bg-slate-950/94 p-3 shadow-2xl backdrop-blur-xl'
                  )}
                >
                  {activeTool !== 'ar' && (
                  <div className={cn('flex items-center justify-between', isCompactVisualTool ? 'mb-1' : 'mb-2')}>
                    <span className={cn('font-extrabold text-white/95', isCompactVisualTool ? 'text-[11px]' : 'text-xs')}>
                      {activeTool === 'layers'
                        ? t('studio_ai.layers.drawer_title', {
                            defaultValue: 'طبقات البث المباشر (صور · فيديو مستورد · نصوص)',
                          })
                        : activeTool === 'teleprompter'
                          ? t('studio_ai.teleprompter.title', {
                              defaultValue: 'الملقن الذكي (يظهر لك فقط ولا يظهر في الفيديو)',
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
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  )}

                  {activeTool === 'layers' && (
                    <StudioOverlaysPanel
                      dark
                      liveMode
                      allowVideoLayer={!['recording', 'paused'].includes(phase) || Boolean(activeOverlayVideoUrl)}
                      imageLayers={imageLayers}
                      onImageLayersChange={setImageLayers}
                      selectedImageId={selectedImageId}
                      onSelectImage={setSelectedImageId}
                      videoOverlay={customVideoOverlay}
                      onVideoOverlayChange={setCustomVideoOverlay}
                      sourceVideoPost={sourceVideoPost}
                      compositionConfig={effectiveComposition}
                      onCompositionChange={updateComposition}
                      videoPlaying={sourcePlaying}
                      videoCurrentTime={sourceTime}
                      videoDuration={sourceDuration}
                      onToggleVideoPlay={toggleSourceVideoPlayback}
                      onRestartVideo={restartSourceVideo}
                      onSeekVideo={seekSourceVideo}
                      textOverlays={liveTextOverlays}
                      onTextOverlaysChange={setLiveTextOverlays}
                      selectedTextId={selectedTextId}
                      onSelectText={setSelectedTextId}
                    />
                  )}

                  {activeTool === 'teleprompter' && (
                    <div className="space-y-2.5 text-xs">
                      <textarea
                        rows={3}
                        dir="auto"
                        value={teleprompterText}
                        onChange={(e) => {
                          setTeleprompterText(e.target.value);
                          if (e.target.value.trim()) setTeleprompterOpen(true);
                        }}
                        placeholder={t('studio_ai.teleprompter.placeholder', {
                          defaultValue:
                            'اكتب سكريبت أو نقاط الفيديو هنا لتقرأها براحة أثناء النظر للكاميرا دون أن تظهر للمشاهدين...',
                        })}
                        className="w-full resize-none rounded-xl border border-white/20 bg-white/10 p-2.5 text-xs text-white placeholder:text-white/50 outline-none focus:border-emerald-400"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <span className="text-[11px] text-white/75">
                            {t('studio_ai.teleprompter.speed_label', { defaultValue: 'سرعة التمرير:' })}
                          </span>
                          {[0.75, 1, 1.5, 2].map((sp) => (
                            <button
                              key={sp}
                              type="button"
                              onClick={() => setTeleprompterSpeed(sp)}
                              className={cn(
                                'rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer',
                                teleprompterSpeed === sp
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-white/10 text-white/75'
                              )}
                            >
                              {sp}x
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={!teleprompterText.trim()}
                          onClick={() => {
                            setTeleprompterOpen(true);
                            setActiveTool('none');
                          }}
                          className="rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-white shadow disabled:opacity-40 cursor-pointer"
                        >
                          {t('studio_ai.teleprompter.show_on_screen', {
                            defaultValue: 'تثبيت أعلى الكاميرا',
                          })}
                        </button>
                      </div>
                    </div>
                  )}

                  {activeTool === 'ar' && isProArStudioEnabled() && (
                    <ProArStudioPanel
                      dark
                      value={proArState}
                      onChange={updateProArStateWithHistory}
                      activeEngine={activeArEngine}
                      onEngineChange={(next) => {
                        setActiveArEngine(next);
                        if (next === 'deepar') setSelectedSnapLensId('none');
                      }}
                      deeparAvailable={deeparAvailable}
                      snapAvailable={snapAvailable}
                      snapLenses={snapLenses}
                      selectedSnapLensId={selectedSnapLensId}
                      onSelectSnapLens={selectSnapLensWithHistory}
                      applyingSnapLensId={applyingSnapLensId}
                      canUndo={arUndoDepth > 0}
                      onUndo={handleUndoProAr}
                      onClose={() => setActiveTool('none')}
                      accessoryCatalog={arAccessoryCatalog}
                      applyingAccessoryId={applyingAccessoryId}
                      engineStatus={activeArEngine === 'snap' ? snapStatus : proArStatus}
                      engineError={activeArEngine === 'snap' ? snapError : proArError}
                      onRetryEngine={() =>
                        activeArEngine === 'snap'
                          ? setSnapRetryTick((n) => n + 1)
                          : setProArRetryTick((n) => n + 1)
                      }
                    />
                  )}

                  {activeTool === 'filters' && (
                    <FilterPicker
                      dark
                      compact
                      value={liveFilter}
                      onChange={(val) =>
                        setLiveFilter(FILTER_PRESETS.some((p) => p.id === val) ? val : 'none')
                      }
                    />
                  )}

                  {activeTool === 'bg' && (
                    <div className="rounded-xl bg-white/95 p-1.5 text-gray-900">
                      <VirtualBackgroundPicker
                        compact
                        useDeepArBackground={proArEnabled}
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
                );
              })()}

              {/* Countdown Overlay */}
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

              {/* Floating Imported Video Independent Transport Bar (Play/Pause/Scrub/Mute before & DURING recording!) */}
              {cameraVisible && activeOverlayVideoUrl && activeTool === 'none' && (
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
                    aria-pressed={!activeOverlayComp?.sourceMuted}
                    aria-label={
                      activeOverlayComp?.sourceMuted
                        ? t('studio_ai.composition.unmute_source', { defaultValue: 'تشغيل صوت المقطع' })
                        : t('studio_ai.composition.mute_source', { defaultValue: 'كتم صوت المقطع' })
                    }
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition touch-manipulation active:scale-95 cursor-pointer',
                      activeOverlayComp?.sourceMuted
                        ? 'border-rose-400/40 bg-rose-500/25 text-rose-200'
                        : 'border-white/15 bg-white/10 text-white'
                    )}
                  >
                    {activeOverlayComp?.sourceMuted ? (
                      <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              )}

              {/* Camera Zoom In / Zoom Out Controls Bar */}
              {cameraVisible && activeTool === 'none' && (() => {
                const minZoom = hwZoomCaps.supported
                  ? Number(Math.max(0.5, hwZoomCaps.min).toFixed(2))
                  : 1;
                const maxZoom = hwZoomCaps.supported ? Math.min(5, Math.max(3, hwZoomCaps.max)) : 3;
                const zoomPresets = minZoom < 0.95 ? [Number(minZoom.toFixed(1)), 1, 2, 3] : [1, 1.5, 2, 3];
                return (
                <div
                  data-testid="camera-zoom-controls"
                  className="pointer-events-auto absolute inset-x-3 bottom-24 z-20 mx-auto flex max-w-sm flex-col items-center gap-1.5"
                >
                  {aspectRatio === '16:9' && !isLandscapeViewport && phase === 'ready' && (
                    <span className="rounded-full bg-black/70 px-3 py-0.5 text-[10px] font-semibold text-amber-200 backdrop-blur-md">
                      {isRtl
                        ? 'لأوسع زاوية سينمائية عريضة دوّر الهاتف بالعرض'
                        : 'Rotate phone sideways for the widest cinema angle'}
                    </span>
                  )}

                  <div className="flex w-full items-center gap-1.5 rounded-full border border-white/15 bg-black/70 px-2.5 py-1.5 text-white shadow-xl backdrop-blur-md">
                    <div className="flex items-center gap-1 shrink-0">
                      {zoomPresets.map((preset) => {
                        const active = Math.abs(cameraZoom - preset) < 0.08;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => applyCameraZoom(preset)}
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-extrabold transition cursor-pointer',
                              active
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-white/10 text-white/85 hover:bg-white/25'
                            )}
                          >
                            {preset}×
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      data-testid="camera-zoom-out-btn"
                      aria-label={isRtl ? 'تصغير الكاميرا' : 'Zoom Out'}
                      onClick={() => applyCameraZoom(cameraZoom - 0.2)}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/25 cursor-pointer"
                    >
                      <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <input
                      type="range"
                      data-testid="camera-zoom-slider"
                      min={minZoom}
                      max={maxZoom}
                      step={0.05}
                      value={cameraZoom}
                      onChange={(e) => applyCameraZoom(Number(e.target.value))}
                      aria-label={isRtl ? 'مستوى تقريب الكاميرا' : 'Camera zoom level'}
                      className="h-1 min-w-0 flex-1 accent-amber-400 cursor-pointer"
                    />

                    <button
                      type="button"
                      data-testid="camera-zoom-in-btn"
                      aria-label={isRtl ? 'تقريب الكاميرا' : 'Zoom In'}
                      onClick={() => applyCameraZoom(cameraZoom + 0.2)}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/25 cursor-pointer"
                    >
                      <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    <span className="shrink-0 text-[10px] font-bold tabular-nums text-amber-300 min-w-[28px] text-center">
                      {cameraZoom.toFixed(1)}×
                    </span>
                  </div>
                </div>
                );
              })()}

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
        <div className="flex shrink-0 items-center gap-1.5">
          {hasDirtyCameraProject && !['recording', 'countdown', 'finishing', 'saving'].includes(phase) && (
            <button
              type="button"
              onClick={handleResetCameraProject}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t('studio_ai.uploader.new_project_btn', { defaultValue: 'مشروع جديد' })}
              </span>
            </button>
          )}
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
              onClick={() => setActiveTool((v) => (v === 'layers' ? 'none' : 'layers'))}
              aria-pressed={activeTool === 'layers'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer',
                activeTool === 'layers' || layersCount > 0
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t('studio_ai.layers.pre_camera_btn', { defaultValue: 'صور / فيديو / نص (Overlay)' })}
                {layersCount > 0 ? ` (${layersCount})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'teleprompter' ? 'none' : 'teleprompter'))}
              aria-pressed={activeTool === 'teleprompter'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer',
                activeTool === 'teleprompter' || teleprompterText.trim()
                  ? 'border-emerald-600 bg-emerald-600 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('studio_ai.teleprompter.rail_btn', { defaultValue: 'ملقن ذكي' })}</span>
            </button>

            {isProArStudioEnabled() && (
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
                {t('studio_ai.ar.rail_btn', { defaultValue: 'AR Effects' })}
              </button>
            )}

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

          {activeTool === 'layers' && (
            <StudioOverlaysPanel
              liveMode
              imageLayers={imageLayers}
              onImageLayersChange={setImageLayers}
              selectedImageId={selectedImageId}
              onSelectImage={setSelectedImageId}
              videoOverlay={customVideoOverlay}
              onVideoOverlayChange={setCustomVideoOverlay}
              sourceVideoPost={sourceVideoPost}
              compositionConfig={effectiveComposition}
              onCompositionChange={updateComposition}
              videoPlaying={sourcePlaying}
              videoCurrentTime={sourceTime}
              videoDuration={sourceDuration}
              onToggleVideoPlay={toggleSourceVideoPlayback}
              onRestartVideo={restartSourceVideo}
              onSeekVideo={seekSourceVideo}
              textOverlays={liveTextOverlays}
              onTextOverlaysChange={setLiveTextOverlays}
              selectedTextId={selectedTextId}
              onSelectText={setSelectedTextId}
            />
          )}

          {activeTool === 'teleprompter' && (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5">
              <textarea
                rows={3}
                dir="auto"
                value={teleprompterText}
                onChange={(e) => {
                  setTeleprompterText(e.target.value);
                  if (e.target.value.trim()) setTeleprompterOpen(true);
                }}
                placeholder={t('studio_ai.teleprompter.placeholder', {
                  defaultValue:
                    'اكتب سكريبت الفيديو هنا ليظهر لك أعلى عدسة الكاميرا أثناء التصوير (لا يظهر في الفيديو المسجل)...',
                })}
                className="w-full resize-none rounded-xl border border-emerald-200 bg-white p-2.5 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-400"
              />
            </div>
          )}

          {activeTool === 'ar' && isProArStudioEnabled() && (
            <div className="rounded-xl border border-fuchsia-500/30 bg-slate-950 p-2 text-white">
              <ProArStudioPanel
                dark
                value={proArState}
                onChange={updateProArStateWithHistory}
                activeEngine={activeArEngine}
                onEngineChange={(next) => {
                  setActiveArEngine(next);
                  if (next === 'deepar') setSelectedSnapLensId('none');
                }}
                deeparAvailable={deeparAvailable}
                snapAvailable={snapAvailable}
                snapLenses={snapLenses}
                selectedSnapLensId={selectedSnapLensId}
                onSelectSnapLens={selectSnapLensWithHistory}
                applyingSnapLensId={applyingSnapLensId}
                canUndo={arUndoDepth > 0}
                onUndo={handleUndoProAr}
                accessoryCatalog={arAccessoryCatalog}
                applyingAccessoryId={applyingAccessoryId}
                engineStatus={activeArEngine === 'snap' ? snapStatus : proArStatus}
                engineError={activeArEngine === 'snap' ? snapError : proArError}
                onRetryEngine={() =>
                  activeArEngine === 'snap'
                    ? setSnapRetryTick((n) => n + 1)
                    : setProArRetryTick((n) => n + 1)
                }
              />
            </div>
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
                useDeepArBackground={proArEnabled}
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
      {activeOverlayVideoUrl && (
        <video
          key={`src-${customVideoOverlay?.id || sourceVideoPost?.id || 'v'}-${sourceMediaKey}`}
          ref={sourceVideoRef}
          src={activeOverlayVideoUrl}
          crossOrigin={/^https?:\/\//i.test(activeOverlayVideoUrl) ? 'anonymous' : undefined}
          hidden
          loop={customVideoOverlay ? customVideoOverlay.loop !== false : true}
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
