import React, { useCallback, useRef } from 'react';
import {redactCompetitorIdentities} from './identities';
import {useIdentityFreshness} from './useIdentityFreshness';
import { RefreshCw } from 'lucide-react';
import { useCompetition, useCompetitionQuery } from './CompetitionContext';
import { Leaderboard, QueryState } from './CompetitionViews';
import { CLOSED_STATES, leaderboardCycle, rankingPresentation, validateLeaderboardResponse, visibleLeaderboard } from './model';

// Shared read-only surface. The adapter remains responsible for approved reads.
export default function CompetitionLeaderboard({ cycle, mode, active = true, prefetch=null }) {
  const { adapter, arabic: ar } = useCompetition();
  const { id, state, revision, contract_version, cancellation_reason: cancellation } = cycle;
  const cancelled = state === 'cancelled' || Boolean(cancellation);
  const enabled = state !== 'draft' && !cancelled;
  const pendingPrefetch = useRef(null);
  if (prefetch && pendingPrefetch.current?.entry !== prefetch) pendingPrefetch.current = {entry:prefetch, consumed:false};
  const load = useCallback(async (signal, onProgress) => {
    const publish = partial => onProgress?.(validateLeaderboardResponse(leaderboardCycle({id,state,revision,contract_version},partial),partial,mode));
    const first = pendingPrefetch.current;
    if (prefetch && first?.entry === prefetch && !first.consumed) {
      first.consumed = true;
      const unsubscribe = prefetch.subscribe(publish);
      try {
        const result = await prefetch.promise;
        signal?.throwIfAborted();
        return validateLeaderboardResponse(leaderboardCycle({id,state,revision,contract_version},result),result,mode);
      } catch (error) {
        if (signal?.aborted) throw error;
        const result = await adapter.getLeaderboard(id,mode,{signal,onProgress:publish});
        return validateLeaderboardResponse(leaderboardCycle({id,state,revision,contract_version},result),result,mode);
      } finally { unsubscribe(); if(signal?.aborted)first.consumed=false; }
    }
    const result = await adapter.getLeaderboard(id, mode, { signal, onProgress: publish });
    return validateLeaderboardResponse(leaderboardCycle({ id, state, revision, contract_version }, result), result, mode);
  }, [adapter, id, mode, state, revision, contract_version, prefetch]);
  const query = useCompetitionQuery(load, id + ':' + mode, { enabled, active, poll: adapter.liveIdentities || !CLOSED_STATES.includes(state) });
  const identityFresh = useIdentityFreshness(query);
  const displayedCycle = leaderboardCycle(cycle, query.data);
  const displayedBoard = query.data?.identity_state && !identityFresh ? redactCompetitorIdentities(query.data) : query.data;
  if(adapter.signedOut) return <p className="champ-empty">{ar?'سجّل الدخول لعرض ترتيب المنافسين وترتيبك.':'Sign in to see the leaderboard and your rank.'}</p>;
  if (!enabled) return <div className="champ-empty">{cancelled
    ? (ar ? 'تاريخ البطولة محفوظ، من غير توزيع جوائز.' : 'Competition history is preserved without awarding prizes.')
    : (ar ? 'المسودة ليس لها ترتيب منافسين.' : 'Drafts do not have a leaderboard.')}</div>;
  return <div className="champ-results" aria-busy={Boolean(query.loading || query.refreshing)}>
    <QueryState query={query}>{query.data?.available && <>
      {['settlement_pending', 'settled', 'archived'].includes(displayedCycle.state) && !rankingPresentation(displayedCycle, query.data).final &&
        <p className="champ-warning">{ar ? 'الترتيب المتاح مؤقت. لم تصل النتائج النهائية بعد.' : 'Available rankings are provisional. Final results have not arrived yet.'}</p>}
      {query.data.identity_state && !identityFresh && Boolean(query.data.rows?.length || query.data.my_entry) && <p className="champ-muted" data-identity-state="unavailable">{ar
        ? (query.data.identity_state==='loading'?'جاري تحميل أسماء وصور المنافسين…':'تفاصيل المنافسين غير متاحة حاليًا. الترتيب والنقاط محفوظان.')
        : (query.data.identity_state==='loading'?'Loading competitor names and photos…':'Competitor details are currently unavailable. Ranks and scores are preserved.')}</p>}
      <Leaderboard active={active} cycle={displayedCycle} mode={mode} result={visibleLeaderboard(displayedBoard, displayedCycle)} tools={<button type="button" className="champ-refresh-icon" aria-label={ar ? 'تحديث الترتيب' : 'Refresh rankings'} title={ar ? 'تحديث الترتيب' : 'Refresh rankings'} onClick={query.refresh} disabled={query.loading || query.refreshing}><RefreshCw size={16}/></button>}/>
    </>}</QueryState>
  </div>;
}
