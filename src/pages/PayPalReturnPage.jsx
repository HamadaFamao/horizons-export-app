import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { capturePayPalOrder } from '@/lib/economyService';

export default function PayPalReturnPage() {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, refreshUserProfile } = useAuth();
  const { fetchWalletData } = useCoins();

  const orderId = searchParams.get('token') || '';
  const cancelled = searchParams.get('cancelled') === '1';
  const rawFrom = searchParams.get('from') || '/wallet';
  const backTarget = rawFrom.startsWith('/') ? rawFrom : '/wallet';

  const startedRef = useRef(false);
  const [state, setState] = useState({
    status: cancelled ? 'cancelled' : orderId ? 'capturing' : 'error',
    error: cancelled || orderId ? '' : t('phase7.paypal.capture_failed'),
    fulfillment: null,
  });

  useEffect(() => {
    if (cancelled || !orderId || startedRef.current) return;
    startedRef.current = true;

    (async () => {
      try {
        const res = await capturePayPalOrder(orderId);
        await Promise.all([
          fetchWalletData(),
          user?.id ? refreshUserProfile(user.id) : Promise.resolve(),
        ]);
        setState({
          status: 'success',
          error: '',
          fulfillment: res?.fulfillment || { ok: true },
        });
      } catch (err) {
        setState({
          status: 'error',
          error: err?.message || t('phase7.paypal.capture_failed'),
          fulfillment: null,
        });
      }
    })();
  }, [cancelled, orderId, fetchWalletData, refreshUserProfile, user?.id, t]);

  return (
    <div
      dir={i18n.dir()}
      className="min-h-screen bg-gradient-to-br from-[#090d16] via-[#131b32] to-[#1e1238] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-white shadow-2xl border border-slate-200 p-7 text-center space-y-5">
        {state.status === 'capturing' && (
          <>
            <div className="mx-auto w-16 h-16 rounded-full bg-indigo-50 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-black text-slate-900">
                {t('phase7.paypal.verifying_payment')}
              </h1>
              <p className="text-sm text-slate-500">{t('phase7.return.wait_hint')}</p>
            </div>
          </>
        )}

        {state.status === 'success' && (
          <>
            <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center ring-8 ring-emerald-50">
              <CheckCircle2 className="w-9 h-9 text-emerald-600" />
            </div>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
                <ShieldCheck className="w-3.5 h-3.5" />
                {t('phase7.checkout.secure_badge')}
              </div>
              <h1 className="text-2xl font-black text-slate-900">
                {t('phase7.paypal.success_title')}
              </h1>
              <p className="text-sm text-slate-600">{t('phase7.paypal.success_desc')}</p>
            </div>
            <Button
              onClick={() => navigate(backTarget, { replace: true })}
              className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
            >
              <ArrowLeft className="w-4 h-4 me-2 rtl:rotate-180" />
              {t('phase7.return.back_to_famo')}
            </Button>
          </>
        )}

        {(state.status === 'cancelled' || state.status === 'error') && (
          <>
            <div className="mx-auto w-16 h-16 rounded-full bg-amber-100 flex items-center justify-center">
              <AlertCircle className="w-8 h-8 text-amber-600" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-black text-slate-900">
                {state.status === 'cancelled'
                  ? t('phase7.paypal.cancelled_title')
                  : t('phase7.paypal.error_title')}
              </h1>
              <p className="text-sm text-slate-600">
                {state.status === 'cancelled'
                  ? t('phase7.paypal.cancelled_desc')
                  : state.error}
              </p>
              <p className="text-xs font-bold text-emerald-700 pt-1">
                {t('phase7.checkout.zero_charge_guarantee')}
              </p>
            </div>
            <Button
              onClick={() => navigate(backTarget, { replace: true })}
              className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold"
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
