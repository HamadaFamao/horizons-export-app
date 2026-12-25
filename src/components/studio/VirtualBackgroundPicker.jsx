import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Droplets,
  ImagePlus,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DEFAULT_CHROMA_CONFIG,
  compositeSegmentedPerson,
  ensurePersonSegmenter,
  getChromaKeyConfig,
  setChromaKeyConfig,
  subscribeChromaKeyConfig,
} from '@/lib/virtualBackgroundSegmenter';
import { isProArStudioEnabled } from '@/lib/proArEngine';

export const VIRTUAL_BACKGROUNDS = [
  {
    id: 'none',
    labelKey: 'studio_ai.bg.none',
    defaultLabel: 'Original',
    labelAr: 'الأصلية',
    swatch: 'linear-gradient(135deg, #64748b 0%, #cbd5e1 100%)',
    colors: ['#0b0f17', '#111827', '#1e293b'],
    glow: 'rgba(148, 163, 184, 0.25)',
  },
  {
    id: 'blur',
    labelKey: 'studio_ai.bg.blur',
    defaultLabel: 'Blur',
    labelAr: 'تمويه الخلفية',
    swatch: 'radial-gradient(circle at 50% 35%, #f8fafc 0%, #94a3b8 48%, #334155 100%)',
    colors: ['#0f172a', '#1e293b', '#334155'],
    glow: 'rgba(226, 232, 240, 0.28)',
  },
  {
    id: 'studio_modern',
    labelKey: 'studio_ai.bg.studio_modern',
    defaultLabel: 'Modern Studio',
    labelAr: 'استوديو عصري',
    sceneUrl: '/live-studios/modern.webp',
    swatch: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 55%, #38bdf8 100%)',
    colors: ['#0f172a', '#312e81', '#0ea5e9'],
    glow: 'rgba(56, 189, 248, 0.34)',
  },
  {
    id: 'studio_night',
    labelKey: 'studio_ai.bg.studio_night',
    defaultLabel: 'Night Studio',
    labelAr: 'استوديو ليلي',
    sceneUrl: '/live-studios/night.webp',
    swatch: 'linear-gradient(135deg, #090d16 0%, #1e293b 55%, #7c3aed 100%)',
    colors: ['#020617', '#1e1b4b', '#581c87'],
    glow: 'rgba(167, 139, 250, 0.36)',
  },
  {
    id: 'studio_minimal',
    labelKey: 'studio_ai.bg.studio_minimal',
    defaultLabel: 'Minimal Loft',
    labelAr: 'استوديو هادئ',
    sceneUrl: '/live-studios/minimal.webp',
    swatch: 'linear-gradient(135deg, #cbd5e1 0%, #e2e8f0 55%, #94a3b8 100%)',
    colors: ['#334155', '#64748b', '#94a3b8'],
    glow: 'rgba(241, 245, 249, 0.3)',
  },
  {
    id: 'exec_office',
    labelKey: 'studio_ai.bg.exec_office',
    defaultLabel: 'Executive Office',
    labelAr: 'مكتب فاخر',
    sceneUrl: '/creator-photos/business.webp',
    swatch: 'linear-gradient(135deg, #0f172a 0%, #334155 55%, #ca8a04 100%)',
    colors: ['#0f172a', '#1e293b', '#78350f'],
    glow: 'rgba(250, 204, 21, 0.28)',
  },
  {
    id: 'city_travel',
    labelKey: 'studio_ai.bg.city_travel',
    defaultLabel: 'Travel View',
    labelAr: 'إطلالة سفر',
    sceneUrl: '/creator-photos/travel.webp',
    swatch: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 55%, #38bdf8 100%)',
    colors: ['#082f49', '#0369a1', '#38bdf8'],
    glow: 'rgba(56, 189, 248, 0.32)',
  },
  {
    id: 'galaxy_stars',
    labelKey: 'studio_ai.bg.galaxy_stars',
    defaultLabel: 'Galaxy Stars',
    labelAr: 'نجوم المجرة',
    sceneUrl: '/room-backgrounds/stars.webp',
    swatch: 'linear-gradient(135deg, #020617 0%, #312e81 55%, #c084fc 100%)',
    colors: ['#020617', '#1e1b4b', '#581c87'],
    glow: 'rgba(192, 132, 252, 0.38)',
  },
  {
    id: 'nature_forest',
    labelKey: 'studio_ai.bg.nature_forest',
    defaultLabel: 'Forest Nature',
    labelAr: 'طبيعة خضراء',
    sceneUrl: '/room-backgrounds/nature.webp',
    swatch: 'linear-gradient(135deg, #052e16 0%, #15803d 55%, #4ade80 100%)',
    colors: ['#052e16', '#166534', '#22c55e'],
    glow: 'rgba(74, 222, 128, 0.28)',
  },
  {
    id: 'golden_sunset',
    labelKey: 'studio_ai.bg.golden_sunset',
    defaultLabel: 'Golden Sunset',
    labelAr: 'غروب ذهبي',
    sceneUrl: '/room-backgrounds/xnature.webp',
    swatch: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 55%, #fbbf24 100%)',
    colors: ['#431407', '#9a3412', '#d97706'],
    glow: 'rgba(251, 191, 36, 0.34)',
  },
  {
    id: 'neon_abstract',
    labelKey: 'studio_ai.bg.neon_abstract',
    defaultLabel: 'Neon Abstract',
    labelAr: 'نيون عصري',
    sceneUrl: '/room-backgrounds/abstract.webp',
    swatch: 'linear-gradient(135deg, #4c1d95 0%, #db2777 55%, #06b6d4 100%)',
    colors: ['#1e1b4b', '#831843', '#0e7490'],
    glow: 'rgba(236, 72, 153, 0.38)',
  },
  {
    id: 'soft_rose',
    labelKey: 'studio_ai.bg.soft_rose',
    defaultLabel: 'Soft Rose',
    labelAr: 'وردي ناعم',
    sceneUrl: '/room-backgrounds/softpink.webp',
    swatch: 'linear-gradient(135deg, #9d174d 0%, #f472b6 55%, #fce7f3 100%)',
    colors: ['#500724', '#9d174d', '#f472b6'],
    glow: 'rgba(244, 114, 182, 0.32)',
  },
  {
    id: 'neon_wave',
    labelKey: 'studio_ai.bg.neon_wave',
    defaultLabel: 'Neon Wave',
    labelAr: 'موجة نيون',
    animated: true,
    swatch: 'linear-gradient(135deg, #06b6d4 0%, #7c3aed 50%, #ec4899 100%)',
    colors: ['#0f172a', '#4c1d95', '#0e7490'],
    glow: 'rgba(34, 211, 238, 0.42)',
  },
  {
    id: 'royal_gold',
    labelKey: 'studio_ai.bg.royal_gold',
    defaultLabel: 'Royal Gold',
    labelAr: 'ذهبي ملكي',
    animated: true,
    swatch: 'linear-gradient(135deg, #1c1917 0%, #b45309 55%, #fde047 100%)',
    colors: ['#0c0a09', '#451a03', '#a16207'],
    glow: 'rgba(253, 224, 71, 0.42)',
  },
  {
    id: 'custom',
    labelKey: 'studio_ai.bg.custom',
    defaultLabel: 'Custom Photo',
    labelAr: 'صورة مخصصة',
    custom: true,
    swatch: 'linear-gradient(135deg, #475569 0%, #6366f1 55%, #ec4899 100%)',
    colors: ['#0f172a', '#1e293b', '#312e81'],
    glow: 'rgba(129, 140, 248, 0.35)',
  },
];

