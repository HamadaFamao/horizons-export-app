import React, { useCallback } from 'react';
import {redactCompetitorIdentities} from './identities';
import {useIdentityFreshness} from './useIdentityFreshness';
import { RefreshCw } from 'lucide-react';
import { useCompetition, useCompetitionQuery } from './CompetitionContext';
import { Leaderboard, QueryState } from './CompetitionViews';
import { CLOSED_STATES, leaderboardCycle, rankingPresentation, validateLeaderboardResponse, visibleLeaderboard } from './model';

// Shared read-only surface. The adapter remains responsible for approved reads.
export default function CompetitionLeaderboard({ cycle, mode }) {
  const { adapter, arabic: ar } = useCompetition();
  const { id, state, revision, contract_version, cancellation_reason: cancellation } = cycle;
  const cancelled = state === 'cancelled' || Boolean(cancellation);
  const enabled = state !== 'draft' && !cancelled;
  const load = useCallback(async (signal, onProgress) => {
    const result = await adapter.getLeaderboard(id, mode, { signal, onProgress: partial => onProgress?.(validateLeaderboardResponse(leaderboardCycle({id,state,revision,contract_version},partial),partial,mode)) });
    return validateLeaderboardResponse(leaderboardCycle({ id, state, revision, contract_version }, result), result, mode);
  }, [adapter, id, mode, state, revision, contract_version]);
  const query = useCompetitionQuery(load, id + ':' + mode, { enabled, poll: adapter.liveIdentities || !CLOSED_STATES.includes(state) });
  const identityFresh = useIdentityFreshness(query);
  const displayedCycle = leaderboardCycle(cycle, query.data);
  const displayedBoard = query.data?.identity_state && !identityFresh ? redactCompetitorIdentities(query.data) : query.data;
  const sampledAt = query.data?.server_time;
  const stamp = Number.isFinite(Date.parse(sampledAt)) ? new Intl.DateTimeFormat(ar ? 'ar' : 'en-GB', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC',
  }).format(new Date(sampledAt)) : null;
  if(adapter.signedOut) return <p className="champ-empty">{ar?'سجّل الدخول لعرض ترتيب المنافسين وترتيبك.':'Sign in to see the leaderboard and your rank.'}</p>;
  if (!enabled) return <div className="champ-empty">{cancelled
    ? (ar ? 'تاريخ البطولة محفوظ، من غير توزيع جوائز.' : 'Competition history is preserved without awarding prizes.')
    : (ar ? 'المسودة ليس لها ترتيب منافسين.' : 'Drafts do not have a leaderboard.')}</div>;
  return <div className="champ-results" aria-busy={Boolean(query.loading || query.refreshing)}>
    <div className="champ-results-toolbar">
      <p>{stamp ? <>{ar ? 'آخر بيانات متاحة: ' : 'Last available update: '}<time dateTime={sampledAt}>{stamp} · UTC</time></> : (ar ? 'جاري تحميل بيانات الترتيب' : 'Loading ranking data')}</p>
      <button type="button" className="champ-button champ-button--quiet" onClick={query.refresh} disabled={query.loading || query.refreshing}>
        <RefreshCw size={15}/>{query.refreshing ? (ar ? 'جاري التحديث…' : 'Refreshing…') : (ar ? 'تحديث الترتيب' : 'Refresh rankings')}
      </button>
    </div>
    <QueryState query={query}>{query.data?.available && <>
      {['settlement_pending', 'settled', 'archived'].includes(displayedCycle.state) && !rankingPresentation(displayedCycle, query.data).final &&
        <p className="champ-warning">{ar ? 'الترتيب المتاح مؤقت. لم تصل النتائج النهائية بعد.' : 'Available rankings are provisional. Final results have not arrived yet.'}</p>}
      {query.data.identity_state && !identityFresh && Boolean(query.data.rows?.length || query.data.my_entry) && <p className="champ-muted" data-identity-state="unavailable">{ar
        ? (query.data.identity_state==='loading'?'جاري تحميل أسماء وصور المنافسين…':'تفاصيل المنافسين غير متاحة حاليًا. الترتيب والنقاط محفوظان.')
        : (query.data.identity_state==='loading'?'Loading competitor names and photos…':'Competitor details are currently unavailable. Ranks and scores are preserved.')}</p>}
      <Leaderboard cycle={displayedCycle} mode={mode} result={visibleLeaderboard(displayedBoard, displayedCycle)}/>
    </>}</QueryState>
  </div>;
}
