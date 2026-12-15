import { supabase } from '@/lib/supabaseClient';

/**
 * Social feed / posts service (Phase 4 + Canonical Famo Compatibility).
 *
 * Self-contained: does NOT import `roomMusic.js` or `audioLibraryClient.js`.
 * `normalizePost` exposes BOTH Phase 4 camelCase/normalized fields AND legacy Famo
 * snake_case fields (`media_url`, `thumbnail_url`, `type`, `profiles`, `identity`,
 * `like_count`, `comment_count`, `repost_count`, `repost_of`, `visibility`, `created_at`,
 * `user_id`, etc.) so `PostCard.jsx`, `HomePage.jsx`, `PostPage.jsx`, `SavedPostsPage.jsx`,
 * `RepostDialog.jsx`, `MediaViewer.jsx`, and `ReelsFeed.jsx` all work seamlessly on both
 * RPC rows and direct query rows.
 */

export const FEED_KINDS = ['foryou', 'following', 'video', 'latest', 'trending'];

export const REPORT_REASONS = [
  'spam',
  'nudity',
  'violence',
  'harassment',
  'hate',
  'scam',
  'copyright',
  'other',
];

export const POST_VISIBILITIES = ['public', 'friends', 'followers', 'private'];

export const LICENSE_LABEL_KEYS = {
  platform_original: 'feed.audio.license.platform_original',
  royalty_free: 'feed.audio.license.royalty_free',
  cc0: 'feed.audio.license.cc0',
  cc_by: 'feed.audio.license.cc_by',
  commercial_licensed: 'feed.audio.license.commercial_licensed',
};

export const REPORT_REASON_KEYS = {
  spam: 'feed.report.reasons.spam',
  nudity: 'feed.report.reasons.nudity',
  violence: 'feed.report.reasons.violence',
  harassment: 'feed.report.reasons.harassment',
  hate: 'feed.report.reasons.hate',
  scam: 'feed.report.reasons.scam',
  copyright: 'feed.report.reasons.copyright',
  other: 'feed.report.reasons.other',
};

const HASHTAG_SPLIT = /(#[\p{L}\p{N}_]{1,60})/gu;

export function safeMediaUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) return trimmed;
  return null;
}

export function formatCount(value, language = 'en') {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return '0';
  try {
    return new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  } catch {
    return String(Math.trunc(n));
  }
}

