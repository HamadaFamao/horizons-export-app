import React from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutGrid, Maximize2, Minus, Move, Plus, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  COMPOSITION_LAYOUTS,
  COMPOSITION_SIZES,
  DEFAULT_COMPOSITION_CONFIG,
} from '@/lib/videoComposition';

export default function CompositionLayoutPicker({
  value = DEFAULT_COMPOSITION_CONFIG,
  onChange,
  sourcePost = null,
  dark = false,
  className = '',
}) {
  const { t } = useTranslation();
  const cfg = { ...DEFAULT_COMPOSITION_CONFIG, ...(value || {}) };
  const isSplit = cfg.layout === 'split-top' || cfg.layout === 'split-side';
  const hasCustomDrag = Number.isFinite(cfg.customX) || Number.isFinite(cfg.customY);
  const presetObj = COMPOSITION_SIZES.find((s) => s.id === cfg.size) || COMPOSITION_SIZES[1];
  const effectiveScale =
    Number.isFinite(Number(cfg.scale)) && Number(cfg.scale) > 0.08
      ? Number(cfg.scale)
      : isSplit
        ? cfg.layout === 'split-top'
          ? 0.44
          : 0.48
        : presetObj.widthFrac;

  const update = (patch) => {
    onChange?.({ ...cfg, ...patch });
  };

  return (
    <div
      className={cn(
        'rounded-2xl border p-3 space-y-3',
        dark
          ? 'border-white/15 bg-slate-950/90 text-white backdrop-blur-xl'
          : 'border-indigo-100 bg-indigo-50/40 text-gray-900',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              'flex h-7 w-7 items-center justify-center rounded-lg shrink-0',
              dark ? 'bg-indigo-500/25 text-indigo-300' : 'bg-indigo-600 text-white'
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">
              {t('studio_ai.composition.title', { defaultValue: 'تنسيق ومكان الفيديو المستورد (Composition)' })}
            </p>
            {sourcePost && (
              <p className={cn('text-[11px] truncate', dark ? 'text-white/65' : 'text-gray-500')}>
                @{sourcePost.author?.name || sourcePost.author_name || 'Famo'}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => update({ sourceMuted: !cfg.sourceMuted })}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer',
            cfg.sourceMuted
              ? dark
                ? 'border-white/15 bg-white/10 text-white/70'
                : 'border-gray-200 bg-white text-gray-600'
              : dark
                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                : 'border-emerald-300 bg-emerald-50 text-emerald-700'
          )}
        >
          {cfg.sourceMuted ? (
            <>
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('studio_ai.composition.source_muted', { defaultValue: 'صوت الفيديو الأصلي مكتوم' })}</span>
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('studio_ai.composition.source_audio_on', { defaultValue: 'صوت الفيديو الأصلي مفعل' })}</span>
            </>
          )}
        </button>
      </div>

      {/* Layout Grid */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
        {COMPOSITION_LAYOUTS.map((item) => {
          const active = cfg.layout === item.id && !hasCustomDrag;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => update({ layout: item.id, customX: null, customY: null })}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition cursor-pointer',
                active
                  ? dark
                    ? 'border-indigo-400 bg-indigo-500/30 text-white shadow-sm'
                    : 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                  : dark
                    ? 'border-white/10 bg-white/5 text-white/80 hover:bg-white/10'
                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              )}
            >
              <span className="text-sm leading-none" aria-hidden="true">
                {item.icon}
              </span>
              <span className="truncate max-w-full">
                {t(item.labelKey, { defaultValue: item.fallbackLabel })}
              </span>
            </button>
          );
        })}
      </div>

      {/* Size Selector + Continuous Scale Slider */}
      <div className="space-y-2 pt-0.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Maximize2
              className={cn('h-3.5 w-3.5 shrink-0', dark ? 'text-indigo-300' : 'text-indigo-600')}
              aria-hidden="true"
            />
            <span className={cn('text-[11px] font-semibold', dark ? 'text-white/80' : 'text-gray-700')}>
              {t('studio_ai.composition.size_label', { defaultValue: 'حجم العرض (Scale):' })}
            </span>
            {!isSplit && (
              <div className="inline-flex rounded-xl border border-white/10 bg-black/10 p-0.5 gap-1">
                {COMPOSITION_SIZES.map((sz) => {
                  const active = cfg.size === sz.id && !Number.isFinite(Number(cfg.scale));
                  return (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => update({ size: sz.id, scale: null })}
                      className={cn(
                        'rounded-lg px-2 py-0.5 text-[11px] font-bold transition cursor-pointer',
                        active
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : dark
                            ? 'text-white/75 hover:bg-white/10'
                            : 'text-gray-700 hover:bg-white'
                      )}
                    >
                      {t(sz.labelKey, { defaultValue: sz.fallbackLabel })}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {!isSplit && (
              <span className={cn('inline-flex items-center gap-1 text-[11px]', dark ? 'text-white/65' : 'text-gray-500')}>
                <Move className="h-3 w-3" aria-hidden="true" />
                {t('studio_ai.composition.drag_hint', { defaultValue: 'اسحب أو كبّر على الشاشة' })}
              </span>
            )}
            {(hasCustomDrag || Number.isFinite(Number(cfg.scale))) && (
              <button
                type="button"
                onClick={() => update({ customX: null, customY: null, scale: null })}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer',
                  dark ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200'
                )}
              >
                <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                {t('studio_ai.composition.reset_pos', { defaultValue: 'إعادة الضبط' })}
              </button>
            )}
          </div>
        </div>

        {/* Smooth Continuous Scale Bar */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const minS = isSplit ? 0.25 : 0.16;
              update({ scale: Number(Math.max(minS, effectiveScale - 0.04).toFixed(2)) });
            }}
            aria-label={t('studio_ai.layers.scale_down', { defaultValue: 'تصغير الطبقة' })}
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer',
              dark
                ? 'border-white/15 bg-white/10 text-white hover:bg-white/20'
                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-100'
            )}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={isSplit ? 0.25 : 0.16}
            max={isSplit ? 0.68 : 0.85}
            step={0.01}
            value={effectiveScale}
            onChange={(e) => update({ scale: Number(e.target.value) })}
            aria-label={t('studio_ai.layers.scale_label', { defaultValue: 'حجم الطبقة' })}
            className="w-full accent-indigo-500 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => {
              const maxS = isSplit ? 0.68 : 0.85;
              update({ scale: Number(Math.min(maxS, effectiveScale + 0.04).toFixed(2)) });
            }}
            aria-label={t('studio_ai.layers.scale_up', { defaultValue: 'تكبير الطبقة' })}
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer',
              dark
                ? 'border-white/15 bg-white/10 text-white hover:bg-white/20'
                : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-100'
            )}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <span className={cn('w-10 text-right font-mono text-[11px] font-bold shrink-0', dark ? 'text-indigo-300' : 'text-indigo-700')}>
            {Math.round(effectiveScale * 100)}%
          </span>
        </div>
      </div>
    </div>
  );
}
