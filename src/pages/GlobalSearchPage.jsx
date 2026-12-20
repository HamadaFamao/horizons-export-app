import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowUpRight,
  Building2,
  Check,
  Copy,
  FileText,
  Globe2,
  Layers,
  Loader2,
  Lock,
  Megaphone,
  Mic,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  Video,
  X,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import CountryDisplay from '@/components/CountryDisplay';
import ProfileIdentity from '@/components/ProfileIdentity';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { getAllCountries } from '@/lib/countries';
import {
  findHomeContent,
  findHomePeople,
  findHomeRooms,
  suggestHomeCountries,
} from '@/lib/homeApi';
import { supabase } from '@/lib/supabaseClient';
import { resolveBusinessLogoUrl } from '@/lib/avatarPolicy';

const VALID_TYPES = new Set(['all', 'people', 'rooms', 'content', 'agencies', 'country']);
const POPULAR_COUNTRY_CODES = ['SA', 'EG', 'AE', 'KW', 'QA', 'MA', 'NO', 'US', 'GB', 'DE', 'FR', 'TR'];

function normalizeSearchType(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return VALID_TYPES.has(clean) ? clean : 'all';
}

function escapePostgrestIlike(value) {
  return String(value || '')
    .trim()
    .replace(/[\\%_]/g, (ch) => `\\${ch}`)
    .replace(/[(),]/g, ' ')
    .trim();
}

async function findHomeAgencies(query = '') {
  const cleanText = escapePostgrestIlike(query);

  const runSelect = async (source, columns) => {
    let req = supabase
      .from(source)
      .select(columns)
      .eq('is_active', true)
      .is('banned_at', null)
      .order('created_at', { ascending: false })
      .limit(18);

    if (cleanText) {
      req = req.or(`name.ilike.%${cleanText}%,agency_code.ilike.%${cleanText}%`);
    }
    return req;
  };

  try {
    const primary = await runSelect(
      'v_agencies_with_members_count',
      'id, name, agency_code, agency_type, logo_url, country_code, is_active, members_count, supports_creator_management, supports_ad_agency, tagline'
    );
    if (!primary.error) {
      return Array.isArray(primary.data) ? primary.data : [];
    }

    const fallback = await runSelect(
      'agencies',
      'id, name, agency_code, agency_type, logo_url, country_code, is_active, supports_creator_management, supports_ad_agency, tagline'
    );
    if (!fallback.error) {
      return Array.isArray(fallback.data) ? fallback.data : [];
    }
    return [];
  } catch {
    return [];
  }
}

function getAgencyTrackMeta(agency, t) {
  const rawType = String(agency?.agency_type || '').toLowerCase();
  const isHybrid =
    rawType === 'hybrid' ||
    (Boolean(agency?.supports_creator_management) && Boolean(agency?.supports_ad_agency));
  const isAd = rawType === 'ad_agency' || Boolean(agency?.supports_ad_agency);

  if (isHybrid) {
    return {
      key: 'hybrid',
      Icon: Layers,
      label: t('phase21.search.track_hybrid', { defaultValue: 'Hybrid' }),
      badgeClass:
        'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800/70',
    };
  }
  if (isAd) {
    return {
      key: 'ad_agency',
      Icon: Megaphone,
      label: t('phase21.search.track_ad', { defaultValue: 'Ad Agency' }),
      badgeClass:
        'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/70',
    };
  }
  return {
    key: 'creator_management',
    Icon: Users,
    label: t('phase21.search.track_creator', { defaultValue: 'Creator' }),
    badgeClass:
      'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-800/70',
  };
}

function pickQuickCountries(allCountries) {
  if (!Array.isArray(allCountries) || allCountries.length === 0) return [];
  const byCode = new Map(allCountries.map((c) => [String(c.code || '').toUpperCase(), c]));
  const preferred = POPULAR_COUNTRY_CODES.map((code) => byCode.get(code)).filter(Boolean);
  if (preferred.length >= 12) return preferred;
  const used = new Set(preferred.map((c) => c.code));
  const rest = allCountries.filter((c) => !used.has(c.code)).slice(0, 12 - preferred.length);
  return [...preferred, ...rest];
}

