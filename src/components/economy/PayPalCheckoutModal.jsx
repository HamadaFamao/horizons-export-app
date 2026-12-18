import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Backpack,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  ExternalLink,
  Gift,
  Globe2,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import {
  capturePayPalOrder,
  createPayPalOrder,
  createStripeCheckoutSession,
  createVippsCheckoutPayment,
  equipStoreAwardNow,
  getFastPayPalPublicConfig,
  getStripePublicConfig,
  getVippsPublicConfig,
  loadPayPalSdkScript,
} from '@/lib/economyService';
import CurrencyTogglePill from '@/components/economy/CurrencyTogglePill';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { isGatewayAllowedForUser } from '@/lib/currencyDisplay';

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
  storeDurationDays = null,
  durationLabel = '',
  showEquipToggle = false,
  equipNow = true,
  onToggleEquipNow = null,
  walletCoinsBalance = 0,
  onPayWithCoins = null,
  recipient = null,
  giftMessage = '',
  activeVipInfo = null,
  onSuccess,
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const navigate = useNavigate();
  const { toast } = useToast();
  const buttonContainerRef = useRef(null);
  const {
    ipCountry,
    profileCountry,
    isShowingLocal,
    formatPrice,
    formatUsd,
    gatewayCountryRules,
  } = useDisplayCurrency();

  const isCoinsMode = paymentMode === 'coins';

  const [configState, setConfigState] = useState({
    loading: !isCoinsMode,
    enabled: false,
    mode: 'live',
    clientId: '',
    currency: 'USD',
    error: null,
  });
  const [stripeState, setStripeState] = useState({
    loading: !isCoinsMode,
    enabled: false,
    mode: 'live',
    currency: 'USD',
    vippsNokEnabled: false,
    nokPerUsd: 10.8,
  });
  const [vippsState, setVippsState] = useState({
    loading: !isCoinsMode,
    enabled: false,
    mode: 'test',
    currency: 'NOK',
    nokPerUsd: 10.8,
  });
  const [stripeRedirecting, setStripeRedirecting] = useState('');
  const [vippsRedirecting, setVippsRedirecting] = useState(false);
  const [sdkReady, setSdkReady] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [confirmCoinSpend, setConfirmCoinSpend] = useState(false);
  const [confirmVipBagStash, setConfirmVipBagStash] = useState(false);
  const [localEquipNow, setLocalEquipNow] = useState(Boolean(equipNow));
  const [processingCoinPay, setProcessingCoinPay] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [completedInfo, setCompletedInfo] = useState(null);
  const [equippingNow, setEquippingNow] = useState(false);
  const [equippedAfterPay, setEquippedAfterPay] = useState(false);

  const effectiveEquipNow = onToggleEquipNow ? Boolean(equipNow) : localEquipNow;
  const handleEquipCheckboxChange = (checked) => {
    setLocalEquipNow(checked);
    onToggleEquipNow?.(checked);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !capturing && !processingCoinPay && !equippingNow) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, capturing, processingCoinPay, equippingNow, onOpenChange]);

  useEffect(() => {
    if (!open) {
      setCompletedInfo(null);
      setCapturing(false);
      setConfirmCoinSpend(false);
      setConfirmVipBagStash(false);
      setProcessingCoinPay(false);
      setRedirecting(false);
      setStripeRedirecting('');
      setVippsRedirecting(false);
      setEquippingNow(false);
      setEquippedAfterPay(false);
      return;
    }

    setConfirmCoinSpend(false);
    setConfirmVipBagStash(false);
    setCompletedInfo(null);
    setEquippingNow(false);
    setEquippedAfterPay(false);
    setStripeRedirecting('');
    setVippsRedirecting(false);
    setLocalEquipNow(Boolean(equipNow));

    if (isCoinsMode) {
      setConfigState((prev) => ({ ...prev, loading: false, error: null }));
      setStripeState((prev) => ({ ...prev, loading: false }));
      setVippsState((prev) => ({ ...prev, loading: false }));
      return;
    }

    let cancelled = false;
    setConfigState((prev) => ({ ...prev, loading: true, error: null }));
    setStripeState((prev) => ({ ...prev, loading: true }));
    setVippsState((prev) => ({ ...prev, loading: true }));
    setSdkReady(false);

    (async () => {
      const [ppResult, stResult, vpResult] = await Promise.allSettled([
        getFastPayPalPublicConfig(),
        getStripePublicConfig(),
        getVippsPublicConfig(),
      ]);
      if (cancelled) return;

      if (ppResult.status === 'fulfilled') {
        const cfg = ppResult.value;
        setConfigState({
          loading: false,
          enabled: Boolean(cfg?.enabled && cfg?.clientId),
          mode: cfg?.mode || 'live',
          clientId: cfg?.clientId || '',
          currency: cfg?.currency || 'USD',
          error: null,
        });
      } else {
        setConfigState({
          loading: false,
          enabled: false,
          mode: 'live',
          clientId: '',
          currency: 'USD',
          error: ppResult.reason?.message || 'Unable to verify PayPal gateway',
        });
      }

      if (stResult.status === 'fulfilled' && stResult.value?.enabled) {
        const sc = stResult.value;
        setStripeState({
          loading: false,
          enabled: true,
          mode: sc.mode || 'live',
          currency: sc.currency || 'USD',
          vippsNokEnabled: sc.vippsNokEnabled !== false,
          nokPerUsd: Math.max(1, Number(sc.nokPerUsd || 10.8)),
        });
      } else {
        setStripeState({
          loading: false,
          enabled: false,
          mode: 'live',
          currency: 'USD',
          vippsNokEnabled: false,
          nokPerUsd: 10.8,
        });
      }

      if (vpResult.status === 'fulfilled' && vpResult.value?.enabled) {
        const vc = vpResult.value;
        setVippsState({
          loading: false,
          enabled: true,
          mode: vc.mode || 'test',
          currency: vc.currency || 'NOK',
          nokPerUsd: Math.max(1, Number(vc.nokPerUsd || 10.8)),
        });
      } else {
        setVippsState({
          loading: false,
          enabled: false,
          mode: 'test',
          currency: 'NOK',
          nokPerUsd: 10.8,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, isCoinsMode, orderKind, itemKey, equipNow]);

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
              storeDurationDays: orderKind === 'store_item' ? storeDurationDays : undefined,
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
    storeDurationDays,
    recipient?.profile_id,
    giftMessage,
    completedInfo,
    onSuccess,
    t,
    toast,
  ]);

  const handleOpenVippsCheckout = async () => {
    setVippsRedirecting(true);
    try {
      const origin = window.location.origin;
      const fromPath = `${window.location.pathname}${window.location.search}`;
      const returnUrl = `${origin}/payment/vipps/return?from=${encodeURIComponent(fromPath)}`;
      const res = await createVippsCheckoutPayment({
        orderKind,
        itemKey,
        recipientProfileId: recipient?.profile_id || null,
        giftMessage,
        returnUrl,
        customCoins,
        customUsd,
        storeDurationDays: orderKind === 'store_item' ? storeDurationDays : undefined,
      });
      if (!res?.redirectUrl) {
        throw new Error(isAr ? 'رابط الدفع عبر Vipps غير متاح حالياً.' : 'Vipps redirect URL unavailable');
      }
      window.location.assign(res.redirectUrl);
    } catch (err) {
      setVippsRedirecting(false);
      toast({
        title: t('phase7.paypal.error_title'),
        description: err?.message || (isAr ? 'تعذر بدء الدفع عبر Vipps.' : 'Unable to start Vipps checkout'),
        variant: 'destructive',
      });
    }
  };

  const handleOpenStripeCheckout = async (checkoutChannel = 'standard') => {
    setStripeRedirecting(checkoutChannel);
    try {
      const origin = window.location.origin;
      const fromPath = `${window.location.pathname}${window.location.search}`;
      const returnUrl = `${origin}/payment/stripe/return?from=${encodeURIComponent(fromPath)}`;
      const cancelUrl = `${origin}/payment/stripe/return?cancelled=1&from=${encodeURIComponent(fromPath)}`;
      const res = await createStripeCheckoutSession({
        orderKind,
        itemKey,
        checkoutChannel,
        recipientProfileId: recipient?.profile_id || null,
        giftMessage,
        returnUrl,
        cancelUrl,
        customCoins,
        customUsd,
        storeDurationDays: orderKind === 'store_item' ? storeDurationDays : undefined,
      });
      if (!res?.url) {
        throw new Error(isAr ? 'رابط الدفع غير متاح حالياً.' : 'Stripe checkout URL unavailable');
      }
      window.location.assign(res.url);
    } catch (err) {
      setStripeRedirecting('');
      toast({
        title: t('phase7.paypal.error_title'),
        description: err?.message || (isAr ? 'تعذر بدء جلسة الدفع عبر Stripe.' : 'Unable to start Stripe checkout'),
        variant: 'destructive',
      });
    }
  };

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
        storeDurationDays: orderKind === 'store_item' ? storeDurationDays : undefined,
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

  const willStashVipInBag = Boolean(
    orderKind === 'vip_plan' && !recipient && activeVipInfo?.isVip
  );
  const vipProtectionBlocked = Boolean(willStashVipInBag && !confirmVipBagStash);

  const handleConfirmCoinsPayment = async () => {
    if (
      !isCoinsMode ||
      !onPayWithCoins ||
      !hasEnoughCoins ||
      !confirmCoinSpend ||
      vipProtectionBlocked
    ) {
      return;
    }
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

  const handleEquipCompletedNow = async () => {
    if (!completedInfo?.slot || !completedInfo?.award_id) return;
    setEquippingNow(true);
    try {
      await equipStoreAwardNow(completedInfo.slot, completedInfo.award_id);
      setEquippedAfterPay(true);
      toast({
        title: t('phase19.checkout.equip_success_title'),
        description: t('phase19.checkout.equip_success_desc'),
      });
      onSuccess?.(completedInfo);
    } catch (err) {
      toast({
        title: t('phase7.paypal.error_title'),
        description: err?.message || t('phase7.paypal.checkout_error'),
        variant: 'destructive',
      });
    } finally {
      setEquippingNow(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  const effectiveVippsAllowed = isGatewayAllowedForUser({
    allowedCountries: vippsState.allowedCountries || gatewayCountryRules.vipps,
    matchMode: vippsState.countryMatchMode || gatewayCountryRules.matchMode,
    ipCountry,
    profileCountry,
  });
  const effectiveStripeAllowed = isGatewayAllowedForUser({
    allowedCountries: gatewayCountryRules.stripe,
    matchMode: gatewayCountryRules.matchMode,
    ipCountry,
    profileCountry,
  });
  const effectivePayPalAllowed = isGatewayAllowedForUser({
    allowedCountries: gatewayCountryRules.paypal,
    matchMode: gatewayCountryRules.matchMode,
    ipCountry,
    profileCountry,
  });

  const effectiveVippsEnabled = Boolean(vippsState.enabled && effectiveVippsAllowed);
  const effectiveStripeEnabled = Boolean(stripeState.enabled && effectiveStripeAllowed);
  const effectivePayPalEnabled = Boolean(configState.enabled && !configState.error && effectivePayPalAllowed);

  const showSuccessEquipAction = Boolean(
    completedInfo &&
      orderKind === 'store_item' &&
      !recipient &&
      completedInfo?.award_id &&
      completedInfo?.slot
  );
  const isCompletedEquipped = Boolean(completedInfo?.equipped || equippedAfterPay);

  // Lightweight zero-focus-trap portal: never locks document.body pointer-events or hijacks PayPal overlay iframe focus!
  return createPortal(
    <div
      dir={i18n.dir()}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !capturing && !processingCoinPay && !equippingNow) {
          onOpenChange(false);
        }
      }}
    >
      <div className="relative w-full max-w-md rounded-3xl overflow-hidden bg-white shadow-2xl border border-slate-200/80 max-h-[calc(100dvh-24px)] overflow-y-auto dark:bg-slate-900 dark:border-slate-700">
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
              <div
                className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center ring-8 ${
                  completedInfo?.stashed_in_bag
                    ? 'bg-amber-100 ring-amber-50 dark:bg-amber-950 dark:ring-amber-900/40'
                    : 'bg-emerald-100 ring-emerald-50 dark:bg-emerald-950 dark:ring-emerald-900/40'
                }`}
              >
                {completedInfo?.stashed_in_bag ? (
                  <Backpack className="w-8 h-8 text-amber-600 dark:text-amber-300" />
                ) : (
                  <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400" />
                )}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  {completedInfo?.stashed_in_bag
                    ? isAr
                      ? 'تم الدفع وحفظ الباقة في حقيبتك بأمان'
                      : 'Paid & Saved Safely in Your Bag'
                    : t('phase7.paypal.success_title')}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {completedInfo?.stashed_in_bag
                    ? isAr
                      ? 'نظراً لامتلاكك اشتراك VIP نشط بالفعل، لم يتم استبدال باقتك الحالية. تم حفظ الباقة الجديدة في حقيبتك بكامل مدتها لتفعيلها في أي وقت تختاره.'
                      : 'Because you already have an active VIP subscription, your current plan stayed intact and the new pass was saved safely inside your Bag for anytime activation.'
                    : t('phase7.paypal.success_desc')}
                </p>
              </div>

              {completedInfo?.stashed_in_bag && (
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    navigate('/inventory');
                  }}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950 font-black shadow-md"
                >
                  <Backpack className="w-4 h-4 me-2" />
                  {isAr ? 'افتح الحقيبة لإدارة التفعيل' : 'Open Bag to Manage Activation'}
                </Button>
              )}

              {showSuccessEquipAction && (
                <div className="pt-1">
                  {isCompletedEquipped ? (
                    <div className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/70 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4" />
                      {t('phase19.checkout.equipped_active')}
                    </div>
                  ) : (
                    <Button
                      type="button"
                      disabled={equippingNow}
                      onClick={handleEquipCompletedNow}
                      className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    >
                      {equippingNow ? (
                        <Loader2 className="w-4 h-4 animate-spin me-2" />
                      ) : (
                        <Sparkles className="w-4 h-4 me-2" />
                      )}
                      {t('phase19.checkout.equip_now_btn')}
                    </Button>
                  )}
                </div>
              )}

              <Button
                type="button"
                onClick={() => onOpenChange(false)}
                className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                {t('phase7.paypal.done')}
              </Button>
            </div>
          ) : (
            <>
              {/* Itemized Invoice Card */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 space-y-3 dark:border-slate-700 dark:bg-slate-800/70">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {t('phase7.checkout.order_summary')}
                    </div>
                    <div className="font-black text-base text-slate-900 mt-0.5 truncate dark:text-white">
                      {title}
                    </div>
                    {subtitle && (
                      <div className="text-xs text-slate-500 mt-0.5 dark:text-slate-300">
                        {subtitle}
                      </div>
                    )}
                    {durationLabel && (
                      <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 dark:bg-indigo-950/70 dark:border-indigo-700/60 dark:text-indigo-200">
                        <Clock className="w-3 h-3" />
                        <span>{t('phase19.checkout.duration_label', { duration: durationLabel })}</span>
                      </div>
                    )}
                  </div>
                  <div className="text-end shrink-0 space-y-1" dir="ltr">
                    {isCoinsMode ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 border border-amber-200 px-3 py-1.5 text-amber-900 font-black text-base dark:bg-amber-950/70 dark:border-amber-700/60 dark:text-amber-200">
                        <Coins className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        {requiredCoins.toLocaleString(locale)}
                      </div>
                    ) : (
                      <>
                        <div className="inline-flex items-center rounded-xl bg-slate-900 px-3 py-1.5 text-white font-black text-base dark:bg-indigo-600">
                          {formatPrice(amountUsd, { includeUsdSuffix: true })}
                        </div>
                        {isShowingLocal && (
                          <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            ≈ {formatUsd(amountUsd, true)}
                          </div>
                        )}
                        <div className="pt-0.5 flex justify-end">
                          <CurrencyTogglePill compact variant="light" />
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {recipient && (
                  <div className="flex items-center gap-2 pt-2.5 border-t border-slate-200 text-xs text-rose-700 font-bold dark:border-slate-700 dark:text-rose-300">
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

              {/* Duplicate-VIP Protection Notice & Bag Save Confirmation */}
              {willStashVipInBag && (
                <div
                  data-testid="vip-duplicate-safety-notice"
                  className="rounded-2xl border border-amber-300/80 bg-gradient-to-br from-amber-50 via-orange-50/70 to-white p-4 space-y-3 text-xs dark:border-amber-600/50 dark:from-amber-950/50 dark:via-slate-900 dark:to-slate-900"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                    </div>
                    <div className="space-y-1">
                      <div className="font-black text-amber-950 dark:text-amber-200 text-xs">
                        {isAr
                          ? `تنبيه أمان: لديك اشتراك نشط (${activeVipInfo.label})`
                          : `Safety Notice: You Already Have Active VIP (${activeVipInfo.label})`}
                      </div>
                      <p className="text-amber-900/90 dark:text-amber-100/85 leading-relaxed">
                        {isAr
                          ? 'لحماية اشتراكك الحالي وعدم خسارة مزاياك، عند إتمام الدفع سيتم تسليم العملات الفورية (إن وجدت) وحفظ هذه الباقة في حقيبتك كبطاقة غير مفعّلة لتفعيلها بكامل مدتها في أي وقت تختاره.'
                          : 'To protect your current VIP subscription, completing this payment will deliver any instant coins and safely store this new VIP pass in your Bag so you can activate its full duration anytime.'}
                      </p>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-white/90 px-3 py-2.5 cursor-pointer select-none dark:border-amber-700/50 dark:bg-slate-950/60">
                    <input
                      type="checkbox"
                      data-testid="confirm-vip-bag-stash-checkbox"
                      checked={confirmVipBagStash}
                      onChange={(e) => setConfirmVipBagStash(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-amber-400 accent-amber-600 shrink-0"
                    />
                    <span className="font-bold text-slate-800 dark:text-slate-200 leading-relaxed">
                      {isAr
                        ? 'أفهم أن الباقة ستُحفظ في حقيبتي لتفعيلها وقتما أشاء دون المساس باشتراكي الحالي.'
                        : 'I understand this VIP pass will be saved safely in my Bag to activate anytime.'}
                    </span>
                  </label>
                </div>
              )}

              {/* MODE A: DEDICATED WALLET COINS CONFIRMATION */}
              {isCoinsMode && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/90 to-orange-50/60 p-4 space-y-2.5 text-xs dark:border-amber-700/50 dark:from-amber-950/40 dark:to-orange-950/30">
                    <div className="flex items-center justify-between text-slate-700 dark:text-slate-200">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Wallet className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                        {t('phase7.checkout.current_wallet')}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white" dir="ltr">
                        {currentCoins.toLocaleString(locale)} {t('phase7.common.coins')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-rose-700 dark:text-rose-300">
                      <span className="font-semibold">{t('phase7.checkout.deduct_amount')}</span>
                      <span className="font-bold" dir="ltr">
                        -{requiredCoins.toLocaleString(locale)} {t('phase7.common.coins')}
                      </span>
                    </div>
                    <div className="h-px bg-amber-200/80 dark:bg-amber-700/40" />
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {t('phase7.checkout.balance_after')}
                      </span>
                      <span
                        className={`font-black ${
                          hasEnoughCoins ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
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
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 space-y-3 text-xs text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-200">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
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
                        className="w-full border-rose-300 bg-white text-rose-700 hover:bg-rose-100 font-bold dark:border-rose-700 dark:bg-slate-900 dark:text-rose-200 dark:hover:bg-rose-900/50"
                      >
                        {t('phase7.checkout.go_recharge_wallet')}
                      </Button>
                    </div>
                  ) : (
                    <>
                      {showEquipToggle && (
                        <label className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 cursor-pointer select-none hover:border-emerald-300 transition-colors dark:border-emerald-800/60 dark:bg-emerald-950/40">
                          <input
                            type="checkbox"
                            checked={effectiveEquipNow}
                            onChange={(e) => handleEquipCheckboxChange(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-emerald-300 accent-emerald-600 shrink-0"
                          />
                          <span className="text-xs font-semibold text-emerald-900 leading-relaxed dark:text-emerald-200">
                            {t('phase19.checkout.equip_immediately_label')}
                          </span>
                        </label>
                      )}

                      <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 cursor-pointer select-none hover:border-amber-300 transition-colors dark:border-slate-700 dark:bg-slate-800/70">
                        <input
                          type="checkbox"
                          checked={confirmCoinSpend}
                          onChange={(e) => setConfirmCoinSpend(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-amber-600 shrink-0"
                        />
                        <span className="text-xs font-semibold text-slate-700 leading-relaxed dark:text-slate-200">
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
                          className="flex-1 h-11 rounded-xl font-bold dark:border-slate-700 dark:text-slate-100"
                        >
                          {t('phase7.checkout.cancel')}
                        </Button>
                        <Button
                          type="button"
                          disabled={!confirmCoinSpend || vipProtectionBlocked || processingCoinPay}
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

              {/* MODE B: MULTI-GATEWAY ELECTRONIC CHECKOUT (STRIPE CARDS / APPLE PAY / VIPPS + PAYPAL) */}
              {!isCoinsMode && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                    <span className="flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      {t('phase7.paypal.electronic_checkout')}
                    </span>
                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-black uppercase tracking-wider">
                      {(effectiveVippsEnabled || (effectiveStripeEnabled && stripeState.vippsNokEnabled)) && (
                        <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800">
                          Vipps NOK
                        </span>
                      )}
                      {effectiveStripeEnabled && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800">
                          Cards / Apple Pay
                        </span>
                      )}
                      {effectivePayPalEnabled && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800">
                          PayPal
                        </span>
                      )}
                    </div>
                  </div>

                  {configState.loading || stripeState.loading || vippsState.loading || capturing ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-7 flex flex-col items-center justify-center gap-2.5 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
                      <Loader2 className="w-7 h-7 animate-spin text-indigo-600 dark:text-indigo-400" />
                      <span className="font-semibold">
                        {capturing
                          ? t('phase7.paypal.verifying_payment')
                          : t('phase7.paypal.loading_gateway')}
                      </span>
                    </div>
                  ) : effectiveVippsEnabled || effectiveStripeEnabled || effectivePayPalEnabled ? (
                    <div className="space-y-3 relative">
                      {vipProtectionBlocked && (
                        <div className="rounded-2xl border border-amber-300/70 bg-amber-50/90 dark:bg-amber-950/60 dark:border-amber-700/50 px-3.5 py-2.5 text-[11px] font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                          <span>
                            {isAr
                              ? 'يرجى تحديد مربع الموافقة أعلاه لتفعيل أزرار الدفع الإلكتروني بأمان.'
                              : 'Please check the safety confirmation box above to unlock payment buttons.'}
                          </span>
                        </div>
                      )}

                      {effectiveVippsEnabled && (
                        <div className="space-y-2.5 rounded-2xl border border-orange-200/90 bg-gradient-to-br from-orange-50 via-amber-50/40 to-white p-3.5 shadow-sm dark:border-orange-800/60 dark:from-orange-950/35 dark:via-slate-900 dark:to-slate-900">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            <span className="flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#ff5b24]" />
                              {isAr ? 'الدفع الفوري عبر Vipps النرويج' : 'Vipps Norway Direct'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-[#ff5b24]/15 text-[#c83f12] dark:text-orange-300 text-[10px] font-black" dir="ltr">
                              {Math.round(Number(amountUsd || 0) * vippsState.nokPerUsd)} {vippsState.currency}
                            </span>
                          </div>

                          <Button
                            type="button"
                            data-testid="vipps-direct-checkout-btn"
                            disabled={
                              vippsRedirecting ||
                              Boolean(stripeRedirecting) ||
                              capturing ||
                              redirecting ||
                              vipProtectionBlocked
                            }
                            onClick={handleOpenVippsCheckout}
                            className="w-full h-12 rounded-xl bg-[#ff5b24] hover:bg-[#e54d19] text-white font-black text-sm shadow-lg transition-all disabled:opacity-45"
                          >
                            {vippsRedirecting ? (
                              <Loader2 className="w-4 h-4 animate-spin me-2" />
                            ) : (
                              <ShieldCheck className="w-4 h-4 me-2" />
                            )}
                            {isAr
                              ? `ادفع الآن عبر Vipps (≈ ${Math.round(Number(amountUsd || 0) * vippsState.nokPerUsd)} NOK)`
                              : `Pay with Vipps (≈ ${Math.round(Number(amountUsd || 0) * vippsState.nokPerUsd)} NOK)`}
                          </Button>
                        </div>
                      )}

                      {effectiveStripeEnabled && (
                        <div className="space-y-2.5 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-slate-50 via-indigo-50/50 to-white p-3.5 shadow-sm dark:border-indigo-800/60 dark:from-slate-900 dark:via-indigo-950/35 dark:to-slate-900">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            <span className="flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                              {isAr ? 'الدفع الفوري عبر Stripe' : 'Instant Stripe Checkout'}
                            </span>
                            <div className="flex items-center gap-1 text-[10px] font-black" dir="ltr">
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                                VISA
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                                MC
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-slate-950 text-white">
                                Apple Pay
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-800 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
                                G Pay
                              </span>
                            </div>
                          </div>

                          <Button
                            type="button"
                            data-testid="stripe-standard-checkout-btn"
                            disabled={
                              Boolean(stripeRedirecting) ||
                              vippsRedirecting ||
                              capturing ||
                              redirecting ||
                              vipProtectionBlocked
                            }
                            onClick={() => handleOpenStripeCheckout('standard')}
                            className="w-full h-12 rounded-xl bg-gradient-to-r from-slate-950 via-indigo-950 to-slate-900 hover:from-slate-900 hover:via-indigo-900 hover:to-slate-800 text-white font-black text-sm shadow-lg ring-1 ring-indigo-400/30 transition-all disabled:opacity-45"
                          >
                            {stripeRedirecting === 'standard' ? (
                              <Loader2 className="w-4 h-4 animate-spin me-2" />
                            ) : (
                              <CreditCard className="w-4 h-4 me-2 text-indigo-300" />
                            )}
                            {isAr
                              ? `ادفع الآن ($${Number(amountUsd || 0).toFixed(2)}) · بطاقة / Apple Pay`
                              : `Pay $${Number(amountUsd || 0).toFixed(2)} · Card / Apple Pay`}
                          </Button>

                          {stripeState.vippsNokEnabled && (
                            <Button
                              type="button"
                              data-testid="stripe-vipps-checkout-btn"
                              variant="outline"
                              disabled={
                                Boolean(stripeRedirecting) ||
                                vippsRedirecting ||
                                capturing ||
                                redirecting ||
                                vipProtectionBlocked
                              }
                              onClick={() => handleOpenStripeCheckout('vipps_nok')}
                              className="w-full h-10 rounded-xl border-orange-300 bg-orange-50/80 hover:bg-orange-100 text-orange-950 font-bold text-xs sm:text-sm dark:border-orange-700/60 dark:bg-orange-950/40 dark:text-orange-200 disabled:opacity-45"
                            >
                              {stripeRedirecting === 'vipps_nok' ? (
                                <Loader2 className="w-4 h-4 animate-spin me-2" />
                              ) : (
                                <ShieldCheck className="w-4 h-4 me-2 text-orange-600 dark:text-orange-400" />
                              )}
                              {isAr
                                ? `Vipps النرويج (≈ ${Math.round(Number(amountUsd || 0) * stripeState.nokPerUsd)} NOK)`
                                : `Vipps Norway (≈ ${Math.round(Number(amountUsd || 0) * stripeState.nokPerUsd)} NOK)`}
                            </Button>
                          )}
                        </div>
                      )}

                      {effectiveStripeEnabled && effectivePayPalEnabled && (
                        <div className="flex items-center gap-3 text-[11px] font-bold text-slate-400">
                          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                          <span>{isAr ? 'أو الدفع عبر PayPal' : 'or pay with PayPal'}</span>
                          <div className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
                        </div>
                      )}

                      {effectivePayPalEnabled && (
                        <div className={`space-y-3 ${vipProtectionBlocked ? 'pointer-events-none opacity-40 select-none' : ''}`}>
                          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-inner dark:border-slate-700">
                            {!sdkReady && (
                              <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-500">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                {t('phase7.paypal.loading_gateway')}
                              </div>
                            )}
                            <div ref={buttonContainerRef} />
                          </div>

                          {/* Full-Page Redirect Checkout Fallback for Fast Mobile Typing / Autofill */}
                          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3 space-y-2 dark:border-blue-800/60 dark:bg-blue-950/40">
                            <Button
                              type="button"
                              variant="outline"
                              disabled={
                                redirecting ||
                                capturing ||
                                Boolean(stripeRedirecting) ||
                                vippsRedirecting ||
                                vipProtectionBlocked
                              }
                              onClick={handleOpenFullPagePayPal}
                              className="w-full h-11 rounded-xl border-blue-300 bg-white hover:bg-blue-50 text-blue-900 font-bold text-xs sm:text-sm dark:border-blue-700 dark:bg-slate-900 dark:text-blue-200 dark:hover:bg-blue-900/50"
                            >
                              {redirecting ? (
                                <Loader2 className="w-4 h-4 animate-spin me-2" />
                              ) : (
                                <ExternalLink className="w-4 h-4 me-2 text-blue-600 dark:text-blue-400" />
                              )}
                              {t('phase7.checkout.open_full_page')}
                            </Button>
                            <p className="text-[11px] text-center text-blue-800/80 dark:text-blue-200/80">
                              {t('phase7.checkout.full_page_hint')}
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 pt-1">
                        <Lock className="w-3 h-3 text-emerald-500" />
                        <span>
                          {isAr
                            ? 'تشفير SSL 256-bit · لا يتم تخزين بيانات البطاقة على خوادم فامو'
                            : '256-bit SSL encrypted · Card details never stored on Famo'}
                        </span>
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
