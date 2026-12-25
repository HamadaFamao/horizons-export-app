import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Crown, Loader2, Palette, RotateCcw, Sparkles, Wand2 } from 'lucide-react';
import {
  AR_ACCESSORY_PRESETS,
  DEFAULT_AR_EFFECTS,
  MAKEUP_PRESETS,
  STYLE_EFFECT_PRESETS,
  ensureFaceLandmarker,
  hasActiveArEffects,
  isFaceLandmarkerLoading,
  isFaceLandmarkerReady,
  needsFaceLandmarker,
  preloadFaceLandmarkerIdle,
  resetFaceArState,
  subscribeFaceLandmarker,
} from '@/lib/faceArEngine';
import { cn } from '@/lib/utils';

export const STUDIO_QUICK_LENSES = [
  {
    id: 'studio_glow',
    icon: '✨',
    label: 'Studio Glow',
    labelAr: 'تألق استوديو',
    swatch: 'linear-gradient(135deg,#f472b6,#fde047)',
    preset: { styleEffect: 'golden_glam', makeupPreset: 'porcelain_glow', makeupIntensity: 72, accessory: 'none' },
  },
  {
    id: 'royal_vip',
    icon: '👑',
    label: 'Royal VIP',
    labelAr: 'ملكي فاخر',
    swatch: 'linear-gradient(135deg,#a16207,#fde047)',
    preset: { styleEffect: 'golden_glam', makeupPreset: 'ruby_queen', makeupIntensity: 68, accessory: 'royal_crown' },
  },
  {
    id: 'cyber_star',
    icon: '⚡',
    label: 'Cyber Star',
    labelAr: 'نجم سايبر',
    swatch: 'linear-gradient(135deg,#06b6d4,#ec4899)',
    preset: { styleEffect: 'neon_cyber', makeupPreset: 'none', makeupIntensity: 70, accessory: 'cyber_visor' },
  },
  {
    id: 'anime_magic',
    icon: '🌸',
    label: 'Anime Magic',
    labelAr: 'سحر الأنمي',
    swatch: 'linear-gradient(135deg,#8b5cf6,#f472b6)',
    preset: { styleEffect: 'anime_studio', makeupPreset: 'barbie_doll', makeupIntensity: 65, accessory: 'butterfly_halo' },
  },
];

