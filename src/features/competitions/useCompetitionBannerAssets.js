import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { safeArtwork } from './model';
import {
  COMPETITION_BANNER_SERIES,
  createEmptyCompetitionBannerMap,
  normalizeCompetitionBannerAssets,
} from './competitionBannerAssets';

let storeState = {
  map: createEmptyCompetitionBannerMap(),
  records: {},
  loaded: false,
};

let inFlightPromise = null;
const listeners = new Set();

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener(storeState);
    } catch {
      /* ignore listener errors */
    }
  }
}

/**
 * Fetches all custom competition banner backgrounds from Supabase (cached in-memory).
 */
export async function fetchCompetitionBannerAssets({ force = false } = {}) {
  if (storeState.loaded && !force) {
    return storeState;
  }
  if (inFlightPromise && !force) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const { data, error } = await supabase.rpc('get_championship_banner_assets');
      if (!error && Array.isArray(data)) {
        const normalized = normalizeCompetitionBannerAssets(data);
        storeState = {
          map: normalized.bySeries,
          records: normalized.records,
          loaded: true,
        };
        notifyListeners();
      } else {
        storeState = { ...storeState, loaded: true };
        notifyListeners();
      }
    } catch {
      storeState = { ...storeState, loaded: true };
      notifyListeners();
    } finally {
      inFlightPromise = null;
    }
    return storeState;
  })();

  return inFlightPromise;
}

/**
 * Updates the shared client banner cache immediately after an admin save or reset.
 */
export function applyCompetitionBannerAssetUpdate({
  series_key,
  image_url = null,
  storage_path = null,
  updated_at = null,
}) {
  if (!COMPETITION_BANNER_SERIES.includes(series_key)) {
    return;
  }
  const cleanUrl = safeArtwork(image_url);
  const nextMap = { ...storeState.map, [series_key]: cleanUrl };
  const nextRecords = {
    ...storeState.records,
    [series_key]: {
      series_key,
      image_url: cleanUrl,
      storage_path: cleanUrl ? (storage_path || null) : null,
      updated_at: updated_at || new Date().toISOString(),
    },
  };

  storeState = {
    map: nextMap,
    records: nextRecords,
    loaded: true,
  };
  notifyListeners();

  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('famo-competition-banners-updated'));
  }
}

/**
 * React hook subscribing to live Competition Banner assets across all public & admin surfaces.
 */
export function useCompetitionBannerAssets() {
  const [snapshot, setSnapshot] = useState(storeState);

  useEffect(() => {
    const handleUpdate = (next) => setSnapshot(next);
    listeners.add(handleUpdate);
    setSnapshot(storeState);

    if (!storeState.loaded) {
      void fetchCompetitionBannerAssets();
    }

    const handleWindowEvent = () => {
      void fetchCompetitionBannerAssets({ force: true });
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('famo-competition-banners-updated', handleWindowEvent);
    }

    return () => {
      listeners.delete(handleUpdate);
      if (typeof window !== 'undefined') {
        window.removeEventListener('famo-competition-banners-updated', handleWindowEvent);
      }
    };
  }, []);

  const refresh = useCallback(() => fetchCompetitionBannerAssets({ force: true }), []);

  return {
    map: snapshot.map,
    records: snapshot.records,
    loaded: snapshot.loaded,
    refresh,
  };
}
