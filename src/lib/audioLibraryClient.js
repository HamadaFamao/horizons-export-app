import i18n from '@/i18n';
import { supabase } from '@/lib/supabaseClient';
import {
  RoomMusicPlayer,
  AUDIO_CATEGORIES,
  LICENSE_TYPE_LABELS,
  BUILTIN_LICENSED_TRACKS,
  fetchLicensedAudioLibrary,
  submitAudioCopyrightReport,
  isLicensedAudioUrl,
  getLicensedTrackMeta,
  getTrackMetaById,
  registerLicensedTrack,
  registerLicensedTracks,
  unregisterLicensedTrack,
  getLocalizedLicenseLabel,
  getLocalizedCategoryLabel,
  getLocalizedTrackTitle,
} from '@/lib/roomMusic';

export {
  AUDIO_CATEGORIES,
  LICENSE_TYPE_LABELS,
  BUILTIN_LICENSED_TRACKS,
  fetchLicensedAudioLibrary,
  submitAudioCopyrightReport,
  isLicensedAudioUrl,
  getLicensedTrackMeta,
  getTrackMetaById,
  registerLicensedTrack,
  registerLicensedTracks,
  unregisterLicensedTrack,
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUPABASE_URL = String(import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(import.meta.env?.VITE_SUPABASE_ANON_KEY || '');

export const AUDIO_STORAGE_BUCKET = 'room-songs';
export const MAX_AUDIO_UPLOAD_MB = 45;
export const MAX_AUDIO_UPLOAD_BYTES = MAX_AUDIO_UPLOAD_MB * 1024 * 1024;
export const ALLOWED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.webm'];
export const ALLOWED_AUDIO_MIME_PREFIXES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
  'audio/webm',
  'video/webm',
];
export const AUDIO_FILE_ACCEPT =
  '.mp3,.wav,.m4a,.aac,.ogg,.webm,audio/mpeg,audio/wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/webm';

export const POST_AUDIO_CATEGORIES = AUDIO_CATEGORIES.filter((c) => c.id !== 'sfx');

function tr(key, defaultValue, options = {}) {
  try {
    if (i18n && typeof i18n.t === 'function') {
      return i18n.t(key, { defaultValue, ...options });
    }
  } catch {
    // Fallback
  }
  return defaultValue;
}

export function categoryLabel(categoryId) {
  return getLocalizedCategoryLabel(categoryId);
}

export function trackDisplayTitle(track, langOverride) {
  return getLocalizedTrackTitle(track, langOverride);
}

export function licenseLabel(licenseType, langOrIsAr) {
  if (langOrIsAr === true && !String(i18n?.language || '').toLowerCase().startsWith('ar')) {
    const entry = LICENSE_TYPE_LABELS[licenseType] || LICENSE_TYPE_LABELS.royalty_free;
    return entry?.ar || getLocalizedLicenseLabel(licenseType);
  }
  return getLocalizedLicenseLabel(licenseType);
}

export function formatTrackDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '0:00';
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSizeMb(bytes) {
  const num = Number(bytes) || 0;
  if (num <= 0) return '0 MB';
  const mb = num / (1024 * 1024);
  return `${mb < 1 ? mb.toFixed(2) : mb.toFixed(1)} MB`;
}

export function sanitizeAudioFileName(rawName, mimeType = '') {
  const raw = String(rawName || 'audio').trim();
  const dotIdx = raw.lastIndexOf('.');
  let base = dotIdx > 0 ? raw.slice(0, dotIdx) : raw;
  let ext = dotIdx > 0 ? raw.slice(dotIdx).toLowerCase() : '';

  if (!ALLOWED_AUDIO_EXTENSIONS.includes(ext)) {
    const lowerMime = String(mimeType || '').toLowerCase();
    if (lowerMime.includes('wav')) ext = '.wav';
    else if (lowerMime.includes('m4a') || lowerMime.includes('mp4')) ext = '.m4a';
    else if (lowerMime.includes('aac')) ext = '.aac';
    else if (lowerMime.includes('ogg')) ext = '.ogg';
    else if (lowerMime.includes('webm')) ext = '.webm';
    else ext = '.mp3';
  }

  base = base
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);

  if (!base) {
    base = 'track';
  }

  return `${base.toLowerCase()}${ext}`;
}

