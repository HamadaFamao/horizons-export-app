import React, { useState, useEffect, useCallback } from 'react';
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
import { Loader2, RefreshCw, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { getWithdrawalGroupItems } from '@/lib/phase6Service';

export default function AgentWithdrawals() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { toast } = useToast();

  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [groupDialog, setGroupDialog] = useState({ open: false, requestId: null, items: [], loading: false });

  const [submitDialog, setSubmitDialog] = useState({ open: false, splitId: null });
  const [proofFile, setProofFile] = useState(null);
  const [proofNote, setProofNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchAssignedRequests = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('get_recharge_agent_assigned_splits');
      if (error) throw error;
      setRequests(data || []);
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
    setSubmitDialog({ open: true, splitId: split.split_id });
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
    if (!proofFile) {
      toast({
        title: t('s4.agency.agentWithdrawals.toasts.fileMissingTitle'),
        description: t('s4.agency.agentWithdrawals.toasts.fileMissingDesc'),
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const fileExt = proofFile.name.split('.').pop();
      const fileName = `split_${submitDialog.splitId}_${Date.now()}.${fileExt}`;
      const filePath = `${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('withdrawal-proofs')
        .upload(filePath, proofFile);

      if (uploadError) throw uploadError;

      const { data: rpcData, error: rpcError } = await supabase.rpc('recharge_agent_submit_split_proof', {
        p_split_id: submitDialog.splitId,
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

      setSubmitDialog({ open: false, splitId: null });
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

  return (
    <div dir={i18n.dir()} className="container max-w-6xl py-8 space-y-6 px-4 md:px-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">
            {t('s4.agency.agentWithdrawals.title')}
          </h1>
          <p className="text-muted-foreground mt-1">
            {t('s4.agency.agentWithdrawals.subtitle')}
          </p>
        </div>
        <Button variant="outline" onClick={handleRefresh} disabled={isRefreshing} className="gap-2">
          <RefreshCw className={cn("w-4 h-4", isRefreshing && "animate-spin")} />
          {t('s4.agency.agentWithdrawals.refresh')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('s4.agency.agentWithdrawals.pendingPaymentsTitle')}</CardTitle>
          <CardDescription>
            {t('s4.agency.agentWithdrawals.pendingPaymentsDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('s4.agency.agentWithdrawals.table.split')}</TableHead>
                <TableHead>{t('s4.agency.agentWithdrawals.table.familyAgent')}</TableHead>
                <TableHead>{t('s4.agency.agentWithdrawals.table.amount')}</TableHead>
                <TableHead>{t('s4.agency.agentWithdrawals.table.payout')}</TableHead>
                <TableHead>{t('s4.agency.agentWithdrawals.table.status')}</TableHead>
                <TableHead className="text-end">{t('s4.agency.agentWithdrawals.table.action')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center">
                    <Loader2 className="w-6 h-6 animate-spin mx-auto text-gray-400" />
                  </TableCell>
                </TableRow>
              ) : requests.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-32 text-center text-muted-foreground">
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
                    defaultValue: req.status,
                  });
                  return (
                    <TableRow key={req.split_id}>
                      <TableCell className="font-mono text-xs text-muted-foreground">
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
                      <TableCell className="font-medium">
                        💎 {req.gems_amount?.toLocaleString(locale)}
                      </TableCell>
                      <TableCell>
                        <span className="font-bold text-green-700">
                          ${Number(req.payout_usd || 0).toFixed(2)}
                        </span>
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
                            {t('phase6.withdrawals.view_family_breakdown', { defaultValue: 'Family Details' })}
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

      <Dialog open={submitDialog.open} onOpenChange={(open) => !open && setSubmitDialog({ open: false, splitId: null })}>
        <DialogContent dir={i18n.dir()}>
          <DialogHeader>
            <DialogTitle>{t('s4.agency.agentWithdrawals.dialog.title')}</DialogTitle>
            <DialogDescription>
              {t('s4.agency.agentWithdrawals.dialog.description')}
            </DialogDescription>
          </DialogHeader>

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
            <Button variant="outline" onClick={() => setSubmitDialog({ open: false, splitId: null })}>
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
                defaultValue: `Pooled Family Breakdown — Request #${groupDialog.requestId || ''}`,
                id: groupDialog.requestId || '',
              })}
            </DialogTitle>
            <DialogDescription>
              {t('phase6.withdrawals.family_breakdown_modal_desc', {
                defaultValue: 'Delegated members included in this pooled withdrawal ($100.00 unified minimum).',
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
                  defaultValue: 'No additional delegated members in this request (individual or leader commission payout only).',
                })}
              </p>
            ) : (
              groupDialog.items.map((it) => (
                <div key={it.id || it.member_user_id} className="flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">
                      {it.member_name || '—'} <span className="text-slate-400">#{it.member_profile_id || '—'}</span>
                    </div>
                    <div className="text-slate-500">{it.state}</div>
                  </div>
                  <div className="text-end font-semibold">
                    <div>💎 {Number(it.withdrawable_gems || 0).toLocaleString(locale)}</div>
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
