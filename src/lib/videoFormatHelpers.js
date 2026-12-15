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

function resolveVideoMediaUrl(post) {
  return String(post?.media_url ?? post?.mediaUrl ?? '').trim();
}

export function isShortReelVideo(post) {
  if (!post || post.type !== 'video') return false;
  const kind = post.content_kind ?? post.contentKind ?? null;
  if (kind === 'story') return false;
  return !isLongFormVideo(post);
}

/**
 * Builds a strictly separated long-video queue (episodes / >60s videos only).
 * Short vertical reels/moments are never mixed in. When `seriesPosts` is provided,
 * episodes belonging to the same album/series are queued in episode order first.
 */
export function buildLongVideoPlaylist(
  activePost,
  contextPosts = [],
  fetchedPosts = [],
  seriesPosts = []
) {
  const seen = new Set();
  const queue = [];

  const pushUnique = (item) => {
    if (!item || item.id == null) return;
    const key = String(item.id);
    if (seen.has(key)) return;
    seen.add(key);
    queue.push(item);
  };

  if (activePost && activePost.id != null) {
    pushUnique(activePost);
  }

  // 1. Prioritize episodes from the same album/series in order (upcoming then earlier)
  if (Array.isArray(seriesPosts) && seriesPosts.length > 0 && activePost?.id != null) {
    const activeKey = String(activePost.id);
    const validSeries = seriesPosts.filter(
      (item) => item && item.id != null && item.type === 'video' && resolveVideoMediaUrl(item)
    );
    const idx = validSeries.findIndex((item) => String(item.id) === activeKey);
    const orderedSeries =
      idx >= 0
        ? [...validSeries.slice(idx + 1), ...validSeries.slice(0, idx)]
        : validSeries;
    for (const item of orderedSeries) {
      if (queue.length >= 25) break;
      pushUnique(item);
    }
  }

  // 2. Append remaining long-form videos strictly (no short-video fallback)
  const combined = [
    ...(Array.isArray(contextPosts) ? contextPosts : []),
    ...(Array.isArray(fetchedPosts) ? fetchedPosts : []),
  ];

  for (const item of combined) {
    if (queue.length >= 25) break;
    if (!item || item.id == null) continue;
    if (isLongFormVideo(item) && resolveVideoMediaUrl(item)) {
      pushUnique(item);
    }
  }

  return queue;
}

/**
 * Computes previous/next videos and rotated "Up Next / Suggested" list from a queue.
 */
export function getAdjacentLongVideos(queue = [], activePostId) {
  const list = Array.isArray(queue) ? queue : [];
  if (list.length === 0 || activePostId == null) {
    return { currentIndex: -1, prevPost: null, nextPost: null, suggestedPosts: [] };
  }

  const activeKey = String(activePostId);
  const currentIndex = list.findIndex((item) => item && String(item.id) === activeKey);
  if (currentIndex === -1) {
    return {
      currentIndex: -1,
      prevPost: null,
      nextPost: list[0] || null,
      suggestedPosts: list.slice(),
    };
  }

  const prevPost = currentIndex > 0 ? list[currentIndex - 1] : null;
  const nextPost = currentIndex < list.length - 1 ? list[currentIndex + 1] : null;
  const suggestedPosts = [
    ...list.slice(currentIndex + 1),
    ...list.slice(0, currentIndex),
  ];

  return { currentIndex, prevPost, nextPost, suggestedPosts };
}
