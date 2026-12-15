import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Gift,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useCoins } from '@/contexts/CoinsContext';
import { activateMyVipVoucher, fetchMyVipVouchers } from '@/lib/economyService';
import { getVipInfo } from '@/utils/vip';

const TIER_GRADIENTS = {
  1: 'from-purple-950 via-indigo-950 to-slate-900 border-purple-400/40 text-white',
  2: 'from-slate-800 via-slate-900 to-slate-950 border-slate-400/40 text-white',
  3: 'from-amber-950 via-slate-900 to-slate-950 border-amber-400/50 text-white',
  4: 'from-indigo-950 via-purple-950 to-slate-950 border-purple-400/50 text-white',
  5: 'from-[#090d16] via-[#131932] to-[#1e1036] border-cyan-400/50 text-white',
};

const TIER_NAMES = {
  1: 'Spark Week',
  2: 'VIP Silver',
  3: 'VIP Gold',
  4: 'VIP Platinum',
  5: 'VIP Diamond Elite',
};

export default function VipVouchersBagPanel() {
  const { i18n } = useTranslation();
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = locale.toLowerCase().startsWith('ar');
  const dir = i18n.dir();

  const { user, profile, refreshUserProfile } = useAuth();
  const { fetchWalletData } = useCoins();
  const { toast } = useToast();

  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activatingId, setActivatingId] = useState(null);
  const [showHistory, setShowHistory] = useState(false);

  const loadVouchers = useCallback(async () => {
    if (!user?.id) {
      setVouchers([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await fetchMyVipVouchers();
      setVouchers(Array.isArray(rows) ? rows : []);
    } catch {
      setVouchers([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    loadVouchers();
    const handleRefresh = () => loadVouchers();
    window.addEventListener('famo-wallet-updated', handleRefresh);
    window.addEventListener('famo-cosmetics-changed', handleRefresh);
    return () => {
      window.removeEventListener('famo-wallet-updated', handleRefresh);
      window.removeEventListener('famo-cosmetics-changed', handleRefresh);
    };
  }, [loadVouchers]);

  const vipInfo = getVipInfo(profile);
  const availableVouchers = vouchers.filter((v) => v.status === 'available');
  const historyVouchers = vouchers.filter((v) => v.status !== 'available');

  const getSourceLabel = (source) => {
    switch (source) {
      case 'stripe':
        return isAr ? 'شراء عبر Stripe' : 'Stripe Purchase';
      case 'paypal':
        return isAr ? 'شراء عبر PayPal' : 'PayPal Purchase';
      case 'coins':
        return isAr ? 'شراء بالعملات' : 'Coins Purchase';
      case 'displaced_remaining':
        return isAr ? 'أيام متبقية محفوظة' : 'Preserved Remaining Days';
      default:
        return isAr ? 'بطاقة VIP محفوظة' : 'Saved VIP Pass';
    }
  };

  const handleActivate = async (voucher) => {
    setActivatingId(voucher.id);
    try {
      const res = await activateMyVipVoucher(voucher.id);
      if (!res?.ok) {
        if (res?.error === 'higher_vip_active') {
          const untilStr = res.current_vip_until
            ? new Date(res.current_vip_until).toLocaleDateString(locale)
            : '';
          toast({
            title: isAr ? 'لديك اشتراك VIP أعلى نشط حالياً' : 'Higher VIP tier currently active',
            description: isAr
              ? `لا يمكن تفعيل ${voucher.plan_name} الآن لحماية مزايا باقتك الحالية الأعلى (${TIER_NAMES[res.current_tier] || 'VIP'}${untilStr ? ` حتى ${untilStr}` : ''}). ستظل البطاقة محفوظة في حقيبتك.`
              : `Cannot activate ${voucher.plan_name} while a higher VIP tier is active. Your pass stays safely in your Bag.`,
            variant: 'destructive',
          });
        } else {
          toast({
            title: isAr ? 'تعذر تفعيل البطاقة' : 'Could not activate pass',
            description: res?.error || 'Voucher unavailable',
            variant: 'destructive',
          });
        }
        return;
      }

      await Promise.all([
        loadVouchers(),
        fetchWalletData?.(),
        user?.id ? refreshUserProfile(user.id) : Promise.resolve(),
      ]);

      toast({
        title: isAr ? 'تم تفعيل باقة VIP بنجاح' : 'VIP Pass Activated',
        description:
          res.displaced_days > 0
            ? isAr
              ? `تم تفعيل ${voucher.plan_name} بنجاح، وتم حفظ ${res.displaced_days} يوم متبقٍ من باقتك السابقة في حقيبتك!`
              : `${voucher.plan_name} is now active, and ${res.displaced_days} remaining days from your previous tier were saved in your Bag!`
            : isAr
              ? `تم تفعيل ${voucher.plan_name} لمدة ${voucher.duration_days} يوم بنجاح.`
              : `${voucher.plan_name} is now active for ${voucher.duration_days} days.`,
      });
    } catch (err) {
      toast({
        title: isAr ? 'خطأ أثناء التفعيل' : 'Activation failed',
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setActivatingId(null);
    }
  };

  if (!user?.id) return null;

  return (
    <section
      dir={dir}
      data-testid="vip-vouchers-bag-section"
      className="max-w-5xl mx-auto px-4 pt-2 pb-4"
    >
      <div className="rounded-3xl border border-amber-300/60 dark:border-amber-500/30 bg-gradient-to-br from-slate-950 via-[#121933] to-[#1b1033] text-white p-5 sm:p-6 shadow-xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-white">
                  {isAr ? 'بطاقات باقات VIP المحفوظة في الحقيبة' : 'Saved VIP Passes in Your Bag'}
                </h2>
                <span className="inline-flex items-center rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[11px] font-black">
                  {availableVouchers.length} {isAr ? 'متاح' : 'Available'}
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {vipInfo.isVip
                  ? isAr
                    ? `اشتراكك النشط حالياً: ${vipInfo.label} (${vipInfo.expiresLabel || ''}). بطاقات الحقيبة لا تُفقد ويمكنك تفعيلها لاحقاً بكامل مدتها.`
                    : `Currently active: ${vipInfo.label}. Saved passes keep their full duration until you activate them.`
                  : isAr
                    ? 'فعّل أي بطاقة VIP محفوظة هنا في أي وقت لتبدأ مدتها بالكامل فوراً.'
                    : 'Activate any saved VIP pass here whenever you are ready to start its full duration.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/plans"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 px-3 py-2 text-xs font-bold text-white transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              {isAr ? 'باقات VIP' : 'VIP Plans'}
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={loading}
              onClick={loadVouchers}
              className="rounded-xl bg-white/10 hover:bg-white/20 text-white h-9 w-9"
              aria-label={isAr ? 'تحديث بطاقات VIP' : 'Refresh VIP passes'}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-300">
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
            {isAr ? 'جارٍ تحميل بطاقات VIP...' : 'Loading saved VIP passes...'}
          </div>
        ) : availableVouchers.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
            <span>
              {isAr
                ? 'لا توجد بطاقات VIP غير مفعّلة في حقيبتك حالياً. عند شراء باقة جديدة أثناء امتلاكك اشتراكاً نشطاً، ستُحفظ هنا تلقائياً بأمان.'
                : 'No unactivated VIP passes in your Bag yet. Any VIP plan purchased while another VIP is active will be stored safely here.'}
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {availableVouchers.map((voucher) => {
              const cardTheme = TIER_GRADIENTS[voucher.tier_number] || TIER_GRADIENTS[3];
              const isHigherActive = Boolean(
                vipInfo.isVip && Number(vipInfo.tier || 0) > Number(voucher.tier_number || 0)
              );
              const isSameTier = Boolean(
                vipInfo.isVip && Number(vipInfo.tier || 0) === Number(voucher.tier_number || 0)
              );
              const isUpgradeOverLower = Boolean(
                vipInfo.isVip && Number(vipInfo.tier || 0) < Number(voucher.tier_number || 0)
              );

              return (
                <article
                  key={voucher.id}
                  className={`rounded-2xl border bg-gradient-to-br p-4 flex flex-col justify-between gap-3 shadow-md ${cardTheme}`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                          <Gift className="w-3 h-3" />
                          {getSourceLabel(voucher.source)}
                        </span>
                        <h3 className="text-base font-black text-white mt-1.5">
                          {voucher.plan_name || TIER_NAMES[voucher.tier_number] || 'VIP Pass'}
                        </h3>
                      </div>

                      <div className="inline-flex items-center gap-1 rounded-xl bg-amber-400/20 border border-amber-300/40 px-2.5 py-1 text-xs font-black text-amber-200 shrink-0">
                        <Clock className="w-3.5 h-3.5" />
                        <span>
                          {voucher.duration_days} {isAr ? 'يوم' : 'days'}
                        </span>
                      </div>
                    </div>

                    {voucher.gift_message && (
                      <p className="text-[11px] rounded-xl bg-white/10 px-3 py-1.5 text-slate-200 italic">
                        "{voucher.gift_message}"
                      </p>
                    )}

                    {isHigherActive && (
                      <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-[11px] text-amber-100 flex items-start gap-2">
                        <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                        <span>
                          {isAr
                            ? `باقتك النشطة حالياً (${vipInfo.label}) أعلى من هذه البطاقة. يمكنك تفعيلها فور انتهاء باقتك الحالية حتى لا تخسر مزايا المستوى الأعلى.`
                            : `Your current active plan (${vipInfo.label}) is a higher tier. Activate this pass after it expires so you never lose benefits.`}
                        </span>
                      </div>
                    )}

                    {isUpgradeOverLower && (
                      <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2 text-[11px] text-cyan-100 flex items-start gap-2">
                        <Sparkles className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                        <span>
                          {isAr
                            ? `عند التفعيل سيتم ترقيتك فوراً إلى ${voucher.plan_name}، وحفظ الأيام المتبقية من باقتك الحالية (${vipInfo.label}) تلقائياً كبطاقة في حقيبتك.`
                            : `Activating upgrades you immediately and saves remaining full days from ${vipInfo.label} back into your Bag.`}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-300" dir="ltr">
                      {new Date(voucher.created_at).toLocaleDateString(locale)}
                    </span>

                    <Button
                      type="button"
                      data-testid="activate-vip-voucher-btn"
                      disabled={isHigherActive || activatingId === voucher.id}
                      onClick={() => handleActivate(voucher)}
                      className={`h-9 rounded-xl font-black text-xs px-4 ${
                        isHigherActive
                          ? 'bg-white/10 text-slate-300 border border-white/15 cursor-not-allowed hover:bg-white/10'
                          : 'bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 text-slate-950 shadow-md'
                      }`}
                    >
                      {activatingId === voucher.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin me-1.5" />
                      ) : isHigherActive ? (
                        <Lock className="w-3.5 h-3.5 me-1.5" />
                      ) : (
                        <Crown className="w-3.5 h-3.5 me-1.5" />
                      )}
                      {isHigherActive
                        ? isAr
                          ? 'متاح بعد انتهاء باقتك الأعلى'
                          : 'Wait until higher VIP ends'
                        : isSameTier
                          ? isAr
                            ? `تمديد الاشتراك (+${voucher.duration_days} يوم)`
                            : `Extend Active VIP (+${voucher.duration_days}d)`
                          : isAr
                            ? 'تفعيل الباقة الآن'
                            : 'Activate VIP Now'}
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {historyVouchers.length > 0 && (
          <div className="pt-1 border-t border-white/10">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white"
            >
              {showHistory ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              {isAr
                ? `سجل البطاقات المفعّلة سابقاً (${historyVouchers.length})`
                : `Previously activated passes (${historyVouchers.length})`}
            </button>

            {showHistory && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {historyVouchers.map((hv) => (
                  <div
                    key={hv.id}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{hv.plan_name}</div>
                        <div className="text-[10px] text-slate-400">
                          {hv.duration_days} {isAr ? 'يوم' : 'days'} · {getSourceLabel(hv.source)}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] text-emerald-300 font-semibold shrink-0" dir="ltr">
                      {hv.activated_at ? new Date(hv.activated_at).toLocaleDateString(locale) : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
