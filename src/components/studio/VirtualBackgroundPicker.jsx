import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Droplets, Loader2, Sparkles, Wand2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  compositeSegmentedPerson,
  ensurePersonSegmenter,
} from '@/lib/virtualBackgroundSegmenter';

export const VIRTUAL_BACKGROUNDS = [
  {
    id: 'none',
    labelKey: 'studio_ai.bg.none',
    defaultLabel: 'Original',
    swatch: 'linear-gradient(135deg, #64748b 0%, #cbd5e1 100%)',
    colors: ['#0b0f17', '#111827', '#1e293b'],
    glow: 'rgba(148, 163, 184, 0.25)',
  },
  {
    id: 'blur',
    labelKey: 'studio_ai.bg.blur',
    defaultLabel: 'Blur',
    swatch: 'radial-gradient(circle at 50% 35%, #f8fafc 0%, #94a3b8 48%, #334155 100%)',
    colors: ['#0f172a', '#1e293b', '#334155'],
    glow: 'rgba(226, 232, 240, 0.28)',
  },
];

const BG_MAP = new Map(VIRTUAL_BACKGROUNDS.map((b) => [b.id, b]));

export function resolveCustomBgUrl() {
  return '';
}

export function getVirtualBackgroundDef(id) {
  return id === 'blur' ? BG_MAP.get('blur') : VIRTUAL_BACKGROUNDS[0];
}

export function getBackgroundCssStyle(bgPreset) {
  if (bgPreset !== 'blur') return undefined;
  return { background: VIRTUAL_BACKGROUNDS[1].swatch };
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
 * Draws a live camera or uploaded video/photo frame onto `ctx` cleanly.
 * Supports Original ('none') and Background Blur ('blur') using local AI person segmentation.
 */
export function drawCanvasWithBackground(
  ctx,
  mediaEl,
  canvasW,
  canvasH,
  bgPreset = 'none',
  _customImgOrUrl = null,
  filterCss = 'none',
  options = {}
) {
  const srcW = mediaEl?.videoWidth || mediaEl?.naturalWidth || canvasW;
  const srcH = mediaEl?.videoHeight || mediaEl?.naturalHeight || canvasH;
  const mirror = Boolean(options.mirror);
  const activeFilter = filterCss && filterCss !== 'none' ? filterCss : 'none';

  const zoom = Math.max(0.55, Math.min(4.0, Number(options.zoom) || 1));

  ctx.save();
  ctx.filter = 'none';

  if (bgPreset !== 'blur') {
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const containScale = Math.min(canvasW / srcW, canvasH / srcH);
    const coverScale = Math.max(canvasW / srcW, canvasH / srcH);
    let baseScale = containScale;
    if (options.fit === 'cover') {
      baseScale =
        coverScale / Math.max(0.0001, containScale) > 1.85
          ? containScale * 1.38
          : coverScale;
    }

    let finalScale;
    if (zoom < 1) {
      finalScale = Math.max(
        containScale * 0.85,
        containScale + ((zoom - 0.6) / 0.4) * Math.max(0, baseScale - containScale)
      );
    } else {
      finalScale = baseScale * zoom;
    }

    const drawW = srcW * finalScale;
    const drawH = srcH * finalScale;
    const dx = (canvasW - drawW) / 2;
    const dy = (canvasH - drawH) / 2;

    if (drawW < canvasW - 2 || drawH < canvasH - 2) {
      ctx.save();
      ctx.filter = 'blur(20px) brightness(0.45)';
      if (mirror) {
        ctx.translate(canvasW, 0);
        ctx.scale(-1, 1);
      }
      drawCoverRect(ctx, mediaEl, srcW, srcH, canvasW, canvasH, 1.08);
      ctx.restore();
    }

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

  // Background Blur mode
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

  // Fallback portrait frame while segmentation warms up or when no person is detected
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
  onBakeToVideo,
  baking = false,
  canBake = false,
  compact = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const activeValue = value === 'blur' ? 'blur' : 'none';

  useEffect(() => {
    void ensurePersonSegmenter();
  }, []);

  return (
    <div className="space-y-2.5" data-testid="blur-only-bg-picker">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 dark:text-slate-200">
          <Droplets className="h-3.5 w-3.5 text-sky-500" aria-hidden="true" />
          {isAr ? 'تمويه الخلفية' : t('studio_ai.bg.blur', { defaultValue: 'Background Blur' })}
        </span>
      </div>

      <div
        role="radiogroup"
        aria-label={isAr ? 'تمويه الخلفية' : 'Background Blur'}
        className="flex gap-2.5 pb-1"
      >
        {VIRTUAL_BACKGROUNDS.map((bg) => {
          const selected = activeValue === bg.id;
          const labelText =
            bg.id === 'blur'
              ? isAr
                ? 'تمويه الخلفية'
                : t(bg.labelKey, { defaultValue: 'Blur' })
              : isAr
                ? 'الأصلية'
                : t(bg.labelKey, { defaultValue: 'Original' });
          return (
            <button
              key={bg.id}
              type="button"
              role="radio"
              data-bg-option={bg.id}
              aria-checked={selected}
              onClick={() => {
                if (selected && bg.id === 'blur') {
                  onChange?.('none');
                } else {
                  onChange?.(bg.id);
                }
              }}
              className={cn(
                'flex shrink-0 flex-col items-center gap-1 focus-visible:outline-none touch-manipulation active:scale-95 transition cursor-pointer',
                compact ? 'w-20' : 'w-24'
              )}
            >
              <span
                className={cn(
                  'relative flex items-center justify-center overflow-hidden rounded-xl border-2 transition-all',
                  compact ? 'h-12 w-20' : 'h-14 w-24',
                  selected
                    ? 'border-sky-500 ring-2 ring-sky-500/40'
                    : 'border-gray-200 dark:border-white/20 hover:border-gray-300'
                )}
                style={{ background: bg.swatch }}
                aria-hidden="true"
              >
                {bg.id === 'blur' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-900/45 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-sm">
                    <Droplets className="h-3 w-3 text-sky-300" />
                    Blur
                  </span>
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-white/90 drop-shadow" />
                )}
              </span>
              <span
                className={cn(
                  'max-w-full truncate text-[11px]',
                  selected
                    ? 'font-semibold text-sky-600 dark:text-sky-300'
                    : 'text-gray-600 dark:text-slate-300'
                )}
              >
                {labelText}
              </span>
            </button>
          );
        })}
      </div>

      {!compact && activeValue === 'blur' && canBake && onBakeToVideo && (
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
