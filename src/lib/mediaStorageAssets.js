const DEFAULT_SUPABASE_URL = 'https://wymywyrdahtahkfxxkkt.supabase.co';

const SUPABASE_BASE = (
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SUPABASE_URL) ||
  DEFAULT_SUPABASE_URL
).replace(/\/+$/, '');

export const STORAGE_ROOM_BACKGROUNDS_ROOT = `${SUPABASE_BASE}/storage/v1/object/public/room_backgrounds`;

export const ROOM_VIDEO_BACKGROUND_URLS = Object.freeze({
  romantic: `${STORAGE_ROOM_BACKGROUNDS_ROOT}/defaults/romantic.mp4`,
  vip: `${STORAGE_ROOM_BACKGROUNDS_ROOT}/defaults/vip.mp4`,
  neon: `${STORAGE_ROOM_BACKGROUNDS_ROOT}/defaults/neon.mp4`,
  luxury: `${STORAGE_ROOM_BACKGROUNDS_ROOT}/defaults/luxury.mp4`,
});

export const MEETING_WASM_BASE_URL = `${STORAGE_ROOM_BACKGROUNDS_ROOT}/meeting-assets/wasm`;
export const MEETING_FACE_LANDMARKER_URL = `${STORAGE_ROOM_BACKGROUNDS_ROOT}/meeting-assets/face_landmarker.task`;
export const MEETING_SELFIE_SEGMENTER_URL = `${STORAGE_ROOM_BACKGROUNDS_ROOT}/meeting-assets/selfie_segmenter.tflite`;

export function resolveRoomBackgroundUrl(url) {
  if (typeof url !== 'string' || !url) return url;
  const trimmed = url.trim();
  const match = trimmed.match(/^(?:https?:\/\/[^/]+)?\/room-backgrounds\/(romantic|vip|neon|luxury)\.mp4(?:\?.*)?$/i);
  if (!match) return url;
  const key = match[1].toLowerCase();
  return ROOM_VIDEO_BACKGROUND_URLS[key] || url;
}
