import i18n from '@/i18n';
import { getAllCountries } from './countries';
import { hashtagPattern } from './hashtags';
import { attachPublicIdentity, loadPublicIdentity } from './publicIdentity';
import { loadPostEngagement, mergePostEngagement } from './postEngagement';
import {
  extractRows,
  getPostById,
  hydrateMissingPostAudio,
  hydrateMissingPostBusinessPages,
  hydrateMissingPostGiftEligibility,
  normalizePost,
  resolvePostDisplayIdentity,
} from './postsService';
import { listBusinessPages } from './phase6Service';
import { hasRealAvatar } from './avatarPolicy';
import { supabase } from '@/lib/supabaseClient';
import {
  HOME_PAGE_SIZE,
  mapHomePost,
  eligibleHomePeople,
  hasDiscoveryPhoto,
  hashSessionSeed,
} from './homeExperience';

const checked = (response) => {
  if (response.error) throw response.error;
  return response.data || [];
};

function enrichAudioAttribution(post, raw) {
  if (!post) return null;
  const rawObj = raw && typeof raw === 'object' ? (raw.post ? { ...raw, ...raw.post } : raw) : {};
  const rawAudio = rawObj.audio || rawObj.audio_track || null;
  const nextAudio =
    post.audio && rawAudio && typeof rawAudio === 'object'
      ? {
          ...post.audio,
          original_source: rawAudio.original_source ?? post.audio.original_source ?? null,
          originalSource: rawAudio.original_source ?? post.audio.originalSource ?? null,
          uploaded_by: rawAudio.uploaded_by ?? post.audio.uploaded_by ?? null,
          publisher_name: rawAudio.publisher_name ?? post.audio.publisher_name ?? null,
          publisher_username: rawAudio.publisher_username ?? post.audio.publisher_username ?? null,
          publisher_avatar: rawAudio.publisher_avatar ?? post.audio.publisher_avatar ?? null,
          visibility: rawAudio.visibility ?? post.audio.visibility ?? null,
        }
      : post.audio;

  return {
    ...post,
    content_kind: rawObj.content_kind ?? post.content_kind ?? null,
    expires_at: rawObj.expires_at ?? post.expires_at ?? null,
    audio: nextAudio,
  };
}

function normalizeHomeRow(raw) {
  const normalized = normalizePost(raw);
  if (!normalized) return null;
  return enrichAudioAttribution(normalized, raw);
}

async function enrichPostsWithPublicIdentity(posts) {
  if (!Array.isArray(posts) || posts.length === 0) return [];
  const defaultMember = i18n.t('feed_moments.common.famo_member');
  try {
    const ids = posts.map((p) => p.user_id || p.author?.id).filter(Boolean);
    if (!ids.length) return posts;
    const byId = await loadPublicIdentity(supabase, ids);
    return posts.map((post) => {
      const uid = post.user_id || post.author?.id;
      const pub = uid ? byId.get(uid) : null;
      if (!pub) return post;
      const mergedProfile = {
        ...(post.profiles || {}),
        ...(post.identity || {}),
        ...pub,
      };
      return {
        ...post,
        user_name: pub.name || post.user_name || defaultMember,
        user_avatar: pub.avatar_url ?? post.user_avatar ?? null,
        user_profile_id: pub.profile_id ?? post.user_profile_id ?? null,
        profiles: mergedProfile,
        identity: mergedProfile,
        author: {
          ...(post.author || {}),
          id: uid,
          profileId: pub.profile_id ?? post.author?.profileId ?? null,
          name: pub.name || post.author?.name || defaultMember,
          avatarUrl: pub.avatar_url ?? post.author?.avatarUrl ?? null,
          isVip: Boolean(pub.is_vip ?? post.author?.isVip),
        },
      };
    });
  } catch {
    return posts;
  }
}

function isSignatureMismatch(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || error.details || error.hint || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    msg.includes('could not find the function') ||
    msg.includes('no function matches')
  );
}

