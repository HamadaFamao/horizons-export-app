import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Coins,
  ExternalLink,
  Flag,
  History,
  Loader2,
  Lock,
  PlusCircle,
  RefreshCcw,
  Save,
  Send,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/use-toast';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { getMyPartnerSecurityDeposits } from '@/lib/agencyPoliciesRegistry';
import {
  computeSafeOrderCapPreview,
  disputeRechargeEscrowOrder,
  formatEscrowCountdown,
  formatEscrowError,
  getMyRechargeEscrowOrders,
  getSecondsUntil,
  releaseRechargeEscrowOrder,
  setRechargeAgentAvailability,
  triggerAgentMobileNotification,
} from '@/lib/rechargeEscrowService';

function formatRelativeTime(dateInput, locale) {
  try {
    const date = new Date(dateInput);
    const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
    const absSeconds = Math.abs(diffSeconds);
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    if (absSeconds < 60) return rtf.format(diffSeconds, 'second');
    const diffMinutes = Math.round(diffSeconds / 60);
    if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, 'minute');
    const diffHours = Math.round(diffMinutes / 60);
    if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
    const diffDays = Math.round(diffHours / 24);
    if (Math.abs(diffDays) < 30) return rtf.format(diffDays, 'day');
    const diffMonths = Math.round(diffDays / 30);
    if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
    return rtf.format(Math.round(diffDays / 365), 'year');
  } catch {
    return dateInput ? new Date(dateInput).toLocaleDateString(locale) : '—';
  }
}

const AVAILABILITY_OPTIONS = [
  {
    id: 'active_now',
    key: 'phase21.escrow.availability.active_now',
    fallback: 'Active Now',
    dot: 'bg-emerald-500',
    activeClass:
      'bg-emerald-600 text-white border-emerald-600 shadow-sm hover:bg-emerald-700',
  },
  {
    id: 'away_soon',
    key: 'phase21.escrow.availability.away_soon',
    fallback: 'Available Soon',
    dot: 'bg-amber-500',
    activeClass:
      'bg-amber-500 text-slate-950 border-amber-500 shadow-sm hover:bg-amber-600',
  },
  {
    id: 'offline',
    key: 'phase21.escrow.availability.offline',
    fallback: 'Offline',
    dot: 'bg-slate-400',
    activeClass:
      'bg-slate-800 text-white border-slate-800 dark:bg-slate-200 dark:text-slate-950 dark:border-slate-200 shadow-sm',
  },
];

