import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import {
  DEFAULT_COIN_DROP_TIERS,
  fetchCoinDropTierConfigs,
  invalidateCoinDropTierConfigsCache,
} from '@/lib/coinDropService';

const UPDATE_EVENT = 'famo:coin-drop-tiers-updated';
let sharedChannel = null;
let sharedSubscriberCount = 0;

function notifyUpdated() {
  invalidateCoinDropTierConfigsCache();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
  }
}

function subscribeRealtime() {
  sharedSubscriberCount += 1;
  if (!sharedChannel) {
    sharedChannel = supabase
      .channel('coin-drop-tier-configs-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'coin_drop_tier_configs' },
        () => {
          notifyUpdated();
        }
      )
      .subscribe();
  }
  return () => {
    sharedSubscriberCount = Math.max(0, sharedSubscriberCount - 1);
    if (sharedSubscriberCount === 0 && sharedChannel) {
      const ch = sharedChannel;
      sharedChannel = null;
      void supabase.removeChannel(ch);
    }
  };
}

export function useCoinDropTierConfigs() {
  const [tierConfigs, setTierConfigs] = useState(DEFAULT_COIN_DROP_TIERS);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (force = false) => {
    const map = await fetchCoinDropTierConfigs({ force });
    setTierConfigs(map);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchCoinDropTierConfigs({ force: false }).then((map) => {
      if (!active) return;
      setTierConfigs(map);
      setLoading(false);
    });

    const onUpdated = () => {
      fetchCoinDropTierConfigs({ force: true }).then((map) => {
        if (active) setTierConfigs(map);
      });
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(UPDATE_EVENT, onUpdated);
    }
    const unsub = subscribeRealtime();

    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener(UPDATE_EVENT, onUpdated);
      }
      unsub();
    };
  }, []);

  return { tierConfigs, loading, reload: () => load(true) };
}
