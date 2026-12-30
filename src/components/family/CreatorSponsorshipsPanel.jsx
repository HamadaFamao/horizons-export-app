import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Award,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Coins,
  ExternalLink,
  FileCheck2,
  Info,
  Loader2,
  Percent,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useCoinsOptional } from '@/contexts/CoinsContext';
import { listBusinessPages } from '@/lib/phase6Service';
import {
  approveSponsorshipBrief,
  cancelSponsorshipBrief,
  computeSponsorshipBreakdown,
  createCreatorSponsorshipBrief,
  creatorRespondSponsorshipBrief,
  creatorSubmitSponsorshipDeliverable,
  getMyClientDelegations,
  getMySponsorshipBriefs,
  hasAdAgencyTrack,
} from '@/lib/dualTrackAgency';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import CelebrityAdEligibilityPanel from './CelebrityAdEligibilityPanel';

const DELIVERABLE_TYPES = [
  'post',
  'video_moment',
  'live_mention',
  'voice_room_host',
  'custom',
];

const BUDGET_PRESETS = [5000, 15000, 30000, 50000];

const BRIEF_STATUS_CLASSES = {
  pending_creator:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200',
  active_escrow:
    'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200',
  deliverable_submitted:
    'border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-200',
  completed:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
  declined:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
  cancelled:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  disputed:
    'border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-200',
};