const ORDER_STATUS_BADGE_MAP = {
  held: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/60',
  payment_submitted:
    'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800/60',
  released:
    'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60',
  resolved_buyer:
    'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60',
  disputed:
    'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800/60',
  cancelled:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  expired:
    'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
  resolved_agent:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

export default function RechargeAgentPanel({ embedded = false } = {}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [agentInfo, setAgentInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState(null);

  const [agentBalance, setAgentBalance] = useState(0);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [heldDeposit, setHeldDeposit] = useState(null);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    getMyPartnerSecurityDeposits()
      .then((rows) => {
        if (!active) return;
        const match = rows.find(
          (d) => d.status === 'held' && d.partner_type === 'recharge_agent'
        ) || rows.find((d) => d.status === 'held');
        setHeldDeposit(match || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Availability & Push Alert state
  const [availabilityStatus, setAvailabilityStatus] = useState('active_now');
  const [pendingStatusChange, setPendingStatusChange] = useState(null);
  const [paymentInstructionsInput, setPaymentInstructionsInput] = useState('');
  const [maxSingleOrderCapInput, setMaxSingleOrderCapInput] = useState('');
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  // Escrow orders queue state
  const [escrowOrders, setEscrowOrders] = useState([]);
  const [escrowLoading, setEscrowLoading] = useState(false);
  const [escrowFilter, setEscrowFilter] = useState('active');
  const [releasingOrderId, setReleasingOrderId] = useState(null);
  const [releaseNotes, setReleaseNotes] = useState({});
  const [disputingOrderId, setDisputingOrderId] = useState(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  // Direct send coins state
  const [clientId, setClientId] = useState('');
  const [coinsAmount, setCoinsAmount] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [profilePreview, setProfilePreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewErrorCode, setPreviewErrorCode] = useState(null);

  const [recentTransfers, setRecentTransfers] = useState([]);
  const [pendingSplitsCount, setPendingSplitsCount] = useState(0);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const availabilityRef = useRef(availabilityStatus);
  useEffect(() => {
    availabilityRef.current = availabilityStatus;
  }, [availabilityStatus]);

  const fetchAgentBalance = useCallback(async () => {
    try {
      setBalanceLoading(true);
      const { data, error } = await supabase.rpc('get_recharge_agent_balance_for_current_user');
      if (error) throw error;
      setAgentBalance(data || 0);
    } catch (err) {
      console.error('Error fetching agent balance:', err);
      setAgentBalance(0);
    } finally {
      setBalanceLoading(false);
    }
  }, []);

  const fetchTransfers = useCallback(async () => {
    if (!user?.id) return;
    try {
      setLoadingHistory(true);

      const { data: actData, error: actError } = await supabase.rpc('get_recharge_agent_activity', {
        p_limit: 50,
      });

      if (!actError && Array.isArray(actData)) {
        const onlyTransfers = actData
          .filter((a) => a.type === 'transfer')
          .slice(0, 20)
          .map((a) => ({
            id: a.record_id,
            client_profile_id: a.client_profile_id,
            client_name: a.client_name,
            client_avatar_url: a.client_avatar_url,
            amount: Math.abs(Number(a.amount || 0)),
            note: a.note,
            created_at: a.created_at,
          }));
        setRecentTransfers(onlyTransfers);
        return;
      }

      const { data, error } = await supabase
        .from('recharge_agent_transfers')
        .select('*')
        .eq('agent_user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) throw error;
      setRecentTransfers(data || []);
    } catch (err) {
      console.error('Error fetching transfers:', err);
    } finally {
      setLoadingHistory(false);
    }
  }, [user?.id]);

  const fetchPendingSplitsCount = useCallback(async () => {
    try {
      const { data } = await supabase.rpc('get_recharge_agent_assigned_splits');
      const approvedCount = (data || []).filter((s) => s.status === 'approved').length;
      setPendingSplitsCount(approvedCount);
    } catch (err) {
      console.error('Error fetching splits count:', err);
    }
  }, []);

  const fetchEscrowOrders = useCallback(async () => {
    if (!user?.id) return;
    try {
      setEscrowLoading(true);
      const list = await getMyRechargeEscrowOrders('agent');
      setEscrowOrders(list);
    } catch (err) {
      console.error('Error fetching agent escrow orders:', err);
    } finally {
      setEscrowLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    const checkAgentStatus = async () => {
      if (!user?.id) return;

      try {
        setLoading(true);
        setErrorCode(null);

        const { data: agentData, error: agentError } = await supabase
          .from('recharge_agents')
          .select('*')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .single();

        if (agentError || !agentData) {
          setErrorCode('noPermission');
          setLoading(false);
          return;
        }

        setAgentInfo(agentData);
        setAvailabilityStatus(agentData.availability_status || 'active_now');
        setPaymentInstructionsInput(agentData.payment_instructions || '');
        setMaxSingleOrderCapInput(
          agentData.max_single_order_coins ? String(agentData.max_single_order_coins) : ''
        );

        await Promise.all([
          fetchAgentBalance(),
          fetchTransfers(),
          fetchPendingSplitsCount(),
          fetchEscrowOrders(),
        ]);
      } catch (err) {
        console.error('Error checking agent status:', err);
        setErrorCode('verifyFailed');
      } finally {
        setLoading(false);
      }
    };

    checkAgentStatus();
  }, [user?.id, fetchAgentBalance, fetchTransfers, fetchPendingSplitsCount, fetchEscrowOrders]);

  // 1-second live countdown ticker when held escrow orders exist
  const hasHeldEscrow = useMemo(
    () => escrowOrders.some((o) => o.status === 'held'),
    [escrowOrders]
  );

  useEffect(() => {
    if (!hasHeldEscrow) return undefined;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasHeldEscrow]);

  // Realtime subscription for incoming buyer escrow holds & payment proof updates
  useEffect(() => {
    if (!user?.id || !agentInfo?.id) return undefined;

    const channel = supabase
      .channel(`recharge-agent-escrow-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'recharge_escrow_orders',
          filter: `agent_user_id=eq.${user.id}`,
        },
        (payload) => {
          fetchEscrowOrders();
          fetchAgentBalance();

          const currentStatus = availabilityRef.current;
          const nextRow = payload?.new;
          const prevRow = payload?.old;

          if (currentStatus !== 'active_now' || !nextRow) return;

          if (payload.eventType === 'INSERT') {
            const title = t('phase21.agent.push.new_order_title', {
              defaultValue: 'New Protected Escrow Order #{{code}}',
              code: nextRow.order_code,
            });
            const body = t('phase21.agent.push.new_order_body', {
              defaultValue: 'Buyer reserved {{coins}} Coins under 20-min escrow.',
              coins: Number(nextRow.coins_amount || 0).toLocaleString(locale),
            });
            toast({ title, description: body });
            triggerAgentMobileNotification(title, body, true);
          } else if (
            payload.eventType === 'UPDATE' &&
            prevRow?.status !== 'payment_submitted' &&
            nextRow.status === 'payment_submitted'
          ) {
            const title = t('phase21.agent.push.proof_submitted_title', {
              defaultValue: 'Payment Proof Received #{{code}}',
              code: nextRow.order_code,
            });
            const body = t('phase21.agent.push.proof_submitted_body', {
              defaultValue: 'Verify receipt for {{coins}} Coins and release when confirmed.',
              coins: Number(nextRow.coins_amount || 0).toLocaleString(locale),
            });
            toast({ title, description: body });
            triggerAgentMobileNotification(title, body, true);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, agentInfo?.id, fetchEscrowOrders, fetchAgentBalance, toast, t, locale]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (clientId && clientId.length > 0) {
        fetchProfilePreview(clientId);
      } else {
        setProfilePreview(null);
        setPreviewErrorCode(null);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [clientId]);

  const fetchProfilePreview = async (id) => {
    const numericId = parseInt(id, 10);

    if (!id || isNaN(numericId)) {
      setProfilePreview(null);
      return;
    }

    setPreviewLoading(true);
    setPreviewErrorCode(null);
    setProfilePreview(null);

    try {
      const { data, error } = await supabase.rpc('get_profile_preview_by_profile_id', {
        p_profile_id: numericId,
      });

      if (error) throw error;

      if (data && data.length > 0) {
        setProfilePreview(data[0]);
      } else {
        setPreviewErrorCode('userNotFound');
      }
    } catch (err) {
      console.error('Error fetching preview:', err);
      setPreviewErrorCode('searchError');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleToggleAvailability = async (nextStatus) => {
    if (
      nextStatus === 'active_now' &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'default'
    ) {
      try {
        const perm = await window.Notification.requestPermission();
        setNotificationPermission(perm);
      } catch {
        /* ignore permission denial */
      }
    }

    setSavingAvailability(true);
    try {
      const res = await setRechargeAgentAvailability({
        status: nextStatus,
        paymentInstructions: null,
        maxSingleOrderCoins: null,
      });
      setAvailabilityStatus(res?.availability_status || nextStatus);
      setAgentInfo((prev) =>
        prev
          ? {
              ...prev,
              availability_status: res?.availability_status || nextStatus,
              push_alerts_enabled: Boolean(res?.push_alerts_enabled),
            }
          : prev
      );
      toast({
        title: t('phase21.agent.toasts.availability_updated', {
          defaultValue: 'Availability Status Updated',
        }),
        description:
          nextStatus === 'active_now'
            ? t('phase21.agent.toasts.alerts_enabled', {
                defaultValue: 'You are Active Now with live escrow order alerts enabled.',
              })
            : nextStatus === 'offline'
              ? t('phase21.agent.toasts.alerts_muted', {
                  defaultValue: 'You are Offline and escrow order push alerts are muted.',
                })
              : t('phase21.agent.toasts.away_soon', {
                  defaultValue: 'Status set to Available Soon.',
                }),
      });
    } catch (err) {
      toast({
        title: t('s4.agency.agentPanel.toasts.errorTitle'),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setSavingAvailability(false);
    }
  };

  const handleConfirmAvailabilityChange = async () => {
    const nextStatus = pendingStatusChange;
    if (!nextStatus || nextStatus === availabilityStatus) {
      setPendingStatusChange(null);
      return;
    }
    await handleToggleAvailability(nextStatus);
    setPendingStatusChange(null);
  };

  const handleSaveEscrowSettings = async (e) => {
    e.preventDefault();
    const trimmedCap = String(maxSingleOrderCapInput || '').trim();
    let numericCap = 0; // 0 clears custom cap to NULL on backend
    if (trimmedCap.length > 0) {
      numericCap = parseInt(trimmedCap, 10);
      if (!Number.isFinite(numericCap) || numericCap < 1000 || numericCap > 250000) {
        toast({
          title: t('s4.agency.agentPanel.toasts.errorTitle'),
          description: t('phase21.agent.errors.invalid_cap', {
            defaultValue: 'Max single-order cap must be between 1,000 and 250,000 Coins (or leave blank).',
          }),
          variant: 'destructive',
        });
        return;
      }
    }

    setSavingAvailability(true);
    try {
      await setRechargeAgentAvailability({
        status: availabilityStatus,
        paymentInstructions: paymentInstructionsInput.trim(),
        maxSingleOrderCoins: numericCap,
      });
      setAgentInfo((prev) =>
        prev
          ? {
              ...prev,
              availability_status: availabilityStatus,
              payment_instructions: paymentInstructionsInput.trim() || null,
              max_single_order_coins: numericCap >= 1000 ? numericCap : null,
            }
          : prev
      );
      toast({
        title: t('phase21.agent.toasts.settings_saved', {
          defaultValue: 'Escrow Settings Saved',
        }),
        description: t('phase21.agent.toasts.settings_saved_desc', {
          defaultValue: 'Payment instructions and safe order cap are now live for buyers.',
        }),
      });
    } catch (err) {
      toast({
        title: t('s4.agency.agentPanel.toasts.errorTitle'),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setSavingAvailability(false);
    }
  };

  const handleReleaseEscrowOrder = async (order) => {
    if (!order?.id) return;
    setReleasingOrderId(order.id);
    try {
      await releaseRechargeEscrowOrder({
        orderId: order.id,
        agentNote: releaseNotes[order.id] || null,
      });
      toast({
        title: t('phase21.agent.toasts.released_title', {
          defaultValue: 'Escrow Coins Released',
        }),
        description: t('phase21.agent.toasts.released_desc', {
          defaultValue: '{{coins}} Coins from order #{{code}} have been credited to the buyer.',
          coins: Number(order.coins_amount || 0).toLocaleString(locale),
          code: order.order_code,
        }),
      });
      await Promise.all([fetchEscrowOrders(), fetchAgentBalance(), fetchTransfers()]);
    } catch (err) {
      toast({
        title: t('s4.agency.agentPanel.toasts.errorTitle'),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setReleasingOrderId(null);
    }
  };

  const handleFlagDispute = async (orderId) => {
    if (disputeReason.trim().length < 4) {
      toast({
        title: t('s4.agency.agentPanel.toasts.errorTitle'),
        description: t('phase21.escrow.errors.dispute_reason_required', {
          defaultValue: 'Please enter a short dispute reason (at least 4 characters).',
        }),
        variant: 'destructive',
      });
      return;
    }
    setSubmittingDispute(true);
    try {
      await disputeRechargeEscrowOrder({
        orderId,
        reason: disputeReason.trim(),
      });
      toast({
        title: t('phase21.agent.toasts.disputed_title', {
          defaultValue: 'Dispute Escalated to Admin HQ',
        }),
        description: t('phase21.agent.toasts.disputed_desc', {
          defaultValue: 'Order placed under escrow dispute review.',
        }),
      });
      setDisputingOrderId(null);
      setDisputeReason('');
      await Promise.all([fetchEscrowOrders(), fetchAgentBalance()]);
    } catch (err) {
      toast({
        title: t('s4.agency.agentPanel.toasts.errorTitle'),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setSubmittingDispute(false);
    }
  };

  const handleSendCoins = async (e) => {
    e.preventDefault();

    if (!clientId) {
      toast({
        title: t('s4.agency.agentPanel.toasts.errorTitle'),
        description: t('s4.agency.agentPanel.toasts.invalidClientId'),
        variant: 'destructive',
      });
      return;
    }

    const coins = parseInt(coinsAmount, 10);
    if (isNaN(coins) || coins <= 0) {
      toast({
        title: t('s4.agency.agentPanel.toasts.errorTitle'),
        description: t('s4.agency.agentPanel.toasts.invalidAmount'),
        variant: 'destructive',
      });
      return;
    }

    if (agentBalance < coins) {
      toast({
        title: t('s4.agency.agentPanel.toasts.insufficientBalanceTitle'),
        description: t('s4.agency.agentPanel.toasts.insufficientBalanceDesc', {
          available: agentBalance.toLocaleString(locale),
          requested: coins.toLocaleString(locale),
        }),
        variant: 'destructive',
      });
      return;
    }

    try {
      setIsSubmitting(true);

      const { data, error } = await supabase.rpc('recharge_agent_send_coins', {
        p_client_profile_id: parseInt(clientId, 10),
        p_amount: coins,
        p_note: note || '',
      });

      if (error) throw error;

      if (data && data.success === false) {
        const errorKey = data.error;
        const knownKeys = [
          'insufficient_recharge_balance',
          'not_a_recharge_agent',
          'client_not_found',
          'amount_must_be_positive',
          'not_authenticated',
        ];
        const errorMessage = knownKeys.includes(errorKey)
          ? t(`s4.agency.agentPanel.rpcErrors.${errorKey}`)
          : errorKey
            ? t('s4.agency.agentPanel.rpcErrors.genericWithCode', { code: errorKey })
            : t('s4.agency.agentPanel.rpcErrors.transactionFailed');

        throw new Error(errorMessage);
      }

      toast({
        title: t('s4.agency.agentPanel.toasts.coinsSentTitle'),
        description: t('s4.agency.agentPanel.toasts.coinsSentDesc', {
          coins: coins.toLocaleString(locale),
          clientId,
        }),
        className: 'bg-green-50 border-green-200 text-green-800',
      });

      setCoinsAmount('');
      setNote('');
      setClientId('');
      setProfilePreview(null);

      await Promise.all([fetchAgentBalance(), fetchTransfers()]);
    } catch (err) {
      console.error('Transaction error:', err);
      toast({
        title: t('s4.agency.agentPanel.toasts.txFailedTitle'),
        description: err.message || t('s4.agency.agentPanel.toasts.txFailedFallback'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const previewBuyerCap = useMemo(
    () => computeSafeOrderCapPreview(agentBalance, maxSingleOrderCapInput || null),
    [agentBalance, maxSingleOrderCapInput]
  );

  const activeEscrowCount = useMemo(
    () =>
      escrowOrders.filter((o) => o.status === 'held' || o.status === 'payment_submitted').length,
    [escrowOrders]
  );

  const filteredEscrowOrders = useMemo(() => {
    if (escrowFilter === 'active') {
      return escrowOrders.filter(
        (o) => o.status === 'held' || o.status === 'payment_submitted' || o.status === 'disputed'
      );
    }
    if (escrowFilter === 'disputed') {
      return escrowOrders.filter((o) => o.status === 'disputed');
    }
    if (escrowFilter === 'completed') {
      return escrowOrders.filter((o) =>
        ['released', 'cancelled', 'expired', 'resolved_buyer', 'resolved_agent'].includes(o.status)
      );
    }
    return escrowOrders;
  }, [escrowOrders, escrowFilter]);

  if (loading) {
    return (
      <div
        dir={i18n.dir()}
        className={
          embedded
            ? 'py-12 flex flex-col items-center justify-center p-4'
            : 'min-h-screen bg-gray-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4'
        }
      >
        <Loader2 className="w-8 h-8 animate-spin text-purple-600 mb-2" />
        <p className="text-gray-500 dark:text-slate-400">{t('s4.agency.agentPanel.loadingPanel')}</p>
      </div>
    );
  }

  if (errorCode) {
    return (
      <div
        dir={i18n.dir()}
        className={
          embedded
            ? 'py-10 flex flex-col items-center justify-center p-4'
            : 'min-h-screen bg-gray-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4'
        }
      >
        <div className="bg-white dark:bg-slate-900 p-8 rounded-2xl shadow-sm border border-red-100 dark:border-red-900/50 text-center max-w-md">
          <div className="w-16 h-16 bg-red-50 dark:bg-red-950/50 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-xl font-bold text-gray-900 dark:text-slate-100 mb-2">
            {t('s4.agency.agentPanel.accessDenied')}
          </h2>
          <p className="text-gray-600 dark:text-slate-300 mb-6">
            {t(`s4.agency.agentPanel.errors.${errorCode}`)}
          </p>
          {!embedded && (
            <Button onClick={() => navigate('/profile')} className="w-full">
              {t('s4.agency.agentPanel.returnToProfile')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div dir={i18n.dir()} className={embedded ? 'space-y-4' : 'min-h-screen bg-gray-50 dark:bg-slate-950 pb-20'}>
      {embedded ? (
        <div className="rounded-2xl border border-emerald-200/80 bg-white dark:bg-slate-900 dark:border-slate-800 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-slate-100">
            {t('s4.agency.agentPanel.title')}
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="default"
              size="sm"
              onClick={() => navigate('/recharge-agent/buy')}
              className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{t('s4.agency.agentPanel.buyCoins')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/recharge-agent/activity')}
              className="text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1.5"
            >
              <History className="w-4 h-4" />
              <span>{t('s4.agency.agentPanel.activity')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/recharge-agent/withdrawals')}
              className="text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1.5 relative"
            >
              <span className="hidden sm:inline">{t('s4.agency.agentPanel.assigned')}</span>
              <span>{t('s4.agency.agentPanel.withdrawals')}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
              {pendingSplitsCount > 0 && (
                <span className="absolute -top-2 -end-2 bg-red-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-full min-w-[18px] text-center shadow-md animate-pulse">
                  {pendingSplitsCount.toLocaleString(locale)}
                </span>
              )}
            </Button>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10 px-4 py-3 flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate('/profile')}
              aria-label={t('s4.agency.agentPanel.backAria')}
              className="-ms-2 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full"
            >
              <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
            </Button>
            <h1 className="text-lg sm:text-xl font-bold text-gray-900 dark:text-slate-100">
              {t('s4.agency.agentPanel.title')}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="default"
              size="sm"
              onClick={() => navigate('/recharge-agent/buy')}
              className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{t('s4.agency.agentPanel.buyCoins')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/recharge-agent/activity')}
              className="text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1.5"
            >
              <History className="w-4 h-4" />
              <span>{t('s4.agency.agentPanel.activity')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/recharge-agent/withdrawals')}
              className="text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1.5 relative"
            >
              <span className="hidden sm:inline">{t('s4.agency.agentPanel.assigned')}</span>
              <span>{t('s4.agency.agentPanel.withdrawals')}</span>
              <ArrowRight className="w-4 h-4 rtl:rotate-180" />
              {pendingSplitsCount > 0 && (
                <span className="absolute -top-2 -end-2 bg-red-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-full min-w-[18px] text-center shadow-md animate-pulse">
                  {pendingSplitsCount.toLocaleString(locale)}
                </span>
              )}
            </Button>
          </div>
        </div>
      )}

      <div className={embedded ? 'space-y-5' : 'max-w-3xl mx-auto px-4 py-6 space-y-6'}>
        {heldDeposit && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-emerald-900 dark:text-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {t('partnerOffer.depositHeldPill', 'Refundable Security Deposit Held')}:{' '}
                <strong dir="ltr">${Number(heldDeposit.net_deposit_usd || 0).toFixed(2)} USD</strong>
              </span>
            </div>
            <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300" dir="ltr">
              {t('partnerOffer.depositHeldRef', 'Ref')}: {heldDeposit.reference_code}
            </span>
          </div>
        )}
        {pendingSplitsCount > 0 && (
          <div className="rounded-2xl border-2 border-red-300 bg-red-50 dark:bg-red-950/40 dark:border-red-800 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="flex items-start gap-3 min-w-0">
              <div className="h-9 w-9 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0 animate-pulse">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-red-900 dark:text-red-200">
                  {String(locale).toLowerCase().startsWith('ar')
                    ? `لديك ${pendingSplitsCount} طلب صرف أرباح محوّل من الإدارة بانتظار التنفيذ`
                    : `You have ${pendingSplitsCount} approved payout request(s) awaiting execution`}
                </p>
                <p className="text-xs text-red-700 dark:text-red-300 mt-0.5">
                  {String(locale).toLowerCase().startsWith('ar')
                    ? 'افتح صفحة طلبات السحب للاطلاع على كشف الصرف المجمّع ورفع إثبات التحويل.'
                    : 'Open Withdrawals to view the consolidated manifest and upload payment proof.'}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              onClick={() => navigate('/recharge-agent/withdrawals')}
              className="bg-red-600 hover:bg-red-700 text-white font-bold shrink-0"
            >
              {String(locale).toLowerCase().startsWith('ar') ? 'عرض الطلبات الآن' : 'Open Payouts Now'}
            </Button>
          </div>
        )}
        {/* Agent Balance Card */}
        <Card className="bg-gradient-to-br from-indigo-900 to-purple-800 text-white border-none shadow-lg relative overflow-hidden">
          <div className="absolute top-0 end-0 p-8 opacity-10">
            <Coins size={120} />
          </div>
          <CardContent className="p-6 relative z-10">
            <div className="flex items-center gap-4 mb-6">
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-sm border-2 border-white/30 flex items-center justify-center text-2xl overflow-hidden">
                <img
                  src={user.avatar_url || DEFAULT_AVATAR}
                  alt={user.name}
                  className="w-full h-full rounded-full object-cover"
                />
              </div>
              <div>
                <h2 className="text-xl font-bold">{agentInfo.name}</h2>
                <p className="text-indigo-200 text-sm flex items-center gap-2">
                  {t('s4.agency.agentPanel.agentIdLabel', { id: user.profile_id })}
                </p>
                <div className="flex items-center gap-2 mt-1 text-xs text-indigo-200">
                  <span className="bg-white/20 px-2 py-0.5 rounded">{agentInfo.country_code}</span>
                  <span>{agentInfo.contact_info}</span>
                </div>
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/20 flex justify-between items-center gap-3">
              <div>
                <div className="flex items-center gap-2 text-indigo-200 text-xs font-medium uppercase tracking-wider mb-1">
                  <Wallet className="w-3 h-3" />
                  {t('s4.agency.agentPanel.availableRechargeBalance')}
                </div>
                <div className="flex items-baseline gap-1">
                  {balanceLoading ? (
                    <Loader2 className="w-6 h-6 animate-spin text-white/70" />
                  ) : (
                    <p className="text-3xl font-bold" dir="ltr">
                      {(agentBalance || 0).toLocaleString(locale)}
                    </p>
                  )}
                  <span className="text-lg font-normal opacity-80">
                    {t('s4.agency.agentPanel.coinsLabel')}
                  </span>
                </div>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/recharge-agent/buy')}
                className="bg-white text-indigo-900 hover:bg-indigo-50 font-semibold shrink-0"
              >
                {t('s4.agency.agentPanel.topUp')}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Agent Availability & Push Alert Control Card */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md">
          <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-lg flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  {t('phase21.agent.availability_card_title', {
                    defaultValue: 'Availability & Trust Shield Controls',
                  })}
                </CardTitle>
                <CardDescription className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">
                  {t('phase21.agent.availability_card_desc', {
                    defaultValue:
                      'Control when buyers can place 20-minute escrow orders and receive instant browser/mobile alerts.',
                  })}
                </CardDescription>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                <Lock className="w-3 h-3" />
                {t('phase21.agent.buyer_cap_preview', {
                  defaultValue: 'Public Max Cap: {{cap}} Coins',
                  cap: previewBuyerCap.toLocaleString(locale),
                })}
              </span>
            </div>
          </CardHeader>

          <CardContent className="pt-5 space-y-5">
            {/* 3-Button Availability Toggle */}
            <div className="space-y-2">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                {t('phase21.agent.live_status_label', { defaultValue: 'Live Availability Status' })}
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {AVAILABILITY_OPTIONS.map((opt) => {
                  const selected = availabilityStatus === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={savingAvailability}
                      onClick={() => {
                        if (opt.id !== availabilityStatus) {
                          setPendingStatusChange(opt.id);
                        }
                      }}
                      className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-all ${
                        selected
                          ? opt.activeClass
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${selected ? 'bg-white' : opt.dot}`} />
                      <span>{t(opt.key, { defaultValue: opt.fallback })}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 text-xs pt-1 text-slate-600 dark:text-slate-400">
                {availabilityStatus === 'active_now' ? (
                  <>
                    <Bell className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>
                      {notificationPermission === 'granted'
                        ? t('phase21.agent.alerts_granted', {
                            defaultValue: 'Browser/mobile push alerts are active for new escrow orders.',
                          })
                        : notificationPermission === 'denied'
                          ? t('phase21.agent.alerts_blocked', {
                              defaultValue:
                                'Browser notifications are blocked in site settings; in-app live alerts remain active.',
                            })
                          : t('phase21.agent.alerts_ready', {
                              defaultValue: 'Live in-app alerts active while Active Now.',
                            })}
                    </span>
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>
                      {availabilityStatus === 'offline'
                        ? t('phase21.agent.alerts_muted_offline', {
                            defaultValue: 'New escrow holds and push alerts are muted while Offline.',
                          })
                        : t('phase21.agent.alerts_muted_away', {
                            defaultValue: 'Push alerts are muted while Available Soon; switch to Active Now to enable.',
                          })}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Payment Instructions & Max Single Order Cap */}
            <form onSubmit={handleSaveEscrowSettings} className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1.5">
                <Label htmlFor="agent-payment-instructions" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {t('phase21.agent.payment_instructions_label', {
                    defaultValue: 'Payment Instructions Shown After Escrow Lock',
                  })}
                </Label>
                <Textarea
                  id="agent-payment-instructions"
                  value={paymentInstructionsInput}
                  onChange={(e) => setPaymentInstructionsInput(e.target.value.slice(0, 600))}
                  placeholder={t('phase21.agent.payment_instructions_placeholder', {
                    defaultValue: 'e.g. Local bank / mobile wallet details and what reference to include...',
                  })}
                  className="min-h-[84px] bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="agent-max-cap" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    {t('phase21.agent.max_cap_label', {
                      defaultValue: 'Optional Max Single-Order Cap (1,000 – 250,000)',
                    })}
                  </Label>
                  <Input
                    id="agent-max-cap"
                    type="number"
                    min={1000}
                    max={250000}
                    step={500}
                    dir="ltr"
                    value={maxSingleOrderCapInput}
                    onChange={(e) => setMaxSingleOrderCapInput(e.target.value)}
                    placeholder={t('phase21.agent.max_cap_placeholder', {
                      defaultValue: 'Leave blank for auto stepped cap',
                    })}
                    className="bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={savingAvailability}
                  className="h-10 bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white font-bold"
                >
                  {savingAvailability ? (
                    <Loader2 className="w-4 h-4 animate-spin me-1.5" />
                  ) : (
                    <Save className="w-4 h-4 me-1.5" />
                  )}
                  {t('phase21.agent.save_settings_btn', { defaultValue: 'Save Escrow Settings' })}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Protected Escrow Orders Queue */}
        <Card className="border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md">
          <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <Clock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                  {t('phase21.agent.escrow_queue_title', {
                    defaultValue: 'Protected Escrow Orders Queue',
                  })}
                  {activeEscrowCount > 0 && (
                    <span className="rounded-full bg-amber-500 text-slate-950 text-xs font-black px-2 py-0.5">
                      {activeEscrowCount.toLocaleString(locale)}
                    </span>
                  )}
                </CardTitle>
                <CardDescription className="text-xs mt-0.5 text-slate-500 dark:text-slate-400">
                  {t('phase21.agent.escrow_queue_desc', {
                    defaultValue: 'Verify buyer payment receipts and release held Coins instantly.',
                  })}
                </CardDescription>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchEscrowOrders}
                disabled={escrowLoading}
                className="h-8 text-xs"
              >
                <RefreshCcw className={`w-3.5 h-3.5 me-1.5 ${escrowLoading ? 'animate-spin' : ''}`} />
                {t('s4.agency.agentPanel.refresh')}
              </Button>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-3">
              {[
                { id: 'active', label: t('phase21.agent.filters.active', { defaultValue: 'Action Needed' }) },
                { id: 'disputed', label: t('phase21.agent.filters.disputed', { defaultValue: 'Disputed' }) },
                { id: 'completed', label: t('phase21.agent.filters.completed', { defaultValue: 'History' }) },
                { id: 'all', label: t('phase21.agent.filters.all', { defaultValue: 'All' }) },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEscrowFilter(tab.id)}
                  className={`px-3 py-1 rounded-full text-xs font-bold transition-colors ${
                    escrowFilter === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="pt-5">
            {escrowLoading && escrowOrders.length === 0 ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              </div>
            ) : filteredEscrowOrders.length === 0 ? (
              <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">
                {t('phase21.agent.no_escrow_orders', {
                  defaultValue: 'No escrow orders in this filter.',
                })}
              </p>
            ) : (
              <div className="space-y-4">
                {filteredEscrowOrders.map((ord) => {
                  const secLeft =
                    ord.status === 'held' && ord.hold_expires_at
                      ? getSecondsUntil(ord.hold_expires_at)
                      : 0;
                  const canAct = ord.status === 'held' || ord.status === 'payment_submitted';
                  const isHeldActive = ord.status === 'held' && secLeft > 0;
                  void nowTick;

                  return (
                    <div
                      key={ord.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-black text-slate-900 dark:text-slate-100" dir="ltr">
                              #{ord.order_code}
                            </span>
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                                ORDER_STATUS_BADGE_MAP[ord.status] || ORDER_STATUS_BADGE_MAP.held
                              }`}
                            >
                              {t(`phase21.escrow.statuses.${ord.status}`, {
                                defaultValue: String(ord.status || '').replace('_', ' '),
                              })}
                            </span>
                            {ord.status === 'held' && (
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-mono font-black ${
                                  isHeldActive
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                }`}
                                dir="ltr"
                              >
                                <Clock className="w-3 h-3" />
                                {formatEscrowCountdown(secLeft)}
                              </span>
                            )}
                          </div>

                          <p className="text-xs text-slate-700 dark:text-slate-300">
                            {t('phase21.agent.buyer_line', {
                              defaultValue: 'Buyer: {{name}} (#{{id}})',
                              name: ord.buyer?.name || 'Member',
                              id: ord.buyer?.profile_id || '—',
                            })}
                            {ord.recipient?.profile_id &&
                              ord.recipient.profile_id !== ord.buyer?.profile_id && (
                                <span className="ms-2 text-indigo-600 dark:text-indigo-400 font-semibold">
                                  {t('phase21.agent.recipient_line', {
                                    defaultValue: 'Recipient #{{id}}',
                                    id: ord.recipient.profile_id,
                                  })}
                                </span>
                              )}
                          </p>
                        </div>

                        <div className="text-end shrink-0" dir="ltr">
                          <div className="text-base font-black text-slate-900 dark:text-slate-100 flex items-center justify-end gap-1">
                            <Coins className="w-4 h-4 text-amber-500" />
                            {Number(ord.coins_amount || 0).toLocaleString(locale)}
                          </div>
                          <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                            ${Number(ord.estimated_usd || 0).toFixed(2)} USD
                          </div>
                        </div>
                      </div>

                      {(ord.payment_reference || ord.payment_proof_url || ord.buyer_note) && (
                        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 space-y-1.5 text-xs">
                          {ord.payment_reference && (
                            <div>
                              <span className="font-bold text-slate-500 dark:text-slate-400">
                                {t('phase21.agent.payment_ref', { defaultValue: 'Payment Ref:' })}{' '}
                              </span>
                              <span className="font-mono font-bold text-slate-900 dark:text-slate-100" dir="ltr">
                                {ord.payment_reference}
                              </span>
                            </div>
                          )}
                          {ord.payment_proof_url && (
                            <div>
                              <a
                                href={ord.payment_proof_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                {t('phase21.agent.open_receipt_proof', {
                                  defaultValue: 'Open Buyer Receipt Proof',
                                })}
                              </a>
                            </div>
                          )}
                          {ord.buyer_note && (
                            <p className="text-slate-600 dark:text-slate-300 italic">
                              &ldquo;{ord.buyer_note}&rdquo;
                            </p>
                          )}
                        </div>
                      )}

                      {ord.dispute_reason && (
                        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{ord.dispute_reason}</span>
                        </div>
                      )}

                      {canAct && (
                        <div className="space-y-2 pt-1">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <Input
                              value={releaseNotes[ord.id] || ''}
                              onChange={(e) =>
                                setReleaseNotes((prev) => ({
                                  ...prev,
                                  [ord.id]: e.target.value,
                                }))
                              }
                              placeholder={t('phase21.agent.release_note_placeholder', {
                                defaultValue: 'Optional release note...',
                              })}
                              className="h-9 text-xs bg-white dark:bg-slate-900 flex-1"
                            />
                            <Button
                              type="button"
                              size="sm"
                              disabled={releasingOrderId === ord.id}
                              onClick={() => handleReleaseEscrowOrder(ord)}
                              className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shrink-0"
                            >
                              {releasingOrderId === ord.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5 me-1.5" />
                              )}
                              {t('phase21.agent.release_coins_btn', {
                                defaultValue: 'Release Coins Now',
                              })}
                            </Button>

                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setDisputingOrderId(disputingOrderId === ord.id ? null : ord.id);
                                setDisputeReason('');
                              }}
                              className="h-9 text-xs font-bold text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800 shrink-0"
                            >
                              <Flag className="w-3.5 h-3.5 me-1.5" />
                              {t('phase21.agent.flag_dispute_btn', { defaultValue: 'Flag Dispute' })}
                            </Button>
                          </div>

                          {disputingOrderId === ord.id && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                              <Input
                                value={disputeReason}
                                onChange={(e) => setDisputeReason(e.target.value)}
                                placeholder={t('phase21.agent.dispute_reason_placeholder', {
                                  defaultValue: 'Explain dispute reason for Admin HQ (min 4 chars)...',
                                })}
                                className="h-9 text-xs bg-white dark:bg-slate-900 flex-1"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={submittingDispute || disputeReason.trim().length < 4}
                                onClick={() => handleFlagDispute(ord.id)}
                                className="h-9 text-xs font-bold shrink-0"
                              >
                                {submittingDispute && (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                                )}
                                {t('phase21.agent.submit_dispute_btn', {
                                  defaultValue: 'Submit Dispute',
                                })}
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Direct Coin Send Form */}
        <Card className="border-indigo-100 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-md">
          <CardHeader className="pb-4 border-b border-gray-50 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-800/40 rounded-t-xl">
            <CardTitle className="text-lg flex items-center gap-2 text-slate-900 dark:text-slate-100">
              <Send className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {t('s4.agency.agentPanel.sendCoinsTitle')}
            </CardTitle>
            <CardDescription>{t('s4.agency.agentPanel.sendCoinsSubtitle')}</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 space-y-4">
            <form onSubmit={handleSendCoins} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="clientId" className="text-gray-700 dark:text-slate-300 font-medium">
                    {t('s4.agency.agentPanel.clientProfileIdLabel')}
                  </Label>
                  <div className="relative">
                    <User className="absolute start-3 top-3 h-4 w-4 text-gray-400" />
                    <Input
                      id="clientId"
                      type="number"
                      placeholder={t('s4.agency.agentPanel.clientProfileIdPlaceholder')}
                      className="ps-9 bg-gray-50 dark:bg-slate-950 border-gray-200 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 transition-colors"
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      required
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="min-h-[20px]">
                    {previewLoading && (
                      <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-2 flex items-center gap-1 animate-pulse">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        {t('s4.agency.agentPanel.searching')}
                      </p>
                    )}

                    {previewErrorCode && (
                      <p className="text-xs text-red-500 mt-2 font-medium flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        {t(`s4.agency.agentPanel.preview.${previewErrorCode}`)}
                      </p>
                    )}

                    {profilePreview && !previewLoading && (
                      <div className="flex items-center gap-3 p-3 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 rounded-lg mt-2 animate-in fade-in slide-in-from-top-1">
                        <img
                          src={profilePreview.avatar_url || DEFAULT_AVATAR}
                          alt={profilePreview.name}
                          className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-gray-900 dark:text-slate-100 truncate">
                            {profilePreview.name}
                          </p>
                          <p className="text-xs text-indigo-600 dark:text-indigo-300 flex items-center gap-1">
                            {t('s4.agency.agentPanel.idValue', { id: profilePreview.profile_id })}
                            {profilePreview.country && (
                              <span className="text-gray-400">• {profilePreview.country}</span>
                            )}
                          </p>
                        </div>
                        <div className="ms-auto">
                          <CheckCircle2 className="w-5 h-5 text-green-500" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="amount" className="text-gray-700 dark:text-slate-300 font-medium">
                    {t('s4.agency.agentPanel.amountCoinsLabel')}
                  </Label>
                  <div className="relative">
                    <Coins className="absolute start-3 top-3 h-4 w-4 text-amber-500" />
                    <Input
                      id="amount"
                      type="number"
                      placeholder={t('s4.agency.agentPanel.amountPlaceholder')}
                      className="ps-9 bg-gray-50 dark:bg-slate-950 border-gray-200 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 transition-colors font-semibold text-gray-900 dark:text-slate-100"
                      value={coinsAmount}
                      onChange={(e) => setCoinsAmount(e.target.value)}
                      min="1"
                      required
                      disabled={isSubmitting}
                    />
                  </div>
                  {agentBalance > 0 && (
                    <p className="text-xs text-gray-500 dark:text-slate-400 text-end">
                      {t('s4.agency.agentPanel.maxBalance', {
                        max: agentBalance.toLocaleString(locale),
                      })}
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="note" className="text-gray-700 dark:text-slate-300 font-medium">
                  {t('s4.agency.agentPanel.noteLabel')}
                </Label>
                <Textarea
                  id="note"
                  placeholder={t('s4.agency.agentPanel.notePlaceholder')}
                  className="bg-gray-50 dark:bg-slate-950 border-gray-200 dark:border-slate-700 focus:bg-white dark:focus:bg-slate-900 min-h-[80px]"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <Button
                type="submit"
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-semibold h-12 shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={
                  isSubmitting || !profilePreview || !coinsAmount || parseInt(coinsAmount, 10) <= 0
                }
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="me-2 h-4 w-4 animate-spin" />
                    {t('s4.agency.agentPanel.processingTransfer')}
                  </>
                ) : (
                  <>
                    {t('s4.agency.agentPanel.confirmAndSend')}
                    <Send className="ms-2 w-4 h-4" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Recent Direct Transfers */}
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-lg font-bold text-gray-900 dark:text-slate-100 flex items-center gap-2">
              <History className="w-5 h-5 text-gray-500 dark:text-slate-400" />
              {t('s4.agency.agentPanel.recentTransfers')}
            </h3>
            <Button variant="ghost" size="sm" onClick={fetchTransfers} className="text-xs h-8">
              <RefreshCcw className={`w-3 h-3 me-1 ${loadingHistory ? 'animate-spin' : ''}`} />
              {t('s4.agency.agentPanel.refresh')}
            </Button>
          </div>

          {loadingHistory && recentTransfers.length === 0 ? (
            <div className="text-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-500 mx-auto" />
            </div>
          ) : recentTransfers.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl p-8 text-center border border-gray-100 dark:border-slate-800 shadow-sm">
              <div className="w-12 h-12 bg-gray-50 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-3">
                <History className="w-6 h-6 text-gray-300 dark:text-slate-600" />
              </div>
              <p className="text-gray-500 dark:text-slate-400 font-medium">
                {t('s4.agency.agentPanel.noRecentTransfers')}
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-gray-200 dark:border-slate-800 shadow-sm divide-y divide-gray-100 dark:divide-slate-800 overflow-hidden">
              {recentTransfers.map((tx) => (
                <div
                  key={tx.id}
                  className="p-4 hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <img
                      src={tx.client_avatar_url || DEFAULT_AVATAR}
                      alt={tx.client_name || 'Client'}
                      className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0 mt-0.5"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900 dark:text-slate-100 truncate">
                        {tx.client_name ? (
                          <>
                            {tx.client_name}{' '}
                            <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400" dir="ltr">
                              #{tx.client_profile_id}
                            </span>
                          </>
                        ) : (
                          <>
                            {t('s4.agency.agentPanel.sentToId')}{' '}
                            <span className="font-mono text-indigo-600 dark:text-indigo-400" dir="ltr">
                              {tx.client_profile_id}
                            </span>
                          </>
                        )}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        {formatRelativeTime(tx.created_at, locale)}
                        {tx.created_at ? (
                          <>
                            {' • '}
                            <span dir="ltr">
                              {new Date(tx.created_at).toLocaleString(locale, {
                                year: 'numeric',
                                month: '2-digit',
                                day: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </>
                        ) : null}
                      </p>
                      {tx.note && (
                        <p className="text-xs text-gray-600 dark:text-slate-300 mt-1 italic break-words">
                          &ldquo;{tx.note}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 ps-10 sm:ps-0">
                    <span className="text-lg font-bold text-gray-900 dark:text-slate-100">
                      -{Number(tx.amount || 0).toLocaleString(locale)}
                    </span>
                    <Coins className="w-4 h-4 text-amber-500 fill-amber-500" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Dialog for Availability Status Change */}
      <Dialog
        open={Boolean(pendingStatusChange)}
        onOpenChange={(open) => {
          if (!open && !savingAvailability) setPendingStatusChange(null);
        }}
      >
        <DialogContent dir={i18n.dir()} className="sm:max-w-md dark:bg-slate-900 dark:border-slate-800">
          {(() => {
            const isAr = String(locale).toLowerCase().startsWith('ar');
            const currentOpt = AVAILABILITY_OPTIONS.find((o) => o.id === availabilityStatus);
            const targetOpt = AVAILABILITY_OPTIONS.find((o) => o.id === pendingStatusChange);
            const explainText =
              pendingStatusChange === 'active_now'
                ? isAr
                  ? 'سيتم إظهارك كنشط للمشترين وإتاحة طلبات الضمان المحمية لمدة 20 دقيقة مع تفعيل التنبيهات الفورية.'
                  : 'Buyers will see you as Active Now, can place 20-minute protected escrow orders, and live push alerts will be enabled.'
                : pendingStatusChange === 'away_soon'
                  ? isAr
                    ? 'سيتم إيقاف التنبيهات الفورية مؤقتاً وإظهار حالتك للمشترين كـ «متاح قريباً».'
                    : 'Live push alerts will be muted temporarily and buyers will see your status as Available Soon.'
                  : isAr
                    ? 'سيتم إيقاف استقبال طلبات الضمان الجديدة وكتم التنبيهات الفورية حتى تعود إلى وضع «نشط الآن».'
                    : 'New escrow holds and live push alerts will be muted until you switch back to Active Now.';

            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-slate-100">
                    <ShieldCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    {isAr ? 'تأكيد تغيير حالة التوافر' : 'Confirm Availability Change'}
                  </DialogTitle>
                  <DialogDescription className="dark:text-slate-400">
                    {explainText}
                  </DialogDescription>
                </DialogHeader>

                <div className="flex items-center justify-center gap-3 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs font-bold">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-1 text-slate-700 dark:text-slate-200">
                    <span className={`w-2 h-2 rounded-full ${currentOpt?.dot || 'bg-slate-400'}`} />
                    {currentOpt ? t(currentOpt.key, { defaultValue: currentOpt.fallback }) : availabilityStatus}
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400 rtl:rotate-180 shrink-0" />
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${
                      targetOpt?.activeClass || 'bg-slate-800 text-white border-slate-800'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-white" />
                    {targetOpt ? t(targetOpt.key, { defaultValue: targetOpt.fallback }) : pendingStatusChange}
                  </span>
                </div>

                <DialogFooter className="gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={savingAvailability}
                    onClick={() => setPendingStatusChange(null)}
                  >
                    {isAr ? 'إلغاء' : 'Cancel'}
                  </Button>
                  <Button
                    type="button"
                    disabled={savingAvailability}
                    onClick={handleConfirmAvailabilityChange}
                    className={
                      pendingStatusChange === 'active_now'
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold'
                        : pendingStatusChange === 'away_soon'
                          ? 'bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold'
                          : 'bg-slate-800 hover:bg-slate-900 text-white font-bold dark:bg-slate-200 dark:text-slate-950'
                    }
                  >
                    {savingAvailability ? (
                      <Loader2 className="w-4 h-4 animate-spin me-1.5" />
                    ) : null}
                    {isAr ? 'تأكيد التغيير' : 'Confirm Change'}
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
