import { ChampionshipIntroCard } from './ChampionshipPresentation';
import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Trophy, Sparkles } from 'lucide-react';
import { useCompetition, useCompetitionQuery, useServerNow } from './CompetitionContext';
import { CompetitionCard, PreviewNotice, QueryState } from './CompetitionViews';
import { groupCompetitions } from './model';
export default function ChampionshipsHub() {
  const { adapter, arabic } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const dir = arabic ? 'rtl' : i18n.dir();
  const load = useCallback(signal => adapter.listCompetitions({ signal }), [adapter]);
  const query = useCompetitionQuery(load, 'hub');
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  const groups = groupCompetitions(query.data?.competitions || []);
  const sections = [
    ['active', t('s3.competitions.hub.activeTitle', langOpts), t('s3.competitions.hub.activeEyebrow', langOpts)],
    ['upcoming', t('s3.competitions.hub.upcomingTitle', langOpts), t('s3.competitions.hub.upcomingEyebrow', langOpts)],
    ['finished', t('s3.competitions.hub.finishedTitle', langOpts), t('s3.competitions.hub.finishedEyebrow', langOpts)],
  ];
  return <main className="champ-page champ-public-page" dir={dir}><PreviewNotice/>
    <header className="champ-hub-header"><span className="champ-eyebrow"><Trophy size={17}/>{t('s3.competitions.common.famoChampionships', langOpts)}</span><h1>{t('s3.competitions.hub.title', langOpts)}</h1><p>{t('s3.competitions.hub.subtitle', langOpts)}</p><Sparkles className="champ-header-spark" size={42} aria-hidden="true"/></header>
    {!query.loading && !query.error && !(query.data?.competitions || []).some(c => c.competition_type === 'weekly_gift' && c.state !== 'draft') && <ChampionshipIntroCard/>}
    <QueryState query={query.data && !query.data.available ? {...query,data:{...query.data,available:true}} : query}>{sections.map(([key, title, eyebrow]) => <section className="champ-hub-section" key={key} aria-label={eyebrow}><header><small className="champ-eyebrow">{eyebrow}</small><h2>{title}</h2></header>
      {groups[key].length ? <div className="champ-cards">{groups[key].map(c => <CompetitionCard key={c.id} cycle={c} now={now}/>)}</div> : <p className="champ-section-empty">{t('s3.competitions.hub.sectionEmpty', langOpts)}</p>}
    </section>)}{query.data?.history_truncated && <p className="champ-muted">{t('s3.competitions.hub.historyTruncated', langOpts)}</p>}</QueryState>
  </main>;
}
