import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  CheckCircle2,
  Coins,
  CreditCard,
  Gift,
  Globe2,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import {
  capturePayPalOrder,
  createPayPalOrder,
  getPayPalPublicConfig,
} from '@/lib/economyService';

function loadPayPalSdk(clientId, currency = 'USD') {
  return new Promise((resolve, reject) => {
    if (!clientId) {
      reject(new Error('PayPal Client ID is missing'));
      return;
    }

    const expectedSrc = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(
      clientId
    )}&currency=${encodeURIComponent(currency)}&intent=capture&enable-funding=card`;

    const existing = document.getElementById('famo-paypal-sdk');
    if (existing && existing.getAttribute('src') === expectedSrc && window.paypal?.Buttons) {
      resolve(window.paypal);
      return;
    }

    if (existing) {
      existing.remove();
      try {
        delete window.paypal;
      } catch {
        window.paypal = undefined;
      }
    }

    const script = document.createElement('script');
    script.id = 'famo-paypal-sdk';
    script.src = expectedSrc;
    script.async = true;
    script.onload = () => {
      if (window.paypal?.Buttons) {
        resolve(window.paypal);
      } else {
        reject(new Error('PayPal SDK loaded without Buttons API'));
      }
    };
    script.onerror = () => reject(new Error('Failed to load PayPal Checkout SDK'));
    document.head.appendChild(script);
  });
}

export default function PayPalCheckoutModal({
  open,
  onOpenChange,
  orderKind,
  itemKey,
  title,
  subtitle,
  amountUsd,
  amountCoins = null,
  walletCoinsBalance = 0,
  onPayWithCoins = null,
  recipient = null,
  giftMessage = '',
  onSuccess,
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const buttonContainerRef = useRef(null);

  const [configState, setConfigState] = useState({
    loading: true,
    enabled: false,
    mode: 'live',
    clientId: '',
    currency: 'USD',
    error: null,
  });
  const [sdkReady, setSdkReady] = useState(false);
  const [processingCoinPay, setProcessingCoinPay] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [completedInfo, setCompletedInfo] = useState(null);

  useEffect(() => {
    if (!open) {
      setCompletedInfo(null);
      setCapturing(false);
      return;
    }

    let cancelled = false;
    setConfigState((prev) => ({ ...prev, loading: true, error: null }));
    setSdkReady(false);

    (async () => {
      try {
        const cfg = await getPayPalPublicConfig();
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
          error: err?.message || 'Unable to load PayPal config',
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, orderKind, itemKey]);

  useEffect(() => {
    if (!open || configState.loading || !configState.enabled || !configState.clientId || completedInfo) {
      return;
    }

    let cancelled = false;
    let buttonsInstance = null;

    (async () => {
      try {
        const paypal = await loadPayPalSdk(configState.clientId, configState.currency);
        if (cancelled || !buttonContainerRef.current) return;

        buttonContainerRef.current.innerHTML = '';
        setSdkReady(true);

        buttonsInstance = paypal.Buttons({
          style: {
            layout: 'vertical',
            color: 'gold',
            shape: 'rect',
            label: 'paypal',
            height: 44,
          },
          createOrder: async () => {
            const res = await createPayPalOrder({
              orderKind,
              itemKey,
              recipientProfileId: recipient?.profile_id || null,
              giftMessage,
            });
            if (!res?.orderId) {
              throw new Error('Could not obtain PayPal order ID');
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
            error: err?.message || 'PayPal SDK load failed',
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
    configState.loading,
    configState.enabled,
    configState.clientId,
    configState.currency,
    orderKind,
    itemKey,
    recipient?.profile_id,
    giftMessage,
    completedInfo,
    onSuccess,
    t,
    toast,
  ]);

  const handleCoinsClick = async () => {
    if (!onPayWithCoins) return;
    setProcessingCoinPay(true);
    try {
      const res = await onPayWithCoins();
      setCompletedInfo(res || { ok: true });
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir={i18n.dir()} className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-xl font-bold">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            {t('phase7.paypal.modal_title')}
          </DialogTitle>
          <DialogDescription>
            {t('phase7.paypal.modal_subtitle')}
          </DialogDescription>
        </DialogHeader>

        {completedInfo ? (
          <div className="py-6 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-slate-900">{t('phase7.paypal.success_title')}</h3>
              <p className="text-sm text-slate-600">{t('phase7.paypal.success_desc')}</p>
            </div>
            <Button onClick={() => onOpenChange(false)} className="w-full">
              {t('phase7.paypal.done')}
            </Button>
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            {/* Order Summary */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{title}</div>
                  {subtitle && <div className="text-xs text-slate-500 mt-0.5">{subtitle}</div>}
                </div>
                {Number(amountUsd) > 0 && (
                  <div className="text-xl font-black text-slate-900" dir="ltr">
                    ${Number(amountUsd).toFixed(2)} USD
                  </div>
                )}
              </div>

              {recipient && (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200 text-xs text-rose-700 font-semibold">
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

            {/* Wallet Coins Alternative (when item supports Coins) */}
            {onPayWithCoins && Number(amountCoins) > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-900 flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-amber-600" />
                    {t('phase7.paypal.pay_with_wallet_coins')}
                  </span>
                  <span className="text-amber-800 font-semibold" dir="ltr">
                    {Number(amountCoins).toLocaleString()} {t('phase7.common.coins')}
                  </span>
                </div>
                <Button
                  type="button"
                  onClick={handleCoinsClick}
                  disabled={processingCoinPay || capturing || walletCoinsBalance < Number(amountCoins)}
                  className="w-full bg-amber-500 hover:bg-amber-600 text-white font-bold"
                >
                  {processingCoinPay ? (
                    <Loader2 className="w-4 h-4 animate-spin me-2" />
                  ) : (
                    <Coins className="w-4 h-4 me-2" />
                  )}
                  {walletCoinsBalance < Number(amountCoins)
                    ? t('phase7.paypal.insufficient_wallet_coins', {
                        balance: Number(walletCoinsBalance || 0).toLocaleString(),
                      })
                    : t('phase7.paypal.confirm_coin_purchase', {
                        amount: Number(amountCoins).toLocaleString(),
                      })}
                </Button>
              </div>
            )}

            {/* PayPal / Card Smart Buttons */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span className="flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-blue-600" />
                  {t('phase7.paypal.electronic_checkout')}
                </span>
                {configState.enabled && (
                  <span className="uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                    {configState.mode}
                  </span>
                )}
              </div>

              {configState.loading || capturing ? (
                <div className="rounded-xl border border-slate-200 p-6 flex flex-col items-center justify-center gap-2 text-sm text-slate-600">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  <span>
                    {capturing
                      ? t('phase7.paypal.verifying_payment')
                      : t('phase7.paypal.loading_gateway')}
                  </span>
                </div>
              ) : configState.enabled && !configState.error ? (
                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  {!sdkReady && (
                    <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {t('phase7.paypal.loading_gateway')}
                    </div>
                  )}
                  <div ref={buttonContainerRef} />
                </div>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-slate-50 p-4 space-y-2.5 text-xs text-slate-700">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-slate-900">
                        {t('phase7.paypal.gateway_pending_title')}
                      </p>
                      <p className="mt-0.5 text-slate-600">
                        {configState.error || t('phase7.paypal.gateway_pending_desc')}
                      </p>
                    </div>
                  </div>
                  {orderKind !== 'agent_package' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        onOpenChange(false);
                        navigate('/wallet?tab=agents');
                      }}
                      className="w-full"
                    >
                      <Globe2 className="w-4 h-4 me-2 text-indigo-600" />
                      {t('phase7.paypal.use_country_agent')}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
