import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { qualityMode } from '@/lib/qualityGate';
import QualityWizard from '@/components/QualityWizard';
import { useLocation, useNavigate } from 'react-router-dom';

const QualityContext = createContext({ requireQuality: () => true, status: null });
export const useQualityGate = () => useContext(QualityContext);

export function QualityGateProvider({ children }) {
  const { session, loading, signOut } = useAuth();
  const { t, i18n } = useTranslation();
  const dir = i18n.dir();
  const id = session?.user?.id;
  const location = useLocation();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);
  const [deferred, setDeferred] = useState(false);
  const [requested, setRequested] = useState(false);
  const version = useRef(0);
  const lastCheckedAtRef = useRef(0);
  const completeRef = useRef(false);

  const refresh = useCallback(async () => {
    if (!id) return;
    const request = ++version.current;
    try {
      const { data, error: failure } = await supabase.rpc('profile_quality_status');
      if (request !== version.current) return;
      if (failure?.code === 'PGRST202') {
        lastCheckedAtRef.current = Date.now();
        completeRef.current = true;
        setResult({ id, enabled: false });
        setError(false);
        return;
      }
      if (failure || !data) {
        setError(true);
        return;
      }
      lastCheckedAtRef.current = Date.now();
      completeRef.current = Boolean(data.complete || data.enabled === false);
      setResult({ ...data, id });
      setError(false);
    } catch {
      if (request === version.current) setError(true);
    }
  }, [id]);

  useEffect(() => {
    lastCheckedAtRef.current = 0;
    completeRef.current = false;
    setResult(null);
    setError(false);
    setRequested(false);
    try {
      setDeferred(sessionStorage.getItem(`famo-quality-later:${id}`) === '1');
    } catch {
      setDeferred(false);
    }
    refresh();
    const focus = () => {
      if (document.visibilityState !== 'visible') return;
      if (completeRef.current || Date.now() - lastCheckedAtRef.current < 120000) return;
      refresh();
    };
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => {
      version.current++;
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
    };
  }, [id, refresh]);

  const status = result?.id === id ? result : null;
  const familyRoute =
    location.pathname === '/profile' &&
    (new URLSearchParams(location.search).get('space') || '').startsWith('family');

  const requireQuality = () => {
    if (!id) return true;
    if (!status || error || (status.enabled && !status.complete)) {
      setRequested(true);
      refresh();
      return false;
    }
    return true;
  };

  const later = () => {
    if (!status?.existing) return;
    setDeferred(true);
    setRequested(false);
    try {
      sessionStorage.setItem(`famo-quality-later:${id}`, '1');
    } catch {
      /* In-memory Later still works. */
    }
  };

  let content = children;
  if (!loading && id) {
    const mode = qualityMode(status, deferred);
    if (error || !status) {
      content = (
        <main className="min-h-[100dvh] grid place-items-center bg-rose-50 p-6" dir={dir}>
          <div className="max-w-sm text-center space-y-4">
            <p role="status">
              {error
                ? t('s4.system.qualityGate.openProfileError')
                : t('s4.system.qualityGate.preparingPlace')}
            </p>
            {error && (
              <button className="rounded-xl bg-rose-600 text-white px-5 py-3" onClick={refresh}>
                {t('s4.system.qualityGate.tryAgain')}
              </button>
            )}
            <button className="block mx-auto p-3 underline" onClick={signOut}>
              {t('s4.system.qualityGate.signOut')}
            </button>
          </div>
        </main>
      );
    } else if (mode === 'required' || mode === 'optional' || (requested && !status.complete)) {
      content = (
        <QualityWizard
          key={id}
          status={status}
          userId={id}
          onComplete={async () => {
            await refresh();
            setRequested(false);
          }}
          onLater={status.existing ? later : null}
        />
      );
    } else if (familyRoute && status.enabled && !status.complete) {
      content = (
        <main dir={dir} className="min-h-[100dvh] grid place-items-center bg-rose-50 p-6">
          <section className="max-w-md rounded-3xl bg-white p-8 space-y-4">
            <h1 className="text-2xl font-bold">{t('s4.system.qualityGate.familyPromptTitle')}</h1>
            <p>{t('s4.system.qualityGate.familyPromptDesc')}</p>
            <button
              className="min-h-12 rounded-xl bg-rose-600 text-white px-5"
              onClick={() => setRequested(true)}
            >
              {t('s4.system.qualityGate.completeProfile')}
            </button>
            <button className="min-h-12 px-5 underline" onClick={() => navigate('/')}>
              {t('s4.system.qualityGate.keepBrowsing')}
            </button>
          </section>
        </main>
      );
    }
  }

  return (
    <QualityContext.Provider value={{ status, requireQuality, refresh }}>
      {content}
    </QualityContext.Provider>
  );
}
