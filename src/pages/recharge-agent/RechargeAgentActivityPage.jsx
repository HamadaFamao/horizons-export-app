import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import {
  ArrowLeft,
  RefreshCw,
  Loader2,
  Coins,
  ArrowUpCircle,
  ArrowDownCircle,
  ArrowRightLeft,
  BadgeDollarSign,
  Gift,
  Building2,
  ShieldCheck,
  Hash,
  Receipt,
  CalendarClock,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { DEFAULT_AVATAR } from '@/lib/constants';

const SUB_TYPE_CONFIG = {
  direct_topup: {
    labelAr: 'شحن رصيد مباشر',
    labelEn: 'Direct Balance Top-up',
    badgeAr: 'شحن مباشر',
    badgeEn: 'Direct Top-up',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
    icon: ArrowUpCircle,
    color: 'text-emerald-600 dark:text-emerald-400',
    bg: 'bg-emerald-50 dark:bg-emerald-950/50',
    amountColor: 'text-emerald-600 dark:text-emerald-400',
    prefix: '+',
  },
  payout_compensation: {
    labelAr: 'تعويض أرباح سحب',
    labelEn: 'Withdrawal Payout Compensation',
    badgeAr: 'تعويض أرباح',
    badgeEn: 'Payout Comp',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
    icon: BadgeDollarSign,
    color: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-50 dark:bg-amber-950/50',
    amountColor: 'text-emerald-600 dark:text-emerald-400',
    prefix: '+',
  },
  commission: {
    labelAr: 'عمولة / مكافأة',
    labelEn: 'Commission / Bonus',
    badgeAr: 'عمولة',
    badgeEn: 'Commission',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-800',
    icon: Gift,
    color: 'text-purple-600 dark:text-purple-400',
    bg: 'bg-purple-50 dark:bg-purple-950/50',
    amountColor: 'text-emerald-600 dark:text-emerald-400',
    prefix: '+',
  },
  regional_transfer: {
    labelAr: 'تحويل من الإدارة الإقليمية',
    labelEn: 'Regional Division Transfer',
    badgeAr: 'إدارة إقليمية',
    badgeEn: 'Regional Transfer',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
    icon: Building2,
    color: 'text-sky-600 dark:text-sky-400',
    bg: 'bg-sky-50 dark:bg-sky-950/50',
    amountColor: 'text-emerald-600 dark:text-emerald-400',
    prefix: '+',
  },
  deduction: {
    labelAr: 'خصم من الرصيد',
    labelEn: 'Balance Deduction',
    badgeAr: 'خصم',
    badgeEn: 'Deduction',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
    icon: ArrowDownCircle,
    color: 'text-rose-500 dark:text-rose-400',
    bg: 'bg-rose-50 dark:bg-rose-950/50',
    amountColor: 'text-rose-600 dark:text-rose-400',
    prefix: '-',
  },
  client_transfer: {
    labelAr: 'تحويل مباشر إلى عميل',
    labelEn: 'Direct Client Transfer',
    badgeAr: 'تحويل لعميل',
    badgeEn: 'Client Transfer',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
    icon: ArrowRightLeft,
    color: 'text-indigo-600 dark:text-indigo-400',
    bg: 'bg-indigo-50 dark:bg-indigo-950/50',
    amountColor: 'text-indigo-600 dark:text-indigo-400',
    prefix: '-',
  },
  escrow_release: {
    labelAr: 'إفراج ضمان شراء',
    labelEn: 'Escrow Order Release',
    badgeAr: 'ضمان شراء',
    badgeEn: 'Escrow Release',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800',
    icon: ShieldCheck,
    color: 'text-teal-600 dark:text-teal-400',
    bg: 'bg-teal-50 dark:bg-teal-950/50',
    amountColor: 'text-indigo-600 dark:text-indigo-400',
    prefix: '-',
  },
};

const FILTER_TABS = [
  { id: 'all', labelAr: 'الكل', labelEn: 'All' },
  { id: 'payout_compensation', labelAr: 'تعويض أرباح', labelEn: 'Payout Comp' },
  { id: 'direct_topup', labelAr: 'شحن مباشر', labelEn: 'Direct Top-up' },
  { id: 'commission', labelAr: 'عمولة / مكافأة', labelEn: 'Commission' },
  { id: 'client_transfer', labelAr: 'تحويل للعملاء', labelEn: 'Client Transfers' },
  { id: 'deduction', labelAr: 'خصم', labelEn: 'Deductions' },
];

function resolveSubType(item) {
  if (item?.sub_type && SUB_TYPE_CONFIG[item.sub_type]) return item.sub_type;
  if (item?.type === 'transfer') {
    return String(item?.note || '').toLowerCase().includes('escrow')
      ? 'escrow_release'
      : 'client_transfer';
  }
  if (item?.type === 'deduct' || Number(item?.amount || 0) < 0) return 'deduction';
  const note = String(item?.note || '');
  if (/(batch\s*#[0-9]+|compensation|withdrawal\s*request\s*#[0-9]+)/i.test(note)) {
    return 'payout_compensation';
  }
  if (/(regional|إدارة\s*إقليمية|مدير\s*الإدارة|director)/i.test(note)) {
    return 'regional_transfer';
  }
  if (/(commission|عمول|مكافأ|هدية|gift|reward)/i.test(note)) {
    return 'commission';
  }
  return 'direct_topup';
}

function formatExactDateTime(dateInput, locale) {
  if (!dateInput) return '—';
  try {
    const d = new Date(dateInput);
    return d.toLocaleString(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatRelativeTime(dateInput, locale) {
  try {
    const date = new Date(dateInput);
    const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
    const absSeconds = Math.abs(diffSeconds);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (absSeconds < 60) return rtf.format(diffSeconds, 'second');
    const diffMinutes = Math.round(diffSeconds / 60);
    if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, 'minute');
    const diffHours = Math.round(diffMinutes / 60);
    if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
    const diffDays = Math.round(diffHours / 24);
    if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');
    const diffMonths = Math.round(diffDays / 30);
    if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
    return rtf.format(Math.round(diffDays / 365), 'year');
  } catch {
    return dateInput ? new Date(dateInput).toLocaleDateString(locale) : '—';
  }
}

export default function RechargeAgentActivityPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const navigate = useNavigate();
  const { user } = useAuth();

  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [balance, setBalance] = useState(0);
  const [error, setError] = useState(null);
  const [activeFilter, setActiveFilter] = useState('all');

  const fetchData = useCallback(async () => {
    if (!user?.id) return;
    try {
      setError(null);
      const [{ data: acts, error: actErr }, { data: bal }] = await Promise.all([
        supabase.rpc('get_recharge_agent_activity', { p_limit: 100 }),
        supabase.rpc('get_recharge_agent_balance_for_current_user'),
      ]);

      if (actErr) throw actErr;
      setActivities(Array.isArray(acts) ? acts : []);
      setBalance(bal || 0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const enrichedActivities = useMemo(
    () => activities.map((item) => ({ ...item, _subType: resolveSubType(item) })),
    [activities]
  );

  const filteredActivities = useMemo(() => {
    if (activeFilter === 'all') return enrichedActivities;
    if (activeFilter === 'client_transfer') {
      return enrichedActivities.filter(
        (a) => a._subType === 'client_transfer' || a._subType === 'escrow_release'
      );
    }
    return enrichedActivities.filter((a) => a._subType === activeFilter);
  }, [enrichedActivities, activeFilter]);

  const totalTopups = activities
    .filter((a) => a.type === 'topup')
    .reduce((s, a) => s + Number(a.amount), 0);
  const totalDeductions = activities
    .filter((a) => a.type === 'deduct')
    .reduce((s, a) => s + Math.abs(Number(a.amount)), 0);
  const totalTransfers = activities
    .filter((a) => a.type === 'transfer')
    .reduce((s, a) => s + Math.abs(Number(a.amount)), 0);

  return (
    <div dir={i18n.dir()} className="min-h-screen bg-gray-50 dark:bg-slate-950 pb-20">
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 px-4 py-3 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => navigate('/recharge-agent')}
            aria-label={t('s4.agency.agentActivity.backAria')}
            className="-ms-2 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full"
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
          </Button>
          <h1 className="text-xl font-bold text-gray-900 dark:text-slate-100">
            {t('s4.agency.agentActivity.title')}
          </h1>
        </div>
        <Button
          variant="ghost"
          size="icon"
          onClick={handleRefresh}
          disabled={refreshing}
          aria-label={t('s4.agency.agentActivity.refreshAria')}
        >
          <RefreshCw className={cn('w-5 h-5', refreshing && 'animate-spin')} />
        </Button>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">
        <div className="bg-gradient-to-br from-indigo-900 to-purple-800 rounded-2xl p-5 text-white shadow-lg">
          <p className="text-indigo-200 text-xs font-medium uppercase tracking-wider mb-1">
            {t('s4.agency.agentActivity.currentBalance')}
          </p>
          <p className="text-4xl font-bold" dir="ltr">{balance.toLocaleString('en-US')}</p>
          <p className="text-indigo-200 text-sm mt-1">
            {t('s4.agency.agentActivity.coinsLabel')}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center shadow-sm">
            <p className="text-xs text-gray-500 dark:text-slate-400 mb-1">
              {t('s4.agency.agentActivity.totalAdded')}
            </p>
            <p className="text-base sm:text-lg font-bold text-emerald-600 dark:text-emerald-400" dir="ltr">
              +{totalTopups.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-gray-400">
              {t('s4.agency.agentActivity.coinsUnit')}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center shadow-sm">
            <p className="text-xs text-gray-500 dark:text-slate-400 mb-1">
              {t('s4.agency.agentActivity.transferred')}
            </p>
            <p className="text-base sm:text-lg font-bold text-indigo-600 dark:text-indigo-400" dir="ltr">
              -{totalTransfers.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-gray-400">
              {t('s4.agency.agentActivity.coinsUnit')}
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-center shadow-sm">
            <p className="text-xs text-gray-500 dark:text-slate-400 mb-1">
              {t('s4.agency.agentActivity.deducted')}
            </p>
            <p className="text-base sm:text-lg font-bold text-rose-500 dark:text-rose-400" dir="ltr">
              -{totalDeductions.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-gray-400">
              {t('s4.agency.agentActivity.coinsUnit')}
            </p>
          </div>
        </div>

        {/* Category filter pills */}
        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={cn(
                  'px-3 py-1.5 rounded-full text-xs font-bold border transition-colors',
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                )}
              >
                {isAr ? tab.labelAr : tab.labelEn}
              </button>
            );
          })}
        </div>

        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-700 dark:text-slate-300">
              {t('s4.agency.agentActivity.transactionHistory')}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? `${filteredActivities.length} عملية`
                : `${filteredActivities.length} item(s)`}
            </span>
          </div>

          {loading ? (
            <div className="py-12 text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-indigo-500" />
            </div>
          ) : error ? (
            <div className="py-8 text-center text-red-500">{error}</div>
          ) : filteredActivities.length === 0 ? (
            <div className="py-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
              <Coins className="w-12 h-12 mx-auto text-gray-300 dark:text-slate-600 mb-3" />
              <p className="text-gray-500 dark:text-slate-400">
                {t('s4.agency.agentActivity.noTransactions')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredActivities.map((item, idx) => {
                const subType = item._subType;
                const config = SUB_TYPE_CONFIG[subType] || SUB_TYPE_CONFIG.direct_topup;
                const Icon = config.icon;
                const absAmount = Math.abs(Number(item.amount));
                const isTransfer = subType === 'client_transfer' || subType === 'escrow_release';
                const isComp = subType === 'payout_compensation';
                const reqIds = Array.isArray(item.request_ids)
                  ? item.request_ids.filter(Boolean)
                  : [];

                return (
                  <div
                    key={`${subType}-${item.record_id || idx}`}
                    className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className={cn('p-2.5 rounded-full shrink-0 mt-0.5', config.bg)}>
                        <Icon className={cn('w-5 h-5', config.color)} />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-sm text-gray-900 dark:text-slate-100">
                            {isAr ? config.labelAr : config.labelEn}
                          </p>
                          <span
                            className={cn(
                              'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold',
                              config.badgeClass
                            )}
                          >
                            {isAr ? config.badgeAr : config.badgeEn}
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                          <CalendarClock className="w-3 h-3 shrink-0" />
                          <span>{item.created_at ? formatRelativeTime(item.created_at, locale) : '—'}</span>
                          <span>•</span>
                          <span dir="ltr">{formatExactDateTime(item.created_at, locale)}</span>
                        </p>
                      </div>

                      <div className="text-end shrink-0" dir="ltr">
                        <p className={cn('font-black text-base sm:text-lg', config.amountColor)}>
                          {config.prefix}
                          {absAmount.toLocaleString('en-US')}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {t('s4.agency.agentActivity.coinsUnit')}
                        </p>
                      </div>
                    </div>

                    {/* Outgoing Transfer: full client details */}
                    {isTransfer && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <img
                            src={item.client_avatar_url || DEFAULT_AVATAR}
                            alt={item.client_name || 'Client'}
                            className="w-8 h-8 rounded-full object-cover border border-white dark:border-slate-700 shadow-sm shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {item.client_name || (isAr ? 'عميل' : 'Client')}
                            </p>
                            <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-mono" dir="ltr">
                              ID #{item.client_profile_id || '—'}
                            </p>
                          </div>
                        </div>
                        {item.record_id && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300" dir="ltr">
                            <Hash className="w-3 h-3" />
                            {isAr ? `تحويل #${item.record_id}` : `TX #${item.record_id}`}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Withdrawal Payout Compensation: structured batch/request metadata */}
                    {isComp && (item.batch_id || reqIds.length > 0 || item.payout_usd != null || item.bonus_pct != null) && (
                      <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                        {item.batch_id && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-2 py-1 text-[11px] font-bold text-amber-900 dark:text-amber-200">
                            <Receipt className="w-3 h-3" />
                            {isAr ? `دفعة #${item.batch_id}` : `Batch #${item.batch_id}`}
                          </span>
                        )}
                        {reqIds.map((rid) => (
                          <span
                            key={rid}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 px-2 py-1 text-[11px] font-bold text-indigo-800 dark:text-indigo-200"
                          >
                            {isAr ? `طلب سحب #${rid}` : `Req #${rid}`}
                          </span>
                        ))}
                        {item.payout_usd != null && (
                          <span className="inline-flex items-center rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-2 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                            ${Number(item.payout_usd).toFixed(2)} USD
                          </span>
                        )}
                        {item.bonus_pct != null && (
                          <span className="inline-flex items-center rounded-lg bg-purple-50 dark:bg-purple-950/50 border border-purple-200 dark:border-purple-800 px-2 py-1 text-[11px] font-bold text-purple-800 dark:text-purple-200">
                            +{Number(item.bonus_pct)}% {isAr ? 'بونص' : 'Bonus'}
                          </span>
                        )}
                        {item.total_gems != null && Number(item.total_gems) > 0 && (
                          <span className="inline-flex items-center rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-2 py-1 text-[11px] font-bold text-rose-800 dark:text-rose-200">
                            💎 {Number(item.total_gems).toLocaleString('en-US')}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Wrapped full note (never clipped awkwardly) */}
                    {item.note && String(item.note).trim() !== '' && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50/80 dark:bg-slate-800/40 rounded-lg px-2.5 py-1.5 break-words leading-relaxed">
                        {isComp && (item.batch_id || reqIds.length > 0) ? (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                            {item.note}
                          </span>
                        ) : (
                          item.note
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
