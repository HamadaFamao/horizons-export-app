import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Check,
  Clock,
  FlipHorizontal2,
  Mic,
  MicOff,
  Music,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Square,
  Video,
  X,
} from 'lucide-react';
import { RECORDING_STOP_BYTES, VIDEO_MAX_BYTES, videoSizeAllowed } from '../../lib/audioStudio/videoLimits.mjs';
import { createCameraSession } from '../../lib/audioStudio/cameraSession.mjs';
import AudioPickerSheet from '@/components/studio/AudioPickerSheet';
import FilterPicker from '@/components/studio/FilterPicker';
import VirtualBackgroundPicker, { drawCanvasWithBackground } from '@/components/studio/VirtualBackgroundPicker';
import { FILTER_PRESETS, getFilterCss } from '@/lib/postFilters';
import { materializeLicensedTrackFile, licenseLabel } from '@/lib/studioService';
import { detectAudioFileDuration } from '@/lib/audioLibraryClient';
import { ensurePersonSegmenter } from '@/lib/virtualBackgroundSegmenter';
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

async function createPausableAudioMix({ cameraStream, musicBlob, offset = 0, level = 0.7, microphone = true }) {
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

    let decoded = null;
    if (musicBlob) {
      decoded = await context.decodeAudioData(await musicBlob.arrayBuffer());
      const safeOffset = Math.min(Math.max(0, Number(offset) || 0), Math.max(0, decoded.duration - 0.05));
      const safeLevel = Math.min(1, Math.max(0, Number(level) || 0));
      const divisor = Math.max(1, (microphone ? 1 : 0) + safeLevel);

      source = context.createBufferSource();
      source.buffer = decoded;
      const gain = context.createGain();
      gain.gain.value = safeLevel / divisor;
      source.connect(gain);
      gain.connect(destination);
      gain.connect(context.destination);
      nodes.push(source, gain);

      if (microphone && cameraStream.getAudioTracks().length > 0) {
        const micSrc = context.createMediaStreamSource(cameraStream);
        const micGain = context.createGain();
        micGain.gain.value = 1 / divisor;
        micSrc.connect(micGain);
        micGain.connect(destination);
        nodes.push(micSrc, micGain);
      }

      return {
        audioTracks: destination.stream.getAudioTracks(),
        start() {
          if (closed) return;
          startedAt = context.currentTime;
          source.start(startedAt, safeOffset);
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
          if (!decoded || startedAt === null) return safeOffset;
          const now = pausedAt !== null ? pausedAt : context.currentTime;
          return Math.min(decoded.duration, safeOffset + Math.max(0, now - startedAt - pausedTotal));
        },
        close,
      };
    }

    // Standalone microphone path
    return {
      audioTracks: microphone ? cameraStream.getAudioTracks() : [],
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
}) {
  const { t } = useTranslation();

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
  const [activeTool, setActiveTool] = useState('none'); // 'none' | 'music' | 'filters' | 'bg'

  const [licensedOpen, setLicensedOpen] = useState(false);
  const [selectedLicensed, setSelectedLicensed] = useState(null);
  const [soundUrl, setSoundUrl] = useState('');
  const [musicTime, setMusicTime] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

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
  const renderCanvasRef = useRef(null);
  const canvasLoopRef = useRef(null);
  const canvasStreamRef = useRef(null);
  const customBgImgRef = useRef(null);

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
      pendingJob: null,
    }),
    [sound, offset, level, mic, liveFilter, bgPreset]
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
  }, []);

  // Continuous live canvas preview loop when camera is open and bg/filter effects can be toggled live
  useEffect(() => {
    if (!['ready', 'countdown', 'recording', 'paused'].includes(phase)) return undefined;
    const canvas = renderCanvasRef.current;
    const videoEl = camera.current;
    if (!canvas || !videoEl) return undefined;

    const targetW = aspectRatio === '16:9' ? 1280 : aspectRatio === '1:1' ? 720 : 720;
    const targetH = aspectRatio === '16:9' ? 720 : aspectRatio === '1:1' ? 720 : 1280;
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return undefined;

    let rafId = null;
    const startTs = performance.now();
    const paint = () => {
      if (videoEl.readyState >= 2) {
        drawCanvasWithBackground(
          ctx,
          videoEl,
          canvas.width,
          canvas.height,
          bgPresetRef.current,
          customBgImgRef.current,
          getFilterCss(liveFilterRef.current, { forCanvas: true }),
          {
            mirror: facingRef.current === 'user',
            timeSec: (performance.now() - startTs) / 1000,
          }
        );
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
      const own = operation.current;
      setError('');
      setTake(null);
      setElapsedSec(0);
      recordAccumSecRef.current = 0;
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
    [facing, mic, release, stop, t]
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

      // Capture canvas stream so live filter + virtual background changes apply seamlessly during recording
      const canvasEl = renderCanvasRef.current;
      const videoSourceStream = canvasEl?.captureStream
        ? canvasEl.captureStream(30)
        : stream.current;
      if (videoSourceStream !== stream.current) {
        canvasStreamRef.current = videoSourceStream;
      }

      let audioTracks = [];
      if (sound && mixOnDevice) {
        const mixed = await createPausableAudioMix({
          cameraStream: stream.current,
          musicBlob: sound.originalBlob,
          offset,
          level,
          microphone: mic,
        });
        if (!alive.current || own !== operation.current) {
          await mixed.close();
          return;
        }
        liveMix.current = mixed;
        audioTracks = mixed.audioTracks;
      } else if (mic && stream.current.getAudioTracks().length > 0) {
        audioTracks = stream.current.getAudioTracks();
      }

      const combinedStream = new MediaStream([
        ...videoSourceStream.getVideoTracks(),
        ...audioTracks,
      ]);

      // Use adaptive bitrate so long videos up to 30 min fit comfortably within storage limits
      const videoBitsPerSecond = maxDurationSec > 240 ? 1_350_000 : 2_800_000;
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

      if (sound && mixOnDevice) {
        r.onstart = () => {
          try {
            liveMix.current?.start();
          } catch {
            discard.current = true;
            stop();
            release();
            setPhase('idle');
            setError(t('studio_ai.recorder.err_music_mix_failed'));
          }
        };
      } else if (sound && music.current) {
        music.current.currentTime = offset;
        music.current.volume = level;
        await music.current.play();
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
      setPhase('paused');
    } else if (rec.state === 'paused' && typeof rec.resume === 'function') {
      recordWallStartRef.current = Date.now();
      await liveMix.current?.resume?.();
      if (sound && !mixOnDevice && music.current) {
        void music.current.play().catch(() => {});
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
              mix: { original: 1, added: 0, offset: 0, sound: false },
              pendingJob: null,
            }
          : {
              ...buildEditorState(),
              embeddedAudio: true,
            };
      await onRecorded(take, nextMeta);
    } catch {
      setError(t('studio_ai.recorder.err_keep_retry'));
      setPhase('take');
    } finally {
      locked.current = false;
    }
  }

  const busy = ['opening', 'finishing', 'saving'].includes(phase);
  const cameraVisible = ['ready', 'countdown', 'recording', 'paused', 'finishing'].includes(phase);
  const maxMinutesLabel = Math.max(1, Math.round(maxDurationSec / 60));

  return (
    <section
      className={cn(
        'famo-studio-modern panel rounded-2xl border border-gray-200 bg-white shadow-sm',
        compact ? 'space-y-2 p-2.5 sm:p-3' : 'space-y-3 p-3.5'
      )}
      aria-label={t('studio_ai.recorder.section_aria')}
    >
      {/* Compact Header (hidden while camera viewfinder is active in compact mode to save height) */}
      {(!compact || !cameraVisible) && (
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
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-600 hover:bg-gray-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {t('studio_ai.recorder.close_btn')}
            </button>
          )}
        </div>
      )}

      {!supported && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          {t('studio_ai.recorder.unsupported_browser')}
        </p>
      )}

      {/* Pre-Camera Controls (when camera viewfinder is NOT open yet) */}
      {phase !== 'take' && !cameraVisible && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLicensedOpen(true)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                sound
                  ? 'border-rose-500 bg-rose-500 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <Music className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="max-w-[8rem] truncate">
                {sound ? sound.name : t('studio_ai.recorder.pick_music_optional')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'filters' ? 'none' : 'filters'))}
              aria-pressed={activeTool === 'filters'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition',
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
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition',
                activeTool === 'bg' || bgPreset !== 'none'
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <span aria-hidden="true">🌌</span>
              {t('studio_ai.recorder.backgrounds_btn')}
            </button>

            <button
              type="button"
              onClick={() => setCountdownEnabled((v) => !v)}
              aria-pressed={countdownEnabled}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold transition',
                countdownEnabled
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100'
              )}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              3s
            </button>

            {lockAspectRatio ? (
              <span className="inline-flex items-center rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-bold text-purple-800">
                9:16
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setAspectRatio((r) => (r === '9:16' ? '16:9' : '9:16'))}
                className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-100"
              >
                {aspectRatio}
              </button>
            )}
          </div>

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

          {phase === 'idle' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!supported || !draftSaved}
                onClick={() => void openCamera(facing, mic)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-50"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                {sound ? t('studio_ai.recorder.open_camera_with_music') : t('studio_ai.recorder.open_camera_btn')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Hidden raw camera element feeding the live studio canvas */}
      <video
        ref={camera}
        hidden
        muted
        playsInline
        autoPlay
        aria-hidden="true"
      />

      {/* Live Studio Viewfinder with Docked Side Controls (No Up/Down Scrolling Needed) */}
      {cameraVisible && (
        <div className="relative mx-auto overflow-hidden rounded-2xl bg-gray-950">
          <canvas
            ref={renderCanvasRef}
            aria-label={t('studio_ai.recorder.live_preview_aria')}
            className={cn(
              'mx-auto block',
              aspectRatio === '9:16'
                ? 'aspect-[9/16] max-h-[52dvh] w-auto object-cover'
                : 'max-h-[46dvh] w-full object-contain'
            )}
          />

          {/* Top HUD: REC indicator + timer + camera flip + mic + close */}
          <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 to-transparent p-2.5 text-white">
            <div className="flex min-w-0 items-center gap-1.5">
              {['recording', 'paused'].includes(phase) ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-1 text-xs font-bold backdrop-blur-sm">
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      phase === 'recording' ? 'animate-pulse bg-red-500' : 'bg-amber-400'
                    )}
                  />
                  {formatDuration(elapsedSec)} / {formatDuration(maxDurationSec)}
                </span>
              ) : (
                <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm">
                  {t('studio_ai.recorder.status_ready')} · {aspectRatio}
                </span>
              )}
              {sound && (
                <span className="max-w-[7.5rem] truncate rounded-full bg-rose-600/85 px-2 py-0.5 text-[11px] font-medium backdrop-blur-sm">
                  🎵 {sound.name}
                </span>
              )}
            </div>

            {phase === 'ready' && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void toggleMicWhileReady()}
                  aria-pressed={mic}
                  aria-label={t('studio_ai.recorder.toggle_mic_aria')}
                  className={cn(
                    'flex h-8 w-8 items-center justify-center rounded-full backdrop-blur-sm transition',
                    mic ? 'bg-emerald-500/85 text-white' : 'bg-black/60 text-white/80'
                  )}
                >
                  {mic ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void openCamera(facing === 'user' ? 'environment' : 'user', mic)}
                  aria-label={t('studio_ai.recorder.switch_camera_btn')}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    release();
                    setPhase('idle');
                    onCancel?.();
                  }}
                  aria-label={t('studio_ai.recorder.close_camera_btn')}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/80"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Right/End Floating Quick Settings Rail Directly Beside Video Screen */}
          <div className="absolute end-2.5 top-12 z-10 flex flex-col items-end gap-1.5">
            {!['recording', 'paused', 'countdown'].includes(phase) && (
              <button
                type="button"
                onClick={() => setLicensedOpen(true)}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold shadow backdrop-blur-md transition',
                  sound ? 'bg-rose-500 text-white' : 'bg-black/60 text-white hover:bg-black/80'
                )}
              >
                <Music className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('studio_ai.uploader.tab_music', 'Music')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'filters' ? 'none' : 'filters'))}
              aria-pressed={activeTool === 'filters'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold shadow backdrop-blur-md transition',
                activeTool === 'filters' || liveFilter !== 'none'
                  ? 'bg-purple-600 text-white'
                  : 'bg-black/60 text-white hover:bg-black/80'
              )}
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('studio_ai.recorder.filters_btn')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTool((v) => (v === 'bg' ? 'none' : 'bg'))}
              aria-pressed={activeTool === 'bg'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold shadow backdrop-blur-md transition',
                activeTool === 'bg' || bgPreset !== 'none'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-black/60 text-white hover:bg-black/80'
              )}
            >
              <span aria-hidden="true">🌌</span>
              <span>{t('studio_ai.recorder.backgrounds_btn')}</span>
            </button>

            {!['recording', 'paused', 'countdown'].includes(phase) && (
              <button
                type="button"
                onClick={() => setCountdownEnabled((v) => !v)}
                aria-pressed={countdownEnabled}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold shadow backdrop-blur-md transition',
                  countdownEnabled ? 'bg-amber-500 text-white' : 'bg-black/60 text-white hover:bg-black/80'
                )}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                3s
              </button>
            )}

            {!lockAspectRatio && !['recording', 'paused', 'countdown'].includes(phase) && (
              <button
                type="button"
                onClick={() => setAspectRatio((r) => (r === '9:16' ? '16:9' : '9:16'))}
                className="inline-flex items-center rounded-full bg-black/60 px-2.5 py-1.5 text-[11px] font-bold text-white shadow backdrop-blur-md hover:bg-black/80"
              >
                {aspectRatio}
              </button>
            )}
          </div>

          {/* Floating In-Screen Tool Drawer (Filters / Backgrounds) */}
          {(activeTool === 'filters' || activeTool === 'bg') && (
            <div className="absolute inset-x-2 bottom-16 z-20 max-h-[44%] overflow-y-auto rounded-xl border border-white/25 bg-white/95 p-2 shadow-xl backdrop-blur-md">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-bold text-gray-800">
                  {activeTool === 'filters'
                    ? t('studio_ai.recorder.filters_btn')
                    : t('studio_ai.recorder.backgrounds_btn')}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTool('none')}
                  className="rounded-full p-0.5 text-gray-500 hover:bg-gray-200 hover:text-gray-800"
                  aria-label={t('common.close', 'Close')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {activeTool === 'filters' ? (
                <FilterPicker
                  compact
                  value={liveFilter}
                  onChange={(val) => setLiveFilter(FILTER_PRESETS.some((p) => p.id === val) ? val : 'none')}
                />
              ) : (
                <VirtualBackgroundPicker
                  compact
                  value={bgPreset}
                  onChange={setBgPreset}
                  customBgUrl={customBgUrl}
                  onCustomBgChange={handleCustomBgSelect}
                />
              )}
            </div>
          )}

          {/* 3-2-1 Countdown Overlay */}
          {phase === 'countdown' && countdownRemaining > 0 && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/45 text-white backdrop-blur-[2px]">
              <span className="text-7xl font-black drop-shadow-lg">{countdownRemaining}</span>
              <button
                type="button"
                onClick={() => {
                  clearInterval(countdownTimerRef.current);
                  countdownTimerRef.current = null;
                  setCountdownRemaining(0);
                  setPhase('ready');
                }}
                className="mt-4 rounded-full bg-white/20 px-4 py-1.5 text-xs font-semibold text-white hover:bg-white/30"
              >
                {t('studio_ai.recorder.cancel_countdown_btn')}
              </button>
            </div>
          )}

          {/* Bottom Camera Shutter Controls */}
          <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-center gap-3 bg-gradient-to-t from-black/80 to-transparent p-3">
            {phase === 'ready' && (
              <button
                type="button"
                disabled={!draftSaved}
                onClick={handleStartClick}
                className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg ring-4 ring-white/30 transition hover:bg-rose-500 disabled:opacity-50"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-white" aria-hidden="true" />
                {sound ? t('studio_ai.recorder.start_with_music_btn') : t('studio_ai.recorder.start_btn')}
              </button>
            )}

            {['recording', 'paused'].includes(phase) && (
              <>
                <button
                  type="button"
                  onClick={() => void handlePauseResume()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-md hover:bg-white/30"
                >
                  {phase === 'paused' ? (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('studio_ai.recorder.resume_btn')}
                    </>
                  ) : (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('studio_ai.recorder.pause_btn')}
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={stop}
                  className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-lg ring-2 ring-white/40 hover:bg-rose-500"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  {t('studio_ai.recorder.stop_btn')}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Compact Optional Selected Music Trim Bar (collapsible/compact below viewfinder when ready) */}
      {sound && !['recording', 'paused', 'countdown', 'take'].includes(phase) && (
        <div className="space-y-1.5 rounded-xl border border-rose-100 bg-rose-50/60 p-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate font-semibold text-gray-900">
              🎵 {sound.name}
              {sound.provenance?.source === 'famo_licensed'
                ? ` · ✓ ${licenseLabel(sound.provenance.licenseType)}`
                : ''}
            </p>
            <button
              type="button"
              onClick={clearSelectedSound}
              className="rounded-full p-1 text-gray-500 hover:bg-rose-100 hover:text-rose-700"
              aria-label={t('studio_ai.recorder.remove_sound_aria')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] text-gray-700">
              {t('studio_ai.recorder.music_start', { seconds: offset.toFixed(1) })}
              <input
                aria-label={t('studio_ai.recorder.music_start_aria')}
                type="range"
                min="0"
                max={Math.max(0, sound.duration - 0.1)}
                step="0.1"
                value={offset}
                onChange={(e) => void configureSoundTiming(Number(e.target.value), level)}
                className="mt-0.5 w-full accent-rose-500"
              />
            </label>
            <label className="block text-[11px] text-gray-700">
              {t('studio_ai.recorder.music_level', { percent: Math.round(level * 100) })}
              <input
                aria-label={t('studio_ai.recorder.music_level_aria')}
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={level}
                onChange={(e) => void configureSoundTiming(offset, Number(e.target.value))}
                className="mt-0.5 w-full accent-rose-500"
              />
            </label>
          </div>
        </div>
      )}

      {phase === 'opening' && (
        <div className="flex items-center justify-between rounded-xl bg-gray-50 p-2.5 text-xs text-gray-700">
          <span role="status">{t('studio_ai.recorder.status_opening')}</span>
          <button
            type="button"
            onClick={() => {
              release();
              locked.current = false;
              setPhase('idle');
            }}
            className="font-semibold text-rose-600 hover:underline"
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

      {sound && ['recording', 'paused'].includes(phase) && (
        <p className="text-[11px] text-gray-600" aria-label={t('studio_ai.recorder.music_time_aria')}>
          🎵 {musicTime.toFixed(1)} / {sound.duration.toFixed(1)}s
        </p>
      )}

      {/* Recorded Take Review */}
      {phase === 'take' && take && (
        <div className="space-y-2.5">
          <div className="overflow-hidden rounded-2xl bg-gray-950">
            <video
              aria-label={t('studio_ai.recorder.recorded_preview_aria')}
              src={takeUrl || undefined}
              controls
              playsInline
              preload="auto"
              className={cn(
                'mx-auto block',
                aspectRatio === '9:16'
                  ? 'aspect-[9/16] max-h-[46dvh] w-auto object-cover'
                  : 'max-h-[46dvh] w-full object-contain'
              )}
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setTake(null);
                void openCamera(facing, mic);
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('studio_ai.recorder.retake_btn')}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void keepTake()}
              className="inline-flex flex-[2] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {t('studio_ai.recorder.use_clip_btn')}
            </button>
          </div>
        </div>
      )}

      {['finishing', 'saving'].includes(phase) && (
        <p role="status" className="text-xs font-medium text-indigo-700">
          {phase === 'finishing'
            ? t('studio_ai.recorder.status_finishing')
            : t('studio_ai.recorder.status_saving')}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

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
