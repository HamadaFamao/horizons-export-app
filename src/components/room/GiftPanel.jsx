import {
  getCachedStageGiftCatalog,
  loadStageGiftCatalog,
} from '@/lib/stageGiftCatalog';
import { giftRequest, giftRequestBatch } from '@/lib/giftRequest';
import React, { useState, useEffect, useRef, useMemo, Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { GIFT_CATEGORIES } from '@/lib/giftCategories';
import { Loader2, X, Sparkles, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { roomGiftErrorMessage } from '@/lib/roomGiftErrors';
import { resolveVideoAlphaLayout } from '@/lib/giftPresentation';
import { detectSuggestedAlphaLayout } from '@/lib/adminGiftPayload';
import CoinDropComposer from '@/components/gifts/CoinDropComposer';

const LegacyGiftMedia = lazy(() => import('@/components/gifts/LegacyGiftMedia'));
import {
  useFeaturedCompetitionGift,
  isFeaturedCompetitionGift,
} from '@/features/competitions/useFeaturedCompetitionGift';
import {
  isSeasonalItemVisible,
  isSeasonalItemActiveNow,
  getSeasonalBadgeLabel,
  sortSeasonalFirst,
  formatRemainingValidity,
} from '@/lib/seasonalCatalog';

const QUANTITY_PRESETS = [5, 10, 15, 20, 50, 100, 150, 250, 500, 1000];
const FALLBACK_AVATAR = '/default-avatar.svg';

const isVideoAsset = (url) =>
  /\.(mp4|webm)(\?|#|$)/i.test(String(url || ''));

const isLottieAsset = (url) =>
  /\.(json|lottie)(\?|#|$)/i.test(String(url || ''));

function isDemoEntry(p) {
  return Boolean(p?.is_demo_visitor || p?.raw_participant?.is_demo_visitor);
}

export function extractGiftEventIds(data) {
  return [
    ...new Set(
      [
        ...(Array.isArray(data?.event_ids) ? data.event_ids : []),
        ...(data?.event_id ? [data.event_id] : []),
      ].filter(Boolean)
    ),
  ];
}

export const GiftAsset = ({ url, fallbackUrl, alt, className, alphaLayout = 'none' }) => {
  const [lottieFailed, setLottieFailed] = useState(false);
  const [imgErrorCount, setImgErrorCount] = useState(0);

  const resolvedUrl = url || fallbackUrl;
  useEffect(() => {
    setLottieFailed(false);
    setImgErrorCount(0);
  }, [resolvedUrl, fallbackUrl]);

  if (!resolvedUrl) return <span className="text-3xl">🎁</span>;

  const handleImageError = () => {
    setImgErrorCount((count) => count + 1);
  };

  const renderResilientImage = (candidateUrl) => {
    const canRetryPrimary =
      imgErrorCount === 1 && /^https?:\/\//i.test(String(candidateUrl || ''));
    const hasDistinctFallback =
      Boolean(fallbackUrl) &&
      fallbackUrl !== candidateUrl &&
      !isVideoAsset(fallbackUrl) &&
      !isLottieAsset(fallbackUrl);

    if (imgErrorCount >= (hasDistinctFallback ? 3 : 2)) {
      return (
        <span className="text-3xl" aria-label={alt}>
          🎁
        </span>
      );
    }

    let imgSrc = candidateUrl;
    if (canRetryPrimary) {
      imgSrc = `${candidateUrl}${candidateUrl.includes('?') ? '&' : '?'}_r=1`;
    } else if (imgErrorCount >= 2 && hasDistinctFallback) {
      imgSrc = fallbackUrl;
    }

    return (
      <img
        src={imgSrc}
        alt={alt}
        className={className}
        decoding="async"
        onError={handleImageError}
      />
    );
  };

  if (isLottieAsset(resolvedUrl)) {
    if (lottieFailed && fallbackUrl && fallbackUrl !== resolvedUrl) {
      return renderResilientImage(fallbackUrl);
    }
    return (
      <div className={className} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Suspense fallback={null}>
          <LegacyGiftMedia
            src={resolvedUrl}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            onReady={() => {}}
            onComplete={() => {}}
            onError={() => setLottieFailed(true)}
          />
        </Suspense>
      </div>
    );
  }

  if (isVideoAsset(resolvedUrl)) {
    const isRgbAlphaVideo =
      alphaLayout === 'sbs_rgb_alpha' ||
      detectSuggestedAlphaLayout(resolvedUrl) === 'sbs_rgb_alpha';
    if (isRgbAlphaVideo) {
      if (fallbackUrl && !isVideoAsset(fallbackUrl)) {
        return renderResilientImage(fallbackUrl);
      }
      return (
        <span className="text-3xl" aria-label={alt}>
          🎁
        </span>
      );
    }
    return (
      <video
        src={resolvedUrl}
        className={className}
        autoPlay
        loop
        muted
        playsInline
        preload="none"
      />
    );
  }

  return renderResilientImage(resolvedUrl);
};

export default function GiftPanel({
  user,
  room,
  targetUserId,
  onClose,
  onGiftSent,
  isVIP,
  userCoins = 0,
  seatedUsers,
  roomOwnerId,
  allParticipants,
  initialRecipientId = null,
  initialRecipientMode = 'all',
  deliveryAdapter = null,
  coinDropContext = null,
  onCoinDropCreated = null,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || undefined;
  const isAr = String(locale || '').toLowerCase().startsWith('ar');
  const getGiftDisplayName = (gift) =>
    (isAr ? (gift?.name_ar || gift?.name_en) : (gift?.name_en || gift?.name_ar)) || '';

  const formatValidityBadgeText = (expiresAt) => {
    if (!expiresAt) return null;
    const status = formatRemainingValidity(expiresAt);
    if (status.isPermanent) return null;
    if (status.expired) return t('phase19.validity.expired');
    if (status.days >= 1) return t('phase19.validity.days_left', { days: status.days });
    return t('phase19.validity.hours_left', { hours: Math.max(1, status.hours) });
  };

  const [activeCategory, setActiveCategory] = useState('general');
  const [tierFilter, setTierFilter] = useState('all'); // 'all' | 'small' | 'medium' | 'grand'
  const navigate = useNavigate();
  const [catalogGifts, setCatalogGifts] = useState({});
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
  const { featuredGiftId } = useFeaturedCompetitionGift();

  // Filter out ephemeral demo visitors cleanly from every recipient pool
  const eligibleParticipants = useMemo(
    () => (allParticipants || seatedUsers || []).filter((p) => p && (p.user_id || p.id) && !isDemoEntry(p)),
    [allParticipants, seatedUsers]
  );

  const eligibleSeated = useMemo(
    () => (seatedUsers || []).filter((su) => su && (su.user_id || su.id) && !isDemoEntry(su)),
    [seatedUsers]
  );

  const seatedIdSet = useMemo(
    () => new Set(eligibleSeated.map((su) => String(su.user_id || su.id))),
    [eligibleSeated]
  );

  // Room Gift Panel excludes self and prioritizes host then on-mic speakers
  const selectableParticipants = useMemo(() => {
    if (deliveryAdapter) return eligibleParticipants;
    const withoutSelf = eligibleParticipants.filter(
      (p) => String(p.user_id || p.id) !== String(user?.id)
    );
    return [...withoutSelf].sort((a, b) => {
      const aid = String(a.user_id || a.id);
      const bid = String(b.user_id || b.id);
      const aHost = roomOwnerId && aid === String(roomOwnerId) ? 1 : 0;
      const bHost = roomOwnerId && bid === String(roomOwnerId) ? 1 : 0;
      if (aHost !== bHost) return bHost - aHost;
      const aMic = seatedIdSet.has(aid) ? 1 : 0;
      const bMic = seatedIdSet.has(bid) ? 1 : 0;
      if (aMic !== bMic) return bMic - aMic;
      return 0;
    });
  }, [deliveryAdapter, eligibleParticipants, user?.id, roomOwnerId, seatedIdSet]);

  const selectableSeated = useMemo(
    () => eligibleSeated.filter((su) => String(su.user_id || su.id) !== String(user?.id)),
    [eligibleSeated, user?.id]
  );

  const isUserActiveInRoom = (uid) => {
    if (!uid) return false;
    if (deliveryAdapter) {
      return eligibleParticipants.some((p) => String(p.user_id || p.id) === String(uid));
    }
    const pool = Array.isArray(allParticipants) ? eligibleParticipants : eligibleSeated;
    return pool.some((p) => String(p.user_id || p.id) === String(uid));
  };

  // Recipient — seeded from props when opening for a specific user, or first active user in room
  const userChoseModeRef = useRef(Boolean(initialRecipientId || deliveryAdapter));
  const [recipientMode, setRecipientMode] = useState(() => {
    if (initialRecipientId) return 'specific';
    if (!deliveryAdapter && selectableParticipants.length > 0) return 'specific';
    return initialRecipientMode;
  });
  const [specificRecipient, setSpecificRecipient] = useState(() => {
    if (initialRecipientId) {
      const match = (allParticipants || []).find(
        (p) => String(p.user_id || p.id) === String(initialRecipientId)
      );
      if (match && isDemoEntry(match)) return null;
      return initialRecipientId;
    }
    if (!deliveryAdapter && selectableParticipants.length > 0) {
      return selectableParticipants[0].user_id || selectableParticipants[0].id;
    }
    return null;
  });

  // If participants finish hydrating while panel is open and user hasn't picked a mode, auto-select first eligible room user
  useEffect(() => {
    if (deliveryAdapter || userChoseModeRef.current || specificRecipient) return;
    if (selectableParticipants.length > 0) {
      setRecipientMode('specific');
      setSpecificRecipient(selectableParticipants[0].user_id || selectableParticipants[0].id);
    }
  }, [deliveryAdapter, selectableParticipants, specificRecipient]);

  // Quantity picker
  const [showQuantityPicker, setShowQuantityPicker] = useState(false);
  const [customQty, setCustomQty] = useState('');

  // Auto-clear selected receiver if they leave the room while panel is open
  useEffect(() => {
    if (deliveryAdapter || !specificRecipient || !Array.isArray(allParticipants)) return;
    const stillHere = selectableParticipants.some(
      (p) => String(p.user_id || p.id) === String(specificRecipient)
    );
    if (!stillHere) {
      userChoseModeRef.current = true;
      setSpecificRecipient(null);
      setDeliveryError(t('s2.roomCore.giftErrRecipientLeft'));
    }
  }, [allParticipants, selectableParticipants, specificRecipient, deliveryAdapter, t]);

  const groupCatalogGifts = (rows) => {
    const visibleCatalog = (rows || []).filter(
      (g) => isSeasonalItemVisible(g) && !g.bag_only
    );
    return {
      general: visibleCatalog.filter(
        (g) =>
          g.category === 'general' &&
          !g.is_vip_only &&
          !g.is_lucky &&
          !g.is_exclusive &&
          !g.metadata?.live_ar?.enabled
      ),
      live_ar: visibleCatalog.filter((g) => g.metadata?.live_ar?.enabled === true),
      vip: visibleCatalog.filter((g) => g.is_vip_only && !g.is_exclusive),
      lucky: visibleCatalog.filter((g) => g.is_lucky),
      exclusive: visibleCatalog.filter(
        (g) =>
          g.is_exclusive === true &&
          g.is_active === true &&
          (!g.exclusive_valid_until || new Date(g.exclusive_valid_until) > new Date())
      ),
      store: visibleCatalog.filter((g) => g.category === 'store'),
    };
  };

  // Load bag items (reusing cached stage catalog before falling back to DB query)
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const fetchBag = async () => {
      setLoadingBag(true);
      try {
        const { data } = await supabase.rpc('get_user_bag', { p_user_id: user.id });
        if (!active) return;
        if (data?.success) {
          const items = data.items || [];
          const giftIds = [...new Set(items.map((item) => item?.gift_id).filter(Boolean))];
          const catalogById = new Map();
          const cachedCatalog = getCachedStageGiftCatalog(supabase);
          if (Array.isArray(cachedCatalog)) {
            cachedCatalog.forEach((row) => {
              if (row?.id != null) catalogById.set(String(row.id), row);
            });
          }
          const missingIds = giftIds.filter((id) => !catalogById.has(String(id)));
          if (missingIds.length > 0 && typeof supabase.from === 'function') {
            try {
              const { data: catalogRows } = await supabase
                .from('gift_catalog')
                .select(
                  'id, code, cost, gems_awarded, sound_key, display_size, effect_level, animation_type, animation_asset_url, animation_asset_type, animation_duration_ms, show_in_room_overlay, show_in_room_chat, show_in_global_ticker, metadata, is_seasonal, season_label_en, season_label_ar, season_starts_at, season_ends_at, season_manual_active, pin_priority'
                )
                .in('id', missingIds);
              (catalogRows || []).forEach((row) => {
                if (row?.id != null) catalogById.set(String(row.id), row);
              });
            } catch {
              // Optional enrichment: keep working with RPC payload alone
            }
          }
          if (!active) return;
          setBagGifts(
            items.map((item) => {
              const meta = catalogById.get(String(item.gift_id)) || null;
              return {
                id: item.gift_id,
                bag_item_id: item.id,
                code: meta?.code || item.gift_code || null,
                name_en: item.gift_name,
                name_ar: item.gift_name_ar || item.gift_name,
                icon_url: item.gift_icon || '🎁',
                animation_asset_url:
                  meta?.animation_asset_url || item.animation_asset_url || null,
                animation_asset_type: meta?.animation_asset_type || null,
                animation_type: meta?.animation_type || null,
                animation_duration_ms: meta?.animation_duration_ms || null,
                display_size: meta?.display_size || null,
                effect_level: meta?.effect_level || null,
                show_in_room_overlay: meta?.show_in_room_overlay ?? true,
                show_in_room_chat: meta?.show_in_room_chat ?? true,
                show_in_global_ticker: Boolean(meta?.show_in_global_ticker),
                sound_key: meta?.sound_key || item.sound_key || null,
                metadata: meta?.metadata || null,
                is_seasonal: Boolean(meta?.is_seasonal),
                season_label_en: meta?.season_label_en ?? null,
                season_label_ar: meta?.season_label_ar ?? null,
                season_starts_at: meta?.season_starts_at ?? null,
                season_ends_at: meta?.season_ends_at ?? null,
                season_manual_active: Boolean(meta?.season_manual_active),
                pin_priority: meta?.pin_priority ?? 0,
                gems_awarded: Number(item.gems_awarded || meta?.gems_awarded || 0),
                cost: 0,
                display_value:
                  Number(item.gems_awarded || 0) ||
                  Number(meta?.gems_awarded || 0) ||
                  Number(meta?.cost || 0) ||
                  Number(item.gift_cost || 0) ||
                  Number(item.cost || 0),
                quantity: Number(item.quantity || 0),
                expires_at: item.expires_at || null,
                bag_only: true,
                is_bag_gift: true,
              };
            })
          );
        }
      } catch (err) {
        console.error('[BAG_FETCH_ERROR]', err);
      } finally {
        if (active) setLoadingBag(false);
      }
    };
    fetchBag();
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Load stage gift catalog once per user (hydrate synchronously from 60s cache if warm)
  useEffect(() => {
    let active = true;
    const warmRows = getCachedStageGiftCatalog(supabase);
    if (Array.isArray(warmRows)) {
      setCatalogGifts(groupCatalogGifts(warmRows));
      setLoading(false);
      return () => {
        active = false;
      };
    }

    const fetchGifts = async () => {
      setLoading(true);
      try {
        const { data } = await loadStageGiftCatalog(supabase);
        if (!active) return;
        setCatalogGifts(groupCatalogGifts(data));
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchGifts();
    return () => {
      active = false;
    };
  }, [user?.id]);

  const visibleCategories = useMemo(() => {
    const base = deliveryAdapter
      ? GIFT_CATEGORIES
      : GIFT_CATEGORIES.filter((c) => c.id !== 'live_ar');
    if (coinDropContext?.contextId) {
      return [
        ...base,
        {
          id: 'coin_drop',
          emoji: '🪙',
          labelFallback: isAr ? 'مطر العملات' : 'Coin Drop',
        },
      ];
    }
    return base;
  }, [deliveryAdapter, coinDropContext?.contextId, isAr]);

  const gifts = useMemo(
    () => ({
      ...catalogGifts,
      bag: bagGifts,
    }),
    [catalogGifts, bagGifts]
  );

  // Target calculation for accurate coin & bag budget preview
  const resolvedTargetsCount = useMemo(() => {
    if (deliveryAdapter) return 1;
    if (recipientMode === 'all') {
      return eligibleParticipants.filter((p) => String(p.user_id || p.id) !== String(user?.id)).length;
    }
    if (recipientMode === 'mic') {
      return eligibleSeated.filter((su) => String(su.user_id || su.id) !== String(user?.id)).length;
    }
    return 1;
  }, [deliveryAdapter, recipientMode, eligibleParticipants, eligibleSeated, user?.id]);

  const estimatedTotalCost = useMemo(() => {
    if (!selectedGift || selectedGift.is_bag_gift) return 0;
    return Number(selectedGift.cost || 0) * quantity * Math.max(1, resolvedTargetsCount);
  }, [selectedGift, quantity, resolvedTargetsCount]);

  const deliverAdapted = async (repeat = null) => {
    const gift = repeat?.gift || selectedGift;
    if (deliveryLock.current || !gift) return;
    if (!gift.is_bag_gift && gift.is_vip_only && !isVIP) {
      setDeliveryError(t('s2.roomCore.giftVipOnly'));
      return;
    }
    const sendQuantity = repeat?.quantity || quantity;
    if (gift.is_bag_gift) {
      const ownedQty = Number(
        (bagGifts.find((b) => String(b.id) === String(gift.id)) || gift).quantity || 0
      );
      if (ownedQty < 1) {
        setDeliveryError(t('s2.roomCore.noMoreBagGift'));
        return;
      }
      if (ownedQty < sendQuantity) {
        setDeliveryError(
          t('s2.roomCore.bagInsufficientQty', { available: ownedQty, needed: sendQuantity })
        );
        return;
      }
    }
    deliveryLock.current = true;
    setSending(true);
    setDeliveryError('');
    try {
      const recipientId = repeat?.recipientId || specificRecipient || targetUserId || roomOwnerId;
      await deliveryAdapter.send({ gift, recipientId, quantity: sendQuantity });
      if (gift.is_bag_gift) {
        let remainingQty = 0;
        setBagGifts((prev) =>
          prev
            .map((g) => {
              if (String(g.id) !== String(gift.id)) return g;
              remainingQty = Math.max(0, Number(g.quantity || 0) - sendQuantity);
              return { ...g, quantity: remainingQty };
            })
            .filter((g) => g.quantity > 0)
        );
        if (selectedGift && String(selectedGift.id) === String(gift.id)) {
          if (remainingQty > 0) {
            setSelectedGift((prev) => (prev ? { ...prev, quantity: remainingQty } : prev));
            if (quantity > remainingQty) setQuantity(remainingQty);
          } else {
            setSelectedGift(null);
            setQuantity(1);
          }
        }
        setLastDelivery(
          remainingQty >= sendQuantity ? { gift: { ...gift, quantity: remainingQty }, recipientId, quantity: sendQuantity } : null
        );
      } else {
        setLastDelivery({ gift, recipientId, quantity: sendQuantity });
      }
    } catch (e) {
      setDeliveryError(roomGiftErrorMessage(e, t));
    } finally {
      deliveryLock.current = false;
      setSending(false);
    }
  };

  const handleSend = async () => {
    if (!selectedGift || !user?.id || sending || sendingBagGift) return;
    setDeliveryError('');

    if (deliveryAdapter) {
      await deliverAdapted();
      return;
    }

    if (selectedGift.is_vip_only && !isVIP) {
      setDeliveryError(t('s2.roomCore.giftVipOnly'));
      return;
    }

    const batchId =
      (typeof crypto !== 'undefined' && crypto.randomUUID?.()) ||
      'batch-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);

    // Resolve targets based on recipientMode
    const resolveTargetIds = () => {
      if (recipientMode === 'all') {
        return eligibleParticipants
          .map((p) => p.user_id || p.id)
          .filter((id) => id && String(id) !== String(user.id));
      }
      if (recipientMode === 'mic') {
        return eligibleSeated
          .map((su) => su.user_id || su.id)
          .filter((id) => id && String(id) !== String(user.id));
      }
      const candidate = deliveryAdapter
        ? (specificRecipient || targetUserId || roomOwnerId)
        : (specificRecipient || targetUserId);
      if (!candidate || String(candidate) === String(user.id)) return [];
      return [candidate];
    };

    // ── BAG GIFT mode ──
    if (selectedGift.is_bag_gift) {
      const targetIds = resolveTargetIds();
      if (!targetIds.length) {
        setDeliveryError(
          recipientMode === 'mic'
            ? t('s2.roomCore.noUsersOnMic')
            : recipientMode === 'all'
              ? t('s2.liveRoom.noRecipientsFound')
              : t('s2.roomCore.selectBagRecipient')
        );
        return;
      }

      if (recipientMode === 'specific' && !isUserActiveInRoom(targetIds[0])) {
        setSpecificRecipient(null);
        setDeliveryError(t('s2.roomCore.giftErrRecipientLeft'));
        return;
      }

      const neededCount = targetIds.length * quantity;
      if (selectedGift.quantity < 1) {
        setDeliveryError(t('s2.roomCore.noMoreBagGift'));
        return;
      }
      if (selectedGift.quantity < neededCount) {
        setDeliveryError(
          t('s2.roomCore.bagInsufficientQty', {
            available: selectedGift.quantity,
            needed: neededCount,
          })
        );
        return;
      }

      setSendingBagGift(true);
      let consumed = 0;
      const delivered = [];
      const notifyBagSent = () => {
        if (!delivered.length) return;
        const totalQty = quantity * delivered.length;
        const totalCoins = Number(selectedGift.cost || 0) * totalQty;
        const eventIds = delivered.flatMap((d) => d.eventIds).filter(Boolean);
        const isBatch =
          recipientMode === 'all' || recipientMode === 'mic' || targetIds.length > 1;
        if (isBatch) {
          onGiftSent?.({
            gift: selectedGift,
            quantity,
            recipientMode,
            recipientId:
              targetIds.length === 1
                ? targetIds[0]
                : delivered[0]?.recipientId || null,
            recipientIds: delivered.map((d) => d.recipientId),
            recipientCount: delivered.length,
            batchId,
            isBatchSummary: true,
            eventIds,
            totalCoins,
            totalQuantity: totalQty,
            isBagGift: true,
            result: delivered[0]?.result,
          });
        } else {
          const single = delivered[0];
          onGiftSent?.({
            gift: selectedGift,
            quantity,
            recipientId: single.recipientId,
            recipientIds: [single.recipientId],
            recipientCount: 1,
            recipientMode,
            batchId,
            eventIds,
            totalCoins,
            totalQuantity: quantity,
            isBagGift: true,
            result: single.result,
          });
        }
      };
      try {
        for (const tid of targetIds) {
          let lastData = null;
          const recipientEventIds = [];
          for (let q = 0; q < quantity; q++) {
            const { data, error } = await giftRequest(supabase, user.id, 'use_bag_gift', {
              p_user_id: user.id,
              p_gift_id: selectedGift.id,
              p_receiver_id: tid,
              p_room_id: room?.id,
            });
            if (error) throw error;
            if (!data?.success) throw new Error(data?.error || 'gift_send_failed');
            consumed += 1;
            lastData = data;
            if (data?.event_id) recipientEventIds.push(data.event_id);
            else if (Array.isArray(data?.event_ids)) recipientEventIds.push(...data.event_ids);
          }
          delivered.push({
            recipientId: tid,
            eventId: lastData?.event_id || recipientEventIds[0] || null,
            eventIds: recipientEventIds,
            result: lastData,
          });
        }

        notifyBagSent();

        setBagGifts((prev) =>
          prev
            .map((g) =>
              g.id === selectedGift.id
                ? { ...g, quantity: Math.max(0, g.quantity - consumed) }
                : g
            )
            .filter((g) => g.quantity > 0)
        );

        setSelectedGift(null);
        setQuantity(1);
        setShowQuantityPicker(false);
        onClose();
      } catch (err) {
        if (delivered.length > 0) {
          notifyBagSent();
        }
        if (consumed > 0) {
          setBagGifts((prev) =>
            prev
              .map((g) =>
                g.id === selectedGift.id
                  ? { ...g, quantity: Math.max(0, g.quantity - consumed) }
                  : g
              )
              .filter((g) => g.quantity > 0)
          );
        }
        setDeliveryError(roomGiftErrorMessage(err, t));
      } finally {
        setSendingBagGift(false);
      }
      return;
    }

    setSending(true);
    try {
      const deliverCoinBatch = async (mode, rawTargets, emptyErrorKey) => {
        const targetIds = rawTargets
          .map((p) => p.user_id || p.id)
          .filter((id) => id && String(id) !== String(user?.id));

        if (!targetIds.length) {
          setDeliveryError(t(emptyErrorKey));
          return false;
        }

        const totalCost = selectedGift.cost * quantity * targetIds.length;
        if (userCoins < totalCost) {
          setDeliveryError(t('s2.roomCore.notEnoughCoinsNeed', { coins: totalCost }));
          return false;
        }

        const delivered = [];
        await giftRequestBatch(
          supabase,
          user.id,
          'frontend_send_live_room_gift',
          targetIds.map((rid) => ({
            p_room_id: room?.id,
            p_receiver_id: rid,
            p_gift_id: selectedGift.id,
            p_message: null,
            p_quantity: quantity,
          })),
          {
            balance: userCoins,
            totalCost,
            onDelivered: (payload, data) => {
              const ids = extractGiftEventIds(data);
              delivered.push({
                recipientId: payload.p_receiver_id,
                eventId: ids[0] || null,
                eventIds: ids,
                result: data,
              });
            },
          }
        );

        if (delivered.length > 0) {
          onGiftSent?.({
            gift: selectedGift,
            quantity,
            recipientMode: mode,
            recipientId:
              targetIds.length === 1
                ? targetIds[0]
                : delivered[0]?.recipientId || null,
            recipientIds: delivered.map((d) => d.recipientId),
            recipientCount: delivered.length,
            batchId,
            isBatchSummary: true,
            eventIds: delivered.flatMap((d) => d.eventIds).filter(Boolean),
            totalCoins: Number(selectedGift.cost || 0) * quantity * delivered.length,
            totalQuantity: quantity * delivered.length,
            isBagGift: false,
            result: delivered[0]?.result,
          });
        }

        setSelectedGift(null);
        setQuantity(1);
        setShowQuantityPicker(false);
        onClose();
        return true;
      };

      // ── ALL mode ──
      if (recipientMode === 'all') {
        await deliverCoinBatch('all', eligibleParticipants, 's2.liveRoom.noRecipientsFound');
        return;
      }

      // ── MIC mode ──
      if (recipientMode === 'mic') {
        await deliverCoinBatch('mic', eligibleSeated, 's2.roomCore.noUsersOnMic');
        return;
      }

      // ── SPECIFIC mode ──
      const recipientId = deliveryAdapter
        ? (specificRecipient || targetUserId || roomOwnerId)
        : (specificRecipient || targetUserId);
      if (!recipientId || String(recipientId) === String(user?.id)) {
        setDeliveryError(t('s2.roomCore.selectRecipient'));
        return;
      }

      const rawTarget = (allParticipants || seatedUsers || []).find(
        (p) => String(p.user_id || p.id) === String(recipientId)
      );
      if (rawTarget && isDemoEntry(rawTarget)) {
        setSpecificRecipient(null);
        setDeliveryError(t('s2.roomCore.giftErrDemoVisitor'));
        return;
      }

      if (!isUserActiveInRoom(recipientId)) {
        setSpecificRecipient(null);
        setDeliveryError(t('s2.roomCore.giftErrRecipientLeft'));
        return;
      }

      const totalCost = selectedGift.cost * quantity;
      if (userCoins < totalCost) {
        setDeliveryError(t('s2.roomCore.notEnoughCoinsNeed', { coins: totalCost }));
        return;
      }

      const { data, error } = await giftRequest(
        supabase,
        user.id,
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
        setDeliveryError(roomGiftErrorMessage(data, t));
        return;
      }

      onGiftSent?.({
        gift: selectedGift,
        quantity,
        recipientId,
        recipientIds: [recipientId],
        recipientCount: 1,
        recipientMode: 'specific',
        batchId,
        eventIds: extractGiftEventIds(data),
        totalCoins: Number(selectedGift.cost || 0) * quantity,
        totalQuantity: quantity,
        isBagGift: false,
        result: data,
      });

      setSelectedGift(null);
      setQuantity(1);
      setShowQuantityPicker(false);
      onClose();
    } catch (err) {
      console.error('[GIFT_SEND_ERROR]', err);
      setDeliveryError(roomGiftErrorMessage(err, t));
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      dir={i18n.dir()}
      className="famo-gift-panel flex flex-col bg-black/90 backdrop-blur-md rounded-t-3xl overflow-hidden"
      style={{
        height: deliveryAdapter ? '100%' : undefined,
        maxHeight: deliveryAdapter ? '100%' : '60vh',
      }}
    >
      {/* Header: coins + drag handle + close */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2 shrink-0">
        <button
          type="button"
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
          type="button"
          onClick={onClose}
          aria-label={t('s2.roomCore.close')}
          className="text-white/50 hover:text-white text-lg w-8 h-8 flex items-center justify-center"
        >
          ✕
        </button>
      </div>

      {/* Category Tabs */}
      <div className="flex gap-1 px-3 pb-2 overflow-x-auto scrollbar-none shrink-0">
        {visibleCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => {
              setActiveCategory(cat.id);
              setDeliveryError('');
            }}
            className={`shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition ${
              activeCategory === cat.id
                ? 'bg-amber-500 text-white shadow-[0_0_10px_rgba(245,158,11,0.4)]'
                : 'bg-white/10 text-white/60 hover:bg-white/20'
            } ${cat.id === 'vip' && !isVIP ? 'opacity-60' : ''}`}
          >
            <span>{cat.emoji}</span>
            <span>{cat.labelFallback || t(`s2.roomCore.giftCat_${cat.id}`)}</span>
            {cat.id === 'vip' && !isVIP && <span>🔒</span>}
          </button>
        ))}
      </div>

      {/* Coin Drop Interactive Composer vs Normal Gift UI */}
      {activeCategory === 'coin_drop' && coinDropContext?.contextId ? (
        <CoinDropComposer
          surface={coinDropContext.surface}
          contextId={coinDropContext.contextId}
          userCoins={userCoins}
          onCreated={(res) => {
            onCoinDropCreated?.(res);
            onClose?.();
          }}
        />
      ) : (
        <>
          {/* Recipient Selector */}
      <div className="flex items-center gap-2 px-3 pb-2 shrink-0">
        <span className="text-[10px] text-white/40 shrink-0">{t('s2.roomCore.sendToLabel')}</span>
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
          {(deliveryAdapter
            ? [{ id: 'specific', label: t('s2.roomCore.recipientSpecific') }]
            : [
                { id: 'all', label: `${t('s2.roomCore.recipientAll')} (${selectableParticipants.length})` },
                { id: 'mic', label: `${t('s2.roomCore.recipientAllOnMic')} (${selectableSeated.length})` },
              ]
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                userChoseModeRef.current = true;
                setRecipientMode(mode.id);
                if (mode.id !== 'specific') {
                  setSpecificRecipient(null);
                }
                setDeliveryError('');
              }}
              className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold transition ${
                recipientMode === mode.id
                  ? 'bg-blue-500 text-white shadow-sm'
                  : 'bg-white/10 text-white/60 hover:bg-white/20'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {!deliveryAdapter && recipientMode === 'all' && (
        <div className="px-3 pb-1 shrink-0">
          <p className="text-[10px] text-blue-300/90 py-0.5">
            {t('s2.roomCore.giftVisibleToAll')}
          </p>
        </div>
      )}

      {!deliveryAdapter && recipientMode === 'mic' && (
        <div className="px-3 pb-1 shrink-0">
          <p className="text-[10px] text-blue-300/90 py-0.5">
            {t('s2.roomCore.giftSentToAllOnMic', { count: selectableSeated.length })}
          </p>
        </div>
      )}

      {/* Present room participants — ALWAYS visible in Voice Room Gift Panel */}
      {(!deliveryAdapter || recipientMode === 'specific') && (
        <div
          data-testid="gift-panel-users-strip"
          className={
            deliveryAdapter?.pk
              ? 'pk-gift-selector px-3 pb-2'
              : 'flex gap-2 px-3 pb-2 overflow-x-auto scrollbar-none shrink-0'
          }
        >
          {selectableParticipants.length === 0 ? (
            <p className="text-[10px] text-white/40 py-2">{t('s2.roomCore.noUsersFound')}</p>
          ) : (
            selectableParticipants.map((su) => {
              const uid = su.user_id || su.id;
              const isSelected =
                recipientMode === 'specific' && String(specificRecipient) === String(uid);
              const isOnMic = seatedIdSet.has(String(uid));
              return (
                <button
                  key={uid}
                  type="button"
                  disabled={!!deliveryAdapter && sending}
                  aria-pressed={isSelected}
                  onClick={() => {
                    userChoseModeRef.current = true;
                    setRecipientMode('specific');
                    setSpecificRecipient(uid);
                    setDeliveryError('');
                  }}
                  className={`shrink-0 relative flex flex-col items-center gap-1 p-1.5 rounded-xl transition ${
                    isSelected
                      ? 'bg-blue-500/35 border border-blue-400/80 shadow-sm'
                      : 'bg-white/5 border border-transparent hover:bg-white/10'
                  }`}
                >
                  <div className="relative">
                    <img
                      src={su.avatar_url || FALLBACK_AVATAR}
                      alt={su.name || ''}
                      onError={(e) => {
                        e.currentTarget.src = FALLBACK_AVATAR;
                      }}
                      className={`w-8 h-8 rounded-full object-cover ${
                        isSelected ? 'ring-2 ring-blue-400' : ''
                      }`}
                    />
                    {!deliveryAdapter && isOnMic ? (
                      <span
                        className="absolute -bottom-1 -end-1 w-4 h-4 rounded-full bg-amber-400 text-[9px] flex items-center justify-center shadow"
                        aria-hidden="true"
                      >
                        🎙️
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[9px] text-white/80 truncate w-12 text-center">
                    {deliveryAdapter?.pk && su.side ? `${su.side} · ` : ''}
                    {su.name}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Gift Grid */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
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
        ) : activeCategory === 'exclusive' && (gifts.exclusive || []).length === 0 ? (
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
                ].map((tf) => (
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
            <div className="grid grid-cols-4 gap-2 pt-2">
              {sortSeasonalFirst(
                (gifts[activeCategory] || []).filter((gift) => {
                  if (activeCategory !== 'general' || tierFilter === 'all') return true;
                  const c = Number(gift.cost || 0);
                  if (tierFilter === 'small') return c < 100;
                  if (tierFilter === 'medium') return c >= 100 && c < 1000;
                  return c >= 1000;
                }),
                { featuredGiftId }
              )
                .map((gift) => {
                  const giftName = getGiftDisplayName(gift);
                  const isFeatured = isFeaturedCompetitionGift(gift, featuredGiftId);
                  const isSeasonal = isSeasonalItemActiveNow(gift);
                  const seasonLabel = isSeasonal ? getSeasonalBadgeLabel(gift, isAr) : null;
                  const validityExpiresAt =
                    gift.is_bag_gift || gift.bag_only
                      ? gift.expires_at
                      : gift.is_exclusive
                        ? gift.exclusive_valid_until
                        : null;
                  const validityLabel = validityExpiresAt
                    ? formatValidityBadgeText(validityExpiresAt)
                    : null;
                  const isSelected = selectedGift?.id === gift.id;
                  return (
                    <button
                      key={gift.id}
                      type="button"
                      data-championship-gift={isFeatured ? 'true' : undefined}
                      data-seasonal-gift={isSeasonal ? 'true' : undefined}
                      onClick={() => {
                        setSelectedGift(isSelected ? null : gift);
                        setDeliveryError('');
                      }}
                      className={`relative flex flex-col items-center gap-1 p-2 rounded-2xl transition active:scale-95 ${
                        isFeatured
                          ? isSelected
                            ? 'bg-gradient-to-b from-amber-500/45 via-amber-400/25 to-amber-900/45 border-2 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.65)] ring-2 ring-amber-200/80'
                            : 'bg-gradient-to-b from-amber-500/30 via-amber-400/15 to-amber-950/35 border-2 border-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.45)] ring-1 ring-amber-300/60 hover:from-amber-500/40'
                          : isSelected
                            ? 'bg-amber-500/30 border border-amber-500/60'
                            : isSeasonal
                              ? 'bg-gradient-to-b from-emerald-500/20 via-teal-500/10 to-slate-900/35 border border-emerald-400/50 hover:border-emerald-300'
                              : gift.is_exclusive
                                ? 'bg-amber-900/20 hover:bg-amber-900/30 border border-amber-500/30'
                                : 'bg-white/5 hover:bg-white/10 border border-transparent'
                      }`}
                    >
                      {isFeatured && (
                        <span className="absolute -top-2 inset-x-1 flex items-center justify-center pointer-events-none z-10">
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-amber-950 text-[8.5px] font-black shadow-md whitespace-nowrap">
                            🏆 {t('s3.competitions.giftPanel.championshipBadge')}
                          </span>
                        </span>
                      )}
                      {isSeasonal && !isFeatured && (
                        <span className="inline-flex items-center gap-0.5 max-w-full px-1.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 text-emerald-950 text-[8.5px] font-black shadow-sm">
                          <Sparkles className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {seasonLabel || t('phase19.seasonal.badge_default')}
                          </span>
                        </span>
                      )}
                      <div className="w-14 h-14 flex items-center justify-center">
                        <GiftAsset
                          url={gift.icon_url || gift.animation_asset_url}
                          fallbackUrl={gift.icon_url}
                          alt={giftName}
                          className="w-full h-full object-contain"
                          alphaLayout={resolveVideoAlphaLayout(gift)}
                        />
                      </div>

                      <p className="text-[10px] text-white/70 font-medium truncate w-full text-center leading-tight">
                        {giftName}
                      </p>

                      {isSeasonal && isFeatured && (
                        <span className="inline-flex items-center gap-0.5 max-w-full px-1.5 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-300/40 text-emerald-200 text-[8.5px] font-bold">
                          <Sparkles className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {seasonLabel || t('phase19.seasonal.badge_default')}
                          </span>
                        </span>
                      )}

                      <div className="flex flex-col items-center gap-0.5">
                        {gift.is_bag_gift ? (
                          <>
                            {Number(gift.display_value || 0) > 0 && (
                              <span
                                className="text-[10px] text-cyan-300 font-bold tabular-nums"
                                dir="ltr"
                              >
                                +💎 {Number(gift.display_value).toLocaleString(locale)}
                              </span>
                            )}
                            <span className="text-[10px] text-purple-300 font-bold">
                              🎒 ×{gift.quantity}
                            </span>
                          </>
                        ) : (
                          <div className="flex items-center gap-0.5">
                            <span className="text-[10px] text-yellow-400">🪙</span>
                            <span className="text-[10px] text-yellow-300 font-bold">
                              {gift.cost}
                            </span>
                          </div>
                        )}
                      </div>

                      {validityLabel && (
                        <div className="inline-flex items-center gap-0.5 text-[8.5px] bg-sky-500/25 border border-sky-400/35 text-sky-200 rounded-full px-1.5 py-0.5 font-semibold max-w-full">
                          <Clock className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{validityLabel}</span>
                        </div>
                      )}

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
        style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }}
      >
        {deliveryError && (
          <div
            role="alert"
            className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-rose-950/90 border border-rose-500/40 px-3 py-1.5 text-rose-100 text-xs"
          >
            <span>{deliveryError}</span>
            <button
              type="button"
              onClick={() => setDeliveryError('')}
              aria-label={t('s2.roomCore.close')}
              className="text-rose-300 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {deliveryAdapter && lastDelivery && (
          <button
            type="button"
            disabled={sending || !deliveryAdapter.eligible(lastDelivery.recipientId)}
            onClick={() => deliverAdapted(lastDelivery)}
            className="text-amber-300 text-sm mb-1"
          >
            {t('s2.roomCore.repeatDelivery', {
              gift: getGiftDisplayName(lastDelivery.gift),
              quantity: lastDelivery.quantity,
              recipient:
                eligibleParticipants.find(
                  (p) => (p.user_id || p.id) === lastDelivery.recipientId
                )?.name || t('s2.roomCore.defaultRecipient'),
            })}
          </button>
        )}

        {selectedGift && (
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <GiftAsset
                url={selectedGift.icon_url || selectedGift.animation_asset_url}
                fallbackUrl={selectedGift.icon_url}
                alt={getGiftDisplayName(selectedGift)}
                className="w-10 h-10 object-contain shrink-0"
                alphaLayout={resolveVideoAlphaLayout(selectedGift)}
              />
              <div className="min-w-0 flex-1">
                <p className="text-white text-xs font-bold truncate">
                  {getGiftDisplayName(selectedGift)}
                </p>
                {deliveryAdapter?.pk && (
                  <p className="text-white text-xs truncate">
                    {t('s2.roomCore.toRecipient', {
                      name:
                        eligibleParticipants.find((p) => p.user_id === specificRecipient)
                          ?.name || t('s2.roomCore.chooseCreator'),
                    })}
                  </p>
                )}
                {!selectedGift.is_bag_gift ? (
                  <p className="text-yellow-400 text-xs">
                    🪙 {estimatedTotalCost.toLocaleString(locale)}
                  </p>
                ) : (
                  <p className="text-purple-300 text-xs flex items-center gap-2">
                    <span>🎒 ×{Math.min(quantity, selectedGift.quantity)}</span>
                    {Number(selectedGift.display_value || 0) > 0 && (
                      <span className="text-cyan-300 font-bold tabular-nums" dir="ltr">
                        +💎 {(
                          Number(selectedGift.display_value) *
                          Math.min(quantity, selectedGift.quantity)
                        ).toLocaleString(locale)}
                      </span>
                    )}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  −
                </button>

                <button
                  type="button"
                  onClick={() => setShowQuantityPicker((prev) => !prev)}
                  className="min-w-[40px] text-center text-white font-bold text-sm bg-white/10 rounded-lg px-2 py-1 hover:bg-white/20"
                >
                  {quantity}
                  <span className="text-[9px] text-white/40 ms-0.5">▲</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setQuantity((q) =>
                      Math.min(selectedGift.is_bag_gift ? selectedGift.quantity : 9999, q + 1)
                    )
                  }
                  className="w-7 h-7 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20"
                >
                  +
                </button>

                {showQuantityPicker && (
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-slate-900 border border-white/10 rounded-2xl shadow-2xl p-3 z-50 w-[220px]">
                    <div className="grid grid-cols-5 gap-1.5 mb-2">
                      {QUANTITY_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setQuantity(
                              selectedGift.is_bag_gift
                                ? Math.min(preset, selectedGift.quantity)
                                : preset
                            );
                            setShowQuantityPicker(false);
                          }}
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
                        onChange={(e) => setCustomQty(e.target.value)}
                        placeholder={t('s2.roomCore.customQuantityPlaceholder')}
                        min={1}
                        max={selectedGift.is_bag_gift ? selectedGift.quantity : 9999}
                        className="flex-1 bg-white/10 text-white text-xs rounded-lg px-2 py-1.5 outline-none placeholder:text-white/30"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = parseInt(customQty, 10);
                          const max = selectedGift.is_bag_gift ? selectedGift.quantity : 9999;
                          if (val > 0 && val <= max) {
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

              <div className="flex flex-col items-end gap-1 shrink-0">
                {(() => {
                  const isAr = String(i18n?.resolvedLanguage || i18n?.language || '').toLowerCase().startsWith('ar');
                  const blockedNote =
                    selectedGift.is_bag_gift && quantity > Number(selectedGift.quantity || 0)
                      ? t('s2.roomCore.bagInsufficientQty', {
                          available: Number(selectedGift.quantity || 0),
                          needed: quantity,
                        })
                      : !selectedGift.is_bag_gift && userCoins < estimatedTotalCost
                        ? (isAr ? 'الرصيد غير كافٍ لهذه الهدية' : 'Insufficient coins')
                        : !selectedGift.is_bag_gift && selectedGift.is_vip_only && !isVIP
                          ? t('s2.roomCore.giftVipOnly')
                          : '';
                  return blockedNote ? (
                    <span className="text-[10px] text-amber-300 font-semibold text-end max-w-[155px] leading-tight">
                      {blockedNote}
                    </span>
                  ) : null;
                })()}
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={
                    sending ||
                    sendingBagGift ||
                    (selectedGift.is_bag_gift && quantity > Number(selectedGift.quantity || 0)) ||
                    (!selectedGift.is_bag_gift && userCoins < estimatedTotalCost) ||
                    (!selectedGift.is_bag_gift && selectedGift.is_vip_only && !isVIP) ||
                    (!!deliveryAdapter &&
                      !deliveryAdapter.eligible(specificRecipient || targetUserId || roomOwnerId))
                  }
                  className="shrink-0 px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-white font-black text-sm shadow-lg disabled:opacity-40 transition active:scale-95 hover:shadow-[0_0_15px_rgba(245,158,11,0.5)]"
                >
                  {sending || sendingBagGift ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    t('s2.roomCore.sendGiftBtn')
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {!selectedGift && (
          <p className="text-white/30 text-xs text-center py-2">
            {t('s2.roomCore.selectGiftToSend')}
          </p>
        )}
      </div>
        </>
      )}
    </div>
  );
}
