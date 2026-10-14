import CompetitionIdentitySettings from './CompetitionIdentitySettings';
import React, { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Gift, Trophy } from 'lucide-react';
import { useCompetition, useCompetitionQuery, useDeadlineRefresh, useServerNow } from './CompetitionContext';
import { ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView } from './CompetitionViews';
import { ChampionshipHero, ChampionshipInfo, PreparingLeaderboard, featuredWeekly } from './ChampionshipPresentation';
import CompetitionLeaderboard from './CompetitionLeaderboard';
export default function WeeklyChampionship() {
  const { competitionId } = useParams();
  return <ChampionshipDetail key={competitionId} competitionId={competitionId}/>;
}
export function ChampionshipDetail({ competitionId }) {
  const { adapter, arabic: ar } = useCompetition();
  const [mode, setMode] = useState('sender');
  const series = competitionId === 'weekly-gift';
  const load = useCallback(signal => series ? adapter.listCompetitions({signal}) : adapter.getCompetition(competitionId, { signal }), [adapter, competitionId, series]);
  const query = useCompetitionQuery(load, 'cycle:' + competitionId);
  const cycle = series ? featuredWeekly(query.data?.competitions) : query.data?.competition;
  const preparing = series && !query.loading && !query.error && !cycle;
  const cancelled = cycle?.state === 'cancelled' || Boolean(cycle?.cancellation_reason);
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  useDeadlineRefresh(cycle, now, query.refresh);
  const surface = <>
    <header className="champ-hero"><ChampionshipHero cycle={cycle} now={now}/></header>
    <div className="champ-detail-intro"><div><span className="champ-eyebrow">{ar ? 'هدية واحدة · ترتيبان' : 'ONE GIFT · TWO LEADERBOARDS'}</span><p>{ar ? 'اختار جانب المنافسة وتابع اللحظة.' : 'Choose your side of the story.'}</p></div><ChampionshipInfo cycle={cycle} mode={mode}/></div>
    {!cancelled && ['settled', 'archived'].includes(cycle?.state) && <p className="champ-final-note">{ar ? 'الدورة انتهت. حالة الترتيب والجوائز موضحة بالأسفل.' : 'This cycle has ended. Ranking and reward status are shown below.'}</p>}
    {cancelled && <p className="champ-warning">{ar ? 'البطولة ملغاة. لا يوجد إعلان فائزين.' : 'This competition was cancelled. No winners are announced.'}</p>}
    <CompetitionIdentitySettings/>
    <ModeTabs mode={mode} onChange={setMode}/>
    {preparing ? <PreparingLeaderboard mode={mode}/> : <section id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-' + mode} tabIndex={0}>{cancelled ? <div className="champ-empty">{ar ? 'تاريخ البطولة محفوظ، من غير توزيع جوائز.' : 'Competition history is preserved without awarding prizes.'}</div> : <CompetitionLeaderboard cycle={cycle} mode={mode}/>}</section>}
    {preparing ? <section className="champ-rewards-soon"><div><Gift size={24}/><h2>{ar ? 'جوائز تستاهل المنافسة' : 'Something worth playing for'}</h2><p>{ar ? 'مجموعة مستقلة لكل ترتيب. تفاصيل الجوائز ومراكز الفوز تُعلن قبل البداية.' : 'A separate collection for each leaderboard. Rewards and prize positions will be announced before the start.'}</p></div><span><Trophy size={26}/>{ar ? 'التفاصيل قريبًا' : 'Details coming soon'}</span></section> :
      <details className="champ-info" key={mode}><summary>{ar ? 'الجوائز والقواعد الكاملة' : 'Rewards & full rules'}<span aria-hidden="true">+</span></summary><div className="champ-info-body"><RewardsView cycle={cycle} mode={mode} catalog={query.data?.reward_catalog}/><RulesView cycle={cycle}/></div></details>}
  </>;
  return <main className="champ-page champ-public-page" dir={ar ? 'rtl' : 'ltr'}><PreviewNotice/><Link className="champ-back" to="/championships"><ArrowLeft size={17}/>{ar ? 'كل البطولات' : 'All championships'}</Link>
    {preparing ? surface : <QueryState query={query}>{cycle ? surface : <div className="champ-empty"><h1>{ar ? 'البطولة غير موجودة' : 'Competition not found'}</h1></div>}</QueryState>}
  </main>;
}
