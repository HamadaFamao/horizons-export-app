import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getAllCountries } from '@/lib/countries';
import { normalizeCountry } from '@/lib/profileLocation';

export default function CountryDisplay({ code, prefix }) {
  const { t, i18n } = useTranslation();
  const value = normalizeCountry(code);
  const [resolved, setResolved] = useState(null);
  const [failedFlag, setFailedFlag] = useState(null);

  useEffect(() => {
    let active = true;
    if (value) {
      getAllCountries()
        .then((countries) => {
          const country = countries.find(
            (item) =>
              item.code?.toUpperCase() === value ||
              item.name?.toLowerCase() === value.toLowerCase()
          );
          if (active) setResolved({ value, country });
        })
        .catch(() => {
          if (active) setResolved({ value, country: null });
        });
    }
    return () => {
      active = false;
    };
  }, [value]);

  const lang = i18n.resolvedLanguage || i18n.language || 'en';
  const regionDisplay = useMemo(() => {
    try {
      return typeof Intl !== 'undefined' && Intl.DisplayNames
        ? new Intl.DisplayNames([lang], { type: 'region' })
        : null;
    } catch {
      return null;
    }
  }, [lang]);

  if (!value) return null;
  const country = resolved?.value === value ? resolved.country : null;
  const flagCode = normalizeCountry(country?.code || value);
  const isIsoCode = /^[A-Z]{2}$/.test(flagCode);
  const flagUrl = isIsoCode ? `https://flagcdn.com/w40/${flagCode.toLowerCase()}.png` : null;

  let localizedName = country?.name || value;
  if (isIsoCode && regionDisplay) {
    try {
      const translated = regionDisplay.of(flagCode);
      if (translated) localizedName = translated;
    } catch {
      // Fallback to country.name
    }
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      {flagUrl && failedFlag !== flagUrl && (
        <img
          src={flagUrl}
          alt={t('s1.country.flag_alt', { code: flagCode })}
          className="h-4 w-6 shrink-0 rounded-sm object-cover shadow-sm"
          onError={() => setFailedFlag(flagUrl)}
        />
      )}
      <span className="text-sm text-gray-600 break-words">
        {prefix ? `${prefix} ` : ''}
        {localizedName}
      </span>
    </span>
  );
}
