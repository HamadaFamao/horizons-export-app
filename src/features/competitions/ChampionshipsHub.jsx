import React, { memo, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Sparkles, Crown, Award, Mic, Radio, Coins, Film, ArrowUpRight, CalendarDays, Gift, KeyRound } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { ChampionshipIntroCard, CREATORS_PATH } from './ChampionshipPresentation';
import { useCompetition, useCompetitionQuery, useServerNow } from './CompetitionContext';
import { PreviewNotice, QueryState } from './CompetitionViews';
import { InteractiveCompetitionCard, ComingSoonSeriesCard } from './InteractiveCompetitionCard';
import {
  broadcasterHorizon,
  competitionPath,
  creatorHorizon,
  creatorHonorTierMeta,
  groupCompetitions,
  honorTierMeta,
  isBroadcaster,
  isCoinScored,
  isPointScored,
  isVideoCreator,
  isVoiceRooms,
  safeArtwork,
} from './model';
import { featuredBroadcasters, featuredCreators, featuredGrandGifts, featuredVoiceRooms, featuredWeekly } from './public-selection';
import { DEFAULT_AVATAR } from '@/lib/constants';
import HonorTierBadgeIcon from './HonorTierBadgeIcon';
import { formatCompetitionDisplayTitle } from './competitionBannerAssets';
import './championship-carousel.css';

const HOF_HORIZON_KEYS = {
  daily: 's3.competitions.broadcasters.horizonDaily',
  weekly: 's3.competitions.broadcasters.horizonWeekly',
  monthly: 's3.competitions.broadcasters.horizonMonthly',
  yearly: 's3.competitions.broadcasters.horizonYearly',
};

const HOF_CREATOR_HORIZON_KEYS = {
  daily: 's3.competitions.creators.horizonDaily',
  weekly: 's3.competitions.creators.horizonWeekly',
  monthly: 's3.competitions.creators.horizonMonthly',
  yearly: 's3.competitions.creators.horizonYearly',
};

