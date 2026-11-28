import { safeArtwork } from './model.js';

export const COMPETITION_BANNER_SERIES = [
  'weekly_gift',
  'weekly_all_gifts',
  'daily_voice_rooms',
  'broadcasters',
  'video_creators',
];

export const COMPETITION_BANNER_BUCKET = 'competition-banners';
export const COMPETITION_BANNER_MAX_BYTES = 8 * 1024 * 1024;
export const COMPETITION_BANNER_ACCEPTED_MIME = ['image/png', 'image/webp', 'image/jpeg'];
export const COMPETITION_BANNER_SPECS = {
  width: 1600,
  height: 520,
  ratio: '3:1',
  cardRatio: '2.4:1',
  maxMb: 8,
  formats: ['PNG', 'WebP', 'JPEG'],
};

/**
 * Resolves any competition cycle object or series/type string to one of the 5 banner series keys.
 */
export function resolveBannerSeriesKey(cycleOrType) {
  if (!cycleOrType) return null;
  const rawType =
    typeof cycleOrType === 'string'
      ? cycleOrType
      : cycleOrType.competition_type || cycleOrType.series_code || cycleOrType.type || cycleOrType.mode;
  if (!rawType) return null;

  const key = String(rawType).trim().toLowerCase();
  if (key === 'weekly_gift' || key === 'weekly-gift' || key === 'sender' || key === 'receiver') {
    return 'weekly_gift';
  }
  if (key === 'weekly_all_gifts' || key === 'grand-gifts' || key === 'grand_gifts') {
    return 'weekly_all_gifts';
  }
  if (key === 'daily_voice_rooms' || key === 'voice-rooms' || key === 'room') {
    return 'daily_voice_rooms';
  }
  if (key === 'broadcasters' || key === 'broadcaster' || key.startsWith('broadcaster')) {
    return 'broadcasters';
  }
  if (
    key === 'video_creators' ||
    key === 'video-creators' ||
    key === 'creators' ||
    key === 'creator' ||
    key.startsWith('video_creator') ||
    key.startsWith('video-creator')
  ) {
    return 'video_creators';
  }
  return null;
}

/**
 * Returns a fresh 5-slot banner map initialized to null.
 */
export function createEmptyCompetitionBannerMap() {
  return {
    weekly_gift: null,
    weekly_all_gifts: null,
    daily_voice_rooms: null,
    broadcasters: null,
    video_creators: null,
  };
}

/**
 * Normalizes DB/RPC rows into a series_key URL map and full metadata records.
 */
export function normalizeCompetitionBannerAssets(rows = []) {
  const bySeries = createEmptyCompetitionBannerMap();
  const records = {};

  if (!Array.isArray(rows)) {
    return { bySeries, records };
  }

  for (const row of rows) {
    const seriesKey = row?.series_key;
    if (!COMPETITION_BANNER_SERIES.includes(seriesKey)) continue;
    const cleanUrl = safeArtwork(row?.image_url);
    bySeries[seriesKey] = cleanUrl;
    records[seriesKey] = {
      series_key: seriesKey,
      image_url: cleanUrl,
      storage_path:
        cleanUrl && typeof row?.storage_path === 'string' && !row.storage_path.includes('..')
          ? row.storage_path
          : null,
      updated_at: row?.updated_at || null,
    };
  }

  return { bySeries, records };
}

/**
 * Resolves the sanitized custom banner URL for a cycle/series, falling back to any cycle banner URL.
 */
export function resolveCompetitionBannerUrl(bannerMap, cycleOrType, fallbackUrl = null) {
  const key = resolveBannerSeriesKey(cycleOrType);
  if (key && bannerMap && bannerMap[key]) {
    const customUrl = safeArtwork(bannerMap[key]);
    if (customUrl) return customUrl;
  }
  return safeArtwork(fallbackUrl);
}

/**
 * Validates an uploaded banner artwork file without altering bytes, aspect ratio, or transparency.
 */
export function validateCompetitionBannerFile(file) {
  if (!file || typeof file !== 'object') {
    return { ok: false, errorKey: 's3.competitions.banners.errors.fileRequired' };
  }
  const size = Number(file.size ?? 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, errorKey: 's3.competitions.banners.errors.fileEmpty' };
  }
  if (size > COMPETITION_BANNER_MAX_BYTES) {
    return { ok: false, errorKey: 's3.competitions.banners.errors.fileTooLarge' };
  }

  const rawType = String(file.type || '').toLowerCase().trim();
  const rawName = String(file.name || '').toLowerCase().trim();

  if (rawType === 'image/png' || (!rawType && rawName.endsWith('.png'))) {
    return { ok: true, ext: 'png', contentType: 'image/png' };
  }
  if (rawType === 'image/webp' || (!rawType && rawName.endsWith('.webp'))) {
    return { ok: true, ext: 'webp', contentType: 'image/webp' };
  }
  if (
    rawType === 'image/jpeg' ||
    rawType === 'image/jpg' ||
    (!rawType && (rawName.endsWith('.jpg') || rawName.endsWith('.jpeg')))
  ) {
    return { ok: true, ext: 'jpg', contentType: 'image/jpeg' };
  }

  return { ok: false, errorKey: 's3.competitions.banners.errors.invalidType' };
}

