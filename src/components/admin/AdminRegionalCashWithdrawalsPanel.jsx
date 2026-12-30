import React, { useCallback, useEffect, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/use-toast';
import { getPayoutMethodLabel } from '@/lib/rechargeAgentCompensation';
import {
  adminListRegionalCashWithdrawals,
  adminReviewRegionalCashWithdrawal,
} from '@/lib/regionalDivisionService';

const STATUS_STYLE = {
  pending: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200',
  approved: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-200',
  paid: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200',
  rejected: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200',
  cancelled: 'border-slate-300 bg-slate-100 text-slate-600',
};

export default function AdminRegionalCashWithdrawalsPanel({ isAr = false, onCountChange = null }) {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState('all');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState({ open: false, row: null, decision: 'approved' });
  const [adminNote, setAdminNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const list = await adminListRegionalCashWithdrawals('all');
      setRows(list);
      onCountChange?.(list.filter((r) => r.status === 'pending').length);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر تحميل سحوبات الإدارات الإقليمية' : 'Failed to load regional payouts',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [isAr, onCountChange, toast]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const filtered = rows.filter((r) => statusFilter === 'all' || r.status === statusFilter);

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!dialog.row || submitting) return;
    if (dialog.decision === 'rejected' && adminNote.trim().length < 3) {
      toast({
        variant: 'destructive',
        title: isAr ? 'سبب الرفض مطلوب' : 'Rejection reason is required',
      });
      return;
    }
    setSubmitting(true);
    try {
      await adminReviewRegionalCashWithdrawal({
        requestId: dialog.row.id,
        decision: dialog.decision,
        adminNote: adminNote.trim() || null,
      });
      toast({
        title:
          dialog.decision === 'paid'
            ? isAr ? 'تم تأكيد الدفع' : 'Marked as PAID'
            : dialog.decision === 'approved'
              ? isAr ? 'تم اعتماد الطلب' : 'Request approved'
              : isAr ? 'تم الرفض وإعادة العملات لمحفظة الإدارة' : 'Rejected & Coins refunded to Division Wallet',
      });
      setDialog({ open: false, row: null, decision: 'approved' });
      setAdminNote('');
      await loadRows();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر تحديث الطلب' : 'Action failed',
        description: err?.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="border-t-4 border-t-emerald-600 shadow-sm">
      <CardContent className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Banknote className="w-4 h-4 text-emerald-600" />
            <span className="text-sm font-bold me-2">
              {isAr ? 'طلبات السحب النقدي للإدارات الإقليمية' : 'Regional Division Cash Withdrawals'}
            </span>
            {['all', 'pending', 'approved', 'paid', 'rejected'].map((st) => (
              <Button
                key={st}
                type="button"
                size="sm"
                variant={statusFilter === st ? 'default' : 'outline'}
                onClick={() => setStatusFilter(st)}
                className="h-7 px-2.5 text-xs capitalize"
              >
                {st}
              </Button>
            ))}
          </div>
          <Button type="button" size="sm" variant="outline" onClick={loadRows} disabled={loading} className="h-8 gap-1.5 text-xs">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {isAr ? 'تحديث' : 'Refresh'}
          </Button>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">#</TableHead>
                <TableHead className="text-start">{isAr ? 'الإدارة / المدير' : 'Division / Director'}</TableHead>
                <TableHead className="text-start">{isAr ? 'المبلغ' : 'Coins / USD'}</TableHead>
                <TableHead className="text-start">{isAr ? 'طريقة الاستلام' : 'Destination'}</TableHead>
                <TableHead className="text-start">{isAr ? 'الحالة' : 'Status'}</TableHead>
                <TableHead className="text-start">{isAr ? 'إجراء' : 'Action'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto text-emerald-600" />
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    {isAr ? 'لا توجد طلبات سحب نقدي من الإدارات الإقليمية حالياً.' : 'No regional division cash withdrawals found.'}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs font-mono">#{r.id}</TableCell>
                    <TableCell className="text-xs">
                      <div className="font-bold">{r.division_name} ({r.region_code})</div>
                      <div className="text-[11px] text-slate-500">{r.director_name} (#{r.director_profile_id})</div>
                    </TableCell>
                    <TableCell className="text-xs" dir="ltr">
                      <div className="font-extrabold text-emerald-700">${Number(r.payout_usd || 0).toFixed(2)}</div>
                      <div className="text-[11px] text-slate-500">
                        {Number(r.coins_requested || 0).toLocaleString('en-US')} Division Coins
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-semibold">{getPayoutMethodLabel(r.payout_method, isAr)}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {r.payout_details?.account_name ? `${r.payout_details.account_name} • ` : ''}
                        {r.payout_details?.account || '—'}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={`text-[11px] ${STATUS_STYLE[r.status] || ''}`}>
                        {r.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {['pending', 'approved'].includes(r.status) ? (
                        <div className="flex flex-wrap gap-1">
                          {r.status === 'pending' && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                setDialog({ open: true, row: r, decision: 'approved' });
                                setAdminNote('');
                              }}
                              className="h-7 px-2 text-[11px] bg-sky-600 hover:bg-sky-700 text-white"
                            >
                              {isAr ? 'اعتماد' : 'Approve'}
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setDialog({ open: true, row: r, decision: 'paid' });
                              setAdminNote('');
                            }}
                            className="h-7 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {isAr ? 'تم الدفع' : 'Mark Paid'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDialog({ open: true, row: r, decision: 'rejected' });
                              setAdminNote('');
                            }}
                            className="h-7 px-2 text-[11px] border-rose-300 text-rose-700 gap-1"
                          >
                            <XCircle className="w-3 h-3" />
                            {isAr ? 'رفض' : 'Reject'}
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">{r.reviewer_name || '—'}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        <Dialog open={dialog.open} onOpenChange={(o) => !o && setDialog({ open: false, row: null, decision: 'approved' })}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base">
                {dialog.decision === 'paid'
                  ? 'Confirm Mark Paid'
                  : dialog.decision === 'approved'
                    ? 'Approve Regional Cash Withdrawal'
                    : 'Reject & Refund Division Coins'}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {dialog.row && `${dialog.row.division_name} • $${Number(dialog.row.payout_usd || 0).toFixed(2)} (${Number(dialog.row.coins_requested || 0).toLocaleString('en-US')} Coins)`}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleConfirm} className="space-y-3">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {dialog.decision === 'rejected' ? 'Rejection Reason (Required)' : 'Admin Note (Optional)'}
                </Label>
                <Textarea
                  rows={3}
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  required={dialog.decision === 'rejected'}
                  className="text-xs"
                />
              </div>
              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={() => setDialog({ open: false, row: null, decision: 'approved' })}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting} className={dialog.decision === 'rejected' ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'}>
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                  Confirm
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
