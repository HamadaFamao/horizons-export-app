import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ChevronLeft,
  ChevronRight,
  Coins,
  Crown,
  Flame,
  Heart,
  HeartHandshake,
  Infinity as InfinityIcon,
  Info,
  Loader2,
  Lock,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import CountrySelect from '@/components/CountrySelect';
import CountryDisplay from '@/components/CountryDisplay';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useCoins } from '@/contexts/CoinsContext';
import {
  useVisualViewportKeyboard,
  useKeepFocusedInputVisible,
} from '@/hooks/useVisualViewportKeyboard';
import {
  discoverCrushCards,
  resetCrushPassedCards,
  rewindCrushPass,
  swipeCrushCard,
  unlockCrushFeature,
} from '@/lib/crushApi';
import {
  GOAL_OPTIONS,
  INTEREST_PRESETS,
  MARITAL_OPTIONS,
  SAFE_FALLBACK_PHOTO,
} from './crushConstants';

const EMPTY_FILTERS = {
  min_age: '',
  max_age: '',
  country_code: '',
  city: '',
  marital_status: '',
  looking_for: '',
  interest: '',
};

function countActiveFilters(f) {
  return Object.values(f).filter((v) => String(v || '').trim() !== '').length;
}

function geoBadgeKey(tier) {
  if (tier === 0) return 'crush.discover.geo_same_city';
  if (tier === 1) return 'crush.discover.geo_same_country';
  if (tier === 2) return 'crush.discover.geo_nearby_region';
  return 'crush.discover.geo_global';
}

