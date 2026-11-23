import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Gift, Trophy, Mic, Sparkles } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useCompetition, useCompetitionQuery, useDeadlineRefresh, useServerNow } from './CompetitionContext';
import { ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView } from './CompetitionViews';
import { ChampionshipHero, PreparingLeaderboard, featuredWeekly } from './ChampionshipPresentation';
import CompetitionLeaderboardPanels from './CompetitionLeaderboardPanels';
import CompetitionIdentitySettings from './CompetitionIdentitySettings';
import './championship-focus.css';

export default function WeeklyChampionship() {
  const { competitionId } = useParams();
  return <ChampionshipDetail key={competitionId} competitionId={competitionId} />;
}

export function ChampionshipDetail({ competitionId }) {
  const { adapter, arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = arabic ? 'rtl' : i18n.dir();
  const [mode, setMode] = useState('sender');
  const [senderPrefetch, setSenderPrefetch] = useState(null);
  const series = competitionId === 'weekly-gift';

  const load = useCallback(
    signal => (series ? adapter.listCompetitions({ signal }) : adapter.getCompetition(competitionId, { signal })),
    [adapter, competitionId, series]
  );
  const query = useCompetitionQuery(load, 'cycle:' + competitionId);

  useEffect(() => {
    if (series || !adapter.liveIdentities || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(competitionId || '')) {
      setSenderPrefetch(null);
      return;
    }
    const controller = new AbortController(), listeners = new Set(), progress = [];
    const entry = {
      adapter, id: competitionId, mode: 'sender',
      subscribe(listener) {
        for (const item of progress) listener(item);
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    entry.promise = Promise.resolve().then(() =>
      adapter.getLeaderboard(competitionId, 'sender', {
        signal: controller.signal,
        onProgress: partial => {
          progress.push(partial);
          for (const listener of listeners) {
            try { listener(partial); } catch {}
          }
        },
      })
    );
    entry.promise.catch(() => {});
    setSenderPrefetch(entry);
    return () => {
      controller.abort();
      listeners.clear();
    };
  }, [adapter, competitionId, series]);

  const activePrefetch = senderPrefetch?.adapter === adapter && senderPrefetch.id === competitionId ? senderPrefetch : null;
  const cycle = series ? featuredWeekly(query.data?.competitions) : query.data?.competition;
  const preparing = series && !query.loading && !query.error && !cycle;
  const cancelled = cycle?.state === 'cancelled' || Boolean(cycle?.cancellation_reason);
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  useDeadlineRefresh(cycle, now, query.refresh);

  const giftCost = Number(cycle?.gift_snapshot?.cost || 0);
  const giftName = (arabic || i18n.language?.startsWith('ar'))
    ? (cycle?.gift_snapshot?.name_ar || cycle?.gift_snapshot?.name_en)
    : (cycle?.gift_snapshot?.name_en || cycle?.gift_snapshot?.name_ar);

  const surface = (
    <>
      <header className="champ-hero">
        <ChampionshipHero cycle={cycle} now={now} detail mode={mode} />
      </header>

      {!cancelled && cycle && ['active', 'scheduled'].includes(cycle.state) && (
        <section className="champ-participate-bar" aria-label={t('s3.competitions.detail.participateCta', langOpts)}>
          <div className="champ-participate-copy">
            <strong>
              <Sparkles size={16} aria-hidden="true" />
              {cycle.state === 'active'
                ? t('s3.competitions.detail.participateActiveTitle', { gift: giftName || '', cost: giftCost, ...langOpts })
                : t('s3.competitions.detail.participateScheduledTitle', { gift: giftName || '', cost: giftCost, ...langOpts })}
            </strong>
            <p>{t('s3.competitions.detail.participateBody', langOpts)}</p>
          </div>
          <Link to="/rooms" className="champ-button">
            <Mic size={16} aria-hidden="true" />
            <span>{t('s3.competitions.detail.participateCta', langOpts)}</span>
          </Link>
        </section>
      )}

      {!cancelled && ['settled', 'archived'].includes(cycle?.state) && (
        <p className="champ-final-note">{t('s3.competitions.detail.cycleEndedNote', langOpts)}</p>
      )}
      {cancelled && <p className="champ-warning">{t('s3.competitions.detail.cancelledWarning', langOpts)}</p>}

      <ModeTabs mode={mode} onChange={setMode} />

      {preparing ? (
        <PreparingLeaderboard mode={mode} />
      ) : cancelled ? (
        <div className="champ-empty">{t('s3.competitions.leaderboard.cancelledHistory', langOpts)}</div>
      ) : (
        <CompetitionLeaderboardPanels cycle={cycle} mode={mode} senderPrefetch={activePrefetch} />
      )}

      <CompetitionIdentitySettings />

      {preparing ? (
        <section className="champ-rewards-soon">
          <div>
            <Gift size={24} />
            <h2>{t('s3.competitions.detail.rewardsSoonTitle', langOpts)}</h2>
            <p>{t('s3.competitions.detail.rewardsSoonBody', langOpts)}</p>
          </div>
          <span>
            <Trophy size={26} />
            {t('s3.competitions.detail.detailsComingSoon', langOpts)}
          </span>
        </section>
      ) : (
        <>
          <section className="champ-info champ-prizes-visible" aria-label={t('s3.competitions.rewards.senderRewards', langOpts)}>
            <div className="champ-info-body">
              <RewardsView cycle={cycle} mode={mode} catalog={query.data?.reward_catalog} />
            </div>
          </section>
          <details className="champ-info" key={mode}>
            <summary>
              {t('s3.competitions.detail.rewardsAndRules', langOpts)}
              <span aria-hidden="true">+</span>
            </summary>
            <div className="champ-info-body">
              <RulesView cycle={cycle} />
            </div>
          </details>
        </>
      )}
    </>
  );

  return (
    <>
      <AppHeader />
      <main className="champ-page champ-public-page champ-detail-page" dir={dir}>
        <PreviewNotice />
        <Link className="champ-back" to="/championships">
          <ArrowLeft size={17} />
          {t('s3.competitions.detail.allChampionships', langOpts)}
        </Link>
        {preparing ? (
          surface
        ) : (
          <QueryState query={query}>
            {cycle ? (
              surface
            ) : (
              <div className="champ-empty">
                <h1>{t('s3.competitions.detail.notFound', langOpts)}</h1>
              </div>
            )}
          </QueryState>
        )}
      </main>
    </>
  );
}
