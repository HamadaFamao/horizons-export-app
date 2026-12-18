import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  ArrowLeft,
  Backpack,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { equipStoreAwardNow, verifyVippsCheckoutPayment } from '@/lib/economyService';

export default function VippsReturnPage() {
  const { t, i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, refreshUserProfile } = useAuth();
  const { fetchWalletData } = useCoins();

  const reference = searchParams.get('reference') || '';
  const cancelled = searchParams.get('cancelled') === '1';
  const rawFrom = searchParams.get('from') || '/wallet';
  const backTarget = rawFrom.startsWith('/') ? rawFrom : '/wallet';

  const startedRef = useRef(false);
  const [equipping, setEquipping] = useState(false);
  const [equippedNow, setEquippedNow] = useState(false);
  const [state, setState] = useState({
    status: cancelled ? 'cancelled' : reference ? 'verifying' : 'error',
    error:
      cancelled || reference
        ? ''
        : isAr
          ? 'مرجع الدفع عبر Vipps غير مكتمل.'
          : 'Missing Vipps payment reference.',
    fulfillment: null,
  });

  useEffect(() => {
    if (cancelled || !reference || startedRef.current) return;
    startedRef.current = true;

    let active = true;

    (async () => {
      try {
        let res = null;
        for (let attempt = 0; attempt < 4; attempt += 1) {
          res = await verifyVippsCheckoutPayment(reference);
          if (!active) return;
          if (res?.status !== 'pending') break;
          if (attempt < 3) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        }

        if (!active) return;

        if (res?.status === 'cancelled') {
          setState({ status: 'cancelled', error: '', fulfillment: null });
          return;
        }

        if (res?.status === 'completed' || res?.fulfillment?.ok) {
          await Promise.all([
            fetchWalletData(),
            user?.id ? refreshUserProfile(user.id) : Promise.resolve(),
          ]);
          if (!active) return;
          setState({
            status: 'success',
            error: '',
            fulfillment: res?.fulfillment || { ok: true },
          });
          return;
        }

        setState({
          status: 'error',
          error: isAr
            ? 'لا تزال عملية الدفع قيد المعالجة لدى Vipps. يمكنك تحديث الصفحة أو العودة للمحفظة للتحقق.'
            : 'Vipps payment is still processing. Please refresh shortly or return to your wallet.',
          fulfillment: null,
        });
      } catch (err) {
        if (!active) return;
        setState({
          status: 'error',
          error:
            err?.message ||
            (isAr ? 'تعذر تأكيد عملية الدفع عبر Vipps.' : 'Unable to confirm Vipps payment.'),
          fulfillment: null,
        });
      }
    })();

    return () => {
      active = false;
    };
  }, [cancelled, reference, fetchWalletData, refreshUserProfile, user?.id, isAr]);

  const canInstantEquip = Boolean(
    state.status === 'success' &&
      state.fulfillment?.order_kind === 'store_item' &&
      state.fulfillment?.award_id &&
      state.fulfillment?.slot &&
      (!state.fulfillment?.recipient_user_id || state.fulfillment?.recipient_user_id === user?.id)
  );

  const handleEquipNow = async () => {
    if (!state.fulfillment?.slot || !state.fulfillment?.award_id) return;
    setEquipping(true);
    try {
      await equipStoreAwardNow(state.fulfillment.slot, state.fulfillment.award_id);
      setEquippedNow(true);
      toast({
        title: t('phase19.checkout.equip_success_title'),
        description: t('phase19.checkout.equip_success_desc'),
      });
    } catch (err) {
      toast({
        title: t('phase7.paypal.error_title'),
        description: err?.message || t('phase7.paypal.checkout_error'),
        variant: 'destructive',
      });
    } finally {
      setEquipping(false);
    }
  };

  return (
    <div
      dir={i18n.dir()}
      className="min-h-screen bg-gradient-to-br from-[#090d16] via-[#1b1420] to-[#2c1209] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-white shadow-2xl border border-orange-200/70 p-7 text-center space-y-5 dark:bg-slate-900 dark:border-orange-900/50">
        {state.status === 'verifying' && (
          <>
            <div className="mx-auto w-16 h-16 rounded-full bg-orange-50 flex items-center justify-center dark:bg-orange-950/60">
              <Loader2 className="w-8 h-8 animate-spin text-[#ff5b24]" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-black text-slate-900 dark:text-white">
                {isAr ? 'جارٍ تأكيد الدفع عبر Vipps...' : 'Verifying Vipps payment...'}
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-300">
                {t('phase7.return.wait_hint')}
              </p>
            </div>
          </>
        )}

        {state.status === 'success' && (
          <>
            <div
              className={`mx-auto w-16 h-16 rounded-full flex items-center justify-center ring-8 ${
                state.fulfillment?.stashed_in_bag
                  ? 'bg-amber-100 ring-amber-50 dark:bg-amber-950 dark:ring-amber-900/40'
                  : 'bg-emerald-100 ring-emerald-50 dark:bg-emerald-950 dark:ring-emerald-900/40'
              }`}
            >
              {state.fulfillment?.stashed_in_bag ? (
                <Backpack className="w-8 h-8 text-amber-600 dark:text-amber-300" />
              ) : (
                <CheckCircle2 className="w-9 h-9 text-emerald-600 dark:text-emerald-400" />
              )}
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1 text-xs font-bold text-[#c83f12] bg-orange-50 px-3 py-1 rounded-full dark:bg-orange-950/70 dark:text-orange-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                {isAr ? 'دفع آمن ومعتمد عبر Vipps' : 'Verified via Vipps Direct'}
              </div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white">
                {state.fulfillment?.stashed_in_bag
                  ? isAr
                    ? 'تم الدفع وحفظ الباقة في حقيبتك بأمان'
                    : 'Paid & VIP Pass Saved to Your Bag'
                  : t('phase7.paypal.success_title')}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {state.fulfillment?.stashed_in_bag
                  ? isAr
                    ? `بما أن لديك اشتراك VIP نشط بالفعل، لم نمس باقتك الحالية وتم حفظ ${state.fulfillment?.plan_name || 'باقة VIP'} في حقيبتك بكامل مدتها لتفعيلها في أي وقت.`
                    : `Because you already have an active VIP plan, ${state.fulfillment?.plan_name || 'your new VIP pass'} was saved safely inside your Bag so you can activate it anytime.`
                  : t('phase7.paypal.success_desc')}
              </p>
            </div>

            {state.fulfillment?.stashed_in_bag && (
              <Button
                type="button"
                onClick={() => navigate('/inventory')}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950 font-black shadow-md"
              >
                <Backpack className="w-4 h-4 me-2" />
                {isAr ? 'افتح الحقيبة لإدارة الباقة' : 'Open Bag to Manage Pass'}
              </Button>
            )}

            {canInstantEquip && (
              <div>
                {equippedNow || state.fulfillment?.equipped ? (
                  <div className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/70 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4" />
                    {t('phase19.checkout.equipped_active')}
                  </div>
                ) : (
                  <Button
                    type="button"
                    disabled={equipping}
                    onClick={handleEquipNow}
                    className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    {equipping ? (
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
              onClick={() => navigate(backTarget, { replace: true })}
              className="w-full h-11 rounded-xl bg-[#ff5b24] hover:bg-[#e54d19] text-white font-bold"
            >
              <ArrowLeft className="w-4 h-4 me-2 rtl:rotate-180" />
              {t('phase7.return.back_to_famo')}
            </Button>
          </>
        )}

        {(state.status === 'cancelled' || state.status === 'error') && (
          <>
            <div className="mx-auto w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center dark:bg-amber-950">
              <AlertCircle className="w-8 h-8 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-black text-slate-900 dark:text-white">
                {state.status === 'cancelled'
                  ? t('phase7.paypal.cancelled_title')
                  : t('phase7.paypal.error_title')}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {state.status === 'cancelled'
                  ? t('phase7.paypal.cancelled_desc')
                  : state.error}
              </p>
              <p className="text-xs font-bold text-emerald-700 pt-1 dark:text-emerald-400">
                {t('phase7.checkout.zero_charge_guarantee')}
              </p>
            </div>
            <Button
              onClick={() => navigate(backTarget, { replace: true })}
              className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              <ArrowLeft className="w-4 h-4 me-2 rtl:rotate-180" />
              {t('phase7.return.back_to_famo')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
