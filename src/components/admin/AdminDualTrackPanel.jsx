import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Globe,
  Info,
  Layers,
  Link2,
  Loader2,
  Megaphone,
  Percent,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { adminUpdatePhase6Config, getPhase6Config } from '@/lib/phase6Service';
import {
  AGENCY_TRACKS,
  DEFAULT_DUAL_TRACK_CONFIG,
  adminGetDualTrackOverview,
  adminReverseAdAgencyCommission,
  adminReverseReferralCommission,
  computeCommissionCoins,
  computePromoCardAvailable,
  hasAdAgencyTrack,
  hasCreatorTrack,
  normalizeAgencyTrack,
} from '@/lib/dualTrackAgency';

const DELEGATION_STATUS_CLASS = {
  pending:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/80',
  active:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/80',
  declined:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  revoked:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800/80',
  expired:
    'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
};

const CARD_STATUS_CLASS = {
  active:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/80',
  exhausted:
    'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-200 dark:border-indigo-800/80',
  refunded:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800/80',
  cancelled:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800/80',
};

const COMMISSION_STATUS_CLASS = {
  paid:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-800/80',
  reversed:
    'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800/80',
};

const DEFAULT_SPONSORSHIPS_CONFIG = {
  enabled: true,
  platform_fee_pct: 15,
  min_budget_coins: 5000,
  max_agency_split_pct: 50,
};

const DEFAULT_REGIONAL_DIVISIONS_CONFIG = {
  enabled: true,
  default_family_ad_rate_pct: 3,
  default_recharge_volume_rate_pct: 1.5,
};

function buildPolicyDraft(cfg, sponsorshipsCfg = {}, divisionsCfg = {}) {
  const merged = { ...DEFAULT_DUAL_TRACK_CONFIG, ...(cfg || {}) };
  const mergedSp = { ...DEFAULT_SPONSORSHIPS_CONFIG, ...(sponsorshipsCfg || {}) };
  const mergedDiv = { ...DEFAULT_REGIONAL_DIVISIONS_CONFIG, ...(divisionsCfg || {}) };
  return {
    creator_referral_rate_pct: String(merged.creator_referral_rate_pct ?? 5),
    creator_referral_window_days: String(merged.creator_referral_window_days ?? 90),
    ad_agency_commission_pct: String(merged.ad_agency_commission_pct ?? 8),
    ad_agency_new_client_referral_rate_pct: String(merged.ad_agency_new_client_referral_rate_pct ?? 5),
    ad_agency_new_client_window_days: String(merged.ad_agency_new_client_window_days ?? 90),
    sponsorship_platform_fee_pct: String(mergedSp.platform_fee_pct ?? 15),
    sponsorship_min_budget_coins: String(mergedSp.min_budget_coins ?? 5000),
    sponsorship_max_agency_split_pct: String(mergedSp.max_agency_split_pct ?? 50),
    division_family_ad_rate_pct: String(mergedDiv.default_family_ad_rate_pct ?? 3),
    division_recharge_volume_rate_pct: String(mergedDiv.default_recharge_volume_rate_pct ?? 1.5),
  };
}

