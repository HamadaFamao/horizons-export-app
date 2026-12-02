import React, { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import { useReducedMotion } from 'framer-motion';
import {
  ArrowUpRight,
  ChevronRight,
  Flame,
  Mic,
  Search,
  X,
  Pause,
  Play,
  Compass,
} from 'lucide-react';
import ProfileIdentity from '@/components/ProfileIdentity';
import {
  findHomePeople,
  findHomeRooms,
  findHomeContent,
  suggestHomeCountries,
} from '@/lib/homeApi';
import useHomeBreakingMoments from './useHomeBreakingMoments';

const NO_MOMENTS = [];

export function LiveRibbon({
  moments = NO_MOMENTS,
  managedItems = NO_MOMENTS,
  preview = false,
  onSelect,
}) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [visible, setVisible] = useState(!document.hidden);

  const breaking = useHomeBreakingMoments(
    moments,
    paused || interacting || !visible
  );

  const defaults = [
    {
      id: 'crush',
      title: t('crush.home_shelf.ribbon_cta'),
      href: '/crush',
      icon: Flame,
    },
    {
      id: 'rooms',
      title: t('feed_moments.discovery.default_rooms_ribbon'),
      href: '/rooms',
      icon: Mic,
    },
  ];

  const items = managedItems.length ? managedItems : defaults;
  const item = breaking || items[index % items.length];
  const Icon = item.icon || Compass;

  useEffect(() => {
    const change = () => {
      setVisible(!document.hidden);
    };
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);

  useEffect(() => {
    if (reduced || paused || interacting || !visible) return undefined;
    const timer = setInterval(() => {
      setIndex((v) => v + 1);
    }, 8000);
    return () => clearInterval(timer);
  }, [reduced, paused, interacting, visible]);

  return (
    <section
      className="home-ribbon"
      dir={isRtl ? 'rtl' : 'ltr'}
      data-motion={
        reduced || paused
          ? 'off'
          : interacting || !visible
            ? 'paused'
            : 'running'
      }
      aria-label={t('feed_moments.discovery.ribbon_aria')}
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocusCapture={() => setInteracting(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setInteracting(false);
      }}
      onTouchStart={(event) => {
        if (!event.target.closest('button')) setPaused(true);
      }}
    >
      <span className="home-ribbon__label">
        FAMO <span>{t('feed_moments.discovery.moments_badge')}</span>
      </span>
      <div className="home-ribbon__window">
        <Link
          key={item.id}
          className="home-ribbon__moment"
          to={item.href}
          onClick={
            preview
              ? (event) => {
                  event.preventDefault();
                  onSelect?.(item.id);
                }
              : undefined
          }
        >
          <Icon size={16} />
          <span>{item.title}</span>
          <ArrowUpRight size={16} />
        </Link>
      </div>
      {!reduced && (
        <button
          type="button"
          className="home-icon"
          onClick={() => setPaused((v) => !v)}
          aria-label={
            paused
              ? t('feed_moments.discovery.resume_moments')
              : t('feed_moments.discovery.pause_moments')
          }
        >
          {paused ? <Play size={14} /> : <Pause size={14} />}
        </button>
      )}
      <button
        type="button"
        className="home-icon"
        aria-label={t('feed_moments.discovery.next_moment')}
        onClick={() => {
          setPaused(true);
          setIndex((v) => v + 1);
        }}
      >
        <ChevronRight size={17} />
      </button>
    </section>
  );
}

export { default as DiscoveryModule } from './HomeCarousel';

export function HomeSearch({ open, onOpenChange }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const searchInput = useRef(null);
  const [countries, setCountries] = useState([]);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('people');
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState({ loading: false, rows: [], error: false });

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setCountries([]);
    setState({ loading: true, rows: [], error: false });
    const timer = setTimeout(async () => {
      try {
        const suggestions =
          type === 'country' ? await suggestHomeCountries(query) : [];
        const exactCountry = suggestions.find(
          (c) =>
            c.name.toLowerCase() === query.trim().toLowerCase() ||
            c.code.toLowerCase() === query.trim().toLowerCase()
        );
        const rows = await (type === 'people'
          ? findHomePeople(query.trim())
          : type === 'country'
            ? exactCountry
              ? findHomePeople(null, exactCountry.code)
              : []
            : type === 'content'
              ? findHomeContent(query)
              : findHomeRooms(query));
        if (active) {
          setCountries(suggestions);
          setState({ loading: false, rows, error: false });
        }
      } catch {
        if (active) setState({ loading: false, rows: [], error: true });
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, type, retry]);

  const categoryLabels = {
    people: t('feed_moments.discovery.cat_people'),
    country: t('feed_moments.discovery.cat_country'),
    content: t('feed_moments.discovery.cat_content'),
    rooms: t('feed_moments.discovery.cat_rooms'),
  };

  const placeholderText =
    type === 'country'
      ? t('feed_moments.discovery.placeholder_country')
      : type === 'content'
        ? t('feed_moments.discovery.placeholder_content')
        : type === 'rooms'
          ? t('feed_moments.discovery.placeholder_rooms')
          : t('feed_moments.discovery.placeholder_people');

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="home-search-overlay" />
        <Dialog.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchInput.current?.focus();
          }}
          className="home-search"
          style={{ display: 'block', overflowY: 'auto' }}
          dir={isRtl ? 'rtl' : 'ltr'}
        >
          <div className="home-search__heading">
            <div>
              <Dialog.Title>
                {t('feed_moments.discovery.search_title')}
              </Dialog.Title>
              <Dialog.Description>
                {t('feed_moments.discovery.search_description')}
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="home-icon"
              aria-label={t('feed_moments.discovery.close_search')}
            >
              <X />
            </Dialog.Close>
          </div>
          <label className="home-search__input">
            <Search size={20} className="home-search__input-icon" aria-hidden="true" />
            <input
              ref={searchInput}
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={t('feed_moments.discovery.search_aria')}
              placeholder={placeholderText}
            />
            {query ? (
              <button
                type="button"
                className="home-search__clear"
                onClick={() => {
                  setQuery('');
                  searchInput.current?.focus();
                }}
                aria-label={t('feed_moments.discovery.clear_search', {
                  defaultValue: t('s2.roomsLobby.clearSearchAria'),
                })}
              >
                <X size={16} aria-hidden="true" />
              </button>
            ) : null}
          </label>
          <div
            style={{ flexWrap: 'wrap' }}
            className="home-search__types"
            aria-label={t('feed_moments.discovery.category_aria')}
          >
            {['people', 'country', 'content', 'rooms'].map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={type === value}
                onClick={() => setType(value)}
              >
                {value === 'rooms' ? <Mic size={17} /> : <Search size={17} />}{' '}
                {categoryLabels[value]}
              </button>
            ))}
          </div>
          {type === 'country' && countries.length > 0 && (
            <div
              className="home-search__countries"
              aria-label={t('feed_moments.discovery.country_suggestions_aria')}
            >
              {countries.map((c) => (
                <button
                  type="button"
                  className="home-search__country-chip"
                  key={c.code}
                  onClick={() => setQuery(c.name)}
                  aria-pressed={query === c.name}
                >
                  {c.name}
                </button>
              ))}
            </div>
          )}
          <div className="home-search__results" aria-busy={state.loading}>
            {state.loading ? (
              <p role="status">
                {t('feed_moments.discovery.finding_connections')}
              </p>
            ) : state.error ? (
              <div role="status">
                <p>{t('feed_moments.discovery.search_unavailable')}</p>
                <button
                  type="button"
                  className="home-search__retry"
                  onClick={() => setRetry((v) => v + 1)}
                >
                  {t('feed_moments.discovery.retry')}
                </button>
              </div>
            ) : state.rows.length ? (
              state.rows.map((row) =>
                type === 'people' || type === 'country' ? (
                  <ProfileIdentity
                    key={row.profile_id}
                    profile={{
                      name: row.name,
                      profile_id: row.profile_id,
                      avatar_url: row.avatar_url,
                    }}
                    compact
                  />
                ) : type === 'content' ? (
                  <Link
                    key={row.id}
                    to={`/post/${row.id}`}
                    onClick={() => onOpenChange(false)}
                  >
                    <span>
                      <strong>
                        {row.business_page?.name ||
                          row.profiles?.name ||
                          t('feed_moments.common.famo_member')}
                      </strong>
                      <br />
                      {String(
                        row.caption || t('feed_moments.discovery.post_fallback')
                      ).slice(0, 180)}
                    </span>
                    <ArrowUpRight size={17} />
                  </Link>
                ) : (
                  <Link
                    key={row.id}
                    to={`/rooms/${row.id}`}
                    onClick={() => onOpenChange(false)}
                  >
                    <Mic size={19} />
                    <span>
                      {row.title || t('feed_moments.discovery.famo_room')}
                      {row.public_room_id != null && (
                        <small style={{ display: 'block' }}>
                          {t('feed_moments.discovery.room_id_label', {
                            id: row.public_room_id,
                          })}
                        </small>
                      )}
                    </span>
                    <ArrowUpRight size={17} />
                  </Link>
                )
              )
            ) : (
              <p>
                {type === 'country' && countries.length
                  ? t('feed_moments.discovery.choose_country')
                  : t('feed_moments.discovery.no_matches')}
              </p>
            )}
          </div>
          {type === 'rooms' && (
            <Link
              className="home-search__more"
              to="/rooms"
              onClick={() => onOpenChange(false)}
            >
              {t('feed_moments.discovery.explore_all_rooms')}
              <ArrowUpRight size={16} />
            </Link>
          )}
          <Link
            to={(() => {
              const params = new URLSearchParams();
              if (query.trim()) params.set('q', query.trim());
              if (type) params.set('type', type);
              const qs = params.toString();
              return qs ? `/search?${qs}` : '/search';
            })()}
            onClick={() => onOpenChange(false)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-600 to-teal-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:opacity-95 dark:from-cyan-500 dark:to-teal-500 dark:text-slate-950"
          >
            <Search size={16} aria-hidden="true" />
            <span>
              {t('phase21.search.view_full_page', {
                defaultValue: 'View Full Search Page',
              })}
            </span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
