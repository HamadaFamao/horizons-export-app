import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Briefcase,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Send,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import {
  listAdAgencyTeam,
  removeAdAgencyTeamMember,
  revokeAdAgencyTeamInvite,
  sendAdAgencyTeamInvite,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/use-toast';

const DEFAULT_AVATAR = '/default-avatar.svg';

const TEAM_ROLES = [
  { id: 'designer', labelAr: 'مصمم إعلانات', labelEn: 'Ad Designer' },
  { id: 'campaign_manager', labelAr: 'مدير حملات', labelEn: 'Campaign Manager' },
  { id: 'account_manager', labelAr: 'مدير حسابات', labelEn: 'Account Manager' },
  { id: 'creator_partner', labelAr: 'شريك مبدع', labelEn: 'Creator Partner' },
];

export default function AdAgencyTeamPanel({ agencyId, isOwner = false }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [members, setMembers] = useState([]);
  const [pendingInvites, setPendingInvites] = useState([]);
  const [ownerMode, setOwnerMode] = useState(isOwner);

  const [profileIdInput, setProfileIdInput] = useState('');
  const [teamRole, setTeamRole] = useState('designer');
  const [note, setNote] = useState('');
  const [inviting, setInviting] = useState(false);

  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');

  const [busyId, setBusyId] = useState('');

  const roleLabel = (role) => {
    const found = TEAM_ROLES.find((r) => r.id === role);
    return found ? (isAr ? found.labelAr : found.labelEn) : role;
  };

  const loadTeam = useCallback(async () => {
    if (!agencyId) return;
    setLoading(true);
    try {
      const res = await listAdAgencyTeam(agencyId);
      setMembers(Array.isArray(res?.members) ? res.members : []);
      setPendingInvites(Array.isArray(res?.pending_invites) ? res.pending_invites : []);
      if (typeof res?.is_owner === 'boolean') setOwnerMode(res.is_owner);
    } catch {
      setMembers([]);
      setPendingInvites([]);
    } finally {
      setLoading(false);
    }
  }, [agencyId]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  useEffect(() => {
    const raw = profileIdInput.trim();
    const parsed = Number(raw);
    if (!raw || !Number.isFinite(parsed) || parsed <= 0) {
      setPreview(null);
      setPreviewError('');
      setPreviewLoading(false);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError('');
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabase.rpc('get_profile_preview_by_profile_id', {
          p_profile_id: Math.trunc(parsed),
        });
        if (cancelled) return;
        if (error) throw error;
        const row = Array.isArray(data) ? data[0] : data;
        if (!row || !row.profile_id) {
          setPreview(null);
          setPreviewError(
            isAr ? 'لم يتم العثور على مستخدم بهذا المعرف.' : 'No user found for this Profile ID.'
          );
        } else {
          setPreview(row);
          setPreviewError('');
        }
      } catch {
        if (!cancelled) {
          setPreview(null);
          setPreviewError('');
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [profileIdInput, isAr]);

  const mapInviteError = (code) => {
    switch (code) {
      case 'profile_not_found':
        return isAr ? 'المستخدم غير موجود.' : 'User profile not found.';
      case 'cannot_invite_self':
        return isAr ? 'لا يمكنك دعوة نفسك.' : 'You cannot invite yourself.';
      case 'already_in_ad_team':
        return isAr
          ? 'هذا المستخدم عضو بالفعل في فريقك الإعلاني.'
          : 'This user is already on your advertising team.';
      default:
        return code || (isAr ? 'تعذر إرسال الدعوة.' : 'Could not send invite.');
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!agencyId || !profileIdInput.trim()) return;
    setInviting(true);
    try {
      await sendAdAgencyTeamInvite({
        agencyId,
        invitedProfileId: profileIdInput.trim(),
        teamRole,
        note: note.trim() || null,
      });
      toast({
        title: isAr ? 'تم إرسال دعوة الفريق الإعلاني' : 'Ad team invitation sent',
        description: isAr
          ? 'وصلت الدعوة مباشرة للمستخدم دون التأثير على عضويته في أي عائلة مبدعين.'
          : 'The user received the invite and can collaborate without leaving their Creator Family.',
      });
      setProfileIdInput('');
      setNote('');
      setPreview(null);
      await loadTeam();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إرسال الدعوة' : 'Invite failed',
        description: mapInviteError(err?.code || err?.message),
        variant: 'destructive',
      });
    } finally {
      setInviting(false);
    }
  };

  const handleRevoke = async (inviteId) => {
    setBusyId(inviteId);
    try {
      await revokeAdAgencyTeamInvite(inviteId);
      toast({ title: isAr ? 'تم إلغاء الدعوة' : 'Invitation cancelled' });
      await loadTeam();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إلغاء الدعوة' : 'Cancel failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId('');
    }
  };

  const handleRemoveMember = async (member) => {
    const ok = window.confirm(
      isAr
        ? `هل تريد إزالة ${member.name || 'هذا العضو'} من فريق الإعلانات؟`
        : `Remove ${member.name || 'this member'} from your advertising team?`
    );
    if (!ok) return;
    setBusyId(member.user_id);
    try {
      await removeAdAgencyTeamMember(agencyId, member.user_id);
      toast({ title: isAr ? 'تمت إزالة العضو من فريق الإعلانات' : 'Team member removed' });
      await loadTeam();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر إزالة العضو' : 'Remove failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId('');
    }
  };

  if (!agencyId) return null;

  return (
    <div
      dir={i18n.dir()}
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-amber-500" />
            {isAr ? 'فريق وكالة الإعلانات والمتعاونون' : 'Ad Agency Team & Collaborators'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isAr
              ? 'يمكن دعوة المصممين والمبدعين ومديري العائلات للعمل مع فريقك الإعلاني دون أن يغادروا عائلاتهم.'
              : 'Invite designers, creators, and family leaders to collaborate with your Ad Agency without leaving their Creator Families.'}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={loadTeam}
          disabled={loading}
          className="dark:border-slate-700"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {ownerMode && (
        <form
          onSubmit={handleInvite}
          className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-3 dark:border-amber-500/30 dark:bg-amber-950/20"
        >
          <div className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
            <UserPlus className="w-3.5 h-3.5" />
            {isAr ? 'دعوة عضو لفريق الإعلانات' : 'Invite a Team Collaborator'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              type="number"
              min="1"
              value={profileIdInput}
              onChange={(e) => setProfileIdInput(e.target.value)}
              placeholder={isAr ? 'معرّف المستخدم (ID)' : 'Profile ID (e.g. 1042)'}
              className="bg-white dark:bg-slate-950 dark:border-slate-700"
            />
            <select
              value={teamRole}
              onChange={(e) => setTeamRole(e.target.value)}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {TEAM_ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {isAr ? r.labelAr : r.labelEn}
                </option>
              ))}
            </select>
            <Button
              type="submit"
              disabled={inviting || !profileIdInput.trim()}
              className="bg-amber-600 hover:bg-amber-700 text-white"
            >
              {inviting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
              ) : (
                <Send className="w-3.5 h-3.5 me-1.5" />
              )}
              {isAr ? 'إرسال الدعوة' : 'Send Invite'}
            </Button>
          </div>

          <Input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 200))}
            placeholder={isAr ? 'ملاحظة اختيارية للعضو (مثلاً: تصميم حملات شهرية)' : 'Optional note (e.g. Monthly campaign design)'}
            className="bg-white text-xs dark:bg-slate-950 dark:border-slate-700"
          />

          {previewLoading && (
            <p className="text-[11px] text-amber-700 flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" />
              {isAr ? 'جارٍ البحث عن المستخدم...' : 'Looking up profile...'}
            </p>
          )}
          {!previewLoading && previewError && (
            <p className="text-[11px] text-rose-600 font-medium">{previewError}</p>
          )}
          {!previewLoading && preview && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-white p-2 dark:border-emerald-700/40 dark:bg-slate-950">
              <img
                src={preview.avatar_url || DEFAULT_AVATAR}
                alt={preview.name || 'User'}
                className="w-9 h-9 rounded-full object-cover border"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {preview.name}
                </p>
                <p className="text-[11px] text-slate-500" dir="ltr">
                  #{preview.profile_id}
                </p>
              </div>
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            </div>
          )}
        </form>
      )}

      {/* Pending Invites (Owner) */}
      {ownerMode && pendingInvites.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-amber-800 dark:text-amber-300">
            {isAr
              ? `دعوات قيد الانتظار (${pendingInvites.length})`
              : `Pending Invites (${pendingInvites.length})`}
          </h4>
          <div className="space-y-2">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-white p-2.5 dark:border-amber-800/40 dark:bg-slate-950"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={inv.avatar_url || DEFAULT_AVATAR}
                    alt={inv.name || 'User'}
                    className="w-9 h-9 rounded-full object-cover border shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {inv.name || `#${inv.profile_id}`}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      #{inv.profile_id} · {roleLabel(inv.team_role)}
                    </p>
                    {inv.note && (
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">{inv.note}</p>
                    )}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyId === inv.id}
                  onClick={() => handleRevoke(inv.id)}
                  className="text-rose-600 border-rose-200 hover:bg-rose-50 text-xs shrink-0"
                >
                  {busyId === inv.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <XCircle className="w-3.5 h-3.5 me-1" />
                      {isAr ? 'إلغاء' : 'Cancel'}
                    </>
                  )}
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Collaborators */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-sky-500" />
          {isAr
            ? `الأعضاء المتعاونون (${members.length})`
            : `Active Team Members (${members.length})`}
        </h4>
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-3">
            <Loader2 className="w-4 h-4 animate-spin" />
            {isAr ? 'جارٍ التحميل...' : 'Loading team...'}
          </div>
        ) : members.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-4 text-center">
            {isAr
              ? 'لا يوجد متعاونون في فريق الإعلانات بعد. أرسل دعوة من النموذج بالأعلى.'
              : 'No collaborating team members yet. Invite someone using the form above.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {members.map((m) => (
              <div
                key={m.id || m.user_id}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={m.avatar_url || DEFAULT_AVATAR}
                    alt={m.name || 'Member'}
                    className="w-10 h-10 rounded-full object-cover border shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                      {m.name}
                    </p>
                    <p className="text-[11px] text-slate-500" dir="ltr">
                      #{m.profile_id}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      <span className="inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                        {roleLabel(m.team_role)}
                      </span>
                      {m.creator_family_name && (
                        <span className="inline-flex rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-200">
                          {isAr ? `عائلة: ${m.creator_family_name}` : `Family: ${m.creator_family_name}`}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                {ownerMode && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={busyId === m.user_id}
                    onClick={() => handleRemoveMember(m)}
                    className="h-8 w-8 text-rose-600 hover:bg-rose-50 shrink-0"
                    title={isAr ? 'إزالة من الفريق' : 'Remove from team'}
                  >
                    {busyId === m.user_id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
