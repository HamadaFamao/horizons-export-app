import ProfileIdentity from '@/components/ProfileIdentity';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import './agency-responsive.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2 } from 'lucide-react';
import { FamilyLeaderBadge, FamilyModeratorBadge, FamilyBelonging } from '@/components/family/FamilyBadge';
import useFamilyChatContext from '@/hooks/useFamilyChatContext';
import { leaderFirst } from '@/lib/familyIdentity';
import { setMyFamilyWithdrawalMethod } from '@/lib/phase6Service';

export default function AgencyMembersSection({
  profile,
  agencyId: agencyIdProp = null,
  title = null,
  limit = 200,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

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
  const orderedMembers = useMemo(() => leaderFirst(rows, ownerUserId), [rows, ownerUserId]);
  const roles = useFamilyChatContext(agencyId);
  const [roleSaving, setRoleSaving] = useState(null);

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
  const [methodChoice, setMethodChoice] = useState('agent');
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
    setMethodChoice(m?.withdrawal_method === 'self' ? 'self' : 'agent');
    setMethodNote(m?.withdrawal_note || '');
  };

  const saveWithdrawalMethod = async () => {
    if (!agencyId || !currentUserId || !editingMethodMember) return;

    if (methodChoice === 'self' && !String(methodNote || '').trim()) {
      setErr(t('s4.agency.members.errors.payoutNoteRequired'));
      return;
    }

    try {
      setSavingMethod(true);
      setErr('');

      const noteValue = methodChoice === 'self' ? String(methodNote || '').trim() : null;
      try {
        await setMyFamilyWithdrawalMethod(methodChoice, noteValue);
      } catch (rpcErr) {
        const payload = {
          withdrawal_method: methodChoice,
          withdrawal_note: noteValue,
        };
        const { error } = await supabase
          .from('agency_memberships')
          .update(payload)
          .eq('user_id', currentUserId)
          .eq('agency_id', agencyId)
          .is('left_at', null);
        if (error) throw rpcErr || error;
      }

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
                  : '↻'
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
        <div className="grid gap-3 sm:grid-cols-2" aria-label={t('s4.agency.members.familyMembersAria')}>
          {orderedMembers.map(member => (
            <article
              key={member.user_id}
              className={`min-w-0 rounded-xl border border-slate-200 p-4 ${member.user_id === ownerUserId ? 'family-member-card--leader' : ''}`}
            >
              {member.user_id === ownerUserId && <div className="mb-3"><FamilyLeaderBadge /></div>}
              {member.user_id !== ownerUserId && roles.data?.members.some(r => r.user_id === member.user_id && r.role === 'moderator') && (
                <div className="mb-3"><FamilyModeratorBadge /></div>
              )}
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
              <div className="flex flex-wrap gap-2 text-sm mt-3 text-slate-600">
                <FamilyBelonging name={familyName} isLeader={member.user_id === ownerUserId} />
                {member.gems != null && <span>💎 {Number(member.gems).toLocaleString(locale)}</span>}
                {member.user_id !== ownerUserId && (
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                      member.withdrawal_method === 'self'
                        ? 'bg-sky-50 text-sky-700 border border-sky-200'
                        : 'bg-purple-50 text-purple-700 border border-purple-200'
                    }`}
                  >
                    {member.withdrawal_method === 'self'
                      ? t('phase6.withdrawals.badge_self', { defaultValue: 'Independent Withdrawal ($100+)' })
                      : t('phase6.withdrawals.badge_delegated', { defaultValue: 'Delegated to Family Leader' })}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {isOwner && member.user_id !== ownerUserId && (
                  <Button
                    variant="outline"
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
                  <Button variant="outline" onClick={() => openMethodModal(member)}>
                    {t('s4.agency.members.withdrawalMethodBtn')}
                  </Button>
                )}
                {isOwner && member.user_id !== currentUserId && (
                  <Button
                    variant="outline"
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
          ))}
          {!rows.length && (
            <p className="py-6 text-slate-500">
              {t('s4.agency.members.emptyMembers')}
            </p>
          )}
        </div>
      )}

      <Dialog open={!!editingMethodMember} onOpenChange={(open) => !open && setEditingMethodMember(null)}>
        <DialogContent dir={i18n.dir()} className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('s4.agency.members.methodDialogTitle')}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-2">
              <Label>{t('s4.agency.members.chooseMethod')}</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMethodChoice('agent')}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    methodChoice === 'agent'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {t('s4.agency.members.throughFamily', {
                    family: familyName || t('s4.agency.members.familyFallback'),
                  })}
                </button>
                <button
                  type="button"
                  onClick={() => setMethodChoice('self')}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    methodChoice === 'self'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {t('s4.agency.members.selfMethod')}
                </button>
              </div>
            </div>

            {methodChoice === 'self' && (
              <div className="space-y-2">
                <Label>{t('s4.agency.members.preferredPayoutMethod')}</Label>
                <Textarea
                  value={methodNote}
                  onChange={(e) => setMethodNote(e.target.value.slice(0, 300))}
                  placeholder={t('s4.agency.members.preferredPayoutPlaceholder')}
                  maxLength={300}
                  className="min-h-[100px]"
                />
                <p className="text-xs text-gray-500 text-end">{methodNote.length}/300</p>
              </div>
            )}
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
