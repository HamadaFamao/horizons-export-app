import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Heart,
  Info,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
  Zap,
} from 'lucide-react';
import CountryDisplay from '@/components/CountryDisplay';
import CountrySelect from '@/components/CountrySelect';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useCoins } from '@/contexts/CoinsContext';
import {
  listCrushMatchesAndLikes,
  openCrushChatThread,
  searchCrushCards,
  swipeCrushCard,
  toggleCrushFavorite,
  unlockCrushFeature,
} from '@/lib/crushApi';
import { formatCrushPresence } from '@/lib/crushPresence';
import {
  GOAL_OPTIONS,
  MARITAL_OPTIONS,
  SAFE_FALLBACK_PHOTO,
} from './crushConstants';

const EMPTY_FILTERS = {
  query: '',
  min_age: '',
  max_age: '',
  country_code: '',
  city: '',
  marital_status: '',
  looking_for: '',
};

const PAGE_LIMIT = 24;

function buildCleanFilters(filters, { seed, onlineOnly, favoritesOnly } = {}) {
  const payload = {};
  const q = String(filters?.query || '').trim();
  if (q) payload.query = q;

  const rawMin = filters?.min_age ? Math.max(18, Math.min(80, Number(filters.min_age))) : null;
  const rawMax = filters?.max_age ? Math.max(18, Math.min(80, Number(filters.max_age))) : null;
  if (Number.isFinite(rawMin) && Number.isFinite(rawMax) && rawMin > rawMax) {
    payload.min_age = rawMax;
    payload.max_age = rawMin;
  } else {
    if (Number.isFinite(rawMin) && rawMin > 0) payload.min_age = rawMin;
    if (Number.isFinite(rawMax) && rawMax > 0) payload.max_age = rawMax;
  }

  if (filters?.country_code) payload.country_code = filters.country_code;
  const city = String(filters?.city || '').trim();
  if (city) payload.city = city;
  if (filters?.marital_status) payload.marital_status = filters.marital_status;
  if (filters?.looking_for) payload.looking_for = filters.looking_for;
  if (seed) payload.seed = seed;
  if (onlineOnly) payload.online_only = true;
  if (favoritesOnly) payload.favorites_only = true;
  return payload;
}

function getSwipeStatusBadge(card, t) {
  if (card?.is_matched) {
    return {
      label: t('phase21.crush.browse.status_matched', { defaultValue: 'Matched' }),
      className: 'bg-emerald-500/90 text-white border-emerald-400/50 dark:bg-emerald-600/90',
    };
  }
  if (card?.my_swipe_direction === 'super_like') {
    return {
      label: t('phase21.crush.browse.status_super_liked', { defaultValue: 'Super Liked' }),
      className: 'bg-sky-500/90 text-white border-sky-400/50',
    };
  }
  if (card?.my_swipe_direction === 'like') {
    return {
      label: t('phase21.crush.browse.status_liked', { defaultValue: 'Liked' }),
      className: 'bg-rose-500/90 text-white border-rose-400/50',
    };
  }
  if (card?.my_swipe_direction === 'pass') {
    return {
      label: t('phase21.crush.browse.status_passed', { defaultValue: 'Passed' }),
      className: 'bg-slate-700/85 text-slate-100 border-slate-500/40',
    };
  }
  return null;
}

function resolveCardCoverPhoto(card) {
  const photos = Array.isArray(card?.photos) ? card.photos : [];
  return photos.find((p) => !p.is_locked && p.url) || photos[0] || null;
}

