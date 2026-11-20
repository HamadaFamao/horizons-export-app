import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Download, Share, MoreVertical, Monitor, PlusSquare, Menu as MenuIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

const isStandaloneDisplay = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
};

const detectPlatform = () => {
  if (typeof navigator === 'undefined') return 'generic';
  const ua = navigator.userAgent || '';

  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios-safari';

  if (/SamsungBrowser/i.test(ua)) return 'samsung';
  if (/Android/i.test(ua)) return 'android-chrome';
  if (/Chrome|Chromium|Edg\//i.test(ua)) return 'desktop-chrome';

  return 'generic';
};

export default function PwaInstallButton() {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const [deferredPrompt, setDeferredPrompt] = useState(
    () => window.famoInstallOffer?.snapshot().event ?? null
  );
  const [isHidden, setIsHidden] = useState(
    () => isStandaloneDisplay() || !!window.famoInstallOffer?.snapshot().installed
  );
  const [showInstructions, setShowInstructions] = useState(false);
  const platform = useMemo(() => detectPlatform(), []);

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
      'ios-safari': {
        label: t('s4.system.pwa.platforms.iosSafari.label'),
        steps: [
          { icon: Share, text: t('s4.system.pwa.platforms.iosSafari.step1') },
          { icon: PlusSquare, text: t('s4.system.pwa.platforms.iosSafari.step2') },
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
    [t]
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
              deferredPrompt
                ? t('s4.system.pwa.installAria')
                : t('s4.system.pwa.howToInstallAria')
            }
            className="relative h-auto gap-2 rounded-full px-5 py-3.5 text-sm font-semibold text-white shadow-xl shadow-rose-500/30 bg-gradient-to-r from-rose-500 via-pink-500 to-orange-500 hover:from-rose-600 hover:via-pink-600 hover:to-orange-600 transition-transform duration-300 hover:scale-105 active:scale-95"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">
              {deferredPrompt ? t('s4.system.pwa.installApp') : t('s4.system.pwa.howToInstall')}
            </span>
            <span className="sm:hidden">
              {deferredPrompt ? t('s4.system.pwa.installShort') : t('s4.system.pwa.installHelpShort')}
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
              {t('s4.system.pwa.dialogDescription')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {instructions.label}
            </p>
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
          </div>

          <Button
            type="button"
            onClick={() => setShowInstructions(false)}
            className="w-full rounded-full bg-gradient-to-r from-rose-500 via-pink-500 to-orange-500 text-white hover:from-rose-600 hover:via-pink-600 hover:to-orange-600"
          >
            {t('s4.system.pwa.gotIt')}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
