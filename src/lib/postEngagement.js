// Counts never require downloading another actor's engagement rows.
export async function loadPostEngagement(client, postIds, userId) {
  const ids = [...new Set(postIds.map(String))];
  if (!ids.length) return new Map();
  const result = new Map();
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100);
    const [counts, own] = await Promise.all([
      client.rpc('get_post_engagement_counts', { p_post_ids: batch }),
      userId ? client.from('post_likes').select('post_id').eq('user_id', userId).in('post_id', batch) : Promise.resolve({ data: [] }),
    ]);
    if (counts.error) throw counts.error;
    if (own.error) throw own.error;
    const liked = new Set((own.data || []).map(row => String(row.post_id)));
    for (const row of counts.data || []) result.set(String(row.post_id), {
      like_count: Number(row.like_count), comment_count: Number(row.comment_count),
      is_liked: liked.has(String(row.post_id)),
    });
  }
  return result;
}

// Omitted IDs are no longer visible. Do not turn them into synthetic zero counts.
export function mergePostEngagement(posts, counts) {
  return posts.filter(post => counts.has(String(post.id)))
    .map(post => ({ ...post, ...counts.get(String(post.id)) }));
}