async function invokeRankedFeedRpc({
  kind = 'foryou',
  limit = HOME_PAGE_SIZE,
  offset = 0,
  seed = null,
  contentKind = 'standard',
  country = null,
  language = null,
} = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || HOME_PAGE_SIZE, 1), 50);
  const safeOffset = Math.max(Number(offset) || 0, 0);

  // 1. Phase 4.5 canonical signature (`p_feed_kind, p_limit, p_offset, p_seed, p_content_kind`)
  let rpcRes = await supabase.rpc('get_ranked_feed_posts', {
    p_feed_kind: kind,
    p_limit: safeLimit,
    p_offset: safeOffset,
    p_seed: seed || null,
    p_content_kind: contentKind || 'standard',
  });
  let usedLegacy = false;

  // 2. Alternate `p_kind` signature if backend kept `p_kind` parameter name
  if (rpcRes.error && isSignatureMismatch(rpcRes.error)) {
    rpcRes = await supabase.rpc('get_ranked_feed_posts', {
      p_kind: kind,
      p_limit: safeLimit,
      p_offset: safeOffset,
      p_country: country || null,
      p_language: language || null,
      p_seed: seed || null,
      p_content_kind: contentKind || 'standard',
    });
  }

  // 3. Pre-migration 5-arg fallback (only valid for `standard` feed; `moment` falls back to direct query)
  if (rpcRes.error && isSignatureMismatch(rpcRes.error) && contentKind === 'standard') {
    usedLegacy = true;
    rpcRes = await supabase.rpc('get_ranked_feed_posts', {
      p_kind: kind,
      p_limit: safeLimit,
      p_offset: safeOffset,
      p_country: country || null,
      p_language: language || null,
    });
  }

  if (rpcRes.error) {
    return { success: false, error: rpcRes.error, posts: [], rawCount: 0, hasMore: false };
  }

  const rows = extractRows(rpcRes.data);
  let posts = rows.map(normalizeHomeRow).filter(Boolean);

  if (contentKind === 'standard') {
    posts = posts.filter((post) => !post.content_kind || post.content_kind === 'long_video');
  } else if (contentKind === 'moment') {
    posts = posts.filter((post) => post.content_kind === 'moment');
  }

  if (usedLegacy && seed && posts.length > 1) {
    posts = applyClientSeedJitter(posts, seed, kind);
  }

  return {
    success: true,
    posts,
    rawCount: rows.length,
    hasMore: rows.length >= safeLimit,
  };
}

