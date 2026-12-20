import { profileInteractionAvailable } from '@/lib/profileInteraction';
import { giftRequest } from '@/lib/giftRequest';
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Coins, Plus, Sparkles, Gift, X } from 'lucide-react';
import CoinsBadge from '@/components/CoinsBadge';
import { useAuth } from '@/contexts/AuthContext';
import { fetchUserWallet } from '@/lib/walletUtils';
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

export const MAX_CHAT_GIFT_COST = 100;

export default function ChatGiftModal({
  isOpen,
  onClose,
  recipientId,
  recipientName,
  onGiftSelected,
}) {
  const [gifts, setGifts] = useState([]);
  const [selectedGift, setSelectedGift] = useState(null);
  const [categoryTab, setCategoryTab] = useState('all'); // 'all' | 'quick' | 'special'
  const [loadingGifts, setLoadingGifts] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  const [walletCoins, setWalletCoins] = useState(0);

  const getGiftDisplayName = (gift) =>
    (isRtl && gift?.name_ar ? gift.name_ar : gift?.name_en) ||
    gift?.name_en ||
    gift?.name_ar ||
    t('s2.chatGifts.giftFallback');

  useEffect(() => {
    if (!isOpen || !user) return;

    const loadWallet = async () => {
      const { data } = await supabase
        .from('wallets')
        .select('coins')
        .eq('user_id', user.id)
        .single();

      if (data) {
        setWalletCoins(data.coins);
      }
    };

    void loadWallet();
  }, [isOpen, user]);

  useEffect(() => {
    if (!isOpen) return;

    const loadGifts = async () => {
      try {
        setLoadingGifts(true);
        const { data, error } = await supabase
          .from('gift_catalog')
          .select(
            'id, name_en, name_ar, icon_url, cost, category, is_vip_only, is_lucky, bag_only, sort_order, is_seasonal, season_label_en, season_label_ar, season_starts_at, season_ends_at, season_manual_active, pin_priority'
          )
          .eq('is_active', true)
          .gt('cost', 0)
          .lte('cost', MAX_CHAT_GIFT_COST)
          .order('cost', { ascending: true })
          .order('sort_order', { ascending: true });

        if (error) {
          console.error('Error loading gifts:', error);
          toast({
            title: t('s2.chatGifts.errorTitle'),
            description: t('s2.chatGifts.failedLoadGifts'),
            variant: 'destructive',
          });
          return;
        }

        setGifts(data || []);
      } catch (err) {
        console.error('Exception loading gifts:', err);
        toast({
          title: t('s2.chatGifts.errorTitle'),
          description: t('s2.chatGifts.failedLoadGifts'),
          variant: 'destructive',
        });
      } finally {
        setLoadingGifts(false);
      }
    };

    void loadGifts();
  }, [isOpen, toast, t]);

  const { featuredGiftId } = useFeaturedCompetitionGift();

  const smallChatGifts = useMemo(() => {
    const eligible = gifts
      .filter((g) => isSeasonalItemVisible(g))
      .filter(
        (g) =>
          g.category === 'general' &&
          !g.is_vip_only &&
          !g.is_lucky &&
          !g.bag_only &&
          Number(g.cost) > 0 &&
          Number(g.cost) <= MAX_CHAT_GIFT_COST
      )
      .sort((a, b) => Number(a.cost) - Number(b.cost) || Number(a.sort_order || 0) - Number(b.sort_order || 0));

    return sortSeasonalFirst(eligible, { featuredGiftId });
  }, [gifts, featuredGiftId]);

  const quickGifts = useMemo(
    () => smallChatGifts.filter((g) => Number(g.cost) <= 35),
    [smallChatGifts]
  );
  const specialGifts = useMemo(
    () => smallChatGifts.filter((g) => Number(g.cost) > 35 && Number(g.cost) <= MAX_CHAT_GIFT_COST),
    [smallChatGifts]
  );

  const filteredGifts =
    categoryTab === 'quick'
      ? quickGifts
      : categoryTab === 'special'
        ? specialGifts
        : smallChatGifts;

  const handleSendGift = async () => {
    if (!selectedGift || !user) {
      toast({
        title: t('s2.chatGifts.errorTitle'),
        description: t('s2.chatGifts.pleaseSelectGift'),
        variant: 'destructive',
      });
      return;
    }

    setIsSending(true);
    let settled = false;

    try {
      const recipientAvailable = await profileInteractionAvailable(supabase, recipientId);

      if (!recipientAvailable) {
        toast({
          title: t('s2.chatGifts.notAvailableTitle'),
          description: t('s2.chatGifts.recipientNotAcceptingGifts', {
            name: recipientName,
          }),
          variant: 'destructive',
        });
        setIsSending(false);
        return;
      }

      const { error } = await giftRequest(supabase, user.id, 'send_gift_secure', {
        p_gift_id: selectedGift.id,
        p_recipient_id: recipientId,
        p_sender_id: user.id,
      });

      if (error) {
        console.error('❌ Gift send error:', error);
        toast({
          title: t('s2.chatGifts.transactionFailedTitle'),
          description: error.message || t('s2.chatGifts.failedSendGift'),
          variant: 'destructive',
        });
        setIsSending(false);
        return;
      }

      settled = true;
      toast({
        title: t('s2.chatGifts.giftSentTitle'),
        description: t('s2.chatGifts.giftSentToRecipientDesc', {
          gift: getGiftDisplayName(selectedGift),
          name: recipientName,
        }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      fetchUserWallet(user.id).catch(console.error);

      const { data: walletData } = await supabase
        .from('wallets')
        .select('coins')
        .eq('user_id', user.id)
        .single();
      if (walletData) {
        setWalletCoins(walletData.coins);
      }

      const sentGift = selectedGift;
      setSelectedGift(null);
      onClose();

      if (typeof onGiftSelected === 'function') {
        onGiftSelected({ sent: true, gift: sentGift });
      }
    } catch (err) {
      if (settled) {
        setIsSending(false);
        onClose();
        return;
      }
      console.error('Exception sending gift:', err);
      toast({
        title: t('s2.chatGifts.errorTitle'),
        description: err.message || t('s2.chatGifts.unexpectedError'),
        variant: 'destructive',
      });
      setIsSending(false);
    }
  };

  const handleNavigateToCoins = () => {
    onClose();
    navigate('/plans?tab=coins');
  };

  if (!isOpen) return null;

  return (
    <div
      dir={i18n.dir()}
      className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center"
    >
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="relative w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[85vh] overflow-hidden flex flex-col animate-in slide-in-from-bottom duration-300">
        {/* Header */}
        <div className="flex-shrink-0 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 p-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 border border-amber-200 text-amber-600 dark:bg-amber-950/50 dark:border-amber-800/60 dark:text-amber-300">
              <Gift className="h-4.5 w-4.5" />
            </div>
            <div className="flex flex-col min-w-0">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                {t('s2.chatGifts.sendGiftToName', { name: recipientName })}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isAr
                  ? `هدايا الشات السريعة حتى ${MAX_CHAT_GIFT_COST} عملة`
                  : `Quick chat gifts up to ${MAX_CHAT_GIFT_COST} coins`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <CoinsBadge
              coins={walletCoins}
              onClick={handleNavigateToCoins}
              className="flex-shrink-0"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={t('s2.chatGifts.closeModalAria')}
              className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Clean Category Tabs */}
        <div
          data-testid="chat-gift-category-tabs"
          className="flex-shrink-0 px-4 pt-3 pb-1 flex items-center gap-1.5 overflow-x-auto bg-white dark:bg-slate-900"
        >
          {[
            {
              key: 'all',
              label: isAr ? `الكل (${smallChatGifts.length})` : `All (${smallChatGifts.length})`,
            },
            {
              key: 'quick',
              label: isAr ? `رمزية 1–35 (${quickGifts.length})` : `Quick 1–35 (${quickGifts.length})`,
            },
            {
              key: 'special',
              label: isAr
                ? `مميزة 36–${MAX_CHAT_GIFT_COST} (${specialGifts.length})`
                : `Special 36–${MAX_CHAT_GIFT_COST} (${specialGifts.length})`,
            },
          ].map((tab) => {
            const active = categoryTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-testid={`chat-gift-tab-${tab.key}`}
                onClick={() => setCategoryTab(tab.key)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-xs'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 min-h-[260px]">
          {loadingGifts ? (
            <div className="flex flex-col items-center justify-center h-48">
              <Loader2 className="w-8 h-8 animate-spin text-sky-600 dark:text-cyan-400 mb-2" />
              <p className="text-slate-500 dark:text-slate-400 text-sm">
                {t('s2.chatGifts.loadingGifts')}
              </p>
            </div>
          ) : filteredGifts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-slate-500 dark:text-slate-400 text-sm">
              <p>{t('s2.chatGifts.noGiftsCurrently')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 pt-2 pb-1">
              {filteredGifts.map((gift) => {
                const giftName = getGiftDisplayName(gift);
                const isFeatured = isFeaturedCompetitionGift(gift, featuredGiftId);
                const isSeasonal = isSeasonalItemActiveNow(gift);
                const seasonLabel = isSeasonal ? getSeasonalBadgeLabel(gift, isAr) : null;
                const isSelected = selectedGift?.id === gift.id;
                return (
                  <button
                    key={gift.id}
                    type="button"
                    data-championship-gift={isFeatured ? 'true' : undefined}
                    data-seasonal-gift={isSeasonal ? 'true' : undefined}
                    onClick={() => setSelectedGift(gift)}
                    disabled={isSending}
                    className={`relative p-2.5 rounded-2xl border-2 transition-all flex flex-col items-center gap-1.5 group ${
                      isFeatured
                        ? isSelected
                          ? 'border-amber-500 bg-gradient-to-b from-amber-100 via-yellow-50 to-amber-100 shadow-md ring-2 ring-amber-400 scale-[1.03] dark:from-amber-900/50 dark:to-amber-950/60'
                          : 'border-amber-400 bg-gradient-to-b from-amber-50 via-yellow-50/85 to-amber-100/70 hover:border-amber-500 dark:from-amber-950/40 dark:to-slate-900'
                        : isSelected
                          ? 'border-sky-500 bg-sky-50 shadow-md ring-1 ring-sky-400 scale-[1.03] dark:border-cyan-400 dark:bg-cyan-950/40'
                          : isSeasonal
                            ? 'border-emerald-300 bg-gradient-to-b from-emerald-50/90 via-teal-50/60 to-white hover:border-emerald-400 dark:from-emerald-950/40 dark:to-slate-900'
                            : 'border-slate-200/80 bg-white hover:border-sky-300 hover:shadow-xs dark:border-slate-800 dark:bg-slate-800/60 dark:hover:border-cyan-600/60'
                    } ${isSending ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {isFeatured && (
                      <span className="absolute -top-2.5 inset-x-1 flex items-center justify-center pointer-events-none z-10">
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-amber-950 text-[9px] font-black shadow-sm whitespace-nowrap">
                          🏆 {t('s3.competitions.giftPanel.championshipBadge')}
                        </span>
                      </span>
                    )}
                    {isSeasonal && !isFeatured && (
                      <span className="absolute -top-2.5 inset-x-1 flex items-center justify-center pointer-events-none z-10">
                        <span className="inline-flex items-center gap-0.5 max-w-full px-1.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-[9px] font-bold shadow-sm">
                          <Sparkles className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {seasonLabel || t('phase19.seasonal.badge_default')}
                          </span>
                        </span>
                      </span>
                    )}
                    <div className="w-12 h-12 relative">
                      <img
                        src={gift.icon_url}
                        alt={giftName}
                        className="w-full h-full object-contain drop-shadow-sm group-hover:scale-110 transition-transform"
                        onError={(e) => {
                          e.target.src = 'https://placehold.co/64x64?text=Gift';
                        }}
                      />
                    </div>

                    <div className="text-center w-full">
                      <p className="text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate w-full">
                        {giftName}
                      </p>
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold mt-0.5 flex items-center justify-center gap-0.5">
                        <Coins className="w-3 h-3" />
                        {gift.cost}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex gap-2.5">
          <button
            type="button"
            onClick={handleSendGift}
            disabled={!selectedGift || isSending || loadingGifts}
            className={`flex-1 py-3 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 ${
              !selectedGift || isSending || loadingGifts
                ? 'bg-slate-200 dark:bg-slate-800 cursor-not-allowed text-slate-400'
                : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 shadow-md'
            }`}
          >
            {isSending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t('s2.chatGifts.sending')}
              </>
            ) : selectedGift ? (
              <>
                <Gift className="w-4 h-4" />
                <span>
                  {isAr
                    ? `إرسال (${selectedGift.cost} عملة)`
                    : `Send (${selectedGift.cost} coins)`}
                </span>
              </>
            ) : (
              t('s2.chatGifts.sendGiftBtn')
            )}
          </button>

          <button
            type="button"
            onClick={handleNavigateToCoins}
            disabled={isSending}
            className="px-4 py-3 rounded-xl font-bold text-xs text-amber-700 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/50 transition-colors flex items-center justify-center gap-1 border border-amber-200 dark:border-amber-800/60 disabled:opacity-50"
            title={t('s2.chatGifts.topUpCoinsTitle')}
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={3} />
            {t('s2.chatGifts.topUpBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
