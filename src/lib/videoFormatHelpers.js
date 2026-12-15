export const SHORT_MOMENT_MAX_SECONDS = 60;
export const LONG_VIDEO_MAX_SECONDS = 1800;
export const LONG_VIDEO_MAX_BYTES = 500 * 1024 * 1024;
export const LONG_VIDEO_THRESHOLD_SECONDS = 60;

/**
 * Returns true when a video post should be treated as a long-form / episode video
 * (standard non-moment/non-story video > 60s, or explicitly marked long_video).
 */
export function isLongFormVideo(post) {
  if (!post || post.type !== 'video') return false;
  const kind = post.content_kind ?? post.contentKind ?? null;
  if (kind === 'moment' || kind === 'story') return false;
  if (kind === 'long_video') return true;
  const trimStart = Number(post.trim_start_sec ?? post.trimStart ?? 0);
  const trimEnd = Number(post.trim_end_sec ?? post.trimEnd ?? 0);
  const effectiveTrimDur =
    Number.isFinite(trimEnd) && trimEnd > trimStart ? trimEnd - trimStart : 0;
  const dur = effectiveTrimDur || Number(post.duration_seconds ?? post.durationSeconds ?? 0);
  return Number.isFinite(dur) && dur > LONG_VIDEO_THRESHOLD_SECONDS;
}

/**
 * Formats seconds into M:SS or H:MM:SS for episode duration badges & cinema seekbars.
 */
export function formatEpisodeDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (!total) return '0:00';
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
