import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlignVerticalJustifyCenter,
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Eye,
  EyeOff,
  Film,
  ImagePlus,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import CompositionLayoutPicker from '@/components/studio/CompositionLayoutPicker';
import { OVERLAY_COLORS } from '@/lib/postFilters';
import { MAX_TEXT_OVERLAYS } from '@/lib/studioService';
import {
  IMAGE_SHAPE_PRESETS,
  MAX_IMAGE_OVERLAYS,
  TEXT_STYLE_PRESETS,
  resolveTextStylePreset,
} from '@/lib/studioLayersEngine';
import { DEFAULT_COMPOSITION_CONFIG } from '@/lib/videoComposition';
import { formatDuration, probeVideo } from '@/lib/mediaProcessing';
import { cn } from '@/lib/utils';

const QUICK_EMOJIS = ['🔥', '✨', '❤️', '🎬', '👑', '💬', '📍', '🎉'];

const POSITIONS = [
  { id: 'top', y: 0.15, Icon: ArrowUpToLine, labelKey: 'studio.text.pos_top', fallback: 'Top' },
  { id: 'middle', y: 0.5, Icon: AlignVerticalJustifyCenter, labelKey: 'studio.text.pos_middle', fallback: 'Center' },
  { id: 'bottom', y: 0.82, Icon: ArrowDownToLine, labelKey: 'studio.text.pos_bottom', fallback: 'Bottom' },
];