const BG_MAP = new Map(VIRTUAL_BACKGROUNDS.map((b) => [b.id, b]));
const sceneImgCache = new Map();

function getCachedSceneImage(url) {
  if (!url || typeof Image === 'undefined') return null;
  const cached = sceneImgCache.get(url);
  if (cached) {
    return cached.complete && cached.naturalWidth > 0 ? cached : null;
  }
  const img = new Image();
  if (/^https?:\/\//i.test(url)) {
    img.crossOrigin = 'anonymous';
  }
  img.src = url;
  sceneImgCache.set(url, img);
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function resolveCustomBgUrl(rawUrl) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (
    url.startsWith('blob:') ||
    url.startsWith('data:image/') ||
    url.startsWith('/') ||
    /^https:\/\//i.test(url)
  ) {
    return url;
  }
  return '';
}

export function getVirtualBackgroundDef(id) {
  return BG_MAP.get(String(id || 'none')) || VIRTUAL_BACKGROUNDS[0];
}

export function getBackgroundCssStyle(bgPreset, customBgUrl = '') {
  const def = getVirtualBackgroundDef(bgPreset);
  if (def.id === 'none') return undefined;
  if (def.id === 'custom') {
    const safeUrl = resolveCustomBgUrl(customBgUrl);
    if (safeUrl) {
      return {
        backgroundImage: `url("${safeUrl}")`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }
  }
  if (def.sceneUrl) {
    return {
      backgroundImage: `url("${def.sceneUrl}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    };
  }
  return { background: def.swatch };
}

const deepArGradientUrlCache = new Map();

/**
 * Resolves a static image URL (or cached offscreen PNG data URL for animated gradients)
 * suitable for DeepAR's GPU backgroundReplacement(true, imageUrl).
 */
export function resolveDeepArBgImageUrl(bgPreset, customBgUrl = '') {
  const def = getVirtualBackgroundDef(bgPreset);
  if (!def || def.id === 'none' || def.id === 'blur') return null;
  if (def.id === 'custom') {
    return resolveCustomBgUrl(customBgUrl) || null;
  }
  if (def.sceneUrl) {
    return def.sceneUrl;
  }
  if (deepArGradientUrlCache.has(def.id)) {
    return deepArGradientUrlCache.get(def.id);
  }
  if (typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas');
    c.width = 540;
    c.height = 960;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    drawAnimatedGradientBackdrop(ctx, c.width, c.height, def, 0.8);
    const dataUrl = c.toDataURL('image/png');
    deepArGradientUrlCache.set(def.id, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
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

function drawAnimatedGradientBackdrop(ctx, canvasW, canvasH, bgDef, timeSec = 0) {
  const [c0, c1, c2] = bgDef?.colors || ['#0f172a', '#1e293b', '#334155'];
  const shift = Math.sin(timeSec * 0.6) * canvasW * 0.14;
  const grad = ctx.createLinearGradient(shift, 0, canvasW - shift, canvasH);
  grad.addColorStop(0, c0);
  grad.addColorStop(0.55, c1);
  grad.addColorStop(1, c2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Drifting studio bokeh glow
  const orbX = canvasW * (0.5 + Math.sin(timeSec * 0.7) * 0.24);
  const orbY = canvasH * (0.36 + Math.cos(timeSec * 0.55) * 0.14);
  const orbR = Math.min(canvasW, canvasH) * 0.45;
  const radial = ctx.createRadialGradient(orbX, orbY, orbR * 0.05, orbX, orbY, orbR);
  radial.addColorStop(0, bgDef?.glow || 'rgba(129, 140, 248, 0.35)');
  radial.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, canvasW, canvasH);
}

/**
 * Draws a live camera or uploaded video/photo frame onto `ctx` with Original, Blur,
 * Studio Scene, Animated Gradient, or Custom Photo backgrounds.
 * Person cutout automatically supports AI Auto Segmentation and Chroma Key Green/Blue Screen.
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
  const zoom = Math.max(1, Math.min(4.0, Number(options.zoom) || 1));
  const timeSec = Number(options.timeSec || 0);
  const bgDef = getVirtualBackgroundDef(bgPreset);

  ctx.save();
  ctx.filter = 'none';

  // Original raw mode
  if (bgDef.id === 'none') {
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const containScale = Math.min(canvasW / srcW, canvasH / srcH);
    const coverScale = Math.max(canvasW / srcW, canvasH / srcH);
    const finalScale = options.fit === 'cover' ? coverScale * zoom : containScale;

    const drawW = srcW * finalScale;
    const drawH = srcH * finalScale;
    const dx = (canvasW - drawW) / 2;
    const dy = (canvasH - drawH) / 2;

    ctx.save();
    if (activeFilter !== 'none') ctx.filter = activeFilter;
    if (mirror) {
      ctx.translate(canvasW, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(mediaEl, canvasW - dx - drawW, dy, drawW, drawH);
    } else {
      ctx.drawImage(mediaEl, dx, dy, drawW, drawH);
    }
    ctx.restore();
    ctx.restore();
    return;
  }

  // Paint background layer
  if (bgDef.id === 'blur') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvasW, canvasH);
    ctx.save();
    ctx.filter = 'blur(22px) brightness(0.86) saturate(1.12)';
    if (mirror) {
      ctx.translate(canvasW, 0);
      ctx.scale(-1, 1);
    }
    drawCoverRect(ctx, mediaEl, srcW, srcH, canvasW, canvasH, 1.15);
    ctx.restore();
  } else {
    let sceneImg = null;
    if (bgDef.id === 'custom') {
      if (customImgOrUrl && typeof customImgOrUrl === 'object' && customImgOrUrl.naturalWidth > 0) {
        sceneImg = customImgOrUrl;
      } else if (typeof customImgOrUrl === 'string') {
        const safeUrl = resolveCustomBgUrl(customImgOrUrl);
        if (safeUrl) sceneImg = getCachedSceneImage(safeUrl);
      }
    } else if (bgDef.sceneUrl) {
      if (customImgOrUrl && typeof customImgOrUrl === 'object' && customImgOrUrl.naturalWidth > 0) {
        sceneImg = customImgOrUrl;
      } else {
        sceneImg = getCachedSceneImage(bgDef.sceneUrl);
      }
    }

    if (sceneImg) {
      const iw = sceneImg.naturalWidth || sceneImg.width || canvasW;
      const ih = sceneImg.naturalHeight || sceneImg.height || canvasH;
      drawCoverRect(ctx, sceneImg, iw, ih, canvasW, canvasH, 1.03);
    } else {
      drawAnimatedGradientBackdrop(ctx, canvasW, canvasH, bgDef, timeSec);
    }
  }

  // Composite presenter cutout (AI Auto OR Chroma Key Green/Blue Screen)
  if (options.mode !== 'frame') {
    const segmentedOk = compositeSegmentedPerson(
      ctx,
      mediaEl,
      srcW,
      srcH,
      canvasW,
      canvasH,
      { mirror, filterCss: activeFilter, liveFrame: options.liveFrame }
    );
    if (segmentedOk) {
      ctx.restore();
      return;
    }
  }

  // Fallback portrait frame while segmentation warms up or no person is detected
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
  useDeepArBackground = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const activeDef = getVirtualBackgroundDef(value);
  const activeValue = activeDef.id;
  const fileInputRef = useRef(null);
  const proArEnabled = isProArStudioEnabled();
  const [chromaCfg, setChromaCfg] = useState(() => getChromaKeyConfig());

  useEffect(() => {
    if (proArEnabled && !useDeepArBackground) {
      void ensurePersonSegmenter();
    }
    return subscribeChromaKeyConfig((next) => setChromaCfg(next));
  }, [proArEnabled, useDeepArBackground]);

  const isChroma =
    chromaCfg.mode === 'chroma_green' ||
    chromaCfg.mode === 'chroma_blue' ||
    chromaCfg.mode === 'chroma_custom';

  const visibleBackgrounds = proArEnabled
    ? VIRTUAL_BACKGROUNDS
    : VIRTUAL_BACKGROUNDS.filter((bg) => bg.id !== 'blur');

  const handleModeChange = (mode) => {
    setChromaKeyConfig({ mode });
    if (mode !== 'ai' && activeValue === 'none') {
      onChange?.('studio_modern');
    }
  };

  const handleSelectBg = (bgId) => {
    if (!proArEnabled && bgId !== 'none' && chromaCfg.mode === 'ai') {
      setChromaKeyConfig({ mode: 'chroma_green' });
    }
    onChange?.(bgId);
  };

  const handleCustomUpload = (ev) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    onCustomBgChange?.(file);
    onChange?.('custom');
  };

  const safeCustomUrl = resolveCustomBgUrl(customBgUrl);

  return (
    <div className="space-y-2.5" data-testid="studio-bg-chroma-picker">
      {/* Header + Cutout Engine Switcher (AI Auto / Green Screen / Blue Screen) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-slate-200">
          <Sparkles className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
          {isAr
            ? 'الخلفيات الافتراضية والشاشة الخضراء'
            : t('studio_ai.bg.title', { defaultValue: 'Virtual Backgrounds & Chroma Key' })}
        </span>

        {onCustomBgChange && (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[10px] font-bold text-indigo-700 transition hover:bg-indigo-100 cursor-pointer"
          >
            <Upload className="h-3 w-3" aria-hidden="true" />
            <span>{isAr ? 'رفع خلفية' : 'Upload BG'}</span>
          </button>
        )}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleCustomUpload}
        />
      </div>

      {/* Cutout Mode Pills — shows all 4 modes when Pro AR GPU SDK is active, hides CPU AI cutout otherwise */}
      <div className={cn('grid gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80', proArEnabled ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3')}>
        {[
          ...(proArEnabled
            ? [
                {
                  id: 'ai',
                  label: isAr ? '🤖 عزل ذكي GPU' : '🤖 AI GPU',
                  activeCls: 'bg-white text-indigo-700 shadow-sm ring-1 ring-indigo-200',
                },
              ]
            : []),
          {
            id: 'chroma_green',
            label: isAr ? '🟩 شاشة خضراء' : '🟩 Green',
            activeCls: 'bg-emerald-600 text-white shadow-sm',
          },
          {
            id: 'chroma_blue',
            label: isAr ? '🟦 شاشة زرقاء' : '🟦 Blue',
            activeCls: 'bg-blue-600 text-white shadow-sm',
          },
          {
            id: 'chroma_custom',
            label: isAr ? '🎨 لون مخصص' : '🎨 Custom Color',
            activeCls: 'bg-indigo-600 text-white shadow-sm',
          },
        ].map((modeItem) => {
          const active = chromaCfg.mode === modeItem.id;
          return (
            <button
              key={modeItem.id}
              type="button"
              data-cutout-mode={modeItem.id}
              aria-pressed={active}
              onClick={() => handleModeChange(modeItem.id)}
              className={cn(
                'rounded-lg px-2 py-1.5 text-[10px] font-bold transition cursor-pointer truncate',
                active
                  ? modeItem.activeCls
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              )}
            >
              {modeItem.label}
            </button>
          );
        })}
      </div>

      {/* WebGL GPU Chroma Key Fine-Tuning Sliders */}
      {isChroma && (
        <div
          className={cn(
            'space-y-2 rounded-xl border p-2.5 text-[11px]',
            chromaCfg.mode === 'chroma_green'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : chromaCfg.mode === 'chroma_blue'
                ? 'border-blue-200 bg-blue-50/70 text-blue-950'
                : 'border-indigo-200 bg-indigo-50/70 text-indigo-950'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-bold">
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {isAr ? 'ضبط الكروما (WebGL GPU 60fps)' : 'Chroma Key Tuning (WebGL GPU)'}
            </span>
            <div className="flex items-center gap-1.5">
              {chromaCfg.mode === 'chroma_custom' && (
                <label className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold shadow-xs cursor-pointer">
                  <input
                    type="color"
                    value={chromaCfg.keyHex || '#00b140'}
                    onChange={(e) => setChromaKeyConfig({ keyHex: e.target.value })}
                    className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
                    aria-label={isAr ? 'اختر لون الخلفية' : 'Pick background color'}
                  />
                  <span dir="ltr">{(chromaCfg.keyHex || '#00b140').toUpperCase()}</span>
                </label>
              )}
              <button
                type="button"
                onClick={() =>
                  setChromaKeyConfig({
                    sensitivity: DEFAULT_CHROMA_CONFIG.sensitivity,
                    smoothness: DEFAULT_CHROMA_CONFIG.smoothness,
                    spill: DEFAULT_CHROMA_CONFIG.spill,
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold hover:bg-white cursor-pointer"
              >
                <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                {isAr ? 'إعادة ضبط' : 'Reset'}
              </button>
            </div>
          </div>

          <label className="block space-y-0.5">
            <div className="flex justify-between font-medium">
              <span>{isAr ? 'حساسية العزل' : 'Sensitivity'}</span>
              <span>{Math.round(chromaCfg.sensitivity * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.15"
              max="0.80"
              step="0.01"
              value={chromaCfg.sensitivity}
              onChange={(e) => setChromaKeyConfig({ sensitivity: Number(e.target.value) })}
              className="w-full accent-emerald-600"
            />
          </label>

          <label className="block space-y-0.5">
            <div className="flex justify-between font-medium">
              <span>{isAr ? 'نعومة الحواف' : 'Edge Smoothness'}</span>
              <span>{Math.round(chromaCfg.smoothness * 100)}%</span>
            </div>
            <input
              type="range"
              min="0.05"
              max="0.35"
              step="0.01"
              value={chromaCfg.smoothness}
              onChange={(e) => setChromaKeyConfig({ smoothness: Number(e.target.value) })}
              className="w-full accent-emerald-600"
            />
          </label>

          <label className="block space-y-0.5">
            <div className="flex justify-between font-medium">
              <span>{isAr ? 'إزالة انعكاس اللون' : 'Color Spill Removal'}</span>
              <span>{Math.round(chromaCfg.spill * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={chromaCfg.spill}
              onChange={(e) => setChromaKeyConfig({ spill: Number(e.target.value) })}
              className="w-full accent-emerald-600"
            />
          </label>
        </div>
      )}

      {/* Horizontal Background Swatches Rail */}
      <div
        role="radiogroup"
        aria-label={isAr ? 'اختيار الخلفية الافتراضية' : 'Virtual backgrounds'}
        className="flex gap-2 overflow-x-auto pb-1.5 scrollbar-none touch-pan-x"
      >
        {visibleBackgrounds.map((bg) => {
          const selected = activeValue === bg.id;
          const labelText = isAr
            ? bg.labelAr || bg.defaultLabel
            : t(bg.labelKey, { defaultValue: bg.defaultLabel });
          const thumbStyle =
            bg.id === 'custom' && safeCustomUrl
              ? {
                  backgroundImage: `url("${safeCustomUrl}")`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : bg.sceneUrl
                ? {
                    backgroundImage: `url("${bg.sceneUrl}")`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }
                : { background: bg.swatch };

          return (
            <button
              key={bg.id}
              type="button"
              role="radio"
              data-bg-option={bg.id}
              aria-checked={selected}
              onClick={() => {
                if (bg.id === 'custom' && !safeCustomUrl && onCustomBgChange) {
                  fileInputRef.current?.click();
                  return;
                }
                if (selected && bg.id !== 'none') {
                  onChange?.('none');
                } else {
                  handleSelectBg(bg.id);
                }
              }}
              className={cn(
                'flex shrink-0 flex-col items-center gap-1 focus-visible:outline-none touch-manipulation active:scale-95 transition cursor-pointer',
                compact ? 'w-[74px]' : 'w-20'
              )}
            >
              <span
                className={cn(
                  'relative flex items-center justify-center overflow-hidden rounded-xl border-2 transition-all',
                  compact ? 'h-12 w-[74px]' : 'h-14 w-20',
                  selected
                    ? 'border-indigo-500 ring-2 ring-indigo-500/40'
                    : 'border-gray-200 dark:border-white/20 hover:border-gray-300'
                )}
                style={thumbStyle}
                aria-hidden="true"
              >
                {bg.id === 'blur' && (
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-900/50 px-1.5 py-0.5 text-[9px] font-bold text-white backdrop-blur-sm">
                    <Droplets className="h-2.5 w-2.5 text-sky-300" />
                    Blur
                  </span>
                )}
                {bg.id === 'none' && (
                  <Sparkles className="h-3.5 w-3.5 text-white/90 drop-shadow" />
                )}
                {bg.id === 'custom' && !safeCustomUrl && (
                  <ImagePlus className="h-4 w-4 text-white drop-shadow" />
                )}
                {bg.animated && (
                  <span className="rounded bg-black/40 px-1 py-0.5 text-[9px] font-bold text-white">
                    Live
                  </span>
                )}
              </span>
              <span
                className={cn(
                  'max-w-full truncate text-[10px]',
                  selected
                    ? 'font-bold text-indigo-600 dark:text-indigo-300'
                    : 'text-gray-600 dark:text-slate-300'
                )}
              >
                {labelText}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bake Background Permanently to Video */}
      {activeValue !== 'none' && canBake && onBakeToVideo && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2">
          <p className="text-[11px] font-medium text-indigo-900">
            {isAr
              ? 'ثبّت الخلفية أو الكروما داخل الفيديو نهائياً قبل النشر'
              : t('studio_ai.bg.bake_hint', {
                  defaultValue: 'Bake background permanently into your video before publishing',
                })}
          </p>
          <button
            type="button"
            disabled={baking}
            onClick={onBakeToVideo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60 cursor-pointer"
          >
            {baking ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {isAr ? 'جاري الدمج...' : t('studio_ai.bg.baking', { defaultValue: 'Baking...' })}
              </>
            ) : (
              <>
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                {isAr ? 'دمج في الفيديو' : t('studio_ai.bg.bake_btn', { defaultValue: 'Bake to Video' })}
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
