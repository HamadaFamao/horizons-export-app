import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  CheckCheck,
  CheckCircle2,
  Crown,
  ExternalLink,
  Loader2,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
  listMyImportantInvitations,
  markMyImportantNotificationsRead,
  respondAdAgencyTeamInvite,
} from '@/lib/dualTrackAgency';
import { IMPORTANT_INBOX_UPDATED_EVENT } from '@/components/ImportantInboxEntry';
import { localizeNotificationRow } from '@/lib/localizeSystemNotification';
import CelebrityAdCollabInviteCard from '@/components/family/CelebrityAdCollabInviteCard';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';

const AGENCY_INVITE_TYPES = new Set([
  'ad_celebrity_collab_invite',
  'ad_celebrity_collab_responded',
  'ad_celebrity_terms_updated',
  'ad_celebrity_selected',
  'ad_team_invite',
  'ad_team_invite_accepted',
  'agency_invite',
]);

const DELEGATION_TYPES = new Set([
  'ad_delegation_invite',
  'ad_client_delegated',
  'ad_client_request',
  'ad_client_request_updated',
]);

const APPROVAL_TYPES = new Set([
  'digital_seller_request',
  'digital_seller_reviewed',
  'ad_creator_application',
  'ad_creator_application_reviewed',
  'kyc_verified',
  'kyc_rejected',
  'family_request_approved',
  'family_request_rejected',
  'ad_approved',
  'ad_rejected',
  'monetization_unlocked',
  'system_notice',
]);

const TEAM_ROLE_LABEL = {
  designer: { ar: 'مصمم إعلانات', en: 'Ad Designer' },
  campaign_manager: { ar: 'مدير حملات', en: 'Campaign Manager' },
  account_manager: { ar: 'مدير حسابات', en: 'Account Manager' },
  creator_partner: { ar: 'شريك مبدع', en: 'Creator Partner' },
};