function makeId(prefix = 'lyr') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export default function StudioOverlaysPanel({
  dark = false,
  allowVideoLayer = true,
  liveMode = false,
  defaultTab = 'images',
  // Image layers (+ PostUploader alias support)
  imageLayers = [],
  onImageLayersChange: onImageLayersChangeProp,
  onChangeImageLayers,
  selectedImageId = null,
  onSelectImage: onSelectImageProp,
  onSelectImageId,
  // Imported device video overlay OR post video comment (+ PostUploader alias support)
  videoOverlay: videoOverlayProp = null,
  customVideoOverlay = null,
  onVideoOverlayChange: onVideoOverlayChangeProp,
  onChangeCustomVideo,
  sourceVideoPost = null,
  compositionConfig = null,
  onCompositionChange: onCompositionChangeProp,
  onChangeCompositionConfig,
  // Live imported-video playback transport (+ PostUploader alias support)
  videoPlaying: videoPlayingProp,
  videoCurrentTime: videoCurrentTimeProp,
  videoDuration: videoDurationProp,
  importedVideoStatus = null,
  onToggleVideoPlay: onToggleVideoPlayProp,
  onToggleImportedVideoPlay,
  onRestartVideo: onRestartVideoProp,
  onRestartImportedVideo,
  onSeekVideo: onSeekVideoProp,
  onScrubImportedVideo,
  // Text overlays (+ PostUploader alias support)
  textOverlays = [],
  onTextOverlaysChange: onTextOverlaysChangeProp,
  onChangeTextOverlays,
  selectedTextId = null,
  onSelectText: onSelectTextProp,
  onSelectTextId,
}) {
  const { t } = useTranslation();
  const onImageLayersChange = onImageLayersChangeProp || onChangeImageLayers;
  const onSelectImage = onSelectImageProp || onSelectImageId;
  const videoOverlay = videoOverlayProp ?? customVideoOverlay;
  const onVideoOverlayChange = onVideoOverlayChangeProp || onChangeCustomVideo;
  const onCompositionChange = onCompositionChangeProp || onChangeCompositionConfig;
  const videoPlaying = videoPlayingProp ?? Boolean(importedVideoStatus?.playing);
  const videoCurrentTime = videoCurrentTimeProp ?? (Number(importedVideoStatus?.currentTime) || 0);
  const videoDuration = videoDurationProp ?? (Number(importedVideoStatus?.duration) || 0);
  const onToggleVideoPlay = onToggleVideoPlayProp || onToggleImportedVideoPlay;
  const onRestartVideo = onRestartVideoProp || onRestartImportedVideo;
  const onSeekVideo = onSeekVideoProp || onScrubImportedVideo;
  const onTextOverlaysChange = onTextOverlaysChangeProp || onChangeTextOverlays;
  const onSelectText = onSelectTextProp || onSelectTextId;

  const [tab, setTab] = useState(() => {
    if (defaultTab) return defaultTab;
    if (videoOverlay || sourceVideoPost) return 'video';
    if (imageLayers.length > 0) return 'images';
    return 'text';
  });

  const imgInputRef = useRef(null);
  const vidInputRef = useRef(null);
  const textInputRef = useRef(null);

  const selectedImage = imageLayers.find((l) => l.id === selectedImageId) || imageLayers[imageLayers.length - 1] || null;
  const visibleTexts = (textOverlays || []).filter(
    (o) => o.kind !== 'source_post' && o.kind !== 'comment_reply'
  );
  const selectedText = visibleTexts.find((o) => o.id === selectedTextId) || visibleTexts[visibleTexts.length - 1] || null;

  const updateImage = (id, patch) => {
    onImageLayersChange?.(imageLayers.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleImageUpload = (event) => {
    const files = Array.from(event.target.files || []).filter((f) => f.type.startsWith('image/'));
    event.target.value = '';
    if (!files.length) return;
    const remaining = Math.max(0, MAX_IMAGE_OVERLAYS - imageLayers.length);
    const picked = files.slice(0, remaining);
    if (!picked.length) return;

    const added = picked.map((f, idx) => {
      const id = makeId('img');
      const offset = ((imageLayers.length + idx) % 4) * 0.06;
      return {
        id,
        file: f,
        url: URL.createObjectURL(f),
        name: f.name || 'Image',
        x: Math.min(0.8, 0.32 + offset),
        y: Math.min(0.75, 0.3 + offset),
        scale: 0.34,
        opacity: 1,
        shape: f.type === 'image/png' ? 'free' : 'rounded',
        visible: true,
      };
    });
    const next = [...imageLayers, ...added];
    onImageLayersChange?.(next);
    onSelectImage?.(added[added.length - 1].id);
  };

  const removeImage = (id) => {
    const target = imageLayers.find((l) => l.id === id);
    if (target?.url && target.url.startsWith('blob:')) {
      URL.revokeObjectURL(target.url);
    }
    const next = imageLayers.filter((l) => l.id !== id);
    onImageLayersChange?.(next);
    if (selectedImageId === id) {
      onSelectImage?.(next[next.length - 1]?.id || null);
    }
  };

  const handleVideoUpload = async (event) => {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked || !picked.type.startsWith('video/')) return;
    if (videoOverlay?.url && videoOverlay.url.startsWith('blob:')) {
      URL.revokeObjectURL(videoOverlay.url);
    }
    const url = URL.createObjectURL(picked);
    let dur = 0;
    try {
      const info = await probeVideo(url);
      dur = Math.max(0, Number(info?.duration) || 0);
    } catch {
      dur = 0;
    }
    const baseComp = compositionConfig || DEFAULT_COMPOSITION_CONFIG;
    onVideoOverlayChange?.({
      id: makeId('vid'),
      file: picked,
      url,
      name: picked.name || 'Clip',
      duration: dur,
      startOffset: 0,
      layout: baseComp.layout || 'pip-tr',
      size: baseComp.size || 'md',
      customX: null,
      customY: null,
      sourceMuted: false,
      volume: 0.75,
      loop: true,
      visible: true,
    });
  };

  const clearVideoOverlay = () => {
    if (videoOverlay?.url && videoOverlay.url.startsWith('blob:')) {
      URL.revokeObjectURL(videoOverlay.url);
    }
    onVideoOverlayChange?.(null);
  };

  const updateText = (id, patch) => {
    onTextOverlaysChange?.(
      (textOverlays || []).map((o) => (o.id === id ? { ...o, ...patch } : o))
    );
  };

  const addTextLayer = (presetText = '', opts = {}) => {
    if (visibleTexts.length >= MAX_TEXT_OVERLAYS) return;
    const id = makeId('ov');
    const step = (visibleTexts.length % 4) * 0.07;
    const stylePreset = opts.stylePreset || 'glass';
    const nextItem = {
      id,
      text: presetText,
      x: opts.x ?? 0.5,
      y: Math.min(0.86, (opts.y ?? 0.45) + (opts.y ? 0 : step)),
      size: opts.size ?? 0.065,
      color: opts.color || '#ffffff',
      bold: true,
      bg: stylePreset !== 'classic',
      stylePreset,
      visible: true,
    };
    onTextOverlaysChange?.([...(textOverlays || []), nextItem]);
    onSelectText?.(id);
  };

  const removeTextLayer = (id) => {
    onTextOverlaysChange?.((textOverlays || []).filter((o) => o.id !== id));
    if (selectedTextId === id) {
      onSelectText?.(null);
    }
  };

  const activeVideoConfig = videoOverlay || compositionConfig || DEFAULT_COMPOSITION_CONFIG;
  const handleActiveVideoConfigChange = (nextCfg) => {
    if (videoOverlay) {
      onVideoOverlayChange?.({ ...videoOverlay, ...nextCfg });
    }
    onCompositionChange?.(nextCfg);
  };

  const hasAnyImportedVideo = Boolean(videoOverlay?.url || sourceVideoPost?.media_url);
  const effectiveDur = Math.max(1, Number(videoDuration || videoOverlay?.duration || 0) || 1);

  return (
    <div
      className={cn(
        'space-y-3 rounded-2xl p-2.5 text-xs',
        dark
          ? 'bg-slate-900/90 text-white border border-white/15'
          : 'bg-white text-slate-900 border border-indigo-100 shadow-sm'
      )}
    >
      {/* Top 3-Tab Switcher: Images | Imported Video | Text & Banners */}
      <div
        role="tablist"
        className={cn(
          'grid gap-1 rounded-xl p-1',
          allowVideoLayer ? 'grid-cols-3' : 'grid-cols-2',
          dark ? 'bg-white/10' : 'bg-slate-100'
        )}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'images'}
          onClick={() => setTab('images')}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition touch-manipulation cursor-pointer',
            tab === 'images'
              ? 'bg-indigo-600 text-white shadow'
              : dark
                ? 'text-white/80 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {t('studio_ai.layers.tab_images', { defaultValue: 'صور وملصقات' })}
            {imageLayers.length > 0 ? ` (${imageLayers.length})` : ''}
          </span>
        </button>

        {allowVideoLayer && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'video'}
            onClick={() => setTab('video')}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition touch-manipulation cursor-pointer',
              tab === 'video'
                ? 'bg-fuchsia-600 text-white shadow'
                : dark
                  ? 'text-white/80 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t('studio_ai.layers.tab_video', { defaultValue: 'فيديو مستورد' })}
              {hasAnyImportedVideo ? ' •' : ''}
            </span>
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'text'}
          onClick={() => setTab('text')}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-extrabold transition touch-manipulation cursor-pointer',
            tab === 'text'
              ? 'bg-amber-500 text-white shadow'
              : dark
                ? 'text-white/80 hover:text-white'
                : 'text-slate-600 hover:text-slate-900'
          )}
        >
          <Type className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {t('studio_ai.layers.tab_text', { defaultValue: 'نصوص وعناوين' })}
            {visibleTexts.length > 0 ? ` (${visibleTexts.length})` : ''}
          </span>
        </button>
      </div>

      {/* ===================== TAB 1: IMAGE OVERLAYS ===================== */}
      {tab === 'images' && (
        <div className="space-y-2.5">
          <input
            ref={imgInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleImageUpload}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={imageLayers.length >= MAX_IMAGE_OVERLAYS}
              onClick={() => imgInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow transition hover:bg-indigo-500 disabled:opacity-45 touch-manipulation cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {t('studio_ai.layers.add_image_btn', { defaultValue: 'رفع صورة فوق الفيديو' })}
              </span>
            </button>

            {imageLayers.map((imgLayer, idx) => (
              <button
                key={imgLayer.id}
                type="button"
                onClick={() => onSelectImage?.(imgLayer.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-bold transition cursor-pointer',
                  selectedImage?.id === imgLayer.id
                    ? 'border-indigo-400 bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-400'
                    : dark
                      ? 'border-white/15 bg-white/5 text-white/80'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                )}
              >
                <img
                  src={imgLayer.url}
                  alt=""
                  className="h-5 w-5 rounded object-cover"
                />
                <span>#{idx + 1}</span>
                {imgLayer.visible === false && <EyeOff className="h-3 w-3 opacity-70" />}
              </button>
            ))}
          </div>

          {!selectedImage ? (
            <p className={cn('text-[11px]', dark ? 'text-white/65' : 'text-slate-500')}>
              {t('studio_ai.layers.images_empty_hint', {
                defaultValue:
                  'أضف صوراً أو شعارات شفافة PNG أو لقطات شاشة وحركها بإصبعك مباشرة فوق الفيديو أثناء التصوير أو التحرير.',
              })}
            </p>
          ) : (
            <div
              className={cn(
                'space-y-2.5 rounded-xl border p-2.5',
                dark ? 'border-white/15 bg-black/40' : 'border-slate-200 bg-slate-50/80'
              )}
            >
              {/* Frame / Shape style + Show/Hide + Delete */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap gap-1">
                  {IMAGE_SHAPE_PRESETS.map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => updateImage(selectedImage.id, { shape: sh.id })}
                      className={cn(
                        'rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer',
                        selectedImage.shape === sh.id
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : dark
                            ? 'border-white/15 bg-white/10 text-white/80'
                            : 'border-slate-200 bg-white text-slate-700'
                      )}
                    >
                      {t(sh.labelKey, { defaultValue: sh.fallback })}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      updateImage(selectedImage.id, { visible: selectedImage.visible === false })
                    }
                    title={t('studio_ai.layers.toggle_visibility', {
                      defaultValue: 'إظهار / إخفاء الطبقة الآن',
                    })}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition cursor-pointer',
                      selectedImage.visible !== false
                        ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-400'
                        : 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                    )}
                  >
                    {selectedImage.visible !== false ? (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        {liveMode && (
                          <span>{t('studio_ai.layers.visible_on', { defaultValue: 'ظاهر' })}</span>
                        )}
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        {liveMode && (
                          <span>{t('studio_ai.layers.visible_off', { defaultValue: 'مخفي' })}</span>
                        )}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => removeImage(selectedImage.id)}
                    aria-label={t('studio_ai.layers.delete_layer', { defaultValue: 'حذف الطبقة' })}
                    className="rounded-lg bg-rose-500/20 p-1.5 text-rose-400 hover:bg-rose-500/35 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Interactive Scale (− / Slider / +) & Opacity */}
              <div className="space-y-2">
                <div className="space-y-1">
                  <span className="flex justify-between text-[11px] font-semibold opacity-85">
                    <span>{t('studio_ai.layers.size_label', { defaultValue: 'الحجم (Scale)' })}</span>
                    <span className="font-mono font-bold text-indigo-400">
                      {Math.round((selectedImage.scale ?? 0.36) * 100)}%
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateImage(selectedImage.id, {
                          scale: Number(Math.max(0.12, (selectedImage.scale ?? 0.36) - 0.05).toFixed(2)),
                        })
                      }
                      aria-label={t('studio_ai.layers.scale_down', { defaultValue: 'تصغير الطبقة' })}
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border cursor-pointer',
                        dark ? 'border-white/15 bg-white/10 text-white hover:bg-white/20' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      )}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="range"
                      min="0.12"
                      max="0.90"
                      step="0.02"
                      value={selectedImage.scale ?? 0.36}
                      onChange={(e) =>
                        updateImage(selectedImage.id, { scale: Number(e.target.value) })
                      }
                      className="h-1.5 w-full accent-indigo-500 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateImage(selectedImage.id, {
                          scale: Number(Math.min(0.9, (selectedImage.scale ?? 0.36) + 0.05).toFixed(2)),
                        })
                      }
                      aria-label={t('studio_ai.layers.scale_up', { defaultValue: 'تكبير الطبقة' })}
                      className={cn(
                        'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border cursor-pointer',
                        dark ? 'border-white/15 bg-white/10 text-white hover:bg-white/20' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      )}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="flex justify-between text-[11px] font-semibold opacity-85">
                    <span>{t('studio_ai.layers.opacity_label', { defaultValue: 'الشفافية' })}</span>
                    <span>{Math.round((selectedImage.opacity ?? 1) * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min="0.2"
                    max="1"
                    step="0.05"
                    value={selectedImage.opacity ?? 1}
                    onChange={(e) =>
                      updateImage(selectedImage.id, { opacity: Number(e.target.value) })
                    }
                    className="h-1.5 w-full accent-indigo-500 cursor-pointer"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 2: VIDEO OVERLAY / B-ROLL ===================== */}
      {tab === 'video' && allowVideoLayer && (
        <div className="space-y-2.5">
          <input
            ref={vidInputRef}
            type="file"
            accept="video/*"
            onChange={handleVideoUpload}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => vidInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600 px-3 py-1.5 text-xs font-bold text-white shadow transition hover:bg-fuchsia-500 touch-manipulation cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {videoOverlay
                  ? t('studio_ai.layers.replace_video_btn', { defaultValue: 'تغيير الفيديو المستورد' })
                  : t('studio_ai.layers.import_video_btn', { defaultValue: 'استيراد فيديو فوق المشهد' })}
              </span>
            </button>

            {videoOverlay && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onVideoOverlayChange?.({
                      ...videoOverlay,
                      visible: videoOverlay.visible === false,
                    })
                  }
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer',
                    videoOverlay.visible !== false
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-400'
                      : 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                  )}
                >
                  {videoOverlay.visible !== false ? (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>{t('studio_ai.layers.visible_on', { defaultValue: 'ظاهر' })}</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>{t('studio_ai.layers.visible_off', { defaultValue: 'مخفي' })}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={clearVideoOverlay}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-400 hover:bg-rose-500/35 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('common.delete', { defaultValue: 'حذف' })}</span>
                </button>
              </div>
            )}
          </div>

          {!hasAnyImportedVideo ? (
            <p className={cn('text-[11px]', dark ? 'text-white/65' : 'text-slate-500')}>
              {t('studio_ai.layers.video_empty_hint', {
                defaultValue:
                  'استورد أي فيديو من جهازك ليظهر كطبقة تفاعلية (PiP أو شاشة مقسومة) مع تحكم مستقل في الإيقاف والتشغيل والتقديم أثناء التصوير أو إعداد الفيديو.',
              })}
            </p>
          ) : (
            <div className="space-y-2.5">
              {/* Independent Playback Transport Controls inside the Editor Panel */}
              <div
                className={cn(
                  'flex flex-wrap items-center gap-2 rounded-xl border p-2',
                  dark ? 'border-indigo-400/30 bg-indigo-950/45' : 'border-indigo-200 bg-indigo-50/70'
                )}
              >
                <button
                  type="button"
                  onClick={() => onToggleVideoPlay?.()}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold text-white shadow transition touch-manipulation cursor-pointer',
                    videoPlaying ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-emerald-600 hover:bg-emerald-500'
                  )}
                >
                  {videoPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-current" />
                      <span>{t('studio_ai.composition.pause_source', { defaultValue: 'إيقاف المقطع' })}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{t('studio_ai.composition.play_source', { defaultValue: 'تشغيل المقطع' })}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onRestartVideo?.()}
                  title={t('studio_ai.composition.restart_source', { defaultValue: 'إعادة المقطع من البداية' })}
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border cursor-pointer',
                    dark
                      ? 'border-white/15 bg-white/10 text-white hover:bg-white/20'
                      : 'border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100'
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>

                <div className="flex min-w-[120px] flex-1 flex-col gap-0.5">
                  <input
                    type="range"
                    min="0"
                    max={effectiveDur}
                    step="0.1"
                    value={Math.min(videoCurrentTime || 0, effectiveDur)}
                    onChange={(e) => {
                      const sec = Number(e.target.value);
                      onSeekVideo?.(sec);
                      if (videoOverlay && !liveMode) {
                        onVideoOverlayChange?.({ ...videoOverlay, startOffset: sec });
                      }
                    }}
                    className="h-1.5 w-full cursor-pointer accent-indigo-500"
                  />
                  <div className="flex justify-between text-[10px] font-semibold opacity-75">
                    <span>{formatDuration(videoCurrentTime || 0)}</span>
                    <span>{formatDuration(videoDuration || videoOverlay?.duration || 0)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleActiveVideoConfigChange({
                      ...activeVideoConfig,
                      sourceMuted: !activeVideoConfig.sourceMuted,
                    })
                  }
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border cursor-pointer',
                    activeVideoConfig.sourceMuted
                      ? 'border-rose-400/50 bg-rose-500/20 text-rose-500'
                      : dark
                        ? 'border-white/15 bg-white/10 text-white'
                        : 'border-indigo-200 bg-white text-indigo-700'
                  )}
                >
                  {activeVideoConfig.sourceMuted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* Layout & Size Picker */}
              <CompositionLayoutPicker
                dark={dark}
                compact
                value={activeVideoConfig}
                onChange={handleActiveVideoConfigChange}
              />
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 3: TEXT & BROADCAST BANNERS ===================== */}
      {tab === 'text' && (
        <div className="space-y-2.5">
          {/* TOP-PINNED KEYBOARD-SAFE TEXT INPUT BAR */}
          <div
            className={cn(
              'flex items-center gap-1.5 rounded-xl border p-1.5',
              dark ? 'border-amber-400/40 bg-black/60' : 'border-amber-200 bg-amber-50/50'
            )}
          >
            <input
              ref={textInputRef}
              type="text"
              dir="auto"
              maxLength={140}
              value={selectedText ? selectedText.text : ''}
              onFocus={(e) => {
                e.currentTarget.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
              }}
              onChange={(e) => {
                const val = e.target.value;
                if (selectedText) {
                  updateText(selectedText.id, { text: val });
                } else {
                  addTextLayer(val, { stylePreset: 'glass', y: 0.46 });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              placeholder={t('studio.text.placeholder', { defaultValue: 'اكتب النص هنا مباشرة...' })}
              className={cn(
                'min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-sm font-semibold outline-none focus:ring-2 focus:ring-amber-400',
                dark
                  ? 'border-white/20 bg-white/10 text-white placeholder:text-white/55'
                  : 'border-slate-300 bg-white text-slate-900'
              )}
            />

            <button
              type="button"
              onClick={() => textInputRef.current?.blur()}
              title={t('common.done', { defaultValue: 'تم' })}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-2.5 text-xs font-extrabold text-white shadow hover:bg-amber-400 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{t('common.done', { defaultValue: 'تم' })}</span>
            </button>

            {selectedText && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    updateText(selectedText.id, { visible: selectedText.visible === false })
                  }
                  title={t('studio_ai.layers.toggle_visibility', { defaultValue: 'إظهار / إخفاء النص الآن' })}
                  className={cn(
                    'inline-flex h-8 shrink-0 items-center justify-center rounded-lg border px-2 text-[11px] font-bold cursor-pointer',
                    selectedText.visible !== false
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-400'
                      : 'border-amber-400/50 bg-amber-500/20 text-amber-300'
                  )}
                >
                  {selectedText.visible !== false ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  onClick={() => removeTextLayer(selectedText.id)}
                  aria-label={t('studio_ai.layers.delete_layer', { defaultValue: 'حذف الطبقة' })}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/20 text-rose-400 hover:bg-rose-500/35 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>

          {/* Layer Chips */}
          {visibleTexts.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleTexts.map((ov, idx) => (
                <button
                  key={ov.id}
                  type="button"
                  onClick={() => {
                    onSelectText?.(ov.id);
                    setTimeout(() => textInputRef.current?.focus(), 30);
                  }}
                  className={cn(
                    'inline-flex max-w-[9.5rem] items-center gap-1 truncate rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer',
                    selectedText?.id === ov.id
                      ? 'border-amber-400 bg-amber-500/20 text-amber-400 ring-1 ring-amber-400'
                      : dark
                        ? 'border-white/15 bg-white/5 text-white/80'
                        : 'border-slate-200 bg-white text-slate-700'
                  )}
                >
                  <span className="truncate">{ov.text || `#${idx + 1}`}</span>
                  {ov.visible === false && <EyeOff className="h-3 w-3 shrink-0 opacity-70" />}
                </button>
              ))}
              {visibleTexts.length < MAX_TEXT_OVERLAYS && (
                <button
                  type="button"
                  onClick={() => {
                    addTextLayer('', { stylePreset: 'glass', y: 0.48 });
                    setTimeout(() => textInputRef.current?.focus(), 40);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/50 px-2.5 py-1 text-[11px] font-extrabold text-amber-300 hover:bg-amber-500/30 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>{t('studio.text.add', { defaultValue: 'نص جديد' })}</span>
                </button>
              )}
            </div>
          )}

          {selectedText && (
            <div
              className={cn(
                'space-y-2 rounded-xl border p-2.5',
                dark ? 'border-white/15 bg-black/40' : 'border-slate-200 bg-slate-50/80'
              )}
            >
              {/* Interactive Scale (− / Slider / +) for Text Layer */}
              <div className="space-y-1">
                <span className="flex justify-between text-[11px] font-semibold opacity-85">
                  <span>{t('studio_ai.layers.size_label', { defaultValue: 'حجم النص (Scale)' })}</span>
                  <span className="font-mono font-bold text-amber-400">
                    {Math.round(((selectedText.size || 0.065) / 0.065) * 100)}%
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateText(selectedText.id, {
                        size: Number(Math.max(0.03, (selectedText.size || 0.065) - 0.008).toFixed(3)),
                      })
                    }
                    aria-label={t('studio_ai.layers.scale_down', { defaultValue: 'تصغير الطبقة' })}
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border cursor-pointer',
                      dark ? 'border-white/15 bg-white/10 text-white hover:bg-white/20' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    )}
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    min="0.03"
                    max="0.16"
                    step="0.005"
                    value={selectedText.size || 0.065}
                    onChange={(e) => updateText(selectedText.id, { size: Number(e.target.value) })}
                    aria-label={t('studio.text.size', 'Size')}
                    className="h-1.5 w-full accent-amber-500 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateText(selectedText.id, {
                        size: Number(Math.min(0.16, (selectedText.size || 0.065) + 0.008).toFixed(3)),
                      })
                    }
                    aria-label={t('studio_ai.layers.scale_up', { defaultValue: 'تكبير الطبقة' })}
                    className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border cursor-pointer',
                      dark ? 'border-white/15 bg-white/10 text-white hover:bg-white/20' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                    )}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Style Presets */}
              <div className="flex flex-wrap gap-1">
                {TEXT_STYLE_PRESETS.map((st) => {
                  const active = resolveTextStylePreset(selectedText) === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        updateText(selectedText.id, {
                          stylePreset: st.id,
                          bg: st.id !== 'classic',
                        })
                      }
                      className={cn(
                        'rounded-lg border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer',
                        active
                          ? 'border-amber-400 bg-amber-500 text-white'
                          : dark
                            ? 'border-white/15 bg-white/10 text-white/80'
                            : 'border-slate-200 bg-white text-slate-700'
                      )}
                    >
                      {t(st.labelKey, { defaultValue: st.fallback })}
                    </button>
                  );
                })}
              </div>

              {/* Colors + Quick Position */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {OVERLAY_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => updateText(selectedText.id, { color })}
                      className={cn(
                        'h-6 w-6 rounded-full border-2 transition cursor-pointer',
                        selectedText.color === color
                          ? 'scale-110 border-amber-400 ring-2 ring-amber-400/40'
                          : 'border-white/40'
                      )}
                      style={{ backgroundColor: color }}
                      aria-label={color}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1">
                  {POSITIONS.map(({ id, y, Icon, labelKey, fallback }) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => updateText(selectedText.id, { x: 0.5, y })}
                      title={t(labelKey, fallback)}
                      className={cn(
                        'rounded-lg border p-1.5 cursor-pointer',
                        dark
                          ? 'border-white/15 bg-white/10 text-white/85 hover:bg-white/20'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Quick 1-Tap Broadcast Templates + Emojis */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={visibleTexts.length >= MAX_TEXT_OVERLAYS}
              onClick={() =>
                addTextLayer(
                  t('studio_ai.layers.preset_breaking_text', { defaultValue: 'عاجل · عنوان الحلقة' }),
                  { stylePreset: 'banner', y: 0.8, size: 0.055, color: '#ffffff' }
                )
              }
              className={cn(
                'rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer',
                dark
                  ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
              )}
            >
              📺 {t('studio_ai.layers.preset_banner_btn', { defaultValue: 'شريط تلفزيوني' })}
            </button>

            <button
              type="button"
              disabled={visibleTexts.length >= MAX_TEXT_OVERLAYS}
              onClick={() =>
                addTextLayer(
                  t('studio_ai.layers.preset_cta_text', { defaultValue: 'شاركنا رأيك بالتعليقات 💬' }),
                  { stylePreset: 'gradient', y: 0.18, size: 0.05, color: '#ffffff' }
                )
              }
              className={cn(
                'rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition cursor-pointer',
                dark
                  ? 'border-fuchsia-400/40 bg-fuchsia-500/20 text-fuchsia-200 hover:bg-fuchsia-500/30'
                  : 'border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800 hover:bg-fuchsia-100'
              )}
            >
              ✨ {t('studio_ai.layers.preset_cta_btn', { defaultValue: 'شارة تفاعلية' })}
            </button>

            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                disabled={visibleTexts.length >= MAX_TEXT_OVERLAYS}
                onClick={() => addTextLayer(em, { stylePreset: 'classic', size: 0.11, bg: false })}
                className={cn(
                  'rounded-lg border px-2 py-1 text-sm transition hover:scale-105 cursor-pointer',
                  dark ? 'border-white/15 bg-white/10' : 'border-slate-200 bg-slate-50'
                )}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
