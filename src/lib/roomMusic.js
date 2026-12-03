import i18n from '@/i18n';
import { supabase } from '@/lib/supabaseClient';

// Keep only the string enum values needed here so HomePage/PostCard do not eagerly pull livekit-client (635 kB).
const Track = {
  Source: {
    Unknown: 'unknown',
    Microphone: 'microphone',
  },
};

const RoomEvent = {
  ActiveSpeakersChanged: 'activeSpeakersChanged',
  TrackMuted: 'trackMuted',
  TrackUnmuted: 'trackUnmuted',
  LocalTrackPublished: 'localTrackPublished',
  LocalTrackUnpublished: 'localTrackUnpublished',
};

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

const LICENSE_TYPE_KEYS = [
  'platform_original',
  'royalty_free',
  'cc0',
  'cc_by',
  'commercial_licensed',
  'user_uploaded',
  'community',
];

export const LICENSE_TYPE_LABELS = LICENSE_TYPE_KEYS.reduce((acc, key) => {
  acc[key] = {
    get en() {
      return tr(`music_lib.license.${key}`, key, { lng: 'en' });
    },
    get ar() {
      return tr(`music_lib.license.${key}`, key, { lng: 'ar' });
    },
  };
  return acc;
}, {});

export function getLocalizedLicenseLabel(licenseType) {
  const clean = String(licenseType || 'royalty_free').trim().toLowerCase();
  const key = LICENSE_TYPE_KEYS.includes(clean) ? clean : 'royalty_free';
  return tr(`music_lib.license.${key}`, key);
}

const AUDIO_CATEGORY_IDS = [
  'all',
  'community',
  'arabic',
  'chill',
  'upbeat',
  'gaming',
  'ambient',
  'sfx',
];

export const AUDIO_CATEGORIES = AUDIO_CATEGORY_IDS.map((id) => ({
  id,
  get label() {
    return tr(`music_lib.categories.${id}`, id);
  },
  get labelAr() {
    return tr(`music_lib.categories.${id}`, id, { lng: 'ar' });
  },
  get en() {
    return tr(`music_lib.categories.${id}`, id, { lng: 'en' });
  },
  get ar() {
    return tr(`music_lib.categories.${id}`, id, { lng: 'ar' });
  },
}));

