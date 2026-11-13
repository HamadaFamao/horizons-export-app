import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { connectionCommand } from '@/lib/connections';
import ConnectionUserCard from './ConnectionUserCard';

function resolveConnectionErrorKey(err) {
  const msg = err?.message || '';
  if (msg.includes('profile_quality_required')) return 's1.connections.err_profile_quality';
  if (msg.includes('auth_required')) return 's1.connections.err_auth_required';
  if (msg.includes('request_unavailable')) return 's1.connections.err_request_unavailable';
  if (msg.includes('unavailable')) return 's1.connections.err_unavailable';
  return 's1.connections.err_generic';
}

export default function LegacyConnectionRequests() {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [errorKey, setErrorKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    connectionCommand('requests')
      .then((data) => {
        if (active) {
          setItems(data.items);
          setErrorKey('');
        }
      })
      .catch((e) => {
        if (active) setErrorKey(resolveConnectionErrorKey(e));
      });
    return () => {
      active = false;
    };
  }, [revision]);

  async function respond(target, action) {
    if (busy) return;
    setBusy(true);
    try {
      await connectionCommand('legacy', { target, action });
      setRevision((x) => x + 1);
    } catch (e) {
      setErrorKey(resolveConnectionErrorKey(e));
    } finally {
      setBusy(false);
    }
  }

  if (!items.length && !errorKey) return null;

  return (
    <section className="mt-6">
      <h2 className="font-bold mb-2">{t('s1.connections.legacy_title')}</h2>
      <p className="text-sm text-slate-500 mb-3">{t('s1.connections.legacy_desc')}</p>
      {items.map((p) => (
        <ConnectionUserCard key={p.id} profile={{ ...p, id: p.requester_id }} showFollow={false}>
          <button
            className="social-action"
            disabled={busy}
            onClick={() => respond(p.requester_id, 'accept')}
          >
            {t('s1.connections.accept')}
          </button>
          <button
            className="social-action"
            disabled={busy}
            onClick={() => respond(p.requester_id, 'reject')}
          >
            {t('s1.connections.decline')}
          </button>
        </ConnectionUserCard>
      ))}
      {errorKey && (
        <p role="alert">
          {t(errorKey)}{' '}
          <button onClick={() => setRevision((x) => x + 1)}>{t('s1.common.retry')}</button>
        </p>
      )}
    </section>
  );
}
