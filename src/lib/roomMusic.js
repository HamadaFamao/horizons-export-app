import i18n from '@/i18n';
import { supabase } from '@/lib/supabaseClient';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sanitizeUuid(val) {
  const str = String(val || '').trim();
  return UUID_REGEX.test(str) ? str : null;
}

function tr(key, defaultValue, options = {}) {
  try {
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(key, { defaultValue, ...options });
    }
  } catch {
    // Fallback to defaultValue if i18n is not yet initialized
  }
  return defaultValue;
}

export const LICENSE_TYPE_LABELS = {
  platform_original: { en: 'Famo Original', ar: 'إنتاج المنصة الأصلي' },
  royalty_free: { en: 'Royalty-Free Licensed', ar: 'مرخص بدون حقوق ملكية' },
  cc0: { en: 'Public Domain (CC0)', ar: 'ملكية عامة (CC0)' },
  cc_by: { en: 'Creative Commons (CC-BY)', ar: 'مشاع إبداعي (CC-BY)' },
  commercial_licensed: { en: 'Commercial License', ar: 'ترخيص تجاري معتمد' },
  user_uploaded: { en: 'Community Upload', ar: 'رفع المجتمع' },
  community: { en: 'Community Audio', ar: 'صوت المجتمع' },
};

export function getLocalizedLicenseLabel(licenseType) {
  const clean = String(licenseType || 'royalty_free').trim().toLowerCase();
  const defaults = {
    platform_original: 'Famo Original',
    royalty_free: 'Royalty-Free Licensed',
    cc0: 'Public Domain (CC0)',
    cc_by: 'Creative Commons (CC-BY)',
    commercial_licensed: 'Commercial License',
    user_uploaded: 'Community Upload',
    community: 'Community Audio',
  };
  const fallback = defaults[clean] || defaults.royalty_free;
  return tr(`music_lib.license.${clean}`, fallback);
}

export const AUDIO_CATEGORIES = [
  { id: 'all', label: 'All', labelAr: 'الكل', en: 'All', ar: 'الكل' },
  { id: 'community', label: 'Community', labelAr: 'إبداعات المجتمع', en: 'Community', ar: 'إبداعات المجتمع' },
  { id: 'arabic', label: 'Oriental & Oud', labelAr: 'شرقي وعود', en: 'Oriental & Oud', ar: 'شرقي وعود' },
  { id: 'chill', label: 'Chill & Lofi', labelAr: 'هادئ ولو-فاي', en: 'Chill & Lofi', ar: 'هادئ ولو-فاي' },
  { id: 'upbeat', label: 'Upbeat Party', labelAr: 'حماسي وسهرة', en: 'Upbeat Party', ar: 'حماسي وسهرة' },
  { id: 'gaming', label: 'Gaming', labelAr: 'ألعاب وتحدي', en: 'Gaming', ar: 'ألعاب وتحدي' },
  { id: 'ambient', label: 'Ambient', labelAr: 'محيطي', en: 'Ambient', ar: 'محيطي' },
  { id: 'sfx', label: 'Sound Effects', labelAr: 'مؤثرات صوتية', en: 'Sound Effects', ar: 'مؤثرات صوتية' },
];

export function getLocalizedCategoryLabel(categoryId) {
  const clean = String(categoryId || 'all').trim().toLowerCase();
  const found = AUDIO_CATEGORIES.find((c) => c.id === clean);
  const fallback = found ? found.label : clean;
  return tr(`music_lib.categories.${clean}`, fallback);
}

export function getLocalizedTrackTitle(track, langOverride) {
  if (!track) return tr('music_lib.common.untitled_track', 'Untitled Track');
  const lang = String(langOverride || i18n?.resolvedLanguage || i18n?.language || 'en').toLowerCase();
  if (lang.startsWith('ar') && track.title_ar) {
    return track.title_ar;
  }
  return track.title || track.title_ar || tr('music_lib.common.untitled_track', 'Untitled Track');
}

