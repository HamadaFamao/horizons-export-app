import {VIDEO_FILTERS} from './liveVideoFilterRenderer.js';
import {createFrameVideoFilter} from './liveVideoFilterProcessor.js';
import {
  createDefaultProArState,
  createDefaultProBeautyState,
  hasActiveProArState,
  hasActiveProBeauty,
  isProArStudioEnabled,
  isSnapCameraKitConfigured,
} from './proArEngine.js';

export {VIDEO_FILTERS};
export {videoFilterResources,readVideoFilterSamples} from './liveVideoFilterProcessor.js';
export const originalVideoFilter = () => ({id:'original',intensity:0});

function sanitizeLiveCustomBgUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^(https?:\/\/|blob:|data:image\/|\/)/i.test(s)) return s;
  return '';
}

export function normalizeLiveProAr(raw) {
  const def = createDefaultProArState();
  const defBeauty = createDefaultProBeautyState();
  const src = raw && typeof raw === 'object' ? raw : {};
  const b = src.beauty && typeof src.beauty === 'object' ? src.beauty : {};
  const engine =
    String(src.engine || '').toLowerCase() === 'snap' && isSnapCameraKitConfigured()
      ? 'snap'
      : 'deepar';
  return {
    engine,
    beauty: {
      skin: { ...defBeauty.skin, ...(b.skin || {}) },
      sculpt: { ...defBeauty.sculpt, ...(b.sculpt || {}) },
      lips: { ...defBeauty.lips, ...(b.lips || {}) },
      eyes: { ...defBeauty.eyes, ...(b.eyes || {}) },
      cheeks: { ...defBeauty.cheeks, ...(b.cheeks || {}) },
    },
    accessoryId: String(src.accessoryId || 'none'),
    styleId: String(src.styleId || 'none'),
    activeLookId: src.activeLookId || null,
    compareOriginal: Boolean(src.compareOriginal),
    snapLensId: String(src.snapLensId || 'none'),
  };
}

export function hasActiveLiveProAr(value) {
  if (!value || typeof value !== 'object' || !isProArStudioEnabled()) return false;
  if (hasActiveProArState(value.proAr)) return true;
  if (value.proAr?.engine === 'snap' && isSnapCameraKitConfigured()) {
    if (value.proAr?.snapLensId && value.proAr.snapLensId !== 'none') return true;
  }
  if (value.bgPreset && value.bgPreset !== 'none') return true;
  return false;
}

export function needsLiveProArPipeline(value) {
  if (!value || typeof value !== 'object' || !isProArStudioEnabled()) return false;
  const p = value.proAr;
  if (p && hasActiveProBeauty(p.beauty)) return true;
  if (p?.accessoryId && p.accessoryId !== 'none') return true;
  if (p?.engine === 'snap' && isSnapCameraKitConfigured()) return true;
  if (value.bgPreset && value.bgPreset !== 'none') return true;
  return false;
}

export function hasExtraLiveAr(value) {
  if (!value || typeof value !== 'object') return false;
  if (hasActiveLiveProAr(value)) return true;
  return Boolean(
    (value.accessory && value.accessory !== 'none') ||
    (value.makeupPreset && value.makeupPreset !== 'none') ||
    (value.styleEffect && value.styleEffect !== 'none') ||
    (value.bgPreset && value.bgPreset !== 'none') ||
    value.interactiveExpressions
  );
}

const LEGACY_FILTER_ALIAS = {
  makeup: 'rosy_fresh',
  barbie: 'rosy_fresh',
  vintage: 'warm',
  vivid: 'natural',
  cartoon: 'original',
  anime: 'original',
};

export const hasVideoMirror = (value) => Boolean(value?.mirror);

export function normalizeVideoFilter(value) {
  const mappedId = LEGACY_FILTER_ALIAS[value?.id] || value?.id;
  const validId = VIDEO_FILTERS.some(f=>f.id===mappedId) && mappedId!=='original';
  const rawInt = Number.isFinite(value?.intensity)?Math.max(0,Math.min(100,value.intensity)):40;
  const base = (!validId || rawInt===0) ? originalVideoFilter() : {id:mappedId,intensity:rawInt};
  const proEnabled = isProArStudioEnabled();
  const rawBg = String(value?.bgPreset || 'none').trim() || 'none';
  const safeBgPreset = proEnabled ? rawBg : (rawBg === 'blur' ? 'blur' : 'none');
  const safeCustomBgUrl = proEnabled && safeBgPreset === 'custom'
    ? sanitizeLiveCustomBgUrl(value?.customBgUrl)
    : '';
  const hasIncomingProAr = value?.proAr && typeof value.proAr === 'object';
  const normalizedProAr = hasIncomingProAr ? normalizeLiveProAr(value.proAr) : null;
  const safeMirror = Boolean(value?.mirror);
  const candidate = {
    ...base,
    ...(safeMirror ? { mirror: true } : {}),
    ...(normalizedProAr ? { proAr: normalizedProAr } : {}),
    accessory: value?.accessory || 'none',
    makeupPreset: value?.makeupPreset || 'none',
    makeupIntensity: Number.isFinite(value?.makeupIntensity) ? Math.max(15, Math.min(100, value.makeupIntensity)) : 72,
    styleEffect: value?.styleEffect || 'none',
    bgPreset: safeBgPreset,
    customBgUrl: safeCustomBgUrl,
    interactiveExpressions: Boolean(value?.interactiveExpressions),
  };
  if (!hasExtraLiveAr(candidate) && !safeMirror && !normalizedProAr) return base;
  return candidate;
}

export function needsVideoFilterProcessor(value) {
  const normalized = normalizeVideoFilter(value);
  return normalized.id !== 'original' || hasExtraLiveAr(normalized) || Boolean(normalized.mirror);
}

export function readVideoFilter(userId,storage) {
  try { return normalizeVideoFilter(JSON.parse((storage||globalThis.localStorage)?.getItem('famo:video-filter:v1:'+userId))); }
  catch { return originalVideoFilter(); }
}

export function saveVideoFilter(userId,value,storage) {
  if(!userId)return;
  try {
    const normalized = normalizeVideoFilter(value);
    const persisted = { ...normalized };
    if (String(persisted.customBgUrl || '').startsWith('blob:')) {
      persisted.customBgUrl = '';
      if (persisted.bgPreset === 'custom') persisted.bgPreset = 'none';
    }
    if (persisted.proAr) {
      persisted.proAr = {
        ...persisted.proAr,
        snapLensId: 'none',
        engine: 'deepar',
      };
    }
    (storage||globalThis.localStorage)?.setItem('famo:video-filter:v1:'+userId,JSON.stringify(persisted));
  } catch {/* Optional local preference. */}
}

export const createLiveVideoFilter=(value,options={})=>createFrameVideoFilter(value,{...options,normalize:normalizeVideoFilter});
