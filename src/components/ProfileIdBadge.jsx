import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check, Sparkles } from 'lucide-react';
import './profile-id-badge.css';

export default function ProfileIdBadge({ originalId, identity }) {
  const { t } = useTranslation();
  const [expired, setExpired] = useState(false);
  const [statusCode, setStatusCode] = useState('');
  const number = identity?.premium_id;

  useEffect(() => {
    setExpired(false);
    if (!number || identity.premium_expires_at === 'infinity') return;
    const deadline =
      performance.now() +
      Date.parse(identity.premium_expires_at) -
      Date.parse(identity.server_now);
    let timer;
    const check = () => {
      const left = deadline - performance.now();
      if (!(left > 0)) setExpired(true);
      else timer = setTimeout(check, Math.min(left, 2147483647));
    };
    check();
    return () => clearTimeout(timer);
  }, [number, identity?.premium_expires_at, identity?.server_now]);

  const premium = !!number && !expired;
  const value = premium ? number : originalId;

  useEffect(() => {
    setStatusCode('');
  }, [value]);

  useEffect(() => {
    if (!statusCode) return;
    const timer = setTimeout(() => setStatusCode(''), 3000);
    return () => clearTimeout(timer);
  }, [statusCode]);

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(value));
      } else {
        const field = document.createElement('textarea');
        field.value = String(value);
        field.setAttribute('readonly', '');
        field.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
        document.body.appendChild(field);
        const focused = document.activeElement;
        let ok = false;
        try {
          field.select();
          field.setSelectionRange(0, field.value.length);
          ok = document.execCommand('copy');
        } finally {
          field.remove();
          focused?.focus();
        }
        if (!ok) throw Error('copy failed');
      }
      setStatusCode('copied');
    } catch {
      setStatusCode('error');
    }
  };

  if (!value) return null;

  const statusText =
    statusCode === 'copied'
      ? t('s1.profile_id.copied')
      : statusCode === 'error'
        ? t('s1.profile_id.copy_failed')
        : '';

  return (
    <span className="profile-id-control">
      <button
        type="button"
        onClick={copy}
        className={`profile-id-badge ${premium ? 'profile-id-badge--premium' : ''}`}
        aria-label={
          premium
            ? t('s1.profile_id.copy_premium_aria', { value })
            : t('s1.profile_id.copy_original_aria', { value })
        }
      >
        {premium && <Sparkles aria-hidden="true" size={15} />}
        <strong>{t('s1.profile_id.label', { value })}</strong>
        <span className="profile-id-copy" aria-hidden="true">
          {statusCode === 'copied' ? <Check size={14} /> : <Copy size={14} />}
        </span>
      </button>
      <span role="status" className="profile-id-status">
        {statusText}
      </span>
    </span>
  );
}
