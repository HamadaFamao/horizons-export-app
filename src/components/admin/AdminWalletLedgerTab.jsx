import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowRightLeft,
  ArrowUpCircle,
  BadgeCheck,
  BadgeDollarSign,
  Building2,
  CalendarClock,
  Coins,
  Gem,
  Gift,
  Hash,
  Loader2,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trophy,
  Wallet,
  Gamepad2,
  Megaphone,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { DEFAULT_AVATAR } from '@/lib/constants';
import AdminUserLookupField from '@/components/admin/AdminUserLookupField';

const AGENT_SUB_TYPES = {
  direct_topup: {
    labelAr: 'شحن رصيد مباشر',
    labelEn: 'Direct Balance Top-up',
    badgeAr: 'شحن مباشر',
    badgeEn: 'Direct Top-up',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    icon: ArrowUpCircle,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
    amountColor: 'text-emerald-600',
    prefix: '+',
  },
  payout_compensation: {
    labelAr: 'تعويض أرباح سحب',
    labelEn: 'Withdrawal Payout Compensation',
    badgeAr: 'تعويض أرباح',
    badgeEn: 'Payout Comp',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    icon: BadgeDollarSign,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    amountColor: 'text-emerald-600',
    prefix: '+',
  },
  commission: {
    labelAr: 'عمولة / مكافأة',
    labelEn: 'Commission / Bonus',
    badgeAr: 'عمولة',
    badgeEn: 'Commission',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    icon: Gift,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
    amountColor: 'text-emerald-600',
    prefix: '+',
  },
  regional_transfer: {
    labelAr: 'تحويل من الإدارة الإقليمية',
    labelEn: 'Regional Division Transfer',
    badgeAr: 'إدارة إقليمية',
    badgeEn: 'Regional Transfer',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    icon: Building2,
    color: 'text-sky-600',
    bg: 'bg-sky-50',
    amountColor: 'text-emerald-600',
    prefix: '+',
  },
  deduction: {
    labelAr: 'خصم من الرصيد',
    labelEn: 'Balance Deduction',
    badgeAr: 'خصم',
    badgeEn: 'Deduction',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: ArrowDownCircle,
    color: 'text-rose-500',
    bg: 'bg-rose-50',
    amountColor: 'text-rose-600',
    prefix: '-',
  },
  client_transfer: {
    labelAr: 'تحويل مباشر إلى عميل',
    labelEn: 'Direct Client Transfer',
    badgeAr: 'تحويل لعميل',
    badgeEn: 'Client Transfer',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    icon: ArrowRightLeft,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
    amountColor: 'text-indigo-600',
    prefix: '-',
  },
  escrow_release: {
    labelAr: 'إفراج ضمان شراء',
    labelEn: 'Escrow Order Release',
    badgeAr: 'ضمان شراء',
    badgeEn: 'Escrow Release',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    icon: ShieldCheck,
    color: 'text-teal-600',
    bg: 'bg-teal-50',
    amountColor: 'text-indigo-600',
    prefix: '-',
  },
};

