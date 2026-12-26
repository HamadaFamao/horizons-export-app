import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownLeft, ArrowUpRight, Copy, Gem, History, Loader2, Lock, Wallet, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/components/ui/use-toast';
import { getFamilyMemberGemsLedger, getMyGemsWalletLedger } from '@/lib/familyHubService';

export function ledgerSourceMeta(ev, isAr) {
  const cat = String(ev?.source_category || '').toLowerCase();
  if (cat === 'family_commission') {
    return {
      label: isAr ? 'عمولة عائلة' : 'Family Commission',
      cls: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
    };
  }
  if (cat === 'gems_to_coins') {
    return {
      label: isAr ? 'تحويل لعملات' : 'Gems → Coins',
      cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
    };
  }
  if (cat === 'withdrawal') {
    return {
      label: isAr ? 'سحب أرباح' : 'Cash Withdrawal',
      cls: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
    };
  }
  if (cat === 'competition_reward') {
    return {
      label: isAr ? 'جائزة مسابقة' : 'Competition Reward',
      cls: 'border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-800 dark:bg-purple-950/50 dark:text-purple-300',
    };
  }
  if (cat === 'direct_gift') {
    return {
      label: isAr ? 'هدية مباشرة' : 'Direct Gift',
      cls: 'border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300',
    };
  }
  const clean = String(ev?.event_type || '').replace(/_/g, ' ');
  return {
    label: clean || (isAr ? 'حركة جواهر' : 'Gem Movement'),
    cls: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  };
}

function statusStyle(status) {
  switch (String(status || '').toLowerCase()) {
    case 'paid':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'approved':
    case 'processing':
      return 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300';
    case 'rejected':
      return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300';
    default:
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200';
  }
}

