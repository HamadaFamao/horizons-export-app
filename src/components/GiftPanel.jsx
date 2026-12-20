import { profileInteractionAvailable } from '@/lib/profileInteraction';
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchActiveGifts } from '@/lib/giftUtils';
import { fetchUserWallet } from '@/lib/walletUtils';
import { useToast } from '@/components/ui/use-toast';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { Loader2, Coins, Lock, ChevronUp, ChevronDown, Sparkles } from 'lucide-react';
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

export default function GiftPanel({
  recipientId,
  receiverId,
  recipientName,
  onClose,
  onGiftSent,
  targetMode = 'single',
  quantity: externalQuantity,
  setQuantity: externalSetQuantity,
  roomUsers = [],
  hostUser = null,
  selectedRecipient = null,
  onRecipientChange = null,
  onOpenUserCard = null,
}) {
  const [gifts, setGifts] = useState([]);
  const [selectedGift, setSelectedGift] = useState(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [userWallet, setUserWallet] = useState(null);
  const [quantityMenuOpen, setQuantityMenuOpen] = useState(false);
  const [customQuantityOpen, setCustomQuantityOpen] = useState(false);
  const [customQuantityValue, setCustomQuantityValue] = useState('');
  const [recipientMenuOpen, setRecipientMenuOpen] = useState(false);

  const { featuredGiftId } = useFeaturedCompetitionGift();
  const showRecipientSelector = roomUsers && roomUsers.length > 0;

  const filteredGifts = sortSeasonalFirst(
    (showRecipientSelector
      ? gifts
      : gifts.filter((g) => g.category === 'general' && !g.is_vip_only && !g.is_lucky)
    ).filter((g) => isSeasonalItemVisible(g)),
    { featuredGiftId }
  );

  const [localQuantity, setLocalQuantity] = useState(1);
  const quantity = externalQuantity !== undefined ? externalQuantity : localQuantity;
  const setQuantity = externalSetQuantity || setLocalQuantity;

  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const { toast } = useToast();
  const navigate = useNavigate();

  const getGiftDisplayName = (gift) =>
    (isRtl && gift?.name_ar ? gift.name_ar : gift?.name_en) ||
    gift?.name_en ||
    t('s2.chatGifts.giftFallback');

  let currentRecipientName = '';
  if (targetMode === 'all') {
    currentRecipientName = t('s2.chatGifts.everyoneInRoom');
  } else if (selectedRecipient) {
    currentRecipientName =
      selectedRecipient.full_name ||
      selectedRecipient.username ||
      selectedRecipient.name ||
      selectedRecipient.display_name ||
      recipientName ||
      t('s2.chatGifts.unknownRecipient');
  } else if (recipientName) {
    currentRecipientName = recipientName;
  } else if (hostUser) {
    currentRecipientName =
      hostUser.full_name ||
      hostUser.username ||
      hostUser.name ||
      t('s2.chatGifts.hostLabel');
  } else {
    currentRecipientName = t('s2.chatGifts.selectRecipient');
  }

  useEffect(() => {
    const getUser = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setCurrentUser(user);
    };
    getUser();
  }, []);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        const giftsData = await fetchActiveGifts();
        setGifts(giftsData || []);

        if (currentUser?.id) {
          const { data: walletData } = await fetchUserWallet(currentUser.id);
          setUserWallet(walletData);
        }
      } catch (error) {
        console.error('❌ Error loading gifts:', error);
        setGifts([]);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [currentUser?.id]);

  const handleSendGift = async () => {
    const resolvedReceiverUserId =
      selectedRecipient?.user_id ||
      hostUser?.user_id ||
      recipientId ||
      receiverId ||
      null;

    if (!resolvedReceiverUserId) {
      toast({
        title: t('s2.chatGifts.errorTitle'),
        description: t('s2.chatGifts.missingReceiverError'),
        variant: 'destructive',
      });
      return;
    }

    if (!selectedGift || !currentUser?.id) {
      toast({
        title: t('s2.chatGifts.errorTitle'),
        description: t('s2.chatGifts.invalidGiftDataError'),
        variant: 'destructive',
      });
      return;
    }

    const payload = {
      gift_id: selectedGift.id,
      receiver_user_id: resolvedReceiverUserId,
      message: message || '',
    };

    try {
      setSending(true);

      if (resolvedReceiverUserId && resolvedReceiverUserId !== 'all') {
        const recipientAvailable = await profileInteractionAvailable(
          supabase,
          resolvedReceiverUserId
        );

        if (!recipientAvailable) {
          toast({
            title: t('s2.chatGifts.notAvailableTitle'),
            description: t('s2.chatGifts.userNotAcceptingGifts'),
            variant: 'destructive',
          });
          setSending(false);
          return;
        }
      }

      if (onGiftSent) {
        await onGiftSent(payload);
      }

      setSelectedGift(null);
      setMessage('');
    } catch (error) {
      console.error('❌ Exception in GiftPanel.handleSendGift:', error);
      toast({
        title: t('s2.chatGifts.errorTitle'),
        description: t('s2.chatGifts.unexpectedError'),
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div
        dir={i18n.dir()}
        className="flex flex-col items-center justify-center p-12 h-64"
      >
        <Loader2 className="w-8 h-8 animate-spin text-sky-600 dark:text-cyan-400 mb-2" />
        <p className="text-gray-500">{t('s2.chatGifts.loading')}</p>
      </div>
    );
  }

  return (
    <div dir={i18n.dir()} className="flex flex-col h-full min-h-0">
      <div className="shrink-0 flex justify-between items-center p-4 border-b border-gray-100">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
          <span className="text-xl">🎁</span>
          {t('s2.chatGifts.sendAGiftHeading')}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('s2.chatGifts.closeModalAria')}
          className="text-gray-400 hover:text-gray-600 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 transition"
        >
          ✕
        </button>
      </div>

      {showRecipientSelector && (
        <div className="shrink-0 px-4 py-3 bg-gray-50 border-b border-gray-100 relative z-30">
          <p className="text-xs text-gray-500 mb-1 font-medium">
            {t('s2.chatGifts.sendToLabel')}
          </p>
          <div className="relative">
            <button
              type="button"
              onClick={() => setRecipientMenuOpen(!recipientMenuOpen)}
              className="w-full flex items-center justify-between px-3 py-2.5 bg-white border border-gray-200 rounded-lg text-sm font-medium text-gray-800 hover:bg-gray-50 transition-colors shadow-sm"
            >
              <span className="truncate">{currentRecipientName}</span>
              {recipientMenuOpen ? (
                <ChevronUp className="w-4 h-4 text-gray-500 flex-shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-gray-500 flex-shrink-0" />
              )}
            </button>

            {recipientMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setRecipientMenuOpen(false)}
                ></div>
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-100 rounded-lg shadow-lg overflow-hidden z-50 max-h-48 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => {
                      if (onRecipientChange) onRecipientChange({ mode: 'all', user: null });
                      setRecipientMenuOpen(false);
                    }}
                    className={`w-full text-start px-3 py-2.5 text-sm transition-colors border-b border-gray-50 flex items-center gap-2 ${
                      targetMode === 'all'
                        ? 'bg-purple-50 text-purple-700 font-bold'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span className="text-lg">👥</span>
                    {t('s2.chatGifts.everyoneInRoom')}
                  </button>

                  {roomUsers.map((user) => {
                    const isHost =
                      (hostUser && hostUser.id === user.id) || user.isHost === true;
                    const isSelected =
                      targetMode === 'single' &&
                      (selectedRecipient?.id === user.id ||
                        (!selectedRecipient && !recipientId && isHost));

                    const displayName =
                      user.name ||
                      user.username ||
                      user.display_name ||
                      user.full_name ||
                      t('s2.chatGifts.userFallback');
                    const avatarUrl =
                      user.avatar_url ||
                      user.photo_url ||
                      user.profile_image ||
                      user.image ||
                      user.avatar ||
                      null;
                    const initial = displayName.charAt(0).toUpperCase();

                    return (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => {
                          if (onRecipientChange)
                            onRecipientChange({ mode: 'single', user });
                          setRecipientMenuOpen(false);
                        }}
                        className={`w-full text-start px-3 py-2.5 transition-colors border-b border-gray-50 flex items-center justify-between ${
                          isSelected
                            ? 'bg-blue-50 text-blue-700 font-bold'
                            : 'text-gray-700 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 truncate">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={displayName}
                              className="w-6 h-6 rounded-full object-cover flex-shrink-0 cursor-pointer"
                              onClick={(e) => {
                                if (onOpenUserCard) {
                                  e.stopPropagation();
                                  onOpenUserCard(user.id || user.user_id);
                                }
                              }}
                              onError={(e) => {
                                e.target.onerror = null;
                                e.target.src = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%23ffe4e6'/><text x='50' y='50' font-family='Arial' font-size='40' font-weight='bold' fill='%23e11d48' text-anchor='middle' dy='.3em'>${initial}</text></svg>`;
                              }}
                            />
                          ) : (
                            <div
                              className="w-6 h-6 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-xs font-bold flex-shrink-0 cursor-pointer"
                              onClick={(e) => {
                                if (onOpenUserCard) {
                                  e.stopPropagation();
                                  onOpenUserCard(user.id || user.user_id);
                                }
                              }}
                            >
                              {initial}
                            </div>
                          )}
                          <span
                            className="truncate font-medium text-sm cursor-pointer"
                            onClick={(e) => {
                              if (onOpenUserCard) {
                                e.stopPropagation();
                                onOpenUserCard(user.id || user.user_id);
                              }
                            }}
                          >
                            {displayName}
                          </span>
                        </div>
                        {isHost && (
                          <span className="text-[10px] font-bold bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded ms-2 flex-shrink-0">
                            {t('s2.chatGifts.hostBadge')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {userWallet && (
        <div className="shrink-0 px-4 py-3 bg-gradient-to-r from-amber-50 to-orange-50 border-b border-amber-100 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1">
              <Coins className="w-4 h-4 text-amber-600" />
              <span className="font-bold text-amber-700 text-lg">
                {userWallet.coins}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-xs font-bold text-blue-600 bg-blue-100 px-2 py-0.5 rounded-full">
                {t('s2.chatGifts.levelShort', { level: userWallet.level })}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/plans')}
            className="text-xs bg-white border border-amber-200 text-amber-700 px-3 py-1 rounded-full hover:bg-amber-100 transition font-medium cursor-pointer"
          >
            + {t('s2.chatGifts.topUpBtn')}
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="p-4">
          {!filteredGifts || filteredGifts.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <p className="text-gray-500 mb-2">
                {t('s2.chatGifts.noGiftsAvailable')}
              </p>
              <p className="text-xs text-gray-400">
                {t('s2.chatGifts.checkConnectionHint')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 pt-2">
              {filteredGifts.map((gift) => {
                const canAfford = userWallet
                  ? userWallet.coins >= gift.cost * (quantity || 1)
                  : false;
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
                    className={`relative flex flex-col items-center p-3 rounded-xl border-2 transition-all duration-200 group cursor-pointer ${
                      isFeatured
                        ? isSelected
                          ? 'border-amber-500 bg-gradient-to-b from-amber-100 via-yellow-50 to-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.45)] ring-2 ring-amber-400 transform scale-105'
                          : 'border-amber-400 bg-gradient-to-b from-amber-50 via-yellow-50/85 to-amber-100/70 shadow-[0_0_16px_rgba(245,158,11,0.34)] ring-1 ring-amber-300/80 hover:border-amber-500'
                        : isSelected
                          ? 'border-rose-500 bg-rose-50 shadow-sm transform scale-105'
                          : isSeasonal
                            ? 'border-emerald-300 bg-gradient-to-b from-emerald-50/90 via-teal-50/60 to-white hover:border-emerald-400 hover:shadow-sm'
                            : 'border-gray-100 bg-white hover:border-rose-200 hover:shadow-sm'
                    } ${!canAfford ? 'opacity-60 grayscale' : ''}`}
                    disabled={sending}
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
                    <div className="relative mb-2">
                      <img
                        src={gift.icon_url}
                        alt={giftName}
                        className="w-12 h-12 object-contain drop-shadow-sm group-hover:scale-110 transition-transform cursor-pointer"
                        onError={(e) => {
                          e.target.src = 'https://placehold.co/64x64?text=Gift';
                        }}
                      />
                      {!canAfford && (
                        <div className="absolute -top-2 -right-2 bg-gray-100 rounded-full p-1 border border-gray-200">
                          <Lock className="w-3 h-3 text-gray-500" />
                        </div>
                      )}
                    </div>
                    <p className="text-xs font-medium text-gray-700 text-center line-clamp-1 w-full cursor-pointer">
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
                    <p
                      className={`text-xs font-bold mt-1 flex items-center gap-0.5 ${
                        canAfford ? 'text-amber-600' : 'text-gray-500'
                      }`}
                    >
                      {gift.cost} 💰
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-gray-100 bg-white flex items-center justify-between relative">
          <span className="text-sm font-medium text-gray-700">
            {t('s2.chatGifts.quantityLabel')}
          </span>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (customQuantityOpen) {
                  setCustomQuantityOpen(false);
                  setCustomQuantityValue('');
                }
                setQuantityMenuOpen(!quantityMenuOpen);
              }}
              className="flex items-center justify-between gap-3 px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50 min-w-[80px] shadow-sm transition-colors cursor-pointer"
            >
              <span>{quantity}</span>
              {quantityMenuOpen || customQuantityOpen ? (
                <ChevronDown className="w-4 h-4 text-gray-500" />
              ) : (
                <ChevronUp className="w-4 h-4 text-gray-500" />
              )}
            </button>

            {quantityMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setQuantityMenuOpen(false)}
                ></div>

                <div
                  className={`absolute bottom-full ${
                    isRtl ? 'left-0' : 'right-0'
                  } mb-2 w-full min-w-[80px] bg-white border border-gray-100 rounded-xl shadow-lg overflow-hidden z-50`}
                >
                  {[1, 7, 17, 77, 777].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setQuantity(q);
                        setQuantityMenuOpen(false);
                      }}
                      className={`w-full text-center px-4 py-2.5 text-sm font-bold transition-colors border-b border-gray-50 cursor-pointer ${
                        quantity === q
                          ? 'bg-rose-50 text-rose-600'
                          : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setQuantityMenuOpen(false);
                      setCustomQuantityOpen(true);
                    }}
                    className="w-full text-center px-4 py-2.5 text-sm font-bold transition-colors text-gray-600 hover:bg-gray-50 cursor-pointer"
                  >
                    {t('s2.chatGifts.customQuantityBtn')}
                  </button>
                </div>
              </>
            )}

            {customQuantityOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => {
                    setCustomQuantityOpen(false);
                    setCustomQuantityValue('');
                  }}
                ></div>
                <div
                  className={`absolute bottom-full ${
                    isRtl ? 'left-0' : 'right-0'
                  } mb-2 p-3 w-[200px] bg-white border border-gray-100 rounded-xl shadow-lg z-50 flex flex-col gap-2`}
                >
                  <input
                    type="number"
                    min="1"
                    placeholder={t('s2.chatGifts.enterQuantityPlaceholder')}
                    value={customQuantityValue}
                    onChange={(e) => setCustomQuantityValue(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomQuantityValue('');
                        setCustomQuantityOpen(false);
                      }}
                      className="flex-1 px-2 py-1.5 bg-gray-100 text-gray-600 rounded-lg text-xs font-bold hover:bg-gray-200 transition-colors cursor-pointer"
                    >
                      {t('s2.chatGifts.cancelBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = parseInt(customQuantityValue, 10);
                        if (!isNaN(parsed) && parsed >= 1) {
                          setQuantity(parsed);
                          setCustomQuantityValue('');
                          setCustomQuantityOpen(false);
                        }
                      }}
                      className="flex-1 px-2 py-1.5 bg-rose-500 text-white rounded-lg text-xs font-bold hover:bg-rose-600 transition-colors cursor-pointer"
                    >
                      {t('s2.chatGifts.confirmBtn')}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-t border-gray-100 bg-gray-50">
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t('s2.chatGifts.optionalMessagePlaceholder')}
            className="w-full px-4 py-3 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 bg-white shadow-sm"
            disabled={!selectedGift || sending}
          />
        </div>
      </div>

      <div className="shrink-0 p-4 bg-white border-t border-gray-100">
        <button
          type="button"
          onClick={handleSendGift}
          disabled={
            sending ||
            !selectedGift ||
            (userWallet &&
              selectedGift &&
              userWallet.coins < selectedGift.cost * (quantity || 1))
          }
          className={`w-full font-bold py-3.5 rounded-xl transition flex items-center justify-center gap-2 shadow-md cursor-pointer ${
            sending ||
            !selectedGift ||
            (userWallet &&
              selectedGift &&
              userWallet.coins < selectedGift.cost * (quantity || 1))
              ? 'bg-gray-200 text-gray-400 cursor-not-allowed shadow-none'
              : 'bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white'
          }`}
        >
          {sending ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              {t('s2.chatGifts.sending')}
            </>
          ) : !selectedGift ? (
            t('s2.chatGifts.selectAGiftBtn')
          ) : userWallet &&
            userWallet.coins < selectedGift.cost * (quantity || 1) ? (
            t('s2.chatGifts.insufficientCoinsBtn')
          ) : (
            t('s2.chatGifts.sendGiftBtn')
          )}
        </button>
      </div>
    </div>
  );
}
