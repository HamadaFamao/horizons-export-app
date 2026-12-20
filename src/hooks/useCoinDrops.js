import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { toast } from '@/components/ui/use-toast';
import { fetchUserWallet } from '@/lib/walletUtils';
import {
  claimCoinDrop,
  isCoinDropActive,
  listContextCoinDrops,
} from '@/lib/coinDropService';

export function useCoinDrops({ surface, contextId, userId }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  const [drops, setDrops] = useState([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rainDropId, setRainDropId] = useState(null);
  const [claimingDropId, setClaimingDropId] = useState(null);
  const [selectedDropId, setSelectedDropId] = useState(null);

  const seenDropIdsRef = useRef(new Set());
  const initialLoadedRef = useRef(false);
  const refreshTimerRef = useRef(null);
  const lastExpirySettleRef = useRef(0);
  const mountedRef = useRef(true);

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
      const list = await listContextCoinDrops({ surface, contextId, limit: 15 });
      if (!mountedRef.current) return;
      setDrops(list);
      const now = Date.now();
      setNowMs(now);

      // Launch rain overlay automatically when a brand-new active drop arrives
      if (!initialLoadedRef.current) {
        initialLoadedRef.current = true;
        list.forEach((d) => seenDropIdsRef.current.add(d.id));
        const activeFirst = list.find((d) => isCoinDropActive(d, now));
        if (activeFirst) {
          setRainDropId(activeFirst.id);
        }
      } else {
        for (const d of list) {
          if (!seenDropIdsRef.current.has(d.id)) {
            seenDropIdsRef.current.add(d.id);
            if (isCoinDropActive(d, now)) {
              setRainDropId(d.id);
              break;
            }
          }
        }
      }
    } catch (err) {
      console.warn('[useCoinDrops] refresh failed:', err?.message || err);
    }
  }, [surface, contextId, userId]);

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
    seenDropIdsRef.current = new Set();
    initialLoadedRef.current = false;
    setRainDropId(null);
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

  // 1-second clock tick while any drop is active + auto-settle on 60s expiry
  useEffect(() => {
    const hasPendingActive = drops.some((d) => d.status === 'active');
    if (!hasPendingActive) return undefined;

    const timer = setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      const hasExpiredNow = drops.some(
        (d) => d.status === 'active' && d.expires_at && Date.parse(d.expires_at) <= t
      );
      if (hasExpiredNow && t - lastExpirySettleRef.current > 2500) {
        lastExpirySettleRef.current = t;
        void refreshDrops();
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [drops, refreshDrops]);

  const activeDrops = useMemo(
    () => drops.filter((d) => isCoinDropActive(d, nowMs)),
    [drops, nowMs]
  );

  const settledDrops = useMemo(
    () => drops.filter((d) => !isCoinDropActive(d, nowMs)),
    [drops, nowMs]
  );

  const rainDrop = useMemo(() => {
    if (!rainDropId) return null;
    const found = drops.find((d) => d.id === rainDropId) || null;
    return found && isCoinDropActive(found, nowMs) ? found : null;
  }, [drops, rainDropId, nowMs]);

  const selectedDrop = useMemo(
    () => (selectedDropId ? drops.find((d) => d.id === selectedDropId) || null : null),
    [drops, selectedDropId]
  );

  const dismissRain = useCallback(() => setRainDropId(null), []);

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
    rainDrop,
    dismissRain,
    claimDrop,
    claimingDropId,
    refreshDrops,
    selectedDrop,
    setSelectedDropId,
  };
}
