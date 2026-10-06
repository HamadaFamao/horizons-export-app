import React, { useCallback, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Info, Trophy } from 'lucide-react';
import { useCompetition, useCompetitionQuery, useDeadlineRefresh, useServerNow } from './CompetitionContext';
import { BannerArtwork, Countdown, CycleStatus, GiftArtwork, Leaderboard, ModeTabs, PreviewNotice, QueryState, RewardsView, RulesView } from './CompetitionViews';
import { periodText, visibleLeaderboard } from './model';
export default function WeeklyChampionship() {
  const { competitionId } = useParams();
  return <ChampionshipDetail key={competitionId} competitionId={competitionId}/>;
}
export function ChampionshipDetail({ competitionId }) {
  const { adapter, arabic: ar } = useCompetition();
  const [mode, setMode] = useState('sender');
  const load = useCallback(signal => adapter.getCompetition(competitionId, { signal }), [adapter, competitionId]);
  const query = useCompetitionQuery(load, 'cycle:' + competitionId);
  const loadBoard = useCallback(signal => adapter.getLeaderboard(competitionId, mode, { signal }), [adapter, competitionId, mode]);
  const board = useCompetitionQuery(loadBoard, competitionId + ':' + mode, { enabled: Boolean(query.data?.competition) });
  const cycle = query.data?.competition;
  const cancelled = cycle?.state === 'cancelled' || Boolean(cycle?.cancellation_reason);
  const now = useServerNow(query.data?.server_time, query.receivedAt);
  useDeadlineRefresh(cycle, now, query.refresh);
  return <main className="champ-page" dir={ar ? 'rtl' : 'ltr'}><PreviewNotice/><Link className="champ-back" to="/championships"><ArrowLeft size={17}/>{ar ? 'كل البطولات' : 'All championships'}</Link>
    <QueryState query={query}>{cycle ? <>
      <header className="champ-hero"><BannerArtwork banner={cycle.banner} className="champ-hero-backdrop"/><div className="champ-hero-copy"><div className="champ-eyebrow"><Trophy size={16}/>{ar ? 'بطولة الهدايا الأسبوعية' : 'WEEKLY GIFT CHAMPIONSHIP'}</div><CycleStatus cycle={cycle}/><h1>{cycle.title}</h1><p>{ar ? 'هدية الأسبوع' : 'THIS WEEK’S GIFT'} <strong>{ar ? cycle.gift_snapshot.name_ar || cycle.gift_snapshot.name_en : cycle.gift_snapshot.name_en}</strong></p><Countdown cycle={cycle} now={now}/></div><GiftArtwork key={cycle.gift_snapshot.icon_url} gift={cycle.gift_snapshot}/></header>
      <p className="champ-period">{periodText(cycle, ar)}</p>
      {cycle.state === 'settlement_pending' && <p className="champ-warning">{ar ? 'انتهت فترة النقاط. الترتيب المعروض مؤقت لحد تأكيد النتائج.' : 'Scoring has ended. Rankings remain provisional until results are confirmed.'}</p>}
      {!cancelled && ['settled', 'archived'].includes(cycle.state) && <p className="champ-final-note">{ar ? 'نتائج محفوظة لهذه الدورة. ملخص الجوائز موضح بالأسفل.' : 'Saved results for this cycle. Reward summaries are shown below.'}</p>}
      {cancelled && <p className="champ-warning">{ar ? 'البطولة ملغاة. لا يوجد إعلان فائزين.' : 'This competition was cancelled. No winners are announced.'}</p>}
      <ModeTabs mode={mode} onChange={setMode}/>
      <details className="champ-info" key={mode}><summary><Info size={18}/>{ar ? 'القواعد والجوائز' : 'Rules & rewards'}<span aria-hidden="true">+</span></summary><div className="champ-info-body"><RulesView cycle={cycle}/><RewardsView cycle={cycle} mode={mode} catalog={query.data.reward_catalog}/></div></details>
      <section id="champ-leaderboard-panel" role="tabpanel" aria-labelledby={'champ-tab-' + mode} tabIndex={0}>
        {cancelled ? <div className="champ-empty">{ar ? 'تاريخ البطولة محفوظ، من غير توزيع جوائز.' : 'Competition history is preserved without awarding prizes.'}</div> :
          <QueryState query={board}>{board.data?.available && <Leaderboard cycle={cycle} mode={mode} result={visibleLeaderboard(board.data, cycle)}/>}</QueryState>}
      </section>
      {!cancelled && ['settled', 'archived'].includes(cycle.state) && <section className="champ-finished-rewards"><RewardsView cycle={cycle} mode={mode} catalog={query.data.reward_catalog}/></section>}
    </> : <div className="champ-empty"><h1>{ar ? 'البطولة غير موجودة' : 'Competition not found'}</h1><p>{ar ? 'ارجع للبطولات لاختيار دورة متاحة.' : 'Return to Championships to find an available cycle.'}</p></div>}</QueryState>
  </main>;
}
