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
} from '@/lib/roomMusic';

export {
  AUDIO_CATEGORIES,
  LICENSE_TYPE_LABELS,
  BUILTIN_LICENSED_TRACKS,
  fetchLicensedAudioLibrary,
  submitAudioCopyrightReport,
  isLicensedAudioUrl,
  getLicensedTrackMeta,
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const POST_AUDIO_CATEGORIES = AUDIO_CATEGORIES.filter((c) => c.id !== 'sfx');

/**
 * Only real, DB-backed, licensed tracks may be attached to a post.
 * Playable sources are the platform's own `synth://` procedural tracks,
 * bundled `/sounds/*` assets and registered http(s) library URLs. blob: and
 * data: sources are never accepted.
 */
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
    title: raw.title || 'Licensed Track',
    title_ar: raw.title_ar || null,
    artist_name: raw.artist_name || 'Famo Studio',
    category: raw.category || null,
    audio_url: playable ? audioUrl : '',
    file_url: playable ? audioUrl : '',
    cover_url: raw.cover_url || null,
    duration_sec: Number(raw.duration_sec) || null,
    license_type: raw.license_type || 'royalty_free',
    copyright_holder: raw.copyright_holder || null,
    attribution_text: raw.attribution_text || null,
    license_reference_url: raw.license_reference_url || null,
    allowed_for_commercial: raw.allowed_for_commercial !== false,
  };
}

/**
 * Lists licensed tracks that may be used in posts (RPC `list_post_audio_tracks`).
 * @returns {Promise<{tracks: object[], error: Error|null}>}
 */
export async function listPostAudioTracks({
  search = '',
  category = 'all',
  commercialOnly = false,
} = {}) {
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

export function licenseLabel(licenseType, langOrIsAr = false) {
  const entry = LICENSE_TYPE_LABELS[licenseType] || LICENSE_TYPE_LABELS.royalty_free;
  if (!entry) return licenseType || '';
  const isAr =
    typeof langOrIsAr === 'boolean'
      ? langOrIsAr
      : String(langOrIsAr || '')
          .toLowerCase()
          .startsWith('ar');
  return isAr ? entry.ar : entry.en;
}

export function formatTrackDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '0:00';
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Creates an isolated licensed-track player (same engine as voice rooms & live
 * broadcasts, so it plays `synth://` tracks and enforces the license whitelist)
 * WITHOUT touching the shared voice-room player instance.
 */
export function createLicensedPlayer() {
  return new RoomMusicPlayer();
}

/**
 * Single shared preview player: never more than one track playing. Call
 * destroy() on unmount to release audio resources.
 */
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
