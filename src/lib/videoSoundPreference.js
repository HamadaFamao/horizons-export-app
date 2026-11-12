// Explicit choice shared only within the current app session; reload restores defaults.
let choice = null;
const listeners = new Set();
export const videoMutedPreference = fallback => choice ?? fallback;
export function setVideoMutedPreference(muted) {
  choice = Boolean(muted);
  for (const listener of listeners) listener();
}
export function subscribeVideoSound(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function applyVideoSound(video) {
  if (choice === null || !video) return;
  if (!choice && video.volume === 0) video.volume = 1;
  video.muted = choice;
}
