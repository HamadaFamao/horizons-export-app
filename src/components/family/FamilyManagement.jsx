import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  Briefcase,
  Coins,
  CreditCard,
  Gem,
  Landmark,
  Loader2,
  LogOut,
  Megaphone,
  Settings,
  Store,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import AgencyReferralPanel from './AgencyReferralPanel';
import AdAgencyStudioPanel from './AdAgencyStudioPanel';
import AdAgencyTeamPanel from './AdAgencyTeamPanel';
import CreatorSponsorshipsPanel from './CreatorSponsorshipsPanel';
import FamilyAchievementsTab from './FamilyAchievementsTab';
import MemberGemsLedgerDialog from './MemberGemsLedgerDialog';
import AgencyMembersSection from '@/components/AgencyMembersSection';
import AgentDashboard from '@/components/AgentDashboard';
import useFamilyChatContext from '@/hooks/useFamilyChatContext';
import { getFamilyHubInsights } from '@/lib/familyHubService';
import {
  AGENCY_TRACKS,
  computePromoCardAvailable,
  getMyAgencyGrowthHub,
  getMyAgencyPendingCounts,
  hasAdAgencyTrack,
  hasCreatorTrack,
  leaveAdAgencyTeam,
  listMyAdTeamMembershipsAndInvites,
  normalizeAgencyTrack,
} from '@/lib/dualTrackAgency';
import { toast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { getMyPartnerSecurityDeposits } from '@/lib/agencyPoliciesRegistry';
import { supabase } from '@/lib/supabaseClient';
import './family-management.css';

const AD_TEAM_ROLE_LABELS = {
  designer: { ar: 'مصمم إعلانات', en: 'Ad Designer' },
  campaign_manager: { ar: 'مدير حملات', en: 'Campaign Manager' },
  account_manager: { ar: 'مدير حسابات', en: 'Account Manager' },
  creator_partner: { ar: 'شريك مبدع', en: 'Creator Partner' },
};

const RechargeAgentPanel = lazy(() => import('@/pages/RechargeAgentPanel'));

export function FamilyChatMode({ context, refresh }) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [hasError, setHasError] = useState(false);
  const change = async (value) => {
    setSaving(true);
    setHasError(false);
    const { error } = await supabase.rpc('set_family_chat_mode', {
      p_family_id: context.family_id,
      p_moderators_only: value,
    });
    if (error) setHasError(true);
    await refresh();
    setSaving(false);
  };
  if (!context) return null;
  const modeLabel = (value) =>
    value
      ? t('s4.familyCore.management.moderatorsOnly')
      : t('s4.familyCore.management.everyoneCanChat');
  return (
    <div className="family-chat-mode">
      <p className="font-semibold text-sm">{t('s4.familyCore.management.whoCanChat')}</p>
      {context.role === 'leader' && context.chat_id ? (
        <div
          className="family-mode-options"
          role="group"
          aria-label={t('s4.familyCore.management.whoCanChat')}
        >
          {[false, true].map((value) => (
            <button
              type="button"
              key={String(value)}
              aria-pressed={context.moderators_only === value}
              disabled={saving}
              onClick={() => change(value)}
            >
              {modeLabel(value)}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-sm">{modeLabel(context.moderators_only)}</p>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
        {context.moderators_only
          ? t('s4.familyCore.management.moderatorsOnlyHint')
          : t('s4.familyCore.management.everyoneCanChatHint')}
      </p>
      {hasError && (
        <p role="alert" className="text-xs text-red-700 dark:text-red-400 mt-1">
          {t('s4.familyCore.management.chatModeError')}
        </p>
      )}
    </div>
  );
}

export default function FamilyManagement({
  profile,
  isRechargeAgent: isRechargeAgentProp = null,
  agentPendingPayoutsCount = 0,
  collabRefreshKey = 0,
  onCollaborationsChanged = null,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { user, family } = useAuth();
  const { hash } = useLocation();

  const [detectedRechargeAgent, setDetectedRechargeAgent] = useState(false);
  const [detectedRechargePending, setDetectedRechargePending] = useState(0);
  const [externalAdCollabs, setExternalAdCollabs] = useState([]);
  const [leavingCollabId, setLeavingCollabId] = useState('');
  const [heldDeposits, setHeldDeposits] = useState([]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    getMyPartnerSecurityDeposits()
      .then((rows) => {
        if (active) setHeldDeposits(rows.filter((d) => d.status === 'held'));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id, family?.id]);

  const collabRoleText = useCallback(
    (role) => {
      const r = AD_TEAM_ROLE_LABELS[role];
      return r ? (isAr ? r.ar : r.en) : role;
    },
    [isAr]
  );

  const loadExternalCollabs = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await listMyAdTeamMembershipsAndInvites();
      const list = Array.isArray(res?.memberships) ? res.memberships : [];
      setExternalAdCollabs(list.filter((m) => m.agency_id && m.agency_id !== family?.id));
    } catch {
      setExternalAdCollabs([]);
    }
  }, [user?.id, family?.id]);

  useEffect(() => {
    void loadExternalCollabs();
  }, [loadExternalCollabs, collabRefreshKey]);

  useEffect(() => {
    if (isRechargeAgentProp !== null || !user?.id) return;
    let active = true;
    (async () => {
      try {
        const { data: raData } = await supabase
          .from('recharge_agents')
          .select('id')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .maybeSingle();
        if (!active) return;
        setDetectedRechargeAgent(Boolean(raData));
        if (raData) {
          try {
            const { data: assignedSplits } = await supabase.rpc('get_recharge_agent_assigned_splits');
            if (active) {
              setDetectedRechargePending(
                (assignedSplits || []).filter((s) => s.status === 'approved').length
              );
            }
          } catch {
            /* ignore badge count error */
          }
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, [isRechargeAgentProp, user?.id]);

  const hasRechargeAgent =
    isRechargeAgentProp !== null ? Boolean(isRechargeAgentProp) : detectedRechargeAgent;
  const rechargePendingCount =
    isRechargeAgentProp !== null ? Number(agentPendingPayoutsCount || 0) : detectedRechargePending;

  const agencyTypePreview = normalizeAgencyTrack(
    family?.agencyType || profile?.family_type || profile?.agency_type
  );
  const hasCreatorPreview = family
    ? hasCreatorTrack(family) || hasCreatorTrack(agencyTypePreview)
    : true;
  const hasAdPreview = family
    ? hasAdAgencyTrack(family) || hasAdAgencyTrack(agencyTypePreview)
    : false;
  const isPureAdPreview = hasAdPreview && !hasCreatorPreview;

  const [activeWorkspace, setActiveWorkspace] = useState(() =>
    isPureAdPreview ? 'ad' : 'creator'
  );
  const [activeTab, setActiveTab] = useState(() => (isPureAdPreview ? 'ad_studio' : 'members'));
  const lastTabByWorkspaceRef = useRef({ creator: 'members', ad: 'ad_studio' });
  const [adStudioSubTab, setAdStudioSubTab] = useState(null);
  const [pendingCounts, setPendingCounts] = useState({ store_requests: 0, creator_applications: 0, join_requests: 0, ad_studio_pending: 0, total: 0 });
  const [hubData, setHubData] = useState(null);
  const [insights, setInsights] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [cycleMonth, setCycleMonth] = useState('');
  const [ledgerMember, setLedgerMember] = useState(null);

  const context = useFamilyChatContext(family?.id);

  const handleWorkspaceChange = useCallback(
    (nextWs) => {
      if (activeWorkspace === 'creator' || activeWorkspace === 'ad') {
        lastTabByWorkspaceRef.current[activeWorkspace] = activeTab;
      }
      setActiveWorkspace(nextWs);
      if (nextWs === 'creator') {
        setActiveTab(lastTabByWorkspaceRef.current.creator || 'members');
      } else if (nextWs === 'ad') {
        setActiveTab(lastTabByWorkspaceRef.current.ad || 'ad_studio');
      }
    },
    [activeWorkspace, activeTab]
  );

  const handleInnerTabChange = useCallback(
    (nextTab) => {
      setActiveTab(nextTab);
      if (activeWorkspace === 'creator' || activeWorkspace === 'ad') {
        lastTabByWorkspaceRef.current[activeWorkspace] = nextTab;
      }
    },
    [activeWorkspace]
  );

  // Preserve deep-link hash compatibility (#family-section-<id>)
  useEffect(() => {
    if (!hash || !hash.startsWith('#family-section-')) return;
    const raw = hash.slice('#family-section-'.length);
    if (raw === 'information') {
      handleInnerTabChange('settings');
    } else if (raw === 'recharge') {
      if (hasRechargeAgent) setActiveWorkspace('recharge');
    } else if (raw === 'ad_studio-creators') {
      if (hasAdPreview) setActiveWorkspace('ad');
      setActiveTab('ad_studio');
      lastTabByWorkspaceRef.current.ad = 'ad_studio';
      setAdStudioSubTab('creators');
    } else if (raw === 'ad_studio-requests') {
      if (hasAdPreview) setActiveWorkspace('ad');
      setActiveTab('ad_studio');
      lastTabByWorkspaceRef.current.ad = 'ad_studio';
      setAdStudioSubTab('requests');
    } else if (raw === 'ad_studio' || raw === 'sponsorships') {
      if (hasAdPreview) setActiveWorkspace('ad');
      setActiveTab(raw);
      lastTabByWorkspaceRef.current.ad = raw;
    } else if (['members', 'achievements', 'earnings', 'withdrawals'].includes(raw)) {
      if (hasCreatorPreview) {
        setActiveWorkspace('creator');
        setActiveTab(raw);
        lastTabByWorkspaceRef.current.creator = raw;
      } else if (raw === 'members' && hasAdPreview) {
        setActiveWorkspace('ad');
        setActiveTab('members');
        lastTabByWorkspaceRef.current.ad = 'members';
      }
    } else {
      handleInnerTabChange(raw);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash, hasAdPreview, hasCreatorPreview, hasRechargeAgent]);

  useEffect(() => {
    if (!family?.id) return;
    let active = true;
    getMyAgencyPendingCounts(family.id)
      .then((res) => {
        if (active && res) setPendingCounts(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [family?.id, activeTab, activeWorkspace]);

  // Keep activeWorkspace aligned with the partner's active capabilities & collaborations
  useEffect(() => {
    if (hash && hash.startsWith('#family-section-')) return;
    if (activeWorkspace.startsWith('collab:')) {
      const exists = externalAdCollabs.some((m) => `collab:${m.agency_id}` === activeWorkspace);
      if (!exists) {
        setActiveWorkspace(hasCreatorPreview ? 'creator' : hasAdPreview ? 'ad' : 'creator');
      }
      return;
    }
    if (activeWorkspace === 'creator' && !hasCreatorPreview && hasAdPreview) {
      setActiveWorkspace('ad');
      setActiveTab('ad_studio');
    } else if (activeWorkspace === 'ad' && !hasAdPreview && hasCreatorPreview) {
      setActiveWorkspace('creator');
      setActiveTab('members');
    } else if (activeWorkspace === 'recharge' && !hasRechargeAgent) {
      setActiveWorkspace(hasCreatorPreview ? 'creator' : 'ad');
    }
    if (isPureAdPreview && (activeTab === 'members' || activeTab === 'achievements' || activeTab === 'earnings' || activeTab === 'withdrawals')) {
      setActiveTab('ad_studio');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family?.id, isPureAdPreview, hasCreatorPreview, hasAdPreview, hasRechargeAgent, externalAdCollabs]);

  const handleLeaveExternalCollab = async (collab) => {
    if (!collab?.agency_id) return;
    const ok = window.confirm(
      isAr
        ? `هل تريد مغادرة فريق وكالة "${collab.agency_name}"؟ (لن يؤثر ذلك على عائلتك الحالية)`
        : `Leave "${collab.agency_name}" advertising team? (Your Creator Family will not be affected)`
    );
    if (!ok) return;
    setLeavingCollabId(collab.agency_id);
    try {
      await leaveAdAgencyTeam(collab.agency_id);
      toast({
        title: isAr ? 'تمت مغادرة فريق الإعلانات' : 'Left advertising team',
      });
      setActiveWorkspace(hasCreatorPreview ? 'creator' : hasAdPreview ? 'ad' : 'creator');
      await loadExternalCollabs();
      onCollaborationsChanged?.();
    } catch (err) {
      toast({
        title: isAr ? 'تعذرت المغادرة' : 'Failed to leave team',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLeavingCollabId('');
    }
  };

  const refreshInsights = useCallback(
    async (nextCycle = cycleMonth) => {
      if (!family?.id) return;
      setInsightsLoading(true);
      try {
        const res = await getFamilyHubInsights({
          agencyId: family.id,
          cycleMonth: nextCycle || null,
        });
        setInsights(res);
      } catch {
        /* non-blocking */
      } finally {
        setInsightsLoading(false);
      }
    },
    [family?.id, cycleMonth]
  );

  useEffect(() => {
    refreshInsights(cycleMonth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family?.id, cycleMonth]);

  const refreshGrowthHub = useCallback(async () => {
    if (!family?.id) return null;
    try {
      const res = await getMyAgencyGrowthHub();
      setHubData(res);
      return res;
    } catch {
      return null;
    }
  }, [family?.id]);

  useEffect(() => {
    if (
      (hasAdPreview || activeWorkspace === 'ad' || activeTab === 'growth' || activeTab === 'ad_studio') &&
      !hubData &&
      family?.id
    ) {
      refreshGrowthHub();
    }
  }, [hasAdPreview, activeWorkspace, activeTab, hubData, family?.id, refreshGrowthHub]);

  if (!family) return null;
  const agencyType = normalizeAgencyTrack(
    family.agencyType || profile?.family_type || profile?.agency_type
  );
  const hasCreator = hasCreatorTrack(family) || hasCreatorTrack(agencyType);
  const hasAdAgency = hasAdAgencyTrack(family) || hasAdAgencyTrack(agencyType);

  const workspaces = [
    ...(hasCreator
      ? [
          {
            id: 'creator',
            label: isAr ? 'وكالة المبدعين (العائلة)' : 'Creator Family',
            icon: Users,
            badge: Number(pendingCounts?.join_requests || 0),
            activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-sm',
            idleClass:
              'bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-50 dark:bg-slate-900 dark:text-indigo-200 dark:border-indigo-900/70',
          },
        ]
      : []),
    ...(hasAdAgency
      ? [
          {
            id: 'ad',
            label: isAr ? 'وكالة الإعلانات' : 'Advertising Agency',
            icon: Megaphone,
            badge: Number(pendingCounts?.ad_studio_pending || 0),
            activeClass: 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm',
            idleClass:
              'bg-white text-amber-900 border-amber-200 hover:bg-amber-50 dark:bg-slate-900 dark:text-amber-200 dark:border-amber-900/70',
          },
        ]
      : []),
    ...(hasRechargeAgent
      ? [
          {
            id: 'recharge',
            label: isAr ? 'وكالة الشحن' : 'Recharge Agency',
            icon: Store,
            badge: rechargePendingCount,
            activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
            idleClass:
              'bg-white text-emerald-900 border-emerald-200 hover:bg-emerald-50 dark:bg-slate-900 dark:text-emerald-200 dark:border-emerald-900/70',
          },
        ]
      : []),
    ...externalAdCollabs.map((m) => ({
      id: `collab:${m.agency_id}`,
      label: m.agency_name,
      subLabel: collabRoleText(m.team_role),
      icon: Briefcase,
      badge: 0,
      activeClass: 'bg-sky-600 text-white border-sky-600 shadow-sm',
      idleClass:
        'bg-white text-sky-900 border-sky-200 hover:bg-sky-50 dark:bg-slate-900 dark:text-sky-200 dark:border-sky-900/70',
    })),
  ];
  const showWorkspaceSwitcher = workspaces.length > 1;
  const activeCollab = activeWorkspace.startsWith('collab:')
    ? externalAdCollabs.find((m) => `collab:${m.agency_id}` === activeWorkspace) || null
    : null;
  const isViewingAdWorkspace = !activeCollab && activeWorkspace === 'ad' && hasAdAgency;
  const isViewingRechargeWorkspace = !activeCollab && activeWorkspace === 'recharge' && hasRechargeAgent;

  const stats = insights?.achievements?.stats || {};
  const availableCycles = Array.isArray(insights?.available_cycles)
    ? insights.available_cycles
    : [];
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');

  const adDelegations = Array.isArray(hubData?.delegations) ? hubData.delegations : [];
  const adPromoCards = Array.isArray(hubData?.promo_cards) ? hubData.promo_cards : [];
  const adCommissions = Array.isArray(hubData?.ad_commissions) ? hubData.ad_commissions : [];
  const activeClientsCount = adDelegations.filter((d) => d.status === 'active').length;
  const promoCardsAvailableTotal = adPromoCards
    .filter((c) => c.status === 'active')
    .reduce((sum, c) => sum + computePromoCardAvailable(c), 0);
  const paidCommissionsTotal = adCommissions
    .filter((cm) => cm.status === 'paid')
    .reduce((sum, cm) => sum + Number(cm.commission_coins || 0), 0);

  const tabs = isViewingAdWorkspace
    ? [
        { id: 'ad_studio', label: isAr ? 'استوديو الإعلانات' : 'Ad Studio', icon: Megaphone },
        { id: 'sponsorships', label: isAr ? 'الرعايات' : 'Sponsorships', icon: Award },
        { id: 'members', label: isAr ? 'فريق الوكالة' : 'Team', icon: Users },
        ...(family.isLeader
          ? [{ id: 'growth', label: isAr ? 'النمو والإحالات' : 'Growth', icon: TrendingUp }]
          : []),
        { id: 'settings', label: isAr ? 'الإعدادات' : 'Settings', icon: Settings },
      ]
    : [
        { id: 'members', label: isAr ? 'الأعضاء' : 'Members', icon: Users },
        { id: 'achievements', label: isAr ? 'الإنجازات' : 'Achievements', icon: Trophy },
        ...(family.isLeader
          ? [
              { id: 'earnings', label: isAr ? 'الأرباح' : 'Earnings', icon: Wallet },
              { id: 'withdrawals', label: isAr ? 'السحب' : 'Withdrawals', icon: Landmark },
              { id: 'growth', label: isAr ? 'النمو والإحالات' : 'Growth', icon: TrendingUp },
            ]
          : []),
        { id: 'settings', label: isAr ? 'الإعدادات' : 'Settings', icon: Settings },
      ];

  const handleOpenLedger = (member) => {
    if (!member) return;
    setLedgerMember({
      user_id: member.user_id || member.id,
      profile_id: member.profile_id,
      name: member.name,
      avatar_url: member.avatar_url,
    });
  };

  return (
    <div className="space-y-4" dir={i18n.dir()}>
      {/* Refundable Security Deposit Reassurance Pill */}
      {heldDeposits.length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/30 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
            <Landmark className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              {t('partnerOffer.depositHeldPill', 'Refundable Security Deposit Held')}:{' '}
              <strong dir="ltr">
                ${Number(heldDeposits[0].net_deposit_usd || 0).toFixed(2)} USD
              </strong>
            </span>
          </div>
          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300" dir="ltr">
            {t('partnerOffer.depositHeldRef', 'Ref')}: {heldDeposits[0].reference_code}
          </span>
        </div>
      )}

      {/* Top-Level Agency Workspace Tabs (separate isolated view per agency) */}
      {showWorkspaceSwitcher && (
        <div
          role="tablist"
          aria-label={isAr ? 'اختر الوكالة' : 'Select Agency Workspace'}
          className="rounded-2xl border border-stone-200 bg-white/90 p-2 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap gap-2">
            {workspaces.map((ws) => {
              const Icon = ws.icon;
              const isSelected = activeWorkspace === ws.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleWorkspaceChange(ws.id)}
                  className={`flex-1 min-w-[140px] flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs sm:text-sm font-bold transition ${
                    isSelected ? ws.activeClass : ws.idleClass
                  }`}
                >
                  <Icon size={16} className="shrink-0" aria-hidden="true" />
                  <span className="flex flex-col items-start min-w-0 leading-tight">
                    <span className="truncate max-w-full">{ws.label}</span>
                    {ws.subLabel && (
                      <span
                        className={`text-[10px] font-medium truncate max-w-full ${
                          isSelected ? 'text-white/85' : 'opacity-75'
                        }`}
                      >
                        {ws.subLabel}
                      </span>
                    )}
                  </span>
                  {ws.badge > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse shrink-0">
                      {ws.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {activeCollab ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-sky-200 bg-white p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm dark:border-sky-800/60 dark:bg-slate-900">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                <Briefcase className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  {activeCollab.agency_name}
                </div>
                <div className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                  {collabRoleText(activeCollab.team_role)} •{' '}
                  {isAr ? 'لوحة تعاون مستقلة' : 'Isolated Collaboration Workspace'}
                </div>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={leavingCollabId === activeCollab.agency_id}
              onClick={() => handleLeaveExternalCollab(activeCollab)}
              className="text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-800/70 dark:hover:bg-rose-950/40 gap-1.5 text-xs"
            >
              {leavingCollabId === activeCollab.agency_id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
              {isAr ? 'مغادرة الفريق' : 'Leave Team'}
            </Button>
          </div>
          <AdAgencyStudioPanel
            key={activeCollab.agency_id}
            agencyIdOverride={activeCollab.agency_id}
          />
        </div>
      ) : isViewingRechargeWorkspace ? (
        <Suspense
          fallback={
            <div className="py-12 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            </div>
          }
        >
          <RechargeAgentPanel embedded />
        </Suspense>
      ) : (
        <>
          {/* Compact 3-Stat Overview Strip (isolated per active agency) */}
          {isViewingAdWorkspace ? (
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] text-stone-500 flex items-center gap-1 truncate">
                  <Users className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span className="truncate">{isAr ? 'العملاء المفوّضون' : 'Active Clients'}</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-sky-700 dark:text-sky-300 mt-0.5" dir="ltr">
                  {fmt(activeClientsCount)}
                </div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] text-stone-500 flex items-center gap-1 truncate">
                  <CreditCard className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">{isAr ? 'كروت الترويج' : 'Promo Coins'}</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-amber-700 dark:text-amber-300 mt-0.5" dir="ltr">
                  {fmt(promoCardsAvailableTotal)}
                </div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] text-stone-500 flex items-center gap-1 truncate">
                  <Coins className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="truncate">{isAr ? 'عمولات فامو' : 'Commissions'}</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5" dir="ltr">
                  {fmt(paidCommissionsTotal)}
                </div>
              </div>
            </div>
          ) : family.isLeader && insights ? (
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] text-stone-500 flex items-center gap-1 truncate">
                  <Users className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                  <span className="truncate">{isAr ? 'الأعضاء' : 'Members'}</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-stone-900 dark:text-slate-100 mt-0.5" dir="ltr">
                  {fmt(stats.members_count)}
                </div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] text-stone-500 flex items-center gap-1 truncate">
                  <Gem className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                  <span className="truncate">{isAr ? 'جواهر العائلة' : 'Family Gems'}</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-cyan-700 dark:text-cyan-300 mt-0.5" dir="ltr">
                  {fmt(stats.total_family_gems)}
                </div>
              </div>
              <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900">
                <div className="text-[11px] text-stone-500 flex items-center gap-1 truncate">
                  <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">{isAr ? 'أرباح الدورة' : 'Cycle Gems'}</span>
                </div>
                <div className="text-base sm:text-lg font-extrabold text-amber-700 dark:text-amber-300 mt-0.5" dir="ltr">
                  {fmt(stats.cycle_total_gems)}
                </div>
              </div>
            </div>
          ) : null}

          {/* Clean Horizontal Scrollable Tabs (scoped to active agency) */}
          <Tabs value={activeTab} onValueChange={handleInnerTabChange} className="space-y-4">
            <div className="overflow-x-auto pb-1 -mx-1 px-1">
              <TabsList className="inline-flex h-auto w-max min-w-full sm:w-auto gap-1 rounded-xl bg-white border border-stone-200 p-1 shadow-sm dark:bg-slate-900 dark:border-slate-800">
                {tabs.map(({ id, label, icon: Icon }) => {
                  const badgeNum =
                    id === 'ad_studio'
                      ? Number(pendingCounts?.ad_studio_pending || 0)
                      : id === 'members' && !isViewingAdWorkspace
                      ? Number(pendingCounts?.join_requests || 0)
                      : 0;
                  return (
                    <TabsTrigger
                      key={id}
                      value={id}
                      id={`family-section-${id}`}
                      className="gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold data-[state=active]:bg-indigo-600 data-[state=active]:text-white whitespace-nowrap"
                    >
                      <Icon size={14} aria-hidden="true" />
                      <span>{label}</span>
                      {badgeNum > 0 && (
                        <span className="ms-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold animate-pulse">
                          {badgeNum}
                        </span>
                      )}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </div>

            <TabsContent value="members" className="mt-0 space-y-4">
              {isViewingAdWorkspace ? (
                <AdAgencyTeamPanel agencyId={family.id} isOwner={Boolean(family.isLeader)} />
              ) : (
                <AgencyMembersSection
                  profile={profile}
                  agencyId={family.id}
                  insights={insights}
                  cycleMonth={cycleMonth}
                  onCycleChange={setCycleMonth}
                  onOpenLedger={family.isLeader ? handleOpenLedger : null}
                />
              )}
            </TabsContent>

            {!isViewingAdWorkspace && (
              <TabsContent value="achievements" className="mt-0">
                <FamilyAchievementsTab
                  insights={insights}
                  loading={insightsLoading}
                  cycleMonth={cycleMonth}
                  onCycleChange={setCycleMonth}
                  isOwner={Boolean(family.isLeader)}
                  onOpenLedger={family.isLeader ? handleOpenLedger : null}
                />
              </TabsContent>
            )}

            {!isViewingAdWorkspace && family.isLeader && (
              <TabsContent value="earnings" className="mt-0">
                <AgentDashboard
                  profile={profile}
                  embedded
                  section="earnings"
                  onOpenLedger={handleOpenLedger}
                />
              </TabsContent>
            )}

            {!isViewingAdWorkspace && family.isLeader && (
              <TabsContent value="withdrawals" className="mt-0">
                <AgentDashboard profile={profile} embedded section="withdrawals" />
              </TabsContent>
            )}

            {family.isLeader && (
              <TabsContent value="growth" className="mt-0">
                <AgencyReferralPanel hubData={hubData} onRefresh={refreshGrowthHub} />
              </TabsContent>
            )}

            {isViewingAdWorkspace && (
              <TabsContent value="ad_studio" className="mt-0">
                <AdAgencyStudioPanel
                  hubData={hubData}
                  onRefresh={refreshGrowthHub}
                  initialSubTab={adStudioSubTab}
                />
              </TabsContent>
            )}

            {isViewingAdWorkspace && (
              <TabsContent value="sponsorships" className="mt-0">
                <CreatorSponsorshipsPanel onCoinsChanged={refreshGrowthHub} />
              </TabsContent>
            )}

            <TabsContent value="settings" className="mt-0">
              <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <h3 className="text-sm font-bold text-stone-900 dark:text-slate-100">
                    {isAr ? 'إعدادات الوكالة والشات' : 'Agency & Chat Settings'}
                  </h3>
                  <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                    {isAr
                      ? 'التحكم في صلاحيات الكتابة داخل شات الوكالة ومعلومات العضوية.'
                      : 'Control who can post in Agency Chat and review membership details.'}
                  </p>
                </div>
                {context.error ? (
                  <div role="alert" className="text-xs text-rose-700 dark:text-rose-400">
                    {context.error}{' '}
                    <button type="button" onClick={context.refresh} className="underline">
                      {t('s4.familyCore.management.retry')}
                    </button>
                  </div>
                ) : context.loading ? (
                  <p role="status" className="text-xs text-stone-500">
                    {t('s4.familyCore.management.loadingSettings')}
                  </p>
                ) : (
                  <FamilyChatMode context={context.data} refresh={context.refresh} />
                )}
              </div>
            </TabsContent>
          </Tabs>

          {/* Full Member Gems Wallet Ledger Dialog (Leader) */}
          <MemberGemsLedgerDialog
            open={Boolean(ledgerMember)}
            onOpenChange={(open) => {
              if (!open) setLedgerMember(null);
            }}
            agencyId={family.id}
            memberUserId={ledgerMember?.user_id}
            memberPreview={ledgerMember}
            availableCycles={availableCycles}
            initialCycleMonth={cycleMonth || null}
          />
        </>
      )}
    </div>
  );
}
