export function isPlayableVideoPost(post) {
  return Boolean(post && post.type === 'video' && (post.mediaUrl || post.media_url));
}

export function buildReelTimeline(
  posts = [],
  liveBroadcasts = [],
  { firstAfter = 2, interval = 4, includeLive = true } = {}
) {
  const videoPosts = (Array.isArray(posts) ? posts : []).filter(isPlayableVideoPost);
  const uniqueLives = [];
  const seenLiveIds = new Set();

  if (includeLive && Array.isArray(liveBroadcasts)) {
    for (const live of liveBroadcasts) {
      if (!live?.id) continue;
      const key = String(live.id);
      if (seenLiveIds.has(key)) continue;
      seenLiveIds.add(key);
      uniqueLives.push(live);
    }
  }

  if (!uniqueLives.length || !videoPosts.length) {
    return videoPosts.map((post) => ({
      kind: 'post',
      key: `post:${post.id}`,
      post,
    }));
  }

  const timeline = [];
  const threshold = videoPosts.length > firstAfter ? firstAfter : 0;
  let liveCursor = 0;

  for (let i = 0; i < videoPosts.length; i += 1) {
    const post = videoPosts[i];
    timeline.push({ kind: 'post', key: `post:${post.id}`, post });
    const shouldInsert =
      liveCursor < uniqueLives.length &&
      (i === threshold || (i > threshold && (i - threshold) % interval === 0));
    if (shouldInsert) {
      const broadcastItem = uniqueLives[liveCursor];
      liveCursor += 1;
      timeline.push({
        kind: 'live',
        key: `live:${broadcastItem.id}`,
        broadcast: broadcastItem,
      });
    }
  }

  return timeline;
}
