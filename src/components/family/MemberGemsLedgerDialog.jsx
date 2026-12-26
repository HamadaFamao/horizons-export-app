import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Gem, Loader2, Lock, TrendingUp, Wallet, X } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/components/ui/use-toast';
import { getFamilyMemberGemsLedger } from '@/lib/familyHubService';

function eventLabel(eventType, isAr) {
  const key = String(eventType || '').toLowerCase();
  if (key.includes('gift')) return isAr ? 'هدية' : 'Gift';
  if (key.includes('post')) return isAr ? 'منشور' : 'Post';
  if (key.includes('live') || key.includes('pk')) return isAr ? 'بث / PK' : 'Live / PK';
  if (key.includes('room') || key.includes('voice')) return isAr ? 'غرفة صوتية' : 'Voice Room';
  if (key.includes('withdraw') || key.includes('payout')) return isAr ? 'سحب' : 'Withdrawal';
  if (key.includes('reward') || key.includes('bonus') || key.includes('prize') || key.includes('competition')) {
    return isAr ? 'مكافأة / بطولة' : 'Reward / Contest';
  }
  if (key.includes('refund') || key.includes('reverse')) return isAr ? 'استرداد' : 'Refund';
  return key.replace(/_/g, ' ') || (isAr ? 'حركة' : 'Event');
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

export default function MemberGemsLedgerDialog({
  open,
  onOpenChange,
  agencyId,
  memberUserId,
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
    if (open) {
      setCycleMonth(initialCycleMonth || '');
    }
  }, [open, initialCycleMonth, memberUserId]);

  const loadLedger = useCallback(async () => {
    if (!open || !agencyId || !memberUserId) return;
    setLoading(true);
    setError('');
    try {
      const res = await getFamilyMemberGemsLedger({
        agencyId,
        memberUserId,
        cycleMonth: cycleMonth || null,
        limit: 80,
      });
      setLedger(res);
    } catch (err) {
      setError(
        err?.message ||
          (isAr ? 'تعذر تحميل سجل محفظة العضو' : 'Could not load member gems ledger')
      );
      setLedger(null);
    } finally {
      setLoading(false);
    }
  }, [open, agencyId, memberUserId, cycleMonth, isAr]);

  useEffect(() => {
    loadLedger();
  }, [loadLedger]);

  const fmt = (n) => Number(n || 0).toLocaleString('en-US');
  const fmtMonth = (ym) => {
    if (!ym) return isAr ? 'كل الفترات' : 'All Time';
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
        ? `الرصيد الحالي: ${fmt(summary.current_gems)} جوهرة | المحجوز: ${fmt(summary.gems_on_hold)}`
        : `Current Gems: ${fmt(summary.current_gems)} | On Hold: ${fmt(summary.gems_on_hold)}`,
      isAr
        ? `قبل الانضمام: ${fmt(summary.gems_before_join)} | المرحّل: ${fmt(summary.carried_over_gems)} | بعد الانضمام: ${fmt(summary.gems_after_join)}`
        : `Before Join: ${fmt(summary.gems_before_join)} | Carried: ${fmt(summary.carried_over_gems)} | After Join: ${fmt(summary.gems_after_join)}`,
      isAr
        ? `حصة الإدارة (20%): ${fmt(summary.agent_share_gems)} | أرباح الدورة: ${fmt(summary.cycle_earned_gems)}`
        : `Leader Share (20%): ${fmt(summary.agent_share_gems)} | Cycle Earned: ${fmt(summary.cycle_earned_gems)}`,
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
                  {isAr ? 'سجل محفظة جواهر العضو' : 'Member Gems Wallet Ledger'}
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
          {/* Cycle Filter & Copy */}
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
              {/* 4 KPI Tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-cyan-200 bg-cyan-50/70 p-3 dark:border-cyan-900 dark:bg-cyan-950/30">
                  <div className="text-[11px] text-cyan-700 dark:text-cyan-300 flex items-center gap-1">
                    <Gem className="w-3.5 h-3.5 shrink-0" />
                    {isAr ? 'الرصيد الحالي' : 'Current Balance'}
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-1" dir="ltr">
                    {fmt(summary.current_gems)}
                  </div>
                  <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                    <Lock className="w-3 h-3 shrink-0" />
                    {isAr ? `محجوز: ${fmt(summary.gems_on_hold)}` : `Held: ${fmt(summary.gems_on_hold)}`}
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                    <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                    {isAr ? 'مكتسب بعد الانضمام' : 'Earned After Join'}
                  </div>
                  <div className="text-base font-extrabold text-slate-900 dark:text-slate-100 mt-1" dir="ltr">
                    {fmt(summary.gems_after_join)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {isAr ? `قبل: ${fmt(summary.gems_before_join)}` : `Before: ${fmt(summary.gems_before_join)}`}
                  </div>
                </div>

                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-900 dark:bg-indigo-950/30">
                  <div className="text-[11px] text-indigo-700 dark:text-indigo-300">
                    {isAr ? 'حصة الإدارة (20%)' : 'Leader Share (20%)'}
                  </div>
                  <div className="text-base font-extrabold text-indigo-700 dark:text-indigo-300 mt-1" dir="ltr">
                    {fmt(summary.agent_share_gems)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {isAr ? `مرحّل: ${fmt(summary.carried_over_gems)}` : `Carried: ${fmt(summary.carried_over_gems)}`}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 dark:border-amber-900 dark:bg-amber-950/30">
                  <div className="text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <Wallet className="w-3.5 h-3.5 shrink-0" />
                    {isAr ? 'أرباح الدورة' : 'Cycle Earned'}
                  </div>
                  <div className="text-base font-extrabold text-amber-700 dark:text-amber-300 mt-1" dir="ltr">
                    {fmt(summary.cycle_earned_gems)}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {isAr
                      ? `مسحوب: ${fmt(summary.total_withdrawn_gems)}`
                      : `Paid out: ${fmt(summary.total_withdrawn_gems)}`}
                  </div>
                </div>
              </div>

              {/* Movements & Withdrawals Tabs */}
              <Tabs defaultValue="events">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="events" className="text-xs">
                    {isAr ? 'سجل حركات الجواهر' : 'Gem Movements'} ({events.length})
                  </TabsTrigger>
                  <TabsTrigger value="withdrawals" className="text-xs">
                    {isAr ? 'طلبات السحب' : 'Withdrawals'} ({withdrawals.length})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="events" className="mt-3 space-y-2 max-h-[340px] overflow-y-auto">
                  {events.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      {isAr
                        ? 'لا توجد حركات جواهر مسجّلة لهذه الفترة.'
                        : 'No gem movements recorded for this period.'}
                    </p>
                  ) : (
                    events.map((ev) => {
                      const delta = Number(ev.gems_delta || 0);
                      const isPos = delta > 0;
                      return (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 flex items-center justify-between gap-3 dark:border-slate-800 dark:bg-slate-900"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className="text-[10px]">
                                {eventLabel(ev.event_type, isAr)}
                              </Badge>
                              <span className="text-[10px] text-slate-400">
                                {fmtDateTime(ev.created_at)}
                              </span>
                            </div>
                            {ev.description && (
                              <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                                {ev.description}
                              </p>
                            )}
                          </div>
                          <span
                            dir="ltr"
                            className={`text-xs font-extrabold shrink-0 ${
                              isPos
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {isPos ? '+' : ''}
                            {fmt(delta)}
                          </span>
                        </div>
                      );
                    })
                  )}
                </TabsContent>

                <TabsContent value="withdrawals" className="mt-3 space-y-2 max-h-[340px] overflow-y-auto">
                  {withdrawals.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      {isAr
                        ? 'لا توجد طلبات سحب مسجّلة لهذا العضو.'
                        : 'No withdrawal requests recorded for this member.'}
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
                            <span className="text-[11px] text-slate-400">
                              {fmtDateTime(w.created_at)}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200" dir="ltr">
                            {fmt(w.gems_requested)} {isAr ? 'جوهرة' : 'Gems'}
                            {w.payout_usd != null ? ` · $${Number(w.payout_usd).toFixed(2)}` : ''}
                          </div>
                        </div>
                        <span className="text-[11px] text-slate-500">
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
