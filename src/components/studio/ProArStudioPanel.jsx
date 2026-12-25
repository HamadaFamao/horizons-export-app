import React, { useRef, useState } from 'react';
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
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import {
  PRO_ACCESSORY_CATALOG,
  PRO_ACCESSORY_CATEGORIES,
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

const SKIN_SCULPT_ATTRS = [
  { id: 'smoothing', group: 'skin', field: 'smoothing', min: 0, max: 100, label: 'Smooth', labelAr: 'تنعيم' },
  { id: 'foundationAmount', group: 'skin', field: 'foundationAmount', min: 0, max: 100, label: 'Foundation', labelAr: 'أساس' },
  { id: 'faceShape', group: 'sculpt', field: 'faceShape', min: -60, max: 80, label: 'Face Slim', labelAr: 'الوجه' },
  { id: 'jawlineShape', group: 'sculpt', field: 'jawlineShape', min: -60, max: 80, label: 'Jawline', labelAr: 'الفك' },
  { id: 'noseSize', group: 'sculpt', field: 'noseSize', min: -60, max: 60, label: 'Nose', labelAr: 'الأنف' },
  { id: 'eyeSize', group: 'sculpt', field: 'eyeSize', min: -40, max: 80, label: 'Eyes', labelAr: 'العين' },
  { id: 'lipFullness', group: 'sculpt', field: 'lipFullness', min: -40, max: 80, label: 'Lips', labelAr: 'الشفاه' },
  { id: 'eyebrowsThickness', group: 'sculpt', field: 'eyebrowsThickness', min: -60, max: 60, label: 'Brow Width', labelAr: 'سمك الحواجب' },
  { id: 'eyebrowsHeight', group: 'sculpt', field: 'eyebrowsHeight', min: -60, max: 60, label: 'Brow Height', labelAr: 'ارتفاع الحواجب' },
];

function BeautySlider({ label, value, min = 0, max = 100, step = 1, onChange, dark = true, accent = 'accent-fuchsia-500' }) {
  return (
    <label className="flex items-center gap-2 text-[10px]">
      <span className={cn('shrink-0 font-semibold whitespace-nowrap', dark ? 'text-white/85' : 'text-slate-700')}>
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={cn('h-1.5 flex-1 cursor-pointer', accent)}
      />
      <span dir="ltr" className={cn('w-7 shrink-0 text-end font-bold tabular-nums', dark ? 'text-fuchsia-200' : 'text-fuchsia-700')}>
        {value}
      </span>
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
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
        active
          ? 'border-fuchsia-400 bg-fuchsia-600 text-white shadow-sm'
          : dark
            ? 'border-white/20 bg-white/10 text-white/80 hover:bg-white/20'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
      )}
    >
      {active && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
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
  applyingSnapLensId = null,
  canUndo = false,
  onUndo,
  onClose,
  accessoryCatalog = PRO_ACCESSORY_CATALOG,
  applyingAccessoryId = null,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [section, setSection] = useState('looks'); // 'looks' | 'skin' | 'makeup' | 'effects3d' | 'styles'
  const [snapSection, setSnapSection] = useState('lenses'); // 'lenses' | 'styles'
  const [makeupTab, setMakeupTab] = useState('lips'); // 'lips' | 'eyes' | 'cheeks'
  const [selectedEyeTool, setSelectedEyeTool] = useState('eyeColor'); // 'eyeColor' | 'eyelashes' | 'eyeliner' | 'eyeshadow'
  const [selectedLipTool, setSelectedLipTool] = useState('lipstick'); // 'lipstick' | 'gloss'
  const [accessoryCategory, setAccessoryCategory] = useState('all');
  const [selectedSkinAttr, setSelectedSkinAttr] = useState('smoothing');
  const [selectedCheekAttr, setSelectedCheekAttr] = useState('blush'); // 'blush' | 'contour' | 'highlighter'
  const preLookBeautyRef = useRef(null);

  const safeAccessoryCatalog =
    Array.isArray(accessoryCatalog) && accessoryCatalog.length > 0
      ? accessoryCatalog
      : PRO_ACCESSORY_CATALOG;
  const presentAccessoryCategories = PRO_ACCESSORY_CATEGORIES.filter((cat) => {
    if (cat.id === 'all') return true;
    return safeAccessoryCatalog.some((item) => item.id !== 'none' && item.category === cat.id);
  });
  const filteredAccessories =
    accessoryCategory === 'all'
      ? safeAccessoryCatalog
      : safeAccessoryCatalog.filter((item) => item.id === 'none' || item.category === accessoryCategory);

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
  const activeLookId = safeState.activeLookId || null;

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
      activeLookId: null,
      compareOriginal: false,
    });
  };

  const handleToggleLook = (look) => {
    // Tapping the active look (or None) removes ONLY the look without resetting 3D/Style/Filter/BG
    if (!look || activeLookId === look.id) {
      const restored = preLookBeautyRef.current || createDefaultProBeautyState();
      preLookBeautyRef.current = null;
      emitState({
        beauty: restored,
        activeLookId: null,
        compareOriginal: false,
      });
      return;
    }

    if (!activeLookId) {
      preLookBeautyRef.current = JSON.parse(JSON.stringify(beauty));
    }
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
      activeLookId: look.id,
      compareOriginal: false,
    });
  };

  const resetAll = () => {
    preLookBeautyRef.current = null;
    onChange?.(createDefaultProArState());
  };

  const activeSkinDef = SKIN_SCULPT_ATTRS.find((a) => a.id === selectedSkinAttr) || SKIN_SCULPT_ATTRS[0];
  const activeSkinVal = Number(beauty[activeSkinDef.group]?.[activeSkinDef.field]) || 0;

  const tabs = [
    { id: 'looks', icon: Wand2, label: isAr ? 'إطلالات' : 'Looks' },
    { id: 'skin', icon: SlidersHorizontal, label: isAr ? 'بشرة ونحت' : 'Sculpt' },
    { id: 'makeup', icon: Sparkles, label: isAr ? 'مكياج' : 'Makeup' },
    { id: 'effects3d', icon: Box, label: isAr ? '3D' : '3D' },
    { id: 'styles', icon: Palette, label: isAr ? 'أنماط' : 'Styles' },
  ];

  return (
    <div className="space-y-1.5" data-testid="pro-ar-studio-panel">
      {/* Ultra-slim Engine Switcher + Integrated Close Button */}
      <div className="flex items-center gap-1.5">
        {deeparAvailable && snapAvailable ? (
          <div
            className={cn(
              'grid flex-1 grid-cols-2 gap-1 rounded-xl p-0.5',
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
                'rounded-lg px-2 py-1 text-[10px] font-bold transition cursor-pointer truncate',
                effectiveEngine === 'deepar'
                  ? 'bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white shadow-sm'
                  : dark
                    ? 'text-white/75 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              )}
            >
              {isAr ? '✨ DeepAR' : '✨ DeepAR'}
            </button>
            <button
              type="button"
              data-ar-engine="snap"
              aria-pressed={effectiveEngine === 'snap'}
              onClick={() => onEngineChange?.('snap')}
              className={cn(
                'rounded-lg px-2 py-1 text-[10px] font-bold transition cursor-pointer truncate',
                effectiveEngine === 'snap'
                  ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-sm'
                  : dark
                    ? 'text-white/75 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              )}
            >
              {isAr ? '👻 Snap AR' : '👻 Snap AR'}
            </button>
          </div>
        ) : (
          <span className={cn('flex-1 text-[10px] font-bold', dark ? 'text-white/85' : 'text-slate-700')}>
            {effectiveEngine === 'snap' ? '👻 Snap AR' : '✨ DeepAR Pro'}
          </span>
        )}

        {/* Undo Last Action */}
        {canUndo && onUndo && (
          <button
            type="button"
            data-testid="pro-ar-undo-btn"
            onClick={onUndo}
            title={isAr ? 'تراجع عن آخر تعديل' : 'Undo last change'}
            aria-label={isAr ? 'تراجع عن آخر تعديل' : 'Undo last change'}
            className={cn(
              'inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-[10px] font-bold transition cursor-pointer',
              dark ? 'bg-white/12 text-white hover:bg-white/25' : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
            )}
          >
            <Undo2 className="h-3 w-3" aria-hidden="true" />
            <span>{isAr ? 'تراجع' : 'Undo'}</span>
          </button>
        )}

        {effectiveEngine === 'deepar' && beautyActive && (
          <button
            type="button"
            aria-pressed={Boolean(safeState.compareOriginal)}
            onClick={() => emitState({ compareOriginal: !safeState.compareOriginal })}
            title={isAr ? 'قبل / بعد' : 'Before / After'}
            aria-label={isAr ? 'قبل / بعد' : 'Before / After'}
            className={cn(
              'inline-flex shrink-0 items-center justify-center rounded-full p-1 transition cursor-pointer',
              safeState.compareOriginal
                ? 'bg-amber-500 text-white'
                : dark
                  ? 'bg-white/12 text-white/85 hover:bg-white/25'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            )}
          >
            {safeState.compareOriginal ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            )}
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
            title={isAr ? 'إعادة ضبط الكل' : 'Reset all'}
            aria-label={isAr ? 'إعادة ضبط الكل' : 'Reset all'}
            className={cn(
              'inline-flex shrink-0 items-center justify-center rounded-full p-1 transition cursor-pointer',
              dark
                ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/40'
                : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
            )}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="inline-flex shrink-0 items-center justify-center rounded-full bg-white/12 p-1 text-white/85 hover:bg-white/25 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Inline Loading / Error Status (hidden when Ready to save vertical height!) */}
      {(engineStatus === 'loading' || engineStatus === 'error') && (
        <div className="flex flex-wrap items-center gap-1.5">
          {engineStatus === 'loading' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/25 px-2 py-0.5 text-[10px] font-bold text-indigo-200">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              {effectiveEngine === 'snap'
                ? isAr ? 'جاري تشغيل Snap...' : 'Loading Snap...'
                : isAr ? 'جاري تشغيل DeepAR...' : 'Loading DeepAR...'}
            </span>
          )}
          {engineStatus === 'error' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onRetryEngine}
                className="inline-flex items-center gap-1 rounded-full bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/35 cursor-pointer"
              >
                <AlertCircle className="h-3 w-3" aria-hidden="true" />
                <span>{isAr ? 'إعادة المحاولة' : 'Retry'}</span>
                <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
              {engineError && (
                <p
                  dir="ltr"
                  className="max-w-[260px] break-words rounded-lg bg-rose-950/60 px-2 py-0.5 text-[9px] leading-snug text-rose-200"
                >
                  {engineError}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* SNAP CAMERA KIT MODE */}
      {effectiveEngine === 'snap' ? (
        <div className="space-y-1.5" data-testid="snap-ar-panel">
          <div className="flex items-center gap-1">
            <div className={cn('flex flex-1 gap-1 rounded-lg p-0.5', dark ? 'bg-white/10' : 'bg-slate-100')}>
              {[
                { id: 'lenses', icon: Sparkles, label: isAr ? `عدسات (${snapLenses.length})` : `Lenses (${snapLenses.length})` },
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
                      'flex-1 inline-flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition cursor-pointer',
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
            <span
              className={cn(
                'shrink-0 rounded-full border px-1.5 py-0.5 text-[8px] font-bold tracking-wide',
                dark
                  ? 'border-yellow-400/40 bg-yellow-400/15 text-yellow-200'
                  : 'border-amber-300 bg-amber-50 text-amber-800'
              )}
            >
              Snap AR
            </span>
          </div>

          {snapSection === 'lenses' && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                data-snap-lens="none"
                aria-pressed={selectedSnapLensId === 'none'}
                onClick={() => onSelectSnapLens?.('none')}
                className={cn(
                  'flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border p-1 transition active:scale-95 cursor-pointer',
                  selectedSnapLensId === 'none'
                    ? 'border-yellow-400 bg-yellow-400/20 ring-1 ring-yellow-400/40'
                    : dark
                      ? 'border-white/15 bg-white/5 hover:bg-white/10'
                      : 'border-slate-200 bg-white hover:bg-slate-100'
                )}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-700/70 text-sm text-white">
                  🚫
                </span>
                <span className={cn('w-full truncate text-center text-[9px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                  {isAr ? 'بدون' : 'None'}
                </span>
              </button>

              {snapLenses.map((lens) => {
                const active = selectedSnapLensId === lens.id;
                const applying = applyingSnapLensId === lens.id;
                return (
                  <button
                    key={lens.id}
                    type="button"
                    data-snap-lens={lens.id}
                    aria-pressed={active}
                    onClick={() => onSelectSnapLens?.(active ? 'none' : lens.id)}
                    className={cn(
                      'flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border p-1 transition active:scale-95 cursor-pointer',
                      active
                        ? 'border-yellow-400 bg-yellow-400/25 ring-1 ring-yellow-400/50'
                        : dark
                          ? 'border-white/15 bg-white/5 hover:bg-white/10'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    )}
                  >
                    <span className="relative h-10 w-10 shrink-0">
                      {lens.iconUrl ? (
                        <img
                          src={lens.iconUrl}
                          alt={lens.name}
                          className="h-10 w-10 rounded-full border border-white/20 object-cover bg-slate-800"
                          loading="lazy"
                        />
                      ) : (
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-yellow-500 text-slate-950">
                          <Sparkles className="h-4 w-4" aria-hidden="true" />
                        </span>
                      )}
                      {applying && (
                        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55">
                          <Loader2 className="h-4 w-4 animate-spin text-yellow-300" aria-hidden="true" />
                        </span>
                      )}
                    </span>
                    <span className={cn('w-full truncate text-center text-[9px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                      {lens.name}
                    </span>
                  </button>
                );
              })}

              {engineStatus === 'ready' && snapLenses.length === 0 && (
                <div className={cn('flex items-center px-2 text-[10px]', dark ? 'text-white/65' : 'text-slate-500')}>
                  {isAr ? 'لا توجد عدسات متاحة بعد.' : 'No lenses found yet.'}
                </div>
              )}
            </div>
          )}

          {snapSection === 'styles' && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                      'flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border p-1 transition active:scale-95 cursor-pointer',
                      active
                        ? 'border-indigo-400 bg-indigo-600/30 ring-1 ring-indigo-400/50'
                        : dark
                          ? 'border-white/15 bg-white/5 hover:bg-white/10'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    )}
                  >
                    <span
                      className="flex h-8 w-full items-center justify-center rounded-lg text-sm"
                      style={{ background: st.swatch }}
                      aria-hidden="true"
                    >
                      {st.icon}
                    </span>
                    <span className={cn('w-full truncate text-center text-[9px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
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
          {/* Compact Category Tabs */}
          <div
            className={cn(
              'flex gap-1 overflow-x-auto rounded-lg p-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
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
                    'flex-1 inline-flex shrink-0 items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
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

          {/* 1. Looks (1-Tap Presets with Toggle-Off preserving 3D/Style/Filter/BG!) */}
          {section === 'looks' && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                data-pro-ar-look="none"
                aria-pressed={!activeLookId}
                onClick={() => handleToggleLook(null)}
                className={cn(
                  'flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border p-1 transition active:scale-95 cursor-pointer',
                  !activeLookId
                    ? 'border-fuchsia-400 bg-fuchsia-600/25 ring-1 ring-fuchsia-400/50'
                    : dark
                      ? 'border-white/15 bg-white/5 hover:bg-white/10'
                      : 'border-slate-200 bg-white hover:border-fuchsia-400'
                )}
              >
                <span className="flex h-8 w-full items-center justify-center rounded-lg bg-slate-700/70 text-sm">
                  🚫
                </span>
                <span className={cn('w-full truncate text-center text-[9px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                  {isAr ? 'بدون' : 'None'}
                </span>
              </button>

              {PRO_BEAUTY_LOOKS.map((look) => {
                const active = activeLookId === look.id;
                return (
                  <button
                    key={look.id}
                    type="button"
                    data-pro-ar-look={look.id}
                    aria-pressed={active}
                    onClick={() => handleToggleLook(look)}
                    className={cn(
                      'flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border p-1 transition active:scale-95 cursor-pointer',
                      active
                        ? 'border-fuchsia-400 bg-fuchsia-600/30 ring-2 ring-fuchsia-400/60'
                        : dark
                          ? 'border-white/15 bg-white/5 hover:border-fuchsia-400/70 hover:bg-white/10'
                          : 'border-slate-200 bg-white hover:border-fuchsia-400'
                    )}
                  >
                    <span
                      className="flex h-8 w-full items-center justify-center rounded-lg text-base shadow-inner"
                      style={{ background: look.swatch }}
                      aria-hidden="true"
                    >
                      {look.icon}
                    </span>
                    <span className={cn('w-full truncate text-center text-[9px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                      {isAr ? look.labelAr : look.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 2. Skin & Sculpt — TikTok-Style SINGLE Slider + Horizontal Attribute Pills */}
          {section === 'skin' && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  <BeautySlider
                    dark={dark}
                    label={isAr ? activeSkinDef.labelAr : activeSkinDef.label}
                    min={activeSkinDef.min}
                    max={activeSkinDef.max}
                    value={activeSkinVal}
                    onChange={(v) => updateBeautyGroup(activeSkinDef.group, { [activeSkinDef.field]: v })}
                  />
                </div>
                {activeSkinVal !== 0 && (
                  <button
                    type="button"
                    onClick={() => updateBeautyGroup(activeSkinDef.group, { [activeSkinDef.field]: 0 })}
                    title={isAr ? 'تصفير' : 'Reset to 0'}
                    className="rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-bold text-white/80 hover:bg-white/20 cursor-pointer"
                  >
                    0
                  </button>
                )}
              </div>

              {selectedSkinAttr === 'foundationAmount' && beauty.skin.foundationAmount > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {PRO_FOUNDATION_TONES.map((tone) => (
                    <button
                      key={tone.id}
                      type="button"
                      title={isAr ? tone.labelAr : tone.label}
                      onClick={() => updateBeautyGroup('skin', { foundationTone: tone.id })}
                      className={cn(
                        'h-4 w-4 shrink-0 rounded-full border-2 transition cursor-pointer',
                        beauty.skin.foundationTone === tone.id
                          ? 'scale-110 border-fuchsia-400 ring-1 ring-fuchsia-400/60'
                          : 'border-white/40'
                      )}
                      style={{ backgroundColor: tone.hex }}
                    />
                  ))}
                </div>
              )}

              <div className="flex gap-1 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {SKIN_SCULPT_ATTRS.map((attr) => {
                  const val = Number(beauty[attr.group]?.[attr.field]) || 0;
                  const active = selectedSkinAttr === attr.id;
                  return (
                    <button
                      key={attr.id}
                      type="button"
                      data-skin-attr={attr.id}
                      aria-pressed={active}
                      onClick={() => setSelectedSkinAttr(attr.id)}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
                        active
                          ? 'border-fuchsia-400 bg-fuchsia-600 text-white'
                          : val !== 0
                            ? 'border-fuchsia-400/50 bg-fuchsia-500/20 text-fuchsia-100'
                            : dark
                              ? 'border-white/15 bg-white/8 text-white/75 hover:bg-white/15'
                              : 'border-slate-200 bg-white text-slate-700'
                      )}
                    >
                      <span>{isAr ? attr.labelAr : attr.label}</span>
                      {val !== 0 && (
                        <span dir="ltr" className="rounded bg-black/25 px-1 text-[8px] tabular-nums">
                          {val}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3. Makeup (Compact Lips / Eyes / Cheeks) */}
          {section === 'makeup' && (
            <div className="space-y-1.5">
              <div className="flex gap-1">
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
                      'flex-1 rounded-md py-0.5 text-[10px] font-bold transition cursor-pointer',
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
                <div className="space-y-1">
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <ToggleChip
                      dark={dark}
                      active={Boolean(beauty.lips.lipstickEnabled)}
                      onClick={() => {
                        setSelectedLipTool('lipstick');
                        if (!beauty.lips.lipstickEnabled) {
                          updateBeautyGroup('lips', { lipstickEnabled: true });
                        }
                      }}
                      label={isAr ? 'أحمر' : 'Lipstick'}
                    />
                    <ToggleChip
                      dark={dark}
                      active={Boolean(beauty.lips.glossEnabled)}
                      onClick={() => {
                        setSelectedLipTool('gloss');
                        if (!beauty.lips.glossEnabled) {
                          updateBeautyGroup('lips', { glossEnabled: true });
                        }
                      }}
                      label={isAr ? 'ملمع' : 'Gloss'}
                    />
                    {selectedLipTool === 'lipstick' && beauty.lips.lipstickEnabled && (
                      <>
                        <button
                          type="button"
                          data-lip-tool-off="lipstick"
                          onClick={() => updateBeautyGroup('lips', { lipstickEnabled: false })}
                          className={cn(
                            'inline-flex shrink-0 items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
                            dark
                              ? 'border-rose-400/40 bg-rose-500/20 text-rose-100 hover:bg-rose-500/35'
                              : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          )}
                        >
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>{isAr ? 'إيقاف' : 'Off'}</span>
                        </button>
                        {PRO_LIPSTICK_SHADES.map((sh) => (
                          <button
                            key={sh.id}
                            type="button"
                            title={isAr ? sh.labelAr : sh.label}
                            onClick={() => updateBeautyGroup('lips', { shade: sh.id, lipstickEnabled: true })}
                            className={cn(
                              'h-5 w-5 shrink-0 rounded-full border-2 transition cursor-pointer',
                              beauty.lips.shade === sh.id ? 'scale-110 border-white ring-1 ring-pink-400' : 'border-white/30'
                            )}
                            style={{ backgroundColor: sh.hex }}
                          />
                        ))}
                      </>
                    )}
                    {selectedLipTool === 'gloss' && beauty.lips.glossEnabled && (
                      <>
                        <button
                          type="button"
                          data-lip-tool-off="gloss"
                          onClick={() => updateBeautyGroup('lips', { glossEnabled: false })}
                          className={cn(
                            'inline-flex shrink-0 items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
                            dark
                              ? 'border-rose-400/40 bg-rose-500/20 text-rose-100 hover:bg-rose-500/35'
                              : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          )}
                        >
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                          <span>{isAr ? 'إيقاف' : 'Off'}</span>
                        </button>
                        {PRO_LIPGLOSS_TEMPLATES.map((g) => (
                          <ToggleChip
                            key={g.id}
                            dark={dark}
                            active={beauty.lips.gloss === g.id}
                            onClick={() => updateBeautyGroup('lips', { gloss: g.id, glossEnabled: true })}
                            label={isAr ? g.labelAr : g.label}
                          />
                        ))}
                      </>
                    )}
                  </div>
                  {selectedLipTool === 'lipstick' && beauty.lips.lipstickEnabled ? (
                    <BeautySlider
                      dark={dark}
                      label={isAr ? 'شدة اللون' : 'Intensity'}
                      value={beauty.lips.amount}
                      onChange={(v) => updateBeautyGroup('lips', { amount: v })}
                      accent="accent-pink-500"
                    />
                  ) : selectedLipTool === 'gloss' && beauty.lips.glossEnabled ? (
                    <BeautySlider
                      dark={dark}
                      label={isAr ? 'شدة اللمعة' : 'Gloss'}
                      value={beauty.lips.glossAmount}
                      onChange={(v) => updateBeautyGroup('lips', { glossAmount: v })}
                      accent="accent-pink-400"
                    />
                  ) : null}
                </div>
              )}

              {makeupTab === 'eyes' && (
                <div className="space-y-1">
                  <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {[
                      { id: 'eyeColor', enabledKey: 'eyeColorEnabled', label: isAr ? 'عدسات' : 'Color' },
                      { id: 'eyelashes', enabledKey: 'eyelashesEnabled', label: isAr ? 'رموش' : 'Lashes' },
                      { id: 'eyeliner', enabledKey: 'eyelinerEnabled', label: isAr ? 'آيلاينر' : 'Liner' },
                      { id: 'eyeshadow', enabledKey: 'eyeshadowEnabled', label: isAr ? 'ظل' : 'Shadow' },
                    ].map((tool) => {
                      const isOn = Boolean(beauty.eyes[tool.enabledKey]);
                      const isFocused = selectedEyeTool === tool.id;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          data-eye-tool={tool.id}
                          aria-pressed={isOn}
                          onClick={() => {
                            setSelectedEyeTool(tool.id);
                            if (!isOn) {
                              updateBeautyGroup('eyes', { [tool.enabledKey]: true });
                            }
                          }}
                          className={cn(
                            'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
                            isOn && isFocused
                              ? 'border-fuchsia-300 bg-fuchsia-600 text-white shadow-sm ring-1 ring-white/50'
                              : isOn
                                ? 'border-fuchsia-400/70 bg-fuchsia-600/45 text-white'
                                : dark
                                  ? 'border-white/20 bg-white/10 text-white/80 hover:bg-white/20'
                                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                          )}
                        >
                          {isOn && <Check className="h-2.5 w-2.5" aria-hidden="true" />}
                          <span>{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {((selectedEyeTool === 'eyeColor' && beauty.eyes.eyeColorEnabled) ||
                    (selectedEyeTool === 'eyelashes' && beauty.eyes.eyelashesEnabled) ||
                    (selectedEyeTool === 'eyeliner' && beauty.eyes.eyelinerEnabled) ||
                    (selectedEyeTool === 'eyeshadow' && beauty.eyes.eyeshadowEnabled)) && (
                    <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      <button
                        type="button"
                        data-eye-tool-off={selectedEyeTool}
                        onClick={() => {
                          const map = {
                            eyeColor: 'eyeColorEnabled',
                            eyelashes: 'eyelashesEnabled',
                            eyeliner: 'eyelinerEnabled',
                            eyeshadow: 'eyeshadowEnabled',
                          };
                          updateBeautyGroup('eyes', { [map[selectedEyeTool]]: false });
                        }}
                        className={cn(
                          'inline-flex shrink-0 items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition cursor-pointer whitespace-nowrap',
                          dark
                            ? 'border-rose-400/40 bg-rose-500/20 text-rose-100 hover:bg-rose-500/35'
                            : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        )}
                      >
                        <X className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>{isAr ? 'إيقاف' : 'Off'}</span>
                      </button>

                      {selectedEyeTool === 'eyeColor' &&
                        PRO_EYE_COLORS.map((ec) => (
                          <button
                            key={ec.id}
                            type="button"
                            title={isAr ? ec.labelAr : ec.label}
                            onClick={() => updateBeautyGroup('eyes', { eyeColor: ec.hex, eyeColorEnabled: true })}
                            className={cn(
                              'h-5 w-5 shrink-0 rounded-full border-2 transition cursor-pointer',
                              beauty.eyes.eyeColor === ec.hex ? 'scale-110 border-white ring-1 ring-cyan-400' : 'border-white/30'
                            )}
                            style={{ backgroundColor: ec.hex }}
                          />
                        ))}
                      {selectedEyeTool === 'eyeliner' &&
                        PRO_EYELINER_LOOKS.map((l) => (
                          <ToggleChip
                            key={`liner-${l.id}`}
                            dark={dark}
                            active={beauty.eyes.eyelinerLook === l.id}
                            onClick={() => updateBeautyGroup('eyes', { eyelinerLook: l.id, eyelinerEnabled: true })}
                            label={isAr ? l.labelAr : l.label}
                          />
                        ))}
                      {selectedEyeTool === 'eyelashes' &&
                        PRO_EYELASH_LOOKS.map((l) => (
                          <ToggleChip
                            key={`lash-${l.id}`}
                            dark={dark}
                            active={beauty.eyes.eyelashesLook === l.id}
                            onClick={() => updateBeautyGroup('eyes', { eyelashesLook: l.id, eyelashesEnabled: true })}
                            label={isAr ? l.labelAr : l.label}
                          />
                        ))}
                      {selectedEyeTool === 'eyeshadow' && (
                        <>
                          {PRO_EYESHADOW_LOOKS.map((l) => (
                            <ToggleChip
                              key={`shadow-${l.id}`}
                              dark={dark}
                              active={beauty.eyes.eyeshadowLook === l.id}
                              onClick={() => updateBeautyGroup('eyes', { eyeshadowLook: l.id, eyeshadowEnabled: true })}
                              label={isAr ? l.labelAr : l.label}
                            />
                          ))}
                          <input
                            type="color"
                            value={beauty.eyes.eyeshadowColor}
                            onChange={(e) => updateBeautyGroup('eyes', { eyeshadowColor: e.target.value, eyeshadowEnabled: true })}
                            aria-label={isAr ? 'لون ظل العيون' : 'Eyeshadow color'}
                            className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {makeupTab === 'cheeks' && (
                <div className="space-y-1">
                  <BeautySlider
                    dark={dark}
                    label={
                      selectedCheekAttr === 'contour'
                        ? isAr ? 'كونتور' : 'Contour'
                        : selectedCheekAttr === 'highlighter'
                          ? isAr ? 'هايلايتر' : 'Highlight'
                          : isAr ? 'أحمر خدود' : 'Blush'
                    }
                    value={
                      selectedCheekAttr === 'contour'
                        ? beauty.cheeks.contourIntensity
                        : selectedCheekAttr === 'highlighter'
                          ? beauty.cheeks.highlighterIntensity
                          : beauty.cheeks.blushIntensity
                    }
                    onChange={(v) =>
                      updateBeautyGroup('cheeks', {
                        [selectedCheekAttr === 'contour'
                          ? 'contourIntensity'
                          : selectedCheekAttr === 'highlighter'
                            ? 'highlighterIntensity'
                            : 'blushIntensity']: v,
                      })
                    }
                    accent="accent-rose-400"
                  />
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <ToggleChip dark={dark} active={selectedCheekAttr === 'blush'} onClick={() => setSelectedCheekAttr('blush')} label={isAr ? 'خدود' : 'Blush'} />
                    <ToggleChip dark={dark} active={selectedCheekAttr === 'contour'} onClick={() => setSelectedCheekAttr('contour')} label={isAr ? 'كونتور' : 'Contour'} />
                    <ToggleChip dark={dark} active={selectedCheekAttr === 'highlighter'} onClick={() => setSelectedCheekAttr('highlighter')} label={isAr ? 'هايلايتر' : 'Glow'} />
                    <ToggleChip
                      dark={dark}
                      active={Boolean(beauty.cheeks.cheekGlitter)}
                      onClick={() => updateBeautyGroup('cheeks', { cheekGlitter: !beauty.cheeks.cheekGlitter })}
                      label={isAr ? 'جليتر' : 'Glitter'}
                    />
                    {selectedCheekAttr === 'blush' &&
                      PRO_BLUSH_COLORS.map((bc) => (
                        <button
                          key={bc.id}
                          type="button"
                          title={isAr ? bc.labelAr : bc.label}
                          onClick={() => updateBeautyGroup('cheeks', { blushColor: bc.hex })}
                          className={cn(
                            'h-4 w-4 shrink-0 rounded-full border-2 transition cursor-pointer',
                            beauty.cheeks.blushColor === bc.hex ? 'scale-110 border-white ring-1 ring-rose-400' : 'border-white/30'
                          )}
                          style={{ backgroundColor: bc.hex }}
                        />
                      ))}
                    {selectedCheekAttr === 'blush' &&
                      beauty.cheeks.blushIntensity > 0 &&
                      PRO_BLUSH_SHAPES.map((sh) => (
                        <ToggleChip
                          key={sh.id}
                          dark={dark}
                          active={beauty.cheeks.blushArea === sh.id}
                          onClick={() => updateBeautyGroup('cheeks', { blushArea: sh.id })}
                          label={isAr ? sh.labelAr : sh.label}
                        />
                      ))}
                    {selectedCheekAttr === 'contour' &&
                      PRO_CONTOUR_SHADES.map((cs) => (
                        <button
                          key={cs.id}
                          type="button"
                          title={isAr ? cs.labelAr : cs.label}
                          onClick={() => updateBeautyGroup('cheeks', { contourShade: cs.id })}
                          className={cn(
                            'h-4 w-4 shrink-0 rounded-full border-2 transition cursor-pointer',
                            beauty.cheeks.contourShade === cs.id ? 'scale-110 border-white ring-1 ring-amber-400' : 'border-white/30'
                          )}
                          style={{ backgroundColor: cs.hex }}
                        />
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. 3D Effects & Accessories (.deepar GPU PBR Models) */}
          {section === 'effects3d' && (
            <div className="space-y-1">
              <div className="flex gap-1 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {presentAccessoryCategories.map((cat) => {
                  const active = accessoryCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      data-accessory-cat={cat.id}
                      aria-pressed={active}
                      onClick={() => setAccessoryCategory(cat.id)}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold transition cursor-pointer whitespace-nowrap',
                        active
                          ? 'border-fuchsia-400 bg-fuchsia-600 text-white'
                          : dark
                            ? 'border-white/15 bg-white/8 text-white/75 hover:bg-white/15'
                            : 'border-slate-200 bg-white text-slate-700'
                      )}
                    >
                      <span aria-hidden="true">{cat.icon}</span>
                      <span>{isAr ? cat.labelAr : cat.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {filteredAccessories.map((item) => {
                  const active = (safeState.accessoryId || 'none') === item.id;
                  const applying = applyingAccessoryId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-pro-ar-accessory={item.id}
                      aria-pressed={active}
                      onClick={() => emitState({ accessoryId: active && item.id !== 'none' ? 'none' : item.id })}
                      className={cn(
                        'flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border p-1 transition active:scale-95 cursor-pointer',
                        active
                          ? 'border-fuchsia-400 bg-fuchsia-600/30 ring-1 ring-fuchsia-400/50'
                          : dark
                            ? 'border-white/15 bg-white/5 hover:bg-white/10'
                            : 'border-slate-200 bg-white hover:bg-slate-100'
                      )}
                    >
                      <span className="relative block h-8 w-full">
                        {item.previewImageUrl ? (
                          <img
                            src={item.previewImageUrl}
                            alt={isAr ? item.labelAr : item.label}
                            className="h-8 w-full rounded-lg object-cover border border-white/15 bg-slate-800"
                            loading="lazy"
                          />
                        ) : (
                          <span
                            className="flex h-8 w-full items-center justify-center rounded-lg text-base"
                            style={{ background: item.swatch }}
                            aria-hidden="true"
                          >
                            {item.icon}
                          </span>
                        )}
                        {applying && (
                          <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/55">
                            <Loader2 className="h-4 w-4 animate-spin text-fuchsia-300" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                      <span className={cn('w-full truncate text-center text-[9px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
                        {isAr ? item.labelAr : item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. Styles (0ms Instant CSS Grades) */}
          {section === 'styles' && (
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                      'flex w-[64px] shrink-0 flex-col items-center gap-0.5 rounded-xl border p-1 transition active:scale-95 cursor-pointer',
                      active
                        ? 'border-indigo-400 bg-indigo-600/30 ring-1 ring-indigo-400/50'
                        : dark
                          ? 'border-white/15 bg-white/5 hover:bg-white/10'
                          : 'border-slate-200 bg-white hover:bg-slate-100'
                    )}
                  >
                    <span
                      className="flex h-8 w-full items-center justify-center rounded-lg text-base"
                      style={{ background: st.swatch }}
                      aria-hidden="true"
                    >
                      {st.icon}
                    </span>
                    <span className={cn('w-full truncate text-center text-[9px] font-bold', dark ? 'text-white/90' : 'text-slate-800')}>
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
