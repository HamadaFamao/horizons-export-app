import { loadStageGiftCatalog } from '@/lib/stageGiftCatalog';
import { giftRequest, giftRequestBatch } from '@/lib/giftRequest';
import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { GIFT_CATEGORIES } from '@/lib/giftCategories';
import { Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { isGiftRecipientUnavailable } from '@/lib/roomGiftErrors';
import LegacyGiftMedia from '@/components/gifts/LegacyGiftMedia';

const QUANTITY_PRESETS = [5, 10, 15, 20, 50, 100, 150, 250, 500, 1000];

const isVideoAsset = (url) =>
  /\.(mp4|webm)(\?|#|$)/i.test(String(url || ''));

const isLottieAsset = (url) =>
  /\.(json|lottie)(\?|#|$)/i.test(String(url || ''));

function getLocalizedGiftError(error, t) {
  if (isGiftRecipientUnavailable(error)) return t('s2.roomCore.hostUnavailable');
  const code = String(error?.error_code || error?.error || error?.message || error || '');
  if (code === 'not_authenticated') return t('s2.roomCore.giftErrSignIn');
  if (code === 'cannot_gift_yourself') return t('s2.roomCore.giftErrSelf');
  if (code === 'insufficient_coins') return t('s2.roomCore.giftErrCoins');
  if (code === 'gift_not_found') return t('s2.roomCore.giftErrNotFound');
  if (code === 'gift_not_available_in_room') return t('s2.roomCore.giftErrNotInRoom');
  if (/out of stock/i.test(code)) return t('s2.roomCore.giftErrBagEmpty');
  return t('s2.roomCore.giftErrFailed');
}

export const GiftAsset = ({ url, fallbackUrl, alt, className }) => {
  const [lottieFailed, setLottieFailed] = useState(false);

  useEffect(() => {
    setLottieFailed(false);
  }, [url]);

  const resolvedUrl = url || fallbackUrl;
  if (!resolvedUrl) return <span className="text-3xl">🎁</span>;

  if (isLottieAsset(resolvedUrl)) {
    if (lottieFailed && fallbackUrl && fallbackUrl !== resolvedUrl) {
      return (
        <img
          src={fallbackUrl}
          alt={alt}
          className={className}
          loading="lazy"
        />
      );
    }
    return (
      <div className={className} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LegacyGiftMedia
          src={resolvedUrl}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          onReady={() => {}}
          onComplete={() => {}}
          onError={() => setLottieFailed(true)}
        />
      </div>
    );
  }

  if (isVideoAsset(resolvedUrl)) {
    return (
      <video
        src={resolvedUrl}
        className={className}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
      />
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      className={className}
      loading="lazy"
    />
  );
};

export default function GiftPanel({
  user,
  room,
  targetUserId,
  onClose,
  onGiftSent,
  isVIP,
  userCoins,
  seatedUsers,
  roomOwnerId,
  allParticipants,
  initialRecipientId = null,
  initialRecipientMode = 'all',
  deliveryAdapter = null,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || undefined;
  const getGiftDisplayName = (gift) =>
    (i18n.language?.startsWith('ar') ? (gift?.name_ar || gift?.name_en) : (gift?.name_en || gift?.name_ar)) || '';

  const [activeCategory, setActiveCategory] = useState('general');
  const [tierFilter, setTierFilter] = useState('all'); // 'all' | 'small' | 'medium' | 'grand'
  const navigate = useNavigate();
  const [gifts, setGifts] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedGift, setSelectedGift] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [sending, setSending] = useState(false);
  const [bagGifts, setBagGifts] = useState([]);
  const [loadingBag, setLoadingBag] = useState(false);
  const [sendingBagGift, setSendingBagGift] = useState(false);
  const scrollRef = useRef(null);
  const deliveryLock = useRef(false);
  const [deliveryError, setDeliveryError] = useState('');
  const [lastDelivery, setLastDelivery] = useState(null);

  const deliverAdapted = async (repeat = null) => {
    const gift = repeat?.gift || selectedGift;
    if (deliveryLock.current || !gift) return;
    deliveryLock.current = true;
    setSending(true);
    setDeliveryError('');
    try {
      const recipientId = repeat?.recipientId || specificRecipient || targetUserId || roomOwnerId;
      const sendQuantity = repeat?.quantity || quantity;
      await deliveryAdapter.send({ gift, recipientId, quantity: sendQuantity });
      setLastDelivery({ gift, recipientId, quantity: sendQuantity });
    } catch (e) {
      setDeliveryError(e.message || t('s2.roomCore.giftDeliveryConfirmFailed'));
    } finally {
      deliveryLock.current = false;
      setSending(false);
    }
  };

  // Recipient — seeded from props when opening for a specific user
  const [recipientMode, setRecipientMode] = useState(
    initialRecipientId ? 'specific' : initialRecipientMode
  );
  const [specificRecipient, setSpecificRecipient] = useState(initialRecipientId || null);

  // Quantity picker
  const [showQuantityPicker, setShowQuantityPicker] = useState(false);
  const [customQty, setCustomQty] = useState('');

  // Load bag items
  useEffect(() => {
    if (!user?.id) return;
    const fetchBag = async () => {
      setLoadingBag(true);
      try {
        const { data } = await supabase.rpc('get_user_bag', { p_user_id: user.id });
        if (data?.success) {
          setBagGifts((data.items || []).map(item => ({
            id: item.gift_id,
            bag_item_id: item.id,
            name_en: item.gift_name,
            name_ar: item.gift_name_ar || item.gift_name,
            icon_url: item.gift_icon || '🎁',
            animation_asset_url: item.animation_asset_url || null,
            gems_awarded: item.gems_awarded,
            cost: 0,
            quantity: item.quantity,
            bag_only: true,
            is_bag_gift: true,
          })));
        }
      } catch (err) {
        console.error('[BAG_FETCH_ERROR]', err);
      } finally {
        setLoadingBag(false);
      }
    };
    fetchBag();
  }, [user?.id]);

  useEffect(() => {
    const fetchGifts = async () => {
      setLoading(true);
      try {
        const { data } = await loadStageGiftCatalog(supabase);

        const grouped = {
          general: (data || []).filter(g =>
            g.category === 'general' && !g.is_vip_only &&
            !g.is_lucky && !g.bag_only && !g.is_exclusive &&
            !g.metadata?.live_ar?.enabled
          ),
          live_ar: (data || []).filter(g => g.metadata?.live_ar?.enabled === true),
          vip: (data || []).filter(g => g.is_vip_only && !g.is_exclusive),
          lucky: (data || []).filter(g => g.is_lucky),
          exclusive: (data || []).filter(g =>
            g.is_exclusive === true &&
            g.is_active === true &&
            (
              !g.exclusive_user_id ||
              String(g.exclusive_user_id) === String(user?.id)
            ) &&
            (
              !g.exclusive_valid_until ||
              new Date(g.exclusive_valid_until) > new Date()
            )
          ),
          bag: bagGifts,
          store: (data || []).filter(g => g.category === 'store'),
        };
        setGifts(grouped);
      } finally {
        setLoading(false);
      }
    };
    fetchGifts();
  }, [bagGifts, user?.id]);

  const handleSend = async () => {
    if (!selectedGift || !user?.id || sending || sendingBagGift) return;
    if (deliveryAdapter) {
      await deliverAdapted();
      return;
    }

    if (selectedGift.is_vip_only && !isVIP) {
      alert(t('s2.roomCore.giftVipOnly'));
      return;
    }

    // ── BAG GIFT mode ──
    if (selectedGift.is_bag_gift) {
      const recipientId = specificRecipient || targetUserId || roomOwnerId;
      if (!recipientId || String(recipientId) === String(user?.id)) {
        alert(t('s2.roomCore.selectBagRecipient'));
        setRecipientMode('specific');
        return;
      }
      if (selectedGift.quantity < 1) {
        alert(t('s2.roomCore.noMoreBagGift'));
        return;
      }
      setSendingBagGift(true);
      try {
        const { data, error } = await giftRequest(supabase, user.id, 'use_bag_gift', {
          p_user_id: user.id,
          p_gift_id: selectedGift.id,
          p_receiver_id: recipientId,
          p_room_id: room?.id,
        });
        if (error) throw error;
        if (!data?.success) throw new Error(data?.error || 'gift_send_failed');

        setBagGifts(prev => prev.map(g =>
          g.id === selectedGift.id
            ? { ...g, quantity: g.quantity - 1 }
            : g
        ).filter(g => g.quantity > 0));

        onGiftSent?.({
          gift: selectedGift,
          quantity: 1,
          recipientId,
          recipientMode: 'specific',
          isBagGift: true,
          result: data,
        });

        setSelectedGift(null);
        onClose();
      } catch (err) {
        alert(getLocalizedGiftError(err, t));
      } finally {
        setSendingBagGift(false);
      }
      return;
    }

    setSending(true);
    try {
      // ── ALL mode ──
      if (recipientMode === 'all') {
        const targets = (allParticipants || [])
          .filter(p => p.user_id &&
            String(p.user_id) !== String(user?.id));

        if (!targets.length) {
          alert(t('s2.roomCore.hostUnavailable'));
          return;
        }

        const totalCost = selectedGift.cost * quantity * targets.length;
        await giftRequestBatch(supabase, user.id, 'frontend_send_live_room_gift',
          targets.map(p => ({
            p_room_id: room?.id,
            p_receiver_id: p.user_id,
            p_gift_id: selectedGift.id,
            p_message: null,
            p_quantity: quantity,
          })), {
            balance: userCoins,
            totalCost,
            onDelivered: (payload, data) => onGiftSent?.({
              gift: selectedGift,
              quantity,
              recipientId: payload.p_receiver_id,
              recipientMode: 'all',
              result: data,
            }),
          });
        setSelectedGift(null);
        setQuantity(1);
        setShowQuantityPicker(false);
        onClose();
        return;
      }

      // ── MIC mode ──
      if (recipientMode === 'mic') {
        const targets = (seatedUsers || [])
          .filter(su => su.user_id &&
            String(su.user_id) !== String(user?.id));

        if (!targets.length) {
          alert(t('s2.roomCore.noUsersOnMic'));
          return;
        }

        const totalCost = selectedGift.cost * quantity * targets.length;
        await giftRequestBatch(supabase, user.id, 'frontend_send_live_room_gift',
          targets.map(su => ({
            p_room_id: room?.id,
            p_receiver_id: su.user_id,
            p_gift_id: selectedGift.id,
            p_message: null,
            p_quantity: quantity,
          })), {
            balance: userCoins,
            totalCost,
            onDelivered: (payload, data) => onGiftSent?.({
              gift: selectedGift,
              quantity,
              recipientId: payload.p_receiver_id,
              recipientMode: 'mic',
              result: data,
            }),
          });
        setSelectedGift(null);
        setQuantity(1);
        setShowQuantityPicker(false);
        onClose();
        return;
      }

      // ── SPECIFIC mode ──
      const recipientId = specificRecipient ||
        targetUserId || roomOwnerId;

      if (!recipientId ||
          String(recipientId) === String(user?.id)) {
        alert(t('s2.roomCore.selectRecipient'));
        return;
      }

      const totalCost = selectedGift.cost * quantity;
      if (userCoins < totalCost) {
        alert(t('s2.roomCore.notEnoughCoinsNeed', { coins: totalCost }));
        return;
      }

      const { data, error } = await giftRequest(supabase, user.id,
        'frontend_send_live_room_gift',
        {
          p_room_id: room?.id,
          p_receiver_id: recipientId,
          p_gift_id: selectedGift.id,
          p_message: null,
          p_quantity: quantity,
        }
      );

      if (error) throw error;
      if (!data?.success) {
        alert(getLocalizedGiftError(data, t));
        return;
      }

      onGiftSent?.({
        gift: selectedGift,
        quantity,
        recipientId,
        recipientMode: 'specific',
        result: data,
      });

      setSelectedGift(null);
      setQuantity(1);
      setShowQuantityPicker(false);
      onClose();

    } catch (err) {
      console.error('[GIFT_SEND_ERROR]', err);
      alert(getLocalizedGiftError(err, t));
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="famo-gift-panel flex flex-col bg-black/90 backdrop-blur-md rounded-t-3xl overflow-hidden"
      style={{ height: deliveryAdapter ? '100%' : undefined, maxHeight: deliveryAdapter ? '100%' : '55vh' }}
    >
      {/* Header: coins + drag handle + close */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2 shrink-0">
        <button
          onClick={() => navigate('/plans')}
          className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 rounded-full px-3 py-1 transition active:scale-95"
        >
          <span className="text-yellow-400 text-sm">🪙</span>
          <span className="text-white text-sm font-bold">
            {(userCoins ?? 0).toLocaleString(locale)}
          </span>
          <span className="text-white/40 text-[10px]">+</span>
        </button>
        <div className="w-8 h-1 bg-white/20 rounded-full mx-auto" />
        <button
          onClick={onClose}
          aria-label={t('s2.roomCore.close')}
          className="text-white/50 hover:text-white text-lg w-8 h-8 flex items-center justify-center"
        >
          ✕
        </button>
      </div>

      {/* Category Tabs */}
      <div className="flex gap-1 px-3 pb-2 overflow-x-auto scrollbar-none shrink-0">
        {GIFT_CATEGORIES.map(cat => (
          <button
            key={cat.id}
            onClick={() => setActiveCategory(cat.id)}
            className={`shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition ${
              activeCategory === cat.id
                ? 'bg-amber-500 text-white shadow-[0_0_10px_rgba(245,158,11,0.4)]'
                : 'bg-white/10 text-white/60 hover:bg-white/20'
            } ${cat.id === 'vip' && !isVIP ? 'opacity-60' : ''}`}
          >
            <span>{cat.emoji}</span>
            <span>{t(`s2.roomCore.giftCat_${cat.id}`)}</span>
            {cat.id === 'vip' && !isVIP && <span>🔒</span>}
          </button>
        ))}
      </div>

      {/* Recipient Selector */}
      <div className="flex items-center gap-2 px-3 pb-2 shrink-0">
        <span className="text-[10px] text-white/40 shrink-0">{t('s2.roomCore.sendToLabel')}</span>
        <div className="flex gap-1 overflow-x-auto scrollbar-none">
          {[
            { id: 'all',      label: t('s2.roomCore.recipientAll') },
            { id: 'mic',      label: t('s2.roomCore.recipientAllOnMic') },
            { id: 'specific', label: t('s2.roomCore.recipientSpecific') },
          ].filter(mode => !deliveryAdapter || mode.id === 'specific').map(mode => (
            <button
              key={mode.id}
              onClick={() => setRecipientMode(mode.id)}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold transition ${
                recipientMode === mode.id
                  ? 'bg-blue-500 text-white'
                  : 'bg-white/10 text-white/50 hover:bg-white/20'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* All mode — no list, just a hint */}
      {recipientMode === 'all' && (
        <div className="px-3 pb-2 shrink-0">
          <p className="text-[10px] text-white/30 py-1">
            {t('s2.roomCore.giftVisibleToAll')}
          </p>
        </div>
      )}

      {/* All On Mic — send to all seated users */}
      {recipientMode === 'mic' && (
        <div className="px-3 pb-2 shrink-0">
          <p className="text-[10px] text-white/30 py-1">
            {t('s2.roomCore.giftSentToAllOnMic', { count: seatedUsers?.length || 0 })}
          </p>
        </div>
      )}

      {/* Specific — show all participants */}
      {recipientMode === 'specific' && (
        <div className={deliveryAdapter?.pk ? 'pk-gift-selector px-3 pb-2' : 'flex gap-2 px-3 pb-2 overflow-x-auto scrollbar-none shrink-0'}>
          {(allParticipants || seatedUsers || []).length === 0 ? (
            <p className="text-[10px] text-white/30 py-2">{t('s2.roomCore.noUsersFound')}</p>
          ) : (
            (allParticipants || seatedUsers || []).map(su => (
              <button
                key={su.user_id}
                disabled={!!deliveryAdapter && sending}
                aria-pressed={specificRecipient === su.user_id}
                onClick={() => setSpecificRecipient(su.user_id)}
                className={`shrink-0 flex flex-col items-center gap-1 p-1.5 rounded-xl transition ${
                  specificRecipient === su.user_id
                    ? 'bg-blue-500/30 border border-blue-400/60'
                    : 'bg-white/5 hover:bg-white/10'
                }`}
              >
                <img
                  src={su.avatar_url || '/default-avatar.svg'}
                  alt={su.name}
                  className="w-8 h-8 rounded-full object-cover"
                />
                <span className="text-[9px] text-white/70 truncate w-12 text-center">
                  {deliveryAdapter?.pk && su.side ? su.side + ' · ' : ''}{su.name}
                </span>
              </button>
            ))
          )}
        </div>
      )}

      {/* Gift Grid */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
        {deliveryAdapter && activeCategory === 'bag' && (
          <p className="text-white/60 text-xs">{t('s2.roomCore.bagVoiceRoomsOnly')}</p>
        )}
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
          </div>
        ) : activeCategory === 'bag' && loadingBag ? (
          <div className="flex items-center justify-center h-32">
            <Loader2 className="w-6 h-6 animate-spin text-purple-400" />
          </div>
        ) : activeCategory === 'bag' && bagGifts.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 gap-2">
            <span className="text-3xl">🎒</span>
            <p className="text-white/40 text-sm">{t('s2.roomCore.bagEmpty')}</p>
            <p className="text-white/30 text-xs">{t('s2.roomCore.bagEmptyHint')}</p>
          </div>
        ) : activeCategory === 'exclusive' &&
            (gifts['exclusive'] || []).length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 gap-2">
            <span className="text-3xl">👑</span>
            <p className="text-white/40 text-sm">{t('s2.roomCore.noExclusiveGifts')}</p>
            <p className="text-white/25 text-xs text-center px-4">
              {t('s2.roomCore.exclusiveUnlockHint')}
            </p>
          </div>
        ) : activeCategory === 'store' ? (
          <div className="flex flex-col items-center justify-center h-32 gap-2">
            <span className="text-3xl">🏪</span>
            <p className="text-white/40 text-sm">{t('s2.roomCore.storeComingSoon')}</p>
          </div>
        ) : (gifts[activeCategory] || []).length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32">
            <p className="text-white/40 text-sm">{t('s2.roomCore.noGiftsAvailable')}</p>
          </div>
        ) : (
          <>
            {activeCategory === 'general' && (
              <div className="flex items-center gap-1.5 pb-2.5 overflow-x-auto scrollbar-none">
                {[
                  { id: 'all', label: t('phase8.gifts.tier_all') },
                  { id: 'small', label: t('phase8.gifts.tier_small') },
                  { id: 'medium', label: t('phase8.gifts.tier_medium') },
                  { id: 'grand', label: t('phase8.gifts.tier_grand') },
                ].map(tf => (
                  <button
                    key={tf.id}
                    type="button"
                    onClick={() => setTierFilter(tf.id)}
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold transition ${
                      tierFilter === tf.id
                        ? 'bg-amber-400/90 text-slate-950'
                        : 'bg-white/10 text-white/60 hover:bg-white/20'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-4 gap-2">
              {(gifts[activeCategory] || [])
                .filter(gift => {
                  if (activeCategory !== 'general' || tierFilter === 'all') return true;
                  const c = Number(gift.cost || 0);
                  if (tierFilter === 'small') return c < 100;
                  if (tierFilter === 'medium') return c >= 100 && c < 1000;
                  return c >= 1000;
                })
                .map(gift => {
                  const giftName = getGiftDisplayName(gift);
                  return (
                    <button
                      key={gift.id}
                      onClick={() =>
                        setSelectedGift(selectedGift?.id === gift.id ? null : gift)
                      }
                      className={`flex flex-col items-center gap-1 p-2 rounded-2xl transition active:scale-95 ${
                        selectedGift?.id === gift.id
                          ? 'bg-amber-500/30 border border-amber-500/60'
                          : gift.is_exclusive
                            ? 'bg-amber-900/20 hover:bg-amber-900/30 border border-amber-500/30'
                            : 'bg-white/5 hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      <div className="w-14 h-14 flex items-center justify-center">
                        <GiftAsset
                          url={gift.icon_url || gift.animation_asset_url}
                          fallbackUrl={gift.icon_url}
                          alt={giftName}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <p className="text-[10px] text-white/70 font-medium truncate w-full text-center leading-tight">
                        {giftName}
                      </p>

                      <div className="flex items-center gap-0.5">
                        {gift.is_bag_gift ? (
                          <>
                            <span className="text-[10px] text-purple-400">🎒</span>
                            <span className="text-[10px] text-purple-300 font-bold">
                              ×{gift.quantity}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-[10px] text-yellow-400">🪙</span>
                            <span className="text-[10px] text-yellow-300 font-bold">
                              {gift.cost}
                            </span>
                          </>
                        )}
                      </div>

                      {gift.metadata?.live_ar?.enabled && (
                        <div className="text-[9px] bg-fuchsia-500/40 text-fuchsia-200 rounded-full px-1.5 py-0.5 font-bold">
                          🎭 {t('phase8.ar.short_badge')}
                        </div>
                      )}

                      {gift.is_lucky && (
                        <div className="text-[9px] bg-purple-500/40 text-purple-300 rounded-full px-1.5 py-0.5 font-bold">
                          {t('s2.roomCore.badgeLucky')}
                        </div>
                      )}

                      {gift.is_exclusive && (
                        <div className="text-[9px] bg-amber-500/40 text-amber-300 rounded-full px-1.5 py-0.5 font-bold">
                          {t('s2.roomCore.badgeExclusive')}
                        </div>
                      )}

                      {gift.is_vip_only && (
                        <div className="text-[9px] bg-amber-500/40 text-amber-300 rounded-full px-1.5 py-0.5 font-bold">
                          {t('s2.roomCore.badgeVip')}
                        </div>
                      )}
                    </button>
                  );
                })}
            </div>
          </>
        )}
      </div>

      {/* Footer — always visible */}
      <div
        className="shrink-0 px-3 py-3 border-t border-white/10 bg-black/40 min-h-[64px]"
        style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
      >
        {deliveryError && <p role="alert" className="text-rose-200 text-xs">{deliveryError}</p>}
        {deliveryAdapter && lastDelivery && (
          <button
            type="button"
            disabled={sending || !deliveryAdapter.eligible(lastDelivery.recipientId)}
            onClick={() => deliverAdapted(lastDelivery)}
            className="text-amber-300 text-sm"
          >
            {t('s2.roomCore.repeatDelivery', {
              gift: getGiftDisplayName(lastDelivery.gift),
              quantity: lastDelivery.quantity,
              recipient:
                (allParticipants || []).find(p => (p.user_id || p.id) === lastDelivery.recipientId)?.name ||
                t('s2.roomCore.defaultRecipient'),
            })}
          </button>
        )}

        {/* Gift selected — show gift info + quantity + send */}
        {selectedGift && (
          <div className="flex items-center gap-2">
            {/* Gift info */}
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <GiftAsset
                url={selectedGift.animation_asset_url || selectedGift.icon_url}
                fallbackUrl={selectedGift.icon_url}
                alt={getGiftDisplayName(selectedGift)}
                className="w-10 h-10 object-contain shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-white text-xs font-bold truncate">{getGiftDisplayName(selectedGift)}</p>
                {deliveryAdapter?.pk && (
                  <p className="text-white text-xs truncate">
                    {t('s2.roomCore.toRecipient', {
                      name:
                        (allParticipants || []).find(p => p.user_id === specificRecipient)?.name ||
                        t('s2.roomCore.chooseCreator'),
                    })}
                  </p>
                )}
                <p className="text-yellow-400 text-xs">
                  🪙 {(selectedGift.cost * quantity).toLocaleString(locale)}
                </p>
              </div>
            </div>

            {/* Quantity + Send */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Quantity selector with preset popup */}
              <div className="relative flex items-center gap-1">
                <button
                  onClick={() => setQuantity(q => Math.max(1, q - 1))}
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  −
                </button>

                <button
                  onClick={() => setShowQuantityPicker(prev => !prev)}
                  className="min-w-[40px] text-center text-white font-bold text-sm bg-white/10 rounded-lg px-2 py-1 hover:bg-white/20"
                >
                  {quantity}
                  <span className="text-[9px] text-white/40 ml-0.5">▲</span>
                </button>

                <button
                  onClick={() => setQuantity(q => Math.min(9999, q + 1))}
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  +
                </button>

                {/* Quantity picker popup */}
                {showQuantityPicker && (
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-slate-900 border border-white/10 rounded-2xl shadow-2xl p-3 z-50 w-[220px]">
                    <div className="grid grid-cols-5 gap-1.5 mb-2">
                      {QUANTITY_PRESETS.map(preset => (
                        <button
                          key={preset}
                          onClick={() => { setQuantity(preset); setShowQuantityPicker(false); }}
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                            quantity === preset
                              ? 'bg-amber-500 text-white'
                              : 'bg-white/10 text-white/70 hover:bg-white/20'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        value={customQty}
                        onChange={e => setCustomQty(e.target.value)}
                        placeholder={t('s2.roomCore.customQuantityPlaceholder')}
                        min={1}
                        max={9999}
                        className="flex-1 bg-white/10 text-white text-xs rounded-lg px-2 py-1.5 outline-none placeholder:text-white/30"
                      />
                      <button
                        onClick={() => {
                          const val = parseInt(customQty, 10);
                          if (val > 0 && val <= 9999) {
                            setQuantity(val);
                            setCustomQty('');
                            setShowQuantityPicker(false);
                          }
                        }}
                        className="px-3 py-1.5 bg-amber-500 text-white text-xs font-bold rounded-lg hover:bg-amber-400"
                      >
                        {t('s2.roomCore.ok')}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Send button */}
              <button
                onClick={handleSend}
                disabled={
                  sending ||
                  sendingBagGift ||
                  userCoins < selectedGift.cost * quantity ||
                  (!!deliveryAdapter && (selectedGift.is_bag_gift || !deliveryAdapter.eligible(specificRecipient || targetUserId || roomOwnerId)))
                }
                className="shrink-0 px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-white font-black text-sm shadow-lg disabled:opacity-40 transition active:scale-95 hover:shadow-[0_0_15px_rgba(245,158,11,0.5)]"
              >
                {sending || sendingBagGift ? <Loader2 className="w-4 h-4 animate-spin" /> : t('s2.roomCore.sendGiftBtn')}
              </button>
            </div>
          </div>
        )}

        {!selectedGift && (
          <p className="text-white/30 text-xs text-center py-2">
            {t('s2.roomCore.selectGiftToSend')}
          </p>
        )}
      </div>
    </div>
  );
}