export default function ImportantInvitationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'invites' | 'delegations' | 'approvals'
  const [notifications, setNotifications] = useState([]);
  const [celebInvites, setCelebInvites] = useState([]);
  const [teamInvites, setTeamInvites] = useState([]);
  const [delegations, setDelegations] = useState([]);
  const [familyInvites, setFamilyInvites] = useState([]);
  const [busyKey, setBusyKey] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const sortNewest = (arr) =>
        [...(Array.isArray(arr) ? arr : [])].sort(
          (a, b) => new Date(b?.created_at || 0) - new Date(a?.created_at || 0)
        );
      const res = await listMyImportantInvitations(80);
      setNotifications(sortNewest(res?.notifications));
      setCelebInvites(sortNewest(res?.pending_celebrity_invites));
      setTeamInvites(sortNewest(res?.pending_ad_team_invites));
      setDelegations(sortNewest(res?.pending_delegations));
      setFamilyInvites(sortNewest(res?.pending_family_invites));
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تحميل الدعوات الهامة' : 'Could not load important invitations',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [isAr]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    void loadAll();
  }, [loadAll]);

  const notifyEntryRefresh = () => {
    window.dispatchEvent(new CustomEvent(IMPORTANT_INBOX_UPDATED_EVENT));
  };

  const handleMarkAllRead = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await markMyImportantNotificationsRead(null);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      notifyEntryRefresh();
      toast({
        title: isAr ? 'تم تحديد جميع الإشعارات الهامة كمقروءة' : 'All important notices marked as read',
      });
    } finally {
      setMarkingAll(false);
    }
  };

  const handleTeamInviteDecision = async (inv, decision) => {
    const key = `team:${inv.id}:${decision}`;
    setBusyKey(key);
    try {
      await respondAdAgencyTeamInvite(inv.id, decision);
      toast({
        title:
          decision === 'accept'
            ? isAr ? `تم الانضمام لفريق "${inv.agency_name}"` : `Joined "${inv.agency_name}"`
            : isAr ? 'تم رفض الدعوة' : 'Invitation declined',
      });
      await loadAll();
      notifyEntryRefresh();
    } catch (err) {
      toast({
        title: isAr ? 'تعذر تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const getNoticeRoute = (n) => {
    if (!n) return null;
    if (n.type === 'ad_celebrity_collab_invite') return null; // handled by top cards
    if (n.type === 'ad_celebrity_collab_responded' || n.type === 'ad_celebrity_terms_updated') {
      return '/profile?space=family-hq#family-section-ad_studio';
    }
    if (n.type === 'ad_client_request') {
      return '/profile?space=family-hq#family-section-ad_studio-requests';
    }
    if (n.type === 'ad_client_request_updated') return '/ads?tab=delegations';
    if (n.type === 'ad_celebrity_selected') return null;
    if (n.type === 'ad_delegation_invite') return '/ads?tab=delegations';
    if (n.type === 'ad_client_delegated') return '/profile?space=family-hq#family-section-ad_studio';
    if (n.type === 'digital_seller_request' || n.type === 'ad_creator_application') {
      return '/profile?space=family-hq#family-section-ad_studio-creators';
    }
    if (n.type === 'digital_seller_reviewed') return '/business';
    if (n.type === 'ad_team_invite' || n.type === 'ad_creator_application_reviewed' || n.type === 'agency_invite') {
      return '/profile?space=family-hq';
    }
    if (n.type === 'kyc_verified' || n.type === 'kyc_rejected') {
      return n.entity_type === 'business_page' ? '/business' : '/profile';
    }
    if (n.entity_type === 'partner_offer') {
      const offerMatch = String(n.message || '').match(/\/partner-offer\/([a-f0-9]+)/i);
      return offerMatch ? `/partner-offer/${offerMatch[1]}` : '/messages/system';
    }
    if (n.entity_type === 'partner_offer_submitted') {
      const isHqAdmin =
        Boolean(user?.isadmin) ||
        ['admin', 'manager', 'super_admin'].includes(String(user?.admin_role || '').toLowerCase()) ||
        ['manager', 'super_admin'].includes(String(user?.staff_role || '').toLowerCase());
      return isHqAdmin ? '/admin/agencies?tab=requests' : '/partner/division';
    }
    if (n.entity_type === 'partner_offer_reviewed') return '/partner/division';
    if (n.entity_type === 'regional_division') return '/partner/division';
    if (n.type === 'ad_approved' || n.type === 'ad_rejected') return '/ads';
    return null;
  };

  const filteredNotifs = useMemo(() => {
    const nonEvent = notifications.filter(
      (n) => !String(n?.entity_type || '').startsWith('creator_event')
    );
    const base =
      filter === 'invites'
        ? nonEvent.filter((n) => AGENCY_INVITE_TYPES.has(n.type))
        : filter === 'delegations'
          ? nonEvent.filter((n) => DELEGATION_TYPES.has(n.type))
          : filter === 'approvals'
            ? nonEvent.filter((n) => APPROVAL_TYPES.has(n.type))
            : nonEvent;
    return [...base].sort(
      (a, b) => new Date(b?.created_at || 0) - new Date(a?.created_at || 0)
    );
  }, [notifications, filter]);

  const unreadCount = notifications.filter(
    (n) => !n.is_read && !String(n?.entity_type || '').startsWith('creator_event')
  ).length;
  const totalPending =
    celebInvites.length + teamInvites.length + delegations.length + familyInvites.length;

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-slate-50 dark:bg-slate-950 pb-24">
      <header className="sticky top-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/messages')}
              aria-label={isAr ? 'العودة إلى الرسائل' : 'Back to messages'}
              className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ArrowLeft className={`h-5 w-5 ${isRtl ? 'rotate-180' : ''}`} />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                <ShieldCheck className="h-5 w-5 text-amber-500 shrink-0" />
                <span className="truncate">
                  {isAr ? 'الدعوات والإشعارات الهامة' : 'Important Invitations & Notices'}
                </span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {isAr
                  ? 'قناة رسمية معزولة عن الإعجابات والتعليقات — تصل حتى لو أغلقت خصوصية الرسائل.'
                  : 'Priority channel separate from likes & comments — delivered even with restricted DMs.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <Button type="button" size="sm" variant="outline" disabled={markingAll} onClick={handleMarkAllRead} className="h-8 text-[11px]">
                <CheckCheck className="h-3.5 w-3.5 me-1" />
                <span>{isAr ? 'قراءة الكل' : 'Mark Read'}</span>
              </Button>
            )}
            <Button type="button" size="icon" variant="outline" className="h-8 w-8" onClick={loadAll}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-3.5 sm:px-4 py-5 space-y-6">
        {/* Privacy Guarantee Notice */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-start gap-2.5 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-100">
          <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {isAr
              ? 'جميع دعوات الوكالات، دعوات المشاهير لإعلانات الفيديو، التفويضات الإعلانية، وطلبات الاعتماد تصل هنا بشكل دائم ومنظّم لسهولة الرجوع إليها واتخاذ القرار بأمان.'
              : 'All agency invites, celebrity video-ad collaborations, ad delegations, and formal approvals arrive here permanently so they never get buried in social notifications.'}
          </p>
        </div>

        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-amber-500" />
          </div>
        ) : (
          <>
            {/* ACTIONABLE PENDING INVITATIONS */}
            {totalPending > 0 && (
              <section className="space-y-4">
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Crown className="h-4 w-4 text-amber-500" />
                  <span>
                    {isAr
                      ? `دعوات وطلبات بانتظار قرارك (${totalPending})`
                      : `Actionable Pending Invites (${totalPending})`}
                  </span>
                </h2>

                {/* 1. Celebrity Video-Ad Invites */}
                {celebInvites.map((inv) => (
                  <CelebrityAdCollabInviteCard
                    key={inv.id}
                    invite={inv}
                    onResponded={() => {
                      void loadAll();
                      notifyEntryRefresh();
                    }}
                  />
                ))}

                {/* 2. Ad Agency Team Invites */}
                {teamInvites.map((inv) => {
                  const roleObj = TEAM_ROLE_LABEL[inv.team_role];
                  const roleText = roleObj ? (isAr ? roleObj.ar : roleObj.en) : inv.team_role;
                  return (
                    <div
                      key={inv.id}
                      className="rounded-2xl border border-indigo-300 bg-white p-4 space-y-3 text-xs shadow-xs dark:border-indigo-500/40 dark:bg-slate-900"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 text-indigo-800 px-2 py-0.5 text-[10px] font-bold dark:bg-indigo-500/20 dark:text-indigo-200">
                            <Briefcase className="h-3 w-3" />
                            <span>{isAr ? 'دعوة انضمام لفريق وكالة إعلان' : 'Ad Agency Team Invite'}</span>
                          </span>
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white pt-1">
                            {inv.agency_name} · {roleText}
                          </h3>
                          {inv.note && <p className="text-slate-600 dark:text-slate-300">{inv.note}</p>}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleTeamInviteDecision(inv, 'accept')}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 me-1" />
                          <span>{isAr ? 'قبول الانضمام' : 'Accept'}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleTeamInviteDecision(inv, 'decline')}
                          className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300"
                        >
                          <XCircle className="h-3.5 w-3.5 me-1" />
                          <span>{isAr ? 'رفض' : 'Decline'}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}

                {/* 3. Pending Client Delegations */}
                {delegations.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-2xl border border-amber-300 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-amber-500/40 dark:bg-slate-900"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-bold">
                        <Megaphone className="h-3 w-3" />
                        <span>{isAr ? 'طلب تفويض إعلاني من وكالة' : 'Ad Delegation Request'}</span>
                      </span>
                      <div className="font-extrabold text-sm text-slate-900 dark:text-white pt-0.5">
                        {d.agency_name}
                      </div>
                      {d.note && <p className="text-slate-600 dark:text-slate-300 truncate">{d.note}</p>}
                    </div>
                    <Button asChild size="sm" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold shrink-0">
                      <Link to="/ads?tab=delegations">
                        <ExternalLink className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'مراجعة واتخاذ القرار' : 'Review'}</span>
                      </Link>
                    </Button>
                  </div>
                ))}

                {/* 4. Pending Family Invites */}
                {familyInvites.map((fi) => (
                  <div
                    key={fi.id}
                    className="rounded-2xl border border-sky-300 bg-white p-4 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-sky-500/40 dark:bg-slate-900"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 text-sky-900 px-2 py-0.5 text-[10px] font-bold">
                        <Users className="h-3 w-3" />
                        <span>{isAr ? 'دعوة انضمام إلى عائلة' : 'Family Invitation'}</span>
                      </span>
                      <div className="font-extrabold text-sm text-slate-900 dark:text-white pt-0.5">
                        {fi.agency_name}
                      </div>
                    </div>
                    <Button asChild size="sm" className="bg-sky-600 hover:bg-sky-700 text-white font-bold shrink-0">
                      <Link to="/profile?space=family-hq">
                        <ExternalLink className="h-3.5 w-3.5 me-1" />
                        <span>{isAr ? 'فتح الدعوة' : 'Open Invite'}</span>
                      </Link>
                    </Button>
                  </div>
                ))}
              </section>
            )}

            {/* CHRONOLOGICAL IMPORTANT NOTICES TIMELINE */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <BadgeCheck className="h-4 w-4 text-sky-500" />
                  <span>{isAr ? 'سجل الإشعارات والدعوات الهامة' : 'Important Notices History'}</span>
                </h2>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', ar: 'الكل', en: 'All' },
                    { id: 'invites', ar: 'دعوات الوكالات والمشاهير', en: 'Agencies & Collabs' },
                    { id: 'delegations', ar: 'التفويضات', en: 'Delegations' },
                    { id: 'approvals', ar: 'الاعتمادات والتنبيهات', en: 'Approvals' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                        filter === tab.id
                          ? 'border-amber-500 bg-amber-500 text-slate-950'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {isAr ? tab.ar : tab.en}
                    </button>
                  ))}
                </div>
              </div>

              {filteredNotifs.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                  {isAr
                    ? 'لا توجد إشعارات هامة في هذا التصنيف حالياً.'
                    : 'No important notices in this category yet.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredNotifs.map((n) => {
                    const href = getNoticeRoute(n);
                    return (
                      <div
                        key={n.id}
                        className={`rounded-2xl border p-3.5 text-xs transition ${
                          n.is_read
                            ? 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                            : 'border-amber-300 bg-amber-50/60 dark:border-amber-500/40 dark:bg-amber-950/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <p className="text-slate-800 dark:text-slate-100 leading-relaxed font-medium">
                              {localizeNotificationRow(n, t)}
                            </p>
                            <div className="text-[10px] text-slate-400">
                              {new Date(n.created_at).toLocaleString(isAr ? 'ar-EG' : 'en-US')}
                            </div>
                          </div>
                          {!n.is_read && (
                            <span className="h-2.5 w-2.5 rounded-full bg-red-500 shrink-0 mt-1" />
                          )}
                        </div>
                        {href && (
                          <div className="pt-2">
                            <Link
                              to={href}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                            >
                              <span>{isAr ? 'فتح التفاصيل' : 'Open details'}</span>
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
