import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useToast } from '@/components/ui/use-toast';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Loader2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  FileText,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  DollarSign,
  RotateCcw,
  CalendarClock,
  Coins,
  Copy,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import OpenWithdrawalCycleModal from '@/components/admin/OpenWithdrawalCycleModal';
import PayoutMethodsAdminPanel from '@/components/admin/PayoutMethodsAdminPanel';
import { useWithdrawalCycleStatus } from '@/hooks/useWithdrawalCycleStatus';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import { getWithdrawalGroupItems } from '@/lib/phase6Service';
import { adminGetRequestSplitsDetails, triggerDirectPayPalPayout } from '@/lib/payoutMethodsService';

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Pending', value: 'pending' },
  { label: 'Approved', value: 'approved' },
  { label: 'Rejected', value: 'rejected' },
  { label: 'Paid', value: 'paid' },
];

const ESCROW_FILTERS = [
  { label: 'All Orders', value: 'all' },
  { label: 'Disputed', value: 'disputed' },
  { label: 'Payment Submitted', value: 'payment_submitted' },
  { label: 'Held', value: 'held' },
  { label: 'Released', value: 'released' },
  { label: 'Expired', value: 'expired' },
];

const ESCROW_STATUS_STYLES = {
  disputed:
    'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  payment_submitted:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  held:
    'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300',
  released:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  resolved_buyer:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  resolved_agent:
    'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
  expired:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  cancelled:
    'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

function RequestPayoutDetailsBreakdown({ requestId, toast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sendingPayPal, setSendingPayPal] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    adminGetRequestSplitsDetails(requestId)
      .then((res) => setData(res || null))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [requestId]);

  useEffect(() => {
    load();
  }, [load]);

  const copyText = (val) => {
    if (!val) return;
    navigator.clipboard?.writeText(String(val));
    toast({ title: 'Copied', description: String(val) });
  };

  const handlePayPalDirectPayout = async () => {
    if (!window.confirm(`Send live PayPal Payout for Request #${requestId}?`)) return;
    setSendingPayPal(true);
    try {
      const res = await triggerDirectPayPalPayout(requestId);
      if (res?.ok) {
        toast({
          title: 'PayPal Direct Payout Sent',
          description: `Batch ID: ${res.batch_id} (${res.payout_status})`,
          className: 'bg-green-50 border-green-200 text-green-800',
        });
        load();
      } else {
        toast({
          title: res?.code === 'paypal_payouts_not_enabled' ? 'PayPal Payouts Not Enabled' : 'PayPal Payout Failed',
          description: res?.error || 'Could not process PayPal payout.',
          variant: 'destructive',
        });
      }
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setSendingPayPal(false);
    }
  };

  if (loading) {
    return (
      <div className="md:col-span-3 pt-2 text-xs text-slate-400 flex items-center gap-1.5">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading payout split details...
      </div>
    );
  }
  const splits = Array.isArray(data?.splits) ? data.splits : [];
  if (!splits.length) return null;

  const hasApprovedPayPal =
    data?.status === 'approved' &&
    !data?.direct_payout_batch_id &&
    splits.some((s) => s.payout_method === 'paypal' && s.status === 'approved' && s.payout_details?.paypal_email);

  return (
    <div className="mt-3 pt-3 border-t border-slate-200 md:col-span-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-700 uppercase">Payout Split Destinations ({splits.length})</p>
        <div className="flex flex-wrap items-center gap-2">
          {data?.direct_payout_batch_id && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="w-3 h-3" /> PayPal Batch: {data.direct_payout_batch_id} ({data.direct_payout_status})
            </span>
          )}
          {hasApprovedPayPal && (
            <Button
              type="button"
              size="sm"
              disabled={sendingPayPal}
              onClick={handlePayPalDirectPayout}
              className="h-7 bg-sky-600 hover:bg-sky-700 text-white text-xs gap-1"
            >
              {sendingPayPal ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              صرف مباشر عبر PayPal
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {splits.map((sp) => {
          const d = sp.payout_details || {};
          const entries = Object.entries(d).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '');
          return (
            <div key={sp.split_id} className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold capitalize text-slate-900">
                  {String(sp.payout_method || '').replace(/_/g, ' ')} · 💎 {Number(sp.gems_amount || 0).toLocaleString()} (${Number(sp.payout_usd || 0).toFixed(2)})
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">{sp.status}</span>
              </div>
              {entries.map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-2 text-slate-600">
                  <span className="truncate">
                    <strong className="text-slate-700">{k}:</strong> <span className="font-mono">{String(v)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText(v)}
                    className="text-slate-400 hover:text-slate-800 shrink-0"
                    title="Copy"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WithdrawalGroupBreakdown({ requestId }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getWithdrawalGroupItems(requestId)
      .then((rows) => {
        if (active) setItems(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (active) setItems([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [requestId]);

  if (loading) {
    return (
      <div className="text-xs text-slate-400 flex items-center gap-1.5 pt-2">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading delegated family allocations...
      </div>
    );
  }
  if (!items.length) return null;

  return (
    <div className="mt-3 pt-3 border-t border-slate-200 md:col-span-3">
      <p className="text-xs font-semibold text-purple-700 uppercase mb-2">
        Pooled Delegated Family Members ({items.length})
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {items.map((it) => (
          <div
            key={it.id || it.member_user_id}
            className="rounded-lg border border-purple-100 bg-white px-3 py-2 text-xs flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <div className="font-semibold text-slate-900 truncate">
                {it.member_name || '—'}{' '}
                <span className="text-slate-400">#{it.member_profile_id || '—'}</span>
              </div>
              <div className="text-[11px] text-slate-500">State: {it.state}</div>
            </div>
            <div className="text-end shrink-0">
              <div className="font-bold text-slate-900">
                💎 {Number(it.withdrawable_gems || 0).toLocaleString()}
              </div>
              <div className="font-semibold text-emerald-700">
                ${Number(it.payout_usd || 0).toFixed(2)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminWithdrawals() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const { toast } = useToast();
  const { isAdmin, staffRole, loading: permLoading } = useAdminPermissions();
  const canView = isAdmin || staffRole === 'manager' || staffRole === 'moderator';

  // Data State
  const [requests, setRequests] = useState([]);

  // Loading States
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isFetching, setIsFetching] = useState(false);
  const [processingIds, setProcessingIds] = useState(new Set());

  // UI State
  const [statusFilter, setStatusFilter] = useState('pending');
  const [expandedRows, setExpandedRows] = useState(new Set());

  // Action Dialog State
  const [actionDialog, setActionDialog] = useState({ open: false, type: null, request: null }); // type: 'approve' | 'reject' | 'confirm_payment' | 'reset'
  const [adminNote, setAdminNote] = useState('');

  // Proof Modal State
  const [proofDialog, setProofDialog] = useState({ open: false, requestId: null });
  const [proofDetails, setProofDetails] = useState(null);
  const [isLoadingProof, setIsLoadingProof] = useState(false);

  // Cycle Modal State
  const [isCycleModalOpen, setIsCycleModalOpen] = useState(false);
  const { cycleStatus: globalCycle, refresh: refreshGlobalCycle } = useWithdrawalCycleStatus();
  const [togglingGlobalCycle, setTogglingGlobalCycle] = useState(false);

  const handleToggleGlobalCycle = async () => {
    const nextOpen = !globalCycle?.global_is_open;
    const msg = nextOpen
      ? 'Open the monthly withdrawal cycle for all users (days 1–7)?'
      : 'Close the monthly withdrawal cycle for all users?';
    if (!window.confirm(msg)) return;
    setTogglingGlobalCycle(true);
    try {
      const { data, error } = await supabase.rpc('admin_toggle_global_withdrawal_cycle', {
        p_is_open: nextOpen,
        p_note: null,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error || 'Failed to update cycle');
      toast({
        title: nextOpen ? 'Withdrawal Cycle OPENED' : 'Withdrawal Cycle CLOSED',
        description: nextOpen
          ? 'Users can now submit 1 withdrawal request for this cycle.'
          : 'User withdrawal buttons are now locked until the next cycle.',
      });
      await refreshGlobalCycle();
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
    } finally {
      setTogglingGlobalCycle(false);
    }
  };
  // Tabs + Batch state
  const [searchParams] = useSearchParams();
  const initialAdminTab = ['requests', 'batches', 'direct', 'escrow_disputes', 'payout_methods'].includes(
    searchParams.get('tab')
  )
    ? searchParams.get('tab')
    : 'requests';
  const [activeTab, setActiveTab] = useState(initialAdminTab);
  const [pendingSplits, setPendingSplits] = useState([]);
  const [loadingSplits, setLoadingSplits] = useState(false);
  const [selectedSplitIds, setSelectedSplitIds] = useState(new Set());
  const [selectedPendingReqIds, setSelectedPendingReqIds] = useState(new Set());
  const [manifestDialog, setManifestDialog] = useState({
    open: false,
    agentId: null,
    agentName: '',
    requests: [],
    note: '',
    submitting: false,
  });
  const [finalizingAgent, setFinalizingAgent] = useState(null);
  const [directSplits, setDirectSplits] = useState([]);
  const [loadingDirect, setLoadingDirect] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(null);

  // Tab 4: Recharge Escrow Disputes
  const [escrowOrders, setEscrowOrders] = useState([]);
  const [loadingEscrow, setLoadingEscrow] = useState(false);
  const [escrowFilter, setEscrowFilter] = useState('all');
  const [escrowDialog, setEscrowDialog] = useState({ open: false, order: null, resolution: null });
  const [escrowAdminNote, setEscrowAdminNote] = useState('');
  const [resolvingEscrowId, setResolvingEscrowId] = useState(null);

  const abortControllerRef = useRef(null);

  const fetchRequests = useCallback(async (isBackground = false) => {
    if (permLoading || !canView) {
      setIsInitialLoading(false);
      setIsFetching(false);
      return;
    }

    if (abortControllerRef.current) abortControllerRef.current.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (!isBackground) setIsFetching(true);

    try {
      const { data, error } = await supabase.rpc('admin_list_gem_withdrawal_requests', {
        p_status: statusFilter === 'all' ? null : statusFilter,
        p_limit: 100,
        p_offset: 0
      });

      if (controller.signal.aborted) return;
      if (error) throw error;

      setRequests(data || []);
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('[AdminWithdrawals] Error:', err);
        let errorMsg = 'Failed to load withdrawal requests.';
        if (err.message?.includes('not_admin')) {
          errorMsg = 'No permission. You must be an admin to view this.';
        }
        toast({
          title: 'Error',
          description: errorMsg,
          variant: 'destructive',
        });
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsFetching(false);
        setIsInitialLoading(false);
      }
    }
  }, [statusFilter, toast, canView, permLoading]);

  const fetchPendingSplits = useCallback(async () => {
    setLoadingSplits(true);
    try {
      const { data, error } = await supabase.rpc('admin_list_pending_agent_splits');
      if (error) throw error;
      setPendingSplits(data || []);
    } catch (err) {
      console.error('[fetchPendingSplits]', err);
      toast({ title: 'Error', description: 'Failed to load agent splits.', variant: 'destructive' });
    } finally {
      setLoadingSplits(false);
    }
  }, [toast]);

  const toggleSplit = (splitId) => {
    setSelectedSplitIds((prev) => {
      const next = new Set(prev);
      if (next.has(splitId)) next.delete(splitId);
      else next.add(splitId);
      return next;
    });
  };

  const handleFinalizeBatch = async (agentId, agentSplitIds) => {
    // ناخد بس الـ splits المختارة لهذا الوكيل
    const idsToFinalize = agentSplitIds.filter((id) => selectedSplitIds.has(id));
    if (idsToFinalize.length === 0) {
      toast({ title: 'No splits selected', description: 'Select at least one paid split.', variant: 'destructive' });
      return;
    }

    if (!window.confirm(`Finalize ${idsToFinalize.length} split(s) for this agent? This will deduct gems and compensate the agent in coins.`)) return;

    setFinalizingAgent(agentId);
    try {
      const { data, error } = await supabase.rpc('admin_finalize_recharge_agent_batch', {
        p_recharge_agent_id: agentId,
        p_split_ids: idsToFinalize,
        p_note: null,
      });

      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error);

      toast({
        title: '✅ Batch finalized',
        description: `Paid ${data.splits_paid} split(s) • ${Number(data.total_gems).toLocaleString()} gems • $${Number(data.total_usd).toFixed(2)} • Bonus ${data.bonus_pct}% • ${Number(data.payout_coins).toLocaleString()} coins`,
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      setSelectedSplitIds(new Set());
      await fetchPendingSplits();
      await fetchRequests(true);
    } catch (err) {
      console.error('[handleFinalizeBatch]', err);
      toast({ title: 'Finalize failed', description: err.message, variant: 'destructive' });
    } finally {
      setFinalizingAgent(null);
    }
  };

  const fetchDirectSplits = useCallback(async () => {
    setLoadingDirect(true);
    try {
      const { data, error } = await supabase.rpc('admin_list_direct_payment_splits');
      if (error) throw error;
      setDirectSplits(data || []);
    } catch (err) {
      toast({ title: 'Error', description: 'Failed to load direct splits.', variant: 'destructive' });
    } finally {
      setLoadingDirect(false);
    }
  }, [toast]);

  const handleMarkDirectPaid = async (splitId) => {
    if (!window.confirm('Mark this split as paid?')) return;
    setMarkingPaid(splitId);
    try {
      const { data, error } = await supabase.rpc('admin_mark_direct_split_paid', {
        p_split_id: splitId,
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      toast({ title: '✅ Marked as paid', className: 'bg-green-50 border-green-200 text-green-800' });
      await fetchDirectSplits();
      await fetchRequests(true);
    } catch (err) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setMarkingPaid(null);
    }
  };

  const fetchEscrowOrders = useCallback(async () => {
    if (permLoading || !canView) return;
    setLoadingEscrow(true);
    try {
      const { data, error } = await supabase.rpc('admin_list_recharge_escrow_orders', {
        p_status: escrowFilter,
      });
      if (error) throw error;
      setEscrowOrders(Array.isArray(data) ? data : []);
    } catch (err) {
      toast({
        title: t('phase21.escrowAdmin.loadFailed', {
          defaultValue: 'Failed to load recharge escrow orders',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setLoadingEscrow(false);
    }
  }, [escrowFilter, toast, canView, permLoading, t]);

  const handleResolveEscrowConfirm = async (e) => {
    e.preventDefault();
    const { order, resolution } = escrowDialog;
    if (!order || !resolution || resolvingEscrowId) return;

    setResolvingEscrowId(order.id);
    try {
      const { data, error } = await supabase.rpc('admin_resolve_recharge_escrow_dispute', {
        p_order_id: order.id,
        p_resolution: resolution,
        p_admin_note: escrowAdminNote.trim() || null,
      });
      if (error) throw error;
      if (data && data.success === false) {
        throw new Error(data.error || 'Failed to resolve escrow dispute');
      }

      toast({
        title:
          resolution === 'release_to_buyer'
            ? t('phase21.escrowAdmin.resolvedBuyerToast', {
                defaultValue: 'Escrow Coins released to buyer (#{{code}})',
                code: order.order_code,
              })
            : t('phase21.escrowAdmin.resolvedAgentToast', {
                defaultValue: 'Escrow hold returned to recharge agent (#{{code}})',
                code: order.order_code,
              }),
      });
      setEscrowDialog({ open: false, order: null, resolution: null });
      setEscrowAdminNote('');
      await fetchEscrowOrders();
    } catch (err) {
      toast({
        title: t('phase21.escrowAdmin.resolveFailed', {
          defaultValue: 'Failed to resolve escrow dispute',
        }),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setResolvingEscrowId(null);
    }
  };

  useEffect(() => {
    if (permLoading) return;
    fetchRequests();
    return () => abortControllerRef.current?.abort();
  }, [fetchRequests, permLoading]);

  useEffect(() => {
    if (permLoading || !canView) return;
    if (activeTab === 'batches') fetchPendingSplits();
    if (activeTab === 'direct') fetchDirectSplits();
    if (activeTab === 'escrow_disputes') fetchEscrowOrders();
  }, [activeTab, permLoading, canView, fetchPendingSplits, fetchDirectSplits, fetchEscrowOrders]);

  useEffect(() => {
    if (permLoading || !canView) return;
    fetchEscrowOrders();
    fetchPendingSplits();
    fetchDirectSplits();
  }, [permLoading, canView, fetchEscrowOrders, fetchPendingSplits, fetchDirectSplits]);

  useEffect(() => {
    const tParam = searchParams.get('tab');
    if (tParam && ['requests', 'batches', 'direct', 'escrow_disputes', 'payout_methods'].includes(tParam)) {
      setActiveTab(tParam);
    }
  }, [searchParams]);

  const togglePendingReq = (req, e) => {
    e?.stopPropagation?.();
    setSelectedPendingReqIds((prev) => {
      const next = new Set(prev);
      if (next.has(req.id)) next.delete(req.id);
      else next.add(req.id);
      return next;
    });
  };

  const openConsolidatedManifest = (agentId = null) => {
    const picked = requests.filter(
      (r) =>
        selectedPendingReqIds.has(r.id) &&
        r.status === 'pending' &&
        r.payout_method === 'recharge_agent' &&
        (!agentId || Number(r.recharge_agent_id) === Number(agentId))
    );
    if (!picked.length) return;
    const distinctAgents = [...new Set(picked.map((r) => Number(r.recharge_agent_id)).filter(Boolean))];
    if (distinctAgents.length !== 1) {
      const isArAdmin = locale.toLowerCase().startsWith('ar');
      toast({
        title: isArAdmin ? 'اختر طلبات لنفس وكيل الشحن' : 'Select requests for the same agent',
        description: isArAdmin
          ? 'النموذج المجمّع يُرسل لوكيل شحن واحد في كل مرة. اختر الطلبات التابعة لنفس الوكيل.'
          : 'A consolidated manifest targets one Recharge Agent at a time.',
        variant: 'destructive',
      });
      return;
    }
    const targetAgentId = distinctAgents[0];
    setManifestDialog({
      open: true,
      agentId: targetAgentId,
      agentName: picked[0]?.recharge_agent_name || `Agent #${targetAgentId}`,
      requests: picked,
      note: '',
      submitting: false,
    });
  };

  const handleDispatchManifest = async () => {
    if (!manifestDialog.agentId || !manifestDialog.requests.length || manifestDialog.submitting) return;
    setManifestDialog((prev) => ({ ...prev, submitting: true }));
    try {
      const { data, error } = await supabase.rpc('admin_dispatch_agent_withdrawal_manifest', {
        p_recharge_agent_id: Number(manifestDialog.agentId),
        p_request_ids: manifestDialog.requests.map((r) => Number(r.id)),
        p_note: manifestDialog.note.trim() || null,
      });
      if (error) throw error;
      if (data && data.success === false) throw new Error(data.error || 'Dispatch failed');
      const isArAdmin = locale.toLowerCase().startsWith('ar');
      toast({
        title: isArAdmin
          ? `تم إرسال الكشف المجمّع #${data.manifest_id} لوكيل الشحن`
          : `Consolidated Manifest #${data.manifest_id} Sent`,
        description: isArAdmin
          ? `${data.requests_count} طلب · $${Number(data.total_usd || 0).toFixed(2)} · تعويض الوكيل: ${Number(data.total_compensation_coins || 0).toLocaleString('en-US')} عملة`
          : `${data.requests_count} request(s) · $${Number(data.total_usd || 0).toFixed(2)} · Agent compensation: ${Number(data.total_compensation_coins || 0).toLocaleString('en-US')} Coins`,
        className: 'bg-green-50 border-green-200 text-green-800',
      });
      setManifestDialog({ open: false, agentId: null, agentName: '', requests: [], note: '', submitting: false });
      setSelectedPendingReqIds(new Set());
      await Promise.all([fetchRequests(true), fetchPendingSplits(), fetchDirectSplits()]);
    } catch (err) {
      toast({ title: 'Error', description: err?.message, variant: 'destructive' });
      setManifestDialog((prev) => ({ ...prev, submitting: false }));
    }
  };

  const toggleRow = (id) => {
    const newSet = new Set(expandedRows);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setExpandedRows(newSet);
  };

  const openActionDialog = (type, request, e) => {
    e.stopPropagation();
    setActionDialog({ open: true, type, request });
    setAdminNote('');
  };

  const closeActionDialog = () => {
    setActionDialog({ open: false, type: null, request: null });
    setAdminNote('');
  };

  const openProofDialog = async (requestId, e) => {
    e.stopPropagation();
    setProofDialog({ open: true, requestId });
    setProofDetails(null);
    setIsLoadingProof(true);

    try {
      const { data: details, error: detailsError } = await supabase.rpc('admin_get_withdrawal_request_details', {
        p_request_id: requestId
      });
      if (detailsError) throw detailsError;

      const { data: urlData, error: urlError } = await supabase.rpc('admin_get_withdrawal_proof_signed_url', {
        p_request_id: requestId
      });
      if (urlError) throw urlError;

      let finalUrl = null;
      if (urlData?.success && urlData?.path) {
        const { data: signedData } = await supabase.storage
          .from('withdrawal-proofs')
          .createSignedUrl(urlData.path, 3600);
        finalUrl = signedData?.signedUrl;
      }

      if (!finalUrl) {
        const { data: splitRow } = await supabase
          .from('gem_withdrawal_splits')
          .select('proof_url, proof_note, proof_submitted_at')
          .eq('request_id', requestId)
          .not('proof_url', 'is', null)
          .order('proof_submitted_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (splitRow?.proof_url) {
          const { data: signedSplit } = await supabase.storage
            .from('withdrawal-proofs')
            .createSignedUrl(splitRow.proof_url, 3600);
          finalUrl = signedSplit?.signedUrl || null;
          setProofDetails({
            ...details,
            paid_proof_note: details?.paid_proof_note || splitRow.proof_note || '',
            paid_marked_at: details?.paid_marked_at || splitRow.proof_submitted_at,
            signedUrl: finalUrl,
          });
          return;
        }
      }

      setProofDetails({
        ...details,
        signedUrl: finalUrl
      });

    } catch (err) {
      console.error("Error fetching proof:", err);
      toast({
        title: "Error",
        description: "Failed to load proof details.",
        variant: "destructive"
      });
      setProofDialog({ open: false, requestId: null });
    } finally {
      setIsLoadingProof(false);
    }
  };

  const handleActionConfirm = async () => {
    const { type, request } = actionDialog;
    if (!request) return;

    if (type === 'reject' && !adminNote.trim()) {
      toast({
        title: "Validation Error",
        description: "Rejection reason is required.",
        variant: "destructive"
      });
      return;
    }

    closeActionDialog();
    setProcessingIds(prev => new Set(prev).add(request.id));

    try {
      if (type === 'reset') {
        const { data, error } = await supabase.rpc('admin_reset_gem_withdrawal_request', {
          p_request_id: request.id,
          p_note: adminNote.trim() || null
        });

        if (error) throw error;
        if (data && data.success === false) throw new Error(data.error || "Reset failed");

        toast({
          title: "Request Reset",
          description: `Request #${request.id} has been reset/rejected and gems refunded to user.`,
          className: "bg-blue-50 border-blue-200 text-blue-800"
        });

      } else if (type === 'confirm_payment') {
        /**
         * ✅ FIX: بدل RPC اللي كانت بتوقعنا في CHECK CONSTRAINT (status_check)
         * نخلي الـ status يتحدث لقيمة مسموحة: "paid"
         * + نسجل payout values لو موجودة
         */
        const payoutUsd = request.payout_usd ?? null;
        const payoutCoins = request.payout_coins ?? null;

        const { data, error } = await supabase.rpc('admin_update_gem_withdrawal_status', {
          p_request_id: request.id,
          p_new_status: 'paid',
          p_admin_note: adminNote.trim() || null,
          p_payout_usd: payoutUsd,
          p_payout_coins: payoutCoins
        });

        if (error) throw error;

        toast({
          title: "Payment Confirmed",
          description: `Request #${request.id} marked as Paid.`,
          className: "bg-green-50 border-green-200 text-green-800"
        });

        /**
         * ملاحظة: لو تعويض الـ Recharge Agent (Coins) لازم يحصل هنا،
         * هنعمله في خطوة تانية بعد ما نعرف اسم الـ RPC عندك أو المنطق اللي محتاجه.
         */

      } else if (type === 'approve') {
        const isAgentReq = request.payout_method === 'recharge_agent' && Boolean(request.recharge_agent_id);
        const { data, error } = isAgentReq
          ? await supabase.rpc('admin_dispatch_agent_withdrawal_manifest', {
              p_recharge_agent_id: Number(request.recharge_agent_id),
              p_request_ids: [Number(request.id)],
              p_note: adminNote.trim() || null,
            })
          : await supabase.rpc('admin_approve_cycle_withdrawal', {
              p_request_id: request.id,
            });

        if (error) throw error;
        if (data && data.success === false) throw new Error(data.error);

        const isArAdmin = locale.toLowerCase().startsWith('ar');
        toast({
          title: isAgentReq
            ? isArAdmin
              ? 'تم الاعتماد وإرسال نموذج الصرف لوكيل الشحن'
              : 'Approved & Manifest Sent to Recharge Agent'
            : isArAdmin
              ? 'تم اعتماد الطلب'
              : 'Approved',
          description: isAgentReq
            ? isArAdmin
              ? `تم اعتماد الطلب #${request.id} وإرسال رسالة نظام + إشعار إلى وكيل الشحن مع تفاصيل التعويض بالعملات.`
              : `Request #${request.id} approved and delivered to the Recharge Agent as a System Message + Notification.`
            : `Request #${request.id} has been approved.`,
          className: 'bg-green-50 border-green-200 text-green-800',
        });

        void fetchPendingSplits();
        void fetchDirectSplits();

      } else {
        // Reject (نسيب القديم)
        const { error } = await supabase.rpc('admin_update_gem_withdrawal_status', {
          p_request_id: request.id,
          p_new_status: 'rejected',
          p_admin_note: adminNote.trim() || null,
          p_payout_usd: null,
          p_payout_coins: null
        });

        if (error) throw error;

        toast({
          title: type === 'approve' ? "Approved" : "Rejected",
          description: `Request #${request.id} has been ${type === 'approve' ? 'approved' : 'rejected'}.`,
          className: type === 'approve'
            ? "bg-green-50 border-green-200 text-green-800"
            : "bg-red-50 border-red-200 text-red-800"
        });
      }

      await fetchRequests(true);

    } catch (err) {
      console.error('Action error:', err);
      let errorMsg = err.message || "An unexpected error occurred.";
      if (errorMsg.includes('not_admin')) {
        errorMsg = "No permission to perform this action.";
      }
      toast({
        title: "Action Failed",
        description: errorMsg,
        variant: "destructive"
      });
    } finally {
      setProcessingIds(prev => {
        const next = new Set(prev);
        next.delete(request.id);
        return next;
      });
    }
  };

  const getStatusColorClass = (status) => {
    switch (status) {
      case 'pending': return 'bg-yellow-100 text-yellow-800 hover:bg-yellow-100 border-yellow-200';
      case 'approved': return 'bg-blue-100 text-blue-800 hover:bg-blue-100 border-blue-200';
      case 'paid': return 'bg-green-100 text-green-800 hover:bg-green-100 border-green-200';
      case 'rejected': return 'bg-red-100 text-red-800 hover:bg-red-100 border-red-200';
      case 'paid_by_recharge_agent': return 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-emerald-200';
      default: return 'bg-gray-100 text-gray-800 hover:bg-gray-100 border-gray-200';
    }
  };

  const getActionDialogTitle = (type) => {
    const isArAdmin = locale.toLowerCase().startsWith('ar');
    switch (type) {
      case 'approve':
        return actionDialog?.request?.payout_method === 'recharge_agent'
          ? isArAdmin
            ? 'اعتماد وإحالة الطلب إلى وكيل الشحن'
            : 'Approve & Forward to Recharge Agent'
          : isArAdmin
            ? 'اعتماد الطلب'
            : 'Approve Request';
      case 'reject': return 'Reject Request';
      case 'confirm_payment': return 'Confirm Payment';
      case 'reset': return 'Reset & Reject Request';
      default: return 'Confirm Action';
    }
  };

  const getActionDialogDescription = (type, req) => {
    if (!req) return '';
    const isArAdmin = locale.toLowerCase().startsWith('ar');
    switch (type) {
      case 'approve':
        if (req.payout_method === 'recharge_agent') {
          const agentLabel = req.recharge_agent_name || `Agent #${req.recharge_agent_id || ''}`;
          return isArAdmin
            ? `هل أنت متأكد من اعتماد الطلب #${req.id} وإحالته فوراً إلى وكيل الشحن (${agentLabel}) مع إرسال إشعار له للصرف؟`
            : `Are you sure you want to approve request #${req.id} and forward it immediately to Recharge Agent (${agentLabel}) with a payout notification?`;
        }
        return `Are you sure you want to approve request #${req.id}? This will authorize the payout.`;
      case 'reject':
        return `Are you sure you want to reject request #${req.id}? The gems will be refunded to the user.`;
      case 'confirm_payment':
        return `Confirm that Agent has paid the user? This will mark request #${req.id} as PAID.`;
      case 'reset':
        return `Are you sure you want to RESET request #${req.id}? This will mark it as REJECTED and refund gems to the user. Use this for testing or correcting stuck requests.`;
      default:
        return '';
    }
  };

  if (!permLoading && !canView) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">Withdrawals</h1>
          <p className="text-muted-foreground mt-1">Manage and process gem withdrawal requests</p>
        </div>

        <Card className="border-t-4 border-t-red-500 shadow-sm">
          <CardContent className="py-8">
            <div className="flex items-start gap-3 text-red-700">
              <AlertCircle className="w-5 h-5 mt-0.5" />
              <div>
                <p className="font-semibold">No permission to view this page.</p>
                <p className="text-sm text-red-600 mt-1">You must be an admin, manager, or moderator.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-gray-900">Withdrawals</h1>
          <p className="text-muted-foreground mt-1">Manage and process gem withdrawal requests</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={globalCycle?.global_is_open ? 'outline' : 'default'}
            className={cn(
              'gap-2 font-bold border',
              globalCycle?.global_is_open
                ? 'bg-[#f6efe2] hover:bg-[#ede1cc] text-stone-800 border-[#dfd1b5]'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
            )}
            disabled={togglingGlobalCycle}
            onClick={handleToggleGlobalCycle}
          >
            {togglingGlobalCycle ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : globalCycle?.global_is_open ? (
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500 shadow-[0_0_8px_#10b981]" />
              </span>
            ) : (
              <CalendarClock className="w-4 h-4" />
            )}
            {globalCycle?.global_is_open
              ? locale.toLowerCase().startsWith('ar')
                ? 'دورة السحب مفتوحة الآن (إغلاق)'
                : 'Monthly Cycle OPEN (Close)'
              : locale.toLowerCase().startsWith('ar')
                ? 'فتح دورة السحب الشهرية (أيام 1–7)'
                : 'Open Monthly Cycle (Days 1–7)'}
          </Button>
          <Button
            variant="secondary"
            className="gap-2 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border-indigo-200"
            onClick={() => setIsCycleModalOpen(true)}
          >
            <CalendarClock className="w-4 h-4" />
            Agency Override
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (activeTab === 'escrow_disputes') fetchEscrowOrders();
              else if (activeTab === 'batches') fetchPendingSplits();
              else if (activeTab === 'direct') fetchDirectSplits();
              else fetchRequests();
            }}
            disabled={isFetching || loadingEscrow}
            className="gap-2"
          >
            <RefreshCw className={cn("h-4 w-4", (isFetching || loadingEscrow) && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {activeTab === 'requests' && (
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((filter) => (
          <Button
            key={filter.value}
            variant={statusFilter === filter.value ? "default" : "outline"}
            size="sm"
            onClick={() => setStatusFilter(filter.value)}
            className="rounded-full px-4"
          >
            {filter.label}
          </Button>
        ))}
      </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b pb-2">
        <Button
          variant={activeTab === 'requests' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('requests')}
        >
          📋 Requests
        </Button>
        <Button
          variant={activeTab === 'batches' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('batches')}
          className="relative"
        >
          💰 Agent Batches
          {pendingSplits.length > 0 && (
            <span className="ms-2 bg-red-600 text-white text-xs font-extrabold px-1.5 py-0.5 rounded-full animate-pulse">
              {pendingSplits.length}
            </span>
          )}
        </Button>
        <Button
          variant={activeTab === 'direct' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('direct')}
          className="relative"
        >
          💳 Direct Payments
          {directSplits.filter(s => s.status === 'approved').length > 0 && (
            <span className="ms-2 bg-red-600 text-white text-xs font-extrabold px-1.5 py-0.5 rounded-full">
              {directSplits.filter(s => s.status === 'approved').length}
            </span>
          )}
        </Button>
        <Button
          variant={activeTab === 'escrow_disputes' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('escrow_disputes')}
          className="relative gap-1.5"
        >
          <ShieldAlert className="w-4 h-4" />
          {t('phase21.escrowAdmin.tabTitle', { defaultValue: 'Recharge Escrow Disputes' })}
          {escrowOrders.filter((o) => o.status === 'disputed').length > 0 && (
            <span className="ms-1 bg-red-600 text-white text-xs font-extrabold px-1.5 py-0.5 rounded-full">
              {escrowOrders.filter((o) => o.status === 'disputed').length}
            </span>
          )}
        </Button>
        <Button
          variant={activeTab === 'payout_methods' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('payout_methods')}
          className="relative gap-1.5"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>{locale.toLowerCase().startsWith('ar') ? 'وسائل السحب (إظهار / إخفاء)' : 'Payout Methods (Show / Hide)'}</span>
        </Button>
      </div>

      {activeTab === 'payout_methods' && <PayoutMethodsAdminPanel />}

      {activeTab === 'requests' && (
      <div className="space-y-3">
        {selectedPendingReqIds.size > 0 && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm font-bold text-emerald-950">
              {locale.toLowerCase().startsWith('ar')
                ? `تم تحديد ${selectedPendingReqIds.size} طلب صرف لإرسالهم معاً في كشف مجمّع لوكيل الشحن`
                : `${selectedPendingReqIds.size} pending request(s) selected for consolidated agent dispatch`}
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                onClick={() => openConsolidatedManifest()}
              >
                <Send className="w-3.5 h-3.5" />
                {locale.toLowerCase().startsWith('ar')
                  ? 'إرسال نموذج مجمّع لوكيل الشحن'
                  : 'Send Consolidated Manifest'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedPendingReqIds(new Set())}
              >
                {locale.toLowerCase().startsWith('ar') ? 'إلغاء' : 'Clear'}
              </Button>
            </div>
          </div>
        )}
      <Card className="border-t-4 border-t-rose-500 shadow-sm">
        <CardContent className="p-0">
          <div className="rounded-md">
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-50/50 hover:bg-gray-50/50">
                  <TableHead className="w-[50px]"></TableHead>
                  <TableHead className="w-[80px]">ID</TableHead>
                  <TableHead className="w-[140px]">Date</TableHead>
                  <TableHead>User (Short ID)</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {isInitialLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell><div className="h-4 w-4 rounded bg-gray-200 animate-pulse" /></TableCell>
                      <TableCell><div className="h-4 w-8 rounded bg-gray-200 animate-pulse" /></TableCell>
                      <TableCell><div className="h-4 w-20 rounded bg-gray-200 animate-pulse" /></TableCell>
                      <TableCell><div className="h-8 w-full rounded bg-gray-200 animate-pulse" /></TableCell>
                      <TableCell><div className="h-4 w-16 rounded bg-gray-200 animate-pulse" /></TableCell>
                      <TableCell><div className="h-4 w-20 rounded bg-gray-200 animate-pulse" /></TableCell>
                      <TableCell><div className="h-6 w-16 rounded-full bg-gray-200 animate-pulse" /></TableCell>
                      <TableCell><div className="h-8 w-20 rounded bg-gray-200 animate-pulse ml-auto" /></TableCell>
                    </TableRow>
                  ))
                ) : requests.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                      No withdrawal requests found.
                    </TableCell>
                  </TableRow>
                ) : (
                  requests.map((req) => (
                    <React.Fragment key={req.id}>
                      <TableRow
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-gray-50",
                          expandedRows.has(req.id) ? "bg-gray-50/80" : ""
                        )}
                        onClick={() => toggleRow(req.id)}
                      >
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {req.status === 'pending' && req.payout_method === 'recharge_agent' && (
                              <input
                                type="checkbox"
                                className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                                checked={selectedPendingReqIds.has(req.id)}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) => togglePendingReq(req, e)}
                                aria-label={`Select request #${req.id}`}
                              />
                            )}
                            {expandedRows.has(req.id) ? (
                              <ChevronUp className="h-4 w-4 text-gray-500" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-gray-500" />
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="font-mono text-xs text-muted-foreground">
                          #{req.id}
                        </TableCell>

                        <TableCell className="text-sm text-gray-600">
                          {req.created_at ? format(new Date(req.created_at), 'MMM d, HH:mm') : '-'}
                        </TableCell>

                        <TableCell>
                          <div className="flex items-center gap-3">
                            <Avatar className="h-8 w-8 border">
                              <AvatarImage src={req.user_avatar_url} />
                              <AvatarFallback className="text-xs">
                                {req.user_name?.slice(0, 2).toUpperCase() || 'U'}
                              </AvatarFallback>
                            </Avatar>
                            <div className="flex flex-col">
                              <span className="font-medium text-sm text-gray-900">{req.user_name || 'Unknown'}</span>
                              <span className="text-xs text-gray-500">ID: {req.user_profile_id || 'N/A'}</span>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="font-medium">
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1">
                              <span className="text-rose-600 font-bold">{req.gems_requested?.toLocaleString()}</span>
                              <span className="text-xs text-gray-500">💎</span>
                            </div>
                            <span className="text-xs text-green-700 font-semibold">
                              {req.payout_usd == null ? 'Pricing review required' : `$${Number(req.payout_usd).toFixed(2)}`}
                            </span>
                          </div>
                        </TableCell>

                        <TableCell>
                          <div className="flex flex-col text-sm gap-1">
                            <span className="capitalize font-medium">{req.payout_method?.replace('_', ' ')}</span>

                            {req.payout_method === 'recharge_agent' && (
                              <a
                                href={`/user/${req.recharge_agent_profile_id || req.recharge_agent_id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-indigo-600 hover:underline truncate max-w-[120px] flex items-center gap-1"
                                title="View agent profile"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {req.recharge_agent_name || `Agent #${req.recharge_agent_id}`}
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            )}

                            {req.agent_paid_status === 'submitted' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-100 text-purple-800">
                                <ShieldCheck className="w-3 h-3 mr-1" /> Proof Submitted
                              </span>
                            )}

                            {req.agent_paid_status === 'confirmed' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-green-100 text-green-800">
                                <CheckCircle2 className="w-3 h-3 mr-1" /> Agent Paid
                              </span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell>
                          <Badge variant="outline" className={cn("capitalize shadow-none", getStatusColorClass(req.status))}>
                            {req.status?.replace(/_/g, ' ')}
                          </Badge>
                        </TableCell>

                        <TableCell className="text-right">
                          <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                            {processingIds.has(req.id) ? (
                              <Loader2 className="h-5 w-5 animate-spin text-gray-400" />
                            ) : (
                              <>
                                {(req.agent_paid_status === 'submitted' || req.agent_paid_status === 'confirmed' || req.agent_paid_status === 'paid') && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50"
                                    onClick={(e) => openProofDialog(req.id, e)}
                                  >
                                    <FileText className="w-4 h-4 mr-1" /> Proof
                                  </Button>
                                )}

                                {req.status === 'approved' && req.payout_method === 'recharge_agent' && req.agent_paid_status === 'submitted' && (
                                  <Button
                                    size="sm"
                                    className="h-8 bg-green-600 hover:bg-green-700 text-white"
                                    onClick={(e) => openActionDialog('confirm_payment', req, e)}
                                  >
                                    Confirm Paid
                                  </Button>
                                )}

                                {req.status === 'pending' && (
                                  <>
                                    <Button
                                      size="sm"
                                      className={cn(
                                        'h-8 gap-1',
                                        req.payout_method === 'recharge_agent'
                                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                          : 'border border-green-200 bg-white text-green-700 hover:bg-green-50 hover:text-green-800'
                                      )}
                                      onClick={(e) => openActionDialog('approve', req, e)}
                                    >
                                      {req.payout_method === 'recharge_agent' && <Send className="w-3.5 h-3.5" />}
                                      {req.payout_method === 'recharge_agent'
                                        ? locale.toLowerCase().startsWith('ar')
                                          ? 'اعتماد وإحالة لوكيل الشحن'
                                          : 'Approve & Forward to Agent'
                                        : locale.toLowerCase().startsWith('ar')
                                          ? 'اعتماد الطلب'
                                          : 'Approve'}
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-8 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
                                      onClick={(e) => openActionDialog('reject', req, e)}
                                    >
                                      Reject
                                    </Button>
                                  </>
                                )}

                                {req.status !== 'paid' && req.status !== 'rejected' && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-8 w-8 p-0 text-gray-400 hover:text-blue-600 hover:bg-blue-50"
                                    title="Test Reset"
                                    onClick={(e) => openActionDialog('reset', req, e)}
                                  >
                                    <RotateCcw className="h-4 w-4" />
                                  </Button>
                                )}
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>

                      {expandedRows.has(req.id) && (
                        <TableRow className="bg-gray-50/50 hover:bg-gray-50/50">
                          <TableCell colSpan={8} className="p-0">
                            <div className="p-4 pl-12 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
                              <div className="space-y-1">
                                <p className="text-xs font-semibold text-gray-500 uppercase">Admin Note</p>
                                <p className="text-gray-700 whitespace-pre-wrap">
                                  {req.admin_note || <span className="text-gray-400 italic">No notes</span>}
                                </p>
                              </div>

                              <div className="space-y-1">
                                <p className="text-xs font-semibold text-gray-500 uppercase">Processing Info</p>
                                <div className="grid grid-cols-[80px_1fr] gap-1">
                                  <span className="text-gray-500">Processed:</span>
                                  <span className="text-gray-900">
                                    {req.processed_at ? format(new Date(req.processed_at), 'PP p') : '-'}
                                  </span>
                                  <span className="text-gray-500">By Admin:</span>
                                  <span className="text-gray-900 font-mono text-xs">
                                    {req.processed_by || '-'}
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-1">
                                <p className="text-xs font-semibold text-gray-500 uppercase">Financials</p>
                                <div className="grid grid-cols-[100px_1fr] gap-1">
                                  <span className="text-gray-500">Payout USD:</span>
                                  <span className="font-medium text-gray-900">
                                    {req.payout_usd ? `$${req.payout_usd}` : '-'}
                                  </span>
                                  <span className="text-gray-500">Coins Value:</span>
                                  <span className="font-medium text-amber-600">
                                    {req.payout_coins ? req.payout_coins.toLocaleString() : '-'}
                                  </span>
                                  <span className="text-gray-500">Agent Paid:</span>
                                  <span className={cn(
                                    "font-medium",
                                    req.agent_paid_status === 'confirmed' ? "text-green-600" : "text-gray-600"
                                  )}>
                                    {req.agent_paid_status || 'unpaid'}
                                  </span>
                                </div>
                              </div>
                              <RequestPayoutDetailsBreakdown requestId={req.id} toast={toast} />
                              <WithdrawalGroupBreakdown requestId={req.id} />
                              {req.status === 'pending' && (
                                <div className="md:col-span-3 pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2">
                                  <Button
                                    size="sm"
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                                    disabled={processingIds.has(req.id)}
                                    onClick={(e) => openActionDialog('approve', req, e)}
                                  >
                                    {req.payout_method === 'recharge_agent' && <Send className="w-3.5 h-3.5" />}
                                    {req.payout_method === 'recharge_agent'
                                      ? locale.toLowerCase().startsWith('ar')
                                        ? 'اعتماد وإحالة لوكيل الشحن'
                                        : 'Approve & Forward to Agent'
                                      : locale.toLowerCase().startsWith('ar')
                                        ? 'اعتماد الطلب'
                                        : 'Approve'}
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-red-200 text-red-700 hover:bg-red-50"
                                    disabled={processingIds.has(req.id)}
                                    onClick={(e) => openActionDialog('reject', req, e)}
                                  >
                                    {locale.toLowerCase().startsWith('ar') ? 'رفض الطلب' : 'Reject'}
                                  </Button>
                                </div>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      </div>
      )}

      {activeTab === 'batches' && (
        <Card className="border-t-4 border-t-purple-500 shadow-sm">
          <CardContent className="p-4">
            {loadingSplits ? (
              <div className="py-12 text-center">
                <Loader2 className="w-8 h-8 animate-spin mx-auto text-purple-500" />
              </div>
            ) : pendingSplits.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                No splits awaiting finalization.
              </div>
            ) : (
              (() => {
                // نجمّع الـ splits حسب وكيل الشحن
                const byAgent = {};
                pendingSplits.forEach((s) => {
                  if (!byAgent[s.recharge_agent_id]) {
                    byAgent[s.recharge_agent_id] = { agent_name: s.agent_name, splits: [] };
                  }
                  byAgent[s.recharge_agent_id].splits.push(s);
                });

                return Object.entries(byAgent).map(([agentId, group]) => {
                  const agentSplitIds = group.splits.map((s) => s.split_id);
                  const selectedForAgent = agentSplitIds.filter((id) => selectedSplitIds.has(id));
                  const selectedTotal = group.splits
                    .filter((s) => selectedSplitIds.has(s.split_id))
                    .reduce((sum, s) => sum + Number(s.payout_usd || 0), 0);

                  return (
                    <div key={agentId} className="mb-6 border rounded-xl overflow-hidden">
                      <div className="bg-purple-50 px-4 py-3 flex items-center justify-between border-b">
                        <div>
                          <p className="font-bold text-purple-900">{group.agent_name}</p>
                          <p className="text-xs text-purple-600">
                            {group.splits.length} split(s) awaiting • Selected: {selectedForAgent.length} (${selectedTotal.toFixed(2)})
                          </p>
                        </div>
                        <Button
                          size="sm"
                          className="bg-purple-600 hover:bg-purple-700 text-white"
                          disabled={selectedForAgent.length === 0 || finalizingAgent === agentId}
                          onClick={() => handleFinalizeBatch(Number(agentId), agentSplitIds)}
                        >
                          {finalizingAgent === Number(agentId) ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            `✅ Finalize Batch (${selectedForAgent.length})`
                          )}
                        </Button>
                      </div>

                      <div className="divide-y">
                        {group.splits.map((s) => (
                          <div key={s.split_id} className="px-4 py-3 flex items-center gap-3 hover:bg-gray-50">
                            <input
                              type="checkbox"
                              className="w-4 h-4 accent-purple-600 cursor-pointer"
                              checked={selectedSplitIds.has(s.split_id)}
                              onChange={() => toggleSplit(s.split_id)}
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium">
                                {s.agency_name || '—'} <span className="text-xs text-gray-400">• {s.family_agent_name}</span>
                              </p>
                              <p className="text-xs text-gray-500">
                                Split #{s.split_id} • req {s.request_id}
                                {s.proof_note ? ` • "${s.proof_note}"` : ''}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-bold text-sm">💎 {s.gems_amount?.toLocaleString()}</p>
                              <p className="text-xs text-green-700 font-semibold">${Number(s.payout_usd || 0).toFixed(2)}</p>
                            </div>
                            {s.proof_url && (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-indigo-600 shrink-0 gap-1"
                                onClick={() =>
                                  openProofDialog(s.request_id, { stopPropagation: () => {} })
                                }
                              >
                                <FileText className="w-4 h-4" />
                                <span className="text-xs hidden sm:inline">
                                  {locale.toLowerCase().startsWith('ar') ? 'عرض الإثبات' : 'Proof'}
                                </span>
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'direct' && (
        <Card className="border-t-4 border-t-blue-500 shadow-sm">
          <CardContent className="p-4">
            {loadingDirect ? (
              <div className="py-12 text-center">
                <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-500" />
              </div>
            ) : directSplits.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                No direct payment splits found.
              </div>
            ) : (
              <div className="divide-y border rounded-xl overflow-hidden">
                {directSplits.map((s) => {
                  const detailEntries = Object.entries(s.payout_details || {}).filter(
                    ([, v]) => v !== null && v !== undefined && String(v).trim() !== ''
                  );
                  const canDirectPayPal =
                    s.payout_method === 'paypal' &&
                    s.status === 'approved' &&
                    !s.direct_payout_batch_id &&
                    Boolean(s.payout_details?.paypal_email);

                  return (
                    <div key={s.split_id} className="px-4 py-3 flex flex-wrap items-center gap-3 hover:bg-gray-50">
                      <div className="flex-1 min-w-[220px]">
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            s.payout_method === 'bank_transfer' ? 'bg-blue-50 text-blue-700' :
                            s.payout_method === 'paypal' ? 'bg-sky-50 text-sky-700' :
                            s.payout_method === 'local_wallet' ? 'bg-emerald-50 text-emerald-700' :
                            s.payout_method === 'crypto' ? 'bg-purple-50 text-purple-700' :
                            'bg-gray-50 text-gray-700'
                          }`}>
                            {s.payout_method?.replace('_', ' ')}
                          </span>
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            s.status === 'approved' ? 'bg-blue-50 text-blue-700' : 'bg-green-50 text-green-700'
                          }`}>
                            {s.status}
                          </span>
                          {s.direct_payout_batch_id && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                              PayPal Batch: {s.direct_payout_batch_id}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-medium">
                          {s.agency_name || '—'}
                          <span className="text-xs text-gray-400 ml-1">• {s.agent_name}</span>
                        </p>
                        {detailEntries.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {detailEntries.map(([k, v]) => (
                              <button
                                key={k}
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(String(v));
                                  toast({ title: 'Copied', description: String(v) });
                                }}
                                className="inline-flex items-center gap-1 rounded bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-[11px] text-slate-700"
                                title="Click to copy"
                              >
                                <span className="font-semibold">{k}:</span>
                                <span className="font-mono">{String(v)}</span>
                                <Copy className="w-2.5 h-2.5 text-slate-400" />
                              </button>
                            ))}
                          </div>
                        )}
                        {s.note && (
                          <p className="text-xs text-gray-500 mt-0.5">"{s.note}"</p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-bold text-sm">💎 {s.gems_amount?.toLocaleString()}</p>
                        <p className="text-xs text-green-700 font-semibold">
                          ${Number(s.payout_usd || 0).toFixed(2)}
                        </p>
                      </div>
                      {s.status === 'approved' ? (
                        <div className="flex items-center gap-2 shrink-0">
                          {canDirectPayPal && (
                            <Button
                              size="sm"
                              className="bg-sky-600 hover:bg-sky-700 text-white gap-1"
                              disabled={markingPaid === `paypal:${s.request_id}`}
                              onClick={async () => {
                                if (!window.confirm(`Send direct PayPal Payout for Request #${s.request_id}?`)) return;
                                setMarkingPaid(`paypal:${s.request_id}`);
                                try {
                                  const res = await triggerDirectPayPalPayout(s.request_id);
                                  if (res?.ok) {
                                    toast({
                                      title: 'PayPal Direct Payout Sent',
                                      description: `Batch ${res.batch_id} (${res.payout_status})`,
                                      className: 'bg-green-50 border-green-200 text-green-800',
                                    });
                                    await fetchDirectSplits();
                                    await fetchRequests(true);
                                  } else {
                                    toast({
                                      title: res?.code === 'paypal_payouts_not_enabled' ? 'PayPal Payouts Not Enabled' : 'PayPal Payout Failed',
                                      description: res?.error || 'Could not trigger PayPal payout.',
                                      variant: 'destructive',
                                    });
                                  }
                                } catch (err) {
                                  toast({ title: 'Error', description: err?.message, variant: 'destructive' });
                                } finally {
                                  setMarkingPaid(null);
                                }
                              }}
                            >
                              {markingPaid === `paypal:${s.request_id}` ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <>
                                  <Send className="w-3.5 h-3.5" />
                                  <span>صرف مباشر عبر PayPal</span>
                                </>
                              )}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700 text-white shrink-0"
                            disabled={markingPaid === s.split_id}
                            onClick={() => handleMarkDirectPaid(s.split_id)}
                          >
                            {markingPaid === s.split_id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              '✅ Mark Paid'
                            )}
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-green-600 font-bold shrink-0">✅ Done</span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === 'escrow_disputes' && (
        <Card dir={i18n.dir()} className="border-t-4 border-t-amber-500 shadow-sm dark:bg-slate-900 dark:border-slate-800">
          <CardContent className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  {t('phase21.escrowAdmin.sectionTitle', {
                    defaultValue: 'Recharge Escrow Orders & Disputes',
                  })}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('phase21.escrowAdmin.sectionSubtitle', {
                    defaultValue:
                      'Inspect 20-minute protected Coin escrow holds, verify buyer payment proofs, and resolve disputed orders.',
                  })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {ESCROW_FILTERS.map((f) => (
                  <Button
                    key={f.value}
                    type="button"
                    size="sm"
                    variant={escrowFilter === f.value ? 'default' : 'outline'}
                    onClick={() => setEscrowFilter(f.value)}
                    className="rounded-full text-xs h-8 px-3"
                  >
                    {t(`phase21.escrowAdmin.filter_${f.value}`, { defaultValue: f.label })}
                  </Button>
                ))}
              </div>
            </div>

            {loadingEscrow ? (
              <div className="py-12 text-center">
                <Loader2 className="w-8 h-8 animate-spin mx-auto text-amber-500" />
              </div>
            ) : escrowOrders.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400 border rounded-xl dark:border-slate-800">
                {t('phase21.escrowAdmin.emptyOrders', {
                  defaultValue: 'No recharge escrow orders match this filter.',
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="dark:border-slate-800">
                      <TableHead className="text-start">
                        {t('phase21.escrowAdmin.colOrder', { defaultValue: 'Order' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('phase21.escrowAdmin.colBuyer', { defaultValue: 'Buyer' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('phase21.escrowAdmin.colAgent', { defaultValue: 'Recharge Agent' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('phase21.escrowAdmin.colAmount', { defaultValue: 'Coins / USD' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('phase21.escrowAdmin.colStatus', { defaultValue: 'Hold Status' })}
                      </TableHead>
                      <TableHead className="text-start">
                        {t('phase21.escrowAdmin.colProofDispute', {
                          defaultValue: 'Proof & Dispute Details',
                        })}
                      </TableHead>
                      <TableHead className="text-end">
                        {t('phase21.escrowAdmin.colResolution', { defaultValue: 'Resolution' })}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {escrowOrders.map((ord) => {
                      const canResolve = ['held', 'payment_submitted', 'disputed'].includes(
                        ord.status
                      );
                      const hasHttpProof = /^https?:\/\//i.test(ord.payment_proof_url || '');
                      return (
                        <TableRow key={ord.id} className="dark:border-slate-800">
                          <TableCell className="text-xs">
                            <div className="font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                              #{ord.order_code}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {ord.created_at ? format(new Date(ord.created_at), 'MMM d, HH:mm') : '—'}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {ord.buyer?.name || '—'}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                              #{ord.buyer?.profile_id || '—'}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {ord.agent_name || ord.agent?.name || '—'}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                              #{ord.agent?.profile_id || ord.agent_id || '—'}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                              <Coins className="w-3.5 h-3.5" />
                              {Number(ord.coins_amount || 0).toLocaleString(locale)}
                            </div>
                            <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                              ${Number(ord.estimated_usd || 0).toFixed(2)}
                            </div>
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge
                              variant="outline"
                              className={`text-[11px] capitalize ${
                                ESCROW_STATUS_STYLES[ord.status] || ESCROW_STATUS_STYLES.expired
                              }`}
                            >
                              {String(ord.status || '').replace(/_/g, ' ')}
                            </Badge>
                            {ord.hold_expires_at && (
                              <div className="text-[10px] text-slate-400 mt-1">
                                {format(new Date(ord.hold_expires_at), 'MMM d, HH:mm')}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs max-w-[260px] space-y-1">
                            {ord.payment_reference && (
                              <div className="text-slate-700 dark:text-slate-300">
                                <span className="font-semibold">
                                  {t('phase21.escrowAdmin.refLabel', { defaultValue: 'Ref' })}:
                                </span>{' '}
                                <span className="font-mono">{ord.payment_reference}</span>
                              </div>
                            )}
                            {ord.payment_proof_url && (
                              <div>
                                {hasHttpProof ? (
                                  <a
                                    href={ord.payment_proof_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400"
                                  >
                                    <FileText className="w-3 h-3" />
                                    {t('phase21.escrowAdmin.viewProofLink', {
                                      defaultValue: 'View Payment Proof',
                                    })}
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                ) : (
                                  <span className="text-[11px] text-slate-600 dark:text-slate-300 break-all">
                                    {ord.payment_proof_url}
                                  </span>
                                )}
                              </div>
                            )}
                            {ord.buyer_note && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {ord.buyer_note}
                              </div>
                            )}
                            {ord.dispute_reason && (
                              <div className="rounded bg-rose-50 border border-rose-200 px-2 py-1 text-[11px] text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200">
                                <span className="font-semibold">
                                  {t('phase21.escrowAdmin.disputeLabel', {
                                    defaultValue: 'Dispute',
                                  })}
                                  :
                                </span>{' '}
                                {ord.dispute_reason}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-end">
                            {canResolve ? (
                              <div className="flex flex-col sm:flex-row justify-end gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={resolvingEscrowId === ord.id}
                                  onClick={() => {
                                    setEscrowDialog({
                                      open: true,
                                      order: ord,
                                      resolution: 'release_to_buyer',
                                    });
                                    setEscrowAdminNote('');
                                  }}
                                  className="h-7 text-[11px] gap-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  {t('phase21.escrowAdmin.releaseToBuyerBtn', {
                                    defaultValue: 'Release Coins to Buyer',
                                  })}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={resolvingEscrowId === ord.id}
                                  onClick={() => {
                                    setEscrowDialog({
                                      open: true,
                                      order: ord,
                                      resolution: 'return_to_agent',
                                    });
                                    setEscrowAdminNote('');
                                  }}
                                  className="h-7 text-[11px] gap-1 border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 dark:hover:bg-amber-950/50"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  {t('phase21.escrowAdmin.returnToAgentBtn', {
                                    defaultValue: 'Return Hold to Agent',
                                  })}
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                {t('phase21.escrowAdmin.finalizedLabel', {
                                  defaultValue: 'Finalized',
                                })}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Escrow Dispute Resolution Confirmation Dialog */}
      <Dialog
        open={escrowDialog.open}
        onOpenChange={(open) => {
          if (!open && !resolvingEscrowId) {
            setEscrowDialog({ open: false, order: null, resolution: null });
            setEscrowAdminNote('');
          }
        }}
      >
        <DialogContent dir={i18n.dir()} className="sm:max-w-md dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {escrowDialog.resolution === 'release_to_buyer' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <RotateCcw className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              )}
              {escrowDialog.resolution === 'release_to_buyer'
                ? t('phase21.escrowAdmin.confirmReleaseTitle', {
                    defaultValue: 'Release Escrowed Coins to Buyer',
                  })
                : t('phase21.escrowAdmin.confirmReturnTitle', {
                    defaultValue: 'Return Escrowed Hold to Agent',
                  })}
            </DialogTitle>
            <DialogDescription className="dark:text-slate-400">
              {escrowDialog.resolution === 'release_to_buyer'
                ? t('phase21.escrowAdmin.confirmReleaseDesc', {
                    defaultValue:
                      'Confirm that payment proof is valid. {{coins}} Coins will be credited to the recipient and recorded against the agent balance.',
                    coins: Number(escrowDialog.order?.coins_amount || 0).toLocaleString(locale),
                  })
                : t('phase21.escrowAdmin.confirmReturnDesc', {
                    defaultValue:
                      'Confirm canceling the hold and returning {{coins}} Coins back to the recharge agent available inventory.',
                    coins: Number(escrowDialog.order?.coins_amount || 0).toLocaleString(locale),
                  })}
            </DialogDescription>
          </DialogHeader>

          {escrowDialog.order && (
            <form onSubmit={handleResolveEscrowConfirm} className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1 dark:border-slate-800 dark:bg-slate-950">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('phase21.escrowAdmin.colOrder', { defaultValue: 'Order' })}:
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                    #{escrowDialog.order.order_code}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('phase21.escrowAdmin.colBuyer', { defaultValue: 'Buyer' })}:
                  </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {escrowDialog.order.buyer?.name || '—'} (#{escrowDialog.order.buyer?.profile_id || '—'})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('phase21.escrowAdmin.colAgent', { defaultValue: 'Recharge Agent' })}:
                  </span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {escrowDialog.order.agent_name || '—'} (#{escrowDialog.order.agent?.profile_id || '—'})
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">
                    {t('phase21.escrowAdmin.colAmount', { defaultValue: 'Coins / USD' })}:
                  </span>
                  <span className="font-bold text-amber-700 dark:text-amber-300">
                    {Number(escrowDialog.order.coins_amount || 0).toLocaleString(locale)} Coins ($
                    {Number(escrowDialog.order.estimated_usd || 0).toFixed(2)})
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">
                  {t('phase21.escrowAdmin.adminNoteLabel', {
                    defaultValue: 'Resolution Audit Note (optional)',
                  })}
                </Label>
                <Textarea
                  rows={3}
                  maxLength={400}
                  value={escrowAdminNote}
                  onChange={(e) => setEscrowAdminNote(e.target.value)}
                  placeholder="Verification summary or audit reference..."
                  disabled={Boolean(resolvingEscrowId)}
                  className="dark:bg-slate-950 dark:border-slate-700"
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={Boolean(resolvingEscrowId)}
                  onClick={() => {
                    setEscrowDialog({ open: false, order: null, resolution: null });
                    setEscrowAdminNote('');
                  }}
                >
                  {t('phase6.admin.cancel', { defaultValue: 'Cancel' })}
                </Button>
                <Button
                  type="submit"
                  disabled={Boolean(resolvingEscrowId)}
                  className={
                    escrowDialog.resolution === 'release_to_buyer'
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5'
                      : 'bg-amber-600 hover:bg-amber-700 text-white gap-1.5'
                  }
                >
                  {resolvingEscrowId ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  {t('phase21.escrowAdmin.confirmActionBtn', { defaultValue: 'Confirm Resolution' })}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Action Dialog */}
      <Dialog open={actionDialog.open} onOpenChange={closeActionDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className={cn("flex items-center gap-2",
              actionDialog.type === 'approve' || actionDialog.type === 'confirm_payment' ? 'text-green-700' :
                actionDialog.type === 'reset' ? 'text-blue-700' : 'text-red-700'
            )}>
              {actionDialog.type === 'approve' && <CheckCircle2 className="w-5 h-5" />}
              {actionDialog.type === 'confirm_payment' && <DollarSign className="w-5 h-5" />}
              {actionDialog.type === 'reject' && <XCircle className="w-5 h-5" />}
              {actionDialog.type === 'reset' && <RotateCcw className="w-5 h-5" />}
              {getActionDialogTitle(actionDialog.type)}
            </DialogTitle>
            <DialogDescription>
              {getActionDialogDescription(actionDialog.type, actionDialog.request)}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label htmlFor="note" className={actionDialog.type === 'reject' ? "text-red-700 font-semibold" : ""}>
                {actionDialog.type === 'approve' ? 'Admin Note (Optional)' :
                  actionDialog.type === 'confirm_payment' ? 'Note (Optional)' :
                    actionDialog.type === 'reset' ? 'Reset Note (Optional)' :
                      'Rejection Reason (Required)'}
              </Label>
              <Textarea
                id="note"
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder={
                  actionDialog.type === 'approve' ? "Internal note for this transaction..." :
                    actionDialog.type === 'confirm_payment' ? "Add a note..." :
                      actionDialog.type === 'reset' ? "Reason for reset..." :
                        "Please explain why this request is being rejected..."
                }
                className={cn("min-h-[100px]", actionDialog.type === 'reject' && !adminNote && "border-red-300 focus-visible:ring-red-300")}
              />
              {actionDialog.type === 'reject' && !adminNote && (
                <p className="text-[10px] text-red-500 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Reason is required for rejection
                </p>
              )}
            </div>

            {actionDialog.type === 'confirm_payment' && actionDialog.request?.paid_proof_url && (
              <div className="bg-gray-50 p-3 rounded-md text-sm border flex justify-between items-center">
                <span className="text-gray-600">Proof Submitted by Agent</span>
                <Button
                  size="sm"
                  variant="link"
                  className="h-auto p-0"
                  onClick={(e) => openProofDialog(actionDialog.request.id, e)}
                >
                  View Proof
                </Button>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={closeActionDialog}>Cancel</Button>
            <Button
              variant={actionDialog.type === 'reject' ? 'destructive' : actionDialog.type === 'reset' ? 'secondary' : 'default'}
              onClick={handleActionConfirm}
              className={
                actionDialog.type === 'approve' || actionDialog.type === 'confirm_payment' ? 'bg-green-600 hover:bg-green-700' :
                  actionDialog.type === 'reset' ? 'bg-blue-600 hover:bg-blue-700 text-white' : ''
              }
              disabled={actionDialog.type === 'reject' && !adminNote.trim()}
            >
              Confirm {
                actionDialog.type === 'approve' ? 'Approval' :
                  actionDialog.type === 'confirm_payment' ? 'Payment' :
                    actionDialog.type === 'reset' ? 'Reset' :
                      'Rejection'
              }
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Proof Viewer Dialog */}
      <Dialog open={proofDialog.open} onOpenChange={(open) => !open && setProofDialog({ open: false, requestId: null })}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Payment Proof Details</DialogTitle>
            <DialogDescription>
              Review the payment proof submitted by the recharge agent.
            </DialogDescription>
          </DialogHeader>

          {isLoadingProof ? (
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-4" />
              <p className="text-gray-500">Loading proof details...</p>
            </div>
          ) : proofDetails ? (
            <div className="space-y-6">
              <div className="rounded-lg border bg-gray-50 p-2 flex justify-center bg-[url('/checker-pattern.png')]">
                {proofDetails.signedUrl ? (
                  <img
                    src={proofDetails.signedUrl}
                    alt="Payment Proof"
                    className="max-h-[500px] object-contain rounded shadow-sm"
                  />
                ) : (
                  <div className="py-12 text-gray-400 italic">No image available</div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="space-y-3">
                  <div>
                    <h4 className="font-semibold text-gray-900">Submitted By Agent</h4>
                    <div className="flex items-center gap-2 mt-1">
                      <div className="w-6 h-6 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-700 text-xs font-bold">
                        {proofDetails.paid_marked_by_name?.charAt(0) || 'A'}
                      </div>
                      <span className="text-gray-700">{proofDetails.paid_marked_by_name || 'Unknown Agent'}</span>
                      <span className="text-xs text-gray-400">({proofDetails.paid_marked_by_profile_id})</span>
                    </div>
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900">Submitted At</h4>
                    <p className="text-gray-700 mt-1">
                      {proofDetails.paid_marked_at ? format(new Date(proofDetails.paid_marked_at), 'PPpp') : 'N/A'}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="font-semibold text-gray-900">Agent Note</h4>
                  <div className="p-3 bg-gray-50 rounded-md border text-gray-700 min-h-[80px]">
                    {proofDetails.paid_proof_note || <span className="text-gray-400 italic">No note provided</span>}
                  </div>
                </div>
              </div>

              <div className="flex justify-between items-center pt-4 border-t">
                <Button variant="outline" size="sm" asChild>
                  <a href={proofDetails.signedUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-4 h-4 mr-2" /> Open Original
                  </a>
                </Button>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => setProofDialog({ open: false, requestId: null })}>
                    Close
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-8 text-red-500">
              Failed to load proof details.
            </div>
          )}
        </DialogContent>
      </Dialog>

      <OpenWithdrawalCycleModal
        isOpen={isCycleModalOpen}
        onClose={() => setIsCycleModalOpen(false)}
        onRefresh={() => fetchRequests(true)}
      />

      {/* Consolidated Recharge Agent Dispatch Manifest Modal */}
      <Dialog
        open={manifestDialog.open}
        onOpenChange={(open) =>
          !manifestDialog.submitting &&
          !open &&
          setManifestDialog({ open: false, agentId: null, agentName: '', requests: [], note: '', submitting: false })
        }
      >
        <DialogContent className="w-[calc(100vw-1rem)] max-w-2xl max-h-[90dvh] overflow-y-auto" dir={i18n.dir()}>
          {(() => {
            const isArAdmin = locale.toLowerCase().startsWith('ar');
            const totalUsd = manifestDialog.requests.reduce((s, r) => s + Number(r.payout_usd || 0), 0);
            const totalGems = manifestDialog.requests.reduce((s, r) => s + Number(r.gems_requested || 0), 0);
            const bonusPct =
              totalUsd >= 20000 ? 25 : totalUsd >= 10000 ? 20 : totalUsd >= 5000 ? 15 : totalUsd >= 1000 ? 10 : 5;
            const usdPerCoin = 0.001;
            const baseCoins = Math.ceil(totalUsd / usdPerCoin);
            const totalCompCoins = Math.ceil((totalUsd / usdPerCoin) * (1 + bonusPct / 100));
            const bonusCoins = Math.max(0, totalCompCoins - baseCoins);
            return (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {isArAdmin
                      ? `إرسال نموذج صرف مجمّع إلى: ${manifestDialog.agentName}`
                      : `Send Consolidated Manifest to: ${manifestDialog.agentName}`}
                  </DialogTitle>
                  <DialogDescription>
                    {isArAdmin
                      ? 'سيصل هذا الكشف كرسالة رسمية + إشعار إلى وكيل الشحن مع تفاصيل كل مستخدم وتعويضه بالعملات.'
                      : 'Delivered to the Recharge Agent as an Official System Message + Notification with Coin compensation.'}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="space-y-1.5 max-h-56 overflow-y-auto rounded-xl border border-slate-200 p-2.5 bg-slate-50">
                    {manifestDialog.requests.map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2 text-xs">
                        <span className="font-bold text-slate-900">
                          #{r.id} · {r.user_name || 'User'} (#{r.user_profile_id || '—'})
                        </span>
                        <span className="font-extrabold text-emerald-700" dir="ltr">
                          💎 {Number(r.gems_requested || 0).toLocaleString('en-US')} · ${Number(r.payout_usd || 0).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                      <div className="text-[11px] font-semibold text-emerald-800">
                        {isArAdmin ? 'إجمالي المطلوب دفعه' : 'Total Payout Required'}
                      </div>
                      <div className="text-lg font-black text-emerald-900" dir="ltr">
                        ${totalUsd.toFixed(2)} USD
                      </div>
                      <div className="text-[10px] text-emerald-700" dir="ltr">
                        {totalGems.toLocaleString('en-US')} Gems
                      </div>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3">
                      <div className="text-[11px] font-semibold text-indigo-800">
                        {isArAdmin ? 'نسبة البونص التقديرية' : 'Estimated Bonus %'}
                      </div>
                      <div className="text-lg font-black text-indigo-900" dir="ltr">
                        +{bonusPct}%
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                      <div className="text-[11px] font-semibold text-amber-800">
                        {isArAdmin ? 'تعويض الوكيل بالعملات' : 'Agent Coin Compensation'}
                      </div>
                      <div className="text-lg font-black text-amber-900" dir="ltr">
                        ~{totalCompCoins.toLocaleString('en-US')} Coins
                      </div>
                      <div className="text-[10px] text-amber-700" dir="ltr">
                        {baseCoins.toLocaleString('en-US')} + {bonusCoins.toLocaleString('en-US')}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label>{isArAdmin ? 'ملاحظة اختيارية للوكيل' : 'Optional note for Recharge Agent'}</Label>
                    <Textarea
                      value={manifestDialog.note}
                      onChange={(e) => setManifestDialog((p) => ({ ...p, note: e.target.value }))}
                      placeholder={isArAdmin ? 'أي تعليمات تحويل إضافية...' : 'Any additional payout instructions...'}
                    />
                  </div>
                </div>
                <DialogFooter className="gap-2">
                  <Button
                    variant="outline"
                    disabled={manifestDialog.submitting}
                    onClick={() =>
                      setManifestDialog({ open: false, agentId: null, agentName: '', requests: [], note: '', submitting: false })
                    }
                  >
                    {isArAdmin ? 'إلغاء' : 'Cancel'}
                  </Button>
                  <Button
                    className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                    disabled={manifestDialog.submitting}
                    onClick={handleDispatchManifest}
                  >
                    {manifestDialog.submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    {isArAdmin ? 'اعتماد وإرسال الكشف المجمّع' : 'Approve & Send Manifest'}
                  </Button>
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}