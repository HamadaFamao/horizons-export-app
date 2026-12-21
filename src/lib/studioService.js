import i18n from '@/i18n';
import { supabase } from '@/lib/supabaseClient';
import { extensionForMime } from '@/lib/mediaProcessing';

/** Public-read bucket for post media (path: `<uid>/<timestamp>-<rand>.<ext>` or `<uid>/posters/<file>.jpg`). */
export const POST_MEDIA_BUCKET = 'posts';

export const MAX_CAPTION_LENGTH = 2200;
export const MAX_HASHTAGS = 30;
export const MAX_TEXT_OVERLAYS = 10;
export const MAX_STANDARD_VIDEO_SECONDS = 1800;
export const MAX_SHORT_VIDEO_SECONDS = 60;
export const MAX_STANDARD_VIDEO_BYTES = 500 * 1024 * 1024;
export const TUS_CHUNK_THRESHOLD_BYTES = 6 * 1024 * 1024;
export const TUS_CHUNK_SIZE_BYTES = 6 * 1024 * 1024;
export const VISIBILITY_OPTIONS = ['public', 'friends', 'followers', 'private'];
export const CONTENT_KIND_OPTIONS = ['moment', 'story'];

export function getMaxVideoDurationSeconds(contentKind = null) {
  return contentKind === 'moment' || contentKind === 'story'
    ? MAX_SHORT_VIDEO_SECONDS
    : MAX_STANDARD_VIDEO_SECONDS;
}

/** Backend `create_post` accepts `p_original_audio` (Phase 4 migration + #118 compat patch). */
export const POST_SUPPORTS_ORIGINAL_AUDIO = true;

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LICENSE_TYPE_KEYS = {
  platform_original: 'studio_ai.service.license_platform_original',
  royalty_free: 'studio_ai.service.license_royalty_free',
  cc0: 'studio_ai.service.license_cc0',
  cc_by: 'studio_ai.service.license_cc_by',
  commercial_licensed: 'studio_ai.service.license_commercial',
  user_uploaded: 'studio_ai.service.license_user_uploaded',
  community: 'studio_ai.service.license_community',
};

export const LICENSE_TYPE_LABELS = {
  platform_original: {
    get en() { return i18n.t('studio_ai.service.license_platform_original', { lng: 'en' }); },
    get ar() { return i18n.t('studio_ai.service.license_platform_original', { lng: 'ar' }); },
  },
  royalty_free: {
    get en() { return i18n.t('studio_ai.service.license_royalty_free', { lng: 'en' }); },
    get ar() { return i18n.t('studio_ai.service.license_royalty_free', { lng: 'ar' }); },
  },
  cc0: {
    get en() { return i18n.t('studio_ai.service.license_cc0', { lng: 'en' }); },
    get ar() { return i18n.t('studio_ai.service.license_cc0', { lng: 'ar' }); },
  },
  cc_by: {
    get en() { return i18n.t('studio_ai.service.license_cc_by', { lng: 'en' }); },
    get ar() { return i18n.t('studio_ai.service.license_cc_by', { lng: 'ar' }); },
  },
  commercial_licensed: {
    get en() { return i18n.t('studio_ai.service.license_commercial', { lng: 'en' }); },
    get ar() { return i18n.t('studio_ai.service.license_commercial', { lng: 'ar' }); },
  },
  user_uploaded: {
    get en() { return i18n.t('studio_ai.service.license_user_uploaded', { lng: 'en' }); },
    get ar() { return i18n.t('studio_ai.service.license_user_uploaded', { lng: 'ar' }); },
  },
};

const AUDIO_CATEGORY_DEFS = [
  'all',
  'community',
  'chill',
  'arabic',
  'upbeat',
  'gaming',
  'ambient',
];

export const POST_AUDIO_CATEGORIES = AUDIO_CATEGORY_DEFS.map((id) => ({
  id,
  get label() {
    return i18n.t(`studio_ai.service.cat_${id}`);
  },
  get labelAr() {
    return i18n.t(`studio_ai.service.cat_${id}`, { lng: 'ar' });
  },
}));

export function licenseLabel(licenseType, forceAr = undefined) {
  const key = LICENSE_TYPE_KEYS[licenseType];
  const opts = forceAr === true ? { lng: 'ar' } : undefined;
  if (key) return i18n.t(key, opts);
  return licenseType || i18n.t('studio_ai.service.license_default', opts);
}

export class UploadAbortedError extends Error {
  constructor() {
    super('upload_aborted');
    this.name = 'UploadAbortedError';
  }
}

function randomToken() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(5);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(36).slice(2, 12);
}

