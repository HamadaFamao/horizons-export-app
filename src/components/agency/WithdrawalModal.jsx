import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Loader2,
  Plus,
  Trash2,
  Diamond,
  AlertTriangle,
  ChevronDown,
  User,
  ExternalLink,
  RefreshCw
} from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import useWithdrawalPricing from '@/hooks/useWithdrawalPricing';
import useWithdrawalSubmission from '@/hooks/useWithdrawalSubmission';
import { quoteUsd, splitQuoteCents } from '@/lib/withdrawalPricing';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const FILE_VERSION = '2025-12-31-C';

const PAYOUT_METHOD_VALUES = [
  'recharge_agent',
  'bank_transfer',
  'paypal',
  'crypto'
];

const DEFAULT_SPLIT_STRUCTURE = {
  method: 'recharge_agent',
  gems: '',
  note: '',
  agentId: '',
  bank: { full_name: '', bank_name: '', iban_or_account: '', swift_optional: '', country: '' },
  paypal: { paypal_email: '' },
  crypto: { network: '', wallet_address: '' },
  manual: { details: '' }
};

const getInitials = (name) => {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  if (parts.length > 1) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return '';
};

const getCurrentCycleMonth = () => {
  const d = new Date();
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  return utc.toISOString().slice(0, 10);
};

const getAgentAvailabilityMeta = (status, t) => {
  if (status === 'offline') {
    return {
      label: t('phase21.escrow.availability.offline', { defaultValue: 'Offline' }),
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      dotClass: 'bg-slate-400',
    };
  }
  if (status === 'away_soon') {
    return {
      label: t('phase21.escrow.availability.away_soon', { defaultValue: 'Available Soon' }),
      badgeClass: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/60',
      dotClass: 'bg-amber-500',
    };
  }
  return {
    label: t('phase21.escrow.availability.active_now', { defaultValue: 'Active Now' }),
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60',
    dotClass: 'bg-emerald-500',
  };
};

