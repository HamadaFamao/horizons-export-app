import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { qualityMode } from '@/lib/qualityGate';
import QualityWizard from '@/components/QualityWizard';
import { useLocation, useNavigate } from 'react-router-dom';

const QualityContext = createContext({ requireQuality: () => true, status: null });
export const useQualityGate = () => useContext(QualityContext);
export function QualityGateProvider({ children, profileAdapter = null }) {
  const { session, loading, signOut } = useAuth();
  const { i18n } = useTranslation();
  const ar = i18n.language.startsWith('ar');
  const id = session?.user?.id;
  const location = useLocation();
  const navigate = useNavigate();
  const [result, setResult] = useState(() => profileAdapter ? { ...profileAdapter.initialStatus, id } : null);
  const [error, setError] = useState(false);
  const [deferred, setDeferred] = useState(false);
  const [requested, setRequested] = useState(false);
  const version = useRef(0);
  const refresh = useCallback(async () => {
    if (!id) return;
    const request = ++version.current;
    try {
    const { data, error: failure } = profileAdapter ? { data: await profileAdapter.readStatus() } : await supabase.rpc('profile_quality_status');
    if (request !== version.current) return;
    // Compatibility only while the foundation has not yet been deployed.
    if (failure?.code === 'PGRST202') { setResult({ id, enabled: false }); setError(false); return; }
    if (failure || !data) { setError(true); return; }
    setResult({ ...data, id }); setError(false);
    } catch { if (request === version.current) setError(true); }
  }, [id, profileAdapter]);
  useEffect(() => {
    if (!profileAdapter) setResult(null); setError(false); setRequested(false);
    try { setDeferred(sessionStorage.getItem(`famo-quality-later:${id}`) === '1'); } catch { setDeferred(false); }
    refresh();
    const focus = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    return () => { version.current++; window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus); };
  }, [id, refresh, profileAdapter]);
  const status = result?.id === id ? result : null;
  const familyRoute = location.pathname === '/profile' && (new URLSearchParams(location.search).get('space') || '').startsWith('family');
  const requireQuality = () => {
    if (!id) return true; // Existing sign-in UI remains authoritative for guests.
    if (!status || error || (status.enabled && !status.complete)) { setRequested(true); refresh(); return false; }
    return true;
  };
  const later = () => {
    if (!status?.existing) return;
    setDeferred(true); setRequested(false);
    try { sessionStorage.setItem(`famo-quality-later:${id}`, '1'); } catch { /* In-memory Later still works. */ }
  };
  let content = children;
  if (!loading && id) {
    const mode = qualityMode(status, deferred);
    if (error || !status) content = <main className="min-h-[100dvh] grid place-items-center bg-rose-50 p-6" dir={ar ? 'rtl' : 'ltr'}><div className="max-w-sm text-center space-y-4"><p role="status">{error ? (ar ? 'مش قادرين نفتح حسابك دلوقتي. جرّب تاني.' : 'We could not open your profile just yet. Please try again.') : (ar ? 'بنجهّز مكانك في Famo…' : 'Getting your place in Famo ready…')}</p>{error && <button className="rounded-xl bg-rose-600 text-white px-5 py-3" onClick={refresh}>{ar ? 'حاول تاني' : 'Try again'}</button>}<button className="block mx-auto p-3 underline" onClick={signOut}>{ar ? 'تسجيل الخروج' : 'Sign out'}</button></div></main>;
    else if (mode === 'required' || mode === 'optional' || (requested && !status.complete) || profileAdapter?.draft.read()) content = <QualityWizard key={id} profileAdapter={profileAdapter} status={status} userId={id} onComplete={async () => { await refresh(); setRequested(false); }} onLater={status.existing ? later : null} />;
    else if (familyRoute && status.enabled && !status.complete) content = <main dir={ar ? 'rtl' : 'ltr'} className="min-h-[100dvh] grid place-items-center bg-rose-50 p-6"><section className="max-w-md rounded-3xl bg-white p-8 space-y-4"><h1 className="text-2xl font-bold">{ar ? 'خلّي عيلتك تعرفك' : 'Help your Family recognize you'}</h1><p>{ar ? 'ضيف صورتك واسمك قبل المشاركة في العيلة. تقدر تكمّل التصفح دلوقتي.' : 'Add your photo and display name before participating in your Family. You can keep browsing in the meantime.'}</p><button className="min-h-12 rounded-xl bg-rose-600 text-white px-5" onClick={() => setRequested(true)}>{ar ? 'كمّل بروفايلك' : 'Complete profile'}</button><button className="min-h-12 px-5 underline" onClick={() => navigate('/')}>{ar ? 'كمّل التصفح' : 'Keep browsing'}</button></section></main>;
  }
  return <QualityContext.Provider value={{ status, requireQuality, refresh }}>{content}</QualityContext.Provider>;
}
