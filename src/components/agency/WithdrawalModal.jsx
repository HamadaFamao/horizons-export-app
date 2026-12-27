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
  Bookmark,
  Loader2,
  Plus,
  Trash2,
  Diamond,
  DollarSign,
  AlertTriangle,
  ChevronDown,
  User,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import useWithdrawalPricing from '@/hooks/useWithdrawalPricing';
import useWithdrawalSubmission from '@/hooks/useWithdrawalSubmission';
import { useWithdrawalCycleStatus, WithdrawalWindowNotice } from '@/hooks/useWithdrawalCycleStatus';
import {
  useVisualViewportKeyboard,
  useKeepFocusedInputVisible,
} from '@/hooks/useVisualViewportKeyboard';
import {
  estimateGemsUsdCents,
  estimateSplitCentsList,
  gemsForUsdAmount,
  minGemsForMinimumPayout,
  quoteUsd,
} from '@/lib/withdrawalPricing';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  deleteSavedPayoutMethod,
  fetchPayoutMethodsConfig,
  fetchSavedPayoutMethods,
  saveUserPayoutMethod,
  validatePayoutSplitDetails,
} from '@/lib/payoutMethodsService';

const DEFAULT_SPLIT_STRUCTURE = {
  method: 'recharge_agent',
  gems: '',
  usdInput: '',
  note: '',
  agentId: '',
  saveMethod: false,
  bank: { full_name: '', bank_name: '', iban_or_account: '', swift_optional: '', country: '' },
  paypal: { paypal_email: '', confirm_email: '' },
  crypto: { network: 'TRC-20', wallet_address: '' },
  local_wallet: {
    country_code: 'EG',
    provider_code: 'instapay',
    provider_label: 'InstaPay',
    account_holder_name: '',
    wallet_identifier: '',
  },
};

