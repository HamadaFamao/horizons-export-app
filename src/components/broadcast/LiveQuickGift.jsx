import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Flame, Gift } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { giftRequestBatch } from '@/lib/giftRequest';
import { getCachedStageGiftCatalog, loadStageGiftCatalog } from '@/lib/stageGiftCatalog';
import { GiftAsset } from '@/components/room/GiftPanel';
import { useToast } from '@/components/ui/use-toast';

const QUICK_GIFT_STORAGE_KEY = 'famo_quick_gift_id';

export default function LiveQuickGift({
  state,
  user,
  pk,
  onDelivered,
  onOpenGiftSheet,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n?.language || '').toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [quickGift, setQuickGift] = useState(null);
  const [coins, setCoins] = useState(null);
  const [sending, setSending] = useState(false);
  const [combo, setCombo] = useState(0);

  const comboTimerRef = useRef(null);
  const b = state?.broadcast;
  const battle = ['countdown', 'battle'].includes(pk?.state?.session?.state)
    ? pk.state.session
    : null;

  useEffect(() => {
    let alive = true;
    const pickGift = (list) => {
      if (!Array.isArray(list) || !list.length) return null;
      const savedId = typeof window !== 'undefined' ? window.localStorage?.getItem(QUICK_GIFT_STORAGE_KEY) : null;
      const nonBag = list.filter((g) => !g.is_bag_gift && Number(g.cost || 0) > 0);
      const pool = nonBag.length ? nonBag : list.filter((g) => Number(g.cost || 0) > 0);
      if (savedId) {
        const matched = pool.find((g) => String(g.id) === String(savedId));
        if (matched) return matched;
      }
      const affordable = [...pool].sort((a, c) => Number(a.cost || 0) - Number(c.cost || 0));
      return affordable[0] || null;
    };

    const cached = getCachedStageGiftCatalog(supabase);
    if (cached) {
      setQuickGift(pickGift(cached));
    } else {
      loadStageGiftCatalog(supabase)
        .then((res) => {
          if (alive && Array.isArray(res?.data)) setQuickGift(pickGift(res.data));
        })
        .catch(() => {});
    }

    if (user?.id) {
      supabase
        .from('wallets')
        .select('coins')
        .eq('user_id', user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (alive && data) setCoins(Number(data.coins || 0));
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
    };
  }, [user?.id]);

  useEffect(
    () => () => {
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
    },
    []
  );

  const bumpCombo = useCallback(() => {
    setCombo((c) => c + 1);
    if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
    comboTimerRef.current = setTimeout(() => {
      setCombo(0);
    }, 3500);
  }, []);

  if (!b?.id || !user?.id || b.host_id === user.id || b.state === 'ended') {
    return null;
  }

  const handleQuickSend = async () => {
    if (!quickGift || sending) {
      onOpenGiftSheet?.();
      return;
    }
    const cost = Number(quickGift.cost || 0);
    if (coins !== null && coins < cost) {
      toast({
        title: isAr ? 'الرصيد غير كافٍ' : 'Insufficient coins',
        description: isAr
          ? 'اشحن رصيدك أو اختر هدية أخرى.'
          : 'Top up your coins or choose another gift.',
        variant: 'destructive',
      });
      onOpenGiftSheet?.();
      return;
    }

    setSending(true);
    try {
      await giftRequestBatch(
        supabase,
        user.id,
        battle ? 'send_live_pk_gift' : 'send_broadcast_gift',
        [
          {
            ...(battle ? { p_pk_id: battle.id } : {}),
            p_broadcast_id: b.id,
            p_receiver_id: b.host_id,
            p_gift_id: quickGift.id,
            p_quantity: 1,
          },
        ],
        { balance: coins ?? cost, totalCost: cost }
      );
      if (typeof window !== 'undefined') {
        try {
          window.localStorage?.setItem(QUICK_GIFT_STORAGE_KEY, String(quickGift.id));
        } catch {
          /* ignore */
        }
      }
      setCoins((c) => (c !== null ? Math.max(0, c - cost) : c));
      bumpCombo();
      onDelivered?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إرسال الهدية' : 'Gift failed',
        description: err?.message || (isAr ? 'حاول مرة أخرى.' : 'Please try again.'),
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="live-quick-gift-wrap">
      {combo > 1 && (
        <span className="live-combo-pill" aria-live="polite">
          <Flame size={10} className="inline me-0.5" />×{combo}
        </span>
      )}
      <button
        type="button"
        className="live-quick-gift-btn"
        disabled={sending}
        onClick={handleQuickSend}
        title={
          quickGift
            ? `${quickGift.name || (isAr ? 'هدية سريعة' : 'Quick Gift')} (${quickGift.cost})`
            : isAr
              ? 'إرسال هدية'
              : 'Send gift'
        }
        aria-label={isAr ? 'إرسال هدية سريعة' : 'Send quick gift'}
      >
        {quickGift ? (
          <>
            <GiftAsset
              url={quickGift.icon_url || quickGift.animation_url}
              alt={quickGift.name || 'Gift'}
              className="live-quick-gift-art"
            />
            <span>{quickGift.cost}</span>
          </>
        ) : (
          <>
            <Gift size={18} />
            <span>{isAr ? 'هدية' : 'Gift'}</span>
          </>
        )}
      </button>
    </div>
  );
}