export function deriveTitleFromFileName(fileName) {
  const raw = String(fileName || '').trim();
  if (!raw) return '';
  const withoutExt = raw.replace(/\.[a-z0-9]{2,5}$/i, '');
  return withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

export function validateAudioUploadFile(file) {
  if (!file) {
    return {
      valid: false,
      error: tr('music_lib.errors.select_file', 'Please select an audio file to upload.'),
    };
  }

  if (file.size > MAX_AUDIO_UPLOAD_BYTES) {
    return {
      valid: false,
      error: tr(
        'music_lib.errors.file_too_large',
        'Audio file exceeds the {{maxMb}} MB maximum size limit.',
        { maxMb: MAX_AUDIO_UPLOAD_MB }
      ),
    };
  }

  const nameLower = String(file.name || '').toLowerCase();
  const hasAllowedExt = ALLOWED_AUDIO_EXTENSIONS.some((ext) => nameLower.endsWith(ext));
  const mimeLower = String(file.type || '').toLowerCase().split(';')[0].trim();
  const hasAllowedMime = ALLOWED_AUDIO_MIME_PREFIXES.some((m) => mimeLower === m);

  if (!hasAllowedExt && !hasAllowedMime) {
    return {
      valid: false,
      error: tr(
        'music_lib.errors.unsupported_format',
        'Unsupported audio format. Allowed: MP3, WAV, M4A, AAC, OGG, WebM.'
      ),
    };
  }

  return { valid: true, error: null };
}

/**
 * Detects duration (in whole seconds) of a local File/Blob using `<audio>` metadata
 * in the browser before registering the track in the database.
 */
export function detectAudioFileDuration(file, fallbackSec = 30) {
  if (typeof window === 'undefined' || typeof Audio === 'undefined' || !file) {
    return Promise.resolve(fallbackSec);
  }

  return new Promise((resolve) => {
    let settled = false;
    let objectUrl = '';
    const audio = new Audio();

    const finish = (sec) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        audio.onloadedmetadata = null;
        audio.ondurationchange = null;
        audio.ontimeupdate = null;
        audio.onerror = null;
        audio.removeAttribute('src');
        audio.load();
      } catch {
        // Ignore cleanup errors
      }
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // Ignore revoke errors
        }
      }
      const rounded = Math.max(1, Math.round(Number(sec) || fallbackSec));
      resolve(rounded);
    };

    const timer = setTimeout(() => finish(fallbackSec), 6000);

    try {
      objectUrl = URL.createObjectURL(file);
    } catch {
      finish(fallbackSec);
      return;
    }

    audio.preload = 'metadata';

    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        finish(audio.duration);
        return;
      }
      // Handle WebM blobs that initially report Infinity duration
      if (audio.duration === Infinity) {
        audio.ontimeupdate = () => {
          audio.ontimeupdate = null;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            finish(audio.duration);
          } else {
            finish(fallbackSec);
          }
        };
        try {
          audio.currentTime = 1e101;
        } catch {
          finish(fallbackSec);
        }
      }
    };

    audio.onerror = () => finish(fallbackSec);
    audio.src = objectUrl;
  });
}

function parseRpcJson(data) {
  if (data === null || data === undefined) return null;
  if (typeof data === 'string') {
    try {
      return JSON.parse(data);
    } catch {
      return null;
    }
  }
  return data;
}

function extractRowsFromRpc(data) {
  const parsed = parseRpcJson(data);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') {
    if (Array.isArray(parsed.tracks)) return parsed.tracks;
    if (Array.isArray(parsed.items)) return parsed.items;
    if (Array.isArray(parsed.data)) return parsed.data;
  }
  return null;
}

function normalizePostTrack(raw) {
  const registered = registerLicensedTrack(raw);
  if (!registered) return null;
  if (!UUID_REGEX.test(registered.id)) return null;
  if (raw?.is_muted_dmca === true || raw?.is_active === false) return null;
  if (registered.allowed_in_posts === false) return null;
  const playable = /^(synth:\/\/|https?:\/\/|\/sounds\/)/i.test(registered.audio_url);
  return {
    ...registered,
    audio_url: playable ? registered.audio_url : '',
    file_url: playable ? registered.audio_url : '',
  };
}

/**
 * Lists tracks approved for posts (`get_audio_library` with graceful fallback to `list_post_audio_tracks`).
 */