/**
 * Builds a deterministic, policy-compliant storage path inside competition-banners.
 */
export function buildCompetitionBannerStoragePath(seriesKey, ext = 'png') {
  if (!COMPETITION_BANNER_SERIES.includes(seriesKey)) {
    throw new Error(`Invalid competition banner series_key: ${seriesKey}`);
  }
  const safeExt = ext === 'webp' ? 'webp' : ext === 'jpg' || ext === 'jpeg' ? 'jpg' : 'png';
  const randHex =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${seriesKey}/banner-${Date.now()}-${randHex}.${safeExt}`;
}

const SYSTEM_PREFIX_RULES = [
  { prefix: 'weekly gift championship', key: 's3.competitions.common.weeklyGiftChampionship' },
  { prefix: 'grand all-gifts championship', key: 's3.competitions.common.grandAllGiftsChampionship' },
  { prefix: 'daily voice rooms championship', key: 's3.competitions.common.dailyVoiceRoomsChampionship' },
  { prefix: 'daily live broadcasters', key: 's3.competitions.broadcasters.dailyTitle' },
  { prefix: 'weekly live broadcasters', key: 's3.competitions.broadcasters.weeklyTitle' },
  { prefix: 'monthly live broadcasters', key: 's3.competitions.broadcasters.monthlyTitle' },
  { prefix: 'yearly live broadcasters', key: 's3.competitions.broadcasters.yearlyTitle' },
  { prefix: 'live broadcasters championship', key: 's3.competitions.common.liveBroadcastersChampionship' },
  { prefix: 'daily video creators', key: 's3.competitions.creators.dailyTitle' },
  { prefix: 'weekly video creators', key: 's3.competitions.creators.weeklyTitle' },
  { prefix: 'monthly video creators', key: 's3.competitions.creators.monthlyTitle' },
  { prefix: 'yearly video creators', key: 's3.competitions.creators.yearlyTitle' },
  { prefix: 'video creators championship', key: 's3.competitions.common.videoCreatorsChampionship' },
];

/**
 * Formats a competition cycle title for user-facing display using the updated Festival/Contest
 * terminology while preserving any custom admin title or date suffix.
 */
export function formatCompetitionDisplayTitle(cycle, t, langOpts, { includeDate = false } = {}) {
  if (!cycle || typeof cycle !== 'object') return '';
  const rawTitle = String(cycle.title || '').trim();
  const state = cycle.cancellation_reason ? 'cancelled' : cycle.state;

  const parts = rawTitle.split('·');
  const head = (parts[0] || '').trim();
  const headLower = head.toLowerCase();
  const dateSuffix = parts.length > 1 ? parts.slice(1).join('·').trim() : '';

  const seriesKey = resolveBannerSeriesKey(cycle);

  if (seriesKey === 'video_creators' && ['active', 'scheduled'].includes(state) && !includeDate) {
    return t('s3.competitions.common.videoCreatorsChampionship', langOpts);
  }
  if (seriesKey === 'broadcasters' && ['active', 'scheduled'].includes(state) && !includeDate) {
    return t('s3.competitions.common.liveBroadcastersChampionship', langOpts);
  }

  for (const rule of SYSTEM_PREFIX_RULES) {
    if (headLower === rule.prefix) {
      const translatedBase = t(rule.key, langOpts);
      return includeDate && dateSuffix ? `${translatedBase} · ${dateSuffix}` : translatedBase;
    }
  }

  if (rawTitle) {
    return rawTitle;
  }

  const fallbackKey =
    seriesKey === 'weekly_all_gifts'
      ? 's3.competitions.common.grandAllGiftsChampionship'
      : seriesKey === 'daily_voice_rooms'
        ? 's3.competitions.common.dailyVoiceRoomsChampionship'
        : seriesKey === 'broadcasters'
          ? 's3.competitions.common.liveBroadcastersChampionship'
          : seriesKey === 'video_creators'
            ? 's3.competitions.common.videoCreatorsChampionship'
            : 's3.competitions.common.weeklyGiftChampionship';
  return t(fallbackKey, langOpts);
}
