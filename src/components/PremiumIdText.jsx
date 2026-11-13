import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function PremiumIdText({ number, expiresAt, serverNow }) {
  const { t } = useTranslation();
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (expiresAt === 'infinity') {
      setActive(true);
      return;
    }
    const remaining = Date.parse(expiresAt) - Date.parse(serverNow);
    setActive(remaining > 0);
    if (!(remaining > 0)) return;
    const deadline = performance.now() + remaining;
    let timer;
    const arm = () => {
      const left = deadline - performance.now();
      if (left <= 0) {
        setActive(false);
        return;
      }
      timer = setTimeout(arm, Math.min(left, 2147483647));
    };
    arm();
    return () => clearTimeout(timer);
  }, [number, expiresAt, serverNow]);

  if (!number || !active) return null;

  return (
    <span
      className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200"
      aria-label={t('s1.premium_id.badge_aria', { number })}
    >
      {t('s1.premium_id.badge_text', { number })}
    </span>
  );
}
