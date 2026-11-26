import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BarChart3,
  Building2,
  CheckCircle2,
  Coins,
  CreditCard,
  Eye,
  FileText,
  Info,
  Loader2,
  Lock,
  Megaphone,
  MousePointerClick,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  DEFAULT_DUAL_TRACK_CONFIG,
  clientPurchasePromoCard,
  clientRefundPromoCard,
  clientRespondDelegation,
  clientRevokeDelegation,
  computePromoCardAvailable,
  getMyClientDelegations,
} from '@/lib/dualTrackAgency';
import { AD_FORMATS } from '@/lib/phase6Service';
import DelegationInviteModal from '@/components/business/DelegationInviteModal';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';

const FALLBACK_PRESETS = [5000, 15000, 30000, 50000, 100000];
const ALL_FORMAT_IDS = ['promoted_post', 'promoted_room_live', 'banner', 'carousel_shelf'];

export default function ClientDelegationsPanel({
  myPages = [],
  liveCoins = 0,
  initialPageId = '',
  refreshTrigger = 0,
  onPendingCountChange = null,
  onCoinsChanged,
}) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en').startsWith('ar');
  const dir = i18n.dir();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [delegations, setDelegations] = useState([]);
  const [promoCards, setPromoCards] = useState([]);
  const [campaigns, setCampaigns] = useState([]);

  const [reviewDelegation, setReviewDelegation] = useState(null);
  const [quickBusyKey, setQuickBusyKey] = useState('');

  // Revoke confirmation modal state
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revoking, setRevoking] = useState(false);

  // Refund confirmation state
  const [refundTarget, setRefundTarget] = useState(null);
  const [refunding, setRefunding] = useState(false);

  // Buy Promo Card modal state
  const [buyCardDelegation, setBuyCardDelegation] = useState(null);
  const [cardAmountInput, setCardAmountInput] = useState('15000');
  const [cardPageId, setCardPageId] = useState('');
  const [allowedFormats, setAllowedFormats] = useState(ALL_FORMAT_IDS);
  const [objectiveNote, setObjectiveNote] = useState('');
  const [buyingCard, setBuyingCard] = useState(false);

  const presetAmounts = useMemo(() => {
    const raw = DEFAULT_DUAL_TRACK_CONFIG?.promo_card_presets_coins;
    return Array.isArray(raw) && raw.length > 0 ? raw : FALLBACK_PRESETS;
  }, []);

  const pendingCountCbRef = useRef(onPendingCountChange);
  pendingCountCbRef.current = onPendingCountChange;

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await getMyClientDelegations();
      const nextDelegations = Array.isArray(res?.delegations) ? res.delegations : [];
      const nextCards = Array.isArray(res?.promo_cards) ? res.promo_cards : [];
      const nextCampaigns = Array.isArray(res?.campaigns) ? res.campaigns : [];
      setDelegations(nextDelegations);
      setPromoCards(nextCards);
      setCampaigns(nextCampaigns);
      const pendingCount = nextDelegations.filter((d) => d.status === 'pending').length;
      pendingCountCbRef.current?.(pendingCount);
    } catch (err) {
      setLoadError(
        err?.message ||
          t('s4.dualTrack.loadClientDelegationsFailed', {
            defaultValue: 'Could not load your agency delegations.',
          })
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTrigger]);

  const pendingDelegations = useMemo(
    () => delegations.filter((d) => d.status === 'pending'),
    [delegations]
  );

  const activeDelegations = useMemo(
    () => delegations.filter((d) => d.status === 'active'),
    [delegations]
  );

  const formatLabels = useMemo(() => {
    const map = {};
    AD_FORMATS.forEach((f) => {
      map[f.id] = isAr ? f.labelAr : f.labelEn;
    });
    return map;
  }, [isAr]);

  const scopeLabels = useMemo(
    () => ({
      manage_campaigns: {
        label: t('s4.dualTrack.scopeShortCampaigns', { defaultValue: 'Campaigns' }),
        icon: Megaphone,
      },
      publish_posts: {
        label: t('s4.dualTrack.scopeShortPosts', { defaultValue: 'Publish Posts' }),
        icon: FileText,
      },
      view_analytics: {
        label: t('s4.dualTrack.scopeShortAnalytics', { defaultValue: 'Analytics' }),
        icon: BarChart3,
      },
    }),
    [t]
  );

  const handleQuickRespond = async (delegation, decision) => {
    const key = `${delegation.id}:${decision}`;
    setQuickBusyKey(key);
    try {
      await clientRespondDelegation({
        delegationId: delegation.id,
        decision,
        businessPageId: decision === 'accept' ? delegation.business_page_id || null : null,
        scopes: decision === 'accept' ? delegation.scopes || null : null,
      });
      toast({
        title:
          decision === 'accept'
            ? t('s4.dualTrack.delegationAcceptedTitle', { defaultValue: 'Agency Delegation Approved' })
            : t('s4.dualTrack.delegationDeclinedTitle', { defaultValue: 'Invitation Declined' }),
        description:
          decision === 'accept'
            ? t('s4.dualTrack.delegationAcceptedDesc', {
                agency: delegation.agency?.name || '',
                defaultValue: '{{agency}} is now authorized. You can fund Promo Cards or revoke access anytime.',
              })
            : t('s4.dualTrack.delegationDeclinedDesc', {
                agency: delegation.agency?.name || '',
                defaultValue: 'You declined the delegation invitation from {{agency}}.',
              }),
      });
      await loadData();
    } catch (err) {
      toast({
        title: t('s4.dualTrack.delegationRespondFailedTitle', {
          defaultValue: 'Could not update delegation',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setQuickBusyKey('');
    }
  };

  const openBuyCardDialog = (delegation) => {
    const boundPageId = delegation.business_page_id || delegation.business_page?.id || '';
    const hasInitialInPages = initialPageId && myPages.some((p) => p.id === initialPageId);
    setBuyCardDelegation(delegation);
    setCardAmountInput(String(presetAmounts[1] || presetAmounts[0] || 15000));
    setCardPageId(boundPageId || (hasInitialInPages ? initialPageId : ''));
    setAllowedFormats(ALL_FORMAT_IDS);
    setObjectiveNote('');
  };

  const parsedCardAmount = Math.floor(Number(cardAmountInput || 0));
  const isValidCardAmount = Number.isFinite(parsedCardAmount) && parsedCardAmount >= 1000 && parsedCardAmount <= 10000000;
  const hasEnoughCoinsForCard = isValidCardAmount && Number(liveCoins || 0) >= parsedCardAmount;

  const toggleAllowedFormat = (formatId) => {
    setAllowedFormats((prev) =>
      prev.includes(formatId)
        ? prev.length > 1
          ? prev.filter((id) => id !== formatId)
          : prev
        : [...prev, formatId]
    );
  };

  const handleBuyPromoCard = async (e) => {
    e.preventDefault();
    if (!buyCardDelegation || buyingCard) return;

    if (!isValidCardAmount) {
      toast({
        title: t('s4.dualTrack.invalidPromoCardAmountTitle', {
          defaultValue: 'Invalid Coin amount',
        }),
        description: t('s4.dualTrack.invalidPromoCardAmountDesc', {
          defaultValue: 'Minimum Promo Card allocation is 1,000 Coins.',
        }),
        variant: 'destructive',
      });
      return;
    }

    if (!hasEnoughCoinsForCard) {
      toast({
        title: t('s4.dualTrack.insufficientCoinsTitle', {
          defaultValue: 'Insufficient Wallet Coins',
        }),
        description: t('s4.dualTrack.insufficientCoinsDesc', {
          required: parsedCardAmount.toLocaleString(),
          available: Number(liveCoins || 0).toLocaleString(),
          defaultValue: 'You need {{required}} Coins (available: {{available}} Coins).',
        }),
        variant: 'destructive',
      });
      return;
    }

    setBuyingCard(true);
    try {
      const boundPageId = buyCardDelegation.business_page_id || buyCardDelegation.business_page?.id || '';
      const res = await clientPurchasePromoCard({
        delegationId: buyCardDelegation.id,
        totalCoins: parsedCardAmount,
        businessPageId: boundPageId || cardPageId || null,
        allowedFormats,
        objectiveNote: objectiveNote.trim() || null,
      });

      toast({
        title: t('s4.dualTrack.promoCardCreatedTitle', {
          defaultValue: 'Promo Card Funded',
        }),
        description: t('s4.dualTrack.promoCardCreatedDesc', {
          code: res?.card_code || '',
          coins: Number(res?.total_coins || parsedCardAmount).toLocaleString(),
          defaultValue: 'Card #{{code}} funded with {{coins}} Coins and ready for your agency.',
        }),
      });
      setBuyCardDelegation(null);
      await Promise.all([loadData(), onCoinsChanged?.()]);
    } catch (err) {
      const msg =
        err?.code === 'insufficient_coins'
          ? t('s4.dualTrack.insufficientCoinsDesc', {
              required: Number(err?.requiredCoins || parsedCardAmount).toLocaleString(),
              available: Number(liveCoins || 0).toLocaleString(),
              defaultValue: 'You need {{required}} Coins (available: {{available}} Coins).',
            })
          : err?.message;
      toast({
        title: t('s4.dualTrack.promoCardPurchaseFailed', {
          defaultValue: 'Could not fund Promo Card',
        }),
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setBuyingCard(false);
    }
  };

  const getDelegationRefundableTotal = useCallback(
    (delegationId) =>
      promoCards
        .filter((c) => c.delegation_id === delegationId && c.status === 'active')
        .reduce((sum, c) => sum + computePromoCardAvailable(c), 0),
    [promoCards]
  );

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || revoking) return;
    setRevoking(true);
    try {
      const res = await clientRevokeDelegation(revokeTarget.id);
      const refunded = Number(res?.refunded_coins || 0);
      toast({
        title: t('s4.dualTrack.delegationRevokedTitle', {
          defaultValue: 'Agency Delegation Revoked',
        }),
        description:
          refunded > 0
            ? t('s4.dualTrack.delegationRevokedRefundDesc', {
                coins: refunded.toLocaleString(),
                defaultValue: 'Access revoked immediately and {{coins}} unused Promo Card Coins refunded to your wallet.',
              })
            : t('s4.dualTrack.delegationRevokedNoRefundDesc', {
                defaultValue: 'Agency access has been revoked immediately.',
              }),
      });
      setRevokeTarget(null);
      await Promise.all([loadData(), onCoinsChanged?.()]);
    } catch (err) {
      toast({
        title: t('s4.dualTrack.revokeFailedTitle', {
          defaultValue: 'Could not revoke delegation',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setRevoking(false);
    }
  };

  const handleConfirmRefundCard = async () => {
    if (!refundTarget || refunding) return;
    setRefunding(true);
    try {
      const res = await clientRefundPromoCard(refundTarget.id);
      const refunded = Number(res?.refunded_coins || 0);
      toast({
        title: t('s4.dualTrack.cardRefundSuccessTitle', {
          defaultValue: 'Unused Coins Refunded',
        }),
        description: t('s4.dualTrack.cardRefundSuccessDesc', {
          code: refundTarget.card_code,
          coins: refunded.toLocaleString(),
          defaultValue: '{{coins}} Coins from #{{code}} returned to your wallet.',
        }),
      });
      setRefundTarget(null);
      await Promise.all([loadData(), onCoinsChanged?.()]);
    } catch (err) {
      toast({
        title: t('s4.dualTrack.cardRefundFailedTitle', {
          defaultValue: 'Could not refund Promo Card',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setRefunding(false);
    }
  };

  if (loading && delegations.length === 0 && promoCards.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-600 dark:text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-amber-500" />
        <span>
          {t('s4.dualTrack.loadingDelegationsPanel', {
            defaultValue: 'Loading advertising agencies & Promo Cards...',
          })}
        </span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 p-6 text-center space-y-3 text-xs text-rose-800 dark:text-rose-200">
        <AlertTriangle className="w-6 h-6 mx-auto text-rose-600 dark:text-rose-400" />
        <p>{loadError}</p>
        <Button type="button" size="sm" variant="outline" onClick={loadData}>
          <RefreshCw className="w-3.5 h-3.5 me-1.5" />
          {t('s4.dualTrack.retryBtn', { defaultValue: 'Retry' })}
        </Button>
      </div>
    );
  }

  const revokeRefundableCoins = revokeTarget ? getDelegationRefundableTotal(revokeTarget.id) : 0;
  const refundTargetAvailable = refundTarget ? computePromoCardAvailable(refundTarget) : 0;

  return (
    <div dir={dir} className="space-y-6 text-xs">
      {/* Client Protection Overview Banner */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-gradient-to-r from-emerald-50 via-sky-50 to-white dark:from-emerald-950/45 dark:via-sky-950/35 dark:to-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t('s4.dualTrack.clientHubHeaderTitle', {
                defaultValue: 'Agency Delegations & Locked Promo Cards',
              })}
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('s4.dualTrack.clientHubHeaderDesc', {
                defaultValue: 'Authorize vetted Advertising Agencies to run campaigns using locked Promo Cards at standard FAMO rates (0% markup). Your wallet and private account stay 100% isolated.',
              })}
            </p>
          </div>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={loadData}
          disabled={loading}
          className="shrink-0 border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`w-3.5 h-3.5 me-1.5 ${loading ? 'animate-spin' : ''}`} />
          {t('s4.dualTrack.refreshBtn', { defaultValue: 'Refresh' })}
        </Button>
      </div>

      {/* Section 1: Pending Delegation Requests */}
      {pendingDelegations.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>
                {t('s4.dualTrack.pendingRequestsHeading', {
                  count: pendingDelegations.length,
                  defaultValue: 'Pending Delegation Requests ({{count}})',
                })}
              </span>
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {pendingDelegations.map((d) => {
              const acceptBusy = quickBusyKey === `${d.id}:accept`;
              const declineBusy = quickBusyKey === `${d.id}:decline`;
              const anyBusy = Boolean(quickBusyKey);
              return (
                <div
                  key={d.id}
                  className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/25 p-4 space-y-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-400/30 overflow-hidden flex items-center justify-center shrink-0">
                      {d.agency?.logo_url ? (
                        <img
                          src={d.agency.logo_url}
                          alt={d.agency.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Megaphone className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {d.agency?.name || t('s4.dualTrack.unknownAgency', { defaultValue: 'Advertising Agency' })}
                        </span>
                        {d.agency?.agency_code && (
                          <span
                            dir="ltr"
                            className="rounded-full bg-slate-200/80 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-700 dark:text-slate-300"
                          >
                            {d.agency.agency_code}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/70 dark:bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-900 dark:text-amber-200">
                          {t('s4.dualTrack.pendingApprovalBadge', { defaultValue: 'Pending Review' })}
                        </span>
                        {d.business_page?.name && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 dark:bg-sky-500/20 px-2 py-0.5 text-[10px] font-medium text-sky-800 dark:text-sky-200">
                            <Building2 className="w-3 h-3" />
                            {d.business_page.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {d.note && (
                    <p className="rounded-xl border border-amber-200/80 dark:border-amber-500/20 bg-white/80 dark:bg-slate-900/60 px-3 py-2 text-[11px] text-slate-700 dark:text-slate-300">
                      {d.note}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      disabled={anyBusy}
                      onClick={() => setReviewDelegation(d)}
                      className="bg-slate-900 hover:bg-slate-800 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 font-semibold"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 me-1.5" />
                      {t('s4.dualTrack.reviewAndRespondBtn', { defaultValue: 'Review & Respond' })}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      disabled={anyBusy}
                      onClick={() => handleQuickRespond(d, 'accept')}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                    >
                      {acceptBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 me-1" />
                      )}
                      {t('s4.dualTrack.quickAcceptBtn', { defaultValue: 'Accept' })}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={anyBusy}
                      onClick={() => handleQuickRespond(d, 'decline')}
                      className="border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      {declineBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 me-1" />
                      )}
                      {t('s4.dualTrack.declineBtn', { defaultValue: 'Decline' })}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 2: Authorized Advertising Agencies */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          <span>
            {t('s4.dualTrack.authorizedAgenciesHeading', {
              count: activeDelegations.length,
              defaultValue: 'Authorized Advertising Agencies ({{count}})',
            })}
          </span>
        </h3>

        {activeDelegations.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center space-y-2">
            <Megaphone className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              {t('s4.dualTrack.noActiveAgenciesTitle', {
                defaultValue: 'No active advertising agencies delegated yet',
              })}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t('s4.dualTrack.noActiveAgenciesDesc', {
                defaultValue: 'When an Advertising Agency invites you to manage campaigns, you can review permissions here, fund locked Promo Cards, or revoke access in one click.',
              })}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeDelegations.map((d) => {
              const activeScopes = Object.entries(scopeLabels).filter(
                ([key]) => d.scopes?.[key] !== false
              );
              return (
                <div
                  key={d.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 overflow-hidden flex items-center justify-center shrink-0">
                      {d.agency?.logo_url ? (
                        <img
                          src={d.agency.logo_url}
                          alt={d.agency.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Megaphone className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                          {d.agency?.name}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          {t('s4.dualTrack.statusActive', { defaultValue: 'Active' })}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {d.agency?.agency_code && (
                          <span
                            dir="ltr"
                            className="rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-mono text-slate-700 dark:text-slate-300"
                          >
                            {d.agency.agency_code}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 px-2 py-0.5 text-[10px] font-medium text-sky-800 dark:text-sky-200">
                          <Building2 className="w-3 h-3" />
                          {d.business_page?.name ||
                            t('s4.dualTrack.allPagesBadge', { defaultValue: 'All Business Pages' })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Active Scope Badges */}
                  <div className="flex flex-wrap gap-1.5">
                    {activeScopes.map(([key, meta]) => {
                      const ScopeIcon = meta.icon;
                      return (
                        <span
                          key={key}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[10px] font-medium text-slate-700 dark:text-slate-300"
                        >
                          <ScopeIcon className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                          {meta.label}
                        </span>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => openBuyCardDialog(d)}
                      className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
                    >
                      <Coins className="w-3.5 h-3.5 me-1.5" />
                      {t('s4.dualTrack.fundPromoCardBtn', { defaultValue: 'Fund Promo Card' })}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setRevokeTarget(d)}
                      className="border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <RotateCcw className="w-3.5 h-3.5 me-1.5" />
                      {t('s4.dualTrack.revokeDelegationBtn', { defaultValue: 'Revoke Delegation' })}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: My Delegated Promo Cards */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-amber-500" />
          <span>
            {t('s4.dualTrack.myPromoCardsHeading', {
              count: promoCards.length,
              defaultValue: 'My Delegated Promo Cards ({{count}})',
            })}
          </span>
        </h3>

        {promoCards.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
            {t('s4.dualTrack.noPromoCardsYet', {
              defaultValue: 'No Promo Cards issued yet. Authorize an agency above and fund a locked Promo Card when you are ready to run ads.',
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {promoCards.map((card) => {
              const total = Number(card.total_coins || 0);
              const spent = Number(card.spent_coins || 0);
              const reserved = Number(card.reserved_coins || 0);
              const refunded = Number(card.refunded_coins || 0);
              const available = computePromoCardAvailable(card);
              const safeDenom = Math.max(1, total);
              const spentPct = Math.min(100, (spent / safeDenom) * 100);
              const reservedPct = Math.min(100 - spentPct, (reserved / safeDenom) * 100);
              const availPct = Math.min(100 - spentPct - reservedPct, (available / safeDenom) * 100);
              const canRefund = available > 0 && card.status === 'active';

              const statusBadgeClass =
                card.status === 'active'
                  ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                  : card.status === 'refunded' || card.status === 'cancelled'
                  ? 'bg-sky-100 dark:bg-sky-500/20 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';

              return (
                <div
                  key={card.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          dir="ltr"
                          className="font-mono font-bold text-xs rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 px-2 py-0.5 border border-amber-200 dark:border-amber-500/30"
                        >
                          #{card.card_code}
                        </span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}>
                          {card.status}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {card.agency?.name}
                      </div>
                      <div className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400">
                        <Building2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                        <span>
                          {card.business_page?.name ||
                            t('s4.dualTrack.allPagesBadge', { defaultValue: 'All Business Pages' })}
                        </span>
                      </div>
                    </div>

                    <div className="text-end shrink-0">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {t('s4.dualTrack.totalBudgetLabel', { defaultValue: 'Total Card' })}
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {total.toLocaleString()} {t('s4.dualTrack.coinsUnit', { defaultValue: 'Coins' })}
                      </div>
                    </div>
                  </div>

                  {/* Stacked Progress Bar: Spent / Reserved / Available */}
                  <div className="space-y-1.5">
                    <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 flex">
                      {spentPct > 0 && (
                        <div
                          style={{ width: `${spentPct}%` }}
                          className="h-full bg-indigo-500 dark:bg-indigo-400"
                          title={`${t('s4.dualTrack.spentLabel', { defaultValue: 'Spent' })}: ${spent.toLocaleString()}`}
                        />
                      )}
                      {reservedPct > 0 && (
                        <div
                          style={{ width: `${reservedPct}%` }}
                          className="h-full bg-amber-500 dark:bg-amber-400"
                          title={`${t('s4.dualTrack.reservedLabel', { defaultValue: 'Reserved' })}: ${reserved.toLocaleString()}`}
                        />
                      )}
                      {availPct > 0 && (
                        <div
                          style={{ width: `${availPct}%` }}
                          className="h-full bg-emerald-500 dark:bg-emerald-400"
                          title={`${t('s4.dualTrack.availableLabel', { defaultValue: 'Available' })}: ${available.toLocaleString()}`}
                        />
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[10px]">
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5">
                        <span className="text-slate-500 dark:text-slate-400 block">
                          {t('s4.dualTrack.spentLabel', { defaultValue: 'Spent' })}
                        </span>
                        <strong className="text-indigo-700 dark:text-indigo-300">
                          {spent.toLocaleString()}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5">
                        <span className="text-slate-500 dark:text-slate-400 block">
                          {t('s4.dualTrack.reservedLabel', { defaultValue: 'Reserved' })}
                        </span>
                        <strong className="text-amber-700 dark:text-amber-300">
                          {reserved.toLocaleString()}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2 py-1.5">
                        <span className="text-slate-500 dark:text-slate-400 block">
                          {t('s4.dualTrack.availableLabel', { defaultValue: 'Available' })}
                        </span>
                        <strong className="text-emerald-700 dark:text-emerald-300">
                          {available.toLocaleString()}
                        </strong>
                      </div>
                    </div>

                    {refunded > 0 && (
                      <div className="text-[10px] text-sky-700 dark:text-sky-300">
                        {t('s4.dualTrack.refundedCoinsAmount', {
                          coins: refunded.toLocaleString(),
                          defaultValue: 'Refunded to wallet: {{coins}} Coins',
                        })}
                      </div>
                    )}
                  </div>

                  {Array.isArray(card.allowed_formats) && card.allowed_formats.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {card.allowed_formats.map((f) => (
                        <span
                          key={f}
                          className="rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300"
                        >
                          {formatLabels[f] || f}
                        </span>
                      ))}
                    </div>
                  )}

                  {card.objective_note && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 italic">
                      {card.objective_note}
                    </p>
                  )}

                  {canRefund && (
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRefundTarget(card)}
                        className="border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                      >
                        <RotateCcw className="w-3.5 h-3.5 me-1.5" />
                        {t('s4.dualTrack.refundUnusedCoinsBtn', {
                          coins: available.toLocaleString(),
                          defaultValue: 'Refund Unused Coins ({{coins}})',
                        })}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 4: Agency-Launched Campaigns Transparency */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>
            {t('s4.dualTrack.agencyCampaignsHeading', {
              count: campaigns.length,
              defaultValue: 'Agency-Launched Campaigns ({{count}})',
            })}
          </span>
        </h3>

        {campaigns.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
            {t('s4.dualTrack.noAgencyCampaignsYet', {
              defaultValue: 'No campaigns launched by an agency on your behalf yet.',
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            {campaigns.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                      {c.title}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        c.status === 'active'
                          ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                          : c.status === 'rejected'
                          ? 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                          : 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    {c.delegated_agency_name && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 dark:bg-sky-500/15 px-2 py-0.5 text-sky-800 dark:text-sky-200 font-medium">
                        <Megaphone className="w-3 h-3" />
                        {c.delegated_agency_name}
                      </span>
                    )}
                    {c.promo_card_code && (
                      <span
                        dir="ltr"
                        className="font-mono rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-700 dark:text-slate-300"
                      >
                        #{c.promo_card_code}
                      </span>
                    )}
                    <span>
                      {Number(c.total_cost_coins || 0).toLocaleString()}{' '}
                      {t('s4.dualTrack.coinsUnit', { defaultValue: 'Coins' })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs shrink-0">
                  <div className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                    <Eye className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                    <strong>{Number(c.impressions_count || 0).toLocaleString()}</strong>
                  </div>
                  <div className="flex items-center gap-1 text-slate-700 dark:text-slate-200">
                    <MousePointerClick className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                    <strong>{Number(c.clicks_count || 0).toLocaleString()}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Review Delegation Modal */}
      <DelegationInviteModal
        open={Boolean(reviewDelegation)}
        delegation={reviewDelegation}
        myPages={myPages}
        onClose={() => setReviewDelegation(null)}
        onResponded={loadData}
      />

      {/* Buy Promo Card Dialog */}
      <Dialog
        open={Boolean(buyCardDelegation)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !buyingCard) setBuyCardDelegation(null);
        }}
      >
        <DialogContent
          dir={dir}
          className="max-w-lg max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
        >
          <DialogHeader className="text-start pe-7 rtl:ps-7 rtl:pe-0">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <Coins className="w-5 h-5 text-amber-500 shrink-0" />
              <span>
                {t('s4.dualTrack.buyPromoCardTitle', {
                  agency: buyCardDelegation?.agency?.name || '',
                  defaultValue: 'Fund Promo Card for {{agency}}',
                })}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 text-start">
              {t('s4.dualTrack.buyPromoCardSubtitle', {
                defaultValue: 'Allocate a dedicated Coin budget locked strictly to ad campaigns for your Business Page.',
              })}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleBuyPromoCard} className="space-y-4 text-xs">
            {/* Preset Coins Chips */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-slate-800 dark:text-slate-200">
                  {t('s4.dualTrack.selectPromoCardAmount', { defaultValue: 'Promo Card Budget (Coins)' })}
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t('s4.dualTrack.walletBalanceShort', {
                    coins: Number(liveCoins || 0).toLocaleString(),
                    defaultValue: 'Wallet: {{coins}} Coins',
                  })}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {presetAmounts.map((amt) => {
                  const selected = parsedCardAmount === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setCardAmountInput(String(amt))}
                      className={`rounded-xl px-3 py-1.5 font-semibold border transition ${
                        selected
                          ? 'border-amber-500 bg-amber-500/20 text-amber-900 dark:text-amber-200'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      {amt.toLocaleString()}
                    </button>
                  );
                })}
              </div>

              <Input
                type="number"
                min={1000}
                max={10000000}
                step={500}
                dir="ltr"
                value={cardAmountInput}
                onChange={(e) => setCardAmountInput(e.target.value)}
                placeholder="15000"
                className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              {!isValidCardAmount && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {t('s4.dualTrack.invalidPromoCardAmountDesc', {
                    defaultValue: 'Minimum Promo Card allocation is 1,000 Coins.',
                  })}
                </p>
              )}
              {isValidCardAmount && !hasEnoughCoinsForCard && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {t('s4.dualTrack.insufficientCoinsDesc', {
                    required: parsedCardAmount.toLocaleString(),
                    available: Number(liveCoins || 0).toLocaleString(),
                    defaultValue: 'You need {{required}} Coins (available: {{available}} Coins).',
                  })}
                </p>
              )}
            </div>

            {/* Target Business Page */}
            <div className="space-y-1.5">
              <label
                htmlFor="promo-card-target-page"
                className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200"
              >
                <Building2 className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>{t('s4.dualTrack.targetBusinessPageLabel', { defaultValue: 'Target Business Page' })}</span>
                {buyCardDelegation?.business_page_id && (
                  <Lock className="w-3.5 h-3.5 text-amber-500" />
                )}
              </label>

              {buyCardDelegation?.business_page_id ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2.5 flex items-center justify-between text-slate-800 dark:text-slate-200">
                  <span className="font-medium">
                    {buyCardDelegation.business_page?.name || buyCardDelegation.business_page_id}
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {t('s4.dualTrack.lockedToDelegationPage', { defaultValue: 'Locked to delegation page' })}
                  </span>
                </div>
              ) : (
                <select
                  id="promo-card-target-page"
                  value={cardPageId}
                  onChange={(e) => setCardPageId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="">
                    {t('s4.dualTrack.allMyBusinessPages', {
                      defaultValue: 'Open to all my Business Pages',
                    })}
                  </option>
                  {myPages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Allowed Ad Formats */}
            <div className="space-y-2">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {t('s4.dualTrack.allowedFormatsLabel', { defaultValue: 'Allowed Ad Formats' })}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {AD_FORMATS.map((f) => {
                  const checked = allowedFormats.includes(f.id);
                  return (
                    <label
                      key={f.id}
                      className={`flex items-center gap-2 rounded-xl border p-2.5 cursor-pointer transition ${
                        checked
                          ? 'border-amber-400 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40'
                      }`}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleAllowedFormat(f.id)}
                      />
                      <span className="text-[11px] font-medium text-slate-800 dark:text-slate-200">
                        {isAr ? f.labelAr : f.labelEn}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Optional Objective Note */}
            <div className="space-y-1.5">
              <label
                htmlFor="promo-card-objective"
                className="font-semibold text-slate-800 dark:text-slate-200 block"
              >
                {t('s4.dualTrack.objectiveNoteLabel', {
                  defaultValue: 'Campaign Objective Note (Optional)',
                })}
              </label>
              <Input
                id="promo-card-objective"
                value={objectiveNote}
                onChange={(e) => setObjectiveNote(e.target.value)}
                maxLength={240}
                placeholder={t('s4.dualTrack.objectiveNotePlaceholder', {
                  defaultValue: 'e.g. Weekend store traffic & video boosts',
                })}
                className="bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            {/* Transparent 0% Markup Note */}
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 p-3 flex items-start gap-2.5 text-[11px] text-emerald-900 dark:text-emerald-200">
              <Info className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                {t('s4.dualTrack.promoCardPricingNote', {
                  defaultValue: 'Standard FAMO ad rates · 0% extra fee — FAMO rewards the agency separately when your campaign activates',
                })}
              </span>
            </div>

            <DialogFooter className="gap-2 sm:gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={buyingCard}
                onClick={() => setBuyCardDelegation(null)}
                className="border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
              >
                {t('s4.dualTrack.cancelBtn', { defaultValue: 'Cancel' })}
              </Button>
              <Button
                type="submit"
                disabled={buyingCard || !isValidCardAmount || !hasEnoughCoinsForCard}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
              >
                {buyingCard && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {t('s4.dualTrack.confirmFundCardBtn', {
                  coins: isValidCardAmount ? parsedCardAmount.toLocaleString() : '0',
                  defaultValue: 'Fund {{coins}} Coins',
                })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Revoke Delegation Confirmation Dialog */}
      <Dialog
        open={Boolean(revokeTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !revoking) setRevokeTarget(null);
        }}
      >
        <DialogContent
          dir={dir}
          className="max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
        >
          <DialogHeader className="text-start pe-7 rtl:ps-7 rtl:pe-0">
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>
                {t('s4.dualTrack.revokeConfirmTitle', {
                  defaultValue: 'Revoke Agency Delegation?',
                })}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 text-start">
              {t('s4.dualTrack.revokeConfirmDesc', {
                agency: revokeTarget?.agency?.name || '',
                coins: revokeRefundableCoins.toLocaleString(),
                defaultValue: 'Revoking {{agency}} takes effect immediately. Any unused Promo Card balance ({{coins}} Coins) will be auto-refunded to your wallet right away.',
              })}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={revoking}
              onClick={() => setRevokeTarget(null)}
              className="border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              {t('s4.dualTrack.keepDelegationBtn', { defaultValue: 'Keep Active' })}
            </Button>
            <Button
              type="button"
              disabled={revoking}
              onClick={handleConfirmRevoke}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold"
            >
              {revoking && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
              {t('s4.dualTrack.confirmRevokeBtn', { defaultValue: 'Revoke & Auto-Refund' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Refund Promo Card Confirmation Dialog */}
      <Dialog
        open={Boolean(refundTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !refunding) setRefundTarget(null);
        }}
      >
        <DialogContent
          dir={dir}
          className="max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
        >
          <DialogHeader className="text-start pe-7 rtl:ps-7 rtl:pe-0">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <RotateCcw className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {t('s4.dualTrack.refundCardConfirmTitle', {
                  defaultValue: 'Refund Unused Promo Card Coins?',
                })}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 text-start">
              {t('s4.dualTrack.refundCardConfirmDesc', {
                code: refundTarget?.card_code || '',
                coins: refundTargetAvailable.toLocaleString(),
                defaultValue: 'Return {{coins}} unused Coins from Promo Card #{{code}} back to your wallet immediately.',
              })}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={refunding}
              onClick={() => setRefundTarget(null)}
              className="border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              {t('s4.dualTrack.cancelBtn', { defaultValue: 'Cancel' })}
            </Button>
            <Button
              type="button"
              disabled={refunding}
              onClick={handleConfirmRefundCard}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              {refunding && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
              {t('s4.dualTrack.confirmRefundCardBtn', {
                coins: refundTargetAvailable.toLocaleString(),
                defaultValue: 'Refund {{coins}} Coins',
              })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