export const BUILTIN_LICENSED_TRACKS = [
  {
    id: 'builtin-chill-oasis',
    title: 'Chill Oasis',
    title_ar: 'واحة الهدوء',
    artist_name: 'Famo Studio',
    original_source: 'Famo Studio',
    category: 'chill',
    track_kind: 'music',
    audio_url: 'synth://chill-oasis',
    file_url: 'synth://chill-oasis',
    cover_url: null,
    duration_sec: 120,
    visibility: 'global',
    license_type: 'platform_original',
    copyright_holder: 'Famo Media',
    attribution_text: 'Original procedural Lofi composition © Famo Studio — 100% Copyright-Safe',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-oriental-nights',
    title: 'Oriental Oud Nights',
    title_ar: 'ليالي العود الشرقية',
    artist_name: 'Famo Oriental Ensemble',
    original_source: 'Famo Oriental Ensemble',
    category: 'arabic',
    track_kind: 'music',
    audio_url: 'synth://oriental-nights',
    file_url: 'synth://oriental-nights',
    cover_url: null,
    duration_sec: 120,
    visibility: 'global',
    license_type: 'platform_original',
    copyright_holder: 'Famo Media',
    attribution_text: 'Original Hijaz Maqam synthesis © Famo Media — 100% Copyright-Safe',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-upbeat-party',
    title: 'Upbeat Lounge Groove',
    title_ar: 'إيقاع السهرة المبهج',
    artist_name: 'Famo Studio',
    original_source: 'Famo Studio',
    category: 'upbeat',
    track_kind: 'music',
    audio_url: 'synth://upbeat-party',
    file_url: 'synth://upbeat-party',
    cover_url: null,
    duration_sec: 90,
    visibility: 'global',
    license_type: 'platform_original',
    copyright_holder: 'Famo Media',
    attribution_text: 'Original Upbeat Lounge groove © Famo Studio — 100% Copyright-Safe',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-gaming-pulse',
    title: 'Arena Gaming Pulse',
    title_ar: 'نبض الحماس والألعاب',
    artist_name: 'Famo Arcade Lab',
    original_source: 'Famo Arcade Lab',
    category: 'gaming',
    track_kind: 'music',
    audio_url: 'synth://gaming-pulse',
    file_url: 'synth://gaming-pulse',
    cover_url: null,
    duration_sec: 90,
    visibility: 'global',
    license_type: 'platform_original',
    copyright_holder: 'Famo Media',
    attribution_text: 'Original Arena Synthwave loop © Famo Media — 100% Copyright-Safe',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-ambient-aurora',
    title: 'Midnight Aurora',
    title_ar: 'شفق منتصف الليل',
    artist_name: 'Famo Ambient Collective',
    original_source: 'Famo Ambient Collective',
    category: 'ambient',
    track_kind: 'music',
    audio_url: 'synth://ambient-aurora',
    file_url: 'synth://ambient-aurora',
    cover_url: null,
    duration_sec: 150,
    visibility: 'global',
    license_type: 'royalty_free',
    copyright_holder: 'Famo Media',
    attribution_text: 'Royalty-free ambient soundscape cleared for rooms, live broadcasts, and posts.',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-desert-breeze',
    title: 'Desert Breeze Maqam',
    title_ar: 'نسيم الصحراء الشرقي',
    artist_name: 'Famo Oriental Ensemble',
    original_source: 'Famo Oriental Ensemble',
    category: 'arabic',
    track_kind: 'music',
    audio_url: 'synth://desert-breeze',
    file_url: 'synth://desert-breeze',
    cover_url: null,
    duration_sec: 110,
    visibility: 'global',
    license_type: 'royalty_free',
    copyright_holder: 'Famo Media',
    attribution_text: 'Royalty-free warm Oriental lounge backing track © Famo Media.',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-lofi-starlight',
    title: 'Starlight Lo-Fi Beats',
    title_ar: 'إيقاع النجوم الهادئ',
    artist_name: 'Famo Studio',
    original_source: 'Famo Studio',
    category: 'chill',
    track_kind: 'music',
    audio_url: 'synth://lofi-starlight',
    file_url: 'synth://lofi-starlight',
    cover_url: null,
    duration_sec: 120,
    visibility: 'global',
    license_type: 'cc0',
    copyright_holder: 'Famo Media (CC0 Dedication)',
    attribution_text: 'CC0 public-domain dedication synthesized lo-fi loop by Famo Studio.',
    license_reference_url: 'https://creativecommons.org/publicdomain/zero/1.0/',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-sfx-0403',
    title: 'Celebration Chime',
    title_ar: 'نغمة الاحتفال',
    artist_name: 'Famo Sound Lab',
    original_source: 'Famo Sound Lab',
    category: 'sfx',
    track_kind: 'sfx',
    audio_url: '/sounds/0403.mp3',
    file_url: '/sounds/0403.mp3',
    cover_url: null,
    duration_sec: 4,
    visibility: 'global',
    license_type: 'platform_original',
    copyright_holder: 'Famo Media',
    attribution_text: 'Built-in Famo Sound Lab room & broadcast sound effect © Famo Media',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-sfx-0404',
    title: 'Victory Spotlight',
    title_ar: 'تأثير الفوز والتألق',
    artist_name: 'Famo Sound Lab',
    original_source: 'Famo Sound Lab',
    category: 'sfx',
    track_kind: 'sfx',
    audio_url: '/sounds/0404.mp3',
    file_url: '/sounds/0404.mp3',
    cover_url: null,
    duration_sec: 4,
    visibility: 'global',
    license_type: 'platform_original',
    copyright_holder: 'Famo Media',
    attribution_text: 'Built-in Famo Sound Lab PK & game victory sound effect © Famo Media',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
  {
    id: 'builtin-sfx-0405',
    title: 'Stage Applause & Cheer',
    title_ar: 'تصفيق وتحية الجمهور',
    artist_name: 'Famo Sound Lab',
    original_source: 'Famo Sound Lab',
    category: 'sfx',
    track_kind: 'sfx',
    audio_url: '/sounds/0405.mp3',
    file_url: '/sounds/0405.mp3',
    cover_url: null,
    duration_sec: 4,
    visibility: 'global',
    license_type: 'platform_original',
    copyright_holder: 'Famo Media',
    attribution_text: 'Built-in Famo Sound Lab live stage applause sound effect © Famo Media',
    license_reference_url: '/terms',
    allowed_in_rooms: true,
    allowed_in_posts: true,
    allowed_for_commercial: true,
  },
];

// Approved track registries hydrated from BUILTIN_LICENSED_TRACKS + `get_audio_library` / `list_platform_audio_tracks`
const licensedUrlMap = new Map();
const licensedIdMap = new Map();
let licensedLibraryHydrated = false;

export function isLicensedLibraryHydrated() {
  return licensedLibraryHydrated;
}

export function normalizeAudioTrackRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const audioUrl = String(raw.audio_url || raw.file_url || raw.url || '').trim();
  if (!audioUrl) return null;

  const id = String(raw.id || raw.track_id || `track-${audioUrl}`).trim();
  const uploadedBy = sanitizeUuid(raw.uploaded_by || raw.uploadedBy);
  const publisherName =
    String(raw.publisher_name || raw.publisherName || '').trim() || null;
  const publisherUsername =
    String(raw.publisher_username || raw.publisherUsername || '').trim() || null;
  const publisherAvatar =
    String(raw.publisher_avatar || raw.publisherAvatar || '').trim() || null;

  const defaultStudio = tr('music_lib.common.famo_studio', 'Famo Studio');
  const artistName =
    String(raw.artist_name || raw.artistName || raw.artist || '').trim() ||
    publisherName ||
    defaultStudio;
  const originalSource =
    String(raw.original_source || raw.originalSource || '').trim() ||
    artistName;
  const copyrightHolder =
    String(raw.copyright_holder || '').trim() ||
    publisherName ||
    tr('music_lib.common.famo_media', 'Famo Media');
  const title =
    String(raw.title || '').trim() ||
    tr('music_lib.common.licensed_track', 'Licensed Track');
  const visibility =
    raw.visibility === 'personal' ? 'personal' : 'global';
  const licenseType =
    raw.license_type ||
    (uploadedBy ? 'user_uploaded' : 'royalty_free');

  return {
    id,
    title,
    title_ar: String(raw.title_ar || raw.titleAr || '').trim() || title,
    artist_name: artistName,
    artist: artistName,
    original_source: originalSource,
    source_url: raw.source_url || raw.sourceUrl || null,
    category: raw.category || (uploadedBy ? 'community' : 'ambient'),
    track_kind: raw.track_kind || (raw.category === 'sfx' ? 'sfx' : 'music'),
    audio_url: audioUrl,
    file_url: audioUrl,
    url: audioUrl,
    cover_url: raw.cover_url || null,
    duration_sec: Math.max(1, Math.round(Number(raw.duration_sec ?? raw.duration_seconds) || 30)),
    visibility,
    license_type: licenseType,
    copyright_holder: copyrightHolder,
    attribution_text:
      raw.attribution_text ||
      (publisherName
        ? `${title} — ${originalSource}`
        : `${title} — ${copyrightHolder}`),
    license_reference_url: raw.license_reference_url || null,
    allowed_in_rooms: raw.allowed_in_rooms !== false,
    allowed_in_posts: raw.allowed_in_posts !== false,
    allowed_for_commercial: raw.allowed_for_commercial !== false,
    play_count: Math.max(0, Number(raw.play_count || 0)),
    save_count: Math.max(0, Number(raw.save_count || 0)),
    uploaded_by: uploadedBy,
    publisher_name: publisherName,
    publisher_username: publisherUsername,
    publisher_avatar: publisherAvatar,
    is_saved_by_me: Boolean(raw.is_saved_by_me ?? raw.isSavedByMe ?? false),
    is_owned_by_me: Boolean(raw.is_owned_by_me ?? raw.isOwnedByMe ?? false),
    created_at: raw.created_at || null,
    isBuiltIn: !UUID_REGEX.test(id),
  };
}

