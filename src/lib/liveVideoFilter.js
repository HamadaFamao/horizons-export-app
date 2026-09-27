import {VIDEO_FILTERS} from './liveVideoFilterRenderer.js';
import {createFrameVideoFilter} from './liveVideoFilterProcessor.js';
export {VIDEO_FILTERS};
export {videoFilterResources,readVideoFilterSamples} from './liveVideoFilterProcessor.js';
export const originalVideoFilter = () => ({id:'original',intensity:0});
export function normalizeVideoFilter(value) {
  if (!VIDEO_FILTERS.some(f=>f.id===value?.id) || value.id==='original') return originalVideoFilter();
  const intensity=Number.isFinite(value.intensity)?Math.max(0,Math.min(100,value.intensity)):40;
  return intensity===0?originalVideoFilter():{id:value.id,intensity};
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

