import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { useCompetition } from './CompetitionContext';

const CACHE_TTL_MS = 60_000;

let cachedState = {
  value: { featuredGiftId: null, competitionId: null, competitionTitle: null },
  fetchedAt: 0,
};
let inflightPromise = null;

function extractFeaturedInfo(payload) {
  const list = payload?.competitions || [];
  const active = list.find(
    c => c && c.state === 'active' && !c.cancellation_reason && c.competition_type === 'weekly_gift'
  ) || list.find(c => c && c.state === 'active' && !c.cancellation_reason) || null;

  if (!active) {
    return { featuredGiftId: null, competitionId: null, competitionTitle: null };
  }

  const rawId = active.featured_gift_id ?? active.gift_snapshot?.id ?? null;
  return {
    featuredGiftId: rawId != null ? String(rawId) : null,
    competitionId: active.id || null,
    competitionTitle: active.title || null,
  };
}

async function fetchFeaturedInfo(adapter, signal) {
  const now = Date.now();
  if (now - cachedState.fetchedAt < CACHE_TTL_MS) {
    return cachedState.value;
  }
  if (!inflightPromise) {
    inflightPromise = (async () => {
      try {
        let payload = null;
        if (adapter && adapter.kind !== 'unavailable' && typeof adapter.listCompetitions === 'function') {
          payload = await adapter.listCompetitions({ signal });
        } else {
          const { data, error } = await supabase.rpc('competition_public_read', {
            p_op: 'list',
            p_input: {},
          });
          if (!error) payload = data;
        }
        const next = extractFeaturedInfo(payload);
        cachedState = { value: next, fetchedAt: Date.now() };
        return next;
      } catch {
        return cachedState.value;
      } finally {
        inflightPromise = null;
      }
    })();
  }
  return inflightPromise;
}

export function isFeaturedCompetitionGift(gift, featuredGiftId) {
  if (!gift || !featuredGiftId) return false;
  const gid = gift.gift_id ?? gift.id;
  return gid != null && String(gid) === String(featuredGiftId);
}

export function sortWithFeaturedGiftFirst(list, featuredGiftId) {
  if (!Array.isArray(list) || !featuredGiftId) return list;
  const idx = list.findIndex(g => isFeaturedCompetitionGift(g, featuredGiftId));
  if (idx <= 0) return list;
  return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
}

export function useFeaturedCompetitionGift() {
  const { adapter } = useCompetition();
  const [info, setInfo] = useState(() => cachedState.value);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetchFeaturedInfo(adapter, controller.signal).then(next => {
      if (active && next) setInfo(next);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [adapter]);

  return info;
}
