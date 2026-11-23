import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Gift, Coins } from 'lucide-react';
import { useCompetition } from './CompetitionContext';
import { safeArtwork } from './model';
import './competition-admin-details.css';

export function giftPrice(gift, ar = false, t = null, i18n = null) {
  const locale = ar ? 'ar' : (i18n?.resolvedLanguage || i18n?.language || 'en');
  if (Number.isSafeInteger(gift?.cost) && gift.cost >= 0) {
    return `${gift.cost.toLocaleString(locale)} Coins`;
  }
  return t ? t('s3.competitions.admin.giftPriceUnavailable') : (ar ? 'السعر غير متاح' : 'Price unavailable');
}

export function giftOption(gift, ar = false) {
  return (ar ? gift.name_ar || gift.name_en : gift.name_en) + ' · ' + giftPrice(gift, ar);
}

export default function AdminGiftIdentity({ gift }) {
  const { arabic: ar } = useCompetition();
  const { t, i18n } = useTranslation();
  const langOpts = ar && !i18n.language?.startsWith('ar') ? { lng: 'ar' } : undefined;
  const isAr = ar || i18n.language?.startsWith('ar');
  const [failed, setFailed] = useState(null);

  if (!gift) return null;

  const src = safeArtwork(gift.icon_url);
  const name = isAr ? gift.name_ar || gift.name_en : gift.name_en || gift.name_ar;

  return (
    <span className="champ-gift-identity">
      <span className="champ-admin-gift-image">
        {src && failed !== src ? (
          <img src={src} alt={name} loading="lazy" onError={() => setFailed(src)} />
        ) : (
          <Gift size={29} aria-label={t('s3.competitions.views.giftArtworkUnavailable', langOpts)} />
        )}
      </span>
      <span className="champ-admin-gift-copy">
        <strong>{name}</strong>
        <span className="champ-admin-gift-price">
          <Coins size={14} aria-hidden="true" />
          {giftPrice(gift, isAr, key => t(key, langOpts), i18n)}
        </span>
        {!gift.is_active && <small>{t('s3.competitions.admin.giftInactive', langOpts)}</small>}
      </span>
    </span>
  );
}
