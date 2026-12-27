import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, RefreshCw, Upload, Coins } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { getWithdrawalGroupItems } from '@/lib/phase6Service';
import {
  computeRechargeAgentWholesaleCompensation,
  DEFAULT_WHOLESALE_COINS_PER_USD,
  getWithdrawalStatusLabel,
} from '@/lib/rechargeAgentCompensation';

export default function AgentWithdrawals() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const { toast } = useToast();

  const [requests, setRequests] = useState([]);
  const [manifests, setManifests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [groupDialog, setGroupDialog] = useState({ open: false, requestId: null, items: [], loading: false });

  const [submitDialog, setSubmitDialog] = useState({ open: false, split: null });
  const [proofFile, setProofFile] = useState(null);
  const [proofNote, setProofNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchAssignedRequests = useCallback(async () => {
    try {
      const [splitsRes, manifestsRes] = await Promise.all([
        supabase.rpc('get_recharge_agent_assigned_splits'),
        supabase.rpc('get_my_recharge_agent_manifests'),
      ]);
      if (splitsRes.error) throw splitsRes.error;
      setRequests(splitsRes.data || []);
      if (!manifestsRes.error && Array.isArray(manifestsRes.data)) {
        setManifests(manifestsRes.data);
      }
    } catch (err) {
      console.error('Fetch error:', err);
      toast({
        title: t('s4.agency.agentWithdrawals.toasts.errorTitle'),
        description: t('s4.agency.agentWithdrawals.toasts.loadError'),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, [toast, t]);

  useEffect(() => {
    fetchAssignedRequests();
  }, [fetchAssignedRequests]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchAssignedRequests();
  };

  const openSubmitDialog = (split) => {
    setSubmitDialog({ open: true, split });
    setProofFile(null);
    setProofNote('');
  };

  const openGroupDialog = async (requestId) => {
    setGroupDialog({ open: true, requestId, items: [], loading: true });
    try {
      const items = await getWithdrawalGroupItems(requestId);
      setGroupDialog({ open: true, requestId, items: items || [], loading: false });
    } catch {
      setGroupDialog({ open: true, requestId, items: [], loading: false });
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setProofFile(e.target.files[0]);
    }
  };

  const handleSubmitProof = async () => {
    if (!proofFile || !submitDialog.split) {
      toast({
        title: t('s4.agency.agentWithdrawals.toasts.fileMissingTitle'),
        description: t('s4.agency.agentWithdrawals.toasts.fileMissingDesc'),
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const splitId = submitDialog.split.split_id;
      const fileExt = proofFile.name.split('.').pop();
      const fileName = `split_${splitId}_${Date.now()}.${fileExt}`;
      const filePath = `${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('withdrawal-proofs')
        .upload(filePath, proofFile);

      if (uploadError) throw uploadError;

      const { data: rpcData, error: rpcError } = await supabase.rpc('recharge_agent_submit_split_proof', {
        p_split_id: splitId,
        p_proof_url: filePath,
        p_note: proofNote,
      });

      if (rpcError) throw rpcError;
      if (rpcData && rpcData.success === false) throw new Error(rpcData.error);

      toast({
        title: t('s4.agency.agentWithdrawals.toasts.proofSubmittedTitle'),
        description: t('s4.agency.agentWithdrawals.toasts.proofSubmittedDesc'),
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      setSubmitDialog({ open: false, split: null });
      fetchAssignedRequests();
    } catch (err) {
      console.error('Submit error:', err);
      toast({
        title: t('s4.agency.agentWithdrawals.toasts.submissionFailedTitle'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const activeSummary = useMemo(() => {
    const active = requests.filter((r) => r.status === 'approved' || r.status === 'proof_submitted');
    const pendingPayCount = requests.filter((r) => r.status === 'approved').length;
    const totalUsd = active.reduce((sum, r) => sum + Number(r.payout_usd || 0), 0);
    const comp = computeRechargeAgentWholesaleCompensation(totalUsd);
    return { activeCount: active.length, pendingPayCount, totalUsd, comp };
  }, [requests]);

  return (
    <div dir={i18n.dir()} className="container max-w-6xl py-8 space-y-6 px-4 md:px-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900 flex items-center gap-2.5 flex-wrap">
            <span>{t('s4.agency.agentWithdrawals.title')}</span>
            {activeSummary.pendingPayCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-red-600 text-white text-xs font-extrabold animate-pulse">
                {activeSummary.pendingPayCount}
              </span>
            )}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t('s4.agency.agentWithdrawals.subtitle')}
          </p>
        </div>
        <Button variant="outline" onClick={handleRefresh} disabled={isRefreshing} className="gap-2">
          <RefreshCw className={cn('w-4 h-4', isRefreshing && 'animate-spin')} />
          {t('s4.agency.agentWithdrawals.refresh')}
        </Button>
      </div>

      {/* Active Wholesale Compensation Summary Banner */}
      {activeSummary.activeCount > 0 && (
        <Card className="border-amber-200 bg-gradient-to-br from-amber-50/80 via-white to-emerald-50/60 shadow-sm">
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Coins className="w-4 h-4 text-amber-600" />
                <span>
                  {isAr
                    ? `ملخص تعويضك بالعملات للطلبات النشطة (${activeSummary.activeCount})`
                    : `Your Active Wholesale Coin Compensation (${activeSummary.activeCount})`}
                </span>
              </div>
              <span className="rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[11px] font-bold text-amber-900" dir="ltr">
                {isAr
                  ? `سعر الجملة: ${DEFAULT_WHOLESALE_COINS_PER_USD.toLocaleString('en-US')} عملة = 1$`
                  : `Wholesale: ${DEFAULT_WHOLESALE_COINS_PER_USD.toLocaleString('en-US')} Coins = $1 USD`}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5">
                <div className="text-[11px] font-semibold text-slate-500">
                  {isAr ? 'إجمالي المطلوب دفعه' : 'Active Payout Total'}
                </div>
                <div className="text-lg font-black text-emerald-700" dir="ltr">
                  ${activeSummary.totalUsd.toFixed(2)} USD
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                <div className="text-[11px] font-semibold text-slate-500">
                  {isAr ? 'العملات الأساسية' : 'Base Wholesale Coins'}
                </div>
                <div className="text-lg font-black text-slate-900" dir="ltr">
                  {activeSummary.comp.baseCoins.toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5">
                <div className="text-[11px] font-semibold text-slate-500">
                  {isAr ? `بونص الوكيل (+${activeSummary.comp.bonusPct}%)` : `Agent Bonus (+${activeSummary.comp.bonusPct}%)`}
                </div>
                <div className="text-lg font-black text-indigo-700" dir="ltr">
                  +{activeSummary.comp.bonusCoins.toLocaleString('en-US')}
                </div>
              </div>
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5">
                <div className="text-[11px] font-bold text-amber-900">
                  {isAr ? 'إجمالي تعويضك بالعملات' : 'Total Coin Compensation'}
                </div>
                <div className="text-lg font-black text-amber-900" dir="ltr">
                  🪙 {activeSummary.comp.totalCoins.toLocaleString('en-US')}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Consolidated Manifests from Admin */}
      {manifests.length > 0 && (
        <div className="space-y-3">
          {manifests.slice(0, 5).map((mf) => {
            const items = Array.isArray(mf.items) ? mf.items : [];
            const mfComp = computeRechargeAgentWholesaleCompensation(mf.total_usd);
            return (
              <Card key={mf.id} className="border-red-200 bg-gradient-to-br from-rose-50/60 via-white to-amber-50/50 shadow-sm">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base font-extrabold text-slate-900">
                      {isAr ? `كشف صرف مجمّع من الإدارة #${mf.id}` : `Consolidated Payout Manifest #${mf.id}`}
                    </CardTitle>
                    <span className="text-xs text-slate-500" dir="ltr">
                      {mf.created_at ? new Date(mf.created_at).toLocaleString(locale) : ''}
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-amber-800">
                    {isAr
                      ? `سعر الجملة المعتمد: ${DEFAULT_WHOLESALE_COINS_PER_USD.toLocaleString('en-US')} عملة = 1 دولار أمريكي`
                      : `Agreed Wholesale Rate: ${DEFAULT_WHOLESALE_COINS_PER_USD.toLocaleString('en-US')} Coins = $1 USD`}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <div className="rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5">
                      <div className="text-[11px] font-semibold text-slate-500">
                        {isAr ? 'إجمالي المطلوب دفعه' : 'Total Payout Required'}
                      </div>
                      <div className="text-lg font-black text-emerald-700" dir="ltr">
                        ${mfComp.totalUsd.toFixed(2)} USD
                      </div>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-white px-3.5 py-2.5">
                      <div className="text-[11px] font-semibold text-slate-500">
                        {isAr ? 'بونص وكيل الشحن' : 'Agent Bonus'}
                      </div>
                      <div className="text-lg font-black text-indigo-700" dir="ltr">
                        +{mfComp.bonusPct}%
                      </div>
                      <div className="text-[10px] text-indigo-600" dir="ltr">
                        +{mfComp.bonusCoins.toLocaleString('en-US')} Coins
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-300 bg-white px-3.5 py-2.5">
                      <div className="text-[11px] font-semibold text-slate-500">
                        {isAr ? 'تعويضك بالعملات' : 'Your Coin Compensation'}
                      </div>
                      <div className="text-lg font-black text-amber-700" dir="ltr">
                        🪙 {mfComp.totalCoins.toLocaleString('en-US')} Coins
                      </div>
                      <div className="text-[10px] text-amber-700" dir="ltr">
                        {mfComp.baseCoins.toLocaleString('en-US')} + {mfComp.bonusCoins.toLocaleString('en-US')}
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 space-y-1.5">
                  {items.map((it) => {
                    const itComp = computeRechargeAgentWholesaleCompensation(it.payout_usd);
                    return (
                      <div
                        key={`${mf.id}-${it.split_id}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <span className="font-bold text-slate-900">
                          #{it.request_id} · {it.user_name || (isAr ? 'مستخدم' : 'User')} (#{it.user_profile_id || '—'})
                        </span>
                        <span className="font-extrabold text-emerald-700" dir="ltr">
                          💎 {Number(it.gems_amount || 0).toLocaleString('en-US')} · ${Number(it.payout_usd || 0).toFixed(2)}
                          <span className="ms-2 text-amber-700">
                            · 🪙 {itComp.totalCoins.toLocaleString('en-US')} (+{itComp.bonusPct}%)
                          </span>
                        </span>
                      </div>
                    );
                  })}
                  {mf.note && (
                    <p className="text-xs text-slate-600 pt-1">
                      <strong>{isAr ? 'ملاحظة الإدارة:' : 'Admin Note:'}</strong> {mf.note}
                    </p>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('s4.agency.agentWithdrawals.pendingPaymentsTitle')}</CardTitle>
          <CardDescription>
            {t('s4.agency.agentWithdrawals.pendingPaymentsDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{t('s4.agency.agentWithdrawals.table.split')}</TableHead>
                <TableHead className="text-start">{t('s4.agency.agentWithdrawals.table.familyAgent')}</TableHead>
                <TableHead className="text-start">{t('s4.agency.agentWithdrawals.table.amount')}</TableHead>
                <TableHead className="text-start">{t('s4.agency.agentWithdrawals.table.payout')}</TableHead>
                <TableHead className="text-start">
                  {isAr ? 'تعويض العملات' : 'Coin Compensation'}
                </TableHead>
                <TableHead className="text-start">{t('s4.agency.agentWithdrawals.table.status')}</TableHead>
                <TableHead className="text-end">{t('s4.agency.agentWithdrawals.table.action')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 text-center">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-gray-400" />
                  </TableCell>
                </TableRow>
              ) : requests.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                    {t('s4.agency.agentWithdrawals.noAssignedWithdrawals')}
                  </TableCell>
                </TableRow>
              ) : (
                requests.map((req) => {
                  const statusStyles = {
                    approved: 'bg-blue-50 text-blue-700 border-blue-200',
                    proof_submitted: 'bg-purple-50 text-purple-700 border-purple-200',
                    paid: 'bg-green-50 text-green-700 border-green-200',
                  };
                  const statusLabel = t(`s4.agency.agentWithdrawals.statuses.${req.status}`, {
                    defaultValue: getWithdrawalStatusLabel(req.status, isAr),
                  });
                  const rowComp = computeRechargeAgentWholesaleCompensation(req.payout_usd);

                  return (
                    <TableRow key={req.split_id}>
                      <TableCell className="font-mono text-xs text-muted-foreground" dir="ltr">
                        #{req.split_id}
                        <span className="block text-[10px] text-gray-400">
                          {t('s4.agency.agentWithdrawals.reqLabel', { id: req.request_id })}
                        </span>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="text-sm font-medium">{req.agency_name || '—'}</span>
                          <span className="text-xs text-muted-foreground">
                            {req.agent_name || '—'} • {t('s4.agency.agentWithdrawals.idLabel', { id: req.agent_profile_id || '—' })}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="font-medium" dir="ltr">
                        💎 {Number(req.gems_amount || 0).toLocaleString('en-US')}
                      </TableCell>
                      <TableCell dir="ltr">
                        <span className="font-bold text-green-700">
                          ${Number(req.payout_usd || 0).toFixed(2)}
                        </span>
                      </TableCell>
                      <TableCell dir="ltr">
                        <div className="flex flex-col">
                          <span className="font-bold text-amber-700 text-xs">
                            🪙 {rowComp.totalCoins.toLocaleString('en-US')} Coins
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {rowComp.baseCoins.toLocaleString('en-US')} + {rowComp.bonusCoins.toLocaleString('en-US')} (+{rowComp.bonusPct}%)
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn('w-fit', statusStyles[req.status] || '')}>
                          {statusLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-end">
                        <div className="inline-flex items-center justify-end gap-2 flex-wrap">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openGroupDialog(req.request_id)}
                          >
                            {t('phase6.withdrawals.view_family_breakdown', {
                              defaultValue: isAr ? 'تفاصيل العائلة' : 'Family Details',
                            })}
                          </Button>
                          {req.status === 'approved' ? (
                            <Button
                              size="sm"
                              className="bg-indigo-600 hover:bg-indigo-700"
                              onClick={() => openSubmitDialog(req)}
                            >
                              <Upload className="w-4 h-4 me-2" />
                              {t('s4.agency.agentWithdrawals.submitProof')}
                            </Button>
                          ) : req.status === 'proof_submitted' ? (
                            <Button size="sm" variant="secondary" disabled className="opacity-70">
                              {t('s4.agency.agentWithdrawals.underReview')}
                            </Button>
                          ) : (
                            <Button size="sm" variant="secondary" disabled className="opacity-70">
                              {t('s4.agency.agentWithdrawals.completed')}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={submitDialog.open} onOpenChange={(open) => !open && setSubmitDialog({ open: false, split: null })}>
        <DialogContent dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>{t('s4.agency.agentWithdrawals.dialog.title')}</DialogTitle>
            <DialogDescription>
              {t('s4.agency.agentWithdrawals.dialog.description')}
            </DialogDescription>
          </DialogHeader>

          {submitDialog.split &&
            (() => {
              const comp = computeRechargeAgentWholesaleCompensation(submitDialog.split.payout_usd);
              return (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-600">{isAr ? 'المبلغ المطلوب دفعه:' : 'Payout Amount:'}</span>
                    <span className="font-black text-emerald-700" dir="ltr">${comp.totalUsd.toFixed(2)} USD</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-amber-900 font-semibold">
                      {isAr ? `تعويضك المتوقع (+${comp.bonusPct}%):` : `Expected Compensation (+${comp.bonusPct}%):`}
                    </span>
                    <span className="font-black text-amber-900" dir="ltr">
                      🪙 {comp.totalCoins.toLocaleString('en-US')} Coins
                    </span>
                  </div>
                  <div className="text-[10px] text-amber-800" dir="ltr">
                    {comp.baseCoins.toLocaleString('en-US')} + {comp.bonusCoins.toLocaleString('en-US')} ({comp.coinsPerUsd.toLocaleString('en-US')} Coins = $1 USD)
                  </div>
                </div>
              );
            })()}

          <div className="space-y-4 py-2">
            <div className="grid w-full max-w-sm items-center gap-1.5">
              <Label htmlFor="proof">{t('s4.agency.agentWithdrawals.dialog.proofImageLabel')}</Label>
              <Input id="proof" type="file" accept="image/*" onChange={handleFileChange} />
            </div>

            <div className="grid w-full gap-1.5">
              <Label htmlFor="note">{t('s4.agency.agentWithdrawals.dialog.noteLabel')}</Label>
              <Textarea
                id="note"
                placeholder={t('s4.agency.agentWithdrawals.dialog.notePlaceholder')}
                value={proofNote}
                onChange={(e) => setProofNote(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSubmitDialog({ open: false, split: null })}>
              {t('s4.agency.agentWithdrawals.dialog.cancel')}
            </Button>
            <Button onClick={handleSubmitProof} disabled={isSubmitting || !proofFile}>
              {isSubmitting && <Loader2 className="w-4 h-4 me-2 animate-spin" />}
              {t('s4.agency.agentWithdrawals.submitProof')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={groupDialog.open} onOpenChange={(open) => !open && setGroupDialog({ open: false, requestId: null, items: [], loading: false })}>
        <DialogContent dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>
              {t('phase6.withdrawals.family_breakdown_modal_title', {
                defaultValue: isAr
                  ? `تفاصيل العائلة — طلب #${groupDialog.requestId || ''}`
                  : `Pooled Family Breakdown — Request #${groupDialog.requestId || ''}`,
                id: groupDialog.requestId || '',
              })}
            </DialogTitle>
            <DialogDescription>
              {t('phase6.withdrawals.family_breakdown_modal_desc', {
                defaultValue: isAr
                  ? 'الأعضاء المفوّضون المشمولون في طلب السحب هذا.'
                  : 'Delegated members included in this pooled withdrawal.',
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-72 overflow-y-auto py-2">
            {groupDialog.loading ? (
              <div className="py-8 text-center">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-600" />
              </div>
            ) : groupDialog.items.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-6">
                {t('phase6.withdrawals.no_delegated_members_in_request', {
                  defaultValue: isAr
                    ? 'لا يوجد أعضاء مفوّضون إضافيون في هذا الطلب (سحب فردي أو عمولة قائد فقط).'
                    : 'No additional delegated members in this request (individual or leader commission payout only).',
                })}
              </p>
            ) : (
              groupDialog.items.map((it) => (
                <div key={it.id || it.member_user_id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {it.member_name || '—'} <span className="text-slate-400" dir="ltr">#{it.member_profile_id || '—'}</span>
                    </div>
                    <div className="text-slate-500">{it.state}</div>
                  </div>
                  <div className="text-end font-semibold" dir="ltr">
                    <div>💎 {Number(it.withdrawable_gems || 0).toLocaleString('en-US')}</div>
                    <div className="text-emerald-700">${Number(it.payout_usd || 0).toFixed(2)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setGroupDialog({ open: false, requestId: null, items: [], loading: false })}>
              {t('s4.agency.agentWithdrawals.dialog.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
