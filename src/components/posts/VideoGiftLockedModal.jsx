import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, CheckCircle2, Circle, Gift, Loader2, Lock, X } from 'lucide-react';
import { getCreatorMonetizationStatus } from '@/lib/phase6Service';
import { cn } from '@/lib/utils';

export default function VideoGiftLockedModal({
  open,
  onOpenChange,
  isOwner = false,
  authorName = '',
  onNavigateMonetization,
}) {
  const { i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const activeLocale = i18n.resolvedLanguage || i18n.language || 'en';

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!open || !isOwner) {
      setStatus(null);
      return undefined;
    }
    setLoading(true);
    getCreatorMonetizationStatus()
      .then((res) => {
        if (active && res?.success) setStatus(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, isOwner]);

  const metrics = status?.metrics || {};
  const t1 = status?.thresholds?.tier1_post_gifts || {};

  const minFollowers = Number(t1.min_followers ?? 500);
  const minViews = Number(t1.min_video_views ?? 1000);
  const minRoomLevel = Number(t1.min_room_level ?? 5);
  const minBroadcastHours = Number(t1.min_broadcast_hours ?? 0);
  const reqClean = t1.require_clean_standing !== false;
  const reqVerified = Boolean(t1.require_verified);

  const curFollowers = Number(metrics.followers_count || 0);
  const curViews = Number(metrics.video_views_count || 0);
  const curRoomLevel = Number(metrics.max_room_level || 0);
  const curBroadcastHours = Number(metrics.broadcast_hours || 0);

  const checklist = [
    {
      key: 'followers',
      label: isAr ? 'المتابعون' : 'Followers',
      valueText: `${curFollowers.toLocaleString(activeLocale)} / ${minFollowers.toLocaleString(activeLocale)}`,
      met: curFollowers >= minFollowers,
      show: minFollowers > 0,
    },
    {
      key: 'views',
      label: isAr ? 'مشاهدات الفيديو' : 'Video Views',
      valueText: `${curViews.toLocaleString(activeLocale)} / ${minViews.toLocaleString(activeLocale)}`,
      met: curViews >= minViews,
      show: minViews > 0,
    },
    {
      key: 'room_level',
      label: isAr ? 'مستوى الغرفة' : 'Room Level',
      valueText: `${curRoomLevel.toLocaleString(activeLocale)} / ${minRoomLevel.toLocaleString(activeLocale)}`,
      met: curRoomLevel >= minRoomLevel,
      show: minRoomLevel > 0,
    },
    {
      key: 'broadcast',
      label: isAr ? 'ساعات البث' : 'Broadcast Hours',
      valueText: `${curBroadcastHours.toLocaleString(activeLocale)} / ${minBroadcastHours.toLocaleString(activeLocale)}`,
      met: curBroadcastHours >= minBroadcastHours,
      show: minBroadcastHours > 0,
    },
    {
      key: 'clean',
      label: isAr ? 'سجل حساب سليم بدون مخالفات' : 'Clean account standing',
      valueText: metrics.clean_standing !== false ? (isAr ? 'مستوفى' : 'Met') : (isAr ? 'مقيد' : 'Restricted'),
      met: metrics.clean_standing !== false,
      show: reqClean,
    },
    {
      key: 'verified',
      label: isAr ? 'توثيق الحساب' : 'Verified account',
      valueText: metrics.is_verified ? (isAr ? 'موثق' : 'Verified') : (isAr ? 'غير موثق' : 'Not verified'),
      met: Boolean(metrics.is_verified),
      show: reqVerified,
    },
  ].filter((item) => item.show);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[129] bg-black/65 backdrop-blur-xs" />
        <Dialog.Content
          dir={isRtl ? 'rtl' : 'ltr'}
          className="fixed left-1/2 top-1/2 z-[130] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <Gift className="h-6 w-6 opacity-75" />
                <span className="absolute -bottom-1 -end-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-slate-800 text-white dark:border-slate-900 dark:bg-amber-400 dark:text-slate-950">
                  <Lock className="h-2.5 w-2.5" />
                </span>
              </div>
              <div>
                <Dialog.Title className="text-base font-extrabold text-slate-900 dark:text-white">
                  {isAr ? 'صندوق الهدايا مقفل' : 'Gift Box Locked'}
                </Dialog.Title>
                <Dialog.Description className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {isOwner
                    ? isAr
                      ? 'استوفِ شروط المستوى الأول لتفعيل استلام الهدايا على فيديوهاتك.'
                      : 'Complete Tier 1 requirements to unlock video gifts.'
                    : isAr
                      ? `لم يفعّل ${authorName || 'صانع المحتوى'} ميزة الهدايا بعد.`
                      : `${authorName || 'This creator'} hasn't unlocked video gifts yet.`}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>

          {isOwner ? (
            <div className="mt-4 space-y-2.5">
              {loading ? (
                <div className="flex items-center justify-center py-6 text-amber-500">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  {checklist.map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                        {item.met ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                        <span>{item.label}</span>
                      </span>
                      <span
                        className={cn(
                          'font-bold tabular-nums',
                          item.met ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                        )}
                      >
                        {item.valueText}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {onNavigateMonetization && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange?.(false);
                    onNavigateMonetization();
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-sm transition hover:opacity-95"
                >
                  <span>{isAr ? 'الانتقال إلى شروط تحقيق الدخل' : 'Open Creator Monetization'}</span>
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              {isAr
                ? 'صندوق الهدايا متاح فقط لصنّاع المحتوى المستوفين لشروط الأهلية (المتابعين، مشاهدات الفيديو، ونشاط الحساب).'
                : 'Gift boxes on videos unlock automatically once the creator meets Famo creator eligibility thresholds.'}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => onOpenChange?.(false)}
              className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {isAr ? 'حسناً' : 'Got it'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
