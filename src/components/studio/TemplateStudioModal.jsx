import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Film,
  Flame,
  Loader2,
  Lock,
  Music2,
  Pause,
  Play,
  Plus,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import { FILTER_PRESETS } from '@/lib/postFilters';
import {
  FRAME_STYLES,
  MOTION_PRESETS,
  MOTION_SPEED_OPTIONS,
  TEMPLATE_CATEGORIES,
  TEMPLATE_GRADIENTS,
  TRANSITION_PRESETS,
  buildVariedSlots,
  createUserStudioTemplate,
  deleteUserStudioTemplate,
  getCurrentContestMonth,
  getLayerDefaultText,
  getMonthlyTemplateContestLeaderboard,
  getStudioTemplate,
  getTemplateDisplayDescription,
  getTemplateDisplayTitle,
  listStudioTemplates,
  resolveSlotRecipe,
} from '@/lib/studioTemplates';
import {
  exportTemplateVideo,
  loadSlotMediaElement,
  preloadTemplatePreviewImages,
  renderTemplatePreviewFrame,
} from '@/lib/templateVideoRenderer';

function TemplateCardThumb({ template, isArabic }) {
  const canvasRef = useRef(null);
  const [fallbackImages, setFallbackImages] = useState([]);

  useEffect(() => {
    let alive = true;
    void preloadTemplatePreviewImages(template).then((imgs) => {
      if (alive) setFallbackImages(imgs);
    });
    return () => {
      alive = false;
    };
  }, [template]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !template) return;
    const ctx = canvas.getContext('2d');
    renderTemplatePreviewFrame({
      ctx,
      width: canvas.width,
      height: canvas.height,
      template,
      mediaItems: [],
      fallbackImages,
      textOverrides: {},
      timeSec: 1.2,
    });
  }, [template, fallbackImages]);

  return (
    <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-slate-900">
      <canvas ref={canvasRef} width={270} height={480} className="h-full w-full object-cover" />
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-1 p-1.5">
        <span className="inline-flex items-center gap-0.5 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
          {template.is_official ? 'FAMO' : isArabic ? 'مجتمع' : 'Community'}
        </span>
        <div className="flex items-center gap-1">
          {template.is_vip_only && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/95 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
              <Crown className="h-2.5 w-2.5" />
              VIP
            </span>
          )}
          {template.visibility === 'private' && (
            <span className="inline-flex items-center rounded-full bg-slate-800/85 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
              <Lock className="h-2.5 w-2.5" />
            </span>
          )}
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-2 pt-6 text-white">
        <div className="truncate text-[11px] font-bold leading-tight">
          {getTemplateDisplayTitle(template, isArabic)}
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[10px] text-white/80">
          <span>
            {template.slot_count} {isArabic ? 'لقطات' : 'clips'} · {template.duration_sec}s
          </span>
          {template.usage_count > 0 && (
            <span className="inline-flex items-center gap-0.5">
              <Flame className="h-2.5 w-2.5 text-amber-400" />
              {template.usage_count}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function LiveTemplateCanvas({
  template,
  slotFiles = [],
  textOverrides = {},
  isArabic = false,
  playing = true,
  onTogglePlay,
  audioLabel = '',
  hasAudio = false,
  audioMuted = false,
  onToggleMute,
  seekSignal = null,
  className = '',
}) {
  const canvasRef = useRef(null);
  const [loadedMedia, setLoadedMedia] = useState([]);
  const [fallbackImages, setFallbackImages] = useState([]);
  const timelineRef = useRef(0);

  useEffect(() => {
    let alive = true;
    void preloadTemplatePreviewImages(template).then((imgs) => {
      if (alive) setFallbackImages(imgs);
    });
    return () => {
      alive = false;
    };
  }, [template?.slug, template?.category, template?.preview_poster_url, template?.recipe?.preview_images?.length]);

  useEffect(() => {
    let alive = true;
    const cleanups = [];
    const loadAll = async () => {
      const results = [];
      for (const f of slotFiles) {
        if (!f) continue;
        try {
          const item = await loadSlotMediaElement(f);
          if (!alive) {
            item.cleanup();
            return;
          }
          cleanups.push(item.cleanup);
          if (item.isVideo) {
            void item.el.play().catch(() => {});
          }
          results.push(item.el);
        } catch {
          // Skip invalid preview file
        }
      }
      if (alive) setLoadedMedia(results);
    };
    void loadAll();
    return () => {
      alive = false;
      cleanups.forEach((fn) => fn());
    };
  }, [slotFiles]);

  useEffect(() => {
    if (seekSignal && Number.isFinite(seekSignal.timeSec)) {
      timelineRef.current = seekSignal.timeSec;
    }
  }, [seekSignal]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !template) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let lastNow = performance.now();

    const drawCurrent = () => {
      renderTemplatePreviewFrame({
        ctx,
        width: canvas.width,
        height: canvas.height,
        template,
        mediaItems: loadedMedia,
        fallbackImages,
        textOverrides,
        timeSec: timelineRef.current,
      });
    };

    if (!playing) {
      drawCurrent();
      return undefined;
    }

    const loop = (now) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      timelineRef.current += dt;
      drawCurrent();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [template, loadedMedia, fallbackImages, textOverrides, playing, seekSignal]);

  const ratioClass =
    template?.aspect_ratio === '16:9'
      ? 'aspect-video'
      : template?.aspect_ratio === '1:1'
        ? 'aspect-square'
        : 'aspect-[9/16]';

  return (
    <div className={cn('relative mx-auto overflow-hidden rounded-2xl bg-slate-950 shadow-lg', ratioClass, className)}>
      <canvas
        ref={canvasRef}
        width={template?.aspect_ratio === '16:9' ? 640 : 360}
        height={template?.aspect_ratio === '16:9' ? 360 : template?.aspect_ratio === '1:1' ? 360 : 640}
        className="h-full w-full object-cover"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-black/75 via-black/30 to-transparent p-2.5 pt-8">
        <div className="pointer-events-auto flex items-center gap-1.5">
          {onTogglePlay && (
            <button
              type="button"
              onClick={onTogglePlay}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md transition hover:bg-white/35"
              aria-label={playing ? (isArabic ? 'إيقاف المعاينة' : 'Pause preview') : (isArabic ? 'تشغيل المعاينة' : 'Play preview')}
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
          )}
          {hasAudio && onToggleMute && (
            <button
              type="button"
              onClick={onToggleMute}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full text-white backdrop-blur-md transition',
                audioMuted ? 'bg-rose-500/75 hover:bg-rose-500' : 'bg-emerald-500/75 hover:bg-emerald-500'
              )}
              aria-label={audioMuted ? (isArabic ? 'تشغيل الصوت' : 'Unmute audio') : (isArabic ? 'كتم الصوت' : 'Mute audio')}
            >
              {audioMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
        {audioLabel && (
          <span className="max-w-[65%] truncate rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-sm">
            🎵 {audioLabel}
          </span>
        )}
      </div>
    </div>
  );
}

function SlotEffectsEditor({
  slotCount,
  activeSlotIndex,
  onSelectSlot,
  slots,
  baseRecipe,
  onUpdateSlot,
  onAutoMix,
  onApplyToAll,
  isArabic,
}) {
  const count = Math.min(8, Math.max(1, Number(slotCount) || 1));
  const safeIdx = Math.min(count - 1, Math.max(0, activeSlotIndex));
  const current = resolveSlotRecipe({ ...baseRecipe, slots }, safeIdx);

  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/75 p-3 dark:border-slate-800 dark:bg-slate-950/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <SlidersHorizontal className="h-3.5 w-3.5 text-purple-600" />
          <span>{isArabic ? 'حركة وانتقال وفلتر كل لقطة' : 'Per-Clip Motion, Transition & Filter'}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onAutoMix}
            className="inline-flex items-center gap-1 rounded-full border border-purple-300 bg-purple-50 px-2.5 py-1 text-[10px] font-bold text-purple-700 hover:bg-purple-100 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-200"
          >
            <Shuffle className="h-3 w-3" />
            {isArabic ? 'تنويع تلقائي' : 'Auto-Mix'}
          </button>
          <button
            type="button"
            onClick={() => onApplyToAll(current)}
            className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            {isArabic ? 'تطبيق على الكل' : 'Apply All'}
          </button>
        </div>
      </div>

      {/* Slot selector pills */}
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: count }, (_, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => onSelectSlot(idx)}
            className={cn(
              'rounded-full px-2.5 py-1 text-[11px] font-bold transition',
              idx === safeIdx
                ? 'bg-purple-600 text-white shadow-sm'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
            )}
          >
            {isArabic ? `لقطة ${idx + 1}` : `Clip ${idx + 1}`}
          </button>
        ))}
      </div>

      {/* Per-slot controls */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500">{isArabic ? 'الفلتر' : 'Filter'}</span>
          <select
            value={current.filter_preset}
            onChange={(e) => onUpdateSlot(safeIdx, { filter_preset: e.target.value })}
            className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
          >
            {FILTER_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.fallbackLabel}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500">{isArabic ? 'الحركة' : 'Motion'}</span>
          <select
            value={current.motion}
            onChange={(e) => onUpdateSlot(safeIdx, { motion: e.target.value })}
            className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
          >
            {MOTION_PRESETS.map((m) => (
              <option key={m.id} value={m.id}>
                {isArabic ? m.labelAr : m.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500">
            {isArabic ? 'سرعة الحركة' : 'Motion Speed'}
          </span>
          <select
            value={String(current.motion_speed)}
            onChange={(e) => onUpdateSlot(safeIdx, { motion_speed: Number(e.target.value) })}
            className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
          >
            {MOTION_SPEED_OPTIONS.map((sp) => (
              <option key={sp} value={String(sp)}>
                {sp}x
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-bold text-slate-500">
            {isArabic ? 'الانتقال للدخول' : 'Transition In'}
          </span>
          <select
            value={current.transition}
            onChange={(e) => onUpdateSlot(safeIdx, { transition: e.target.value })}
            className="w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
          >
            {TRANSITION_PRESETS.map((tr) => (
              <option key={tr.id} value={tr.id}>
                {isArabic ? tr.labelAr : tr.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

function AudioSelectorPanel({
  title,
  audioTracks,
  selectedAudioId,
  onSelectLibraryTrack,
  customAudioFile,
  onUploadCustomAudio,
  onClearCustomAudio,
  audioMuted,
  onToggleMute,
  isArabic,
}) {
  const audioInputRef = useRef(null);
  const hasAnyAudio = Boolean(customAudioFile || selectedAudioId);

  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Music2 className="h-3.5 w-3.5 text-purple-600" />
          <span>{title}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {hasAnyAudio && (
            <button
              type="button"
              onClick={onToggleMute}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition',
                audioMuted
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-emerald-100 text-emerald-700'
              )}
            >
              {audioMuted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
              {audioMuted
                ? isArabic ? 'مكتوم' : 'Muted'
                : isArabic ? 'يعمل' : 'Playing'}
            </button>
          )}
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-indigo-700"
          >
            <Upload className="h-3 w-3" />
            {isArabic ? 'رفع مقطع صوت' : 'Upload Audio'}
          </button>
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onUploadCustomAudio(f);
            }}
          />
        </div>
      </div>

      {customAudioFile ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-[11px] font-semibold text-indigo-900 dark:border-indigo-700/60 dark:bg-indigo-950/50 dark:text-indigo-200">
          <span className="truncate">🎵 {customAudioFile.name}</span>
          <button
            type="button"
            onClick={onClearCustomAudio}
            className="rounded-full p-0.5 text-indigo-600 hover:bg-indigo-200/60 dark:text-indigo-300"
            aria-label={isArabic ? 'إزالة الصوت' : 'Remove audio'}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <select
          value={selectedAudioId}
          onChange={(e) => onSelectLibraryTrack(e.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="">{isArabic ? 'بدون موسيقى' : 'No music'}</option>
          {audioTracks.map((tr) => (
            <option key={tr.id} value={tr.id}>
              {(isArabic && tr.title_ar) || tr.title} — {tr.artist_name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function makeDefaultCreateForm(isArabic) {
  return {
    title: '',
    description: '',
    category: 'trending',
    aspect_ratio: '9:16',
    duration_sec: 12,
    slot_count: 3,
    visibility: 'private',
    filter_preset: 'vivid',
    frame_style: 'royal_gold',
    motion: 'zoom_in',
    motion_speed: 1,
    transition: 'shatter',
    gradient: TEMPLATE_GRADIENTS[0].value,
    headline_text: isArabic ? 'لحظتي المميزة ✨' : 'My Special Moment ✨',
    subtitle_text: 'FAMO',
    text_color: '#ffffff',
    text_style: 'glass',
  };
}

function upsertSlotList(prevSlots, slotCount, baseRecipe, slotIdx, patch) {
  const count = Math.min(8, Math.max(1, Number(slotCount) || 1));
  const next = Array.from({ length: count }, (_, i) => {
    const existing =
      (Array.isArray(prevSlots) ? prevSlots.find((s) => s.index === i) || prevSlots[i] : null) || {};
    return {
      index: i,
      filter_preset: existing.filter_preset || baseRecipe.filter_preset || 'none',
      motion: existing.motion || baseRecipe.motion || 'zoom_in',
      motion_speed: existing.motion_speed ?? baseRecipe.motion_speed ?? 1,
      transition: existing.transition || baseRecipe.transition || 'fade',
    };
  });
  if (slotIdx >= 0 && slotIdx < count) {
    next[slotIdx] = { ...next[slotIdx], ...patch, index: slotIdx };
  }
  return next;
}

export default function TemplateStudioModal({
  open,
  onOpenChange,
  initialTemplateId = null,
  onApply,
}) {
  const { i18n } = useTranslation();
  const isArabic = String(i18n.language || '').startsWith('ar');
  const isRtl = typeof i18n.dir === 'function' ? i18n.dir() === 'rtl' : isArabic;
  const { toast } = useToast();

  const [tab, setTab] = useState('discover'); // 'discover' | 'apply' | 'create' | 'contest'
  const [scope, setScope] = useState('discover'); // 'discover' | 'official' | 'community' | 'mine'
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [templates, setTemplates] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  // Shared preview playback + audible music
  const previewAudioRef = useRef(null);
  const [previewPlaying, setPreviewPlaying] = useState(true);
  const [audioMuted, setAudioMuted] = useState(false);
  const [seekSignal, setSeekSignal] = useState(null);

  // Apply tab state
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [slotFiles, setSlotFiles] = useState([]);
  const [applySlots, setApplySlots] = useState([]);
  const [applyActiveSlot, setApplyActiveSlot] = useState(0);
  const [applyShowClipEditor, setApplyShowClipEditor] = useState(false);
  const [textOverrides, setTextOverrides] = useState({});
  const [audioTracks, setAudioTracks] = useState([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [customAudioFile, setCustomAudioFile] = useState(null);
  const [customAudioUrl, setCustomAudioUrl] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const exportAbortRef = useRef(null);
  const fileInputRef = useRef(null);

  // Create tab state
  const [createForm, setCreateForm] = useState(() => makeDefaultCreateForm(isArabic));
  const [createSlots, setCreateSlots] = useState(() => buildVariedSlots(3));
  const [createActiveSlot, setCreateActiveSlot] = useState(0);
  const [createSlotFiles, setCreateSlotFiles] = useState([]);
  const [createSelectedAudioId, setCreateSelectedAudioId] = useState('');
  const [createCustomAudioFile, setCreateCustomAudioFile] = useState(null);
  const [createCustomAudioUrl, setCreateCustomAudioUrl] = useState(null);
  const [creating, setCreating] = useState(false);
  const createFileInputRef = useRef(null);

  // Contest state
  const [contestMonth, setContestMonth] = useState(() => getCurrentContestMonth());
  const [contestEntries, setContestEntries] = useState([]);
  const [loadingContest, setLoadingContest] = useState(false);

  // Manage object URLs cleanly
  const replaceApplyAudioFile = useCallback((file) => {
    setCustomAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
    setCustomAudioFile(file || null);
    if (file) {
      setSelectedAudioId('');
      setAudioMuted(false);
      setPreviewPlaying(true);
    }
  }, []);

  const replaceCreateAudioFile = useCallback((file) => {
    setCreateCustomAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
    setCreateCustomAudioFile(file || null);
    if (file) {
      setCreateSelectedAudioId('');
      setAudioMuted(false);
      setPreviewPlaying(true);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    };
  }, [customAudioUrl]);

  useEffect(() => {
    return () => {
      if (createCustomAudioUrl) URL.revokeObjectURL(createCustomAudioUrl);
    };
  }, [createCustomAudioUrl]);

  const activeAudioSource = useMemo(() => {
    if (tab === 'apply') {
      if (customAudioUrl) return { url: customAudioUrl, label: customAudioFile?.name || 'Custom Audio' };
      const track = audioTracks.find((a) => a.id === selectedAudioId);
      if (track?.audio_url) {
        return { url: track.audio_url, label: (isArabic && track.title_ar) || track.title };
      }
      return null;
    }
    if (tab === 'create') {
      if (createCustomAudioUrl) {
        return { url: createCustomAudioUrl, label: createCustomAudioFile?.name || 'Custom Audio' };
      }
      const track = audioTracks.find((a) => a.id === createSelectedAudioId);
      if (track?.audio_url) {
        return { url: track.audio_url, label: (isArabic && track.title_ar) || track.title };
      }
      return null;
    }
    return null;
  }, [
    tab,
    customAudioUrl,
    customAudioFile,
    selectedAudioId,
    createCustomAudioUrl,
    createCustomAudioFile,
    createSelectedAudioId,
    audioTracks,
    isArabic,
  ]);

  const triggerPreviewAudioPlay = useCallback((explicitUrl = null) => {
    const el = previewAudioRef.current;
    if (!el) return;
    if (explicitUrl && el.src !== explicitUrl) {
      el.src = explicitUrl;
    }
    el.muted = false;
    el.volume = 0.85;
    void el.play().catch(() => {});
  }, []);

  // Sync live <audio> playback with active tab, play state, mute state & export
  useEffect(() => {
    const el = previewAudioRef.current;
    if (!el) return;

    const shouldPlay =
      open &&
      (tab === 'apply' || tab === 'create') &&
      previewPlaying &&
      !exporting &&
      Boolean(activeAudioSource?.url);

    if (!activeAudioSource?.url) {
      el.pause();
      if (el.getAttribute('src')) el.removeAttribute('src');
      return;
    }

    if (el.getAttribute('src') !== activeAudioSource.url) {
      el.src = activeAudioSource.url;
      el.load();
    }

    el.muted = audioMuted;
    el.volume = 0.85;

    if (shouldPlay) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [open, tab, previewPlaying, audioMuted, exporting, activeAudioSource?.url]);

  const selectTemplateForApply = useCallback(
    (tpl, options = {}) => {
      if (!tpl) return;
      setSelectedTemplate(tpl);
      if (options.initialFiles) {
        setSlotFiles([...options.initialFiles]);
      } else {
        setSlotFiles((prev) => prev);
      }
      const count = Math.max(1, Number(tpl.slot_count) || 1);
      setApplySlots(
        Array.from({ length: count }, (_, idx) => resolveSlotRecipe(tpl.recipe, idx))
      );
      setApplyActiveSlot(0);
      setApplyShowClipEditor(false);

      const initialTexts = {};
      (tpl.recipe?.text_layers || []).forEach((layer) => {
        initialTexts[layer.id] = getLayerDefaultText(layer, isArabic);
      });
      setTextOverrides(initialTexts);

      if (options.initialCustomAudioFile) {
        replaceApplyAudioFile(options.initialCustomAudioFile);
      } else if (!customAudioFile) {
        setSelectedAudioId(
          (prev) => options.initialAudioId || prev || tpl.recipe?.default_audio_track_id || ''
        );
      }
      setPreviewPlaying(true);
      setSeekSignal({ timeSec: 0, token: Date.now() });
      setTab('apply');
    },
    [isArabic, customAudioFile, replaceApplyAudioFile]
  );

  const loadTemplates = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listStudioTemplates({ scope, category, search, limit: 50 });
      setTemplates(list);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'تعذر تحميل القوالب' : 'Could not load templates',
        description: err?.message,
      });
    } finally {
      setLoadingList(false);
    }
  }, [scope, category, search, toast, isArabic]);

  const loadContest = useCallback(async () => {
    setLoadingContest(true);
    try {
      const res = await getMonthlyTemplateContestLeaderboard(contestMonth, 20);
      setContestEntries(res.entries || []);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'تعذر تحميل لوحة المسابقة' : 'Could not load contest leaderboard',
        description: err?.message,
      });
    } finally {
      setLoadingContest(false);
    }
  }, [contestMonth, toast, isArabic]);

  useEffect(() => {
    if (!open) return;
    void loadTemplates();
  }, [open, loadTemplates]);

  useEffect(() => {
    if (!open || tab !== 'contest') return;
    void loadContest();
  }, [open, tab, loadContest]);

  useEffect(() => {
    if (!open) return;
    supabase
      .from('platform_audio_tracks')
      .select('id, title, title_ar, artist_name, audio_url, duration_sec')
      .eq('is_active', true)
      .eq('is_muted_dmca', false)
      .eq('allowed_in_posts', true)
      .order('usage_count', { ascending: false })
      .limit(25)
      .then(({ data }) => {
        if (Array.isArray(data)) setAudioTracks(data);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open || !initialTemplateId) return;
    let alive = true;
    getStudioTemplate(initialTemplateId)
      .then((tpl) => {
        if (alive && tpl) selectTemplateForApply(tpl);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, initialTemplateId, selectTemplateForApply]);

  const effectiveApplyTemplate = useMemo(() => {
    if (!selectedTemplate) return null;
    return {
      ...selectedTemplate,
      recipe: {
        ...selectedTemplate.recipe,
        slots: applySlots,
      },
    };
  }, [selectedTemplate, applySlots]);

  const previewCreateTemplate = useMemo(() => {
    const slotCount = Math.min(8, Math.max(1, Number(createForm.slot_count) || 1));
    const durationSec = Math.min(60, Math.max(4, Number(createForm.duration_sec) || 12));
    return {
      id: 'draft-preview',
      title: createForm.title || 'Preview',
      title_ar: isArabic ? createForm.title || 'معاينة' : null,
      category: createForm.category,
      aspect_ratio: createForm.aspect_ratio,
      duration_sec: durationSec,
      slot_count: slotCount,
      recipe: {
        gradient: createForm.gradient,
        filter_preset: createForm.filter_preset,
        frame_style: createForm.frame_style,
        motion: createForm.motion,
        motion_speed: Number(createForm.motion_speed) || 1,
        transition: createForm.transition,
        default_audio_track_id: createSelectedAudioId || null,
        slots: createSlots.slice(0, slotCount),
        text_layers: [
          ...(createForm.headline_text.trim()
            ? [
                {
                  id: 't1',
                  text: createForm.headline_text,
                  text_en: isArabic ? null : createForm.headline_text,
                  x: 0.5,
                  y: 0.18,
                  size: 0.064,
                  color: createForm.text_color,
                  stylePreset: createForm.text_style,
                  start_sec: 0,
                  end_sec: durationSec,
                },
              ]
            : []),
          ...(createForm.subtitle_text.trim()
            ? [
                {
                  id: 't2',
                  text: createForm.subtitle_text,
                  text_en: isArabic ? null : createForm.subtitle_text,
                  x: 0.5,
                  y: 0.84,
                  size: 0.046,
                  color: '#ffffff',
                  stylePreset: 'glass',
                  start_sec: 0.8,
                  end_sec: durationSec,
                },
              ]
            : []),
        ],
      },
    };
  }, [createForm, createSlots, createSelectedAudioId, isArabic]);

  const handleFilesSelected = (ev) => {
    const picked = Array.from(ev.target.files || []).filter(Boolean);
    ev.target.value = '';
    if (!picked.length || !selectedTemplate) return;
    const maxSlots = Math.max(1, selectedTemplate.slot_count || 1);
    setSlotFiles((prev) => [...prev, ...picked].slice(0, maxSlots));
  };

  const handleCreateFilesSelected = (ev) => {
    const picked = Array.from(ev.target.files || []).filter(Boolean);
    ev.target.value = '';
    if (!picked.length) return;
    const maxSlots = Math.min(8, Math.max(1, Number(createForm.slot_count) || 1));
    setCreateSlotFiles((prev) => [...prev, ...picked].slice(0, maxSlots));
  };

  const jumpPreviewToSlot = (durationSec, slotCount, slotIdx) => {
    const count = Math.max(1, Number(slotCount) || 1);
    const slotDur = Math.max(4, Number(durationSec) || 12) / count;
    setSeekSignal({ timeSec: slotIdx * slotDur + 0.05, token: Date.now() });
    setPreviewPlaying(true);
  };

  const handleExportAndApply = async () => {
    if (!effectiveApplyTemplate || exporting) return;
    setExporting(true);
    setExportProgress(0);
    previewAudioRef.current?.pause();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const audioTrack = customAudioUrl
        ? null
        : audioTracks.find((a) => a.id === selectedAudioId) || null;
      const result = await exportTemplateVideo({
        template: effectiveApplyTemplate,
        slotFiles,
        textOverrides,
        audioTrack,
        customAudioUrl,
        onProgress: setExportProgress,
        signal: controller.signal,
      });

      toast({
        title: isArabic ? 'تم تجهيز الفيديو بالقالب ✨' : 'Template video ready ✨',
        description: isArabic
          ? 'يمكنك إضافة الوصف والنشر الآن.'
          : 'Add your caption and publish now.',
      });

      await onApply?.({
        file: result.file,
        template: effectiveApplyTemplate,
        durationSeconds: result.durationSeconds,
        audioTrack: audioTrack || (customAudioFile ? { audio_url: customAudioUrl, title: customAudioFile.name } : null),
      });
      onOpenChange?.(false);
    } catch (err) {
      if (err?.message !== 'export_cancelled') {
        toast({
          variant: 'destructive',
          title: isArabic ? 'فشل تجهيز الفيديو' : 'Failed to export video',
          description: err?.message,
        });
      }
    } finally {
      exportAbortRef.current = null;
      setExporting(false);
      setExportProgress(0);
    }
  };

  const handleCreateTemplate = async (e) => {
    e.preventDefault();
    if (creating) return;
    const titleVal = createForm.title.trim();
    if (!titleVal) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'اكتب اسم القالب أولاً' : 'Enter a template name first',
      });
      return;
    }

    setCreating(true);
    try {
      const slotCount = Math.min(8, Math.max(1, Number(createForm.slot_count) || 1));
      const res = await createUserStudioTemplate({
        title: titleVal,
        title_ar: isArabic ? titleVal : null,
        description: createForm.description,
        description_ar: isArabic ? createForm.description : null,
        category: createForm.category,
        aspect_ratio: createForm.aspect_ratio,
        duration_sec: Number(createForm.duration_sec) || 12,
        slot_count: slotCount,
        visibility: createForm.visibility,
        preview_accent: createForm.gradient,
        recipe: previewCreateTemplate.recipe,
      });
      if (!res?.success) {
        throw new Error(res?.error || 'failed');
      }

      toast({
        title:
          createForm.visibility === 'public'
            ? isArabic
              ? 'تم إرسال قالبك للمراجعة الإدارية 📨'
              : 'Template submitted for admin review 📨'
            : isArabic
              ? 'تم حفظ قالبك الخاص بنجاح 🔒'
              : 'Private template saved 🔒',
        description:
          createForm.visibility === 'public'
            ? isArabic
              ? `بعد الموافقة يدخل تلقائياً مسابقة شهر ${res.contest_month}.`
              : `Once approved, it enters the ${res.contest_month} contest.`
            : undefined,
      });

      const carryFiles = [...createSlotFiles];
      const carryAudioFile = createCustomAudioFile;
      const carryAudioId = createSelectedAudioId;

      setCreateForm(makeDefaultCreateForm(isArabic));
      setCreateSlots(buildVariedSlots(3));
      setCreateActiveSlot(0);
      setCreateSlotFiles([]);
      setCreateSelectedAudioId('');
      replaceCreateAudioFile(null);
      setScope('mine');

      if (res.template) {
        selectTemplateForApply(res.template, {
          initialFiles: carryFiles,
          initialCustomAudioFile: carryAudioFile,
          initialAudioId: carryAudioId,
        });
      } else {
        setTab('discover');
        void loadTemplates();
      }
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'تعذر حفظ القالب' : 'Failed to save template',
        description: err?.message,
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteTemplate = async (tpl, ev) => {
    ev.stopPropagation();
    try {
      const res = await deleteUserStudioTemplate(tpl.id);
      if (res?.success) {
        toast({ title: isArabic ? 'تم حذف القالب' : 'Template deleted' });
        setTemplates((prev) => prev.filter((item) => item.id !== tpl.id));
        if (selectedTemplate?.id === tpl.id) {
          setSelectedTemplate(null);
          setTab('discover');
        }
      }
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isArabic ? 'تعذر الحذف' : 'Could not delete',
        description: err?.message,
      });
    }
  };

  if (!open) return null;

  const modal = (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isArabic ? 'استوديو قوالب الفيديو' : 'Video Templates Studio'}
    >
      {/* Hidden shared preview audio player synced with canvas */}
      <audio ref={previewAudioRef} loop playsInline preload="auto" className="hidden" />

      <div className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-600 via-purple-600 to-indigo-600 text-white shadow">
              <Film className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-extrabold sm:text-base">
                {isArabic ? 'قوالب الفيديو الجاهزة' : 'Ready-Made Video Templates'}
              </h2>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {isArabic
                  ? 'جميع القوالب الرسمية مجانية حالياً · اصنع قالبك ونافس في مسابقة الشهر'
                  : 'All official templates are currently free · Create your own & join the monthly contest'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={() => {
              previewAudioRef.current?.pause();
              onOpenChange?.(false);
            }}
            className="rounded-full p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
            aria-label={isArabic ? 'إغلاق' : 'Close'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-4 gap-1 border-b border-slate-200 bg-slate-50 p-1.5 dark:border-slate-800 dark:bg-slate-950/60 sm:px-4">
          {[
            { id: 'discover', label: isArabic ? 'استكشاف' : 'Discover', icon: Sparkles },
            { id: 'apply', label: isArabic ? 'تطبيق القالب' : 'Apply', icon: Film, disabled: !selectedTemplate },
            { id: 'create', label: isArabic ? 'اصنع قالبك' : 'Create', icon: Plus },
            { id: 'contest', label: isArabic ? 'مسابقة الشهر' : 'Contest', icon: Trophy },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled || exporting}
                onClick={() => setTab(item.id)}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-[11px] font-bold transition sm:text-xs',
                  active
                    ? 'bg-white text-purple-700 shadow-sm ring-1 ring-purple-200 dark:bg-slate-800 dark:text-purple-300 dark:ring-purple-500/40'
                    : 'text-slate-600 hover:bg-white/60 dark:text-slate-400 dark:hover:bg-slate-800/50',
                  item.disabled && 'cursor-not-allowed opacity-40'
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5">
          {/* DISCOVER TAB */}
          {tab === 'discover' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'discover', label: isArabic ? 'الكل' : 'All' },
                    { id: 'official', label: isArabic ? 'رسمية' : 'Official' },
                    { id: 'community', label: isArabic ? 'المجتمع' : 'Community' },
                    { id: 'mine', label: isArabic ? 'قوالبي' : 'My Templates' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setScope(s.id)}
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-bold transition',
                        scope === s.id
                          ? 'bg-purple-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 start-2.5" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={isArabic ? 'ابحث عن قالب...' : 'Search templates...'}
                    className="w-full rounded-full border border-slate-200 bg-slate-50 py-1.5 text-xs ps-8 pe-3 focus:border-purple-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                      category === cat.id
                        ? 'border-purple-500 bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    )}
                  >
                    <span>{cat.icon}</span>
                    <span>{isArabic ? cat.labelAr : cat.label}</span>
                  </button>
                ))}
              </div>

              {loadingList ? (
                <div className="flex items-center justify-center py-12 text-slate-500">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : templates.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
                  {scope === 'mine'
                    ? isArabic
                      ? 'لم تنشئ أي قالب بعد — اضغط "اصنع قالبك" للبدء!'
                      : 'No personal templates yet — click "Create" to build your first!'
                    : isArabic
                      ? 'لا توجد قوالب مطابقة حالياً.'
                      : 'No matching templates found.'}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      onClick={() => selectTemplateForApply(tpl)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && selectTemplateForApply(tpl)}
                      className="group relative cursor-pointer overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-start transition hover:-translate-y-0.5 hover:border-purple-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-950"
                    >
                      <TemplateCardThumb template={tpl} isArabic={isArabic} />
                      {scope === 'mine' && (
                        <div className="mt-1.5 flex items-center justify-between gap-1 px-1">
                          <span
                            className={cn(
                              'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold',
                              tpl.moderation_status === 'pending'
                                ? 'bg-amber-100 text-amber-800'
                                : tpl.moderation_status === 'rejected'
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-100 text-emerald-700'
                            )}
                          >
                            {tpl.moderation_status === 'pending' && <Clock className="h-2.5 w-2.5" />}
                            {tpl.moderation_status === 'approved' && <CheckCircle2 className="h-2.5 w-2.5" />}
                            {tpl.visibility === 'private'
                              ? isArabic ? 'خاص' : 'Private'
                              : tpl.moderation_status === 'pending'
                                ? isArabic ? 'قيد المراجعة' : 'Pending'
                                : tpl.moderation_status === 'rejected'
                                  ? isArabic ? 'مرفوض' : 'Rejected'
                                  : isArabic ? 'عام' : 'Public'}
                          </span>
                          <button
                            type="button"
                            onClick={(ev) => handleDeleteTemplate(tpl, ev)}
                            className="rounded-full p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label={isArabic ? 'حذف القالب' : 'Delete template'}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* APPLY TAB */}
          {tab === 'apply' && effectiveApplyTemplate && (
            <div className="grid gap-5 md:grid-cols-[290px_1fr]">
              <div className="space-y-2">
                <LiveTemplateCanvas
                  template={effectiveApplyTemplate}
                  slotFiles={slotFiles}
                  textOverrides={textOverrides}
                  isArabic={isArabic}
                  playing={previewPlaying && !exporting}
                  onTogglePlay={() => setPreviewPlaying((p) => !p)}
                  hasAudio={Boolean(activeAudioSource?.url)}
                  audioLabel={activeAudioSource?.label || ''}
                  audioMuted={audioMuted}
                  onToggleMute={() => setAudioMuted((m) => !m)}
                  seekSignal={seekSignal}
                  className="max-w-[260px]"
                />
                <div className="text-center text-[11px] text-slate-500">
                  {getTemplateDisplayDescription(effectiveApplyTemplate, isArabic)}
                </div>
              </div>

              <div className="space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold">
                      {getTemplateDisplayTitle(effectiveApplyTemplate, isArabic)}
                    </h3>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                      <span>{effectiveApplyTemplate.aspect_ratio}</span>
                      <span>·</span>
                      <span>{effectiveApplyTemplate.duration_sec}s</span>
                      <span>·</span>
                      <span>
                        {effectiveApplyTemplate.slot_count} {isArabic ? 'لقطات' : 'clips'}
                      </span>
                      {effectiveApplyTemplate.creator_name && !effectiveApplyTemplate.is_official && (
                        <>
                          <span>·</span>
                          <span>{effectiveApplyTemplate.creator_name}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('discover')}
                    className="rounded-full border border-slate-200 px-3 py-1 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                  >
                    {isArabic ? 'تغيير القالب' : 'Change'}
                  </button>
                </div>

                {/* Slot files */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">
                      {isArabic
                        ? `1. أضف صورك أو فيديوهاتك (${slotFiles.length}/${effectiveApplyTemplate.slot_count})`
                        : `1. Add your photos or videos (${slotFiles.length}/${effectiveApplyTemplate.slot_count})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-full bg-purple-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-purple-700"
                    >
                      <Upload className="h-3 w-3" />
                      {isArabic ? 'اختر ملفات' : 'Choose Files'}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      multiple
                      className="hidden"
                      onChange={handleFilesSelected}
                    />
                  </div>
                  {slotFiles.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      {isArabic
                        ? 'تظهر حالياً صور المعاينة الافتراضية حتى تضيف صورك أو مقاطعك.'
                        : 'Sample preview photos are shown until you upload your own photos or clips.'}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {slotFiles.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
                        >
                          <span className="font-bold text-purple-600">#{idx + 1}</span>
                          <span className="max-w-[120px] truncate">{f.name}</span>
                          <button
                            type="button"
                            onClick={() => setSlotFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Collapsible Per-Clip customization */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setApplyShowClipEditor((v) => !v)}
                    className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-purple-600" />
                      {isArabic
                        ? 'تخصيص كل لقطة (الحركة · السرعة · الفلتر · الانتقال)'
                        : 'Customize Each Clip (Motion · Speed · Filter · Transition)'}
                    </span>
                    {applyShowClipEditor ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </button>
                  {applyShowClipEditor && (
                    <SlotEffectsEditor
                      slotCount={effectiveApplyTemplate.slot_count}
                      activeSlotIndex={applyActiveSlot}
                      onSelectSlot={(idx) => {
                        setApplyActiveSlot(idx);
                        jumpPreviewToSlot(
                          effectiveApplyTemplate.duration_sec,
                          effectiveApplyTemplate.slot_count,
                          idx
                        );
                      }}
                      slots={applySlots}
                      baseRecipe={effectiveApplyTemplate.recipe}
                      onUpdateSlot={(idx, patch) => {
                        setApplySlots((prev) =>
                          upsertSlotList(prev, effectiveApplyTemplate.slot_count, effectiveApplyTemplate.recipe, idx, patch)
                        );
                        jumpPreviewToSlot(
                          effectiveApplyTemplate.duration_sec,
                          effectiveApplyTemplate.slot_count,
                          idx
                        );
                      }}
                      onAutoMix={() => {
                        setApplySlots(buildVariedSlots(effectiveApplyTemplate.slot_count, effectiveApplyTemplate.recipe));
                        setSeekSignal({ timeSec: 0, token: Date.now() });
                      }}
                      onApplyToAll={(cfg) => {
                        setApplySlots(
                          Array.from({ length: effectiveApplyTemplate.slot_count }, (_, i) => ({
                            ...cfg,
                            index: i,
                          }))
                        );
                      }}
                      isArabic={isArabic}
                    />
                  )}
                </div>

                {/* Editable text layers */}
                {(effectiveApplyTemplate.recipe?.text_layers || []).length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                    <div className="text-xs font-bold">
                      {isArabic ? '2. عدّل نصوص القالب' : '2. Edit template text'}
                    </div>
                    {(effectiveApplyTemplate.recipe.text_layers || []).map((layer) => (
                      <label key={layer.id} className="block space-y-1">
                        <span className="text-[11px] font-medium text-slate-500">
                          {isArabic ? layer.label_ar || layer.label : layer.label}
                        </span>
                        <input
                          value={textOverrides[layer.id] ?? ''}
                          onChange={(e) =>
                            setTextOverrides((prev) => ({ ...prev, [layer.id]: e.target.value }))
                          }
                          maxLength={120}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium focus:border-purple-400 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                        />
                      </label>
                    ))}
                  </div>
                )}

                {/* Audio Picker + Custom Audio Upload */}
                <AudioSelectorPanel
                  title={isArabic ? '3. موسيقى أو مقطع صوت (مسموع في المعاينة)' : '3. Music or audio clip (audible in preview)'}
                  audioTracks={audioTracks}
                  selectedAudioId={selectedAudioId}
                  onSelectLibraryTrack={(id) => {
                    replaceApplyAudioFile(null);
                    setSelectedAudioId(id);
                    if (id) {
                      setAudioMuted(false);
                      setPreviewPlaying(true);
                      const tr = audioTracks.find((a) => a.id === id);
                      if (tr?.audio_url) triggerPreviewAudioPlay(tr.audio_url);
                    }
                  }}
                  customAudioFile={customAudioFile}
                  onUploadCustomAudio={(f) => replaceApplyAudioFile(f)}
                  onClearCustomAudio={() => replaceApplyAudioFile(null)}
                  audioMuted={audioMuted}
                  onToggleMute={() => setAudioMuted((m) => !m)}
                  isArabic={isArabic}
                />

                {/* Export Button */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={handleExportAndApply}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-indigo-600 px-5 py-3 text-sm font-extrabold text-white shadow-lg transition hover:opacity-95 disabled:opacity-70"
                  >
                    {exporting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>
                          {isArabic
                            ? `جاري إنتاج الفيديو... ${exportProgress}%`
                            : `Rendering video... ${exportProgress}%`}
                        </span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4" />
                        <span>{isArabic ? 'توليد الفيديو واستخدامه' : 'Generate & Use Video'}</span>
                      </>
                    )}
                  </button>
                  {exporting && (
                    <button
                      type="button"
                      onClick={() => exportAbortRef.current?.abort()}
                      className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                      {isArabic ? 'إلغاء' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* CREATE TAB */}
          {tab === 'create' && (
            <form onSubmit={handleCreateTemplate} className="grid gap-5 md:grid-cols-[260px_1fr]">
              <div className="space-y-2">
                <LiveTemplateCanvas
                  template={previewCreateTemplate}
                  slotFiles={createSlotFiles}
                  isArabic={isArabic}
                  playing={previewPlaying}
                  onTogglePlay={() => setPreviewPlaying((p) => !p)}
                  hasAudio={Boolean(activeAudioSource?.url)}
                  audioLabel={activeAudioSource?.label || ''}
                  audioMuted={audioMuted}
                  onToggleMute={() => setAudioMuted((m) => !m)}
                  seekSignal={seekSignal}
                  className="max-w-[240px]"
                />
                <p className="text-center text-[11px] text-slate-500">
                  {isArabic ? 'معاينة حية لقالبك الجديد' : 'Live preview of your template'}
                </p>
              </div>

              <div className="space-y-3">
                {/* Single Template Name field respecting app language */}
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold">
                    {isArabic ? 'اسم القالب *' : 'Template Name *'}
                  </span>
                  <input
                    value={createForm.title}
                    onChange={(e) => setCreateForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder={isArabic ? 'مثال: ريل الصيف الذهبي' : 'e.g. Golden Summer Reel'}
                    maxLength={80}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                </label>

                {/* Upload preview photos/clips inside Create tab */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">
                      {isArabic
                        ? `صور أو مقاطع المعاينة (${createSlotFiles.length}/${createForm.slot_count})`
                        : `Preview Photos / Videos (${createSlotFiles.length}/${createForm.slot_count})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => createFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-full bg-purple-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-purple-700"
                    >
                      <Upload className="h-3 w-3" />
                      {isArabic ? 'رفع صور / فيديو' : 'Upload Media'}
                    </button>
                    <input
                      ref={createFileInputRef}
                      type="file"
                      accept="image/*,video/*"
                      multiple
                      className="hidden"
                      onChange={handleCreateFilesSelected}
                    />
                  </div>
                  {createSlotFiles.length === 0 ? (
                    <p className="text-[11px] text-slate-500">
                      {isArabic
                        ? 'ارفع صورك أو مقاطعك لتجربة القالب عليها مباشرة قبل الحفظ.'
                        : 'Upload photos or clips to preview your template live before saving.'}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {createSlotFiles.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-900"
                        >
                          <span className="font-bold text-purple-600">#{idx + 1}</span>
                          <span className="max-w-[110px] truncate">{f.name}</span>
                          <button
                            type="button"
                            onClick={() => setCreateSlotFiles((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'التصنيف' : 'Category'}</span>
                    <select
                      value={createForm.category}
                      onChange={(e) => setCreateForm((f) => ({ ...f, category: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {TEMPLATE_CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                        <option key={c.id} value={c.id}>
                          {isArabic ? c.labelAr : c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'المدة (ث)' : 'Duration (s)'}</span>
                    <input
                      type="number"
                      min={4}
                      max={60}
                      value={createForm.duration_sec}
                      onChange={(e) => setCreateForm((f) => ({ ...f, duration_sec: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'عدد اللقطات' : 'Clips'}</span>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={createForm.slot_count}
                      onChange={(e) => {
                        const nextCount = Math.min(8, Math.max(1, Number(e.target.value) || 1));
                        setCreateForm((f) => ({ ...f, slot_count: nextCount }));
                        setCreateSlots((prev) => upsertSlotList(prev, nextCount, createForm, -1, {}));
                        setCreateActiveSlot((idx) => Math.min(idx, nextCount - 1));
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'المقاس' : 'Aspect'}</span>
                    <select
                      value={createForm.aspect_ratio}
                      onChange={(e) => setCreateForm((f) => ({ ...f, aspect_ratio: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="9:16">9:16</option>
                      <option value="1:1">1:1</option>
                      <option value="16:9">16:9</option>
                    </select>
                  </label>
                </div>

                {/* Frame + Gradient */}
                <div className="grid gap-2.5 sm:grid-cols-[180px_1fr]">
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'الإطار' : 'Frame'}</span>
                    <select
                      value={createForm.frame_style}
                      onChange={(e) => setCreateForm((f) => ({ ...f, frame_style: e.target.value }))}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {FRAME_STYLES.map((fs) => (
                        <option key={fs.id} value={fs.id}>
                          {isArabic ? fs.labelAr : fs.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'لون الخلفية' : 'Backdrop Gradient'}</span>
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      {TEMPLATE_GRADIENTS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setCreateForm((f) => ({ ...f, gradient: g.value }))}
                          style={{ background: g.value }}
                          className={cn(
                            'h-7 w-10 rounded-lg transition',
                            createForm.gradient === g.value
                              ? 'ring-2 ring-purple-600 ring-offset-2'
                              : 'opacity-80 hover:opacity-100'
                          )}
                          title={g.label}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Per-Clip Motion / Speed / Filter / Transition Editor */}
                <SlotEffectsEditor
                  slotCount={createForm.slot_count}
                  activeSlotIndex={createActiveSlot}
                  onSelectSlot={(idx) => {
                    setCreateActiveSlot(idx);
                    jumpPreviewToSlot(createForm.duration_sec, createForm.slot_count, idx);
                  }}
                  slots={createSlots}
                  baseRecipe={createForm}
                  onUpdateSlot={(idx, patch) => {
                    setCreateSlots((prev) =>
                      upsertSlotList(prev, createForm.slot_count, createForm, idx, patch)
                    );
                    jumpPreviewToSlot(createForm.duration_sec, createForm.slot_count, idx);
                  }}
                  onAutoMix={() => {
                    setCreateSlots(buildVariedSlots(createForm.slot_count, createForm));
                    setSeekSignal({ timeSec: 0, token: Date.now() });
                  }}
                  onApplyToAll={(cfg) => {
                    const count = Math.min(8, Math.max(1, Number(createForm.slot_count) || 1));
                    setCreateSlots(Array.from({ length: count }, (_, i) => ({ ...cfg, index: i })));
                    setCreateForm((f) => ({
                      ...f,
                      filter_preset: cfg.filter_preset,
                      motion: cfg.motion,
                      motion_speed: cfg.motion_speed,
                      transition: cfg.transition,
                    }));
                  }}
                  isArabic={isArabic}
                />

                {/* Audio Selector + Custom Audio Upload inside Create tab */}
                <AudioSelectorPanel
                  title={isArabic ? 'موسيقى أو مقطع صوت مع القالب' : 'Music or Audio Clip'}
                  audioTracks={audioTracks}
                  selectedAudioId={createSelectedAudioId}
                  onSelectLibraryTrack={(id) => {
                    replaceCreateAudioFile(null);
                    setCreateSelectedAudioId(id);
                    if (id) {
                      setAudioMuted(false);
                      setPreviewPlaying(true);
                      const tr = audioTracks.find((a) => a.id === id);
                      if (tr?.audio_url) triggerPreviewAudioPlay(tr.audio_url);
                    }
                  }}
                  customAudioFile={createCustomAudioFile}
                  onUploadCustomAudio={(f) => replaceCreateAudioFile(f)}
                  onClearCustomAudio={() => replaceCreateAudioFile(null)}
                  audioMuted={audioMuted}
                  onToggleMute={() => setAudioMuted((m) => !m)}
                  isArabic={isArabic}
                />

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'العنوان الافتراضي' : 'Default Headline'}</span>
                    <input
                      value={createForm.headline_text}
                      onChange={(e) => setCreateForm((f) => ({ ...f, headline_text: e.target.value }))}
                      maxLength={80}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-bold">{isArabic ? 'نص ختامي' : 'Default Subtitle'}</span>
                    <input
                      value={createForm.subtitle_text}
                      onChange={(e) => setCreateForm((f) => ({ ...f, subtitle_text: e.target.value }))}
                      maxLength={80}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                  </label>
                </div>

                {/* Visibility */}
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setCreateForm((f) => ({ ...f, visibility: 'private' }))}
                    className={cn(
                      'rounded-2xl border p-3 text-start transition',
                      createForm.visibility === 'private'
                        ? 'border-purple-600 bg-purple-50 dark:bg-purple-950/40'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Lock className="h-3.5 w-3.5 text-purple-600" />
                      <span>{isArabic ? 'قالب خاص لي فقط' : 'Private (only me)'}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {isArabic ? 'جاهز للاستخدام فوراً بدون مراجعة.' : 'Ready to use immediately without review.'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateForm((f) => ({ ...f, visibility: 'public' }))}
                    className={cn(
                      'rounded-2xl border p-3 text-start transition',
                      createForm.visibility === 'public'
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30'
                        : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Trophy className="h-3.5 w-3.5 text-amber-600" />
                      <span>{isArabic ? 'نشر عام للمجتمع والمسابقة' : 'Public (after review)'}</span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {isArabic
                        ? 'يظهر للجميع بعد موافقة الإدارة ويدخل مسابقة هذا الشهر.'
                        : 'Shared publicly after review & enters this month contest.'}
                    </p>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 px-5 py-3 text-sm font-extrabold text-white shadow hover:opacity-95 disabled:opacity-60"
                >
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  <span>
                    {createForm.visibility === 'public'
                      ? isArabic ? 'إرسال القالب للمراجعة الإدارية' : 'Submit Template for Review'
                      : isArabic ? 'حفظ القالب الخاص' : 'Save Private Template'}
                  </span>
                </button>
              </div>
            </form>
          )}

          {/* CONTEST TAB */}
          {tab === 'contest' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 via-yellow-50 to-orange-50 p-4 dark:border-amber-700/40 dark:from-amber-950/40 dark:via-slate-900 dark:to-orange-950/30">
                <div>
                  <div className="flex items-center gap-2 text-sm font-extrabold text-amber-900 dark:text-amber-200">
                    <Trophy className="h-5 w-5 text-amber-500" />
                    <span>
                      {isArabic ? 'مسابقة أكثر القوالب انتشاراً' : 'Monthly Most-Used Template Contest'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-amber-800/85 dark:text-amber-200/80">
                    {isArabic
                      ? 'المنافسة مفتوحة فقط لقوالب المجتمع المعتمدة والمصممة في نفس الشهر (حسابات الإدارة مستثناة).'
                      : 'Only approved community templates created in the selected month qualify (staff excluded).'}
                  </p>
                </div>
                <input
                  type="month"
                  value={contestMonth}
                  onChange={(e) => setContestMonth(e.target.value || getCurrentContestMonth())}
                  className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 dark:border-amber-700 dark:bg-slate-900 dark:text-white"
                />
              </div>

              {loadingContest ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
                </div>
              ) : contestEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
                  <p>
                    {isArabic
                      ? `لا توجد قوالب مجتمعية متنافسة في شهر ${contestMonth} بعد.`
                      : `No competing community templates for ${contestMonth} yet.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('create')}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isArabic ? 'كن أول متنافس هذا الشهر!' : 'Be the first contender!'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {contestEntries.map((entry) => (
                    <div
                      key={entry.template_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black',
                            entry.rank === 1
                              ? 'bg-amber-400 text-slate-950'
                              : entry.rank === 2
                                ? 'bg-slate-300 text-slate-900'
                                : entry.rank === 3
                                  ? 'bg-orange-300 text-slate-950'
                                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          )}
                        >
                          #{entry.rank}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold">
                            {isArabic ? entry.title_ar || entry.title : entry.title}
                          </div>
                          <div className="truncate text-[11px] text-slate-500">
                            {entry.creator_name || (isArabic ? 'مستخدم فامو' : 'FAMO Creator')} · {entry.contest_month}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2.5 py-1 text-purple-700 dark:bg-purple-950/60 dark:text-purple-200">
                            <Users className="h-3.5 w-3.5" />
                            {entry.unique_users_count}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-amber-700 dark:bg-amber-950/60 dark:text-amber-200">
                            <Flame className="h-3.5 w-3.5" />
                            {entry.month_uses_count}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            selectTemplateForApply({
                              ...entry,
                              id: entry.template_id,
                              visibility: 'public',
                              moderation_status: 'approved',
                            })
                          }
                          className="rounded-full bg-purple-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-purple-700"
                        >
                          {isArabic ? 'استخدم القالب' : 'Use'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
