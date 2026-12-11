import i18n from '@/i18n';

// Presentation contracts only. Availability comes from adapters, never demo activity.
export const HOME_PAGE_SIZE = 12;
export const HOME_CONTEXT_KEYS = [
  'language',
  'country',
  'region',
  'friends',
  'interests',
  'trending',
  'global',
];
export const HOME_MODULE_TYPES = [
  'people',
  'crush',
  'rooms',
  'live',
  'championship',
  'challenge',
  'games',
  'events',
  'families',
  'creators',
  'rewards',
];
export const SEARCH_TYPES = [
  'people',
  'posts',
  'rooms',
  'games',
  'live',
  'families',
  'events',
];

export function createSessionSeed() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `seed-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function hashSessionSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.abs(Math.trunc(seed)) || 1;
  }
  const str = String(seed || 'famo-default-seed');
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 1) || 1;
}

export function mapHomePost(row, liked = new Set(), saved = new Set()) {
  const defaultMember = i18n.t('feed_moments.common.famo_member');
  return {
    ...row,
    content_kind: row.content_kind ?? null,
    expires_at: row.expires_at ?? null,
    profiles: undefined,
    user_name: row.profiles?.name || defaultMember,
    user_avatar: row.profiles?.avatar_url,
    user_profile_id: row.profiles?.profile_id,
    identity: {
      ...row.profiles,
      id: row.user_id,
      living_in_code:
        row.profiles?.living_in_code || row.profiles?.living_in_country_code,
    },
    like_count: row.post_likes?.[0]?.count ?? 0,
    comment_count: row.post_comments?.[0]?.count ?? 0,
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
      (post) => !ids.has(String(post.id)) && ids.add(String(post.id))
    ),
  ];
}

// Per-session varied spacing: four to eight posts, stable across pagination for a given seed.
export function homeModuleSlots(count, available, seed) {
  const types = HOME_MODULE_TYPES.filter((type) => available.includes(type));
  if (!types.length || count <= 0) return [];
  const numericSeed = hashSessionSeed(seed);
  const startIdx = numericSeed % types.length;
  const rotated = [...types.slice(startIdx), ...types.slice(0, startIdx)];
  const slots = [];
  for (
    let after = 4 + (numericSeed % 4), slot = 0;
    after <= count;
    after += 5 + ((Math.imul(numericSeed + slot + 1, 2654435761) >>> 16) % 4), slot += 1
  ) {
    slots.push({ after, type: rotated[slot % rotated.length] });
  }
  return slots;
}

/**
 * Builds a single non-stacking interleave map from 0-based post indices to at most one
 * horizontal strip per index, never before post #1, with 3 full posts between any two strips.
 */
export function buildHomeFeedInterleaveMap({
  postCount = 0,
  hasMoments = false,
  hasLiveNow = false,
  hasBusinessPages = false,
  hasSuggestedAccounts = false,
  hasChampionships = false,
  discoveryTypes = [],
  adCarouselCount = 0,
  adBannerCount = 0,
  adsenseEnabled = false,
  seed = 1,
} = {}) {
  const safeCount = Math.max(0, Math.trunc(Number(postCount) || 0));
  if (safeCount <= 0) return {};

  const allowedDiscovery = ['rooms', 'games', 'crush', 'people'];
  const cleanDiscovery = Array.from(
    new Set(
      (Array.isArray(discoveryTypes) ? discoveryTypes : []).filter((d) =>
        allowedDiscovery.includes(d)
      )
    )
  );

  const organicPool = [];
  if (hasMoments) organicPool.push({ kind: 'moments' });
  if (hasLiveNow) organicPool.push({ kind: 'live_now' });
  if (hasBusinessPages) organicPool.push({ kind: 'business_pages' });
  if (hasSuggestedAccounts) organicPool.push({ kind: 'suggested_accounts' });
  if (hasChampionships) organicPool.push({ kind: 'championships' });

  const numericSeed = hashSessionSeed(seed);
  let rotatedDiscovery = cleanDiscovery.map((dType) => ({ kind: 'discovery', type: dType }));
  if (rotatedDiscovery.length > 1) {
    const shift = numericSeed % rotatedDiscovery.length;
    rotatedDiscovery = [
      ...rotatedDiscovery.slice(shift),
      ...rotatedDiscovery.slice(0, shift),
    ];
  }

  let rotatedOrganic = [...organicPool, ...rotatedDiscovery];
  if (hasSuggestedAccounts && hasChampionships && numericSeed % 2 === 1) {
    const sugIdx = rotatedOrganic.findIndex((entry) => entry.kind === 'suggested_accounts');
    const champIdx = rotatedOrganic.findIndex((entry) => entry.kind === 'championships');
    if (sugIdx >= 0 && champIdx >= 0) {
      const copy = [...rotatedOrganic];
      copy[sugIdx] = rotatedOrganic[champIdx];
      copy[champIdx] = rotatedOrganic[sugIdx];
      rotatedOrganic = copy;
    }
  }

  const adCycle = [];
  if (adCarouselCount > 0) adCycle.push('ad_carousel');
  if (adBannerCount > 0) adCycle.push('ad_banner');
  if (adsenseEnabled) adCycle.push('adsense');

  const map = {};
  let momentsShelfNumber = 0;

  if (safeCount === 1) {
    const solo = rotatedOrganic[0];
    if (solo) {
      map[0] = solo.kind === 'moments' ? { kind: 'moments', shelfNumber: 0 } : { ...solo };
    } else if (adCycle[0] === 'ad_carousel') {
      map[0] = { kind: 'ad_carousel', adIndex: 0 };
    } else if (adCycle[0] === 'ad_banner') {
      map[0] = { kind: 'ad_banner', adIndex: 0 };
    } else if (adCycle[0] === 'adsense') {
      map[0] = { kind: 'adsense' };
    }
    return map;
  }

  let organicCursor = 0;
  let carouselCursor = 0;
  let bannerCursor = 0;
  let adCursor = 0;

  for (let postIndex = 1, slotOrdinal = 0; postIndex < safeCount; postIndex += 4, slotOrdinal += 1) {
    const shouldTryAd = adCycle.length > 0 && slotOrdinal >= 3 && slotOrdinal % 3 === 0;
    if (shouldTryAd || rotatedOrganic.length === 0) {
      const adKind = adCycle[adCursor % adCycle.length];
      adCursor += 1;
      if (adKind === 'ad_carousel' && adCarouselCount > 0) {
        map[postIndex] = { kind: 'ad_carousel', adIndex: carouselCursor % adCarouselCount };
        carouselCursor += 1;
        continue;
      }
      if (adKind === 'ad_banner' && adBannerCount > 0) {
        map[postIndex] = { kind: 'ad_banner', adIndex: bannerCursor % adBannerCount };
        bannerCursor += 1;
        continue;
      }
      if (adKind === 'adsense' && adsenseEnabled) {
        map[postIndex] = { kind: 'adsense' };
        continue;
      }
    }

    if (rotatedOrganic.length === 0) continue;
    const picked = rotatedOrganic[organicCursor % rotatedOrganic.length];
    organicCursor += 1;
    if (picked.kind === 'moments') {
      map[postIndex] = { kind: 'moments', shelfNumber: momentsShelfNumber };
      momentsShelfNumber += 1;
    } else {
      map[postIndex] = { ...picked };
    }
  }

  return map;
}

// Deterministically vary existing records per session seed without mutating server data.
export function homeCarouselRecords(records, seed = 0) {
  if (!Array.isArray(records) || !records.length) return [];
  const numericSeed = hashSessionSeed(seed);
  const decorated = records.map((record, idx) => {
    const key = String(record.id ?? record.player_id ?? record.profile_id ?? idx);
    const weight = hashSessionSeed(`${numericSeed}:${key}:${idx}`);
    return { record, weight };
  });
  decorated.sort((a, b) => a.weight - b.weight);
  return decorated.slice(0, 8).map((entry) => entry.record);
}

// Slice/rotate chunks of Moments so each interleaved shelf down HomePage shows fresh Moments.
export function rotateMomentsForShelf(moments, shelfIndex = 0, seed = 0, shelfSize = 8) {
  if (!Array.isArray(moments) || moments.length === 0) return [];
  const numericSeed = hashSessionSeed(seed);
  const baseStart = numericSeed % moments.length;
  const rotated = [...moments.slice(baseStart), ...moments.slice(0, baseStart)];
  if (rotated.length <= shelfSize) {
    const shift = (shelfIndex * 2) % rotated.length;
    return [...rotated.slice(shift), ...rotated.slice(0, shift)];
  }
  const stride = Math.max(3, Math.min(shelfSize - 1, Math.floor(rotated.length / 2)));
  const offset = (shelfIndex * stride) % rotated.length;
  const result = [];
  for (let i = 0; i < Math.min(shelfSize, rotated.length); i += 1) {
    result.push(rotated[(offset + i) % rotated.length]);
  }
  return result;
}

export function currentMoments(moments, now = Date.now()) {
  if (!Array.isArray(moments)) return [];
  return moments
    .filter(
      (moment) =>
        moment.id &&
        moment.title &&
        /^\/(?!\/)/.test(moment.href || '') &&
        Number.isFinite(Date.parse(moment.expiresAt)) &&
        Date.parse(moment.expiresAt) > now
    )
    .slice(0, 3);
}

export function hasDiscoveryPhoto(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const source = value.trim();
  if (!/^(https?:\/\/|\/(?!\/))/.test(source)) return false;
  return !/(default[-_]?avatar|placeholder|ui-avatars|dicebear|\/branding\/|default[-_]?room)/i.test(
    source
  );
}

export function eligibleHomePeople(people, ownProfileId) {
  return people.filter(
    (person) =>
      person.profile_id &&
      hasDiscoveryPhoto(person.avatar_url) &&
      String(person.profile_id) !== String(ownProfileId)
  );
}

export function homePresence(profile, now = Date.now(), locale = null) {
  const activeLocale =
    locale || i18n.resolvedLanguage || i18n.language || 'en';
  const at = Date.parse(profile?.last_seen || '');
  if (!Number.isFinite(at) || at > now) {
    return {
      known: false,
      online: false,
      text: i18n.t('feed_moments.presence.unavailable'),
    };
  }
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) {
    return {
      known: true,
      online: true,
      text: i18n.t('feed_moments.presence.online_now'),
    };
  }
  const unit = minutes < 60 ? 'minute' : minutes < 1440 ? 'hour' : 'day';
  const amount =
    unit === 'minute'
      ? minutes
      : Math.floor(minutes / (unit === 'hour' ? 60 : 1440));
  let formattedTime = '';
  try {
    formattedTime = new Intl.RelativeTimeFormat(activeLocale, {
      numeric: 'auto',
    }).format(-amount, unit);
  } catch {
    formattedTime = `${amount} ${unit}`;
  }
  return {
    known: true,
    online: false,
    text: i18n.t('feed_moments.presence.seen_ago', { time: formattedTime }),
  };
}

export function nextHomeSeed(previous, random = Math.random()) {
  if (typeof previous === 'string') return hashSessionSeed(previous);
  return previous == null ? Math.floor(random * 100000) : previous + 1;
}

export function eligibleBreakingMoment(moments, seen, lastShown, now) {
  if (seen.size >= 2 || (lastShown != null && now - lastShown < 120000)) {
    return null;
  }
  return (
    currentMoments(moments, now).find((moment) => !seen.has(moment.id)) || null
  );
}
