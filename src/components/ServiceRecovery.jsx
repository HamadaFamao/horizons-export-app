import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// This shell has no API, session or router dependency: it can render during an outage.
export default function ServiceRecovery({ failed = false, step, onRetry }) {
  const { t, i18n } = useTranslation();
  const [slow, setSlow] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [offline, setOffline] = useState(() => !navigator.onLine);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 12000);
    const changed = () => setOffline(!navigator.onLine);
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', changed);
      window.removeEventListener('offline', changed);
    };
  }, []);

  const unavailable = failed || slow || offline;
  const stepKeys = {
    session: 's4.system.serviceRecovery.steps.session',
    verify: 's4.system.serviceRecovery.steps.verify',
    profile: 's4.system.serviceRecovery.steps.profile',
  };

  if (!unavailable) {
    return (
      <main dir={i18n.dir()} className="min-h-screen bg-background" aria-busy="true">
        <span className="sr-only" role="status">
          {t('s4.system.serviceRecovery.loading')}
        </span>
      </main>
    );
  }

  return (
    <main dir={i18n.dir()} className="min-h-screen bg-rose-50 text-slate-800 flex flex-col">
      <header className="p-6 border-b border-rose-100 text-2xl font-bold text-rose-600">
        {t('s4.system.serviceRecovery.brand')}
      </header>
      <section className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md text-center" role="status" aria-live="polite">
          <h1 className="text-2xl font-semibold mb-3">
            {offline
              ? t('s4.system.serviceRecovery.offlineTitle')
              : t('s4.system.serviceRecovery.slowTitle')}
          </h1>
          <p>
            {unavailable
              ? t('s4.system.serviceRecovery.unavailableDesc')
              : t('s4.system.serviceRecovery.connectingDesc')}
          </p>
          {step && stepKeys[step] && <p className="mt-3 text-sm">{t(stepKeys[step])}</p>}
          {unavailable && (
            <button
              disabled={retrying}
              className="mt-6 rounded-xl bg-rose-600 text-white px-6 py-3 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4"
              onClick={async () => {
                if (!onRetry) {
                  window.location.reload();
                  return;
                }
                setRetrying(true);
                try {
                  await onRetry();
                } finally {
                  setRetrying(false);
                }
              }}
            >
              {retrying
                ? t('s4.system.serviceRecovery.retryingButton')
                : t('s4.system.serviceRecovery.retryButton')}
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
