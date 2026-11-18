import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Crown, Shuffle, Trophy, Users } from 'lucide-react';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import './home-games-shelf.css';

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

  // Keep featured live rounds and quick-join first, gently rotating extra cards.
  const ordered = useMemo(() => {
    const pinned = [];
    const rest = [];
    for (const item of items || []) {
      if (item?.kind === 'round' || item?.kind === 'quick_join') {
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
      aria-label={t('phase10.homeShelf.title', { defaultValue: 'Spin Wheel Arcade' })}
      data-testid="home-games-shelf"
    >
      <div className="home-invitation__heading">
        <div className="home-games-heading-badge">
          <span className="home-games-heading-icon" aria-hidden="true">
            <SpinWheelIcon size={24} />
          </span>
          <div>
            <h2>{t('phase10.homeShelf.title', { defaultValue: 'Games Arcade · Spin Wheel' })}</h2>
            <p className="home-games-subtitle">
              {t('phase10.homeShelf.subtitle', {
                defaultValue: 'Join open coin tables, random match 100–500, or challenge friends.',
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
            if (item.kind === 'round') {
              const seats = `${item.player_count || 0}/${item.max_players || 4}`;
              const netPrize = Math.floor(Number(item.entry_cost || 0) * Number(item.max_players || 4) * 0.9);
              return (
                <Link
                  key={`round-${item.id}`}
                  to={`/games?spin=${encodeURIComponent(item.id)}`}
                  className="home-person-slide home-games-card home-games-card--round"
                >
                  <div className="home-games-card__head">
                    <SpinWheelIcon size={34} />
                    <span className="home-games-pill home-games-pill--live">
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