export default function CrushDiscoverDeck({
  myCard,
  entitlements,
  onEntitlementsUpdate,
  onMatchCreated,
  onOpenMatch,
  onOpenMyCardTab,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const { fetchWalletData } = useCoins();

  const callbacksRef = useRef({ onEntitlementsUpdate, onMatchCreated, t });
  callbacksRef.current = { onEntitlementsUpdate, onMatchCreated, t };

  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [smartMode, setSmartMode] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [appliedFilters, setAppliedFilters] = useState(EMPTY_FILTERS);
  const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);

  const [photoIdx, setPhotoIdx] = useState(0);
  const [swipingDir, setSwipingDir] = useState(null);
  const [busyAction, setBusyAction] = useState(false);
  const [resettingPasses, setResettingPasses] = useState(false);

  const [cardDetailOpen, setCardDetailOpen] = useState(false);
  const [matchPopup, setMatchPopup] = useState(null);
  const [unlockPrompt, setUnlockPrompt] = useState(null);
  const [unlockingFeature, setUnlockingFeature] = useState(false);

  const dragStartRef = useRef(null);
  const filterFormScrollRef = useRef(null);
  const {
    isMobileViewport,
    viewportHeight,
    offsetTop,
    isKeyboardOpen,
    isTextInputFocused,
  } = useVisualViewportKeyboard();
  useKeepFocusedInputVisible(filterFormScrollRef, { enabled: filtersOpen });
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0, active: false });

  const isUnlimited = Boolean(entitlements?.is_unlimited);
  const vipTier = Number(entitlements?.vip_tier || 0);
  const likesRemaining = Number(entitlements?.likes_remaining ?? 0);
  const likesLimit = Number(entitlements?.daily_likes_limit ?? 25);
  const walletCoins = Number(entitlements?.wallet_coins ?? 0);
  const prices = entitlements?.prices || {
    daily_likes_pack_coins: 50,
    daily_likes_pack_amount: 35,
    super_like_coins: 25,
    boost_coins: 80,
    rewind_coins: 15,
  };

  const isBoostedNow =
    myCard?.boosted_until && new Date(myCard.boosted_until).getTime() > Date.now();

  const loadDeck = useCallback(async (filterObj) => {
    setLoading(true);
    try {
      const cleanPayload = {};
      if (filterObj.min_age) cleanPayload.min_age = Number(filterObj.min_age);
      if (filterObj.max_age) cleanPayload.max_age = Number(filterObj.max_age);
      if (filterObj.country_code) cleanPayload.country_code = filterObj.country_code;
      if (filterObj.city?.trim()) cleanPayload.city = filterObj.city.trim();
      if (filterObj.marital_status) cleanPayload.marital_status = filterObj.marital_status;
      if (filterObj.looking_for) cleanPayload.looking_for = filterObj.looking_for;
      if (filterObj.interest?.trim()) cleanPayload.interest = filterObj.interest.trim();

      const res = await discoverCrushCards(cleanPayload);
      setCards(Array.isArray(res?.cards) ? res.cards : []);
      setSmartMode(res?.smart_mode !== false);
      setPhotoIdx(0);
      setCardDetailOpen(false);
      if (res?.entitlements) {
        callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
      }
    } catch (err) {
      toast({
        title: callbacksRef.current.t('common.error'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeck(appliedFilters);
  }, [appliedFilters, loadDeck]);

  const currentCard = cards[0] || null;
  const photos = Array.isArray(currentCard?.photos) ? currentCard.photos : [];
  const activePhoto = photos[photoIdx] || photos[0] || null;
  const activeFilterCount = countActiveFilters(appliedFilters);

  const handleApplyFilters = (e) => {
    e?.preventDefault();
    const min = draftFilters.min_age ? Math.max(18, Math.min(80, Number(draftFilters.min_age))) : '';
    const max = draftFilters.max_age ? Math.max(18, Math.min(80, Number(draftFilters.max_age))) : '';
    const normalized = {
      ...draftFilters,
      min_age: min && max && min > max ? String(max) : min ? String(min) : '',
      max_age: min && max && min > max ? String(min) : max ? String(max) : '',
    };
    setDraftFilters(normalized);
    setAppliedFilters(normalized);
    setFiltersOpen(false);
  };

  const handleResetFilters = () => {
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setFiltersOpen(false);
  };

  const openUnlockModal = (feature, requiredCoins) => {
    const map = {
      daily_likes: {
        title: t('crush.unlock.likes_title'),
        desc: t('crush.unlock.likes_desc', {
          amount: prices.daily_likes_pack_amount || 35,
          coins: requiredCoins,
        }),
      },
      boost: {
        title: t('crush.unlock.boost_title'),
        desc: t('crush.unlock.boost_desc', { coins: requiredCoins }),
      },
    };
    const info = map[feature] || {
      title: t('crush.unlock.generic_title'),
      desc: t('crush.unlock.generic_desc', { coins: requiredCoins }),
    };
    setUnlockPrompt({ feature, requiredCoins, ...info });
  };

  const handleConfirmUnlock = async () => {
    if (!unlockPrompt || unlockingFeature) return;
    setUnlockingFeature(true);
    try {
      const res = await unlockCrushFeature(unlockPrompt.feature, null);
      if (res?.success === false) {
        if (res.error === 'insufficient_coins') {
          toast({
            title: t('crush.errors.insufficient_coins'),
            description: t('crush.errors.need_coins_hint', {
              coins: res.required_coins || unlockPrompt.requiredCoins,
            }),
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'unlock_failed');
      }
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
      fetchWalletData?.();
      toast({ title: t('crush.toasts.feature_unlocked') });
      setUnlockPrompt(null);
      if (unlockPrompt.feature === 'boost') {
        loadDeck(appliedFilters);
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setUnlockingFeature(false);
    }
  };

  const handleSwipe = async (direction) => {
    if (!currentCard || busyAction) return;
    setBusyAction(true);
    setSwipingDir(direction);
    setCardDetailOpen(false);

    try {
      const res = await swipeCrushCard(currentCard.player_id, direction);
      if (res?.success === false) {
        setSwipingDir(null);
        if (
          res.error === 'daily_likes_limit_reached' ||
          res.error === 'daily_likes_exhausted'
        ) {
          openUnlockModal('daily_likes', prices.daily_likes_pack_coins || 50);
          return;
        }
        if (res.error === 'insufficient_coins') {
          toast({
            title: t('crush.errors.insufficient_coins'),
            description: t('crush.errors.need_coins_hint', {
              coins: res.required_coins || prices.super_like_coins || 25,
            }),
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'swipe_failed');
      }

      if (res?.entitlements) {
        onEntitlementsUpdate?.(res.entitlements);
      }
      if (direction === 'super_like') {
        fetchWalletData?.();
      }

      setTimeout(() => {
        setCards((prev) => prev.slice(1));
        setPhotoIdx(0);
        setSwipingDir(null);
        setDragOffset({ x: 0, y: 0, active: false });

        if (res?.matched) {
          setMatchPopup({
            matchId: res.match_id,
            peer: res.peer,
          });
          callbacksRef.current.onMatchCreated?.();
        }
      }, 210);
    } catch (err) {
      setSwipingDir(null);
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleRewind = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      const res = await rewindCrushPass();
      if (res?.success === false) {
        if (res.error === 'nothing_to_rewind') {
          toast({ title: t('crush.toasts.nothing_to_rewind') });
          return;
        }
        if (res.error === 'insufficient_coins') {
          toast({
            title: t('crush.errors.insufficient_coins'),
            description: t('crush.errors.need_coins_hint', {
              coins: res.required_coins || prices.rewind_coins || 15,
            }),
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'rewind_failed');
      }
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
      fetchWalletData?.();
      toast({ title: t('crush.toasts.rewound') });
      await loadDeck(appliedFilters);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetPassed = async () => {
    setResettingPasses(true);
    try {
      const res = await resetCrushPassedCards();
      if (res?.success === false) throw new Error(res.error || 'reset_failed');
      toast({
        title: t('crush.toasts.passed_reset', { count: res?.cleared || 0 }),
      });
      await loadDeck(appliedFilters);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setResettingPasses(false);
    }
  };

  const handleBoostClick = async () => {
    if (isUnlimited) {
      setUnlockingFeature(true);
      try {
        const res = await unlockCrushFeature('boost', null);
        if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
        toast({ title: t('crush.toasts.boost_activated') });
      } catch (err) {
        toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
      } finally {
        setUnlockingFeature(false);
      }
      return;
    }
    openUnlockModal('boost', prices.boost_coins || 80);
  };

  const onPointerDownCard = (e) => {
    if (busyAction || e.target.closest('button')) return;
    dragStartRef.current = { x: e.clientX, y: e.clientY, maxMove: 0 };
    setDragOffset({ x: 0, y: 0, active: true });
  };

  const onPointerMoveCard = (e) => {
    if (!dragStartRef.current || busyAction) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    dragStartRef.current.maxMove = Math.max(
      dragStartRef.current.maxMove,
      Math.hypot(dx, dy)
    );
    setDragOffset({ x: dx, y: dy * 0.2, active: true });
  };

  const onPointerUpCard = () => {
    if (!dragStartRef.current) return;
    const dx = dragOffset.x;
    const maxMove = dragStartRef.current.maxMove;
    dragStartRef.current = null;
    if (Math.abs(dx) > 95) {
      handleSwipe(dx > 0 ? 'like' : 'pass');
    } else {
      setDragOffset({ x: 0, y: 0, active: false });
      if (maxMove < 8 && currentCard) {
        setCardDetailOpen(true);
      }
    }
  };

  const cardSwipeTransform = (() => {
    if (swipingDir === 'like' || swipingDir === 'super_like') {
      return 'translateX(120px) rotate(12deg) opacity-0';
    }
    if (swipingDir === 'pass') {
      return '-translate-x-28 -rotate-12 opacity-0';
    }
    return '';
  })();

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-1.5">
      {/* Compact Status, Filter & Quota Strip */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-rose-100 bg-white/95 px-2.5 py-1.5 shadow-xs">
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={activeFilterCount > 0 ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFiltersOpen(true)}
            className={`h-7 rounded-full px-2.5 text-xs gap-1 ${
              activeFilterCount > 0
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'border-rose-200 text-rose-700 hover:bg-rose-50'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span>{t('crush.discover.filters_btn')}</span>
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-white/25 px-1.5 text-[10px] font-bold">
                {activeFilterCount}
              </span>
            )}
          </Button>

          {smartMode ? (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 border border-emerald-200">
              <Sparkles className="h-3 w-3" />
              {t('crush.discover.smart_auto_badge')}
            </span>
          ) : (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 border border-amber-200 hover:bg-amber-100"
            >
              <X className="h-3 w-3" />
              <span className="hidden sm:inline">{t('crush.discover.reset_smart_btn')}</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {/* Likes Quota Pill */}
          <div className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 border border-rose-100">
            <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
            {isUnlimited ? (
              <span className="inline-flex items-center gap-1">
                <InfinityIcon className="h-3 w-3" />
              </span>
            ) : (
              <>
                <span>
                  {likesRemaining}/{likesLimit}
                </span>
                {likesRemaining <= 3 && (
                  <button
                    type="button"
                    onClick={() =>
                      openUnlockModal('daily_likes', prices.daily_likes_pack_coins || 50)
                    }
                    className="ms-0.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] text-white hover:bg-rose-700"
                  >
                    +{prices.daily_likes_pack_amount || 35}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Boost Pill */}
          <button
            type="button"
            onClick={handleBoostClick}
            disabled={unlockingFeature}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold border transition ${
              isBoostedNow
                ? 'bg-amber-100 border-amber-300 text-amber-900'
                : 'bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100'
            }`}
          >
            <Zap className="h-3 w-3 fill-amber-500 text-amber-500" />
            <span className="hidden sm:inline">
              {isBoostedNow
                ? t('crush.discover.boost_active')
                : isUnlimited
                  ? t('crush.discover.boost_free')
                  : `${t('crush.discover.boost_btn')} (${prices.boost_coins || 80})`}
            </span>
          </button>

          {/* Coins Balance */}
          <button
            type="button"
            onClick={() => navigate('/plans')}
            className="inline-flex items-center gap-1 rounded-full bg-gray-900 px-2 py-1 text-[11px] font-semibold text-amber-300 hover:bg-gray-800"
            title={t('crush.vip.wallet_hint')}
          >
            <Coins className="h-3 w-3" />
            <span>{walletCoins}</span>
          </button>
        </div>
      </div>

      {/* Paused card compact banner */}
      {myCard?.is_paused && (
        <div className="shrink-0 flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-amber-900">
          <span className="text-xs font-medium truncate">{t('crush.discover.paused_banner')}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onOpenMyCardTab}
            className="h-7 rounded-full border-amber-400 bg-white px-2.5 text-xs text-amber-900 hover:bg-amber-100 shrink-0"
          >
            {t('crush.discover.resume_card_btn')}
          </Button>
        </div>
      )}

      {/* Main Viewport-Fitted Card Stage (Zero Vertical Page Scroll) */}
      <div className="flex-1 min-h-0 flex items-center justify-center pb-0.5">
        {loading ? (
          <div className="flex h-full max-h-[560px] w-full max-w-md flex-col items-center justify-center rounded-[26px] border border-rose-100 bg-white/95 shadow-md">
            <Loader2 className="h-9 w-9 animate-spin text-rose-500" />
            <p className="mt-3 text-sm font-medium text-gray-500">{t('crush.discover.loading')}</p>
          </div>
        ) : !currentCard ? (
          <div className="flex h-full max-h-[520px] w-full max-w-md flex-col items-center justify-center rounded-[26px] border border-rose-100 bg-white p-6 text-center shadow-md space-y-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-500">
              <Flame className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-gray-900">
                {activeFilterCount > 0
                  ? t('crush.discover.empty_filtered_title')
                  : t('crush.discover.empty_all_title')}
              </h3>
              <p className="text-xs text-gray-500">
                {activeFilterCount > 0
                  ? t('crush.discover.empty_filtered_desc')
                  : t('crush.discover.empty_all_desc')}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {activeFilterCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="rounded-full border-rose-200 text-rose-700"
                >
                  {t('crush.discover.reset_smart_btn')}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={handleResetPassed}
                disabled={resettingPasses}
                className="rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white gap-1.5"
              >
                {resettingPasses ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RotateCcw className="h-4 w-4" />
                )}
                {t('crush.discover.review_passed_btn')}
              </Button>
            </div>
          </div>
        ) : (
          <div
            onPointerDown={onPointerDownCard}
            onPointerMove={onPointerMoveCard}
            onPointerUp={onPointerUpCard}
            onPointerCancel={onPointerUpCard}
            style={
              dragOffset.active && !swipingDir
                ? {
                    transform: `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) rotate(${dragOffset.x * 0.04}deg)`,
                    transition: 'none',
                  }
                : undefined
            }
            className={`relative flex flex-col w-full max-w-md h-full max-h-[680px] overflow-hidden rounded-[26px] border border-rose-100 bg-white shadow-xl transition-all duration-200 select-none ${cardSwipeTransform}`}
          >
            {/* Swipe directional feedback stamp */}
            {dragOffset.active && Math.abs(dragOffset.x) > 40 && (
              <div
                className={`pointer-events-none absolute top-10 z-20 rounded-xl border-4 px-4 py-1 text-lg font-extrabold tracking-wider uppercase ${
                  dragOffset.x > 0
                    ? 'start-5 -rotate-12 border-emerald-400 bg-emerald-500/20 text-emerald-100'
                    : 'end-5 rotate-12 border-rose-400 bg-rose-500/20 text-rose-100'
                }`}
              >
                {dragOffset.x > 0 ? t('crush.discover.stamp_like') : t('crush.discover.stamp_pass')}
              </div>
            )}

            {/* Dynamic Viewport Photo Stage + Compact Overlaid Identity Summary */}
            <div className="relative flex-1 min-h-0 w-full bg-gray-900 overflow-hidden">
              {activePhoto?.is_locked || currentCard.photos_hidden || !activePhoto?.url ? (
                <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-rose-950 via-slate-900 to-purple-950 p-6 text-center text-white">
                  <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 backdrop-blur">
                    <Lock className="h-6 w-6 text-rose-300" />
                  </div>
                  <p className="text-sm font-semibold">
                    {currentCard.photos_hidden
                      ? t('crush.photo_privacy.hidden_title')
                      : t('crush.photo_privacy.locked_extra_title')}
                  </p>
                  <p className="mt-1 text-xs text-white/70">
                    {t('crush.photo_privacy.locked_discover_hint')}
                  </p>
                </div>
              ) : (
                <img
                  src={activePhoto.url || SAFE_FALLBACK_PHOTO}
                  alt={currentCard.display_name}
                  className="h-full w-full object-cover object-top"
                  onError={(e) => {
                    e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                  }}
                />
              )}

              {/* Gradient overlay for high contrast */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-black/90 via-black/55 to-transparent" />

              {/* Photo progress bars */}
              {photos.length > 1 && (
                <div className="absolute inset-x-3 top-2.5 z-10 flex gap-1">
                  {photos.map((ph, idx) => (
                    <button
                      key={ph.id || idx}
                      type="button"
                      onClick={() => setPhotoIdx(idx)}
                      aria-label={`Photo ${idx + 1}`}
                      className={`h-1 flex-1 rounded-full transition ${
                        idx === photoIdx ? 'bg-white shadow' : 'bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  ))}
                </div>
              )}

              {/* Left / Right Photo Switcher */}
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setPhotoIdx((prev) => (prev - 1 + photos.length) % photos.length)
                    }
                    className="absolute start-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/35 p-1.5 text-white backdrop-blur hover:bg-black/55"
                    aria-label={t('common.previous')}
                  >
                    {isRtl ? (
                      <ChevronRight className="h-4 w-4" />
                    ) : (
                      <ChevronLeft className="h-4 w-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoIdx((prev) => (prev + 1) % photos.length)}
                    className="absolute end-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/35 p-1.5 text-white backdrop-blur hover:bg-black/55"
                    aria-label={t('common.next')}
                  >
                    {isRtl ? (
                      <ChevronLeft className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4" />
                    )}
                  </button>
                </>
              )}

              {/* Top badges: Geo & Boosted */}
              <div className="absolute inset-x-3 top-5 z-10 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur">
                  <MapPin className="h-3 w-3 text-rose-300" />
                  {t(geoBadgeKey(currentCard.geo_tier))}
                </span>
                {currentCard.is_boosted && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/90 px-2.5 py-0.5 text-[11px] font-bold text-gray-950 shadow">
                    <Zap className="h-3 w-3 fill-gray-950" />
                    {t('crush.discover.featured_badge')}
                  </span>
                )}
              </div>

              {/* Compact Identity + Details Trigger overlaid over bottom gradient */}
              <div className="absolute inset-x-3.5 bottom-3 z-10 text-white space-y-1.5">
                <div className="flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                        {currentCard.display_name}
                      </h2>
                      <span className="text-lg font-semibold text-white/90 shrink-0">
                        {currentCard.age}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/90 mt-0.5">
                      <span className="inline-flex items-center gap-1 [&_span]:text-white/95">
                        <CountryDisplay code={currentCard.country_code} />
                      </span>
                      {currentCard.city && (
                        <span className="rounded-full bg-white/15 px-2 py-0.5 backdrop-blur">
                          {currentCard.city}
                        </span>
                      )}
                      <span className="rounded-full bg-rose-500/80 px-2 py-0.5 font-medium">
                        {t(`crush.goals.${currentCard.looking_for || 'serious'}`)}
                      </span>
                      <span className="rounded-full bg-white/15 px-2 py-0.5">
                        {t(`crush.marital.${currentCard.marital_status || 'single'}`)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setCardDetailOpen(true)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1.5 text-[11px] font-bold text-white backdrop-blur hover:bg-white/30 transition"
                    title={t('crush.discover.view_details_btn')}
                  >
                    <Info className="h-3.5 w-3.5" />
                    <span>{t('crush.discover.view_details_btn')}</span>
                  </button>
                </div>

                {currentCard.bio && (
                  <p className="text-xs text-white/85 line-clamp-1">{currentCard.bio}</p>
                )}

                {Array.isArray(currentCard.interests) && currentCard.interests.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {currentCard.interests.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Pinned Compact Action Controls Footer (Always Visible Without Scroll) */}
            <div className="shrink-0 flex items-center justify-center gap-3.5 border-t border-rose-50 bg-white px-4 py-2.5">
              <button
                type="button"
                onClick={handleRewind}
                disabled={busyAction}
                title={
                  isUnlimited || vipTier >= 2
                    ? t('crush.discover.rewind_free')
                    : t('crush.discover.rewind_coins', { coins: prices.rewind_coins || 15 })
                }
                className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-200 bg-amber-50 text-amber-600 shadow-xs transition hover:scale-105 hover:bg-amber-100 disabled:opacity-50"
              >
                <Undo2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => handleSwipe('pass')}
                disabled={busyAction}
                aria-label={t('crush.discover.pass_btn')}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-md transition hover:scale-105 hover:border-rose-200 hover:text-rose-600 disabled:opacity-50"
              >
                <X className="h-6 w-6" />
              </button>

              <button
                type="button"
                onClick={() => handleSwipe('super_like')}
                disabled={busyAction}
                title={
                  isUnlimited
                    ? t('crush.discover.super_like_free')
                    : t('crush.discover.super_like_coins', {
                        coins: prices.super_like_coins || 25,
                      })
                }
                aria-label={t('crush.discover.super_like_btn')}
                className="relative flex h-10 w-10 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-600 shadow-xs transition hover:scale-105 hover:bg-sky-100 disabled:opacity-50"
              >
                <Star className="h-4 w-4 fill-sky-500" />
                {!isUnlimited && (
                  <span className="absolute -bottom-1.5 rounded-full bg-gray-900 px-1 text-[8px] font-bold text-amber-300">
                    {prices.super_like_coins || 25}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleSwipe('like')}
                disabled={busyAction}
                aria-label={t('crush.discover.like_btn')}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-lg shadow-rose-500/30 transition hover:scale-105 disabled:opacity-50"
              >
                <Heart className="h-6 w-6 fill-white" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Custom Filter Modal Overlay (Never Pushes Card Off Screen) */}
      {filtersOpen && (
        <>
          <div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs"
            onClick={() => setFiltersOpen(false)}
          />
          <div
            style={
              isMobileViewport
                ? {
                    top: `${offsetTop}px`,
                    height: `${viewportHeight}px`,
                    maxHeight: 'calc(100dvh - env(keyboard-inset-height, 0px))',
                  }
                : undefined
            }
            className={`fixed inset-x-0 z-50 md:inset-0 flex ${
              isMobileViewport && (isKeyboardOpen || isTextInputFocused)
                ? 'items-start'
                : 'items-end sm:items-center'
            } justify-center p-2 sm:p-3 pointer-events-none`}
          >
            <form
              ref={filterFormScrollRef}
              onSubmit={handleApplyFilters}
              className={`pointer-events-auto w-full max-w-lg max-h-full sm:max-h-[88dvh] overflow-y-auto rounded-3xl border border-rose-100 bg-white p-4 sm:p-5 shadow-2xl space-y-4 ${
                isMobileViewport && (isKeyboardOpen || isTextInputFocused) ? 'pb-32' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    {t('crush.discover.custom_filter_title')}
                  </h3>
                  <p className="text-xs text-gray-500">
                    {t('crush.discover.custom_filter_subtitle')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Searchable Country First so its dropdown has plenty of room */}
                <div className="space-y-1 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-gray-700">
                      {t('crush.fields.country')}
                    </label>
                    {draftFilters.country_code && (
                      <button
                        type="button"
                        onClick={() => setDraftFilters((p) => ({ ...p, country_code: '' }))}
                        className="text-[11px] text-rose-600 hover:underline"
                      >
                        {t('common.clear')}
                      </button>
                    )}
                  </div>
                  <CountrySelect
                    value={draftFilters.country_code}
                    onChange={(code) => setDraftFilters((p) => ({ ...p, country_code: code || '' }))}
                    placeholder={t('crush.discover.any_country')}
                  />
                </div>

                {/* Age range */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-700">
                    {t('crush.discover.filter_age_range')}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={18}
                      max={80}
                      placeholder="18"
                      value={draftFilters.min_age}
                      onChange={(e) => setDraftFilters((p) => ({ ...p, min_age: e.target.value }))}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                    />
                    <span className="text-gray-400 text-xs">-</span>
                    <input
                      type="number"
                      min={18}
                      max={80}
                      placeholder="65"
                      value={draftFilters.max_age}
                      onChange={(e) => setDraftFilters((p) => ({ ...p, max_age: e.target.value }))}
                      className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                    />
                  </div>
                </div>

                {/* City */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-700">
                    {t('crush.fields.city')}
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={draftFilters.city}
                    onChange={(e) => setDraftFilters((p) => ({ ...p, city: e.target.value }))}
                    placeholder={t('crush.discover.any_city')}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                  />
                </div>

                {/* Marital status */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-700">
                    {t('crush.fields.marital_status')}
                  </label>
                  <select
                    value={draftFilters.marital_status}
                    onChange={(e) =>
                      setDraftFilters((p) => ({ ...p, marital_status: e.target.value }))
                    }
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                  >
                    <option value="">{t('crush.discover.any_option')}</option>
                    {MARITAL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {t(`crush.marital.${opt}`)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Looking for */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-gray-700">
                    {t('crush.fields.looking_for')}
                  </label>
                  <select
                    value={draftFilters.looking_for}
                    onChange={(e) =>
                      setDraftFilters((p) => ({ ...p, looking_for: e.target.value }))
                    }
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                  >
                    <option value="">{t('crush.discover.any_option')}</option>
                    {GOAL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {t(`crush.goals.${opt}`)}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Interest */}
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-gray-700">
                    {t('crush.fields.interests')}
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={draftFilters.interest}
                    onChange={(e) => setDraftFilters((p) => ({ ...p, interest: e.target.value }))}
                    placeholder={t('crush.discover.interest_placeholder')}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {INTEREST_PRESETS.slice(0, 10).map((item) => {
                  const selected = draftFilters.interest.toLowerCase() === item.toLowerCase();
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() =>
                        setDraftFilters((p) => ({ ...p, interest: selected ? '' : item }))
                      }
                      className={`rounded-full px-2.5 py-1 text-xs border transition ${
                        selected
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-rose-50/70 text-gray-700 border-rose-100 hover:bg-rose-100'
                      }`}
                    >
                      {item}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  className="rounded-full text-gray-600"
                >
                  {t('crush.discover.reset_smart_btn')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white px-5"
                >
                  {t('crush.discover.apply_filters_btn')}
                </Button>
              </div>
            </form>
          </div>
        </>
      )}

      {/* Full Card Profile Details Modal (Tapping a card or info pill opens complete details cleanly) */}
      {cardDetailOpen && currentCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs">
          <div className="w-full max-w-md max-h-[88dvh] flex flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-rose-100 px-4 py-3 shrink-0">
              <h3 className="text-base font-extrabold text-gray-900">
                {currentCard.display_name}, {currentCard.age}
              </h3>
              <button
                type="button"
                onClick={() => setCardDetailOpen(false)}
                className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {photos.map((ph, idx) => (
                  <div
                    key={ph.id || idx}
                    className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-slate-900"
                  >
                    {ph.is_locked || currentCard.photos_hidden || !ph.url ? (
                      <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center text-white">
                        <Lock className="h-4 w-4 text-rose-300 mb-1" />
                        <span className="text-[10px] text-white/75">
                          {t('crush.photo_privacy.locked_short')}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={ph.url}
                        alt={currentCard.display_name}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700">
                <CountryDisplay code={currentCard.country_code} />
                {currentCard.city && (
                  <span className="rounded-full bg-gray-100 px-2.5 py-0.5">{currentCard.city}</span>
                )}
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-medium text-rose-700">
                  {t(`crush.goals.${currentCard.looking_for || 'serious'}`)}
                </span>
                <span className="rounded-full bg-gray-100 px-2.5 py-0.5">
                  {t(`crush.marital.${currentCard.marital_status || 'single'}`)}
                </span>
              </div>

              {currentCard.bio && (
                <p className="text-sm leading-relaxed text-gray-800">{currentCard.bio}</p>
              )}

              {Array.isArray(currentCard.interests) && currentCard.interests.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {currentCard.interests.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 border border-rose-100"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {currentCard.icebreaker_question && currentCard.icebreaker_answer && (
                <div className="rounded-2xl bg-gradient-to-br from-rose-50 to-amber-50/70 p-3 border border-rose-100">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-rose-600">
                    {currentCard.icebreaker_question}
                  </p>
                  <p className="mt-1 text-sm font-medium text-gray-800">
                    “{currentCard.icebreaker_answer}”
                  </p>
                </div>
              )}
            </div>

            <div className="shrink-0 flex items-center justify-center gap-4 border-t border-rose-100 bg-rose-50/30 p-3">
              <button
                type="button"
                onClick={() => handleSwipe('pass')}
                disabled={busyAction}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-sm hover:text-rose-600"
                aria-label={t('crush.discover.pass_btn')}
              >
                <X className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={() => handleSwipe('super_like')}
                disabled={busyAction}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-600 shadow-sm"
                aria-label={t('crush.discover.super_like_btn')}
              >
                <Star className="h-5 w-5 fill-sky-500" />
              </button>
              <button
                type="button"
                onClick={() => handleSwipe('like')}
                disabled={busyAction}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-md"
                aria-label={t('crush.discover.like_btn')}
              >
                <Heart className="h-6 w-6 fill-white" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Match Celebration Modal */}
      {matchPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl space-y-4 animate-in zoom-in-95 duration-200">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-lg">
              <HeartHandshake className="h-8 w-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-2xl font-extrabold text-gray-900">
                {t('crush.match_modal.title')}
              </h3>
              <p className="text-sm text-gray-600">
                {t('crush.match_modal.subtitle', {
                  name: matchPopup.peer?.display_name || '',
                })}
              </p>
            </div>
            {matchPopup.peer?.photos?.[0]?.url && (
              <div className="mx-auto h-28 w-28 overflow-hidden rounded-full border-4 border-rose-200 shadow-md">
                <img
                  src={matchPopup.peer.photos[0].url}
                  alt={matchPopup.peer.display_name}
                  className="h-full w-full object-cover"
                />
              </div>
            )}
            <div className="flex flex-col gap-2 pt-2">
              <Button
                type="button"
                onClick={() => {
                  const id = matchPopup.matchId;
                  setMatchPopup(null);
                  onOpenMatch?.(id);
                }}
                className="w-full rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white py-5 font-bold"
              >
                {t('crush.match_modal.message_now')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMatchPopup(null)}
                className="w-full rounded-full text-gray-600"
              >
                {t('crush.match_modal.keep_playing')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Coin / VIP Unlock Modal */}
      {unlockPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                  <Coins className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">{unlockPrompt.title}</h3>
                  <p className="text-xs text-gray-500">
                    {t('crush.unlock.your_balance', { coins: walletCoins })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUnlockPrompt(null)}
                className="rounded-full p-1 text-gray-400 hover:bg-gray-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm text-gray-600">{unlockPrompt.desc}</p>

            <div className="rounded-2xl bg-purple-50 p-3 text-xs text-purple-900 flex items-center gap-2 border border-purple-100">
              <Crown className="h-4 w-4 shrink-0 text-purple-600" />
              <span>{t('crush.vip.upgrade_banner')}</span>
            </div>

            <div className="flex flex-col gap-2">
              {walletCoins >= unlockPrompt.requiredCoins ? (
                <Button
                  type="button"
                  disabled={unlockingFeature}
                  onClick={handleConfirmUnlock}
                  className="w-full rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-white font-bold"
                >
                  {unlockingFeature ? <Loader2 className="h-4 w-4 animate-spin me-2" /> : null}
                  {t('crush.unlock.confirm_coins_btn', { coins: unlockPrompt.requiredCoins })}
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => {
                    setUnlockPrompt(null);
                    navigate('/plans');
                  }}
                  className="w-full rounded-full bg-gradient-to-r from-purple-600 to-rose-600 text-white font-bold"
                >
                  {t('crush.unlock.topup_or_vip_btn')}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => setUnlockPrompt(null)}
                className="rounded-full"
              >
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
