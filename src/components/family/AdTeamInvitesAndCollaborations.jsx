import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Briefcase,
  CheckCircle2,
  Loader2,
  LogOut,
  Megaphone,
  X,
  XCircle,
} from 'lucide-react';
import {
  leaveAdAgencyTeam,
  listMyAdTeamMembershipsAndInvites,
  respondAdAgencyTeamInvite,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import AdAgencyStudioPanel from './AdAgencyStudioPanel';

const ROLE_LABELS = {
  designer: { ar: 'مصمم إعلانات', en: 'Ad Designer' },
  campaign_manager: { ar: 'مدير حملات', en: 'Campaign Manager' },
  account_manager: { ar: 'مدير حسابات', en: 'Account Manager' },
  creator_partner: { ar: 'شريك مبدع', en: 'Creator Partner' },
};

export default function AdTeamInvitesAndCollaborations({
  onCountChange = null,
  hideCollaborationsList = false,
  onChanged = null,
}) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [invites, setInvites] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [busyId, setBusyId] = useState('');
  const [openAgency, setOpenAgency] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listMyAdTeamMembershipsAndInvites();
      const nextInvites = Array.isArray(res?.pending_invites) ? res.pending_invites : [];
      const nextMemberships = Array.isArray(res?.memberships) ? res.memberships : [];
      setInvites(nextInvites);
      setMemberships(nextMemberships);
      onCountChange?.(nextInvites.length);
    } catch {
      setInvites([]);
      setMemberships([]);
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const roleText = (role) => {
    const r = ROLE_LABELS[role];
    return r ? (isAr ? r.ar : r.en) : role;
  };

  const handleRespond = async (invite, decision) => {
    setBusyId(`${invite.id}:${decision}`);
    try {
      await respondAdAgencyTeamInvite(invite.id, decision);
      toast({
        title:
          decision === 'accept'
            ? isAr
              ? `تم الانضمام لفريق "${invite.agency_name}"`
              : `Joined "${invite.agency_name}" Ad Team`
            : isAr
            ? 'تم رفض الدعوة'
            : 'Invitation declined',
        description:
          decision === 'accept'
            ? isAr
              ? 'يمكنك الآن فتح استوديو الإعلانات للوكالة مع بقائك في عائلتك الحالية دون أي تغيير.'
              : 'You can now open this agency’s Ad Studio while staying in your Creator Family.'
            : undefined,
      });
      await loadData();
      onChanged?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId('');
    }
  };

  const handleLeave = async (m) => {
    const ok = window.confirm(
      isAr
        ? `هل تريد مغادرة فريق وكالة "${m.agency_name}"؟ (لن يؤثر ذلك على عائلتك)`
        : `Leave "${m.agency_name}" advertising team? (Your Creator Family will not be affected)`
    );
    if (!ok) return;
    setBusyId(`leave:${m.agency_id}`);
    try {
      await leaveAdAgencyTeam(m.agency_id);
      toast({
        title: isAr ? 'تمت مغادرة فريق الإعلانات' : 'Left advertising team',
      });
      if (openAgency?.agency_id === m.agency_id) setOpenAgency(null);
      await loadData();
      onChanged?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذرت المغادرة' : 'Failed to leave team',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyId('');
    }
  };

  const showCollaborations = !hideCollaborationsList && memberships.length > 0;

  if (loading || (invites.length === 0 && !showCollaborations)) {
    return null;
  }

  return (
    <div id="ad-team-invites" dir={i18n.dir()} className="space-y-3 mb-4">
      {/* Pending Ad Agency Team Invites */}
      {invites.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50/90 p-4 space-y-3 shadow-sm dark:border-amber-500/40 dark:bg-amber-950/30">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-amber-950 dark:text-amber-100 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-amber-600" />
              {isAr ? 'دعوات الانضمام لفرق وكالات الإعلان' : 'Ad Agency Team Invitations'}
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                {invites.length}
              </span>
            </h3>
          </div>
          <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80">
            {isAr
              ? 'بقبول الدعوة ستعمل مع وكالة الإعلانات مع بقائك في عائلتك الحالية دون تغيير.'
              : 'Accepting lets you collaborate with the Ad Agency while keeping your current Creator Family unchanged.'}
          </p>

          <div className="space-y-2">
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3 dark:border-amber-700/40 dark:bg-slate-950"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {inv.agency_name}
                    </span>
                    <span className="inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">
                      {roleText(inv.team_role)}
                    </span>
                  </div>
                  {inv.inviter?.name && (
                    <p className="text-[11px] text-slate-500">
                      {isAr ? `بدعوة من: ${inv.inviter.name}` : `Invited by: ${inv.inviter.name}`}
                    </p>
                  )}
                  {inv.note && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{inv.note}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={Boolean(busyId)}
                    onClick={() => handleRespond(inv, 'decline')}
                    className="text-rose-600 border-rose-200 hover:bg-rose-50 text-xs"
                  >
                    {busyId === `${inv.id}:decline` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <XCircle className="w-3.5 h-3.5 me-1" />
                        {isAr ? 'رفض' : 'Decline'}
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={Boolean(busyId)}
                    onClick={() => handleRespond(inv, 'accept')}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs"
                  >
                    {busyId === `${inv.id}:accept` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 me-1" />
                        {isAr ? 'قبول' : 'Accept'}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Active Ad Agency Collaborations */}
      {showCollaborations && (
        <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-2.5 shadow-sm dark:border-sky-800/50 dark:bg-sky-950/25">
          <h3 className="text-sm font-bold text-sky-950 dark:text-sky-100 flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-sky-600" />
            {isAr ? 'وكالات الإعلان التي أتعاون معها' : 'My Ad Agency Collaborations'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {memberships.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {m.agency_name}
                  </p>
                  <p className="text-[11px] text-slate-500">{roleText(m.team_role)}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setOpenAgency(m)}
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
                  >
                    <Megaphone className="w-3.5 h-3.5 me-1" />
                    {isAr ? 'فتح استوديو الإعلانات' : 'Open Ad Studio'}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={busyId === `leave:${m.agency_id}`}
                    onClick={() => handleLeave(m)}
                    className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                    title={isAr ? 'مغادرة الفريق' : 'Leave team'}
                  >
                    {busyId === `leave:${m.agency_id}` ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <LogOut className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Embedded Scoped Ad Studio Modal */}
      <Dialog
        open={Boolean(openAgency)}
        onOpenChange={(open) => {
          if (!open) setOpenAgency(null);
        }}
      >
        <DialogContent
          dir={i18n.dir()}
          className="max-w-5xl w-[96vw] max-h-[90dvh] overflow-y-auto p-4 sm:p-6"
        >
          <DialogHeader className="flex flex-row items-center justify-between gap-2 pb-2 border-b">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-amber-500" />
              {openAgency?.agency_name} — {isAr ? 'استوديو الإعلانات' : 'Ad Studio'}
            </DialogTitle>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => setOpenAgency(null)}
              className="h-8 w-8"
            >
              <X className="w-4 h-4" />
            </Button>
          </DialogHeader>
          {openAgency && (
            <div className="pt-2">
              <AdAgencyStudioPanel agencyIdOverride={openAgency.agency_id} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