const COIN_CATEGORIES = {
  agent_recharge: {
    labelAr: 'شحن من وكيل شحن',
    labelEn: 'Recharge Agent Top-up',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    icon: ArrowUpCircle,
    color: 'text-emerald-600',
    bg: 'bg-emerald-50',
  },
  admin_topup: {
    labelAr: 'إضافة من الإدارة',
    labelEn: 'Admin Top-up',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    icon: ShieldCheck,
    color: 'text-sky-600',
    bg: 'bg-sky-50',
  },
  admin_deduct: {
    labelAr: 'خصم من الإدارة',
    labelEn: 'Admin Deduction',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    icon: ArrowDownCircle,
    color: 'text-rose-600',
    bg: 'bg-rose-50',
  },
  gem_conversion: {
    labelAr: 'تحويل جواهر إلى عملات',
    labelEn: 'Gems → Coins Conversion',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
    icon: Sparkles,
    color: 'text-amber-600',
    bg: 'bg-amber-50',
  },
  gift_sent: {
    labelAr: 'هدية مرسلة',
    labelEn: 'Gift Sent',
    badgeClass: 'bg-pink-100 text-pink-800 border-pink-200',
    icon: Gift,
    color: 'text-pink-600',
    bg: 'bg-pink-50',
  },
  store_vip: {
    labelAr: 'المتجر وVIP',
    labelEn: 'Store & VIP',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    icon: ShoppingBag,
    color: 'text-purple-600',
    bg: 'bg-purple-50',
  },
  games_arcade: {
    labelAr: 'ألعاب ومسابقات',
    labelEn: 'Games & Arcade',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    icon: Gamepad2,
    color: 'text-indigo-600',
    bg: 'bg-indigo-50',
  },
  competition_reward: {
    labelAr: 'جائزة مسابقة',
    labelEn: 'Competition Reward',
    badgeClass: 'bg-yellow-100 text-yellow-900 border-yellow-300',
    icon: Trophy,
    color: 'text-yellow-600',
    bg: 'bg-yellow-50',
  },
  ads_kyc: {
    labelAr: 'إعلانات / توثيق / خدمات',
    labelEn: 'Ads / KYC / Services',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
    icon: Megaphone,
    color: 'text-slate-600',
    bg: 'bg-slate-100',
  },
  other: {
    labelAr: 'حركة أخرى',
    labelEn: 'Other Movement',
    badgeClass: 'bg-gray-100 text-gray-800 border-gray-200',
    icon: Coins,
    color: 'text-gray-600',
    bg: 'bg-gray-100',
  },
};

