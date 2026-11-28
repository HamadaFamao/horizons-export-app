import { attachPublicIdentity } from '@/lib/publicIdentity';
import './agency-responsive.css';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { loadCurrentFamily } from '@/lib/currentFamily';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import {
  Check,
  Coins,
  Copy,
  Gem,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import CycleCountdown from '@/components/CycleCountdown';
import WithdrawalRequestModal from '@/components/modals/WithdrawalRequestModal';
import { FamilyPayoutTiers, FamilyEarningsReport } from '@/components/family/FamilyFinance';
import { familyReportRows } from '@/lib/familyFinance';
import useWithdrawalPricing from '@/hooks/useWithdrawalPricing';
import { quoteUsd } from '@/lib/withdrawalPricing';

const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const formatUsd = (v) => (v == null ? '—' : toNumber(v).toFixed(2));

export default function AgentDashboard({ profile: profileProp = null, embedded = true, section = 'earnings' }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const formatGems = (v) => toNumber(v).toLocaleString(locale);

  const { toast } = useToast();
  const pricing = useWithdrawalPricing();
  const { family, familyLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState(profileProp);
  const [error, setError] = useState('');

  const [, setAgencyId] = useState(null);
  const [agencyName, setAgencyName] = useState('');

  const [members, setMembers] = useState([]);
  const [lastCycle, setLastCycle] = useState(null);
  const [lockedGems, setLockedGems] = useState(0);
  const [, setLockedUsd] = useState(0);
  const [agentEarnedGems, setAgentEarnedGems] = useState(0);
  const [, setAgentEarnedUsd] = useState(0);
  const [, setMembersGems] = useState(0);
  const [membersTotalGems, setMembersTotalGems] = useState(0);
  const [, setWithdrawableTier] = useState(null);
  const [nonOwnerMembersCount, setNonOwnerMembersCount] = useState(0);
  const [, setActiveCycleId] = useState(null);
  const [pendingRequest, setPendingRequest] = useState(null);
  const [, setSnapshotRows] = useState([]);
  const [referralCode, setReferralCode] = useState('');
  const [referralEarnings, setReferralEarnings] = useState([]);
  const [totalReferralCoins, setTotalReferralCoins] = useState(0);
  const [payoutTiers, setPayoutTiers] = useState([]);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [cycleDeadline, setCycleDeadline] = useState(null);

  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const isAgent = family?.isLeader === true;

  const fetchProfile = async () => {
    if (profileProp) {
      setProfile(profileProp);
      return profileProp;
    }

    const { data: auth } = await supabase.auth.getUser();
    const user = auth?.user;
    if (!user?.id) {
      throw new Error(t('s4.agency.dashboard.errors.notAuthenticated'));
    }

    const { data, error: pErr } = await supabase
      .from('v_user_profile_with_wallet')
      .select('id, profile_id, name, is_agent')
      .eq('id', user.id)
      .single();

    if (pErr) throw pErr;
    setProfile(data);
    return data;
  };

  const fetchDashboard = async ({ initial = false } = {}) => {
    if (initial) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setError('');

    try {
      const { data: auth } = await supabase.auth.getUser();
      const user = auth?.user;
      if (!user?.id) throw new Error(t('s4.agency.dashboard.errors.notAuthenticated'));

      const currentFamily = await loadCurrentFamily(supabase, user.id);
      if (!currentFamily?.isLeader) throw new Error(t('s4.agency.dashboard.errors.leaderRequired'));
      const activeAgencyId = currentFamily.id;
      const activeAgencyName = currentFamily.name;

      setAgencyId(activeAgencyId);
      setAgencyName(activeAgencyName || t('s4.agency.dashboard.unknownFamily'));

      if (!activeAgencyId) {
        setMembers([]);
        setNonOwnerMembersCount(0);
        setMembersTotalGems(0);
      } else {
        const { data: breakdownData, error: bErr } = await supabase
          .rpc('get_agency_members_breakdown', {
            p_agency_id: activeAgencyId,
          });

        if (bErr) throw bErr;

        const rows = Array.isArray(breakdownData) ? breakdownData : [];

        const membersForDisplay = rows.map((r) => ({
          user_id: r.user_id,
          joined_at: r.joined_at,
          withdrawal_method: r.withdrawal_method,
          withdrawal_note: r.withdrawal_note,
          current_gems: r.total_gems,
          gems_before_join: r.gems_before_join,
          carried_over_gems: r.carried_over_gems,
          gems_after_join: r.gems_after_join,
          agent_share_gems: r.agent_share_gems,
          withdrawable_gems: r.withdrawable_gems,
          payout_usd: r.payout_usd,
          profile: {
            id: r.user_id,
            name: r.name,
            avatar_url: r.avatar_url,
            profile_id: r.profile_id,
          },
        }));

        setMembers(membersForDisplay);

        const ownerId = user.id;
        let memberCount = 0;
        let totalMembersGems = 0;
        for (const r of rows) {
          if (r.user_id === ownerId) continue;
          memberCount += 1;
          totalMembersGems += Number(r.total_gems || 0);
        }
        setNonOwnerMembersCount(memberCount);
        setMembersTotalGems(totalMembersGems);
      }

      const { data: activeCycle, error: cycleErr } = await supabase
        .from('agency_withdrawal_cycles')
        .select('id, locked_gems, locked_usd, agent_earned_gems, agent_earned_usd, members_gems, status, cycle_month, deadline')
        .eq('agency_user_id', user.id)
        .eq('status', 'open')
        .order('cycle_month', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (cycleErr) throw cycleErr;
      setLastCycle(activeCycle || null);
      setLockedGems(activeCycle?.locked_gems || 0);
      setLockedUsd(activeCycle?.locked_usd || 0);
      setAgentEarnedGems(activeCycle?.agent_earned_gems || 0);
      setAgentEarnedUsd(activeCycle?.agent_earned_usd || 0);
      setMembersGems(activeCycle?.members_gems || 0);
      setActiveCycleId(activeCycle?.id || null);
      setCycleDeadline(activeCycle?.deadline || null);

      await supabase
        .rpc('get_withdrawable_gems', {
          p_total_gems: activeCycle?.agent_earned_gems || 0,
        });
      setWithdrawableTier(null);

      const { data: pendingReq, error: pendingErr } = await supabase
        .from('gem_withdrawal_requests')
        .select('id, gems_requested, status, created_at')
        .eq('user_id', user.id)
        .in('status', ['pending', 'approved', 'processing'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pendingErr) throw pendingErr;
      setPendingRequest(pendingReq || null);

      const { data: snapshotData, error: snapErr } = await supabase
        .from('agency_earnings_snapshots')
        .select('snapshot_json, cycle_month')
        .eq('agency_user_id', user.id)
        .order('cycle_month', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (snapErr) throw snapErr;

      const byUserRaw = snapshotData?.snapshot_json?.by_user;
      const rawRows = Array.isArray(byUserRaw)
        ? byUserRaw
        : byUserRaw && typeof byUserRaw === 'object'
          ? Object.values(byUserRaw)
          : [];

      let parsed = rawRows.map((row) => ({
        user_id: row.user_id || null,
        name: row.name || row.member_name || null,
        gems: toNumber(row.gems ?? row.locked_gems ?? row.total_gems),
        usd: toNumber(row.usd ?? row.locked_usd ?? row.total_usd),
      }));

      const missingNameIds = [...new Set(parsed.filter((r) => !r.name && r.user_id).map((r) => r.user_id))];
      if (missingNameIds.length > 0) {
        const { data: names } = await supabase
          .from('v_user_profile_public')
          .select('id, name')
          .in('id', missingNameIds);
        const namesMap = {};
        (names || []).forEach((p) => {
          namesMap[p.id] = p.name;
        });
        parsed = parsed.map((r) => ({
          ...r,
          name: r.name || namesMap[r.user_id] || t('s4.agency.dashboard.unknownUser'),
        }));
      }

      setSnapshotRows(parsed);

      const { data: profileData } = await supabase
        .from('v_user_profile_with_wallet')
        .select('referral_code')
        .eq('id', user.id)
        .maybeSingle();
      setReferralCode(profileData?.referral_code || '');

      const { data: refEarnings } = await supabase
        .from('agency_referral_earnings')
        .select(`
          id,
          commission_coins,
          commission_rate,
          created_at,
          referred_user_id
        `)
        .eq('agent_user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10);

      setReferralEarnings(await attachPublicIdentity(supabase, refEarnings || [], 'referred_user_id'));
      setTotalReferralCoins(
        (refEarnings || []).reduce((sum, r) => sum + (r.commission_coins || 0), 0)
      );

      const { data: tiers } = await supabase
        .from('agency_payout_tiers')
        .select('*')
        .eq('is_active', true)
        .order('min_gems', { ascending: true });
      setPayoutTiers(tiers || []);
    } catch (e) {
      setError(e?.message || t('s4.agency.dashboard.errors.loadFailed'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      try {
        await fetchProfile();
        if (!mounted) return;
        await fetchDashboard({ initial: true });
      } catch (e) {
        if (mounted) {
          setLoading(false);
          setError(e?.message || t('s4.agency.dashboard.errors.initFailed'));
        }
      }
    };
    run();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileProp, family?.id, family?.isLeader]);

  const ownerUserId = profile?.id || null;

  const reportRows = useMemo(() => familyReportRows(members, ownerUserId), [members, ownerUserId]);

  const reportText = useMemo(() => {
    return (reportRows || [])
      .map((r) =>
        t('s4.agency.dashboard.reportLine', {
          name: r.name,
          id: r.profile_id,
          before: r.before.toLocaleString(locale),
          carried: r.carried.toLocaleString(locale),
          after: r.after.toLocaleString(locale),
          total: r.total.toLocaleString(locale),
          agentShare: r.agentShare.toLocaleString(locale),
          withdrawable: r.withdrawable.toLocaleString(locale),
          usd: formatUsd(r.memberUsd),
        })
      )
      .join('\n');
  }, [reportRows, t, locale]);

  const handleCopyReport = async () => {
    try {
      if (!reportText) {
        toast({
          title: t('s4.agency.dashboard.toasts.noDataTitle'),
          description: t('s4.agency.dashboard.toasts.noRowsCopy'),
        });
        return;
      }
      await navigator.clipboard.writeText(reportText);
      toast({
        title: t('s4.agency.dashboard.toasts.copiedTitle'),
        description: t('s4.agency.dashboard.toasts.copiedDesc'),
      });
    } catch (e) {
      toast({
        title: t('s4.agency.dashboard.toasts.errorTitle'),
        description: e?.message || t('s4.agency.dashboard.toasts.copyFailed'),
        variant: 'destructive',
      });
    }
  };

  const handleShareReport = async () => {
    try {
      if (!reportText) {
        toast({
          title: t('s4.agency.dashboard.toasts.noDataTitle'),
          description: t('s4.agency.dashboard.toasts.noRowsShare'),
        });
        return;
      }

      if (navigator.share) {
        await navigator.share({
          title: t('s4.agency.dashboard.shareReportTitle', {
            family: agencyName || t('s4.agency.dashboard.familyFallback'),
          }),
          text: reportText,
        });
      } else {
        toast({
          title: t('s4.agency.dashboard.toasts.notSupportedTitle'),
          description: t('s4.agency.dashboard.toasts.shareNotSupported'),
        });
      }
    } catch (e) {
      if (e?.name !== 'AbortError') {
        toast({
          title: t('s4.agency.dashboard.toasts.errorTitle'),
          description: e?.message || t('s4.agency.dashboard.toasts.shareFailed'),
          variant: 'destructive',
        });
      }
    }
  };

  const handleCopyReferralLink = async () => {
    const link = `${window.location.origin}?ref=${referralCode}`;
    await navigator.clipboard.writeText(link);
    setCopiedReferral(true);
    setTimeout(() => setCopiedReferral(false), 2000);
    toast({ title: t('s4.agency.dashboard.toasts.referralLinkCopied') });
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className={embedded ? '' : 'bg-white rounded-2xl shadow-lg p-6'}>
        <div className="flex items-center gap-2 text-gray-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('s4.agency.dashboard.loadingFamily')}
        </div>
      </div>
    );
  }

  if (familyLoading) return <p dir={i18n.dir()} role="status">{t('s4.agency.dashboard.loadingFamily')}</p>;
  if (!isAgent) {
    return embedded ? null : (
      <p dir={i18n.dir()} className="p-8">
        {t('s4.agency.dashboard.errors.leaderRequired')}
      </p>
    );
  }

  return (
    <div
      dir={i18n.dir()}
      className={embedded ? 'agency-layout space-y-5' : 'agency-layout bg-white rounded-2xl shadow-lg p-6 space-y-5'}
    >
      <div className="rounded-2xl border bg-gradient-to-r from-indigo-50 via-sky-50 to-emerald-50 p-4 md:p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-2xl font-bold text-slate-900">
                {agencyName || t('s4.agency.dashboard.unknownFamily')}
              </h2>
              <Badge className="bg-indigo-600 text-white hover:bg-indigo-600">
                {t('s4.agency.dashboard.leaderBadge')}
              </Badge>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              {t('s4.agency.dashboard.subtitle')}
            </p>
          </div>

          <Button variant="outline" onClick={() => fetchDashboard()} disabled={refreshing}>
            {refreshing ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : <RefreshCw className="w-4 h-4 me-2" />}
            {t('s4.agency.dashboard.refresh')}
          </Button>
        </div>
      </div>

      {error ? <div className="text-sm text-red-600 whitespace-pre-line">{error}</div> : null}

      {section === 'earnings' && (
        <>
          <div className="rounded-2xl border bg-white p-4 md:p-5">
            <div className="flex items-center gap-2 mb-3">
              <Wallet className="w-4 h-4 text-indigo-600" />
              <h3 className="font-semibold text-slate-900">
                {t('s4.agency.dashboard.earningsSummary')}
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div className="rounded-xl border-2 border-indigo-200 dark:border-indigo-800/60 bg-indigo-50 dark:bg-indigo-950/35 p-4">
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  <Lock className="w-4 h-4 text-indigo-700 dark:text-indigo-300 shrink-0" />
                  <p className="text-sm font-bold text-indigo-800 dark:text-indigo-200">
                    {t('phase21.withdrawals.leader_direct_commission_title', {
                      defaultValue: 'Leader Direct Commission (Paid Directly to Leader)',
                    })}
                  </p>
                  <span className="text-xs bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 px-2 py-0.5 rounded-full">
                    {t('phase21.withdrawals.leader_rate_badge', {
                      defaultValue: '$0.0005 / Gem · $100 Min',
                    })}
                  </span>
                </div>
                {cycleDeadline && (
                  <CycleCountdown deadline={cycleDeadline} className="mt-1" />
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-white dark:bg-slate-900 rounded-lg p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('s4.agency.dashboard.gemsEarned')}
                    </p>
                    <p className="text-xl font-bold text-indigo-700 dark:text-indigo-300 mt-1 flex items-center gap-1.5">
                      <Gem className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span dir="ltr">{agentEarnedGems.toLocaleString(locale)}</span>
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-lg p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('s4.agency.dashboard.usdValue')}
                    </p>
                    <p className="text-xl font-bold text-indigo-700 dark:text-indigo-300 mt-1" dir="ltr">
                      ${quoteUsd(pricing.quote?.usd_cents)}
                    </p>
                  </div>
                </div>
                {pricing.quote && (
                  <div className="mt-3 p-3 bg-white dark:bg-slate-900 rounded-lg border border-indigo-100 dark:border-indigo-800/60">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {t('s4.agency.dashboard.withdrawableNow')}
                        </p>
                        <p className="text-lg font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5 flex-wrap">
                          <Gem className="w-4 h-4 text-cyan-500 shrink-0" />
                          <span dir="ltr">{pricing.quote.withdrawable_gems?.toLocaleString(locale)}</span>
                          <span className="text-sm text-emerald-600 dark:text-emerald-400" dir="ltr">
                            = ${pricing.quote.payout_usd?.toFixed(2)}
                          </span>
                        </p>
                      </div>
                      {pricing.quote.next_tier_gems && (
                        <div className="text-end">
                          <p className="text-xs text-slate-400">
                            {t('s4.agency.dashboard.nextTier')}
                          </p>
                          <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                            {t('s4.agency.dashboard.needMoreGems', {
                              gems: pricing.quote.gems_needed?.toLocaleString(locale),
                            })}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400" dir="ltr">
                            ${pricing.quote.next_tier_usd?.toFixed(2) || '—'}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border-2 border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
                  <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                    {t('phase21.withdrawals.independent_members_card_title', {
                      defaultValue: 'Independent Member Withdrawals',
                    })}
                  </p>
                  <span className="text-xs bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-200 px-2 py-0.5 rounded-full">
                    {t('phase21.withdrawals.no_custody_badge', {
                      defaultValue: 'Direct or Recharge Agent',
                    })}
                  </span>
                </div>
                <p className="text-xs text-emerald-800 dark:text-emerald-200/85 leading-relaxed">
                  {t('phase21.withdrawals.independent_members_card_desc', {
                    defaultValue:
                      'Your Family Leader commission is paid directly to you. All Family members withdraw their own Gems independently via Direct Payout ($100+) or Verified Recharge Agents.',
                  })}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-white dark:bg-slate-900 rounded-lg p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('phase21.withdrawals.active_members_label', {
                        defaultValue: 'Family Members',
                      })}
                    </p>
                    <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-1 flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span dir="ltr">{nonOwnerMembersCount.toLocaleString(locale)}</span>
                    </p>
                  </div>
                  <div className="bg-white dark:bg-slate-900 rounded-lg p-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('phase21.withdrawals.member_gems_volume_label', {
                        defaultValue: 'Member Gems Tracked',
                      })}
                    </p>
                    <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-1 flex items-center gap-1.5">
                      <Gem className="w-4 h-4 text-cyan-500 shrink-0" />
                      <span dir="ltr">{membersTotalGems.toLocaleString(locale)}</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <details className="rounded-2xl border bg-white dark:bg-slate-900 dark:border-slate-800 p-4 md:p-5">
            <summary className="cursor-pointer font-semibold">
              {t('s4.agency.dashboard.referralSummary')}
            </summary>
            <div className="flex items-center gap-2 mb-4 mt-4">
              <Link2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                {t('s4.agency.dashboard.myReferralLink')}
              </h3>
            </div>

            <div className="flex items-center gap-2 mb-4">
              <div className="flex-1 bg-slate-50 dark:bg-slate-800 border dark:border-slate-700 rounded-xl px-3 py-2 text-sm text-slate-700 dark:text-slate-200 font-mono truncate">
                {window.location.origin}?ref={referralCode || '...'}
              </div>
              <Button variant="outline" size="sm" onClick={handleCopyReferralLink} className="shrink-0">
                {copiedReferral ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigator.share?.({
                  title: t('s4.agency.dashboard.joinMeOnFamo'),
                  url: `${window.location.origin}?ref=${referralCode}`,
                })}
                className="shrink-0"
              >
                <Share2 className="w-4 h-4" />
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800/60 p-3 text-center">
                <p className="text-xs text-indigo-600 dark:text-indigo-300 font-medium">
                  {t('s4.agency.dashboard.totalEarned')}
                </p>
                <p className="text-xl font-bold text-indigo-900 dark:text-indigo-100 mt-1 flex items-center justify-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-500 shrink-0" />
                  <span dir="ltr">{totalReferralCoins.toLocaleString(locale)}</span>
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/60 p-3 text-center">
                <p className="text-xs text-emerald-600 dark:text-emerald-300 font-medium">
                  {t('s4.agency.dashboard.referralsCountLabel')}
                </p>
                <p className="text-xl font-bold text-emerald-900 dark:text-emerald-100 mt-1 flex items-center justify-center gap-1.5">
                  <Users className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span dir="ltr">{referralEarnings.length.toLocaleString(locale)}</span>
                </p>
              </div>
            </div>

            {referralEarnings.length > 0 && (
              <div className="border dark:border-slate-800 rounded-xl overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('s4.agency.dashboard.table.user')}</TableHead>
                      <TableHead>{t('s4.agency.dashboard.table.coinsEarned')}</TableHead>
                      <TableHead>{t('s4.agency.dashboard.table.date')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {referralEarnings.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <div>
                            <p className="font-medium text-sm">
                              {r.profiles?.name || t('s4.agency.dashboard.table.userFallback')}
                            </p>
                            <p className="text-xs text-slate-500">
                              #{r.profiles?.profile_id}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-1">
                            +<span dir="ltr">{r.commission_coins?.toLocaleString(locale)}</span>
                            <Coins className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">
                          {new Date(r.created_at).toLocaleDateString(locale)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </details>

          <p role="status">
            {pricing.status === 'review_required'
              ? t('s4.agency.dashboard.pricingReviewRequired')
              : pricing.status !== 'ready'
                ? t('s4.agency.dashboard.pricingUnavailable')
                : t('s4.agency.dashboard.carryoverGems', {
                    gems: Number(pricing.quote.carried_gems || 0).toLocaleString(locale),
                  })}
          </p>
          <FamilyPayoutTiers tiers={payoutTiers} balance={pricing.quote?.available_gems || 0} />
          <div className="rounded-2xl border bg-white p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">{t('s4.agency.dashboard.memberEarningsTitle')}</h3>
              <p className="text-sm text-slate-500">
                {t('s4.agency.dashboard.memberEarningsSubtitle', {
                  count: reportRows.length.toLocaleString(locale),
                })}
              </p>
            </div>
            <Button variant="outline" onClick={() => setReportOpen(true)}>
              {t('s4.agency.dashboard.viewFullReport')}
            </Button>
          </div>
        </>
      )}

      {section === 'withdrawals' && (
        <div className="space-y-4">
          <div className="family-finance-card">
            <h3 className="font-semibold">{t('s4.agency.dashboard.currentWithdrawalCycle')}</h3>
            <p className="mt-2">
              {lastCycle?.cycle_month
                ? new Date(lastCycle.cycle_month).toLocaleDateString(locale)
                : t('s4.agency.dashboard.noOpenCycle')}
            </p>
            <p className="mt-2 text-xl font-bold">
              {t('s4.agency.dashboard.lockedGemsAndUsd', {
                gems: formatGems(lockedGems),
                usd: quoteUsd(pricing.quote?.usd_cents),
              })}
            </p>
            {cycleDeadline && <CycleCountdown deadline={cycleDeadline} />}
          </div>
          <div className="rounded-xl border bg-indigo-600 text-white p-4">
            <p className="text-xs uppercase tracking-wide text-indigo-100">
              {t('s4.agency.dashboard.withdrawalLabel')}
            </p>
            <button
              type="button"
              onClick={() => setShowWithdrawModal(true)}
              disabled={!!pendingRequest || pricing.status !== 'ready' || !pricing.quote?.withdrawable_gems}
              className="mt-3 w-full py-3 rounded-xl bg-white text-indigo-600 font-bold disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {pendingRequest
                ? t('s4.agency.dashboard.requestPendingBtn')
                : t('s4.agency.dashboard.withdrawMyEarningsBtn')}
            </button>
          </div>
          <p className="text-sm text-slate-500">
            {pendingRequest
              ? t('s4.agency.dashboard.requestStatusText', {
                  status: t(`s4.agency.dashboard.statuses.${pendingRequest.status}`, {
                    defaultValue: pendingRequest.status,
                  }),
                })
              : t('s4.agency.dashboard.noPendingWithdrawal')}
          </p>
        </div>
      )}

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent dir={i18n.dir()} className="agency-dialog agency-layout max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('s4.agency.dashboard.fullReportTitle')}</DialogTitle>
          </DialogHeader>

          <FamilyEarningsReport rows={reportRows} cycle={lastCycle} familyName={family?.name} />

          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={handleCopyReport} className="flex items-center gap-2">
              <Copy className="w-4 h-4" />
              {t('s4.agency.dashboard.copy')}
            </Button>
            <Button variant="outline" onClick={handleShareReport} className="flex items-center gap-2">
              <Share2 className="w-4 h-4" />
              {t('s4.agency.dashboard.share')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <WithdrawalRequestModal
        isOpen={showWithdrawModal}
        onClose={() => setShowWithdrawModal(false)}
        availableGems={lockedGems}
        onSuccess={() => {
          toast({
            title: t('s4.agency.dashboard.toasts.withdrawalSubmittedTitle'),
            description: t('s4.agency.dashboard.toasts.withdrawalSubmittedDesc'),
          });
          fetchDashboard();
        }}
        isCycleWithdrawal={true}
      />
    </div>
  );
}
