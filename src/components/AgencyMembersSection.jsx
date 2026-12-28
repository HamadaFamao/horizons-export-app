import ProfileIdentity from '@/components/ProfileIdentity';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import './agency-responsive.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ArrowUpRight, Gem, Loader2, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import { FamilyLeaderBadge, FamilyModeratorBadge, FamilyBelonging } from '@/components/family/FamilyBadge';
import useFamilyChatContext from '@/hooks/useFamilyChatContext';
import { leaderFirst } from '@/lib/familyIdentity';
import { setMyFamilyWithdrawalMethod } from '@/lib/phase6Service';

export default function AgencyMembersSection({
  profile,
  agencyId: agencyIdProp = null,
  title = null,
  limit = 200,
  insights = null,
  cycleMonth = '',
  onCycleChange = null,
  onOpenLedger = null,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const [sortMode, setSortMode] = useState('cycle');
  const [roleFilter, setRoleFilter] = useState('all');

  const agencyId = useMemo(() => {
    return (
      agencyIdProp ??
      profile?.agency_id ??
      profile?.family_id ??
      profile?.agent_agency_id ??
      profile?.managed_agency_id ??
      null
    );
  }, [agencyIdProp, profile]);

  const currentUserId = profile?.id ?? null;

  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  const membersRequest = useRef(0);

  const { family, refreshFamily } = useAuth();
  const isOwner = family?.id === agencyId && family?.isLeader === true;
  const ownerUserId = family?.id === agencyId ? family?.ownerUserId ?? null : null;
  const familyName = family?.id === agencyId ? family?.name ?? null : null;
  const roles = useFamilyChatContext(agencyId);
  const [roleSaving, setRoleSaving] = useState(null);
  const leaderboardMap = useMemo(() => {
    const map = new Map();
    const list = Array.isArray(insights?.cycle_leaderboard) ? insights.cycle_leaderboard : [];
    for (const item of list) map.set(item.user_id, item);
    return map;
  }, [insights?.cycle_leaderboard]);
  const availableCycles = Array.isArray(insights?.available_cycles) ? insights.available_cycles : [];
  const orderedMembers = useMemo(() => {
    const leaderOrdered = leaderFirst(rows, ownerUserId);
    const filtered = roleFilter === 'moderators'
      ? leaderOrdered.filter((m) =>
          roles.data?.members?.some((r) => r.user_id === m.user_id && r.role === 'moderator')
        )
      : leaderOrdered;
    if (sortMode === 'role') return filtered;
    const leaders = filtered.filter((m) => m.user_id === ownerUserId);
    const others = filtered.filter((m) => m.user_id !== ownerUserId);
    others.sort((a, b) => {
      if (sortMode === 'total') {
        return Number(b.total_gems ?? b.gems ?? 0) - Number(a.total_gems ?? a.gems ?? 0);
      }
      const ca = Number(leaderboardMap.get(a.user_id)?.cycle_gems ?? 0);
      const cb = Number(leaderboardMap.get(b.user_id)?.cycle_gems ?? 0);
      if (cb !== ca) return cb - ca;
      return Number(b.total_gems ?? b.gems ?? 0) - Number(a.total_gems ?? a.gems ?? 0);
    });
    return [...leaders, ...others];
  }, [rows, ownerUserId, sortMode, roleFilter, roles.data?.members, leaderboardMap]);

  const moderatorsList = useMemo(() => {
    const modIds = new Set(
      (roles.data?.members || []).filter((r) => r.role === 'moderator').map((r) => r.user_id)
    );
    return rows.filter((m) => m.user_id !== ownerUserId && modIds.has(m.user_id));
  }, [rows, ownerUserId, roles.data?.members]);

  const changeModerator = async (member, enabled) => {
    setRoleSaving(member.user_id);
    setErr('');
    const { error } = await supabase.rpc('set_family_moderator', {
      p_family_id: agencyId,
      p_user_id: member.user_id,
      p_enabled: enabled,
    });
    if (error) {
      setErr(
        error.message === 'admin_limit_reached'
          ? t('s4.agency.members.errors.moderatorLimitReached')
          : t('s4.agency.members.errors.updateRoleFailed')
      );
    }
    await roles.refresh();
    setRoleSaving(null);
  };

  const [leaving, setLeaving] = useState(false);
  const [removingUserId, setRemovingUserId] = useState(null);

  const [editingMethodMember, setEditingMethodMember] = useState(null);
  const [methodChoice, setMethodChoice] = useState('direct');
  const [methodNote, setMethodNote] = useState('');
  const [savingMethod, setSavingMethod] = useState(false);

  const [joinRequests, setJoinRequests] = useState([]);
  const requestIdentity = req => ({
    name: req.requester_name,
    avatar_url: req.requester_avatar_url,
    profile_id: req.requester_profile_id,
  });
  const identityFor = useSharedIdentities(joinRequests.map(requestIdentity));
  const [joinRequestsLoading, setJoinRequestsLoading] = useState(false);
  const [inviteProfileId, setInviteProfileId] = useState('');
  const [inviting, setInviting] = useState(false);
  const [decidingId, setDecidingId] = useState(null);

  const openMemberProfile = (m) => {
    if (m?.profile_id) navigate(`/user/${m.profile_id}`);
    else if (m?.user_id) navigate(`/user/${m.user_id}`);
  };

  const fetchMembers = async () => {
    const version = ++membersRequest.current;
    setErr('');
    setRows([]);

    if (!agencyId) return;

    setLoading(true);
    try {
      let data = null;
      let error = null;

      if (isOwner) {
        const resBreakdown = await supabase.rpc('get_agency_members_breakdown', {
          p_agency_id: agencyId,
        });
        if (!resBreakdown.error) {
          data = resBreakdown.data;
        } else {
          error = resBreakdown.error;
        }
      } else {
        const resPublic = await supabase.rpc('get_agency_members_public', {
          p_agency_id: agencyId,
        });
        if (!resPublic.error) {
          data = resPublic.data;
        } else {
          error = resPublic.error;
        }
      }

      if (error) throw error;

      const baseRows = Array.isArray(data) ? data : [];
      if (version !== membersRequest.current) return;
      setRows(baseRows);
    } catch (e) {
      if (version !== membersRequest.current) return;
      console.error('[AgencyMembersSection] load error:', e);
      setErr(e?.message || t('s4.agency.members.errors.loadFailed'));
    } finally {
      if (version === membersRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      if (!mounted) return;
      await fetchMembers();
    };
    run();
    return () => {
      mounted = false;
      membersRequest.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agencyId, limit, isOwner]);

  const leaveAgency = async () => {
    if (!agencyId) return;
    if (!currentUserId || isOwner) return;

    const ok = window.confirm(t('s4.agency.members.confirmLeave'));
    if (!ok) return;

    try {
      setLeaving(true);
      setErr('');

      let res = await supabase.rpc('leave_agency_v2');
      if (res?.error) {
        res = await supabase.rpc('leave_agency');
      }
      if (res?.error) throw res.error;

      await refreshFamily();
      await fetchMembers();

      window.location.reload();
    } catch (e) {
      console.error('[AgencyMembersSection] leaveAgency error:', e);
      setErr(e?.message || t('s4.agency.members.errors.leaveFailed'));
    } finally {
      setLeaving(false);
    }
  };

  const removeMember = async (m) => {
    if (!isOwner) return;
    if (!m?.profile_id && !m?.user_id) return;

    const name = m?.name || t('s4.agency.members.thisMember');
    const ok = window.confirm(t('s4.agency.members.confirmRemove', { name }));
    if (!ok) return;

    try {
      setRemovingUserId(m?.user_id || 'x');
      setErr('');

      if (m?.profile_id) {
        const { error } = await supabase.rpc('agent_remove_member_from_agency', {
          p_member_profile_id: m.profile_id,
          p_note: null,
        });

        if (!error) {
          await fetchMembers();
          return;
        }

        const fallback = await supabase.rpc('remove_agency_member', {
          p_member_id: m.user_id,
          p_agency_id: agencyId,
          p_removed_by: currentUserId,
          p_reason: null,
        });

        if (fallback?.error) throw (fallback?.error || error);
      } else {
        const fallback = await supabase.rpc('remove_agency_member', {
          p_member_id: m.user_id,
          p_agency_id: agencyId,
          p_removed_by: currentUserId,
          p_reason: null,
        });

        if (fallback?.error) throw fallback.error;
      }

      await fetchMembers();
    } catch (e) {
      console.error('[AgencyMembersSection] removeMember error:', e);
      setErr(e?.message || t('s4.agency.members.errors.removeFailed'));
    } finally {
      setRemovingUserId(null);
    }
  };

  const openMethodModal = (m) => {
    if (!m?.user_id || !currentUserId || m.user_id !== currentUserId) return;
    setEditingMethodMember(m);
    const rawNote = String(m?.withdrawal_note || '').trim();
    const prefersAgent = rawNote === 'recharge_agent' || rawNote.toLowerCase().includes('recharge_agent');
    setMethodChoice(prefersAgent ? 'recharge_agent' : 'direct');
    setMethodNote(rawNote === 'direct' || rawNote === 'recharge_agent' ? '' : rawNote);
  };

  const saveWithdrawalMethod = async () => {
    if (!agencyId || !currentUserId || !editingMethodMember) return;

    const normalizedChoice = methodChoice === 'recharge_agent' ? 'recharge_agent' : 'direct';
    const noteValue = String(methodNote || '').trim() || null;

    try {
      setSavingMethod(true);
      setErr('');

      await setMyFamilyWithdrawalMethod(normalizedChoice, noteValue);

      await fetchMembers();
      setEditingMethodMember(null);
    } catch (e) {
      console.error('[AgencyMembersSection] saveWithdrawalMethod error:', e);
      setErr(e?.message || t('s4.agency.members.errors.saveMethodFailed'));
    } finally {
      setSavingMethod(false);
    }
  };

  const fetchJoinRequests = async () => {
    if (!isOwner || !agencyId) return;
    setJoinRequestsLoading(true);
    try {
      const { data, error } = await supabase.rpc(
        'list_agency_join_requests_for_dashboard',
        { p_agency_id: agencyId }
      );
      if (error) throw error;
      setJoinRequests(
        (data || []).filter((r) => r.status === 'pending')
      );
    } catch (e) {
      console.error(e);
    } finally {
      setJoinRequestsLoading(false);
    }
  };

  const handleDecideRequest = async (requestId, approve) => {
    try {
      setDecidingId(requestId);
      const { error } = await supabase.rpc('decide_agency_join_request', {
        p_request_id: requestId,
        p_approve: approve,
      });
      if (error) throw error;
      await fetchJoinRequests();
      await fetchMembers();
    } catch (e) {
      setErr(e?.message || t('s4.agency.members.errors.actionFailed'));
    } finally {
      setDecidingId(null);
    }
  };

  const handleInvite = async () => {
    if (!inviteProfileId.trim()) return;
    try {
      setInviting(true);
      const { error } = await supabase.rpc(
        'send_agency_invite_by_profile_id',
        {
          p_invited_profile_id: Number(inviteProfileId.trim()),
        }
      );
      if (error) throw error;
      setInviteProfileId('');
      setErr('');
      alert(t('s4.agency.members.inviteSentAlert'));
    } catch (e) {
      setErr(e?.message || t('s4.agency.members.errors.inviteFailed'));
    } finally {
      setInviting(false);
    }
  };

  useEffect(() => {
    if (isOwner) fetchJoinRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner, agencyId]);

  if (!agencyId) return null;

  return (
    <div dir={i18n.dir()} className="agency-layout bg-white rounded-2xl shadow-lg p-6 mb-8">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-xl font-bold text-gray-900">
            {title || t('s4.agency.members.defaultTitle')}
          </h3>
          <p className="text-sm text-gray-600 mt-1">
            {t('s4.agency.members.subtitle')}
          </p>

          {isOwner ? (
            <p className="text-xs text-emerald-700 mt-2">
              {t('s4.agency.members.familyLeader')}
            </p>
          ) : ownerUserId ? (
            <p className="text-xs text-gray-500 mt-2">
              {t('s4.agency.members.familyMember')}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <div className="text-xs text-gray-500">
            {rows?.length
              ? t('s4.agency.members.memberCount', { count: rows.length.toLocaleString(locale) })
              : ''}
          </div>

          {!isOwner && (
            <Button
              variant="outline"
              onClick={leaveAgency}
              disabled={leaving}
              className="whitespace-nowrap"
            >
              {leaving ? (
                <>
                  <Loader2 className="me-2 h-4 w-4 animate-spin" />
                  {t('s4.agency.members.leaving')}
                </>
              ) : (
                t('s4.agency.members.leaveFamily')
              )}
            </Button>
          )}
        </div>
      </div>

      {isOwner && (
        <div className="mb-6 space-y-4">
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
            <p className="text-sm font-semibold text-indigo-900 mb-2">
              {t('s4.agency.members.inviteMemberTitle')}
            </p>
            <div className="flex gap-2">
              <Input
                value={inviteProfileId}
                onChange={(e) => setInviteProfileId(e.target.value)}
                placeholder={t('s4.agency.members.invitePlaceholder')}
                type="number"
                className="flex-1"
              />
              <Button
                onClick={handleInvite}
                disabled={inviting || !inviteProfileId.trim()}
                className="shrink-0"
              >
                {inviting
                  ? <Loader2 className="w-4 h-4 animate-spin" />
                  : t('s4.agency.members.inviteBtn')
                }
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-amber-900">
                {t('s4.agency.members.joinRequestsTitle')}
                {joinRequests.length > 0 && (
                  <span className="ms-2 bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full">
                    {joinRequests.length.toLocaleString(locale)}
                  </span>
                )}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchJoinRequests}
                disabled={joinRequestsLoading}
                aria-label={t('s4.agency.members.refreshRequests')}
              >
                {joinRequestsLoading
                  ? <Loader2 className="w-3 h-3 animate-spin" />
                  : <RefreshCw className="w-3.5 h-3.5" />
                }
              </Button>
            </div>

            {joinRequests.length === 0 ? (
              <p className="text-sm text-amber-700">{t('s4.agency.members.noPendingRequests')}</p>
            ) : (
              <div className="space-y-2">
                {joinRequests.map((req) => (
                  <div
                    key={req.request_id}
                    className="flex items-center justify-between gap-3 bg-white rounded-lg border p-3"
                  >
                    <ProfileIdentity
                      compact
                      newTab
                      profile={identityFor(requestIdentity(req))}
                      subtitle={new Date(req.requested_at).toLocaleDateString(locale)}
                    />
                    <div className="flex gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-red-600 border-red-200 hover:bg-red-50"
                        disabled={decidingId === req.request_id}
                        onClick={() => handleDecideRequest(req.request_id, false)}
                      >
                        {t('s4.agency.members.reject')}
                      </Button>
                      <Button
                        size="sm"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        disabled={decidingId === req.request_id}
                        onClick={() => handleDecideRequest(req.request_id, true)}
                      >
                        {decidingId === req.request_id
                          ? <Loader2 className="w-3 h-3 animate-spin" />
                          : t('s4.agency.members.accept')
                        }
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {err ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 mb-4 whitespace-pre-line">
          {err}
        </div>
      ) : null}

      {roles.error && (
        <div role="alert" className="mb-3 text-sm text-red-700">
          {roles.error}{' '}
          <button type="button" onClick={roles.refresh} className="underline">
            {t('s4.agency.members.retryRoles')}
          </button>
        </div>
      )}

      {loading ? (
        <p role="status" className="py-6 text-center">
          {t('s4.agency.members.loadingFamily')}
        </p>
      ) : (
        <>
          {/* Dedicated Family Moderators Roster (Point #1) */}
          <div className="mb-4 rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/25">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h4 className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
                  {isAr
                    ? `مشرفو العائلة (${moderatorsList.length})`
                    : `Family Moderators (${moderatorsList.length})`}
                </h4>
              </div>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setRoleFilter('all')}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    roleFilter === 'all'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                  }`}
                >
                  {isAr ? `الكل (${rows.length})` : `All (${rows.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setRoleFilter('moderators')}
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    roleFilter === 'moderators'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-white text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                  }`}
                >
                  {isAr ? `المشرفون (${moderatorsList.length})` : `Moderators (${moderatorsList.length})`}
                </button>
              </div>
            </div>
            {moderatorsList.length === 0 ? (
              <p className="text-[11px] text-indigo-800/75 dark:text-indigo-300/80">
                {isAr
                  ? 'لم يتم تعيين مشرفين بعد. يمكنك تعيين أي عضو كمشرف من بطاقته بالأسفل.'
                  : 'No moderators appointed yet. Use "Appoint Moderator" on any member card below.'}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {moderatorsList.map((mod) => (
                  <div
                    key={mod.user_id}
                    className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-xs shadow-sm dark:border-indigo-800 dark:bg-slate-900"
                  >
                    <button
                      type="button"
                      onClick={() => openMemberProfile(mod)}
                      className="inline-flex items-center gap-1.5 min-w-0"
                    >
                      {mod.avatar_url && (
                        <img
                          src={mod.avatar_url}
                          alt=""
                          className="w-5 h-5 rounded-full object-cover shrink-0"
                        />
                      )}
                      <span className="font-semibold text-slate-800 dark:text-slate-100 truncate max-w-[130px]">
                        {mod.name || 'Member'}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400" dir="ltr">
                        #{mod.profile_id || '—'}
                      </span>
                    </button>
                    {isOwner && (
                      <button
                        type="button"
                        disabled={!roles.data || roleSaving !== null}
                        onClick={() => changeModerator(mod, false)}
                        className="text-[10px] font-bold text-rose-600 hover:underline px-1"
                      >
                        {isAr ? 'إلغاء' : 'Remove'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSortMode('cycle')}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                  sortMode === 'cycle'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                {isAr ? 'الأكثر أرباحاً في الدورة' : 'Top Cycle Earners'}
              </button>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => setSortMode('total')}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                    sortMode === 'total'
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                  }`}
                >
                  {isAr ? 'إجمالي الجواهر' : 'Total Gems'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSortMode('role')}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                  sortMode === 'role'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                {isAr ? 'حسب الدور' : 'By Role'}
              </button>
            </div>
            {availableCycles.length > 0 && onCycleChange && (
              <select
                value={cycleMonth || insights?.cycle_month || ''}
                onChange={(e) => onCycleChange(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {availableCycles.map((ym) => (
                  <option key={ym} value={ym}>
                    {new Date(`${ym}T00:00:00Z`).toLocaleDateString(locale, {
                      month: 'short',
                      year: 'numeric',
                    })}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2" aria-label={t('s4.agency.members.familyMembersAria')}>
          {orderedMembers.map(member => {
            const displayGems = member.total_gems ?? member.gems;
            const cycleInfo = leaderboardMap.get(member.user_id);
            const cycleRank = cycleInfo?.rank;
            const cycleGems = Number(cycleInfo?.cycle_gems ?? 0);
            return (
            <article
              key={member.user_id}
              className={`min-w-0 rounded-xl border border-slate-200 p-4 dark:border-slate-800 ${member.user_id === ownerUserId ? 'family-member-card--leader' : ''}`}
            >
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {member.user_id === ownerUserId && <FamilyLeaderBadge agencyType={family?.agencyType} />}
                  {member.user_id !== ownerUserId && roles.data?.members.some(r => r.user_id === member.user_id && r.role === 'moderator') && (
                    <FamilyModeratorBadge />
                  )}
                  {member.user_id !== ownerUserId && cycleRank && (
                    <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200">
                      {cycleRank === 1 ? '🥇' : cycleRank === 2 ? '🥈' : cycleRank === 3 ? '🥉' : `#${cycleRank}`}
                      {cycleGems > 0 ? ` +${cycleGems.toLocaleString('en-US')}` : ''}
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="flex items-center gap-3 text-start min-w-0 w-full"
                onClick={() => openMemberProfile(member)}
              >
                {member.avatar_url && (
                  <img src={member.avatar_url} alt="" className="w-11 h-11 rounded-full object-cover shrink-0" />
                )}
                <span className="min-w-0">
                  <strong className="block truncate">
                    {member.name || t('s4.agency.members.famoMember')}
                  </strong>
                  <small className="text-slate-500">
                    {t('s4.agency.members.idValue', { id: member.profile_id || '—' })}
                  </small>
                </span>
              </button>
              <div className="flex flex-wrap gap-2 text-sm mt-3 text-slate-600 dark:text-slate-300">
                <FamilyBelonging name={familyName} isLeader={member.user_id === ownerUserId} />
                {displayGems != null && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-cyan-50 dark:bg-cyan-950/50 border border-cyan-200 dark:border-cyan-800 px-2.5 py-0.5 text-xs font-bold text-cyan-800 dark:text-cyan-200" dir="ltr">
                    <Gem className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                    {Number(displayGems).toLocaleString('en-US')}
                  </span>
                )}
                {isOwner && member.user_id !== ownerUserId && Number(member.gems_after_join || 0) > 0 && (
                  <span className="inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300" dir="ltr">
                    {isAr ? 'مكتسب بالعائلة:' : 'In family:'} +{Number(member.gems_after_join).toLocaleString('en-US')}
                  </span>
                )}
                {member.user_id !== ownerUserId && (
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60">
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    {String(member.withdrawal_note || '').toLowerCase().includes('recharge_agent')
                      ? t('phase21.withdrawals.badge_independent_agent', {
                          defaultValue: 'Independent · Verified Recharge Agent',
                        })
                      : isAr
                      ? 'سحب ذاتي مباشر (أيام 1–7)'
                      : 'Independent Self-Withdrawal (Days 1–7)'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {isOwner && onOpenLedger && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenLedger(member)}
                    className="gap-1.5 border-indigo-200 text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    {isAr ? 'سجل المحفظة' : 'Wallet Ledger'}
                  </Button>
                )}
                {isOwner && member.user_id !== ownerUserId && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!roles.data || roleSaving !== null}
                    onClick={() => changeModerator(member, !roles.data.members.some(r => r.user_id === member.user_id && r.role === 'moderator'))}
                  >
                    {roleSaving === member.user_id
                      ? t('s4.agency.members.updatingRole')
                      : roles.data?.members.some(r => r.user_id === member.user_id && r.role === 'moderator')
                        ? t('s4.agency.members.removeModerator')
                        : t('s4.agency.members.appointModerator')}
                  </Button>
                )}
                {member.user_id === currentUserId && (
                  <>
                    <Button variant="outline" size="sm" onClick={() => openMethodModal(member)}>
                      {t('s4.agency.members.withdrawalMethodBtn')}
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/agency/withdrawal" className="inline-flex items-center gap-1.5">
                        <Wallet className="w-3.5 h-3.5" />
                        {t('phase21.withdrawals.withdraw_independently_link', {
                          defaultValue: 'Withdraw Gems',
                        })}
                      </Link>
                    </Button>
                    <Button variant="ghost" size="sm" asChild>
                      <Link to="/wallet" className="inline-flex items-center gap-1">
                        {t('phase21.withdrawals.open_wallet_link', {
                          defaultValue: 'Wallet',
                        })}
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </Button>
                  </>
                )}
                {isOwner && member.user_id !== currentUserId && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={removingUserId === member.user_id}
                    onClick={() => removeMember(member)}
                  >
                    {removingUserId === member.user_id
                      ? t('s4.agency.members.removingMember')
                      : t('s4.agency.members.removeMemberBtn')}
                  </Button>
                )}
              </div>
            </article>
          );
          })}
          {!rows.length && (
            <p className="py-6 text-slate-500">
              {t('s4.agency.members.emptyMembers')}
            </p>
          )}
          </div>
        </>
      )}

      <Dialog open={!!editingMethodMember} onOpenChange={(open) => !open && setEditingMethodMember(null)}>
        <DialogContent dir={i18n.dir()} className="max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle>
              {t('phase21.withdrawals.method_dialog_title', {
                defaultValue: 'Independent Withdrawal Preference',
              })}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/35 p-3 text-xs text-sky-900 dark:text-sky-200">
              {isAr
                ? 'يسحب كل عضو جواهره ذاتياً بدون وساطة (من يوم 1 إلى 7 من كل شهر، طلب واحد لكل دورة). اختر قناتك المفضلة: سحب مباشر أو عبر وكيل شحن معتمد.'
                : 'All members withdraw their own Gems independently (days 1–7 monthly, 1 request per cycle). Choose Direct Payout or a Verified Recharge Agent.'}
            </div>

            <div className="space-y-2">
              <Label>
                {t('phase21.withdrawals.choose_preference', {
                  defaultValue: 'Preferred Independent Channel',
                })}
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMethodChoice('direct')}
                  className={`rounded-xl border px-3 py-2.5 text-start text-xs font-bold transition ${
                    methodChoice === 'direct'
                      ? 'bg-slate-900 dark:bg-indigo-600 text-white border-slate-900 dark:border-indigo-600 shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <div>
                    {t('phase21.withdrawals.pref_direct_title', {
                      defaultValue: 'Direct Payout',
                    })}
                  </div>
                  <div className="text-[11px] font-normal opacity-80 mt-0.5">
                    {isAr
                      ? 'تحويل بنكي أو PayPal أو عملات رقمية (حد أدنى حسب الوسيلة)'
                      : 'Bank, PayPal, or Crypto (method-based minimum)'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setMethodChoice('recharge_agent')}
                  className={`rounded-xl border px-3 py-2.5 text-start text-xs font-bold transition ${
                    methodChoice === 'recharge_agent'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border-gray-200 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700'
                  }`}
                >
                  <div>
                    {t('phase21.withdrawals.pref_agent_title', {
                      defaultValue: 'Verified Recharge Agent',
                    })}
                  </div>
                  <div className="text-[11px] font-normal opacity-80 mt-0.5">
                    {t('phase21.withdrawals.pref_agent_desc', {
                      defaultValue: 'Withdraw via authorized local agent',
                    })}
                  </div>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <Label>
                {t('phase21.withdrawals.optional_payout_note', {
                  defaultValue: 'Payout Details / Note (Optional)',
                })}
              </Label>
              <Textarea
                value={methodNote}
                onChange={(e) => setMethodNote(e.target.value.slice(0, 300))}
                placeholder={t('s4.agency.members.preferredPayoutPlaceholder')}
                maxLength={300}
                className="min-h-[90px] bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
              />
              <p className="text-xs text-gray-500 dark:text-slate-400 text-end">{methodNote.length}/300</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <Link
                to="/agency/withdrawal"
                onClick={() => setEditingMethodMember(null)}
                className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
              >
                {t('phase21.withdrawals.go_to_withdrawal', {
                  defaultValue: 'Go to Independent Withdrawal',
                })}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/wallet"
                onClick={() => setEditingMethodMember(null)}
                className="font-bold text-slate-600 dark:text-slate-300 hover:underline inline-flex items-center gap-1"
              >
                {t('phase21.withdrawals.open_wallet_link', {
                  defaultValue: 'Open Wallet',
                })}
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditingMethodMember(null)} disabled={savingMethod}>
              {t('s4.agency.members.cancel')}
            </Button>
            <Button onClick={saveWithdrawalMethod} disabled={savingMethod}>
              {savingMethod ? (
                <>
                  <Loader2 className="me-2 h-4 w-4 animate-spin" />
                  {t('s4.agency.members.saving')}
                </>
              ) : (
                t('s4.agency.members.save')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