export function GemsLedgerMovementsList({ events = [], locale, isAr }) {
  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtExact = (ts) => {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  if (!events.length) {
    return (
      <p className="py-8 text-center text-xs text-slate-500">
        {isAr
          ? 'لا توجد حركات جواهر مسجّلة لهذه الفترة.'
          : 'No gem movements recorded for this period.'}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {events.map((ev) => {
        const delta = Number(ev.gems_delta || 0);
        const isPos = delta > 0;
        const meta = ledgerSourceMeta(ev, isAr);
        return (
          <div
            key={ev.id}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 flex items-center justify-between gap-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className={`text-[10px] ${meta.cls}`}>
                  {meta.label}
                </Badge>
                {ev.counterparty_name && (
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    {ev.counterparty_name}
                    {ev.counterparty_profile_id ? ` #${ev.counterparty_profile_id}` : ''}
                  </span>
                )}
              </div>
              {ev.description && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300 break-words">
                  {ev.description}
                </p>
              )}
              <p className="text-[10px] text-slate-400 font-mono" dir="ltr">
                {fmtExact(ev.created_at)}
              </p>
            </div>
            <span
              dir="ltr"
              className={`text-xs font-extrabold shrink-0 inline-flex items-center gap-0.5 ${
                isPos
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {isPos ? <ArrowDownLeft className="w-3.5 h-3.5" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
              {isPos ? '+' : ''}
              {fmt(delta)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function MemberGemsLedgerDialog({
  open,
  onOpenChange,
  agencyId = null,
  memberUserId = null,
  selfMode = false,
  memberPreview = null,
  availableCycles = [],
  initialCycleMonth = null,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [cycleMonth, setCycleMonth] = useState(initialCycleMonth || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [ledger, setLedger] = useState(null);

  useEffect(() => {
    if (open) setCycleMonth(initialCycleMonth || '');
  }, [open, initialCycleMonth, memberUserId]);

  const loadLedger = useCallback(async () => {
    if (!open) return;
    if (!selfMode && (!agencyId || !memberUserId)) return;
    setLoading(true);
    setError('');
    try {
      const res = selfMode
        ? await getMyGemsWalletLedger({ cycleMonth: cycleMonth || null, limit: 80 })
        : await getFamilyMemberGemsLedger({
            agencyId,
            memberUserId,
            cycleMonth: cycleMonth || null,
            limit: 80,
          });
      setLedger(res);
    } catch (err) {
      setError(
        err?.message ||
          (isAr ? 'تعذر تحميل سجل محفظة الجواهر' : 'Could not load gems wallet ledger')
      );
      setLedger(null);
    } finally {
      setLoading(false);
    }
  }, [open, selfMode, agencyId, memberUserId, cycleMonth, isAr]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtMonth = (ym) => {
    if (!ym) return isAr ? 'كل الفترات (مع رصيد الدورة)' : 'All Time';
    try {
      return new Date(`${ym}T00:00:00Z`).toLocaleDateString(locale, {
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return ym;
    }
  };
  const fmtDateTime = (ts) => {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '—';
    }
  };

  const member = ledger?.member || memberPreview || {};
  const summary = ledger?.summary || {};
  const events = Array.isArray(ledger?.events) ? ledger.events : [];
  const withdrawals = Array.isArray(ledger?.withdrawals) ? ledger.withdrawals : [];

  const copySummary = async () => {
    const lines = [
      `${member.name || 'Member'} (#${member.profile_id || '—'})`,
      isAr
        ? `المتبقي من الدورة السابقة: ${fmt(summary.opening_balance_gems)} | زيادة: +${fmt(summary.cycle_in_gems)} | نقص: -${fmt(summary.cycle_out_gems)} | الرصيد الحالي: ${fmt(summary.current_gems)}`
        : `Opening Balance: ${fmt(summary.opening_balance_gems)} | In: +${fmt(summary.cycle_in_gems)} | Out: -${fmt(summary.cycle_out_gems)} | Current: ${fmt(summary.current_gems)}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast({ title: isAr ? 'تم نسخ ملخص المحفظة' : 'Ledger summary copied' });
    } catch {
      /* ignore */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir={i18n.dir()}
        className="w-[calc(100vw-1rem)] max-w-2xl max-h-[90dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 block"
      >
        <DialogHeader className="pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Avatar className="w-10 h-10 border border-slate-200 dark:border-slate-700 shrink-0">
                <AvatarImage src={member.avatar_url || ''} alt={member.name || ''} />
                <AvatarFallback className="text-sm font-bold">
                  {(member.name || 'M').slice(0, 1).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <DialogTitle className="text-base font-bold truncate">
                  {selfMode
                    ? isAr
                      ? 'سجل محفظة الجواهر الكامل'
                      : 'My Gems Wallet Ledger'
                    : isAr
                    ? 'سجل محفظة جواهر العضو'
                    : 'Member Gems Wallet Ledger'}
                </DialogTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {member.name || '—'}{' '}
                  <span className="font-mono" dir="ltr">
                    #{member.profile_id || '—'}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 shrink-0"
              aria-label={isAr ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={cycleMonth}
              onChange={(e) => setCycleMonth(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="">{isAr ? 'كل الفترات' : 'All Time'}</option>
              {availableCycles.map((ym) => (
                <option key={ym} value={ym}>
                  {fmtMonth(ym)}
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={copySummary}
              disabled={!ledger}
              className="gap-1.5 text-xs"
            >
              <Copy className="w-3.5 h-3.5" />
              {isAr ? 'نسخ الملخص' : 'Copy Summary'}
            </Button>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              {isAr ? 'جاري تحميل سجل المحفظة...' : 'Loading wallet ledger...'}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          ) : (
            <>
              {/* Cycle Reconciliation Strip: Opening + In - Out = Current */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-[10px] text-slate-500 flex items-center gap-1">
                    <History className="w-3 h-3 shrink-0" />
                    {isAr ? 'متبقي الدورة السابقة' : 'Prev. Cycle Left'}
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-1" dir="ltr">
                    {fmt(summary.opening_balance_gems)}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                    {isAr ? 'زيادة الدورة (+)' : 'Cycle In (+)'}
                  </div>
                  <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 mt-1" dir="ltr">
                    +{fmt(summary.cycle_in_gems)}
                  </div>
                </div>

                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900 dark:bg-rose-950/30">
                  <div className="text-[10px] text-rose-700 dark:text-rose-300">
                    {isAr ? 'نقص / سحب / تحويل (-)' : 'Cycle Out (-)'}
                  </div>
                  <div className="text-base font-extrabold text-rose-700 dark:text-rose-300 mt-1" dir="ltr">
                    -{fmt(summary.cycle_out_gems)}
                  </div>
                </div>

                <div className="rounded-xl border border-cyan-200 bg-cyan-50/80 p-3 dark:border-cyan-900 dark:bg-cyan-950/30">
                  <div className="text-[10px] text-cyan-800 dark:text-cyan-300 flex items-center gap-1">
                    <Gem className="w-3 h-3 shrink-0" />
                    {isAr ? 'إجمالي المحفظة الآن' : 'Total Wallet Now'}
                  </div>
                  <div className="text-base font-extrabold text-cyan-800 dark:text-cyan-200 mt-1" dir="ltr">
                    {fmt(summary.current_gems)}
                  </div>
                  {Number(summary.gems_on_hold || 0) > 0 && (
                    <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                      <Lock className="w-2.5 h-2.5" />
                      {isAr ? `محجوز: ${fmt(summary.gems_on_hold)}` : `Held: ${fmt(summary.gems_on_hold)}`}
                    </div>
                  )}
                </div>
              </div>

              <Tabs defaultValue="events">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="events" className="text-xs">
                    {isAr ? 'حركات الجواهر والمصدر' : 'Movements & Source'} ({events.length})
                  </TabsTrigger>
                  <TabsTrigger value="withdrawals" className="text-xs">
                    {isAr ? 'طلبات السحب' : 'Withdrawals'} ({withdrawals.length})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="events" className="mt-3 max-h-[340px] overflow-y-auto">
                  <GemsLedgerMovementsList events={events} locale={locale} isAr={isAr} />
                </TabsContent>

                <TabsContent value="withdrawals" className="mt-3 space-y-2 max-h-[340px] overflow-y-auto">
                  {withdrawals.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      {isAr
                        ? 'لا توجد طلبات سحب مسجّلة.'
                        : 'No withdrawal requests recorded.'}
                    </p>
                  ) : (
                    withdrawals.map((w) => (
                      <div
                        key={w.id}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge variant="outline" className={`text-[10px] ${statusStyle(w.status)}`}>
                              {w.status}
                            </Badge>
                            <span className="text-[10px] text-slate-400 font-mono" dir="ltr">
                              {fmtDateTime(w.created_at)}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200" dir="ltr">
                            {fmt(w.gems_requested)} {isAr ? 'جوهرة' : 'Gems'}
                            {w.payout_usd != null ? ` · $${Number(w.payout_usd).toFixed(2)}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500 flex items-center gap-1">
                          <Wallet className="w-3 h-3" />
                          {String(w.payout_method || '').replace(/_/g, ' ') || '—'}
                        </span>
                      </div>
                    ))
                  )}
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
