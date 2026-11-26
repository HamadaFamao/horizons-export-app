const DAY_MS = 86400000;
const HOUR_MS = 3600000;

function parseTimestampMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Returns true only when item is marked seasonal AND is currently active
 * either via manual toggle or its start/end timestamp schedule.
 */
export function isSeasonalItemActiveNow(item, nowMs = Date.now()) {
  if (!item || item.is_seasonal !== true) return false;
  if (item.season_manual_active === true) return true;

  const startMs = parseTimestampMs(item.season_starts_at);
  const endMs = parseTimestampMs(item.season_ends_at);

  if (startMs !== null && endMs !== null) {
    return nowMs >= startMs && nowMs <= endMs;
  }
  if (startMs !== null) {
    return nowMs >= startMs;
  }
  if (endMs !== null) {
    return nowMs <= endMs;
  }
  return false;
}

/**
 * Non-seasonal items are always visible; seasonal items are visible only while active.
 */
export function isSeasonalItemVisible(item, nowMs = Date.now()) {
  if (!item) return false;
  if (item.is_seasonal !== true) return true;
  return isSeasonalItemActiveNow(item, nowMs);
}

/**
 * Resolves the trimmed localized seasonal label for an item, falling back to the alternate language.
 */
export function getSeasonalBadgeLabel(item, isAr = false) {
  if (!item) return null;
  const arLabel = typeof item.season_label_ar === 'string' ? item.season_label_ar.trim() : '';
  const enLabel = typeof item.season_label_en === 'string' ? item.season_label_en.trim() : '';
  const picked = isAr ? arLabel || enLabel : enLabel || arLabel;
  return picked || null;
}

/**
 * Returns a new sorted array placing:
 * 1. Featured championship gift first (when featuredGiftId is provided)
 * 2. Active seasonal items next (pin_priority desc, sort_order asc)
 * 3. Remaining items in their original relative order
 */
export function sortSeasonalFirst(items = [], { featuredGiftId = null, nowMs = Date.now() } = {}) {
  if (!Array.isArray(items)) return [];

  const hasFeatured = featuredGiftId !== null && featuredGiftId !== undefined && featuredGiftId !== '';
  const featuredTarget = hasFeatured ? String(featuredGiftId) : null;

  return items
    .map((item, idx) => {
      const itemKey = item?.gift_id ?? item?.id;
      const isFeatured =
        featuredTarget !== null && itemKey !== null && itemKey !== undefined && String(itemKey) === featuredTarget;
      const isSeasonalActive = isSeasonalItemActiveNow(item, nowMs) === true;
      return { item, idx, isFeatured, isSeasonalActive };
    })
    .sort((a, b) => {
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if (a.isSeasonalActive !== b.isSeasonalActive) return a.isSeasonalActive ? -1 : 1;

      if (a.isSeasonalActive && b.isSeasonalActive) {
        const prioA = Number(a.item?.pin_priority || 0);
        const prioB = Number(b.item?.pin_priority || 0);
        const prioDiff = (Number.isFinite(prioB) ? prioB : 0) - (Number.isFinite(prioA) ? prioA : 0);
        if (prioDiff !== 0) return prioDiff;

        const rawSortA = a.item?.sort_order;
        const rawSortB = b.item?.sort_order;
        const sortA = rawSortA !== null && rawSortA !== undefined && rawSortA !== '' ? Number(rawSortA) : 999999;
        const sortB = rawSortB !== null && rawSortB !== undefined && rawSortB !== '' ? Number(rawSortB) : 999999;
        const sortDiff = (Number.isFinite(sortA) ? sortA : 999999) - (Number.isFinite(sortB) ? sortB : 999999);
        if (sortDiff !== 0) return sortDiff;
      }

      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

/**
 * Normalizes and sorts duration pricing tiers for a coin-purchasable store item.
 * Timed options are ordered ascending by days; Permanent (days: null) appears last.
 */
export function resolveStoreDurationOptions(item) {
  if (!item) return [];
  const acq = item.acquisition ?? item.acquisition_mode;
  if (acq !== 'coins') return [];

  const rawOptions = Array.isArray(item.duration_options) ? item.duration_options : [];
  const deduped = new Map();

  for (const opt of rawOptions) {
    if (!opt || typeof opt !== 'object') continue;
    const rawDays = opt.days;
    let days = null;
    if (rawDays !== null && rawDays !== undefined && String(rawDays).trim() !== '') {
      const parsedDays = Math.trunc(Number(rawDays));
      if (!Number.isFinite(parsedDays) || parsedDays <= 0) continue;
      days = parsedDays;
    }

    const rawCoins = Number(opt.price_coins);
    if (!Number.isFinite(rawCoins) || rawCoins <= 0) continue;
    const priceCoins = Math.trunc(rawCoins);

    const rawUsd = Number(opt.price_usd);
    const priceUsd =
      Number.isFinite(rawUsd) && rawUsd > 0 ? rawUsd : Number((priceCoins / 1000).toFixed(2));

    const key = days === null ? 'perm' : String(days);
    if (deduped.has(key)) continue;

    const normalized = {
      days,
      price_coins: priceCoins,
      price_usd: priceUsd,
    };
    if (typeof opt.label_en === 'string' && opt.label_en.trim()) {
      normalized.label_en = opt.label_en.trim();
    }
    if (typeof opt.label_ar === 'string' && opt.label_ar.trim()) {
      normalized.label_ar = opt.label_ar.trim();
    }
    deduped.set(key, normalized);
  }

  if (deduped.size > 0) {
    return Array.from(deduped.values()).sort((a, b) => {
      if (a.days === null && b.days === null) return 0;
      if (a.days === null) return 1;
      if (b.days === null) return -1;
      return a.days - b.days;
    });
  }

  const baseCoins = Number(item.price_coins);
  if (!Number.isFinite(baseCoins) || baseCoins <= 0) return [];
  const priceCoins = Math.trunc(baseCoins);

  const rawDefaultDays = item.default_duration_days;
  let defaultDays = null;
  if (rawDefaultDays !== null && rawDefaultDays !== undefined && String(rawDefaultDays).trim() !== '') {
    const parsedDefault = Math.trunc(Number(rawDefaultDays));
    if (Number.isFinite(parsedDefault) && parsedDefault > 0) {
      defaultDays = parsedDefault;
    }
  }

  const rawBaseUsd = Number(item.price_usd);
  const priceUsd =
    Number.isFinite(rawBaseUsd) && rawBaseUsd > 0 ? rawBaseUsd : Number((priceCoins / 1000).toFixed(2));

  return [
    {
      days: defaultDays,
      price_coins: priceCoins,
      price_usd: priceUsd,
    },
  ];
}

/**
 * Computes remaining validity breakdown for an award or bag gift expiration timestamp.
 */
export function formatRemainingValidity(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) {
    return { expired: false, isPermanent: true, days: 0, hours: 0 };
  }

  const endMs = parseTimestampMs(expiresAt);
  if (endMs === null) {
    return { expired: true, isPermanent: false, days: 0, hours: 0 };
  }

  const diffMs = endMs - nowMs;
  if (diffMs <= 0) {
    return { expired: true, isPermanent: false, days: 0, hours: 0 };
  }

  const days = Math.floor(diffMs / DAY_MS);
  const hours = Math.floor((diffMs % DAY_MS) / HOUR_MS);
  return { expired: false, isPermanent: false, days, hours };
}
