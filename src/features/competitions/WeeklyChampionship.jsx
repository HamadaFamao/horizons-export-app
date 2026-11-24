import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Gift, Trophy } from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import { useCompetition, useCompetitionQuery, useDeadlineRefresh, useServerNow } from './CompetitionContext';
import { ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView, HonorLadderSection } from './CompetitionViews';
import {
  BROADCASTERS_PATH,
  CREATORS_PATH,
  ChampionshipHero,
  PreparingLeaderboard,
  featuredBroadcasterByHorizon,
  featuredBroadcasters,
  featuredCreatorByHorizon,
  featuredCreators,
  featuredGrandGifts,
  featuredVoiceRooms,
  featuredWeekly,
} from './ChampionshipPresentation';
import CompetitionLeaderboardPanels from './CompetitionLeaderboardPanels';
import CompetitionIdentitySettings from './CompetitionIdentitySettings';
import {
  BROADCASTER_HORIZONS,
  BROADCASTER_TYPES,
  CREATOR_HORIZONS,
  CREATOR_TYPES,
  broadcasterHorizon,
  creatorHorizon,
  isBroadcaster,
  isVideoCreator,
  isVoiceRooms,
} from './model';
import './championship-focus.css';

export { BROADCASTERS_PATH, CREATORS_PATH };

export default function WeeklyChampionship() {
  const { competitionId } = useParams();
  return <ChampionshipDetail key={competitionId} competitionId={competitionId} />;
}

