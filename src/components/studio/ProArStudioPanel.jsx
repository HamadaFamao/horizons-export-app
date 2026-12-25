import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Box,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  PRO_ACCESSORY_CATALOG,
  PRO_BEAUTY_LOOKS,
  PRO_BLUSH_COLORS,
  PRO_BLUSH_SHAPES,
  PRO_CONTOUR_SHADES,
  PRO_EYELASH_LOOKS,
  PRO_EYELINER_LOOKS,
  PRO_EYESHADOW_LOOKS,
  PRO_EYE_COLORS,
  PRO_FOUNDATION_TONES,
  PRO_LIPGLOSS_TEMPLATES,
  PRO_LIPSTICK_SHADES,
  PRO_STYLE_CATALOG,
  createDefaultProArState,
  createDefaultProBeautyState,
  hasActiveProArState,
  hasActiveProBeauty,
} from '@/lib/proArEngine';
import { cn } from '@/lib/utils';

function BeautySlider({ label, value, min = 0, max = 100, step = 1, onChange, dark = true, accent = 'accent-fuchsia-500' }) {
  return (
    <label className="block space-y-0.5 text-[11px]">
      <div className={cn('flex items-center justify-between font-medium', dark ? 'text-white/85' : 'text-slate-700')}>
        <span>{label}</span>
        <span dir="ltr" className={cn('font-bold tabular-nums', dark ? 'text-fuchsia-200' : 'text-fuchsia-700')}>
          {value}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn('w-full cursor-pointer', accent)}
      />
    </label>
  );
}

function ToggleChip({ active, onClick, label, dark = true }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer',
        active
          ? 'border-fuchsia-400 bg-fuchsia-600 text-white shadow-sm'
          : dark
            ? 'border-white/20 bg-white/10 text-white/80 hover:bg-white/20'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
      )}
    >
      {active && <Check className="h-3 w-3" aria-hidden="true" />}
      <span>{label}</span>
    </button>
  );
}

