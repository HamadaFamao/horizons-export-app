import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Crown,
  Gamepad2,
  Shuffle,
  Trophy,
  Users,
} from 'lucide-react';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import RaceGameIcon from '@/components/games/RaceGameIcon';
import LudoGameIcon from '@/components/games/LudoGameIcon';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
import SlotGameIcon from '@/components/games/SlotGameIcon';
import CrackGameIcon from '@/components/games/CrackGameIcon';
import './home-games-shelf.css';

const GAME_ENTRY_META = {
  spin: {
    to: '/games?game=spin',
    themeClass: 'home-games-card--spin',
    orbClass: '',
    titleKey: 's2.gamesLobby.spinName',
    defaultTitle: 'Spin Wheel',
    descKey: 'phase10.homeShelf.spinCardDesc',
    defaultDesc: 'Spin the prize wheel & win the pot',
    isArcade: true,
  },
  race: {
    to: '/games?game=race',
    themeClass: 'home-games-card--race',
    orbClass: '',
    titleKey: 's2.gamesLobby.raceName',
    defaultTitle: 'Snakes and Ladders',
    descKey: 'phase10.homeShelf.raceCardDesc',
    defaultDesc: 'Roll dice, climb ladders & race to 100',
    isArcade: true,
  },
  ludo: {
    to: '/games?game=ludo',
    themeClass: 'home-games-card--ludo',
    orbClass: '',
    titleKey: 's2.gamesLobby.ludoName',
    defaultTitle: 'Ludo Game',
    descKey: 'phase10.homeShelf.ludoCardDesc',
    defaultDesc: 'Classic & Flash Ludo with 2v2 teams',
    isArcade: true,
  },
  trivia: {
    to: '/games?game=trivia',
    themeClass: 'home-games-card--trivia',
    orbClass: 'home-games-icon-orb--trivia',
    emoji: '🕵️‍♀️',
    titleKey: 's2.gamesLobby.triviaName',
    defaultTitle: 'Dash Quiz',
    descKey: 'phase10.homeShelf.triviaCardDesc',
    defaultDesc: 'Fast live quiz battles in rooms',
    isArcade: true,
  },
  slots: {
    to: '/games?game=slots',
    themeClass: 'home-games-card--slots',
    orbClass: 'home-games-icon-orb--slots',
    titleKey: 's2.gamesLobby.slotsName',
    defaultTitle: 'Slot Machine',
    descKey: 'phase10.homeShelf.slotsCardDesc',
    defaultDesc: 'Spin the 4×4 luxury reels & win coins or Bag gifts',
    isArcade: true,
  },
  crack: {
    to: '/games?game=crack',
    themeClass: 'home-games-card--crack',
    orbClass: 'home-games-icon-orb--crack',
    titleKey: 's2.gamesLobby.crackName',
    defaultTitle: 'Crack!',
    descKey: 'phase10.homeShelf.crackCardDesc',
    defaultDesc: 'Crack 12 royal eggs, unlock checkpoints & win Bag gifts',
    isArcade: true,
  },
};

function rotateItems(items, seed) {
  if (!Array.isArray(items) || items.length < 2) return items || [];
  const shift = Math.abs(Number(seed) || 0) % items.length;
  return shift ? [...items.slice(shift), ...items.slice(0, shift)] : items;
}

