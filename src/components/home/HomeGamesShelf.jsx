import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Crown, Gamepad2, Shuffle, Trophy, Users } from 'lucide-react';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import RaceGameIcon from '@/components/games/RaceGameIcon';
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
    to: '/rooms',
    themeClass: 'home-games-card--ludo',
    orbClass: 'home-games-icon-orb--ludo',
    emoji: '🎯',
    titleKey: 's2.gamesLobby.ludoName',
    defaultTitle: 'Ludo Game',
    descKey: 'phase10.homeShelf.ludoCardDesc',
    defaultDesc: 'Classic 4-piece board race in rooms',
    isArcade: false,
  },
  trivia: {
    to: '/rooms',
    themeClass: 'home-games-card--trivia',
    orbClass: 'home-games-icon-orb--trivia',
    emoji: '🕵️‍♀️',
    titleKey: 's2.gamesLobby.triviaName',
    defaultTitle: 'Dash Quiz',
    descKey: 'phase10.homeShelf.triviaCardDesc',
    defaultDesc: 'Fast live quiz battles in rooms',
    isArcade: false,
  },
  slots: {
    to: '/rooms',
    themeClass: 'home-games-card--slots',
    orbClass: 'home-games-icon-orb--slots',
    emoji: '🎰',
    titleKey: 's2.gamesLobby.slotsName',
    defaultTitle: 'Slot Machine',
    descKey: 'phase10.homeShelf.slotsCardDesc',
    defaultDesc: 'Spin the lucky reels inside rooms',
    isArcade: false,
  },
  crack: {
    to: '/rooms',
    themeClass: 'home-games-card--crack',
    orbClass: 'home-games-icon-orb--crack',
    emoji: '🥚',
    titleKey: 's2.gamesLobby.crackName',
    defaultTitle: 'Crack!',
    descKey: 'phase10.homeShelf.crackCardDesc',
    defaultDesc: 'Crack golden eggs for coin prizes',
    isArcade: false,
  },
};

