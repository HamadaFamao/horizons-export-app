import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Backpack,
  Banknote,
  Coins,
  CreditCard,
  Crown,
  Gem,
  History,
  Loader2,
  Receipt,
  RefreshCw,
  Wallet,
  X,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { adminGetUserFinancialAudit } from '@/lib/economyService';

const VIP_LABELS = {
  1: 'Spark Week',
  2: 'VIP Silver',
  3: 'VIP Gold',
  4: 'VIP Platinum',
  5: 'VIP Diamond Elite',
};

export default function AdminUserFinancialAuditModal({
  open,
  userId,
  initialUserSummary = null,
  onClose,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const dir = i18n.dir();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [audit, setAudit] = useState(null);
  const [subTab, setSubTab] = useState('ledger');
  const [ledgerFilter, setLedgerFilter] = useState('all'); // 'all' | 'coins_out' | 'coins_in' | 'gems'

  const loadAudit = useCallback(async () => {
    if (!open || !userId) return;
    setLoading(true);
    setError('');
    try {
      const res = await adminGetUserFinancialAudit(userId, 120);
      setAudit(res || null);
    } catch (err) {
      setError(err?.message || (isAr ? 'تعذر تحميل التقرير المالي' : 'Failed to load financial audit'));
      setAudit(null);
    } finally {
      setLoading(false);
    }
  }, [open, userId, isAr]);

  useEffect(() => {
    if (!open) {
      setSubTab('ledger');
      setLedgerFilter('all');
      return;
    }
    loadAudit();
  }, [open, loadAudit]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const prof = audit?.profile || initialUserSummary || {};
  const wallet = audit?.wallet || {};
  const summary = audit?.summary || {};
  const categories = Array.isArray(audit?.spending_by_category) ? audit.spending_by_category : [];
  const orders = Array.isArray(audit?.payment_orders) ? audit.payment_orders : [];
  const events = useMemo(
    () => (Array.isArray(audit?.wallet_events) ? audit.wallet_events : []),
    [audit?.wallet_events]
  );
  const withdrawals = Array.isArray(audit?.withdrawals) ? audit.withdrawals : [];
  const vouchers = Array.isArray(audit?.vip_vouchers) ? audit.vip_vouchers : [];

  const filteredEvents = useMemo(() => {
    if (ledgerFilter === 'coins_out') return events.filter((e) => Number(e.coins_delta) < 0);
    if (ledgerFilter === 'coins_in') return events.filter((e) => Number(e.coins_delta) > 0);
    if (ledgerFilter === 'gems') return events.filter((e) => Number(e.gems_delta) !== 0);
    return events;
  }, [events, ledgerFilter]);

  if (!open || typeof document === 'undefined') return null;

  const activeVipLabel =
    prof?.is_vip && prof?.vip_until && new Date(prof.vip_until) > new Date()
      ? `${VIP_LABELS[prof.vip_number] || 'VIP'} · ${new Date(prof.vip_until).toLocaleDateString(locale)}`
      : null;

  return createPortal(
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      data-testid="admin-user-financial-audit"
      className="fixed inset-0 z-[140] flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="relative w-full max-w-5xl rounded-3xl bg-slate-50 shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar className="h-12 w-12 border-2 border-amber-400/50 shrink-0">
              <AvatarImage src={prof?.avatar_url || ''} alt={prof?.name || 'User'} />
              <AvatarFallback className="bg-indigo-800 text-white font-black">
                {(prof?.name || 'U').slice(0, 1).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white truncate">
                  {prof?.name || (isAr ? 'مستخدم فامو' : 'Famo User')}
                </h2>
                {prof?.profile_id && (
                  <span
                    dir="ltr"
                    className="rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-xs font-mono font-bold text-amber-300"
                  >
                    #{prof.profile_id}
                  </span>
                )}
                {activeVipLabel && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[11px] font-black">
                    <Crown className="w-3 h-3" />
                    {activeVipLabel}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-300 flex flex-wrap items-center gap-3 mt-0.5">
                {prof?.email && <span dir="ltr">{prof.email}</span>}
                <span>{isAr ? 'مراجعة شاملة للمحفظة والمدفوعات والمصروفات' : 'Full Wallet, Payments & Spending Audit'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loading}
              onClick={loadAudit}
              className="text-white hover:bg-white/10 hover:text-white rounded-xl"
            >
              <RefreshCw className={`w-4 h-4 me-1.5 ${loading ? 'animate-spin' : ''}`} />
              {isAr ? 'تحديث' : 'Refresh'}
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
              <span className="text-sm font-semibold">
                {isAr ? 'جارٍ تحميل كشف المحفظة والمصروفات...' : 'Loading wallet & spending audit...'}
              </span>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 flex items-center gap-3 text-rose-800 text-sm">
              <AlertCircle className="w-5 h-5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : !audit ? null : (
            <>
              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-700">
                    <span>{isAr ? 'رصيد العملات الحالي' : 'Coins Balance'}</span>
                    <Coins className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-black text-slate-900" dir="ltr">
                    {Number(wallet.coins || 0).toLocaleString(locale)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2" dir="ltr">
                    <span className="text-emerald-700 font-semibold">
                      +{Number(summary.total_coins_in || 0).toLocaleString(locale)}
                    </span>
                    <span className="text-rose-700 font-semibold">
                      -{Number(summary.total_coins_out || 0).toLocaleString(locale)}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-cyan-200 bg-white p-4 shadow-sm space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-cyan-700">
                    <span>{isAr ? 'رصيد الجواهر' : 'Gems Balance'}</span>
                    <Gem className="w-4 h-4 text-cyan-500" />
                  </div>
                  <div className="text-2xl font-black text-slate-900" dir="ltr">
                    {Number(wallet.gems || 0).toLocaleString(locale)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                    <span>
                      {isAr ? 'معلق:' : 'On hold:'}{' '}
                      <strong dir="ltr">{Number(wallet.gems_on_hold || 0).toLocaleString(locale)}</strong>
                    </span>
                    <span dir="ltr" className="text-rose-700 font-semibold">
                      -{Number(summary.total_gems_out || 0).toLocaleString(locale)}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-indigo-700">
                    <span>{isAr ? 'المدفوعات الإلكترونية' : 'Electronic Payments'}</span>
                    <CreditCard className="w-4 h-4 text-indigo-500" />
                  </div>
                  <div className="text-2xl font-black text-slate-900" dir="ltr">
                    ${Number(summary.total_electronic_usd || 0).toFixed(2)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-1" dir="ltr">
                    <span>Vipps: ${Number(summary.vipps_usd || 0).toFixed(2)}</span>
                    <span>PayPal: ${Number(summary.paypal_usd || 0).toFixed(2)}</span>
                    <span>Stripe: ${Number(summary.stripe_usd || 0).toFixed(2)}</span>
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-700">
                    <span>{isAr ? 'السحوبات وحقيبة VIP' : 'Withdrawals & VIP Bag'}</span>
                    <Banknote className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="text-2xl font-black text-slate-900" dir="ltr">
                    ${Number(summary.total_withdrawn_usd || 0).toFixed(2)}
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
                    <span>
                      {isAr ? 'معلق:' : 'Pending:'}{' '}
                      <strong dir="ltr">${Number(summary.pending_withdrawals_usd || 0).toFixed(2)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-700 font-bold">
                      <Backpack className="w-3 h-3" />
                      {Number(summary.available_vip_vouchers || 0)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Spending Breakdown by Category */}
              {categories.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2.5">
                  <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-indigo-600" />
                    {isAr ? 'ملخص المصروفات والوارد حسب النشاط' : 'Spending & Income Breakdown by Activity'}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {categories.slice(0, 8).map((cat) => (
                      <div
                        key={cat.event_type}
                        className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-800 truncate">
                            {cat.event_type}
                          </span>
                          <span className="text-[10px] rounded-full bg-slate-200 text-slate-700 px-1.5 py-0.5 font-bold shrink-0">
                            ×{cat.tx_count}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]" dir="ltr">
                          {Number(cat.coins_in) > 0 && (
                            <span className="text-emerald-700 font-bold">
                              +{Number(cat.coins_in).toLocaleString(locale)} c
                            </span>
                          )}
                          {Number(cat.coins_out) > 0 && (
                            <span className="text-rose-700 font-bold">
                              -{Number(cat.coins_out).toLocaleString(locale)} c
                            </span>
                          )}
                          {Number(cat.gems_in) > 0 && (
                            <span className="text-cyan-700 font-bold">
                              +{Number(cat.gems_in).toLocaleString(locale)} g
                            </span>
                          )}
                          {Number(cat.gems_out) > 0 && (
                            <span className="text-orange-700 font-bold">
                              -{Number(cat.gems_out).toLocaleString(locale)} g
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sub-Navigation */}
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'ledger', label: isAr ? `سجل المحفظة والمصروفات (${events.length})` : `Wallet Ledger (${events.length})`, Icon: History },
                  { id: 'orders', label: isAr ? `المدفوعات الإلكترونية (${orders.length})` : `Payment Orders (${orders.length})`, Icon: Receipt },
                  { id: 'vouchers', label: isAr ? `حقيبة VIP (${vouchers.length})` : `VIP Bag (${vouchers.length})`, Icon: Backpack },
                  { id: 'withdrawals', label: isAr ? `طلبات السحب (${withdrawals.length})` : `Withdrawals (${withdrawals.length})`, Icon: Banknote },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSubTab(id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                      subTab === id
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                  </button>
                ))}
              </div>

              {/* SUBTAB 1: WALLET EVENTS LEDGER */}
              {subTab === 'ledger' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'all', label: isAr ? 'الكل' : 'All' },
                        { id: 'coins_out', label: isAr ? 'مصروفات العملات' : 'Coins Spent' },
                        { id: 'coins_in', label: isAr ? 'وارد العملات' : 'Coins Added' },
                        { id: 'gems', label: isAr ? 'حركات الجواهر' : 'Gems Activity' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setLedgerFilter(f.id)}
                          className={`px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                            ledgerFilter === f.id
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-slate-500">
                          <th className="py-2 px-2 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                          <th className="py-2 px-2 text-start">{isAr ? 'النوع' : 'Type'}</th>
                          <th className="py-2 px-2 text-start">{isAr ? 'التفاصيل' : 'Description'}</th>
                          <th className="py-2 px-2 text-end">{isAr ? 'العملات' : 'Coins'}</th>
                          <th className="py-2 px-2 text-end">{isAr ? 'الجواهر' : 'Gems'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEvents.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-400">
                              {isAr ? 'لا توجد حركات مطابقة' : 'No matching wallet events'}
                            </td>
                          </tr>
                        ) : (
                          filteredEvents.map((ev) => {
                            const cDelta = Number(ev.coins_delta || 0);
                            const gDelta = Number(ev.gems_delta || 0);
                            return (
                              <tr key={ev.id} className="border-b last:border-0 hover:bg-slate-50/70">
                                <td className="py-2 px-2 text-slate-500 whitespace-nowrap" dir="ltr">
                                  {new Date(ev.created_at).toLocaleString(locale)}
                                </td>
                                <td className="py-2 px-2">
                                  <span className="inline-block rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700">
                                    {ev.event_type}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-slate-800 max-w-md">
                                  {ev.description || '—'}
                                </td>
                                <td className="py-2 px-2 text-end font-black whitespace-nowrap" dir="ltr">
                                  {cDelta === 0 ? (
                                    <span className="text-slate-300">—</span>
                                  ) : (
                                    <span className={`inline-flex items-center gap-0.5 ${cDelta > 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                      {cDelta > 0 ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
                                      {cDelta > 0 ? `+${cDelta.toLocaleString(locale)}` : cDelta.toLocaleString(locale)}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-end font-black whitespace-nowrap" dir="ltr">
                                  {gDelta === 0 ? (
                                    <span className="text-slate-300">—</span>
                                  ) : (
                                    <span className={gDelta > 0 ? 'text-cyan-700' : 'text-orange-700'}>
                                      {gDelta > 0 ? `+${gDelta.toLocaleString(locale)}` : gDelta.toLocaleString(locale)}
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* SUBTAB 2: ELECTRONIC PAYMENT ORDERS */}
              {subTab === 'orders' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="py-2 px-2 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'البوابة' : 'Provider'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المنتج' : 'Item'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المبلغ' : 'Amount'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'مرجع العملية' : 'Capture / Ref'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            {isAr ? 'لا توجد مدفوعات إلكترونية لهذا المستخدم' : 'No payment orders'}
                          </td>
                        </tr>
                      ) : (
                        orders.map((ord) => (
                          <tr key={ord.id} className="border-b last:border-0">
                            <td className="py-2 px-2 text-slate-500 whitespace-nowrap" dir="ltr">
                              {new Date(ord.created_at).toLocaleString(locale)}
                            </td>
                            <td className="py-2 px-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                  String(ord.provider || '').toLowerCase() === 'stripe'
                                    ? 'bg-indigo-100 text-indigo-800'
                                    : 'bg-blue-100 text-blue-800'
                                }`}
                              >
                                {ord.provider || 'gateway'}
                              </span>
                            </td>
                            <td className="py-2 px-2">
                              <div className="font-bold text-slate-900">{ord.order_kind}</div>
                              <div className="text-[11px] font-mono text-slate-500">{ord.item_key}</div>
                              {ord.stashed_in_bag && (
                                <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                                  <Backpack className="w-3 h-3" />
                                  {isAr ? 'حُفظت في الحقيبة' : 'Saved in Bag'}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 font-black" dir="ltr">
                              ${Number(ord.amount_usd || 0).toFixed(2)} {ord.currency}
                            </td>
                            <td className="py-2 px-2 font-mono text-[11px]" dir="ltr">
                              {ord.provider_capture_id || ord.provider_order_id || '—'}
                            </td>
                            <td className="py-2 px-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 font-bold ${
                                  ord.status === 'completed'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : ord.status === 'failed'
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* SUBTAB 3: VIP BAG VOUCHERS */}
              {subTab === 'vouchers' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="py-2 px-2 text-start">{isAr ? 'الباقة' : 'Plan'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المدة' : 'Duration'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المصدر' : 'Source'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'تاريخ الحفظ' : 'Created'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'تاريخ التفعيل' : 'Activated'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vouchers.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            {isAr ? 'لا توجد بطاقات VIP محفوظة في حقيبة هذا المستخدم' : 'No saved VIP vouchers'}
                          </td>
                        </tr>
                      ) : (
                        vouchers.map((v) => (
                          <tr key={v.id} className="border-b last:border-0">
                            <td className="py-2 px-2 font-bold text-slate-900">
                              {v.plan_name} <span className="text-slate-400 font-mono text-[10px]">(T{v.tier_number})</span>
                            </td>
                            <td className="py-2 px-2 font-semibold">
                              {v.duration_days} {isAr ? 'يوم' : 'days'}
                            </td>
                            <td className="py-2 px-2 font-mono text-[11px]">{v.source}</td>
                            <td className="py-2 px-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 font-bold ${
                                  v.status === 'available'
                                    ? 'bg-amber-100 text-amber-800'
                                    : v.status === 'activated'
                                      ? 'bg-emerald-100 text-emerald-700'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {v.status}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-slate-500" dir="ltr">
                              {new Date(v.created_at).toLocaleString(locale)}
                            </td>
                            <td className="py-2 px-2 text-slate-500" dir="ltr">
                              {v.activated_at ? new Date(v.activated_at).toLocaleString(locale) : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {/* SUBTAB 4: GEM WITHDRAWALS */}
              {subTab === 'withdrawals' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-slate-500">
                        <th className="py-2 px-2 text-start">{isAr ? 'التاريخ' : 'Date'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'الوسيلة' : 'Method'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'الجواهر' : 'Gems'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'المبلغ' : 'Payout'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'الحالة' : 'Status'}</th>
                        <th className="py-2 px-2 text-start">{isAr ? 'ملاحظات' : 'Note'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {withdrawals.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            {isAr ? 'لا توجد طلبات سحب لهذا المستخدم' : 'No withdrawal requests'}
                          </td>
                        </tr>
                      ) : (
                        withdrawals.map((w) => (
                          <tr key={w.id} className="border-b last:border-0">
                            <td className="py-2 px-2 text-slate-500 whitespace-nowrap" dir="ltr">
                              {new Date(w.created_at).toLocaleString(locale)}
                            </td>
                            <td className="py-2 px-2 font-semibold">{w.payout_method || '—'}</td>
                            <td className="py-2 px-2 font-mono" dir="ltr">
                              {Number(w.gems_requested || 0).toLocaleString(locale)}
                            </td>
                            <td className="py-2 px-2 font-bold" dir="ltr">
                              ${Number(w.payout_usd || 0).toFixed(2)}
                            </td>
                            <td className="py-2 px-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 font-bold ${
                                  ['paid', 'approved', 'completed'].includes(w.status)
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : w.status === 'rejected'
                                      ? 'bg-rose-100 text-rose-700'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {w.status}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-slate-600">
                              {w.admin_note || w.user_note || '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
