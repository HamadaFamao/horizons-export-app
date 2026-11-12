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
    identity: { ...row.profiles, id: row.user_id, living_in_code: row.profiles?.living_in_code || row.profiles?.living_in_country_code },
    like_count: row.post_likes?.[0]?.count ?? 0,
    comment_count: row.post_comments?.[0]?.count ?? 0,
    // Sharing is a user action, not an authoritative count metric.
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

// Stable per-visit spacing: five to eight posts, without moving slots on pagination.
export function homeModuleSlots(count, available, seed) {
  const types = HOME_MODULE_TYPES.filter((type) => available.includes(type));
  if (!types.length) return [];
  const rotated = [
    ...types.slice(seed % types.length),
    ...types.slice(0, seed % types.length),
  ];
  const slots = [];
  for (
    let after = 5 + Math.abs(seed % 4), slot = 0;
    after <= count;
    after += 5 + ((Math.imul(seed + slot + 1, 2654435761) >>> 16) % 4), slot++
  ) {
    slots.push({ after, type: rotated[slot % rotated.length] });
  }
  return slots;
}

// Rotate existing records only; never change ranking, eligibility or server data.
export function homeCarouselRecords(records, seed = 0) {
  if (!records.length) return [];
  const start = Math.abs(seed) % records.length;
  return [...records.slice(start), ...records.slice(0, start)].slice(0, 8);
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

export function hasDiscoveryPhoto(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const source = value.trim();
  if (!/^(https?:\/\/|\/(?!\/))/.test(source)) return false;
  return !/(default[-_]?avatar|placeholder|ui-avatars|dicebear|\/branding\/|default[-_]?room)/i.test(
    source,
  );
}
export function eligibleHomePeople(people, ownProfileId) {
  return people.filter(
    (person) =>
      person.profile_id &&
      hasDiscoveryPhoto(person.avatar_url) &&
      String(person.profile_id) !== String(ownProfileId),
  );
}
export function homePresence(profile, now = Date.now(), locale = "en") {
  const at = Date.parse(profile.last_seen || "");
  if (!Number.isFinite(at) || at > now)
    return {
      known: false,
      online: false,
      text: locale === "ar" ? "الحالة غير متاحة" : "Status unavailable",
    };
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1)
    return { known: true, online: true, text: locale === "ar" ? "متصل الآن" : "Online now" };
  const unit = minutes < 60 ? "minute" : minutes < 1440 ? "hour" : "day";
  const amount =
    unit === "minute"
      ? minutes
      : Math.floor(minutes / (unit === "hour" ? 60 : 1440));
  return {
    known: true,
    online: false,
    text: `${locale === "ar" ? "آخر ظهور" : "Seen"} ${new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-amount, unit)}`,
  };
}
export function nextHomeSeed(previous, random = Math.random()) {
  // Advance the first eligible module on every route return, preserving feed records.
  return previous == null ? Math.floor(random * 100000) : previous + 1;
}
export function eligibleBreakingMoment(moments, seen, lastShown, now) {
  if (seen.size >= 2 || (lastShown != null && now - lastShown < 120000))
    return null;
  return (
    currentMoments(moments, now).find((moment) => !seen.has(moment.id)) || null
  );
}
