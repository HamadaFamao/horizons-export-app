import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { createAppearanceReader, createAppearanceRequest } from './appearance';

const UUID_RE = /^[0-9a-f-]{36}$/i;
const COSMETIC_SLOTS = ['frame', 'badge', 'chat_bubble', 'vehicle'];

function appearanceMapsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const uid of keysA) {
    const slotsA = a[uid];
    const slotsB = b[uid];
    if (!slotsB) return false;
    for (const slot of COSMETIC_SLOTS) {
      const itemA = slotsA?.[slot];
      const itemB = slotsB?.[slot];
      if (!itemA && !itemB) continue;
      if (!itemA || !itemB) return false;
      if (
        itemA.item_id !== itemB.item_id ||
        itemA.revision !== itemB.revision ||
        itemA.image_url !== itemB.image_url ||
        itemA.tone !== itemB.tone ||
        itemA.style_meta?.video_url !== itemB.style_meta?.video_url
      ) {
        return false;
      }
    }
  }
  return true;
}

export default function useCosmeticAppearance({
  surface,
  contextId,
  targets = [],
  enabled = true,
}) {
  const { user, session } = useAuth();
  const [snapshot, setSnapshot] = useState(null);

  const rawTargets = Array.isArray(targets) ? targets : [];
  const idsKey = [...new Set(rawTargets.filter((x) => typeof x === 'string' && UUID_RE.test(x)))]
    .sort()
    .slice(0, 50)
    .join('|');
  const ids = useMemo(() => (idsKey ? idsKey.split('|') : []), [idsKey]);

  const scopeKey = JSON.stringify([
    user?.id ?? null,
    session?.access_token ?? null,
    surface ?? null,
    contextId ?? null,
    Boolean(enabled),
  ]);

  useEffect(() => {
    if (!enabled || !user?.id || !contextId || !ids.length) {
      setSnapshot((prev) => (prev === null ? prev : null));
      return undefined;
    }

    const allowed = new Set(ids);
    setSnapshot((prev) => {
      if (!prev || prev.scopeKey !== scopeKey) return null;
      const prevMap = prev.map || {};
      const nextMap = {};
      let changed = false;
      for (const [uid, value] of Object.entries(prevMap)) {
        if (allowed.has(uid)) {
          nextMap[uid] = value;
        } else {
          changed = true;
        }
      }
      return changed ? { scopeKey, map: nextMap } : prev;
    });

    let active = true;
    const reader = createAppearanceReader({
      read: createAppearanceRequest(supabase, {
        viewerId: user.id,
        surface,
        contextId,
        targets: ids,
      }),
      onChange: (map) => {
        if (!active) return;
        const nextMap = map && typeof map === 'object' ? map : {};
        setSnapshot((prev) =>
          prev && prev.scopeKey === scopeKey && appearanceMapsEqual(prev.map, nextMap)
            ? prev
            : { scopeKey, map: nextMap }
        );
      },
    });

    const refresh = () => {
      if (
        typeof document === 'undefined' ||
        !document.visibilityState ||
        document.visibilityState === 'visible'
      ) {
        reader.update();
      }
    };

    reader.update();
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', refresh);
      window.addEventListener('famo-cosmetics-changed', refresh);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', refresh);
    }

    return () => {
      active = false;
      reader.dispose();
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', refresh);
        window.removeEventListener('famo-cosmetics-changed', refresh);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', refresh);
      }
    };
  }, [scopeKey, ids, enabled, user?.id, surface, contextId]);

  return useMemo(() => {
    if (!enabled || !user?.id || !contextId || !ids.length) return {};
    if (!snapshot || snapshot.scopeKey !== scopeKey) return {};
    const out = {};
    for (const id of ids) {
      if (snapshot.map && snapshot.map[id]) {
        out[id] = snapshot.map[id];
      }
    }
    return out;
  }, [enabled, user?.id, contextId, ids, scopeKey, snapshot]);
}