export async function listPostAudioTracks({
  scope = 'global',
  search = '',
  category = 'all',
  commercialOnly = false,
} = {}) {
  const trimmedSearch = String(search || '').trim();
  const cleanCategory = category && category !== 'all' ? category : null;

  try {
    const { data, error } = await supabase.rpc('get_audio_library', {
      p_scope: scope,
      p_search: trimmedSearch || null,
      p_category: cleanCategory,
      p_surface: 'posts',
      p_limit: 100,
      p_offset: 0,
    });
    const rows = !error ? extractRowsFromRpc(data) : null;
    if (rows) {
      const tracks = rows
        .map(normalizePostTrack)
        .filter(Boolean)
        .filter((track) => !commercialOnly || track.allowed_for_commercial || track.is_owned_by_me);
      return { tracks, error: null };
    }
  } catch {
    // Fall back to legacy RPC below
  }

  if (scope === 'mine') {
    return { tracks: [], error: null };
  }

  const { data, error } = await supabase.rpc('list_post_audio_tracks', {
    p_search: trimmedSearch || null,
    p_category: cleanCategory,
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

/**
 * Primary 2-Tier Audio Library loader (`mine` | `global` | `community` | `official`)
 * across all surfaces (`all` | `rooms` | `posts`).
 */
export async function fetchAudioLibrary({
  scope = 'global',
  search = '',
  category = 'all',
  surface = 'all',
  commercialOnly = false,
  limit = 80,
  offset = 0,
} = {}) {
  const cleanScope = ['mine', 'global', 'community', 'official'].includes(scope)
    ? scope
    : 'global';
  const cleanSurface =
    surface === 'posts' ? 'posts' : surface === 'rooms' || surface === 'live' ? 'rooms' : 'all';
  const trimmedSearch = String(search || '').trim() || null;
  const cleanCategory =
    category && String(category).trim() && category !== 'all' ? String(category).trim() : null;

  try {
    const { data, error } = await supabase.rpc('get_audio_library', {
      p_scope: cleanScope,
      p_search: trimmedSearch,
      p_category: cleanCategory,
      p_surface: cleanSurface,
      p_limit: limit,
      p_offset: offset,
    });

    const rows = !error ? extractRowsFromRpc(data) : null;
    if (rows) {
      let tracks =
        cleanSurface === 'posts'
          ? rows.map(normalizePostTrack).filter(Boolean)
          : registerLicensedTracks(rows);

      if (commercialOnly) {
        tracks = tracks.filter((t) => t.allowed_for_commercial !== false || t.is_owned_by_me);
      }

      if ((cleanScope === 'global' || cleanScope === 'official') && cleanSurface !== 'posts') {
        const seen = new Set(tracks.map((t) => t.audio_url));
        BUILTIN_LICENSED_TRACKS.forEach((builtin) => {
          const norm = registerLicensedTrack(builtin);
          if (!norm || seen.has(norm.audio_url)) return;
          if (cleanCategory && norm.category !== cleanCategory) return;
          if (trimmedSearch) {
            const q = trimmedSearch.toLowerCase();
            const hay = `${norm.title} ${norm.title_ar} ${norm.artist_name}`.toLowerCase();
            if (!hay.includes(q)) return;
          }
          seen.add(norm.audio_url);
          tracks.push(norm);
        });
      }

      return { tracks, error: null };
    }
  } catch {
    // Graceful fallback below
  }

  if (cleanSurface === 'posts') {
    return listPostAudioTracks({
      scope: cleanScope,
      search: trimmedSearch || '',
      category: cleanCategory || 'all',
      commercialOnly,
    });
  }

  if (cleanScope === 'mine') {
    try {
      const { data: authData } = await supabase.auth.getSession();
      const uid = authData?.session?.user?.id;
      if (!uid) return { tracks: [], error: null };

      const { data: ownedRows } = await supabase
        .from('platform_audio_tracks')
        .select('*')
        .eq('uploaded_by', uid)
        .eq('is_active', true)
        .eq('is_muted_dmca', false)
        .order('created_at', { ascending: false })
        .limit(limit);

      const normalized = registerLicensedTracks(ownedRows || []).map((t) => ({
        ...t,
        is_owned_by_me: true,
      }));
      return { tracks: normalized, error: null };
    } catch {
      return { tracks: [], error: null };
    }
  }

  try {
    const fallbackItems = await fetchLicensedAudioLibrary({
      scope: cleanSurface === 'rooms' ? 'rooms' : 'rooms',
      libraryScope: cleanScope,
      category: cleanCategory,
      search: trimmedSearch,
      commercialOnly,
      limit,
      offset,
    });
    return { tracks: fallbackItems, error: null };
  } catch (err) {
    return { tracks: [], error: err };
  }
}

async function uploadFileToRoomSongsBucket({ file, objectPath, onProgress, signal }) {
  const contentType = file.type || 'audio/mpeg';
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;

  if (
    typeof XMLHttpRequest !== 'undefined' &&
    SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    token
  ) {
    const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
    const uploadUrl = `${SUPABASE_URL}/storage/v1/object/${AUDIO_STORAGE_BUCKET}/${encodedPath}`;

    await new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error(tr('music_lib.errors.upload_cancelled', 'Upload cancelled.')));
        return;
      }

      const xhr = new XMLHttpRequest();
      const onAbort = () => xhr.abort();
      const cleanup = () => signal?.removeEventListener('abort', onAbort);

      xhr.open('POST', uploadUrl, true);
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
      xhr.setRequestHeader('x-upsert', 'false');
      xhr.setRequestHeader('cache-control', 'max-age=31536000');
      xhr.setRequestHeader('Content-Type', contentType);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && typeof onProgress === 'function') {
          onProgress(Math.min(0.9, (ev.loaded / ev.total) * 0.9));
        }
      };

      xhr.onload = () => {
        cleanup();
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress?.(0.9);
          resolve();
        } else {
          let msg = tr('music_lib.errors.upload_failed', 'Failed to upload audio file.');
          try {
            const body = JSON.parse(xhr.responseText);
            if (body?.message || body?.error) msg = body.message || body.error;
          } catch {
            // Keep default message
          }
          reject(new Error(msg));
        }
      };

      xhr.onerror = () => {
        cleanup();
        reject(new Error(tr('music_lib.errors.network_error', 'Network error while uploading audio.')));
      };

      xhr.onabort = () => {
        cleanup();
        reject(new Error(tr('music_lib.errors.upload_cancelled', 'Upload cancelled.')));
      };

      signal?.addEventListener('abort', onAbort);
      xhr.send(file);
    });
  } else {
    onProgress?.(0.25);
    const { error: uploadErr } = await supabase.storage
      .from(AUDIO_STORAGE_BUCKET)
      .upload(objectPath, file, {
        contentType,
        cacheControl: '31536000',
        upsert: false,
      });
    if (uploadErr) {
      throw new Error(
        uploadErr.message || tr('music_lib.errors.upload_failed', 'Failed to upload audio file.')
      );
    }
    onProgress?.(0.9);
  }

  const { data: pubData } = supabase.storage
    .from(AUDIO_STORAGE_BUCKET)
    .getPublicUrl(objectPath);

  const publicUrl = String(pubData?.publicUrl || '').trim();
  if (!publicUrl) {
    throw new Error(tr('music_lib.errors.upload_failed', 'Failed to resolve public audio URL.'));
  }

  return { objectPath, publicUrl };
}

