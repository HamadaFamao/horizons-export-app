import { useCallback, useEffect, useState } from 'react';
import { broadcast } from '@/lib/broadcast';
import { useAuth } from '@/contexts/AuthContext';
import useClassicLiveEligibility from '@/hooks/useClassicLiveEligibility';
import { getBroadcastsBusinessMeta } from '@/lib/phase6Service';
import { fetchBroadcasterHonorsMap, honorPriorityScore } from '@/features/competitions/useBroadcasterHonors';

export function sortDiscoveredBroadcasts(items = [], currentUserId = null) {
  return [...items].sort((a, b) => {
    const aOwn = currentUserId && a.host_id === currentUserId ? 1 : 0;
    const bOwn = currentUserId && b.host_id === currentUserId ? 1 : 0;
    if (aOwn !== bOwn) return aOwn - bOwn;
    const promoDiff = Number(Boolean(b.is_promoted)) - Number(Boolean(a.is_promoted));
    if (promoDiff !== 0) return promoDiff;
    const pkDiff = Number(Boolean(b.pk_mode)) - Number(Boolean(a.pk_mode));
    if (pkDiff !== 0) return pkDiff;
    const honorDiff =
      honorPriorityScore(b.broadcaster_honor) - honorPriorityScore(a.broadcaster_honor);
    if (honorDiff !== 0) return honorDiff;
    return Number(b.viewer_count || 0) - Number(a.viewer_count || 0);
  });
}

export default function useActiveLiveBroadcasts({ enabled = true, limit = 10, pollMs = 25000 } = {}) {
  const { user } = useAuth();
  const { classicEligible: qa } = useClassicLiveEligibility();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!enabled || !qa || document.hidden) return;
    setLoading(true);
    try {
      const r = await broadcast('discover');
      const discovered = r.broadcasts || [];
      if (!discovered.length) {
        setItems([]);
        return;
      }
      const [metaMap, honorsMap] = await Promise.all([
        getBroadcastsBusinessMeta(discovered.map((b) => b.id)).catch(() => ({})),
        fetchBroadcasterHonorsMap(discovered.map((b) => b.host_id)).catch(() => ({})),
      ]);
      const enriched = discovered.map((item) => ({
        ...item,
        business_page: metaMap[item.id]?.business_page || null,
        is_promoted: Boolean(metaMap[item.id]?.is_promoted),
        broadcaster_honor: (item.host_id && honorsMap[String(item.host_id)]) || null,
      }));
      setItems(sortDiscoveredBroadcasts(enriched, user?.id).slice(0, limit));
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [enabled, qa, user?.id, limit]);

  useEffect(() => {
    if (!enabled || !qa) {
      setItems([]);
      return undefined;
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, pollMs);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, qa, load, pollMs]);

  return { items, loading, refresh: load };
}