function applyClientSeedJitter(posts, seed, kind = 'foryou') {
  if (!Array.isArray(posts) || posts.length <= 1 || !seed) return posts;
  const now = Date.now();
  const scored = posts.map((post, idx) => {
    const jitter = (hashSessionSeed(`${seed}:${post.id}`) % 10000) / 10000;
    const createdMs = Date.parse(post.created_at || '') || now;
    const ageHours = Math.max(0, (now - createdMs) / 3600000);
    const recencyDecay = Math.pow(0.5, ageHours / (kind === 'latest' ? 18 : 48));
    const engagement =
      Math.log1p(Number(post.like_count || 0)) +
      1.4 * Math.log1p(Number(post.comment_count || 0)) +
      1.8 * Math.log1p(Number(post.gift_count || 0)) +
      0.3 * Math.log1p(Number(post.view_count || 0));
    const baseScore =
      kind === 'latest'
        ? recencyDecay * 3.2 + jitter * 1.35
        : kind === 'trending'
          ? (1 + engagement) * recencyDecay + jitter * 1.45
          : (1 + engagement * 0.85) * recencyDecay + jitter * 1.65 - idx * 0.01;
    return { post, score: baseScore };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.map((item) => item.post);
}

export async function loadHomePosts({
  offset = 0,
  userId,
  before,
  postId,
  hashtag,
  limit = HOME_PAGE_SIZE,
  kind = 'latest',
  country = null,
  language = null,
  seed = null,
  contentKind = 'standard',
} = {}) {
  // 1. Single-post refresh for authenticated user via Phase 4 RPC
  if (postId != null && userId && hashtag == null) {
    const single = await getPostById(postId);
    if (single.success && single.post) {
      const enriched = await enrichPostsWithPublicIdentity([single.post]);
      return { posts: enriched, hasMore: false, activeKind: kind };
    }
  }

  // 2. Ranked feed RPC (`get_ranked_feed_posts`) with sessionSeed & contentKind
  if (hashtag == null && postId == null) {
    const requestedKind = ['foryou', 'following', 'latest', 'trending', 'video'].includes(kind)
      ? kind
      : userId
        ? 'foryou'
        : 'latest';

    // Try ranked RPC when signed in (or if backend allows anon ranked reads)
    if (userId || requestedKind !== 'following') {
      let feedRes = await invokeRankedFeedRpc({
        kind: requestedKind,
        limit,
        offset,
        seed,
        contentKind,
        country,
        language,
      });
      let resolvedKind = requestedKind;

      // Brand-new users with empty `foryou` gracefully fall back to `latest`
      if (
        feedRes.success &&
        requestedKind === 'foryou' &&
        offset === 0 &&
        feedRes.posts.length === 0
      ) {
        const fallbackRes = await invokeRankedFeedRpc({
          kind: 'latest',
          limit,
          offset: 0,
          seed,
          contentKind,
          country,
          language,
        });
        if (fallbackRes.success && fallbackRes.posts.length > 0) {
          feedRes = fallbackRes;
          resolvedKind = 'latest';
        }
      }

      if (feedRes.success) {
        const enriched = await enrichPostsWithPublicIdentity(feedRes.posts);
        await Promise.all([
          hydrateMissingPostAudio(enriched),
          hydrateMissingPostBusinessPages(enriched),
        ]);
        return {
          posts: enriched,
          hasMore: feedRes.hasMore,
          activeKind: resolvedKind,
        };
      }

      if (userId && requestedKind === 'following') {
        return { posts: [], hasMore: false, activeKind: 'following' };
      }
    }
  }

  // 3. Direct public query path (guests, hashtag filtering, or single-post fallback)
  const fetchWindow = seed && offset === 0 && postId == null && !hashtag ? Math.max(limit * 2, 24) : limit;
  let query = supabase
    .from('posts')
    .select(
      `
      id,user_id,business_page_id,type,content_kind,activity_type,expires_at,caption,media_url,thumbnail_url,duration_seconds,visibility,
      is_active,is_public,is_pinned,created_at,view_count,
      filter_preset,text_overlays,trim_start_sec,trim_end_sec,
      audio_track_id,audio_volume,original_audio,repost_of,hashtags,language,country_code,
      post_gifts(count)
    `
    )
    .eq('is_public', true)
    .eq('is_active', true)
    .eq('visibility', 'public');

  if (contentKind === 'standard' && postId == null) {
    query = query.or('content_kind.is.null,content_kind.eq.long_video');
  } else if (contentKind === 'moment') {
    query = query.eq('content_kind', 'moment').eq('type', 'video').not('media_url', 'is', null);
  }

  if (kind === 'video') query = query.eq('type', 'video');
  if (hashtag != null) query = query.filter('caption', 'imatch', hashtagPattern(hashtag));
  if (before && kind === 'latest' && !seed) query = query.lte('created_at', before);
  if (postId != null) query = query.eq('id', postId);

  let orderedQuery = query;
  if (kind === 'trending') {
    orderedQuery = orderedQuery
      .order('view_count', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
  } else {
    orderedQuery = orderedQuery
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });
  }

  const rawFetched = checked(
    await orderedQuery.range(offset, offset + fetchWindow - 1)
  );
  const rows = await attachPublicIdentity(supabase, rawFetched);

  if (rows.length) {
    try {
      const counts = checked(
        await supabase.rpc('get_post_save_counts', {
          p_post_ids: rows.map((row) => row.id),
        })
      );
      const byId = new Map(counts.map((row) => [String(row.post_id), row.save_count]));
      rows.forEach((row) => {
        row.post_saves = [{ count: byId.get(String(row.id)) || 0 }];
      });
    } catch {
      /* optional save count enrichment */
    }
  }

  let liked = [];
  let saved = [];
  if (userId && rows.length) {
    const ids = rows.map((row) => row.id);
    [liked, saved] = (
      await Promise.all([
        supabase.from('post_likes').select('post_id').eq('user_id', userId).in('post_id', ids),
        supabase.from('post_saves').select('post_id').eq('user_id', userId).in('post_id', ids),
      ])
    ).map(checked);
  }

  const likedSet = new Set(liked.map((item) => String(item.post_id)));
  const savedSet = new Set(saved.map((item) => String(item.post_id)));
  const engagement = await loadPostEngagement(
    supabase,
    rows.map((row) => row.id),
    userId
  );

  const mergedHomePosts = mergePostEngagement(
    rows.map((row) => ({
      ...row,
      ...mapHomePost(row, likedSet, savedSet),
    })),
    engagement
  );

  let normalized = mergedHomePosts.map((item) => ({
    ...item,
    ...normalizePost(item),
    content_kind: item.content_kind ?? null,
    expires_at: item.expires_at ?? null,
    identity: item.identity || item.profiles || null,
    profiles: item.profiles || item.identity || null,
  }));

  if (seed && postId == null && normalized.length > 1) {
    normalized = applyClientSeedJitter(normalized, seed, kind).slice(0, limit);
  }

  await Promise.all([
    hydrateMissingPostAudio(normalized),
    hydrateMissingPostBusinessPages(normalized),
    hydrateMissingPostGiftEligibility(normalized),
  ]);

  return {
    posts: normalized,
    hasMore: rawFetched.length >= fetchWindow,
    activeKind: kind,
  };
}

export async function loadHomeMoments({
  userId = null,
  kind = 'foryou',
  limit = 20,
  offset = 0,
  seed = null,
  language = null,
} = {}) {
  const safeKind = ['foryou', 'following', 'latest', 'trending'].includes(kind)
    ? kind
    : 'foryou';

  const primary = await loadHomePosts({
    userId,
    offset,
    limit,
    kind: safeKind,
    language,
    seed,
    contentKind: 'moment',
  });

  if (primary.posts.length > 0 || offset > 0 || safeKind !== 'following') {
    return primary;
  }

  // When `following` has 0 Moments on initial load, surface community Moments in the shelf
  return loadHomePosts({
    userId,
    offset: 0,
    limit,
    kind: 'foryou',
    language,
    seed,
    contentKind: 'moment',
  });
}

export async function recordFeedImpressions(postIds = []) {
  if (!Array.isArray(postIds) || postIds.length === 0) return 0;
  const cleanIds = [
    ...new Set(
      postIds
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    ),
  ];
  if (cleanIds.length === 0) return 0;
  try {
    const { data, error } = await supabase.rpc('record_feed_impressions', {
      p_post_ids: cleanIds,
    });
    if (error) return 0;
    return Number(data) || cleanIds.length;
  } catch {
    return 0;
  }
}

function mapStoryRow(raw, defaultMember) {
  if (!raw || typeof raw !== 'object') return null;
  const base = raw.post && typeof raw.post === 'object' ? { ...raw, ...raw.post } : raw;
  const id = base.id ?? base.post_id;
  const mediaUrl = base.media_url ?? base.mediaUrl ?? base.url ?? null;
  if (!id || !mediaUrl) return null;

  const authorObj = base.author || base.profiles || base.identity || {};
  const userId = base.user_id ?? authorObj.id ?? null;
  const profileId =
    base.user_profile_id ??
    base.profile_id ??
    authorObj.profile_id ??
    authorObj.profileId ??
    null;
  const name =
    base.user_name ??
    base.name ??
    authorObj.name ??
    authorObj.display_name ??
    defaultMember;
  const avatar =
    base.user_avatar ??
    base.avatar_url ??
    base.avatar ??
    authorObj.avatar_url ??
    authorObj.avatarUrl ??
    null;
  const rawType = String(base.type || 'video').toLowerCase();
  const type = rawType === 'photo' || rawType === 'image' ? 'photo' : 'video';
  const createdMs = Date.parse(base.created_at || base.createdAt || '') || Date.now();
  const expiresAt =
    base.expires_at ||
    base.expiresAt ||
    new Date(createdMs + 24 * 3600 * 1000).toISOString();

  if (Date.parse(expiresAt) <= Date.now()) return null;

  const display = resolvePostDisplayIdentity(
    {
      ...base,
      user_id: userId,
      user_name: name,
      user_avatar: avatar,
      user_profile_id: profileId,
    },
    defaultMember
  );
  const resolvedName = display.isBusiness ? display.name : name;
  const resolvedAvatar = display.isBusiness ? display.avatarUrl || avatar : avatar;

  return {
    id,
    postId: id,
    url: mediaUrl,
    media_url: mediaUrl,
    type,
    name: resolvedName,
    avatar: resolvedAvatar,
    thumbnail: base.thumbnail_url ?? base.thumbnailUrl ?? resolvedAvatar ?? null,
    poster: base.thumbnail_url ?? base.thumbnailUrl ?? undefined,
    title: base.caption || resolvedName,
    caption: base.caption || '',
    createdAt: base.created_at || base.createdAt || new Date(createdMs).toISOString(),
    expiresAt,
    filter_preset: base.filter_preset ?? base.filterPreset ?? null,
    text_overlays: base.text_overlays ?? base.textOverlays ?? [],
    view_count: Number(base.view_count ?? 0),
    user_id: userId,
    profile_id: profileId,
    business_page_id: base.business_page_id ?? base.businessPageId ?? base.business_page?.id ?? null,
    business_page: display.businessPage || null,
    creator: {
      id: userId,
      name: resolvedName,
      avatar_url: resolvedAvatar,
      profile_id: profileId,
      business_page: display.businessPage || null,
    },
  };
}

export async function loadActiveHomeStories(limit = 30) {
  const defaultMember = i18n.t('feed_moments.common.famo_member');
  try {
    const { data, error } = await supabase.rpc('get_active_home_stories', {
      p_limit: limit,
    });
    if (!error && data != null) {
      const rows = extractRows(data);
      const stories = rows
        .map((row) => mapStoryRow(row, defaultMember))
        .filter(Boolean);
      const missingIdentity = stories.some(
        (s) => s.user_id && !s.business_page && (!s.avatar || s.name === defaultMember)
      );
      if (missingIdentity) {
        const byId = await loadPublicIdentity(
          supabase,
          stories.map((s) => s.user_id).filter(Boolean)
        );
        return stories.map((story) => {
          if (story.business_page) return story;
          const pub = story.user_id ? byId.get(story.user_id) : null;
          if (!pub) return story;
          const resolvedName = pub.name || story.name;
          const resolvedAvatar = pub.avatar_url || story.avatar;
          const resolvedProfileId = pub.profile_id ?? story.profile_id;
          return {
            ...story,
            name: resolvedName,
            avatar: resolvedAvatar,
            thumbnail: story.poster || resolvedAvatar,
            profile_id: resolvedProfileId,
            creator: {
              ...story.creator,
              name: resolvedName,
              avatar_url: resolvedAvatar,
              profile_id: resolvedProfileId,
            },
          };
        });
      }
      return stories;
    }
  } catch {
    /* Fall through to direct query fallback */
  }

  try {
    const sinceIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data: rows, error } = await supabase
      .from('posts')
      .select(
        'id,user_id,business_page_id,type,content_kind,caption,media_url,thumbnail_url,created_at,expires_at,filter_preset,text_overlays,view_count'
      )
      .eq('content_kind', 'story')
      .eq('is_active', true)
      .eq('is_public', true)
      .eq('visibility', 'public')
      .gt('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(rows)) return [];
    const withIdentity = await attachPublicIdentity(supabase, rows);
    await hydrateMissingPostBusinessPages(withIdentity);
    return withIdentity
      .map((row) => mapStoryRow(row, defaultMember))
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function findHomePeople(query = null, country = null) {
  const text = String(query || '').trim();
  let countryValue = country?.trim() || null;
  if (countryValue) {
    const countries = await getAllCountries();
    const match = countries.find(
      (c) =>
        c.name.toLowerCase() === countryValue.toLowerCase() ||
        c.code.toLowerCase() === countryValue.toLowerCase()
    );
    if (match) countryValue = match.code;
  }
  const rows = checked(
    await supabase.rpc('search_profiles_rpc', {
      p_limit: 18,
      p_offset: 0,
      p_query: text || null,
      p_min_age: null,
      p_max_age: null,
      p_gender: null,
      p_living_in: countryValue,
      p_interests: null,
    })
  );
  return (Array.isArray(rows) ? rows : []).filter((person) => hasRealAvatar(person));
}

// Public post search uses the same visibility filters and public identity boundary as Home.
export async function findHomeContent(value = '') {
  const text = String(value).trim().slice(0, 150);
  if (!text) return [];
  let request = supabase
    .from('posts')
    .select('id,user_id,business_page_id,caption,type,created_at')
    .eq('is_public', true)
    .eq('is_active', true)
    .eq('visibility', 'public');
  if (text.startsWith('#')) {
    let pattern;
    try {
      pattern = hashtagPattern(text);
    } catch {
      return [];
    }
    request = request.filter('caption', 'imatch', pattern);
  } else {
    request = request.ilike('caption', '%' + text.replace(/[\\%_]/g, (c) => '\\' + c) + '%');
  }
  const rows = checked(
    await request
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(18)
  );
  const enriched = (await attachPublicIdentity(supabase, rows)).filter((row) => row.profiles);
  return hydrateMissingPostBusinessPages(enriched);
}

export async function suggestHomeCountries(value = '') {
  const text = String(value).trim().toLowerCase();
  if (!text) return [];
  return (await getAllCountries()).filter(
    (c) => c.name.toLowerCase().startsWith(text) || c.code.toLowerCase().startsWith(text)
  );
}

export async function findHomeRooms(query = '') {
  let request = supabase
    .from('live_rooms')
    .select('id,title,topic,avatar_url,is_locked,is_active,public_room_id,owner_user_id')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(18);
  const text = query.trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
  if (/^\d{1,18}$/.test(text)) request = request.eq('public_room_id', text);
  else if (text) request = request.ilike('title', '%' + text.replace(/[\\%_]/g, (c) => '\\' + c) + '%');
  return checked(await request);
}

export async function loadRecommendedFamoPeople(limit = 18) {
  try {
    const { data, error } = await supabase.rpc('get_recommended_famo_people', {
      p_limit: limit,
    });
    if (!error && Array.isArray(data) && data.length > 0) {
      return data.filter((person) => hasRealAvatar(person));
    }
  } catch {
    /* Fall back to public people search */
  }
  return findHomePeople();
}

export async function loadHomeCrushShowcase(limit = 12) {
  try {
    const { data, error } = await supabase.rpc('dating_home_showcase', {
      p_limit: limit,
    });
    if (!error && Array.isArray(data)) {
      return data;
    }
  } catch {
    /* Optional showcase shelf */
  }
  return [];
}

const VALID_GAMES = new Set(['spin', 'race', 'ludo', 'trivia', 'slots', 'crack']);

export async function loadHomeGamesShowcase() {
  const [spinLobbyRes, raceLobbyRes, ludoLobbyRes, triviaHostsRes, championsRes, boardRes] =
    await Promise.allSettled([
      supabase.rpc('list_arcade_spin_lobby', {
        p_focus_session_id: null,
        p_invite_code: null,
      }),
      supabase.rpc('list_arcade_race_lobby', {
        p_focus_session_id: null,
        p_invite_code: null,
      }),
      supabase.rpc('list_arcade_ludo_lobby', {
        p_focus_session_id: null,
        p_invite_code: null,
      }),
      supabase.rpc('list_live_trivia_hosts'),
      supabase.rpc('get_games_top_champions', {
        p_period: '7d',
      }),
      supabase.rpc('get_games_arcade_leaderboard', {
        p_period: '7d',
        p_limit: 1,
      }),
    ]);

  const spinLobbyData =
    spinLobbyRes.status === 'fulfilled' && !spinLobbyRes.value?.error
      ? spinLobbyRes.value.data || {}
      : {};
  const raceLobbyData =
    raceLobbyRes.status === 'fulfilled' && !raceLobbyRes.value?.error
      ? raceLobbyRes.value.data || {}
      : {};
  const ludoLobbyData =
    ludoLobbyRes.status === 'fulfilled' && !ludoLobbyRes.value?.error
      ? ludoLobbyRes.value.data || {}
      : {};
  const triviaHostsData =
    triviaHostsRes.status === 'fulfilled' && !triviaHostsRes.value?.error
      ? triviaHostsRes.value.data || {}
      : {};
  const champions =
    championsRes.status === 'fulfilled' &&
    !championsRes.value?.error &&
    Array.isArray(championsRes.value?.data)
      ? championsRes.value.data
      : [];
  const leaders =
    boardRes.status === 'fulfilled' && !boardRes.value?.error && Array.isArray(boardRes.value.data)
      ? boardRes.value.data
      : [];

  const waitingSpin = Array.isArray(spinLobbyData.public_sessions)
    ? spinLobbyData.public_sessions.filter(
        (s) => s && (s.status === 'waiting' || s.status === 'spinning')
      )
    : [];
  const waitingRace = Array.isArray(raceLobbyData.public_sessions)
    ? raceLobbyData.public_sessions.filter(
        (s) => s && (s.status === 'waiting' || s.status === 'playing')
      )
    : [];
  const waitingLudo = Array.isArray(ludoLobbyData.public_sessions)
    ? ludoLobbyData.public_sessions.filter(
        (s) => s && (s.status === 'waiting' || s.status === 'playing')
      )
    : [];
  const liveTriviaSessions = Array.isArray(triviaHostsData.sessions)
    ? triviaHostsData.sessions.filter(
        (s) => s && (s.status === 'waiting' || s.status === 'active')
      )
    : [];

  const openSpinRounds = waitingSpin
    .slice(0, 4)
    .map((s) => ({ kind: 'round', game: 'spin', ...s }));
  const openRaceRounds = waitingRace
    .slice(0, 4)
    .map((s) => ({ kind: 'round', game: 'race', ...s }));
  const openLudoRounds = waitingLudo
    .slice(0, 4)
    .map((s) => ({ kind: 'round', game: 'ludo', ...s }));
  const openTriviaHosts = liveTriviaSessions
    .slice(0, 4)
    .map((s) => ({ kind: 'trivia_host', game: 'trivia', ...s }));

  const gameEntries = [
    { kind: 'game_entry', game: 'spin', open_count: waitingSpin.length },
    { kind: 'game_entry', game: 'race', open_count: waitingRace.length },
    { kind: 'game_entry', game: 'ludo', open_count: waitingLudo.length },
    { kind: 'game_entry', game: 'trivia', open_count: liveTriviaSessions.length },
    { kind: 'game_entry', game: 'slots', open_count: 0 },
    { kind: 'game_entry', game: 'crack', open_count: 0 },
  ];

  const leaderCards =
    champions.length > 0
      ? champions
          .filter((row) => row && Number(row?.rank || 1) === 1 && VALID_GAMES.has(row?.game_key))
          .map((row) => ({
            ...row,
            kind: 'leader',
            rank: 1,
            game: row.game_key,
          }))
      : leaders
          .filter((row) => row && Number(row?.rank || 1) === 1)
          .slice(0, 1)
          .map((row) => {
            const rawGame = row?.game_key || row?.game;
            return {
              ...row,
              kind: 'leader',
              rank: 1,
              game: VALID_GAMES.has(rawGame) ? rawGame : 'spin',
            };
          });

  return [
    ...gameEntries,
    ...openTriviaHosts,
    ...openLudoRounds,
    ...openRaceRounds,
    ...openSpinRounds,
    { kind: 'quick_join', min_cost: 100, max_cost: 500 },
    { kind: 'friends' },
    ...leaderCards,
  ];
}

export async function loadHomeInvitations(userId) {
  const results = await Promise.allSettled([
    loadRecommendedFamoPeople(18),
    loadDiscoveryRooms(userId),
    userId
      ? supabase
          .from('v_user_profile_with_wallet')
          .select('profile_id')
          .eq('id', userId)
          .limit(1)
          .then(checked)
      : Promise.resolve([]),
    loadActiveHomeStories(30),
    loadHomeCrushShowcase(12),
    loadHomeGamesShowcase(),
    listBusinessPages({ limit: 12 }),
  ]);
  const ownProfileId =
    results[2].status === 'fulfilled' ? results[2].value[0]?.profile_id : null;
  const people = results[0].status === 'fulfilled' ? results[0].value : [];
  const stories = results[3].status === 'fulfilled' ? results[3].value : [];
  const crush = results[4].status === 'fulfilled' ? results[4].value : [];
  const games = results[5].status === 'fulfilled' ? results[5].value : [];
  const businessPages = results[6].status === 'fulfilled' ? results[6].value : [];
  return {
    people: userId && !ownProfileId ? [] : eligibleHomePeople(people, ownProfileId),
    rooms: results[1].status === 'fulfilled' ? results[1].value : [],
    crush,
    games,
    businessPages: Array.isArray(businessPages) ? businessPages : [],
    stories,
    moments: [],
    context: { mode: 'latest-public' },
  };
}

export async function loadDiscoveryRooms(userId) {
  const rows = (await findHomeRooms()).filter(
    (room) => hasDiscoveryPhoto(room.avatar_url) && room.owner_user_id
  );
  if (!rows.length) return [];
  const owners = checked(
    await supabase
      .from('v_user_profile_public')
      .select('id,avatar_url')
      .in('id', [...new Set(rows.map((room) => room.owner_user_id))])
  );
  const eligibleOwners = new Set(
    owners.filter((owner) => hasDiscoveryPhoto(owner.avatar_url)).map((owner) => owner.id)
  );
  const rooms = rows.filter((room) => eligibleOwners.has(room.owner_user_id)).slice(0, 8);
  if (!rooms.length) return [];
  const counts = await Promise.allSettled(
    rooms.map((room) =>
      userId && (room.owner_user_id === userId || room.is_locked === false)
        ? supabase
            .from('live_room_participants')
            .select('room_id', { count: 'exact', head: true })
            .eq('room_id', room.id)
            .is('left_at', null)
        : Promise.resolve({ count: null })
    )
  );
  return rooms.map((room, index) => ({
    ...room,
    participant_count:
      counts[index].status === 'fulfilled' && !counts[index].value.error
        ? counts[index].value.count
        : null,
  }));
}
