import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Award,
  Coins,
  CreditCard,
  Gem,
  Landmark,
  Megaphone,
  Settings,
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
  normalizeAgencyTrack,
} from '@/lib/dualTrackAgency';
import { supabase } from '@/lib/supabaseClient';
import './family-management.css';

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

export default function FamilyManagement({ profile }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { family } = useAuth();
  const { hash } = useLocation();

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

  const [activeTab, setActiveTab] = useState(() => (isPureAdPreview ? 'ad_studio' : 'members'));
  const [adStudioSubTab, setAdStudioSubTab] = useState(null);
  const [pendingCounts, setPendingCounts] = useState({ store_requests: 0, creator_applications: 0, join_requests: 0, ad_studio_pending: 0, total: 0 });
  const [hubData, setHubData] = useState(null);
  const [insights, setInsights] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [cycleMonth, setCycleMonth] = useState('');
  const [ledgerMember, setLedgerMember] = useState(null);

  const context = useFamilyChatContext(family?.id);

  // Preserve deep-link hash compatibility (#family-section-<id>)
  useEffect(() => {
    if (!hash || !hash.startsWith('#family-section-')) return;
    const raw = hash.slice('#family-section-'.length);
    if (raw === 'information') setActiveTab('settings');
    else if (raw === 'ad_studio-creators') {
      setActiveTab('ad_studio');
      setAdStudioSubTab('creators');
    } else if (raw === 'ad_studio-requests') {
      setActiveTab('ad_studio');
      setAdStudioSubTab('requests');
    } else {
      setActiveTab(raw);
    }
  }, [hash]);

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
  }, [family?.id, activeTab]);

  // Default pure Ad Agencies directly to Ad Studio when no explicit hash is set
  useEffect(() => {
    if (hash && hash.startsWith('#family-section-')) return;
    if (isPureAdPreview && (activeTab === 'members' || activeTab === 'achievements' || activeTab === 'earnings' || activeTab === 'withdrawals')) {
      setActiveTab('ad_studio');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family?.id, isPureAdPreview]);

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
    if ((hasAdPreview || activeTab === 'growth' || activeTab === 'ad_studio') && !hubData && family?.id) {
      refreshGrowthHub();
    }
  }, [hasAdPreview, activeTab, hubData, family?.id, refreshGrowthHub]);

  if (!family) return null;
  const agencyType = normalizeAgencyTrack(
    family.agencyType || profile?.family_type || profile?.agency_type
  );
  const hasCreator = hasCreatorTrack(family) || hasCreatorTrack(agencyType);
  const hasAdAgency = hasAdAgencyTrack(family) || hasAdAgencyTrack(agencyType);
  const isHybrid = agencyType === AGENCY_TRACKS.HYBRID || (hasCreator && hasAdAgency);
  const isPureAdAgency = hasAdAgency && !hasCreator;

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

  const tabs = isPureAdAgency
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
        {
          id: 'members',
          label: isHybrid
            ? isAr
              ? 'المبدعون والفريق'
              : 'Creators & Team'
            : isAr
              ? 'الأعضاء'
              : 'Members',
          icon: Users,
        },
        {
          id: 'achievements',
          label: isAr ? 'الإنجازات' : 'Achievements',
          icon: Trophy,
        },
        ...(family.isLeader
          ? [
              { id: 'earnings', label: isAr ? 'الأرباح' : 'Earnings', icon: Wallet },
              { id: 'withdrawals', label: isAr ? 'السحب' : 'Withdrawals', icon: Landmark },
              { id: 'growth', label: isAr ? 'النمو والإحالات' : 'Growth', icon: TrendingUp },
            ]
          : []),
        ...(hasAdAgency
          ? [
              { id: 'ad_studio', label: isAr ? 'استوديو الإعلانات' : 'Ad Studio', icon: Megaphone },
              { id: 'sponsorships', label: isAr ? 'الرعايات' : 'Sponsorships', icon: Award },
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
      {/* Compact 3-Stat Overview Strip */}
      {isPureAdAgency ? (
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

      {/* Clean Horizontal Scrollable Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="overflow-x-auto pb-1 -mx-1 px-1">
          <TabsList className="inline-flex h-auto w-max min-w-full sm:w-auto gap-1 rounded-xl bg-white border border-stone-200 p-1 shadow-sm dark:bg-slate-900 dark:border-slate-800">
            {tabs.map(({ id, label, icon: Icon }) => {
              const badgeNum =
                id === 'ad_studio'
                  ? Number(pendingCounts?.ad_studio_pending || 0)
                  : id === 'members' && !isPureAdAgency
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
          {isPureAdAgency ? (
            <AdAgencyTeamPanel agencyId={family.id} isOwner={Boolean(family.isLeader)} />
          ) : (
            <>
              <AgencyMembersSection
                profile={profile}
                agencyId={family.id}
                insights={insights}
                cycleMonth={cycleMonth}
                onCycleChange={setCycleMonth}
                onOpenLedger={family.isLeader ? handleOpenLedger : null}
                title={
                  isHybrid
                    ? t('phase21.management.hybridMembersTitle', { defaultValue: 'Creators & Agency Team' })
                    : null
                }
              />
              {isHybrid && (
                <AdAgencyTeamPanel agencyId={family.id} isOwner={Boolean(family.isLeader)} />
              )}
            </>
          )}
        </TabsContent>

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

        {family.isLeader && (
          <TabsContent value="earnings" className="mt-0">
            <AgentDashboard
              profile={profile}
              embedded
              section="earnings"
              onOpenLedger={handleOpenLedger}
            />
          </TabsContent>
        )}

        {family.isLeader && (
          <TabsContent value="withdrawals" className="mt-0">
            <AgentDashboard profile={profile} embedded section="withdrawals" />
          </TabsContent>
        )}

        {family.isLeader && (
          <TabsContent value="growth" className="mt-0">
            <AgencyReferralPanel hubData={hubData} onRefresh={refreshGrowthHub} />
          </TabsContent>
        )}

        {hasAdAgency && (
          <TabsContent value="ad_studio" className="mt-0">
            <AdAgencyStudioPanel
              hubData={hubData}
              onRefresh={refreshGrowthHub}
              initialSubTab={adStudioSubTab}
            />
          </TabsContent>
        )}

        {hasAdAgency && (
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
    </div>
  );
}