export function newRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(16)}-${randomToken()}-${randomToken()}`;
}

export function buildStoragePath(userId, mime, suffix = '') {
  const ext = extensionForMime(mime);
  return `${userId}/${Date.now()}-${randomToken()}${suffix}.${ext}`;
}

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(String(str || ''));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

async function uploadToPostBucketTus({ blob, path, contentType, token, onProgress, signal }) {
  const totalSize = Number(blob?.size || 0);
  const endpoint = `${SUPABASE_URL}/storage/v1/upload/resumable`;
  const resolvedMime = contentType || blob.type || 'application/octet-stream';
  const metadataHeader = [
    `bucketName ${toBase64Utf8(POST_MEDIA_BUCKET)}`,
    `objectName ${toBase64Utf8(path)}`,
    `contentType ${toBase64Utf8(resolvedMime)}`,
    `cacheControl ${toBase64Utf8('31536000')}`,
  ].join(',');

  const createRes = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: SUPABASE_ANON_KEY,
      'Tus-Resumable': '1.0.0',
      'Upload-Length': String(totalSize),
      'Upload-Metadata': metadataHeader,
      'x-upsert': 'false',
    },
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    const err = new Error(errText || `tus_init_failed_${createRes.status}`);
    err.status = createRes.status;
    throw err;
  }

  const rawLocation = createRes.headers.get('Location') || createRes.headers.get('location');
  if (!rawLocation) {
    throw new Error('tus_location_missing');
  }
  const uploadUrl = /^https?:\/\//i.test(rawLocation)
    ? rawLocation
    : `${SUPABASE_URL}${rawLocation.startsWith('/') ? '' : '/'}${rawLocation}`;

  let offset = 0;
  while (offset < totalSize) {
    if (signal?.aborted) throw new UploadAbortedError();
    const end = Math.min(totalSize, offset + TUS_CHUNK_SIZE_BYTES);
    const chunk = blob.slice(offset, end);

    let chunkOk = false;
    let lastErr = null;
    for (let attempt = 0; attempt < 3 && !chunkOk; attempt += 1) {
      if (signal?.aborted) throw new UploadAbortedError();
      try {
        const patchRes = await fetch(uploadUrl, {
          method: 'PATCH',
          signal,
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: SUPABASE_ANON_KEY,
            'Tus-Resumable': '1.0.0',
            'Upload-Offset': String(offset),
            'Content-Type': 'application/offset+octet-stream',
          },
          body: chunk,
        });

        if (!patchRes.ok) {
          const msg = await patchRes.text().catch(() => '');
          const err = new Error(msg || `tus_patch_failed_${patchRes.status}`);
          err.status = patchRes.status;
          throw err;
        }

        const nextHeader = patchRes.headers.get('Upload-Offset') || patchRes.headers.get('upload-offset');
        const nextOffset = nextHeader ? Number(nextHeader) : end;
        offset = Number.isFinite(nextOffset) && nextOffset > offset ? nextOffset : end;
        chunkOk = true;
        onProgress?.(Math.min(1, offset / Math.max(1, totalSize)));
      } catch (err) {
        if (err?.name === 'AbortError' || err instanceof UploadAbortedError || signal?.aborted) {
          throw new UploadAbortedError();
        }
        lastErr = err;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }

    if (!chunkOk) {
      throw lastErr || new Error('tus_chunk_upload_failed');
    }
  }
}

/**
 * Upload a Blob/File to Supabase Storage with progress + cancel support.
 * Uses TUS 1.0.0 Resumable Upload for files > 6 MB (long episodes / HD video),
 * falling back to standard XHR for smaller assets.
 * @returns {Promise<{path: string, publicUrl: string}>}
 */
export async function uploadToPostBucket({ blob, path, contentType, onProgress, signal }) {
  if (signal?.aborted) throw new UploadAbortedError();
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) throw new Error('not_authenticated');

  if (Number(blob?.size || 0) > TUS_CHUNK_THRESHOLD_BYTES) {
    try {
      await uploadToPostBucketTus({ blob, path, contentType, token, onProgress, signal });
      const { data } = supabase.storage.from(POST_MEDIA_BUCKET).getPublicUrl(path);
      return { path, publicUrl: data?.publicUrl || '' };
    } catch (tusErr) {
      if (tusErr instanceof UploadAbortedError || signal?.aborted) throw tusErr;
      if (Number(blob?.size || 0) > 100 * 1024 * 1024) {
        throw tusErr;
      }
      // Fall back to direct XHR only for medium files if TUS endpoint rejects preflight
    }
  }

  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  const url = `${SUPABASE_URL}/storage/v1/object/${POST_MEDIA_BUCKET}/${encodedPath}`;

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const cleanup = () => signal?.removeEventListener('abort', onAbort);

    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', 'max-age=31536000');
    xhr.setRequestHeader('Content-Type', contentType || blob.type || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        if (onProgress) onProgress(1);
        resolve();
      } else {
        let message = `upload_failed_${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          message = parsed?.message || parsed?.error || message;
        } catch {
          /* keep default message */
        }
        const error = new Error(message);
        error.status = xhr.status;
        reject(error);
      }
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('network_error'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new UploadAbortedError());
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new Error('network_error'));
    };

    signal?.addEventListener('abort', onAbort);
    xhr.send(blob);
  });

  const { data } = supabase.storage.from(POST_MEDIA_BUCKET).getPublicUrl(path);
  return { path, publicUrl: data?.publicUrl || '' };
}

