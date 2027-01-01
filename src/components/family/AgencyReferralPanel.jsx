import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CalendarDays,
  Check,
  Coins,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Megaphone,
  Percent,
  RefreshCw,
  Share2,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  AGENCY_TRACKS,
  DEFAULT_DUAL_TRACK_CONFIG,
  buildReferralShareUrl,
  ensureMyReferralCode,
  getMyAgencyGrowthHub,
  normalizeAgencyTrack,
} from '@/lib/dualTrackAgency';
import { getPresentationSummaryCard } from '@/lib/partnerPresentationsRegistry';
import {
  buildPresentationDeckUrl,
  getMyAuthorizedPresentationLinks,
} from '@/lib/partnerPresentationsClient';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';

export default function AgencyReferralPanel({ hubData = null, onRefresh = null }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const [localHub, setLocalHub] = useState(hubData);
  const [loading, setLoading] = useState(!hubData);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [ensuringCode, setEnsuringCode] = useState(false);
  const [ledgerTab, setLedgerTab] = useState('referrals');
  const [deckLinks, setDeckLinks] = useState([]);
  const [showDecks, setShowDecks] = useState(false);

  useEffect(() => {
    let active = true;
    getMyAuthorizedPresentationLinks()
      .then((res) => {
        if (!active) return;
        setDeckLinks(Array.isArray(res?.links) ? res.links : []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeHub = hubData || localHub;

  const loadHub = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      let res = await getMyAgencyGrowthHub();
      if (res?.is_leader && !res?.agency?.referral_code) {
        const ensured = await ensureMyReferralCode().catch(() => null);
        if (ensured?.referral_code) {
          res = {
            ...res,
            agency: {
              ...res.agency,
              referral_code: ensured.referral_code,
            },
          };
        }
      }
      setLocalHub(res);
    } catch (err) {
      setError(err?.message || t('s4.dualTrack.referral.loadFailed', { defaultValue: 'Could not load growth & referral hub.' }));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    if (hubData) {
      setLocalHub(hubData);
      setLoading(false);
      return;
    }
    loadHub();
  }, [hubData, loadHub]);

  const handleRefresh = async () => {
    if (onRefresh) {
      setRefreshing(true);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
      }
      return;
    }
    await loadHub({ silent: true });
  };

  const handleEnsureCode = async () => {
    setEnsuringCode(true);
    try {
      const res = await ensureMyReferralCode();
      if (res?.referral_code) {
        setLocalHub((prev) =>
          prev
            ? {
                ...prev,
                agency: { ...(prev.agency || {}), referral_code: res.referral_code },
              }
            : prev
        );
        if (onRefresh) await onRefresh();
      }
    } catch (err) {
      toast({
        title: t('s4.dualTrack.referral.codeGenerateFailed', { defaultValue: 'Could not generate referral code' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setEnsuringCode(false);
    }
  };

  const agency = activeHub?.agency || {};
  const track = normalizeAgencyTrack(agency.agency_type);
  const isAdAgency = track === AGENCY_TRACKS.AD_AGENCY;
  const ratePct = Number(
    agency.effective_referral_rate_pct ??
      (isAdAgency
        ? DEFAULT_DUAL_TRACK_CONFIG.ad_agency_new_client_referral_rate_pct
        : DEFAULT_DUAL_TRACK_CONFIG.creator_referral_rate_pct)
  );
  const windowDays = Number(
    agency.effective_window_days ??
      (isAdAgency
        ? DEFAULT_DUAL_TRACK_CONFIG.ad_agency_new_client_window_days
        : DEFAULT_DUAL_TRACK_CONFIG.creator_referral_window_days)
  );
  const referralCode = agency.referral_code || '';
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://getfamo.com';
  const shareUrl = buildReferralShareUrl(origin, referralCode);

  const referrals = useMemo(
    () => (Array.isArray(activeHub?.referrals) ? activeHub.referrals : []),
    [activeHub?.referrals]
  );
  const earnings = useMemo(
    () => (Array.isArray(activeHub?.referral_earnings) ? activeHub.referral_earnings : []),
    [activeHub?.referral_earnings]
  );

  const nowMs = Date.now();
  const activeReferralsCount = useMemo(
    () =>
      referrals.filter(
        (r) => r.is_active !== false && (!r.expires_at || new Date(r.expires_at).getTime() > nowMs)
      ).length,
    [referrals, nowMs]
  );

  const totalEarnedCoins = useMemo(
    () =>
      earnings
        .filter((e) => e.status !== 'reversed')
        .reduce((sum, e) => sum + Number(e.commission_coins || 0), 0),
    [earnings]
  );

  const handleCopy = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({
        title: t('s4.dualTrack.referral.linkCopied', { defaultValue: 'Referral link copied' }),
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: t('s4.dualTrack.referral.copyBlocked', { defaultValue: 'Could not copy automatically. Copy the link manually.' }),
        variant: 'destructive',
      });
    }
  };

  const handleShare = async () => {
    if (!shareUrl) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: agency.name || t('s4.dualTrack.referral.shareTitle', { defaultValue: 'Join me on Famo' }),
          text: t('s4.dualTrack.referral.shareMessage', {
            name: agency.name || 'Famo',
            defaultValue: 'Join Famo using my official agency invite link.',
          }),
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  const formatTrackSource = (sourceTrack) => {
    if (sourceTrack === 'delegation_link') {
      return t('s4.dualTrack.referral.sourceDelegationLink', { defaultValue: 'Delegation Link' });
    }
    if (sourceTrack === AGENCY_TRACKS.AD_AGENCY) {
      return t('s4.dualTrack.tracks.adAgencyTitle', { defaultValue: 'Advertising Agency' });
    }
    return t('s4.dualTrack.tracks.creatorManagementTitle', { defaultValue: 'Creator Management' });
  };

  const formatSourceKind = (kind) => {
    if (kind === 'paypal_coin_pack') {
      return t('s4.dualTrack.referral.kindPaypal', { defaultValue: 'PayPal Coin Pack' });
    }
    if (kind === 'recharge_agent') {
      return t('s4.dualTrack.referral.kindAgentTransfer', { defaultValue: 'Recharge Agent' });
    }
    return t('s4.dualTrack.referral.kindRecharge', { defaultValue: 'Recharge' });
  };

  if (loading) {
    return (
      <div dir={i18n.dir()} className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500 dark:text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{t('s4.dualTrack.referral.loading', { defaultValue: 'Loading referral growth hub...' })}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div dir={i18n.dir()} className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 flex items-center justify-between gap-3">
        <span>{error}</span>
        <Button type="button" size="sm" variant="outline" onClick={() => loadHub()}>
          {t('s4.dualTrack.common.retry', { defaultValue: 'Retry' })}
        </Button>
      </div>
    );
  }

  return (
    <div dir={i18n.dir()} className="space-y-4">
      {/* Header Row: Track & Rate Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              isAdAgency
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                : 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200'
            }`}
          >
            {isAdAgency ? (
              <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            {isAdAgency
              ? t('s4.dualTrack.tracks.adAgencyTitle', { defaultValue: 'Advertising Agency' })
              : t('s4.dualTrack.tracks.creatorManagementTitle', { defaultValue: 'Creator Management' })}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200">
            <Percent className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('s4.dualTrack.referral.rateWindowPill', {
              rate: ratePct,
              days: windowDays,
              defaultValue: '{{rate}}% · {{days}}d',
            })}
          </span>

          {agency.referral_enabled === false && (
            <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
              {t('s4.dualTrack.referral.pausedByAdmin', { defaultValue: 'Referrals Paused' })}
            </span>
          )}
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={handleRefresh}
          disabled={refreshing}
          className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${refreshing ? 'animate-spin' : ''}`} />
          {t('s4.dualTrack.common.refresh', { defaultValue: 'Refresh' })}
        </Button>
      </div>

      {/* Shareable Referral Link Card */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('s4.dualTrack.referral.shareCardTitle', { defaultValue: 'Your Official Invite & Attribution Link' })}
            </h4>
          </div>
          {referralCode ? (
            <span className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
              {referralCode}
            </span>
          ) : null}
        </div>

        {referralCode ? (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div
              dir="ltr"
              className="flex-1 min-w-0 truncate rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {shareUrl}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCopy}
                className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                {copied ? <Check className="h-3.5 w-3.5 me-1.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 me-1.5" />}
                {copied
                  ? t('s4.dualTrack.common.copied', { defaultValue: 'Copied' })
                  : t('s4.dualTrack.common.copyLink', { defaultValue: 'Copy Link' })}
              </Button>
              <Button type="button" size="sm" onClick={handleShare}>
                <Share2 className="h-3.5 w-3.5 me-1.5" />
                {t('s4.dualTrack.common.share', { defaultValue: 'Share' })}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-3 dark:border-slate-700 dark:bg-slate-950">
            <span className="text-xs text-slate-600 dark:text-slate-400">
              {t('s4.dualTrack.referral.noCodeYet', { defaultValue: 'Generate your unique referral code to start attributing new users.' })}
            </span>
            <Button type="button" size="sm" onClick={handleEnsureCode} disabled={ensuringCode}>
              {ensuringCode ? <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" /> : null}
              {t('s4.dualTrack.referral.generateCodeBtn', { defaultValue: 'Generate Code' })}
            </Button>
          </div>
        )}

        {isAdAgency && (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t('s4.dualTrack.referral.adAgencyReferralTip', {
              rate: ratePct,
              days: windowDays,
              defaultValue: 'New advertisers registering via this link or your external Client Delegation links automatically unlock {{rate}}% recharge referral bonuses for {{days}} days in addition to ad campaign commissions.',
            })}
          </p>
        )}
      </div>

      {/* 3 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t('s4.dualTrack.referral.kpiActiveReferrals', { defaultValue: 'Active Referrals' })}</span>
            <Users className="h-4 w-4 text-sky-500" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-slate-900 dark:text-slate-100">
            {activeReferralsCount.toLocaleString(locale)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {t('s4.dualTrack.referral.kpiTotalAttributed', {
              total: referrals.length.toLocaleString(locale),
              defaultValue: '{{total}} total attributed',
            })}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t('s4.dualTrack.referral.kpiEarningsCoins', { defaultValue: 'Recharge Earnings' })}</span>
            <Coins className="h-4 w-4 text-amber-500" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-amber-600 dark:text-amber-300">
            {totalEarnedCoins.toLocaleString(locale)}{' '}
            <span className="text-xs font-semibold">
              {t('s4.dualTrack.common.coinsUnit', { defaultValue: 'Coins' })}
            </span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {t('s4.dualTrack.referral.kpiRewardEvents', {
              count: earnings.filter((e) => e.status !== 'reversed').length.toLocaleString(locale),
              defaultValue: '{{count}} credited top-ups',
            })}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{t('s4.dualTrack.referral.kpiWindow', { defaultValue: 'Attribution Window' })}</span>
            <CalendarDays className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-xl font-extrabold text-slate-900 dark:text-slate-100">
            {t('s4.dualTrack.referral.windowDaysValue', {
              days: windowDays,
              defaultValue: '{{days}} days',
            })}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {t('s4.dualTrack.referral.kpiRateSubtitle', {
              rate: ratePct,
              defaultValue: '{{rate}}% FAMO-funded commission',
            })}
          </p>
        </div>
      </div>

      {/* Anti-Fraud & Client Separation Note */}
      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200">
        <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          {t('s4.dualTrack.referral.antiFraudSeparationNote', {
            defaultValue:
              'Referral commissions are paid in Coins directly from FAMO platform budget on eligible recharges (0% extra cost to invited users). Self-referrals and duplicate attributions are blocked automatically, and referred users stay strictly separate from your internal team roster and Ad Agency client delegations.',
          })}
        </p>
      </div>

      {/* Sub-tabs for Referred Users & Earnings Table */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLedgerTab('referrals')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              ledgerTab === 'referrals'
                ? 'border-sky-500 bg-sky-50 text-sky-800 dark:border-sky-400/50 dark:bg-sky-500/15 dark:text-sky-200'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t('s4.dualTrack.referral.tabReferredUsers', {
              count: referrals.length,
              defaultValue: 'Referred Users ({{count}})',
            })}
          </button>
          <button
            type="button"
            onClick={() => setLedgerTab('earnings')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              ledgerTab === 'earnings'
                ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400/50 dark:bg-amber-500/15 dark:text-amber-200'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {t('s4.dualTrack.referral.tabEarnings', {
              count: earnings.length,
              defaultValue: 'Commission Earnings ({{count}})',
            })}
          </button>
        </div>

        {ledgerTab === 'referrals' ? (
          referrals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {t('s4.dualTrack.referral.emptyReferrals', {
                defaultValue: 'No attributed users yet. Share your link above to track sign-ups within the attribution window.',
              })}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-start text-xs">
                <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {t('s4.dualTrack.referral.colUser', { defaultValue: 'User' })}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {t('s4.dualTrack.referral.colTrack', { defaultValue: 'Track' })}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {t('s4.dualTrack.referral.colRate', { defaultValue: 'Rate' })}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {t('s4.dualTrack.referral.colExpires', { defaultValue: 'Expires' })}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {t('s4.dualTrack.common.status', { defaultValue: 'Status' })}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-950">
                  {referrals.map((r) => {
                    const isExpired =
                      r.is_active === false ||
                      (r.expires_at && new Date(r.expires_at).getTime() <= nowMs);
                    return (
                      <tr key={r.id || r.referred_user_id}>
                        <td className="px-3 py-2.5">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {r.referred_user?.name || t('s4.dualTrack.common.famoUser', { defaultValue: 'FAMO User' })}
                          </div>
                          {r.referred_user?.profile_id ? (
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              #{r.referred_user.profile_id}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5">
                          <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {formatTrackSource(r.source_track)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-200">
                          {Number(r.commission_rate || 0)}%
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                          {r.expires_at ? new Date(r.expires_at).toLocaleDateString(locale) : '—'}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              isExpired
                                ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                            }`}
                          >
                            {isExpired
                              ? t('s4.dualTrack.common.expired', { defaultValue: 'Expired' })
                              : t('s4.dualTrack.common.active', { defaultValue: 'Active' })}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : earnings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            {t('s4.dualTrack.referral.emptyEarnings', {
              defaultValue: 'No recharge commission payouts recorded yet.',
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {t('s4.dualTrack.referral.colUser', { defaultValue: 'User' })}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {t('s4.dualTrack.referral.colSource', { defaultValue: 'Source' })}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {t('s4.dualTrack.referral.colRechargeAmount', { defaultValue: 'Recharge' })}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {t('s4.dualTrack.referral.colCommission', { defaultValue: 'Commission' })}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {t('s4.dualTrack.common.status', { defaultValue: 'Status' })}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {t('s4.dualTrack.common.date', { defaultValue: 'Date' })}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800 dark:bg-slate-950">
                {earnings.map((e) => {
                  const reversed = e.status === 'reversed';
                  return (
                    <tr key={e.id}>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {e.referred_user?.name || t('s4.dualTrack.common.famoUser', { defaultValue: 'FAMO User' })}
                        </div>
                        {e.referred_user?.profile_id ? (
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            #{e.referred_user.profile_id}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">
                        {formatSourceKind(e.source_kind)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                        {Number(e.recharge_amount_coins || 0).toLocaleString(locale)}{' '}
                        {t('s4.dualTrack.common.coinsUnit', { defaultValue: 'Coins' })}
                      </td>
                      <td className="px-3 py-2.5 font-bold text-amber-600 dark:text-amber-300">
                        +{Number(e.commission_coins || 0).toLocaleString(locale)} ({Number(e.commission_rate || 0)}%)
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            reversed
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          }`}
                        >
                          {reversed
                            ? t('s4.dualTrack.common.reversed', { defaultValue: 'Reversed' })
                            : t('s4.dualTrack.common.paid', { defaultValue: 'Paid' })}
                        </span>
                        {reversed && e.reverse_reason ? (
                          <div className="mt-0.5 text-[10px] text-rose-600 dark:text-rose-400">
                            {e.reverse_reason}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">
                        {e.created_at ? new Date(e.created_at).toLocaleDateString(locale) : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Role-scoped confidential recruitment presentations */}
      {deckLinks.length > 0 && (
        <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/60 dark:border-indigo-900/70 dark:bg-indigo-950/25 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowDecks((v) => !v)}
            className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-100"
          >
            <span>
              {t('partnerPresentations.ui.agencyShareTitle', {
                defaultValue: 'Shareable Recruitment Presentation(s)',
              })}
            </span>
            <span className="text-[11px] text-indigo-700 dark:text-indigo-300">
              {showDecks ? '−' : '+'}
            </span>
          </button>
          {showDecks && (
            <div className="px-4 pb-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {deckLinks.map((item) => {
                const card = getPresentationSummaryCard(item.slug, { locale, t });
                const url = buildPresentationDeckUrl(item.access_token);
                return (
                  <div
                    key={item.slug}
                    className="rounded-lg border border-indigo-200/70 bg-white dark:border-slate-800 dark:bg-slate-950 p-2.5 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                      {card.title}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-[11px] gap-1"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(url);
                            toast({ title: card.title, description: url });
                          } catch {
                            toast({ title: url });
                          }
                        }}
                      >
                        <Copy className="w-3 h-3" />
                        {t('partnerPresentations.ui.copyLink', { defaultValue: 'Copy Link' })}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}
                      >
                        <ExternalLink className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