export function getLocalizedCategoryLabel(categoryId) {
  const clean = String(categoryId || 'all').trim().toLowerCase();
  return tr(`music_lib.categories.${clean}`, clean);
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

/**
 * Computes exact live playback offset (seconds) from a start position + reference timestamp.
 */
export function computeSyncedPositionSec({
  positionSec = 0,
  startedAtMs = null,
  durationSec = 0,
  isPaused = false,
  loop = false,
  nowMs = Date.now(),
} = {}) {
  const base = Math.max(0, Number(positionSec) || 0);
  const elapsed =
    !isPaused && startedAtMs !== null && startedAtMs !== undefined && Number.isFinite(Number(startedAtMs))
      ? Math.max(0, (Number(nowMs) - Number(startedAtMs)) / 1000)
      : 0;
  let total = base + elapsed;
  const dur = Number(durationSec) || 0;
  if (dur > 0) {
    total = loop ? total % dur : Math.min(dur, total);
  }
  return Math.max(0, total);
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
      [53, 57, 60, 64],
      [52, 55, 59, 62],
      [50, 53, 57, 60],
      [48, 52, 55, 59],
    ],
    melody: [72, null, 69, 67, 64, null, 67, 69, 65, null, 62, 60, 64, null, 67, null],
  },
  'lofi-starlight': {
    stepMs: 380,
    padWave: 'sine',
    leadWave: 'triangle',
    filterCutoff: 1400,
    chords: [
      [48, 55, 59, 64],
      [45, 52, 57, 60],
      [50, 57, 60, 65],
      [43, 50, 55, 59],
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
      perms.canPublishSources.includes(Track.Source.Unknown) ||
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
    this.sfxGainNode = null;
    this.sourceNode = null;
    this.destination = null;
    this.audioEl = null;
    this.synthTimer = null;

    this.publication = null;
    this.participant = null;
    this._lkRoom = null;
    this._unpublishPromise = Promise.resolve();
    this.epoch = 0;

    this.mode = 'idle'; // 'idle' | 'audio' | 'synth' | 'remote'
    this.isPlaying = false;
    this.isPaused = false;
    this.volume = 0.8;
    this.currentTrack = null;
    this.lastError = null;
    this.onEnded = null;
    this.onCopyrightBlocked = null;

    this.autoplayBlocked = false;
    this._pendingAutoplayUnlock = null;
    this._autoplayGestureCleanup = null;

    this._voiceDucked = false;
    this._voiceDuckRatio = 0.28;
    this._sfxDucked = false;
    this._sfxDuckTimer = null;
    this._activeSfxAudios = new Set();

    this._duckUnbind = null;
    this._duckReleaseTimer = null;
    this._driftTimer = null;

    this.startedAtMs = 0;
    this.basePositionSec = 0;
    this._synthStartWallMs = 0;
    this._synthOffsetSec = 0;
    this._synthDurationSec = 60;
    this._synthStep = 0;

    this._subscribers = new Set();
  }

  get synthCtx() {
    return this.audioContext;
  }

  set synthCtx(ctx) {
    this.audioContext = ctx;
  }

  get isDucked() {
    return this._voiceDucked || this._sfxDucked;
  }

  getPlaybackSnapshot() {
    return {
      mode: this.mode,
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      autoplayBlocked: this.autoplayBlocked,
      isDucked: this.isDucked,
      volume: this.volume,
      currentTime: this.getCurrentTime(),
      duration: this.getDuration(),
      startedAtMs: this.startedAtMs,
      track: this.currentTrack,
      lastError: this.lastError,
    };
  }

  subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    this._subscribers.add(listener);
    try {
      listener(this.getPlaybackSnapshot());
    } catch {}
    return () => {
      this._subscribers.delete(listener);
    };
  }

  _emitState() {
    if (this._subscribers.size === 0) return;
    const snap = this.getPlaybackSnapshot();
    for (const listener of Array.from(this._subscribers)) {
      try {
        listener(snap);
      } catch {}
    }
  }

  getBuiltInTracks() {
    return BUILTIN_LICENSED_TRACKS.map(normalizeAudioTrackRecord).filter(Boolean);
  }

  isUrlLicensed(url) {
    return isLicensedAudioUrl(url);
  }

  _effectiveGainValue() {
    const duckFactor = this._voiceDucked
      ? this._voiceDuckRatio
      : this._sfxDucked
        ? 0.65
        : 1;
    return Math.max(0, Math.min(1, this.volume * duckFactor));
  }

  _applyCurrentGain() {
    const effective = this._effectiveGainValue();
    if (this.audioEl && !this.sourceNode) {
      try {
        this.audioEl.volume = effective;
      } catch {}
    }
    if (this.synthMasterGain && this.audioContext && this.audioContext.state !== 'closed') {
      const targetGain = this.isPaused && this.mode === 'synth' ? 0 : effective;
      try {
        this.synthMasterGain.gain.setTargetAtTime(targetGain, this.audioContext.currentTime, 0.04);
      } catch {
        this.synthMasterGain.gain.value = targetGain;
      }
    }
    if (this.sfxGainNode && this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.sfxGainNode.gain.setTargetAtTime(this.volume, this.audioContext.currentTime, 0.02);
      } catch {
        this.sfxGainNode.gain.value = this.volume;
      }
    }
  }

  getContext() {
    const Ctx = getAudioContextConstructor();
    if (!Ctx) return null;
    if (!this.audioContext || this.audioContext.state === 'closed') {
      this.audioContext = new Ctx();
      this.synthMasterGain = null;
      this.sfxGainNode = null;
    }
    if (!this.synthMasterGain) {
      this.synthMasterGain = this.audioContext.createGain();
      this.synthMasterGain.gain.value = this._effectiveGainValue();
      this.synthMasterGain.connect(this.audioContext.destination);
    }
    if (!this.sfxGainNode) {
      this.sfxGainNode = this.audioContext.createGain();
      this.sfxGainNode.gain.value = this.volume;
      this.sfxGainNode.connect(this.audioContext.destination);
    }
    return this.audioContext;
  }

  _clearDriftCorrection() {
    if (this._driftTimer) {
      clearTimeout(this._driftTimer);
      this._driftTimer = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.playbackRate = 1.0;
      } catch {}
    }
  }

  _clearAutoplayGestureListener() {
    if (this._autoplayGestureCleanup) {
      this._autoplayGestureCleanup();
      this._autoplayGestureCleanup = null;
    }
  }

  _armAutoplayGestureUnlock() {
    if (typeof window === 'undefined' || this._autoplayGestureCleanup) return;
    const onGesture = () => {
      if (!this.autoplayBlocked) {
        this._clearAutoplayGestureListener();
        return;
      }
      void this.unlockAutoplay();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    this._autoplayGestureCleanup = () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }

  _stopSynthLoopOnly() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  _stopHtmlAudioOnly() {
    this._clearDriftCorrection();
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {}
      this.sourceNode = null;
    }
    if (this.audioEl) {
      try {
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {}
      this.audioEl = null;
    }
  }

  _stopActiveSfx() {
    if (this._sfxDuckTimer) {
      clearTimeout(this._sfxDuckTimer);
      this._sfxDuckTimer = null;
    }
    this._sfxDucked = false;
    for (const el of Array.from(this._activeSfxAudios)) {
      try {
        el.onended = null;
        el.onerror = null;
        el.pause();
        el.removeAttribute('src');
        el.load();
      } catch {}
      this._activeSfxAudios.delete(el);
    }
  }

  _detachStreamDestination() {
    if (this.destination) {
      if (this.synthMasterGain) {
        try {
          this.synthMasterGain.disconnect(this.destination);
        } catch {}
      }
      if (this.destination.stream) {
        try {
          this.destination.stream.getTracks().forEach((t) => t.stop());
        } catch {}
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

  async _startSynthTrack(trackMeta, epoch, startOffsetSec = 0) {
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
    const clampedStart = Math.max(0, Math.min(this._synthDurationSec - 0.1, Number(startOffsetSec) || 0));
    this._synthOffsetSec = clampedStart;
    this._synthStartWallMs = Date.now();
    this._synthStep = Math.floor((clampedStart * 1000) / Math.max(80, preset.stepMs));
    this.mode = 'synth';
    this.isPlaying = true;
    this.isPaused = false;
    this.autoplayBlocked = false;
    this.startedAtMs = Date.now() - clampedStart * 1000;
    this.basePositionSec = clampedStart;

    if (this.synthMasterGain) {
      this.synthMasterGain.gain.value = this._effectiveGainValue();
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

    this._emitState();
    return true;
  }

  async _startHtmlAudioTrack(
    trackMeta,
    epoch,
    requireWebAudioGraph = false,
    { startPositionSec = 0, loop = false, isPaused = false } = {}
  ) {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

    const ctx = this.getContext();
    if (ctx && ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Ignore suspend error; handled via autoplayBlocked if play rejects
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

    const seekOnLoad = (audio, targetSec) => {
      const cleanSec = Math.max(0, Number(targetSec) || 0);
      if (cleanSec <= 0.15) return;
      const applySeek = () => {
        if (epoch !== this.epoch || audio !== this.audioEl) return;
        const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
        const finalPos = dur > 0 ? Math.min(Math.max(0, dur - 0.25), cleanSec) : cleanSec;
        try {
          audio.currentTime = finalPos;
        } catch {}
      };
      if (audio.readyState >= 1) {
        applySeek();
      } else {
        audio.addEventListener('loadedmetadata', applySeek, { once: true });
      }
    };

    const audio = new Audio();
    audio.preload = 'auto';
    audio.loop = Boolean(loop);
    audio.crossOrigin = 'anonymous';
    audio.src = trackMeta.audio_url;

    let routedThroughWebAudio = false;
    if (ctx && this.synthMasterGain) {
      try {
        this.sourceNode = ctx.createMediaElementSource(audio);
        this.sourceNode.connect(this.synthMasterGain);
        this.synthMasterGain.gain.value = this._effectiveGainValue();
        audio.volume = 1;
        routedThroughWebAudio = true;
      } catch {
        this.sourceNode = null;
        audio.volume = this._effectiveGainValue();
      }
    } else {
      audio.volume = this._effectiveGainValue();
    }

    bindEnded(audio);
    this.audioEl = audio;
    this.mode = 'audio';
    seekOnLoad(audio, startPositionSec);

    if (isPaused) {
      this.isPlaying = false;
      this.isPaused = true;
      this.autoplayBlocked = false;
      this._emitState();
      return true;
    }

    try {
      await audio.play();
      if (epoch !== this.epoch) {
        this._stopHtmlAudioOnly();
        return false;
      }
      seekOnLoad(audio, startPositionSec);
      this.autoplayBlocked = false;
      this._clearAutoplayGestureListener();
      this.isPlaying = true;
      this.isPaused = false;
      this._emitState();
      return true;
    } catch (err) {
      if (epoch !== this.epoch) return false;

      if (err?.name === 'NotAllowedError') {
        this.autoplayBlocked = true;
        this.isPlaying = false;
        this.isPaused = true;
        this.lastError = 'AUTOPLAY_BLOCKED';
        this._pendingAutoplayUnlock = {
          trackMeta,
          epoch,
          startPositionSec,
          startedAtMs: Date.now() - Math.max(0, Number(startPositionSec) || 0) * 1000,
          loop,
        };
        this._armAutoplayGestureUnlock();
        this._emitState();
        return false;
      }

      this._stopHtmlAudioOnly();

      if (!requireWebAudioGraph && /^https?:\/\//i.test(trackMeta.audio_url)) {
        try {
          const fallbackAudio = new Audio(trackMeta.audio_url);
          fallbackAudio.preload = 'auto';
          fallbackAudio.loop = Boolean(loop);
          fallbackAudio.volume = this._effectiveGainValue();
          bindEnded(fallbackAudio);
          this.audioEl = fallbackAudio;
          this.mode = 'audio';
          seekOnLoad(fallbackAudio, startPositionSec);
          await fallbackAudio.play();
          if (epoch !== this.epoch) {
            this._stopHtmlAudioOnly();
            return false;
          }
          this.autoplayBlocked = false;
          this._clearAutoplayGestureListener();
          this.isPlaying = true;
          this.isPaused = false;
          this._emitState();
          return true;
        } catch (fallbackErr) {
          if (fallbackErr?.name === 'NotAllowedError') {
            this.autoplayBlocked = true;
            this.isPlaying = false;
            this.isPaused = true;
            this.lastError = 'AUTOPLAY_BLOCKED';
            this._pendingAutoplayUnlock = {
              trackMeta,
              epoch,
              startPositionSec,
              startedAtMs: Date.now() - Math.max(0, Number(startPositionSec) || 0) * 1000,
              loop,
            };
            this._armAutoplayGestureUnlock();
            this._emitState();
            return false;
          }
          this._stopHtmlAudioOnly();
        }
      }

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
        epoch,
        startPositionSec
      );
    }
  }

  async unlockAutoplay() {
    if (!this.autoplayBlocked && !this.isPaused) return this.isPlaying;
    const epoch = this.epoch;
    const pending = this._pendingAutoplayUnlock;

    try {
      if (this.audioContext?.state === 'suspended') {
        await this.audioContext.resume();
      }
    } catch {}

    if (epoch !== this.epoch) return false;

    const targetPos = pending?.startedAtMs
      ? computeSyncedPositionSec({
          positionSec: 0,
          startedAtMs: pending.startedAtMs,
          durationSec: this.currentTrack?.duration_sec || 0,
          loop: Boolean(pending.loop),
        })
      : this.getCurrentTime();

    if (this.mode === 'audio' && this.audioEl) {
      try {
        if (targetPos > 0.2) {
          const dur = this.getDuration();
          this.audioEl.currentTime = dur > 0 ? Math.min(dur, targetPos) : targetPos;
        }
        await this.audioEl.play();
        if (epoch !== this.epoch) return false;
        this.autoplayBlocked = false;
        this.lastError = null;
        this._pendingAutoplayUnlock = null;
        this._clearAutoplayGestureListener();
        this.isPaused = false;
        this.isPlaying = true;
        this._emitState();
        return true;
      } catch {
        return false;
      }
    }

    if (pending?.trackMeta) {
      this.autoplayBlocked = false;
      this.lastError = null;
      this._pendingAutoplayUnlock = null;
      this._clearAutoplayGestureListener();
      return this.playSong(pending.trackMeta, {
        startPositionSec: targetPos,
        loop: Boolean(pending.loop),
      });
    }

    return false;
  }

  async playSong(trackOrUrl, lkRoomOrOpts = null) {
    let lkRoom = null;
    let startPositionSec = 0;
    let startedAtMs = null;
    let loop = false;
    let isPaused = false;
    let remoteStreamActive = false;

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
        if (lkRoomOrOpts.startPositionSec !== undefined) {
          startPositionSec = Number(lkRoomOrOpts.startPositionSec) || 0;
        }
        if (lkRoomOrOpts.startedAtMs !== undefined) {
          startedAtMs = lkRoomOrOpts.startedAtMs;
        }
        if (lkRoomOrOpts.loop !== undefined) {
          loop = Boolean(lkRoomOrOpts.loop);
        }
        if (lkRoomOrOpts.isPaused !== undefined) {
          isPaused = Boolean(lkRoomOrOpts.isPaused);
        }
        if (lkRoomOrOpts.remoteStreamActive !== undefined) {
          remoteStreamActive = Boolean(lkRoomOrOpts.remoteStreamActive);
        }
      }
    }

    await this.stop();
    const epoch = ++this.epoch;
    this.lastError = null;
    this.autoplayBlocked = false;
    this._pendingAutoplayUnlock = null;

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
      this._emitState();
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
        } catch {}
      }
      this._emitState();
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
    const computedStartSec = computeSyncedPositionSec({
      positionSec: startPositionSec,
      startedAtMs,
      durationSec: registeredMeta?.duration_sec || 0,
      isPaused,
      loop,
    });
    this.basePositionSec = computedStartSec;
    this.startedAtMs = Date.now() - computedStartSec * 1000;

    // If LiveKit is already delivering a remote WebRTC room-music stream to this listener,
    // mirror metadata & clock without double-playing a second local audio element.
    if (remoteStreamActive || (!lkRoom?.localParticipant && this._lkRoom?.hasRemoteMusicTrack?.())) {
      this.mode = 'remote';
      this.isPlaying = !isPaused;
      this.isPaused = isPaused;
      this._emitState();
      return true;
    }

    const ctx = this.getContext();
    const wantLiveKitPublish = Boolean(ctx && canPublishMusicToLiveKit(lkRoom));
    if (wantLiveKitPublish && this.synthMasterGain) {
      this.destination = ctx.createMediaStreamDestination();
      this.synthMasterGain.connect(this.destination);
    }

    const started = targetUrl.startsWith('synth://')
      ? await this._startSynthTrack(registeredMeta, epoch, computedStartSec)
      : await this._startHtmlAudioTrack(registeredMeta, epoch, wantLiveKitPublish, {
          startPositionSec: computedStartSec,
          loop,
          isPaused,
        });

    if (!started || epoch !== this.epoch) {
      if (epoch === this.epoch && !this.autoplayBlocked) {
        await this.stop();
      }
      return false;
    }

    if (wantLiveKitPublish && this.destination) {
      const audioTrack = this.destination.stream.getAudioTracks()[0];
      if (audioTrack && canPublishMusicToLiveKit(lkRoom)) {
        try {
          const lp = lkRoom.localParticipant;
          const publication =
            typeof lkRoom.publishRoomMusicTrack === 'function'
              ? await lkRoom.publishRoomMusicTrack(audioTrack, { name: 'room-music' })
              : await lp.publishTrack(audioTrack, {
                  name: 'room-music',
                  source: Track.Source.Unknown,
                });
          if (epoch !== this.epoch) {
            if (typeof lkRoom.unpublishRoomMusicTrack === 'function') {
              await lkRoom.unpublishRoomMusicTrack().catch(() => {});
            } else {
              await Promise.resolve(lp.unpublishTrack?.(publication?.track || audioTrack, true)).catch(() => {});
            }
            try {
              audioTrack.stop();
            } catch {}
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

  /**
   * Synchronizes playback for live broadcasts & late joiners without restarting unchanged tracks
   * unless drift exceeds threshold (smooth playbackRate catch-up for 0.35s-1.8s, seek for >1.8s).
   */
  async syncPlayback({
    action = 'play',
    fileUrl = '',
    title = '',
    artistName = '',
    licenseType = 'royalty_free',
    positionSec = 0,
    startedAtMs = null,
    durationSec = 0,
    isPaused = false,
    loop = false,
    track = null,
    lkRoom = null,
  } = {}) {
    const cleanAction = String(action || 'play').toLowerCase();
    if (cleanAction === 'stop') {
      await this.stop();
      return true;
    }

    const activeLk = lkRoom || this._lkRoom;
    const remoteHasMusic = Boolean(activeLk?.hasRemoteMusicTrack?.());

    if (cleanAction === 'pause') {
      if (Number.isFinite(Number(positionSec)) && Number(positionSec) >= 0) {
        this.seekTo(Number(positionSec));
      }
      this.pause();
      return true;
    }

    const cleanUrl = String(
      fileUrl || track?.audio_url || track?.file_url || this.currentTrack?.audio_url || ''
    ).trim();

    if (!cleanUrl) return false;

    const targetSec = computeSyncedPositionSec({
      positionSec,
      startedAtMs,
      durationSec: durationSec || this.currentTrack?.duration_sec || 0,
      isPaused: cleanAction === 'pause' || isPaused,
      loop,
    });

    const sameTrack =
      this.currentTrack &&
      (this.currentTrack.audio_url === cleanUrl || this.currentTrack.file_url === cleanUrl) &&
      this.mode !== 'idle';

    if (sameTrack) {
      this.startedAtMs = Date.now() - targetSec * 1000;
      this.basePositionSec = targetSec;

      if (this.autoplayBlocked) {
        if (this._pendingAutoplayUnlock) {
          this._pendingAutoplayUnlock.startedAtMs = this.startedAtMs;
          this._pendingAutoplayUnlock.startPositionSec = targetSec;
        }
        return false;
      }

      if (remoteHasMusic && this.mode === 'remote') {
        this.isPaused = Boolean(isPaused);
        this.isPlaying = !this.isPaused;
        this._emitState();
        return true;
      }

      if (this.isPaused && !isPaused) {
        this.seekTo(targetSec);
        return this.resume();
      }

      const drift = targetSec - this.getCurrentTime();
      if (cleanAction === 'seek' || Math.abs(drift) > 1.8) {
        this._clearDriftCorrection();
        this.seekTo(targetSec);
      } else if (Math.abs(drift) > 0.35 && this.mode === 'audio' && this.audioEl) {
        this._clearDriftCorrection();
        try {
          this.audioEl.playbackRate = drift > 0 ? 1.06 : 0.94;
          this._driftTimer = setTimeout(() => {
            this._driftTimer = null;
            if (this.audioEl) {
              try {
                this.audioEl.playbackRate = 1.0;
              } catch {}
            }
          }, 1500);
        } catch {}
      }
      this._emitState();
      return true;
    }

    const trackPayload = track || {
      title: title || tr('music_lib.common.licensed_track', 'Licensed Track'),
      file_url: cleanUrl,
      audio_url: cleanUrl,
      artist_name: artistName || tr('music_lib.common.famo_studio', 'Famo Studio'),
      license_type: licenseType || 'royalty_free',
      duration_sec: durationSec || 60,
    };

    return this.playSong(trackPayload, {
      lkRoom: activeLk,
      startPositionSec: targetSec,
      startedAtMs: Date.now(),
      isPaused,
      loop,
      remoteStreamActive: remoteHasMusic,
    });
  }

  /**
   * Independent SFX playback channel: NEVER overwrites active room music, currentTrack,
   * isPlaying, or onEnded state.
   */
  async playSfx(sfxOrUrl) {
    const url = String(
      sfxOrUrl && typeof sfxOrUrl === 'object'
        ? sfxOrUrl.audio_url || sfxOrUrl.file_url || sfxOrUrl.url || ''
        : sfxOrUrl || ''
    ).trim();

    if (!isLicensedAudioUrl(url)) return false;
    if (typeof window === 'undefined') return false;

    const triggerDuck = (durationMs = 1500) => {
      if (!this.isPlaying) return;
      this._sfxDucked = true;
      this._applyCurrentGain();
      if (this._sfxDuckTimer) clearTimeout(this._sfxDuckTimer);
      this._sfxDuckTimer = setTimeout(() => {
        this._sfxDuckTimer = null;
        this._sfxDucked = false;
        this._applyCurrentGain();
      }, durationMs);
    };

    if (typeof Audio !== 'undefined' && !url.startsWith('synth://')) {
      try {
        const sfxAudio = new Audio(url);
        sfxAudio.volume = Math.min(1, Math.max(0, this.volume));
        this._activeSfxAudios.add(sfxAudio);
        const cleanupSfxEl = () => {
          this._activeSfxAudios.delete(sfxAudio);
          try {
            sfxAudio.onended = null;
            sfxAudio.onerror = null;
            sfxAudio.removeAttribute('src');
            sfxAudio.load();
          } catch {}
        };
        sfxAudio.onended = () => {
          cleanupSfxEl();
          this._sfxDucked = false;
          this._applyCurrentGain();
        };
        sfxAudio.onerror = cleanupSfxEl;
        triggerDuck(2500);
        await sfxAudio.play();
        return true;
      } catch {
        this._sfxDucked = false;
        this._applyCurrentGain();
        // Fall through to WebAudio synth chime on isolated sfxGainNode
      }
    }

    const ctx = this.getContext();
    const sfxOut = this.sfxGainNode || this.synthMasterGain;
    if (!ctx || !sfxOut) return false;
    try {
      if (ctx.state === 'suspended') await ctx.resume();
      triggerDuck(900);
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
        g.connect(sfxOut);
        osc.start(base + idx * 0.09);
        osc.stop(base + idx * 0.09 + 0.48);
      });
      return true;
    } catch {
      return false;
    }
  }

  setVoiceDucked(active) {
    const next = Boolean(active);
    if (this._voiceDucked === next) return;
    this._voiceDucked = next;
    this._applyCurrentGain();
    this._emitState();
  }

  async playSoundboardFx(sfxId, synthFn) {
    if (typeof window === 'undefined' || typeof synthFn !== 'function') return false;
    const ctx = this.getContext();
    if (!ctx) return false;

    if (this.isPlaying) {
      this._sfxDucked = true;
      this._applyCurrentGain();
      if (this._sfxDuckTimer) clearTimeout(this._sfxDuckTimer);
      this._sfxDuckTimer = setTimeout(() => {
        this._sfxDuckTimer = null;
        this._sfxDucked = false;
        this._applyCurrentGain();
      }, 1450);
    }

    const targets = [this.sfxGainNode, this.destination].filter(Boolean);
    return synthFn(sfxId, {
      audioContext: ctx,
      destinations: targets,
      volume: Math.max(0.15, Math.min(1, Number(this.volume) || 0.85)),
    });
  }

  setDucked(ducked, duckRatio = 0.28) {
    const nextDucked = Boolean(ducked);
    const nextRatio = Math.max(0.05, Math.min(1, Number(duckRatio) || 0.28));
    if (this._voiceDucked === nextDucked && this._voiceDuckRatio === nextRatio) return;
    this._voiceDucked = nextDucked;
    this._voiceDuckRatio = nextRatio;
    this._applyCurrentGain();
    this._emitState();
  }

  unbindSpeakingDucking() {
    if (this._duckReleaseTimer) {
      clearTimeout(this._duckReleaseTimer);
      this._duckReleaseTimer = null;
    }
    if (this._duckUnbind) {
      this._duckUnbind();
      this._duckUnbind = null;
    }
    this._lkRoom = null;
    this.setDucked(false);
  }

  bindSpeakingDucking(lkRoom, { duckRatio = 0.28, releaseDelayMs = 600 } = {}) {
    this.unbindSpeakingDucking();
    if (!lkRoom || typeof lkRoom.on !== 'function') return () => {};
    this._lkRoom = lkRoom;

    const evaluateSpeakers = (speakersArg = null) => {
      const speakers = Array.isArray(speakersArg)
        ? speakersArg
        : Array.isArray(lkRoom.activeSpeakers)
          ? lkRoom.activeSpeakers
          : [];
      const lp = lkRoom.localParticipant;
      const localMicActive = Boolean(
        lp?.isMicrophoneEnabled &&
          lp?.getTrackPublication?.(Track.Source.Microphone)?.isMuted === false &&
          lp?.isSpeaking
      );
      const someoneSpeaking = localMicActive || speakers.length > 0;

      if (someoneSpeaking) {
        if (this._duckReleaseTimer) {
          clearTimeout(this._duckReleaseTimer);
          this._duckReleaseTimer = null;
        }
        this.setDucked(true, duckRatio);
      } else if (this._voiceDucked && !this._duckReleaseTimer) {
        this._duckReleaseTimer = setTimeout(() => {
          this._duckReleaseTimer = null;
          this.setDucked(false, duckRatio);
        }, releaseDelayMs);
      }
    };

    const onSpeakersChanged = (speakers) => evaluateSpeakers(speakers);
    const onMuteChange = () => evaluateSpeakers();

    lkRoom.on(RoomEvent.ActiveSpeakersChanged, onSpeakersChanged);
    lkRoom.on(RoomEvent.TrackMuted, onMuteChange);
    lkRoom.on(RoomEvent.TrackUnmuted, onMuteChange);
    lkRoom.on(RoomEvent.LocalTrackPublished, onMuteChange);
    lkRoom.on(RoomEvent.LocalTrackUnpublished, onMuteChange);

    this._duckUnbind = () => {
      lkRoom.off?.(RoomEvent.ActiveSpeakersChanged, onSpeakersChanged);
      lkRoom.off?.(RoomEvent.TrackMuted, onMuteChange);
      lkRoom.off?.(RoomEvent.TrackUnmuted, onMuteChange);
      lkRoom.off?.(RoomEvent.LocalTrackPublished, onMuteChange);
      lkRoom.off?.(RoomEvent.LocalTrackUnpublished, onMuteChange);
    };

    return () => this.unbindSpeakingDucking();
  }

  pause() {
    if (this.isPaused && !this.isPlaying) return;

    if (this.mode === 'audio' && this.audioEl) {
      try {
        this.audioEl.pause();
      } catch {}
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

    this.basePositionSec = this.getCurrentTime();
    this.isPaused = true;
    this.isPlaying = false;
    this._emitState();
  }

  async resume() {
    if (this.autoplayBlocked) {
      return this.unlockAutoplay();
    }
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
      } catch (err) {
        if (err?.name === 'NotAllowedError') {
          this.autoplayBlocked = true;
          this.lastError = 'AUTOPLAY_BLOCKED';
          this._armAutoplayGestureUnlock();
          this._emitState();
        }
        return false;
      }
    } else if (this.mode === 'synth') {
      if (this.audioContext?.state === 'suspended') {
        try {
          await this.audioContext.resume();
        } catch {}
      }
      if (epoch !== this.epoch) return false;
      this._applyCurrentGain();
      this._synthStartWallMs = Date.now();
    } else if (this.mode === 'remote') {
      // Remote stream resume tracks UI state
    } else {
      return false;
    }

    this.startedAtMs = Date.now() - this.basePositionSec * 1000;
    this.isPaused = false;
    this.isPlaying = true;
    this._emitState();
    return true;
  }

  async stop() {
    ++this.epoch;
    const prevUnpublish = this._unpublishPromise;
    const publication = this.publication;
    const participant = this.participant;
    this.publication = null;
    this.participant = null;

    this._clearAutoplayGestureListener();
    this.autoplayBlocked = false;
    this._pendingAutoplayUnlock = null;

    this._stopSynthLoopOnly();
    this._stopHtmlAudioOnly();
    this._detachStreamDestination();

    if (this.synthMasterGain && this.audioContext && this.audioContext.state !== 'closed') {
      try {
        this.synthMasterGain.gain.cancelScheduledValues(this.audioContext.currentTime);
        this.synthMasterGain.gain.value = this._effectiveGainValue();
      } catch {}
    }

    this.mode = 'idle';
    this.isPlaying = false;
    this.isPaused = false;
    this.startedAtMs = 0;
    this.basePositionSec = 0;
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
    this._emitState();
    await unpublishTask;
  }

  setVolume(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return;
    const normalized = numeric > 1 ? Math.min(1, numeric / 100) : Math.max(0, Math.min(1, numeric));
    this.volume = normalized;
    this._applyCurrentGain();
    this._emitState();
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
    if (this.mode === 'remote') {
      if (this.isPaused) return this.basePositionSec;
      if (!this.isPlaying) return 0;
      const dur = this.getDuration();
      const elapsed = Math.max(0, (Date.now() - this.startedAtMs) / 1000);
      return dur > 0 ? Math.min(dur, elapsed) : elapsed;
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
    const dur = this.getDuration();
    const clamped = dur > 0 ? Math.min(dur, target) : target;
    this.basePositionSec = clamped;
    this.startedAtMs = Date.now() - clamped * 1000;

    if (this.mode === 'audio' && this.audioEl) {
      try {
        this.audioEl.currentTime = clamped;
      } catch {}
    } else if (this.mode === 'synth') {
      this._synthOffsetSec = Math.min(this._synthDurationSec, clamped);
      this._synthStartWallMs = Date.now();
    }
    this._emitState();
  }

  cleanup() {
    this.onEnded = null;
    this.unbindSpeakingDucking();
    this._stopActiveSfx();
    void this.stop();
    this.currentTrack = null;

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      this.synthMasterGain = null;
      this.sfxGainNode = null;
      if (ctx.state !== 'closed') {
        Promise.resolve(ctx.close()).catch(() => {});
      }
    }
    this._emitState();
  }

  destroy() {
    this.cleanup();
  }
}

export const CopyrightSafeRoomMusicPlayer = RoomMusicPlayer;
export const roomMusicPlayer = new RoomMusicPlayer();
export default roomMusicPlayer;
