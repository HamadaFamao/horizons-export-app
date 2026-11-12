const KEY = 'famo.media-resume.v1';
const LIMIT = 100;
let memory = {};
const valid = state => state && Number.isFinite(state.time) && state.time >= 0;
export const playbackState = node => ({ time: node.currentTime, paused: node.paused, muted: node.muted, volume: node.volume, rate: node.playbackRate });
export function readPlayback(url) {
  try { memory = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { /* Storage may be unavailable. */ }
  const state = memory?.[url];
  return valid(state) ? state : null;
}
export function savePlayback(url, state) {
  if (!url || !valid(state)) return;
  memory = { ...(memory && typeof memory === 'object' ? memory : {}), [url]: { ...state, savedAt: Date.now() } };
  memory = Object.fromEntries(Object.entries(memory).sort((a,b) => b[1].savedAt-a[1].savedAt).slice(0,LIMIT));
  try { sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* Keep the in-memory fallback. */ }
}
export function restorePlayback(node, state) {
  if (!valid(state)) return;
  // Completed clips start again; unfinished clips keep their position.
  node.currentTime = Number.isFinite(node.duration) && state.time >= node.duration ? 0 : state.time;
  if (typeof state.muted === 'boolean') node.muted = state.muted;
  if (Number.isFinite(state.volume)) node.volume = Math.max(0, Math.min(1, state.volume));
  if (Number.isFinite(state.rate) && state.rate > 0) node.playbackRate = state.rate;
}
