import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Gift, Trophy } from 'lucide-react';
import { useCompetition, useCompetitionQuery, useDeadlineRefresh, useServerNow } from './CompetitionContext';
import { ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView } from './CompetitionViews';
import { ChampionshipHero, PreparingLeaderboard, featuredWeekly } from './ChampionshipPresentation';
import CompetitionLeaderboardPanels from './CompetitionLeaderboardPanels';
import './championship-focus.css';
export default function WeeklyChampionship() {
  const { competitionId } = useParams();
  return <ChampionshipDetail key={competitionId} competitionId={competitionId}/>;
}
export function ChampionshipDetail({ competitionId }) {
  const { adapter, arabic: ar } = useCompetition();
  const [mode, setMode] = useState('sender');
  const [senderPrefetch, setSenderPrefetch] = useState(null);
  const series = competitionId === 'weekly-gift';
  const load = useCallback(signal => series ? adapter.listCompetitions({signal}) : adapter.getCompetition(competitionId, { signal }), [adapter, competitionId, series]);
  const query = useCompetitionQuery(load, 'cycle:' + competitionId);
  useEffect(() => {
    if (series || !adapter.liveIdentities || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(competitionId || '')) {
      setSenderPrefetch(null);
      return;
    }
    const controller = new AbortController(), listeners = new Set(), progress = [];
    const entry = {
      adapter, id: competitionId, mode: 'sender',
      subscribe(listener) { for (const item of progress) listener(item); listeners.add(listener); return () => listeners.delete(listener); },
    };
    entry.promise = Promise.resolve().then(() => adapter.getLeaderboard(competitionId, 'sender', {
      signal: controller.signal,
      onProgress: partial => { progress.push(partial); for (const listener of listeners) { try { listener(partial); } catch {} } },
    }));
    entry.promise.catch(() => {});
    setSenderPrefetch(entry);
    return () => { controller.abort(); listeners.clear(); };
  }, [adapter, competitionId, series]);
  const activePrefetch = senderPrefetch?.adapter === adapter && senderPrefetch.id === competitionId ? senderPrefetch : null;
  const cycle = series ? featuredWeekly(query.data?.competitions) : query.data?.competition;
  const preparing = series && !query.loading && !query.error && !cycle;
  const cancelled = cycle?.state === 'cancelled' || Boolean(cycle?.cancellation_reason);
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  useDeadlineRefresh(cycle, now, query.refresh);
  const surface = <>
    <header className="champ-hero"><ChampionshipHero cycle={cycle} now={now} detail mode={mode}/></header>
    {!cancelled && ['settled', 'archived'].includes(cycle?.state) && <p className="champ-final-note">{ar ? 'الدورة انتهت. حالة الترتيب والجوائز موضحة بالأسفل.' : 'This cycle has ended. Ranking and reward status are shown below.'}</p>}
    {cancelled && <p className="champ-warning">{ar ? 'البطولة ملغاة. لا يوجد إعلان فائزين.' : 'This competition was cancelled. No winners are announced.'}</p>}

    <ModeTabs mode={mode} onChange={setMode}/>
    {preparing ? <PreparingLeaderboard mode={mode}/> : cancelled ? <div className="champ-empty">{ar ? 'تاريخ البطولة محفوظ، من غير توزيع جوائز.' : 'Competition history is preserved without awarding prizes.'}</div> : <CompetitionLeaderboardPanels cycle={cycle} mode={mode} senderPrefetch={activePrefetch}/>}
    {preparing ? <section className="champ-rewards-soon"><div><Gift size={24}/><h2>{ar ? 'جوائز تستاهل المنافسة' : 'Something worth playing for'}</h2><p>{ar ? 'مجموعة مستقلة لكل ترتيب. تفاصيل الجوائز ومراكز الفوز تُعلن قبل البداية.' : 'A separate collection for each leaderboard. Rewards and prize positions will be announced before the start.'}</p></div><span><Trophy size={26}/>{ar ? 'التفاصيل قريبًا' : 'Details coming soon'}</span></section> :
      <details className="champ-info" key={mode}><summary>{ar ? 'الجوائز والقواعد الكاملة' : 'Rewards & full rules'}<span aria-hidden="true">+</span></summary><div className="champ-info-body"><RewardsView cycle={cycle} mode={mode} catalog={query.data?.reward_catalog}/><RulesView cycle={cycle}/></div></details>}
  </>;
  return <main className="champ-page champ-public-page champ-detail-page" dir={ar ? 'rtl' : 'ltr'}><PreviewNotice/><Link className="champ-back" to="/championships"><ArrowLeft size={17}/>{ar ? 'كل البطولات' : 'All championships'}</Link>
    {preparing ? surface : <QueryState query={query}>{cycle ? surface : <div className="champ-empty"><h1>{ar ? 'البطولة غير موجودة' : 'Competition not found'}</h1></div>}</QueryState>}
  </main>;
}
