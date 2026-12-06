import React, { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, Layers, Loader2, Sparkles, Upload, Wand2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  compositeSegmentedPerson,
  ensurePersonSegmenter,
  getChromaKeyConfig,
  setChromaKeyConfig,
  subscribeChromaKeyConfig,
} from '@/lib/virtualBackgroundSegmenter';

export const VIRTUAL_BACKGROUNDS = [
  {
    id: 'none',
    labelKey: 'studio_ai.bg.none',
    swatch: 'linear-gradient(135deg, #64748b 0%, #cbd5e1 100%)',
    colors: ['#0b0f17', '#111827', '#1e293b'],
    glow: 'rgba(148, 163, 184, 0.25)',
  },
  {
    id: 'custom',
    labelKey: 'studio_ai.bg.custom',
    swatch: 'linear-gradient(135deg, #4f46e5 0%, #9333ea 50%, #ec4899 100%)',
    colors: ['#1e1b4b', '#4338ca', '#ec4899'],
    glow: 'rgba(236, 72, 153, 0.35)',
  },
  {
    id: 'blur',
    labelKey: 'studio_ai.bg.blur',
    swatch: 'radial-gradient(circle at 50% 35%, #f8fafc 0%, #94a3b8 48%, #334155 100%)',
    colors: ['#0f172a', '#1e293b', '#334155'],
    glow: 'rgba(226, 232, 240, 0.28)',
  },
  {
    id: 'studio_room',
    labelKey: 'studio_ai.bg.studio_room',
    defaultLabel: 'Studio',
    sceneUrl: '/meeting-backgrounds/studio.svg',
    swatch: 'linear-gradient(135deg, #1e293b 0%, #334155 50%, #6366f1 100%)',
    colors: ['#0f172a', '#1e293b', '#4338ca'],
    glow: 'rgba(99, 102, 241, 0.38)',
  },
  {
    id: 'office_room',
    labelKey: 'studio_ai.bg.office_room',
    defaultLabel: 'Office',
    sceneUrl: '/meeting-backgrounds/office.svg',
    swatch: 'linear-gradient(135deg, #1f2937 0%, #475569 52%, #0ea5e9 100%)',
    colors: ['#111827', '#334155', '#0284c7'],
    glow: 'rgba(56, 189, 248, 0.35)',
  },
  {
    id: 'neon_cyber',
    labelKey: 'studio_ai.bg.neon_cyber',
    swatch: 'linear-gradient(135deg, #0f172a 0%, #86198f 52%, #06b6d4 100%)',
    colors: ['#0f172a', '#86198f', '#06b6d4'],
    glow: 'rgba(6, 182, 212, 0.45)',
  },
  {
    id: 'golden_hour',
    labelKey: 'studio_ai.bg.golden_hour',
    swatch: 'linear-gradient(135deg, #451a03 0%, #d97706 52%, #fb7185 100%)',
    colors: ['#451a03', '#d97706', '#fb7185'],
    glow: 'rgba(251, 146, 60, 0.45)',
  },
  {
    id: 'royal_violet',
    labelKey: 'studio_ai.bg.royal_violet',
    swatch: 'linear-gradient(135deg, #1e1b4b 0%, #6b21a8 55%, #db2777 100%)',
    colors: ['#1e1b4b', '#6b21a8', '#db2777'],
    glow: 'rgba(192, 132, 252, 0.42)',
  },
  {
    id: 'emerald_aurora',
    labelKey: 'studio_ai.bg.emerald_aurora',
    swatch: 'linear-gradient(135deg, #022c22 0%, #0d9488 55%, #38bdf8 100%)',
    colors: ['#022c22', '#0d9488', '#38bdf8'],
    glow: 'rgba(45, 212, 191, 0.42)',
  },
  {
    id: 'cinema_dark',
    labelKey: 'studio_ai.bg.cinema_dark',
    swatch: 'linear-gradient(135deg, #09090b 0%, #18181b 55%, #3f3f46 100%)',
    colors: ['#09090b', '#18181b', '#3f3f46'],
    glow: 'rgba(244, 63, 94, 0.24)',
  },
];

const BG_MAP = new Map(VIRTUAL_BACKGROUNDS.map((b) => [b.id, b]));
const sceneImageCache = new Map();

function getCachedSceneImage(url) {
  if (!url || typeof Image === 'undefined') return null;
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (!cleanUrl) return null;
  const cached = sceneImageCache.get(cleanUrl);
  if (cached) return cached.ready ? cached.img : null;

  const entry = { img: new Image(), ready: false };
  entry.img.crossOrigin = 'anonymous';
  entry.img.onload = () => {
    entry.ready = true;
  };
  entry.img.src = cleanUrl;
  sceneImageCache.set(cleanUrl, entry);
  return null;
}