export default function CreatorSponsorshipsPanel({
  myPages: myPagesProp = null,
  onCoinsChanged = null,
}) {
  const { user, family } = useAuth();
  const { fetchWalletData } = useCoinsOptional();
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [policy, setPolicy] = useState({
    platform_fee_pct: 15,
    min_budget_coins: 5000,
    max_agency_split_pct: 50,
  });
  const [myAgency, setMyAgency] = useState(null);
  const [delegatedAgencies, setDelegatedAgencies] = useState([]);
  const [briefs, setBriefs] = useState([]);
  const [ownPages, setOwnPages] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');

  // Create offer form state
  const [selectedAgencyId, setSelectedAgencyId] = useState('');
  const [creatorProfileId, setCreatorProfileId] = useState('');
  const [title, setTitle] = useState('');
  const [deliverableType, setDeliverableType] = useState('post');
  const [deliverableDetails, setDeliverableDetails] = useState('');
  const [agreedBudgetCoins, setAgreedBudgetCoins] = useState('10000');
  const [agencySplitPct, setAgencySplitPct] = useState('10');
  const [businessPageId, setBusinessPageId] = useState('');
  const [creating, setCreating] = useState(false);

  // Per-brief creator/advertiser inline action inputs
  const [creatorNotesById, setCreatorNotesById] = useState({});
  const [proofUrlsById, setProofUrlsById] = useState({});
  const [proofNotesById, setProofNotesById] = useState({});
  const [busyKey, setBusyKey] = useState('');

  const resolvedPages = useMemo(
    () => (Array.isArray(myPagesProp) ? myPagesProp : ownPages),
    [myPagesProp, ownPages]
  );

  const loadData = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);
      setLoadError('');
      try {
        const [briefsRes, delRes, pagesRes] = await Promise.all([
          getMySponsorshipBriefs(),
          getMyClientDelegations().catch(() => null),
          !Array.isArray(myPagesProp) && user?.id
            ? listBusinessPages({ ownerId: user.id, limit: 30 }).catch(() => [])
            : Promise.resolve(null),
        ]);

        if (briefsRes?.policy) {
          setPolicy({
            platform_fee_pct: Number(briefsRes.policy.platform_fee_pct ?? 15),
            min_budget_coins: Number(briefsRes.policy.min_budget_coins ?? 5000),
            max_agency_split_pct: Number(briefsRes.policy.max_agency_split_pct ?? 50),
          });
        }
        setMyAgency(briefsRes?.my_agency || null);
        setBriefs(Array.isArray(briefsRes?.briefs) ? briefsRes.briefs : []);

        const activeDels = Array.isArray(delRes?.delegations)
          ? delRes.delegations.filter((d) => d.status === 'active' && d.agency_id)
          : [];
        setDelegatedAgencies(
          activeDels.map((d) => ({
            id: d.agency_id,
            name: d.agency?.name || d.agency_id,
            agency_type: d.agency?.agency_type || 'ad_agency',
            supports_ad_agency: true,
            source: 'delegation',
          }))
        );

        if (Array.isArray(pagesRes)) {
          setOwnPages(pagesRes.filter((p) => p.is_active !== false));
        }
      } catch (err) {
        setLoadError(
          err?.message ||
            t('phase21.sponsorships.loadFailed', {
              defaultValue: 'Could not load influencer sponsorships.',
            })
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [myPagesProp, t, user?.id]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  const eligibleAgencies = useMemo(() => {
    const list = [];
    const seen = new Set();
    if (myAgency?.id && hasAdAgencyTrack(myAgency)) {
      seen.add(myAgency.id);
      list.push({
        id: myAgency.id,
        name: myAgency.name,
        agency_type: myAgency.agency_type,
        supports_ad_agency: true,
        source: 'my_agency',
      });
    }
    for (const delAg of delegatedAgencies) {
      if (delAg.id && !seen.has(delAg.id)) {
        seen.add(delAg.id);
        list.push(delAg);
      }
    }
    return list;
  }, [myAgency, delegatedAgencies]);

  useEffect(() => {
    if (eligibleAgencies.length === 0) {
      setSelectedAgencyId('');
      return;
    }
    setSelectedAgencyId((prev) =>
      eligibleAgencies.some((a) => a.id === prev) ? prev : eligibleAgencies[0].id
    );
  }, [eligibleAgencies]);

  const rosterCreators = useMemo(() => {
    const roster = Array.isArray(myAgency?.roster) ? myAgency.roster : [];
    return roster.filter(
      (member) => !user?.id || String(member.user_id) !== String(user.id)
    );
  }, [myAgency?.roster, user?.id]);

  const syncWalletAndReload = useCallback(async () => {
    await Promise.all([
      loadData({ silent: true }),
      fetchWalletData?.(),
      onCoinsChanged?.(),
    ]);
  }, [loadData, fetchWalletData, onCoinsChanged]);

  const minBudgetCoins = Math.max(1000, Number(policy.min_budget_coins || 5000));
  const platformFeePct = Number(policy.platform_fee_pct ?? 15);
  const maxAgencySplitPct = Math.min(50, Math.max(0, Number(policy.max_agency_split_pct ?? 50)));

  const breakdown = useMemo(
    () =>
      computeSponsorshipBreakdown(
        Number(agreedBudgetCoins || 0),
        platformFeePct,
        Math.min(maxAgencySplitPct, Math.max(0, Number(agencySplitPct || 0)))
      ),
    [agreedBudgetCoins, platformFeePct, agencySplitPct, maxAgencySplitPct]
  );

  const mapSponsorshipError = (err) => {
    const code = err?.code;
    if (code === 'invalid_creator_profile_id' || code === 'creator_not_found') {
      return t('phase21.sponsorships.errCreatorNotFound', {
        defaultValue: 'No active creator profile was found for that Profile ID.',
      });
    }
    if (code === 'cannot_sponsor_self') {
      return t('phase21.sponsorships.errCannotSponsorSelf', {
        defaultValue: 'You cannot send a sponsorship offer to your own profile.',
      });
    }
    if (code === 'agency_ad_capability_required') {
      return t('phase21.sponsorships.errAgencyCapabilityRequired', {
        defaultValue: 'This agency must be an Advertising or Full-Service agency to sponsor creators.',
      });
    }
    if (code === 'below_min_sponsorship_budget') {
      return t('phase21.sponsorships.errBelowMinBudget', {
        min: (err?.minBudgetCoins || minBudgetCoins).toLocaleString(locale),
        defaultValue: 'Minimum negotiated sponsorship budget is {{min}} Coins.',
      });
    }
    if (code === 'insufficient_coins') {
      return t('phase21.sponsorships.errInsufficientCoins', {
        required: Number(err?.requiredCoins || breakdown.budgetCoins).toLocaleString(locale),
        defaultValue: 'Insufficient Coins balance (required {{required}} Coins).',
      });
    }
    if (code === 'invalid_brief_title') {
      return t('phase21.sponsorships.errInvalidTitle', {
        defaultValue: 'Title must be between 3 and 120 characters.',
      });
    }
    if (code === 'invalid_deliverable_details') {
      return t('phase21.sponsorships.errInvalidDetails', {
        defaultValue: 'Please describe the deliverable scope (at least 10 characters).',
      });
    }
    if (code === 'deliverable_proof_required') {
      return t('phase21.sponsorships.errProofRequired', {
        defaultValue: 'Provide a deliverable link or proof reference before submitting.',
      });
    }
    return err?.message || t('phase21.sponsorships.actionFailed', { defaultValue: 'Action failed.' });
  };

  const handleCreateOffer = async (e) => {
    e.preventDefault();
    if (!selectedAgencyId || creating) return;
    if (!creatorProfileId.trim()) {
      toast({
        title: t('phase21.sponsorships.creatorIdRequired', {
          defaultValue: 'Enter or pick a Creator Profile ID',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (title.trim().length < 3) {
      toast({
        title: t('phase21.sponsorships.errInvalidTitle', {
          defaultValue: 'Title must be between 3 and 120 characters.',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (deliverableDetails.trim().length < 10) {
      toast({
        title: t('phase21.sponsorships.errInvalidDetails', {
          defaultValue: 'Please describe the deliverable scope (at least 10 characters).',
        }),
        variant: 'destructive',
      });
      return;
    }
    if (breakdown.budgetCoins < minBudgetCoins) {
      toast({
        title: t('phase21.sponsorships.errBelowMinBudget', {
          min: minBudgetCoins.toLocaleString(locale),
          defaultValue: 'Minimum negotiated sponsorship budget is {{min}} Coins.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setCreating(true);
    try {
      const res = await createCreatorSponsorshipBrief({
        agencyId: selectedAgencyId,
        creatorProfileId: creatorProfileId.trim(),
        title: title.trim(),
        deliverableDetails: deliverableDetails.trim(),
        deliverableType,
        agreedBudgetCoins: breakdown.budgetCoins,
        agencySplitPct: breakdown.agencySplitPct,
        businessPageId: businessPageId || null,
      });
      toast({
        title: t('phase21.sponsorships.offerSentTitle', {
          defaultValue: 'Sponsorship Offer Sent & Escrowed',
        }),
        description: t('phase21.sponsorships.offerSentDesc', {
          code: res?.brief_code || '',
          creatorCoins: Number(res?.creator_coins ?? breakdown.creatorCoins).toLocaleString(locale),
          defaultValue:
            'Offer #{{code}} sent for creator acceptance ({{creatorCoins}} Coins net to creator). 100% refunded if declined.',
        }),
      });
      setTitle('');
      setDeliverableDetails('');
      setCreatorProfileId('');
      await syncWalletAndReload();
    } catch (err) {
      toast({
        title: t('phase21.sponsorships.offerCreateFailed', {
          defaultValue: 'Could not send sponsorship offer',
        }),
        description: mapSponsorshipError(err),
        variant: 'destructive',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleCreatorRespond = async (briefId, decision) => {
    const key = `${briefId}:${decision}`;
    setBusyKey(key);
    try {
      await creatorRespondSponsorshipBrief({
        briefId,
        decision,
        note: creatorNotesById[briefId] || null,
      });
      toast({
        title:
          decision === 'accept'
            ? t('phase21.sponsorships.acceptedToastTitle', {
                defaultValue: 'Sponsorship Accepted — Escrow Active',
              })
            : t('phase21.sponsorships.declinedToastTitle', {
                defaultValue: 'Offer Declined & Refunded',
              }),
      });
      await syncWalletAndReload();
    } catch (err) {
      toast({
        title: t('phase21.sponsorships.actionFailed', { defaultValue: 'Action failed.' }),
        description: mapSponsorshipError(err),
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleSubmitDeliverable = async (briefId) => {
    const proofUrl = String(proofUrlsById[briefId] || '').trim();
    if (proofUrl.length < 3) {
      toast({
        title: t('phase21.sponsorships.errProofRequired', {
          defaultValue: 'Provide a deliverable link or proof reference before submitting.',
        }),
        variant: 'destructive',
      });
      return;
    }
    const key = `${briefId}:submit`;
    setBusyKey(key);
    try {
      await creatorSubmitSponsorshipDeliverable({
        briefId,
        deliverableUrl: proofUrl,
        deliverableNote: proofNotesById[briefId] || null,
      });
      toast({
        title: t('phase21.sponsorships.deliverableSubmittedToast', {
          defaultValue: 'Deliverable Submitted for Approval',
        }),
      });
      await syncWalletAndReload();
    } catch (err) {
      toast({
        title: t('phase21.sponsorships.actionFailed', { defaultValue: 'Action failed.' }),
        description: mapSponsorshipError(err),
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleApproveBrief = async (brief) => {
    const key = `${brief.id}:approve`;
    setBusyKey(key);
    try {
      const res = await approveSponsorshipBrief(brief.id);
      toast({
        title: t('phase21.sponsorships.approvedToastTitle', {
          defaultValue: 'Sponsorship Approved & Paid Out',
        }),
        description: t('phase21.sponsorships.approvedToastDesc', {
          creatorCoins: Number(res?.creator_coins ?? brief.creator_coins ?? 0).toLocaleString(locale),
          agencyCoins: Number(res?.agency_coins ?? brief.agency_coins ?? 0).toLocaleString(locale),
          defaultValue:
            'Released {{creatorCoins}} Coins to creator and {{agencyCoins}} Coins agency share.',
        }),
      });
      await syncWalletAndReload();
    } catch (err) {
      toast({
        title: t('phase21.sponsorships.actionFailed', { defaultValue: 'Action failed.' }),
        description: mapSponsorshipError(err),
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const handleCancelBrief = async (briefId) => {
    const key = `${briefId}:cancel`;
    setBusyKey(key);
    try {
      await cancelSponsorshipBrief(briefId);
      toast({
        title: t('phase21.sponsorships.cancelledToastTitle', {
          defaultValue: 'Offer Cancelled — 100% Refunded',
        }),
      });
      await syncWalletAndReload();
    } catch (err) {
      toast({
        title: t('phase21.sponsorships.actionFailed', { defaultValue: 'Action failed.' }),
        description: mapSponsorshipError(err),
        variant: 'destructive',
      });
    } finally {
      setBusyKey('');
    }
  };

  const formatDeliverableType = (type) => {
    if (type === 'post') return t('phase21.sponsorships.typePost', { defaultValue: 'Sponsored Post' });
    if (type === 'video_moment') {
      return t('phase21.sponsorships.typeVideoMoment', { defaultValue: 'Video Moment / Reel' });
    }
    if (type === 'live_mention') {
      return t('phase21.sponsorships.typeLiveMention', { defaultValue: 'Live Broadcast Mention' });
    }
    if (type === 'voice_room_host') {
      return t('phase21.sponsorships.typeVoiceRoomHost', { defaultValue: 'Voice Room Hosting' });
    }
    return t('phase21.sponsorships.typeCustom', { defaultValue: 'Custom Deliverable' });
  };

  const formatBriefStatus = (status) => {
    if (status === 'pending_creator') {
      return t('phase21.sponsorships.statusPendingCreator', { defaultValue: 'Awaiting Creator Consent' });
    }
    if (status === 'active_escrow') {
      return t('phase21.sponsorships.statusActiveEscrow', { defaultValue: 'Escrow Active' });
    }
    if (status === 'deliverable_submitted') {
      return t('phase21.sponsorships.statusDeliverableSubmitted', {
        defaultValue: 'Deliverable Submitted',
      });
    }
    if (status === 'completed') {
      return t('phase21.sponsorships.statusCompleted', { defaultValue: 'Completed & Paid' });
    }
    if (status === 'declined') {
      return t('phase21.sponsorships.statusDeclined', { defaultValue: 'Declined (Refunded)' });
    }
    if (status === 'cancelled') {
      return t('phase21.sponsorships.statusCancelled', { defaultValue: 'Cancelled (Refunded)' });
    }
    return status;
  };

  const filteredBriefs = useMemo(() => {
    if (statusFilter === 'all') return briefs;
    if (statusFilter === 'action') {
      return briefs.filter((b) =>
        ['pending_creator', 'active_escrow', 'deliverable_submitted'].includes(b.status)
      );
    }
    return briefs.filter((b) => b.status === statusFilter);
  }, [briefs, statusFilter]);

  const isCurrentUserAgencyLeader = Boolean(
    myAgency?.id && family?.id === myAgency.id && family?.isLeader
  );

  if (loading && briefs.length === 0 && !myAgency) {
    return (
      <div
        dir={dir}
        className="rounded-2xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900 flex items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-300"
      >
        <Loader2 className="h-4 w-4 animate-spin text-purple-500" />
        <span>
          {t('phase21.sponsorships.loading', {
            defaultValue: 'Loading influencer sponsorships workspace...',
          })}
        </span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        dir={dir}
        className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => loadData()}>
          <RefreshCw className="h-3.5 w-3.5 me-1.5" />
          {t('phase21.sponsorships.retryBtn', { defaultValue: 'Retry' })}
        </Button>
      </div>
    );
  }

  return (
    <div dir={dir} className="space-y-5 text-xs">
      {/* Celebrity Auto-Nomination & Video-Ad Collaboration Invites */}
      <CelebrityAdEligibilityPanel />

      {/* Policy Summary Banner */}
      <div className="rounded-2xl border border-purple-200 bg-gradient-to-br from-purple-50 via-amber-50/60 to-white p-4 dark:border-purple-500/30 dark:from-purple-950/40 dark:via-amber-950/20 dark:to-slate-900 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-purple-100 border border-purple-200 dark:bg-purple-500/20 dark:border-purple-500/30 flex items-center justify-center shrink-0">
              <Award className="h-5 w-5 text-purple-600 dark:text-purple-300" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t('phase21.sponsorships.headerTitle', {
                  defaultValue: 'Variable-Price Influencer Sponsorships',
                })}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                {t('phase21.sponsorships.headerSubtitle', {
                  defaultValue:
                    'No fixed rates — negotiate each deal openly based on deliverable scope, Career Honor Rank, and audience impact.',
                })}
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => loadData({ silent: true })}
            disabled={refreshing}
            className="shrink-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            {t('phase21.sponsorships.refreshBtn', { defaultValue: 'Refresh' })}
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="rounded-xl border border-slate-200/80 bg-white/80 dark:border-slate-800 dark:bg-slate-950/70 p-2.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <Sparkles className="h-3.5 w-3.5 text-amber-500 shrink-0" />
              <span>{t('phase21.sponsorships.policyNoFixedTitle', { defaultValue: 'No Fixed Rates' })}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              {t('phase21.sponsorships.policyNoFixedDesc', {
                min: minBudgetCoins.toLocaleString(locale),
                defaultValue: 'Agreed per deliverable ({{min}}+ Coins) by Honor Rank & impact.',
              })}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white/80 dark:border-slate-800 dark:bg-slate-950/70 p-2.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <Coins className="h-3.5 w-3.5 text-purple-500 shrink-0" />
              <span>
                {t('phase21.sponsorships.policyFeeTitle', {
                  fee: platformFeePct,
                  defaultValue: 'Fixed {{fee}}% FAMO Fee',
                })}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              {t('phase21.sponsorships.policyFeeDesc', {
                fee: platformFeePct,
                defaultValue: 'Transparent {{fee}}% platform fee on payout.',
              })}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white/80 dark:border-slate-800 dark:bg-slate-950/70 p-2.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <Percent className="h-3.5 w-3.5 text-sky-500 shrink-0" />
              <span>
                {t('phase21.sponsorships.policySplitTitle', {
                  max: maxAgencySplitPct,
                  defaultValue: 'Flexible Split (0%–{{max}}%)',
                })}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              {t('phase21.sponsorships.policySplitDesc', {
                defaultValue: 'Creator & Agency agree the net pool split up front.',
              })}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white/80 dark:border-slate-800 dark:bg-slate-950/70 p-2.5">
            <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>
                {t('phase21.sponsorships.policyConsentTitle', {
                  defaultValue: 'Explicit Creator Consent',
                })}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              {t('phase21.sponsorships.policyConsentDesc', {
                defaultValue: 'Creator must explicitly accept terms before escrow locks work.',
              })}
            </p>
          </div>
        </div>
      </div>

      {/* Create Offer Form (Agency with supports_ad_agency or Client with active delegated agency) */}
      {eligibleAgencies.length > 0 ? (
        <form
          onSubmit={handleCreateOffer}
          className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Send className="h-4 w-4 text-purple-500" />
              {t('phase21.sponsorships.createOfferTitle', {
                defaultValue: 'Send Variable-Price Sponsorship Offer',
              })}
            </h4>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
              <Award className="h-3 w-3" />
              {t('phase21.sponsorships.honorRankPricingHint', {
                defaultValue: 'Honor Rank & Impact Based',
              })}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('phase21.sponsorships.agencyLabel', { defaultValue: 'Sponsoring Agency *' })}
              </label>
              <select
                value={selectedAgencyId}
                onChange={(e) => setSelectedAgencyId(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                {eligibleAgencies.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('phase21.sponsorships.creatorProfileIdLabel', {
                  defaultValue: 'Creator Profile ID *',
                })}
              </label>
              <Input
                type="number"
                min="1"
                value={creatorProfileId}
                onChange={(e) => setCreatorProfileId(e.target.value)}
                placeholder={t('phase21.sponsorships.creatorProfileIdPlaceholder', {
                  defaultValue: 'Enter Creator Profile ID (e.g. 10240)',
                })}
                className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                required
              />
            </div>
          </div>

          {/* Quick Pick from Agency Roster */}
          {rosterCreators.length > 0 && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                <Users className="h-3.5 w-3.5 text-purple-500" />
                <span>
                  {t('phase21.sponsorships.rosterQuickPickLabel', {
                    defaultValue: 'Quick Pick from Agency Roster (with Career Honor Rank):',
                  })}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {rosterCreators.map((member) => {
                  const selected = String(creatorProfileId) === String(member.profile_id);
                  return (
                    <button
                      key={member.user_id || member.profile_id}
                      type="button"
                      onClick={() => setCreatorProfileId(String(member.profile_id || ''))}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                        selected
                          ? 'border-purple-500 bg-purple-50 text-purple-900 ring-1 ring-purple-400/40 dark:border-purple-400 dark:bg-purple-500/20 dark:text-purple-100'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="font-semibold">{member.name}</span>
                      {member.verified ? (
                        <BadgeCheck className="h-3.5 w-3.5 text-sky-500 shrink-0" />
                      ) : null}
                      <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        #{member.profile_id}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                        <Award className="h-2.5 w-2.5" />
                        {member.honor_rank || 'standard'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('phase21.sponsorships.offerTitleLabel', { defaultValue: 'Offer Title *' })}
              </label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value.slice(0, 120))}
                placeholder={t('phase21.sponsorships.offerTitlePlaceholder', {
                  defaultValue: 'e.g. Weekend Product Launch Mention',
                })}
                className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('phase21.sponsorships.deliverableTypeLabel', {
                  defaultValue: 'Deliverable Type *',
                })}
              </label>
              <select
                value={deliverableType}
                onChange={(e) => setDeliverableType(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                {DELIVERABLE_TYPES.map((dt) => (
                  <option key={dt} value={dt}>
                    {formatDeliverableType(dt)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('phase21.sponsorships.deliverableScopeLabel', {
                defaultValue: 'Deliverable Scope & Requirements *',
              })}
            </label>
            <Textarea
              rows={3}
              value={deliverableDetails}
              onChange={(e) => setDeliverableDetails(e.target.value)}
              placeholder={t('phase21.sponsorships.deliverableScopePlaceholder', {
                defaultValue:
                  'Describe talking points, duration, hashtags, Business Page shoutout, and timeline...',
              })}
              className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              required
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('phase21.sponsorships.budgetLabel', {
                  min: minBudgetCoins.toLocaleString(locale),
                  defaultValue: 'Agreed Gross Budget (Coins >= {{min}}) *',
                })}
              </label>
              <Input
                type="number"
                min={minBudgetCoins}
                step="100"
                value={agreedBudgetCoins}
                onChange={(e) => setAgreedBudgetCoins(e.target.value)}
                className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                required
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {BUDGET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setAgreedBudgetCoins(String(preset))}
                    className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                      Number(agreedBudgetCoins) === preset
                        ? 'border-purple-500 bg-purple-50 text-purple-800 dark:border-purple-400 dark:bg-purple-500/20 dark:text-purple-200'
                        : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {preset.toLocaleString(locale)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('phase21.sponsorships.agencySplitLabel', {
                  pct: breakdown.agencySplitPct,
                  max: maxAgencySplitPct,
                  defaultValue: 'Agency Split ({{pct}}% of net, max {{max}}%)',
                })}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min="0"
                  max={maxAgencySplitPct}
                  step="1"
                  value={breakdown.agencySplitPct}
                  onChange={(e) => setAgencySplitPct(e.target.value)}
                  className="flex-1 accent-purple-600"
                />
                <Input
                  type="number"
                  min="0"
                  max={maxAgencySplitPct}
                  step="0.5"
                  value={agencySplitPct}
                  onChange={(e) => setAgencySplitPct(e.target.value)}
                  className="w-20 h-9 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('phase21.sponsorships.businessPageOptionalLabel', {
                  defaultValue: 'Business Page (Optional)',
                })}
              </label>
              <select
                value={businessPageId}
                onChange={(e) => setBusinessPageId(e.target.value)}
                className="w-full h-10 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">
                  {t('phase21.sponsorships.noBusinessPageOption', {
                    defaultValue: 'No specific Business Page',
                  })}
                </option>
                {resolvedPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Live Breakdown Card */}
          <div className="rounded-xl border border-purple-200/80 bg-purple-50/50 p-3 dark:border-purple-500/25 dark:bg-purple-950/20">
            <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 mb-2 flex items-center gap-1.5">
              <Coins className="h-3.5 w-3.5 text-amber-500" />
              <span>
                {t('phase21.sponsorships.liveBreakdownHeading', {
                  defaultValue: 'Live Payout & Escrow Breakdown',
                })}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-2.5">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                  {t('phase21.sponsorships.colGross', { defaultValue: 'Gross Escrow' })}
                </span>
                <strong className="text-slate-900 dark:text-slate-100">
                  {breakdown.budgetCoins.toLocaleString(locale)}
                </strong>
              </div>
              <div className="rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-2.5">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                  {t('phase21.sponsorships.colPlatformFee', {
                    pct: breakdown.platformFeePct,
                    defaultValue: '{{pct}}% FAMO Fee',
                  })}
                </span>
                <strong className="text-purple-700 dark:text-purple-300">
                  {breakdown.platformFeeCoins.toLocaleString(locale)}
                </strong>
              </div>
              <div className="rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 p-2.5">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                  {t('phase21.sponsorships.colAgencyShare', {
                    pct: breakdown.agencySplitPct,
                    defaultValue: 'Agency ({{pct}}%)',
                  })}
                </span>
                <strong className="text-amber-700 dark:text-amber-300">
                  {breakdown.agencyCoins.toLocaleString(locale)}
                </strong>
              </div>
              <div className="rounded-lg bg-white/90 dark:bg-slate-900/90 border border-emerald-200 dark:border-emerald-500/30 p-2.5">
                <span className="text-[10px] text-emerald-700 dark:text-emerald-300 block">
                  {t('phase21.sponsorships.colCreatorNet', { defaultValue: 'Creator Net Payout' })}
                </span>
                <strong className="text-emerald-700 dark:text-emerald-300">
                  {breakdown.creatorCoins.toLocaleString(locale)}
                </strong>
              </div>
            </div>
          </div>

          <Button
            type="submit"
            disabled={creating || breakdown.budgetCoins < minBudgetCoins}
            className="w-full sm:w-auto bg-gradient-to-r from-purple-600 to-amber-500 hover:opacity-95 text-white font-bold"
          >
            {creating ? (
              <Loader2 className="h-4 w-4 animate-spin me-2" />
            ) : (
              <Send className="h-4 w-4 me-2" />
            )}
            {t('phase21.sponsorships.sendOfferBtn', {
              coins: breakdown.budgetCoins.toLocaleString(locale),
              defaultValue: 'Escrow {{coins}} Coins & Send Offer',
            })}
          </Button>
        </form>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/60 flex items-start gap-2.5 text-slate-600 dark:text-slate-300">
          <Info className="h-4 w-4 text-purple-500 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed">
            {t('phase21.sponsorships.creatorOnlyNotice', {
              defaultValue:
                'To create new Sponsorship Offers, operate a Hybrid or Advertising Agency (or authorize one via Agencies & Promo Cards). Incoming creator offers sent to you appear below for explicit acceptance.',
            })}
          </p>
        </div>
      )}

      {/* Briefs List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t('phase21.sponsorships.briefsListTitle', {
              count: briefs.length,
              defaultValue: 'Sponsorship Briefs ({{count}})',
            })}
          </h4>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'all', label: t('phase21.sponsorships.filterAll', { defaultValue: 'All' }) },
              {
                id: 'action',
                label: t('phase21.sponsorships.filterActive', { defaultValue: 'In Progress' }),
              },
              {
                id: 'completed',
                label: t('phase21.sponsorships.filterCompleted', { defaultValue: 'Completed' }),
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  statusFilter === pill.id
                    ? 'border-purple-500 bg-purple-50 text-purple-800 dark:border-purple-400 dark:bg-purple-500/20 dark:text-purple-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        {filteredBriefs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            {t('phase21.sponsorships.emptyBriefs', {
              defaultValue: 'No sponsorship briefs in this view yet.',
            })}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredBriefs.map((b) => {
              const isCreator = Boolean(b.is_creator);
              const isAdvertiser = Boolean(b.is_advertiser);
              const canApprove =
                (b.status === 'deliverable_submitted' || b.status === 'active_escrow') &&
                (isAdvertiser || (isCurrentUserAgencyLeader && myAgency?.id === b.agency_id));
              const canCancel = b.status === 'pending_creator' && isAdvertiser;
              const isBusy = busyKey.startsWith(`${b.id}:`);

              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-3 shadow-sm"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-purple-800 dark:border-purple-500/30 dark:bg-purple-500/15 dark:text-purple-200">
                          #{b.brief_code}
                        </span>
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            BRIEF_STATUS_CLASSES[b.status] || BRIEF_STATUS_CLASSES.pending_creator
                          }`}
                        >
                          {formatBriefStatus(b.status)}
                        </span>
                        <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                          {formatDeliverableType(b.deliverable_type)}
                        </span>
                      </div>

                      <h5 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {b.title}
                      </h5>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <UserCheck className="h-3.5 w-3.5 text-purple-500" />
                          <strong>
                            {b.creator?.name ||
                              t('phase21.sponsorships.defaultCreatorLabel', { defaultValue: 'Creator' })}
                          </strong>
                          {b.creator?.verified ? (
                            <BadgeCheck className="h-3.5 w-3.5 text-sky-500" />
                          ) : null}
                          {b.creator?.profile_id ? (
                            <span className="font-mono">#{b.creator.profile_id}</span>
                          ) : null}
                        </span>

                        {b.creator_honor_rank ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200">
                            <Award className="h-3 w-3" />
                            {b.creator_honor_rank}
                          </span>
                        ) : null}

                        {b.agency_name ? (
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="h-3.5 w-3.5 text-slate-400" />
                            <span>{b.agency_name}</span>
                          </span>
                        ) : null}

                        {b.business_page?.name ? (
                          <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium">
                            <span>{b.business_page.name}</span>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <div className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        {Number(b.agreed_budget_coins || 0).toLocaleString(locale)}{' '}
                        {t('phase21.sponsorships.coinsUnit', { defaultValue: 'Coins' })}
                      </div>
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                        {t('phase21.sponsorships.creatorReceivesBadge', {
                          coins: Number(b.creator_coins || 0).toLocaleString(locale),
                          defaultValue: 'Creator net: {{coins}} Coins',
                        })}
                      </div>
                    </div>
                  </div>

                  <p className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 p-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {b.deliverable_details}
                  </p>

                  {/* Breakdown Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 px-2.5 py-1.5">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t('phase21.sponsorships.colGross', { defaultValue: 'Gross Escrow' })}
                      </span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {Number(b.agreed_budget_coins || 0).toLocaleString(locale)}
                      </strong>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 px-2.5 py-1.5">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t('phase21.sponsorships.colPlatformFee', {
                          pct: Number(b.platform_fee_pct ?? 15),
                          defaultValue: '{{pct}}% FAMO Fee',
                        })}
                      </span>
                      <strong className="text-purple-700 dark:text-purple-300">
                        {Number(b.platform_fee_coins || 0).toLocaleString(locale)}
                      </strong>
                    </div>
                    <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 px-2.5 py-1.5">
                      <span className="text-slate-500 dark:text-slate-400 block">
                        {t('phase21.sponsorships.colAgencyShare', {
                          pct: Number(b.agency_split_pct ?? 0),
                          defaultValue: 'Agency ({{pct}}%)',
                        })}
                      </span>
                      <strong className="text-amber-700 dark:text-amber-300">
                        {Number(b.agency_coins || 0).toLocaleString(locale)}
                      </strong>
                    </div>
                    <div className="rounded-lg border border-emerald-200/80 dark:border-emerald-500/30 px-2.5 py-1.5">
                      <span className="text-emerald-700 dark:text-emerald-300 block">
                        {t('phase21.sponsorships.colCreatorNet', { defaultValue: 'Creator Net Payout' })}
                      </span>
                      <strong className="text-emerald-700 dark:text-emerald-300">
                        {Number(b.creator_coins || 0).toLocaleString(locale)}
                      </strong>
                    </div>
                  </div>

                  {b.creator_note ? (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      <strong className="text-slate-700 dark:text-slate-300">
                        {t('phase21.sponsorships.creatorNoteLabel', { defaultValue: 'Creator note:' })}{' '}
                      </strong>
                      {b.creator_note}
                    </div>
                  ) : null}

                  {b.deliverable_url ? (
                    <div className="rounded-xl border border-purple-200/80 bg-purple-50/50 dark:border-purple-500/25 dark:bg-purple-950/20 p-2.5 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                          <FileCheck2 className="h-3.5 w-3.5" />
                          {t('phase21.sponsorships.submittedProofLabel', {
                            defaultValue: 'Submitted Deliverable Proof',
                          })}
                        </span>
                        <a
                          href={b.deliverable_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-sky-700 dark:text-sky-300 underline break-all"
                        >
                          <span>{b.deliverable_url}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      </div>
                      {b.deliverable_note ? (
                        <p className="text-[11px] text-slate-600 dark:text-slate-300">
                          {b.deliverable_note}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Role-Based Actions */}
                  {isCreator && b.status === 'pending_creator' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/60 dark:border-amber-500/30 dark:bg-amber-950/25 p-3 space-y-2.5">
                      <p className="text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                        {t('phase21.sponsorships.consentPrompt', {
                          coins: Number(b.creator_coins || 0).toLocaleString(locale),
                          defaultValue:
                            'Review terms carefully: accepting locks escrow and confirms your {{coins}} Coins net payout upon deliverable approval.',
                        })}
                      </p>
                      <Input
                        value={creatorNotesById[b.id] || ''}
                        onChange={(e) =>
                          setCreatorNotesById((prev) => ({ ...prev, [b.id]: e.target.value }))
                        }
                        placeholder={t('phase21.sponsorships.optionalResponseNote', {
                          defaultValue: 'Optional note for advertiser/agency...',
                        })}
                        className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 h-9 text-xs"
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleCreatorRespond(b.id, 'accept')}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          {busyKey === `${b.id}:accept` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 me-1.5" />
                          )}
                          {t('phase21.sponsorships.acceptTermsBtn', {
                            defaultValue: 'Accept Terms & Lock Escrow',
                          })}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleCreatorRespond(b.id, 'decline')}
                          className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          {busyKey === `${b.id}:decline` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 me-1.5" />
                          )}
                          {t('phase21.sponsorships.declineRefundBtn', {
                            defaultValue: 'Decline & Refund',
                          })}
                        </Button>
                      </div>
                    </div>
                  )}

                  {isCreator && b.status === 'active_escrow' && (
                    <div className="rounded-xl border border-sky-200 bg-sky-50/60 dark:border-sky-500/30 dark:bg-sky-950/25 p-3 space-y-2">
                      <div className="text-[11px] font-semibold text-sky-900 dark:text-sky-200">
                        {t('phase21.sponsorships.submitDeliverableHeading', {
                          defaultValue: 'Submit Completed Deliverable Proof',
                        })}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input
                          value={proofUrlsById[b.id] || ''}
                          onChange={(e) =>
                            setProofUrlsById((prev) => ({ ...prev, [b.id]: e.target.value }))
                          }
                          placeholder={t('phase21.sponsorships.proofUrlPlaceholder', {
                            defaultValue: 'Post / Moment / Room link or proof URL *',
                          })}
                          dir="ltr"
                          className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 h-9 text-xs"
                        />
                        <Input
                          value={proofNotesById[b.id] || ''}
                          onChange={(e) =>
                            setProofNotesById((prev) => ({ ...prev, [b.id]: e.target.value }))
                          }
                          placeholder={t('phase21.sponsorships.proofNotePlaceholder', {
                            defaultValue: 'Delivery summary (optional)',
                          })}
                          className="bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 h-9 text-xs"
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleSubmitDeliverable(b.id)}
                      >
                        {busyKey === `${b.id}:submit` ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                        ) : (
                          <FileCheck2 className="h-3.5 w-3.5 me-1.5" />
                        )}
                        {t('phase21.sponsorships.submitProofBtn', {
                          defaultValue: 'Submit Deliverable Proof',
                        })}
                      </Button>
                    </div>
                  )}

                  {(canCancel || canApprove) && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {canApprove && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleApproveBrief(b)}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                        >
                          {busyKey === `${b.id}:approve` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 me-1.5" />
                          )}
                          {t('phase21.sponsorships.approvePayoutBtn', {
                            defaultValue: 'Approve & Release Payout',
                          })}
                        </Button>
                      )}
                      {canCancel && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleCancelBrief(b.id)}
                          className="border-rose-300 text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          {busyKey === `${b.id}:cancel` ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 me-1.5" />
                          )}
                          {t('phase21.sponsorships.cancelRefundBtn', {
                            defaultValue: 'Cancel & 100% Refund',
                          })}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