/**
 * Uploads an audio file to `room-songs` (`user-audio/<userId>/<ts>-<safeFileName>`)
 * after detecting duration in the browser, then registers it via `register_user_audio_track`.
 */
export async function uploadAndRegisterAudioTrack({
  file,
  title,
  artistName = '',
  originalSource = '',
  sourceUrl = '',
  visibility = 'personal',
  category = 'community',
  coverUrl = null,
  onProgress,
  signal,
} = {}) {
  const fileCheck = validateAudioUploadFile(file);
  if (!fileCheck.valid) {
    return { success: false, track: null, error: fileCheck.error };
  }

  const cleanTitle = String(title || deriveTitleFromFileName(file?.name)).trim();
  if (!cleanTitle) {
    return {
      success: false,
      track: null,
      error: tr('music_lib.errors.title_required', 'Please enter a title for the song or sound.'),
    };
  }

  const cleanVisibility = visibility === 'global' ? 'global' : 'personal';
  const cleanOriginalSource = String(originalSource || artistName || '').trim();
  const cleanArtist = String(artistName || originalSource || '').trim();
  const cleanSourceUrl = String(sourceUrl || '').trim();

  if (cleanSourceUrl && !/^https?:\/\//i.test(cleanSourceUrl)) {
    return {
      success: false,
      track: null,
      error: tr('music_lib.errors.invalid_source_url', 'Source URL must start with http:// or https://'),
    };
  }

  let userId = null;
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    userId = sessionData?.session?.user?.id || null;
    if (!userId) {
      const { data: userData } = await supabase.auth.getUser();
      userId = userData?.user?.id || null;
    }
  } catch {
    userId = null;
  }

  if (!userId) {
    return {
      success: false,
      track: null,
      error: tr('music_lib.errors.sign_in_required', 'Please sign in to upload songs or sounds.'),
    };
  }

  onProgress?.(0.05);
  const durationSec = await detectAudioFileDuration(file, 30);
  const safeFileName = sanitizeAudioFileName(file.name, file.type);
  const objectPath = `user-audio/${userId}/${Date.now()}-${safeFileName}`;

  let uploaded = null;
  try {
    uploaded = await uploadFileToRoomSongsBucket({
      file,
      objectPath,
      onProgress,
      signal,
    });
  } catch (err) {
    return {
      success: false,
      track: null,
      error: err?.message || tr('music_lib.errors.upload_failed', 'Failed to upload audio file.'),
    };
  }

  const cleanCategory =
    category && category !== 'all' ? String(category).trim() : 'community';

  try {
    const { data, error } = await supabase.rpc('register_user_audio_track', {
      p_title: cleanTitle,
      p_audio_url: uploaded.publicUrl,
      p_artist_name: cleanArtist || null,
      p_original_source: cleanOriginalSource || null,
      p_source_url: cleanSourceUrl || null,
      p_duration_sec: durationSec,
      p_visibility: cleanVisibility,
      p_category: cleanCategory,
      p_cover_url: coverUrl || null,
    });

    if (error) {
      throw new Error(error.message);
    }

    const parsed = parseRpcJson(data);
    const payload = Array.isArray(parsed) ? parsed[0] : parsed;
    if (payload && (payload.success === false || payload.ok === false)) {
      throw new Error(
        payload.message ||
          payload.error ||
          tr('music_lib.errors.register_failed', 'Could not register uploaded audio track.')
      );
    }

    const rawTrack = payload?.track && typeof payload.track === 'object' ? payload.track : payload;
    const registered = registerLicensedTrack({
      id: rawTrack?.id || rawTrack?.track_id,
      title: rawTrack?.title || cleanTitle,
      artist_name: rawTrack?.artist_name || cleanArtist || undefined,
      original_source: rawTrack?.original_source || cleanOriginalSource || undefined,
      source_url: rawTrack?.source_url || cleanSourceUrl || null,
      audio_url: rawTrack?.audio_url || uploaded.publicUrl,
      duration_sec: rawTrack?.duration_sec || durationSec,
      visibility: rawTrack?.visibility || cleanVisibility,
      category: rawTrack?.category || cleanCategory,
      license_type: rawTrack?.license_type || 'user_uploaded',
      uploaded_by: rawTrack?.uploaded_by || userId,
      publisher_name: rawTrack?.publisher_name || null,
      publisher_username: rawTrack?.publisher_username || null,
      publisher_avatar: rawTrack?.publisher_avatar || null,
      is_owned_by_me: true,
      is_saved_by_me: true,
      save_count: Number(rawTrack?.save_count ?? 1),
    });

    onProgress?.(1);
    return { success: true, track: registered, error: null };
  } catch (err) {
    // Clean up orphaned storage object on registration failure
    try {
      await supabase.storage.from(AUDIO_STORAGE_BUCKET).remove([objectPath]);
    } catch {
      // Ignore cleanup error
    }
    return {
      success: false,
      track: null,
      error:
        err?.message ||
        tr('music_lib.errors.register_failed', 'Could not register uploaded audio track.'),
    };
  }
}