export default function ProArStudioPanel({
  value,
  onChange,
  engineStatus = 'idle',
  engineError = '',
  onRetryEngine,
  dark = true,
  activeEngine = 'deepar',
  onEngineChange,
  deeparAvailable = true,
  snapAvailable = false,
  snapLenses = [],
  selectedSnapLensId = 'none',
  onSelectSnapLens,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [section, setSection] = useState('looks'); // 'looks' | 'skin' | 'makeup' | 'effects3d' | 'styles'
  const [snapSection, setSnapSection] = useState('lenses'); // 'lenses' | 'styles'
  const [makeupTab, setMakeupTab] = useState('lips'); // 'lips' | 'eyes' | 'cheeks'

  const effectiveEngine =
    activeEngine === 'snap' && snapAvailable
      ? 'snap'
      : deeparAvailable
        ? 'deepar'
        : snapAvailable
          ? 'snap'
          : 'deepar';

  const safeState = value && typeof value === 'object' ? value : createDefaultProArState();
  const defaults = createDefaultProBeautyState();
  const beauty = {
    skin: { ...defaults.skin, ...(safeState.beauty?.skin || {}) },
    sculpt: { ...defaults.sculpt, ...(safeState.beauty?.sculpt || {}) },
    lips: { ...defaults.lips, ...(safeState.beauty?.lips || {}) },
    eyes: { ...defaults.eyes, ...(safeState.beauty?.eyes || {}) },
    cheeks: { ...defaults.cheeks, ...(safeState.beauty?.cheeks || {}) },
  };

  const anyActive = hasActiveProArState(safeState);
  const beautyActive = hasActiveProBeauty(beauty);

  const emitState = (patch) => {
    onChange?.({
      ...safeState,
      beauty,
      ...patch,
    });
  };

  const updateBeautyGroup = (group, patch) => {
    emitState({
      beauty: {
        ...beauty,
        [group]: {
          ...beauty[group],
          ...patch,
        },
      },
      compareOriginal: false,
    });
  };

  const applyLook = (look) => {
    const d = createDefaultProBeautyState();
    const lb = look.beauty || {};
    emitState({
      beauty: {
        skin: { ...d.skin, ...(lb.skin || {}) },
        sculpt: { ...d.sculpt, ...(lb.sculpt || {}) },
        lips: { ...d.lips, ...(lb.lips || {}) },
        eyes: { ...d.eyes, ...(lb.eyes || {}) },
        cheeks: { ...d.cheeks, ...(lb.cheeks || {}) },
      },
      compareOriginal: false,
    });
  };

  const resetAll = () => {
    onChange?.(createDefaultProArState());
  };

  const tabs = [
    { id: 'looks', icon: Wand2, label: isAr ? 'إطلالات' : 'Looks' },
    { id: 'skin', icon: SlidersHorizontal, label: isAr ? 'بشرة ونحت' : 'Skin & Sculpt' },
    { id: 'makeup', icon: Sparkles, label: isAr ? 'مكياج' : 'Makeup' },
    { id: 'effects3d', icon: Box, label: isAr ? 'مؤثرات 3D' : '3D Effects' },
    { id: 'styles', icon: Palette, label: isAr ? 'أنماط' : 'Styles' },
  ];

  return (
    <div className="space-y-2.5" data-testid="pro-ar-studio-panel">
      {/* Dual-Engine Switcher (DeepAR vs Snap AR) */}
      {deeparAvailable && snapAvailable && (
        <div
          className={cn(
            'grid grid-cols-2 gap-1 rounded-xl p-1',
            dark ? 'bg-white/10' : 'bg-slate-100'
          )}
          data-testid="pro-ar-engine-switcher"
        >
          <button
            type="button"
            data-ar-engine="deepar"
            aria-pressed={effectiveEngine === 'deepar'}
            onClick={() => onEngineChange?.('deepar')}
            className={cn(
              'rounded-lg px-2 py-1.5 text-[11px] font-bold transition cursor-pointer',
              effectiveEngine === 'deepar'
                ? 'bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white shadow-sm'
                : dark
                  ? 'text-white/75 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {isAr ? '✨ DeepAR (تجميل + 3D)' : '✨ DeepAR (Beauty & 3D)'}
          </button>
          <button
            type="button"
            data-ar-engine="snap"
            aria-pressed={effectiveEngine === 'snap'}
            onClick={() => onEngineChange?.('snap')}
            className={cn(
              'rounded-lg px-2 py-1.5 text-[11px] font-bold transition cursor-pointer',
              effectiveEngine === 'snap'
                ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-sm'
                : dark
                  ? 'text-white/75 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {isAr ? '👻 Snap AR (عدسات سناب)' : '👻 Snap AR (Snap Lenses)'}
          </button>
        </div>
      )}

      {/* Status & Quick Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-col items-start gap-1">
          <div className="flex items-center gap-1.5">
          {engineStatus === 'loading' && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                dark ? 'bg-indigo-500/25 text-indigo-200' : 'bg-indigo-50 text-indigo-700'
              )}
            >
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              {effectiveEngine === 'snap'
                ? isAr
                  ? 'جاري تشغيل Snap Camera Kit...'
                  : 'Loading Snap Camera Kit...'
                : isAr
                  ? 'جاري تشغيل محرك DeepAR...'
                  : 'Loading DeepAR GPU...'}
            </span>
          )}
          {engineStatus === 'ready' && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
                dark ? 'bg-emerald-500/20 text-emerald-200' : 'bg-emerald-50 text-emerald-700'
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              {effectiveEngine === 'snap'
                ? isAr
                  ? `Snap AR جاهز (${snapLenses.length} عدسة)`
                  : `Snap AR Ready (${snapLenses.length} Lenses)`
                : isAr
                  ? 'DeepAR GPU جاهز'
                  : 'DeepAR GPU Ready'}
            </span>
          )}
          {engineStatus === 'error' && (
            <button
              type="button"
              onClick={onRetryEngine}
              className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/35 cursor-pointer"
              title={engineError || undefined}
            >
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
              <span>{isAr ? 'تعذر التشغيل — إعادة المحاولة' : 'Engine Error — Retry'}</span>
              <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
          )}
          {engineStatus === 'idle' && (
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                dark ? 'bg-white/10 text-white/75' : 'bg-slate-100 text-slate-600'
              )}
            >
              <Sparkles className="h-3 w-3 text-fuchsia-400" aria-hidden="true" />
              {effectiveEngine === 'snap'
                ? isAr
                  ? 'عدسات Snap Camera Kit'
                  : 'Snap Camera Kit'
                : isAr
                  ? 'استوديو DeepAR الاحترافي'
                  : 'DeepAR Pro Studio'}
            </span>
          )}
          </div>
          {engineStatus === 'error' && engineError && (
            <p
              dir="ltr"
              className="max-w-[260px] break-words rounded-lg bg-rose-950/60 px-2 py-1 text-[10px] leading-snug text-rose-200"
            >
              {engineError}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1">
          {effectiveEngine === 'snap' && (
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-[9px] font-bold tracking-wide',
                dark
                  ? 'border-yellow-400/40 bg-yellow-400/15 text-yellow-200'
                  : 'border-amber-300 bg-amber-50 text-amber-800'
              )}
            >
              Powered by Snap AR
            </span>
          )}
          {effectiveEngine === 'deepar' && beautyActive && (
            <button
              type="button"
              aria-pressed={Boolean(safeState.compareOriginal)}
              onClick={() => emitState({ compareOriginal: !safeState.compareOriginal })}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold transition cursor-pointer',
                safeState.compareOriginal
                  ? 'bg-amber-500 text-white'
                  : dark
                    ? 'bg-white/10 text-white/85 hover:bg-white/20'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              )}
            >
              {safeState.compareOriginal ? (
                <EyeOff className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Eye className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{isAr ? (safeState.compareOriginal ? 'الأصل' : 'قبل/بعد') : safeState.compareOriginal ? 'Original' : 'Compare'}</span>
            </button>
          )}

          {(anyActive || (effectiveEngine === 'snap' && selectedSnapLensId !== 'none')) && (
            <button
              type="button"
              onClick={() => {
                if (effectiveEngine === 'snap') {
                  onSelectSnapLens?.('none');
                  emitState({ styleId: 'none' });
                } else {
                  resetAll();
                }
              }}
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold transition cursor-pointer',
                dark
                  ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/40'
                  : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
              )}
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{isAr ? 'إعادة ضبط' : 'Reset'}</span>
            </button>
          )}
        </div>
      </div>

      {/* SNAP CAMERA KIT MODE */}
      {effectiveEngine === 'snap' ? (
        <div className="space-y-2.5" data-testid="snap-ar-panel">
          <div
            className={cn(
              'flex gap-1 rounded-xl p-1',
              dark ? 'bg-white/10' : 'bg-slate-100'
            )}
          >
            {[
              { id: 'lenses', icon: Sparkles, label: isAr ? 'عدسات Snap' : 'Snap Lenses' },
              { id: 'styles', icon: Palette, label: isAr ? 'أنماط' : 'Styles' },
            ].map((tabItem) => {
              const Icon = tabItem.icon;
              const active = snapSection === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSnapSection(tabItem.id)}
                  className={cn(
                    'flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition cursor-pointer',
                    active
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-sm'
                      : dark
                        ? 'text-white/75 hover:text-white'
                        : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>{tabItem.label}</span>
                </button>
              );
            })}
          </div>

          {snapSection === 'lenses' && (
            <div className="flex gap-2 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                data-snap-lens="none"
                aria-pressed={selectedSnapLensId === 'none'}
                onClick={() => onSelectSnapLens?.('none')}
                className={cn(
                  'flex w-[76px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 transition active:scale-95 cursor-pointer',
                  selectedSnapLensId === 'none'
                    ? 'border-yellow-400 bg-yellow-400/20 ring-2 ring-yellow-400/40'
                    : dark
                      ? 'border-white/15 bg-white/5 hover:bg-white/10'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                )}
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-700/70 text-lg text-white">
                  🚫
                </span>
                <span className={cn('w-full truncate text-center text-[10px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                  {isAr ? 'بدون' : 'None'}
                </span>
              </button>

              {snapLenses.map((lens) => {
                const active = selectedSnapLensId === lens.id;
                return (
                  <button
                    key={lens.id}
                    type="button"
                    data-snap-lens={lens.id}
                    aria-pressed={active}
                    onClick={() => onSelectSnapLens?.(active ? 'none' : lens.id)}
                    className={cn(
                      'flex w-[76px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 transition active:scale-95 cursor-pointer',
                      active
                        ? 'border-yellow-400 bg-yellow-400/25 ring-2 ring-yellow-400/50'
                        : dark
                          ? 'border-white/15 bg-white/5 hover:bg-white/10'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    )}
                  >
                    {lens.iconUrl ? (
                      <img
                        src={lens.iconUrl}
                        alt={lens.name}
                        className="h-11 w-11 rounded-full border border-white/20 object-cover bg-slate-800"
                        loading="lazy"
                      />
                    ) : (
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-yellow-500 text-lg text-slate-950">
                        <Sparkles className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}
                    <span className={cn('w-full truncate text-center text-[10px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                      {lens.name}
                    </span>
                  </button>
                );
              })}

              {engineStatus === 'ready' && snapLenses.length === 0 && (
                <div className={cn('flex items-center px-3 text-[11px]', dark ? 'text-white/65' : 'text-slate-500')}>
                  {isAr ? 'لا توجد عدسات متاحة في هذه المجموعة بعد.' : 'No lenses found in this lens group yet.'}
                </div>
              )}
            </div>
          )}

          {snapSection === 'styles' && (
            <div className="flex gap-2 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {PRO_STYLE_CATALOG.map((st) => {
                const active = (safeState.styleId || 'none') === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    data-pro-ar-style={st.id}
                    aria-pressed={active}
                    onClick={() => emitState({ styleId: active && st.id !== 'none' ? 'none' : st.id })}
                    className={cn(
                      'flex w-[78px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 transition active:scale-95 cursor-pointer',
                      active
                        ? 'border-indigo-400 bg-indigo-600/30 ring-2 ring-indigo-400/50'
                        : dark
                          ? 'border-white/15 bg-white/5 hover:bg-white/10'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    )}
                  >
                    <span
                      className="flex h-10 w-full items-center justify-center rounded-lg text-lg"
                      style={{ background: st.swatch }}
                      aria-hidden="true"
                    >
                      {st.icon}
                    </span>
                    <span className={cn('w-full truncate text-center text-[10px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                      {isAr ? st.labelAr : st.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
      {/* Category Tabs */}
      <div
        className={cn(
          'flex gap-1 overflow-x-auto rounded-xl p-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          dark ? 'bg-white/10' : 'bg-slate-100'
        )}
      >
        {tabs.map((tabItem) => {
          const Icon = tabItem.icon;
          const active = section === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              data-pro-ar-tab={tabItem.id}
              aria-pressed={active}
              onClick={() => setSection(tabItem.id)}
              className={cn(
                'inline-flex shrink-0 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition cursor-pointer',
                active
                  ? 'bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white shadow-sm'
                  : dark
                    ? 'text-white/75 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{tabItem.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. Looks (1-Tap Presets) */}
      {section === 'looks' && (
        <div className="flex gap-2 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PRO_BEAUTY_LOOKS.map((look) => (
            <button
              key={look.id}
              type="button"
              onClick={() => applyLook(look)}
              className={cn(
                'flex w-[78px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 transition active:scale-95 cursor-pointer',
                dark
                  ? 'border-white/15 bg-white/5 hover:border-fuchsia-400/70 hover:bg-white/10'
                  : 'border-slate-200 bg-white hover:border-fuchsia-400'
              )}
            >
              <span
                className="flex h-10 w-full items-center justify-center rounded-lg text-lg shadow-inner"
                style={{ background: look.swatch }}
                aria-hidden="true"
              >
                {look.icon}
              </span>
              <span className={cn('w-full truncate text-center text-[10px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                {isAr ? look.labelAr : look.label}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* 2. Skin & Sculpt */}
      {section === 'skin' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <BeautySlider
              dark={dark}
              label={isAr ? 'تنعيم البشرة' : 'Skin Smoothing'}
              value={beauty.skin.smoothing}
              onChange={(v) => updateBeautyGroup('skin', { smoothing: v })}
            />
            <BeautySlider
              dark={dark}
              label={isAr ? 'تغطية الأساس' : 'Foundation'}
              value={beauty.skin.foundationAmount}
              onChange={(v) => updateBeautyGroup('skin', { foundationAmount: v })}
            />
          </div>

          {beauty.skin.foundationAmount > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <span className={cn('shrink-0 text-[10px] font-semibold', dark ? 'text-white/70' : 'text-slate-600')}>
                {isAr ? 'درجة البشرة:' : 'Tone:'}
              </span>
              {PRO_FOUNDATION_TONES.map((tone) => (
                <button
                  key={tone.id}
                  type="button"
                  title={isAr ? tone.labelAr : tone.label}
                  onClick={() => updateBeautyGroup('skin', { foundationTone: tone.id })}
                  className={cn(
                    'h-5 w-5 shrink-0 rounded-full border-2 transition cursor-pointer',
                    beauty.skin.foundationTone === tone.id
                      ? 'scale-110 border-fuchsia-400 ring-2 ring-fuchsia-400/50'
                      : 'border-white/40'
                  )}
                  style={{ backgroundColor: tone.hex }}
                />
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-white/10 pt-2">
            <BeautySlider
              dark={dark}
              label={isAr ? 'تنحيف الوجه' : 'Face Slim'}
              min={-60}
              max={80}
              value={beauty.sculpt.faceShape}
              onChange={(v) => updateBeautyGroup('sculpt', { faceShape: v })}
            />
            <BeautySlider
              dark={dark}
              label={isAr ? 'الفك' : 'Jawline'}
              min={-60}
              max={80}
              value={beauty.sculpt.jawlineShape}
              onChange={(v) => updateBeautyGroup('sculpt', { jawlineShape: v })}
            />
            <BeautySlider
              dark={dark}
              label={isAr ? 'الأنف' : 'Nose'}
              min={-60}
              max={60}
              value={beauty.sculpt.noseSize}
              onChange={(v) => updateBeautyGroup('sculpt', { noseSize: v })}
            />
            <BeautySlider
              dark={dark}
              label={isAr ? 'حجم العين' : 'Eye Size'}
              min={-40}
              max={80}
              value={beauty.sculpt.eyeSize}
              onChange={(v) => updateBeautyGroup('sculpt', { eyeSize: v })}
            />
            <BeautySlider
              dark={dark}
              label={isAr ? 'امتلاء الشفاه' : 'Lip Fullness'}
              min={-40}
              max={80}
              value={beauty.sculpt.lipFullness}
              onChange={(v) => updateBeautyGroup('sculpt', { lipFullness: v })}
            />
            <BeautySlider
              dark={dark}
              label={isAr ? 'سمك الحواجب' : 'Brow Thickness'}
              min={-60}
              max={60}
              value={beauty.sculpt.eyebrowsThickness}
              onChange={(v) => updateBeautyGroup('sculpt', { eyebrowsThickness: v })}
            />
            <BeautySlider
              dark={dark}
              label={isAr ? 'ارتفاع الحواجب' : 'Brow Height'}
              min={-60}
              max={60}
              value={beauty.sculpt.eyebrowsHeight}
              onChange={(v) => updateBeautyGroup('sculpt', { eyebrowsHeight: v })}
            />
          </div>
        </div>
      )}

      {/* 3. Makeup (Lips / Eyes / Cheeks) */}
      {section === 'makeup' && (
        <div className="space-y-2.5">
          <div className="flex gap-1.5">
            {[
              { id: 'lips', label: isAr ? 'شفاه' : 'Lips' },
              { id: 'eyes', label: isAr ? 'عيون' : 'Eyes' },
              { id: 'cheeks', label: isAr ? 'خدود' : 'Cheeks' },
            ].map((sub) => (
              <button
                key={sub.id}
                type="button"
                aria-pressed={makeupTab === sub.id}
                onClick={() => setMakeupTab(sub.id)}
                className={cn(
                  'flex-1 rounded-lg py-1 text-[11px] font-bold transition cursor-pointer',
                  makeupTab === sub.id
                    ? 'bg-pink-500 text-white shadow-sm'
                    : dark
                      ? 'bg-white/10 text-white/75 hover:bg-white/20'
                      : 'bg-slate-200/70 text-slate-700'
                )}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {makeupTab === 'lips' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <ToggleChip
                  dark={dark}
                  active={Boolean(beauty.lips.lipstickEnabled)}
                  onClick={() => updateBeautyGroup('lips', { lipstickEnabled: !beauty.lips.lipstickEnabled })}
                  label={isAr ? 'أحمر شفاه' : 'Lipstick'}
                />
                <ToggleChip
                  dark={dark}
                  active={Boolean(beauty.lips.glossEnabled)}
                  onClick={() => updateBeautyGroup('lips', { glossEnabled: !beauty.lips.glossEnabled })}
                  label={isAr ? 'ملمع شفاه' : 'Lip Gloss'}
                />
              </div>

              {beauty.lips.lipstickEnabled && (
                <div className="space-y-1.5">
                  <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {PRO_LIPSTICK_SHADES.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        title={isAr ? sh.labelAr : sh.label}
                        onClick={() => updateBeautyGroup('lips', { shade: sh.id, lipstickEnabled: true })}
                        className={cn(
                          'flex shrink-0 flex-col items-center gap-0.5 cursor-pointer',
                        )}
                      >
                        <span
                          className={cn(
                            'h-6 w-6 rounded-full border-2 transition',
                            beauty.lips.shade === sh.id
                              ? 'scale-110 border-white ring-2 ring-pink-400'
                              : 'border-white/30'
                          )}
                          style={{ backgroundColor: sh.hex }}
                        />
                        <span className={cn('text-[9px]', dark ? 'text-white/75' : 'text-slate-600')}>
                          {isAr ? sh.labelAr.split(' ')[0] : sh.label.split(' ')[0]}
                        </span>
                      </button>
                    ))}
                  </div>
                  <BeautySlider
                    dark={dark}
                    label={isAr ? 'شدة اللون' : 'Lipstick Intensity'}
                    value={beauty.lips.amount}
                    onChange={(v) => updateBeautyGroup('lips', { amount: v })}
                    accent="accent-pink-500"
                  />
                </div>
              )}

              {beauty.lips.glossEnabled && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1">
                    {PRO_LIPGLOSS_TEMPLATES.map((g) => (
                      <ToggleChip
                        key={g.id}
                        dark={dark}
                        active={beauty.lips.gloss === g.id}
                        onClick={() => updateBeautyGroup('lips', { gloss: g.id, glossEnabled: true })}
                        label={isAr ? g.labelAr : g.label}
                      />
                    ))}
                  </div>
                  <BeautySlider
                    dark={dark}
                    label={isAr ? 'شدة اللمعة' : 'Gloss Intensity'}
                    value={beauty.lips.glossAmount}
                    onChange={(v) => updateBeautyGroup('lips', { glossAmount: v })}
                    accent="accent-pink-400"
                  />
                </div>
              )}
            </div>
          )}

          {makeupTab === 'eyes' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                <ToggleChip
                  dark={dark}
                  active={Boolean(beauty.eyes.eyeshadowEnabled)}
                  onClick={() => updateBeautyGroup('eyes', { eyeshadowEnabled: !beauty.eyes.eyeshadowEnabled })}
                  label={isAr ? 'ظل عيون' : 'Eyeshadow'}
                />
                <ToggleChip
                  dark={dark}
                  active={Boolean(beauty.eyes.eyelinerEnabled)}
                  onClick={() => updateBeautyGroup('eyes', { eyelinerEnabled: !beauty.eyes.eyelinerEnabled })}
                  label={isAr ? 'آيلاينر' : 'Eyeliner'}
                />
                <ToggleChip
                  dark={dark}
                  active={Boolean(beauty.eyes.eyelashesEnabled)}
                  onClick={() => updateBeautyGroup('eyes', { eyelashesEnabled: !beauty.eyes.eyelashesEnabled })}
                  label={isAr ? 'رموش' : 'Eyelashes'}
                />
                <ToggleChip
                  dark={dark}
                  active={Boolean(beauty.eyes.eyeColorEnabled)}
                  onClick={() => updateBeautyGroup('eyes', { eyeColorEnabled: !beauty.eyes.eyeColorEnabled })}
                  label={isAr ? 'عدسات لون' : 'Eye Color'}
                />
              </div>

              {beauty.eyes.eyeshadowEnabled && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRO_EYESHADOW_LOOKS.map((l) => (
                    <ToggleChip
                      key={l.id}
                      dark={dark}
                      active={beauty.eyes.eyeshadowLook === l.id}
                      onClick={() => updateBeautyGroup('eyes', { eyeshadowLook: l.id })}
                      label={isAr ? l.labelAr : l.label}
                    />
                  ))}
                  <input
                    type="color"
                    value={beauty.eyes.eyeshadowColor}
                    onChange={(e) => updateBeautyGroup('eyes', { eyeshadowColor: e.target.value })}
                    aria-label={isAr ? 'لون ظل العيون' : 'Eyeshadow color'}
                    className="h-6 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </div>
              )}

              {beauty.eyes.eyelinerEnabled && (
                <div className="flex flex-wrap gap-1">
                  {PRO_EYELINER_LOOKS.map((l) => (
                    <ToggleChip
                      key={l.id}
                      dark={dark}
                      active={beauty.eyes.eyelinerLook === l.id}
                      onClick={() => updateBeautyGroup('eyes', { eyelinerLook: l.id })}
                      label={isAr ? l.labelAr : l.label}
                    />
                  ))}
                </div>
              )}

              {beauty.eyes.eyelashesEnabled && (
                <div className="flex flex-wrap gap-1">
                  {PRO_EYELASH_LOOKS.map((l) => (
                    <ToggleChip
                      key={l.id}
                      dark={dark}
                      active={beauty.eyes.eyelashesLook === l.id}
                      onClick={() => updateBeautyGroup('eyes', { eyelashesLook: l.id })}
                      label={isAr ? l.labelAr : l.label}
                    />
                  ))}
                </div>
              )}

              {beauty.eyes.eyeColorEnabled && (
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {PRO_EYE_COLORS.map((ec) => (
                    <button
                      key={ec.id}
                      type="button"
                      title={isAr ? ec.labelAr : ec.label}
                      onClick={() => updateBeautyGroup('eyes', { eyeColor: ec.hex, eyeColorEnabled: true })}
                      className={cn(
                        'flex shrink-0 flex-col items-center gap-0.5 cursor-pointer'
                      )}
                    >
                      <span
                        className={cn(
                          'h-6 w-6 rounded-full border-2 transition',
                          beauty.eyes.eyeColor === ec.hex
                            ? 'scale-110 border-white ring-2 ring-cyan-400'
                            : 'border-white/30'
                        )}
                        style={{ backgroundColor: ec.hex }}
                      />
                      <span className={cn('text-[9px]', dark ? 'text-white/75' : 'text-slate-600')}>
                        {isAr ? ec.labelAr.split(' ')[0] : ec.label.split(' ')[0]}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {makeupTab === 'cheeks' && (
            <div className="space-y-2">
              <BeautySlider
                dark={dark}
                label={isAr ? 'أحمر الخدود' : 'Blush'}
                value={beauty.cheeks.blushIntensity}
                onChange={(v) => updateBeautyGroup('cheeks', { blushIntensity: v })}
                accent="accent-rose-400"
              />
              {beauty.cheeks.blushIntensity > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRO_BLUSH_COLORS.map((bc) => (
                    <button
                      key={bc.id}
                      type="button"
                      title={isAr ? bc.labelAr : bc.label}
                      onClick={() => updateBeautyGroup('cheeks', { blushColor: bc.hex })}
                      className={cn(
                        'h-5 w-5 rounded-full border-2 transition cursor-pointer',
                        beauty.cheeks.blushColor === bc.hex
                          ? 'scale-110 border-white ring-2 ring-rose-400'
                          : 'border-white/30'
                      )}
                      style={{ backgroundColor: bc.hex }}
                    />
                  ))}
                  {PRO_BLUSH_SHAPES.map((sh) => (
                    <ToggleChip
                      key={sh.id}
                      dark={dark}
                      active={beauty.cheeks.blushArea === sh.id}
                      onClick={() => updateBeautyGroup('cheeks', { blushArea: sh.id })}
                      label={isAr ? sh.labelAr : sh.label}
                    />
                  ))}
                </div>
              )}

              <BeautySlider
                dark={dark}
                label={isAr ? 'كونتور الوجه' : 'Contour'}
                value={beauty.cheeks.contourIntensity}
                onChange={(v) => updateBeautyGroup('cheeks', { contourIntensity: v })}
                accent="accent-amber-500"
              />
              {beauty.cheeks.contourIntensity > 0 && (
                <div className="flex items-center gap-1.5">
                  {PRO_CONTOUR_SHADES.map((cs) => (
                    <button
                      key={cs.id}
                      type="button"
                      title={isAr ? cs.labelAr : cs.label}
                      onClick={() => updateBeautyGroup('cheeks', { contourShade: cs.id })}
                      className={cn(
                        'h-5 w-5 rounded-full border-2 transition cursor-pointer',
                        beauty.cheeks.contourShade === cs.id
                          ? 'scale-110 border-white ring-2 ring-amber-400'
                          : 'border-white/30'
                      )}
                      style={{ backgroundColor: cs.hex }}
                    />
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <div className="flex-1">
                  <BeautySlider
                    dark={dark}
                    label={isAr ? 'هايلايتر' : 'Highlighter'}
                    value={beauty.cheeks.highlighterIntensity}
                    onChange={(v) => updateBeautyGroup('cheeks', { highlighterIntensity: v })}
                    accent="accent-yellow-300"
                  />
                </div>
                <ToggleChip
                  dark={dark}
                  active={Boolean(beauty.cheeks.cheekGlitter)}
                  onClick={() => updateBeautyGroup('cheeks', { cheekGlitter: !beauty.cheeks.cheekGlitter })}
                  label={isAr ? 'جليتر' : 'Glitter'}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. 3D Effects & Accessories (.deepar GPU PBR Models) */}
      {section === 'effects3d' && (
        <div className="flex gap-2 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PRO_ACCESSORY_CATALOG.map((item) => {
            const active = (safeState.accessoryId || 'none') === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-pro-ar-accessory={item.id}
                aria-pressed={active}
                onClick={() => emitState({ accessoryId: active && item.id !== 'none' ? 'none' : item.id })}
                className={cn(
                  'flex w-[78px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 transition active:scale-95 cursor-pointer',
                  active
                    ? 'border-fuchsia-400 bg-fuchsia-600/30 ring-2 ring-fuchsia-400/50'
                    : dark
                      ? 'border-white/15 bg-white/5 hover:bg-white/10'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                )}
              >
                <span
                  className="flex h-10 w-full items-center justify-center rounded-lg text-lg"
                  style={{ background: item.swatch }}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span className={cn('w-full truncate text-center text-[10px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                  {isAr ? item.labelAr : item.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 5. Styles (Full-frame Studio / Cartoon / Anime / Glam Grades) */}
      {section === 'styles' && (
        <div className="flex gap-2 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {PRO_STYLE_CATALOG.map((st) => {
            const active = (safeState.styleId || 'none') === st.id;
            return (
              <button
                key={st.id}
                type="button"
                data-pro-ar-style={st.id}
                aria-pressed={active}
                onClick={() => emitState({ styleId: active && st.id !== 'none' ? 'none' : st.id })}
                className={cn(
                  'flex w-[78px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 transition active:scale-95 cursor-pointer',
                  active
                    ? 'border-indigo-400 bg-indigo-600/30 ring-2 ring-indigo-400/50'
                    : dark
                      ? 'border-white/15 bg-white/5 hover:bg-white/10'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                )}
              >
                <span
                  className="flex h-10 w-full items-center justify-center rounded-lg text-lg"
                  style={{ background: st.swatch }}
                  aria-hidden="true"
                >
                  {st.icon}
                </span>
                <span className={cn('w-full truncate text-center text-[10px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                  {isAr ? st.labelAr : st.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
}