export function formatTimeAgo(isoDate, language = 'en') {
  if (!isoDate) return '';
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.round((ts - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  let value;
  let unit;
  if (abs < 60) {
    value = diffSec;
    unit = 'second';
  } else if (abs < 3600) {
    value = Math.round(diffSec / 60);
    unit = 'minute';
  } else if (abs < 86400) {
    value = Math.round(diffSec / 3600);
    unit = 'hour';
  } else if (abs < 86400 * 30) {
    value = Math.round(diffSec / 86400);
    unit = 'day';
  } else if (abs < 86400 * 365) {
    value = Math.round(diffSec / (86400 * 30));
    unit = 'month';
  } else {
    value = Math.round(diffSec / (86400 * 365));
    unit = 'year';
  }
  try {
    return new Intl.RelativeTimeFormat(language, { numeric: 'auto', style: 'narrow' }).format(value, unit);
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function tokenizeCaption(text) {
  const source = String(text || '');
  if (!source) return [];
  return source
    .split(HASHTAG_SPLIT)
    .filter((part) => part !== '')
    .map((part) =>
      part.startsWith('#') && part.length > 1 ? { type: 'hashtag', value: part } : { type: 'text', value: part }
    );
}

export const hashtagSearchPath = (tag) =>
  `/search?q=${encodeURIComponent(String(tag).startsWith('#') ? tag : `#${tag}`)}`;

export function errorMessageKey(code) {
  const known = [
    'not_authenticated',
    'forbidden',
    'blocked',
    'rate_limited',
    'insufficient_coins',
    'not_found',
    'unavailable',
    'empty',
    'self_gift',
    'already_reported',
    'cannot_report_own_post',
    'invalid_reason',
  ];
  return known.includes(code) ? `feed.errors.${code}` : 'feed.errors.generic';
}

const toInt = (value, fallback = 0) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

const toNumOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const pickFirst = (...values) => {
  for (const v of values) {
    if (v !== undefined && v !== null) return v;
  }
  return undefined;
};

const asBool = (value, fallback = false) => {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 't' || value === 1) return true;
  if (value === 'false' || value === 'f' || value === 0) return false;
  return fallback;
};

const asObject = (value) => {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
};

const asArray = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string' && value.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

export function describeRpcFailure(error, data) {
  const payload = asObject(data);
  if (payload && payload.success === false) {
    const code = String(payload.error || payload.code || 'rejected');
    return { error: code, message: String(payload.message || payload.error_message || code) };
  }
  if (error) {
    const raw = String(error.message || error.details || error.hint || 'rpc_error');
    const lower = raw.toLowerCase();
    let code = 'rpc_error';
    if (lower.includes('not_authenticated') || lower.includes('authentication_required') || lower.includes('jwt')) {
      code = 'not_authenticated';
    } else if (error.code === '42501') {
      code = 'forbidden';
    } else if (lower.includes('blocked')) {
      code = 'blocked';
    } else if (lower.includes('rate')) {
      code = 'rate_limited';
    } else if (lower.includes('insufficient')) {
      code = 'insufficient_coins';
    } else if (lower.includes('not_found') || lower.includes('not found')) {
      code = 'not_found';
    } else if (error.code === 'PGRST202' || lower.includes('could not find the function')) {
      code = 'unavailable';
    }
    return { error: code, message: raw };
  }
  return { error: 'unknown', message: 'unknown_error' };
}

async function callRpc(name, args) {
  try {
    const { data, error } = await supabase.rpc(name, args);
    if (error) {
      return { ok: false, data: null, ...describeRpcFailure(error, data) };
    }
    const payload = asObject(data);
    if (payload && payload.success === false) {
      return { ok: false, data: payload, ...describeRpcFailure(null, payload) };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, data: null, error: 'exception', message: err?.message || String(err) };
  }
}

const fail = (res) => ({ success: false, error: res.error, message: res.message });

// ---------------------------------------------------------------------------
// Normalisers
// ---------------------------------------------------------------------------

export function normalizeAuthor(raw, fallback = {}) {
  const a = asObject(raw) || asObject(fallback.profiles) || asObject(fallback.identity) || {};
  const id = pickFirst(a.id, a.user_id, fallback.user_id, fallback.author_id) ?? null;
  const profileId = pickFirst(a.profile_id, a.profileId, fallback.user_profile_id) ?? null;
  const name = pickFirst(a.name, a.display_name, fallback.user_name, fallback.author_name) ?? 'Famo member';
  const avatarUrl = pickFirst(a.avatar_url, a.avatarUrl, a.avatar, fallback.user_avatar, fallback.author_avatar) ?? null;
  const verified = asBool(a.verified, false);
  const verifiedUntil = pickFirst(a.verified_until, a.verifiedUntil) ?? null;
  const isVip = asBool(pickFirst(a.is_vip, a.isVip), false);
  const isBusiness = asBool(pickFirst(a.is_business, a.isBusiness), false);
  const hasGiftEligibilityField =
    a.can_receive_post_gifts !== undefined || a.canReceivePostGifts !== undefined;
  const canReceivePostGifts = !hasGiftEligibilityField
    ? true
    : asBool(pickFirst(a.can_receive_post_gifts, a.canReceivePostGifts), true);
  return {
    id,
    profileId,
    name,
    avatarUrl,
    verified,
    verified_until: verifiedUntil,
    isVip,
    isBusiness,
    can_receive_post_gifts: canReceivePostGifts,
    canReceivePostGifts,
    giftEligibilityResolved: hasGiftEligibilityField,
  };
}

export function normalizeAudio(raw) {
  const a = asObject(raw);
  if (!a) return null;
  const id = pickFirst(a.id, a.track_id);
  const title = pickFirst(a.title, a.name);
  if (id === undefined && !title) return null;
  const muted = asBool(pickFirst(a.is_muted_dmca, a.isMutedDmca), false) || a.is_active === false;
  const url = pickFirst(a.audio_url, a.audioUrl, a.file_url);
  return {
    id: id ?? null,
    title: title ?? '',
    artistName: pickFirst(a.artist_name, a.artistName, a.artist) ?? '',
    artist_name: pickFirst(a.artist_name, a.artistName, a.artist) ?? '',
    licenseType: pickFirst(a.license_type, a.licenseType) ?? null,
    license_type: pickFirst(a.license_type, a.licenseType) ?? null,
    attributionText: pickFirst(a.attribution_text, a.attributionText, a.attribution) ?? '',
    attribution_text: pickFirst(a.attribution_text, a.attributionText, a.attribution) ?? '',
    audioUrl: muted || !url ? null : String(url),
    audio_url: muted || !url ? null : String(url),
    isMutedDmca: muted,
    is_muted_dmca: muted,
    allowedForCommercial: asBool(pickFirst(a.allowed_for_commercial, a.allowedForCommercial), true),
  };
}

export const normalizeTextOverlays = (raw) =>
  asArray(raw)
    .map((o, idx) => {
      const obj = asObject(o);
      if (!obj) return null;
      const isInteractive = obj.kind === 'source_post' || obj.kind === 'comment_reply';
      if (!isInteractive && !String(obj.text || '').trim()) return null;
      const base = {
        id: obj.id ?? `ov-${idx}`,
        text: String(obj.text || '@Famo'),
        x: Math.min(1, Math.max(0, Number(obj.x ?? 0.5))),
        y: Math.min(1, Math.max(0, Number(obj.y ?? 0.5))),
        size:
          typeof obj.size === 'string'
            ? obj.size
            : Math.min(0.4, Math.max(0.02, Number(obj.size ?? 0.06))),
        color: typeof obj.color === 'string' ? obj.color : '#ffffff',
        ...(obj.bold !== undefined ? { bold: Boolean(obj.bold) } : {}),
        ...(obj.align ? { align: String(obj.align) } : {}),
        ...(obj.bg !== undefined ? { bg: obj.bg } : {}),
      };
      if (!isInteractive) return base;
      return {
        ...base,
        kind: obj.kind,
        targetPostId: toInt(obj.targetPostId, 0),
        targetCommentId: obj.targetCommentId ? String(obj.targetCommentId) : null,
        authorName: obj.authorName ? String(obj.authorName) : '',
        authorAvatar: obj.authorAvatar ? String(obj.authorAvatar) : '',
        commentText: obj.commentText ? String(obj.commentText) : '',
        thumbnailUrl: obj.thumbnailUrl ? String(obj.thumbnailUrl) : '',
        layout: obj.layout ? String(obj.layout) : 'pip-tr',
        w: Number.isFinite(Number(obj.w)) ? Math.min(1, Math.max(0.08, Number(obj.w))) : 0.34,
        h: Number.isFinite(Number(obj.h)) ? Math.min(1, Math.max(0.08, Number(obj.h))) : 0.32,
        bakedInVideo: Boolean(obj.bakedInVideo),
      };
    })
    .filter(Boolean);

export function normalizePost(input) {
  const base = asObject(input);
  if (!base) return null;
  const raw = asObject(base.post) ? { ...base, ...base.post } : base;
  const id = toInt(pickFirst(raw.id, raw.post_id), 0);
  if (!id) return null;

  const viewer = asObject(raw.viewer) || {};
  const counts = asObject(raw.counts) || asObject(raw.stats) || {};
  const rawProfiles = asObject(raw.profiles) || asObject(raw.identity) || asObject(raw.author) || {};
  const author = normalizeAuthor(raw.author, raw);
  const userId = pickFirst(raw.user_id, author.id, rawProfiles.id) ?? null;

  const rawType = String(pickFirst(raw.type, raw.post_type, raw.content_kind) || '').toLowerCase();
  const contentKind = pickFirst(raw.content_kind, raw.contentKind) ?? null;
  const mediaUrl = pickFirst(raw.media_url, raw.mediaUrl) ?? null;
  // Keep `type` in Postgres-compatible `'photo' | 'video' | 'text'` so `RepostDialog`,
  // `PostCard`, `MediaViewer` and direct writes work seamlessly; expose `mediaKind` too.
  let type = rawType === 'image' ? 'photo' : rawType;
  if (!['photo', 'video', 'text'].includes(type)) {
    if (!mediaUrl) type = 'text';
    else type = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(mediaUrl) ? 'video' : 'photo';
  }
  const mediaKind = type === 'photo' ? 'image' : type;

  const thumbnailUrl = pickFirst(raw.thumbnail_url, raw.thumbnailUrl) ?? null;
  const visibility = pickFirst(raw.visibility) ?? (raw.is_public === false ? 'private' : 'public');
  const durationSeconds = toNumOrNull(pickFirst(raw.duration_seconds, raw.durationSeconds));
  const createdAt = pickFirst(raw.created_at, raw.createdAt) ?? null;
  const filterPreset = pickFirst(raw.filter_preset, raw.filterPreset) ?? null;
  const textOverlays = normalizeTextOverlays(pickFirst(raw.text_overlays, raw.textOverlays));
  const trimStart = toNumOrNull(pickFirst(raw.trim_start_sec, raw.trimStart));
  const trimEnd = toNumOrNull(pickFirst(raw.trim_end_sec, raw.trimEnd));
  const audioTrackId = pickFirst(raw.audio_track_id, raw.audioTrackId, raw.audio?.id) ?? null;
  const audioVolume = Math.min(1, Math.max(0, toNumOrNull(pickFirst(raw.audio_volume, raw.audioVolume)) ?? 1));
  const originalAudioRaw = pickFirst(raw.original_audio, raw.originalAudio);
  const originalAudio = originalAudioRaw === undefined ? true : asBool(originalAudioRaw, true);
  const audio = normalizeAudio(raw.audio || raw.audio_track);
  const rawSeries = asObject(raw.series);
  const series =
    rawSeries && rawSeries.id
      ? {
          id: String(rawSeries.id),
          title: String(rawSeries.title || ''),
          position: toInt(rawSeries.position, 1),
          total_items: toInt(pickFirst(rawSeries.total_items, rawSeries.totalItems), 1),
          totalItems: toInt(pickFirst(rawSeries.total_items, rawSeries.totalItems), 1),
        }
      : null;

  const likeCount = toInt(
    pickFirst(raw.like_count, raw.likes_count, raw.post_likes?.[0]?.count, counts.likes, counts.like_count)
  );
  const commentCount = toInt(
    pickFirst(raw.comment_count, raw.comments_count, raw.post_comments?.[0]?.count, counts.comments, counts.comment_count)
  );
  const giftCount = toInt(
    pickFirst(raw.gift_count, raw.gifts_count, raw.post_gifts?.[0]?.count, counts.gifts, counts.gift_count)
  );
  const shareCount = toInt(pickFirst(raw.share_count, raw.shares_count, counts.shares, counts.share_count));
  const saveCount = toInt(
    pickFirst(raw.save_count, raw.saves_count, raw.post_saves?.[0]?.count, counts.saves, counts.save_count)
  );
  const viewCount = toInt(pickFirst(raw.view_count, raw.views_count, counts.views, counts.view_count));
  const repostCount = toInt(pickFirst(raw.repost_count, raw.reposts_count, counts.reposts, counts.repost_count));

  const isLiked = asBool(pickFirst(raw.is_liked, raw.liked, raw.viewer_liked, viewer.liked), false);
  const isSaved = asBool(pickFirst(raw.is_saved, raw.saved, raw.viewer_saved, viewer.saved), false);
  const following = asBool(pickFirst(raw.following, raw.is_following, viewer.following), false);
  const isMine = asBool(pickFirst(raw.is_mine, raw.isMine, viewer.is_mine), false);

  const mergedProfile = {
    ...rawProfiles,
    id: userId,
    profile_id: author.profileId ?? rawProfiles.profile_id ?? null,
    name: author.name || rawProfiles.name || 'Famo member',
    avatar_url: author.avatarUrl ?? rawProfiles.avatar_url ?? null,
    verified: author.verified || asBool(rawProfiles.verified, false),
    verified_until: author.verified_until ?? rawProfiles.verified_until ?? null,
    is_vip: author.isVip || asBool(rawProfiles.is_vip, false),
    living_in_code: rawProfiles.living_in_code || rawProfiles.living_in_country_code || null,
  };

  return {
    id,
    user_id: userId,
    type,
    mediaKind,
    contentKind,
    content_kind: contentKind,
    activityType: pickFirst(raw.activity_type, raw.activityType) ?? null,
    activity_type: pickFirst(raw.activity_type, raw.activityType) ?? null,
    caption: String(pickFirst(raw.caption, raw.content) ?? ''),

    // Dual camelCase + snake_case media & studio fields
    mediaUrl,
    media_url: mediaUrl,
    thumbnailUrl,
    thumbnail_url: thumbnailUrl,
    visibility,
    is_public: raw.is_public !== undefined ? asBool(raw.is_public, visibility === 'public') : visibility === 'public',
    is_active: raw.is_active !== undefined ? asBool(raw.is_active, true) : true,
    is_pinned: asBool(raw.is_pinned, false),
    durationSeconds,
    duration_seconds: durationSeconds,
    createdAt,
    created_at: createdAt,
    hashtags: asArray(raw.hashtags).map(String),
    language: raw.language ?? null,
    countryCode: pickFirst(raw.country_code, raw.countryCode) ?? null,
    country_code: pickFirst(raw.country_code, raw.countryCode) ?? null,
    filterPreset,
    filter_preset: filterPreset,
    textOverlays,
    text_overlays: textOverlays,
    trimStart,
    trim_start_sec: trimStart,
    trimEnd,
    trim_end_sec: trimEnd,
    audioTrackId,
    audio_track_id: audioTrackId,
    audioVolume,
    audio_volume: audioVolume,
    originalAudio,
    original_audio: originalAudio,
    album_id: raw.album_id ?? null,

    // Repost fields
    repost_of: pickFirst(raw.repost_of, raw.repostOf) ?? null,
    repost_user_id: raw.repost_user_id ?? null,
    original_user_name: raw.original_user_name ?? null,
    original_user_profile_id: raw.original_user_profile_id ?? null,

    // Legacy flat counts + viewer flags
    like_count: likeCount,
    comment_count: commentCount,
    gift_count: giftCount,
    share_count: shareCount,
    save_count: saveCount,
    view_count: viewCount,
    repost_count: repostCount,
    total_gems_from_gifts: toInt(pickFirst(raw.total_gems_from_gifts, raw.gift_gems), 0),
    is_liked: isLiked,
    is_saved: isSaved,

    // Legacy identity shapes (`PostCard`, `HomePage`, `MediaViewer`)
    user_name: mergedProfile.name,
    user_avatar: mergedProfile.avatar_url,
    user_profile_id: mergedProfile.profile_id,
    profiles: mergedProfile,
    identity: mergedProfile,

    // Phase 4 structured shapes
    counts: {
      likes: likeCount,
      comments: commentCount,
      gifts: giftCount,
      shares: shareCount,
      saves: saveCount,
      views: viewCount,
      reposts: repostCount,
    },
    viewer: {
      liked: isLiked,
      saved: isSaved,
      following,
      isMine,
    },
    business_page_id: pickFirst(raw.business_page_id, raw.businessPageId, raw.business_page?.id) ?? null,
    businessPageId: pickFirst(raw.business_page_id, raw.businessPageId, raw.business_page?.id) ?? null,
    business_page: asObject(raw.business_page) || asObject(raw.businessPage) || null,
    is_promoted: asBool(pickFirst(raw.is_promoted, raw.isPromoted), false) || Boolean(raw.promotion),
    promotion: asObject(raw.promotion) || null,
    author,
    audio,
    series,
    score: toNumOrNull(raw.score),
  };
}

/**
 * Hydrates `post.audio` for direct `posts` table rows that have `audio_track_id`
 * without a joined `platform_audio_tracks` object.
 */
export async function hydrateMissingPostAudio(posts) {
  if (!Array.isArray(posts) || posts.length === 0) return posts || [];
  const missingIds = [
    ...new Set(
      posts
        .filter((p) => (p?.audio_track_id || p?.audioTrackId) && !p?.audio)
        .map((p) => String(p.audio_track_id || p.audioTrackId))
    ),
  ];
  if (missingIds.length === 0) return posts;

  try {
    const { data, error } = await supabase
      .from('platform_audio_tracks')
      .select(
        'id, title, artist_name, license_type, attribution_text, audio_url, is_muted_dmca, is_active, allowed_for_commercial'
      )
      .in('id', missingIds);
    if (error || !Array.isArray(data) || data.length === 0) return posts;
    const byId = new Map(data.map((row) => [String(row.id), normalizeAudio(row)]));
    return posts.map((post) => {
      const tid = String(post?.audio_track_id || post?.audioTrackId || '');
      if (post?.audio || !byId.has(tid)) return post;
      return { ...post, audio: byId.get(tid) };
    });
  } catch {
    return posts;
  }
}

/**
 * Resolves the public display identity of a post/moment, prioritizing its
 * Business Page (name, logo, category, verified badge, route) over the owner's personal profile.
 */
export function resolvePostDisplayIdentity(post, fallbackMember = 'Famo member') {
  const bp = asObject(post?.business_page) || asObject(post?.businessPage) || null;
  if (bp && (bp.id || bp.slug || bp.name)) {
    const bpId = bp.id ?? post?.business_page_id ?? post?.businessPageId ?? null;
    const slug = bp.slug || null;
    const verifiedFlag = asBool(bp.is_verified, false);
    const notExpired =
      !bp.verified_until ||
      (Number.isFinite(Date.parse(bp.verified_until)) && Date.parse(bp.verified_until) > Date.now());
    const name = String(bp.name || fallbackMember).trim() || fallbackMember;
    const avatarUrl =
      safeMediaUrl(bp.logo_url || bp.logoUrl) ||
      safeMediaUrl(post?.author?.avatarUrl || post?.user_avatar) ||
      null;
    const href = slug || bpId ? `/business/${slug || bpId}` : null;
    return {
      isBusiness: true,
      id: bpId,
      slug,
      name,
      avatarUrl,
      verified: verifiedFlag && notExpired,
      category: bp.category || null,
      ownerUserId: bp.owner_user_id || bp.ownerUserId || post?.user_id || post?.author?.id || null,
      profileId: null,
      href,
      businessPage: bp,
    };
  }

  const authorObj = asObject(post?.author) || asObject(post?.profiles) || asObject(post?.identity) || {};
  const id = pickFirst(authorObj.id, post?.user_id, post?.author_id) ?? null;
  const profileId = pickFirst(authorObj.profileId, authorObj.profile_id, post?.user_profile_id) ?? null;
  const name =
    pickFirst(authorObj.name, authorObj.display_name, post?.user_name, fallbackMember) || fallbackMember;
  const avatarUrl =
    pickFirst(authorObj.avatarUrl, authorObj.avatar_url, post?.user_avatar) ?? null;
  const verified = asBool(pickFirst(authorObj.verified, post?.user_verified), false);
  const href = profileId ? `/user/${profileId}` : id ? `/user/${id}` : null;

  return {
    isBusiness: false,
    id,
    slug: null,
    name,
    avatarUrl,
    verified,
    category: null,
    ownerUserId: id,
    profileId,
    href,
    businessPage: null,
  };
}

/**
 * Hydrates `post.business_page` in place (and returns the normalized array)
 * for direct `posts` table rows that carry `business_page_id` without a nested `business_page` object.
 */
export async function hydrateMissingPostBusinessPages(posts) {
  if (!Array.isArray(posts) || posts.length === 0) return posts || [];
  const missingIds = [
    ...new Set(
      posts
        .filter((p) => (p?.business_page_id || p?.businessPageId) && !p?.business_page && !p?.businessPage)
        .map((p) => String(p.business_page_id || p.businessPageId))
    ),
  ];
  if (missingIds.length === 0) return posts;

  try {
    const { data, error } = await supabase
      .from('business_pages')
      .select('id, slug, name, category, logo_url, is_verified, verified_until, cta_type, cta_label, cta_value, owner_user_id')
      .in('id', missingIds)
      .eq('is_active', true);
    if (error || !Array.isArray(data) || data.length === 0) return posts;
    const now = Date.now();
    const byId = new Map(
      data.map((bp) => [
        String(bp.id),
        {
          ...bp,
          is_verified:
            Boolean(bp.is_verified) &&
            (!bp.verified_until || Date.parse(bp.verified_until) > now),
        },
      ])
    );
    posts.forEach((post) => {
      if (!post || post.business_page) return;
      const bpid = String(post.business_page_id || post.businessPageId || '');
      if (byId.has(bpid)) {
        post.business_page = byId.get(bpid);
      }
    });
    return posts;
  } catch {
    return posts;
  }
}

/**
 * Hydrates `post.author.can_receive_post_gifts` for posts loaded via direct table
 * queries / RPCs that omit the creator gift eligibility boolean.
 */
export async function hydrateMissingPostGiftEligibility(posts) {
  if (!Array.isArray(posts) || posts.length === 0) return posts || [];
  const unresolvedUserIds = [
    ...new Set(
      posts
        .filter((p) => {
          if (!p || p.business_page || p.business_page_id || p.businessPageId) return false;
          return p.author?.giftEligibilityResolved === false && (p.user_id || p.author?.id);
        })
        .map((p) => String(p.user_id || p.author?.id))
    ),
  ];
  if (unresolvedUserIds.length === 0) return posts;

  try {
    const { data, error } = await supabase.rpc('get_users_post_gift_eligibility', {
      p_user_ids: unresolvedUserIds,
    });
    if (error || !Array.isArray(data)) return posts;

    const byUid = new Map(
      data.map((row) => [String(row.user_id), Boolean(row.can_receive_post_gifts)])
    );
    posts.forEach((post) => {
      if (!post || post.business_page || post.business_page_id || post.businessPageId) return;
      const uid = String(post.user_id || post.author?.id || '');
      if (!uid || !byUid.has(uid)) return;
      const eligible = byUid.get(uid);
      if (!post.author || typeof post.author !== 'object') {
        post.author = { id: uid };
      }
      post.author.can_receive_post_gifts = eligible;
      post.author.canReceivePostGifts = eligible;
      post.author.giftEligibilityResolved = true;
    });
    return posts;
  } catch {
    return posts;
  }
}

/** Accepts `jsonb[]`, table rows, `{posts:[]}` and `{data:[]}` result shapes. */
export function extractRows(data) {
  if (Array.isArray(data)) {
    if (data.length === 1 && Array.isArray(data[0])) return data[0];
    return data;
  }
  const obj = asObject(data);
  if (obj) {
    const nested = pickFirst(obj.posts, obj.items, obj.data, obj.rows, obj.comments);
    if (Array.isArray(nested)) return nested;
    if (obj.id || obj.post_id) return [obj];
  }
  return [];
}

const normalizePosts = (data) => extractRows(data).map(normalizePost).filter(Boolean);

export function normalizeComment(input) {
  const raw = asObject(input);
  if (!raw) return null;
  const id = toInt(pickFirst(raw.id, raw.comment_id), 0);
  if (!id) return null;
  const rawAuthor = asObject(raw.author) || {
    id: raw.user_id,
    profile_id: raw.user_profile_id ?? raw.profile_id,
    name: raw.user_name ?? raw.author_name ?? raw.name,
    avatar_url: raw.user_avatar ?? raw.author_avatar ?? raw.avatar_url,
    verified: raw.verified,
    is_vip: raw.is_vip,
    is_business: raw.is_business,
  };
  const rawVideoPost = asObject(raw.video_post ?? raw.videoPost);
  const videoPostId = toInt(pickFirst(raw.video_post_id, raw.videoPostId, rawVideoPost?.id), 0) || null;
  const editedAt = pickFirst(raw.edited_at, raw.editedAt) ?? null;
  return {
    id,
    postId: toInt(raw.post_id, 0),
    parentId: pickFirst(raw.parent_id, raw.parentId) ?? null,
    content: String(raw.content ?? ''),
    createdAt: raw.created_at ?? null,
    editedAt,
    edited_at: editedAt,
    author: normalizeAuthor(rawAuthor),
    isMine: asBool(pickFirst(raw.is_mine, raw.isMine), false),
    canEdit: asBool(pickFirst(raw.can_edit, raw.canEdit, raw.is_mine, raw.isMine), false),
    canDelete: asBool(pickFirst(raw.can_delete, raw.canDelete), false),
    replyCount: toInt(pickFirst(raw.reply_count, raw.replies_count), 0),
    replies: asArray(raw.replies).map(normalizeComment).filter(Boolean),
    videoPostId,
    videoPost: rawVideoPost
      ? {
          id: toInt(rawVideoPost.id, videoPostId || 0),
          mediaUrl: rawVideoPost.media_url ?? rawVideoPost.mediaUrl ?? null,
          thumbnailUrl: rawVideoPost.thumbnail_url ?? rawVideoPost.thumbnailUrl ?? null,
          contentKind: rawVideoPost.content_kind ?? rawVideoPost.contentKind ?? 'moment',
          durationSeconds: toNumOrNull(rawVideoPost.duration_seconds ?? rawVideoPost.durationSeconds),
        }
      : null,
  };
}

export function buildCommentThreads(comments) {
  const byId = new Map();
  const flat = [];
  const visit = (c) => {
    if (byId.has(c.id)) return;
    byId.set(c.id, { ...c, replies: [] });
    flat.push(c);
    c.replies.forEach((r) => visit({ ...r, parentId: r.parentId ?? c.id }));
  };
  comments.forEach(visit);

  const roots = [];
  flat.forEach((c) => {
    const node = byId.get(c.id);
    const parent = c.parentId != null ? byId.get(Number(c.parentId)) : null;
    if (parent && parent.id !== node.id) {
      let top = parent;
      let guard = 0;
      while (top.parentId != null && byId.get(Number(top.parentId)) && guard < 20) {
        top = byId.get(Number(top.parentId));
        guard += 1;
      }
      top.replies.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

// ---------------------------------------------------------------------------
// Feed / reads
// ---------------------------------------------------------------------------

export async function getFeed({
  kind = 'foryou',
  limit = 12,
  offset = 0,
  country = null,
  language = null,
  seed = null,
  contentKind = null,
} = {}) {
  const safeKind = FEED_KINDS.includes(kind) ? kind : 'foryou';
  const safeLimit = Math.min(Math.max(toInt(limit, 12), 1), 50);
  const safeOffset = Math.max(toInt(offset, 0), 0);
  const rpcParams =
    safeKind === 'video'
      ? {
          p_feed_kind: 'video',
          p_limit: safeLimit,
          p_offset: safeOffset,
          p_seed: seed || null,
          p_content_kind: contentKind || 'all',
        }
      : {
          p_kind: safeKind,
          p_limit: safeLimit,
          p_offset: safeOffset,
          p_country: country || null,
          p_language: language || null,
        };
  const res = await callRpc('get_ranked_feed_posts', rpcParams);
  if (!res.ok) return fail(res);
  const rows = extractRows(res.data);
  const normalized = rows.map(normalizePost).filter(Boolean);
  const posts =
    safeKind === 'video'
      ? normalized.filter(
          (p) => p.type === 'video' && Boolean(safeMediaUrl(p.mediaUrl ?? p.media_url))
        )
      : normalized;
  return {
    success: true,
    posts,
    rawCount: rows.length,
    hasMore: rows.length >= safeLimit,
  };
}

export async function getPostById(postId) {
  const id = toInt(postId, 0);
  if (!id) return { success: false, error: 'not_found', message: 'invalid_post_id' };
  const res = await callRpc('get_post_by_id', { p_post_id: id });
  if (!res.ok) return fail(res);
  const post = normalizePosts(res.data)[0] || normalizePost(res.data);
  if (!post) return { success: false, error: 'not_found', message: 'post_not_found' };
  return { success: true, post };
}

export async function getUserPosts(userId, { limit = 18, offset = 0 } = {}) {
  if (!userId) return { success: true, posts: [], rawCount: 0, hasMore: false };
  const safeLimit = Math.min(Math.max(toInt(limit, 18), 1), 60);
  const res = await callRpc('get_user_posts', {
    p_user_id: userId,
    p_limit: safeLimit,
    p_offset: Math.max(toInt(offset, 0), 0),
  });
  if (!res.ok) return fail(res);
  const rows = extractRows(res.data);
  return {
    success: true,
    posts: rows.map(normalizePost).filter(Boolean),
    rawCount: rows.length,
    hasMore: rows.length >= safeLimit,
  };
}

// ---------------------------------------------------------------------------
// Interactions
// ---------------------------------------------------------------------------

const parseToggle = (data, fallbackKey = 'active') => {
  const obj = asObject(Array.isArray(data) ? data[0] : data) || {};
  return {
    active: asBool(pickFirst(obj.active, obj[fallbackKey], obj.liked, obj.saved), false),
    count: toInt(pickFirst(obj.count, obj.like_count, obj.save_count), -1),
  };
};

export async function toggleLike(postId) {
  const res = await callRpc('toggle_post_like', { p_post_id: toInt(postId) });
  if (!res.ok) return fail(res);
  const parsed = parseToggle(res.data, 'liked');
  return {
    success: true,
    ...parsed,
    liked: parsed.active,
    likesCount: parsed.count >= 0 ? parsed.count : undefined,
  };
}

export async function toggleSave(postId) {
  const res = await callRpc('toggle_post_save', { p_post_id: toInt(postId) });
  if (!res.ok) return fail(res);
  const parsed = parseToggle(res.data, 'saved');
  return {
    success: true,
    ...parsed,
    saved: parsed.active,
    savesCount: parsed.count >= 0 ? parsed.count : undefined,
  };
}

export async function recordShare(postId) {
  const id = toInt(postId, 0);
  if (!id) return { success: false, error: 'invalid_post_id', message: 'invalid_post_id' };
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.user) return { success: false, error: 'not_authenticated', skipped: true };
  const res = await callRpc('record_post_share', { p_post_id: id });
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  const rawCount = pickFirst(obj.count, obj.share_count, obj.shares_count);
  const count =
    rawCount != null && Number.isFinite(Number(rawCount)) ? Math.max(0, toInt(rawCount)) : undefined;
  return {
    success: true,
    counted: asBool(obj.counted, false),
    count,
  };
}

export async function recordViewProgress(postId, { watchMs = 0, durationMs = 0, completed = false } = {}) {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData?.session?.user) return { success: false, skipped: true };
  const res = await callRpc('record_post_view_progress', {
    p_post_id: toInt(postId),
    p_watch_ms: Math.max(0, toInt(watchMs)),
    p_duration_ms: Math.max(0, toInt(durationMs)),
    p_completed: Boolean(completed),
  });
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  const rawViewCount = pickFirst(obj.view_count, obj.viewCount);
  const viewCount =
    rawViewCount != null && Number.isFinite(Number(rawViewCount))
      ? Math.max(0, toInt(rawViewCount))
      : undefined;
  return {
    success: true,
    counted: asBool(obj.counted, false),
    view_count: viewCount,
  };
}

export async function toggleFollow(userId) {
  const res = await callRpc('toggle_follow_user', { p_user_id: userId });
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  return {
    success: true,
    following: asBool(obj.following, false),
    followersCount: toInt(pickFirst(obj.followers_count, obj.followersCount), -1),
  };
}

export async function getFollowState(viewerId, userId) {
  if (!viewerId || !userId || viewerId === userId) {
    return { success: true, following: false, followersCount: null };
  }
  try {
    const [mine, total] = await Promise.all([
      supabase
        .from('user_follows')
        .select('follower_id', { head: true, count: 'exact' })
        .eq('follower_id', viewerId)
        .eq('following_id', userId),
      supabase
        .from('user_follows')
        .select('follower_id', { head: true, count: 'exact' })
        .eq('following_id', userId),
    ]);
    return {
      success: !mine.error,
      following: !mine.error && (mine.count || 0) > 0,
      followersCount: total.error ? null : total.count ?? null,
    };
  } catch {
    return { success: false, following: false, followersCount: null };
  }
}

export async function blockUser(userId) {
  const res = await callRpc('toggle_user_block', { p_target_user_id: userId });
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  return { success: true, blocked: asBool(obj.blocked, true) };
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export async function getComments(postId, { limit = 30, offset = 0 } = {}) {
  const res = await callRpc('get_post_comments', {
    p_post_id: toInt(postId),
    p_limit: Math.min(Math.max(toInt(limit, 30), 1), 100),
    p_offset: Math.max(toInt(offset, 0), 0),
  });
  if (!res.ok) return fail(res);
  const rows = extractRows(res.data);
  return { success: true, comments: rows.map(normalizeComment).filter(Boolean), rawCount: rows.length };
}

export async function addComment(postId, content, parentId = null, videoPostId = null) {
  const text = String(content || '').trim();
  const safeVideoPostId = videoPostId !== null && videoPostId !== undefined ? toInt(videoPostId, 0) : 0;
  if (!text && !safeVideoPostId) {
    return { success: false, error: 'empty', message: 'empty_comment' };
  }
  const args = {
    p_post_id: toInt(postId),
    p_content: (text || '🎬 رد بفيديو').slice(0, 1000),
  };
  if (parentId !== null && parentId !== undefined) args.p_parent_id = toInt(parentId);
  if (safeVideoPostId > 0) args.p_video_post_id = safeVideoPostId;
  const res = await callRpc('add_post_comment', args);
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  const nested = asObject(obj.comment) || (obj.id ? obj : null);
  return {
    success: true,
    commentId: toInt(pickFirst(obj.comment_id, nested?.id), 0) || null,
    comment: nested ? normalizeComment({ ...nested, post_id: nested.post_id ?? postId }) : null,
  };
}

export async function deleteComment(commentId) {
  const res = await callRpc('delete_post_comment', { p_comment_id: toInt(commentId) });
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  const rawCount = pickFirst(obj.deleted_count, obj.deletedCount, obj.count);
  const count =
    rawCount != null && Number.isFinite(Number(rawCount)) ? Math.max(1, toInt(rawCount)) : 1;
  return {
    success: true,
    counted: true,
    count,
    deleted_count: count,
  };
}

export async function updateComment(commentId, content) {
  const text = String(content || '').trim();
  if (!text) {
    return { success: false, error: 'empty', message: 'empty_comment' };
  }
  const safeContent = text.slice(0, 1000);
  const res = await callRpc('update_post_comment', {
    p_comment_id: toInt(commentId),
    p_content: safeContent,
  });
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  return {
    success: true,
    commentId: toInt(obj.comment_id ?? commentId, 0) || toInt(commentId),
    content: obj.content ?? safeContent,
    editedAt: obj.edited_at ?? new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Moderation / own posts
// ---------------------------------------------------------------------------

export async function reportPost(postId, reason, details = null) {
  const safeReason = REPORT_REASONS.includes(reason) ? reason : 'other';
  const res = await callRpc('report_post', {
    p_post_id: toInt(postId),
    p_reason: safeReason,
    p_details: details ? String(details).slice(0, 1000) : null,
  });
  if (!res.ok) return fail(res);
  return { success: true };
}

export async function reportAudioCopyright({ trackId, postId, rightsHolder, details, evidenceUrl }) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const res = await callRpc('submit_audio_copyright_report', {
    p_rights_holder: String(rightsHolder || '').trim(),
    p_details: `[post #${toInt(postId)}] ${String(details || '').trim()}`.slice(0, 2000),
    p_track_id: uuid.test(String(trackId || '')) ? trackId : null,
    p_room_id: null,
    p_post_id: null,
    p_evidence_url: evidenceUrl ? String(evidenceUrl).trim() : null,
  });
  if (!res.ok) return fail(res);
  return { success: true };
}

export async function deleteMyPost(postId) {
  const res = await callRpc('delete_my_post', { p_post_id: toInt(postId) });
  if (!res.ok) return fail(res);
  return { success: true };
}

/**
 * Updates the caller's post caption and visibility via `public.update_my_post`.
 * `public.update_my_post` always writes both `caption` (re-extracting hashtags)
 * and `visibility`, so if `caption` or `visibility` is omitted (`undefined`),
 * we hydrate the existing post first via `getPostById` rather than sending `""`
 * and wiping existing captions/hashtags.
 */
export async function updateMyPost(postId, { caption, visibility } = {}) {
  let resolvedCaption = caption;
  let resolvedVisibility = visibility;
  if (resolvedCaption === undefined || resolvedVisibility === undefined) {
    const existing = await getPostById(postId);
    if (!existing.success || !existing.post) {
      return {
        success: false,
        error: existing.error || 'caption_required',
        message: existing.message || 'Could not load post before updating.',
      };
    }
    if (resolvedCaption === undefined) resolvedCaption = existing.post.caption ?? '';
    if (resolvedVisibility === undefined) resolvedVisibility = existing.post.visibility || 'public';
  }
  const res = await callRpc('update_my_post', {
    p_post_id: toInt(postId),
    p_caption: String(resolvedCaption ?? '').slice(0, 2200),
    p_visibility: POST_VISIBILITIES.includes(resolvedVisibility) ? resolvedVisibility : 'public',
  });
  if (!res.ok) return fail(res);
  return { success: true };
}

// ---------------------------------------------------------------------------
// Gifts / sharing
// ---------------------------------------------------------------------------

export async function sendPostGift(postId, giftId) {
  const res = await callRpc('send_post_gift', {
    p_post_id: toInt(postId),
    p_gift_id: toInt(giftId),
  });
  if (!res.ok) return fail(res);
  const obj = asObject(Array.isArray(res.data) ? res.data[0] : res.data) || {};
  return { success: true, data: obj };
}

export function getPostUrl(postId) {
  const origin = typeof window !== 'undefined' && window.location ? window.location.origin : '';
  return `${origin}/post/${toInt(postId)}`;
}

export async function sharePostToThread(threadId, post, text = '') {
  if (!threadId || !post?.id) return { success: false, error: 'invalid', message: 'invalid_params' };
  const requestId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const res = await callRpc('send_shared_content_message', {
    p_thread_id: threadId,
    p_request_id: requestId,
    p_text: String(text || '').slice(0, 500) || getPostUrl(post.id),
    p_content: {
      type: 'post',
      post_id: post.id,
      url: getPostUrl(post.id),
      post_type: post.type,
      caption: String(post.caption || '').slice(0, 140),
      thumbnail_url: post.thumbnailUrl || (post.type === 'photo' ? post.mediaUrl : null),
      author_name: post.author?.name || post.user_name || null,
    },
  });
  if (!res.ok) return fail(res);
  return { success: true };
}

// ---------------------------------------------------------------------------
// Phase 18: Likers, batch view counts & connected post series
// ---------------------------------------------------------------------------

export async function getPostLikers(postId, limit = 40, offset = 0) {
  const id = toInt(postId, 0);
  if (!id) return { success: false, error: 'invalid_post_id', total_count: 0, likers: [] };
  const res = await callRpc('get_post_likers', {
    p_post_id: id,
    p_limit: Math.min(Math.max(toInt(limit, 40), 1), 100),
    p_offset: Math.max(toInt(offset, 0), 0),
  });
  if (!res.ok) return { ...fail(res), total_count: 0, likers: [] };
  const obj = asObject(res.data) || {};
  return {
    success: true,
    post_id: id,
    total_count: toInt(pickFirst(obj.total_count, obj.totalCount), 0),
    likers: asArray(obj.likers),
  };
}

export async function getPostsViewCounts(postIds) {
  const cleanIds = Array.isArray(postIds)
    ? [...new Set(postIds.map((id) => toInt(id, 0)).filter((id) => id > 0))].slice(0, 100)
    : [];
  if (cleanIds.length === 0) return {};
  const res = await callRpc('get_posts_view_counts', { p_post_ids: cleanIds });
  if (!res.ok) return {};
  const obj = asObject(res.data);
  if (!obj) return {};
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const n = toInt(value, -1);
    if (n >= 0) result[String(key)] = n;
  }
  return result;
}

export async function getPostSeriesContext(postId) {
  const id = toInt(postId, 0);
  if (!id) return { success: false, error: 'invalid_post_id', found: false, series: null };
  const res = await callRpc('get_post_series_context', { p_post_id: id });
  if (!res.ok) return { ...fail(res), found: false, series: null };
  const obj = asObject(res.data) || {};
  return {
    success: true,
    found: asBool(obj.found, false),
    series: asObject(obj.series) || null,
  };
}

export async function getSeriesDetail(seriesId) {
  if (!seriesId) return { success: false, error: 'invalid_series_id', found: false, series: null };
  const res = await callRpc('get_series_detail', { p_series_id: String(seriesId) });
  if (!res.ok) return { ...fail(res), found: false, series: null };
  const obj = asObject(res.data) || {};
  return {
    success: true,
    found: asBool(obj.found, false),
    series: asObject(obj.series) || null,
  };
}

export async function managePostSeries(op, input = {}) {
  const res = await callRpc('manage_post_series', {
    p_op: String(op || 'list_mine'),
    p_input: input && typeof input === 'object' ? input : {},
  });
  if (!res.ok) return fail(res);
  const obj = asObject(res.data) || {};
  return {
    success: true,
    ...obj,
  };
}

export async function getUserEpisodeAlbums(userId) {
  if (!userId) {
    return { success: false, error: 'invalid_user_id', albums: [], standaloneEpisodes: [] };
  }
  const res = await callRpc('get_user_episode_albums', { p_user_id: String(userId) });
  if (!res.ok) {
    return { ...fail(res), albums: [], standaloneEpisodes: [] };
  }
  const obj = asObject(res.data) || {};
  const rawAlbums = Array.isArray(obj.albums) ? obj.albums : [];
  const rawStandalone = Array.isArray(obj.standalone_episodes) ? obj.standalone_episodes : [];
  return {
    success: true,
    albums: rawAlbums.map((alb) => ({
      ...alb,
      items: Array.isArray(alb?.items) ? alb.items.map(normalizePost).filter(Boolean) : [],
    })),
    standaloneEpisodes: rawStandalone.map(normalizePost).filter(Boolean),
  };
}