function renderCoverArtwork(kind) {
  if (kind === 'spin' || kind === 'round-spin') {
    return (
      <svg
        data-testid={`home-games-cover-art-${kind}`}
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle cx="100" cy="84" r="78" fill="none" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="6 6" />
        <circle cx="100" cy="84" r="52" fill="none" stroke="#fde68a" strokeWidth="1.1" />
        {Array.from({ length: 8 }, (_, idx) => {
          const rad = (idx * Math.PI) / 4;
          return (
            <line
              key={idx}
              x1="100"
              y1="84"
              x2={100 + Math.cos(rad) * 78}
              y2={84 + Math.sin(rad) * 78}
              stroke="#fbbf24"
              strokeWidth="1"
            />
          );
        })}
      </svg>
    );
  }

  if (kind === 'race' || kind === 'round-race') {
    return (
      <svg
        data-testid={`home-games-cover-art-${kind}`}
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        {Array.from({ length: 5 }, (_, r) =>
          Array.from({ length: 5 }, (_, c) =>
            (r + c) % 2 === 0 ? (
              <rect key={`${r}-${c}`} x={c * 40} y={r * 40} width="40" height="40" fill="#10b981" />
            ) : null
          )
        )}
        <g stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round">
          <line x1="30" y1="168" x2="84" y2="48" />
          <line x1="44" y1="174" x2="98" y2="54" />
          <line x1="35" y1="145" x2="49" y2="151" />
          <line x1="51" y1="109" x2="65" y2="115" />
          <line x1="67" y1="73" x2="81" y2="79" />
        </g>
      </svg>
    );
  }

  if (kind === 'ludo' || kind === 'round-ludo') {
    return (
      <svg
        data-testid={`home-games-cover-art-${kind}`}
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        <rect x="14" y="14" width="64" height="64" rx="14" fill="#fb7185" />
        <rect x="122" y="14" width="64" height="64" rx="14" fill="#38bdf8" />
        <rect x="14" y="122" width="64" height="64" rx="14" fill="#34d399" />
        <rect x="122" y="122" width="64" height="64" rx="14" fill="#fbbf24" />
        <path d="M100 18 L100 182 M18 100 L182 100" stroke="#ffffff" strokeWidth="2" strokeDasharray="5 5" />
      </svg>
    );
  }

  if (kind === 'trivia') {
    return (
      <svg
        data-testid="home-games-cover-art-trivia"
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle cx="100" cy="86" r="74" fill="none" stroke="#a78bfa" strokeWidth="1.5" strokeDasharray="5 7" />
        <circle cx="100" cy="86" r="48" fill="none" stroke="#c4b5fd" strokeWidth="1.2" />
        <polygon points="100,24 108,42 128,44 113,57 117,76 100,66 83,76 87,57 72,44 92,42" fill="#c084fc" opacity="0.45" />
      </svg>
    );
  }

  if (kind === 'slots') {
    return (
      <svg
        data-testid="home-games-cover-art-slots"
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        {Array.from({ length: 4 }, (_, col) =>
          Array.from({ length: 4 }, (_, row) => (
            <rect
              key={`${row}-${col}`}
              x={20 + col * 42}
              y={24 + row * 39}
              width="34"
              height="33"
              rx="6"
              fill={col % 2 === 0 ? '#fb923c' : '#fde047'}
              opacity="0.45"
            />
          ))
        )}
        <line x1="14" y1="40.5" x2="186" y2="40.5" stroke="#fed7aa" strokeWidth="1.2" strokeDasharray="5 4" />
        <line x1="14" y1="79.5" x2="186" y2="79.5" stroke="#fde047" strokeWidth="1.6" strokeDasharray="6 4" />
        <line x1="14" y1="118.5" x2="186" y2="118.5" stroke="#fde047" strokeWidth="1.6" strokeDasharray="6 4" />
        <line x1="14" y1="157.5" x2="186" y2="157.5" stroke="#fed7aa" strokeWidth="1.2" strokeDasharray="5 4" />
      </svg>
    );
  }

  if (kind === 'crack') {
    return (
      <svg
        data-testid="home-games-cover-art-crack"
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        <polygon points="100,12 182,86 100,188 18,86" fill="none" stroke="#facc15" strokeWidth="1.8" />
        <circle cx="100" cy="86" r="64" fill="none" stroke="#fde047" strokeWidth="1.2" strokeDasharray="7 6" />
        <polyline points="42,74 78,94 64,122 108,144" fill="none" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (kind === 'quick_join') {
    return (
      <svg
        data-testid="home-games-cover-art-quick_join"
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        <path d="M18 66 Q72 28 118 82 T186 72" fill="none" stroke="#22d3ee" strokeWidth="2.4" />
        <path d="M18 116 Q78 156 124 102 T186 116" fill="none" stroke="#67e8f9" strokeWidth="2" strokeDasharray="6 5" />
        <circle cx="100" cy="86" r="62" fill="none" stroke="#22d3ee" strokeWidth="1.2" />
      </svg>
    );
  }

  if (kind === 'friends') {
    return (
      <svg
        data-testid="home-games-cover-art-friends"
        aria-hidden="true"
        viewBox="0 0 200 200"
        className="home-games-card__art"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle cx="80" cy="84" r="52" fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeDasharray="6 6" />
        <circle cx="120" cy="84" r="52" fill="none" stroke="#c084fc" strokeWidth="1.8" />
      </svg>
    );
  }

  return (
    <svg
      data-testid="home-games-cover-art-leader"
      aria-hidden="true"
      viewBox="0 0 200 200"
      className="home-games-card__art"
      preserveAspectRatio="xMidYMid slice"
    >
      <circle cx="100" cy="84" r="74" fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="5 6" />
      {Array.from({ length: 10 }, (_, idx) => {
        const rad = (idx * Math.PI) / 5;
        return (
          <line
            key={idx}
            x1="100"
            y1="84"
            x2={100 + Math.cos(rad) * 82}
            y2={84 + Math.sin(rad) * 82}
            stroke="#c084fc"
            strokeWidth="1"
          />
        );
      })}
    </svg>
  );
}

function renderRoomGameHeroIcon(game) {
  if (game === 'ludo') {
    return (
      <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
        <rect x="4" y="4" width="56" height="56" rx="14" fill="#1e1b4b" stroke="#fb7185" strokeWidth="3" />
        <rect x="9" y="9" width="21" height="21" rx="5" fill="#f43f5e" />
        <rect x="34" y="9" width="21" height="21" rx="5" fill="#10b981" />
        <rect x="9" y="34" width="21" height="21" rx="5" fill="#38bdf8" />
        <rect x="34" y="34" width="21" height="21" rx="5" fill="#f59e0b" />
        <circle cx="19.5" cy="19.5" r="4.5" fill="#ffffff" />
        <circle cx="44.5" cy="19.5" r="4.5" fill="#ffffff" />
        <circle cx="19.5" cy="44.5" r="4.5" fill="#ffffff" />
        <circle cx="44.5" cy="44.5" r="4.5" fill="#ffffff" />
        <polygon points="32,23 35,29 41,29.5 36.5,33.8 37.8,40 32,36.8 26.2,40 27.5,33.8 23,29.5 29,29" fill="#fde047" stroke="#0f172a" strokeWidth="1.2" />
      </svg>
    );
  }

  if (game === 'trivia') {
    return (
      <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="28" fill="#312e81" stroke="#a78bfa" strokeWidth="3" />
        <circle cx="32" cy="32" r="21" fill="none" stroke="#c4b5fd" strokeWidth="1.5" strokeDasharray="4 4" />
        <path
          d="M25 24.5c0-4.2 3.3-7 7.6-7 4.2 0 7.2 2.5 7.2 6.2 0 3-1.8 4.8-4.5 6.3-1.8 1-2.5 2-2.5 3.8v1.2h-4.6v-1.6c0-3 1.4-4.8 3.9-6.2 2-1.1 2.8-2 2.8-3.4 0-1.6-1.2-2.6-2.8-2.6-1.7 0-2.9 1.1-3.1 2.9z"
          fill="#fde047"
        />
        <circle cx="30.5" cy="43.5" r="3" fill="#fde047" />
        <circle cx="49" cy="15" r="3.2" fill="#38bdf8" />
        <circle cx="15" cy="48" r="2.6" fill="#f472b6" />
      </svg>
    );
  }

  if (game === 'slots') {
    return (
      <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
        <rect x="5" y="13" width="54" height="38" rx="11" fill="#431407" stroke="#fb923c" strokeWidth="3" />
        <rect x="11" y="19" width="12" height="26" rx="4" fill="#fffbeb" />
        <rect x="26" y="19" width="12" height="26" rx="4" fill="#fffbeb" />
        <rect x="41" y="19" width="12" height="26" rx="4" fill="#fffbeb" />
        <text x="17" y="38" textAnchor="middle" fontSize="17" fontWeight="900" fill="#dc2626">7</text>
        <text x="32" y="38" textAnchor="middle" fontSize="17" fontWeight="900" fill="#f59e0b">7</text>
        <text x="47" y="38" textAnchor="middle" fontSize="17" fontWeight="900" fill="#dc2626">7</text>
        <circle cx="32" cy="9" r="3.5" fill="#fde047" />
      </svg>
    );
  }

  return (
    <svg width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="27" fill="#422006" stroke="#facc15" strokeWidth="2.5" />
      <path d="M32 10 C43 10 50 24 50 37 C50 48 42 54 32 54 C22 54 14 48 14 37 C14 24 21 10 32 10 Z" fill="#facc15" stroke="#fef08a" strokeWidth="2" />
      <polyline points="20,31 28,37 25,43 34,39 39,46 46,35" fill="none" stroke="#78350f" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="48" cy="16" r="3.5" fill="#fde047" />
      <circle cx="15" cy="18" r="2.6" fill="#fef08a" />
    </svg>
  );
}

const MINI_GAME_ICONS = {
  spin: SpinWheelIcon,
  race: RaceGameIcon,
  ludo: LudoGameIcon,
  trivia: TriviaGameIcon,
  slots: SlotGameIcon,
  crack: CrackGameIcon,
};

function renderMiniGameIcon(gameKey) {
  const Icon = MINI_GAME_ICONS[gameKey] || SpinWheelIcon;
  return <Icon size={14} />;
}

export default function HomeGamesShelf({ items = [], seed = 0 }) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const railRef = useRef(null);
  const [railNav, setRailNav] = useState({ start: false, end: false });

  // Keep game entries, featured live rounds, and quick-join pinned ahead of rotating extras.
  const ordered = useMemo(() => {
    const pinned = [];
    const rest = [];
    for (const item of items || []) {
      if (!item || (item.kind === 'leader' && Number(item?.rank || 1) !== 1)) {
        continue;
      }
      if (
        item.kind === 'game_entry' ||
        item.kind === 'trivia_host' ||
        item.kind === 'round' ||
        item.kind === 'quick_join'
      ) {
        pinned.push(item);
      } else {
        rest.push(item);
      }
    }
    return [...pinned, ...rotateItems(rest, seed)];
  }, [items, seed]);

  const syncRailNav = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const max = Math.max(0, rail.scrollWidth - rail.clientWidth);
    if (max <= 8) {
      setRailNav({ start: false, end: false });
      return;
    }
    const left = Math.abs(rail.scrollLeft);
    setRailNav({
      start: left > 8,
      end: left < max - 8,
    });
  }, []);

  useEffect(() => {
    syncRailNav();
    const rail = railRef.current;
    if (!rail || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(syncRailNav);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [ordered.length, syncRailNav]);

  const scrollRail = (direction) => {
    const rail = railRef.current;
    if (!rail) return;
    const step = Math.max(200, Math.round(rail.clientWidth * 0.78));
    rail.scrollBy({
      left: (isRtl ? -direction : direction) * step,
      behavior: 'smooth',
    });
  };

  const renderCoverCta = (label, variant) => (
    <span className={`home-games-card__cta home-games-card__cta--${variant}`}>
      <span>{label}</span>
      {isRtl ? <ArrowLeft size={13} aria-hidden="true" /> : <ArrowRight size={13} aria-hidden="true" />}
    </span>
  );

  if (!ordered.length) return null;

  return (
    <section
      className="home-invitation home-invitation--games"
      aria-label={t('phase10.homeShelf.title', { defaultValue: 'Famo Games Arcade' })}
      data-testid="home-games-shelf"
    >
      <div className="home-invitation__heading">
        <div className="home-games-heading-badge">
          <span className="home-games-heading-icon" aria-hidden="true">
            <Gamepad2 size={18} />
          </span>
          <div>
            <h2>{t('phase10.homeShelf.title', { defaultValue: 'Famo Games Arcade' })}</h2>
            <p className="home-games-subtitle">
              {t('phase10.homeShelf.subtitle', {
                defaultValue: 'Spin Wheel, Snakes & Ladders, and Voice Room challenges — join now!',
              })}
            </p>
          </div>
        </div>
        <Link to="/games" className="home-games-see-all">
          {t('phase10.homeShelf.openArcade', { defaultValue: 'Open Arcade' })}
        </Link>
      </div>

      <div className="home-rail-wrap">
        {railNav.start ? (
          <button
            type="button"
            className="home-rail-arrow home-rail-arrow--start"
            onClick={() => scrollRail(-1)}
            aria-label={t('common.previous', { defaultValue: 'Previous' })}
          >
            {isRtl ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        ) : null}

        <div
          ref={railRef}
          className="home-carousel home-carousel--games"
          onScroll={syncRailNav}
        >
          {ordered.map((item) => {
            if (item.kind === 'game_entry') {
              const meta = GAME_ENTRY_META[item.game];
              if (!meta) return null;
              const openCount = Math.max(0, Number(item.open_count || 0));
              return (
                <Link
                  key={`game-entry-${item.game}`}
                  to={meta.to}
                  data-testid={`home-games-card-game-${item.game}`}
                  className={`home-person-slide home-games-card home-games-card--cover ${meta.themeClass}`}
                >
                  {renderCoverArtwork(item.game)}

                  <div className="home-games-card__head">
                    {meta.isArcade ? (
                      openCount > 0 ? (
                        <span className="home-games-pill home-games-pill--live">
                          ●{' '}
                          {t('phase10.homeShelf.openTablesCount', {
                            count: openCount,
                            defaultValue: '{{count}} Open',
                          })}
                        </span>
                      ) : (
                        <span className="home-games-pill home-games-pill--cyan">
                          {t('phase10.arcade.openArcadeShort', { defaultValue: 'Games Arcade' })}
                        </span>
                      )
                    ) : (
                      <span className="home-games-pill home-games-pill--amber">
                        {t('phase10.homeShelf.voiceRoomsTag', { defaultValue: 'Voice Rooms' })}
                      </span>
                    )}
                  </div>

                  <div
                    data-testid="home-games-cover-medallion"
                    className={`home-games-cover-medallion home-games-cover-medallion--${item.game}`}
                  >
                    {item.game === 'spin' ? (
                      <SpinWheelIcon size={64} live={openCount > 0} />
                    ) : item.game === 'race' ? (
                      <RaceGameIcon size={64} live={openCount > 0} />
                    ) : item.game === 'ludo' ? (
                      <LudoGameIcon size={64} live={openCount > 0} />
                    ) : item.game === 'trivia' ? (
                      <TriviaGameIcon className="w-10 h-10" live={Boolean(item?.open_count)} />
                    ) : item.game === 'slots' ? (
                      <SlotGameIcon size={64} />
                    ) : item.game === 'crack' ? (
                      <CrackGameIcon size={64} />
                    ) : (
                      renderRoomGameHeroIcon(item.game)
                    )}
                  </div>

                  <div className="home-games-card__body">
                    <div className="home-games-card__title">
                      {t(meta.titleKey, { defaultValue: meta.defaultTitle })}
                    </div>
                    <p className="home-games-card__desc">
                      {t(meta.descKey, { defaultValue: meta.defaultDesc })}
                    </p>
                  </div>

                  {renderCoverCta(
                    t('phase10.homeShelf.playNow', { defaultValue: 'Play Now' }),
                    item.game
                  )}
                </Link>
              );
            }

            if (item.kind === 'trivia_host') {
              const isBroadcast =
                item.surface === 'broadcast' ||
                item.host_surface === 'broadcast' ||
                Boolean(item.broadcast_id);
              const targetHref = isBroadcast
                ? item.channel_id
                  ? `/live/channel/${encodeURIComponent(item.channel_id)}?game=trivia`
                  : `/live/${encodeURIComponent(item.broadcast_id)}?game=trivia`
                : `/rooms/${encodeURIComponent(item.room_id)}?game=trivia`;
              const entryCost = Number(item.entry_cost || 0);
              const playerCount = Number(item.player_count || 0);
              const titleLabel =
                item.title ||
                item.room_title ||
                item.broadcast_title ||
                item.host_name ||
                t('s2.gamesLobby.triviaName', { defaultValue: 'Dash Quiz' });

              return (
                <Link
                  key={`trivia-host-${item.id || item.session_id || item.room_id || item.broadcast_id}`}
                  to={targetHref}
                  state={isBroadcast ? { autoOpenTrivia: true } : undefined}
                  data-testid="home-games-card-trivia-host"
                  className="home-person-slide home-games-card home-games-card--cover home-games-card--trivia"
                >
                  {renderCoverArtwork('trivia')}

                  <div className="home-games-card__head">
                    <span className="home-games-pill home-games-pill--live">
                      ●{' '}
                      {isBroadcast
                        ? t('phase10.trivia.surfaceBroadcast', { defaultValue: 'Live Video' })
                        : t('phase10.trivia.surfaceRoom', { defaultValue: 'Voice Room' })}
                    </span>
                  </div>

                  <div className="home-games-cover-medallion home-games-cover-medallion--trivia home-games-cover-medallion--compact">
                    <TriviaGameIcon className="w-10 h-10" live />
                  </div>

                  <div className="home-games-card__body home-games-card__body--stack">
                    <div className="home-games-card__title home-games-card__title--compact">
                      {titleLabel}
                    </div>
                    <div className="home-games-card__meta">
                      <span className="home-games-meta-chip">
                        <Users size={11} />
                        {playerCount}
                      </span>
                      <span className="home-games-meta-chip">
                        {entryCost > 0
                          ? `🪙 ${entryCost.toLocaleString()}`
                          : t('s2.triviaGame.free', { defaultValue: 'Free' })}
                      </span>
                    </div>
                    {item.topic_label ? (
                      <small className="home-games-card__foot">{item.topic_label}</small>
                    ) : null}
                  </div>

                  {renderCoverCta(
                    t('phase10.homeShelf.joinNow', { defaultValue: 'Join Table' }),
                    'trivia'
                  )}
                </Link>
              );
            }

            if (item.kind === 'round') {
              const isLudo = item.game === 'ludo';
              const isRace = item.game === 'race';
              const roundGame = isLudo ? 'ludo' : isRace ? 'race' : 'spin';
              const maxPlayers = Number(item.max_players || 4);
              const seats = `${item.player_count || 0}/${maxPlayers}`;
              const netPrize = Math.floor(Number(item.entry_cost || 0) * maxPlayers * 0.9);
              const roundHref = isLudo
                ? `/games?game=ludo&ludo=${encodeURIComponent(item.id)}`
                : isRace
                  ? `/games?game=race&race=${encodeURIComponent(item.id)}`
                  : `/games?spin=${encodeURIComponent(item.id)}`;
              return (
                <Link
                  key={`round-${roundGame}-${item.id}`}
                  to={roundHref}
                  className={`home-person-slide home-games-card home-games-card--cover home-games-card--round ${
                    isLudo
                      ? 'home-games-card--ludo home-games-card--round-ludo'
                      : isRace
                        ? 'home-games-card--round-race'
                        : 'home-games-card--round-spin'
                  }`}
                >
                  {renderCoverArtwork(isLudo ? 'round-ludo' : isRace ? 'round-race' : 'round-spin')}

                  <div className="home-games-card__head">
                    <span
                      className={`home-games-pill ${
                        isLudo
                          ? 'home-games-pill--amber'
                          : isRace
                            ? 'home-games-pill--live'
                            : 'home-games-pill--gold'
                      }`}
                    >
                      {isLudo && item.game_variant === 'flash'
                        ? t('phase10.ludo.flashBadge', { defaultValue: 'Flash' })
                        : t('phase10.homeShelf.openTable', { defaultValue: 'Open Table' })}
                    </span>
                  </div>

                  <div className={`home-games-cover-medallion home-games-cover-medallion--${roundGame} home-games-cover-medallion--compact`}>
                    {isLudo ? (
                      <LudoGameIcon size={44} live />
                    ) : isRace ? (
                      <RaceGameIcon size={44} live />
                    ) : (
                      <SpinWheelIcon size={44} live />
                    )}
                  </div>

                  <div className="home-games-card__body home-games-card__body--stack">
                    <div className="home-games-card__stake">
                      <strong>{Number(item.entry_cost || 100).toLocaleString()}</strong>
                      <span>{t('phase10.arcade.coins', { defaultValue: 'Coins' })}</span>
                    </div>
                    <div className="home-games-card__meta">
                      <span className="home-games-meta-chip">
                        <Users size={11} />
                        {seats}
                      </span>
                      <span className="home-games-meta-chip">
                        <Trophy size={11} />
                        {netPrize.toLocaleString()}
                      </span>
                    </div>
                    <small className="home-games-card__foot">
                      {item.creator_name || t('phase10.arcade.publicMode', { defaultValue: 'Public Table' })}
                    </small>
                  </div>

                  {renderCoverCta(
                    t('phase10.homeShelf.joinNow', { defaultValue: 'Join Table' }),
                    roundGame
                  )}
                </Link>
              );
            }

            if (item.kind === 'quick_join') {
              return (
                <Link
                  key="quick-join-default"
                  to="/games?quickMin=100&quickMax=500"
                  className="home-person-slide home-games-card home-games-card--cover home-games-card--quick"
                >
                  {renderCoverArtwork('quick_join')}

                  <div className="home-games-card__head">
                    <span className="home-games-pill home-games-pill--cyan">
                      {t('phase10.arcade.quickJoinBadge', { defaultValue: 'Instant Match' })}
                    </span>
                  </div>

                  <div className="home-games-cover-medallion home-games-cover-medallion--quick">
                    <Shuffle size={28} aria-hidden="true" />
                  </div>

                  <div className="home-games-card__body">
                    <div className="home-games-card__title">
                      {t('phase10.homeShelf.quickTitle', { defaultValue: 'Quick Random Join' })}
                    </div>
                    <p className="home-games-card__desc">
                      {t('phase10.homeShelf.quickRange', { defaultValue: '100 – 500 Coins Range' })}
                    </p>
                  </div>

                  {renderCoverCta(
                    t('phase10.homeShelf.quickAction', { defaultValue: 'Match Me' }),
                    'quick'
                  )}
                </Link>
              );
            }

            if (item.kind === 'friends') {
              return (
                <Link
                  key="friends-mode-card"
                  to="/games?mode=friends"
                  className="home-person-slide home-games-card home-games-card--cover home-games-card--friends"
                >
                  {renderCoverArtwork('friends')}

                  <div className="home-games-card__head">
                    <span className="home-games-pill home-games-pill--gold">
                      {t('phase10.arcade.friendsMode', { defaultValue: 'Friends Mode' })}
                    </span>
                  </div>

                  <div className="home-games-cover-medallion home-games-cover-medallion--friends">
                    <Users size={28} aria-hidden="true" />
                  </div>

                  <div className="home-games-card__body">
                    <div className="home-games-card__title">
                      {t('phase10.homeShelf.friendsTitle', { defaultValue: 'Private Table' })}
                    </div>
                    <p className="home-games-card__desc">
                      {t('phase10.homeShelf.friendsDesc', { defaultValue: 'Invite friends with code & link' })}
                    </p>
                  </div>

                  {renderCoverCta(
                    t('phase10.homeShelf.createTable', { defaultValue: 'Create Table' }),
                    'friends'
                  )}
                </Link>
              );
            }

            // Per-Game #1 Champion Card
            if (Number(item?.rank || 1) !== 1) return null;
            const rawGame = item.game || item.game_key || 'spin';
            const leaderGame = GAME_ENTRY_META[rawGame] ? rawGame : 'spin';
            const gameMeta = GAME_ENTRY_META[leaderGame];
            const leaderName = item.name || item.display_name || 'Famo Player';
            const leaderCoins = Number(item.coins_won ?? item.net_winnings ?? 0);
            return (
              <Link
                key={`leader-${leaderGame}-${item.user_id || 1}`}
                data-testid={`home-games-card-leader-${leaderGame}`}
                data-game={leaderGame}
                to={gameMeta.to}
                className={`home-person-slide home-games-card home-games-card--cover home-games-card--leader home-games-card--${leaderGame}`}
              >
                {renderCoverArtwork(leaderGame)}

                <div className="home-games-card__head home-games-card__head--between">
                  <span className="home-games-rank-badge">
                    <Crown size={12} />#1
                  </span>
                  <span className="home-games-pill home-games-pill--game">
                    {renderMiniGameIcon(leaderGame)}
                    <span className="truncate">
                      {t(gameMeta.titleKey, { defaultValue: gameMeta.defaultTitle })}
                    </span>
                  </span>
                </div>

                <div className="home-games-leader-avatar">
                  {item.avatar_url ? (
                    <img src={item.avatar_url} alt={leaderName} />
                  ) : (
                    <span>{leaderName.slice(0, 1).toUpperCase()}</span>
                  )}
                </div>

                <div className="home-games-card__body">
                  <div className="home-games-card__title home-games-card__title--compact">
                    {leaderName}
                  </div>
                  <p className="home-games-card__desc">
                    {leaderCoins.toLocaleString()} {t('phase10.arcade.coins', { defaultValue: 'Coins' })}
                  </p>
                </div>

                {renderCoverCta(
                  t('phase10.homeShelf.playNow', { defaultValue: 'Play Now' }),
                  leaderGame
                )}
              </Link>
            );
          })}
        </div>

        {railNav.end ? (
          <button
            type="button"
            className="home-rail-arrow home-rail-arrow--end"
            onClick={() => scrollRail(1)}
            aria-label={t('common.next', { defaultValue: 'Next' })}
          >
            {isRtl ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
        ) : null}
      </div>
    </section>
  );
}