const GEM_CATEGORIES = {
  direct_gift: {
    labelAr: 'هدايا مباشرة',
    labelEn: 'Direct Gift',
    badgeClass: 'bg-pink-100 text-pink-800 border-pink-200',
  },
  leader_commission: {
    labelAr: 'عمولة وكالة / عائلة',
    labelEn: 'Agency Commission',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  competition_reward: {
    labelAr: 'جوائز مسابقات',
    labelEn: 'Competition Reward',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  conversion: {
    labelAr: 'تحويل إلى عملات',
    labelEn: 'Converted to Coins',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
  },
  withdrawal: {
    labelAr: 'سحب أرباح',
    labelEn: 'Withdrawal',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  other: {
    labelAr: 'أخرى',
    labelEn: 'Other',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

function formatDateTime(dateInput, locale) {
  if (!dateInput) return '—';
  try {
    return new Date(dateInput).toLocaleString(locale, {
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

function formatRelative(dateInput, locale) {
  try {
    const diffSeconds = Math.round((new Date(dateInput).getTime() - Date.now()) / 1000);
    const abs = Math.abs(diffSeconds);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (abs < 60) return rtf.format(diffSeconds, 'second');
    const mins = Math.round(diffSeconds / 60);
    if (Math.abs(mins) < 60) return rtf.format(mins, 'minute');
    const hrs = Math.round(mins / 60);
    if (Math.abs(hrs) < 24) return rtf.format(hrs, 'hour');
    const days = Math.round(hrs / 24);
    if (Math.abs(days) < 30) return rtf.format(days, 'day');
    return rtf.format(Math.round(days / 30), 'month');
  } catch {
    return '';
  }
}

export default function AdminWalletLedgerTab({ initialProfileId = null }) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [profileIdInput, setProfileIdInput] = useState(initialProfileId ? String(initialProfileId) : '');
  const [selectedQuickAgentPid, setSelectedQuickAgentPid] = useState('');
  const [agentsList, setAgentsList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ledger, setLedger] = useState(null);

  const [walletTab, setWalletTab] = useState('coins'); // 'agent' | 'coins' | 'gems'
  const [agentFilter, setAgentFilter] = useState('all');
  const [coinsFilter, setCoinsFilter] = useState('all');
  const [gemsFilter, setGemsFilter] = useState('all');

  useEffect(() => {
    let active = true;
    supabase.rpc('admin_list_withdrawal_filter_metadata').then(({ data, error: err }) => {
      if (!active || err || !data) return;
      setAgentsList(Array.isArray(data.recharge_agents) ? data.recharge_agents : []);
    });
    return () => {
      active = false;
    };
  }, []);

  const fetchLedger = useCallback(
    async (pidRaw, preferredWallet = null) => {
      const pid = Number(String(pidRaw || '').trim());
      if (!Number.isFinite(pid) || pid <= 0) return;

      setLoading(true);
      setError('');
      try {
        const { data, error: rpcErr } = await supabase.rpc('admin_get_detailed_wallet_ledger', {
          p_profile_id: pid,
          p_limit: 120,
        });
        if (rpcErr) throw rpcErr;
        if (data?.success === false) {
          throw new Error(
            data.error === 'profile_not_found'
              ? isAr
                ? 'لم يتم العثور على مستخدم بهذا المعرّف.'
                : 'No user found with this Profile ID.'
              : data.error === 'not_authorized'
                ? isAr
                  ? 'لا توجد صلاحية لعرض سجل المحافظ.'
                  : 'Not authorized to inspect wallet ledgers.'
                : data.error || 'Failed to load ledger'
          );
        }

        setLedger(data);
        setProfileIdInput(String(data.profile?.profile_id || pid));
        setAgentFilter('all');
        setCoinsFilter('all');
        setGemsFilter('all');

        if (preferredWallet) {
          setWalletTab(preferredWallet);
        } else if (data?.wallets?.is_recharge_agent || data?.agent_ledger?.has_activity) {
          setWalletTab('agent');
        } else {
          setWalletTab('coins');
        }
      } catch (err) {
        setLedger(null);
        setError(err?.message || (isAr ? 'تعذر تحميل السجل' : 'Failed to load ledger'));
        toast({
          title: isAr ? 'خطأ' : 'Error',
          description: err?.message,
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    },
    [isAr, toast]
  );

  useEffect(() => {
    if (initialProfileId) {
      fetchLedger(initialProfileId);
    }
  }, [initialProfileId, fetchLedger]);

  const filteredAgentEntries = useMemo(() => {
    const entries = Array.isArray(ledger?.agent_ledger?.entries) ? ledger.agent_ledger.entries : [];
    if (agentFilter === 'all') return entries;
    if (agentFilter === 'client_transfer') {
      return entries.filter((e) => e.sub_type === 'client_transfer' || e.sub_type === 'escrow_release');
    }
    return entries.filter((e) => e.sub_type === agentFilter);
  }, [ledger, agentFilter]);

  const filteredCoinsEntries = useMemo(() => {
    const entries = Array.isArray(ledger?.coins_ledger?.entries) ? ledger.coins_ledger.entries : [];
    if (coinsFilter === 'all') return entries;
    if (coinsFilter === 'admin') {
      return entries.filter((e) => e.category === 'admin_topup' || e.category === 'admin_deduct');
    }
    if (coinsFilter === 'games_comp') {
      return entries.filter((e) => e.category === 'games_arcade' || e.category === 'competition_reward');
    }
    return entries.filter((e) => e.category === coinsFilter);
  }, [ledger, coinsFilter]);

  const filteredGemsEntries = useMemo(() => {
    const events = Array.isArray(ledger?.gems_ledger?.events) ? ledger.gems_ledger.events : [];
    if (gemsFilter === 'all') return events;
    return events.filter((ev) => {
      const cat = String(ev.source_category || 'other');
      if (gemsFilter === 'conversion') return cat === 'conversion' || String(ev.event_type || '').includes('convert');
      if (gemsFilter === 'withdrawal') return cat === 'withdrawal' || String(ev.event_type || '').includes('withdraw');
      return cat === gemsFilter;
    });
  }, [ledger, gemsFilter]);

  const profile = ledger?.profile;
  const wallets = ledger?.wallets;
  const ra = ledger?.recharge_agent;
  const agentSummary = ledger?.agent_ledger?.summary || {};
  const coinsSummary = ledger?.coins_ledger?.summary || {};
  const gemsSummary = ledger?.gems_ledger?.summary || {};
  const gemWithdrawals = Array.isArray(ledger?.gems_ledger?.withdrawals)
    ? ledger.gems_ledger.withdrawals
    : [];

  return (
    <div dir={i18n.dir()} className="space-y-5">
      {/* Search & Quick Picker Card */}
      <div className="bg-white rounded-2xl border shadow-sm p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <AdminUserLookupField
            label={isAr ? 'ابحث عن مستخدم أو وكيل شحن بالاسم أو #ID' : 'Search User or Recharge Agent by Name or #ID'}
            valueUser={null}
            showWallet
            disabled={loading}
            onSelect={(u) => {
              if (u?.profile_id) {
                setSelectedQuickAgentPid('');
                fetchLedger(u.profile_id);
              }
            }}
          />

          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium leading-none">
                {isAr ? 'اختيار سريع لوكيل شحن نشط' : 'Quick Select Active Recharge Agent'}
              </label>
              <select
                value={selectedQuickAgentPid}
                disabled={loading}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedQuickAgentPid(val);
                  if (val) fetchLedger(val, 'agent');
                }}
                className="w-full h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">
                  {isAr ? '— اختر وكيل شحن لعرض محفظته —' : '— Select a Recharge Agent —'}
                </option>
                {agentsList.map((a) => (
                  <option key={a.id} value={String(a.profile_id || '')}>
                    {a.name} — #{a.profile_id || a.id} ({a.division_name || (isAr ? 'غير تابعة لإدارة' : 'No Division')})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <Input
                type="number"
                placeholder={isAr ? 'أو أدخل رقم #ID مباشرة (مثال: 200152)' : 'Or enter Profile #ID directly (e.g. 200152)'}
                value={profileIdInput}
                onChange={(e) => setProfileIdInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    fetchLedger(profileIdInput);
                  }
                }}
                disabled={loading}
              />
              <Button
                type="button"
                onClick={() => fetchLedger(profileIdInput)}
                disabled={loading || !profileIdInput.trim()}
                className="shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                {isAr ? 'عرض' : 'Inspect'}
              </Button>
            </div>
          </div>
        </div>

        {error && (
          <p className="text-sm text-red-600 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </p>
        )}
      </div>

      {/* Empty state */}
      {!ledger && !loading && (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-2">
          <Wallet className="w-12 h-12 mx-auto text-slate-300" />
          <p className="font-bold text-slate-700">
            {isAr
              ? 'ابحث عن أي مستخدم أو اختر وكيل شحن لعرض السجل التفصيلي'
              : 'Search for any user or select a Recharge Agent to inspect their full wallet ledger'}
          </p>
          <p className="text-xs text-slate-500">
            {isAr
              ? 'يعرض: محفظة وكالة الشحن، محفظة عملات المستخدم، ومحفظة الجواهر وسجل السحوبات.'
              : 'Displays: Recharge Agent Wallet, User Coins Wallet, and User Gems Wallet & withdrawals.'}
          </p>
        </div>
      )}

      {/* Loaded Ledger */}
      {ledger && profile && (
        <div className="space-y-5">
          {/* Account Header */}
          <div className="bg-white rounded-2xl border shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={profile.avatar_url || DEFAULT_AVATAR}
                alt={profile.name}
                className="w-12 h-12 rounded-full object-cover border-2 border-indigo-100 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-extrabold text-slate-900 truncate">{profile.name}</h2>
                  {profile.verified && <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />}
                  {wallets?.is_recharge_agent && (
                    <Badge className="bg-indigo-600 text-white hover:bg-indigo-600 text-[10px]">
                      {isAr ? 'وكيل شحن رسمي' : 'Official Recharge Agent'}
                    </Badge>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                  <span className="font-mono font-bold text-indigo-700" dir="ltr">
                    ID #{profile.profile_id}
                  </span>
                  {profile.country && <span>• {profile.country}</span>}
                  {ra && (
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                      <Building2 className="w-3 h-3" />
                      {ra.division_name || (isAr ? 'غير تابعة لإدارة بعد' : 'Unassigned Division')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => fetchLedger(profile.profile_id, walletTab)}
              className="gap-1.5 shrink-0"
            >
              <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
              {isAr ? 'تحديث' : 'Refresh'}
            </Button>
          </div>

          {/* 3-Wallet Switcher Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setWalletTab('agent')}
              className={cn(
                'text-start rounded-2xl border-2 p-4 transition-all space-y-1',
                walletTab === 'agent'
                  ? 'border-indigo-600 bg-indigo-50/70 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-indigo-300'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                  <ArrowRightLeft className="w-4 h-4 text-indigo-600" />
                  {isAr ? 'محفظة وكيل الشحن' : 'Recharge Agent Wallet'}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                  {Number(agentSummary.entries_count || 0)}
                </span>
              </div>
              {ledger.agent_ledger?.has_activity ? (
                <p className="text-2xl font-black text-indigo-950" dir="ltr">
                  {Number(wallets?.agent_balance || 0).toLocaleString('en-US')}
                </p>
              ) : (
                <p className="text-xs font-semibold text-slate-400 pt-1">
                  {isAr ? 'لا يملك وكالة شحن نشطة' : 'Not a Recharge Agent'}
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                {isAr ? 'عملات مخزون الوكالة' : 'Agent inventory Coins'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setWalletTab('coins')}
              className={cn(
                'text-start rounded-2xl border-2 p-4 transition-all space-y-1',
                walletTab === 'coins'
                  ? 'border-amber-500 bg-amber-50/70 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-amber-300'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                  <Coins className="w-4 h-4 text-amber-600" />
                  {isAr ? 'محفظة عملات المستخدم' : 'User Coins Wallet'}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                  {Number(coinsSummary.entries_count || 0)}
                </span>
              </div>
              <p className="text-2xl font-black text-amber-950" dir="ltr">
                {Number(wallets?.coins || 0).toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-500">
                {isAr ? 'العملات الشخصية' : 'Personal Coins balance'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setWalletTab('gems')}
              className={cn(
                'text-start rounded-2xl border-2 p-4 transition-all space-y-1',
                walletTab === 'gems'
                  ? 'border-emerald-600 bg-emerald-50/70 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-emerald-300'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                  <Gem className="w-4 h-4 text-emerald-600" />
                  {isAr ? 'محفظة الجواهر' : 'User Gems Wallet'}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                  {Number(ledger?.gems_ledger?.events?.length || 0)}
                </span>
              </div>
              <p className="text-2xl font-black text-emerald-950" dir="ltr">
                {Number(wallets?.gems || 0).toLocaleString('en-US')}
              </p>
              <p className="text-[11px] text-slate-500" dir="ltr">
                {isAr ? 'محجوز:' : 'On Hold:'} {Number(wallets?.gems_on_hold || 0).toLocaleString('en-US')}
              </p>
            </button>
          </div>

          {/* SUB-TAB 1: Recharge Agent Wallet */}
          {walletTab === 'agent' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'الرصيد الحالي' : 'Current Balance'}</div>
                  <div className="text-lg font-black text-indigo-700" dir="ltr">
                    {Number(agentSummary.current_balance || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'إجمالي المضاف' : 'Total Added'}</div>
                  <div className="text-lg font-black text-emerald-600" dir="ltr">
                    +{Number(agentSummary.total_added || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'المحوّل للعملاء' : 'Transferred Out'}</div>
                  <div className="text-lg font-black text-indigo-600" dir="ltr">
                    -{Number(agentSummary.total_transferred || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'المخصوم' : 'Deducted'}</div>
                  <div className="text-lg font-black text-rose-600" dir="ltr">
                    -{Number(agentSummary.total_deducted || 0).toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'payout_compensation', ar: 'تعويض أرباح', en: 'Payout Comp' },
                  { id: 'direct_topup', ar: 'شحن مباشر', en: 'Direct Top-up' },
                  { id: 'commission', ar: 'عمولة / مكافأة', en: 'Commission' },
                  { id: 'client_transfer', ar: 'تحويل للعملاء', en: 'Client Transfers' },
                  { id: 'deduction', ar: 'خصم', en: 'Deductions' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAgentFilter(f.id)}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-bold border transition-colors',
                      agentFilter === f.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    {isAr ? f.ar : f.en}
                  </button>
                ))}
              </div>

              {filteredAgentEntries.length === 0 ? (
                <div className="bg-white rounded-2xl border p-10 text-center text-sm text-slate-500">
                  {isAr ? 'لا توجد حركات في محفظة وكالة الشحن لهذا الفلتر.' : 'No Recharge Agent wallet movements match this filter.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredAgentEntries.map((item, idx) => {
                    const cfg = AGENT_SUB_TYPES[item.sub_type] || AGENT_SUB_TYPES.direct_topup;
                    const Icon = cfg.icon;
                    const absAmt = Math.abs(Number(item.amount || 0));
                    const isTransfer = item.sub_type === 'client_transfer' || item.sub_type === 'escrow_release';
                    const isComp = item.sub_type === 'payout_compensation';
                    const reqIds = Array.isArray(item.request_ids) ? item.request_ids.filter(Boolean) : [];

                    return (
                      <div key={`${item.sub_type}-${item.record_id || idx}`} className="bg-white rounded-2xl border p-4 shadow-sm space-y-2.5">
                        <div className="flex items-start gap-3">
                          <div className={cn('p-2.5 rounded-full shrink-0', cfg.bg)}>
                            <Icon className={cn('w-5 h-5', cfg.color)} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-bold text-sm text-slate-900">{isAr ? cfg.labelAr : cfg.labelEn}</p>
                              <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', cfg.badgeClass)}>
                                {isAr ? cfg.badgeAr : cfg.badgeEn}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                              <CalendarClock className="w-3 h-3 shrink-0" />
                              <span>{formatRelative(item.created_at, locale)}</span>
                              <span>•</span>
                              <span dir="ltr">{formatDateTime(item.created_at, locale)}</span>
                            </p>
                          </div>
                          <div className="text-end shrink-0" dir="ltr">
                            <p className={cn('font-black text-base', cfg.amountColor)}>
                              {cfg.prefix}{absAmt.toLocaleString('en-US')}
                            </p>
                            <p className="text-[10px] text-slate-400">{isAr ? 'عملة' : 'Coins'}</p>
                          </div>
                        </div>

                        {isTransfer && (
                          <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={item.client_avatar_url || DEFAULT_AVATAR}
                                alt={item.client_name || 'Client'}
                                className="w-8 h-8 rounded-full object-cover border shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-900 truncate">
                                  {item.client_name || (isAr ? 'عميل' : 'Client')}
                                </p>
                                <p className="text-[11px] text-indigo-600 font-mono" dir="ltr">
                                  ID #{item.client_profile_id || '—'}
                                </p>
                              </div>
                            </div>
                            {item.record_id && (
                              <span className="inline-flex items-center gap-1 rounded bg-white border px-2 py-0.5 text-[10px] font-mono font-bold text-slate-600" dir="ltr">
                                <Hash className="w-3 h-3" />
                                {isAr ? `تحويل #${item.record_id}` : `TX #${item.record_id}`}
                              </span>
                            )}
                          </div>
                        )}

                        {isComp && (item.batch_id || reqIds.length > 0 || item.payout_usd != null) && (
                          <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                            {item.batch_id && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                                <Receipt className="w-3 h-3" />
                                {isAr ? `دفعة #${item.batch_id}` : `Batch #${item.batch_id}`}
                              </span>
                            )}
                            {reqIds.map((rid) => (
                              <span key={rid} className="rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-800">
                                {isAr ? `طلب سحب #${rid}` : `Req #${rid}`}
                              </span>
                            ))}
                            {item.payout_usd != null && (
                              <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                                ${Number(item.payout_usd).toFixed(2)} USD
                              </span>
                            )}
                            {item.bonus_pct != null && (
                              <span className="rounded-lg bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-bold text-purple-800">
                                +{Number(item.bonus_pct)}%
                              </span>
                            )}
                            {item.total_gems != null && Number(item.total_gems) > 0 && (
                              <span className="rounded-lg bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                                💎 {Number(item.total_gems).toLocaleString('en-US')}
                              </span>
                            )}
                          </div>
                        )}

                        {item.note && String(item.note).trim() !== '' && (
                          <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 break-words">
                            {item.note}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 2: Personal User Coins Wallet */}
          {walletTab === 'coins' && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'الرصيد الحالي' : 'Current Coins'}</div>
                  <div className="text-lg font-black text-amber-700" dir="ltr">
                    {Number(coinsSummary.current_coins || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'إجمالي الداخل' : 'Total In'}</div>
                  <div className="text-lg font-black text-emerald-600" dir="ltr">
                    +{Number(coinsSummary.total_in || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'إجمالي الخارج' : 'Total Out'}</div>
                  <div className="text-lg font-black text-rose-600" dir="ltr">
                    -{Number(coinsSummary.total_out || 0).toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'agent_recharge', ar: 'شحن من وكيل', en: 'Agent Recharge' },
                  { id: 'admin', ar: 'إضافة / خصم إدارة', en: 'Admin Adjustments' },
                  { id: 'gem_conversion', ar: 'تحويل جواهر', en: 'Gem Conversion' },
                  { id: 'gift_sent', ar: 'هدايا مرسلة', en: 'Gifts Sent' },
                  { id: 'store_vip', ar: 'المتجر وVIP', en: 'Store & VIP' },
                  { id: 'games_comp', ar: 'ألعاب ومسابقات', en: 'Games & Comp' },
                  { id: 'other', ar: 'أخرى', en: 'Other' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCoinsFilter(f.id)}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-bold border transition-colors',
                      coinsFilter === f.id
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    {isAr ? f.ar : f.en}
                  </button>
                ))}
              </div>

              {filteredCoinsEntries.length === 0 ? (
                <div className="bg-white rounded-2xl border p-10 text-center text-sm text-slate-500">
                  {isAr ? 'لا توجد حركات عملات مطابقة لهذا الفلتر.' : 'No coin movements match this filter.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredCoinsEntries.map((item, idx) => {
                    const cfg = COIN_CATEGORIES[item.category] || COIN_CATEGORIES.other;
                    const Icon = cfg.icon;
                    const delta = Number(item.coins_delta || 0);
                    const positive = delta >= 0;
                    const giftLabel = isAr
                      ? item.gift_name_ar || item.gift_name_en
                      : item.gift_name_en || item.gift_name_ar;

                    return (
                      <div key={`${item.id || idx}`} className="bg-white rounded-2xl border p-4 shadow-sm space-y-2">
                        <div className="flex items-start gap-3">
                          <div className={cn('p-2.5 rounded-full shrink-0', cfg.bg)}>
                            <Icon className={cn('w-5 h-5', cfg.color)} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-bold text-sm text-slate-900">
                                {isAr ? cfg.labelAr : cfg.labelEn}
                              </p>
                              <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', cfg.badgeClass)}>
                                {giftLabel || String(item.event_type || '').replace(/_/g, ' ')}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                              <CalendarClock className="w-3 h-3 shrink-0" />
                              <span>{formatRelative(item.created_at, locale)}</span>
                              <span>•</span>
                              <span dir="ltr">{formatDateTime(item.created_at, locale)}</span>
                            </p>
                          </div>
                          <div className="text-end shrink-0" dir="ltr">
                            <p className={cn('font-black text-base', positive ? 'text-emerald-600' : 'text-rose-600')}>
                              {positive ? '+' : '-'}{Math.abs(delta).toLocaleString('en-US')}
                            </p>
                            <p className="text-[10px] text-slate-400">{isAr ? 'عملة' : 'Coins'}</p>
                          </div>
                        </div>

                        {(item.counterparty_name || item.counterparty_profile_id) && (
                          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 flex items-center gap-2.5">
                            <img
                              src={item.counterparty_avatar_url || DEFAULT_AVATAR}
                              alt={item.counterparty_name || 'User'}
                              className="w-7 h-7 rounded-full object-cover border shrink-0"
                            />
                            <span className="text-xs font-bold text-slate-800 truncate">
                              {item.category === 'agent_recharge'
                                ? isAr ? 'من وكيل الشحن:' : 'From Agent:'
                                : isAr ? 'إلى:' : 'To:'}{' '}
                              {item.counterparty_name || '—'}
                            </span>
                            {item.counterparty_profile_id && (
                              <span className="text-[11px] font-mono text-indigo-600 shrink-0" dir="ltr">
                                #{item.counterparty_profile_id}
                              </span>
                            )}
                          </div>
                        )}

                        {item.gems_converted != null && Number(item.gems_converted) > 0 && (
                          <span className="inline-flex items-center rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800" dir="ltr">
                            💎 -{Number(item.gems_converted).toLocaleString('en-US')} Gems
                          </span>
                        )}

                        {item.description && (
                          <p className="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 break-words">
                            {item.description}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 3: Personal User Gems Wallet */}
          {walletTab === 'gems' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'الرصيد الحالي' : 'Current Gems'}</div>
                  <div className="text-lg font-black text-emerald-700" dir="ltr">
                    {Number(gemsSummary.current_gems || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'محجوز للسحب' : 'On Hold'}</div>
                  <div className="text-lg font-black text-amber-600" dir="ltr">
                    {Number(gemsSummary.gems_on_hold || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'داخل الدورة' : 'Cycle In'}</div>
                  <div className="text-lg font-black text-emerald-600" dir="ltr">
                    +{Number(gemsSummary.cycle_in_gems || 0).toLocaleString('en-US')}
                  </div>
                </div>
                <div className="rounded-xl border bg-white p-3 text-center">
                  <div className="text-[11px] text-slate-500">{isAr ? 'خارج الدورة' : 'Cycle Out'}</div>
                  <div className="text-lg font-black text-rose-600" dir="ltr">
                    -{Number(gemsSummary.cycle_out_gems || 0).toLocaleString('en-US')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'direct_gift', ar: 'هدايا مباشرة', en: 'Direct Gifts' },
                  { id: 'leader_commission', ar: 'عمولة وكالة', en: 'Commission' },
                  { id: 'competition_reward', ar: 'جوائز مسابقات', en: 'Competitions' },
                  { id: 'conversion', ar: 'تحويل لعملات', en: 'Converted' },
                  { id: 'withdrawal', ar: 'سحب أرباح', en: 'Withdrawals' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setGemsFilter(f.id)}
                    className={cn(
                      'px-3 py-1 rounded-full text-xs font-bold border transition-colors',
                      gemsFilter === f.id
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    {isAr ? f.ar : f.en}
                  </button>
                ))}
              </div>

              {filteredGemsEntries.length === 0 ? (
                <div className="bg-white rounded-2xl border p-10 text-center text-sm text-slate-500">
                  {isAr ? 'لا توجد حركات جواهر مطابقة لهذا الفلتر.' : 'No gem movements match this filter.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredGemsEntries.map((ev, idx) => {
                    const catKey = ev.source_category || 'other';
                    const cat = GEM_CATEGORIES[catKey] || GEM_CATEGORIES.other;
                    const delta = Number(ev.gems_delta || 0);
                    const positive = delta >= 0;
                    return (
                      <div key={`${ev.id || idx}`} className="bg-white rounded-2xl border p-4 shadow-sm space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold', cat.badgeClass)}>
                                {isAr ? cat.labelAr : cat.labelEn}
                              </span>
                              {ev.counterparty_name && (
                                <span className="text-xs font-bold text-slate-800">
                                  {ev.counterparty_name}{' '}
                                  {ev.counterparty_profile_id ? (
                                    <span className="font-mono text-indigo-600" dir="ltr">
                                      #{ev.counterparty_profile_id}
                                    </span>
                                  ) : null}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 break-words">
                              {ev.description || ev.event_type}
                            </p>
                            <p className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                              <CalendarClock className="w-3 h-3 shrink-0" />
                              <span>{formatRelative(ev.created_at, locale)}</span>
                              <span>•</span>
                              <span dir="ltr">{formatDateTime(ev.created_at, locale)}</span>
                            </p>
                          </div>
                          <div className="text-end shrink-0" dir="ltr">
                            <p className={cn('font-black text-base', positive ? 'text-emerald-600' : 'text-rose-600')}>
                              {positive ? '+' : '-'}{Math.abs(delta).toLocaleString('en-US')}
                            </p>
                            <p className="text-[10px] text-slate-400">💎 {isAr ? 'جوهرة' : 'Gems'}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Compact Withdrawal Requests History (no payout_details) */}
              {gemWithdrawals.length > 0 && (
                <div className="bg-white rounded-2xl border p-4 space-y-2.5">
                  <h3 className="text-sm font-bold text-slate-900">
                    {isAr ? `طلبات السحب السابقة (${gemWithdrawals.length})` : `Withdrawal Requests History (${gemWithdrawals.length})`}
                  </h3>
                  <div className="divide-y">
                    {gemWithdrawals.map((w) => (
                      <div key={w.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-mono font-bold text-slate-900" dir="ltr">#{w.id}</span>
                          <span className="mx-1.5 text-slate-300">•</span>
                          <span className="capitalize text-slate-600">{String(w.payout_method || '').replace(/_/g, ' ')}</span>
                          <span className="mx-1.5 text-slate-300">•</span>
                          <span className="font-semibold">{w.status}</span>
                        </div>
                        <div className="flex items-center gap-3 font-bold" dir="ltr">
                          <span className="text-rose-600">💎 {Number(w.gems_requested || 0).toLocaleString('en-US')}</span>
                          <span className="text-emerald-700">${Number(w.payout_usd || 0).toFixed(2)}</span>
                          <span className="text-[11px] text-slate-400 font-normal">
                            {formatDateTime(w.created_at, locale)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
