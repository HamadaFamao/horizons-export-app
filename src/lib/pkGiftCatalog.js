import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

const catalogCache = new Map();

/**
 * Resolves catalog metadata (`name_en`, `name_ar`, `icon_url`, `animation_asset_url`)
 * for PK `recent_gifts` rows that only carry `gift_id`.
 */
export function useResolvedGiftCatalog(giftIds = []) {
  const key = [...new Set(giftIds.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0))]
    .sort((a, b) => a - b)
    .join(',');
  const [entries, setEntries] = useState(() => {
    const initial = {};
    if (key) {
      for (const id of key.split(',')) {
        const hit = catalogCache.get(Number(id));
        if (hit) initial[Number(id)] = hit;
      }
    }
    return initial;
  });

  useEffect(() => {
    if (!key) return;
    const ids = key.split(',').map(Number);
    const cached = {};
    const missing = [];
    for (const id of ids) {
      if (catalogCache.has(id)) cached[id] = catalogCache.get(id);
      else missing.push(id);
    }
    if (Object.keys(cached).length) {
      setEntries((prev) => ({ ...prev, ...cached }));
    }
    if (!missing.length) return;
    let alive = true;
    void supabase
      .from('gift_catalog')
      .select('id,name_en,name_ar,icon_url,animation_asset_url,animation_asset_type')
      .in('id', missing)
      .then(({ data }) => {
        if (!alive || !Array.isArray(data)) return;
        const fresh = {};
        for (const row of data) {
          catalogCache.set(Number(row.id), row);
          fresh[Number(row.id)] = row;
        }
        if (Object.keys(fresh).length) {
          setEntries((prev) => ({ ...prev, ...fresh }));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);

  return entries;
}

/**
 * Deduplicates incoming Team PK `recent_gifts` against a shared `seenSet`
 * keyed by `gift:<sent_gift_id>` so cross-host PK gifts trigger once without
 * replaying on local recipients whose `state.giftEvents` already queued them.
 */
export function dedupeTeamPkGifts({ recentGifts = [], seenSet, now = Date.now(), maxAgeMs = 15000 }) {
  if (!Array.isArray(recentGifts) || !recentGifts.length || !seenSet) return [];
  const ordered = [...recentGifts].sort((a, b) => Number(a?.sent_gift_id || 0) - Number(b?.sent_gift_id || 0));
  const fresh = [];
  for (const g of ordered) {
    const id = g?.sent_gift_id ?? g?.id;
    if (id == null) continue;
    const key = 'gift:' + String(id);
    if (seenSet.has(key)) continue;
    seenSet.add(key);
    const at = Date.parse(g.accepted_at || g.created_at);
    if (!Number.isFinite(at) || now - at < maxAgeMs) {
      fresh.push(g);
    }
  }
  while (seenSet.size > 500) seenSet.delete(seenSet.values().next().value);
  return fresh;
}
