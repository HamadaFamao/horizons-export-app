// Presentation contracts only. Availability comes from adapters, never demo activity.
export const HOME_PAGE_SIZE = 12;
export const HOME_CONTEXT_KEYS = [
  "language",
  "country",
  "region",
  "friends",
  "interests",
  "trending",
  "global",
];
export const HOME_MODULE_TYPES = [
  "people",
  "rooms",
  "live",
  "championship",
  "challenge",
  "games",
  "events",
  "families",
  "creators",
  "rewards",
];
export const SEARCH_TYPES = [
  "people",
  "posts",
  "rooms",
  "games",
  "live",
  "families",
  "events",
];

export function mapHomePost(row, liked = new Set(), saved = new Set()) {
  return {
    ...row,
    profiles: undefined,
    user_name: row.profiles?.name || "Famo member",
    user_avatar: row.profiles?.avatar_url,
    user_profile_id: row.profiles?.profile_id,
    like_count: row.post_likes?.[0]?.count ?? 0,
    comment_count: row.post_comments?.[0]?.count ?? 0,
    share_count: row.post_shares?.[0]?.count ?? 0,
    save_count: row.post_saves?.[0]?.count ?? 0,
    gift_count: row.post_gifts?.[0]?.count ?? 0,
    is_liked: liked.has(String(row.id)),
    is_saved: saved.has(String(row.id)),
  };
}

export function appendHomePosts(previous, incoming) {
  const ids = new Set(previous.map((post) => String(post.id)));
  return [
    ...previous,
    ...incoming.filter(
      (post) => !ids.has(String(post.id)) && ids.add(String(post.id)),
    ),
  ];
}

// One invitation per four posts, at most two per 12 posts. Never move existing slots.
export function homeModuleSlots(count, available, seed) {
  const types = HOME_MODULE_TYPES.filter((type) => available.includes(type));
  if (!types.length) return [];
  const rotated = [
    ...types.slice(seed % types.length),
    ...types.slice(0, seed % types.length),
  ];
  const slots = [];
  for (
    let after = 4, slot = 0;
    after <= count;
    after += slot % 2 === 0 ? 4 : 8, slot++
  ) {
    if (types.length === 1 && slot % 2 === 1) continue;
    slots.push({ after, type: rotated[slot % rotated.length] });
  }
  return slots;
}

export function currentMoments(moments, now = Date.now()) {
  return moments
    .filter(
      (moment) =>
        moment.id &&
        moment.title &&
        /^\/(?!\/)/.test(moment.href || "") &&
        Number.isFinite(Date.parse(moment.expiresAt)) &&
        Date.parse(moment.expiresAt) > now,
    )
    .slice(0, 3);
}
