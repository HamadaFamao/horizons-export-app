import { supabase } from '@/lib/supabaseClient';
export {
  MIN_COIN_DROP_AMOUNT,
  MAX_COIN_DROP_AMOUNT,
  COIN_DROP_DURATION_SECONDS,
  COIN_DROP_AMOUNT_PRESETS,
  COIN_DROP_SLOTS_PRESETS,
  COIN_DROP_ASSETS,
  resolveCoinDropTier,
  getCoinDropTierMeta,
  getCoinDropRemainingSeconds,
  isCoinDropActive,
  formatDropCountdown,
} from './coinDropUtils.js';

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
  if (!surface || !contextId) return [];
  const { data, error } = await supabase.rpc('list_context_coin_drops', {
    p_surface: surface,
    p_context_id: contextId,
    p_limit: limit,
  });
  if (error) throw error;
  return Array.isArray(data?.drops) ? data.drops : [];
}

export async function settleExpiredCoinDrops({ surface = null, contextId = null } = {}) {
  const { data, error } = await supabase.rpc('settle_expired_coin_drops', {
    p_surface: surface,
    p_context_id: contextId,
  });
  if (error) throw error;
  return Number(data || 0);
}
