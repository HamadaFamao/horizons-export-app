import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Sparkles, Crown, Award, Mic, Radio, Coins } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { ChampionshipIntroCard } from './ChampionshipPresentation';
import { useCompetition, useCompetitionQuery, useServerNow } from './CompetitionContext';
import { PreviewNotice, QueryState } from './CompetitionViews';
import { InteractiveCompetitionCard, ComingSoonSeriesCard } from './InteractiveCompetitionCard';
import {
  broadcasterHorizon,
  competitionPath,
  groupCompetitions,
  honorTierMeta,
  isBroadcaster,
  isCoinScored,
  isPointScored,
  isVoiceRooms,
  safeArtwork,
} from './model';
import { featuredBroadcasters, featuredGrandGifts, featuredVoiceRooms, featuredWeekly } from './public-selection';
import { DEFAULT_AVATAR } from '@/lib/constants';
import './championship-carousel.css';

const HOF_HORIZON_KEYS = {
  daily: 's3.competitions.broadcasters.horizonDaily',
  weekly: 's3.competitions.broadcasters.horizonWeekly',
  monthly: 's3.competitions.broadcasters.horizonMonthly',
  yearly: 's3.competitions.broadcasters.horizonYearly',
};

function PodiumColumn({
  title,
  rows = [],
  coinScored = false,
  pointScored = false,
  isRoomPodium = false,
  isBroadcasterPodium = false,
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
          const tierMeta = isBroadcasterPodium && row.visible && !row.profile_hidden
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
                  <small className={`champ-hof-honor-pill champ-hof-honor-pill--${tierMeta.tone}`}>
                    {t(tierMeta.titleKey, langOpts)}
                  </small>
                )}
              </span>
              <strong dir="ltr" className={coinScored ? 'champ-score-coins' : pointScored ? (isBroadcasterPodium ? 'champ-score-points champ-score-points--broadcaster' : 'champ-score-points') : undefined}>
                {coinScored && <Coins size={13} aria-hidden="true" />}
                {pointScored && (isBroadcasterPodium ? <Radio size={13} aria-hidden="true" /> : <Mic size={13} aria-hidden="true" />)}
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

function HallOfFameSection({ hofQuery, isAr, locale, t, langOpts }) {
  const cycles = hofQuery.data?.cycles || [];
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
        <div className="champ-hof-grid">
          {cycles.map(c => {
            const broadcaster = isBroadcaster(c);
            const voiceRooms = !broadcaster && isVoiceRooms(c);
            const pointScored = isPointScored(c);
            const coinScored = !voiceRooms && !broadcaster && isCoinScored(c);
            const horizon = broadcaster ? broadcasterHorizon(c) : null;
            const giftName = isAr
              ? (c.gift_snapshot?.name_ar || c.gift_snapshot?.name_en)
              : (c.gift_snapshot?.name_en || c.gift_snapshot?.name_ar);
            const giftSrc = safeArtwork(c.gift_snapshot?.icon_url);
            return (
              <article key={c.id} className="champ-hof-card">
                <div className="champ-hof-card-head">
                  <div className={`champ-hof-gift${voiceRooms ? ' champ-hof-gift--voice' : broadcaster ? ' champ-hof-gift--broadcaster' : ''}`}>
                    {giftSrc ? (
                      <img src={giftSrc} alt="" />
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
                      <h3>{c.title}</h3>
                    </Link>
                    {broadcaster ? (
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
                {broadcaster || (c.broadcaster_podium && c.broadcaster_podium.length > 0) ? (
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
}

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
  const featuredActive = [
    featuredWeekly(groups.active),
    featuredGrandGifts(groups.active),
    featuredVoiceRooms(groups.active),
    featuredBroadcaster,
  ].filter(Boolean);
  const activeItems = [
    ...featuredActive,
    ...groups.active.filter(c => !featuredActive.some(f => f.id === c.id) && !(featuredBroadcaster && isBroadcaster(c))),
  ];

  const seriesFamily = c => (isBroadcaster(c) ? 'broadcasters' : (c.competition_type || 'weekly_gift'));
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

  const sections = [
    ['active', t('s3.competitions.hub.activeTitle', langOpts), t('s3.competitions.hub.activeEyebrow', langOpts), activeItems],
    ...(visibleUpcoming.length > 0
      ? [['upcoming', t('s3.competitions.hub.upcomingTitle', langOpts), t('s3.competitions.hub.upcomingEyebrow', langOpts), visibleUpcoming]]
      : []),
    ['finished', t('s3.competitions.hub.finishedTitle', langOpts), t('s3.competitions.hub.finishedEyebrow', langOpts), groups.finished],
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

        {!query.loading && !query.error && !(query.data?.competitions || []).some(c => c.state !== 'draft') && (
          <ChampionshipIntroCard />
        )}

        <QueryState query={query.data && !query.data.available ? { ...query, data: { ...query.data, available: true } } : query}>
          {sections.map(([key, title, eyebrow, list]) => (
            <section className="champ-hub-section" key={key} aria-label={eyebrow}>
              <header>
                <small className="champ-eyebrow">{eyebrow}</small>
                <h2>{title}</h2>
              </header>
              {list.length ? (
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
                </div>
              ) : (
                <p className="champ-section-empty">{t('s3.competitions.hub.sectionEmpty', langOpts)}</p>
              )}
            </section>
          ))}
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
