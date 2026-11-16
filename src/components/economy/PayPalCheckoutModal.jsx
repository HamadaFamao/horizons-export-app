import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  CreditCard,
  ExternalLink,
  Gift,
  Globe2,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import {
  capturePayPalOrder,
  createPayPalOrder,
  getFastPayPalPublicConfig,
  loadPayPalSdkScript,
} from '@/lib/economyService';

export default function PayPalCheckoutModal({
  open,
  onOpenChange,
  paymentMode = 'electronic', // 'electronic' | 'coins' — strictly air-gapped, never auto-fallback
  orderKind,
  itemKey,
  title,
  subtitle,
  amountUsd,
  customCoins = null,
  customUsd = null,
  amountCoins = null,
  walletCoinsBalance = 0,
  onPayWithCoins = null,
  recipient = null,
  giftMessage = '',
  onSuccess,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const navigate = useNavigate();
  const { toast } = useToast();
  const buttonContainerRef = useRef(null);

  const isCoinsMode = paymentMode === 'coins';

  const [configState, setConfigState] = useState({
    loading: !isCoinsMode,
    enabled: false,
    mode: 'live',
    clientId: '',
    currency: 'USD',
    error: null,
  });
  const [sdkReady, setSdkReady] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [confirmCoinSpend, setConfirmCoinSpend] = useState(false);
  const [processingCoinPay, setProcessingCoinPay] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [completedInfo, setCompletedInfo] = useState(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !capturing && !processingCoinPay) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, capturing, processingCoinPay, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setCompletedInfo(null);
      setCapturing(false);
      setConfirmCoinSpend(false);
      setProcessingCoinPay(false);
      setRedirecting(false);
      return;
    }

    setConfirmCoinSpend(false);
    setCompletedInfo(null);

    if (isCoinsMode) {
      setConfigState((prev) => ({ ...prev, loading: false, error: null }));
      return;
    }

    let cancelled = false;
    setConfigState((prev) => ({ ...prev, loading: true, error: null }));
    setSdkReady(false);

    (async () => {
      try {
        const cfg = await getFastPayPalPublicConfig();
        if (cancelled) return;
        setConfigState({
          loading: false,
          enabled: Boolean(cfg?.enabled && cfg?.clientId),
          mode: cfg?.mode || 'live',
          clientId: cfg?.clientId || '',
          currency: cfg?.currency || 'USD',
          error: null,
        });
      } catch (err) {
        if (cancelled) return;
        setConfigState({
          loading: false,
          enabled: false,
          mode: 'live',
          clientId: '',
          currency: 'USD',
          error: err?.message || 'Unable to verify PayPal gateway',
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, isCoinsMode, orderKind, itemKey]);

  useEffect(() => {
    if (
      !open ||
      isCoinsMode ||
      configState.loading ||
      !configState.enabled ||
      !configState.clientId ||
      completedInfo
    ) {
      return;
    }

    let cancelled = false;
    let buttonsInstance = null;

    (async () => {
      try {
        const paypal = await loadPayPalSdkScript(configState.clientId, configState.currency);
        if (cancelled || !buttonContainerRef.current) return;

        buttonContainerRef.current.innerHTML = '';
        setSdkReady(true);

        buttonsInstance = paypal.Buttons({
          style: {
            layout: 'vertical',
            color: 'gold',
            shape: 'rect',
            label: 'paypal',
            height: 46,
          },
          createOrder: async () => {
            const res = await createPayPalOrder({
              orderKind,
              itemKey,
              recipientProfileId: recipient?.profile_id || null,
              giftMessage,
              customCoins,
              customUsd,
            });
            if (!res?.orderId) {
              throw new Error('Could not initialize PayPal order');
            }
            return res.orderId;
          },
          onApprove: async (data) => {
            setCapturing(true);
            try {
              const cap = await capturePayPalOrder(data.orderID);
              setCompletedInfo(cap?.fulfillment || { ok: true });
              toast({
                title: t('phase7.paypal.success_title'),
                description: t('phase7.paypal.success_desc'),
              });
              onSuccess?.(cap?.fulfillment);
            } catch (err) {
              toast({
                title: t('phase7.paypal.error_title'),
                description: err?.message || t('phase7.paypal.capture_failed'),
                variant: 'destructive',
              });
            } finally {
              setCapturing(false);
            }
          },
          onError: (err) => {
            toast({
              title: t('phase7.paypal.error_title'),
              description: err?.message || t('phase7.paypal.checkout_error'),
              variant: 'destructive',
            });
          },
          onCancel: () => {
            toast({
              title: t('phase7.paypal.cancelled_title'),
              description: t('phase7.paypal.cancelled_desc'),
            });
          },
        });

        if (buttonsInstance?.isEligible?.() !== false && buttonContainerRef.current) {
          await buttonsInstance.render(buttonContainerRef.current);
        }
      } catch (err) {
        if (!cancelled) {
          setConfigState((prev) => ({
            ...prev,
            enabled: false,
            error: err?.message || 'PayPal SDK failed to initialize',
          }));
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        buttonsInstance?.close?.();
      } catch {
        /* ignore cleanup */
      }
    };
  }, [
    open,
    isCoinsMode,
    configState.loading,
    configState.enabled,
    configState.clientId,
    configState.currency,
    orderKind,
    itemKey,
    customCoins,
    customUsd,
    recipient?.profile_id,
    giftMessage,
    completedInfo,
    onSuccess,
    t,
    toast,
  ]);

  const handleOpenFullPagePayPal = async () => {
    setRedirecting(true);
    try {
      const origin = window.location.origin;
      const fromPath = `${window.location.pathname}${window.location.search}`;
      const returnUrl = `${origin}/paypal-return?from=${encodeURIComponent(fromPath)}`;
      const cancelUrl = `${origin}/paypal-return?cancelled=1&from=${encodeURIComponent(fromPath)}`;
      const res = await createPayPalOrder({
        orderKind,
        itemKey,
        recipientProfileId: recipient?.profile_id || null,
        giftMessage,
        returnUrl,
        cancelUrl,
        customCoins,
        customUsd,
      });
      if (!res?.approveUrl) {
        throw new Error('PayPal redirect URL unavailable');
      }
      window.location.assign(res.approveUrl);
    } catch (err) {
      setRedirecting(false);
      toast({
        title: t('phase7.paypal.error_title'),
        description: err?.message || t('phase7.paypal.checkout_error'),
        variant: 'destructive',
      });
    }
  };

  const requiredCoins = Number(amountCoins || 0);
  const currentCoins = Number(walletCoinsBalance || 0);
  const hasEnoughCoins = currentCoins >= requiredCoins && requiredCoins > 0;
  const remainingCoins = currentCoins - requiredCoins;

  const handleConfirmCoinsPayment = async () => {
    if (!isCoinsMode || !onPayWithCoins || !hasEnoughCoins || !confirmCoinSpend) return;
    setProcessingCoinPay(true);
    try {
      const res = await onPayWithCoins();
      setCompletedInfo(res || { ok: true });
      toast({
        title: t('phase7.paypal.success_title'),
        description: t('phase7.paypal.success_desc'),
      });
      onSuccess?.(res);
    } catch (err) {
      toast({
        title: t('phase7.paypal.error_title'),
        description: err?.message || t('phase7.paypal.coin_pay_failed'),
        variant: 'destructive',
      });
    } finally {
      setProcessingCoinPay(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  // Lightweight zero-focus-trap portal: never locks document.body pointer-events or hijacks PayPal overlay iframe focus!
  return createPortal(
    <div
      dir={i18n.dir()}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !capturing && !processingCoinPay) {
          onOpenChange(false);
        }
      }}
    >
      <div className="relative w-full max-w-md rounded-3xl overflow-hidden bg-white shadow-2xl border border-slate-200/80 max-h-[calc(100dvh-24px)] overflow-y-auto">
        {/* Obsidian Luxury Checkout Header */}
        <div className="relative bg-gradient-to-br from-[#090d16] via-[#131b32] to-[#1e1238] px-6 py-5 text-white">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className="absolute top-4 end-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 text-[11px] font-bold text-emerald-300 mb-3">
            <ShieldCheck className="w-3.5 h-3.5" />
            {isCoinsMode
              ? t('phase7.checkout.wallet_badge')
              : t('phase7.checkout.secure_badge')}
          </div>

          <h2 className="text-xl font-black tracking-tight text-white">
            {isCoinsMode
              ? t('phase7.checkout.wallet_modal_title')
              : t('phase7.paypal.modal_title')}
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            {isCoinsMode
              ? t('phase7.checkout.wallet_modal_subtitle')
              : t('phase7.paypal.modal_subtitle')}
          </p>
        </div>

        <div className="p-6 space-y-5">
          {completedInfo ? (
            <div className="py-5 text-center space-y-4">
              <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50">
                <CheckCircle2 className="w-9 h-9 text-emerald-600" />
              </div>
              <div className="space-y-1">
                <h3 className="text-xl font-black text-slate-900">
                  {t('phase7.paypal.success_title')}
                </h3>
                <p className="text-sm text-slate-600">{t('phase7.paypal.success_desc')}</p>
              </div>
              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
              >
                {t('phase7.paypal.done')}
              </Button>
            </div>
          ) : (
            <>
              {/* Itemized Invoice Card */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {t('phase7.checkout.order_summary')}
                    </div>
                    <div className="font-black text-base text-slate-900 mt-0.5 truncate">
                      {title}
                    </div>
                    {subtitle && (
                      <div className="text-xs text-slate-500 mt-0.5">{subtitle}</div>
                    )}
                  </div>
                  <div className="text-end shrink-0" dir="ltr">
                    {isCoinsMode ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 border border-amber-200 px-3 py-1.5 text-amber-900 font-black text-base">
                        <Coins className="w-4 h-4 text-amber-600" />
                        {requiredCoins.toLocaleString(locale)}
                      </div>
                    ) : (
                      <div className="inline-flex items-center rounded-xl bg-slate-900 px-3 py-1.5 text-white font-black text-base">
                        ${Number(amountUsd || 0).toFixed(2)} USD
                      </div>
                    )}
                  </div>
                </div>

                {recipient && (
                  <div className="flex items-center gap-2 pt-2.5 border-t border-slate-200 text-xs text-rose-700 font-bold">
                    <Gift className="w-4 h-4 shrink-0" />
                    <span>
                      {t('phase7.paypal.gifting_to', {
                        name: recipient.name,
                        id: recipient.profile_id,
                      })}
                    </span>
                  </div>
                )}
              </div>

              {/* MODE A: DEDICATED WALLET COINS CONFIRMATION */}
              {isCoinsMode && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/90 to-orange-50/60 p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between text-slate-700">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Wallet className="w-4 h-4 text-amber-600" />
                        {t('phase7.checkout.current_wallet')}
                      </span>
                      <span className="font-bold text-slate-900" dir="ltr">
                        {currentCoins.toLocaleString(locale)} {t('phase7.common.coins')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-rose-700">
                      <span className="font-semibold">{t('phase7.checkout.deduct_amount')}</span>
                      <span className="font-bold" dir="ltr">
                        -{requiredCoins.toLocaleString(locale)} {t('phase7.common.coins')}
                      </span>
                    </div>
                    <div className="h-px bg-amber-200/80" />
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-slate-900">
                        {t('phase7.checkout.balance_after')}
                      </span>
                      <span
                        className={`font-black ${
                          hasEnoughCoins ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                        dir="ltr"
                      >
                        {hasEnoughCoins
                          ? `${remainingCoins.toLocaleString(locale)} ${t('phase7.common.coins')}`
                          : `-${Math.abs(remainingCoins).toLocaleString(locale)}`}
                      </span>
                    </div>
                  </div>

                  {!hasEnoughCoins ? (
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 space-y-3 text-xs text-rose-800">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                        <p className="font-semibold">
                          {t('phase7.checkout.insufficient_strict', {
                            missing: Math.abs(remainingCoins).toLocaleString(locale),
                          })}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          onOpenChange(false);
                          navigate('/wallet?tab=coins');
                        }}
                        className="w-full border-rose-300 bg-white text-rose-700 hover:bg-rose-100 font-bold"
                      >
                        {t('phase7.checkout.go_recharge_wallet')}
                      </Button>
                    </div>
                  ) : (
                    <>
                      <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 cursor-pointer select-none hover:border-amber-300 transition-colors">
                        <input
                          type="checkbox"
                          checked={confirmCoinSpend}
                          onChange={(e) => setConfirmCoinSpend(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-amber-600 shrink-0"
                        />
                        <span className="text-xs font-semibold text-slate-700 leading-relaxed">
                          {t('phase7.checkout.confirm_wallet_checkbox', {
                            amount: requiredCoins.toLocaleString(locale),
                          })}
                        </span>
                      </label>

                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => onOpenChange(false)}
                          className="flex-1 h-11 rounded-xl font-bold"
                        >
                          {t('phase7.checkout.cancel')}
                        </Button>
                        <Button
                          type="button"
                          disabled={!confirmCoinSpend || processingCoinPay}
                          onClick={handleConfirmCoinsPayment}
                          className="flex-[2] h-11 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-bold shadow-md disabled:opacity-45"
                        >
                          {processingCoinPay ? (
                            <Loader2 className="w-4 h-4 animate-spin me-2" />
                          ) : (
                            <Coins className="w-4 h-4 me-2" />
                          )}
                          {t('phase7.paypal.confirm_coin_purchase', {
                            amount: requiredCoins.toLocaleString(locale),
                          })}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* MODE B: STRICT FAIL-CLOSED ELECTRONIC PAYPAL / CARD */}
              {!isCoinsMode && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-blue-600" />
                      {t('phase7.paypal.electronic_checkout')}
                    </span>
                    <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        PayPal
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                        VISA / MC
                      </span>
                    </div>
                  </div>

                  {configState.loading || capturing ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-7 flex flex-col items-center justify-center gap-2.5 text-sm text-slate-600">
                      <Loader2 className="w-7 h-7 animate-spin text-indigo-600" />
                      <span className="font-semibold">
                        {capturing
                          ? t('phase7.paypal.verifying_payment')
                          : t('phase7.paypal.loading_gateway')}
                      </span>
                    </div>
                  ) : configState.enabled && !configState.error ? (
                    <div className="space-y-3">
                      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-inner">
                        {!sdkReady && (
                          <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            {t('phase7.paypal.loading_gateway')}
                          </div>
                        )}
                        <div ref={buttonContainerRef} />
                      </div>

                      {/* Full-Page Redirect Checkout Fallback for Fast Mobile Typing / Autofill */}
                      <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3 space-y-2">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={redirecting || capturing}
                          onClick={handleOpenFullPagePayPal}
                          className="w-full h-11 rounded-xl border-blue-300 bg-white hover:bg-blue-50 text-blue-900 font-bold text-xs sm:text-sm"
                        >
                          {redirecting ? (
                            <Loader2 className="w-4 h-4 animate-spin me-2" />
                          ) : (
                            <ExternalLink className="w-4 h-4 me-2 text-blue-600" />
                          )}
                          {t('phase7.checkout.open_full_page')}
                        </Button>
                        <p className="text-[11px] text-center text-blue-800/80">
                          {t('phase7.checkout.full_page_hint')}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border-2 border-slate-900/15 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-5 text-white space-y-3 shadow-lg">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0">
                          {configState.error ? (
                            <ShieldAlert className="w-5 h-5 text-amber-400" />
                          ) : (
                            <Lock className="w-5 h-5 text-amber-400" />
                          )}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-white">
                            {t('phase7.checkout.locked_title')}
                          </p>
                          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                            {configState.error || t('phase7.checkout.locked_desc')}
                          </p>
                          <p className="text-[11px] font-bold text-emerald-300 mt-2">
                            {t('phase7.checkout.zero_charge_guarantee')}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 pt-1">
                        {orderKind === 'coin_pack' && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              onOpenChange(false);
                              navigate('/wallet?tab=agents');
                            }}
                            className="w-full bg-white/10 border-white/20 text-white hover:bg-white/20 hover:text-white font-semibold"
                          >
                            <Globe2 className="w-4 h-4 me-2 text-amber-300" />
                            {t('phase7.paypal.use_country_agent')}
                          </Button>
                        )}
                        <Button
                          type="button"
                          onClick={() => onOpenChange(false)}
                          className="w-full bg-white text-slate-950 hover:bg-slate-100 font-bold"
                        >
                          {t('phase7.checkout.close_locked')}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
