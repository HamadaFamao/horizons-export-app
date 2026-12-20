import { supabase } from '@/lib/supabaseClient';
import {
  DEFAULT_COIN_DROP_TIERS,
  buildCoinDropGlobalBannerPayload,
} from './coinDropUtils.js';

export {
  MIN_COIN_DROP_AMOUNT,
  MAX_COIN_DROP_AMOUNT,
  COIN_DROP_GLOBAL_BANNER_MIN_COINS,
  COIN_DROP_DURATION_SECONDS,
  COIN_DROP_AMOUNT_PRESETS,
  COIN_DROP_SLOTS_PRESETS,
  COIN_DROP_TIER_ORDER,
  COIN_DROP_ASSETS,
  DEFAULT_COIN_DROP_TIERS,
  resolveCoinDropTier,
  getCoinDropTierMeta,
  buildCoinDropGiftPresentation,
  buildCoinDropGlobalBannerPayload,
  parseSafeTimestampMs,
  computeServerClockOffsetMs,
  getCoinDropRemainingSeconds,
  isCoinDropActive,
  isCoinDropClaimableByUser,
  resolveActiveRainDrop,
  mergeRoomChatTimeline,
  filterSessionSettledCoinDrops,
  formatDropCountdown,
} from './coinDropUtils.js';

const TIER_CONFIG_CACHE_TTL_MS = 60_000;
let tierConfigsCache = null;
let tierConfigsFetchedAt = 0;
let tierConfigsInFlight = null;

function normalizeTierConfigRows(rows) {
  const map = {
    chest: { ...DEFAULT_COIN_DROP_TIERS.chest },
    plane: { ...DEFAULT_COIN_DROP_TIERS.plane },
    eagle: { ...DEFAULT_COIN_DROP_TIERS.eagle },
  };
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (row && (row.tier === 'chest' || row.tier === 'plane' || row.tier === 'eagle')) {
        map[row.tier] = { ...map[row.tier], ...row };
      }
    }
  }
  return map;
}

export function invalidateCoinDropTierConfigsCache() {
  tierConfigsCache = null;
  tierConfigsFetchedAt = 0;
}

export async function fetchCoinDropTierConfigs({ force = false } = {}) {
  const now = Date.now();
  if (!force && tierConfigsCache && now - tierConfigsFetchedAt < TIER_CONFIG_CACHE_TTL_MS) {
    return tierConfigsCache;
  }
  if (!force && tierConfigsInFlight) {
    return tierConfigsInFlight;
  }

  tierConfigsInFlight = (async () => {
    try {
      const { data, error } = await supabase
        .from('coin_drop_tier_configs')
        .select('*')
        .order('min_coins', { ascending: true });
      if (error) throw error;
      const normalized = normalizeTierConfigRows(data);
      tierConfigsCache = normalized;
      tierConfigsFetchedAt = Date.now();
      return normalized;
    } catch (err) {
      console.warn('[coinDropService] fetchCoinDropTierConfigs failed:', err?.message || err);
      return tierConfigsCache || normalizeTierConfigRows([]);
    } finally {
      tierConfigsInFlight = null;
    }
  })();

  return tierConfigsInFlight;
}

export async function adminSaveCoinDropTierConfig(tier, payload) {
  const { data, error } = await supabase.rpc('admin_upsert_coin_drop_tier_config', {
    p_tier: tier,
    p_payload: payload,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'admin_upsert_coin_drop_tier_config_failed');
  }
  invalidateCoinDropTierConfigsCache();
  return data?.config || null;
}

export async function createCoinDrop({ surface, contextId, totalCoins, maxClaims = 10 }) {
  const { data, error } = await supabase.rpc('create_coin_drop', {
    p_surface: surface,
    p_context_id: contextId,
    p_total_coins: Math.round(Number(totalCoins) || 0),
    p_max_claims: Math.round(Number(maxClaims) || 10),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'create_coin_drop_failed');
  }
  return data;
}

export async function claimCoinDrop(dropId) {
  const { data, error } = await supabase.rpc('claim_coin_drop', {
    p_drop_id: dropId,
  });
  if (error) throw error;
  return data;
}

export async function listContextCoinDrops({ surface, contextId, limit = 15 }) {
  if (!surface || !contextId) return { drops: [], serverNow: null };
  const { data, error } = await supabase.rpc('list_context_coin_drops', {
    p_surface: surface,
    p_context_id: contextId,
    p_limit: limit,
  });
  if (error) throw error;
  return {
    drops: Array.isArray(data?.drops) ? data.drops : [],
    serverNow: data?.server_now || null,
  };
}

export async function settleExpiredCoinDrops({ surface = null, contextId = null } = {}) {
  const { data, error } = await supabase.rpc('settle_expired_coin_drops', {
    p_surface: surface,
    p_context_id: contextId,
  });
  if (error) throw error;
  return Number(data || 0);
}

export async function publishCoinDropGlobalBanner(
  drop,
  { tierConfigs = null, isAr = true, channel = null } = {}
) {
  const payload = buildCoinDropGlobalBannerPayload({ drop, tierConfigs, isAr });
  if (!payload) return null;
  const targetChannel = channel || supabase.channel('global_large_gifts');
  await targetChannel.send({
    type: 'broadcast',
    event: 'large_gift_banner',
    payload,
  });
  return payload;
}