/** Best-effort cleanup of an orphaned upload. */
export async function removePostMedia(paths) {
  const list = (paths || []).filter(Boolean);
  if (!list.length) return;
  try {
    await supabase.storage.from(POST_MEDIA_BUCKET).remove(list);
  } catch {
    /* ignore */
  }
}

const HASHTAG_REGEX = /(^|[\s(])#([\p{L}\p{N}_]{1,50})/gu;

export function extractHashtags(caption) {
  const found = [];
  const seen = new Set();
  const text = String(caption || '');
  let match = HASHTAG_REGEX.exec(text);
  while (match) {
    const tag = match[2].toLowerCase();
    if (!seen.has(tag) && found.length < MAX_HASHTAGS) {
      seen.add(tag);
      found.push(tag);
    }
    match = HASHTAG_REGEX.exec(text);
  }
  HASHTAG_REGEX.lastIndex = 0;
  return found;
}

const round3 = (n) => Math.round(Number(n) * 1000) / 1000;
const clamp01 = (n) => Math.min(1, Math.max(0, Number(n) || 0));

export function normalizeOverlays(overlays) {
  return (overlays || [])
    .filter((o) => {
      if (o?.kind === 'source_post' && Number(o?.targetPostId) > 0) return true;
      if (o?.kind === 'comment_reply' && Number(o?.targetPostId) > 0 && o?.targetCommentId) return true;
      return Boolean(String(o?.text || '').trim());
    })
    .slice(0, MAX_TEXT_OVERLAYS)
    .map((o) => {
      const base = {
        id: String(o.id),
        text: String(o.text || '').trim().slice(0, 180) || '@Famo',
        x: round3(clamp01(o.x)),
        y: round3(clamp01(o.y)),
        size:
          typeof o.size === 'string'
            ? o.size
            : round3(Math.min(0.15, Math.max(0.03, Number(o.size) || 0.06))),
        color: /^#[0-9a-f]{6}$/i.test(o.color || '') ? o.color : '#ffffff',
        bold: o.bold !== false,
        bg: Boolean(o.bg),
        ...(o.stylePreset ? { stylePreset: String(o.stylePreset).slice(0, 24) } : {}),
      };

      if (o.kind === 'source_post' || o.kind === 'comment_reply') {
        return {
          ...base,
          kind: o.kind,
          targetPostId: Number(o.targetPostId) || 0,
          ...(o.targetCommentId ? { targetCommentId: String(o.targetCommentId) } : {}),
          ...(o.authorName ? { authorName: String(o.authorName).slice(0, 60) } : {}),
          ...(o.authorAvatar ? { authorAvatar: String(o.authorAvatar).slice(0, 400) } : {}),
          ...(o.commentText ? { commentText: String(o.commentText).slice(0, 200) } : {}),
          ...(o.thumbnailUrl ? { thumbnailUrl: String(o.thumbnailUrl).slice(0, 400) } : {}),
          ...(o.layout ? { layout: String(o.layout).slice(0, 24) } : {}),
          ...(Number.isFinite(Number(o.w)) ? { w: round3(clamp01(o.w)) } : {}),
          ...(Number.isFinite(Number(o.h)) ? { h: round3(clamp01(o.h)) } : {}),
          ...(o.bakedInVideo !== undefined ? { bakedInVideo: Boolean(o.bakedInVideo) } : {}),
        };
      }

      return base;
    });
}

export function isBusinessProfile(profile) {
  return Boolean(
    profile?.is_business === true ||
      profile?.account_type === 'business' ||
      profile?.settings?.is_business === true
  );
}

/** Returns an ISO 3166-1 alpha-2 country code from the profile, or null (backend then decides). */
export function resolveCountryCode(profile) {
  const candidates = [
    profile?.country_code,
    profile?.living_in_code,
    profile?.living_in_country_code,
    profile?.from_code,
    profile?.from_country_code,
    profile?.country,
  ];
  for (const candidate of candidates) {
    const code = String(candidate || '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(code)) return code;
  }
  return null;
}

export function resolveLanguageCode(i18nLanguage) {
  const code = String(i18nLanguage || 'en').toLowerCase().split('-')[0];
  return /^[a-z]{2,3}$/.test(code) ? code : 'en';
}

/**
 * Publishes a post through RPC `create_post` (supports `'photo'`, `'video'`, `'text'` +
 * `'public'`, `'friends'`, `'followers'`, `'private'`).
 * @returns {Promise<{success: boolean, postId: number|string|null, error: string|null}>}
 */
export async function createPost(input) {
  const rawType = String(input.type || 'photo').toLowerCase().trim();
  const safeType = rawType === 'image' ? 'photo' : ['photo', 'video', 'text'].includes(rawType) ? rawType : 'photo';
  const isText = safeType === 'text';
  const isVideo = safeType === 'video';
  const rawKind = input.contentKind ? String(input.contentKind).toLowerCase().trim() : null;
  const safeContentKind = !isText && CONTENT_KIND_OPTIONS.includes(rawKind) ? rawKind : null;
  const maxVideoSec = getMaxVideoDurationSeconds(safeContentKind);

  if (isVideo && input.durationSeconds != null && Number(input.durationSeconds) > maxVideoSec + 2) {
    return {
      success: false,
      postId: null,
      error:
        safeContentKind === 'moment' || safeContentKind === 'story'
          ? i18n.t('studio_ai.service.err_short_duration_limit', { minutes: Math.round(maxVideoSec / 60) })
          : i18n.t('studio_ai.service.err_long_duration_limit', { minutes: Math.round(maxVideoSec / 60) }),
    };
  }

  const normalizedOverlays = !isText && input.textOverlays?.length ? normalizeOverlays(input.textOverlays) : null;
  const validTrackId = !isText && UUID_REGEX.test(String(input.audioTrackId || '')) ? String(input.audioTrackId) : null;

  const baseArgs = {
    p_type: safeType,
    p_caption: String(input.caption || '').slice(0, MAX_CAPTION_LENGTH),
    p_media_url: isText ? null : input.mediaUrl || null,
    p_thumbnail_url: isText ? null : input.thumbnailUrl || null,
    p_visibility: VISIBILITY_OPTIONS.includes(input.visibility) ? input.visibility : 'public',
    p_duration_seconds:
      !isText && input.durationSeconds != null
        ? round3(Math.min(maxVideoSec, Math.max(0.1, Number(input.durationSeconds))))
        : null,
    p_audio_track_id: validTrackId,
    p_audio_volume: validTrackId ? round3(clamp01(input.audioVolume ?? 1)) : 1,
    p_hashtags: input.hashtags?.length ? input.hashtags : extractHashtags(input.caption),
    p_language: input.language || null,
    p_country_code: input.countryCode || null,
    p_filter_preset:
      !isText && input.filterPreset && input.filterPreset !== 'none' ? input.filterPreset : null,
    p_text_overlays: normalizedOverlays?.length ? normalizedOverlays : null,
    p_trim_start_sec: isVideo && input.trimStartSec != null ? round3(input.trimStartSec) : null,
    p_trim_end_sec: isVideo && input.trimEndSec != null ? round3(input.trimEndSec) : null,
    p_request_id: input.requestId || newRequestId(),
    p_original_audio: validTrackId ? input.originalAudio !== false : true,
  };

  const rawBizId = String(input.businessPageId || '').trim();
  const safeBusinessPageId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawBizId)
    ? rawBizId
    : null;

  const extendedArgs = {
    ...baseArgs,
    ...(safeContentKind ? { p_content_kind: safeContentKind } : {}),
    ...(input.expiresAt ? { p_expires_at: input.expiresAt } : {}),
    ...(safeBusinessPageId ? { p_business_page_id: safeBusinessPageId } : {}),
    ...(input.scheduledAt ? { p_scheduled_at: input.scheduledAt } : {}),
  };

  let { data, error } = await supabase.rpc('create_post', extendedArgs);
  if (error && (safeContentKind || input.expiresAt || safeBusinessPageId || input.scheduledAt) && /p_content_kind|p_expires_at|p_business_page_id|p_scheduled_at|function public\.create_post/i.test(error.message || '')) {
    const retry = await supabase.rpc('create_post', baseArgs);
    data = retry.data;
    error = retry.error;
  }
  if (error) return { success: false, postId: null, error: error.message || 'rpc_error' };
  const payload = Array.isArray(data) ? data[0] : data;
  if (!payload || payload.success === false) {
    return { success: false, postId: null, error: payload?.error || 'create_failed' };
  }
  return {
    success: true,
    postId: payload.post_id ?? payload.id ?? null,
    scheduledAt: payload.scheduled_at ?? null,
    error: null,
  };
}

/**
 * Persists creative enhancements (licensed music, filter, overlays, duration, trim)
 * on a Moment published via `publish_moment_video_once`.
 */
export async function updateMomentCreativeMeta({
  postId,
  audioTrackId = null,
  filterPreset = 'none',
  textOverlays = [],
  durationSeconds = null,
  trimStartSec = null,
  trimEndSec = null,
}) {
  if (!postId) return { success: false, error: 'missing_post_id' };
  const normalizedOverlays = textOverlays?.length ? normalizeOverlays(textOverlays) : [];
  const validTrackId = UUID_REGEX.test(String(audioTrackId || '')) ? String(audioTrackId) : null;
  try {
    const { data, error } = await supabase.rpc('update_my_moment_creative_meta', {
      p_post_id: Number(postId),
      p_audio_track_id: validTrackId,
      p_filter_preset: filterPreset && filterPreset !== 'none' ? filterPreset : 'none',
      p_text_overlays: normalizedOverlays,
      p_duration_seconds: durationSeconds != null ? round3(durationSeconds) : null,
      p_trim_start_sec: trimStartSec != null ? round3(trimStartSec) : null,
      p_trim_end_sec: trimEndSec != null ? round3(trimEndSec) : null,
    });
    if (error) return { success: false, error: error.message };
    return { success: true, data };
  } catch (err) {
    return { success: false, error: err?.message || 'update_meta_failed' };
  }
}

/**
 * Server-side posting capabilities (business flag, ban, hourly quota).
 */
export async function getMyPostCapabilities() {
  const fallback = { isBusiness: null, postingBanned: false, postsLastHour: 0, maxPerHour: null };
  try {
    const { data, error } = await supabase.rpc('get_my_post_capabilities');
    if (error || !data || typeof data !== 'object') return fallback;
    const payload = Array.isArray(data) ? data[0] : data;
    return {
      isBusiness: typeof payload.is_business === 'boolean' ? payload.is_business : null,
      postingBanned: payload.posting_banned === true,
      postsLastHour: Number(payload.posts_last_hour) || 0,
      maxPerHour: Number.isFinite(Number(payload.max_per_hour)) ? Number(payload.max_per_hour) : null,
    };
  } catch {
    return fallback;
  }
}

/* -------------------------------------------------------------------------- */
/* Self-contained Licensed Post Audio Catalog + Procedural Synth + Preview    */
/* -------------------------------------------------------------------------- */

function normalizePostTrack(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  if (!UUID_REGEX.test(id)) return null;
  if (raw.is_muted_dmca === true || raw.is_active === false) return null;
  if (raw.allowed_in_posts === false) return null;
  const audioUrl = String(raw.audio_url || raw.file_url || '').trim();
  const playable = /^(synth:\/\/|https?:\/\/|\/sounds\/)/i.test(audioUrl);
  return {
    id,
    title: raw.title || i18n.t('studio_ai.service.default_track_title'),
    title_ar: raw.title_ar || null,
    artist_name: raw.artist_name || 'Famo',
    original_source: raw.original_source || null,
    category: raw.category || null,
    visibility: raw.visibility || 'global',
    audio_url: playable ? audioUrl : '',
    cover_url: raw.cover_url || null,
    duration_sec: Number(raw.duration_sec) || 60,
    license_type: raw.license_type || 'royalty_free',
    copyright_holder: raw.copyright_holder || null,
    attribution_text: raw.attribution_text || null,
    license_reference_url: raw.license_reference_url || null,
    allowed_for_commercial: raw.allowed_for_commercial !== false,
    uploaded_by: raw.uploaded_by || null,
    publisher_name: raw.publisher_name || null,
    publisher_username: raw.publisher_username || null,
    publisher_avatar: raw.publisher_avatar || null,
    save_count: Number(raw.save_count) || 0,
    is_saved_by_me: Boolean(raw.is_saved_by_me),
  };
}

/**
 * Lists licensed tracks approved for posts (RPC `list_post_audio_tracks`).
 * @returns {Promise<{tracks: object[], error: Error|null}>}
 */
export async function listPostAudioTracks({ search = '', category = 'all', commercialOnly = false } = {}) {
  const trimmedSearch = String(search || '').trim();
  const { data, error } = await supabase.rpc('list_post_audio_tracks', {
    p_search: trimmedSearch || null,
    p_category: category && category !== 'all' ? category : null,
    p_commercial_only: Boolean(commercialOnly),
  });
  if (error) return { tracks: [], error };
  const rows = Array.isArray(data) ? data : [];
  const tracks = rows
    .map(normalizePostTrack)
    .filter(Boolean)
    .filter((track) => !commercialOnly || track.allowed_for_commercial);
  return { tracks, error: null };
}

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
};