const COUNTRY_NAMES_AR = {
  NO: 'النرويج (Norway)',
  EU: 'أوروبا (Europe / SEPA)',
  EG: 'مصر (Egypt)',
  SA: 'السعودية (Saudi Arabia)',
  JO: 'الأردن (Jordan)',
  IQ: 'العراق (Iraq)',
  TR: 'تركيا (Turkey)',
  MA: 'المغرب (Morocco)',
  AE: 'الإمارات (UAE)',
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
  methodsConfig,
  rechargeAgents,
  loadingAgents,
  agentsError,
  onRetryAgents,
  canRemove,
  usdCents,
  withdrawableGems,
  canFillMax,
  isAr,
  locale,
}) => {
  const { t } = useTranslation();

  const activeMethodCfg = useMemo(
    () => methodsConfig.find((m) => m.method_code === split.method) || null,
    [methodsConfig, split.method]
  );

  const visibleSubProviders = useMemo(() => {
    const lw = methodsConfig.find((m) => m.method_code === 'local_wallet');
    const subs = Array.isArray(lw?.sub_providers) ? lw.sub_providers : [];
    return subs.filter((sp) => sp.is_visible !== false);
  }, [methodsConfig]);

  const localCountries = useMemo(
    () => [...new Set(visibleSubProviders.map((sp) => sp.country).filter(Boolean))],
    [visibleSubProviders]
  );

  const providersForCountry = useMemo(
    () => visibleSubProviders.filter((sp) => sp.country === split.local_wallet?.country_code),
    [visibleSubProviders, split.local_wallet?.country_code]
  );

  const activeProviderMeta = useMemo(
    () => providersForCountry.find((sp) => sp.code === split.local_wallet?.provider_code) || providersForCountry[0] || null,
    [providersForCountry, split.local_wallet?.provider_code]
  );

  const selectedAgent = useMemo(
    () => rechargeAgents.find((ag) => String(ag.id) === String(split.agentId)),
    [rechargeAgents, split.agentId]
  );

  const numericGems = parseInt(split.gems || '0', 10) || 0;

  return (
    <div className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 shadow-sm space-y-4 relative group pointer-events-auto">
      {canRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute top-2 end-2 h-8 w-8 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 z-10"
          onClick={() => onRemove(split.id)}
          title={t('s4.agency.withdrawalModal.removeSplit')}
          aria-label={t('s4.agency.withdrawalModal.removeSplit')}
          type="button"
        >
          <Trash2 className="w-4 h-4" />
        </Button>
      )}

      <div className="space-y-3">
        <div className="space-y-1.5 relative z-0">
          <Label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t('s4.agency.withdrawalModal.payoutMethod')}
          </Label>
          <div className="relative">
            <select
              className="flex h-10 w-full appearance-none items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 cursor-pointer relative z-10 pointer-events-auto dark:bg-slate-950 dark:border-slate-700"
              value={split.method}
              onChange={(e) => onUpdate(split.id, 'method', e.target.value)}
            >
              {methodsConfig.map((m) => (
                <option key={m.method_code} value={m.method_code}>
                  {isAr ? m.title_ar : m.title_en}
                </option>
              ))}
            </select>
            <ChevronDown className="absolute end-3 top-3 h-4 w-4 opacity-50 pointer-events-none z-0" />
          </div>
          {activeMethodCfg && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAr ? activeMethodCfg.processing_eta_ar : activeMethodCfg.processing_eta_en}
              {` · ${isAr ? 'الحد الأدنى' : 'Min'}: $${Number(activeMethodCfg.min_usd || 100).toFixed(0)}`}
              {Number(activeMethodCfg.fee_percent || 0) > 0 || Number(activeMethodCfg.fee_fixed_usd || 0) > 0
                ? ` · ${isAr ? 'الرسوم' : 'Fee'}: ${
                    Number(activeMethodCfg.fee_percent || 0) > 0 ? `${Number(activeMethodCfg.fee_percent)}%` : ''
                  }${
                    Number(activeMethodCfg.fee_percent || 0) > 0 && Number(activeMethodCfg.fee_fixed_usd || 0) > 0
                      ? ' + '
                      : ''
                  }${
                    Number(activeMethodCfg.fee_fixed_usd || 0) > 0
                      ? `$${Number(activeMethodCfg.fee_fixed_usd).toFixed(2)}`
                      : ''
                  }`
                : ''}
            </p>
          )}
        </div>

        {/* Clean Dual-Mode Amount Controls (Gems <-> USD without overlapping icons inside inputs) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                <Diamond className="h-3.5 w-3.5 text-blue-500 fill-blue-500 shrink-0" />
                {t('s4.agency.withdrawalModal.amountGems')}
              </Label>
              {canFillMax && withdrawableGems > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdate(split.id, 'gems', String(withdrawableGems))}
                  className="text-[11px] font-bold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  {isAr ? 'الحد الأقصى' : 'Max'}
                </button>
              )}
            </div>
            <Input
              type="text"
              dir="ltr"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="0"
              className="font-semibold text-base sm:text-sm pointer-events-auto"
              value={split.gems}
              onChange={(e) => onUpdate(split.id, 'gems', e.target.value.replace(/[^0-9]/g, ''))}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
              <DollarSign className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              {isAr ? 'أو حدد المبلغ بالدولار ($ USD)' : 'Or Amount in USD ($)'}
            </Label>
            <Input
              type="text"
              dir="ltr"
              inputMode="decimal"
              placeholder="0.00"
              className="font-semibold text-base sm:text-sm pointer-events-auto"
              value={split.usdInput ?? ''}
              onChange={(e) => {
                const sanitized = e.target.value.replace(/[^0-9.]/g, '');
                const parts = sanitized.split('.');
                const normalized = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : sanitized;
                onUpdate(split.id, 'usdInput', normalized);
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            {isAr ? 'القيمة المقابلة للمبلغ المطلوب:' : 'Equivalent payout value:'}
          </span>
          <strong className="font-extrabold text-emerald-700 dark:text-emerald-400" dir="ltr">
            {numericGems.toLocaleString(locale)} {isAr ? 'جوهرة' : 'Gems'} = ${quoteUsd(usdCents)} USD
          </strong>
        </div>
      </div>

      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
        {split.method === 'recharge_agent' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium text-slate-500 dark:text-slate-400">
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
                <RefreshCw className={cn('w-3 h-3', loadingAgents && 'animate-spin')} />
                {loadingAgents
                  ? t('s4.agency.withdrawalModal.loading')
                  : t('s4.agency.withdrawalModal.refreshList')}
              </button>
            </div>

            <div className="relative">
              <select
                className={cn(
                  'flex h-10 w-full appearance-none items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring cursor-pointer relative z-10 pointer-events-auto dark:bg-slate-950 dark:border-slate-700',
                  agentsError ? 'border-red-300 bg-red-50 text-red-900' : ''
                )}
                value={split.agentId}
                onChange={(e) => onUpdate(split.id, 'agentId', e.target.value)}
                disabled={loadingAgents}
              >
                <option value="">
                  {loadingAgents
                    ? t('s4.agency.withdrawalModal.loadingAgents')
                    : agentsError
                      ? t('s4.agency.withdrawalModal.failedLoadAgents')
                      : rechargeAgents.length === 0
                        ? t('s4.agency.withdrawalModal.noActiveAgents')
                        : t('s4.agency.withdrawalModal.chooseAgent')}
                </option>

                {!loadingAgents &&
                  !agentsError &&
                  rechargeAgents.map((agent) => {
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
                <div className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-950/60 flex items-start gap-3">
                  <Avatar className="h-12 w-12 border-2 border-white shadow-sm shrink-0">
                    <AvatarImage src={selectedAgent.avatar_url} alt={selectedAgent.name} className="object-cover" />
                    <AvatarFallback className="bg-slate-200 text-slate-500 font-bold">
                      {getInitials(selectedAgent.name) || <User className="h-6 w-6" />}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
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
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {split.method === 'paypal' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">
                {isAr ? 'بريد PayPal الإلكتروني' : 'PayPal Email'}
              </Label>
              <Input
                type="email"
                dir="ltr"
                placeholder="creator@example.com"
                value={split.paypal?.paypal_email || ''}
                onChange={(e) => onUpdate(split.id, 'paypal', e.target.value, 'paypal_email')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">
                {isAr ? 'تأكيد بريد PayPal' : 'Confirm PayPal Email'}
              </Label>
              <Input
                type="email"
                dir="ltr"
                placeholder="creator@example.com"
                value={split.paypal?.confirm_email || ''}
                onChange={(e) => onUpdate(split.id, 'paypal', e.target.value, 'confirm_email')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
          </div>
        )}

        {split.method === 'local_wallet' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'الدولة' : 'Country'}</Label>
              <select
                value={split.local_wallet?.country_code || 'EG'}
                onChange={(e) => {
                  const cc = e.target.value;
                  const firstProv = visibleSubProviders.find((sp) => sp.country === cc);
                  onUpdate(split.id, 'local_wallet', {
                    ...split.local_wallet,
                    country_code: cc,
                    provider_code: firstProv?.code || '',
                    provider_label: firstProv ? (isAr ? firstProv.name_ar : firstProv.name_en) : '',
                  });
                }}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm dark:bg-slate-950 dark:border-slate-700"
              >
                {localCountries.map((cc) => (
                  <option key={cc} value={cc}>
                    {COUNTRY_NAMES_AR[cc] || cc}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'الوسيلة / المحفظة المحلية' : 'Local Provider'}</Label>
              <select
                value={split.local_wallet?.provider_code || ''}
                onChange={(e) => {
                  const prov = providersForCountry.find((sp) => sp.code === e.target.value);
                  onUpdate(split.id, 'local_wallet', {
                    ...split.local_wallet,
                    provider_code: e.target.value,
                    provider_label: prov ? (isAr ? prov.name_ar : prov.name_en) : e.target.value,
                  });
                }}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm dark:bg-slate-950 dark:border-slate-700"
              >
                {providersForCountry.map((sp) => (
                  <option key={sp.code} value={sp.code}>
                    {isAr ? sp.name_ar : sp.name_en}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'اسم صاحب الحساب' : 'Account Holder Name'}</Label>
              <Input
                placeholder={isAr ? 'الاسم كما يظهر عند التحويل' : 'Recipient full name'}
                value={split.local_wallet?.account_holder_name || ''}
                onChange={(e) => onUpdate(split.id, 'local_wallet', e.target.value, 'account_holder_name')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">
                {activeProviderMeta
                  ? isAr ? activeProviderMeta.field_hint_ar : activeProviderMeta.field_hint_en
                  : isAr ? 'رقم المحفظة / عنوان InstaPay' : 'Wallet Number / Alias'}
              </Label>
              <Input
                dir="ltr"
                placeholder={activeProviderMeta?.code === 'instapay' ? 'name@instapay or 010...' : '01xxxxxxxxx'}
                value={split.local_wallet?.wallet_identifier || ''}
                onChange={(e) => onUpdate(split.id, 'local_wallet', e.target.value, 'wallet_identifier')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
          </div>
        )}

        {split.method === 'bank_transfer' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'اسم المستفيد الكامل' : 'Beneficiary Full Name'}</Label>
              <Input
                value={split.bank?.full_name || ''}
                onChange={(e) => onUpdate(split.id, 'bank', e.target.value, 'full_name')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'الدولة' : 'Country'}</Label>
              <Input
                value={split.bank?.country || ''}
                onChange={(e) => onUpdate(split.id, 'bank', e.target.value, 'country')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'اسم البنك / Wise' : 'Bank Name / Wise'}</Label>
              <Input
                value={split.bank?.bank_name || ''}
                onChange={(e) => onUpdate(split.id, 'bank', e.target.value, 'bank_name')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'IBAN أو رقم الحساب' : 'IBAN / Account Number'}</Label>
              <Input
                dir="ltr"
                value={split.bank?.iban_or_account || ''}
                onChange={(e) => onUpdate(split.id, 'bank', e.target.value, 'iban_or_account')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs font-semibold">{isAr ? 'SWIFT / BIC (اختياري)' : 'SWIFT / BIC (Optional)'}</Label>
              <Input
                dir="ltr"
                value={split.bank?.swift_optional || ''}
                onChange={(e) => onUpdate(split.id, 'bank', e.target.value, 'swift_optional')}
                className="text-base sm:text-sm pointer-events-auto"
              />
            </div>
          </div>
        )}

        {split.method === 'crypto' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{isAr ? 'الشبكة' : 'Network'}</Label>
              <select
                value={split.crypto?.network || 'TRC-20'}
                onChange={(e) => onUpdate(split.id, 'crypto', e.target.value, 'network')}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm dark:bg-slate-950 dark:border-slate-700"
              >
                <option value="TRC-20">USDT (TRC-20 / TRON)</option>
                <option value="BEP-20">USDT (BEP-20 / BSC)</option>
              </select>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label className="text-xs font-semibold">{isAr ? 'عنوان محفظة USDT' : 'USDT Wallet Address'}</Label>
              <Input
                dir="ltr"
                placeholder={split.crypto?.network === 'BEP-20' ? '0x...' : 'T...'}
                value={split.crypto?.wallet_address || ''}
                onChange={(e) => onUpdate(split.id, 'crypto', e.target.value, 'wallet_address')}
                className="font-mono text-base sm:text-xs pointer-events-auto"
              />
            </div>
          </div>
        )}

        {split.method !== 'recharge_agent' && (
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={Boolean(split.saveMethod)}
              onChange={(e) => onUpdate(split.id, 'saveMethod', e.target.checked)}
              className="h-4 w-4 accent-purple-600"
            />
            <Bookmark className="h-3.5 w-3.5 text-purple-600" />
            <span>{isAr ? 'حفظ هذه الوسيلة للاستخدام السريع في المرات القادمة' : 'Save this payout method for future withdrawals'}</span>
          </label>
        )}

        <div className="pt-1">
          <Input
            className="text-base sm:text-xs bg-slate-50 border-slate-200 dark:bg-slate-950 dark:border-slate-700 pointer-events-auto"
            placeholder={t('s4.agency.withdrawalModal.splitNotePlaceholder')}
            value={split.note}
            onChange={(e) => onUpdate(split.id, 'note', e.target.value)}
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
  const isAr = locale.toLowerCase().startsWith('ar');
  const { user } = useAuth();
  const submitWithdrawal = useWithdrawalSubmission();
  const pricing = useWithdrawalPricing(isOpen);
  const { cycleStatus, refresh: refreshCycleStatus } = useWithdrawalCycleStatus();
  const fixedTiers = useMemo(
    () => (Array.isArray(cycleStatus?.fixed_tiers) ? cycleStatus.fixed_tiers : []),
    [cycleStatus?.fixed_tiers]
  );
  const availableGems = Number(pricing.quote?.available_gems || 0);
  const withdrawableGems = Number(pricing.quote?.withdrawable_gems || 0);
  const { toast } = useToast();

  const scrollBodyRef = useRef(null);
  const {
    isMobileViewport,
    viewportHeight,
    offsetTop,
    isKeyboardOpen,
  } = useVisualViewportKeyboard();
  useKeepFocusedInputVisible(scrollBodyRef, { enabled: isOpen });

  const [methodsConfig, setMethodsConfig] = useState([]);
  const [savedMethods, setSavedMethods] = useState([]);
  const [splits, setSplits] = useState([{ ...DEFAULT_SPLIT_STRUCTURE, id: 'init-1' }]);
  const [overallNote, setOverallNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [rechargeAgents, setRechargeAgents] = useState([]);
  const [loadingAgents, setLoadingAgents] = useState(false);
  const [agentsError, setAgentsError] = useState(false);

  const [checkingExisting, setCheckingExisting] = useState(false);
  const [existingRequest, setExistingRequest] = useState(null);
  const [cycleMonth] = useState(getCurrentCycleMonth());

  const loadConfigAndSaved = useCallback(async () => {
    try {
      const [cfg, saved] = await Promise.all([
        fetchPayoutMethodsConfig(false),
        fetchSavedPayoutMethods().catch(() => []),
      ]);
      if (Array.isArray(cfg) && cfg.length > 0) {
        setMethodsConfig(cfg);
        const firstCode = cfg[0].method_code;
        setSplits((prev) =>
          prev.map((s) =>
            cfg.some((m) => m.method_code === s.method) ? s : { ...s, method: firstCode }
          )
        );
      }
      setSavedMethods(Array.isArray(saved) ? saved : []);
    } catch {
      /* gracefully keep default list */
    }
  }, []);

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
    } finally {
      setLoadingAgents(false);
    }
  }, []);

  const checkExistingRequestThisCycle = useCallback(async () => {
    setCheckingExisting(true);
    try {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr) throw userErr;
      const userId = userData?.user?.id;
      if (!userId) {
        setExistingRequest(null);
        return;
      }

      const targetCycleMonth = cycleStatus?.cycle_month || getCurrentCycleMonth();
      const { data, error } = await supabase
        .from('gem_withdrawal_requests')
        .select('id, status, cycle_month, created_at')
        .eq('user_id', userId)
        .eq('cycle_month', targetCycleMonth)
        .in('status', ['pending', 'approved', 'proof_submitted', 'paid'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      setExistingRequest(data || null);
    } catch {
      setExistingRequest(null);
    } finally {
      setCheckingExisting(false);
    }
  }, [cycleStatus?.cycle_month]);

  useEffect(() => {
    if (isOpen) {
      void loadConfigAndSaved();
      void fetchAgents();
      void checkExistingRequestThisCycle();
      void refreshCycleStatus();
    }
  }, [isOpen, loadConfigAndSaved, fetchAgents, checkExistingRequestThisCycle, refreshCycleStatus]);

  const initialized = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      initialized.current = false;
      return;
    }
    if (pricing.quote && !initialized.current) {
      initialized.current = true;
      const initialAmount = pricing.quote.withdrawable_gems > 0 ? String(pricing.quote.withdrawable_gems) : '';
      const initialUsd = initialAmount
        ? quoteUsd(estimateGemsUsdCents(pricing.quote, Number(initialAmount)))
        : '';
      const defaultMethod = methodsConfig[0]?.method_code || 'recharge_agent';
      setSplits([
        {
          ...DEFAULT_SPLIT_STRUCTURE,
          method: defaultMethod,
          id: `reset-${Date.now()}`,
          gems: initialAmount,
          usdInput: initialUsd === '—' ? '' : initialUsd,
        },
      ]);
      setOverallNote('');
      setIsSubmitting(false);
    }
  }, [isOpen, pricing.quote, methodsConfig]);

  const addSplit = useCallback(() => {
    const defaultMethod = methodsConfig[0]?.method_code || 'recharge_agent';
    setSplits((prev) => [...prev, { ...DEFAULT_SPLIT_STRUCTURE, method: defaultMethod, id: `split-${Date.now()}` }]);
  }, [methodsConfig]);

  const removeSplit = useCallback((id) => {
    setSplits((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== id) : prev));
  }, []);

  const handleUpdateSplit = useCallback(
    (id, field, value, nestedField = null) => {
      setSplits((prev) =>
        prev.map((split) => {
          if (split.id !== id) return split;
          if (nestedField) {
            return { ...split, [field]: { ...split[field], [nestedField]: value } };
          }
          if (field === 'gems') {
            const numeric = parseInt(value || '0', 10) || 0;
            const centsVal = estimateGemsUsdCents(pricing.quote, numeric);
            return {
              ...split,
              gems: value,
              usdInput: value && numeric > 0 && centsVal != null ? quoteUsd(centsVal) : '',
            };
          }
          if (field === 'usdInput') {
            const nextGems = value ? gemsForUsdAmount(pricing.quote, value) : 0;
            return {
              ...split,
              usdInput: value,
              gems: nextGems > 0 ? String(nextGems) : '',
            };
          }
          return { ...split, [field]: value };
        })
      );
    },
    [pricing.quote]
  );

  const applySavedMethod = (saved) => {
    const details = saved?.payout_details || {};
    const targetMethod = saved?.method_code;
    if (!methodsConfig.some((m) => m.method_code === targetMethod)) {
      toast({
        title: isAr ? 'هذه الوسيلة مخفية حالياً من الإدارة' : 'This payout method is currently hidden',
        variant: 'destructive',
      });
      return;
    }

    setSplits((prev) =>
      prev.map((s, idx) => {
        if (idx !== 0) return s;
        const next = { ...s, method: targetMethod, saveMethod: false };
        if (targetMethod === 'paypal') {
          next.paypal = { paypal_email: details.paypal_email || '', confirm_email: details.paypal_email || '' };
        } else if (targetMethod === 'bank_transfer') {
          next.bank = { ...DEFAULT_SPLIT_STRUCTURE.bank, ...details };
        } else if (targetMethod === 'crypto') {
          next.crypto = { ...DEFAULT_SPLIT_STRUCTURE.crypto, ...details };
        } else if (targetMethod === 'local_wallet') {
          next.local_wallet = { ...DEFAULT_SPLIT_STRUCTURE.local_wallet, ...details };
        }
        return next;
      })
    );
  };

  const totalRequested = useMemo(
    () => splits.reduce((sum, split) => sum + (parseInt(split.gems, 10) || 0), 0),
    [splits]
  );

  const selectedFixedTier = useMemo(
    () => fixedTiers.find((ft) => Number(ft.gems) === totalRequested) || null,
    [fixedTiers, totalRequested]
  );

  const remaining = useMemo(() => (availableGems || 0) - totalRequested, [availableGems, totalRequested]);
  const isOverWithdrawable =
    pricing.status === 'ready' && !selectedFixedTier && totalRequested > withdrawableGems;
  const isOverLimit = remaining < 0 || isOverWithdrawable;
  const rawSplitCents = estimateSplitCentsList(
    pricing.quote,
    splits.map((s) => Number(s.gems) || 0)
  );
  const splitCents = useMemo(() => {
    if (!selectedFixedTier || totalRequested <= 0) return rawSplitCents;
    const tierCents = Math.round(Number(selectedFixedTier.payout_usd || 0) * 100);
    let allocated = 0;
    let cumulative = 0;
    return splits.map((s) => {
      const g = Number(s.gems) || 0;
      cumulative += g;
      const next = Math.floor((tierCents * cumulative) / totalRequested);
      const part = next - allocated;
      allocated = next;
      return part;
    });
  }, [selectedFixedTier, totalRequested, rawSplitCents, splits]);
  const totalRequestedCents = selectedFixedTier
    ? Math.round(Number(selectedFixedTier.payout_usd || 0) * 100)
    : estimateGemsUsdCents(pricing.quote, totalRequested);
  const quoteReady = pricing.status === 'ready' && !!splitCents;
  const activeRequiredMinUsd = useMemo(() => {
    const selectedMins = splits
      .map((s) => {
        const cfg = methodsConfig.find((m) => m.method_code === s.method);
        return Number(cfg?.min_usd || 100);
      })
      .filter((n) => Number.isFinite(n) && n > 0);
    if (selectedMins.length > 0) return Math.min(...selectedMins);
    return Number(pricing.quote?.min_payout_usd || 20);
  }, [splits, methodsConfig, pricing.quote?.min_payout_usd]);
  const lowestEnabledMinUsd = useMemo(() => {
    if (methodsConfig.length > 0) {
      return Math.min(...methodsConfig.map((m) => Number(m.min_usd || 100)));
    }
    return Number(pricing.quote?.min_payout_usd || 20);
  }, [methodsConfig, pricing.quote?.min_payout_usd]);
  const splitLimitIssue = useMemo(() => {
    if (!quoteReady || !Array.isArray(splitCents)) return null;
    for (let i = 0; i < splits.length; i += 1) {
      const split = splits[i];
      const gemsVal = Number(split.gems) || 0;
      if (gemsVal <= 0) continue;
      const cfg = methodsConfig.find((m) => m.method_code === split.method);
      const methodMinUsd = Number(cfg?.min_usd || 100);
      const methodMaxUsd = Number(cfg?.max_usd || 25000);
      const cents = Number(splitCents[i] || 0);
      if (cents < Math.round(methodMinUsd * 100)) {
        return {
          type: 'min',
          methodLabel: isAr ? cfg?.title_ar || split.method : cfg?.title_en || split.method,
          limitUsd: methodMinUsd,
          currentUsd: quoteUsd(cents),
        };
      }
      if (cents > Math.round(methodMaxUsd * 100)) {
        return {
          type: 'max',
          methodLabel: isAr ? cfg?.title_ar || split.method : cfg?.title_en || split.method,
          limitUsd: methodMaxUsd,
          currentUsd: quoteUsd(cents),
        };
      }
    }
    return null;
  }, [quoteReady, splitCents, splits, methodsConfig, isAr]);
  const belowMinimum =
    pricing.status === 'ready' &&
    Number(pricing.quote?.usd_cents || 0) < Math.round(lowestEnabledMinUsd * 100);
  const requestedBelowMinimum =
    pricing.status === 'ready' &&
    !belowMinimum &&
    totalRequested > 0 &&
    Boolean(splitLimitIssue);
  const minGemsNeeded = useMemo(
    () => minGemsForMinimumPayout(pricing.quote, activeRequiredMinUsd),
    [pricing.quote, activeRequiredMinUsd]
  );
  const hasActiveRequestForThisCycle =
    !!existingRequest || Number(cycleStatus?.user_requests_this_cycle || 0) >= 1;
  const cycleClosedBlocked = !cycleStatus?.is_open;

  const handleSelectFixedTier = useCallback(
    (tier) => {
      const gemsStr = String(Number(tier.gems));
      const usdStr = Number(tier.payout_usd).toFixed(2);
      setSplits((prev) =>
        prev.map((s, idx) =>
          idx === 0
            ? { ...s, gems: gemsStr, usdInput: usdStr }
            : { ...s, gems: '', usdInput: '' }
        )
      );
    },
    []
  );

  const handleSubmit = async () => {
    if (checkingExisting || !quoteReady || methodsConfig.length === 0) return;

    if (cycleClosedBlocked) {
      toast({
        title: isAr ? 'دورة السحب مغلقة حالياً' : 'Withdrawal cycle is closed',
        description: isAr
          ? 'تُتاح طلبات سحب الأرباح من يوم 1 إلى يوم 7 من كل شهر عند فتح الدورة من لوحة الإدارة.'
          : 'Withdrawal requests open from day 1 to day 7 each month when opened by Administration.',
        variant: 'destructive',
      });
      return;
    }

    if (hasActiveRequestForThisCycle) {
      toast({
        title: t('s4.agency.withdrawalModal.toasts.alreadySubmittedTitle'),
        description: existingRequest?.id
          ? t('s4.agency.withdrawalModal.toasts.alreadySubmittedWithId', { id: existingRequest.id })
          : isAr
            ? 'تم إرسال طلب سحب واحد بالفعل لهذه الدورة الشهرية.'
            : 'You have already submitted 1 withdrawal request for this monthly cycle.',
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
    if (splitLimitIssue || requestedBelowMinimum) {
      toast({
        title: t('s4.agency.withdrawalModal.toasts.validationErrorTitle'),
        description: splitLimitIssue
          ? isAr
            ? splitLimitIssue.type === 'max'
              ? `الحد الأقصى لوسيلة (${splitLimitIssue.methodLabel}) هو $${splitLimitIssue.limitUsd.toFixed(2)}.`
              : `الحد الأدنى لوسيلة (${splitLimitIssue.methodLabel}) هو $${splitLimitIssue.limitUsd.toFixed(2)} (المحدد حالياً $${splitLimitIssue.currentUsd}).`
            : splitLimitIssue.type === 'max'
              ? `Maximum limit for ${splitLimitIssue.methodLabel} is $${splitLimitIssue.limitUsd.toFixed(2)}.`
              : `Minimum for ${splitLimitIssue.methodLabel} is $${splitLimitIssue.limitUsd.toFixed(2)} (currently $${splitLimitIssue.currentUsd}).`
          : isAr
            ? `الحد الأدنى للسحب النقدي هو $${activeRequiredMinUsd.toFixed(2)}.`
            : `Minimum withdrawal is $${activeRequiredMinUsd.toFixed(2)}.`,
        variant: 'destructive',
      });
      return;
    }

    const validatedSplits = [];
    for (const split of splits) {
      const gems = Number(split.gems) || 0;
      if (gems <= 0) continue;

      const rawDetails =
        split.method === 'bank_transfer'
          ? split.bank
          : split.method === 'paypal'
            ? split.paypal
            : split.method === 'crypto'
              ? split.crypto
              : split.method === 'local_wallet'
                ? split.local_wallet
                : {};

      const check = validatePayoutSplitDetails(split.method, rawDetails, { agentId: split.agentId });
      if (!check.valid) {
        toast({
          title: t('s4.agency.withdrawalModal.toasts.validationErrorTitle'),
          description: check.message,
          variant: 'destructive',
        });
        return;
      }
      validatedSplits.push({ split, gems, normalizedDetails: check.normalized });
    }

    try {
      setIsSubmitting(true);

      const payloadSplits = validatedSplits.map(({ split, gems, normalizedDetails }) => ({
        payout_method: split.method,
        gems,
        recharge_agent_id: split.method === 'recharge_agent' ? parseInt(split.agentId, 10) : null,
        payout_details: normalizedDetails,
        note: split.note || '',
      }));

      const result = await submitWithdrawal({
        p_splits: payloadSplits,
        p_note: overallNote || null,
      });
      if (!result) return;
      const { data, error } = result;

      if (error) throw error;
      if (data && data.success === false) {
        const rpcErr = new Error(data.error);
        rpcErr.rpcData = data;
        throw rpcErr;
      }

      // Persist saved payout details when user opted in
      if (user?.id) {
        for (const { split, normalizedDetails } of validatedSplits) {
          if (split.saveMethod && split.method !== 'recharge_agent') {
            const label =
              split.method === 'paypal'
                ? `PayPal: ${normalizedDetails.paypal_email}`
                : split.method === 'crypto'
                  ? `USDT ${normalizedDetails.network}: ${normalizedDetails.wallet_address.slice(0, 8)}...`
                  : split.method === 'local_wallet'
                    ? `${normalizedDetails.provider_label}: ${normalizedDetails.wallet_identifier}`
                    : `${normalizedDetails.bank_name}: ${normalizedDetails.iban_or_account.slice(-6)}`;
            await saveUserPayoutMethod({
              userId: user.id,
              methodCode: split.method,
              label,
              payoutDetails: normalizedDetails,
            }).catch(() => {});
          }
        }
      }

      toast({
        title: t('s4.agency.withdrawalModal.toasts.requestSubmittedTitle'),
        description: t('s4.agency.withdrawalModal.toasts.requestSubmittedDesc', { id: data.request_id }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      await Promise.all([
        checkExistingRequestThisCycle(),
        refreshCycleStatus(),
        pricing.refresh(),
      ]);
      if (!result.isCurrent()) return;
      if (onSuccess) {
        onSuccess({
          requestId: data.request_id,
          gemsRequested: totalRequested,
          payoutUsd: data.payout_usd,
        });
      }
      onClose(false);
    } catch (err) {
      const rawMsg = err.message || '';
      let msg = rawMsg || t('s4.agency.withdrawalModal.errors.requestFailed');
      if (rawMsg === 'withdrawal_not_in_window') {
        msg = isAr
          ? 'دورة السحب مغلقة حالياً. تُتاح طلبات السحب من يوم 1 إلى يوم 7 من كل شهر عند فتحها من الإدارة.'
          : 'Withdrawal window is closed. Requests open days 1–7 each month when opened by Administration.';
      } else if (rawMsg === 'already_submitted_this_cycle') {
        msg = isAr
          ? 'لا يمكن إرسال أكثر من طلب سحب واحد في نفس الدورة الشهرية.'
          : 'Only 1 withdrawal request is allowed per user per monthly cycle.';
      } else if (rawMsg === 'payout_method_unavailable') {
        msg = isAr ? 'وسيلة السحب المختارة مخفية أو معطلة حالياً.' : 'Selected payout method is currently unavailable.';
      } else if (rawMsg === 'split_below_method_minimum' || rawMsg === 'below_minimum_payout') {
        msg = isAr
          ? `المبلغ أقل من الحد الأدنى المسموح لوسيلة السحب المختارة ($${Number(err?.rpcData?.min_usd || activeRequiredMinUsd).toFixed(2)}).`
          : `Amount is below the minimum required ($${Number(err?.rpcData?.min_usd || activeRequiredMinUsd).toFixed(2)}) for this payout method.`;
      } else if (rawMsg === 'split_above_method_maximum') {
        msg = isAr
          ? `المبلغ يتجاوز الحد الأقصى المسموح لوسيلة السحب المختارة ($${Number(err?.rpcData?.max_usd || 0).toFixed(2)}).`
          : `Amount exceeds the maximum allowed ($${Number(err?.rpcData?.max_usd || 0).toFixed(2)}) for this payout method.`;
      } else if (rawMsg === 'insufficient_cycle_balance') {
        msg = t('s4.agency.withdrawalModal.errors.insufficientCycleBalance');
      } else if (rawMsg === 'insufficient_gems') {
        msg = t('s4.agency.withdrawalModal.errors.insufficientGems');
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
        style={
          isMobileViewport
            ? {
                top: `${offsetTop + 8}px`,
                height: `${Math.max(260, viewportHeight - 16)}px`,
                maxHeight: `${Math.max(260, viewportHeight - 16)}px`,
              }
            : undefined
        }
        className={cn(
          'w-[calc(100vw-16px)] max-w-3xl flex flex-col p-0 bg-white dark:bg-slate-950 z-50 pointer-events-auto rounded-2xl',
          isMobileViewport ? 'translate-y-0 max-h-none' : 'max-h-[90vh]'
        )}
      >
        <DialogHeader className="px-4 sm:px-6 py-3.5 sm:py-4 border-b dark:border-slate-800 shrink-0">
          <DialogTitle>{t('s4.agency.withdrawalModal.title')}</DialogTitle>
          <DialogDescription className="text-xs sm:text-sm">
            {isCycleWithdrawal
              ? t('s4.agency.withdrawalModal.subtitleCycle')
              : t('s4.agency.withdrawalModal.subtitleSplit')}
            <span className="ms-2 text-xs text-slate-400">
              {t('s4.agency.withdrawalModal.cycleLabel', { month: cycleMonth })}
            </span>
          </DialogDescription>
        </DialogHeader>

        <div
          ref={scrollBodyRef}
          className={cn(
            'flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5 pointer-events-auto',
            isMobileViewport && isKeyboardOpen ? 'pb-44' : ''
          )}
        >
          <WithdrawalWindowNotice cycleStatus={cycleStatus} isAr={isAr} />

          {fixedTiers.length > 0 && pricing.quote?.source !== 'family' && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 dark:border-indigo-900/60 dark:bg-indigo-950/20 p-3.5 space-y-2.5">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-indigo-950 dark:text-indigo-200">
                  {isAr
                    ? 'اختر فئة الجواهر الثابتة المطلوب سحبها'
                    : 'Choose Your Fixed Gem Payout Tier'}
                </p>
                <p className="text-[11px] text-indigo-800/90 dark:text-indigo-300/90">
                  {isAr
                    ? 'أنت تحدد الفئة بنفسك وتحتفظ بباقي الجواهر في رصيدك — لا يوجد إلزام بسحب كامل الرصيد في نفس الدورة.'
                    : 'Select the fixed tier you want to withdraw and keep all remaining gems in your wallet for future cycles.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {fixedTiers.map((tier) => {
                  const tierGems = Number(tier.gems || 0);
                  const tierUsd = Number(tier.payout_usd || 0);
                  const affordable = availableGems >= tierGems;
                  const active = totalRequested === tierGems;
                  return (
                    <button
                      key={tier.id || tierGems}
                      type="button"
                      disabled={!affordable}
                      onClick={() => handleSelectFixedTier(tier)}
                      className={cn(
                        'rounded-lg border px-2.5 py-1.5 text-xs font-bold transition flex items-center gap-1',
                        active
                          ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                          : affordable
                            ? 'border-indigo-200 bg-white text-indigo-900 hover:border-indigo-400 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-200'
                            : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-600'
                      )}
                      dir="ltr"
                    >
                      <span>{tierGems.toLocaleString(locale)} 💎</span>
                      <span>= ${tierUsd.toFixed(0)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {checkingExisting ? (
            <Alert className="bg-slate-50 border-slate-200">
              <Loader2 className="h-4 w-4 animate-spin" />
              <AlertTitle className="me-2">{t('s4.agency.withdrawalModal.checkingTitle')}</AlertTitle>
              <AlertDescription className="me-2">{t('s4.agency.withdrawalModal.checkingDesc')}</AlertDescription>
            </Alert>
          ) : hasActiveRequestForThisCycle ? (
            <Alert className="bg-amber-50 border-amber-200 text-amber-800">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle className="me-2">{t('s4.agency.withdrawalModal.existsAlertTitle')}</AlertTitle>
              <AlertDescription className="me-2">
                {existingRequest?.id
                  ? t('s4.agency.withdrawalModal.existsAlertDesc', { id: existingRequest.id })
                  : isAr
                    ? 'تم إرسال طلب سحب واحد بالفعل لهذه الدورة الشهرية.'
                    : 'You have already submitted 1 withdrawal request for this monthly cycle.'}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-xs sm:text-sm">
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
            <Button variant="outline" size="sm" onClick={pricing.refresh} disabled={pricing.status === 'loading'}>
              {t('s4.agency.withdrawalModal.refreshPrice')}
            </Button>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-4 p-3 sm:p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
            <div className="min-w-0">
              <Label className="text-[10px] sm:text-xs text-slate-500 uppercase">
                {isCycleWithdrawal ? t('s4.agency.withdrawalModal.cycleLimit') : t('s4.agency.withdrawalModal.available')}
              </Label>
              <div className="text-sm sm:text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1 truncate">
                {(availableGems || 0).toLocaleString(locale)}
                <Diamond className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-500 fill-blue-500 shrink-0" />
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 font-medium">${quoteUsd(pricing.quote?.usd_cents)}</div>
            </div>
            <div className="min-w-0">
              <Label className="text-[10px] sm:text-xs text-slate-500 uppercase">{t('s4.agency.withdrawalModal.requested')}</Label>
              <div className={cn('text-sm sm:text-xl font-bold flex items-center gap-1 truncate', isOverLimit ? 'text-red-600' : 'text-slate-900 dark:text-slate-100')}>
                {totalRequested.toLocaleString(locale)}
                <Diamond className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-500 fill-blue-500 shrink-0" />
              </div>
              <div className="text-[11px] sm:text-xs text-emerald-700 dark:text-emerald-400 font-bold">
                {pricing.status === 'ready'
                  ? `$${quoteUsd(totalRequestedCents)}`
                  : t('s4.agency.withdrawalModal.selectFullTier')}
              </div>
            </div>
            <div className="min-w-0">
              <Label className="text-[10px] sm:text-xs text-slate-500 uppercase">{t('s4.agency.withdrawalModal.remaining')}</Label>
              <div className={cn('text-sm sm:text-xl font-bold flex items-center gap-1 truncate', isOverLimit ? 'text-red-600' : 'text-green-600')}>
                {remaining.toLocaleString(locale)}
                <Diamond className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-500 fill-blue-500 shrink-0" />
              </div>
              <div className="text-[11px] sm:text-xs text-slate-500 font-medium truncate">{t('s4.agency.withdrawalModal.carryoverHint')}</div>
            </div>
          </div>

          {savedMethods.length > 0 && (
            <div className="rounded-xl border border-purple-100 bg-purple-50/50 dark:border-purple-900/40 dark:bg-purple-950/20 p-3 space-y-2">
              <p className="text-xs font-bold text-purple-900 dark:text-purple-200 flex items-center gap-1.5">
                <Bookmark className="h-3.5 w-3.5" />
                {isAr ? 'وسائل السحب المحفوظة (اختيار بنقرة واحدة):' : 'Saved Payout Methods (Quick Fill):'}
              </p>
              <div className="flex flex-wrap gap-2">
                {savedMethods.map((sv) => (
                  <div
                    key={sv.id}
                    className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-white dark:border-purple-800 dark:bg-slate-900 px-2.5 py-1 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => applySavedMethod(sv)}
                      className="font-semibold text-purple-800 dark:text-purple-200 hover:underline"
                    >
                      {sv.label}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteSavedPayoutMethod(sv.id).catch(() => {});
                        setSavedMethods((prev) => prev.filter((item) => item.id !== sv.id));
                      }}
                      className="text-slate-400 hover:text-rose-600 ms-1"
                      aria-label="Delete saved method"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isOverLimit && (
            <div className="bg-red-50 text-red-700 p-3 rounded-lg flex items-start gap-2 text-xs sm:text-sm border border-red-100">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>
                {isOverWithdrawable && remaining >= 0
                  ? isAr
                    ? `الحد الأقصى القابل للسحب حالياً هو ${withdrawableGems.toLocaleString(locale)} جوهرة ($${quoteUsd(pricing.quote?.usd_cents)} USD).`
                    : `Maximum withdrawable amount is ${withdrawableGems.toLocaleString(locale)} Gems ($${quoteUsd(pricing.quote?.usd_cents)} USD).`
                  : t('s4.agency.withdrawalModal.overLimitBy', { gems: Math.abs(remaining).toLocaleString(locale) })}
              </span>
            </div>
          )}

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t('s4.agency.withdrawalModal.paymentSplits')}
              </h3>
              <Button onClick={addSplit} variant="outline" size="sm" className="h-8 gap-1 pointer-events-auto">
                <Plus className="w-3.5 h-3.5" /> {t('s4.agency.withdrawalModal.addSplit')}
              </Button>
            </div>

            {methodsConfig.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
                {isAr
                  ? 'لا توجد وسائل سحب متاحة حالياً. يرجى المحاولة لاحقاً.'
                  : 'No payout methods are currently visible or enabled.'}
              </div>
            ) : (
              <div className="space-y-4">
                {splits.map((split, index) => (
                  <SplitRow
                    key={split.id}
                    split={split}
                    usdCents={splitCents?.[index]}
                    withdrawableGems={withdrawableGems}
                    canFillMax={splits.length === 1}
                    locale={locale}
                    onUpdate={handleUpdateSplit}
                    onRemove={removeSplit}
                    methodsConfig={methodsConfig}
                    rechargeAgents={rechargeAgents}
                    loadingAgents={loadingAgents}
                    agentsError={agentsError}
                    onRetryAgents={fetchAgents}
                    canRemove={splits.length > 1}
                    isAr={isAr}
                  />
                ))}
              </div>
            )}
          </div>

          {requestedBelowMinimum && splitLimitIssue && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs sm:text-sm text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {isAr
                    ? `المبلغ المطلوب حالياً $${quoteUsd(totalRequestedCents)} (${totalRequested.toLocaleString(locale)} جوهرة)`
                    : `Requested amount is $${quoteUsd(totalRequestedCents)} (${totalRequested.toLocaleString(locale)} Gems)`}
                </p>
                <p className="text-xs text-amber-800">
                  {isAr
                    ? splitLimitIssue.type === 'max'
                      ? `الحد الأقصى لوسيلة (${splitLimitIssue.methodLabel}) هو $${splitLimitIssue.limitUsd.toFixed(2)}.`
                      : `الحد الأدنى لوسيلة (${splitLimitIssue.methodLabel}) هو $${splitLimitIssue.limitUsd.toFixed(2)}.`
                    : splitLimitIssue.type === 'max'
                      ? `Maximum for ${splitLimitIssue.methodLabel} is $${splitLimitIssue.limitUsd.toFixed(2)}.`
                      : `Minimum for ${splitLimitIssue.methodLabel} is $${splitLimitIssue.limitUsd.toFixed(2)}.`}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2 pt-4 border-t dark:border-slate-800">
            <Label>{t('s4.agency.withdrawalModal.requestNote')}</Label>
            <Textarea
              placeholder={t('s4.agency.withdrawalModal.requestNotePlaceholder')}
              value={overallNote}
              onChange={(e) => setOverallNote(e.target.value)}
              className="min-h-[60px] text-base sm:text-sm pointer-events-auto"
            />
          </div>

          {belowMinimum && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {isAr
                    ? `أقل حد متاح للسحب النقدي يبدأ من $${lowestEnabledMinUsd.toFixed(2)}`
                    : `Minimum cash withdrawal starts at $${lowestEnabledMinUsd.toFixed(2)}`}
                </p>
                <p className="text-xs text-amber-800">
                  {isAr
                    ? `رصيدك القابل للسحب حالياً $${quoteUsd(pricing.quote?.usd_cents)} من أصل $${lowestEnabledMinUsd.toFixed(2)} المطلوبة.`
                    : `Your withdrawable balance is currently $${quoteUsd(pricing.quote?.usd_cents)} of $${lowestEnabledMinUsd.toFixed(2)} required.`}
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

        <DialogFooter className="px-4 sm:px-6 py-3 sm:py-4 border-t bg-slate-50 dark:border-slate-800 dark:bg-slate-900 shrink-0 flex items-center justify-between sm:justify-end gap-2 pointer-events-auto">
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
              cycleClosedBlocked ||
              belowMinimum ||
              requestedBelowMinimum ||
              methodsConfig.length === 0 ||
              isSubmitting ||
              checkingExisting ||
              hasActiveRequestForThisCycle ||
              isOverLimit ||
              totalRequested <= 0
            }
            className="bg-purple-600 hover:bg-purple-700 text-white min-w-[120px] pointer-events-auto"
            type="submit"
          >
            {isSubmitting ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : t('s4.agency.withdrawalModal.submitRequest')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
