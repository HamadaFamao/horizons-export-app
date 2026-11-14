import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Gauge, Loader2, Mic, RotateCcw, Square, Volume2 } from 'lucide-react';
import { VIDEO_SPEED_OPTIONS } from '@/lib/studioLayersEngine';
import { formatDuration } from '@/lib/mediaProcessing';
import { cn } from '@/lib/utils';

function pickAudioRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return (
    ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
      MediaRecorder.isTypeSupported(m)
    ) || ''
  );
}

export default function VoiceoverRecorderPanel({
  dark = false,
  mode = 'all', // 'all' | 'voiceover' | 'speed'
  videoRef = null,
  trimStart = 0,
  trimEnd = null,
  playbackSpeed = 1,
  onPlaybackSpeedChange,
  onVoiceoverRecorded,
  mixOriginal = true,
  onMixOriginalChange,
  audioVolume = 0.85,
  onAudioVolumeChange,
}) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState('idle'); // 'idle' | 'recording' | 'preview' | 'saving'
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');

  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const startAtRef = useRef(0);

  const supported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  useEffect(() => {
    if (!recordedBlob) {
      setPreviewUrl('');
      return undefined;
    }
    const u = URL.createObjectURL(recordedBlob);
    setPreviewUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [recordedBlob]);

  const stopResources = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => () => stopResources(), []);

  const startRecording = async () => {
    if (!supported || phase === 'recording') return;
    setError('');
    setRecordedBlob(null);
    chunksRef.current = [];
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      streamRef.current = micStream;
      const mime = pickAudioRecorderMime();
      const rec = new MediaRecorder(micStream, mime ? { mimeType: mime } : undefined);
      recorderRef.current = rec;

      rec.ondataavailable = (e) => {
        if (e.data?.size) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stopResources();
        videoRef?.current?.pause?.();
        const outMime = rec.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: outMime });
        if (blob.size > 0) {
          setRecordedBlob(blob);
          setPhase('preview');
        } else {
          setPhase('idle');
        }
      };

      // Sync video playback muted from trimStart so presenter narrates accurately
      const vid = videoRef?.current;
      if (vid) {
        vid.muted = true;
        vid.currentTime = trimStart || 0;
        vid.playbackRate = playbackSpeed || 1;
        vid.play().catch(() => {});
      }

      startAtRef.current = Date.now();
      setElapsed(0);
      rec.start(250);
      setPhase('recording');

      timerRef.current = setInterval(() => {
        const sec = Math.max(0, (Date.now() - startAtRef.current) / 1000);
        setElapsed(sec);
        const v = videoRef?.current;
        if (v && trimEnd != null && v.currentTime >= trimEnd - 0.05) {
          stopRecording();
        }
      }, 150);
    } catch {
      stopResources();
      setError(
        t('studio_ai.voiceover.err_mic_denied', {
          defaultValue: 'تعذر الوصول للميكروفون. يرجى السماح بصلاحية الميكروفون.',
        })
      );
      setPhase('idle');
    }
  };

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      stopResources();
      setPhase('idle');
    }
  };

  const confirmVoiceover = async () => {
    if (!recordedBlob || phase === 'saving') return;
    setPhase('saving');
    setError('');
    try {
      const ext = recordedBlob.type.includes('mp4')
        ? 'm4a'
        : recordedBlob.type.includes('ogg')
          ? 'ogg'
          : 'webm';
      const file = new File([recordedBlob], `Voiceover-${Date.now()}.${ext}`, {
        type: recordedBlob.type || 'audio/webm',
      });
      await onVoiceoverRecorded?.(file);
      setRecordedBlob(null);
      setPhase('idle');
    } catch (err) {
      setError(err?.message || 'Failed to save voiceover');
      setPhase('preview');
    }
  };

  const showSpeed = mode !== 'voiceover';
  const showVoiceover = mode !== 'speed';

  return (
    <div
      className={cn(
        'space-y-3 rounded-2xl p-2.5 text-xs',
        dark
          ? 'border border-white/15 bg-slate-900/90 text-white'
          : 'border border-indigo-100 bg-white text-slate-900 shadow-sm'
      )}
    >
      {/* 1. Video Speed Control */}
      {showSpeed && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-extrabold">
              <Gauge className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
              <span>{t('studio_ai.speed.title', { defaultValue: 'سرعة تشغيل الفيديو' })}</span>
            </span>
            <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 text-[11px] font-bold text-cyan-500">
              {playbackSpeed}x
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1.5">
            {VIDEO_SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => onPlaybackSpeedChange?.(spd)}
                className={cn(
                  'rounded-xl border py-1.5 text-center text-xs font-extrabold transition cursor-pointer',
                  playbackSpeed === spd
                    ? 'border-cyan-500 bg-cyan-600 text-white shadow'
                    : dark
                      ? 'border-white/15 bg-white/10 text-white/80 hover:bg-white/20'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                )}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2. Microphone Voiceover Recorder */}
      {showVoiceover && (
        <div
          className={cn(
            'space-y-2.5 rounded-xl border p-2.5',
            dark ? 'border-white/15 bg-black/40' : 'border-rose-100 bg-rose-50/45'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-extrabold">
              <Mic className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
              <span>
                {t('studio_ai.voiceover.title', {
                  defaultValue: 'تسجيل تعليق صوتي بالميكروفون (Voiceover)',
                })}
              </span>
            </span>
            {phase === 'recording' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white shadow">
                <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                {formatDuration(elapsed)}
              </span>
            )}
          </div>

          {phase === 'idle' && (
            <div className="space-y-2">
              <div
                className={cn(
                  'rounded-lg px-2.5 py-1.5 text-[11px] leading-relaxed',
                  dark ? 'bg-white/5 text-white/80' : 'bg-white/80 text-slate-700'
                )}
              >
                {t('studio_ai.voiceover.steps_guide', {
                  defaultValue:
                    '1️⃣ اضغط «بدء التسجيل» وسيعمل الفيديو أمامك تلقائياً بدون صوت · 2️⃣ تحدّث في الميكروفون للتعليق على المشاهد · 3️⃣ اضغط «اعتماد» لدمج صوتك مع الفيديو.',
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mixOriginal}
                    onChange={(e) => onMixOriginalChange?.(e.target.checked)}
                    className="rounded accent-rose-600"
                  />
                  <Volume2 className="h-3.5 w-3.5 opacity-80" />
                  <span>
                    {t('studio_ai.voiceover.keep_original_audio', {
                      defaultValue: 'الإبقاء على صوت الفيديو الأصلي مع صوتي',
                    })}
                  </span>
                </label>

                <button
                  type="button"
                  disabled={!supported}
                  onClick={startRecording}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white shadow-md transition hover:bg-rose-500 disabled:opacity-45 cursor-pointer"
                >
                  <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('studio_ai.voiceover.start_btn', { defaultValue: 'بدء التسجيل الصوتي' })}</span>
                </button>
              </div>
            </div>
          )}

          {phase === 'recording' && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-rose-400">
                {t('studio_ai.voiceover.recording_hint', {
                  defaultValue: '🎙 جارٍ تسجيل صوتك الآن مع تشغيل الفيديو أمامك للمزامنة...',
                })}
              </span>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white shadow ring-2 ring-rose-300 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>{t('studio_ai.recorder.stop_btn', { defaultValue: 'إيقاف' })}</span>
              </button>
            </div>
          )}

          {(phase === 'preview' || phase === 'saving') && previewUrl && (
            <div className="space-y-2">
              <audio src={previewUrl} controls className="h-9 w-full" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mixOriginal}
                    onChange={(e) => onMixOriginalChange?.(e.target.checked)}
                    className="rounded accent-indigo-600"
                  />
                  <Volume2 className="h-3.5 w-3.5 opacity-80" />
                  <span>
                    {t('studio_ai.voiceover.keep_original_audio', {
                      defaultValue: 'الإبقاء على صوت الفيديو الأصلي مع صوتي',
                    })}
                  </span>
                </label>

                {onAudioVolumeChange && (
                  <label className="flex items-center gap-1.5 text-[11px]">
                    <span>{Math.round((audioVolume ?? 0.85) * 100)}%</span>
                    <input
                      type="range"
                      min="0.2"
                      max="1"
                      step="0.05"
                      value={audioVolume ?? 0.85}
                      onChange={(e) => onAudioVolumeChange(Number(e.target.value))}
                      className="h-1.5 w-20 accent-rose-500"
                    />
                  </label>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={phase === 'saving'}
                  onClick={() => {
                    setRecordedBlob(null);
                    setPhase('idle');
                  }}
                  className={cn(
                    'inline-flex flex-1 items-center justify-center gap-1 rounded-xl border py-2 text-xs font-bold cursor-pointer',
                    dark
                      ? 'border-white/20 bg-white/10 text-white'
                      : 'border-slate-200 bg-white text-slate-700'
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('studio_ai.recorder.retake_btn', { defaultValue: 'إعادة' })}</span>
                </button>

                <button
                  type="button"
                  disabled={phase === 'saving'}
                  onClick={() => void confirmVoiceover()}
                  className="inline-flex flex-[2] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-extrabold text-white shadow hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  {phase === 'saving' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {t('studio_ai.voiceover.apply_btn', { defaultValue: 'اعتماد التعليق الصوتي' })}
                  </span>
                </button>
              </div>
            </div>
          )}

          {error && <p className="text-[11px] font-semibold text-rose-500">{error}</p>}
        </div>
      )}
    </div>
  );
}