export function resolveSynthPreset(synthUrl) {
  const slug = String(synthUrl || '')
    .replace(/^synth:\/\//i, '')
    .trim()
    .toLowerCase();
  if (SYNTH_PRESETS[slug]) return SYNTH_PRESETS[slug];
  if (/oriental|arabic|oud|hijaz|east/.test(slug)) return SYNTH_PRESETS['oriental-nights'];
  if (/upbeat|party|dance|pop|club/.test(slug)) return SYNTH_PRESETS['upbeat-party'];
  if (/game|gaming|cyber|pulse|arcade|pk/.test(slug)) return SYNTH_PRESETS['gaming-pulse'];
  return SYNTH_PRESETS['chill-oasis'];
}

function getAudioContextConstructor() {
  if (typeof window === 'undefined') return null;
  return window.AudioContext || window.webkitAudioContext || null;
}

function scheduleSynthStepAt(ctx, master, preset, stepIdx, startAt) {
  const stepSec = preset.stepMs / 1000;
  if (stepIdx % 8 === 0) {
    const chord = preset.chords[Math.floor(stepIdx / 8) % preset.chords.length];
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(preset.filterCutoff * 0.75, startAt);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, startAt);
    padGain.gain.linearRampToValueAtTime(0.075, startAt + 0.18);
    padGain.gain.exponentialRampToValueAtTime(0.0008, startAt + stepSec * 7.8);

    padFilter.connect(padGain);
    padGain.connect(master);

    chord.forEach((midiNote) => {
      const osc = ctx.createOscillator();
      osc.type = preset.padWave;
      osc.frequency.setValueAtTime(midiToFreq(midiNote), startAt);
      osc.connect(padFilter);
      osc.start(startAt);
      osc.stop(startAt + stepSec * 7.9);
    });
  }

  const noteMidi = preset.melody[stepIdx % preset.melody.length];
  if (noteMidi !== null && noteMidi !== undefined) {
    const leadFilter = ctx.createBiquadFilter();
    leadFilter.type = 'lowpass';
    leadFilter.frequency.setValueAtTime(preset.filterCutoff, startAt);
    leadFilter.frequency.exponentialRampToValueAtTime(
      Math.max(380, preset.filterCutoff * 0.35),
      startAt + stepSec * 1.4
    );

    const leadGain = ctx.createGain();
    leadGain.gain.setValueAtTime(0.0001, startAt);
    leadGain.gain.linearRampToValueAtTime(0.11, startAt + 0.015);
    leadGain.gain.exponentialRampToValueAtTime(0.0008, startAt + stepSec * 1.5);

    const osc = ctx.createOscillator();
    osc.type = preset.leadWave;
    osc.frequency.setValueAtTime(midiToFreq(noteMidi), startAt);

    osc.connect(leadFilter);
    leadFilter.connect(leadGain);
    leadGain.connect(master);

    osc.start(startAt);
    osc.stop(startAt + stepSec * 1.55);
  }
}

