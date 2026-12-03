import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {redactCompetitorIdentities} from './identities';
import {useIdentityFreshness} from './useIdentityFreshness';
import { RefreshCw } from 'lucide-react';
import { useCompetition, useCompetitionQuery } from './CompetitionContext';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import { Leaderboard, QueryState } from './CompetitionViews';
import { CLOSED_STATES, leaderboardCycle, rankingPresentation, validateLeaderboardResponse, visibleLeaderboard } from './model';

// Shared read-only surface. The adapter remains responsible for approved reads.
export default function CompetitionLeaderboard({ cycle, mode, active = true, prefetch=null, identityRefreshKey=0 }) {
  const { adapter, arabic } = useCompetition();
  const adminPerms = useAdminPermissions();
  const isStaffViewer = Boolean(adminPerms?.isAdmin || adminPerms?.isTopManager || adminPerms?.staffRole);
  const isGiftCompetitionMode = mode === 'sender' || mode === 'receiver';
  const { t, i18n } = useTranslation();
  const langOpts = arabic && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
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
  const prevIdentityKey = useRef(identityRefreshKey);
  useEffect(() => {
    if (identityRefreshKey !== prevIdentityKey.current) {
      prevIdentityKey.current = identityRefreshKey;
      if (enabled && active) query.refresh();
    }
  }, [identityRefreshKey, enabled, active, query]);
  const isDirectIdentityMode = mode === 'room' || mode === 'broadcaster' || mode === 'creator';
  const identityFresh = useIdentityFreshness(query);
  const displayedCycle = leaderboardCycle(cycle, query.data);
  const displayedBoard = !isDirectIdentityMode && query.data?.identity_state && !identityFresh ? redactCompetitorIdentities(query.data) : query.data;
  const refreshLabel = t('s3.competitions.leaderboard.refreshRankings', langOpts);
  if (adapter.signedOut) return <p className="champ-empty">{t('s3.competitions.leaderboard.signInPrompt', langOpts)}</p>;
  if (!enabled) return <div className="champ-empty">{cancelled
    ? t('s3.competitions.leaderboard.cancelledHistory', langOpts)
    : t('s3.competitions.leaderboard.draftNoBoard', langOpts)}</div>;
  return <div className="champ-results" aria-busy={Boolean(query.loading || query.refreshing)}>
    {isStaffViewer && isGiftCompetitionMode && (
      <div className="mb-3 rounded-2xl border border-amber-300/60 bg-amber-50/90 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:border-amber-400/35 dark:bg-amber-950/35 dark:text-amber-100">
        <strong>{arabic ? 'تنبيه لحسابات الإدارة والمشرفين (اللعب النظيف): ' : 'Staff / Manager Fair Play Notice: '}</strong>
        <span>
          {arabic
            ? 'المسابقة نشطة وتعمل بشكل طبيعي، لكن سياسة اللعب النظيف تستبعد تلقائياً الهدايا التي يكون طرفها (مُرسِل أو مُستقبِل) حساب إدارة أو مشرف من الظهور في جدول الترتيب. لاختبار ظهور الترتيب، أرسل هدية مدفوعة بين حسابين عاديين غير إداريين.'
            : 'This championship is active and counting gifts normally, but Fair Play rules automatically exclude gifts sent or received by staff/manager accounts from the public leaderboard. Send a paid gift between two non-staff accounts to verify leaderboard entries.'}
        </span>
      </div>
    )}
    <QueryState query={query}>{query.data?.available && <>
      {['settlement_pending', 'settled', 'archived'].includes(displayedCycle.state) && !rankingPresentation(displayedCycle, query.data).final &&
        <p className="champ-warning">{t('s3.competitions.leaderboard.provisionalWarning', langOpts)}</p>}
      {!isDirectIdentityMode && query.data.identity_state && !identityFresh && Boolean(query.data.rows?.length || query.data.my_entry) && <p className="champ-muted" data-identity-state="unavailable">{query.data.identity_state === 'loading'
        ? t('s3.competitions.leaderboard.loadingIdentities', langOpts)
        : t('s3.competitions.leaderboard.unavailableIdentities', langOpts)}</p>}
      <Leaderboard active={active} cycle={displayedCycle} mode={mode} result={visibleLeaderboard(displayedBoard, displayedCycle)} tools={<button type="button" className="champ-refresh-icon" aria-label={refreshLabel} title={refreshLabel} onClick={query.refresh} disabled={query.loading || query.refreshing}><RefreshCw size={16}/></button>}/>
    </>}</QueryState>
  </div>;
}