export default function AdminDualTrackPanel({ refreshSignal = 0, onConfigSaved = null }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyError, setPolicyError] = useState('');
  const [overview, setOverview] = useState({
    config: {},
    sponsorshipConfig: {},
    divisionsConfig: {},
    agencies: [],
    delegations: [],
    promo_cards: [],
    referral_earnings: [],
    ad_commissions: [],
  });
  const [policyDraft, setPolicyDraft] = useState(() =>
    buildPolicyDraft(
      DEFAULT_DUAL_TRACK_CONFIG,
      DEFAULT_SPONSORSHIPS_CONFIG,
      DEFAULT_REGIONAL_DIVISIONS_CONFIG
    )
  );

  const [monitorTab, setMonitorTab] = useState('delegations');
  const [monitorQuery, setMonitorQuery] = useState('');

  const [ledgerFilter, setLedgerFilter] = useState('all'); // 'all' | 'referral' | 'ad'
  const [ledgerQuery, setLedgerQuery] = useState('');

  const [reversingTarget, setReversingTarget] = useState(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversingBusy, setReversingBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const [data, fullConfig] = await Promise.all([
        adminGetDualTrackOverview(),
        getPhase6Config().catch(() => ({})),
      ]);
      const dualTrackCfg =
        fullConfig?.dual_track_agencies && typeof fullConfig.dual_track_agencies === 'object'
          ? { ...(data?.config || {}), ...fullConfig.dual_track_agencies }
          : data?.config || {};
      const sponsorshipCfg =
        fullConfig?.influencer_sponsorships && typeof fullConfig.influencer_sponsorships === 'object'
          ? fullConfig.influencer_sponsorships
          : {};
      const divisionsCfg =
        fullConfig?.regional_divisions && typeof fullConfig.regional_divisions === 'object'
          ? fullConfig.regional_divisions
          : {};
      const next = {
        config: dualTrackCfg,
        sponsorshipConfig: sponsorshipCfg,
        divisionsConfig: divisionsCfg,
        agencies: Array.isArray(data?.agencies) ? data.agencies : [],
        delegations: Array.isArray(data?.delegations) ? data.delegations : [],
        promo_cards: Array.isArray(data?.promo_cards) ? data.promo_cards : [],
        referral_earnings: Array.isArray(data?.referral_earnings) ? data.referral_earnings : [],
        ad_commissions: Array.isArray(data?.ad_commissions) ? data.ad_commissions : [],
      };
      setOverview(next);
      setPolicyDraft(buildPolicyDraft(next.config, next.sponsorshipConfig, next.divisionsConfig));
      setPolicyError('');
    } catch (err) {
      toast({
        title: t('s4.dualTrack.admin.loadFailed', { defaultValue: 'Failed to load Dual-Track analytics' }),
        description: err?.message || 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [t, toast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview, refreshSignal]);

  const validatePolicy = (draft) => {
    const rates = [
      { key: 'creator_referral_rate_pct', val: Number(draft.creator_referral_rate_pct) },
      { key: 'ad_agency_commission_pct', val: Number(draft.ad_agency_commission_pct) },
      { key: 'ad_agency_new_client_referral_rate_pct', val: Number(draft.ad_agency_new_client_referral_rate_pct) },
    ];
    for (const item of rates) {
      if (!Number.isFinite(item.val) || item.val < 1 || item.val > 15) {
        return t('s4.dualTrack.admin.validationRate', {
          defaultValue: 'Commission rates must be between 1% and 15%.',
        });
      }
    }
    const windows = [
      { key: 'creator_referral_window_days', val: Number(draft.creator_referral_window_days) },
      { key: 'ad_agency_new_client_window_days', val: Number(draft.ad_agency_new_client_window_days) },
    ];
    for (const item of windows) {
      if (!Number.isFinite(item.val) || !Number.isInteger(item.val) || item.val < 30 || item.val > 90) {
        return t('s4.dualTrack.admin.validationWindow', {
          defaultValue: 'Attribution windows must be whole numbers between 30 and 90 days.',
        });
      }
    }

    const spFee = Number(draft.sponsorship_platform_fee_pct);
    if (!Number.isFinite(spFee) || spFee < 0 || spFee > 30) {
      return t('phase21.admin.validationSponsorshipFee', {
        defaultValue: 'Sponsorship platform fee must be between 0% and 30%.',
      });
    }
    const spMinBudget = Number(draft.sponsorship_min_budget_coins);
    if (!Number.isFinite(spMinBudget) || !Number.isInteger(spMinBudget) || spMinBudget < 1000) {
      return t('phase21.admin.validationSponsorshipMinBudget', {
        defaultValue: 'Sponsorship minimum budget must be an integer of at least 1,000 Coins.',
      });
    }
    const spMaxSplit = Number(draft.sponsorship_max_agency_split_pct);
    if (!Number.isFinite(spMaxSplit) || spMaxSplit < 0 || spMaxSplit > 50) {
      return t('phase21.admin.validationSponsorshipMaxSplit', {
        defaultValue: 'Max agency sponsorship split must be between 0% and 50%.',
      });
    }
    const divFamRate = Number(draft.division_family_ad_rate_pct);
    if (!Number.isFinite(divFamRate) || divFamRate < 0 || divFamRate > 15) {
      return t('phase21.admin.validationDivisionFamilyRate', {
        defaultValue: 'Default division Family & Ad rate must be between 0% and 15%.',
      });
    }
    const divRechRate = Number(draft.division_recharge_volume_rate_pct);
    if (!Number.isFinite(divRechRate) || divRechRate < 0 || divRechRate > 10) {
      return t('phase21.admin.validationDivisionRechargeRate', {
        defaultValue: 'Default division Recharge rate must be between 0% and 10%.',
      });
    }
    return '';
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    const validationErr = validatePolicy(policyDraft);
    if (validationErr) {
      setPolicyError(validationErr);
      toast({ title: validationErr, variant: 'destructive' });
      return;
    }
    setPolicyError('');
    setSavingPolicy(true);
    try {
      const nextDualTrackConfig = {
        ...DEFAULT_DUAL_TRACK_CONFIG,
        ...(overview.config || {}),
        creator_referral_rate_pct: Number(Number(policyDraft.creator_referral_rate_pct).toFixed(2)),
        creator_referral_window_days: Math.round(Number(policyDraft.creator_referral_window_days)),
        ad_agency_commission_pct: Number(Number(policyDraft.ad_agency_commission_pct).toFixed(2)),
        ad_agency_new_client_referral_rate_pct: Number(
          Number(policyDraft.ad_agency_new_client_referral_rate_pct).toFixed(2)
        ),
        ad_agency_new_client_window_days: Math.round(Number(policyDraft.ad_agency_new_client_window_days)),
      };
      const nextSponsorshipConfig = {
        ...DEFAULT_SPONSORSHIPS_CONFIG,
        ...(overview.sponsorshipConfig || {}),
        platform_fee_pct: Number(Number(policyDraft.sponsorship_platform_fee_pct).toFixed(2)),
        min_budget_coins: Math.round(Number(policyDraft.sponsorship_min_budget_coins)),
        max_agency_split_pct: Number(Number(policyDraft.sponsorship_max_agency_split_pct).toFixed(2)),
      };
      const nextDivisionsConfig = {
        ...DEFAULT_REGIONAL_DIVISIONS_CONFIG,
        ...(overview.divisionsConfig || {}),
        default_family_ad_rate_pct: Number(Number(policyDraft.division_family_ad_rate_pct).toFixed(2)),
        default_recharge_volume_rate_pct: Number(
          Number(policyDraft.division_recharge_volume_rate_pct).toFixed(2)
        ),
      };
      await adminUpdatePhase6Config({
        dual_track_agencies: nextDualTrackConfig,
        influencer_sponsorships: nextSponsorshipConfig,
        regional_divisions: nextDivisionsConfig,
      });
      toast({
        title: t('s4.dualTrack.admin.policySaved', { defaultValue: 'Dual-Track economy settings saved' }),
      });
      await loadOverview();
      onConfigSaved?.();
    } catch (err) {
      toast({
        title: t('s4.dualTrack.admin.policySaveFailed', { defaultValue: 'Failed to save Dual-Track settings' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleResetPolicyDraft = () => {
    setPolicyDraft(
      buildPolicyDraft(
        DEFAULT_DUAL_TRACK_CONFIG,
        DEFAULT_SPONSORSHIPS_CONFIG,
        DEFAULT_REGIONAL_DIVISIONS_CONFIG
      )
    );
    setPolicyError('');
  };

  const kpis = useMemo(() => {
    const agencies = overview.agencies || [];
    const delegations = overview.delegations || [];
    const promoCards = overview.promo_cards || [];

    const creatorAgencies = agencies.filter((a) => hasCreatorTrack(a));
    const adAgencies = agencies.filter((a) => hasAdAgencyTrack(a));
    const hybridAgencies = agencies.filter(
      (a) => normalizeAgencyTrack(a.agency_type) === AGENCY_TRACKS.HYBRID
    );

    const activeDelegations = delegations.filter((d) => d.status === 'active').length;
    const pendingDelegations = delegations.filter((d) => d.status === 'pending').length;

    const activeCards = promoCards.filter((c) => c.status === 'active');
    const activePromoCoinsVolume = activeCards.reduce((sum, c) => sum + Number(c.total_coins || 0), 0);
    const activePromoAvailableCoins = activeCards.reduce(
      (sum, c) => sum + Number(c.available_coins ?? computePromoCardAvailable(c)),
      0
    );

    const referralCoinsPaid = agencies.reduce((sum, a) => sum + Number(a.referral_coins_paid || 0), 0);
    const adCoinsPaid = agencies.reduce((sum, a) => sum + Number(a.ad_coins_paid || 0), 0);

    return {
      creatorTotal: creatorAgencies.length,
      creatorActive: creatorAgencies.filter((a) => a.is_active).length,
      adTotal: adAgencies.length,
      adActive: adAgencies.filter((a) => a.is_active).length,
      hybridTotal: hybridAgencies.length,
      hybridActive: hybridAgencies.filter((a) => a.is_active).length,
      activeDelegations,
      pendingDelegations,
      activePromoCardsCount: activeCards.length,
      activePromoCoinsVolume,
      activePromoAvailableCoins,
      referralCoinsPaid,
      adCoinsPaid,
    };
  }, [overview]);

  const filteredDelegations = useMemo(() => {
    const q = monitorQuery.trim().toLowerCase();
    if (!q) return overview.delegations;
    return overview.delegations.filter((d) => {
      const hay = [
        d.agency_name,
        d.client?.name,
        d.client?.profile_id,
        d.business_page?.name,
        d.status,
        d.origin,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [overview.delegations, monitorQuery]);

  const filteredPromoCards = useMemo(() => {
    const q = monitorQuery.trim().toLowerCase();
    if (!q) return overview.promo_cards;
    return overview.promo_cards.filter((c) => {
      const hay = [
        c.card_code,
        c.agency_name,
        c.client?.name,
        c.client?.profile_id,
        c.business_page?.name,
        c.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [overview.promo_cards, monitorQuery]);

  const commissionRows = useMemo(() => {
    const refs = (overview.referral_earnings || []).map((e) => ({
      rowKey: `ref-${e.id}`,
      kind: 'referral',
      rawId: e.id,
      recipientName: e.agent?.name || '—',
      recipientProfileId: e.agent?.profile_id || null,
      counterpartyName: e.referred_user?.name || '—',
      counterpartyProfileId: e.referred_user?.profile_id || null,
      sourceLabel: e.source_kind || 'recharge',
      baseCoins: Number(e.recharge_amount_coins || 0),
      ratePct: Number(e.commission_rate || 0),
      commissionCoins: Number(e.commission_coins || 0),
      campaignTitle: null,
      promoCardCode: null,
      status: e.status || 'paid',
      reverseReason: e.reverse_reason || '',
      createdAt: e.created_at,
    }));

    const ads = (overview.ad_commissions || []).map((cm) => ({
      rowKey: `ad-${cm.id}`,
      kind: 'ad',
      rawId: cm.id,
      recipientName: cm.agency_name || '—',
      recipientProfileId: null,
      counterpartyName: cm.client?.name || '—',
      counterpartyProfileId: cm.client?.profile_id || null,
      sourceLabel: cm.funded_by || 'famo_platform',
      baseCoins: Number(cm.campaign_cost_coins || 0),
      ratePct: Number(cm.commission_rate_pct || 0),
      commissionCoins: Number(cm.commission_coins || 0),
      campaignTitle: cm.campaign_title || null,
      promoCardCode: cm.promo_card_code || null,
      status: cm.status || 'paid',
      reverseReason: cm.reverse_reason || '',
      createdAt: cm.created_at,
    }));

    let combined = [];
    if (ledgerFilter === 'referral') combined = refs;
    else if (ledgerFilter === 'ad') combined = ads;
    else combined = [...ads, ...refs];

    combined.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    const q = ledgerQuery.trim().toLowerCase();
    if (!q) return combined;
    return combined.filter((row) => {
      const hay = [
        row.recipientName,
        row.recipientProfileId,
        row.counterpartyName,
        row.counterpartyProfileId,
        row.campaignTitle,
        row.promoCardCode,
        row.sourceLabel,
        row.status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [overview.referral_earnings, overview.ad_commissions, ledgerFilter, ledgerQuery]);

  const handleConfirmReverse = async (e) => {
    e.preventDefault();
    if (!reversingTarget || reversingBusy) return;
    setReversingBusy(true);
    try {
      const cleanReason = reverseReason.trim() || null;
      const res =
        reversingTarget.kind === 'referral'
          ? await adminReverseReferralCommission(reversingTarget.rawId, cleanReason)
          : await adminReverseAdAgencyCommission(reversingTarget.rawId, cleanReason);

      const debited = Number(res?.debited_coins ?? 0);
      toast({
        title: t('s4.dualTrack.admin.reverseSuccess', {
          defaultValue: 'Commission reversed ({{coins}} Coins clawed back)',
          coins: debited.toLocaleString(locale),
        }),
      });
      setReversingTarget(null);
      setReverseReason('');
      await loadOverview();
    } catch (err) {
      toast({
        title: t('s4.dualTrack.admin.reverseFailed', { defaultValue: 'Failed to reverse commission' }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setReversingBusy(false);
    }
  };

  const formatDate = (val) => {
    if (!val) return '—';
    try {
      return new Date(val).toLocaleDateString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return '—';
    }
  };

  const renderScopeChips = (scopes) => {
    const list = [];
    if (scopes?.manage_campaigns) {
      list.push(t('s4.dualTrack.scopes.manageCampaigns', { defaultValue: 'Campaigns' }));
    }
    if (scopes?.publish_posts) {
      list.push(t('s4.dualTrack.scopes.publishPosts', { defaultValue: 'Posts' }));
    }
    if (scopes?.view_analytics) {
      list.push(t('s4.dualTrack.scopes.viewAnalytics', { defaultValue: 'Analytics' }));
    }
    if (list.length === 0) return <span className="text-xs text-slate-400">—</span>;
    return (
      <div className="flex flex-wrap gap-1">
        {list.map((label) => (
          <Badge
            key={label}
            variant="outline"
            className="text-[10px] px-1.5 py-0 border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {label}
          </Badge>
        ))}
      </div>
    );
  };

  return (
    <div dir={i18n.dir()} className="space-y-6">
      {/* Header strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            {t('s4.dualTrack.admin.panelTitle', {
              defaultValue: 'Growth, Commissions & Delegations Control Center',
            })}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {t('s4.dualTrack.admin.panelSubtitle', {
              defaultValue:
                'Configure dual-track referral & ad agency commission policies, monitor delegated promo cards, and execute chargeback clawbacks.',
            })}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={loadOverview}
          disabled={loading}
          className="gap-1.5 self-start sm:self-auto dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          {t('s4.dualTrack.admin.refresh', { defaultValue: 'Refresh Overview' })}
        </Button>
      </div>

      {/* KPI Summary Strip (7 Cards including Hybrid Reach) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {t('s4.dualTrack.admin.kpiCreatorAgencies', { defaultValue: 'Creator Agencies' })}
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {kpis.creatorTotal.toLocaleString(locale)}
              </p>
              <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-0.5">
                {t('s4.dualTrack.admin.kpiActiveSub', {
                  defaultValue: '{{count}} active',
                  count: kpis.creatorActive,
                })}
                {kpis.hybridTotal > 0 ? ` · ${kpis.hybridTotal} hybrid` : ''}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0">
              <Users className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {t('s4.dualTrack.admin.kpiAdAgencies', { defaultValue: 'Ad Agencies' })}
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {kpis.adTotal.toLocaleString(locale)}
              </p>
              <p className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                {t('s4.dualTrack.admin.kpiActiveSub', {
                  defaultValue: '{{count}} active',
                  count: kpis.adActive,
                })}
                {kpis.hybridTotal > 0 ? ` · ${kpis.hybridTotal} hybrid` : ''}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300 shrink-0">
              <Megaphone className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-purple-200/80 bg-white dark:border-purple-900/60 dark:bg-slate-900">
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {t('phase21.admin.kpiHybridAgencies', { defaultValue: 'Hybrid Agencies' })}
                </p>
                <Badge
                  variant="outline"
                  className="text-[10px] px-1.5 py-0 border-purple-300 bg-purple-50 text-purple-800 dark:border-purple-700 dark:bg-purple-950/50 dark:text-purple-200"
                >
                  {t('phase21.agencies.trackHybrid', { defaultValue: 'Hybrid' })}
                </Badge>
              </div>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {kpis.hybridTotal.toLocaleString(locale)}
              </p>
              <p className="text-[11px] text-purple-600 dark:text-purple-400 mt-0.5">
                {t('s4.dualTrack.admin.kpiActiveSub', {
                  defaultValue: '{{count}} active',
                  count: kpis.hybridActive,
                })}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-300 shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {t('s4.dualTrack.admin.kpiActiveDelegations', { defaultValue: 'Active Delegations' })}
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {kpis.activeDelegations.toLocaleString(locale)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t('s4.dualTrack.admin.kpiPendingSub', {
                  defaultValue: '{{count}} pending',
                  count: kpis.pendingDelegations,
                })}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300 shrink-0">
              <Link2 className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {t('s4.dualTrack.admin.kpiPromoCardsVolume', { defaultValue: 'Active Promo Volume' })}
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {kpis.activePromoCoinsVolume.toLocaleString(locale)}
              </p>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5">
                {t('s4.dualTrack.admin.kpiAvailableCoinsSub', {
                  defaultValue: '{{cards}} cards · {{coins}} avail',
                  cards: kpis.activePromoCardsCount,
                  coins: kpis.activePromoAvailableCoins.toLocaleString(locale),
                })}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-300 shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {t('s4.dualTrack.admin.kpiReferralCoinsPaid', { defaultValue: 'Referral Coins Paid' })}
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {kpis.referralCoinsPaid.toLocaleString(locale)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t('s4.dualTrack.admin.kpiCoinsUnit', { defaultValue: 'Coins' })}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0">
              <Coins className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <CardContent className="p-4 flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {t('s4.dualTrack.admin.kpiAdCoinsPaid', { defaultValue: 'Ad Agency Coins Paid' })}
              </p>
              <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                {kpis.adCoinsPaid.toLocaleString(locale)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {t('s4.dualTrack.admin.kpiFamoFunded', { defaultValue: 'FAMO-funded' })}
              </p>
            </div>
            <div className="p-2 rounded-lg bg-fuchsia-50 text-fuchsia-600 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* a) Dual-Track Economy Policy Settings Card */}
      <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader className="pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                {t('s4.dualTrack.admin.policyTitle', { defaultValue: 'Dual-Track Economy Policy Settings' })}
              </CardTitle>
              <CardDescription className="text-xs mt-1 dark:text-slate-400">
                {t('s4.dualTrack.admin.policyDesc', {
                  defaultValue:
                    'Configure default commission rates (1–15%) and attribution windows (30–90 days) for Creator Management and Advertising Agencies.',
                })}
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetPolicyDraft}
              disabled={savingPolicy}
              className="gap-1.5 text-xs self-start sm:self-auto text-slate-600 dark:text-slate-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('s4.dualTrack.admin.resetDefaults', { defaultValue: 'Defaults' })}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Platform-Funded Info Banner */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex items-start gap-2.5 text-xs text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
            <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {t('s4.dualTrack.admin.platformFundedBannerTitle', {
                  defaultValue: '100% Platform-Funded Commissions (Zero Extra Cost to Clients)',
                })}
              </p>
              <p className="mt-0.5 text-emerald-800/90 dark:text-emerald-200/80">
                {t('s4.dualTrack.admin.platformFundedBannerBody', {
                  defaultValue:
                    'All agency commissions are paid in Coins directly from the FAMO platform budget upon campaign activation or qualified recharge, with 0% deducted from advertisers.',
                })}
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePolicy} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Track 1: Creator Management */}
              <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 space-y-3 dark:border-indigo-900/70 dark:bg-indigo-950/25">
                <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-200">
                  <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  {t('s4.dualTrack.admin.creatorTrackPolicy', {
                    defaultValue: 'Creator Management Track',
                  })}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Percent className="w-3 h-3 text-indigo-500" />
                    {t('s4.dualTrack.admin.creatorReferralRateLabel', {
                      defaultValue: 'Referral Commission % (1–15%)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={15}
                    step="0.5"
                    value={policyDraft.creator_referral_rate_pct}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, creator_referral_rate_pct: e.target.value }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.admin.previewPer10k', {
                      defaultValue: 'Per 10,000 Coins: +{{coins}} Coins',
                      coins: computeCommissionCoins(
                        10000,
                        Number(policyDraft.creator_referral_rate_pct) || 0
                      ).toLocaleString(locale),
                    })}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-indigo-500" />
                    {t('s4.dualTrack.admin.creatorWindowDaysLabel', {
                      defaultValue: 'Attribution Window Days (30–90)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={30}
                    max={90}
                    step={1}
                    value={policyDraft.creator_referral_window_days}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, creator_referral_window_days: e.target.value }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              {/* Track 2a: Ad Agency Campaign Commission */}
              <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 space-y-3 dark:border-amber-900/70 dark:bg-amber-950/25">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <Megaphone className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  {t('s4.dualTrack.admin.adCampaignPolicy', {
                    defaultValue: 'Ad Agency Campaign Commission',
                  })}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Percent className="w-3 h-3 text-amber-500" />
                    {t('s4.dualTrack.admin.adCommissionRateLabel', {
                      defaultValue: 'Campaign Activation % (1–15%)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={15}
                    step="0.5"
                    value={policyDraft.ad_agency_commission_pct}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, ad_agency_commission_pct: e.target.value }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.admin.previewPer10k', {
                      defaultValue: 'Per 10,000 Coins: +{{coins}} Coins',
                      coins: computeCommissionCoins(
                        10000,
                        Number(policyDraft.ad_agency_commission_pct) || 0
                      ).toLocaleString(locale),
                    })}
                  </p>
                </div>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80 pt-1">
                  {t('s4.dualTrack.admin.adCommissionHint', {
                    defaultValue:
                      'Automatically credited to the Ad Agency owner once a delegated campaign is approved & activated.',
                  })}
                </p>
              </div>

              {/* Track 2b: Ad Agency External New-Client Referral */}
              <div className="rounded-xl border border-violet-200/80 bg-violet-50/40 p-3.5 space-y-3 dark:border-violet-900/70 dark:bg-violet-950/25">
                <div className="flex items-center gap-2 text-xs font-bold text-violet-900 dark:text-violet-200">
                  <Link2 className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                  {t('s4.dualTrack.admin.adNewClientPolicy', {
                    defaultValue: 'Ad Agency External New-Client Referral',
                  })}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Percent className="w-3 h-3 text-violet-500" />
                    {t('s4.dualTrack.admin.adNewClientRateLabel', {
                      defaultValue: 'New-Client Referral % (1–15%)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={1}
                    max={15}
                    step="0.5"
                    value={policyDraft.ad_agency_new_client_referral_rate_pct}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        ad_agency_new_client_referral_rate_pct: e.target.value,
                      }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.admin.previewPer10k', {
                      defaultValue: 'Per 10,000 Coins: +{{coins}} Coins',
                      coins: computeCommissionCoins(
                        10000,
                        Number(policyDraft.ad_agency_new_client_referral_rate_pct) || 0
                      ).toLocaleString(locale),
                    })}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-violet-500" />
                    {t('s4.dualTrack.admin.adNewClientWindowLabel', {
                      defaultValue: 'New-Client Window Days (30–90)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={30}
                    max={90}
                    step={1}
                    value={policyDraft.ad_agency_new_client_window_days}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        ad_agency_new_client_window_days: e.target.value,
                      }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                </div>
              </div>

              {/* Influencer Sponsorships Policy */}
              <div className="rounded-xl border border-purple-200/80 bg-purple-50/40 p-3.5 space-y-3 dark:border-purple-900/70 dark:bg-purple-950/25">
                <div className="flex items-center gap-2 text-xs font-bold text-purple-900 dark:text-purple-200">
                  <Layers className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  {t('phase21.admin.sponsorshipsPolicyTitle', {
                    defaultValue: 'Influencer Sponsorships Policy',
                  })}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Percent className="w-3 h-3 text-purple-500" />
                    {t('phase21.admin.sponsorshipFeeLabel', {
                      defaultValue: 'Platform Fee % (default 15%)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    max={30}
                    step="0.5"
                    value={policyDraft.sponsorship_platform_fee_pct}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        sponsorship_platform_fee_pct: e.target.value,
                      }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-700 dark:text-slate-300">
                      {t('phase21.admin.sponsorshipMinBudgetLabel', {
                        defaultValue: 'Min Budget Coins',
                      })}
                    </Label>
                    <Input
                      type="number"
                      min={1000}
                      step={500}
                      value={policyDraft.sponsorship_min_budget_coins}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          sponsorship_min_budget_coins: e.target.value,
                        }))
                      }
                      className="bg-white dark:bg-slate-900 dark:border-slate-700"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-slate-700 dark:text-slate-300">
                      {t('phase21.admin.sponsorshipMaxSplitLabel', {
                        defaultValue: 'Max Agency Split %',
                      })}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      step="1"
                      value={policyDraft.sponsorship_max_agency_split_pct}
                      onChange={(e) =>
                        setPolicyDraft((p) => ({
                          ...p,
                          sponsorship_max_agency_split_pct: e.target.value,
                        }))
                      }
                      className="bg-white dark:bg-slate-900 dark:border-slate-700"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Regional Divisions Defaults */}
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-3 dark:border-emerald-900/70 dark:bg-emerald-950/25">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  {t('phase21.admin.divisionsPolicyTitle', {
                    defaultValue: 'Regional Divisions Default Rates',
                  })}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Percent className="w-3 h-3 text-emerald-500" />
                    {t('phase21.admin.divisionDefaultFamilyRateLabel', {
                      defaultValue: 'Default Family & Ad Rate % (0–15%)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    max={15}
                    step="0.5"
                    value={policyDraft.division_family_ad_rate_pct}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        division_family_ad_rate_pct: e.target.value,
                      }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1">
                    <Percent className="w-3 h-3 text-emerald-500" />
                    {t('phase21.admin.divisionDefaultRechargeRateLabel', {
                      defaultValue: 'Default Recharge Volume Rate % (0–10%)',
                    })}
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    max={10}
                    step="0.5"
                    value={policyDraft.division_recharge_volume_rate_pct}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({
                        ...p,
                        division_recharge_volume_rate_pct: e.target.value,
                      }))
                    }
                    className="bg-white dark:bg-slate-900 dark:border-slate-700"
                    required
                  />
                </div>
              </div>
            </div>

            {policyError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center gap-2 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{policyError}</span>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={savingPolicy}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
              >
                {savingPolicy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {t('s4.dualTrack.admin.savePolicyBtn', {
                  defaultValue: 'Save Dual-Track Policy',
                })}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* c) Delegations & Promo Cards Monitor */}
      <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <CreditCard className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                {t('s4.dualTrack.admin.monitorTitle', {
                  defaultValue: 'Client Delegations & Promo Cards Monitor',
                })}
              </CardTitle>
              <CardDescription className="text-xs mt-1 dark:text-slate-400">
                {t('s4.dualTrack.admin.monitorDesc', {
                  defaultValue:
                    'Inspect advertiser delegations, locked promo card balances, and agency scopes in real time.',
                })}
              </CardDescription>
            </div>
            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={monitorQuery}
                onChange={(e) => setMonitorQuery(e.target.value)}
                placeholder={t('s4.dualTrack.admin.monitorSearchPlaceholder', {
                  defaultValue: 'Filter by agency, client, page, or #PROMO...',
                })}
                className="ps-8 h-9 text-xs dark:bg-slate-950 dark:border-slate-700"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs value={monitorTab} onValueChange={setMonitorTab}>
            <TabsList className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl h-auto flex flex-wrap gap-1 mb-4">
              <TabsTrigger value="delegations" className="gap-1.5 text-xs">
                <Link2 className="w-3.5 h-3.5" />
                {t('s4.dualTrack.admin.subTabDelegations', {
                  defaultValue: 'Client Delegations ({{count}})',
                  count: filteredDelegations.length,
                })}
              </TabsTrigger>
              <TabsTrigger value="promo_cards" className="gap-1.5 text-xs">
                <CreditCard className="w-3.5 h-3.5" />
                {t('s4.dualTrack.admin.subTabPromoCards', {
                  defaultValue: 'Delegated Promo Cards ({{count}})',
                  count: filteredPromoCards.length,
                })}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="delegations">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="dark:border-slate-800">
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colAgency', { defaultValue: 'Agency' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colClient', { defaultValue: 'Client' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colPage', { defaultValue: 'Business Page' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colScopes', { defaultValue: 'Scopes' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colOrigin', { defaultValue: 'Origin' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colStatus', { defaultValue: 'Status' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colDate', { defaultValue: 'Created' })}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-8">
                          <Loader2 className="w-5 h-5 mx-auto animate-spin text-indigo-600" />
                        </TableCell>
                      </TableRow>
                    ) : filteredDelegations.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                          {t('s4.dualTrack.admin.noDelegations', {
                            defaultValue: 'No client delegations found.',
                          })}
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredDelegations.map((del) => (
                        <TableRow key={del.id} className="dark:border-slate-800">
                          <TableCell className="font-medium text-xs text-slate-900 dark:text-slate-100">
                            {del.agency_name || '—'}
                          </TableCell>
                          <TableCell className="text-xs">
                            {del.client ? (
                              <div>
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {del.client.name || '—'}
                                </div>
                                <div className="text-slate-400" dir="ltr">
                                  #{del.client.profile_id || '—'}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-500 dark:text-slate-400 italic">
                                {t('s4.dualTrack.admin.unclaimedExternalInvite', {
                                  defaultValue: 'Open External Invite',
                                })}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                            {del.business_page?.name ||
                              t('s4.dualTrack.admin.allClientPages', { defaultValue: 'All Client Pages' })}
                          </TableCell>
                          <TableCell>{renderScopeChips(del.scopes)}</TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className="text-[10px] dark:border-slate-700 dark:text-slate-300"
                            >
                              {del.origin === 'external_link'
                                ? t('s4.dualTrack.admin.originExternal', { defaultValue: 'External Link' })
                                : t('s4.dualTrack.admin.originInApp', { defaultValue: 'In-App' })}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={`text-[10px] ${DELEGATION_STATUS_CLASS[del.status] || ''}`}>
                              {del.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDate(del.created_at)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            <TabsContent value="promo_cards">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="dark:border-slate-800">
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colCardCode', { defaultValue: 'Card Code' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colAgency', { defaultValue: 'Agency' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colClient', { defaultValue: 'Client' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colPage', { defaultValue: 'Business Page' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colTotalCoins', { defaultValue: 'Total' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colSpentCoins', { defaultValue: 'Spent' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colReservedCoins', { defaultValue: 'Reserved' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colAvailableCoins', { defaultValue: 'Available' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('s4.dualTrack.admin.colStatus', { defaultValue: 'Status' })}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8">
                          <Loader2 className="w-5 h-5 mx-auto animate-spin text-indigo-600" />
                        </TableCell>
                      </TableRow>
                    ) : filteredPromoCards.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                          {t('s4.dualTrack.admin.noPromoCards', {
                            defaultValue: 'No delegated promo cards found.',
                          })}
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredPromoCards.map((card) => {
                        const available = Number(card.available_coins ?? computePromoCardAvailable(card));
                        return (
                          <TableRow key={card.id} className="dark:border-slate-800">
                            <TableCell className="font-mono text-xs font-bold text-violet-700 dark:text-violet-300" dir="ltr">
                              #{card.card_code}
                            </TableCell>
                            <TableCell className="text-xs font-medium text-slate-900 dark:text-slate-100">
                              {card.agency_name || '—'}
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {card.client?.name || '—'}
                              </div>
                              <div className="text-slate-400" dir="ltr">
                                #{card.client?.profile_id || '—'}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                              {card.business_page?.name ||
                                t('s4.dualTrack.admin.allClientPages', { defaultValue: 'All Client Pages' })}
                            </TableCell>
                            <TableCell className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {Number(card.total_coins || 0).toLocaleString(locale)}
                            </TableCell>
                            <TableCell className="text-xs text-slate-600 dark:text-slate-300">
                              {Number(card.spent_coins || 0).toLocaleString(locale)}
                            </TableCell>
                            <TableCell className="text-xs text-amber-700 dark:text-amber-300">
                              {Number(card.reserved_coins || 0).toLocaleString(locale)}
                            </TableCell>
                            <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                              {available.toLocaleString(locale)}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className={`text-[10px] ${CARD_STATUS_CLASS[card.status] || ''}`}>
                                {card.status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* d) Commissions & Clawback Reversals Ledger */}
      <Card className="border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <CardHeader className="pb-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                {t('s4.dualTrack.admin.ledgerTitle', {
                  defaultValue: 'Commissions & Clawback Reversals Ledger',
                })}
              </CardTitle>
              <CardDescription className="text-xs mt-1 dark:text-slate-400">
                {t('s4.dualTrack.admin.ledgerDesc', {
                  defaultValue:
                    'Review paid referral and ad agency commissions. Execute reversals to claw back Coins on chargebacks or refunds.',
                })}
              </CardDescription>
            </div>
            <div className="relative w-full md:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={ledgerQuery}
                onChange={(e) => setLedgerQuery(e.target.value)}
                placeholder={t('s4.dualTrack.admin.ledgerSearchPlaceholder', {
                  defaultValue: 'Search agency, client, campaign, or #ID...',
                })}
                className="ps-8 h-9 text-xs dark:bg-slate-950 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-2">
            {[
              {
                id: 'all',
                label: t('s4.dualTrack.admin.ledgerFilterAll', { defaultValue: 'All Commissions' }),
                count: (overview.referral_earnings?.length || 0) + (overview.ad_commissions?.length || 0),
              },
              {
                id: 'referral',
                label: t('s4.dualTrack.admin.ledgerFilterReferral', { defaultValue: 'Referral Commissions' }),
                count: overview.referral_earnings?.length || 0,
              },
              {
                id: 'ad',
                label: t('s4.dualTrack.admin.ledgerFilterAd', { defaultValue: 'Ad Agency Commissions' }),
                count: overview.ad_commissions?.length || 0,
              },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setLedgerFilter(chip.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
                  ledgerFilter === chip.id
                    ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {chip.label} ({chip.count})
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent>
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="dark:border-slate-800">
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colLedgerType', { defaultValue: 'Track / Source' })}
                  </TableHead>
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colRecipient', { defaultValue: 'Agency / Owner' })}
                  </TableHead>
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colCounterparty', { defaultValue: 'Client / Referred' })}
                  </TableHead>
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colBasis', { defaultValue: 'Basis & Rate' })}
                  </TableHead>
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colCommission', { defaultValue: 'Commission' })}
                  </TableHead>
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colStatus', { defaultValue: 'Status' })}
                  </TableHead>
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colDate', { defaultValue: 'Date' })}
                  </TableHead>
                  <TableHead className="text-start">
                    {t('s4.dualTrack.admin.colAction', { defaultValue: 'Action' })}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8">
                      <Loader2 className="w-5 h-5 mx-auto animate-spin text-indigo-600" />
                    </TableCell>
                  </TableRow>
                ) : commissionRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-xs text-slate-500 dark:text-slate-400">
                      {t('s4.dualTrack.admin.noCommissions', {
                        defaultValue: 'No commission entries recorded yet.',
                      })}
                    </TableCell>
                  </TableRow>
                ) : (
                  commissionRows.map((row) => (
                    <TableRow key={row.rowKey} className="dark:border-slate-800">
                      <TableCell className="text-xs">
                        <div className="flex flex-col gap-1">
                          <Badge
                            variant="outline"
                            className={
                              row.kind === 'ad'
                                ? 'w-fit text-[10px] border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                                : 'w-fit text-[10px] border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200'
                            }
                          >
                            {row.kind === 'ad'
                              ? t('s4.dualTrack.admin.typeAdCommission', { defaultValue: 'Ad Commission' })
                              : t('s4.dualTrack.admin.typeReferralCommission', { defaultValue: 'Referral' })}
                          </Badge>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.sourceLabel}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {row.recipientName}
                        </div>
                        {row.recipientProfileId && (
                          <div className="text-slate-400" dir="ltr">
                            #{row.recipientProfileId}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {row.counterpartyName}
                        </div>
                        {row.counterpartyProfileId && (
                          <div className="text-slate-400" dir="ltr">
                            #{row.counterpartyProfileId}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-slate-700 dark:text-slate-300">
                        <div>
                          {row.baseCoins.toLocaleString(locale)}{' '}
                          {t('s4.dualTrack.admin.coinsShort', { defaultValue: 'Coins' })} · {row.ratePct}%
                        </div>
                        {(row.campaignTitle || row.promoCardCode) && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                            {row.campaignTitle || ''}
                            {row.promoCardCode ? ` · #${row.promoCardCode}` : ''}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                        +{row.commissionCoins.toLocaleString(locale)}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="space-y-1">
                          <Badge
                            variant="outline"
                            className={`text-[10px] inline-flex items-center gap-1 ${
                              COMMISSION_STATUS_CLASS[row.status] || ''
                            }`}
                          >
                            {row.status === 'paid' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            {row.status}
                          </Badge>
                          {row.status === 'reversed' && row.reverseReason && (
                            <p className="text-[10px] text-rose-600 dark:text-rose-300 max-w-[180px] truncate">
                              {row.reverseReason}
                            </p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(row.createdAt)}
                      </TableCell>
                      <TableCell>
                        {row.status === 'paid' ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setReversingTarget(row);
                              setReverseReason('');
                            }}
                            className="h-7 text-[11px] gap-1 border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300 dark:hover:bg-rose-950/50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {t('s4.dualTrack.admin.reverseCommissionBtn', {
                              defaultValue: 'Reverse Commission',
                            })}
                          </Button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {t('s4.dualTrack.admin.reversedLabel', { defaultValue: 'Reversed' })}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Reverse Commission Confirm Dialog */}
      <Dialog
        open={Boolean(reversingTarget)}
        onOpenChange={(open) => {
          if (!open && !reversingBusy) {
            setReversingTarget(null);
            setReverseReason('');
          }
        }}
      >
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-5 h-5" />
              {t('s4.dualTrack.admin.reverseDialogTitle', {
                defaultValue: 'Confirm Commission Clawback',
              })}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {t('s4.dualTrack.admin.reverseDialogDesc', {
                defaultValue:
                  'This will mark the commission as reversed and claw back up to {{coins}} Coins from the agency owner wallet.',
                coins: Number(reversingTarget?.commissionCoins || 0).toLocaleString(locale),
              })}
            </DialogDescription>
          </DialogHeader>

          {reversingTarget && (
            <form onSubmit={handleConfirmReverse} className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.admin.colRecipient', { defaultValue: 'Agency / Owner' })}:
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {reversingTarget.recipientName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.admin.colCounterparty', { defaultValue: 'Client / Referred' })}:
                  </span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {reversingTarget.counterpartyName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.admin.colCommission', { defaultValue: 'Commission' })}:
                  </span>
                  <span className="font-bold text-rose-600 dark:text-rose-300">
                    {reversingTarget.commissionCoins.toLocaleString(locale)}{' '}
                    {t('s4.dualTrack.admin.coinsShort', { defaultValue: 'Coins' })}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs text-slate-700 dark:text-slate-300">
                  {t('s4.dualTrack.admin.reverseReasonLabel', {
                    defaultValue: 'Audit Reason (Chargeback / Refund / Fraud)',
                  })}
                </Label>
                <Textarea
                  rows={3}
                  maxLength={300}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder={t('s4.dualTrack.admin.reverseReasonPlaceholder', {
                    defaultValue: 'Optional reason recorded in wallet & commission audit log...',
                  })}
                  className="dark:bg-slate-950 dark:border-slate-700"
                  disabled={reversingBusy}
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={reversingBusy}
                  onClick={() => {
                    setReversingTarget(null);
                    setReverseReason('');
                  }}
                >
                  {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button type="submit" variant="destructive" disabled={reversingBusy} className="gap-1.5">
                  {reversingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                  {t('s4.dualTrack.admin.confirmReverseBtn', {
                    defaultValue: 'Reverse & Claw Back',
                  })}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