export function resolveCustomBgUrl(customBg) {
  if (!customBg) return '';
  if (typeof customBg === 'string') return customBg;
  return '';
}

export function getVirtualBackgroundDef(id) {
  return BG_MAP.get(id || 'none') || VIRTUAL_BACKGROUNDS[0];
}

export function getBackgroundCssStyle(bgPreset, customBgUrl = '') {
  if (!bgPreset || bgPreset === 'none') return undefined;
  const cleanCustomUrl = resolveCustomBgUrl(customBgUrl);
  if (bgPreset === 'custom' && cleanCustomUrl) {
    return {
      backgroundImage: `url(${cleanCustomUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  const def = getVirtualBackgroundDef(bgPreset);
  if (def.sceneUrl) {
    return {
      backgroundImage: `url(${def.sceneUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return { background: def.swatch };
}

function drawCoverRect(ctx, source, srcW, srcH, dstW, dstH, extraScale = 1) {
  if (!srcW || !srcH) return;
  const scale = Math.max(dstW / srcW, dstH / srcH) * extraScale;
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const x = (dstW - drawW) / 2;
  const y = (dstH - drawH) / 2;
  ctx.drawImage(source, x, y, drawW, drawH);
}

function drawRoundedPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draws a live camera or uploaded video/photo frame onto `ctx` with real AI Person
 * Segmentation background replacement (`blur`, studio rooms/gradients, or user-uploaded
 * `custom` background image) and CSS color filter.
 * Falls back cleanly to a studio backdrop frame only if no person is present in the media.
 */
export function drawCanvasWithBackground(
  ctx,
  mediaEl,
  canvasW,
  canvasH,
  bgPreset = 'none',
  customImgOrUrl = null,
  filterCss = 'none',
  options = {}
) {
  const srcW = mediaEl?.videoWidth || mediaEl?.naturalWidth || canvasW;
  const srcH = mediaEl?.videoHeight || mediaEl?.naturalHeight || canvasH;
  const mirror = Boolean(options.mirror);
  const activeFilter = filterCss && filterCss !== 'none' ? filterCss : 'none';
  const def = getVirtualBackgroundDef(bgPreset);

  ctx.save();
  ctx.filter = 'none';

  if (!bgPreset || bgPreset === 'none') {
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, canvasW, canvasH);
    const scale = Math.min(canvasW / srcW, canvasH / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const dx = (canvasW - drawW) / 2;
    const dy = (canvasH - drawH) / 2;
    if (activeFilter !== 'none') ctx.filter = activeFilter;
    if (mirror) {
      ctx.translate(canvasW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(mediaEl, canvasW - dx - drawW, dy, drawW, drawH);
    } else {
      ctx.drawImage(mediaEl, dx, dy, drawW, drawH);
    }
    ctx.restore();
    return;
  }

  const resolvedCustomImg =
    customImgOrUrl && typeof customImgOrUrl === 'object' && (customImgOrUrl.naturalWidth || customImgOrUrl.width)
      ? customImgOrUrl
      : typeof customImgOrUrl === 'string' && customImgOrUrl
        ? getCachedSceneImage(customImgOrUrl)
        : typeof options.customBgUrl === 'string' && options.customBgUrl
          ? getCachedSceneImage(options.customBgUrl)
          : null;

  const sceneImg = def.sceneUrl ? getCachedSceneImage(def.sceneUrl) : null;

  // 1. Render full-bleed replacement background across 100% of the canvas
  if (bgPreset === 'blur') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.save();
    ctx.filter = 'blur(24px) brightness(0.84) saturate(1.16)';
    if (mirror) {
      ctx.translate(canvasW, 0);
      ctx.scale(-1, 1);
    }
    drawCoverRect(ctx, mediaEl, srcW, srcH, canvasW, canvasH, 1.15);
    ctx.restore();
  } else if (bgPreset === 'custom' && resolvedCustomImg) {
    drawCoverRect(
      ctx,
      resolvedCustomImg,
      resolvedCustomImg.naturalWidth || resolvedCustomImg.width,
      resolvedCustomImg.naturalHeight || resolvedCustomImg.height,
      canvasW,
      canvasH,
      1.01
    );
  } else if (sceneImg) {
    drawCoverRect(
      ctx,
      sceneImg,
      sceneImg.naturalWidth || sceneImg.width,
      sceneImg.naturalHeight || sceneImg.height,
      canvasW,
      canvasH,
      1.01
    );
  } else {
    const grad = ctx.createLinearGradient(0, 0, canvasW, canvasH);
    grad.addColorStop(0, def.colors[0]);
    grad.addColorStop(0.52, def.colors[1]);
    grad.addColorStop(1, def.colors[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvasW, canvasH);

    const orbX = canvasW * 0.5;
    const orbY = canvasH * 0.32;
    const radial = ctx.createRadialGradient(orbX, orbY, canvasW * 0.04, orbX, orbY, canvasW * 0.68);
    radial.addColorStop(0, def.glow);
    radial.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, canvasW, canvasH);
  }

  // 2. Primary Path: Real AI Person Cutout composited directly onto the new background
  if (options.mode !== 'frame') {
    const segmentedOk = compositeSegmentedPerson(
      ctx,
      mediaEl,
      srcW,
      srcH,
      canvasW,
      canvasH,
      { mirror, filterCss: activeFilter }
    );
    if (segmentedOk) {
      ctx.restore();
      return;
    }
  }

  // 3. Fallback Path (only when clip contains no person or WASM is still initializing)
  const padX = Math.round(canvasW * 0.055);
  const padY = Math.round(canvasH * 0.055);
  const maxStageW = canvasW - padX * 2;
  const maxStageH = canvasH - padY * 2;
  const fitScale = Math.min(maxStageW / srcW, maxStageH / srcH);
  const stageW = Math.round(srcW * fitScale);
  const stageH = Math.round(srcH * fitScale);
  const stageX = Math.round((canvasW - stageW) / 2);
  const stageY = Math.round((canvasH - stageH) / 2);
  const radius = Math.round(Math.min(canvasW, canvasH) * 0.032);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedPath(ctx, stageX, stageY, stageW, stageH, radius);
  ctx.fillStyle = '#090d14';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedPath(ctx, stageX, stageY, stageW, stageH, radius);
  ctx.clip();
  if (activeFilter !== 'none') ctx.filter = activeFilter;
  if (mirror) {
    ctx.translate(canvasW, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(mediaEl, canvasW - stageX - stageW, stageY, stageW, stageH);
  } else {
    ctx.drawImage(mediaEl, stageX, stageY, stageW, stageH);
  }
  ctx.restore();

  ctx.restore();
}

export default function VirtualBackgroundPicker({
  value = 'none',
  onChange,
  customBgUrl = '',
  onCustomBgChange,
  onBakeToVideo,
  baking = false,
  canBake = false,
  compact = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const fileInputRef = useRef(null);
  const localObjectUrlRef = useRef('');
  const [keyConfig, setKeyConfigState] = React.useState(() => getChromaKeyConfig());

  useEffect(() => subscribeChromaKeyConfig(setKeyConfigState), []);

  useEffect(() => {
    void ensurePersonSegmenter();
  }, []);

  useEffect(() => {
    return () => {
      if (localObjectUrlRef.current) {
        try {
          URL.revokeObjectURL(localObjectUrlRef.current);
        } catch {
          /* ignore */
        }
      }
    };
  }, []);

  const displayCustomUrl = useMemo(() => {
    if (typeof customBgUrl === 'string' && customBgUrl) return customBgUrl;
    return localObjectUrlRef.current || '';
  }, [customBgUrl]);

  const openCustomPicker = (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (e?.stopPropagation) e.stopPropagation();
    fileInputRef.current?.click();
  };

  const handleCustomSelect = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !file.type.startsWith('image/')) return;

    if (localObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(localObjectUrlRef.current);
      } catch {
        /* ignore */
      }
    }
    const nextUrl = URL.createObjectURL(file);
    localObjectUrlRef.current = nextUrl;

    // Pre-cache image immediately so canvas rendering has zero frame delay
    getCachedSceneImage(nextUrl);

    // Emit string object URL (plus attach file reference on callback 2nd arg for callers that inspect File)
    onCustomBgChange?.(nextUrl, file);
    onChange?.('custom');
  };

  return (
    <div className="space-y-2.5">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onClick={(e) => e.stopPropagation()}
        onChange={handleCustomSelect}
        className="hidden"
        aria-label={t('studio_ai.bg.upload_custom')}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700">
          <Layers className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
          {t('studio_ai.bg.title')}
        </span>
        <button
          type="button"
          onClick={openCustomPicker}
          className="inline-flex items-center gap-1.5 rounded-full border border-indigo-300 bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white shadow-sm transition hover:bg-indigo-700"
        >
          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('studio_ai.bg.upload_custom')}
        </button>
      </div>

      <div
        role="radiogroup"
        aria-label={t('studio_ai.bg.title')}
        className="flex gap-2.5 overflow-x-auto pb-1.5"
      >
        {VIRTUAL_BACKGROUNDS.map((bg) => {
          const selected = (value || 'none') === bg.id;
          const isCustomWithImg = bg.id === 'custom' && Boolean(displayCustomUrl);
          return (
            <button
              key={bg.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={(e) => {
                if (bg.id === 'custom' && !displayCustomUrl) {
                  openCustomPicker(e);
                } else if (selected && bg.id !== 'none') {
                  onChange?.('none');
                } else {
                  onChange?.(bg.id);
                }
              }}
              className={cn(
                'flex shrink-0 flex-col items-center gap-1 focus-visible:outline-none touch-manipulation active:scale-95 transition cursor-pointer',
                compact ? 'w-14' : 'w-16'
              )}
            >
              <span
                className={cn(
                  'relative flex items-center justify-center overflow-hidden rounded-xl border-2 transition-all',
                  compact ? 'h-12 w-12' : 'h-14 w-14',
                  selected
                    ? 'border-indigo-600 ring-2 ring-indigo-500/40'
                    : 'border-gray-200 hover:border-gray-300'
                )}
                style={
                  isCustomWithImg
                    ? {
                        backgroundImage: `url(${displayCustomUrl})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                    : bg.sceneUrl
                      ? {
                          backgroundImage: `url(${bg.sceneUrl})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : { background: bg.swatch }
                }
                aria-hidden="true"
              >
                {bg.id === 'blur' && (
                  <span className="rounded-md bg-white/25 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                    Blur
                  </span>
                )}
                {bg.id === 'custom' && (
                  <span className="inline-flex flex-col items-center justify-center rounded-md bg-black/35 px-1.5 py-0.5 text-white backdrop-blur-[2px]">
                    <Upload className="h-3.5 w-3.5" />
                  </span>
                )}
                {bg.sceneUrl && (
                  <Sparkles className="h-3.5 w-3.5 text-white/90 drop-shadow" />
                )}
              </span>
              <span
                className={cn(
                  'max-w-full truncate text-[11px]',
                  selected ? 'font-semibold text-indigo-700' : 'text-gray-600'
                )}
              >
                {t(bg.labelKey, { defaultValue: bg.defaultLabel || bg.id })}
              </span>
            </button>
          );
        })}
      </div>

      {value && value !== 'none' && value !== 'blur' && (
        <div
          data-testid="bg-key-mode-selector"
          className="rounded-xl border border-indigo-200/70 bg-indigo-50/50 dark:border-indigo-500/30 dark:bg-indigo-950/30 px-2.5 py-2 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-[11px] font-bold text-indigo-950 dark:text-indigo-100">
              {isAr ? 'طريقة عزل الخلفية:' : 'Background Keying:'}
            </span>
            <div className="flex flex-wrap gap-1">
              {[
                { id: 'ai', labelAr: '✨ عزل ذكي (GPU)', labelEn: '✨ Smart AI' },
                { id: 'chroma_green', labelAr: '🟢 شاشة خضراء', labelEn: '🟢 Green Screen' },
                { id: 'chroma_blue', labelAr: '🔵 شاشة زرقاء', labelEn: '🔵 Blue Screen' },
              ].map((m) => {
                const active = keyConfig.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-key-mode={m.id}
                    aria-pressed={active}
                    onClick={() => setChromaKeyConfig({ mode: m.id })}
                    className={cn(
                      'rounded-full px-2.5 py-1 text-[10.5px] font-bold transition cursor-pointer border',
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                        : 'border-indigo-200 bg-white text-indigo-900 hover:bg-indigo-100'
                    )}
                  >
                    {isAr ? m.labelAr : m.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {keyConfig.mode !== 'ai' && (
            <div className="flex flex-col gap-1 pt-0.5">
              <div className="flex items-center justify-between text-[10.5px] font-semibold text-indigo-900 dark:text-indigo-200">
                <span>
                  {isAr ? 'حساسية الشاشة (Chroma Sensitivity)' : 'Chroma Sensitivity'}
                </span>
                <span>{Math.round(Number(keyConfig.sensitivity || 0.42) * 100)}%</span>
              </div>
              <input
                type="range"
                data-testid="chroma-sensitivity-slider"
                min={20}
                max={75}
                step={2}
                value={Math.round(Number(keyConfig.sensitivity || 0.42) * 100)}
                onChange={(e) => setChromaKeyConfig({ sensitivity: Number(e.target.value) / 100 })}
                className="w-full accent-emerald-600"
              />
            </div>
          )}
        </div>
      )}

      {!compact && value && value !== 'none' && canBake && onBakeToVideo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2">
          <p className="text-xs text-indigo-900">{t('studio_ai.bg.bake_hint')}</p>
          <button
            type="button"
            disabled={baking}
            onClick={onBakeToVideo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            {baking ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {t('studio_ai.bg.baking')}
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('studio_ai.bg.bake_btn')}
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
