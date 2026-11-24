import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

function normalizeCreatorIds(creatorIds) {
  if (!Array.isArray(creatorIds)) return [];
  return [...new Set(creatorIds.map((id) => (id == null ? '' : String(id).trim())).filter(Boolean))];
}

function hasActiveCreatorHonorBadge(honor) {
  if (!honor?.active_badge_horizon) return false;
  if (!honor.active_badge_expires_at) return true;
  const expiresMs = Date.parse(honor.active_badge_expires_at);
  return !Number.isFinite(expiresMs) || expiresMs > Date.now();
}

/**
 * Resolves the effective creator honor tier to display (equipped tier, current tier,
 * or tier 1 fallback when an active honor badge exists). Returns 0 when inactive.
 */
export function activeCreatorHonorTier(honor) {
  if (!honor || typeof honor !== 'object') return 0;
  const equippedTier = Number(honor.equipped_tier ?? 0);
  const currentTier = Number(honor.current_tier ?? 0);
  const hasActiveBadge = hasActiveCreatorHonorBadge(honor);
  if (currentTier <= 0 && equippedTier <= 0 && !hasActiveBadge) return 0;
  if (Number.isFinite(equippedTier) && equippedTier >= 1) return equippedTier;
  if (Number.isFinite(currentTier) && currentTier >= 1) return currentTier;
  return hasActiveBadge ? 1 : 0;
}

/**
 * Computes a gentle discovery boost score from a video creator's career honors
 * without hiding lower-tier or unranked creators.
 */
export function creatorHonorPriorityScore(honor) {
  if (!honor || typeof honor !== 'object') return 0;
  const tier = Number(honor.current_tier || 0);
  const safeTier = Number.isFinite(tier) && tier > 0 ? tier : 0;
  if (safeTier >= 4) return safeTier;
  if (hasActiveCreatorHonorBadge(honor)) return 2;
  return safeTier;
}

/**
 * Fetches active video creator honor records keyed by `user_id`.
 * Never throws; returns `{}` cleanly when empty or on any RPC/network failure.
 */
export async function fetchCreatorHonorsMap(creatorIds = []) {
  const uniqueIds = normalizeCreatorIds(creatorIds);
  if (uniqueIds.length === 0) return {};
  try {
    const { data, error } = await supabase.rpc('get_active_creator_honors', {
      p_creator_ids: uniqueIds,
    });
    if (error || !Array.isArray(data)) return {};
    const map = {};
    for (const row of data) {
      if (row && row.user_id) {
        map[String(row.user_id)] = row;
      }
    }
    return map;
  } catch {
    return {};
  }
}

/**
 * React hook subscribing to active video creator honors for a list of creator IDs.
 */
export function useCreatorHonors(creatorIds = []) {
  const idsKey = useMemo(() => normalizeCreatorIds(creatorIds).sort().join(','), [creatorIds]);
  const [honorsMap, setHonorsMap] = useState({});

  useEffect(() => {
    if (!idsKey) {
      setHonorsMap((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return undefined;
    }
    let active = true;
    const ids = idsKey.split(',').filter(Boolean);
    fetchCreatorHonorsMap(ids).then((next) => {
      if (active) setHonorsMap(next);
    });
    return () => {
      active = false;
    };
  }, [idsKey]);

  return honorsMap;
}

export default useCreatorHonors;