class LicensedPostAudioEngine {
  constructor() {
    this.audioEl = null;
    this.synthCtx = null;
    this.synthMasterGain = null;
    this.synthTimer = null;
    this.mode = 'idle';
    this.isPlaying = false;
    this.isPaused = false;
    this.volume = 0.85;
    this.currentTrack = null;
    this.onEnded = null;
    this._synthStartWallMs = 0;
    this._synthOffsetSec = 0;
    this._synthDurationSec = 60;
    this._synthStep = 0;
  }

  _ensureSynthContext() {
    const Ctx = getAudioContextConstructor();
    if (!Ctx) return null;
    if (!this.synthCtx || this.synthCtx.state === 'closed') {
      this.synthCtx = new Ctx();
      this.synthMasterGain = this.synthCtx.createGain();
      this.synthMasterGain.gain.value = this.volume;
      this.synthMasterGain.connect(this.synthCtx.destination);
    }
    return this.synthCtx;
  }

  _stopSynthLoopOnly() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }

  _stopHtmlAudioOnly() {
    if (this.audioEl) {
      try {
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
        this.audioEl.pause();
        this.audioEl.removeAttribute('src');
        this.audioEl.load();
      } catch {
        /* ignore */
      }
      this.audioEl = null;
    }
  }

  async _startSynthTrack(trackMeta) {
    const ctx = this._ensureSynthContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        /* wait for user gesture */
      }
    }

    const preset = resolveSynthPreset(trackMeta.audio_url);
    this._synthDurationSec = Math.max(8, Number(trackMeta.duration_sec) || 60);
    this._synthOffsetSec = 0;
    this._synthStartWallMs = Date.now();
    this._synthStep = 0;
    this.mode = 'synth';
    this.isPlaying = true;
    this.isPaused = false;

    if (this.synthMasterGain) {
      this.synthMasterGain.gain.value = this.volume;
    }

    if (ctx.state === 'running') {
      scheduleSynthStepAt(ctx, this.synthMasterGain, preset, this._synthStep++, ctx.currentTime);
    }
    this.synthTimer = setInterval(() => {
      if (!this.isPlaying || this.isPaused) return;
      const elapsed = this.getCurrentTime();
      if (elapsed >= this._synthDurationSec) {
        const cb = this.onEnded;
        this.stop();
        if (typeof cb === 'function') {
          try {
            cb();
          } catch {
            /* ignore */
          }
        }
        return;
      }
      if (this.synthCtx && this.synthCtx.state === 'running' && !this.isPaused) {
        scheduleSynthStepAt(
          this.synthCtx,
          this.synthMasterGain,
          preset,
          this._synthStep++,
          this.synthCtx.currentTime
        );
      }
    }, preset.stepMs);

    return true;
  }

  async _startHtmlAudioTrack(trackMeta) {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
    const audio = new Audio();
    audio.preload = 'auto';
    audio.crossOrigin = 'anonymous';
    audio.volume = this.volume;
    audio.src = trackMeta.audio_url;

    audio.onended = () => {
      this.isPlaying = false;
      this.isPaused = false;
      const cb = this.onEnded;
      if (typeof cb === 'function') {
        try {
          cb();
        } catch {
          /* ignore */
        }
      }
    };

    this.audioEl = audio;
    this.mode = 'audio';
    try {
      await audio.play();
      this.isPlaying = true;
      this.isPaused = false;
      return true;
    } catch {
      this._stopHtmlAudioOnly();
      return this._startSynthTrack({
        ...trackMeta,
        audio_url: `synth://${trackMeta.category || 'chill-oasis'}`,
      });
    }
  }

  async playTrack(trackOrUrl) {
    this._stopSynthLoopOnly();
    this._stopHtmlAudioOnly();
    this.isPlaying = false;
    this.isPaused = false;

    const obj = trackOrUrl && typeof trackOrUrl === 'object' ? trackOrUrl : null;
    const url = String(obj ? obj.audio_url || obj.audioUrl || obj.file_url || '' : trackOrUrl || '').trim();
    if (!url || !/^(synth:\/\/|https?:\/\/|\/sounds\/)/i.test(url)) return false;

    const meta = {
      title: obj?.title || i18n.t('studio_ai.service.default_track_title'),
      category: obj?.category || 'chill',
      audio_url: url,
      duration_sec: Math.max(4, Number(obj?.duration_sec) || 60),
    };
    this.currentTrack = meta;

    if (/^synth:\/\//i.test(url)) {
      return this._startSynthTrack(meta);
    }
    return this._startHtmlAudioTrack(meta);
  }

  pause() {
    if (!this.isPlaying || this.isPaused) return;
    if (this.mode === 'audio' && this.audioEl) {
      try {
        this.audioEl.pause();
      } catch {
        /* ignore */
      }
    } else if (this.mode === 'synth') {
      this._synthOffsetSec = this.getCurrentTime();
    }
    this.isPaused = true;
    this.isPlaying = false;
  }

  resume() {
    if (!this.isPaused) return;
    if (this.mode === 'audio' && this.audioEl) {
      this.audioEl.play().catch(() => {});
    } else if (this.mode === 'synth') {
      if (this.synthCtx?.state === 'suspended') {
        this.synthCtx.resume().catch(() => {});
      }
      this._synthStartWallMs = Date.now();
    }
    this.isPaused = false;
    this.isPlaying = true;
  }

  stop() {
    this._stopSynthLoopOnly();
    this._stopHtmlAudioOnly();
    this.mode = 'idle';
    this.isPlaying = false;
    this.isPaused = false;
    this._synthOffsetSec = 0;
    this._synthStartWallMs = 0;
  }

  setVolume(value) {
    const num = Number(value);
    if (!Number.isFinite(num)) return;
    const normalized = num > 1 ? Math.min(1, num / 100) : Math.max(0, Math.min(1, num));
    this.volume = normalized;
    if (this.audioEl) this.audioEl.volume = normalized;
    if (this.synthMasterGain && this.synthCtx && this.synthCtx.state !== 'closed') {
      try {
        this.synthMasterGain.gain.setTargetAtTime(normalized, this.synthCtx.currentTime, 0.02);
      } catch {
        this.synthMasterGain.gain.value = normalized;
      }
    }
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

  seekTo(seconds) {
    const target = Math.max(0, Number(seconds) || 0);
    if (this.mode === 'audio' && this.audioEl) {
      try {
        this.audioEl.currentTime = target;
      } catch {
        /* ignore */
      }
    } else if (this.mode === 'synth') {
      this._synthOffsetSec = Math.min(this._synthDurationSec, target);
      this._synthStartWallMs = Date.now();
    }
  }

  cleanup() {
    this.onEnded = null;
    this.stop();
    this.currentTrack = null;
    if (this.synthCtx) {
      const ctx = this.synthCtx;
      this.synthCtx = null;
      this.synthMasterGain = null;
      if (ctx.state !== 'closed') {
        ctx.close().catch(() => {});
      }
    }
  }
}

