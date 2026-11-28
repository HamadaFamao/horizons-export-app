import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Heart,
  HeartHandshake,
  Info,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  RotateCcw,
  Search,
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
  searchCrushCards,
  swipeCrushCard,
} from '@/lib/crushApi';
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

function buildCleanFilters(filters) {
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
  return payload;
}

function getSwipeStatusBadge(card, t) {
  if (card?.is_matched) {
    return {
      label: t('phase21.crush.browse.status_matched', { defaultValue: 'Matched' }),
      className:
        'bg-emerald-500/90 text-white border-emerald-400/50 dark:bg-emerald-600/90',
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

export default function CrushBrowseResults({
  entitlements,
  onEntitlementsUpdate,
  onMatchCreated,
  onOpenMatch,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const { fetchWalletData } = useCoins();

  const callbacksRef = useRef({ onEntitlementsUpdate, onMatchCreated, onOpenMatch, t });
  callbacksRef.current = { onEntitlementsUpdate, onMatchCreated, onOpenMatch, t };

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [cards, setCards] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busyPlayerId, setBusyPlayerId] = useState(null);
  const [openingMatchFor, setOpeningMatchFor] = useState(null);

  const [detailCard, setDetailCard] = useState(null);
  const [matchPopup, setMatchPopup] = useState(null);
  const [searchTick, setSearchTick] = useState(0);

  const matchIdByPlayerRef = useRef(new Map());
  const requestSeqRef = useRef(0);

  const prices = entitlements?.prices || {
    super_like_coins: 20,
    daily_likes_pack_coins: 35,
    daily_likes_pack_amount: 40,
  };

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((val) => String(val || '').trim() !== '').length,
    [filters]
  );

  const fetchResults = useCallback(async ({ offsetVal = 0, append = false, currentFilters }) => {
    const seq = ++requestSeqRef.current;
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }

    try {
      const clean = buildCleanFilters(currentFilters);
      const res = await searchCrushCards(clean, PAGE_LIMIT, offsetVal);
      if (seq !== requestSeqRef.current) return;

      const incoming = Array.isArray(res?.cards) ? res.cards : [];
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
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchResults({ offsetVal: 0, append: false, currentFilters: filters });
    }, 260);
    return () => clearTimeout(timer);
  }, [filters, searchTick, fetchResults]);

  const handleOpenMatchThread = async (playerId) => {
    const cachedMatchId = matchIdByPlayerRef.current.get(playerId);
    if (cachedMatchId) {
      setDetailCard(null);
      onOpenMatch?.(cachedMatchId);
      return;
    }

    setOpeningMatchFor(playerId);
    try {
      const inbox = await listCrushMatchesAndLikes();
      const list = Array.isArray(inbox?.matches) ? inbox.matches : [];
      list.forEach((m) => {
        if (m?.peer?.player_id && m?.match_id) {
          matchIdByPlayerRef.current.set(m.peer.player_id, m.match_id);
        }
      });
      const found = list.find((m) => m?.peer?.player_id === playerId);
      setDetailCard(null);
      onOpenMatch?.(found?.match_id || null);
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setOpeningMatchFor(null);
    }
  };

  const handleCardSwipe = async (card, direction) => {
    if (!card?.player_id || busyPlayerId) return;
    setBusyPlayerId(card.player_id);
    try {
      const res = await swipeCrushCard(card.player_id, direction);
      if (res?.success === false) {
        if (
          res.error === 'daily_likes_limit_reached' ||
          res.error === 'daily_likes_exhausted'
        ) {
          toast({
            title: t('crush.unlock.likes_title'),
            description: t('crush.unlock.likes_desc', {
              amount: prices.daily_likes_pack_amount || 40,
              coins: prices.daily_likes_pack_coins || 35,
            }),
            variant: 'destructive',
          });
          return;
        }
        if (res.error === 'insufficient_coins') {
          toast({
            title: t('crush.errors.insufficient_coins'),
            description: t('crush.errors.need_coins_hint', {
              coins: res.required_coins || prices.super_like_coins || 20,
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
            }
          : prev
      );

      if (nextMatched) {
        setMatchPopup({
          matchId: res.match_id,
          peer: res.peer || card,
        });
        onMatchCreated?.();
      } else {
        toast({
          title:
            direction === 'super_like'
              ? t('phase21.crush.browse.toast_super_liked', { defaultValue: 'Super Like sent' })
              : direction === 'like'
                ? t('phase21.crush.browse.toast_liked', { defaultValue: 'Like sent' })
                : t('phase21.crush.browse.toast_passed', { defaultValue: 'Card passed' }),
        });
      }
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyPlayerId(null);
    }
  };

  const handleResetFilters = () => {
    setFilters(EMPTY_FILTERS);
    setSearchTick((v) => v + 1);
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="mx-auto w-full max-w-5xl space-y-4 pb-12">
      {/* Search + Inline Filters Bar */}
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

          <div className="flex items-center gap-2">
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

      {/* Results Grid */}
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
              {t('crush.discover.empty_filtered_title', {
                defaultValue: 'No cards match these filters',
              })}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
              {t('crush.discover.empty_filtered_desc', {
                defaultValue:
                  'Try widening your age or location filters, or clear search to browse everyone.',
              })}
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {cards.map((card) => {
              const cover = resolveCardCoverPhoto(card);
              const statusBadge = getSwipeStatusBadge(card, t);
              const isBusy = busyPlayerId === card.player_id;
              const isOpening = openingMatchFor === card.player_id;

              return (
                <article
                  key={card.player_id}
                  className="flex flex-col overflow-hidden rounded-3xl border border-rose-100 bg-white shadow-sm transition hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    onClick={() => setDetailCard(card)}
                    className="group relative aspect-[4/5] w-full overflow-hidden bg-slate-900 text-start"
                  >
                    {cover?.is_locked || card.photos_hidden || !cover?.url ? (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-rose-950 via-slate-900 to-purple-950 p-4 text-center text-white">
                        <Lock className="h-6 w-6 text-rose-300 mb-1.5" />
                        <span className="text-xs font-semibold">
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

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

                    <div className="absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {card.is_boosted && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow">
                            <Zap className="h-3 w-3 fill-slate-950" />
                            {t('crush.discover.featured_badge', { defaultValue: 'Featured' })}
                          </span>
                        )}
                        {statusBadge && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shadow ${statusBadge.className}`}
                          >
                            {card.is_matched && <CheckCircle2 className="h-3 w-3" />}
                            {statusBadge.label}
                          </span>
                        )}
                      </div>

                      <span className="rounded-full bg-black/50 p-1.5 text-white backdrop-blur-xs">
                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </div>

                    <div className="absolute inset-x-3 bottom-2.5 text-white">
                      <div className="flex items-baseline gap-1.5">
                        <h3 className="truncate text-lg font-extrabold">{card.display_name}</h3>
                        <span className="text-sm font-semibold text-white/90">{card.age}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-white/90 [&_span]:text-white/95">
                        <CountryDisplay code={card.country_code} />
                        {card.city && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-white/15 px-2 py-0.5">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            {card.city}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                          {t(`crush.goals.${card.looking_for || 'serious'}`)}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {t(`crush.marital.${card.marital_status || 'single'}`)}
                        </span>
                      </div>
                      {card.bio && (
                        <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                          {card.bio}
                        </p>
                      )}
                    </div>

                    {card.is_matched ? (
                      <Button
                        type="button"
                        disabled={isOpening}
                        onClick={() => handleOpenMatchThread(card.player_id)}
                        className="w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-xs font-bold text-white gap-1.5"
                      >
                        {isOpening ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MessageCircle className="h-3.5 w-3.5" />
                        )}
                        {t('phase21.crush.browse.open_match_chat', {
                          defaultValue: 'Open Match Chat',
                        })}
                      </Button>
                    ) : (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleCardSwipe(card, 'pass')}
                          aria-label={t('crush.discover.pass_btn', { defaultValue: 'Pass' })}
                          className="flex-1 rounded-2xl border-slate-200 text-slate-600 hover:border-rose-200 hover:text-rose-600 dark:border-slate-700 dark:text-slate-300"
                        >
                          <X className="h-4 w-4 me-1" />
                          <span className="text-xs">{t('crush.discover.pass_btn', { defaultValue: 'Pass' })}</span>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleCardSwipe(card, 'super_like')}
                          aria-label={t('crush.discover.super_like_btn', {
                            defaultValue: 'Super Like',
                          })}
                          className="rounded-2xl border-sky-200 bg-sky-50 px-3 text-sky-600 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300"
                        >
                          <Star className="h-4 w-4 fill-sky-500" />
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleCardSwipe(card, 'like')}
                          aria-label={t('crush.discover.like_btn', { defaultValue: 'Like' })}
                          className="flex-1 rounded-2xl bg-gradient-to-r from-rose-500 to-pink-600 text-white"
                        >
                          {isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin me-1" />
                          ) : (
                            <Heart className="h-4 w-4 fill-white me-1" />
                          )}
                          <span className="text-xs">{t('crush.discover.like_btn', { defaultValue: 'Like' })}</span>
                        </Button>
                      </div>
                    )}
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

      {/* Card Detail Modal */}
      {detailCard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs">
          <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="flex shrink-0 items-center justify-between border-b border-rose-100 px-4 py-3 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                {detailCard.display_name}, {detailCard.age}
              </h3>
              <button
                type="button"
                onClick={() => setDetailCard(null)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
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

            <div className="flex shrink-0 items-center justify-center gap-3 border-t border-rose-100 bg-rose-50/30 p-3 dark:border-slate-800 dark:bg-slate-950/40">
              {detailCard.is_matched ? (
                <Button
                  type="button"
                  disabled={openingMatchFor === detailCard.player_id}
                  onClick={() => handleOpenMatchThread(detailCard.player_id)}
                  className="w-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold gap-2"
                >
                  <MessageCircle className="h-4 w-4" />
                  {t('phase21.crush.browse.open_match_chat', { defaultValue: 'Open Match Chat' })}
                </Button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busyPlayerId === detailCard.player_id}
                    onClick={() => handleCardSwipe(detailCard, 'pass')}
                    aria-label={t('crush.discover.pass_btn')}
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    <X className="h-6 w-6" />
                  </button>
                  <button
                    type="button"
                    disabled={busyPlayerId === detailCard.player_id}
                    onClick={() => handleCardSwipe(detailCard, 'super_like')}
                    aria-label={t('crush.discover.super_like_btn')}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-600 shadow-sm dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                  >
                    <Star className="h-5 w-5 fill-sky-500" />
                  </button>
                  <button
                    type="button"
                    disabled={busyPlayerId === detailCard.player_id}
                    onClick={() => handleCardSwipe(detailCard, 'like')}
                    aria-label={t('crush.discover.like_btn')}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-md"
                  >
                    <Heart className="h-6 w-6 fill-white" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Match Celebration Modal */}
      {matchPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl space-y-4 dark:border dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-lg">
              <HeartHandshake className="h-8 w-8" />
            </div>
            <div className="space-y-1">
              <h3 className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                {t('crush.match_modal.title')}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t('crush.match_modal.subtitle', {
                  name: matchPopup.peer?.display_name || '',
                })}
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <Button
                type="button"
                onClick={() => {
                  const id = matchPopup.matchId;
                  setMatchPopup(null);
                  setDetailCard(null);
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
                className="w-full rounded-full text-slate-600 dark:text-slate-300"
              >
                {t('crush.match_modal.keep_playing')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Coins / VIP reminder footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/80 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-300">
        <span>
          {t('phase21.crush.browse.vip_hint', {
            defaultValue: 'Want unlimited likes, Super Likes & direct Likes-You reveal?',
          })}
        </span>
        <button
          type="button"
          onClick={() => navigate('/plans')}
          className="font-bold text-rose-600 hover:underline dark:text-rose-400"
        >
          {t('phase21.crush.browse.view_plans_link', { defaultValue: 'Explore VIP & Coins' })}
        </button>
      </div>
    </div>
  );
}