function makeBrowseSeed() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function CrushBrowseResults({
  entitlements,
  onEntitlementsUpdate,
  onMatchCreated,
  onOpenMatch,
  onOpenSubscriptionModal,
  onShareCard,
}) {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const isRtl = i18n.dir() === 'rtl';
  const { balance, fetchWalletData } = useCoins();

  const callbacksRef = useRef({ onEntitlementsUpdate, onMatchCreated, onOpenMatch, t });
  callbacksRef.current = { onEntitlementsUpdate, onMatchCreated, onOpenMatch, t };

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [browseSeed, setBrowseSeed] = useState(() => makeBrowseSeed());
  const [browseMode, setBrowseMode] = useState('all'); // 'all' | 'online' | 'favorites'
  const [showFilters, setShowFilters] = useState(false);
  const [cards, setCards] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyPlayerId, setBusyPlayerId] = useState(null);
  const [favBusyId, setFavBusyId] = useState(null);
  const [openingChatId, setOpeningChatId] = useState(null);
  const [boosting, setBoosting] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // { kind: 'boost' } | { kind: 'super_like', card }

  const [detailCard, setDetailCard] = useState(null);
  const [searchTick, setSearchTick] = useState(0);

  const matchIdByPlayerRef = useRef(new Map());
  const requestSeqRef = useRef(0);
  const hiddenAtRef = useRef(0);

  const prices = entitlements?.prices || {
    super_like_coins: 300,
    boost_coins: 1200,
    rewind_coins: 150,
  };
  const hasSub = Boolean(entitlements?.has_active_subscription || entitlements?.is_unlimited);
  const isUnlimited = Boolean(entitlements?.is_unlimited);
  const freeSuperRemaining = Number(entitlements?.welcome_super_likes_remaining ?? 0);
  const walletCoins = Math.max(Number(entitlements?.wallet_coins ?? 0), Number(balance ?? 0));

  useEffect(() => {
    const onVisChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (
        document.visibilityState === 'visible' &&
        hiddenAtRef.current > 0 &&
        Date.now() - hiddenAtRef.current >= 5000
      ) {
        hiddenAtRef.current = 0;
        setBrowseSeed(makeBrowseSeed());
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, []);

  const activeFilterCount = useMemo(
    () =>
      Object.values(filters).filter((val) => String(val || '').trim() !== '').length +
      (browseMode !== 'all' ? 1 : 0),
    [filters, browseMode]
  );

  const fetchResults = useCallback(
    async ({ offsetVal = 0, append = false, currentFilters, seedVal, modeVal }) => {
      const seq = ++requestSeqRef.current;
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const clean = buildCleanFilters(currentFilters, {
          seed: seedVal,
          onlineOnly: modeVal === 'online',
          favoritesOnly: modeVal === 'favorites',
        });
        const res = await searchCrushCards(clean, PAGE_LIMIT, offsetVal);
        if (seq !== requestSeqRef.current) return;

        const incoming = Array.isArray(res?.cards) ? res.cards : [];
        incoming.forEach((c) => {
          if (c?.player_id && c?.match_id) {
            matchIdByPlayerRef.current.set(c.player_id, c.match_id);
          }
        });
        setTotalCount(Number(res?.total_count ?? incoming.length));
        setHasMore(Boolean(res?.has_more));

        setCards((prev) => {
          if (!append) return incoming;
          const seen = new Set(prev.map((c) => c.player_id));
          const unique = incoming.filter((c) => c.player_id && !seen.has(c.player_id));
          return [...prev, ...unique];
        });

        if (res?.entitlements) {
          callbacksRef.current.onEntitlementsUpdate?.(res.entitlements);
        }
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        toast({
          title: callbacksRef.current.t('common.error'),
          description: err.message,
          variant: 'destructive',
        });
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchResults({
        offsetVal: 0,
        append: false,
        currentFilters: filters,
        seedVal: browseSeed,
        modeVal: browseMode,
      });
    }, 220);
    return () => clearTimeout(timer);
  }, [filters, browseSeed, browseMode, searchTick, fetchResults]);

  const handleOpenChatFromCard = async (card) => {
    const playerId = card?.player_id;
    if (!playerId || openingChatId) return;

    const cachedId = card?.match_id || matchIdByPlayerRef.current.get(playerId);
    if (cachedId) {
      setDetailCard(null);
      onOpenMatch?.(cachedId);
      return;
    }

    setOpeningChatId(playerId);
    try {
      const res = await openCrushChatThread(playerId);
      if (res?.success && res?.match_id) {
        matchIdByPlayerRef.current.set(playerId, res.match_id);
        setCards((prev) =>
          prev.map((item) =>
            item.player_id === playerId
              ? { ...item, is_matched: true, match_id: res.match_id }
              : item
          )
        );
        if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
        setDetailCard(null);
        onOpenMatch?.(res.match_id);
        return;
      }

      const inbox = await listCrushMatchesAndLikes();
      const found = (inbox?.matches || []).find((m) => m?.peer?.player_id === playerId);
      setDetailCard(null);
      onOpenMatch?.(found?.match_id || null);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setOpeningChatId(null);
    }
  };

  const handleToggleFavorite = async (card) => {
    const playerId = card?.player_id;
    if (!playerId || favBusyId) return;
    const optimistic = !Boolean(card.is_favorite);
    setFavBusyId(playerId);

    setCards((prev) => {
      const updated = prev.map((item) =>
        item.player_id === playerId ? { ...item, is_favorite: optimistic } : item
      );
      return browseMode === 'favorites' && !optimistic
        ? updated.filter((item) => item.player_id !== playerId)
        : updated;
    });
    setDetailCard((prev) =>
      prev && prev.player_id === playerId ? { ...prev, is_favorite: optimistic } : prev
    );

    try {
      const res = await toggleCrushFavorite(playerId);
      const finalState = Boolean(res?.is_favorite);
      setCards((prev) =>
        prev.map((item) =>
          item.player_id === playerId ? { ...item, is_favorite: finalState } : item
        )
      );
      setDetailCard((prev) =>
        prev && prev.player_id === playerId ? { ...prev, is_favorite: finalState } : prev
      );
      toast({
        title: finalState
          ? isAr ? 'تمت الإضافة إلى المفضلة ⭐' : 'Added to Favorites ⭐'
          : isAr ? 'تمت الإزالة من المفضلة' : 'Removed from Favorites',
      });
    } catch (err) {
      setCards((prev) =>
        prev.map((item) =>
          item.player_id === playerId ? { ...item, is_favorite: !optimistic } : item
        )
      );
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setFavBusyId(null);
    }
  };

  const handleCardSwipe = async (card, direction) => {
    if (!card?.player_id || busyPlayerId) return;
    setBusyPlayerId(card.player_id);
    try {
      const res = await swipeCrushCard(card.player_id, direction);
      if (res?.success === false) {
        if (res.error === 'insufficient_coins') {
          toast({
            title: t('crush.errors.insufficient_coins'),
            description: t('crush.errors.need_coins_hint', {
              coins: res.required_coins || prices.super_like_coins || 300,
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

      const nextMatched = Boolean(res?.matched);
      if (nextMatched && res?.match_id) {
        matchIdByPlayerRef.current.set(card.player_id, res.match_id);
      }

      setCards((prev) =>
        prev.map((item) =>
          item.player_id === card.player_id
            ? {
                ...item,
                my_swipe_direction: direction,
                is_matched: item.is_matched || nextMatched,
                match_id: res?.match_id || item.match_id,
              }
            : item
        )
      );

      setDetailCard((prev) =>
        prev && prev.player_id === card.player_id
          ? {
              ...prev,
              my_swipe_direction: direction,
              is_matched: prev.is_matched || nextMatched,
              match_id: res?.match_id || prev.match_id,
            }
          : prev
      );

      if (nextMatched) {
        toast({
          title: isAr
            ? `✨ إعجاب متبادل مع ${res?.peer?.display_name || card.display_name || ''}!`
            : `✨ Mutual match with ${res?.peer?.display_name || card.display_name || ''}!`,
        });
        onMatchCreated?.();
      } else if (direction !== 'like') {
        toast({
          title:
            direction === 'super_like'
              ? t('phase21.crush.browse.toast_super_liked', { defaultValue: 'Super Like sent' })
              : t('phase21.crush.browse.toast_passed', { defaultValue: 'Card passed' }),
        });
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyPlayerId(null);
    }
  };

  const handleBoostStrip = async () => {
    if (boosting) return;
    setBoosting(true);
    try {
      const res = await unlockCrushFeature('boost');
      if (res?.success === false) {
        if (res.error === 'insufficient_coins') {
          onOpenSubscriptionModal?.();
          return;
        }
        throw new Error(res.error || 'boost_failed');
      }
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
      fetchWalletData?.();
      toast({
        title: isAr ? 'تم تعزيز ظهورك في الشريط التفاعلي 24 ساعة!' : '24h Interactive Strip Boost activated!',
      });
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBoosting(false);
    }
  };

  const handleResetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setBrowseMode('all');
    setBrowseSeed(makeBrowseSeed());
    setSearchTick((v) => v + 1);
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="mx-auto w-full max-w-5xl space-y-3.5 pb-12">
      {/* Search + Mode Pills + Filters Bar */}
      <section className="rounded-3xl border border-rose-100 bg-white p-3.5 sm:p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearchTick((v) => v + 1);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <div className="relative flex-1 flex items-center rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-rose-400 focus-within:bg-white dark:border-slate-700 dark:bg-slate-950/70 dark:focus-within:border-rose-500">
            <Search className="h-4 w-4 shrink-0 text-slate-400 me-2" aria-hidden="true" />
            <input
              type="text"
              value={filters.query}
              onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
              placeholder={t('phase21.crush.browse.search_placeholder', {
                defaultValue: 'Search nickname, city, or bio...',
              })}
              className="w-full min-w-0 bg-transparent text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {filters.query && (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, query: '' }))}
                aria-label={t('common.clear', { defaultValue: 'Clear' })}
                className="ms-1 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowFilters((v) => !v)}
              className={`h-10 rounded-2xl gap-1.5 px-3.5 text-xs font-bold ${
                activeFilterCount > 0
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('crush.discover.filters_btn', { defaultValue: 'Custom Filter' })}</span>
              {showFilters ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>

            <Button
              type="submit"
              className="h-10 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-600 px-4 text-xs font-bold text-white shadow-xs"
            >
              {t('phase21.search.search_btn', { defaultValue: 'Search' })}
            </Button>
          </div>
        </form>

        {/* Quick Sort / Segment Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', labelAr: 'الكل (النشطاء أولاً)', labelEn: 'All (Active First)' },
              { id: 'online', labelAr: 'النشطاء الآن 🟢', labelEn: 'Active Now 🟢' },
              { id: 'favorites', labelAr: 'المفضلة ⭐', labelEn: 'Favorites ⭐' },
            ].map((pill) => {
              const selected = browseMode === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setBrowseMode(pill.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-bold transition ${
                    selected
                      ? 'border-rose-600 bg-rose-600 text-white shadow-xs dark:border-rose-500 dark:bg-rose-500'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200'
                  }`}
                >
                  {isAr ? pill.labelAr : pill.labelEn}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              disabled={boosting}
              onClick={() => setConfirmAction({ kind: 'boost' })}
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300"
            >
              {boosting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Zap className="h-3 w-3 fill-amber-500 text-amber-500" />}
              <span>
                {isAr
                  ? `تعزيز الظهور 24س (${Number(prices.boost_coins || 1200).toLocaleString()})`
                  : `Boost 24h (${Number(prices.boost_coins || 1200).toLocaleString()})`}
              </span>
            </button>

            {!hasSub && (
              <button
                type="button"
                onClick={onOpenSubscriptionModal}
                className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 px-3 py-1 text-[11px] font-bold text-white shadow-xs hover:opacity-95"
              >
                <Crown className="h-3 w-3" />
                <span>{isAr ? 'اشتراك فتح الرسائل' : 'Unlock Messaging'}</span>
              </button>
            )}
          </div>
        </div>

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('crush.fields.country', { defaultValue: 'Country' })}
              </label>
              <CountrySelect
                value={filters.country_code}
                onChange={(code) =>
                  setFilters((prev) => ({ ...prev, country_code: code || '' }))
                }
                placeholder={t('crush.discover.any_country', { defaultValue: 'Any country' })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('crush.fields.city', { defaultValue: 'City' })}
              </label>
              <input
                type="text"
                maxLength={60}
                value={filters.city}
                onChange={(e) => setFilters((prev) => ({ ...prev, city: e.target.value }))}
                placeholder={t('crush.discover.any_city', { defaultValue: 'Any city' })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('crush.discover.filter_age_range', { defaultValue: 'Age Range' })}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={18}
                  max={80}
                  placeholder="18"
                  value={filters.min_age}
                  onChange={(e) => setFilters((prev) => ({ ...prev, min_age: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <span className="text-xs text-slate-400">-</span>
                <input
                  type="number"
                  min={18}
                  max={80}
                  placeholder="65"
                  value={filters.max_age}
                  onChange={(e) => setFilters((prev) => ({ ...prev, max_age: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('crush.fields.marital_status', { defaultValue: 'Marital Status' })}
              </label>
              <select
                value={filters.marital_status}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, marital_status: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">{t('crush.discover.any_option', { defaultValue: 'Any' })}</option>
                {MARITAL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`crush.marital.${opt}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('crush.fields.looking_for', { defaultValue: 'Looking For' })}
              </label>
              <select
                value={filters.looking_for}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, looking_for: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-rose-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">{t('crush.discover.any_option', { defaultValue: 'Any' })}</option>
                {GOAL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`crush.goals.${opt}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end">
              <Button
                type="button"
                variant="ghost"
                onClick={handleResetFilters}
                disabled={activeFilterCount === 0}
                className="w-full rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
                {t('phase21.crush.browse.clear_filters', { defaultValue: 'Reset All Filters' })}
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Sparkles className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
            {t('phase21.crush.browse.total_matching', {
              count: totalCount,
              defaultValue: `${totalCount} matching cards`,
            })}
            {' · '}
            <span className="text-emerald-600 dark:text-emerald-400">
              {isAr ? 'الإعجاب والتصفح مجاني' : 'Free Likes & Browsing'}
            </span>
          </span>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
            >
              {t('phase21.crush.browse.clear_filters', { defaultValue: 'Reset All Filters' })}
            </button>
          )}
        </div>
      </section>

      {/* Multi-Column Horizontal Card Rows */}
      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-rose-100 bg-white py-16 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="h-8 w-8 animate-spin text-rose-500" />
          <p className="mt-3 text-sm font-medium text-slate-500 dark:text-slate-400">
            {t('crush.discover.loading', { defaultValue: 'Finding best matches near you...' })}
          </p>
        </div>
      ) : cards.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-rose-100 bg-white py-16 px-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-500 dark:bg-rose-950/50 dark:text-rose-300">
            <Search className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {browseMode === 'favorites'
                ? isAr ? 'لا توجد حسابات في المفضلة بعد' : 'No favorite cards yet'
                : t('crush.discover.empty_filtered_title', { defaultValue: 'No cards match these filters' })}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
              {browseMode === 'favorites'
                ? isAr ? 'اضغط على أيقونة النجمة على أي بطاقة لحفظها هنا.' : 'Tap the star icon on any profile card to save it here.'
                : t('crush.discover.empty_filtered_desc', { defaultValue: 'Try widening your age or location filters, or clear search to browse everyone.' })}
            </p>
          </div>
          {activeFilterCount > 0 && (
            <Button
              type="button"
              onClick={handleResetFilters}
              className="rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white px-5"
            >
              {t('phase21.crush.browse.clear_filters', { defaultValue: 'Reset All Filters' })}
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
            {cards.map((card) => {
              const cover = resolveCardCoverPhoto(card);
              const statusBadge = getSwipeStatusBadge(card, t);
              const isBusy = busyPlayerId === card.player_id;
              const isOpening = openingChatId === card.player_id;
              const isLiked = card.my_swipe_direction === 'like' || card.my_swipe_direction === 'super_like';

              return (
                <article
                  key={card.player_id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-xs transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-slate-900">
                    <button
                      type="button"
                      onClick={() => setDetailCard(card)}
                      className="group h-full w-full text-start"
                    >
                      {cover?.is_locked || card.photos_hidden || !cover?.url ? (
                        <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-rose-950 via-slate-900 to-purple-950 p-3 text-center text-white">
                          <Lock className="h-5 w-5 text-rose-300 mb-1" />
                          <span className="text-[11px] font-semibold">
                            {card.photos_hidden
                              ? t('crush.photo_privacy.hidden_title')
                              : t('crush.photo_privacy.locked_extra_title')}
                          </span>
                        </div>
                      ) : (
                        <img
                          src={cover.url || SAFE_FALLBACK_PHOTO}
                          alt={card.display_name}
                          loading="lazy"
                          className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-105"
                          onError={(e) => {
                            e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                          }}
                        />
                      )}

                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

                      <div className="absolute inset-x-2 bottom-2 text-white">
                        <div className="flex items-center gap-1.5">
                          {card.is_online && (
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400 ring-2 ring-emerald-950/60"
                              title={isAr ? 'نشط الآن' : 'Active now'}
                            />
                          )}
                          <h3 className="truncate text-sm font-extrabold">
                            {card.display_name}
                          </h3>
                          <span className="text-xs font-semibold text-white/90 shrink-0">
                            {card.age}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-white/90 [&_span]:text-white/95">
                          {(() => {
                            const presence = formatCrushPresence({
                              isOnline: card.is_online,
                              lastActiveAt: card.last_active_at,
                              isAr,
                            });
                            if (!presence) return null;
                            return (
                              <span
                                data-testid="crush-browse-presence-pill"
                                className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold backdrop-blur-xs ${
                                  presence.online
                                    ? 'bg-emerald-500/85 text-white'
                                    : 'bg-black/45 text-white/85'
                                }`}
                              >
                                {presence.shortLabel}
                              </span>
                            );
                          })()}
                          <CountryDisplay code={card.country_code} />
                          {card.city && (
                            <span className="inline-flex items-center gap-0.5 truncate max-w-[90px]">
                              <MapPin className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                              {card.city}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {/* Top badges */}
                    <div className="pointer-events-none absolute start-2 top-2 flex flex-col items-start gap-1">
                      {card.is_boosted && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/95 px-1.5 py-0.5 text-[9px] font-extrabold text-slate-950 shadow">
                          <Zap className="h-2.5 w-2.5 fill-slate-950" />
                          {isAr ? 'مميز' : 'Featured'}
                        </span>
                      )}
                      {statusBadge && (
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full border px-1.5 py-0.5 text-[9px] font-bold shadow ${statusBadge.className}`}
                        >
                          {card.is_matched && <CheckCircle2 className="h-2.5 w-2.5" />}
                          {statusBadge.label}
                        </span>
                      )}
                    </div>

                    {/* Top Favorite Button */}
                    <button
                      type="button"
                      disabled={favBusyId === card.player_id}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleToggleFavorite(card);
                      }}
                      aria-label={isAr ? 'حفظ في المفضلة' : 'Save favorite'}
                      className={`absolute end-2 top-2 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur-xs transition shadow ${
                        card.is_favorite
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-black/45 text-white hover:bg-black/70'
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${card.is_favorite ? 'fill-slate-950' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* Card Quick Actions Row: Like · Message · Favorite/Info */}
                  <div className="flex flex-col gap-1.5 p-2">
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="truncate rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                        {t(`crush.goals.${card.looking_for || 'serious'}`)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDetailCard(card)}
                        className="inline-flex items-center gap-0.5 text-slate-500 hover:text-rose-600 dark:text-slate-400"
                        title={isAr ? 'زيارة الملف' : 'View profile'}
                      >
                        <Info className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        data-testid={`crush-browse-like-btn-${card.player_id}`}
                        disabled={isBusy}
                        onClick={() => handleCardSwipe(card, 'like')}
                        aria-label={isAr ? 'إعجاب' : 'Like'}
                        className={`flex h-8 items-center justify-center rounded-xl text-xs font-bold transition ${
                          isLiked
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60 dark:hover:bg-blue-900/60'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Heart className={`h-3.5 w-3.5 ${isLiked ? 'fill-white' : ''}`} />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isOpening}
                        onClick={() => handleOpenChatFromCard(card)}
                        aria-label={isAr ? 'رسالة' : 'Message'}
                        className="flex h-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60 transition"
                      >
                        {isOpening ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MessageCircle className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={favBusyId === card.player_id}
                        onClick={() => handleToggleFavorite(card)}
                        aria-label={isAr ? 'مفضل' : 'Favorite'}
                        className={`flex h-8 items-center justify-center rounded-xl transition ${
                          card.is_favorite
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-100 text-slate-600 hover:bg-amber-50 hover:text-amber-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${card.is_favorite ? 'fill-slate-950' : ''}`} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={loadingMore}
                onClick={() =>
                  fetchResults({
                    offsetVal: cards.length,
                    append: true,
                    currentFilters: filters,
                    seedVal: browseSeed,
                    modeVal: browseMode,
                  })
                }
                className="rounded-full border-rose-200 bg-white px-7 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-50 dark:border-slate-700 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-slate-800"
              >
                {loadingMore && <Loader2 className="h-4 w-4 animate-spin me-2" />}
                {t('phase21.crush.browse.load_more', { defaultValue: 'Load More Profiles' })}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Full In-Game Profile Modal */}
      {detailCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs">
          <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex shrink-0 items-center justify-between border-b border-rose-100 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                {detailCard.is_online && <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 animate-pulse" />}
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100 truncate">
                    {detailCard.display_name}, {detailCard.age}
                  </h3>
                  {(() => {
                    const presence = formatCrushPresence({
                      isOnline: detailCard.is_online,
                      lastActiveAt: detailCard.last_active_at,
                      isAr,
                    });
                    if (!presence) return null;
                    return (
                      <p
                        className={`text-[11px] font-semibold ${
                          presence.online
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {presence.label}
                      </p>
                    );
                  })()}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {typeof onShareCard === 'function' && (
                  <button
                    type="button"
                    onClick={() => onShareCard(detailCard)}
                    aria-label={isAr ? 'مشاركة البطاقة' : 'Share card'}
                    className="rounded-full p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-slate-800"
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailCard(null)}
                  className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(Array.isArray(detailCard.photos) ? detailCard.photos : []).map((ph, idx) => (
                  <div
                    key={ph.id || idx}
                    className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-slate-900"
                  >
                    {ph.is_locked || detailCard.photos_hidden || !ph.url ? (
                      <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center text-white">
                        <Lock className="h-4 w-4 text-rose-300 mb-1" />
                        <span className="text-[10px] text-white/75">
                          {t('crush.photo_privacy.locked_short')}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={ph.url}
                        alt={detailCard.display_name}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.src = SAFE_FALLBACK_PHOTO;
                        }}
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <CountryDisplay code={detailCard.country_code} />
                {detailCard.city && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-slate-800">
                    {detailCard.city}
                  </span>
                )}
                <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                  {t(`crush.goals.${detailCard.looking_for || 'serious'}`)}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 dark:bg-slate-800">
                  {t(`crush.marital.${detailCard.marital_status || 'single'}`)}
                </span>
              </div>

              {detailCard.bio && (
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {detailCard.bio}
                </p>
              )}

              {Array.isArray(detailCard.interests) && detailCard.interests.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {detailCard.interests.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-rose-100 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {detailCard.icebreaker_question && detailCard.icebreaker_answer && (
                <div className="rounded-2xl border border-rose-100 bg-gradient-to-br from-rose-50 to-amber-50/70 p-3 dark:border-slate-800 dark:from-slate-800 dark:to-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                    {detailCard.icebreaker_question}
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-100">
                    {detailCard.icebreaker_answer}
                  </p>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-center gap-2.5 border-t border-rose-100 bg-rose-50/30 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              <button
                type="button"
                disabled={favBusyId === detailCard.player_id}
                onClick={() => handleToggleFavorite(detailCard)}
                aria-label={isAr ? 'حفظ المفضل' : 'Save favorite'}
                className={`flex h-11 w-11 items-center justify-center rounded-full border shadow-sm transition ${
                  detailCard.is_favorite
                    ? 'border-amber-400 bg-amber-400 text-slate-950'
                    : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Star className={`h-5 w-5 ${detailCard.is_favorite ? 'fill-slate-950' : ''}`} />
              </button>

              <button
                type="button"
                disabled={busyPlayerId === detailCard.player_id}
                onClick={() => setConfirmAction({ kind: 'super_like', card: detailCard })}
                aria-label={t('crush.discover.super_like_btn')}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-600 shadow-sm dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                title={isAr ? `سوبر لايك (${prices.super_like_coins || 300})` : 'Super Like'}
              >
                <Zap className="h-5 w-5 fill-sky-500" />
              </button>

              {(() => {
                const detailIsLiked =
                  detailCard.my_swipe_direction === 'like' ||
                  detailCard.my_swipe_direction === 'super_like';
                return (
                  <button
                    type="button"
                    disabled={busyPlayerId === detailCard.player_id}
                    onClick={() => handleCardSwipe(detailCard, 'like')}
                    aria-label={t('crush.discover.like_btn')}
                    className={`flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md transition ${
                      detailIsLiked
                        ? 'bg-gradient-to-br from-rose-500 to-red-600'
                        : 'bg-gradient-to-br from-blue-500 to-sky-600'
                    }`}
                  >
                    <Heart className="h-5 w-5 fill-white" />
                  </button>
                );
              })()}

              <Button
                type="button"
                disabled={openingChatId === detailCard.player_id}
                onClick={() => handleOpenChatFromCard(detailCard)}
                className="flex-1 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold gap-1.5"
              >
                {openingChatId === detailCard.player_id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MessageCircle className="h-4 w-4" />
                )}
                <span>{isAr ? 'مراسلة الآن' : 'Message'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Paid Feature / Boost / Super Like Confirmation Step */}
      {confirmAction && (() => {
        const isBoostConfirm = confirmAction.kind === 'boost';
        const isFreeTrial = !isBoostConfirm && !isUnlimited && freeSuperRemaining > 0;
        const cost = isUnlimited || isFreeTrial
          ? 0
          : isBoostConfirm
            ? Number(prices.boost_coins || 1200)
            : Number(prices.super_like_coins || 300);
        const hasEnough = cost === 0 || walletCoins >= cost;
        const remaining = Math.max(0, walletCoins - cost);

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl border border-rose-200 bg-white p-5 text-slate-900 shadow-2xl space-y-4 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300">
                    <Zap className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-base font-extrabold">
                      {isBoostConfirm
                        ? isAr ? 'تأكيد تعزيز الظهور 24 ساعة' : 'Confirm 24h Interactive Strip Boost'
                        : isAr
                          ? `تأكيد إرسال سوبر لايك إلى ${confirmAction.card?.display_name || ''}`
                          : `Confirm Super Like for ${confirmAction.card?.display_name || ''}`}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isAr ? 'يرجى التأكيد قبل تنفيذ العملية' : 'Please confirm before proceeding'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmAction(null)}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'التكلفة:' : 'Cost:'}
                  </span>
                  <strong className="text-sm font-black text-rose-600 dark:text-rose-400" dir="ltr">
                    {isUnlimited
                      ? isAr ? 'مجاني (طاقم الإدارة)' : 'Free (Staff)'
                      : isFreeTrial
                        ? isAr
                          ? `مجاني (تجربة ترحيبية · متاح ${freeSuperRemaining})`
                          : `Free (${freeSuperRemaining} trial left)`
                        : `${cost.toLocaleString()} ${isAr ? 'عملة' : 'Coins'}`}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'رصيدك الحالي:' : 'Current Balance:'}
                  </span>
                  <strong className="font-bold" dir="ltr">
                    {walletCoins.toLocaleString()} {isAr ? 'عملة' : 'Coins'}
                  </strong>
                </div>
                {hasEnough && cost > 0 && (
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      {isAr ? 'الرصيد بعد الخصم:' : 'Remaining Balance:'}
                    </span>
                    <strong className="font-extrabold text-emerald-600 dark:text-emerald-400" dir="ltr">
                      {remaining.toLocaleString()} {isAr ? 'عملة' : 'Coins'}
                    </strong>
                  </div>
                )}
              </div>

              {!hasEnough && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {isAr
                    ? `رصيدك الحالي غير كافٍ — تحتاج إلى ${(cost - walletCoins).toLocaleString()} عملة إضافية.`
                    : `Insufficient coins — need ${(cost - walletCoins).toLocaleString()} more coins.`}
                </div>
              )}

              <div className="flex flex-col gap-2">
                {hasEnough ? (
                  <Button
                    type="button"
                    disabled={boosting || Boolean(busyPlayerId)}
                    onClick={() => {
                      const target = confirmAction;
                      setConfirmAction(null);
                      if (target.kind === 'boost') {
                        void handleBoostStrip();
                      } else if (target.card) {
                        void handleCardSwipe(target.card, 'super_like');
                      }
                    }}
                    className="w-full rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 text-white font-extrabold"
                  >
                    {isAr ? 'تأكيد التنفيذ' : 'Confirm Purchase'}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => {
                      setConfirmAction(null);
                      onOpenSubscriptionModal?.();
                    }}
                    className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold"
                  >
                    {isAr ? 'عرض الباقات وشحن العملات' : 'View Plans & Top Up'}
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirmAction(null)}
                  className="w-full rounded-xl"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Subscription Reminder Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/80 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300">
        <span>
          {hasSub
            ? isAr
              ? 'اشتراك نبض فامو مفعّل — استمتع بقراءة وإرسال الرسائل بلا حدود.'
              : 'Famo Crush subscription active — enjoy unlimited reading and messaging.'
            : isAr
              ? 'التصفح والإعجاب مجاني بالكامل — اشترك لقراءة الرسائل الواردة والتحدث بحرية.'
              : 'Browsing & likes are completely free — subscribe to read and send unlimited messages.'}
        </span>
        <button
          type="button"
          onClick={onOpenSubscriptionModal}
          className="font-bold text-rose-600 hover:underline dark:text-rose-400"
        >
          {hasSub
            ? isAr ? 'تمديد / تعزيز الظهور' : 'Extend / Boost'
            : isAr ? 'عرض باقات الاشتراك (1 / 3 / 6 / 12 شهر)' : 'View Plans (1/3/6/12m)'}
        </button>
      </div>
    </div>
  );
}