export function createLicensedPostPlayer() {
  return new LicensedPostAudioEngine();
}

export class SharedAudioPreview {
  constructor() {
    this.player = null;
    this.currentId = null;
    this.volume = 1;
    this.destroyed = false;
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit() {
    this.listeners.forEach((listener) => listener(this.currentId));
  }

  ensure() {
    if (!this.player) {
      this.player = createLicensedPostPlayer();
      this.player.onEnded = () => {
        this.currentId = null;
        this.emit();
      };
    }
    return this.player;
  }

  setVolume(volume) {
    this.volume = Math.min(1, Math.max(0, Number(volume) || 0));
    if (this.player) this.player.setVolume(this.volume);
  }

  async toggle(track, volume = this.volume) {
    if (!track?.audio_url || this.destroyed) return false;
    if (this.currentId === track.id) {
      this.stop();
      return false;
    }
    const player = this.ensure();
    player.stop();
    this.setVolume(volume);
    this.currentId = track.id;
    this.emit();
    const started = await player.playTrack(track);
    if (this.destroyed) {
      player.cleanup();
      return false;
    }
    if (!started && this.currentId === track.id) {
      this.currentId = null;
      this.emit();
    }
    return started;
  }

  stop() {
    if (this.player) this.player.stop();
    this.currentId = null;
    this.emit();
  }

  destroy() {
    this.destroyed = true;
    if (this.player) {
      this.player.cleanup();
      this.player = null;
    }
    this.currentId = null;
    this.listeners.clear();
  }
}

function encodeMonoPcmWav(samples, sampleRate) {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeAscii = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return buffer;
}

async function renderSynthTrackToWavFile(track) {
  const OfflineCtx =
    typeof window !== 'undefined' ? window.OfflineAudioContext || window.webkitOfflineAudioContext : null;
  if (!OfflineCtx) throw new Error(i18n.t('studio_ai.service.err_synth_unavailable'));

  const durationSec = Math.min(64, Math.max(8, Number(track?.duration_sec) || 60));
  const sampleRate = 22050;
  const ctx = new OfflineCtx(1, Math.ceil(durationSec * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);

  const preset = resolveSynthPreset(track?.audio_url || track?.category || 'chill-oasis');
  const stepSec = preset.stepMs / 1000;
  const totalSteps = Math.floor(durationSec / stepSec);
  for (let step = 0; step < totalSteps; step += 1) {
    scheduleSynthStepAt(ctx, master, preset, step, step * stepSec);
  }

  const rendered = await ctx.startRendering();
  const wavBuffer = encodeMonoPcmWav(rendered.getChannelData(0), sampleRate);
  const safeName = String(track?.title || 'famo-licensed-sound')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase() || 'famo-licensed-sound';
  return new File([wavBuffer], `${safeName}.wav`, { type: 'audio/wav' });
}

function inferTrackMimeAndExt(url, blobType) {
  const cleanType = String(blobType || '')
    .toLowerCase()
    .split(';')[0]
    .trim();
  const cleanUrl = String(url || '')
    .split('?')[0]
    .toLowerCase();

  if (cleanUrl.endsWith('.wav') || cleanType.includes('wav')) return { mime: 'audio/wav', ext: 'wav' };
  if (cleanUrl.endsWith('.ogg') || cleanUrl.endsWith('.opus') || cleanType.includes('ogg') || cleanType.includes('opus')) {
    return { mime: 'audio/ogg', ext: 'ogg' };
  }
  if (cleanUrl.endsWith('.m4a') || cleanUrl.endsWith('.mp4') || cleanType.includes('mp4') || cleanType.includes('m4a')) {
    return { mime: 'audio/mp4', ext: 'm4a' };
  }
  if (cleanUrl.endsWith('.aac') || cleanType.includes('aac')) return { mime: 'audio/aac', ext: 'aac' };
  if (cleanUrl.endsWith('.flac') || cleanType.includes('flac')) return { mime: 'audio/flac', ext: 'flac' };
  if (cleanUrl.endsWith('.webm') || cleanType.includes('webm')) return { mime: 'audio/webm', ext: 'webm' };
  return { mime: 'audio/mpeg', ext: 'mp3' };
}

/**
 * Materializes a licensed `platform_audio_tracks` item into a decodable browser `File`
 * (`<= 45 MiB`) so Compact Studio (`MusicRecorder` & `DeviceCompositionEditor`) can mix
 * both HTTPS/bundled tracks and procedural `synth://` tracks locally on-device.
 */
export async function materializeLicensedTrackFile(track) {
  const rawUrl = track?.audio_url || track?.file_url || track?.url;
  if (!rawUrl) throw new Error(i18n.t('studio_ai.service.err_track_unavailable'));
  const url = String(rawUrl).trim();

  if (/^synth:\/\//i.test(url)) {
    return renderSynthTrackToWavFile(track);
  }

  if (/^(https?:\/\/|\/sounds\/|blob:)/i.test(url)) {
    let response = null;
    try {
      response = await fetch(url, { mode: 'cors' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch {
      // Retry bypassing stale non-CORS cached <audio> entries in Chromium
      response = await fetch(url, { mode: 'cors', cache: 'reload' });
      if (!response.ok) {
        throw new Error(i18n.t('studio_ai.service.err_track_unavailable'));
      }
    }

    const blob = await response.blob();
    if (!blob.size || blob.size > 50 * 1024 * 1024) {
      throw new Error(i18n.t('studio_ai.service.err_track_unavailable'));
    }

    const { mime, ext } = inferTrackMimeAndExt(url, blob.type);
    const safeName =
      String(track.title || 'famo-track')
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-')
        .toLowerCase() || 'famo-track';
    return new File([blob], `${safeName}.${ext}`, { type: mime });
  }

  throw new Error(i18n.t('studio_ai.service.err_unsupported_audio'));
}

/* ----------------------------- draft autosave ----------------------------- */

const DRAFT_PREFIX = 'famo_studio_draft_v1_';

function draftKey(userId) {
  return `${DRAFT_PREFIX}${userId}`;
}

export function loadDraft(userId) {
  if (!userId) return null;
  try {
    const raw = window.localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function saveDraft(userId, draft) {
  if (!userId) return;
  try {
    window.localStorage.setItem(draftKey(userId), JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    /* storage full / blocked: drafts are best-effort */
  }
}

export function clearDraft(userId) {
  if (!userId) return;
  try {
    window.localStorage.removeItem(draftKey(userId));
  } catch {
    /* ignore */
  }
}
