import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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
import { supabase } from '@/lib/supabaseClient';
import {
  regionalDivisionListAgentWithdrawalSplits,
  regionalDivisionReviewWithdrawalSplit,
} from '@/lib/regionalDivisionService';

const REVIEW_BADGE = {
  pending_review: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200',
  flagged: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200',
  not_required: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const FILTERS = [
  { id: 'pending_review', en: 'Pending', ar: 'للمراجعة', active: 'bg-amber-500 text-slate-950 border-amber-500', idle: 'border-amber-300 text-amber-800 bg-amber-50/50 dark:text-amber-200 dark:border-amber-800 dark:bg-amber-950/30' },
  { id: 'approved', en: 'Verified', ar: 'مطابقة', active: 'bg-emerald-600 text-white border-emerald-600', idle: 'border-emerald-300 text-emerald-800 bg-emerald-50/50 dark:text-emerald-200 dark:border-emerald-800 dark:bg-emerald-950/30' },
  { id: 'flagged', en: 'Flagged', ar: 'مُبلّغ عنها', active: 'bg-rose-600 text-white border-rose-600', idle: 'border-rose-300 text-rose-800 bg-rose-50/50 dark:text-rose-200 dark:border-rose-800 dark:bg-rose-950/30' },
  { id: 'paid', en: 'Paid', ar: 'مدفوعة', active: 'bg-sky-600 text-white border-sky-600', idle: 'border-sky-300 text-sky-800 bg-sky-50/50 dark:text-sky-200 dark:border-sky-800 dark:bg-sky-950/30' },
  { id: 'all', en: 'All', ar: 'الكل', active: 'bg-slate-800 text-white border-slate-800', idle: 'border-slate-300 text-slate-700 bg-white dark:text-slate-200 dark:border-slate-700 dark:bg-slate-900' },
];

export default function DivisionWithdrawalReviewTab({ rechargeAgents = [], isAr = false, onChanged }) {
  const { toast } = useToast();
  const agentAvatarById = useMemo(() => {
    const map = {};
    for (const ag of Array.isArray(rechargeAgents) ? rechargeAgents : []) {
      if (ag?.id != null && ag?.avatar_url) {
        map[String(ag.id)] = ag.avatar_url;
      }
    }
    return map;
  }, [rechargeAgents]);

  const [filter, setFilter] = useState('pending_review');
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openingProofId, setOpeningProofId] = useState(null);

  const [dialog, setDialog] = useState({ open: false, row: null, decision: 'approved' });
  const [verifiedAmount, setVerifiedAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const list = await regionalDivisionListAgentWithdrawalSplits(filter);
      setRows(list);
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر تحميل إيصالات وكلاء الشحن' : 'Failed to load agent withdrawal proofs',
        description: err?.message,
      });
    } finally {
      setLoading(false);
    }
  }, [filter, isAr, toast]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const openProof = async (row) => {
    const raw = String(row?.proof_url || '').trim();
    if (!raw) return;
    if (/^https?:\/\//i.test(raw)) {
      window.open(raw, '_blank', 'noopener,noreferrer');
      return;
    }
    setOpeningProofId(row.split_id);
    try {
      const { data, error } = await supabase.storage
        .from('withdrawal_proofs')
        .createSignedUrl(raw, 3600);
      if (error || !data?.signedUrl) throw error || new Error('signed_url_failed');
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر فتح صورة الإيصال' : 'Could not open receipt',
      });
    } finally {
      setOpeningProofId(null);
    }
  };

  const reviewLabel = (st) => {
    const map = {
      pending_review: isAr ? 'بانتظار مراجعتك' : 'Pending Review',
      approved: isAr ? 'مطابق ومُعتمد' : 'Verified',
      flagged: isAr ? 'غير مطابق' : 'Flagged',
      not_required: isAr ? '—' : 'N/A',
    };
    return map[st] || st;
  };

  const openReview = (row, decision) => {
    setDialog({ open: true, row, decision });
    setVerifiedAmount(String(Number(row.expected_payout_usd || 0).toFixed(2)));
    setNote('');
  };

  const submitReview = async (e) => {
    e.preventDefault();
    if (!dialog.row || submitting) return;
    if (dialog.decision === 'flagged' && note.trim().length < 3) {
      toast({
        variant: 'destructive',
        title: isAr ? 'يرجى كتابة سبب عدم المطابقة' : 'Please provide a mismatch reason',
      });
      return;
    }
    setSubmitting(true);
    try {
      await regionalDivisionReviewWithdrawalSplit({
        splitId: dialog.row.split_id,
        decision: dialog.decision,
        verifiedAmountUsd: verifiedAmount ? Number(verifiedAmount) : null,
        note: note.trim() || null,
      });
      toast({
        title:
          dialog.decision === 'approved'
            ? isAr
              ? 'تم اعتماد المطابقة وإحالتها للإدارة العليا'
              : 'Receipt verified & forwarded to HQ'
            : isAr
              ? 'تم الإبلاغ عن عدم مطابقة وإشعار الإدارة والوكيل'
              : 'Mismatch flagged; HQ & agent notified',
      });
      setDialog({ open: false, row: null, decision: 'approved' });
      await loadRows();
      await onChanged?.();
    } catch (err) {
      toast({
        variant: 'destructive',
        title: isAr ? 'تعذر حفظ القرار' : 'Review failed',
        description:
          err?.code === 'amount_mismatch'
            ? isAr
              ? 'المبلغ المدخل يختلف عن المستحق للمستخدم! اختر "إبلاغ".'
              : 'Amount differs from expected payout. Flag as mismatch instead.'
            : err?.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Colored Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`h-8 px-3 rounded-full border text-xs font-bold transition ${
                filter === f.id ? f.active : f.idle
              }`}
            >
              {isAr ? f.ar : f.en}
            </button>
          ))}
        </div>
        <Button type="button" size="sm" variant="outline" onClick={loadRows} disabled={loading} className="h-8 text-xs gap-1">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isAr ? 'تحديث' : 'Refresh'}
        </Button>
      </div>

      {loading ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-teal-600" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-teal-300 dark:border-teal-800/70 p-8 text-center text-xs text-slate-500">
          {isAr ? 'لا توجد إيصالات دفع في هذا التصنيف حالياً.' : 'No agent payment proofs in this filter yet.'}
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-2 md:hidden">
            {rows.map((r) => (
              <div key={r.split_id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar className="w-8 h-8 border border-teal-200 shrink-0">
                      <AvatarImage src={r.agent_avatar_url || agentAvatarById[String(r.agent_id)] || ''} alt={r.agent_name || ''} />
                      <AvatarFallback className="text-[10px]">{(r.agent_name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate" dir="ltr">Req #{r.request_id} • {r.agent_name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{r.beneficiary_name} (#{r.beneficiary_profile_id})</div>
                    </div>
                  </div>
                  <div className="text-end shrink-0" dir="ltr">
                    <div className="text-xs font-black text-emerald-700 dark:text-emerald-300">${Number(r.expected_payout_usd || 0).toFixed(2)}</div>
                    <Badge variant="outline" className={`text-[10px] ${REVIEW_BADGE[r.regional_review_status] || REVIEW_BADGE.not_required}`}>
                      {reviewLabel(r.regional_review_status)}
                    </Badge>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {r.proof_url ? (
                    <Button type="button" size="sm" variant="outline" disabled={openingProofId === r.split_id} onClick={() => openProof(r)} className="h-7 px-2.5 text-[11px] gap-1">
                      <ExternalLink className="w-3 h-3" />
                      {isAr ? 'الإيصال' : 'Receipt'}
                    </Button>
                  ) : (
                    <span className="text-[11px] text-slate-400">{isAr ? 'لم يُرفع' : 'Pending'}</span>
                  )}
                  {r.status === 'proof_submitted' && (
                    <div className="flex gap-1.5">
                      <Button type="button" size="sm" onClick={() => openReview(r, 'approved')} className="h-7 px-2.5 text-[11px] bg-emerald-600 text-white gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        {isAr ? 'مطابق' : 'Verify'}
                      </Button>
                      <Button type="button" size="sm" onClick={() => openReview(r, 'flagged')} className="h-7 px-2.5 text-[11px] bg-rose-600 text-white gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {isAr ? 'إبلاغ' : 'Flag'}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="dark:border-slate-800">
                  <TableHead className="text-start">{isAr ? 'الطلب / وكيل الشحن' : 'Request / Agent'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'المستفيد' : 'Beneficiary'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'المبلغ المستحق' : 'Expected Payout'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'الإيصال' : 'Receipt'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'حالة المراجعة' : 'Review Status'}</TableHead>
                  <TableHead className="text-start">{isAr ? 'إجراء' : 'Action'}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.split_id} className="dark:border-slate-800">
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-2.5">
                        <Avatar className="w-8 h-8 border border-slate-200 dark:border-slate-700 shrink-0">
                          <AvatarImage src={r.agent_avatar_url || agentAvatarById[String(r.agent_id)] || ''} alt={r.agent_name || ''} />
                          <AvatarFallback className="text-[10px]">{(r.agent_name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 dark:text-slate-100" dir="ltr">Req #{r.request_id} / Split #{r.split_id}</div>
                          <div className="text-[11px] text-slate-500 truncate">{r.agent_name} (#{r.agent_profile_id})</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="flex items-center gap-2">
                        <Avatar className="w-7 h-7 border border-slate-200 dark:border-slate-700 shrink-0">
                          <AvatarImage src={r.beneficiary_avatar_url || ''} alt={r.beneficiary_name || ''} />
                          <AvatarFallback className="text-[10px]">{(r.beneficiary_name || 'U').slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{r.beneficiary_name || '—'}</div>
                          <div className="font-mono text-[11px] text-slate-400" dir="ltr">#{r.beneficiary_profile_id}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-xs" dir="ltr">
                      <div className="font-extrabold text-emerald-700 dark:text-emerald-300">${Number(r.expected_payout_usd || 0).toFixed(2)}</div>
                      <div className="text-[11px] text-slate-500">{Number(r.gems_amount || 0).toLocaleString('en-US')} Gems</div>
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.proof_url ? (
                        <Button type="button" size="sm" variant="outline" disabled={openingProofId === r.split_id} onClick={() => openProof(r)} className="h-7 px-2.5 text-[11px] gap-1">
                          <ExternalLink className="w-3 h-3" />
                          {isAr ? 'معاينة' : 'View'}
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{isAr ? 'لم يُرفع' : 'Pending'}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      <Badge variant="outline" className={`text-[11px] ${REVIEW_BADGE[r.regional_review_status] || REVIEW_BADGE.not_required}`}>
                        {reviewLabel(r.regional_review_status)}
                      </Badge>
                      {r.regional_review_note && (
                        <div className="text-[11px] text-slate-500 max-w-[160px] truncate">{r.regional_review_note}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.status === 'proof_submitted' ? (
                        <div className="flex flex-wrap gap-1">
                          <Button type="button" size="sm" onClick={() => openReview(r, 'approved')} className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            {isAr ? 'مطابق' : 'Verify'}
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => openReview(r, 'flagged')} className="h-7 px-2.5 text-[11px] border-rose-300 text-rose-700 gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {isAr ? 'إبلاغ' : 'Flag'}
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">{r.status === 'paid' ? (isAr ? 'مكتمل' : 'Finalized') : (isAr ? 'بانتظار الوكيل' : 'Awaiting')}</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <Dialog open={dialog.open} onOpenChange={(open) => !open && setDialog({ open: false, row: null, decision: 'approved' })}>
        <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto dark:bg-slate-900 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <FileCheck2 className={`w-5 h-5 ${dialog.decision === 'approved' ? 'text-emerald-600' : 'text-rose-600'}`} />
              {dialog.decision === 'approved'
                ? isAr ? 'تأكيد مطابقة الإيصال' : 'Confirm Receipt Match'
                : isAr ? 'إبلاغ عدم مطابقة' : 'Flag Receipt Mismatch'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {dialog.row && `Req #${dialog.row.request_id} • ${dialog.row.agent_name} • $${Number(dialog.row.expected_payout_usd || 0).toFixed(2)}`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitReview} className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{isAr ? 'المبلغ الفعلي في الإيصال ($ USD)' : 'Actual Amount ($ USD)'}</Label>
              <Input dir="ltr" type="number" step="0.01" value={verifiedAmount} onChange={(e) => setVerifiedAmount(e.target.value)} className="text-xs dark:bg-slate-950" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {dialog.decision === 'flagged' ? (isAr ? 'سبب عدم المطابقة (إلزامي)' : 'Mismatch Reason (Required)') : (isAr ? 'ملاحظة (اختياري)' : 'Note (Optional)')}
              </Label>
              <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} required={dialog.decision === 'flagged'} className="text-xs dark:bg-slate-950" />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setDialog({ open: false, row: null, decision: 'approved' })}>{isAr ? 'إلغاء' : 'Cancel'}</Button>
              <Button type="submit" disabled={submitting} className={dialog.decision === 'approved' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}>
                {submitting && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
                {dialog.decision === 'approved' ? (isAr ? 'اعتماد وإرسال' : 'Approve & Forward') : (isAr ? 'إرسال البلاغ' : 'Submit Flag')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