const SplitRow = ({
  split,
  onUpdate,
  onRemove,
  rechargeAgents,
  loadingAgents,
  agentsError,
  onRetryAgents,
  canRemove,
  usdCents
}) => {
  const { t } = useTranslation();

  const handleMethodChange = (val) => onUpdate(split.id, 'method', val);

  const handleGemsChange = (e) => {
    const rawVal = e.target.value;
    const val = rawVal.replace(/[^0-9]/g, '');
    onUpdate(split.id, 'gems', val);
  };

  const handleAgentChange = (val) => onUpdate(split.id, 'agentId', val);
  const handleNoteChange = (e) => onUpdate(split.id, 'note', e.target.value);

  const selectedAgent = useMemo(
    () => rechargeAgents.find(ag => String(ag.id) === String(split.agentId)),
    [rechargeAgents, split.agentId]
  );

  return (
    <div className="p-4 rounded-xl border border-slate-200 bg-white shadow-sm space-y-4 relative group animate-in fade-in duration-300 pointer-events-auto">
      {canRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 end-2 h-8 w-8 text-slate-400 hover:text-red-500 hover:bg-red-50 z-10"
          onClick={() => onRemove(split.id)}
          title={t('s4.agency.withdrawalModal.removeSplit')}
          aria-label={t('s4.agency.withdrawalModal.removeSplit')}
          type="button"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5 relative z-0">
          <Label className="text-xs font-medium text-slate-500">
            {t('s4.agency.withdrawalModal.payoutMethod')}
          </Label>
          <div className="relative">
            <select
              className="flex h-10 w-full appearance-none items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 cursor-pointer relative z-10 pointer-events-auto"
              value={split.method}
              onChange={(e) => handleMethodChange(e.target.value)}
            >
              {PAYOUT_METHOD_VALUES.map(methodValue => (
                <option key={methodValue} value={methodValue}>
                  {t(`s4.agency.withdrawalModal.methods.${methodValue}`)}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute end-3 top-3 h-4 w-4 opacity-50 pointer-events-none z-0" />
          </div>
        </div>

        <div className="space-y-1.5 relative z-0">
          <Label className="text-xs font-medium text-slate-500">
            {t('s4.agency.withdrawalModal.amountGems')}
          </Label>
          <div className="relative">
            <Diamond className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 z-10 pointer-events-none" />
            <Input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="0"
              className="pl-9 font-semibold pointer-events-auto"
              value={split.gems}
              onChange={handleGemsChange}
            />
            <div className="absolute right-3 top-2.5 text-xs font-medium text-slate-400 pointer-events-none z-10">
              ${quoteUsd(usdCents)}
            </div>
          </div>
        </div>
      </div>

      <div className="pt-2 border-t border-slate-100">
        {split.method === 'recharge_agent' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium text-slate-500">
                {t('s4.agency.withdrawalModal.selectAgent')}
              </Label>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onRetryAgents();
                }}
                className="flex items-center gap-1 text-[10px] font-medium text-blue-600 hover:text-blue-700 hover:underline transition-colors disabled:opacity-50 pointer-events-auto"
                disabled={loadingAgents}
              >
                <RefreshCw className={cn("w-3 h-3", loadingAgents && "animate-spin")} />
                {loadingAgents
                  ? t('s4.agency.withdrawalModal.loading')
                  : t('s4.agency.withdrawalModal.refreshList')}
              </button>
            </div>

            <div className="relative">
              <select
                className={cn(
                  "flex h-10 w-full appearance-none items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer relative z-10 pointer-events-auto",
                  agentsError ? "border-red-300 bg-red-50 text-red-900" : ""
                )}
                value={split.agentId}
                onChange={(e) => handleAgentChange(e.target.value)}
                disabled={loadingAgents}
              >
                <option value="">
                  {loadingAgents
                    ? t('s4.agency.withdrawalModal.loadingAgents')
                    : agentsError
                      ? t('s4.agency.withdrawalModal.failedLoadAgents')
                      : (rechargeAgents.length === 0
                        ? t('s4.agency.withdrawalModal.noActiveAgents')
                        : t('s4.agency.withdrawalModal.chooseAgent'))}
                </option>

                {!loadingAgents && !agentsError && rechargeAgents.map(agent => {
                  const availMeta = getAgentAvailabilityMeta(agent.availability_status, t);
                  return (
                    <option key={agent.id} value={agent.id}>
                      {t('s4.agency.withdrawalModal.agentOption', {
                        name: agent.name,
                        country: agent.country_code ? ` (${agent.country_code})` : '',
                        id: agent.profile_id ?? t('s4.agency.withdrawalModal.na'),
                      })}{' '}
                      · {availMeta.label}
                    </option>
                  );
                })}
              </select>

              {loadingAgents ? (
                <Loader2 className="absolute end-3 top-3 h-4 w-4 animate-spin opacity-50 pointer-events-none z-20" />
              ) : (
                <ChevronDown className="absolute end-3 top-3 h-4 w-4 opacity-50 pointer-events-none z-0" />
              )}
            </div>

            {selectedAgent && !agentsError && (() => {
              const selectedAvail = getAgentAvailabilityMeta(selectedAgent.availability_status, t);
              return (
                <div className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex items-start gap-3">
                  <Avatar className="h-12 w-12 border-2 border-white shadow-sm shrink-0">
                    <AvatarImage src={selectedAgent.avatar_url} alt={selectedAgent.name} className="object-cover" />
                    <AvatarFallback className="bg-slate-200 text-slate-500 font-bold">
                      {getInitials(selectedAgent.name) || <User className="h-6 w-6" />}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {selectedAgent.name}
                          {selectedAgent.country_code ? ` (${selectedAgent.country_code})` : ''}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold shrink-0',
                            selectedAvail.badgeClass
                          )}
                        >
                          <span className={cn('w-1.5 h-1.5 rounded-full', selectedAvail.dotClass)} />
                          {selectedAvail.label}
                        </span>
                      </div>

                      {!!selectedAgent.profile_id && (
                        <Link
                          to={`/user/${selectedAgent.profile_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 px-2 py-1 rounded-full flex items-center gap-1 transition-colors border border-blue-100 pointer-events-auto"
                        >
                          {t('s4.agency.withdrawalModal.viewProfile')} <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>

                    <div className="text-xs text-slate-500 flex flex-col gap-0.5">
                      {selectedAgent.profile_id && (
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-600 min-w-[50px]">
                            {t('s4.agency.withdrawalModal.idLabel')}
                          </span>
                          <span className="font-mono text-slate-700">{selectedAgent.profile_id}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        <div className="mt-3 pt-2">
          <Input
            className="text-xs bg-slate-50 border-slate-200 pointer-events-auto"
            placeholder={t('s4.agency.withdrawalModal.splitNotePlaceholder')}
            value={split.note}
            onChange={handleNoteChange}
          />
        </div>
      </div>
    </div>
  );
};

export default function WithdrawalRequestModalNew(props) {
  const { user } = useAuth();
  return <WithdrawalForm key={user?.id || 'signed-out'} {...props} />;
}

function WithdrawalForm({ isOpen, onClose, onSuccess, isCycleWithdrawal = false }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const submitWithdrawal = useWithdrawalSubmission();
  const pricing = useWithdrawalPricing(isOpen);
  const availableGems = Number(pricing.quote?.available_gems || 0);
  const { toast } = useToast();

  useEffect(() => {
    if (isOpen) console.log(`🔥 WithdrawalRequestModalNew RUNNING | v=${FILE_VERSION} 🔥`);
  }, [isOpen]);

  const [splits, setSplits] = useState([{ ...DEFAULT_SPLIT_STRUCTURE, id: 'init-1' }]);
  const [overallNote, setOverallNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [rechargeAgents, setRechargeAgents] = useState([]);
  const [loadingAgents, setLoadingAgents] = useState(false);
  const [agentsError, setAgentsError] = useState(false);

  const [checkingExisting, setCheckingExisting] = useState(false);
  const [existingRequest, setExistingRequest] = useState(null);
  const [cycleMonth] = useState(getCurrentCycleMonth());

  const fetchAgents = useCallback(async () => {
    setLoadingAgents(true);
    setAgentsError(false);

    try {
      const { data, error } = await supabase.rpc('get_active_recharge_agents_for_user');
      if (error) throw error;

      setRechargeAgents(data || []);
    } catch (err) {
      console.error('[WithdrawalModal] Error fetching agents:', err);
      setAgentsError(true);
      setRechargeAgents([]);

      toast({
        title: t('s4.agency.withdrawalModal.toasts.connectionIssueTitle'),
        description: t('s4.agency.withdrawalModal.toasts.connectionIssueDesc'),
        variant: 'destructive',
      });
    } finally {
      setLoadingAgents(false);
    }
  }, [toast, t]);

  const checkExistingRequestThisCycle = useCallback(async () => {
    setCheckingExisting(true);
    try {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr) throw userErr;
      const userId = userData?.user?.id;
      if (!userId) { setExistingRequest(null); return; }

      const { data: cycleData } = await supabase
        .from('agency_withdrawal_cycles')
        .select('id, cycle_month')
        .eq('agency_user_id', userId)
        .eq('status', 'open')
        .order('cycle_month', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!cycleData) {
        setExistingRequest(null);
        return;
      }

      const { data, error } = await supabase
        .from('gem_withdrawal_requests')
        .select('id, status, cycle_month, created_at')
        .eq('user_id', userId)
        .eq('cycle_id', cycleData.id)
        .in('status', ['pending', 'approved', 'proof_submitted'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      setExistingRequest(data || null);
    } catch (err) {
      console.error('[WithdrawalModal] checkExistingRequestThisCycle error:', err);
      setExistingRequest(null);
    } finally {
      setCheckingExisting(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchAgents();
      checkExistingRequestThisCycle();
    }
  }, [isOpen, fetchAgents, checkExistingRequestThisCycle]);

  const initialized = useRef(false);
  useEffect(() => {
    if (!isOpen) { initialized.current = false; return; }
    if (pricing.quote && !initialized.current) {
      initialized.current = true;
      const initialAmount = pricing.quote.withdrawable_gems > 0 ? String(pricing.quote.withdrawable_gems) : '';
      setSplits([{ ...DEFAULT_SPLIT_STRUCTURE, id: `reset-${Date.now()}`, gems: initialAmount }]);
      setOverallNote('');
      setIsSubmitting(false);
    }
  }, [isOpen, pricing.quote]);

  const addSplit = useCallback(() => {
    setSplits(prev => [...prev, { ...DEFAULT_SPLIT_STRUCTURE, id: `split-${Date.now()}` }]);
  }, []);

  const removeSplit = useCallback((id) => {
    setSplits(prev => prev.length > 1 ? prev.filter(s => s.id !== id) : prev);
  }, []);

  const handleUpdateSplit = useCallback((id, field, value, nestedField = null) => {
    setSplits(prev => prev.map(split => {
      if (split.id !== id) return split;
      if (nestedField) {
        return { ...split, [field]: { ...split[field], [nestedField]: value } };
      }
      return { ...split, [field]: value };
    }));
  }, []);

  const totalRequested = useMemo(() => {
    return splits.reduce((sum, split) => sum + (parseInt(split.gems, 10) || 0), 0);
  }, [splits]);

  const remaining = useMemo(() => (availableGems || 0) - totalRequested, [availableGems, totalRequested]);
  const isOverLimit = remaining < 0;
  const splitCents = splitQuoteCents(pricing.quote, splits.map(s => Number(s.gems)));
  const quoteReady = pricing.status === 'ready' && !!splitCents;
  const belowMinimum =
    pricing.status === 'ready' &&
    (pricing.quote?.meets_minimum === false || Number(pricing.quote?.usd_cents || 0) < 10000);

  const hasActiveRequestForThisCycle = !!existingRequest;

  const handleSubmit = async () => {
    if (checkingExisting || !quoteReady) return;

    if (hasActiveRequestForThisCycle) {
      toast({
        title: t('s4.agency.withdrawalModal.toasts.alreadySubmittedTitle'),
        description: t('s4.agency.withdrawalModal.toasts.alreadySubmittedWithId', { id: existingRequest.id }),
        variant: 'destructive',
      });
      return;
    }

    if (totalRequested <= 0) {
      toast({
        title: t('s4.agency.withdrawalModal.toasts.validationErrorTitle'),
        description: t('s4.agency.withdrawalModal.toasts.totalMustBePositive'),
        variant: 'destructive',
      });
      return;
    }
    if (isOverLimit) {
      toast({
        title: t('s4.agency.withdrawalModal.toasts.validationErrorTitle'),
        description: t('s4.agency.withdrawalModal.toasts.exceedsAvailable'),
        variant: 'destructive',
      });
      return;
    }

    for (const split of splits) {
      if (split.method === 'recharge_agent' && !split.agentId) {
        toast({
          title: t('s4.agency.withdrawalModal.toasts.validationErrorTitle'),
          description: t('s4.agency.withdrawalModal.toasts.selectAgentForSplits'),
          variant: 'destructive',
        });
        return;
      }
    }

    try {
      setIsSubmitting(true);

      const cleanSplits = splits
        .map(s => ({ ...s, gems: Number(s.gems) || 0 }))
        .filter(s => s.gems > 0);

      const payloadSplits = cleanSplits.map(split => ({
        payout_method: split.method,
        gems: split.gems,
        recharge_agent_id: split.method === 'recharge_agent' ? parseInt(split.agentId, 10) : null,
        payout_details: split.method === 'bank_transfer' ? split.bank : split.method === 'paypal' ? split.paypal : split.method === 'crypto' ? split.crypto : {},
        note: split.note || ''
      }));

      const result = await submitWithdrawal({
        p_splits: payloadSplits,
        p_note: overallNote || null
      });
      if (!result) return;
      const { data, error } = result;

      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error);

      toast({
        title: t('s4.agency.withdrawalModal.toasts.requestSubmittedTitle'),
        description: t('s4.agency.withdrawalModal.toasts.requestSubmittedDesc', { id: data.request_id }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      await checkExistingRequestThisCycle();

      if (!result.isCurrent()) return;
      if (onSuccess) onSuccess();
      onClose(false);

    } catch (err) {
      console.error('[WithdrawalModal] Withdrawal error:', err);
      const rawMsg = err.message || '';
      let msg = rawMsg || t('s4.agency.withdrawalModal.errors.requestFailed');

      const lower = String(rawMsg).toLowerCase();
      if (rawMsg === 'insufficient_cycle_balance') {
        msg = t('s4.agency.withdrawalModal.errors.insufficientCycleBalance');
      }
      if (rawMsg === 'insufficient_gems') {
        msg = t('s4.agency.withdrawalModal.errors.insufficientGems');
      }

      if (
        lower.includes('duplicate') ||
        lower.includes('already exists') ||
        lower.includes('unique') ||
        lower.includes('active request')
      ) {
        toast({
          title: t('s4.agency.withdrawalModal.toasts.alreadySubmittedTitle'),
          description: t('s4.agency.withdrawalModal.toasts.alreadySubmittedMonth'),
          variant: 'destructive',
        });
        await checkExistingRequestThisCycle();
        return;
      }

      toast({
        title: t('s4.agency.withdrawalModal.toasts.requestFailedTitle'),
        description: msg,
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isSubmitting && onClose(open)}>
      <DialogContent
        dir={i18n.dir()}
        className="max-w-3xl max-h-[90vh] flex flex-col p-0 bg-white z-50 pointer-events-auto"
      >
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <DialogTitle>{t('s4.agency.withdrawalModal.title')}</DialogTitle>
          <DialogDescription>
            {isCycleWithdrawal
              ? t('s4.agency.withdrawalModal.subtitleCycle')
              : t('s4.agency.withdrawalModal.subtitleSplit')}
            <span className="ms-2 text-xs text-slate-400">
              {t('s4.agency.withdrawalModal.cycleLabel', { month: cycleMonth })}
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6 pointer-events-auto">
          {checkingExisting ? (
            <Alert className="bg-slate-50 border-slate-200">
              <Loader2 className="h-4 w-4 animate-spin" />
              <AlertTitle className="me-2">{t('s4.agency.withdrawalModal.checkingTitle')}</AlertTitle>
              <AlertDescription className="me-2">
                {t('s4.agency.withdrawalModal.checkingDesc')}
              </AlertDescription>
            </Alert>
          ) : hasActiveRequestForThisCycle ? (
            <Alert className="bg-amber-50 border-amber-200 text-amber-800">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle className="me-2">{t('s4.agency.withdrawalModal.existsAlertTitle')}</AlertTitle>
              <AlertDescription className="me-2">
                {t('s4.agency.withdrawalModal.existsAlertDesc', { id: existingRequest.id })}
              </AlertDescription>
            </Alert>
          ) : null}

          <p role="status" className="text-sm">
            {pricing.status === 'review_required'
              ? t('s4.agency.withdrawalModal.pricingReviewRequired')
              : pricing.status === 'ready'
                ? t('s4.agency.withdrawalModal.pricingApprovedTier', {
                    gems: Number(pricing.quote.withdrawable_gems || 0).toLocaleString(locale),
                    usd: quoteUsd(pricing.quote.usd_cents),
                    carryover: Number(pricing.quote.carried_gems || 0).toLocaleString(locale),
                  })
                : t('s4.agency.withdrawalModal.pricingUnavailable')}
          </p>
          <Button variant="outline" onClick={pricing.refresh} disabled={pricing.status === 'loading'}>
            {t('s4.agency.withdrawalModal.refreshPrice')}
          </Button>

          <div className="grid grid-cols-3 gap-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
            <div>
              <Label className="text-xs text-slate-500 uppercase">
                {isCycleWithdrawal
                  ? t('s4.agency.withdrawalModal.cycleLimit')
                  : t('s4.agency.withdrawalModal.available')}
              </Label>
              <div className="text-xl font-bold text-slate-900 flex items-center gap-1">
                {(availableGems || 0).toLocaleString(locale)}
                <Diamond className="w-4 h-4 text-blue-500 fill-blue-500" />
              </div>
              <div className="text-xs text-slate-500 font-medium">${quoteUsd(pricing.quote?.usd_cents)}</div>
            </div>
            <div>
              <Label className="text-xs text-slate-500 uppercase">
                {t('s4.agency.withdrawalModal.requested')}
              </Label>
              <div className={cn("text-xl font-bold flex items-center gap-1", isOverLimit ? "text-red-600" : "text-slate-900")}>
                {totalRequested.toLocaleString(locale)}
                <Diamond className="w-4 h-4 text-blue-500 fill-blue-500" />
              </div>
              <div className="text-xs text-slate-500 font-medium">
                {quoteReady
                  ? `$${quoteUsd(pricing.quote.usd_cents)}`
                  : t('s4.agency.withdrawalModal.selectFullTier')}
              </div>
            </div>
            <div>
              <Label className="text-xs text-slate-500 uppercase">
                {t('s4.agency.withdrawalModal.remaining')}
              </Label>
              <div className={cn("text-xl font-bold flex items-center gap-1", isOverLimit ? "text-red-600" : "text-green-600")}>
                {remaining.toLocaleString(locale)}
                <Diamond className="w-4 h-4 text-blue-500 fill-blue-500" />
              </div>
              <div className="text-xs text-slate-500 font-medium">
                {t('s4.agency.withdrawalModal.carryoverHint')}
              </div>
            </div>
          </div>

          {isOverLimit && (
            <div className="bg-red-50 text-red-700 p-3 rounded-lg flex items-start gap-2 text-sm border border-red-100">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              {t('s4.agency.withdrawalModal.overLimitBy', { gems: Math.abs(remaining).toLocaleString(locale) })}
            </div>
          )}

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                {t('s4.agency.withdrawalModal.paymentSplits')}
              </h3>
              <Button onClick={addSplit} variant="outline" size="sm" className="h-8 gap-1 pointer-events-auto">
                <Plus className="w-3.5 h-3.5" /> {t('s4.agency.withdrawalModal.addSplit')}
              </Button>
            </div>

            <div className="space-y-4">
              {splits.map((split, index) => (
                <SplitRow
                  key={split.id}
                  split={split}
                  usdCents={splitCents?.[index]}
                  onUpdate={handleUpdateSplit}
                  onRemove={removeSplit}
                  rechargeAgents={rechargeAgents}
                  loadingAgents={loadingAgents}
                  agentsError={agentsError}
                  onRetryAgents={fetchAgents}
                  canRemove={splits.length > 1}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-4 border-t">
            <Label>{t('s4.agency.withdrawalModal.requestNote')}</Label>
            <Textarea
              placeholder={t('s4.agency.withdrawalModal.requestNotePlaceholder')}
              value={overallNote}
              onChange={(e) => setOverallNote(e.target.value)}
              className="min-h-[60px] pointer-events-auto"
            />
          </div>

          {belowMinimum && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {t('phase21.withdrawals.min_payout_title', {
                    defaultValue: 'Minimum external withdrawal is $100.00',
                  })}
                </p>
                <p className="text-xs text-amber-800">
                  {t('phase21.withdrawals.min_payout_desc', {
                    defaultValue:
                      'Your withdrawable balance is currently ${{current}} of $100.00 required (150,000 Gems individually, or Family Leader commission).',
                    current: quoteUsd(pricing.quote?.usd_cents),
                  })}
                </p>
              </div>
            </div>
          )}

          {pricing.quote?.source === 'family' && (() => {
            const delegatedMembers = Array.isArray(pricing.quote.delegated_members)
              ? pricing.quote.delegated_members
              : [];
            const delegatedGems = Number(pricing.quote.delegated_members_gems || 0);
            const hasHistoricalDelegated = delegatedMembers.length > 0 || delegatedGems > 0;

            return (
              <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-purple-900">
                    {hasHistoricalDelegated
                      ? t('phase6.withdrawals.family_breakdown_title', {
                          defaultValue: 'Pooled Family Withdrawal Breakdown (Leader Commission + Delegated Members)',
                        })
                      : t('phase21.withdrawals.leader_breakdown_title', {
                          defaultValue: 'Family Leader Commission Breakdown (Leader-Only)',
                        })}
                  </span>
                  <span className="font-semibold text-purple-700">
                    {t('phase6.withdrawals.leader_rate_label', {
                      defaultValue: 'Leader Commission Rate: $0.0005 / Gem',
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-lg bg-white border border-purple-100 p-2.5">
                    <div className="text-[11px] text-slate-500">
                      {t('phase6.withdrawals.leader_commission_label', {
                        defaultValue: 'Family Leader Commission (20%)',
                      })}
                    </div>
                    <div className="mt-0.5 font-bold text-slate-900 flex items-center gap-1">
                      <Diamond className="w-3.5 h-3.5 text-blue-500 fill-blue-500 shrink-0" />
                      <span dir="ltr">
                        {Number(pricing.quote.leader_commission_gems || 0).toLocaleString(locale)} = $
                        {Number(pricing.quote.leader_commission_usd || 0).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {hasHistoricalDelegated ? (
                    <div className="rounded-lg bg-white border border-purple-100 p-2.5">
                      <div className="text-[11px] text-slate-500">
                        {t('phase6.withdrawals.delegated_members_label', {
                          defaultValue: 'Delegated Members Payouts (via Agent)',
                        })}
                      </div>
                      <div className="mt-0.5 font-bold text-slate-900 flex items-center gap-1">
                        <Diamond className="w-3.5 h-3.5 text-blue-500 fill-blue-500 shrink-0" />
                        <span dir="ltr">
                          {delegatedGems.toLocaleString(locale)} = $
                          {Number(pricing.quote.delegated_members_usd || 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-white border border-emerald-200 p-2.5">
                      <div className="text-[11px] font-semibold text-emerald-700">
                        {t('phase21.withdrawals.independent_members_breakdown_label', {
                          defaultValue: 'Member Payouts (Independent)',
                        })}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-600">
                        {t('phase21.withdrawals.independent_members_breakdown_desc', {
                          defaultValue:
                            'All members withdraw independently via Direct Payout or Verified Recharge Agents.',
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {delegatedMembers.length > 0 && (
                  <div className="space-y-1 max-h-36 overflow-y-auto pt-1">
                    {delegatedMembers.map((dm) => (
                      <div
                        key={dm.user_id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white/90 px-2.5 py-1.5 border border-purple-100"
                      >
                        <div className="min-w-0 truncate font-medium text-slate-800">
                          {dm.name || '—'}{' '}
                          <span className="text-[11px] text-slate-400">#{dm.profile_id || '—'}</span>
                        </div>
                        <div className="shrink-0 font-semibold text-emerald-700 flex items-center gap-1">
                          <Diamond className="w-3.5 h-3.5 text-blue-500 fill-blue-500 shrink-0" />
                          <span dir="ltr">
                            {Number(dm.withdrawable_gems || 0).toLocaleString(locale)} · $
                            {Number(dm.payout_usd || 0).toFixed(2)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <DialogFooter className="px-6 py-4 border-t bg-slate-50 shrink-0 flex items-center justify-between sm:justify-end gap-2 pointer-events-auto">
          <Button
            variant="outline"
            onClick={() => onClose(false)}
            disabled={isSubmitting}
            type="button"
            className="pointer-events-auto"
          >
            {t('s4.agency.withdrawalModal.cancel')}
          </Button>

          <Button
            onClick={handleSubmit}
            disabled={
              !quoteReady ||
              belowMinimum ||
              isSubmitting ||
              checkingExisting ||
              hasActiveRequestForThisCycle ||
              isOverLimit ||
              totalRequested <= 0
            }
            className="bg-purple-600 hover:bg-purple-700 min-w-[120px] pointer-events-auto"
            type="submit"
          >
            {isSubmitting
              ? <Loader2 className="me-2 h-4 w-4 animate-spin" />
              : t('s4.agency.withdrawalModal.submitRequest')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