export default function FaceEffectsPicker({
  value = DEFAULT_AR_EFFECTS,
  onChange,
  dark = false,
  initialSection = 'makeup',
  hideStyleTab = false,
  liveOnlyCleanMakeup = false,
  canBake = false,
  onBakeToVideo,
  baking = false,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const [section, setSection] = useState(
    hideStyleTab && initialSection === 'style' ? 'makeup' : initialSection
  ); // 'makeup' | 'accessories' | 'style'
  const visibleMakeupPresets = liveOnlyCleanMakeup
    ? MAKEUP_PRESETS.filter((m) => m.id === 'none' || m.liveClean)
    : MAKEUP_PRESETS;
  const [modelLoading, setModelLoading] = useState(() => isFaceLandmarkerLoading());
  const [modelReady, setModelReady] = useState(() => isFaceLandmarkerReady());

  const safeVal = {
    ...DEFAULT_AR_EFFECTS,
    ...(value || {}),
  };

  useEffect(() => {
    preloadFaceLandmarkerIdle();
    return subscribeFaceLandmarker((state) => {
      setModelLoading(Boolean(state.loading));
      setModelReady(Boolean(state.ready));
    });
  }, []);

  useEffect(() => {
    if (needsFaceLandmarker(safeVal) && !modelReady) {
      void ensureFaceLandmarker();
    }
  }, [safeVal.makeupPreset, safeVal.accessory, modelReady]);

  const update = (patch) => {
    const next = { ...safeVal, ...patch };
    if (needsFaceLandmarker(next)) {
      void ensureFaceLandmarker();
    } else if (!hasActiveArEffects(next)) {
      resetFaceArState();
    }
    onChange?.(next);
  };

  const resetAll = () => {
    resetFaceArState();
    onChange?.({ ...DEFAULT_AR_EFFECTS });
  };

  const anyActive = hasActiveArEffects(safeVal);
  const waitingForTracker = needsFaceLandmarker(safeVal) && !modelReady && modelLoading;

  return (
    <div className="space-y-2.5">
      {/* Category Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div
          className={cn(
            'inline-flex flex-1 rounded-xl p-1 gap-1',
            dark ? 'bg-white/10' : 'bg-slate-100'
          )}
        >
          <button
            type="button"
            onClick={() => setSection('makeup')}
            className={cn(
              'flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition touch-manipulation cursor-pointer',
              section === 'makeup'
                ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm'
                : dark
                  ? 'text-white/75 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t('studio_ai.ar.tab_makeup', { defaultValue: 'Makeup' })}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('accessories')}
            className={cn(
              'flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition touch-manipulation cursor-pointer',
              section === 'accessories'
                ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
                : dark
                  ? 'text-white/75 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            )}
          >
            <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {t('studio_ai.ar.tab_accessories', { defaultValue: 'Accessories' })}
            </span>
          </button>

          {!hideStyleTab && (
            <button
              type="button"
              onClick={() => setSection('style')}
              className={cn(
                'flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition touch-manipulation cursor-pointer',
                section === 'style'
                  ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-sm'
                  : dark
                    ? 'text-white/75 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <Palette className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {t('studio_ai.ar.tab_style', { defaultValue: 'Toon & Style' })}
              </span>
            </button>
          )}
        </div>

        {anyActive && (
          <button
            type="button"
            onClick={resetAll}
            className={cn(
              'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition touch-manipulation active:scale-95 cursor-pointer',
              dark
                ? 'bg-rose-500/25 text-rose-200 hover:bg-rose-500/40'
                : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
            )}
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>{t('studio_ai.ar.reset_btn', { defaultValue: 'Reset All' })}</span>
          </button>
        )}
      </div>

      {/* One-Tap Quick Studio AR Lenses (Studio only — excluded from Live Broadcast clean mode) */}
      {!liveOnlyCleanMakeup && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {STUDIO_QUICK_LENSES.map((lens) => {
            const active =
              safeVal.styleEffect === lens.preset.styleEffect &&
              safeVal.makeupPreset === lens.preset.makeupPreset &&
              safeVal.accessory === lens.preset.accessory;
            return (
              <button
                key={lens.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  if (active) {
                    resetAll();
                  } else {
                    update(lens.preset);
                  }
                }}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition cursor-pointer',
                  active
                    ? 'border-fuchsia-400 bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white shadow-sm'
                    : dark
                      ? 'border-white/20 bg-white/10 text-white/90 hover:bg-white/20'
                      : 'border-fuchsia-200 bg-fuchsia-50/70 text-fuchsia-900 hover:bg-fuchsia-100'
                )}
              >
                <span aria-hidden="true">{lens.icon}</span>
                <span>{isAr ? lens.labelAr : lens.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {waitingForTracker && (
        <div
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold',
            dark ? 'bg-white/10 text-fuchsia-200' : 'bg-fuchsia-50 text-fuchsia-700'
          )}
        >
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
          <span>
            {t('studio_ai.ar.initializing_tracker', {
              defaultValue: 'Initializing smart face tracker...',
            })}
          </span>
        </div>
      )}

      {/* 1. Precision Makeup Section (Tap active preset again to turn OFF immediately) */}
      {section === 'makeup' && (
        <div className="space-y-2">
          <div className="flex gap-1.5 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {visibleMakeupPresets.map((m) => {
              const active = safeVal.makeupPreset === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    update({
                      makeupPreset: active && m.id !== 'none' ? 'none' : m.id,
                    })
                  }
                  className={cn(
                    'relative flex shrink-0 flex-col items-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition touch-manipulation active:scale-95 min-w-[74px] cursor-pointer',
                    active
                      ? 'border-pink-400 bg-pink-500 text-white shadow-md'
                      : dark
                        ? 'border-white/15 bg-white/10 text-white/90 hover:bg-white/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-pink-50/50'
                  )}
                >
                  {active && m.id !== 'none' && (
                    <span className="absolute end-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-pink-600 shadow">
                      <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                    </span>
                  )}
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-white/40 text-sm shadow-inner"
                    style={{ background: m.swatch }}
                    aria-hidden="true"
                  >
                    {m.icon}
                  </span>
                  <span className="truncate max-w-[72px]">
                    {t(m.labelKey, { defaultValue: m.defaultLabel })}
                  </span>
                </button>
              );
            })}
          </div>

          {safeVal.makeupPreset !== 'none' && (
            <div className="flex items-center gap-2.5 px-1">
              <span
                className={cn(
                  'text-[11px] font-semibold shrink-0',
                  dark ? 'text-white/80' : 'text-slate-600'
                )}
              >
                {t('studio_ai.ar.makeup_intensity', { defaultValue: 'Intensity' })}:{' '}
                {Math.round(safeVal.makeupIntensity)}%
              </span>
              <input
                type="range"
                min="15"
                max="100"
                step="5"
                value={safeVal.makeupIntensity}
                onChange={(e) => update({ makeupIntensity: Number(e.target.value) })}
                className="flex-1 accent-pink-500"
                aria-label={t('studio_ai.ar.makeup_intensity', { defaultValue: 'Makeup intensity' })}
              />
            </div>
          )}
        </div>
      )}

      {/* 2. Wearable AR Accessories Section (Tap active preset again to turn OFF immediately) */}
      {section === 'accessories' && (
        <div className="space-y-2">
          <div className="flex gap-1.5 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {AR_ACCESSORY_PRESETS.map((acc) => {
              const active = safeVal.accessory === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    update({
                      accessory: active && acc.id !== 'none' ? 'none' : acc.id,
                    })
                  }
                  className={cn(
                    'relative flex shrink-0 flex-col items-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition touch-manipulation active:scale-95 min-w-[74px] cursor-pointer',
                    active
                      ? 'border-amber-400 bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md'
                      : dark
                        ? 'border-white/15 bg-white/10 text-white/90 hover:bg-white/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-amber-50/50'
                  )}
                >
                  {active && acc.id !== 'none' && (
                    <span className="absolute end-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-amber-600 shadow">
                      <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                    </span>
                  )}
                  <span className="text-lg leading-none" aria-hidden="true">
                    {acc.icon}
                  </span>
                  <span className="truncate max-w-[72px]">
                    {t(acc.labelKey, { defaultValue: acc.defaultLabel })}
                  </span>
                </button>
              );
            })}
          </div>

          <label
            className={cn(
              'flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-[11px] font-medium cursor-pointer touch-manipulation',
              dark ? 'bg-white/10 text-white/90' : 'bg-amber-50/70 text-amber-900'
            )}
          >
            <span>
              💖 {t('studio_ai.ar.smile_sparkles_toggle', { defaultValue: 'Interactive hearts & sparkles on smile/wink' })}
            </span>
            <input
              type="checkbox"
              checked={safeVal.interactiveExpressions !== false}
              onChange={(e) => update({ interactiveExpressions: e.target.checked })}
              className="h-4 w-4 rounded accent-pink-500"
            />
          </label>
        </div>
      )}

      {/* 3. Presenter Cartoon / Stylization Section (Tap active preset again to turn OFF immediately) */}
      {!hideStyleTab && section === 'style' && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {STYLE_EFFECT_PRESETS.map((st) => {
            const active = safeVal.styleEffect === st.id;
            return (
              <button
                key={st.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  update({
                    styleEffect: active && st.id !== 'none' ? 'none' : st.id,
                  })
                }
                className={cn(
                  'relative flex shrink-0 flex-col items-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition touch-manipulation active:scale-95 min-w-[76px] cursor-pointer',
                  active
                    ? 'border-indigo-400 bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-md'
                    : dark
                      ? 'border-white/15 bg-white/10 text-white/90 hover:bg-white/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-indigo-50/50'
                )}
              >
                {active && st.id !== 'none' && (
                  <span className="absolute end-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-indigo-600 shadow">
                    <Check className="h-2.5 w-2.5 stroke-[3]" aria-hidden="true" />
                  </span>
                )}
                <span className="text-lg leading-none" aria-hidden="true">
                  {st.icon}
                </span>
                <span className="truncate max-w-[74px]">
                  {t(st.labelKey, { defaultValue: st.defaultLabel })}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {canBake && anyActive && onBakeToVideo && (
        <button
          type="button"
          disabled={baking}
          onClick={onBakeToVideo}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 via-purple-600 to-indigo-600 px-3 py-2 text-xs font-bold text-white shadow-sm transition touch-manipulation hover:opacity-95 disabled:opacity-50"
        >
          {baking ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {t('studio_ai.ar.bake_effects_btn', { defaultValue: 'Apply AR Effects Permanently to Video' })}
          </span>
        </button>
      )}
    </div>
  );
}