export function ChampionshipDetail({ competitionId }) {
  const { adapter, arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const locale = i18n.resolvedLanguage || i18n.language || (arabic ? 'ar' : 'en');
  const dir = arabic ? 'rtl' : i18n.dir();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const typeParam = searchParams.get('type');
  const horizonParam = searchParams.get('horizon');
  const [mode, setMode] = useState(tabParam === 'receiver' ? 'receiver' : 'sender');
  const [identityRefreshKey, setIdentityRefreshKey] = useState(0);
  const [senderPrefetch, setSenderPrefetch] = useState(null);
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(competitionId || '');
  const isWeeklyAlias = competitionId === 'weekly-gift' || (!isUuid && typeParam === 'weekly_gift');
  const isGrandAlias = competitionId === 'grand-gifts' || (!isUuid && typeParam === 'weekly_all_gifts');
  const isVoiceRoomsAlias =
    competitionId === 'voice-rooms' ||
    competitionId === 'daily_voice_rooms' ||
    (!isUuid && typeParam === 'daily_voice_rooms');
  const isBroadcastersAlias =
    competitionId === 'broadcasters' ||
    BROADCASTER_TYPES.includes(competitionId) ||
    (!isUuid && (typeParam === 'broadcasters' || BROADCASTER_TYPES.includes(typeParam)));
  const isCreatorsAlias =
    competitionId === 'creators' ||
    CREATOR_TYPES.includes(competitionId) ||
    (!isUuid && (typeParam === 'creators' || CREATOR_TYPES.includes(typeParam)));
  const series = isWeeklyAlias || isGrandAlias || isVoiceRoomsAlias || isBroadcastersAlias || isCreatorsAlias;

  useEffect(() => {
    if (tabParam === 'sender' || tabParam === 'receiver') {
      setMode(tabParam);
    }
  }, [tabParam]);

  const load = useCallback(
    signal => (series ? adapter.listCompetitions({ signal }) : adapter.getCompetition(competitionId, { signal })),
    [adapter, competitionId, series]
  );
  const query = useCompetitionQuery(load, 'cycle:' + competitionId);
  const knownNonSender =
    isVoiceRooms(query.data?.competition) ||
    isBroadcaster(query.data?.competition) ||
    isVideoCreator(query.data?.competition);

  useEffect(() => {
    if (
      series ||
      knownNonSender ||
      typeParam === 'daily_voice_rooms' ||
      typeParam === 'broadcasters' ||
      BROADCASTER_TYPES.includes(typeParam) ||
      typeParam === 'creators' ||
      CREATOR_TYPES.includes(typeParam) ||
      !adapter.liveIdentities ||
      !isUuid
    ) {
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
  }, [adapter, competitionId, series, knownNonSender, typeParam, isUuid]);

  const handleSelectHorizon = useCallback(
    nextHorizon => {
      const allowed = isCreatorsAlias ? CREATOR_HORIZONS : BROADCASTER_HORIZONS;
      if (!allowed.includes(nextHorizon)) return;
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set('horizon', nextHorizon);
      setSearchParams(nextParams, { replace: true });
    },
    [isCreatorsAlias, searchParams, setSearchParams]
  );

  const activePrefetch = senderPrefetch?.adapter === adapter && senderPrefetch.id === competitionId ? senderPrefetch : null;
  const allCompetitions = query.data?.competitions || [];
  const creatorByHorizon = isCreatorsAlias ? featuredCreatorByHorizon(allCompetitions) : null;
  const defaultCreator = isCreatorsAlias ? featuredCreators(allCompetitions) : null;
  const broadcasterByHorizon = isBroadcastersAlias ? featuredBroadcasterByHorizon(allCompetitions) : null;
  const defaultBroadcaster = isBroadcastersAlias ? featuredBroadcasters(allCompetitions) : null;
  const validHorizonParam = (isCreatorsAlias ? CREATOR_HORIZONS : BROADCASTER_HORIZONS).includes(horizonParam) ? horizonParam : null;
  const explicitTypeHorizon = isCreatorsAlias
    ? (creatorHorizon({ competition_type: competitionId }) || creatorHorizon({ competition_type: typeParam }))
    : (broadcasterHorizon({ competition_type: competitionId }) || broadcasterHorizon({ competition_type: typeParam }));
  const activeHorizon = isCreatorsAlias
    ? (validHorizonParam || explicitTypeHorizon || creatorHorizon(defaultCreator) || 'weekly')
    : (validHorizonParam || explicitTypeHorizon || broadcasterHorizon(defaultBroadcaster) || 'daily');

  const cycle = isCreatorsAlias
    ? (creatorByHorizon?.[activeHorizon] || (!validHorizonParam && !explicitTypeHorizon ? defaultCreator : null))
    : isBroadcastersAlias
      ? (broadcasterByHorizon?.[activeHorizon] || (!validHorizonParam && !explicitTypeHorizon ? defaultBroadcaster : null))
      : isVoiceRoomsAlias
        ? featuredVoiceRooms(allCompetitions)
        : isGrandAlias
          ? featuredGrandGifts(allCompetitions)
          : isWeeklyAlias
            ? featuredWeekly(allCompetitions)
            : query.data?.competition;

  const preparing = series && !query.loading && !query.error && !cycle;
  const creators = isVideoCreator(cycle) || (preparing && isCreatorsAlias);
  const broadcasters = !creators && (isBroadcaster(cycle) || (preparing && isBroadcastersAlias));
  const voiceRooms = !creators && !broadcasters && (isVoiceRooms(cycle) || (preparing && isVoiceRoomsAlias));
  const effectiveMode = creators ? 'creator' : broadcasters ? 'broadcaster' : voiceRooms ? 'room' : mode;
  const cancelled = cycle?.state === 'cancelled' || Boolean(cycle?.cancellation_reason);
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  useDeadlineRefresh(cycle, now, query.refresh);

  const surface = (
    <>
      <header className="champ-hero">
        <ChampionshipHero
          cycle={cycle}
          now={now}
          detail
          mode={effectiveMode}
          catalog={query.data?.reward_catalog || []}
          activeHorizon={creators ? (creatorHorizon(cycle) || activeHorizon) : broadcasters ? (broadcasterHorizon(cycle) || activeHorizon) : null}
          onSelectHorizon={(isCreatorsAlias || isBroadcastersAlias) ? handleSelectHorizon : null}
          broadcasterByHorizon={isBroadcastersAlias ? broadcasterByHorizon : null}
          creatorByHorizon={isCreatorsAlias ? creatorByHorizon : null}
        />
      </header>

      {!cancelled && ['settled', 'archived'].includes(cycle?.state) && (
        <p className="champ-final-note">{t('s3.competitions.detail.cycleEndedNote', langOpts)}</p>
      )}
      {cancelled && <p className="champ-warning">{t('s3.competitions.detail.cancelledWarning', langOpts)}</p>}

      {!voiceRooms && !broadcasters && !creators && <ModeTabs mode={mode} onChange={setMode} cycle={cycle} />}

      {preparing ? (
        <PreparingLeaderboard mode={effectiveMode} />
      ) : cancelled ? (
        <div className="champ-empty">{t('s3.competitions.leaderboard.cancelledHistory', langOpts)}</div>
      ) : (
        <CompetitionLeaderboardPanels
          cycle={cycle}
          mode={effectiveMode}
          senderPrefetch={(voiceRooms || broadcasters || creators) ? null : activePrefetch}
          identityRefreshKey={identityRefreshKey}
        />
      )}

      {!voiceRooms && !broadcasters && !creators && <CompetitionIdentitySettings onUpdated={() => setIdentityRefreshKey(n => n + 1)} />}

      {preparing ? (
        <>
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
          {creators && (
            <section
              className="champ-info champ-prizes-visible"
              aria-label={t('s3.competitions.creators.ladderTitle', langOpts)}
            >
              <div className="champ-info-body">
                <HonorLadderSection track="video_creator" locale={locale} t={t} langOpts={langOpts} />
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          <section
            className="champ-info champ-prizes-visible"
            aria-label={
              creators
                ? t('s3.competitions.creators.rewardsTab', langOpts)
                : broadcasters
                  ? t('s3.competitions.broadcasters.rewardsTab', langOpts)
                  : voiceRooms
                    ? t('s3.competitions.voiceRooms.rewardsTitle', langOpts)
                    : effectiveMode === 'sender'
                      ? t('s3.competitions.rewards.senderRewards', langOpts)
                      : t('s3.competitions.rewards.receiverRewards', langOpts)
            }
          >
            <div className="champ-info-body">
              <RewardsView cycle={cycle} mode={effectiveMode} catalog={query.data?.reward_catalog || []} />
            </div>
          </section>
          <details className="champ-info" key={effectiveMode}>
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
