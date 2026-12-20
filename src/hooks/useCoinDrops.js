import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { toast } from '@/components/ui/use-toast';
import { fetchUserWallet } from '@/lib/walletUtils';
import {
  claimCoinDrop,
  computeServerClockOffsetMs,
  filterSessionSettledCoinDrops,
  isCoinDropActive,
  listContextCoinDrops,
  parseSafeTimestampMs,
} from '@/lib/coinDropService';

export function useCoinDrops({ surface, contextId, userId }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  const [drops, setDrops] = useState([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [hiddenRainDropIds, setHiddenRainDropIds] = useState(() => new Set());
  const [sessionJoinedAtMs, setSessionJoinedAtMs] = useState(null);
  const [claimingDropId, setClaimingDropId] = useState(null);
  const [selectedDropId, setSelectedDropId] = useState(null);

  const sessionJoinedAtMsRef = useRef(null);
  const clockOffsetMsRef = useRef(0);
  const refreshTimerRef = useRef(null);
  const lastExpirySettleRef = useRef(0);
  const mountedRef = useRef(true);

  const getSyncedNow = useCallback(() => Date.now() + clockOffsetMsRef.current, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    };
  }, []);

  const refreshDrops = useCallback(async () => {
    if (!surface || !contextId || !userId) {
      if (mountedRef.current) setDrops([]);
      return;
    }
    try {
      const { drops: list, serverNow } = await listContextCoinDrops({
        surface,
        contextId,
        limit: 15,
      });
      if (!mountedRef.current) return;
      if (serverNow) {
        clockOffsetMsRef.current = computeServerClockOffsetMs(serverNow, Date.now());
      }
      const syncedNow = getSyncedNow();
      if (sessionJoinedAtMsRef.current === null) {
        sessionJoinedAtMsRef.current = syncedNow;
        setSessionJoinedAtMs(syncedNow);
      }
      setDrops(Array.isArray(list) ? list : []);
      setNowMs(syncedNow);
    } catch (err) {
      console.warn('[useCoinDrops] refresh failed:', err?.message || err);
    }
  }, [surface, contextId, userId, getSyncedNow]);

  const scheduleRefresh = useCallback(
    (delayMs = 250) => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      refreshTimerRef.current = setTimeout(() => {
        void refreshDrops();
      }, delayMs);
    },
    [refreshDrops]
  );

  // Reset tracking when switching room/broadcast
  useEffect(() => {
    clockOffsetMsRef.current = 0;
    sessionJoinedAtMsRef.current = null;
    setSessionJoinedAtMs(null);
    setHiddenRainDropIds(new Set());
    setSelectedDropId(null);
    if (!contextId || !userId) {
      setDrops([]);
      return undefined;
    }
    void refreshDrops();

    const channel = supabase
      .channel(`coin-drops-${surface}-${contextId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'coin_drops',
          filter: `context_id=eq.${contextId}`,
        },
        () => {
          scheduleRefresh(120);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'coin_drop_claims',
        },
        () => {
          scheduleRefresh(220);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [surface, contextId, userId, refreshDrops, scheduleRefresh]);

  // 1-second synced clock tick while any drop is active + auto-settle on 60s expiry
  useEffect(() => {
    const hasPendingActive = drops.some((d) => d.status === 'active');
    if (!hasPendingActive) return undefined;

    const timer = setInterval(() => {
      const t = getSyncedNow();
      setNowMs(t);
      const hasExpiredNow = drops.some((d) => {
        if (d.status !== 'active' || !d.expires_at) return false;
        const expMs = parseSafeTimestampMs(d.expires_at);
        return expMs !== null && expMs <= t;
      });
      if (hasExpiredNow && t - lastExpirySettleRef.current > 2500) {
        lastExpirySettleRef.current = t;
        void refreshDrops();
      }
    }, 1000);

    // Lightweight safety refresh while active in case a Realtime packet was missed on room join
    const syncTimer = setInterval(() => {
      void refreshDrops();
    }, 8000);

    return () => {
      clearInterval(timer);
      clearInterval(syncTimer);
    };
  }, [drops, refreshDrops, getSyncedNow]);

  // Sort active drops oldest-first so Drop #1 stays first in queue and Drop #2 follows without pushing #1 away
  const activeDrops = useMemo(() => {
    return drops
      .filter((d) => isCoinDropActive(d, nowMs))
      .sort((a, b) => {
        const ta = parseSafeTimestampMs(a.created_at) ?? 0;
        const tb = parseSafeTimestampMs(b.created_at) ?? 0;
        return ta - tb || String(a.id).localeCompare(String(b.id));
      });
  }, [drops, nowMs]);

  const settledDrops = useMemo(
    () => filterSessionSettledCoinDrops(drops, nowMs, sessionJoinedAtMs),
    [drops, nowMs, sessionJoinedAtMs]
  );

  const clearSettledHistory = useCallback(() => {
    const t = getSyncedNow();
    sessionJoinedAtMsRef.current = t;
    setSessionJoinedAtMs(t);
  }, [getSyncedNow]);

  const selectedDrop = useMemo(
    () => (selectedDropId ? drops.find((d) => d.id === selectedDropId) || null : null),
    [drops, selectedDropId]
  );

  const dismissRain = useCallback((dropId) => {
    if (!dropId) return;
    setHiddenRainDropIds((prev) => {
      const next = new Set(prev);
      next.add(dropId);
      return next;
    });
  }, []);

  const claimDrop = useCallback(
    async (dropId) => {
      if (!dropId || claimingDropId) return null;
      const target = drops.find((d) => d.id === dropId);
      if (target && target.sender_id === userId) {
        setSelectedDropId(dropId);
        toast({
          title: isAr ? 'لا يمكن للراسل الالتقاط' : 'Sender cannot claim',
          description: isAr
            ? 'الالتقاط للزائرين والمضيف فقط. إذا تبقى أي مبلغ بعد 60 ثانية سيُسترد لك تلقائياً.'
            : 'Only viewers and host can catch coins. Any unclaimed amount refunds to you after 60s.',
        });
        return null;
      }

      setClaimingDropId(dropId);
      try {
        const res = await claimCoinDrop(dropId);
        if (res?.success) {
          const amount = Number(res.coins_received || 0);
          toast({
            title: isAr
              ? `🎉 مبروك! التقطت +${amount.toLocaleString()} عملة`
              : `🎉 Caught +${amount.toLocaleString()} coins!`,
            description: isAr
              ? 'تمت إضافة العملات مباشرة إلى محفظتك.'
              : 'Coins have been added directly to your wallet.',
          });
          if (userId) fetchUserWallet(userId).catch(() => {});
          await refreshDrops();
          return res;
        }

        const err = res?.error;
        if (err === 'already_claimed') {
          toast({
            title: isAr ? 'لقد التقطت حصتك مسبقاً' : 'Already claimed',
            description: isAr
              ? 'لك حصة واحدة من كل توزيع عملات.'
              : 'Each user can claim once per coin drop.',
          });
        } else if (err === 'sender_cannot_claim') {
          toast({
            title: isAr ? 'لا يمكن للراسل الالتقاط' : 'Sender cannot claim',
          });
        } else if (err === 'drop_expired' || err === 'drop_completed') {
          toast({
            title: isAr ? 'انتهى التوزيع' : 'Coin drop ended',
            description: isAr
              ? 'تم التقاط جميع العملات أو انتهى الوقت.'
              : 'All coins were caught or the timer ended.',
          });
        } else {
          toast({
            title: isAr ? 'تعذر الالتقاط' : 'Could not claim',
            variant: 'destructive',
          });
        }
        await refreshDrops();
        return res;
      } catch (err) {
        toast({
          title: isAr ? 'تعذر الالتقاط' : 'Could not claim',
          description: err?.message,
          variant: 'destructive',
        });
        return null;
      } finally {
        if (mountedRef.current) setClaimingDropId(null);
      }
    },
    [claimingDropId, drops, userId, isAr, refreshDrops]
  );

  return {
    drops,
    activeDrops,
    settledDrops,
    nowMs,
    hiddenRainDropIds,
    dismissRain,
    clearSettledHistory,
    claimDrop,
    claimingDropId,
    refreshDrops,
    selectedDrop,
    setSelectedDropId,
  };
}
