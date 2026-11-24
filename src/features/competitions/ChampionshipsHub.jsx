import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Trophy, Sparkles, Crown, Award, Mic, Coins } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { ChampionshipIntroCard } from './ChampionshipPresentation';
import { useCompetition, useCompetitionQuery, useServerNow } from './CompetitionContext';
import { PreviewNotice, QueryState } from './CompetitionViews';
import { InteractiveCompetitionCard, ComingSoonSeriesCard } from './InteractiveCompetitionCard';
import { competitionPath, groupCompetitions, isCoinScored, safeArtwork } from './model';
import { DEFAULT_AVATAR } from '@/lib/constants';
import './championship-carousel.css';

function PodiumColumn({ title, rows = [], coinScored = false, t, langOpts }) {
  if (!rows.length) return null;
  return (
    <div className="champ-hof-col">
      <h4>{title}</h4>
      <ul>
        {rows.slice(0, 3).map(row => {
          const name = row.display_name || t('s3.competitions.board.competitorFallback', langOpts);
          const profileUrl = row.visible && !row.profile_hidden && row.profile_id ? `/user/${row.profile_id}` : null;
          const medal = row.rank === 1 ? '🥇' : row.rank === 2 ? '🥈' : '🥉';
          const content = (
            <>
              <span className="champ-hof-medal" aria-hidden="true">{medal}</span>
              <img
                src={row.avatar_url || DEFAULT_AVATAR}
                alt=""
                className="champ-hof-avatar"
                onError={e => { e.currentTarget.src = DEFAULT_AVATAR; }}
              />
              <span className="champ-hof-name">{name}</span>
              <strong dir="ltr" className={coinScored ? 'champ-score-coins' : undefined}>
                {coinScored && <Coins size={13} aria-hidden="true" />}
                {Number(row.score || 0).toLocaleString()}
              </strong>
            </>
          );
          return (
            <li key={`${row.rank}-${row.user_id}`}>
              {profileUrl ? <Link to={profileUrl}>{content}</Link> : <div>{content}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function HallOfFameSection({ hofQuery, isAr, t, langOpts }) {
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
            const coinScored = isCoinScored(c);
            const giftName = isAr
              ? (c.gift_snapshot?.name_ar || c.gift_snapshot?.name_en)
              : (c.gift_snapshot?.name_en || c.gift_snapshot?.name_ar);
            const giftSrc = safeArtwork(c.gift_snapshot?.icon_url);
            return (
              <article key={c.id} className="champ-hof-card">
                <div className="champ-hof-card-head">
                  <div className="champ-hof-gift">
                    {giftSrc ? <img src={giftSrc} alt="" /> : coinScored ? <Crown size={22} /> : <Award size={20} />}
                  </div>
                  <div>
                    <Link to={competitionPath(c.id)} className="champ-hof-link">
                      <h3>{c.title}</h3>
                    </Link>
                    {coinScored ? (
                      <small>{t('s3.competitions.grand.scoringHint', langOpts)}</small>
                    ) : (
                      giftName && <small>{giftName}</small>
                    )}
                  </div>
                </div>
                <div className="champ-hof-columns">
                  <PodiumColumn
                    title={t('s3.competitions.tabs.senders', langOpts)}
                    rows={c.sender_podium}
                    coinScored={coinScored}
                    t={t}
                    langOpts={langOpts}
                  />
                  <PodiumColumn
                    title={t('s3.competitions.tabs.receivers', langOpts)}
                    rows={c.receiver_podium}
                    coinScored={coinScored}
                    t={t}
                    langOpts={langOpts}
                  />
                </div>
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

  const activeSeriesTypes = new Set(
    groups.active.map(c => c.competition_type || 'weekly_gift')
  );
  const seenUpcomingSeries = new Set();
  const visibleUpcoming = groups.upcoming
    .slice()
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .filter(c => {
      const series = c.competition_type || 'weekly_gift';
      if (activeSeriesTypes.has(series) || seenUpcomingSeries.has(series)) return false;
      seenUpcomingSeries.add(series);
      return true;
    });

  const sections = [
    ['active', t('s3.competitions.hub.activeTitle', langOpts), t('s3.competitions.hub.activeEyebrow', langOpts), groups.active],
    ...(visibleUpcoming.length > 0
      ? [['upcoming', t('s3.competitions.hub.upcomingTitle', langOpts), t('s3.competitions.hub.upcomingEyebrow', langOpts), visibleUpcoming]]
      : []),
    ['finished', t('s3.competitions.hub.finishedTitle', langOpts), t('s3.competitions.hub.finishedEyebrow', langOpts), groups.finished],
  ];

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

        <HallOfFameSection hofQuery={hofQuery} isAr={isAr} t={t} langOpts={langOpts} />

        <section className="champ-hub-section" aria-label={t('s3.competitions.comingSoonSeries.sectionTitle', langOpts)}>
          <header>
            <small className="champ-eyebrow">{t('s3.competitions.comingSoonSeries.sectionEyebrow', langOpts)}</small>
            <h2>{t('s3.competitions.comingSoonSeries.sectionTitle', langOpts)}</h2>
          </header>
          <div className="champ-soon-grid">
            <ComingSoonSeriesCard seriesKey="voice_rooms" />
          </div>
        </section>
      </main>
    </>
  );
}
