import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Landmark,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { PartnerTypeBadge } from '@/components/partner/PartnerPolicyDocument';
import {
  adminListPartnerDeposits,
  adminManagePartnerDeposit,
  createSignedOfferDocumentUrl,
  isArabicLocale,
} from '@/lib/agencyPoliciesRegistry';

const DEP_STATUS_BADGE = {
  awaiting_payment:
    'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  proof_submitted:
    'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950/60 dark:text-violet-200',
  held:
    'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200',
  waived:
    'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200',
  refunded:
    'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  forfeited:
    'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200',
  cancelled:
    'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

export default function AdminSecurityDepositsPanel({
  refreshSignal = 0,
  onCountChange = null,
  onEntityProvisioned = null,
}) {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const ar = isArabicLocale(locale);
  const { toast } = useToast();

  const onCountChangeRef = useRef(onCountChange);
  onCountChangeRef.current = onCountChange;
  const onEntityProvisionedRef = useRef(onEntityProvisioned);
  onEntityProvisionedRef.current = onEntityProvisioned;

  const [deposits, setDeposits] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');

  const [activeAction, setActiveAction] = useState(null); // { deposit, action }
  const [actionNote, setActionNote] = useState('');
  const [actionAmount, setActionAmount] = useState('');
  const [actionDueDays, setActionDueDays] = useState('14');
  const [actionRef, setActionRef] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDeposits = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminListPartnerDeposits({ status: statusFilter });
      setDeposits(Array.isArray(res?.deposits) ? res.deposits : []);
      const sum = res?.summary || {};
      setSummary(sum);
      if (typeof onCountChangeRef.current === 'function') {
        onCountChangeRef.current(Number(sum.proof_submitted_count || 0), sum);
      }
    } catch (err) {
      toast({
        title: ar ? 'تعذر تحميل سجل التأمينات المالية' : 'Failed to load security deposits',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, ar, toast]);

  useEffect(() => {
    loadDeposits();
  }, [loadDeposits, refreshSignal]);

  const openActionModal = (deposit, action) => {
    setActiveAction({ deposit, action });
    setActionNote(deposit.admin_note || '');
    setActionAmount(String(deposit.net_deposit_usd ?? ''));
    setActionDueDays('14');
    setActionRef(deposit.bank_transfer_reference || deposit.refund_reference || '');
  };

  const handleOpenProof = async (path) => {
    try {
      const url = await createSignedOfferDocumentUrl(path);
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast({
        title: ar ? 'تعذر فتح الإيصال' : 'Could not open receipt',
        description: err?.message,
        variant: 'destructive',
      });
    }
  };

  const handleSubmitAction = async (e) => {
    e.preventDefault();
    if (!activeAction || busy) return;
    const { deposit, action } = activeAction;
    if (action === 'mark_forfeited' && !actionNote.trim()) {
      toast({
        title: ar ? 'سبب المصادرة / الخصم مطلوب' : 'Forfeiture reason is required',
        variant: 'destructive',
      });
      return;
    }
    setBusy(true);
    try {
      const res = await adminManagePartnerDeposit({
        depositId: deposit.id,
        action,
        note: actionNote.trim(),
        amountUsd: ['update_terms', 'mark_refunded'].includes(action) ? actionAmount : null,
        dueDays: action === 'update_terms' ? actionDueDays : null,
        reference: ['confirm_bank_payment', 'mark_refunded'].includes(action) ? actionRef : '',
      });
      toast({
        title: ar ? 'تم تحديث حالة التأمين بنجاح' : 'Security deposit updated',
      });
      setActiveAction(null);
      await loadDeposits();
      window.dispatchEvent(new CustomEvent('famo-admin-agencies-badge-refresh'));
      if (
        ['waive_and_activate', 'confirm_bank_payment'].includes(action) &&
        typeof onEntityProvisionedRef.current === 'function'
      ) {
        onEntityProvisionedRef.current(res?.provision_result || res);
      }
    } catch (err) {
      toast({
        title: ar ? 'فشل تنفيذ الإجراء' : 'Action failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const statusLabel = (s) => {
    const map = ar
      ? {
          awaiting_payment: 'بانتظار الدفع',
          proof_submitted: 'إيصال بنكي للمراجعة',
          held: 'محفوظ كأمانة',
          waived: 'ملغى / معفى',
          refunded: 'مُسترد',
          forfeited: 'مُصادر / مخصوم',
          cancelled: 'ملغى مع العرض',
        }
      : {
          awaiting_payment: 'Awaiting Payment',
          proof_submitted: 'Bank Receipt Pending',
          held: 'Held Reserve',
          waived: 'Waived',
          refunded: 'Refunded',
          forfeited: 'Forfeited',
          cancelled: 'Cancelled',
        };
    return map[s] || s;
  };

  const actionTitle = (action) => {
    const map = ar
      ? {
          confirm_bank_payment: 'تأكيد استلام التحويل البنكي والتفعيل التلقائي',
          waive_and_activate: 'إلغاء طلب التأمين والتفعيل اليدوي للوكالة',
          update_terms: 'تعديل مبلغ التأمين أو تمديد المهلة',
          mark_refunded: 'تسجيل استرداد مبلغ التأمين للوكيل',
          mark_forfeited: 'مصادرة / خصم مبلغ التأمين بسبب مخالفات',
        }
      : {
          confirm_bank_payment: 'Confirm Bank Transfer & Activate Partner',
          waive_and_activate: 'Waive Deposit & Activate Partner Manually',
          update_terms: 'Update Deposit Amount / Deadline',
          mark_refunded: 'Mark Security Deposit Refunded',
          mark_forfeited: 'Forfeit / Deduct Security Deposit',
        };
    return map[action] || action;
  };

  return (
    <div className="space-y-4">
      {/* KPI Reserve Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 dark:border-emerald-800 dark:bg-emerald-950/35 p-3.5">
          <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5" />
            {ar ? 'إجمالي الأمانات المحفوظة (التزام بنكي)' : 'Total Held Reserve (Liability)'}
          </div>
          <div className="text-xl font-black text-emerald-950 dark:text-white mt-1" dir="ltr">
            ${Number(summary.total_held_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </div>
          <div className="text-[10px] text-emerald-700 dark:text-emerald-300 mt-0.5">
            {ar ? `${summary.held_count || 0} وكالة مؤمّنة` : `${summary.held_count || 0} active deposits`}
          </div>
        </div>

        <div className="rounded-xl border border-violet-300 bg-violet-50/70 dark:border-violet-800 dark:bg-violet-950/35 p-3.5">
          <div className="text-[11px] font-bold text-violet-800 dark:text-violet-200">
            {ar ? 'إيصالات بنكية بانتظار التأكيد' : 'Bank Receipts Pending'}
          </div>
          <div className="text-xl font-black text-violet-950 dark:text-white mt-1">
            {Number(summary.proof_submitted_count || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/35 p-3.5">
          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            {ar ? 'بانتظار السداد' : 'Awaiting Payment'}
          </div>
          <div className="text-xl font-black text-amber-950 dark:text-white mt-1">
            {Number(summary.awaiting_count || 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 p-3.5">
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
            {ar ? 'مُسترد / معفى' : 'Refunded / Waived'}
          </div>
          <div className="text-sm font-black text-slate-900 dark:text-white mt-1" dir="ltr">
            ${Number(summary.refunded_usd || 0).toFixed(2)} · {Number(summary.waived_count || 0)} {ar ? 'معفى' : 'waived'}
          </div>
        </div>
      </div>

      {/* Filters & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: ar ? 'الكل' : 'All' },
            { id: 'proof_submitted', label: ar ? 'إيصالات للمراجعة' : 'Bank Proofs' },
            { id: 'awaiting_payment', label: ar ? 'بانتظار الدفع' : 'Awaiting Payment' },
            { id: 'held', label: ar ? 'محفوظة كأمانة' : 'Held' },
            { id: 'waived', label: ar ? 'معفى' : 'Waived' },
            { id: 'refunded', label: ar ? 'مُسترد' : 'Refunded' },
            { id: 'forfeited', label: ar ? 'مُصادر' : 'Forfeited' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                statusFilter === pill.id
                  ? 'bg-violet-600 text-white border-violet-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={loadDeposits} className="gap-1.5">
          <RefreshCw className="w-3.5 h-3.5" />
          {ar ? 'تحديث' : 'Refresh'}
        </Button>
      </div>

      {/* Ledger Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="dark:border-slate-800">
              <TableHead className="text-start">{ar ? 'المرجع / الكيان' : 'Ref / Entity'}</TableHead>
              <TableHead className="text-start">{ar ? 'الشريك' : 'Partner'}</TableHead>
              <TableHead className="text-start">{ar ? 'المبلغ (صافي / إجمالي)' : 'Net / Gross USD'}</TableHead>
              <TableHead className="text-start">{ar ? 'الوسيلة' : 'Method'}</TableHead>
              <TableHead className="text-start">{ar ? 'الحالة' : 'Status'}</TableHead>
              <TableHead className="text-start">{ar ? 'إجراءات' : 'Actions'}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-8">
                  <Loader2 className="mx-auto animate-spin text-violet-600" />
                </TableCell>
              </TableRow>
            ) : deposits.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-10 text-sm text-slate-500">
                  {ar ? 'لا توجد سجلات تأمين مالي حالياً.' : 'No security deposits recorded yet.'}
                </TableCell>
              </TableRow>
            ) : (
              deposits.map((dep) => (
                <TableRow key={dep.id} className="dark:border-slate-800">
                  <TableCell className="text-xs">
                    <div className="font-bold text-slate-900 dark:text-slate-100">{dep.entity_name}</div>
                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">{dep.reference_code}</div>
                    <div className="mt-1">
                      <PartnerTypeBadge partnerType={dep.partner_type} locale={locale} short />
                    </div>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="font-semibold">{dep.user_profile?.name || '—'}</div>
                    <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                      #{dep.user_profile?.profile_id || dep.profile_id || '—'}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs" dir="ltr">
                    <div className="font-black text-emerald-700 dark:text-emerald-300">
                      ${Number(dep.net_deposit_usd || 0).toFixed(2)}
                    </div>
                    {Number(dep.fee_usd || 0) > 0 && (
                      <div className="text-[10px] text-slate-500">
                        +${Number(dep.fee_usd).toFixed(2)} fee = ${Number(dep.gross_paid_usd || 0).toFixed(2)}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div>{dep.payment_method || '—'}</div>
                    {dep.bank_proof_path && (
                      <button
                        type="button"
                        onClick={() => handleOpenProof(dep.bank_proof_path)}
                        className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline mt-0.5"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {ar ? 'إيصال التحويل' : 'Receipt'}
                      </button>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[10px] ${DEP_STATUS_BADGE[dep.status] || ''}`}>
                      {statusLabel(dep.status)}
                    </Badge>
                    {dep.waive_reason && (
                      <div className="text-[10px] text-slate-500 mt-1 max-w-[180px] truncate">{dep.waive_reason}</div>
                    )}
                    {dep.forfeit_reason && (
                      <div className="text-[10px] text-rose-600 mt-1 max-w-[180px] truncate">{dep.forfeit_reason}</div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {['awaiting_payment', 'proof_submitted'].includes(dep.status) && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => openActionModal(dep, 'confirm_bank_payment')}
                            className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {ar ? 'تأكيد بنكي' : 'Confirm'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openActionModal(dep, 'waive_and_activate')}
                            className="h-7 text-[11px] border-amber-400 text-amber-800 hover:bg-amber-50 gap-1"
                          >
                            <ShieldAlert className="w-3 h-3" />
                            {ar ? 'إلغاء وتفعيل' : 'Waive'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openActionModal(dep, 'update_terms')}
                            className="h-7 text-[11px] gap-1"
                          >
                            <Edit3 className="w-3 h-3" />
                            {ar ? 'تعديل' : 'Edit'}
                          </Button>
                        </>
                      )}
                      {dep.status === 'held' && (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openActionModal(dep, 'mark_refunded')}
                            className="h-7 text-[11px] border-sky-300 text-sky-800 hover:bg-sky-50 gap-1"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {ar ? 'استرداد' : 'Refund'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openActionModal(dep, 'mark_forfeited')}
                            className="h-7 text-[11px] border-rose-300 text-rose-700 hover:bg-rose-50 gap-1"
                          >
                            <XCircle className="w-3 h-3" />
                            {ar ? 'مصادرة' : 'Forfeit'}
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* Deposit Action Dialog */}
      <Dialog open={Boolean(activeAction)} onOpenChange={(o) => !o && !busy && setActiveAction(null)}>
        <DialogContent className="max-w-md dark:bg-slate-900 dark:border-slate-800">
          {activeAction && (
            <form onSubmit={handleSubmitAction} className="space-y-4">
              <DialogHeader>
                <DialogTitle className="text-base">{actionTitle(activeAction.action)}</DialogTitle>
                <DialogDescription className="text-xs">
                  {activeAction.deposit.entity_name} · <span dir="ltr">{activeAction.deposit.reference_code}</span>
                </DialogDescription>
              </DialogHeader>

              {['update_terms', 'mark_refunded'].includes(activeAction.action) && (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {activeAction.action === 'mark_refunded'
                      ? ar
                        ? 'المبلغ المُسترد (USD)'
                        : 'Refunded Amount (USD)'
                      : ar
                        ? 'مبلغ التأمين الجديد (USD)'
                        : 'New Deposit Amount (USD)'}
                  </Label>
                  <Input
                    type="number"
                    min={activeAction.action === 'mark_refunded' ? 0 : 10}
                    max={50000}
                    step="0.01"
                    dir="ltr"
                    value={actionAmount}
                    onChange={(e) => setActionAmount(e.target.value)}
                  />
                </div>
              )}

              {activeAction.action === 'update_terms' && (
                <div className="space-y-1.5">
                  <Label className="text-xs">{ar ? 'تمديد المهلة (أيام من اليوم)' : 'Extend Deadline (days from now)'}</Label>
                  <Input
                    type="number"
                    min={1}
                    max={90}
                    dir="ltr"
                    value={actionDueDays}
                    onChange={(e) => setActionDueDays(e.target.value)}
                  />
                </div>
              )}

              {['confirm_bank_payment', 'mark_refunded'].includes(activeAction.action) && (
                <div className="space-y-1.5">
                  <Label className="text-xs">{ar ? 'رقم مرجع التحويل البنكي' : 'Bank Transfer Reference'}</Label>
                  <Input
                    dir="ltr"
                    value={actionRef}
                    onChange={(e) => setActionRef(e.target.value)}
                    placeholder="BANK-REF-123"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs">
                  {activeAction.action === 'mark_forfeited'
                    ? ar
                      ? 'سبب المصادرة / الخصم (إلزامي) *'
                      : 'Forfeiture Reason (required) *'
                    : ar
                      ? 'ملاحظة / سبب الإجراء'
                      : 'Note / Reason'}
                </Label>
                <Textarea
                  rows={3}
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  required={activeAction.action === 'mark_forfeited'}
                />
              </div>

              <DialogFooter className="gap-2">
                <Button type="button" variant="ghost" disabled={busy} onClick={() => setActiveAction(null)}>
                  {ar ? 'إلغاء' : 'Cancel'}
                </Button>
                <Button
                  type="submit"
                  disabled={busy}
                  className={
                    activeAction.action === 'mark_forfeited'
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : activeAction.action === 'waive_and_activate'
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }
                >
                  {busy && <Loader2 className="w-4 h-4 animate-spin me-1" />}
                  {ar ? 'تأكيد التنفيذ' : 'Confirm'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
