import { safeArtwork } from './model.js';

export const HONOR_BADGE_TRACKS = ['broadcaster', 'video_creator'];
export const HONOR_BADGE_TIERS = [1, 2, 3, 4, 5, 6];
export const HONOR_BADGE_BUCKET = 'competition-honor-badges';
export const HONOR_BADGE_MAX_BYTES = 5 * 1024 * 1024;
export const HONOR_BADGE_ACCEPTED_MIME = ['image/png', 'image/webp'];

export const HONOR_TIER_LABEL_KEYS = {
  1: 's3.competitions.honorBadges.tierNames.1',
  2: 's3.competitions.honorBadges.tierNames.2',
  3: 's3.competitions.honorBadges.tierNames.3',
  4: 's3.competitions.honorBadges.tierNames.4',
  5: 's3.competitions.honorBadges.tierNames.5',
  6: 's3.competitions.honorBadges.tierNames.6',
};

/**
 * Returns a fresh 2x6 slot map initialized to null across both tracks.
 */
export function createEmptyHonorBadgeMap() {
  return {
    broadcaster: { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null },
    video_creator: { 1: null, 2: null, 3: null, 4: null, 5: null, 6: null },
  };
}

/**
 * Normalizes DB/RPC rows into a 2x6 URL lookup map and slot metadata records.
 */
export function normalizeHonorBadgeAssets(rows = []) {
  const byTrack = createEmptyHonorBadgeMap();
  const records = {};

  if (!Array.isArray(rows)) {
    return { byTrack, records };
  }

  for (const row of rows) {
    const track = row?.track;
    const tier = Number(row?.tier);
    if (!HONOR_BADGE_TRACKS.includes(track) || !Number.isInteger(tier) || tier < 1 || tier > 6) {
      continue;
    }
    const cleanUrl = safeArtwork(row?.image_url);
    byTrack[track][tier] = cleanUrl;
    records[`${track}:${tier}`] = {
      track,
      tier,
      image_url: cleanUrl,
      storage_path: cleanUrl && typeof row?.storage_path === 'string' && !row.storage_path.includes('..')
        ? row.storage_path
        : null,
      updated_at: row?.updated_at || null,
    };
  }

  return { byTrack, records };
}

/**
 * Resolves the sanitized custom badge URL for a specific track and tier, or null.
 */
export function resolveHonorBadgeUrl(assetsMap, track, tier) {
  if (!assetsMap || !HONOR_BADGE_TRACKS.includes(track)) return null;
  const tierNum = Number(tier);
  if (!Number.isInteger(tierNum) || tierNum < 1 || tierNum > 6) return null;
  return safeArtwork(assetsMap[track]?.[tierNum]);
}

/**
 * Validates an uploaded badge artwork file without modifying its bytes or alpha channel.
 */
export function validateHonorBadgeFile(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, errorKey: 's3.competitions.honorBadges.errors.fileRequired' };
  }
  const size = Number(file.size ?? 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, errorKey: 's3.competitions.honorBadges.errors.fileEmpty' };
  }
  if (size > HONOR_BADGE_MAX_BYTES) {
    return { ok: false, errorKey: 's3.competitions.honorBadges.errors.fileTooLarge' };
  }

  const rawType = String(file.type || '').toLowerCase().trim();
  const rawName = String(file.name || '').toLowerCase().trim();

  if (rawType === 'image/png' || (!rawType && rawName.endsWith('.png'))) {
    return { ok: true, ext: 'png', contentType: 'image/png' };
  }
  if (rawType === 'image/webp' || (!rawType && rawName.endsWith('.webp'))) {
    return { ok: true, ext: 'webp', contentType: 'image/webp' };
  }

  return { ok: false, errorKey: 's3.competitions.honorBadges.errors.invalidType' };
}

/**
 * Builds a deterministic, policy-compliant storage path inside competition-honor-badges.
 */
export function buildHonorBadgeStoragePath(track, tier, ext = 'png') {
  if (!HONOR_BADGE_TRACKS.includes(track)) {
    throw new Error(`Invalid honor badge track: ${track}`);
  }
  const tierNum = Number(tier);
  if (!Number.isInteger(tierNum) || tierNum < 1 || tierNum > 6) {
    throw new Error(`Invalid honor badge tier: ${tier}`);
  }
  const safeExt = ext === 'webp' ? 'webp' : 'png';
  const randHex = typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return `${track}/tier-${tierNum}-${Date.now()}-${randHex}.${safeExt}`;
}