/**
 * Toggles saving/importing a Global track into the user's Personal Library (`مكتبتي الخاصة`).
 */
export async function toggleSaveAudioTrack(trackId) {
  const cleanId = String(trackId || '').trim();
  if (!UUID_REGEX.test(cleanId)) {
    return {
      success: false,
      saved: false,
      saveCount: 0,
      error: tr('music_lib.errors.invalid_track', 'Built-in preset tracks are already available everywhere.'),
    };
  }

  const { data, error } = await supabase.rpc('toggle_save_audio_track', {
    p_track_id: cleanId,
  });

  if (error) {
    return {
      success: false,
      saved: false,
      saveCount: 0,
      error:
        error.message ||
        tr('music_lib.errors.save_failed', 'Could not update My Library right now.'),
    };
  }

  const parsed = parseRpcJson(data);
  const payload = Array.isArray(parsed) ? parsed[0] : parsed || {};
  if (payload.success === false || payload.ok === false) {
    return {
      success: false,
      saved: false,
      saveCount: 0,
      error:
        payload.message ||
        payload.error ||
        tr('music_lib.errors.save_failed', 'Could not update My Library right now.'),
    };
  }

  const saved = Boolean(payload.saved);
  const saveCount = Math.max(0, Number(payload.save_count ?? 0));
  const cached = getTrackMetaById(cleanId);
  if (cached) {
    registerLicensedTrack({
      ...cached,
      is_saved_by_me: saved,
      save_count: saveCount,
    });
  }

  return {
    success: true,
    saved,
    saveCount,
    trackId: payload.track_id || cleanId,
    error: null,
  };
}