function PodiumColumn({
  title,
  rows = [],
  coinScored = false,
  pointScored = false,
  isRoomPodium = false,
  isBroadcasterPodium = false,
  isCreatorPodium = false,
  locale = 'en',
  t,
  langOpts,
}) {
  if (!rows.length) return null;
  return (
    <div className="champ-hof-col">
      <h4>{title}</h4>
      <ul>
        {rows.slice(0, 3).map((row, idx) => {
          const name = row.display_name || t('s3.competitions.board.competitorFallback', langOpts);
          const profileUrl = isRoomPodium
            ? (row.room_id ? `/rooms/${row.room_id}` : null)
            : (row.visible && !row.profile_hidden && (row.profile_id || row.user_id)
              ? `/user/${row.profile_id || row.user_id}`
              : null);
          const tierMeta = isCreatorPodium && row.visible && !row.profile_hidden
            ? creatorHonorTierMeta(row.equipped_tier || row.honor_tier)
            : isBroadcasterPodium && row.visible && !row.profile_hidden
              ? honorTierMeta(row.equipped_tier || row.honor_tier)
              : null;
          const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : '🥉';
          const scoreFormatted = Number(row.score || 0).toLocaleString(locale);
          const content = (
            <>
              <span className="champ-hof-medal" aria-hidden="true">{medal}</span>
              {row.avatar_url || !isRoomPodium ? (
                <img
                  src={row.avatar_url || DEFAULT_AVATAR}
                  alt=""
                  className="champ-hof-avatar"
                  onError={e => { e.currentTarget.src = DEFAULT_AVATAR; }}
                />
              ) : (
                <span className="champ-hof-avatar champ-hof-avatar--mic" aria-hidden="true">
                  <Mic size={13} />
                </span>
              )}
              <span className="champ-hof-name">
                <bdi dir="auto">{name}</bdi>
                {isRoomPodium && row.public_room_id ? (
                  <small className="champ-hof-room-id" dir="ltr"> #{row.public_room_id}</small>
                ) : null}
                {tierMeta && (
                  <small className={`champ-hof-honor-pill${isCreatorPodium ? ' champ-hof-honor-pill--creator' : ''} champ-hof-honor-pill--${tierMeta.tone}`}>
                    <HonorTierBadgeIcon
                      track={isCreatorPodium ? 'video_creator' : 'broadcaster'}
                      tier={tierMeta.tier}
                      size={15}
                      fallback={null}
                    />
                    <span>{t(tierMeta.titleKey, langOpts)}</span>
                  </small>
                )}
              </span>
              <strong
                dir="ltr"
                className={
                  coinScored
                    ? 'champ-score-coins'
                    : pointScored
                      ? (isCreatorPodium
                          ? 'champ-score-points champ-score-points--creator'
                          : isBroadcasterPodium
                            ? 'champ-score-points champ-score-points--broadcaster'
                            : 'champ-score-points')
                      : undefined
                }
              >
                {coinScored && <Coins size={13} aria-hidden="true" />}
                {pointScored && (isCreatorPodium ? <Film size={13} aria-hidden="true" /> : isBroadcasterPodium ? <Radio size={13} aria-hidden="true" /> : <Mic size={13} aria-hidden="true" />)}
                {pointScored
                  ? t('s3.competitions.carousel.pointsScoreCount', { count: scoreFormatted, ...langOpts })
                  : scoreFormatted}
              </strong>
            </>
          );
          return (
            <li key={`${row.rank}-${row.room_id || row.user_id || idx}`}>
              {profileUrl ? <Link to={profileUrl}>{content}</Link> : <div>{content}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const HallOfFameSection = memo(function HallOfFameSection({ hofQuery, isAr, locale, t, langOpts }) {
  const cycles = hofQuery.data?.cycles || [];
  const [showAll, setShowAll] = useState(false);
  const visibleCycles = showAll ? cycles : cycles.slice(0, 6);
  return (
    <section className="champ-hub-section champ-hof-section" aria-label={t('s3.competitions.hallOfFame.title', langOpts)}>
      <header>
        <small className="champ-eyebrow">
          <Crown size={14} aria-hidden="true" />
          {t('s3.competitions.hallOfFame.eyebrow', langOpts)}
        </small>
        <h2>{t('s3.competitions.hallOfFame.title', langOpts)}</h2>
      </header>
      {cycles.length > 0 ? (
        <>
          <div className="champ-hof-grid">
            {visibleCycles.map(c => {
            const creator = isVideoCreator(c);
            const broadcaster = !creator && isBroadcaster(c);
            const voiceRooms = !creator && !broadcaster && isVoiceRooms(c);
            const pointScored = isPointScored(c);
            const coinScored = !voiceRooms && !broadcaster && !creator && isCoinScored(c);
            const horizon = creator ? creatorHorizon(c) : broadcaster ? broadcasterHorizon(c) : null;
            const giftName = isAr
              ? (c.gift_snapshot?.name_ar || c.gift_snapshot?.name_en)
              : (c.gift_snapshot?.name_en || c.gift_snapshot?.name_ar);
            const giftSrc = safeArtwork(c.gift_snapshot?.icon_url);
            return (
              <article key={c.id} className="champ-hof-card">
                <div className="champ-hof-card-head">
                  <div className={`champ-hof-gift${voiceRooms ? ' champ-hof-gift--voice' : creator ? ' champ-hof-gift--creator' : broadcaster ? ' champ-hof-gift--broadcaster' : ''}`}>
                    {giftSrc ? (
                      <img src={giftSrc} alt="" />
                    ) : creator ? (
                      <Film size={20} />
                    ) : broadcaster ? (
                      <Radio size={20} />
                    ) : voiceRooms ? (
                      <Mic size={20} />
                    ) : coinScored ? (
                      <Crown size={22} />
                    ) : (
                      <Award size={20} />
                    )}
                  </div>
                  <div>
                    <Link to={competitionPath(c.id)} className="champ-hof-link">
                      <h3>{formatCompetitionDisplayTitle(c, t, langOpts, { includeDate: true })}</h3>
                    </Link>
                    {creator ? (
                      <small>
                        {horizon && HOF_CREATOR_HORIZON_KEYS[horizon] ? `${t(HOF_CREATOR_HORIZON_KEYS[horizon], langOpts)} · ` : ''}
                        {t('s3.competitions.creators.engagementBadge', langOpts)}
                      </small>
                    ) : broadcaster ? (
                      <small>
                        {horizon && HOF_HORIZON_KEYS[horizon] ? `${t(HOF_HORIZON_KEYS[horizon], langOpts)} · ` : ''}
                        {t('s3.competitions.broadcasters.engagementBadge', langOpts)}
                      </small>
                    ) : voiceRooms ? (
                      <small>{t('s3.competitions.voiceRooms.scoringHint', langOpts)}</small>
                    ) : coinScored ? (
                      <small>{t('s3.competitions.grand.scoringHint', langOpts)}</small>
                    ) : (
                      giftName && <small>{giftName}</small>
                    )}
                  </div>
                </div>
                {creator || (c.creator_podium && c.creator_podium.length > 0) ? (
                  <div className="champ-hof-columns champ-hof-columns--single">
                    <PodiumColumn
                      title={t('s3.competitions.creators.hallOfFameCreators', langOpts)}
                      rows={c.creator_podium}
                      pointScored={pointScored}
                      isCreatorPodium
                      locale={locale}
                      t={t}
                      langOpts={langOpts}
                    />
                  </div>
                ) : broadcaster || (c.broadcaster_podium && c.broadcaster_podium.length > 0) ? (
                  <div className="champ-hof-columns champ-hof-columns--single">
                    <PodiumColumn
                      title={t('s3.competitions.broadcasters.hallOfFameBroadcasters', langOpts)}
                      rows={c.broadcaster_podium}
                      pointScored={pointScored}
                      isBroadcasterPodium
                      locale={locale}
                      t={t}
                      langOpts={langOpts}
                    />
                  </div>
                ) : voiceRooms || (c.room_podium && c.room_podium.length > 0) ? (
                  <div className="champ-hof-columns champ-hof-columns--single">
                    <PodiumColumn
                      title={t('s3.competitions.voiceRooms.hallOfFameRooms', langOpts)}
                      rows={c.room_podium}
                      pointScored={pointScored}
                      isRoomPodium
                      locale={locale}
                      t={t}
                      langOpts={langOpts}
                    />
                  </div>
                ) : (
                  <div className="champ-hof-columns">
                    <PodiumColumn
                      title={t('s3.competitions.tabs.senders', langOpts)}
                      rows={c.sender_podium}
                      coinScored={coinScored}
                      locale={locale}
                      t={t}
                      langOpts={langOpts}
                    />
                    <PodiumColumn
                      title={t('s3.competitions.tabs.receivers', langOpts)}
                      rows={c.receiver_podium}
                      coinScored={coinScored}
                      locale={locale}
                      t={t}
                      langOpts={langOpts}
                    />
                  </div>
                )}
              </article>
            );
          })}
          </div>
          {cycles.length > 6 && (
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                className="champ-button champ-button--quiet min-h-11"
                onClick={() => setShowAll(prev => !prev)}
              >
                {isAr
                  ? (showAll ? 'عرض أقل' : `عرض كل الأرشيف (${cycles.length})`)
                  : (showAll ? 'Show less' : `Show full archive (${cycles.length})`)}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="champ-hof-empty">
          <Trophy size={26} aria-hidden="true" />
          <div>
            <strong>{t('s3.competitions.hallOfFame.emptyTitle', langOpts)}</strong>
            <p>{t('s3.competitions.hallOfFame.emptyBody', langOpts)}</p>
          </div>
        </div>
      )}
    </section>
  );
});

export default function ChampionshipsHub() {
  const { adapter, arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = arabic || i18n.language?.startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || (isAr ? 'ar' : 'en');
  const dir = arabic ? 'rtl' : i18n.dir();

  const load = useCallback(signal => adapter.listCompetitions({ signal }), [adapter]);
  const loadHof = useCallback(
    signal => (typeof adapter.getHallOfFame === 'function' ? adapter.getHallOfFame({ signal }) : Promise.resolve({ available: true, cycles: [] })),
    [adapter]
  );

  const query = useCompetitionQuery(load, 'hub');
  const hofQuery = useCompetitionQuery(loadHof, 'hall-of-fame');
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  const groups = groupCompetitions(query.data?.competitions || []);
  const catalog = query.data?.reward_catalog || [];

  const featuredBroadcaster = featuredBroadcasters(groups.active);
  const featuredCreator = featuredCreators(groups.active);
  const featuredActive = [
    featuredWeekly(groups.active),
    featuredGrandGifts(groups.active),
    featuredVoiceRooms(groups.active),
    featuredBroadcaster,
    featuredCreator,
  ].filter(Boolean);
  const activeItems = [
    ...featuredActive,
    ...groups.active.filter(
      c =>
        !featuredActive.some(f => f.id === c.id) &&
        !(featuredBroadcaster && isBroadcaster(c)) &&
        !(featuredCreator && isVideoCreator(c))
    ),
  ];

  const seriesFamily = c => (
    isBroadcaster(c)
      ? 'broadcasters'
      : isVideoCreator(c)
        ? 'creators'
        : (c.competition_type || 'weekly_gift')
  );
  const activeSeriesFamilies = new Set(activeItems.map(seriesFamily));
  const seenUpcomingFamilies = new Set();
  const visibleUpcoming = groups.upcoming
    .slice()
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .filter(c => {
      const family = seriesFamily(c);
      if (activeSeriesFamilies.has(family) || seenUpcomingFamilies.has(family)) return false;
      seenUpcomingFamilies.add(family);
      return true;
    });
  const hasPublishedCompetitions = (query.data?.competitions || []).some(c => c.state !== 'draft');
  const showCreatorsFallback =
    hasPublishedCompetitions &&
    !featuredCreator &&
    !visibleUpcoming.some(c => isVideoCreator(c));

  const pendingSettlement = groups.finished.filter(
    c => c.state === 'settlement_pending' && !c.cancellation_reason
  );

  const sections = [
    ['active', t('s3.competitions.hub.activeTitle', langOpts), t('s3.competitions.hub.activeEyebrow', langOpts), activeItems],
    ...(visibleUpcoming.length > 0
      ? [['upcoming', t('s3.competitions.hub.upcomingTitle', langOpts), t('s3.competitions.hub.upcomingEyebrow', langOpts), visibleUpcoming]]
      : []),
    ...(pendingSettlement.length > 0
      ? [['finished', t('s3.competitions.hub.finishedTitle', langOpts), t('s3.competitions.hub.finishedEyebrow', langOpts), pendingSettlement]]
      : []),
  ];
  const comingSoonSeries = [];

  return (
    <>
      <AppHeader />
      <main className="champ-page champ-public-page" dir={dir}>
        <PreviewNotice />
        <header className="champ-hub-header">
          <span className="champ-eyebrow">
            <Trophy size={17} />
            {t('s3.competitions.common.famoChampionships', langOpts)}
          </span>
          <h1>{t('s3.competitions.hub.title', langOpts)}</h1>
          <p>{t('s3.competitions.hub.subtitle', langOpts)}</p>
          <div className="champ-hub-cta-row">
            <Link to="/rooms" className="champ-button">
              <Mic size={16} aria-hidden="true" />
              <span>{t('s3.competitions.hub.enterRoomsCta', langOpts)}</span>
            </Link>
          </div>
          <Sparkles className="champ-header-spark" size={42} aria-hidden="true" />
        </header>

        <div className="mb-6 grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0 max-w-full">
          <section
            aria-label={t('s3.seasonal.hubBanner.title', langOpts)}
            className="rounded-2xl border border-amber-300/70 dark:border-amber-500/35 bg-gradient-to-br from-emerald-50 via-amber-50/80 to-sky-50 dark:from-[#132524] dark:via-[#1e1b29] dark:to-[#131d2f] p-4 sm:p-5 shadow-sm overflow-hidden min-w-0 max-w-full flex flex-col justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="shrink-0 w-11 h-11 rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 text-white flex items-center justify-center shadow-sm">
                <CalendarDays size={22} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  <Sparkles size={12} aria-hidden="true" />
                  {t('s3.seasonal.hubBanner.eyebrow', langOpts)}
                </span>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-amber-50 leading-snug">
                  {t('s3.seasonal.hubBanner.title', langOpts)}
                </h2>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {t('s3.seasonal.hubBanner.subtitle', langOpts)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/seasonal/winter-advent-2026"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-700 hover:to-amber-700 !text-white text-xs sm:text-sm font-bold shadow-sm transition-colors whitespace-nowrap"
              >
                <Gift size={15} aria-hidden="true" />
                <span>{t('s3.seasonal.hubBanner.winterCta', langOpts)}</span>
                <ArrowUpRight size={15} className="rtl:-scale-x-100" aria-hidden="true" />
              </Link>
              <Link
                to="/seasonal"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-white/90 dark:bg-slate-900/80 hover:bg-amber-50 dark:hover:bg-slate-800 !text-slate-800 dark:!text-amber-100 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
              >
                <span>{t('s3.seasonal.hubBanner.exploreAllCta', langOpts)}</span>
              </Link>
            </div>
          </section>

          <section
            aria-label={t('s3.vault.hubBanner.title', { ...(langOpts || {}), defaultValue: 'FAMO Weekly Vault' })}
            className="rounded-2xl border border-emerald-300/80 dark:border-amber-400/40 bg-gradient-to-br from-emerald-50 via-teal-50/75 to-amber-50 dark:from-[#0b1f1c] dark:via-[#121a29] dark:to-[#1f190b] p-4 sm:p-5 shadow-sm overflow-hidden min-w-0 max-w-full flex flex-col justify-between gap-4"
          >
            <div className="flex items-start gap-3 min-w-0">
              <div className="shrink-0 w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-600 to-amber-500 text-white flex items-center justify-center shadow-sm">
                <KeyRound size={22} aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-amber-300">
                  <Sparkles size={12} aria-hidden="true" />
                  {t('s3.vault.hubBanner.badge', { ...(langOpts || {}), defaultValue: 'Weekly 5+1 Draw' })}
                </span>
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-amber-50 leading-snug">
                  {t('s3.vault.hubBanner.title', { ...(langOpts || {}), defaultValue: 'FAMO Weekly Vault' })}
                </h2>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                  {t('s3.vault.hubBanner.subtitle', {
                    ...(langOpts || {}),
                    defaultValue: 'Pick 5 numbers + 1 Star for Free Loyalty Gems or Premium Coins + VIP Days.',
                  })}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/weekly-vault"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-700 to-teal-700 hover:from-emerald-800 hover:to-teal-800 dark:from-emerald-600 dark:to-teal-600 dark:hover:from-emerald-500 dark:hover:to-teal-500 !text-white text-xs sm:text-sm font-bold shadow-sm transition-colors whitespace-nowrap"
              >
                <KeyRound size={15} aria-hidden="true" />
                <span>
                  {t('s3.vault.hubBanner.cta', { ...(langOpts || {}), defaultValue: 'Enter Weekly Vault' })}
                </span>
                <ArrowUpRight size={15} className="rtl:-scale-x-100" aria-hidden="true" />
              </Link>
            </div>
          </section>
        </div>

        {!query.loading && !query.error && !hasPublishedCompetitions && (
          <ChampionshipIntroCard />
        )}

        <QueryState query={query.data && !query.data.available ? { ...query, data: { ...query.data, available: true } } : query}>
          {sections.map(([key, title, eyebrow, list]) => {
            const includeCreatorsFallback = key === 'active' && showCreatorsFallback;
            return (
              <section className="champ-hub-section" key={key} aria-label={eyebrow}>
                <header>
                  <small className="champ-eyebrow">{eyebrow}</small>
                  <h2>{title}</h2>
                </header>
                {(list.length || includeCreatorsFallback) ? (
                  <div className="champ-cards">
                    {list.map(c => (
                      <InteractiveCompetitionCard
                        key={c.id}
                        cycle={c}
                        now={now}
                        variant="hub"
                        catalog={catalog}
                      />
                    ))}
                    {includeCreatorsFallback && (
                      <Link
                        to={CREATORS_PATH}
                        className="champ-icard champ-icard--hub champ-icard--creator champ-card--creator champ-showcase--creator"
                      >
                        <div className="champ-icard-bg-glow" aria-hidden="true" />
                        <div className="champ-icard-head">
                          <span className="champ-icard-status">
                            {t('s3.competitions.carousel.creatorsShortTag', langOpts)}
                          </span>
                          <span className="champ-icard-cost champ-icard-cost--creator">
                            <Film size={13} aria-hidden="true" />
                            {t('s3.competitions.carousel.fourHorizonsTag', langOpts)}
                          </span>
                        </div>
                        <div className="champ-icard-body">
                          <div className="champ-icard-gift champ-icard-gift--pop champ-creator-emblem">
                            <span className="champ-icard-gift-halo champ-creator-halo" aria-hidden="true" />
                            <span className="champ-icard-gift-ring champ-creator-ring" aria-hidden="true" />
                            <span className="champ-creator-core" aria-hidden="true">
                              <Film size={32} strokeWidth={2.2} />
                              <Crown size={16} className="champ-creator-crown-accent" />
                            </span>
                          </div>
                          <div className="champ-icard-meta">
                            <small className="champ-icard-eyebrow">
                              <Film size={12} aria-hidden="true" />
                              {t('s3.competitions.creators.eyebrow', langOpts)}
                            </small>
                            <h3 className="champ-icard-title champ-icard-title--3d">
                              {t('s3.competitions.common.videoCreatorsChampionship', langOpts)}
                            </h3>
                            <p className="champ-icard-gift-name champ-icard-gift-name--3d">
                              <Sparkles size={13} aria-hidden="true" />
                              <span>{t('s3.competitions.creators.engagementBadge', langOpts)}</span>
                            </p>
                          </div>
                        </div>
                        <div className="champ-icard-pills">
                          <span className="champ-icard-pill champ-icard-pill--creator">
                            <Film size={12} aria-hidden="true" />
                            {t('s3.competitions.carousel.fourHorizonsTag', langOpts)}
                          </span>
                          <span className="champ-icard-pill champ-icard-pill--honor">
                            <Award size={12} aria-hidden="true" />
                            {t('s3.competitions.creators.cumulativeBadge', langOpts)}
                          </span>
                        </div>
                        <div className="champ-icard-foot">
                          <span className="champ-icard-cta">
                            {t('s3.competitions.card.exploreChampionship', langOpts)}
                            <ArrowUpRight size={15} className="champ-icard-arrow" aria-hidden="true" />
                          </span>
                        </div>
                      </Link>
                    )}
                  </div>
                ) : (
                  <p className="champ-section-empty">{t('s3.competitions.hub.sectionEmpty', langOpts)}</p>
                )}
              </section>
            );
          })}
          {query.data?.history_truncated && (
            <p className="champ-muted">{t('s3.competitions.hub.historyTruncated', langOpts)}</p>
          )}
        </QueryState>

        <HallOfFameSection hofQuery={hofQuery} isAr={isAr} locale={locale} t={t} langOpts={langOpts} />

        {comingSoonSeries.length > 0 && (
          <section className="champ-hub-section" aria-label={t('s3.competitions.comingSoonSeries.sectionTitle', langOpts)}>
            <header>
              <small className="champ-eyebrow">{t('s3.competitions.comingSoonSeries.sectionEyebrow', langOpts)}</small>
              <h2>{t('s3.competitions.comingSoonSeries.sectionTitle', langOpts)}</h2>
            </header>
            <div className="champ-soon-grid">
              {comingSoonSeries.map(seriesKey => (
                <ComingSoonSeriesCard key={seriesKey} seriesKey={seriesKey} />
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
