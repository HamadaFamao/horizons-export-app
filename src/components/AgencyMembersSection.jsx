import ProfileIdentity from '@/components/ProfileIdentity';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import './agency-responsive.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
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

/**
 * AgencyMembersSection
 * - يعرض أعضاء العائلة/الوكالة
 * - يعتمد على view: v_agency_members_list (أو RPC get_agency_members_list كـ fallback)
 * - gems يظهر لصاحب الرصيد نفسه أو للوكيل فقط (والباقي Null) ✅
 *
 * ✅ NEW:
 * - جلب owner_user_id من agencies لتحديد هل الحالي وكيل (Owner) أم لا
 * - زر Leave للعضو (غير الوكيل)
 * - زر Remove/Kick للوكيل لكل عضو (ماعدا الوكيل نفسه)
 */

export default function AgencyMembersSection({
  profile,
  agencyId: agencyIdProp = null,
  title = 'Members',
  limit = 200,
}) {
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
    setRoleSaving(member.user_id); setErr('');
    const { error } = await supabase.rpc('set_family_moderator', { p_family_id: agencyId, p_user_id: member.user_id, p_enabled: enabled });
    if (error) setErr(error.message === 'admin_limit_reached' ? 'Your Family already has 5 Moderators.' : 'Could not update the Family role. Please retry.');
    await roles.refresh(); setRoleSaving(null);
  };

  // actions loading
  const [leaving, setLeaving] = useState(false);
  const [removingUserId, setRemovingUserId] = useState(null);

  // member self withdrawal preferences
  const [editingMethodMember, setEditingMethodMember] = useState(null);
  const [methodChoice, setMethodChoice] = useState('agent');
  const [methodNote, setMethodNote] = useState('');
  const [savingMethod, setSavingMethod] = useState(false);

  const [joinRequests, setJoinRequests] = useState([]);
  const requestIdentity = req => ({name:req.requester_name,avatar_url:req.requester_avatar_url,profile_id:req.requester_profile_id});
  const identityFor = useSharedIdentities(joinRequests.map(requestIdentity));
  const [joinRequestsLoading, setJoinRequestsLoading] = useState(false);
  const [inviteProfileId, setInviteProfileId] = useState('');
  const [inviting, setInviting] = useState(false);
  const [decidingId, setDecidingId] = useState(null);

  // --------
  // Helpers
  // --------
  const openMemberProfile = (m) => {
    if (m?.profile_id) window.location.href = `/user/${m.profile_id}`;
    else if (m?.user_id) window.location.href = `/user/${m.user_id}`;
  };

  // --------
  // Fetch members
  // --------
  const fetchMembers = async () => {
    const version = ++membersRequest.current;
    setErr('');
    setRows([]);

    if (!agencyId) return;

    setLoading(true);
    try {
      let data = null;
      let error = null;

      // ✅ NEW: استخدم get_agency_members_breakdown للوكيل (فيه gems breakdown كامل)
      // لو مش الوكيل، استخدم الـ view العادي (gems بس)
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
      setErr(e?.message || 'Failed to load members');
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

  // --------
  // Actions
  // --------
  const leaveAgency = async () => {
    if (!agencyId) return;
    if (!currentUserId || isOwner) return;

    const ok = window.confirm('هل أنت متأكد أنك تريد مغادرة العائلة؟');
    if (!ok) return;

    try {
      setLeaving(true);
      setErr('');

      // ✅ Try leave_agency_v2 then fallback leave_agency
      let res = await supabase.rpc('leave_agency_v2');
      if (res?.error) {
        res = await supabase.rpc('leave_agency');
      }
      if (res?.error) throw res.error;

      // بعد المغادرة: ننظف الواجهة
      await refreshFamily();
      await fetchMembers();

      // غالباً ProfilePage هيجيب العضوية من v_user_agency ويختفي Family تلقائياً بعد refresh
      window.location.reload();
    } catch (e) {
      console.error('[AgencyMembersSection] leaveAgency error:', e);
      setErr(e?.message || 'Failed to leave family');
    } finally {
      setLeaving(false);
    }
  };

  const removeMember = async (m) => {
    if (!isOwner) return;
    if (!m?.profile_id && !m?.user_id) return;

    const name = m?.name || 'هذا العضو';
    const ok = window.confirm(`هل أنت متأكد أنك تريد إخراج ${name} من العائلة؟`);
    if (!ok) return;

    try {
      setRemovingUserId(m?.user_id || 'x');
      setErr('');

      // ✅ Prefer: agent_remove_member_from_agency(p_member_profile_id, p_note)
      if (m?.profile_id) {
        const { error } = await supabase.rpc('agent_remove_member_from_agency', {
          p_member_profile_id: m.profile_id,
          p_note: null,
        });

        if (!error) {
          await fetchMembers();
          return;
        }

        // fallback to remove_agency_member if exists
        const fallback = await supabase.rpc('remove_agency_member', {
          p_member_id: m.user_id,
          p_agency_id: agencyId,
          p_removed_by: currentUserId,
          p_reason: null,
        });

        if (fallback?.error) throw (fallback?.error || error);
      } else {
        // fallback فقط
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
      setErr(e?.message || 'Failed to remove member');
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
      setErr('Please write your preferred payout method note when choosing Self.');
      return;
    }

    try {
      setSavingMethod(true);
      setErr('');

      const payload = {
        withdrawal_method: methodChoice,
        withdrawal_note: methodChoice === 'self' ? String(methodNote || '').trim() : null,
      };

      const { error } = await supabase
        .from('agency_memberships')
        .update(payload)
        .eq('user_id', currentUserId)
        .eq('agency_id', agencyId)
        .is('left_at', null);

      if (error) throw error;

      await fetchMembers();
      setEditingMethodMember(null);
    } catch (e) {
      console.error('[AgencyMembersSection] saveWithdrawalMethod error:', e);
      setErr(e?.message || 'Failed to update withdrawal method');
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
      setErr(e?.message || 'Failed');
    } finally {
      setDecidingId(null);
    }
  };

  const handleInvite = async () => {
    if (!inviteProfileId.trim()) return;
    try {
      setInviting(true);
      const { error } = await supabase.rpc(
        'send_agency_invite_by_profile_id', {
          p_invited_profile_id: Number(inviteProfileId.trim()),
        }
      );
      if (error) throw error;
      setInviteProfileId('');
      setErr('');
      alert('✅ Invite sent!');
    } catch (e) {
      setErr(e?.message || 'Failed to send invite');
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
    <div className="agency-layout bg-white rounded-2xl shadow-lg p-6 mb-8">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h3 className="text-xl font-bold text-gray-900">{title}</h3>
          <p className="text-sm text-gray-600 mt-1">
            Browse members and open their profiles.
          </p>

          {/* ✅ Owner badge */}
          {isOwner ? (
            <p className="text-xs text-emerald-700 mt-2">
              Family Leader
            </p>
          ) : ownerUserId ? (
            <p className="text-xs text-gray-500 mt-2">
              Family member
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <div className="text-xs text-gray-500">
            {rows?.length ? `${rows.length} member(s)` : ''}
          </div>

          {/* ✅ Leave button (for members only) */}
          {!isOwner && (
            <Button
              variant="outline"
              onClick={leaveAgency}
              disabled={leaving}
              className="whitespace-nowrap"
            >
              {leaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Leaving...
                </>
              ) : (
                'Leave Family'
              )}
            </Button>
          )}
        </div>
      </div>

      {isOwner && (
        <div className="mb-6 space-y-4">
          <div className="rounded-xl border border-indigo-100 bg-indigo-50 p-4">
            <p className="text-sm font-semibold text-indigo-900 mb-2">
              📨 Invite Member
            </p>
            <div className="flex gap-2">
              <Input
                value={inviteProfileId}
                onChange={(e) => setInviteProfileId(e.target.value)}
                placeholder="Enter Profile ID..."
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
                  : 'Invite'
                }
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-amber-900">
                📋 Join Requests
                {joinRequests.length > 0 && (
                  <span className="ml-2 bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full">
                    {joinRequests.length}
                  </span>
                )}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchJoinRequests}
                disabled={joinRequestsLoading}
              >
                {joinRequestsLoading
                  ? <Loader2 className="w-3 h-3 animate-spin" />
                  : '↻'
                }
              </Button>
            </div>

            {joinRequests.length === 0 ? (
              <p className="text-sm text-amber-700">No pending requests.</p>
            ) : (
              <div className="space-y-2">
                {joinRequests.map((req) => (
                  <div
                    key={req.request_id}
                    className="flex items-center justify-between gap-3 bg-white rounded-lg border p-3"
                  >
                    <ProfileIdentity compact newTab profile={identityFor(requestIdentity(req))} subtitle={new Date(req.requested_at).toLocaleDateString()}/>
                    <div className="flex gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-red-600 border-red-200 hover:bg-red-50"
                        disabled={decidingId === req.request_id}
                        onClick={() => handleDecideRequest(req.request_id, false)}
                      >
                        Reject
                      </Button>
                      <Button
                        size="sm"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white"
                        disabled={decidingId === req.request_id}
                        onClick={() => handleDecideRequest(req.request_id, true)}
                      >
                        {decidingId === req.request_id
                          ? <Loader2 className="w-3 h-3 animate-spin" />
                          : 'Accept'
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
      {roles.error && <div role="alert" className="mb-3 text-sm text-red-700">{roles.error} <button onClick={roles.refresh}>Retry roles</button></div>}

      {loading ? <p role="status" className="py-6 text-center">Loading your Famo family…</p> : <div className="grid gap-3 sm:grid-cols-2" aria-label="Family members">
        {orderedMembers.map(member => <article key={member.user_id} className={`min-w-0 rounded-xl border border-slate-200 p-4 ${member.user_id === ownerUserId ? 'family-member-card--leader' : ''}`}>
          {member.user_id === ownerUserId && <div className="mb-3"><FamilyLeaderBadge /></div>}
          {member.user_id !== ownerUserId && roles.data?.members.some(r => r.user_id === member.user_id && r.role === 'moderator') && <div className="mb-3"><FamilyModeratorBadge /></div>}
          <button className="flex items-center gap-3 text-left min-w-0 w-full" onClick={() => openMemberProfile(member)}>
            {member.avatar_url && <img src={member.avatar_url} alt="" className="w-11 h-11 rounded-full object-cover shrink-0"/>}
            <span className="min-w-0"><strong className="block truncate">{member.name || 'Famo member'}</strong><small className="text-slate-500">ID: {member.profile_id || '—'}</small></span>
          </button>
          <div className="flex flex-wrap gap-2 text-sm mt-3 text-slate-600"><FamilyBelonging name={familyName} isLeader={member.user_id === ownerUserId} />{member.gems != null && <span>💎 {Number(member.gems).toLocaleString()}</span>}</div>
          <div className="flex flex-wrap gap-2 mt-3">
            {isOwner && member.user_id !== ownerUserId && <Button variant="outline" disabled={!roles.data || roleSaving !== null} onClick={() => changeModerator(member, !roles.data.members.some(r => r.user_id === member.user_id && r.role === 'moderator'))}>{roleSaving === member.user_id ? 'Updating role…' : roles.data?.members.some(r => r.user_id === member.user_id && r.role === 'moderator') ? 'Remove Moderator' : 'Appoint Moderator'}</Button>}
            {member.user_id === currentUserId && <Button variant="outline" onClick={() => openMethodModal(member)}>Withdrawal Method</Button>}
            {isOwner && member.user_id !== currentUserId && <Button variant="outline" disabled={removingUserId === member.user_id} onClick={() => removeMember(member)}>{removingUserId === member.user_id ? 'Removing…' : 'Remove Member'}</Button>}
          </div>
        </article>)}
        {!rows.length && <p className="py-6 text-slate-500">Your Famo family members will appear here.</p>}
      </div>}

      <Dialog open={!!editingMethodMember} onOpenChange={(open) => !open && setEditingMethodMember(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Change Withdrawal Method</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-2">
              <Label>Choose Method</Label>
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
                  Through {familyName || 'Family'}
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
                  Self
                </button>
              </div>
            </div>

            {methodChoice === 'self' && (
              <div className="space-y-2">
                <Label>Preferred Payout Method</Label>
                <Textarea
                  value={methodNote}
                  onChange={(e) => setMethodNote(e.target.value.slice(0, 300))}
                  placeholder="Write your preferred payout details..."
                  maxLength={300}
                  className="min-h-[100px]"
                />
                <p className="text-xs text-gray-500 text-right">{methodNote.length}/300</p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setEditingMethodMember(null)} disabled={savingMethod}>
              Cancel
            </Button>
            <Button onClick={saveWithdrawalMethod} disabled={savingMethod}>
              {savingMethod ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