function rotateItems(items, seed) {
  if (!Array.isArray(items) || items.length < 2) return items || [];
  const shift = Math.abs(Number(seed) || 0) % items.length;
  return shift ? [...items.slice(shift), ...items.slice(0, shift)] : items;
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
      if (item?.kind === 'game_entry' || item?.kind === 'round' || item?.kind === 'quick_join') {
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
                  className={`home-person-slide home-games-card ${meta.themeClass}`}
                >
                  <div className="home-games-card__head">
                    {item.game === 'spin' ? (
                      <SpinWheelIcon size={36} live={openCount > 0} />
                    ) : item.game === 'race' ? (
                      <RaceGameIcon size={36} live={openCount > 0} />
                    ) : (
                      <span
                        className={`home-games-icon-orb home-games-icon-orb--emoji ${meta.orbClass}`}
                        aria-hidden="true"
                      >
                        {meta.emoji}
                      </span>
                    )}
                    {meta.isArcade ? (
                      openCount > 0 ? (
                        <span className="home-games-pill home-games-pill--live">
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
                  <div className="home-games-card__title">
                    {t(meta.titleKey, { defaultValue: meta.defaultTitle })}
                  </div>
                  <p className="home-games-card__desc">
                    {t(meta.descKey, { defaultValue: meta.defaultDesc })}
                  </p>
                  <span className="home-games-card__cta">
                    {t('phase10.homeShelf.playNow', { defaultValue: 'Play Now' })}
                  </span>
                </Link>
              );
            }

            if (item.kind === 'round') {
              const isRace = item.game === 'race';
              const maxPlayers = Number(item.max_players || 4);
              const seats = `${item.player_count || 0}/${maxPlayers}`;
              const netPrize = Math.floor(Number(item.entry_cost || 0) * maxPlayers * 0.9);
              const roundHref = isRace
                ? `/games?game=race&race=${encodeURIComponent(item.id)}`
                : `/games?spin=${encodeURIComponent(item.id)}`;
              return (
                <Link
                  key={`round-${isRace ? 'race' : 'spin'}-${item.id}`}
                  to={roundHref}
                  className={`home-person-slide home-games-card home-games-card--round ${isRace ? 'home-games-card--round-race' : ''}`.trim()}
                >
                  <div className="home-games-card__head">
                    {isRace ? <RaceGameIcon size={34} /> : <SpinWheelIcon size={34} />}
                    <span className={`home-games-pill ${isRace ? 'home-games-pill--cyan' : 'home-games-pill--live'}`}>
                      {t('phase10.homeShelf.openTable', { defaultValue: 'Open Table' })}
                    </span>
                  </div>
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
                  <span className="home-games-card__cta">
                    {t('phase10.homeShelf.joinNow', { defaultValue: 'Join Table' })}
                  </span>
                </Link>
              );
            }

            if (item.kind === 'quick_join') {
              return (
                <Link
                  key="quick-join-default"
                  to="/games?quickMin=100&quickMax=500"
                  className="home-person-slide home-games-card home-games-card--quick"
                >
                  <div className="home-games-card__head">
                    <span className="home-games-icon-orb home-games-icon-orb--cyan" aria-hidden="true">
                      <Shuffle size={18} />
                    </span>
                    <span className="home-games-pill home-games-pill--cyan">
                      {t('phase10.arcade.quickJoinBadge', { defaultValue: 'Instant Match' })}
                    </span>
                  </div>
                  <div className="home-games-card__title">
                    {t('phase10.homeShelf.quickTitle', { defaultValue: 'Quick Random Join' })}
                  </div>
                  <p className="home-games-card__desc">
                    {t('phase10.homeShelf.quickRange', { defaultValue: '100 – 500 Coins Range' })}
                  </p>
                  <span className="home-games-card__cta">
                    {t('phase10.homeShelf.quickAction', { defaultValue: 'Match Me' })}
                  </span>
                </Link>
              );
            }

            if (item.kind === 'friends') {
              return (
                <Link
                  key="friends-mode-card"
                  to="/games?mode=friends"
                  className="home-person-slide home-games-card home-games-card--friends"
                >
                  <div className="home-games-card__head">
                    <span className="home-games-icon-orb home-games-icon-orb--gold" aria-hidden="true">
                      <Users size={18} />
                    </span>
                    <span className="home-games-pill home-games-pill--gold">
                      {t('phase10.arcade.friendsMode', { defaultValue: 'Friends Mode' })}
                    </span>
                  </div>
                  <div className="home-games-card__title">
                    {t('phase10.homeShelf.friendsTitle', { defaultValue: 'Private Table' })}
                  </div>
                  <p className="home-games-card__desc">
                    {t('phase10.homeShelf.friendsDesc', { defaultValue: 'Invite friends with code & link' })}
                  </p>
                  <span className="home-games-card__cta">
                    {t('phase10.homeShelf.createTable', { defaultValue: 'Create Table' })}
                  </span>
                </Link>
              );
            }

            // Default: Honor Podium Top Player
            const leaderName = item.name || item.display_name || 'Famo Player';
            const leaderCoins = Number(item.coins_won ?? item.net_winnings ?? 0);
            return (
              <Link
                key={`leader-${item.user_id || item.rank}`}
                to="/games?tab=leaderboard"
                className="home-person-slide home-games-card home-games-card--leader"
              >
                <div className="home-games-card__head">
                  <span className="home-games-rank-badge">
                    <Crown size={12} />#{item.rank || 1}
                  </span>
                  <span className="home-games-pill home-games-pill--amber">
                    {t('phase10.homeShelf.honorTag', { defaultValue: 'Honor Podium' })}
                  </span>
                </div>
                <div className="home-games-leader-avatar">
                  {item.avatar_url ? (
                    <img src={item.avatar_url} alt={leaderName} />
                  ) : (
                    <span>{leaderName.slice(0, 1).toUpperCase()}</span>
                  )}
                </div>
                <div className="home-games-card__title home-games-card__title--compact">
                  {leaderName}
                </div>
                <p className="home-games-card__desc">
                  {leaderCoins.toLocaleString()} {t('phase10.arcade.coins', { defaultValue: 'Coins' })}
                </p>
                <span className="home-games-card__cta">
                  {t('phase10.homeShelf.viewBoard', { defaultValue: 'Leaderboard' })}
                </span>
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
