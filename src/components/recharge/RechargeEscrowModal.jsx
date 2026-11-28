import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  ExternalLink,
  Flag,
  Gift,
  Loader2,
  Lock,
  MessageCircle,
  Receipt,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  ESCROW_COINS_PER_USD,
  ESCROW_MIN_COINS,
  SAFE_ORDER_CAP_TIERS,
  cancelRechargeEscrowOrder,
  createRechargeEscrowOrder,
  disputeRechargeEscrowOrder,
  formatEscrowCountdown,
  formatEscrowError,
  getSecondsUntil,
  submitRechargeEscrowProof,
  uploadRechargeEscrowReceipt,
} from '@/lib/rechargeEscrowService';

const STATUS_BADGE_MAP = {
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

export default function RechargeEscrowModal({
  open,
  onOpenChange,
  agent = null,
  existingOrder = null,
  onOrderChanged = null,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeOrder, setActiveOrder] = useState(existingOrder || null);

  // Step 1 form state
  const maxOrderCoins = Math.max(0, Number(agent?.max_order_coins || 0));
  const [coinsInput, setCoinsInput] = useState('5000');
  const [recipientProfileId, setRecipientProfileId] = useState('');
  const [buyerNote, setBuyerNote] = useState('');
  const [creatingHold, setCreatingHold] = useState(false);

  // Step 2 form state
  const [paymentReference, setPaymentReference] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [step2Note, setStep2Note] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [submittingProof, setSubmittingProof] = useState(false);
  const [cancellingHold, setCancellingHold] = useState(false);

  // Dispute form state
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Sync modal state when opened or target changes
  useEffect(() => {
    if (!open) return;
    if (existingOrder) {
      setActiveOrder(existingOrder);
      setPaymentReference(existingOrder.payment_reference || '');
      setProofUrl(existingOrder.payment_proof_url || '');
      setStep2Note(existingOrder.buyer_note || '');
      setSecondsLeft(
        existingOrder.hold_expires_at
          ? getSecondsUntil(existingOrder.hold_expires_at)
          : Number(existingOrder.seconds_remaining || 0)
      );
    } else {
      setActiveOrder(null);
      const cap = Math.max(0, Number(agent?.max_order_coins || 0));
      const initialCoins = cap >= 5000 ? 5000 : cap >= 1000 ? cap : 1000;
      setCoinsInput(String(initialCoins));
      setRecipientProfileId('');
      setBuyerNote('');
      setPaymentReference('');
      setProofUrl('');
      setStep2Note('');
      setSecondsLeft(0);
    }
    setShowDisputeForm(false);
    setDisputeReason('');
    setCopiedCode(false);
  }, [open, existingOrder, agent?.id, agent?.max_order_coins]);

  // Keep synced if parent passes updated existingOrder from realtime refresh
  useEffect(() => {
    if (!open || !existingOrder?.id) return;
    setActiveOrder((prev) => {
      if (!prev || prev.id === existingOrder.id) return existingOrder;
      return prev;
    });
  }, [open, existingOrder]);

  // Live 1s countdown timer for active hold
  useEffect(() => {
    if (!open || !activeOrder?.hold_expires_at) return undefined;
    const syncTimer = () => {
      setSecondsLeft(getSecondsUntil(activeOrder.hold_expires_at));
    };
    syncTimer();
    const id = setInterval(syncTimer, 1000);
    return () => clearInterval(id);
  }, [open, activeOrder?.id, activeOrder?.hold_expires_at, activeOrder?.status]);

  const parsedCoins = useMemo(() => {
    const num = parseInt(String(coinsInput || '').replace(/[^\d]/g, ''), 10);
    return Number.isFinite(num) ? num : 0;
  }, [coinsInput]);

  const estimatedUsd = useMemo(
    () => (parsedCoins > 0 ? parsedCoins / ESCROW_COINS_PER_USD : 0),
    [parsedCoins]
  );

  const presetChips = useMemo(
    () =>
      [...SAFE_ORDER_CAP_TIERS]
        .reverse()
        .filter((amt) => amt >= ESCROW_MIN_COINS && (maxOrderCoins <= 0 || amt <= maxOrderCoins)),
    [maxOrderCoins]
  );

  const isStep1Valid =
    Boolean(agent?.id) &&
    maxOrderCoins >= ESCROW_MIN_COINS &&
    parsedCoins >= ESCROW_MIN_COINS &&
    parsedCoins <= maxOrderCoins;

  const isHeld = activeOrder?.status === 'held';
  const isPaymentSubmitted = activeOrder?.status === 'payment_submitted';
  const isHoldExpired = isHeld && secondsLeft <= 0;
  const canSubmitProof = (isHeld && !isHoldExpired) || isPaymentSubmitted;
  const canCancel = isHeld && !isHoldExpired;
  const canDispute = isHeld || isPaymentSubmitted;

  const agentName = activeOrder?.agent_name || agent?.name || t('phase21.escrow.agent_fallback', { defaultValue: 'Verified Agent' });
  const agentContact = activeOrder?.agent_contact || agent?.contact_info || '';
  const agentInstructions = activeOrder?.agent_payment_instructions || agent?.payment_instructions || '';
  const agentUserId = agent?.user_id || null;

  const handleCopyOrderCode = async () => {
    if (!activeOrder?.order_code) return;
    try {
      await navigator.clipboard.writeText(activeOrder.order_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      /* ignore clipboard error */
    }
  };

  const handleCreateHold = async (e) => {
    e.preventDefault();
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    if (!isStep1Valid) return;

    setCreatingHold(true);
    try {
      const res = await createRechargeEscrowOrder({
        agentId: agent.id,
        coinsAmount: parsedCoins,
        recipientProfileId: recipientProfileId.trim() || null,
        buyerNote: buyerNote.trim() || null,
      });

      const createdOrder = {
        id: res.order_id,
        order_code: res.order_code,
        agent_id: agent.id,
        agent_name: agent.name,
        agent_contact: agent.contact_info,
        agent_payment_instructions: agent.payment_instructions,
        agent_availability: agent.availability_status,
        coins_amount: Number(res.coins_amount || parsedCoins),
        estimated_usd: Number(res.estimated_usd || estimatedUsd),
        status: 'held',
        hold_expires_at: res.hold_expires_at,
        buyer_note: buyerNote.trim() || null,
        recipient: recipientProfileId.trim()
          ? { profile_id: Number(recipientProfileId.trim()) }
          : null,
      };

      setActiveOrder(createdOrder);
      setStep2Note(buyerNote.trim());
      setSecondsLeft(getSecondsUntil(res.hold_expires_at));

      toast({
        title: t('phase21.escrow.toasts.hold_created_title', {
          defaultValue: '20-Minute Escrow Hold Confirmed',
        }),
        description: t('phase21.escrow.toasts.hold_created_desc', {
          defaultValue: 'Order #{{code}} reserved {{coins}} Coins. You can now safely pay the agent.',
          code: res.order_code,
          coins: Number(res.coins_amount || parsedCoins).toLocaleString(locale),
        }),
      });

      onOrderChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.escrow.toasts.error_title', { defaultValue: 'Escrow Action Failed' }),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setCreatingHold(false);
    }
  };

  const handleUploadReceiptFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;

    setUploadingReceipt(true);
    try {
      const { publicUrl } = await uploadRechargeEscrowReceipt(user.id, file);
      setProofUrl(publicUrl);
      toast({
        title: t('phase21.escrow.toasts.receipt_uploaded_title', {
          defaultValue: 'Receipt Uploaded',
        }),
        description: t('phase21.escrow.toasts.receipt_uploaded_desc', {
          defaultValue: 'Receipt image attached. Click "I Have Paid (Submit Proof)" to notify the agent.',
        }),
      });
    } catch (err) {
      toast({
        title: t('phase21.escrow.toasts.upload_failed_title', { defaultValue: 'Receipt Upload Failed' }),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSubmitProof = async (e) => {
    e.preventDefault();
    if (!activeOrder?.id || !canSubmitProof) return;

    if (!paymentReference.trim() && !proofUrl.trim()) {
      toast({
        title: t('phase21.escrow.toasts.proof_needed_title', {
          defaultValue: 'Payment Proof Required',
        }),
        description: t('phase21.escrow.toasts.proof_needed_desc', {
          defaultValue: 'Enter a transfer reference number or upload/paste a receipt image URL.',
        }),
        variant: 'destructive',
      });
      return;
    }

    setSubmittingProof(true);
    try {
      await submitRechargeEscrowProof({
        orderId: activeOrder.id,
        proofUrl: proofUrl.trim() || null,
        paymentReference: paymentReference.trim() || null,
        buyerNote: step2Note.trim() || null,
      });

      setActiveOrder((prev) =>
        prev
          ? {
              ...prev,
              status: 'payment_submitted',
              payment_proof_url: proofUrl.trim() || prev.payment_proof_url,
              payment_reference: paymentReference.trim() || prev.payment_reference,
              buyer_note: step2Note.trim() || prev.buyer_note,
            }
          : prev
      );

      toast({
        title: t('phase21.escrow.toasts.proof_submitted_title', {
          defaultValue: 'Payment Proof Submitted',
        }),
        description: t('phase21.escrow.toasts.proof_submitted_desc', {
          defaultValue: 'Coins remain locked in escrow while the agent verifies and releases them.',
        }),
      });

      onOrderChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.escrow.toasts.error_title', { defaultValue: 'Escrow Action Failed' }),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setSubmittingProof(false);
    }
  };

  const handleCancelHold = async () => {
    if (!activeOrder?.id || !canCancel) return;
    setCancellingHold(true);
    try {
      await cancelRechargeEscrowOrder(activeOrder.id);
      setActiveOrder((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
      toast({
        title: t('phase21.escrow.toasts.hold_cancelled_title', {
          defaultValue: 'Escrow Hold Cancelled',
        }),
        description: t('phase21.escrow.toasts.hold_cancelled_desc', {
          defaultValue: 'The reserved Coins have been returned to the agent.',
        }),
      });
      onOrderChanged?.();
      onOpenChange?.(false);
    } catch (err) {
      toast({
        title: t('phase21.escrow.toasts.error_title', { defaultValue: 'Escrow Action Failed' }),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setCancellingHold(false);
    }
  };

  const handleSubmitDispute = async () => {
    if (!activeOrder?.id || !canDispute) return;
    if (disputeReason.trim().length < 4) {
      toast({
        title: t('phase21.escrow.toasts.error_title', { defaultValue: 'Escrow Action Failed' }),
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
        orderId: activeOrder.id,
        reason: disputeReason.trim(),
      });
      setActiveOrder((prev) =>
        prev
          ? {
              ...prev,
              status: 'disputed',
              dispute_reason: disputeReason.trim(),
            }
          : prev
      );
      setShowDisputeForm(false);
      toast({
        title: t('phase21.escrow.toasts.dispute_opened_title', {
          defaultValue: 'Dispute Flagged for Admin Review',
        }),
        description: t('phase21.escrow.toasts.dispute_opened_desc', {
          defaultValue: 'Reserved Coins stay locked in escrow until Admin HQ resolves this order.',
        }),
      });
      onOrderChanged?.();
    } catch (err) {
      toast({
        title: t('phase21.escrow.toasts.error_title', { defaultValue: 'Escrow Action Failed' }),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setSubmittingDispute(false);
    }
  };

  const busy = creatingHold || submittingProof || cancellingHold || submittingDispute || uploadingReceipt;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange?.(next)}>
      <DialogContent
        dir={i18n.dir()}
        className="max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 p-0"
      >
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-t-lg">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              {t('phase21.escrow.modal.trust_shield_badge', {
                defaultValue: 'Famo Trust Shield · 20-Min Coin Escrow',
              })}
            </span>
          </div>
          <DialogTitle className="text-lg sm:text-xl font-black text-white mt-1">
            {activeOrder
              ? t('phase21.escrow.modal.step2_title', {
                  defaultValue: 'Protected Escrow Order #{{code}}',
                  code: activeOrder.order_code,
                })
              : t('phase21.escrow.modal.step1_title', {
                  defaultValue: 'Reserve Coins with {{name}}',
                  name: agentName,
                })}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-300">
            {activeOrder
              ? t('phase21.escrow.modal.step2_subtitle', {
                  defaultValue: 'Coins are locked in Famo escrow while you pay offline and submit proof.',
                })
              : t('phase21.escrow.modal.step1_subtitle', {
                  defaultValue: 'Step 1: Lock Coins in escrow first, then complete your offline transfer.',
                })}
          </DialogDescription>
        </DialogHeader>

        <div className="p-6 space-y-5">
          {/* STEP 1: CREATE HOLD */}
          {!activeOrder && (
            <form onSubmit={handleCreateHold} className="space-y-4">
              {/* Agent summary */}
              {agent && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-11 w-11 border border-white dark:border-slate-700 shadow-sm shrink-0">
                      <AvatarImage src={agent.avatar_url || ''} alt={agent.name} />
                      <AvatarFallback>{(agent.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-bold text-sm truncate">
                        <span className="truncate">{agent.name}</span>
                        {agent.verified && <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {agent.country_name || agent.country_code}
                        {agent.profile_id ? ` · #${agent.profile_id}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                      <Lock className="w-3 h-3" />
                      {t('phase21.escrow.modal.max_order_cap', {
                        defaultValue: 'Max: {{cap}} Coins',
                        cap: maxOrderCoins.toLocaleString(locale),
                      })}
                    </span>
                  </div>
                </div>
              )}

              {/* Mandatory 20-min notice */}
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/35 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <p className="font-semibold leading-relaxed">
                  {t('phase21.escrow.modal.hold_notice', {
                    defaultValue:
                      'Reserves Coins in agent escrow for 20 minutes — pay offline only after hold confirms.',
                  })}
                </p>
              </div>

              {/* Amount selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="escrow-coins-input" className="text-xs font-bold">
                    {t('phase21.escrow.modal.coins_amount_label', {
                      defaultValue: 'Coin Amount (1,000 – {{max}})',
                      max: maxOrderCoins.toLocaleString(locale),
                    })}
                  </Label>
                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400" dir="ltr">
                    ≈ ${estimatedUsd.toFixed(2)} USD
                  </span>
                </div>

                <div className="relative">
                  <Coins className="w-4 h-4 text-amber-500 absolute start-3 top-3 pointer-events-none" />
                  <Input
                    id="escrow-coins-input"
                    type="number"
                    min={ESCROW_MIN_COINS}
                    max={maxOrderCoins || 250000}
                    step={100}
                    dir="ltr"
                    value={coinsInput}
                    onChange={(e) => setCoinsInput(e.target.value)}
                    className="ps-9 h-11 font-black text-base bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                    required
                  />
                </div>

                {presetChips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {presetChips.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setCoinsInput(String(amt))}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                          parsedCoins === amt
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                        dir="ltr"
                      >
                        {amt.toLocaleString(locale)}
                      </button>
                    ))}
                  </div>
                )}

                {parsedCoins > maxOrderCoins && maxOrderCoins >= ESCROW_MIN_COINS && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    {t('phase21.escrow.modal.exceeds_cap_inline', {
                      defaultValue: 'Exceeds this agent’s max single-order cap ({{cap}} Coins).',
                      cap: maxOrderCoins.toLocaleString(locale),
                    })}
                  </p>
                )}
              </div>

              {/* Optional Friend Profile ID */}
              <div className="space-y-1.5">
                <Label htmlFor="escrow-recipient-id" className="text-xs font-bold flex items-center gap-1.5">
                  <Gift className="w-3.5 h-3.5 text-rose-500" />
                  {t('phase21.escrow.modal.recipient_id_label', {
                    defaultValue: 'Friend Profile ID (Optional — leave blank for yourself)',
                  })}
                </Label>
                <Input
                  id="escrow-recipient-id"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={recipientProfileId}
                  onChange={(e) => setRecipientProfileId(e.target.value.replace(/[^\d]/g, ''))}
                  placeholder={t('phase21.escrow.modal.recipient_id_placeholder', {
                    defaultValue: 'e.g. 100025',
                  })}
                  className="bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                />
              </div>

              {/* Optional Note */}
              <div className="space-y-1.5">
                <Label htmlFor="escrow-buyer-note" className="text-xs font-bold">
                  {t('phase21.escrow.modal.note_label', {
                    defaultValue: 'Note to Agent (Optional)',
                  })}
                </Label>
                <Textarea
                  id="escrow-buyer-note"
                  value={buyerNote}
                  onChange={(e) => setBuyerNote(e.target.value.slice(0, 240))}
                  placeholder={t('phase21.escrow.modal.note_placeholder', {
                    defaultValue: 'Preferred local payment method or timing note...',
                  })}
                  className="min-h-[72px] bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                />
              </div>

              <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange?.(false)}
                  disabled={creatingHold}
                >
                  {t('phase21.escrow.modal.close', { defaultValue: 'Close' })}
                </Button>
                <Button
                  type="submit"
                  disabled={!isStep1Valid || creatingHold}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  {creatingHold ? (
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                  ) : (
                    <Lock className="w-4 h-4 me-2" />
                  )}
                  {t('phase21.escrow.modal.reserve_coins_btn', {
                    defaultValue: 'Lock {{coins}} Coins in 20-Min Escrow',
                    coins: parsedCoins > 0 ? parsedCoins.toLocaleString(locale) : '0',
                  })}
                </Button>
              </DialogFooter>
            </form>
          )}

          {/* STEP 2: ACTIVE / EXISTING ESCROW ORDER */}
          {activeOrder && (
            <div className="space-y-4">
              {/* Top status & timer strip */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-black" dir="ltr">
                      #{activeOrder.order_code}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyOrderCode}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedCode ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copiedCode
                        ? t('phase21.escrow.modal.copied', { defaultValue: 'Copied' })
                        : t('phase21.escrow.modal.copy', { defaultValue: 'Copy' })}
                    </button>
                  </div>

                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold capitalize ${
                      STATUS_BADGE_MAP[activeOrder.status] || STATUS_BADGE_MAP.held
                    }`}
                  >
                    {t(`phase21.escrow.statuses.${activeOrder.status}`, {
                      defaultValue: String(activeOrder.status || '').replace('_', ' '),
                    })}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('phase21.escrow.modal.reserved_coins', { defaultValue: 'Escrow Coins' })}
                    </div>
                    <div className="font-black text-base flex items-center gap-1.5 mt-0.5" dir="ltr">
                      <Coins className="w-4 h-4 text-amber-500 shrink-0" />
                      {Number(activeOrder.coins_amount || 0).toLocaleString(locale)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('phase21.escrow.modal.estimated_usd', { defaultValue: 'Estimated Payment' })}
                    </div>
                    <div className="font-black text-base text-emerald-600 dark:text-emerald-400 mt-0.5" dir="ltr">
                      ${Number(activeOrder.estimated_usd || 0).toFixed(2)} USD
                    </div>
                  </div>
                </div>

                {activeOrder.recipient?.profile_id && (
                  <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {t('phase21.escrow.modal.gifted_recipient', {
                        defaultValue: 'Delivering to Friend Profile #{{id}}',
                        id: activeOrder.recipient.profile_id,
                      })}
                    </span>
                  </div>
                )}

                {isHeld && (
                  <div
                    className={`rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold border ${
                      isHoldExpired
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-4 h-4 shrink-0" />
                      {isHoldExpired
                        ? t('phase21.escrow.modal.hold_expired_label', {
                            defaultValue: '20-minute hold expired — do not pay offline.',
                          })
                        : t('phase21.escrow.modal.hold_timer_label', {
                            defaultValue: 'Hold expires in:',
                          })}
                    </span>
                    <span className="font-mono text-sm font-black" dir="ltr">
                      {formatEscrowCountdown(secondsLeft)}
                    </span>
                  </div>
                )}

                {isPaymentSubmitted && (
                  <div className="rounded-xl px-3.5 py-2.5 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-xs font-semibold text-sky-900 dark:text-sky-200 flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                    <span>
                      {t('phase21.escrow.modal.proof_locked_notice', {
                        defaultValue:
                          'Proof submitted. These Coins cannot expire or be spent by the agent until released or resolved.',
                      })}
                    </span>
                  </div>
                )}
              </div>

              {/* Agent Payment Instructions & Contact Info */}
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800/60 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-indigo-900 dark:text-indigo-200">
                    {t('phase21.escrow.modal.agent_payment_details', {
                      defaultValue: 'Agent Contact & Payment Instructions',
                    })}
                  </h4>
                  {agentUserId && agentUserId !== user?.id && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/inbox?partner=${agentUserId}`)}
                      className="h-7 text-xs bg-white dark:bg-slate-900"
                    >
                      <MessageCircle className="w-3.5 h-3.5 me-1" />
                      {t('phase21.escrow.modal.chat_agent', { defaultValue: 'Chat' })}
                    </Button>
                  )}
                </div>

                {agentContact && (
                  <div className="text-xs">
                    <span className="font-bold text-slate-600 dark:text-slate-300">
                      {t('phase21.escrow.modal.contact_label', { defaultValue: 'Contact:' })}{' '}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                      {agentContact}
                    </span>
                  </div>
                )}

                <div className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900 p-3 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-line">
                  {agentInstructions ||
                    t('phase21.escrow.modal.no_instructions_fallback', {
                      defaultValue:
                        'Contact the agent via their listed contact info or Famo Inbox to confirm exact local payment details, and include your Order Code #{{code}}.',
                      code: activeOrder.order_code,
                    })}
                </div>
              </div>

              {/* Submit / Update Proof Form */}
              {canSubmitProof && (
                <form onSubmit={handleSubmitProof} className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <Label htmlFor="escrow-payment-ref" className="text-xs font-bold">
                      {t('phase21.escrow.modal.payment_ref_label', {
                        defaultValue: 'Payment Reference / Transaction ID',
                      })}
                    </Label>
                    <Input
                      id="escrow-payment-ref"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder={t('phase21.escrow.modal.payment_ref_placeholder', {
                        defaultValue: 'e.g. Bank / Wallet TXN #123456',
                      })}
                      className="bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="escrow-proof-url" className="text-xs font-bold flex items-center gap-1.5">
                      <Receipt className="w-3.5 h-3.5 text-indigo-500" />
                      {t('phase21.escrow.modal.receipt_proof_label', {
                        defaultValue: 'Receipt Screenshot Upload or Image URL',
                      })}
                    </Label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <Input
                        id="escrow-proof-url"
                        type="url"
                        dir="ltr"
                        value={proofUrl}
                        onChange={(e) => setProofUrl(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                      />
                      <label className="inline-flex items-center justify-center gap-1.5 px-3 h-10 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold cursor-pointer shrink-0">
                        {uploadingReceipt ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {uploadingReceipt
                            ? t('phase21.escrow.modal.uploading', { defaultValue: 'Uploading...' })
                            : t('phase21.escrow.modal.upload_receipt', { defaultValue: 'Upload Receipt' })}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          onChange={handleUploadReceiptFile}
                          disabled={uploadingReceipt}
                          className="sr-only"
                        />
                      </label>
                    </div>
                    {proofUrl && (
                      <a
                        href={proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline pt-0.5"
                      >
                        <ExternalLink className="w-3 h-3" />
                        {t('phase21.escrow.modal.view_receipt', { defaultValue: 'View Attached Receipt' })}
                      </a>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="escrow-step2-note" className="text-xs font-bold">
                      {t('phase21.escrow.modal.buyer_note_label', {
                        defaultValue: 'Optional Message for Agent',
                      })}
                    </Label>
                    <Input
                      id="escrow-step2-note"
                      value={step2Note}
                      onChange={(e) => setStep2Note(e.target.value)}
                      placeholder={t('phase21.escrow.modal.buyer_note_placeholder', {
                        defaultValue: 'Sender name or payment channel used...',
                      })}
                      className="bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700"
                    />
                  </div>

                  <Button
                    type="submit"
                    disabled={submittingProof || uploadingReceipt}
                    className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl"
                  >
                    {submittingProof ? (
                      <Loader2 className="w-4 h-4 animate-spin me-2" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 me-2" />
                    )}
                    {isPaymentSubmitted
                      ? t('phase21.escrow.modal.update_proof_btn', {
                          defaultValue: 'Update Payment Proof',
                        })
                      : t('phase21.escrow.modal.i_have_paid_btn', {
                          defaultValue: 'I Have Paid (Submit Proof)',
                        })}
                  </Button>
                </form>
              )}

              {/* Dispute details if already disputed */}
              {activeOrder.status === 'disputed' && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {t('phase21.escrow.modal.disputed_banner', {
                      defaultValue: 'Under Admin HQ Escrow Review',
                    })}
                  </div>
                  {activeOrder.dispute_reason && (
                    <p>{activeOrder.dispute_reason}</p>
                  )}
                </div>
              )}

              {/* Dispute form */}
              {canDispute && showDisputeForm && (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 space-y-2.5">
                  <Label htmlFor="escrow-dispute-reason" className="text-xs font-bold text-rose-900 dark:text-rose-200">
                    {t('phase21.escrow.modal.dispute_reason_label', {
                      defaultValue: 'Describe the issue for Admin HQ',
                    })}
                  </Label>
                  <Textarea
                    id="escrow-dispute-reason"
                    value={disputeReason}
                    onChange={(e) => setDisputeReason(e.target.value.slice(0, 300))}
                    placeholder={t('phase21.escrow.modal.dispute_reason_placeholder', {
                      defaultValue: 'e.g. Paid via transfer 25 mins ago with receipt, Coins not released yet.',
                    })}
                    className="min-h-[70px] bg-white dark:bg-slate-950 border-rose-200 dark:border-rose-800"
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowDisputeForm(false)}
                      disabled={submittingDispute}
                    >
                      {t('phase21.escrow.modal.cancel_action', { defaultValue: 'Cancel' })}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={handleSubmitDispute}
                      disabled={submittingDispute || disputeReason.trim().length < 4}
                    >
                      {submittingDispute && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                      {t('phase21.escrow.modal.submit_dispute_btn', { defaultValue: 'Submit Dispute' })}
                    </Button>
                  </div>
                </div>
              )}

              <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  {canCancel && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCancelHold}
                      disabled={cancellingHold}
                      className="text-slate-700 dark:text-slate-200"
                    >
                      {cancellingHold ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 me-1.5" />
                      )}
                      {t('phase21.escrow.modal.cancel_hold_btn', { defaultValue: 'Cancel Hold' })}
                    </Button>
                  )}

                  {canDispute && !showDisputeForm && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setShowDisputeForm(true)}
                      className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Flag className="w-3.5 h-3.5 me-1.5" />
                      {t('phase21.escrow.modal.report_issue_btn', {
                        defaultValue: 'Report Issue / Dispute',
                      })}
                    </Button>
                  )}
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenChange?.(false)}
                  disabled={busy}
                >
                  {t('phase21.escrow.modal.close', { defaultValue: 'Close' })}
                </Button>
              </DialogFooter>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
