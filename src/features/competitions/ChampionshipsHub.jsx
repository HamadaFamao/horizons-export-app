import { ChampionshipIntroCard } from './ChampionshipPresentation';
import React, { useCallback } from 'react';
import { Trophy, Sparkles } from 'lucide-react';
import { useCompetition, useCompetitionQuery, useServerNow } from './CompetitionContext';
import { CompetitionCard, PreviewNotice, QueryState } from './CompetitionViews';
import { groupCompetitions } from './model';
export default function ChampionshipsHub() {
  const { adapter, arabic: ar } = useCompetition();
  const load = useCallback(signal => adapter.listCompetitions({ signal }), [adapter]);
  const query = useCompetitionQuery(load, 'hub');
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  const groups = groupCompetitions(query.data?.competitions || []);
  const sections = [
    ['active', ar ? 'نافس دلوقتي' : 'Make this week yours', ar ? 'بطولات جارية' : 'ACTIVE'],
    ['upcoming', ar ? 'استعد للجولة الجاية' : 'Something to look forward to', ar ? 'قريبًا' : 'UPCOMING'],
    ['finished', ar ? 'لحظات تستاهل نفتكرها' : 'A place in the history', ar ? 'انتهت والأرشيف' : 'FINISHED & ARCHIVE'],
  ];
  return <main className="champ-page champ-public-page" dir={ar ? 'rtl' : 'ltr'}><PreviewNotice/>
    <header className="champ-hub-header"><span className="champ-eyebrow"><Trophy size={17}/>{ar ? 'بطولات FAMO' : 'FAMO CHAMPIONSHIPS'}</span><h1>{ar ? 'هدية صغيرة. لحظة كبيرة.' : 'Small Gifts. Big moments.'}</h1><p>{ar ? 'نافس، شجّع، وشارك في حكاية جديدة كل أسبوع.' : 'Compete, cheer each other on, and be part of a new story every week.'}</p><Sparkles className="champ-header-spark" size={42} aria-hidden="true"/></header>
    {!query.loading && !query.error && !(query.data?.competitions || []).some(c => c.competition_type === 'weekly_gift' && c.state !== 'draft') && <ChampionshipIntroCard/>}
    <QueryState query={query.data && !query.data.available ? {...query,data:{...query.data,available:true}} : query}>{sections.map(([key, title, eyebrow]) => <section className="champ-hub-section" key={key} aria-label={eyebrow}><header><small className="champ-eyebrow">{eyebrow}</small><h2>{title}</h2></header>
      {groups[key].length ? <div className="champ-cards">{groups[key].map(c => <CompetitionCard key={c.id} cycle={c} now={now}/>)}</div> : <p className="champ-section-empty">{ar ? 'مفيش بطولات في القسم ده حاليًا.' : 'No competitions in this section yet.'}</p>}
    </section>)}{query.data?.history_truncated && <p className="champ-muted">{ar ? 'أحدث 200 بطولة متاحة هنا.' : 'The latest 200 championships are available here.'}</p>}</QueryState>
  </main>;
}
