import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Coins,
  Copy,
  Gem,
  Link2,
  Percent,
  RefreshCw,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { buildUserReferralUrl } from '@/lib/userReferralApi';

const FALLBACK_AVATAR = '/default-avatar.svg';

export default function UserReferralPanel({
  open,
  onClose,
  hub,
  loading = false,
  onRefresh,
  defaultPath = null,
  pathOptions = [],
}) {
  const { i18n } = useTranslation();
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const [copied, setCopied] = useState(false);

  const resolvedDefaultPath =
    defaultPath ||
    (typeof window !== 'undefined'
      ? `${window.location.pathname || '/'}${window.location.search || ''}`
      : '/');
  const [selectedPath, setSelectedPath] = useState(resolvedDefaultPath);

  useEffect(() => {
    if (open) {
      setSelectedPath(resolvedDefaultPath);
    }
  }, [open, resolvedDefaultPath]);

  if (!open || !hub?.enabled) return null;

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://getfamo.com';
  const shareUrl = buildUserReferralUrl(origin, hub.referral_code, selectedPath);
  const totals = hub.totals || {};
  const referredUsers = Array.isArray(hub.referred_users) ? hub.referred_users : [];
  const ratePct = Number(hub.commission_rate ?? 5);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({
        title: isAr ? 'تم نسخ رابط الإحالة ✓' : 'Referral link copied ✓',
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({
        title: isAr ? 'تعذّر النسخ التلقائي' : 'Copy unavailable',
        variant: 'destructive',
      });
    }
  };

  const handleShare = async () => {
    const shareTitle = isAr ? 'انضم إليّ في FAMO' : 'Join me on FAMO';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: isAr
            ? 'انضم إليّ في FAMO عبر رابط الدعوة الخاص بي!'
            : 'Join me on FAMO using my personal invite link!',
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    await handleCopy();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 backdrop-blur-xs"
      data-testid="user-referral-panel"
    >
      <div className="w-full sm:max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl dark:bg-slate-900 dark:border dark:border-slate-800">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-rose-100 bg-gradient-to-r from-rose-50 via-white to-amber-50 px-4 py-3.5 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
              <Link2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-base font-extrabold text-gray-900 dark:text-slate-100">
                {isAr ? 'رابط الإحالة والأرباح' : 'My Referral Link & Rewards'}
              </h2>
              <p className="truncate text-[11px] text-gray-500 dark:text-slate-400">
                {isAr
                  ? `عمولة دائمة ${ratePct}% من قيمة شحن كل حساب يدخل من رابطك (جواهر)`
                  : `Permanent ${ratePct}% commission in Gems from every invited user recharge`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading}
                aria-label={isAr ? 'تحديث' : 'Refresh'}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Shareable Link Card */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/60 dark:bg-emerald-950/30 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900 dark:text-emerald-200">
                {isAr ? 'رابط الدعوة الخاص بك' : 'Your Personal Invite Link'}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-extrabold text-emerald-700 border border-emerald-200 dark:bg-slate-900 dark:text-emerald-300 dark:border-emerald-800">
                {hub.referral_code}
              </span>
            </div>

            {Array.isArray(pathOptions) && pathOptions.length > 0 && (
              <div
                className="flex flex-wrap items-center gap-1.5"
                data-testid="referral-destination-pills"
              >
                {pathOptions.map((opt) => {
                  const active = selectedPath === opt.path;
                  return (
                    <button
                      key={opt.id || opt.path}
                      type="button"
                      onClick={() => setSelectedPath(opt.path)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                        active
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-100/70 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                dir="ltr"
                className="flex-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-mono text-slate-700 select-all focus:outline-none dark:border-emerald-800 dark:bg-slate-950 dark:text-slate-200"
              />
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCopy}
                  className="flex-1 sm:flex-initial rounded-xl border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100 gap-1.5 dark:bg-slate-900 dark:text-emerald-200 dark:border-emerald-700"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ' : 'Copy'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleShare}
                  className="flex-1 sm:flex-initial rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white gap-1.5"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  {isAr ? 'مشاركة' : 'Share'}
                </Button>
              </div>
            </div>
          </div>

          {/* 4 Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Users className="h-3.5 w-3.5 text-blue-600" />
                <span>{isAr ? 'الحسابات المدعوة' : 'Invited Accounts'}</span>
              </div>
              <p className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100 tabular-nums">
                {Number(totals.referred_count || 0).toLocaleString(locale)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Coins className="h-3.5 w-3.5 text-amber-500" />
                <span>{isAr ? 'إجمالي الشحن' : 'Total Recharges'}</span>
              </div>
              <p className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100 tabular-nums">
                🪙 {Number(totals.total_recharged_coins || 0).toLocaleString(locale)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <Percent className="h-3.5 w-3.5 text-emerald-600" />
                <span>{isAr ? 'نسبة العمولة' : 'Commission Rate'}</span>
              </div>
              <p className="mt-1 text-lg font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                {ratePct}%
              </p>
            </div>

            <div className="rounded-2xl border border-cyan-200 bg-cyan-50/70 p-3 dark:border-cyan-800/60 dark:bg-cyan-950/30">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                <Gem className="h-3.5 w-3.5" />
                <span>{isAr ? 'أرباحك (جواهر)' : 'Earned (Gems)'}</span>
              </div>
              <p className="mt-1 text-lg font-black text-cyan-900 dark:text-cyan-100 tabular-nums">
                💎 {Number(totals.total_commission_gems || 0).toLocaleString(locale)}
              </p>
            </div>
          </div>

          {/* Referred Users List */}
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
              {isAr
                ? `الحسابات المسجّلة عن طريقك (${referredUsers.length})`
                : `Accounts Joined via Your Link (${referredUsers.length})`}
            </h3>

            {referredUsers.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                {isAr
                  ? 'لا توجد حسابات مسجلة عبر رابطك بعد — شارك الرابط وسيتسجل كل حساب يدخل منه مع قيمة شحنه وعمولتك هنا.'
                  : 'No accounts registered via your link yet — share your link to track invited accounts, their recharges, and your Gems earnings here.'}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-950/40">
                {referredUsers.map((item) => (
                  <div
                    key={item.referred_user_id}
                    className="flex items-center justify-between gap-3 p-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={item.avatar_url || FALLBACK_AVATAR}
                        alt={item.display_name}
                        className="h-10 w-10 shrink-0 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                        onError={(e) => {
                          e.currentTarget.src = FALLBACK_AVATAR;
                        }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.display_name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.profile_id ? `#${item.profile_id} · ` : ''}
                          {item.joined_at
                            ? new Date(item.joined_at).toLocaleDateString(locale)
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="text-end shrink-0 space-y-0.5">
                      <p className="text-xs font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                        {isAr ? 'الشحن: ' : 'Recharged: '}
                        🪙 {Number(item.total_recharged_coins || 0).toLocaleString(locale)}
                      </p>
                      <p className="text-xs font-extrabold text-cyan-700 dark:text-cyan-300 tabular-nums">
                        {isAr ? 'عمولتك: ' : 'Your share: '}
                        +💎 {Number(item.commission_gems_earned || 0).toLocaleString(locale)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