/**
 * Publishes a private Personal Library track (`visibility = 'personal'`) to the Global Library (`المكتبة العامة`).
 */
export async function publishAudioTrackToGlobal({
  trackId,
  originalSource = '',
  artistName = '',
} = {}) {
  const cleanId = String(trackId || '').trim();
  if (!UUID_REGEX.test(cleanId)) {
    return {
      success: false,
      error: tr('music_lib.errors.invalid_track', 'Invalid track selected.'),
    };
  }

  const cleanSource = String(originalSource || '').trim();
  const cleanArtist = String(artistName || originalSource || '').trim();

  const { data, error } = await supabase.rpc('publish_audio_track_to_global', {
    p_track_id: cleanId,
    p_original_source: cleanSource || null,
    p_artist_name: cleanArtist || null,
  });

  if (error) {
    return {
      success: false,
      error:
        error.message ||
        tr('music_lib.errors.publish_failed', 'Could not share track to Global Library.'),
    };
  }

  const parsed = parseRpcJson(data);
  const payload = Array.isArray(parsed) ? parsed[0] : parsed || {};
  if (payload.success === false || payload.ok === false) {
    return {
      success: false,
      error:
        payload.message ||
        payload.error ||
        tr('music_lib.errors.publish_failed', 'Could not share track to Global Library.'),
    };
  }

  const cached = getTrackMetaById(cleanId);
  const updatedTrack = cached
    ? registerLicensedTrack({
        ...cached,
        ...(payload.track || {}),
        visibility: 'global',
        original_source: cleanSource || payload.original_source || cached.original_source,
        artist_name: cleanArtist || payload.artist_name || cached.artist_name,
      })
    : null;

  return {
    success: true,
    track: updatedTrack,
    data: payload,
    error: null,
  };
}

/**
 * Deletes an audio track owned by the current user (`delete_my_audio_track`).
 */
export async function deleteMyAudioTrack(trackId) {
  const cleanId = String(trackId || '').trim();
  if (!UUID_REGEX.test(cleanId)) {
    return {
      success: false,
      error: tr('music_lib.errors.invalid_track', 'Invalid track selected.'),
    };
  }

  const { data, error } = await supabase.rpc('delete_my_audio_track', {
    p_track_id: cleanId,
  });

  if (error) {
    return {
      success: false,
      error:
        error.message ||
        tr('music_lib.errors.delete_failed', 'Could not delete audio track.'),
    };
  }

  const parsed = parseRpcJson(data);
  const payload = Array.isArray(parsed) ? parsed[0] : parsed || {};
  if (payload.success === false || payload.ok === false) {
    return {
      success: false,
      error:
        payload.message ||
        payload.error ||
        tr('music_lib.errors.delete_failed', 'Could not delete audio track.'),
    };
  }

  unregisterLicensedTrack(cleanId);
  return { success: true, data: payload, error: null };
}

// Deduplicated attribution enrichment cache for `PostAudioBadge`
const pendingAttributionRequests = new Map();
const failedAttributionIds = new Set();

