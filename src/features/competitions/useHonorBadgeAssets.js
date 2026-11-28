import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { safeArtwork } from './model';
import {
  HONOR_BADGE_TRACKS,
  createEmptyHonorBadgeMap,
  normalizeHonorBadgeAssets,
} from './honorBadgeAssets';

let storeState = {
  map: createEmptyHonorBadgeMap(),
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
 * Fetches all linked Career Honor Badge images from Supabase (cached in-memory).
 */
export async function fetchHonorBadgeAssets({ force = false } = {}) {
  if (storeState.loaded && !force) {
    return storeState;
  }
  if (inFlightPromise && !force) {
    return inFlightPromise;
  }

  inFlightPromise = (async () => {
    try {
      const { data, error } = await supabase.rpc('get_championship_honor_badge_assets');
      if (!error && Array.isArray(data)) {
        const normalized = normalizeHonorBadgeAssets(data);
        storeState = {
          map: normalized.byTrack,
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
 * Updates the shared client badge cache immediately after an admin save or reset.
 */
export function applyHonorBadgeAssetUpdate({ track, tier, image_url = null, storage_path = null, updated_at = null }) {
  const tierNum = Number(tier);
  if (!HONOR_BADGE_TRACKS.includes(track) || !Number.isInteger(tierNum) || tierNum < 1 || tierNum > 6) {
    return;
  }
  const cleanUrl = safeArtwork(image_url);
  const nextMap = {
    broadcaster: { ...storeState.map.broadcaster },
    video_creator: { ...storeState.map.video_creator },
  };
  nextMap[track][tierNum] = cleanUrl;

  const nextRecords = {
    ...storeState.records,
    [`${track}:${tierNum}`]: {
      track,
      tier: tierNum,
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
    window.dispatchEvent(new CustomEvent('famo-honor-badges-updated'));
  }
}

/**
 * React hook subscribing to live Career Honor Badge assets across all surfaces.
 */
export function useHonorBadgeAssets() {
  const [snapshot, setSnapshot] = useState(storeState);

  useEffect(() => {
    const handleUpdate = (next) => setSnapshot(next);
    listeners.add(handleUpdate);
    setSnapshot(storeState);

    if (!storeState.loaded) {
      void fetchHonorBadgeAssets();
    }

    const handleWindowEvent = () => {
      void fetchHonorBadgeAssets({ force: true });
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('famo-honor-badges-updated', handleWindowEvent);
    }

    return () => {
      listeners.delete(handleUpdate);
      if (typeof window !== 'undefined') {
        window.removeEventListener('famo-honor-badges-updated', handleWindowEvent);
      }
    };
  }, []);

  const refresh = useCallback(() => fetchHonorBadgeAssets({ force: true }), []);

  return {
    map: snapshot.map,
    records: snapshot.records,
    loaded: snapshot.loaded,
    refresh,
  };
}

export default useHonorBadgeAssets;
