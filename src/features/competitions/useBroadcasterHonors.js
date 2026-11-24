import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

function normalizeHostIds(hostIds) {
  if (!Array.isArray(hostIds)) return [];
  return [...new Set(hostIds.map((id) => (id == null ? '' : String(id).trim())).filter(Boolean))];
}

function hasActiveHonorBadge(honor) {
  if (!honor?.active_badge_horizon) return false;
  if (!honor.active_badge_expires_at) return true;
  const expiresMs = Date.parse(honor.active_badge_expires_at);
  return !Number.isFinite(expiresMs) || expiresMs > Date.now();
}

/**
 * Computes a gentle discovery boost score from a host's broadcaster honors
 * without hiding lower-tier or unranked live broadcasters.
 */
export function honorPriorityScore(honor) {
  if (!honor || typeof honor !== 'object') return 0;
  const tier = Number(honor.current_tier || 0);
  const safeTier = Number.isFinite(tier) && tier > 0 ? tier : 0;
  if (safeTier >= 4) return safeTier;
  if (hasActiveHonorBadge(honor)) return 2;
  return safeTier;
}

/**
 * Fetches active broadcaster honor records keyed by `user_id`.
 * Never throws; returns `{}` cleanly when empty or on any RPC/network failure.
 */
export async function fetchBroadcasterHonorsMap(hostIds = []) {
  const uniqueIds = normalizeHostIds(hostIds);
  if (uniqueIds.length === 0) return {};
  try {
    const { data, error } = await supabase.rpc('get_active_broadcaster_honors', {
      p_host_ids: uniqueIds,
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
 * React hook subscribing to active broadcaster honors for a list of host IDs.
 */
export function useBroadcasterHonors(hostIds = []) {
  const idsKey = useMemo(() => normalizeHostIds(hostIds).sort().join(','), [hostIds]);
  const [honorsMap, setHonorsMap] = useState({});

  useEffect(() => {
    if (!idsKey) {
      setHonorsMap({});
      return undefined;
    }
    let active = true;
    const ids = idsKey.split(',').filter(Boolean);
    fetchBroadcasterHonorsMap(ids).then((next) => {
      if (active) setHonorsMap(next);
    });
    return () => {
      active = false;
    };
  }, [idsKey]);

  return honorsMap;
}

export default useBroadcasterHonors;
