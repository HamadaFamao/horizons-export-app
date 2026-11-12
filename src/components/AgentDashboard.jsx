import { attachPublicIdentity } from '@/lib/publicIdentity';
import './agency-responsive.css';
import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { loadCurrentFamily } from '@/lib/currentFamily';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, RefreshCw, Users, Wallet, Copy, Share2 } from 'lucide-react';
import CycleCountdown from '@/components/CycleCountdown';
import WithdrawalRequestModal from '@/components/modals/WithdrawalRequestModal';
import { FamilyPayoutTiers, FamilyEarningsReport } from '@/components/family/FamilyFinance';
import { familyReportRows } from '@/lib/familyFinance';
import useWithdrawalPricing from '@/hooks/useWithdrawalPricing';
import { quoteUsd } from '@/lib/withdrawalPricing';

const DEFAULT_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64">
      <rect width="64" height="64" rx="14" fill="#e5e7eb"/>
      <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-size="24">👤</text>
    </svg>
  `);

const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const formatGems = (v) => toNumber(v).toLocaleString();
const formatUsd = (v) => v == null ? '—' : toNumber(v).toFixed(2);

export default function AgentDashboard({ profile: profileProp = null, embedded = true, section = 'earnings' }) {
  const { toast } = useToast();
  const pricing = useWithdrawalPricing();
  const { family, familyLoading } = useAuth();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState(profileProp);
  const [error, setError] = useState('');

  const [agencyId, setAgencyId] = useState(null);
  const [agencyName, setAgencyName] = useState('');

  const [members, setMembers] = useState([]);
  const [lastCycle, setLastCycle] = useState(null);
  const [lockedGems, setLockedGems] = useState(0);
  const [lockedUsd, setLockedUsd] = useState(0);
  const [agentEarnedGems, setAgentEarnedGems] = useState(0);
  const [agentEarnedUsd, setAgentEarnedUsd] = useState(0);
  const [membersGems, setMembersGems] = useState(0);
  const [membersTotalGems, setMembersTotalGems] = useState(0);
  const [withdrawableTier, setWithdrawableTier] = useState(null);
  const [membersWithdrawable, setMembersWithdrawable] = useState(0);
  const [, setActiveCycleId] = useState(null);
  const [pendingRequest, setPendingRequest] = useState(null);
  const [snapshotRows, setSnapshotRows] = useState([]);
  const [referralCode, setReferralCode] = useState('');
  const [referralEarnings, setReferralEarnings] = useState([]);
  const [totalReferralCoins, setTotalReferralCoins] = useState(0);
  const [payoutTiers, setPayoutTiers] = useState([]);
  const [copiedReferral, setCopiedReferral] = useState(false);
  const [openingCycle, setOpeningCycle] = useState(false);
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
      throw new Error('Not authenticated');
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
      if (!user?.id) throw new Error('Not authenticated');

      const currentFamily = await loadCurrentFamily(supabase, user.id);
      if (!currentFamily?.isLeader) throw new Error('Family Leader access required.');
      const activeAgencyId = currentFamily.id;
      const activeAgencyName = currentFamily.name;

      setAgencyId(activeAgencyId);
      setAgencyName(activeAgencyName || 'Unknown Family');

      if (!activeAgencyId) {
        setMembers([]);
        setMembersWithdrawable(0);
      } else {
        // ✅ نستخدم breakdown function الموحّدة (فيها gems_at_join + agent_share)
        const { data: breakdownData, error: bErr } = await supabase
          .rpc('get_agency_members_breakdown', {
            p_agency_id: activeAgencyId,
          });

        if (bErr) throw bErr;

        const rows = Array.isArray(breakdownData) ? breakdownData : [];

        // نجهّز شكل الأعضاء للعرض في جدول My Members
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

        // ✅ مجاميع أعضاء "Via Agent" فقط، ماعدا الوكيل نفسه
        const ownerId = user.id;
        let totalWithdrawable = 0;
        let totalMembersGems = 0;
        for (const r of rows) {
          if (r.user_id === ownerId) continue; // الوكيل نفسه مش عضو محسوب
          if (!r.withdrawal_method || r.withdrawal_method === 'agent') {
            totalWithdrawable += Number(r.withdrawable_gems || 0);
            totalMembersGems += Number(r.total_gems || 0);
          }
        }
        setMembersWithdrawable(totalWithdrawable);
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

      // احسب tier الوكيل نفسه
      const { data: agentTier } = await supabase
        .rpc('get_withdrawable_gems', {
          p_total_gems: activeCycle?.agent_earned_gems || 0
        });
      setWithdrawableTier(null); // Display the authenticated quote instead of a pooled estimate.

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
          name: r.name || namesMap[r.user_id] || 'Unknown',
        }));
      }

      setSnapshotRows(parsed);

      // جيب الـ referral code
      const { data: profileData } = await supabase
        .from('v_user_profile_with_wallet')
        .select('referral_code')
        .eq('id', user.id)
        .maybeSingle();
      setReferralCode(profileData?.referral_code || '');

      // جيب آخر 10 referral earnings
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

      // جيب الـ payout tiers
      const { data: tiers } = await supabase
        .from('agency_payout_tiers')
        .select('*')
        .eq('is_active', true)
        .order('min_gems', { ascending: true });
      setPayoutTiers(tiers || []);
    } catch (e) {
      setError(e?.message || 'Failed to load agent dashboard');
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
          setError(e?.message || 'Failed to initialize dashboard');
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
        `${r.name} (#${r.profile_id}) | Before: ${formatGems(r.before)} | Carried: ${formatGems(r.carried)} | After: ${formatGems(r.after)} | Total: ${formatGems(r.total)} | Agent share: ${formatGems(r.agentShare)} | Withdrawable: ${formatGems(r.withdrawable)} = $${formatUsd(r.memberUsd)}`
      )
      .join('\n');
  }, [reportRows]);

  const handleCopyReport = async () => {
    try {
      if (!reportText) {
        toast({ title: 'No data', description: 'No earnings rows to copy.' });
        return;
      }
      await navigator.clipboard.writeText(reportText);
      toast({ title: '✅ Copied', description: 'Earnings report copied as text.' });
    } catch (e) {
      toast({ title: 'Error', description: e?.message || 'Copy failed.', variant: 'destructive' });
    }
  };

  const handleShareReport = async () => {
    try {
      if (!reportText) {
        toast({ title: 'No data', description: 'No earnings rows to share.' });
        return;
      }

      if (navigator.share) {
        await navigator.share({
          title: `Earnings Report - ${agencyName || 'Family'}`,
          text: reportText,
        });
      } else {
        toast({ title: 'Not supported', description: 'Share is not supported on this device.' });
      }
    } catch (e) {
      if (e?.name !== 'AbortError') {
        toast({ title: 'Error', description: e?.message || 'Share failed.', variant: 'destructive' });
      }
    }
  };



  const handleCopyReferralLink = async () => {
    const link = `${window.location.origin}?ref=${referralCode}`;
    await navigator.clipboard.writeText(link);
    setCopiedReferral(true);
    setTimeout(() => setCopiedReferral(false), 2000);
    toast({ title: '✅ Referral link copied!' });
  };

  if (loading) {
    return (
      <div className={embedded ? '' : 'bg-white rounded-2xl shadow-lg p-6'}>
        <div className="flex items-center gap-2 text-gray-600">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your Family...
        </div>
      </div>
    );
  }

  if (familyLoading) return <p role="status">Loading your Family…</p>;
  if (!isAgent) return embedded ? null : <p className="p-8">Family Leader access required.</p>;

  return (
    <div className={embedded ? 'agency-layout space-y-5' : 'agency-layout bg-white rounded-2xl shadow-lg p-6 space-y-5'}>
      <div className="rounded-2xl border bg-gradient-to-r from-indigo-50 via-sky-50 to-emerald-50 p-4 md:p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-2xl font-bold text-slate-900">{agencyName || 'Unknown Family'}</h2>
              <Badge className="bg-indigo-600 text-white hover:bg-indigo-600">Family Leader</Badge>
            </div>
            <p className="text-sm text-slate-600 mt-1">Manage earnings, withdrawals, and your members from one place.</p>
          </div>

          <Button variant="outline" onClick={() => fetchDashboard()} disabled={refreshing}>
            {refreshing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
            Refresh
          </Button>
        </div>
      </div>

      {error ? <div className="text-sm text-red-600 whitespace-pre-line">{error}</div> : null}

      {section === 'earnings' && <>
      <div className="rounded-2xl border bg-white p-4 md:p-5">
        <div className="flex items-center gap-2 mb-3">
          <Wallet className="w-4 h-4 text-indigo-600" />
          <h3 className="font-semibold text-slate-900">Earnings Summary</h3>
        </div>

        <div className="grid grid-cols-1 gap-3">

          {/* عداد الوكيل الثابت */}
          <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50 p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-lg">🔒</span>
              <p className="text-sm font-bold text-indigo-800">
                My Earnings (Fixed)
              </p>
              <span className="text-xs bg-indigo-100 text-indigo-600 px-2 py-0.5 rounded-full">
                Won't change
              </span>
            </div>
            {cycleDeadline && (
              <CycleCountdown deadline={cycleDeadline} className="mt-1" />
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white rounded-lg p-3">
                <p className="text-xs text-slate-500">Gems Earned</p>
                <p className="text-xl font-bold text-indigo-700 mt-1">
                  💎 {agentEarnedGems.toLocaleString()}
                </p>
              </div>
              <div className="bg-white rounded-lg p-3">
                <p className="text-xs text-slate-500">USD Value</p>
                <p className="text-xl font-bold text-indigo-700 mt-1">
                  ${quoteUsd(pricing.quote?.usd_cents)}
                </p>
              </div>
            </div>
            {pricing.quote && (
              <div className="mt-3 p-3 bg-white rounded-lg border border-indigo-100">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-slate-500">Withdrawable Now</p>
                    <p className="text-lg font-bold text-indigo-700">
                      💎 {pricing.quote.withdrawable_gems?.toLocaleString()}
                      <span className="text-sm ml-2 text-emerald-600">
                        = ${pricing.quote.payout_usd?.toFixed(2)}
                      </span>
                    </p>
                  </div>
                  {pricing.quote.next_tier_gems && (
                    <div className="text-right">
                      <p className="text-xs text-slate-400">Next tier</p>
                      <p className="text-xs font-bold text-amber-600">
                        Need {pricing.quote.gems_needed?.toLocaleString()} more 💎
                      </p>
                      <p className="text-xs text-slate-500">
                        → ${pricing.quote.next_tier_usd?.toFixed(2) || '—'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* عداد الأعضاء المتغير */}
          <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50 p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-lg">👥</span>
              <p className="text-sm font-bold text-emerald-800">
                Members Gems (Variable)
              </p>
              <span className="text-xs bg-emerald-100 text-emerald-600 px-2 py-0.5 rounded-full">
                Changes with members
              </span>
            </div>
            <div className="bg-white rounded-lg p-3">
              <p className="text-xs text-slate-500">
                Total gems (Family withdrawals)
              </p>
              <p className="text-xl font-bold text-emerald-700 mt-1">
                💎 {membersTotalGems.toLocaleString()}
              </p>
              <div className="mt-2 pt-2 border-t border-emerald-100">
                <p className="text-xs text-slate-500">Withdrawable by members</p>
                <p className="text-lg font-bold text-emerald-600">
                  💎 {membersWithdrawable.toLocaleString()}
                  <span className="text-sm ml-2">
                    Each member is priced at their own tier
                  </span>
                </p>
              </div>
            </div>
          </div>



        </div>


      </div>

      {/* Referral Section */}
      <details className="rounded-2xl border bg-white p-4 md:p-5">
        <summary className="cursor-pointer font-semibold">Referral earnings and link</summary>
        <div className="flex items-center gap-2 mb-4 mt-4">
          <span className="text-lg">🔗</span>
          <h3 className="font-semibold text-slate-900">My Referral Link</h3>
        </div>

        {/* Referral Link */}
        <div className="flex items-center gap-2 mb-4">
          <div className="flex-1 bg-slate-50 border rounded-xl px-3 py-2 text-sm text-slate-700 font-mono truncate">
            {window.location.origin}?ref={referralCode || '...'}
          </div>
          <Button variant="outline" size="sm" onClick={handleCopyReferralLink} className="shrink-0">
            {copiedReferral ? '✅' : <Copy className="w-4 h-4" />}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigator.share?.({
              title: 'Join me!',
              url: `${window.location.origin}?ref=${referralCode}`
            })}
            className="shrink-0"
          >
            <Share2 className="w-4 h-4" />
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-3 text-center">
            <p className="text-xs text-indigo-600 font-medium">Total Earned</p>
            <p className="text-xl font-bold text-indigo-900 mt-1">
              🪙 {totalReferralCoins.toLocaleString()}
            </p>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3 text-center">
            <p className="text-xs text-emerald-600 font-medium">Referrals</p>
            <p className="text-xl font-bold text-emerald-900 mt-1">
              👥 {referralEarnings.length}
            </p>
          </div>
        </div>

        {/* Recent Earnings */}
        {referralEarnings.length > 0 && (
          <div className="border rounded-xl overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Coins Earned</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {referralEarnings.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium text-sm">
                          {r.profiles?.name || 'User'}
                        </p>
                        <p className="text-xs text-slate-500">
                          #{r.profiles?.profile_id}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="font-semibold text-indigo-600">
                        +{r.commission_coins?.toLocaleString()} 🪙
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {new Date(r.created_at).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </details>

      <p role="status">{pricing.status === 'review_required' ? 'Legacy balance: review required.' : pricing.status !== 'ready' ? 'Pricing unavailable.' : `Carryover: ${pricing.quote.carried_gems} gems`}</p>
      <FamilyPayoutTiers tiers={payoutTiers} balance={pricing.quote?.available_gems || 0} />
      <div className="rounded-2xl border bg-white p-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Member Earnings</h3><p className="text-sm text-slate-500">{reportRows.length} members · Current balances and commission</p></div><Button variant="outline" onClick={() => setReportOpen(true)}>View Full Earnings Report</Button></div>
      </>}
      {section === 'withdrawals' && <div className="space-y-4"><div className="family-finance-card"><h3 className="font-semibold">Current withdrawal cycle</h3><p className="mt-2">{lastCycle?.cycle_month ? new Date(lastCycle.cycle_month).toLocaleDateString() : 'No open cycle'}</p><p className="mt-2 text-xl font-bold">{formatGems(lockedGems)} gems · ${quoteUsd(pricing.quote?.usd_cents)}</p>{cycleDeadline && <CycleCountdown deadline={cycleDeadline} />}</div>          {/* Withdrawal Card */}
          <div className="rounded-xl border bg-indigo-600 text-white p-4">
            <p className="text-xs uppercase tracking-wide text-indigo-100">
              Withdrawal
            </p>
            <button
              onClick={() => setShowWithdrawModal(true)}
              disabled={!!pendingRequest || pricing.status !== 'ready' || !pricing.quote?.withdrawable_gems}
              className="mt-3 w-full py-3 rounded-xl bg-white text-indigo-600 font-bold disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {pendingRequest ? '⏳ Request Pending' : 'Withdraw My Earnings'}
            </button>
          </div><p className="text-sm text-slate-500">{pendingRequest ? `Request status: ${pendingRequest.status}` : 'No pending withdrawal request.'}</p></div>}

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="agency-dialog agency-layout max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Full Earnings Report</DialogTitle>
          </DialogHeader>

          <FamilyEarningsReport rows={reportRows} cycle={lastCycle} familyName={family?.name} />

          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={handleCopyReport} className="flex items-center gap-2">
              <Copy className="w-4 h-4" />
              Copy
            </Button>
            <Button variant="outline" onClick={handleShareReport} className="flex items-center gap-2">
              <Share2 className="w-4 h-4" />
              Share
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
            title: 'Withdrawal request submitted',
            description: 'Withdrawal request submitted - pending review',
          });
          fetchDashboard();
        }}
        isCycleWithdrawal={true}
      />
    </div>
  );
}