export async function resolveAudioTrackAttribution(audio) {
  if (!audio || typeof audio !== 'object') return null;

  const hasDirectAttribution =
    Boolean(audio.original_source || audio.originalSource) ||
    Boolean(audio.publisher_name || audio.publisherName) ||
    Boolean(audio.publisher_username || audio.publisherUsername);

  const trackId = String(audio.id || audio.track_id || '').trim();
  const cached = UUID_REGEX.test(trackId)
    ? getTrackMetaById(trackId)
    : getLicensedTrackMeta(audio.audio_url || audio.audioUrl);

  if (hasDirectAttribution) {
    return {
      original_source: audio.original_source || audio.originalSource || audio.artist_name || audio.artistName || '',
      publisher_name: audio.publisher_name || audio.publisherName || cached?.publisher_name || null,
      publisher_username: audio.publisher_username || audio.publisherUsername || cached?.publisher_username || null,
      publisher_avatar: audio.publisher_avatar || audio.publisherAvatar || cached?.publisher_avatar || null,
      uploaded_by: audio.uploaded_by || audio.uploadedBy || cached?.uploaded_by || null,
    };
  }

  if (cached && (cached.publisher_name || cached.original_source)) {
    return {
      original_source: cached.original_source || cached.artist_name || '',
      publisher_name: cached.publisher_name || null,
      publisher_username: cached.publisher_username || null,
      publisher_avatar: cached.publisher_avatar || null,
      uploaded_by: cached.uploaded_by || null,
    };
  }

  if (!UUID_REGEX.test(trackId) || failedAttributionIds.has(trackId)) {
    return null;
  }

  if (pendingAttributionRequests.has(trackId)) {
    return pendingAttributionRequests.get(trackId);
  }

  const req = (async () => {
    try {
      const { data: row, error } = await supabase
        .from('platform_audio_tracks')
        .select('id, title, title_ar, artist_name, original_source, audio_url, license_type, uploaded_by, visibility')
        .eq('id', trackId)
        .maybeSingle();

      if (error || !row) {
        failedAttributionIds.add(trackId);
        return null;
      }

      let pubName = null;
      let pubUsername = null;
      let pubAvatar = null;

      if (row.uploaded_by) {
        const { data: prof } = await supabase
          .from('v_user_profile_public')
          .select('id, name, username, avatar_url')
          .eq('id', row.uploaded_by)
          .maybeSingle();
        if (prof) {
          pubName = prof.name || null;
          pubUsername = prof.username || null;
          pubAvatar = prof.avatar_url || null;
        }
      }

      const enriched = registerLicensedTrack({
        ...row,
        publisher_name: pubName,
        publisher_username: pubUsername,
        publisher_avatar: pubAvatar,
      });

      return enriched
        ? {
            original_source: enriched.original_source || enriched.artist_name || '',
            publisher_name: enriched.publisher_name || null,
            publisher_username: enriched.publisher_username || null,
            publisher_avatar: enriched.publisher_avatar || null,
            uploaded_by: enriched.uploaded_by || null,
          }
        : null;
    } catch {
      failedAttributionIds.add(trackId);
      return null;
    } finally {
      pendingAttributionRequests.delete(trackId);
    }
  })();

  pendingAttributionRequests.set(trackId, req);
  return req;
}

export function createLicensedPlayer() {
  return new RoomMusicPlayer();
}

export class SharedAudioPreview {
  constructor() {
    this.player = null;
    this.currentId = null;
    this.volume = 0.85;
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
      this.player = createLicensedPlayer();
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
    const url = track?.audio_url || track?.file_url || track?.url;
    if (!url || this.destroyed) return false;
    const trackKey = track.id || url;
    if (this.currentId === trackKey) {
      this.stop();
      return false;
    }
    const player = this.ensure();
    this.setVolume(volume);
    this.currentId = trackKey;
    this.emit();
    const started = await player.playTrack(track);
    if (this.destroyed) {
      player.cleanup();
      return false;
    }
    if (!started && this.currentId === trackKey) {
      this.currentId = null;
      this.emit();
    }
    return started;
  }

  stop() {
    if (this.player) {
      void this.player.stop();
    }
    if (this.currentId !== null) {
      this.currentId = null;
      this.emit();
    }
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