export function registerLicensedTrack(rawOrTrack) {
  const normalized = normalizeAudioTrackRecord(rawOrTrack);
  if (!normalized) return null;
  const existingByUrl = licensedUrlMap.get(normalized.audio_url);
  const merged = existingByUrl
    ? {
        ...existingByUrl,
        ...normalized,
        publisher_name: normalized.publisher_name || existingByUrl.publisher_name,
        publisher_username: normalized.publisher_username || existingByUrl.publisher_username,
        publisher_avatar: normalized.publisher_avatar || existingByUrl.publisher_avatar,
        original_source: normalized.original_source || existingByUrl.original_source,
      }
    : normalized;
  licensedUrlMap.set(merged.audio_url, merged);
  if (UUID_REGEX.test(merged.id)) {
    licensedIdMap.set(merged.id, merged);
  }
  return merged;
}

export function registerLicensedTracks(list) {
  if (!Array.isArray(list)) return [];
  return list.map(registerLicensedTrack).filter(Boolean);
}

export function unregisterLicensedTrack(trackIdOrUrl) {
  const key = String(trackIdOrUrl || '').trim();
  if (!key) return;
  if (licensedIdMap.has(key)) {
    const found = licensedIdMap.get(key);
    licensedIdMap.delete(key);
    if (found?.audio_url) {
      licensedUrlMap.delete(found.audio_url);
    }
    return;
  }
  if (licensedUrlMap.has(key)) {
    const found = licensedUrlMap.get(key);
    licensedUrlMap.delete(key);
    if (found?.id) {
      licensedIdMap.delete(found.id);
    }
  }
}

export function getTrackMetaById(trackId) {
  const clean = sanitizeUuid(trackId);
  if (!clean) return null;
  return licensedIdMap.get(clean) || null;
}

BUILTIN_LICENSED_TRACKS.forEach((item) => {
  registerLicensedTrack(item);
});

