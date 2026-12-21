import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown,
  Check,
  Copy,
  Download,
  ExternalLink,
  Menu as MenuIcon,
  Monitor,
  MoreVertical,
  PlusSquare,
  Share,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { detectPwaPlatform, isIosPlatform } from '@/lib/pwaInstallPlatform';

const isStandaloneDisplay = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
};

export default function PwaInstallButton() {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');
  const location = useLocation();
  const [deferredPrompt, setDeferredPrompt] = useState(
    () => window.famoInstallOffer?.snapshot().event ?? null
  );
  const [isHidden, setIsHidden] = useState(
    () => isStandaloneDisplay() || !!window.famoInstallOffer?.snapshot().installed
  );
  const [showInstructions, setShowInstructions] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const platform = useMemo(() => {
    if (typeof navigator === 'undefined') return 'generic';
    return detectPwaPlatform(
      navigator.userAgent,
      navigator.platform,
      navigator.maxTouchPoints
    );
  }, []);
  const isIos = isIosPlatform(platform);

  useEffect(() => {
    const sync = () => {
      const state = window.famoInstallOffer?.snapshot();
      setDeferredPrompt(state?.event ?? null);
      setIsHidden(isStandaloneDisplay() || !!state?.installed);
      if (state?.installed) setShowInstructions(false);
    };
    window.addEventListener('famo-install-change', sync);
    sync();
    return () => window.removeEventListener('famo-install-change', sync);
  }, []);

  const handleInstallClick = useCallback(async () => {
    const offer = window.famoInstallOffer?.take();
    if (offer) {
      try {
        await offer.prompt();
        const choice = await offer.userChoice;
        if (choice?.outcome === 'accepted') setIsHidden(true);
      } catch {
        setShowInstructions(true);
      }
      return;
    }
    setShowInstructions(true);
  }, []);

  const handleCopyLink = useCallback(async () => {
    const url =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://getfamo.com';
    try {
      await navigator.clipboard?.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  }, []);

  const instructionsMap = useMemo(
    () => ({
      'android-chrome': {
        label: t('s4.system.pwa.platforms.androidChrome.label'),
        steps: [
          { icon: MoreVertical, text: t('s4.system.pwa.platforms.androidChrome.step1') },
          { icon: PlusSquare, text: t('s4.system.pwa.platforms.androidChrome.step2') },
        ],
      },
      samsung: {
        label: t('s4.system.pwa.platforms.samsung.label'),
        steps: [
          { icon: MenuIcon, text: t('s4.system.pwa.platforms.samsung.step1') },
          { icon: PlusSquare, text: t('s4.system.pwa.platforms.samsung.step2') },
          { icon: Download, text: t('s4.system.pwa.platforms.samsung.step3') },
        ],
      },
      'ios-in-app': {
        label: isAr ? 'آيفون · متصفح داخل التطبيق' : 'iPhone · In-App Browser',
        notice: isAr
          ? 'المتصفح داخل واتساب أو فيسبوك أو إنستغرام لا يدعم التثبيت المباشر. افتح الرابط في Safari أولاً لإظهار خيار التثبيت.'
          : 'In-app browsers (WhatsApp, Facebook, Instagram, TikTok) hide "Add to Home Screen". Open this link in Safari first.',
        steps: [
          {
            icon: ExternalLink,
            text: isAr
              ? 'اضغط على زر القائمة (•••) أو أيقونة Safari واختر «فتح في سفاري»، أو انسخ الرابط بالأسفل والصقه في Safari.'
              : 'Tap (•••) or the Safari icon and choose "Open in Safari", or copy the link below and paste it in Safari.',
          },
          {
            icon: Share,
            text: isAr
              ? 'في Safari اضغط على زر المشاركة (↑) أسفل الشاشة.'
              : 'In Safari, tap the Share button (↑) at the bottom of the screen.',
          },
          {
            icon: PlusSquare,
            text: isAr
              ? 'اختر «إضافة إلى الشاشة الرئيسية» ثم اضغط «إضافة».'
              : 'Choose "Add to Home Screen", then tap "Add".',
          },
        ],
      },
      'ios-chrome': {
        label: isAr ? 'آيفون · كروم / إيدج' : 'iPhone · Chrome / Edge',
        steps: [
          {
            icon: Share,
            text: isAr
              ? 'اضغط على أيقونة المشاركة (↑) في أعلى الشاشة بجوار شريط العنوان.'
              : 'Tap the Share icon (↑) at the top-right next to the address bar.',
          },
          {
            icon: PlusSquare,
            text: isAr
              ? 'مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية».'
              : 'Scroll down and choose "Add to Home Screen".',
          },
          {
            icon: Check,
            text: isAr
              ? 'اضغط «إضافة» ليظهر تطبيق فامو على شاشتك الرئيسية.'
              : 'Tap "Add" to place Famo on your home screen.',
          },
        ],
      },
      'ios-safari': {
        label: isAr ? 'آيفون · سفاري' : 'iPhone · Safari',
        steps: [
          {
            icon: Share,
            text: isAr
              ? 'اضغط على زر المشاركة (↑) في أسفل منتصف شاشة Safari.'
              : 'Tap the Share button (↑) at the bottom center of Safari.',
          },
          {
            icon: PlusSquare,
            text: isAr
              ? 'مرّر للأسفل واختر «إضافة إلى الشاشة الرئيسية».'
              : 'Scroll down and choose "Add to Home Screen".',
          },
          {
            icon: Check,
            text: isAr
              ? 'اضغط «إضافة» في الزاوية العلوية ليظهر تطبيق فامو على شاشتك.'
              : 'Tap "Add" in the top corner to place Famo on your home screen.',
          },
        ],
      },
      'desktop-chrome': {
        label: t('s4.system.pwa.platforms.desktopChrome.label'),
        steps: [{ icon: Monitor, text: t('s4.system.pwa.platforms.desktopChrome.step1') }],
      },
      generic: {
        label: t('s4.system.pwa.platforms.generic.label'),
        steps: [
          { icon: MenuIcon, text: t('s4.system.pwa.platforms.generic.step1') },
          { icon: PlusSquare, text: t('s4.system.pwa.platforms.generic.step2') },
        ],
      },
    }),
    [t, isAr]
  );

  if (
    isHidden ||
    location.pathname.startsWith('/live/') ||
    location.pathname.startsWith('/rooms/') ||
    location.pathname.startsWith('/games') ||
    (location.pathname === '/live' && new URLSearchParams(location.search).has('create')) ||
    (location.pathname === '/profile' &&
      new URLSearchParams(location.search).get('space') === 'family-meeting')
  ) {
    return null;
  }

  const instructions = instructionsMap[platform] ?? instructionsMap.generic;

  return (
    <>
      <div className="fixed z-[60] right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:right-6 md:bottom-6">
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 animate-pwa-pulse-ring"
          />
          <Button
            type="button"
            onClick={handleInstallClick}
            aria-label={
              deferredPrompt || isIos
                ? t('s4.system.pwa.installAria')
                : t('s4.system.pwa.howToInstallAria')
            }
            className="relative h-auto gap-2 rounded-full px-5 py-3.5 text-sm font-semibold text-white shadow-xl shadow-rose-500/30 bg-gradient-to-r from-rose-500 via-pink-500 to-orange-500 hover:from-rose-600 hover:via-pink-600 hover:to-orange-600 transition-transform duration-300 hover:scale-105 active:scale-95"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">
              {deferredPrompt || isIos
                ? t('s4.system.pwa.installApp', { defaultValue: isAr ? 'تثبيت التطبيق' : 'Install App' })
                : t('s4.system.pwa.installApp', { defaultValue: isAr ? 'تثبيت التطبيق' : 'Install App' })}
            </span>
            <span className="sm:hidden">
              {deferredPrompt || isIos
                ? t('s4.system.pwa.installShort', { defaultValue: isAr ? 'تثبيت' : 'Install' })
                : t('s4.system.pwa.installShort', { defaultValue: isAr ? 'تثبيت' : 'Install' })}
            </span>
          </Button>
        </div>
      </div>

      <Dialog open={showInstructions} onOpenChange={setShowInstructions}>
        <DialogContent dir={i18n.dir()} className="max-w-sm rounded-2xl sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-r from-rose-500 to-orange-500 shadow-lg shadow-rose-500/30">
              <Download className="h-6 w-6 text-white" />
            </div>
            <DialogTitle className="text-center text-xl">
              {t('s4.system.pwa.dialogTitle')}
            </DialogTitle>
            <DialogDescription className="text-center">
              {isIos
                ? isAr
                  ? 'أضف فامو إلى شاشتك الرئيسية بضغطتين فقط لتشغيله كتطبيق كامل الشاشة.'
                  : 'Add Famo to your Home Screen in 2 quick taps for a full-screen app experience.'
                : t('s4.system.pwa.dialogDescription')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {instructions.label}
            </p>

            {instructions.notice && (
              <div
                data-testid="pwa-ios-in-app-notice"
                className="rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100"
              >
                {instructions.notice}
              </div>
            )}

            <ol className="space-y-2">
              {instructions.steps.map(({ icon: Icon, text }, index) => (
                <li
                  key={index}
                  className="flex items-center gap-3 rounded-xl bg-muted/60 px-3 py-2.5"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-rose-500 to-orange-500 text-xs font-bold text-white">
                    {index + 1}
                  </span>
                  <Icon className="h-4 w-4 shrink-0 text-rose-500" />
                  <span className="text-sm text-foreground">{text}</span>
                </li>
              ))}
            </ol>

            {platform === 'ios-in-app' && (
              <Button
                type="button"
                variant="outline"
                data-testid="pwa-ios-copy-link-btn"
                onClick={() => void handleCopyLink()}
                className="w-full gap-2 rounded-xl border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-100"
              >
                {copiedLink ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                <span>
                  {copiedLink
                    ? isAr
                      ? 'تم نسخ رابط فامو ✓'
                      : 'Famo link copied ✓'
                    : isAr
                      ? 'نسخ رابط فامو للفتح في Safari'
                      : 'Copy Famo link for Safari'}
                </span>
              </Button>
            )}
          </div>

          <Button
            type="button"
            onClick={() => setShowInstructions(false)}
            className="w-full rounded-full bg-gradient-to-r from-rose-500 via-pink-500 to-orange-500 text-white hover:from-rose-600 hover:via-pink-600 hover:to-orange-600"
          >
            {t('s4.system.pwa.gotIt')}
          </Button>

          {platform === 'ios-safari' && (
            <div
              data-testid="pwa-ios-safari-pointer"
              className="flex items-center justify-center gap-1.5 pt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400"
            >
              <ArrowDown className="h-4 w-4 animate-bounce" />
              <span>
                {isAr
                  ? 'اضغط زر المشاركة (↑) بالأسفل'
                  : 'Tap Share (↑) at the bottom bar'}
              </span>
              <ArrowDown className="h-4 w-4 animate-bounce" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
