import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { updateLastSeen } from '@/lib/lastSeenUtils';

export const PRESENCE_CHANNEL_NAME = 'famo-online-presence';
const ROUTE_THROTTLE_MS = 20_000;
const HEARTBEAT_INTERVAL_MS = 60_000;
const PUBLIC_PAGES = ['/auth', '/login', '/signup', '/landing'];

let currentOnlineIds = new Set();
const presenceListeners = new Set();

function publishOnlineIds(nextSet) {
  currentOnlineIds = nextSet;
  presenceListeners.forEach((listener) => {
    try {
      listener(nextSet);
    } catch {
      /* ignore listener errors */
    }
  });
}

function extractOnlineIds(state) {
  const next = new Set();
  if (!state || typeof state !== 'object') return next;
  for (const [key, metas] of Object.entries(state)) {
    if (key) next.add(String(key));
    if (Array.isArray(metas)) {
      for (const meta of metas) {
        if (meta?.user_id) next.add(String(meta.user_id));
      }
    }
  }
  return next;
}

export function useOnlinePresenceIds() {
  const [onlineIds, setOnlineIds] = useState(() => currentOnlineIds);

  useEffect(() => {
    setOnlineIds(currentOnlineIds);
    presenceListeners.add(setOnlineIds);
    return () => {
      presenceListeners.delete(setOnlineIds);
    };
  }, []);

  return onlineIds;
}

/**
 * Hook to update last_seen timestamp when user is active and maintain
 * lightweight Realtime Presence tracking on `famo-online-presence`.
 */
export const useUpdateLastSeen = () => {
  const location = useLocation();
  const { user } = useAuth();
  const userId = user?.id || null;
  const lastUpdateAtRef = useRef(0);
  const channelRef = useRef(null);
  const isSubscribedRef = useRef(false);

  const isPublicPage = PUBLIC_PAGES.some((page) =>
    location.pathname.startsWith(page)
  );

  // Realtime Presence channel lifecycle bound to authenticated userId
  useEffect(() => {
    if (!userId || typeof supabase?.channel !== 'function') {
      isSubscribedRef.current = false;
      channelRef.current = null;
      if (currentOnlineIds.size > 0) {
        publishOnlineIds(new Set());
      }
      return undefined;
    }

    const channel = supabase.channel(PRESENCE_CHANNEL_NAME, {
      config: { presence: { key: userId } },
    });
    channelRef.current = channel;
    isSubscribedRef.current = false;

    const syncState = () => {
      try {
        const state = channel.presenceState?.();
        publishOnlineIds(extractOnlineIds(state));
      } catch {
        /* ignore presence read error */
      }
    };

    const trackPresence = () => {
      if (!isSubscribedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }
      try {
        void channel.track?.({ user_id: userId, at: new Date().toISOString() });
      } catch {
        /* ignore presence track error */
      }
    };

    channel
      .on('presence', { event: 'sync' }, syncState)
      .on('presence', { event: 'join' }, syncState)
      .on('presence', { event: 'leave' }, syncState)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          isSubscribedRef.current = true;
          trackPresence();
          syncState();
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
          isSubscribedRef.current = false;
        }
      });

    return () => {
      isSubscribedRef.current = false;
      channelRef.current = null;
      try {
        void supabase.removeChannel?.(channel);
      } catch {
        /* ignore cleanup error */
      }
    };
  }, [userId]);

  // Throttled DB last_seen heartbeat on route navigation, visibility, and 60s interval
  useEffect(() => {
    if (!userId || isPublicPage) {
      return undefined;
    }

    const isTabVisible = () =>
      typeof document === 'undefined' || document.visibilityState === 'visible';

    const pulse = async (force = false) => {
      if (!isTabVisible()) return;
      const now = Date.now();
      if (!force && now - lastUpdateAtRef.current < ROUTE_THROTTLE_MS) {
        return;
      }
      lastUpdateAtRef.current = now;
      if (isSubscribedRef.current && channelRef.current) {
        try {
          void channelRef.current.track?.({
            user_id: userId,
            at: new Date(now).toISOString(),
          });
        } catch {
          /* ignore track error */
        }
      }
      await updateLastSeen(userId);
    };

    void pulse(false);

    const intervalId = setInterval(() => {
      void pulse(true);
    }, HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (isTabVisible()) {
        void pulse(false);
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [userId, isPublicPage, location.pathname]);
};

export default useUpdateLastSeen;