export default function GlobalSearchPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef(null);

  const urlQuery = searchParams.get('q') || '';
  const urlType = normalizeSearchType(searchParams.get('type'));
  const lastPushedSearchRef = useRef(searchParams.toString());

  const [queryInput, setQueryInput] = useState(urlQuery);
  const [activeType, setActiveType] = useState(urlType);
  const [refreshTick, setRefreshTick] = useState(0);
  const [copiedCode, setCopiedCode] = useState(null);

  const [state, setState] = useState({
    loading: true,
    error: false,
    people: [],
    rooms: [],
    content: [],
    agencies: [],
    countries: [],
    selectedCountry: null,
  });

  useEffect(() => {
    const currentSearch = searchParams.toString();
    if (currentSearch === lastPushedSearchRef.current) return;
    lastPushedSearchRef.current = currentSearch;
    setQueryInput(urlQuery);
    setActiveType(urlType);
  }, [searchParams, urlQuery, urlType]);

  const updateUrlParams = useCallback(
    (nextQ, nextType) => {
      const normalizedType = normalizeSearchType(nextType);
      const trimmedQ = String(nextQ || '');
      const nextParams = new URLSearchParams();
      if (trimmedQ.trim()) {
        nextParams.set('q', trimmedQ.trim());
      }
      if (normalizedType !== 'all') {
        nextParams.set('type', normalizedType);
      }
      const nextSearch = nextParams.toString();
      if (nextSearch !== lastPushedSearchRef.current) {
        lastPushedSearchRef.current = nextSearch;
        setSearchParams(nextParams, { replace: true });
      }
    },
    [setSearchParams]
  );

  useEffect(() => {
    let active = true;
    const trimmed = queryInput.trim();

    const timer = setTimeout(async () => {
      updateUrlParams(trimmed, activeType);

      setState((prev) => ({ ...prev, loading: true, error: false }));

      try {
        const wantAll = activeType === 'all';
        const wantPeople = wantAll || activeType === 'people';
        const wantRooms = wantAll || activeType === 'rooms';
        const wantContent = wantAll || activeType === 'content';
        const wantAgencies = wantAll || activeType === 'agencies';
        const wantCountry = wantAll || activeType === 'country';

        let countrySuggestions = [];
        let matchedCountry = null;

        if (wantCountry) {
          if (trimmed) {
            countrySuggestions = await suggestHomeCountries(trimmed);
            if (countrySuggestions.length === 0) {
              const all = await getAllCountries();
              const lower = trimmed.toLowerCase();
              countrySuggestions = all
                .filter(
                  (c) =>
                    c.name?.toLowerCase().includes(lower) ||
                    c.nameAr?.toLowerCase().includes(lower) ||
                    c.code?.toLowerCase() === lower
                )
                .slice(0, 14);
            }
            matchedCountry =
              countrySuggestions.find(
                (c) =>
                  c.name?.toLowerCase() === trimmed.toLowerCase() ||
                  c.code?.toLowerCase() === trimmed.toLowerCase() ||
                  (c.nameAr && c.nameAr.toLowerCase() === trimmed.toLowerCase())
              ) || (countrySuggestions.length === 1 && trimmed.length >= 3 ? countrySuggestions[0] : null);
          } else {
            const all = await getAllCountries();
            countrySuggestions = pickQuickCountries(all);
          }
        }

        const [peopleRes, countryPeopleRes, roomsRes, contentRes, agenciesRes] =
          await Promise.allSettled([
            wantPeople ? findHomePeople(trimmed || null, null) : Promise.resolve([]),
            activeType === 'country' && matchedCountry
              ? findHomePeople(null, matchedCountry.code)
              : Promise.resolve([]),
            wantRooms ? findHomeRooms(trimmed) : Promise.resolve([]),
            wantContent && trimmed ? findHomeContent(trimmed) : Promise.resolve([]),
            wantAgencies ? findHomeAgencies(trimmed) : Promise.resolve([]),
          ]);

        if (!active) return;

        const peopleList =
          activeType === 'country'
            ? countryPeopleRes.status === 'fulfilled' && Array.isArray(countryPeopleRes.value)
              ? countryPeopleRes.value
              : []
            : peopleRes.status === 'fulfilled' && Array.isArray(peopleRes.value)
              ? peopleRes.value
              : [];

        const roomsList =
          roomsRes.status === 'fulfilled' && Array.isArray(roomsRes.value) ? roomsRes.value : [];
        const contentList =
          contentRes.status === 'fulfilled' && Array.isArray(contentRes.value)
            ? contentRes.value
            : [];
        const agenciesList =
          agenciesRes.status === 'fulfilled' && Array.isArray(agenciesRes.value)
            ? agenciesRes.value
            : [];

        const coreFailed =
          (activeType === 'people' && peopleRes.status === 'rejected') ||
          (activeType === 'country' && matchedCountry && countryPeopleRes.status === 'rejected') ||
          (activeType === 'rooms' && roomsRes.status === 'rejected') ||
          (activeType === 'content' && trimmed && contentRes.status === 'rejected');

        setState({
          loading: false,
          error: Boolean(coreFailed),
          people: peopleList,
          rooms: roomsList,
          content: contentList,
          agencies: agenciesList,
          countries: countrySuggestions.slice(0, 16),
          selectedCountry: matchedCountry,
        });
      } catch {
        if (!active) return;
        setState((prev) => ({ ...prev, loading: false, error: true }));
      }
    }, 240);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [queryInput, activeType, refreshTick, updateUrlParams]);

  const categories = useMemo(
    () => [
      {
        key: 'all',
        icon: Sparkles,
        label: t('phase21.search.tab_all', { defaultValue: 'All' }),
      },
      {
        key: 'people',
        icon: Users,
        label: t('feed_moments.discovery.cat_people', { defaultValue: 'People' }),
      },
      {
        key: 'rooms',
        icon: Mic,
        label: t('feed_moments.discovery.cat_rooms', { defaultValue: 'Rooms' }),
      },
      {
        key: 'content',
        icon: FileText,
        label: t('feed_moments.discovery.cat_content', { defaultValue: 'Posts & Hashtags' }),
      },
      {
        key: 'agencies',
        icon: Building2,
        label: t('phase21.search.tab_agencies', { defaultValue: 'Agencies' }),
      },
      {
        key: 'country',
        icon: Globe2,
        label: t('feed_moments.discovery.cat_country', { defaultValue: 'By Country' }),
      },
    ],
    [t]
  );

  const handleTypeSelect = (nextType) => {
    setActiveType(nextType);
    updateUrlParams(queryInput, nextType);
  };

  const handleCountryClick = (country) => {
    const label = country?.name || country?.code || '';
    setQueryInput(label);
    setActiveType('country');
    updateUrlParams(label, 'country');
  };

  const handleCopyAgencyCode = async (code) => {
    if (!code) return;
    try {
      await navigator.clipboard?.writeText(String(code));
      setCopiedCode(code);
      toast({
        title: t('phase21.search.agency_code_copied', {
          defaultValue: 'Agency code copied',
        }),
      });
      setTimeout(() => setCopiedCode((curr) => (curr === code ? null : curr)), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleClearSearch = () => {
    setQueryInput('');
    updateUrlParams('', activeType);
    searchInputRef.current?.focus();
  };

  const showPeopleSection =
    activeType === 'all' || activeType === 'people' || activeType === 'country';
  const showRoomsSection = activeType === 'all' || activeType === 'rooms';
  const showContentSection = activeType === 'all' || activeType === 'content';
  const showAgenciesSection = activeType === 'all' || activeType === 'agencies';
  const showCountriesSection = activeType === 'all' || activeType === 'country';

  const totalResults =
    (showPeopleSection ? state.people.length : 0) +
    (showRoomsSection ? state.rooms.length : 0) +
    (showContentSection ? state.content.length : 0) +
    (showAgenciesSection ? state.agencies.length : 0);

  const hasAnyResults = totalResults > 0 || (activeType === 'country' && state.countries.length > 0);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-[100dvh] bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 pb-20 md:pb-12"
    >
      <AppHeader onOpenSearch={() => searchInputRef.current?.focus()} />

      <main className="mx-auto w-full max-w-5xl px-3 sm:px-6 pt-5 space-y-6">
        {/* Hero Search Box + Category Tabs */}
        <section className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                {t('phase21.search.page_title', { defaultValue: 'Explore & Search Famo' })}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                {t('phase21.search.page_subtitle', {
                  defaultValue:
                    'Find people, live voice rooms, posts, #hashtags, verified agencies, and members by country.',
                })}
              </p>
            </div>
            {!state.loading && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800 dark:border-cyan-800/60 dark:bg-cyan-950/50 dark:text-cyan-200">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                {t('phase21.search.results_count', {
                  count: totalResults,
                  defaultValue: `${totalResults} results`,
                })}
              </span>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateUrlParams(queryInput, activeType);
              setRefreshTick((v) => v + 1);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1 flex items-center rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 focus-within:border-cyan-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-cyan-500/20 dark:border-slate-700 dark:bg-slate-950/70 dark:focus-within:border-cyan-400 dark:focus-within:bg-slate-950">
              <Search
                className="h-5 w-5 shrink-0 text-slate-400 dark:text-slate-500 me-2.5"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                aria-label={t('feed_moments.discovery.search_aria', {
                  defaultValue: 'Search input',
                })}
                placeholder={t('phase21.search.input_placeholder', {
                  defaultValue: 'Search names, IDs, room titles, #hashtags, agencies, or countries...',
                })}
                className="w-full min-w-0 bg-transparent text-base sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              {queryInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label={t('feed_moments.discovery.clear_search', {
                    defaultValue: 'Clear search',
                  })}
                  className="ms-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <Button
              type="submit"
              className="h-11 rounded-2xl bg-gradient-to-r from-cyan-600 to-teal-600 px-6 font-bold text-white shadow-sm hover:opacity-95 dark:from-cyan-500 dark:to-teal-500 dark:text-slate-950"
            >
              <Search className="h-4 w-4 me-2" aria-hidden="true" />
              {t('phase21.search.search_btn', { defaultValue: 'Search' })}
            </Button>
          </form>

          {/* Category Filter Chips */}
          <div
            role="tablist"
            aria-label={t('feed_moments.discovery.category_aria', {
              defaultValue: 'Search category',
            })}
            className="flex flex-wrap items-center gap-2"
          >
            {categories.map((cat) => {
              const Icon = cat.icon;
              const selected = activeType === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => handleTypeSelect(cat.key)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white shadow-xs dark:border-cyan-400 dark:bg-cyan-400 dark:text-slate-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Country Quick Pills */}
        {showCountriesSection && state.countries.length > 0 && (
          <section className="rounded-3xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {t('phase21.search.countries_heading', {
                    defaultValue: 'Quick Country Filters',
                  })}
                </h2>
              </div>
              {state.selectedCountry && (
                <span className="rounded-full bg-cyan-100 px-2.5 py-0.5 text-xs font-bold text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200">
                  {state.selectedCountry.name}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {state.countries.map((country) => {
                const isSelected = state.selectedCountry?.code === country.code;
                return (
                  <button
                    key={country.code}
                    type="button"
                    onClick={() => handleCountryClick(country)}
                    aria-pressed={isSelected}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? 'border-cyan-600 bg-cyan-600 text-white dark:border-cyan-400 dark:bg-cyan-400 dark:text-slate-950'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-cyan-300 hover:bg-cyan-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {country.flagUrl && (
                      <img
                        src={country.flagUrl}
                        alt=""
                        className="h-3.5 w-5 rounded-xs object-cover"
                        loading="lazy"
                      />
                    )}
                    <span>{country.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Loading State */}
        {state.loading ? (
          <section
            role="status"
            aria-live="polite"
            className="flex flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white py-16 px-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <Loader2 className="h-8 w-8 animate-spin text-cyan-600 dark:text-cyan-400" />
            <p className="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
              {t('feed_moments.discovery.finding_connections', {
                defaultValue: 'Searching Famo…',
              })}
            </p>
          </section>
        ) : state.error ? (
          <section
            role="status"
            className="flex flex-col items-center justify-center rounded-3xl border border-rose-200 bg-white py-14 px-4 text-center shadow-xs dark:border-rose-900/50 dark:bg-slate-900 space-y-3"
          >
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              {t('feed_moments.discovery.search_unavailable', {
                defaultValue: 'Search is temporarily unavailable.',
              })}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRefreshTick((v) => v + 1)}
              className="rounded-full gap-2"
            >
              <RefreshCw className="h-4 w-4" />
              {t('feed_moments.discovery.retry', { defaultValue: 'Try again' })}
            </Button>
          </section>
        ) : !hasAnyResults ? (
          <section className="flex flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white py-16 px-4 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Search className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {activeType === 'content' && !queryInput.trim()
                  ? t('phase21.search.content_prompt_title', {
                      defaultValue: 'Type a keyword or #hashtag to search posts',
                    })
                  : activeType === 'country' && !state.selectedCountry
                    ? t('feed_moments.discovery.choose_country', {
                        defaultValue: 'Type a country name or code to discover members there.',
                      })
                    : t('feed_moments.discovery.no_matches', {
                        defaultValue: 'No matches found yet.',
                      })}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                {t('phase21.search.empty_hint', {
                  defaultValue:
                    'Try another keyword, switch to All categories, or pick a country quick filter.',
                })}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {queryInput && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClearSearch}
                  className="rounded-full"
                >
                  {t('feed_moments.discovery.clear_search', { defaultValue: 'Clear search' })}
                </Button>
              )}
              {activeType !== 'all' && (
                <Button
                  type="button"
                  onClick={() => handleTypeSelect('all')}
                  className="rounded-full bg-cyan-600 text-white hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950"
                >
                  {t('phase21.search.view_all_categories', { defaultValue: 'Browse All Categories' })}
                </Button>
              )}
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            {/* People Results */}
            {showPeopleSection && state.people.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-slate-100">
                    <Users className="h-4 w-4 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                    <span>
                      {state.selectedCountry && activeType === 'country'
                        ? t('phase21.search.people_in_country', {
                            country: state.selectedCountry.name,
                            defaultValue: `People in ${state.selectedCountry.name}`,
                          })
                        : t('feed_moments.discovery.cat_people', { defaultValue: 'People' })}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {state.people.length}
                    </span>
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {state.people.map((person) => (
                    <div
                      key={person.profile_id}
                      className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition hover:border-cyan-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-700/70"
                    >
                      <ProfileIdentity
                        profile={{
                          profile_id: person.profile_id,
                          name: person.name,
                          avatar_url: person.avatar_url,
                          last_seen: person.last_seen,
                        }}
                      >
                        <Link
                          to={`/user/${person.profile_id}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-600 hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                          aria-label={person.name || String(person.profile_id)}
                        >
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </ProfileIdentity>
                      {(person.country_code || person.living_in || person.age) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          {person.country_code && <CountryDisplay code={person.country_code} />}
                          {!person.country_code && person.living_in && (
                            <span>{person.living_in}</span>
                          )}
                          {person.age && (
                            <span className="ms-auto rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {t('phase21.search.age_years', {
                                age: person.age,
                                defaultValue: `${person.age}y`,
                              })}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Active Voice Rooms */}
            {showRoomsSection && state.rooms.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-slate-100">
                    <Mic className="h-4 w-4 text-sky-600 dark:text-cyan-400" aria-hidden="true" />
                    <span>
                      {t('phase21.search.active_rooms_heading', {
                        defaultValue: 'Active Voice Rooms',
                      })}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {state.rooms.length}
                    </span>
                  </h2>
                  <Link
                    to="/rooms"
                    className="inline-flex items-center gap-1 text-xs font-bold text-cyan-700 hover:underline dark:text-cyan-400"
                  >
                    {t('feed_moments.discovery.explore_all_rooms', {
                      defaultValue: 'Explore all rooms',
                    })}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {state.rooms.map((room) => (
                    <Link
                      key={room.id}
                      to={`/rooms/${room.id}`}
                      className="group flex items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition hover:border-sky-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-600/70"
                    >
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-rose-500 to-purple-600 text-white flex items-center justify-center">
                        {room.avatar_url ? (
                          <img
                            src={room.avatar_url}
                            alt={room.title || ''}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <Mic className="h-5 w-5" aria-hidden="true" />
                        )}
                        {room.is_locked && (
                          <span className="absolute bottom-0.5 end-0.5 rounded-full bg-slate-900/80 p-0.5 text-amber-300">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900 group-hover:text-sky-700 dark:text-slate-100 dark:group-hover:text-cyan-300">
                          {room.title || t('feed_moments.discovery.famo_room', { defaultValue: 'Famo Room' })}
                        </p>
                        {room.topic && (
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            {room.topic}
                          </p>
                        )}
                        {room.public_room_id != null && (
                          <p className="mt-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                            {t('feed_moments.discovery.room_id_label', {
                              id: room.public_room_id,
                              defaultValue: `ID ${room.public_room_id}`,
                            })}
                          </p>
                        )}
                      </div>
                      <ArrowUpRight
                        className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-sky-600 dark:group-hover:text-cyan-300"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Posts & Hashtags */}
            {showContentSection && state.content.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-slate-100">
                    <FileText className="h-4 w-4 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                    <span>
                      {t('feed_moments.discovery.cat_content', { defaultValue: 'Posts & Hashtags' })}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {state.content.length}
                    </span>
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {state.content.map((post) => (
                    <Link
                      key={post.id}
                      to={`/post/${post.id}`}
                      className="group flex items-start justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition hover:border-teal-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-700/70"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <img
                          src={
                            post.business_page
                              ? resolveBusinessLogoUrl(post.business_page.logo_url)
                              : post.profiles?.avatar_url || '/default-avatar.svg'
                          }
                          alt=""
                          className={`h-10 w-10 shrink-0 object-cover border border-slate-200 dark:border-slate-700 ${post.business_page ? 'rounded-xl' : 'rounded-full'}`}
                          loading="lazy"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                              {post.business_page?.name ||
                                post.profiles?.name ||
                                t('feed_moments.common.famo_member', { defaultValue: 'Famo Member' })}
                            </span>
                            {post.type === 'video' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                                <Video className="h-3 w-3" aria-hidden="true" />
                                {t('phase21.search.post_type_video', { defaultValue: 'Video' })}
                              </span>
                            )}
                          </div>
                          <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            {String(
                              post.caption ||
                                t('feed_moments.discovery.post_fallback', {
                                  defaultValue: 'Community post',
                                })
                            )}
                          </p>
                        </div>
                      </div>
                      <ArrowUpRight
                        className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-teal-600 dark:group-hover:text-teal-400"
                        aria-hidden="true"
                      />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Agencies */}
            {showAgenciesSection && state.agencies.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900 dark:text-slate-100">
                    <Building2
                      className="h-4 w-4 text-purple-600 dark:text-purple-400"
                      aria-hidden="true"
                    />
                    <span>
                      {t('phase21.search.agencies_heading', {
                        defaultValue: 'Verified Agencies & Families',
                      })}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {state.agencies.length}
                    </span>
                  </h2>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {state.agencies.map((agency) => {
                    const track = getAgencyTrackMeta(agency, t);
                    const TrackIcon = track.Icon;
                    const isCopied = copiedCode && copiedCode === agency.agency_code;
                    return (
                      <div
                        key={agency.id}
                        className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex items-start gap-3">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 flex items-center justify-center dark:border-slate-700 dark:bg-slate-800">
                            {agency.logo_url ? (
                              <img
                                src={agency.logo_url}
                                alt={agency.name || ''}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <Building2 className="h-5 w-5 text-slate-500 dark:text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">
                              {agency.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${track.badgeClass}`}
                              >
                                <TrackIcon className="h-3 w-3" aria-hidden="true" />
                                {track.label}
                              </span>
                              {agency.members_count != null && (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                  {t('phase21.search.agency_members', {
                                    count: Number(agency.members_count || 0),
                                    defaultValue: `${Number(agency.members_count || 0)} members`,
                                  })}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {agency.tagline && (
                          <p className="line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
                            {agency.tagline}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            {agency.country_code && <CountryDisplay code={agency.country_code} />}
                            {agency.agency_code && (
                              <button
                                type="button"
                                onClick={() => handleCopyAgencyCode(agency.agency_code)}
                                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                {isCopied ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{agency.agency_code}</span>
                              </button>
                            )}
                          </div>

                          <Link
                            to={
                              track.key === 'ad_agency' || track.key === 'hybrid'
                                ? '/ads'
                                : '/profile?space=family-hq'
                            }
                            className="inline-flex items-center gap-1 text-xs font-bold text-cyan-700 hover:underline dark:text-cyan-400"
                          >
                            <span>
                              {track.key === 'ad_agency' || track.key === 'hybrid'
                                ? t('phase21.search.open_ads_hub', { defaultValue: 'Ads Hub' })
                                : t('phase21.search.open_family_hub', { defaultValue: 'Family Hub' })}
                            </span>
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
