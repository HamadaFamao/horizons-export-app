import {VIDEO_FILTERS} from './liveVideoFilterRenderer.js';
import {createFrameVideoFilter} from './liveVideoFilterProcessor.js';
export {VIDEO_FILTERS};
export {videoFilterResources,readVideoFilterSamples} from './liveVideoFilterProcessor.js';
export const originalVideoFilter = () => ({id:'original',intensity:0});

export function hasExtraLiveAr(value) {
  if (!value || typeof value !== 'object') return false;
  return Boolean(
    (value.accessory && value.accessory !== 'none') ||
    (value.makeupPreset && value.makeupPreset !== 'none') ||
    (value.styleEffect && value.styleEffect !== 'none') ||
    value.bgPreset === 'blur' ||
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
  const safeBgPreset = value?.bgPreset === 'blur' ? 'blur' : 'none';
  const safeMirror = Boolean(value?.mirror);
  if (!hasExtraLiveAr({...value, bgPreset: safeBgPreset}) && !safeMirror) return base;
  return {
    ...base,
    ...(safeMirror ? { mirror: true } : {}),
    accessory: value?.accessory || 'none',
    makeupPreset: value?.makeupPreset || 'none',
    makeupIntensity: Number.isFinite(value?.makeupIntensity) ? Math.max(15, Math.min(100, value.makeupIntensity)) : 72,
    styleEffect: value?.styleEffect || 'none',
    bgPreset: safeBgPreset,
    customBgUrl: '',
    interactiveExpressions: Boolean(value?.interactiveExpressions),
  };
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
  try {(storage||globalThis.localStorage)?.setItem('famo:video-filter:v1:'+userId,JSON.stringify(normalizeVideoFilter(value)));}catch{/* Optional local preference. */}
}

export const createLiveVideoFilter=(value,options={})=>createFrameVideoFilter(value,{...options,normalize:normalizeVideoFilter});

