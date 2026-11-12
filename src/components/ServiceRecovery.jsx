import React, { useEffect, useState } from 'react';

// This shell has no API, session or router dependency: it can render during an outage.
export default function ServiceRecovery({ failed = false, step, onRetry }) {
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
  if (!unavailable) return <main className="min-h-screen bg-background" aria-busy="true"><span className="sr-only" role="status">Loading…</span></main>;
  return <main className="min-h-screen bg-rose-50 text-slate-800 flex flex-col">
    <header className="p-6 border-b border-rose-100 text-2xl font-bold text-rose-600">Famo</header>
    <section className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-md text-center" role="status" aria-live="polite">
        <h1 className="text-2xl font-semibold mb-3">{offline ? 'You’re offline' : 'Famo is taking a little longer'}</h1>
        <p>{unavailable ? 'We can’t reach Famo right now. Your saved sign-in has not been cleared. Please try again when the connection is available.' : 'Connecting to your community…'}</p>
        {step && <p className="mt-3 text-sm">{({session:'Waiting for your saved session.',verify:'Waiting to verify your sign-in.',profile:'Waiting to load your account.'})[step]}</p>}
        {unavailable && <button disabled={retrying} className="mt-6 rounded-xl bg-rose-600 text-white px-6 py-3 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4" onClick={async () => {
          if (!onRetry) { window.location.reload(); return; }
          setRetrying(true);
          try { await onRetry(); } finally { setRetrying(false); }
        }}>{retrying ? 'Connecting…' : 'Retry connection'}</button>}
      </div>
    </section>
  </main>;
}
