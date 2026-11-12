import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, Share, MoreVertical, Monitor, PlusSquare, Menu as MenuIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

// True once the app is actually running as an installed PWA (Chromium's
// display-mode media query, or iOS Safari's legacy navigator.standalone flag).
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

const INSTRUCTIONS = {
  'android-chrome': {
    label: 'Android · Chrome',
    steps: [
      { icon: MoreVertical, text: 'Tap the ⋮ menu in the top-right corner' },
      { icon: PlusSquare, text: 'Choose "Add to Home Screen" or "Install App"' },
    ],
  },
  samsung: {
    label: 'Samsung Internet',
    steps: [
      { icon: MenuIcon, text: 'Open the browser menu' },
      { icon: PlusSquare, text: 'Tap "Add page to"' },
      { icon: Download, text: 'Choose "Home screen"' },
    ],
  },
  'ios-safari': {
    label: 'iPhone · Safari',
    steps: [
      { icon: Share, text: 'Tap the Share button' },
      { icon: PlusSquare, text: 'Choose "Add to Home Screen"' },
    ],
  },
  'desktop-chrome': {
    label: 'Desktop · Chrome',
    steps: [
      { icon: Monitor, text: 'Click the Install icon in the address bar' },
    ],
  },
  generic: {
    label: 'Your browser',
    steps: [
      { icon: MenuIcon, text: 'Open your browser menu' },
      { icon: PlusSquare, text: 'Look for "Install App" or "Add to Home Screen"' },
    ],
  },
};

/**
 * Floating install button for the Famo PWA.
 *
 * Chromium browsers may fire `beforeinstallprompt`, in which case we save the
 * event and trigger the native install flow. Browsers that never fire it
 * (iOS Safari, Firefox, browsers where the prompt already fired once this
 * session, etc.) fall back to a branded modal with manual steps - the button
 * itself is always visible so users always have a way to install.
 */
export default function PwaInstallButton() {
  const location = useLocation();
  const [deferredPrompt, setDeferredPrompt] = useState(() => window.famoInstallOffer?.snapshot().event ?? null);
  const [isHidden, setIsHidden] = useState(() => isStandaloneDisplay() || !!window.famoInstallOffer?.snapshot().installed);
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
    // Consume once, synchronously within the click's user activation.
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

  // Keep the meeting toolbar clear; installation remains available elsewhere.
  if (isHidden || location.pathname.startsWith('/live/') || (location.pathname === '/live' && new URLSearchParams(location.search).has('create')) || (location.pathname === '/profile' && new URLSearchParams(location.search).get('space') === 'family-meeting')) return null;

  const instructions = INSTRUCTIONS[platform] ?? INSTRUCTIONS.generic;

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
            aria-label={deferredPrompt ? "Install Famo app" : "How to install Famo"}
            className="relative h-auto gap-2 rounded-full px-5 py-3.5 text-sm font-semibold text-white shadow-xl shadow-rose-500/30 bg-gradient-to-r from-rose-500 via-pink-500 to-orange-500 hover:from-rose-600 hover:via-pink-600 hover:to-orange-600 transition-transform duration-300 hover:scale-105 active:scale-95"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">{deferredPrompt ? "Install App" : "How to install"}</span>
            <span className="sm:hidden">{deferredPrompt ? "Install" : "Install help"}</span>
          </Button>
        </div>
      </div>

      <Dialog open={showInstructions} onOpenChange={setShowInstructions}>
        <DialogContent className="max-w-sm rounded-2xl sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto mb-1 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-r from-rose-500 to-orange-500 shadow-lg shadow-rose-500/30">
              <Download className="h-6 w-6 text-white" />
            </div>
            <DialogTitle className="text-center text-xl">Install Famo</DialogTitle>
            <DialogDescription className="text-center">
              Add Famo to your home screen for a faster, full-screen experience.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {instructions.label}
            </p>
            <ol className="space-y-2">
              {instructions.steps.map(({ icon: Icon, text }, index) => (
                <li
                  key={text}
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
            Got it
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
