import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { CRUSH_UNREAD_EVENT, getCrushUnreadSummary } from '@/lib/crushApi';

export function useCrushUnread(userId) {
  const [summary, setSummary] = useState({
    enrolled: false,
    crushUnread: 0,
    likesReceived: 0,
    notificationsEnabled: true,
  });

  const channelRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) {
      if (mountedRef.current) {
        setSummary({
          enrolled: false,
          crushUnread: 0,
          likesReceived: 0,
          notificationsEnabled: true,
        });
      }
      return;
    }

    try {
      const res = await getCrushUnreadSummary();
      if (!mountedRef.current || !res) return;
      setSummary({
        enrolled: Boolean(res.enrolled),
        crushUnread: Number(res.unread_messages || 0),
        likesReceived: Number(res.likes_received || 0),
        notificationsEnabled: res.notifications_enabled !== false,
      });
    } catch {
      // Non-blocking badge fetch failure should keep last known state
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setSummary({
        enrolled: false,
        crushUnread: 0,
        likesReceived: 0,
        notificationsEnabled: true,
      });
      return undefined;
    }

    void refresh();

    const channel = supabase
      .channel(`crush_signals_${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'crush_message_signals',
          filter: `recipient_user_id=eq.${userId}`,
        },
        () => {
          void refresh();
        }
      )
      .subscribe();

    channelRef.current = channel;

    const handleLocalEvent = (event) => {
      if (typeof event?.detail?.notificationsEnabled === 'boolean') {
        setSummary((prev) => ({
          ...prev,
          notificationsEnabled: event.detail.notificationsEnabled,
        }));
      }
      void refresh();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    };

    window.addEventListener(CRUSH_UNREAD_EVENT, handleLocalEvent);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener(CRUSH_UNREAD_EVENT, handleLocalEvent);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [userId, refresh]);

  const crushBadge = summary.notificationsEnabled ? summary.crushUnread : 0;

  return {
    ...summary,
    crushBadge,
    refresh,
  };
}
