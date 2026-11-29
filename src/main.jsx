import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from '@/App';
import '@/index.css';
import { initialLocaleReady } from '@/i18n';

import { ThemeProvider } from '@/contexts/ThemeContext';
import { AuthProvider } from '@/contexts/AuthContext';
import AppErrorBoundary from '@/components/AppErrorBoundary';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { MiniRoomProvider } from '@/contexts/MiniRoomContext';
import ServiceRecovery from '@/components/ServiceRecovery';

import { setupGlobalErrorHandlers } from '@/lib/globalErrorLogger';

const LOOPBACK_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

function setupServiceWorkerLifecycle() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  const hostname = window.location?.hostname || '';
  const isLoopback = LOOPBACK_HOSTNAMES.includes(hostname) || hostname === '::1';

  if (import.meta.env.DEV || isLoopback) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    void Promise.all([
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
        .catch(() => {}),
      'caches' in window
        ? caches
            .keys()
            .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
            .catch(() => {})
        : Promise.resolve(),
    ]).then(() => {
      try {
        if (hadController && !sessionStorage.getItem('famo_sw_purged_v2')) {
          sessionStorage.setItem('famo_sw_purged_v2', '1');
          window.location.reload();
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    });
    return;
  }

  if (import.meta.env.PROD && !LOOPBACK_HOSTNAMES.includes(hostname)) {
    const SW_RELOAD_GUARD_KEY = 'famo_sw_reloaded_at';
    const SW_RELOAD_COOLDOWN_MS = 15000;
    let refreshing = false;
    let pendingReloadTimer = null;
    const hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);

    const hasActiveVoiceHost = () =>
      Boolean(document.querySelector('[data-persistent-voice-host]'));

    const canSafelyReload = () => {
      try {
        const lastReloadAt = Number(sessionStorage.getItem(SW_RELOAD_GUARD_KEY) || 0);
        if (Number.isFinite(lastReloadAt) && Date.now() - lastReloadAt < SW_RELOAD_COOLDOWN_MS) {
          return false;
        }
        sessionStorage.setItem(SW_RELOAD_GUARD_KEY, String(Date.now()));
      } catch {
        // Ignore sessionStorage restrictions
      }
      return true;
    };

    const stopPendingReloadWatchers = () => {
      if (pendingReloadTimer !== null) {
        window.clearInterval(pendingReloadTimer);
        pendingReloadTimer = null;
      }
      window.removeEventListener('popstate', flushPendingSwReload);
    };

    const executeGuardedReload = () => {
      if (refreshing) return;
      refreshing = true;
      window.__famoSwReloadPending = false;
      stopPendingReloadWatchers();
      if (!canSafelyReload()) return;
      window.location.reload();
    };

    function flushPendingSwReload() {
      if (!window.__famoSwReloadPending || refreshing) return;
      if (hasActiveVoiceHost()) return;
      executeGuardedReload();
    }

    const scheduleDeferredReload = () => {
      window.__famoSwReloadPending = true;
      window.addEventListener('popstate', flushPendingSwReload);
      if (pendingReloadTimer === null) {
        pendingReloadTimer = window.setInterval(flushPendingSwReload, 10000);
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadControllerAtBoot || refreshing) return;
      if (hasActiveVoiceHost()) {
        scheduleDeferredReload();
        return;
      }
      executeGuardedReload();
    });

    const registerProdSw = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          reg.update().catch(() => {});
        })
        .catch(() => {});
    };
    const triggerSwUpdate = () => {
      if (document.visibilityState !== 'visible') return;
      if (window.__famoSwReloadPending) {
        flushPendingSwReload();
        if (refreshing) return;
      }
      if (hasActiveVoiceHost()) return;
      navigator.serviceWorker
        .getRegistration?.()
        .then((reg) => reg?.update?.().catch(() => {}))
        .catch(() => {});
    };
    document.addEventListener('visibilitychange', triggerSwUpdate);
    if (document.readyState === 'complete') {
      registerProdSw();
    } else {
      window.addEventListener('load', registerProdSw, { once: true });
    }
  }
}

// Initialize Service Worker purge/registration & global error handlers immediately
setupServiceWorkerLifecycle();
setupGlobalErrorHandlers();

// Rendering must never depend on backend availability.
const LoadingFallback = () => <ServiceRecovery />;

async function bootstrap() {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    console.error('[System] Root element #root not found.');
    return;
  }

  await initialLocaleReady.catch(() => {});

  console.log('[System] Bootstrapping App...');

  ReactDOM.createRoot(rootEl).render(
    <Suspense fallback={<LoadingFallback />}>
      <AppErrorBoundary>
        <BrowserRouter>
          <AuthProvider>
            <LanguageProvider>
              <MiniRoomProvider>
                <ThemeProvider>
                  <App />
                </ThemeProvider>
              </MiniRoomProvider>
            </LanguageProvider>
          </AuthProvider>
        </BrowserRouter>
      </AppErrorBoundary>
    </Suspense>
  );
}

bootstrap();
