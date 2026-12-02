import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  Coins,
  Crown,
  Gift,
  Loader2,
  MessageCircle,
  Sparkles,
  Star,
  Undo2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { useCoins } from '@/contexts/CoinsContext';
import { subscribeCrushPlan, unlockCrushFeature } from '@/lib/crushApi';

const DEFAULT_PLANS = [
  { plan_code: '1m', months: 1, coins: 30000, usd_equiv: 30, save_percent: 0 },
  { plan_code: '3m', months: 3, coins: 75000, usd_equiv: 75, save_percent: 17 },
  { plan_code: '6m', months: 6, coins: 135000, usd_equiv: 135, save_percent: 25 },
  { plan_code: '12m', months: 12, coins: 240000, usd_equiv: 240, save_percent: 33 },
];

export default function CrushSubscriptionModal({
  open,
  onClose,
  entitlements,
  onEntitlementsUpdate,
  onSubscribed,
}) {
  const { i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const isRtl = i18n.dir() === 'rtl';
  const navigate = useNavigate();
  const { balance, fetchWalletData } = useCoins();

  const [busyPlan, setBusyPlan] = useState(null);
  const [busyBoost, setBusyBoost] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState(null); // { kind: 'plan', plan } | { kind: 'boost' }

  if (!open) return null;

  const walletCoins = Math.max(Number(entitlements?.wallet_coins ?? 0), Number(balance ?? 0));
  const plans =
    Array.isArray(entitlements?.plans) && entitlements.plans.length > 0
      ? entitlements.plans
      : DEFAULT_PLANS;
  const prices = entitlements?.prices || {
    rewind_coins: 150,
    super_like_coins: 300,
    boost_coins: 1200,
  };
  const hasSub = Boolean(entitlements?.has_active_subscription);
  const isUnlimited = Boolean(entitlements?.is_unlimited);
  const subUntil = entitlements?.subscription_until
    ? new Date(entitlements.subscription_until).toLocaleDateString(isAr ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;
  const freeSuper = Number(entitlements?.welcome_super_likes_remaining ?? 0);
  const freeRewinds = Number(entitlements?.welcome_rewinds_remaining ?? 0);

  const handleSubscribe = async (plan) => {
    if (busyPlan || busyBoost) return;
    setBusyPlan(plan.plan_code);
    try {
      const res = await subscribeCrushPlan(plan.plan_code);
      if (res?.success === false) {
        if (res.error === 'insufficient_coins') {
          toast({
            title: isAr ? 'رصيد العملات غير كافٍ' : 'Insufficient Coins',
            description: isAr
              ? `تحتاج إلى ${Number(res.required_coins || plan.coins).toLocaleString()} عملة لتفعيل الباقة.`
              : `You need ${Number(res.required_coins || plan.coins).toLocaleString()} coins for this plan.`,
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'subscribe_failed');
      }
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
      fetchWalletData?.();
      toast({
        title: isAr ? 'تم تفعيل اشتراك نبض فامو بنجاح!' : 'Famo Crush subscription activated!',
        description: isAr
          ? 'يمكنك الآن قراءة جميع الرسائل وإرسال رسائل غير محدودة.'
          : 'You can now read and send unlimited messages.',
      });
      onSubscribed?.();
      onClose?.();
    } catch (err) {
      toast({
        title: isAr ? 'حدث خطأ' : 'Error',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyPlan(null);
    }
  };

  const handleBoost24h = async () => {
    if (busyBoost || busyPlan) return;
    setBusyBoost(true);
    try {
      const res = await unlockCrushFeature('boost');
      if (res?.success === false) {
        if (res.error === 'insufficient_coins') {
          toast({
            title: isAr ? 'رصيد العملات غير كافٍ' : 'Insufficient Coins',
            description: isAr
              ? `تحتاج إلى ${Number(res.required_coins || prices.boost_coins || 1200).toLocaleString()} عملة لتعزيز الظهور 24 ساعة.`
              : `You need ${Number(res.required_coins || prices.boost_coins || 1200).toLocaleString()} coins for 24h Boost.`,
            variant: 'destructive',
          });
          return;
        }
        throw new Error(res.error || 'boost_failed');
      }
      if (res?.entitlements) onEntitlementsUpdate?.(res.entitlements);
      fetchWalletData?.();
      toast({
        title: isAr ? 'تم تعزيز ظهورك في الشريط التفاعلي لمدة 24 ساعة!' : '24h Interactive Strip Boost Activated!',
      });
    } catch (err) {
      toast({
        title: isAr ? 'حدث خطأ' : 'Error',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyBoost(false);
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-xs"
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-rose-200 bg-white text-slate-900 shadow-2xl dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
        <div className="flex shrink-0 items-center justify-between border-b border-rose-100 bg-gradient-to-r from-rose-500/10 via-pink-500/10 to-amber-500/10 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow-sm">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold">
                {isAr ? 'اشتراك ومزايا نبض فامو' : 'Famo Crush Subscription & Boosts'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isAr
                  ? 'التصفح والإعجاب مجاني دائماً — الاشتراك يفتح قراءة وإرسال الرسائل بلا حدود.'
                  : 'Browsing & likes are always free — subscribe to read and send unlimited messages.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Status + Wallet Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Coins className="h-4 w-4 text-amber-500" />
              <span>{isAr ? 'رصيدك الحالي:' : 'Your balance:'}</span>
              <span className="text-sm font-black text-amber-600 dark:text-amber-400" dir="ltr">
                {walletCoins.toLocaleString()}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(hasSub || isUnlimited) && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isUnlimited
                    ? isAr ? 'عضوية مفتوحة' : 'Unlimited Access'
                    : isAr ? `مشترك حتى ${subUntil}` : `Active until ${subUntil}`}
                </span>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  onClose?.();
                  navigate('/wallet');
                }}
                className="h-8 rounded-full text-xs font-bold gap-1 border-amber-300 text-amber-700 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-300 dark:hover:bg-amber-950/50"
              >
                <Wallet className="h-3.5 w-3.5" />
                {isAr ? 'شحن عملات' : 'Top up Coins'}
              </Button>
            </div>
          </div>

          {/* 4 Subscription Plans Grid */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5 text-rose-500" />
              {isAr ? 'باقات فتح الرسائل والمحادثات (1 / 3 / 6 / 12 شهر)' : 'Chat & Messaging Plans (1 / 3 / 6 / 12 Months)'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {plans.map((plan) => {
                const isBest = plan.plan_code === '12m';
                const isPopular = plan.plan_code === '3m' || plan.plan_code === '6m';
                const canAfford = walletCoins >= Number(plan.coins || 0) || isUnlimited;
                const monthsLabel = isAr
                  ? plan.months === 1
                    ? 'اشتراك شهر واحد'
                    : plan.months === 3
                      ? 'اشتراك 3 أشهر'
                      : plan.months === 6
                        ? 'اشتراك 6 أشهر'
                        : 'اشتراك سنة كاملة (12 شهر)'
                  : `${plan.months} ${plan.months === 1 ? 'Month' : 'Months'}`;

                return (
                  <div
                    key={plan.plan_code}
                    className={`relative flex flex-col justify-between gap-3 rounded-2xl border p-3.5 transition ${
                      isBest
                        ? 'border-amber-400 bg-gradient-to-br from-amber-50/90 via-rose-50/60 to-white dark:border-amber-500/50 dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900'
                        : isPopular
                          ? 'border-rose-300 bg-rose-50/40 dark:border-rose-700/60 dark:bg-rose-950/20'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                          {monthsLabel}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5" dir="ltr">
                          ≈ ${Number(plan.usd_equiv || Number(plan.coins) / 1000).toFixed(0)} · {Number(plan.coins).toLocaleString()} {isAr ? 'عملة' : 'coins'}
                        </p>
                      </div>
                      {Number(plan.save_percent || 0) > 0 && (
                        <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-extrabold text-white shrink-0">
                          {isAr ? `وفّر ${plan.save_percent}%` : `Save ${plan.save_percent}%`}
                        </span>
                      )}
                    </div>

                    <Button
                      type="button"
                      disabled={Boolean(busyPlan) || busyBoost}
                      onClick={() => setPendingConfirm({ kind: 'plan', plan })}
                      className={`w-full rounded-xl text-xs font-extrabold ${
                        canAfford
                          ? 'bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700 text-white'
                          : 'bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {busyPlan === plan.plan_code ? (
                        <Loader2 className="h-4 w-4 animate-spin me-1.5" />
                      ) : (
                        <Coins className="h-3.5 w-3.5 me-1.5" />
                      )}
                      {hasSub
                        ? isAr ? `تمديد بـ ${Number(plan.coins).toLocaleString()} عملة` : `Extend (${Number(plan.coins).toLocaleString()})`
                        : isAr ? `اشترك الآن · ${Number(plan.coins).toLocaleString()} عملة` : `Subscribe · ${Number(plan.coins).toLocaleString()}`}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 24h Home Strip Boost & Add-on Pricing */}
          <div className="rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50/60 p-3.5 dark:border-amber-900/50 dark:from-amber-950/30 dark:to-orange-950/20 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-sm font-extrabold text-amber-950 dark:text-amber-200 flex items-center gap-1.5">
                  <Zap className="h-4 w-4 text-amber-500 fill-amber-500" />
                  {isAr ? 'تعزيز الظهور في الشريط التفاعلي في فامو (24 ساعة)' : '24h Boost in Famo Interactive Strip'}
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300/80">
                  {isAr
                    ? 'يضع بطاقتك في مقدمة شريط نبض فامو بالصفحة الرئيسية وفي أول نتائج التصفح لمدة 24 ساعة.'
                    : 'Pins your card at the front of the Home interactive strip and browse results for 24h.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={busyBoost || Boolean(busyPlan)}
                onClick={() => setPendingConfirm({ kind: 'boost' })}
                className="rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold gap-1.5 shrink-0"
              >
                {busyBoost ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {Number(prices.boost_coins || 1200).toLocaleString()} {isAr ? 'عملة' : 'Coins'}
              </Button>
            </div>
          </div>

          {/* Add-on Features & Welcome Free Trials */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="flex items-center justify-between rounded-2xl border border-sky-200 bg-sky-50/70 p-3 dark:border-sky-900/50 dark:bg-sky-950/30">
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 text-sky-500 fill-sky-500 shrink-0" />
                <div>
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? 'سوبر لايك (Super Like)' : 'Super Like'}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {freeSuper > 0
                      ? isAr ? `متاح لك ${freeSuper} تجربة مجانية` : `${freeSuper} free trial left`
                      : isAr ? 'تمييز إعجابك بأولوية قصوى' : 'Priority standout like'}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white shrink-0">
                {Number(prices.super_like_coins || 300).toLocaleString()}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/30">
              <div className="flex items-center gap-2">
                <Undo2 className="h-4 w-4 text-indigo-500 shrink-0" />
                <div>
                  <p className="font-bold text-slate-900 dark:text-slate-100">
                    {isAr ? 'تراجع عن التخطي (Rewind)' : 'Rewind Last Pass'}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {freeRewinds > 0
                      ? isAr ? `متاح لك ${freeRewinds} تجربة مجانية` : `${freeRewinds} free trials left`
                      : isAr ? 'استرجاع آخر بطاقة تم تخطيها' : 'Undo your last pass'}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-indigo-600 px-2.5 py-1 text-[11px] font-bold text-white shrink-0">
                {Number(prices.rewind_coins || 150).toLocaleString()}
              </span>
            </div>
          </div>

          {(freeSuper > 0 || freeRewinds > 0) && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
              <Gift className="h-4 w-4 shrink-0" />
              <span>
                {isAr
                  ? `لديك رصيد ترحيبي مجاني: ${freeSuper} سوبر لايك و ${freeRewinds} تراجع عن التخطي.`
                  : `Welcome free trials available: ${freeSuper} Super Like & ${freeRewinds} Rewinds.`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Purchase / Subscription Confirmation Step */}
      {pendingConfirm && (() => {
        const isPlanConfirm = pendingConfirm.kind === 'plan';
        const cost = isUnlimited
          ? 0
          : isPlanConfirm
            ? Number(pendingConfirm.plan?.coins || 0)
            : Number(prices.boost_coins || 1200);
        const hasEnough = isUnlimited || walletCoins >= cost;
        const remaining = Math.max(0, walletCoins - cost);
        const title = isPlanConfirm
          ? isAr
            ? `تأكيد الاشتراك (${pendingConfirm.plan?.months} ${pendingConfirm.plan?.months === 1 ? 'شهر' : 'أشهر'})`
            : `Confirm ${pendingConfirm.plan?.months}-Month Subscription`
          : isAr
            ? 'تأكيد تفعيل تعزيز الظهور 24 ساعة'
            : 'Confirm 24h Interactive Strip Boost';

        return (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-3xl border border-rose-200 bg-white p-5 text-slate-900 shadow-2xl space-y-4 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300">
                    {isPlanConfirm ? <Crown className="h-5 w-5" /> : <Zap className="h-5 w-5" />}
                  </div>
                  <div>
                    <h4 className="text-base font-extrabold">{title}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {isAr ? 'مراجعة التكلفة قبل الخصم من رصيدك' : 'Review cost before deducting coins'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingConfirm(null)}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'التكلفة المطلوبة:' : 'Cost:'}
                  </span>
                  <strong className="text-sm font-black text-rose-600 dark:text-rose-400" dir="ltr">
                    {cost === 0
                      ? isAr ? 'مجاني (طاقم الإدارة)' : 'Free (Staff)'
                      : `${cost.toLocaleString()} ${isAr ? 'عملة' : 'Coins'}`}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isAr ? 'رصيدك الحالي:' : 'Current Balance:'}
                  </span>
                  <strong className="font-bold" dir="ltr">
                    {walletCoins.toLocaleString()} {isAr ? 'عملة' : 'Coins'}
                  </strong>
                </div>
                {hasEnough && (
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2 dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      {isAr ? 'الرصيد المتبقي بعد التأكيد:' : 'Balance After:'}
                    </span>
                    <strong className="font-extrabold text-emerald-600 dark:text-emerald-400" dir="ltr">
                      {remaining.toLocaleString()} {isAr ? 'عملة' : 'Coins'}
                    </strong>
                  </div>
                )}
              </div>

              {!hasEnough && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {isAr
                    ? `رصيدك الحالي غير كافٍ — تحتاج إلى ${(cost - walletCoins).toLocaleString()} عملة إضافية.`
                    : `Insufficient coins — you need ${(cost - walletCoins).toLocaleString()} more coins.`}
                </div>
              )}

              <div className="flex flex-col gap-2">
                {hasEnough ? (
                  <Button
                    type="button"
                    disabled={Boolean(busyPlan) || busyBoost}
                    onClick={() => {
                      const target = pendingConfirm;
                      setPendingConfirm(null);
                      if (target.kind === 'plan') {
                        void handleSubscribe(target.plan);
                      } else {
                        void handleBoost24h();
                      }
                    }}
                    className="w-full rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 text-white font-extrabold"
                  >
                    {isAr ? 'تأكيد الشراء والدفع' : 'Confirm & Pay'}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => {
                      setPendingConfirm(null);
                      onClose?.();
                      navigate('/wallet');
                    }}
                    className="w-full rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold gap-1.5"
                  >
                    <Wallet className="h-4 w-4" />
                    {isAr ? 'شحن عملات من المحفظة' : 'Top up Coins in Wallet'}
                  </Button>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setPendingConfirm(null)}
                  className="w-full rounded-xl"
                >
                  {isAr ? 'إلغاء' : 'Cancel'}
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
