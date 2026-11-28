import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Coins,
  Flag,
  Globe2,
  Loader2,
  Lock,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useCoinsOptional } from '@/contexts/CoinsContext';
import { supabase } from '@/lib/supabaseClient';
import RechargeEscrowModal from '@/components/recharge/RechargeEscrowModal';
import {
  cancelRechargeEscrowOrder,
  disputeRechargeEscrowOrder,
  formatEscrowCountdown,
  formatEscrowError,
  getMyRechargeEscrowOrders,
  getSecondsUntil,
  listPublicRechargeAgentsWithTrust,
} from '@/lib/rechargeEscrowService';

const AVAILABILITY_BADGE_MAP = {
  active_now: {
    dot: 'bg-emerald-500',
    pill: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800/60',
    key: 'phase21.escrow.availability.active_now',
    fallback: 'Active Now',
  },
  away_soon: {
    dot: 'bg-amber-500',
    pill: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/60',
    key: 'phase21.escrow.availability.away_soon',
    fallback: 'Available Soon',
  },
  offline: {
    dot: 'bg-slate-400',
    pill: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    key: 'phase21.escrow.availability.offline',
    fallback: 'Offline',
  },
};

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

export default function RechargeEscrowAgentsPanel({ onBalanceChanged = null }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const navigate = useNavigate();
  const { user } = useAuth();
  const { fetchWalletData } = useCoinsOptional();
  const { toast } = useToast();

  const [agents, setAgents] = useState([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [countryFilter, setCountryFilter] = useState('');

  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);

  const [cancellingId, setCancellingId] = useState(null);
  const [disputingOrderId, setDisputingOrderId] = useState(null);
  const [inlineDisputeReason, setInlineDisputeReason] = useState('');
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const [nowTick, setNowTick] = useState(Date.now());

  const loadAgents = useCallback(async () => {
    setAgentsLoading(true);
    try {
      const list = await listPublicRechargeAgentsWithTrust(null);
      setAgents(list);
    } catch {
      setAgents([]);
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    if (!user?.id) {
      setOrders([]);
      return;
    }
    setOrdersLoading(true);
    try {
      const list = await getMyRechargeEscrowOrders('buyer');
      setOrders(list);
    } catch {
      setOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  }, [user?.id]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadAgents(), loadOrders()]);
  }, [loadAgents, loadOrders]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // 1s ticker when any active hold is visible
  const hasHeldOrders = useMemo(
    () => orders.some((o) => o.status === 'held'),
    [orders]
  );

  useEffect(() => {
    if (!hasHeldOrders) return undefined;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasHeldOrders]);

  // Realtime sync for buyer's escrow orders
  useEffect(() => {
    if (!user?.id) return undefined;
    const channel = supabase
      .channel(`buyer-recharge-escrow-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'recharge_escrow_orders',
          filter: `buyer_user_id=eq.${user.id}`,
        },
        (payload) => {
          loadOrders();
          loadAgents();
          if (payload?.new?.status === 'released' || payload?.new?.status === 'resolved_buyer') {
            fetchWalletData?.();
            onBalanceChanged?.();
            toast({
              title: t('phase21.escrow.toasts.coins_released_title', {
                defaultValue: 'Escrow Coins Credited!',
              }),
              description: t('phase21.escrow.toasts.coins_released_desc', {
                defaultValue: 'Order #{{code}} released {{coins}} Coins to your wallet.',
                code: payload.new.order_code,
                coins: Number(payload.new.coins_amount || 0).toLocaleString(locale),
              }),
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadOrders, loadAgents, fetchWalletData, onBalanceChanged, toast, t, locale]);

  const countryOptions = useMemo(
    () =>
      Array.from(
        new Map(
          agents
            .filter((a) => a.country_code)
            .map((a) => [a.country_code, a.country_name || a.country_code])
        ).entries()
      ),
    [agents]
  );

  const visibleAgents = useMemo(
    () => agents.filter((a) => !countryFilter || a.country_code === countryFilter),
    [agents, countryFilter]
  );

  const openReserveModal = (agent) => {
    if (!user?.id) {
      navigate('/auth');
      return;
    }
    setSelectedAgent(agent);
    setSelectedOrder(null);
    setModalOpen(true);
  };

  const openOrderModal = (order) => {
    const matchedAgent = agents.find((a) => String(a.id) === String(order.agent_id)) || null;
    setSelectedAgent(matchedAgent);
    setSelectedOrder(order);
    setModalOpen(true);
  };

  const handleQuickCancel = async (order) => {
    if (!order?.id) return;
    setCancellingId(order.id);
    try {
      await cancelRechargeEscrowOrder(order.id);
      toast({
        title: t('phase21.escrow.toasts.hold_cancelled_title', {
          defaultValue: 'Escrow Hold Cancelled',
        }),
        description: t('phase21.escrow.toasts.hold_cancelled_desc', {
          defaultValue: 'The reserved Coins have been returned to the agent.',
        }),
      });
      await refreshAll();
    } catch (err) {
      toast({
        title: t('phase21.escrow.toasts.error_title', { defaultValue: 'Escrow Action Failed' }),
        description: formatEscrowError(err, t),
        variant: 'destructive',
      });
    } finally {
      setCancellingId(null);
    }
  };

  const handleQuickDispute = async (orderId) => {
    if (inlineDisputeReason.trim().length < 4) {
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
        orderId,
        reason: inlineDisputeReason.trim(),
      });
      toast({
        title: t('phase21.escrow.toasts.dispute_opened_title', {
          defaultValue: 'Dispute Flagged for Admin Review',
        }),
        description: t('phase21.escrow.toasts.dispute_opened_desc', {
          defaultValue: 'Reserved Coins stay locked in escrow until Admin HQ resolves this order.',
        }),
      });
      setDisputingOrderId(null);
      setInlineDisputeReason('');
      await refreshAll();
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

  return (
    <div dir={i18n.dir()} className="space-y-6 animate-in fade-in duration-300">
      {/* Trust Shield Protection Banner */}
      <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-[#090d16] via-[#0f1c2e] to-[#132524] text-white p-5 sm:p-6 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                <Lock className="w-3 h-3" />
                {t('phase21.escrow.banner.badge', { defaultValue: 'Famo Trust Shield' })}
              </div>
              <h2 className="text-lg sm:text-xl font-black tracking-tight text-white">
                {t('phase21.escrow.banner.title', {
                  defaultValue: 'Scam-Proof Recharge Agents · 20-Minute Escrow Hold',
                })}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-3xl">
                {t('phase21.escrow.banner.desc', {
                  defaultValue:
                    'Before sending offline payment, click Reserve & Buy to lock Coins in 20-minute escrow. Every agent card displays their live availability and verified Max Single-Order Cap so you never pay for out-of-stock Coins.',
                })}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refreshAll}
            disabled={agentsLoading || ordersLoading}
            className="shrink-0 bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white self-start md:self-center"
          >
            <RefreshCw className={`w-4 h-4 me-1.5 ${(agentsLoading || ordersLoading) ? 'animate-spin' : ''}`} />
            {t('phase21.escrow.refresh_btn', { defaultValue: 'Refresh Live Caps' })}
          </Button>
        </div>
      </div>

      {/* Buyer Active & Recent Protected Orders */}
      {user?.id && (ordersLoading || orders.length > 0) && (
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                {t('phase21.escrow.orders.title', {
                  defaultValue: 'My Protected Escrow Orders',
                })}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('phase21.escrow.orders.subtitle', {
                  defaultValue: 'Track active 20-minute Coin holds, upload payment proof, or flag a dispute.',
                })}
              </p>
            </div>
          </div>

          {ordersLoading && orders.length === 0 ? (
            <div className="py-6 flex justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600 dark:text-indigo-400" />
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((ord) => {
                const secLeft =
                  ord.status === 'held' && ord.hold_expires_at
                    ? getSecondsUntil(ord.hold_expires_at)
                    : 0;
                const isHeldActive = ord.status === 'held' && secLeft > 0;
                const isSubmitted = ord.status === 'payment_submitted';
                const canOpen = isHeldActive || isSubmitted || ord.status === 'disputed';
                // Read nowTick so timer updates every second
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
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {t('phase21.escrow.orders.with_agent', {
                            defaultValue: 'Agent: {{name}}',
                            name: ord.agent_name,
                          })}
                          {ord.recipient?.profile_id
                            ? ` · ${t('phase21.escrow.orders.for_friend', {
                                defaultValue: 'Recipient #{{id}}',
                                id: ord.recipient.profile_id,
                              })}`
                            : ''}
                        </p>
                      </div>

                      <div className="text-end shrink-0" dir="ltr">
                        <div className="text-sm font-black text-slate-900 dark:text-slate-100 flex items-center justify-end gap-1">
                          <Coins className="w-4 h-4 text-amber-500" />
                          {Number(ord.coins_amount || 0).toLocaleString(locale)}
                        </div>
                        <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                          ${Number(ord.estimated_usd || 0).toFixed(2)} USD
                        </div>
                      </div>
                    </div>

                    {ord.dispute_reason && (
                      <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{ord.dispute_reason}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {(isHeldActive || isSubmitted) && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openOrderModal(ord)}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl h-8 text-xs font-bold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 me-1.5" />
                          {isSubmitted
                            ? t('phase21.escrow.orders.view_update_proof', {
                                defaultValue: 'View / Update Proof',
                              })
                            : t('phase21.escrow.orders.submit_proof_btn', {
                                defaultValue: 'Submit Payment Proof',
                              })}
                        </Button>
                      )}

                      {!isHeldActive && !isSubmitted && canOpen && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openOrderModal(ord)}
                          className="rounded-xl h-8 text-xs font-bold"
                        >
                          {t('phase21.escrow.orders.reopen_details', {
                            defaultValue: 'View Details',
                          })}
                        </Button>
                      )}

                      {isHeldActive && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={cancellingId === ord.id}
                          onClick={() => handleQuickCancel(ord)}
                          className="rounded-xl h-8 text-xs font-bold"
                        >
                          {cancellingId === ord.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin me-1" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 me-1" />
                          )}
                          {t('phase21.escrow.orders.cancel_btn', { defaultValue: 'Cancel Hold' })}
                        </Button>
                      )}

                      {(isHeldActive || isSubmitted) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setDisputingOrderId(disputingOrderId === ord.id ? null : ord.id);
                            setInlineDisputeReason('');
                          }}
                          className="rounded-xl h-8 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Flag className="w-3.5 h-3.5 me-1" />
                          {t('phase21.escrow.orders.dispute_btn', { defaultValue: 'Dispute' })}
                        </Button>
                      )}
                    </div>

                    {disputingOrderId === ord.id && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                        <Input
                          value={inlineDisputeReason}
                          onChange={(e) => setInlineDisputeReason(e.target.value)}
                          placeholder={t('phase21.escrow.orders.dispute_placeholder', {
                            defaultValue: 'Reason for dispute (min 4 characters)...',
                          })}
                          className="h-9 text-xs bg-white dark:bg-slate-900"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={submittingDispute || inlineDisputeReason.trim().length < 4}
                          onClick={() => handleQuickDispute(ord.id)}
                          className="h-9 shrink-0 text-xs font-bold"
                        >
                          {submittingDispute && <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />}
                          {t('phase21.escrow.orders.confirm_dispute', {
                            defaultValue: 'Submit Dispute',
                          })}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Country Filter + Verified Agents Grid */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-7 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xl font-black text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Globe2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {t('phase7.wallet.agents_title', { defaultValue: 'Authorized Country Recharge Agents' })}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {t('phase21.escrow.agents.subtitle', {
                defaultValue:
                  'Live availability and safe single-order Coins caps protect your purchase.',
              })}
            </p>
          </div>

          {countryOptions.length > 0 && (
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              aria-label={t('phase7.wallet.all_countries', { defaultValue: 'All Countries' })}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm font-medium"
            >
              <option value="">
                {t('phase7.wallet.all_countries', { defaultValue: 'All Countries' })}
              </option>
              {countryOptions.map(([code, name]) => (
                <option key={code} value={code}>
                  {name} ({code})
                </option>
              ))}
            </select>
          )}
        </div>

        {agentsLoading ? (
          <div className="py-10 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-600 dark:text-indigo-400" />
          </div>
        ) : visibleAgents.length === 0 ? (
          <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-8">
            {t('phase7.wallet.no_agents_found', {
              defaultValue: 'No active recharge agents match your filter.',
            })}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visibleAgents.map((agent) => {
              const statusKey = agent.availability_status || 'active_now';
              const availMeta = AVAILABILITY_BADGE_MAP[statusKey] || AVAILABILITY_BADGE_MAP.active_now;
              const maxCap = Number(agent.max_order_coins || 0);
              const outOfStock = Boolean(agent.is_out_of_stock) || maxCap < 1000;
              const isOffline = statusKey === 'offline';
              const isSelf = Boolean(user?.id && agent.user_id === user.id);
              const reserveDisabled = isOffline || outOfStock || isSelf;

              return (
                <div
                  key={agent.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-4 flex flex-col justify-between gap-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar className="h-12 w-12 border border-white dark:border-slate-700 shadow-sm shrink-0">
                        <AvatarImage src={agent.avatar_url || ''} alt={agent.name} />
                        <AvatarFallback>{(agent.name || 'A').slice(0, 1).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100 truncate">
                          <span className="truncate">{agent.name}</span>
                          {agent.verified && <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {agent.country_code && (
                            <img
                              src={`https://flagcdn.com/w40/${String(agent.country_code).toLowerCase()}.png`}
                              alt={agent.country_code}
                              className="w-4 h-3 rounded-[2px] object-cover shrink-0"
                            />
                          )}
                          <span>{agent.country_name || agent.country_code}</span>
                          {agent.profile_id && <span dir="ltr">· #{agent.profile_id}</span>}
                        </div>
                        {agent.contact_info && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-1" dir="ltr">
                            {agent.contact_info}
                          </p>
                        )}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold shrink-0 ${availMeta.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${availMeta.dot}`} />
                      {t(availMeta.key, { defaultValue: availMeta.fallback })}
                    </span>
                  </div>

                  {/* Max Order Cap & Action Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-700/70">
                    <div>
                      {outOfStock ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 px-2.5 py-1 text-[11px] font-black">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t('phase21.escrow.agents.out_of_stock', { defaultValue: 'Out of Stock' })}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/60 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 text-[11px] font-black">
                          <Coins className="w-3.5 h-3.5 text-amber-500" />
                          {t('phase21.escrow.agents.up_to_cap', {
                            defaultValue: 'Up to {{cap}} Coins',
                            cap: maxCap.toLocaleString(locale),
                          })}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {agent.user_id && !isSelf && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/inbox?partner=${agent.user_id}`)}
                          title={t('phase7.wallet.message_agent', { defaultValue: 'Message Agent' })}
                          className="h-9 px-2.5 rounded-xl border-slate-200 dark:border-slate-700"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        disabled={reserveDisabled}
                        onClick={() => openReserveModal(agent)}
                        className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs disabled:opacity-50"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 me-1.5" />
                        {isSelf
                          ? t('phase21.escrow.agents.own_account', { defaultValue: 'Your Agent Account' })
                          : isOffline
                            ? t('phase21.escrow.availability.offline', { defaultValue: 'Offline' })
                            : outOfStock
                              ? t('phase21.escrow.agents.out_of_stock', { defaultValue: 'Out of Stock' })
                              : t('phase21.escrow.agents.reserve_and_buy', {
                                  defaultValue: 'Reserve & Buy',
                                })}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <RechargeEscrowModal
        open={modalOpen}
        onOpenChange={(next) => {
          setModalOpen(next);
          if (!next) {
            setSelectedAgent(null);
            setSelectedOrder(null);
          }
        }}
        agent={selectedAgent}
        existingOrder={selectedOrder}
        onOrderChanged={refreshAll}
      />
    </div>
  );
}
