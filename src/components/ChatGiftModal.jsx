import { profileInteractionAvailable } from '@/lib/profileInteraction';
import { giftRequest } from '@/lib/giftRequest';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Coins, Plus, Sparkles } from 'lucide-react';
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

export default function ChatGiftModal({
  isOpen,
  onClose,
  recipientId,
  recipientName,
  onGiftSelected,
}) {
  const [gifts, setGifts] = useState([]);
  const [selectedGift, setSelectedGift] = useState(null);
  const [customMessage, setCustomMessage] = useState('');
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

    loadWallet();
  }, [isOpen, user]);

  useEffect(() => {
    if (!isOpen) return;

    const loadGifts = async () => {
      try {
        setLoadingGifts(true);
        const { data, error } = await supabase
          .from('gift_catalog')
          .select(
            'id, name_en, name_ar, icon_url, cost, category, is_vip_only, is_lucky, sort_order, is_seasonal, season_label_en, season_label_ar, season_starts_at, season_ends_at, season_manual_active, pin_priority'
          )
          .eq('is_active', true)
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

    loadGifts();
  }, [isOpen, toast, t]);

  const { featuredGiftId } = useFeaturedCompetitionGift();
  const filteredGifts = sortSeasonalFirst(
    gifts
      .filter((g) => isSeasonalItemVisible(g))
      .filter((g) => g.category === 'general' && !g.is_vip_only && !g.is_lucky),
    { featuredGiftId }
  );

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

      onClose();

      if (typeof onGiftSelected === 'function') {
        onGiftSelected({ sent: true, gift: selectedGift, message: customMessage });
      }

      setSelectedGift(null);
      setCustomMessage('');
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

      <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[85vh] overflow-hidden flex flex-col animate-in slide-in-from-bottom duration-300">
        {/* Header */}
        <div className="flex-shrink-0 bg-white border-b border-gray-100 p-4 flex items-center justify-between">
          <div className="flex flex-col">
            <h2 className="text-lg font-bold text-gray-900">
              {t('s2.chatGifts.sendGiftToName', { name: recipientName })}
            </h2>
            <p className="text-xs text-gray-500">
              {t('s2.chatGifts.unlockChatAndRewards')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <CoinsBadge
              coins={walletCoins}
              onClick={handleNavigateToCoins}
              className="flex-shrink-0"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={t('s2.chatGifts.closeModalAria')}
              className="p-1 hover:bg-gray-100 rounded-full transition-colors text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 min-h-[300px]">
          {loadingGifts ? (
            <div className="flex flex-col items-center justify-center h-48">
              <Loader2 className="w-8 h-8 animate-spin text-sky-600 dark:text-cyan-400 mb-2" />
              <p className="text-gray-500">{t('s2.chatGifts.loadingGifts')}</p>
            </div>
          ) : filteredGifts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-gray-500">
              <p>{t('s2.chatGifts.noGiftsCurrently')}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-3 mb-6 pt-3">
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
                      className={`relative p-3 rounded-xl border-2 transition-all flex flex-col items-center gap-2 group ${
                        isFeatured
                          ? isSelected
                            ? 'border-amber-500 bg-gradient-to-b from-amber-100 via-yellow-50 to-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.45)] ring-2 ring-amber-400 transform scale-105'
                            : 'border-amber-400 bg-gradient-to-b from-amber-50 via-yellow-50/85 to-amber-100/70 shadow-[0_0_16px_rgba(245,158,11,0.34)] ring-1 ring-amber-300/80 hover:border-amber-500'
                          : isSelected
                            ? 'border-rose-500 bg-rose-50 shadow-md transform scale-105'
                            : isSeasonal
                              ? 'border-emerald-300 bg-gradient-to-b from-emerald-50/90 via-teal-50/60 to-white hover:border-emerald-400 hover:shadow-sm'
                              : 'border-gray-100 bg-white hover:border-rose-200 hover:shadow-sm'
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
                        <p className="text-xs font-semibold text-gray-900 truncate w-full">
                          {giftName}
                        </p>
                        {isSeasonal && isFeatured && (
                          <span className="mt-0.5 inline-flex items-center gap-0.5 max-w-full px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[9px] font-bold">
                            <Sparkles className="w-2.5 h-2.5 shrink-0" />
                            <span className="truncate">
                              {seasonLabel || t('phase19.seasonal.badge_default')}
                            </span>
                          </span>
                        )}
                        <p className="text-[10px] text-amber-600 font-bold mt-0.5 flex items-center justify-center gap-0.5">
                          <Coins className="w-3 h-3" />
                          {gift.cost}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  {t('s2.chatGifts.giftNoteUnavailableLabel')}
                </label>
                <textarea
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  disabled
                  placeholder={t('s2.chatGifts.giftNoteUnavailablePlaceholder')}
                  className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-rose-500 focus:bg-white text-sm disabled:opacity-50"
                  rows="2"
                />
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-gray-100 bg-white flex gap-3">
          <button
            type="button"
            onClick={handleSendGift}
            disabled={!selectedGift || isSending || loadingGifts}
            className={`flex-1 py-3.5 rounded-xl font-bold text-white transition-all flex items-center justify-center gap-2 ${
              !selectedGift || isSending || loadingGifts
                ? 'bg-gray-200 cursor-not-allowed text-gray-400'
                : 'bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 shadow-md hover:shadow-lg'
            }`}
          >
            {isSending ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                {t('s2.chatGifts.sending')}
              </>
            ) : (
              t('s2.chatGifts.sendGiftBtn')
            )}
          </button>

          <button
            type="button"
            onClick={handleNavigateToCoins}
            disabled={isSending}
            className="px-4 py-3.5 rounded-xl font-bold text-amber-600 bg-amber-50 hover:bg-amber-100 transition-colors flex items-center justify-center gap-1 border border-amber-200 disabled:opacity-50"
            title={t('s2.chatGifts.topUpCoinsTitle')}
          >
            <Plus className="w-4 h-4" strokeWidth={3} />
            {t('s2.chatGifts.topUpBtn')}
          </button>
        </div>
      </div>
    </div>
  );
}