function isFamoRoomSongsStorageUrl(cleanUrl) {
  if (
    /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/(?:public|sign)\/room-songs\/.+/i.test(
      cleanUrl
    )
  ) {
    return true;
  }
  const supaBase = String(import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  if (
    supaBase &&
    cleanUrl.startsWith(`${supaBase}/storage/v1/object/`) &&
    cleanUrl.includes('/room-songs/')
  ) {
    return true;
  }
  return false;
}

/**
 * Checks whether an audio URL is approved for playback across Famo surfaces.
 * Accepts:
 * - Built-in `synth://*` procedural audio and `/sounds/*` SFX
 * - Registered `platform_audio_tracks` catalog URLs (Personal & Global libraries)
 * - Authenticated user uploads & all 40 restored historical tracks in Famo's `room-songs` bucket
 * Rejects arbitrary third-party external http(s)://, blob:, and data: URLs.
 */
export function isLicensedAudioUrl(url) {
  const clean = String(url || '').trim();
  if (!clean) return false;
  if (clean.startsWith('synth://')) return true;
  if (/^\/sounds\/[a-zA-Z0-9/_-]+\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(clean)) return true;
  if (licensedUrlMap.has(clean)) return true;
  if (isFamoRoomSongsStorageUrl(clean)) return true;
  return false;
}

/**
 * Looks up metadata (artist, original source, publisher, license badge, DB track UUID)
 * for any track URL or playlist item.
 */
export function getLicensedTrackMeta(urlOrTrack) {
  if (!urlOrTrack) return null;
  if (typeof urlOrTrack === 'object') {
    const trackId = sanitizeUuid(urlOrTrack.track_id || urlOrTrack.id);
    if (trackId && licensedIdMap.has(trackId)) {
      const registeredById = licensedIdMap.get(trackId);
      return {
        ...registeredById,
        playlist_row_id: urlOrTrack.id,
        title: urlOrTrack.title || registeredById.title,
      };
    }
  }

  const url =
    typeof urlOrTrack === 'string'
      ? urlOrTrack.trim()
      : String(urlOrTrack.audio_url || urlOrTrack.file_url || urlOrTrack.url || '').trim();

  if (url && licensedUrlMap.has(url)) {
    const registered = licensedUrlMap.get(url);
    if (typeof urlOrTrack === 'object') {
      return {
        ...registered,
        playlist_row_id: urlOrTrack.id,
        title: urlOrTrack.title || registered.title,
      };
    }
    return registered;
  }

  if (typeof urlOrTrack === 'object') {
    return normalizeAudioTrackRecord(urlOrTrack);
  }
  return null;
}

function matchesTrackFilters(track, { scope, category, search, commercialOnly }) {
  if (!track) return false;
  if ((scope === 'rooms' || scope === 'live') && track.allowed_in_rooms === false) return false;
  if (scope === 'posts' && track.allowed_in_posts === false) return false;
  if (commercialOnly && track.allowed_for_commercial === false) return false;
  if (category && category !== 'all') {
    if (category === 'music' && track.track_kind !== 'music') return false;
    if (category === 'sfx' && track.track_kind !== 'sfx' && track.category !== 'sfx') return false;
    if (category === 'community' && !track.uploaded_by && track.category !== 'community') {
      return false;
    }
    if (
      category !== 'music' &&
      category !== 'sfx' &&
      category !== 'community' &&
      track.category !== category
    ) {
      return false;
    }
  }
  if (search) {
    const q = search.toLowerCase();
    const hay = [
      track.title,
      track.title_ar,
      track.artist_name,
      track.original_source,
      track.publisher_name,
      track.publisher_username,
      track.category,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function extractTrackArray(data) {
  if (Array.isArray(data)) return data;
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed;
      if (Array.isArray(parsed?.tracks)) return parsed.tracks;
      if (Array.isArray(parsed?.items)) return parsed.items;
    } catch {
      return null;
    }
  }
  if (data && typeof data === 'object') {
    if (Array.isArray(data.tracks)) return data.tracks;
    if (Array.isArray(data.items)) return data.items;
  }
  return null;
}

/**
 * Loads active, non-DMCA-muted tracks from `get_audio_library` (with graceful fallback to
 * `list_platform_audio_tracks`), registers their URLs in the client registry, and guarantees
 * built-in procedural synth + SFX tracks are available.
 */
export async function fetchLicensedAudioLibrary(opts = {}) {
  const safeOpts = opts && typeof opts === 'object' ? opts : {};
  const scope = String(safeOpts.scope ?? safeOpts.p_scope ?? 'rooms').trim() || 'rooms';
  const libraryScope = String(safeOpts.libraryScope || 'global').trim() || 'global';
  const surface =
    scope === 'posts' ? 'posts' : scope === 'rooms' || scope === 'live' ? 'rooms' : 'all';
  const rawCategory = safeOpts.category ?? safeOpts.p_category ?? null;
  const category =
    rawCategory && String(rawCategory).trim() && String(rawCategory).trim() !== 'all'
      ? String(rawCategory).trim()
      : null;
  const rawSearch = safeOpts.search ?? safeOpts.p_search ?? null;
  const search = rawSearch && String(rawSearch).trim() ? String(rawSearch).trim() : null;
  const commercialOnly = Boolean(
    safeOpts.commercialOnly ?? safeOpts.p_commercial_only ?? false
  );

  let dbTracks = [];
  let loadedFromPrimary = false;

  try {
    const { data, error } = await supabase.rpc('get_audio_library', {
      p_scope: libraryScope,
      p_search: search,
      p_category: category,
      p_surface: surface,
      p_limit: Number(safeOpts.limit) || 100,
      p_offset: Number(safeOpts.offset) || 0,
    });

    const rows = !error ? extractTrackArray(data) : null;
    if (rows) {
      dbTracks = registerLicensedTracks(rows);
      if (commercialOnly) {
        dbTracks = dbTracks.filter((t) => t.allowed_for_commercial !== false);
      }
      loadedFromPrimary = true;
      if (!category && !search && libraryScope === 'global') {
        licensedLibraryHydrated = true;
      }
    }
  } catch {
    // Fall through to legacy RPC
  }

  if (!loadedFromPrimary && libraryScope !== 'mine') {
    try {
      const { data, error } = await supabase.rpc('list_platform_audio_tracks', {
        p_scope: scope === 'live' ? 'rooms' : scope,
        p_category: category,
        p_search: search,
        p_commercial_only: commercialOnly,
      });

      if (!error && Array.isArray(data)) {
        dbTracks = registerLicensedTracks(data);
        if (!category && !search) {
          licensedLibraryHydrated = true;
        }
      }
    } catch (err) {
      console.warn('[ROOM_MUSIC] Falling back to built-in catalog:', err?.message || err);
    }
  }

  if (libraryScope === 'mine' || libraryScope === 'community') {
    return dbTracks;
  }

  const merged = [...dbTracks];
  const seenUrls = new Set(dbTracks.map((t) => t.audio_url));

  BUILTIN_LICENSED_TRACKS.forEach((builtin) => {
    const normalized = registerLicensedTrack(builtin);
    if (
      normalized &&
      !seenUrls.has(normalized.audio_url) &&
      matchesTrackFilters(normalized, { scope, category, search, commercialOnly })
    ) {
      seenUrls.add(normalized.audio_url);
      merged.push(normalized);
    }
  });

  return merged;
}

/**
 * Submits a DMCA / audio copyright report through `submit_audio_copyright_report`.
 */
export async function submitAudioCopyrightReport(payload = {}) {
  const safePayload = payload && typeof payload === 'object' ? payload : {};
  const rightsHolder = String(
    safePayload.rightsHolder ??
      safePayload.rights_holder ??
      safePayload.rights_holder_name ??
      safePayload.p_rights_holder ??
      ''
  ).trim();
  const details = String(
    safePayload.details ??
      safePayload.claim_details ??
      safePayload.reason ??
      safePayload.description ??
      safePayload.p_details ??
      ''
  ).trim();

  if (!rightsHolder || !details) {
    const validationError = new Error(
      tr(
        'music_lib.dmca.error_required',
        'Rights holder name and claim details are required.'
      )
    );
    return { success: false, data: null, error: validationError };
  }

  const rawEvidence = String(
    safePayload.evidenceUrl ?? safePayload.evidence_url ?? safePayload.p_evidence_url ?? ''
  ).trim();

  if (rawEvidence && !/^https?:\/\//i.test(rawEvidence)) {
    const urlError = new Error(
      tr(
        'music_lib.dmca.error_invalid_url',
        'Evidence URL must start with http:// or https://'
      )
    );
    return { success: false, data: null, error: urlError };
  }

  const trackId = sanitizeUuid(
    safePayload.trackId ?? safePayload.track_id ?? safePayload.p_track_id
  );
  const roomId = sanitizeUuid(
    safePayload.roomId ?? safePayload.room_id ?? safePayload.p_room_id
  );
  const postId = sanitizeUuid(
    safePayload.postId ?? safePayload.post_id ?? safePayload.p_post_id
  );

  const { data, error } = await supabase.rpc('submit_audio_copyright_report', {
    p_rights_holder: rightsHolder,
    p_details: details,
    p_track_id: trackId,
    p_room_id: roomId,
    p_post_id: postId,
    p_evidence_url: rawEvidence || null,
  });

  return {
    success: !error,
    data: data ?? null,
    error: error ?? null,
  };
}

// ============================================================================
// Procedural Web Audio Synthesizer Presets (`synth://*` & SFX Fallback)
// ============================================================================
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const SYNTH_PRESETS = {
  'chill-oasis': {
    stepMs: 360,
    padWave: 'sine',
    leadWave: 'triangle',
    filterCutoff: 1550,
    chords: [
      [53, 57, 60, 64], // Fmaj7
      [52, 55, 59, 62], // Em7
      [50, 53, 57, 60], // Dm7
      [48, 52, 55, 59], // Cmaj7
    ],
    melody: [72, null, 69, 67, 64, null, 67, 69, 65, null, 62, 60, 64, null, 67, null],
  },
  'lofi-starlight': {
    stepMs: 380,
    padWave: 'sine',
    leadWave: 'triangle',
    filterCutoff: 1400,
    chords: [
      [48, 55, 59, 64], // Cmaj9
      [45, 52, 57, 60], // Am7
      [50, 57, 60, 65], // Dm9
      [43, 50, 55, 59], // G6
    ],
    melody: [76, null, 74, 72, null, 69, 67, null, 72, null, 71, 67, 64, null, 67, null],
  },
  'oriental-nights': {
    stepMs: 280,
    padWave: 'triangle',
    leadWave: 'sawtooth',
    filterCutoff: 1900,
    chords: [
      [50, 57, 62],
      [51, 55, 63],
      [55, 58, 62],
      [50, 54, 57],
    ],
    melody: [62, 63, 66, 67, 69, 70, 69, 67, 66, 67, 66, 63, 62, null, 69, 62],
  },
  'desert-breeze': {
    stepMs: 320,
    padWave: 'sine',
    leadWave: 'triangle',
    filterCutoff: 1750,
    chords: [
      [45, 52, 57],
      [46, 53, 58],
      [50, 57, 62],
      [45, 52, 61],
    ],
    melody: [69, 70, 73, 74, 76, null, 74, 73, 70, 69, null, 67, 69, null, 73, 69],
  },
  'upbeat-party': {
    stepMs: 230,
    padWave: 'triangle',
    leadWave: 'square',
    filterCutoff: 2300,
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [48, 52, 55],
      [55, 59, 62],
    ],
    melody: [69, 72, 76, 72, 69, 76, 74, 72, 67, 72, 76, 79, 74, 71, 67, null],
  },
  'gaming-pulse': {
    stepMs: 195,
    padWave: 'sawtooth',
    leadWave: 'sawtooth',
    filterCutoff: 2100,
    chords: [
      [45, 52, 57],
      [41, 48, 53],
      [43, 50, 55],
      [40, 47, 52],
    ],
    melody: [69, 72, 76, 81, 76, 72, 69, 72, 65, 69, 72, 77, 74, 71, 68, 64],
  },
  'ambient-aurora': {
    stepMs: 460,
    padWave: 'sine',
    leadWave: 'sine',
    filterCutoff: 1250,
    chords: [
      [48, 55, 60, 67],
      [53, 60, 64, 69],
      [45, 52, 59, 64],
      [55, 62, 67, 71],
    ],
    melody: [79, null, null, 76, null, 72, null, null, 74, null, null, 71, null, 67, null, null],
  },
  'sfx-chime': {
    stepMs: 140,
    padWave: 'sine',
    leadWave: 'triangle',
    filterCutoff: 3200,
    chords: [[60, 67, 72]],
    melody: [72, 76, 79, 84, 88, null, null, null],
  },
  'sfx-fanfare': {
    stepMs: 150,
    padWave: 'triangle',
    leadWave: 'sawtooth',
    filterCutoff: 2800,
    chords: [[55, 62, 67], [60, 64, 67]],
    melody: [67, 72, 76, 79, null, 76, 84, null],
  },
  'sfx-applause': {
    stepMs: 130,
    padWave: 'triangle',
    leadWave: 'square',
    filterCutoff: 2600,
    chords: [[53, 60, 65], [55, 62, 67], [60, 67, 72]],
    melody: [72, 74, 76, 79, 81, 84, null, null],
  },
};

function resolveSynthPreset(synthUrl) {
  const slug = String(synthUrl || '')
    .replace(/^synth:\/\//i, '')
    .trim()
    .toLowerCase();

  if (SYNTH_PRESETS[slug]) return SYNTH_PRESETS[slug];
  if (/0403|chime|sparkle/.test(slug)) return SYNTH_PRESETS['sfx-chime'];
  if (/0404|fanfare|victory|win/.test(slug)) return SYNTH_PRESETS['sfx-fanfare'];
  if (/0405|applause|cheer|crowd|sfx/.test(slug)) return SYNTH_PRESETS['sfx-applause'];
  if (/starlight/.test(slug)) return SYNTH_PRESETS['lofi-starlight'];
  if (/desert|breeze/.test(slug)) return SYNTH_PRESETS['desert-breeze'];
  if (/aurora|ambient/.test(slug)) return SYNTH_PRESETS['ambient-aurora'];
  if (/oriental|arabic|oud|hijaz|east/.test(slug)) return SYNTH_PRESETS['oriental-nights'];
  if (/upbeat|party|dance|pop|club/.test(slug)) return SYNTH_PRESETS['upbeat-party'];
  if (/game|gaming|cyber|pulse|arcade|pk/.test(slug)) return SYNTH_PRESETS['gaming-pulse'];
  return SYNTH_PRESETS['chill-oasis'];
}

function getAudioContextConstructor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function canPublishMusicToLiveKit(lkRoom) {
  const lp = lkRoom?.localParticipant;
  if (!lp || typeof lp.publishTrack !== 'function') return false;
  if (typeof lkRoom.state === 'string' && lkRoom.state !== 'connected') return false;

  const perms = lp.permissions;
  if (!perms) return true;
  if (perms.canPublish === false) return false;

  if (Array.isArray(perms.canPublishSources) && perms.canPublishSources.length > 0) {
    return (
      perms.canPublishSources.includes(0) ||
      perms.canPublishSources.includes('unknown') ||
      perms.canPublishSources.includes('UNKNOWN')
    );
  }

  return true;
}

export class RoomMusicPlayer {
  constructor() {
    this.audioContext = null;
    this.synthMasterGain = null;
    this.sourceNode = null;
    this.destination = null;
    this.audioEl = null;
    this.synthTimer = null;

    this.publication = null;
    this.participant = null;
    this._unpublishPromise = Promise.resolve();
    this.epoch = 0;

    this.mode = 'idle'; // 'idle' | 'audio' | 'synth'
    this.isPlaying = false;
    this.isPaused = false;
    this.volume = 0.8;
    this.currentTrack = null;
    this.lastError = null;
    this.onEnded = null;
    this.onCopyrightBlocked = null;

    this._synthStartWallMs = 0;
    this._synthOffsetSec = 0;
    this._synthDurationSec = 60;
    this._synthStep = 0;
  }

  get synthCtx() {
    return this.audioContext;
  }

  set synthCtx(ctx) {
    this.audioContext = ctx;
  }

  getBuiltInTracks() {
    return BUILTIN_LICENSED_TRACKS.map(normalizeAudioTrackRecord).filter(Boolean);
  }

  isUrlLicensed(url) {
    return isLicensedAudioUrl(url);
  }

  getContext() {
    const Ctx = getAudioContextConstructor();
    if (!Ctx) return null;
    if (!this.audioContext || this.audioContext.state === 'closed') {
      this.audioContext = new Ctx();
      this.synthMasterGain = this.audioContext.createGain();
      this.synthMasterGain.gain.value = this.volume;
      this.synthMasterGain.connect(this.audioContext.destination);
    } else if (!this.synthMasterGain) {
      this.synthMasterGain = this.audioContext.createGain();
      this.synthMasterGain.gain.value = this.volume;
      this.synthMasterGain.connect(this.audioContext.destination);
    }
    return this.audioContext;
  }

  _stopSynthLoopOnly() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  _stopHtmlAudioOnly() {
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore disconnect error
      }
      this.sourceNode = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        // Ignore HTMLAudio cleanup error
      }
      this.audioEl = null;
    }
  }

  _detachStreamDestination() {
    if (this.destination) {
      if (this.synthMasterGain) {
        try {
          this.synthMasterGain.disconnect(this.destination);
        } catch {
          // Ignore if not connected
        }
      }
      if (this.destination.stream) {
        try {
          this.destination.stream.getTracks().forEach((t) => t.stop());
        } catch {
          // Ignore track stop error
        }
      }
      this.destination = null;
    }
  }

  _triggerSynthStep(preset) {
    const ctx = this.audioContext;
    const master = this.synthMasterGain;
    if (!ctx || !master || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const stepIdx = this._synthStep;
    this._synthStep += 1;

    const stepSec = preset.stepMs / 1000;

    if (stepIdx % 8 === 0) {
      const chord = preset.chords[Math.floor(stepIdx / 8) % preset.chords.length];
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = preset.filterCutoff * 0.75;

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(0.0001, now);
      padGain.gain.linearRampToValueAtTime(0.085, now + 0.16);
      padGain.gain.exponentialRampToValueAtTime(0.0008, now + stepSec * 7.8);

      padFilter.connect(padGain);
      padGain.connect(master);

      chord.forEach((midiNote) => {
        const osc = ctx.createOscillator();
        osc.type = preset.padWave;
        osc.frequency.setValueAtTime(midiToFreq(midiNote), now);
        osc.connect(padFilter);
        osc.start(now);
        osc.stop(now + stepSec * 7.9);
      });
    }

    const noteMidi = preset.melody[stepIdx % preset.melody.length];
    if (noteMidi !== null && noteMidi !== undefined) {
      const leadFilter = ctx.createBiquadFilter();
      leadFilter.type = 'lowpass';
      leadFilter.frequency.setValueAtTime(preset.filterCutoff, now);
      leadFilter.frequency.exponentialRampToValueAtTime(
        Math.max(380, preset.filterCutoff * 0.35),
        now + stepSec * 1.4
      );

      const leadGain = ctx.createGain();
      leadGain.gain.setValueAtTime(0.0001, now);
      leadGain.gain.linearRampToValueAtTime(0.12, now + 0.015);
      leadGain.gain.exponentialRampToValueAtTime(0.0008, now + stepSec * 1.5);

      const osc = ctx.createOscillator();
      osc.type = preset.leadWave;
      osc.frequency.setValueAtTime(midiToFreq(noteMidi), now);

      osc.connect(leadFilter);
      leadFilter.connect(leadGain);
      leadGain.connect(master);

      osc.start(now);
      osc.stop(now + stepSec * 1.55);
    }
  }

  async _startSynthTrack(trackMeta, epoch) {
    const ctx = this.getContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Will unlock on next gesture
      }
    }
    if (epoch !== this.epoch) return false;

    const isSfx = trackMeta.track_kind === 'sfx' || trackMeta.category === 'sfx';
    const preset = resolveSynthPreset(trackMeta.audio_url);
    this._synthDurationSec = isSfx
      ? Math.max(2, Math.min(10, Number(trackMeta.duration_sec) || 3))
      : Math.max(8, Number(trackMeta.duration_sec) || 60);
    this._synthOffsetSec = 0;
    this._synthStartWallMs = Date.now();
    this._synthStep = 0;
    this.mode = 'synth';
    this.isPlaying = true;
    this.isPaused = false;

    if (this.synthMasterGain) {
      this.synthMasterGain.gain.value = this.volume;
    }

    this._triggerSynthStep(preset);
    this.synthTimer = setInterval(() => {
      if (epoch !== this.epoch || !this.isPlaying || this.isPaused) return;
      const elapsed = this.getCurrentTime();
      if (elapsed >= this._synthDurationSec) {
        const endedCallback = this.onEnded;
        void this.stop();
        if (typeof endedCallback === 'function') {
          try {
            endedCallback();
          } catch (err) {
            console.error('[ROOM_MUSIC] onEnded callback error:', err);
          }
        }
        return;
      }
      this._triggerSynthStep(preset);
    }, preset.stepMs);

    return true;
  }

  async _startHtmlAudioTrack(trackMeta, epoch, requireWebAudioGraph = false) {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

    const ctx = this.getContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore suspend error
      }
    }
    if (epoch !== this.epoch) return false;

    const bindEnded = (audio) => {
      audio.onended = () => {
        if (epoch !== this.epoch) return;
        const cb = this.onEnded;
        void this.stop();
        if (typeof cb === 'function') {
          try {
            cb();
          } catch (err) {
            console.error('[ROOM_MUSIC] onEnded callback error:', err);
          }
        }
      };
    };

    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.src = trackMeta.audio_url;

    let routedThroughWebAudio = false;
    if (ctx && this.synthMasterGain) {
      try {
        this.sourceNode = ctx.createMediaElementSource(audio);
        this.sourceNode.connect(this.synthMasterGain);
        this.synthMasterGain.gain.value = this.volume;
        audio.volume = 1;
        routedThroughWebAudio = true;
      } catch {
        this.sourceNode = null;
        audio.volume = this.volume;
      }
    } else {
      audio.volume = this.volume;
    }

    bindEnded(audio);
    this.audioEl = audio;
    this.mode = 'audio';

    try {
      await audio.play();
      if (epoch !== this.epoch) {
        this._stopHtmlAudioOnly();
        return false;
      }
      this.isPlaying = true;
      this.isPaused = false;
      return true;
    } catch (err) {
      if (epoch !== this.epoch) return false;
      this._stopHtmlAudioOnly();

      // If WebAudio CORS mode failed when LiveKit capture is not required, retry direct HTMLAudio
      if (!requireWebAudioGraph && /^https?:\/\//i.test(trackMeta.audio_url)) {
        try {
          const fallbackAudio = new Audio(trackMeta.audio_url);
          fallbackAudio.preload = 'auto';
          fallbackAudio.volume = this.volume;
          bindEnded(fallbackAudio);
          this.audioEl = fallbackAudio;
          this.mode = 'audio';
          await fallbackAudio.play();
          if (epoch !== this.epoch) {
            this._stopHtmlAudioOnly();
            return false;
          }
          this.isPlaying = true;
          this.isPaused = false;
          return true;
        } catch {
          this._stopHtmlAudioOnly();
        }
      }

      // Fallback to procedural synthesizer on the SAME WebAudio graph
      const isSfx = trackMeta.track_kind === 'sfx' || trackMeta.category === 'sfx';
      const fallbackSlug = isSfx
        ? trackMeta.audio_url.includes('0403')
          ? 'sfx-chime'
          : trackMeta.audio_url.includes('0404')
            ? 'sfx-fanfare'
            : 'sfx-applause'
        : trackMeta.category || 'chill-oasis';

      console.warn(
        `[ROOM_MUSIC] Audio URL (${routedThroughWebAudio ? 'WebAudio' : 'HTMLAudio'}) unavailable; using procedural synth (${fallbackSlug}):`,
        err?.message || err
      );
      return this._startSynthTrack(
        {
          ...trackMeta,
          audio_url: `synth://${fallbackSlug}`,
        },
        epoch
      );
    }
  }

  async playSong(trackOrUrl, lkRoomOrOpts = null) {
    let lkRoom = null;
    if (lkRoomOrOpts && typeof lkRoomOrOpts === 'object') {
      if (lkRoomOrOpts.localParticipant) {
        lkRoom = lkRoomOrOpts;
      } else {
        if (typeof lkRoomOrOpts.volume === 'number') {
          this.setVolume(lkRoomOrOpts.volume);
        }
        if (lkRoomOrOpts.lkRoom?.localParticipant) {
          lkRoom = lkRoomOrOpts.lkRoom;
        }
      }
    }

    await this.stop();
    const epoch = ++this.epoch;
    this.lastError = null;

    const passedObject = trackOrUrl && typeof trackOrUrl === 'object' ? trackOrUrl : null;
    if (passedObject && isLicensedAudioUrl(passedObject.audio_url || passedObject.file_url || passedObject.url)) {
      registerLicensedTrack(passedObject);
    }

    const targetUrl = String(
      passedObject
        ? passedObject.audio_url || passedObject.file_url || passedObject.url || ''
        : trackOrUrl || ''
    ).trim();

    if (!targetUrl) {
      this.lastError = 'EMPTY_AUDIO_URL';
      return false;
    }

    if (!isLicensedAudioUrl(targetUrl) && /^https?:\/\//i.test(targetUrl) && !licensedLibraryHydrated) {
      await fetchLicensedAudioLibrary({ scope: 'rooms' });
      if (epoch !== this.epoch) return false;
    }

    if (!isLicensedAudioUrl(targetUrl)) {
      this.lastError = 'COPYRIGHT_UNLICENSED_URL_BLOCKED';
      console.warn('[ROOM_MUSIC_COPYRIGHT_POLICY] Blocked unlicensed external audio URL:', targetUrl);
      if (typeof this.onCopyrightBlocked === 'function') {
        try {
          this.onCopyrightBlocked(targetUrl);
        } catch {
          // Ignore callback error
        }
      }
      return false;
    }

    const registeredMeta =
      licensedUrlMap.get(targetUrl) ||
      registerLicensedTrack(
        passedObject || {
          title: targetUrl.startsWith('synth://')
            ? targetUrl.replace('synth://', '')
            : tr('music_lib.common.licensed_track', 'Licensed Track'),
          audio_url: targetUrl,
          track_kind: /^\/sounds\//i.test(targetUrl) ? 'sfx' : 'music',
          category: /^\/sounds\//i.test(targetUrl)
            ? 'sfx'
            : isFamoRoomSongsStorageUrl(targetUrl)
              ? 'community'
              : 'chill',
          duration_sec: /^\/sounds\//i.test(targetUrl) ? 4 : 60,
          license_type: targetUrl.startsWith('synth://')
            ? 'platform_original'
            : isFamoRoomSongsStorageUrl(targetUrl)
              ? 'user_uploaded'
              : 'royalty_free',
          copyright_holder: tr('music_lib.common.famo_media', 'Famo Media'),
        }
      );

    this.currentTrack = registeredMeta;

    const ctx = this.getContext();
    const wantLiveKitPublish = Boolean(ctx && canPublishMusicToLiveKit(lkRoom));
    if (wantLiveKitPublish && this.synthMasterGain) {
      this.destination = ctx.createMediaStreamDestination();
      this.synthMasterGain.connect(this.destination);
    }

    const started = targetUrl.startsWith('synth://')
      ? await this._startSynthTrack(registeredMeta, epoch)
      : await this._startHtmlAudioTrack(registeredMeta, epoch, wantLiveKitPublish);

    if (!started || epoch !== this.epoch) {
      if (epoch === this.epoch) await this.stop();
      return false;
    }

    if (wantLiveKitPublish && this.destination) {
      const audioTrack = this.destination.stream.getAudioTracks()[0];
      if (audioTrack && canPublishMusicToLiveKit(lkRoom)) {
        try {
          const lp = lkRoom.localParticipant;
          const publication = await lp.publishTrack(audioTrack, {
            name: 'music',
            source: 'unknown',
          });
          if (epoch !== this.epoch) {
            await Promise.resolve(
              lp.unpublishTrack?.(publication?.track || audioTrack, true)
            ).catch(() => {});
            try {
              audioTrack.stop();
            } catch {
              // Ignore stop error
            }
            return false;
          }
          this.participant = lp;
          this.publication = publication || { track: audioTrack };
        } catch (pubErr) {
          console.warn(
            '[ROOM_MUSIC] LiveKit music track publish skipped; continuing local playback:',
            pubErr?.message || pubErr
          );
          this._detachStreamDestination();
        }
      }
    }

    return true;
  }

  async playTrack(track, lkRoomOrOpts = null) {
    return this.playSong(track, lkRoomOrOpts);
  }

  async playSfx(sfxOrUrl, lkRoom = null) {
    const url = String(
      sfxOrUrl && typeof sfxOrUrl === 'object'
        ? sfxOrUrl.audio_url || sfxOrUrl.file_url || sfxOrUrl.url || ''
        : sfxOrUrl || ''
    ).trim();

    if (!isLicensedAudioUrl(url)) return false;

    if (lkRoom && !this.isPlaying && canPublishMusicToLiveKit(lkRoom)) {
      return this.playSong(sfxOrUrl, lkRoom);
    }

    if (typeof window === 'undefined') return false;

    if (typeof Audio !== 'undefined' && !url.startsWith('synth://')) {
      try {
        const sfxAudio = new Audio(url);
        sfxAudio.volume = Math.min(1, Math.max(0, this.volume));
        await sfxAudio.play();
        return true;
      } catch {
        // Fall through to WebAudio synth chime
      }
    }

    const ctx = this.getContext();
    if (!ctx || !this.synthMasterGain) return false;
    try {
      if (ctx.state === 'suspended') await ctx.resume();
      const notes = url.includes('0404')
        ? [67, 72, 76, 79]
        : url.includes('0405')
          ? [60, 64, 67, 72, 76]
          : [72, 76, 79, 84];
      const base = ctx.currentTime;
      notes.forEach((midi, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(midi), base + idx * 0.09);
        g.gain.setValueAtTime(0.0001, base + idx * 0.09);
        g.gain.linearRampToValueAtTime(0.14, base + idx * 0.09 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, base + idx * 0.09 + 0.45);
        osc.connect(g);
        g.connect(this.synthMasterGain);
        osc.start(base + idx * 0.09);
        osc.stop(base + idx * 0.09 + 0.48);
      });
      return true;
    } catch {
      return false;
    }
  }

  pause() {
    if (!this.isPlaying || this.isPaused) return;

    if (this.mode === 'audio' && this.audioEl) {
      try {
        this.audioEl.pause();
      } catch {
        // Ignore pause error
      }
    } else if (this.mode === 'synth') {
      this._synthOffsetSec = this.getCurrentTime();
      if (this.synthMasterGain && this.audioContext && this.audioContext.state !== 'closed') {
        try {
          this.synthMasterGain.gain.setTargetAtTime(0, this.audioContext.currentTime, 0.02);
        } catch {
          this.synthMasterGain.gain.value = 0;
        }
      }
    }

    this.isPaused = true;
    this.isPlaying = false;
  }

  async resume() {
    if (!this.isPaused) return this.isPlaying;

    const epoch = this.epoch;
    if (this.mode === 'audio' && this.audioEl) {
      const audio = this.audioEl;
      try {
        if (this.audioContext?.state === 'suspended') {
          await this.audioContext.resume();
        }
        await audio.play();
        if (epoch !== this.epoch || audio !== this.audioEl) {
          audio.pause();
          return false;
        }
      } catch {
        return false;
      }
    } else if (this.mode === 'synth') {
      if (this.audioContext?.state === 'suspended') {
        try {
          await this.audioContext.resume();
        } catch {
          // Ignore resume error
        }
      }
      if (epoch !== this.epoch) return false;
      if (this.synthMasterGain && this.audioContext && this.audioContext.state !== 'closed') {
        try {
          this.synthMasterGain.gain.setTargetAtTime(this.volume, this.audioContext.currentTime, 0.02);
        } catch {
          this.synthMasterGain.gain.value = this.volume;
        }
      }
      this._synthStartWallMs = Date.now();
    } else {
      return false;
    }

    this.isPaused = false;
    this.isPlaying = true;
    return true;
  }

  async stop() {
    ++this.epoch;
    const prevUnpublish = this._unpublishPromise;
    const publication = this.publication;
    const participant = this.participant;
    this.publication = null;
    this.participant = null;

    this._stopSynthLoopOnly();
    this._stopHtmlAudioOnly();
    this._detachStreamDestination();

    if (this.synthMasterGain && this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.synthMasterGain.gain.cancelScheduledValues(this.audioContext.currentTime);
        this.synthMasterGain.gain.value = this.volume;
      } catch {
        // Ignore gain reset error
      }
    }

    this.mode = 'idle';
    this.isPlaying = false;
    this.isPaused = false;
    this._synthOffsetSec = 0;
    this._synthStartWallMs = 0;

    const unpublishTask = (async () => {
      await prevUnpublish.catch(() => {});
      if (publication?.track && participant?.unpublishTrack) {
        try {
          await participant.unpublishTrack(publication.track, true);
        } catch {
          // Participant may already have disconnected
        }
      }
    })();

    this._unpublishPromise = unpublishTask;
    await unpublishTask;
  }

  setVolume(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return;
    const normalized = numeric > 1 ? Math.min(1, numeric / 100) : Math.max(0, Math.min(1, numeric));
    this.volume = normalized;

    if (this.audioEl && !this.sourceNode) {
      this.audioEl.volume = normalized;
    }
    if (this.synthMasterGain && this.audioContext && this.audioContext.state !== 'closed') {
      const targetGain = this.isPaused && this.mode === 'synth' ? 0 : normalized;
      try {
        this.synthMasterGain.gain.setTargetAtTime(targetGain, this.audioContext.currentTime, 0.02);
      } catch {
        this.synthMasterGain.gain.value = targetGain;
      }
    }
  }

  getVolume() {
    return this.volume;
  }

  getCurrentTime() {
    if (this.mode === 'audio' && this.audioEl) {
      return Number.isFinite(this.audioEl.currentTime) ? this.audioEl.currentTime : 0;
    }
    if (this.mode === 'synth') {
      if (this.isPaused) return this._synthOffsetSec;
      if (!this.isPlaying) return 0;
      const delta = Math.max(0, (Date.now() - this._synthStartWallMs) / 1000);
      return Math.min(this._synthDurationSec, this._synthOffsetSec + delta);
    }
    return 0;
  }

  getDuration() {
    if (
      this.mode === 'audio' &&
      this.audioEl &&
      Number.isFinite(this.audioEl.duration) &&
      this.audioEl.duration > 0
    ) {
      return this.audioEl.duration;
    }
    if (this.mode === 'synth') {
      return this._synthDurationSec;
    }
    return Number(this.currentTrack?.duration_sec || 0);
  }

  seekTo(seconds) {
    const target = Math.max(0, Number(seconds) || 0);
    if (this.mode === 'audio' && this.audioEl) {
      const dur = this.getDuration();
      this.audioEl.currentTime = dur > 0 ? Math.min(dur, target) : target;
    } else if (this.mode === 'synth') {
      this._synthOffsetSec = Math.min(this._synthDurationSec, target);
      this._synthStartWallMs = Date.now();
    }
  }

  cleanup() {
    this.onEnded = null;
    void this.stop();
    this.currentTrack = null;

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      this.synthMasterGain = null;
      if (ctx.state !== 'closed') {
        Promise.resolve(ctx.close()).catch(() => {});
      }
    }
  }

  destroy() {
    this.cleanup();
  }
}

export const CopyrightSafeRoomMusicPlayer = RoomMusicPlayer;
export const roomMusicPlayer = new RoomMusicPlayer();
export default roomMusicPlayer;
