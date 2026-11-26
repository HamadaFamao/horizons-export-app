import { giftRequest } from '@/lib/giftRequest';
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { X, Loader2, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  useFeaturedCompetitionGift,
  isFeaturedCompetitionGift,
} from '@/features/competitions/useFeaturedCompetitionGift';
import {
  isSeasonalItemVisible,
  isSeasonalItemActiveNow,
  getSeasonalBadgeLabel,
  sortSeasonalFirst,
} from '@/lib/seasonalCatalog';

export default function PostGiftPanel({
  postId,
  postRecipientId,
  onClose,
  onGiftSent,
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const [gifts, setGifts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(null);
  const [activeTab, setActiveTab] = useState('general');
  const { featuredGiftId } = useFeaturedCompetitionGift();

  const getGiftDisplayName = (gift) =>
    (isRtl && gift?.name_ar ? gift.name_ar : gift?.name_en) ||
    gift?.name_en ||
    t('s2.chatGifts.giftFallback');

  const TABS = [
    { key: 'general', label: t('s2.chatGifts.tabGeneralGifts') },
    { key: 'vip', label: t('s2.chatGifts.tabVipGifts') },
    { key: 'lucky', label: t('s2.chatGifts.tabLuckyGifts') },
  ];

  useEffect(() => {
    const fetchGifts = async () => {
      setLoading(true);
      try {
        const { data } = await supabase
          .from('gift_catalog')
          .select(
            'id, name_en, name_ar, icon_url, cost, gems_awarded, is_vip_only, is_lucky, category, sort_order, is_seasonal, season_label_en, season_label_ar, season_starts_at, season_ends_at, season_manual_active, pin_priority'
          )
          .eq('is_active', true)
          .eq('is_profile_gift_enabled', true)
          .order('cost', { ascending: true });
        setGifts(data || []);
      } finally {
        setLoading(false);
      }
    };

    fetchGifts();
  }, []);

  const filteredGifts = sortSeasonalFirst(
    gifts
      .filter((g) => isSeasonalItemVisible(g))
      .filter((g) => {
        if (activeTab === 'vip') return g.is_vip_only;
        if (activeTab === 'lucky') return g.is_lucky;
        return g.category === 'general' && !g.is_vip_only && !g.is_lucky;
      }),
    { featuredGiftId }
  );

  const handleSendGift = async (gift) => {
    if (!user?.id) return;
    setSending(gift.id);
    try {
      const { data, error } = await giftRequest(supabase, user.id, 'send_post_gift', {
        p_post_id: postId,
        p_gift_id: gift.id,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);

      const giftDisplayName = getGiftDisplayName(gift);

      if (postRecipientId && postRecipientId !== user.id) {
        try {
          await supabase.from('notifications').insert({
            user_id: postRecipientId,
            type: 'post_gift',
            message: t('s2.chatGifts.postGiftNotificationMsg', {
              gift: giftDisplayName,
            }),
            entity_id: postId,
            entity_type: 'post',
            actor_id: user.id,
            is_read: false,
          });
        } catch (notifErr) {
          console.error('⚠️ Error creating notification:', notifErr);
        }
      }

      toast({
        title: t('s2.chatGifts.postGiftSentTitle', { gift: giftDisplayName }),
        description: t('s2.chatGifts.postGiftSentDesc', {
          coins: gift.cost,
          gems: gift.gems_awarded,
        }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      if (onGiftSent) onGiftSent();
      onClose();
    } catch (err) {
      toast({
        title: t('s2.chatGifts.errorTitle'),
        description:
          err.message === 'insufficient_coins'
            ? t('s2.chatGifts.notEnoughCoins')
            : err.message || t('s2.chatGifts.unexpectedError'),
        variant: 'destructive',
      });
    } finally {
      setSending(null);
    }
  };

  return (
    <div
      dir={i18n.dir()}
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/50 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl bg-white p-4 pb-[max(2rem,calc(1.25rem+env(safe-area-inset-bottom)))] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-gray-900">
            {t('s2.chatGifts.sendAGiftWithIcon')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 hover:bg-gray-100 rounded-full"
            aria-label={t('s2.chatGifts.closeGiftPanelAria')}
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <div className="flex gap-2 mb-4">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-medium transition',
                activeTab === tab.key
                  ? 'bg-rose-500 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-8 text-center">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-rose-400" />
          </div>
        ) : filteredGifts.length === 0 ? (
          <p className="text-center text-gray-400 py-8 text-sm">
            {t('s2.chatGifts.noGiftsAvailable')}
          </p>
        ) : (
          <div className="grid grid-cols-4 gap-3 max-h-60 overflow-y-auto pt-3">
            {filteredGifts.map((gift) => {
              const giftName = getGiftDisplayName(gift);
              const isFeatured = isFeaturedCompetitionGift(gift, featuredGiftId);
              const isSeasonal = isSeasonalItemActiveNow(gift);
              const seasonLabel = isSeasonal ? getSeasonalBadgeLabel(gift, isAr) : null;
              return (
                <button
                  key={gift.id}
                  type="button"
                  data-championship-gift={isFeatured ? 'true' : undefined}
                  data-seasonal-gift={isSeasonal ? 'true' : undefined}
                  onClick={() => handleSendGift(gift)}
                  disabled={!!sending}
                  className={cn(
                    'relative flex flex-col items-center gap-1 p-2 rounded-xl border-2 transition',
                    isFeatured
                      ? sending === gift.id
                        ? 'border-amber-500 bg-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.45)] ring-2 ring-amber-400'
                        : 'border-amber-400 bg-gradient-to-b from-amber-50 via-yellow-50/85 to-amber-100/70 shadow-[0_0_14px_rgba(245,158,11,0.34)] ring-1 ring-amber-300/80 hover:border-amber-500'
                      : sending === gift.id
                        ? 'border-rose-300 bg-rose-50'
                        : isSeasonal
                          ? 'border-emerald-300 bg-gradient-to-b from-emerald-50/90 via-teal-50/60 to-white hover:border-emerald-400'
                          : 'border-gray-100 hover:border-rose-300 hover:bg-rose-50'
                  )}
                >
                  {isFeatured && (
                    <span className="absolute -top-2.5 inset-x-0.5 flex items-center justify-center pointer-events-none z-10">
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-amber-950 text-[8.5px] font-black shadow-sm whitespace-nowrap">
                        🏆 {t('s3.competitions.giftPanel.championshipBadge')}
                      </span>
                    </span>
                  )}
                  {isSeasonal && !isFeatured && (
                    <span className="absolute -top-2.5 inset-x-0.5 flex items-center justify-center pointer-events-none z-10">
                      <span className="inline-flex items-center gap-0.5 max-w-full px-1.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-[8.5px] font-bold shadow-sm">
                        <Sparkles className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate">
                          {seasonLabel || t('phase19.seasonal.badge_default')}
                        </span>
                      </span>
                    </span>
                  )}
                  {sending === gift.id ? (
                    <Loader2 className="w-8 h-8 animate-spin text-rose-400" />
                  ) : gift.icon_url ? (
                    <img
                      src={gift.icon_url}
                      alt={giftName}
                      className="w-10 h-10 object-contain"
                    />
                  ) : (
                    <span className="text-3xl">🎁</span>
                  )}
                  <span className="text-xs text-gray-600 truncate w-full text-center">
                    {giftName}
                  </span>
                  {isSeasonal && isFeatured && (
                    <span className="inline-flex items-center gap-0.5 max-w-full px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[8.5px] font-bold">
                      <Sparkles className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">
                        {seasonLabel || t('phase19.seasonal.badge_default')}
                      </span>
                    </span>
                  )}
                  <div className="flex items-center gap-0.5">
                    <span className="text-xs font-bold text-amber-600">
                      {gift.cost.toLocaleString(i18n.language)}
                    </span>
                    <span className="text-xs">🪙</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
