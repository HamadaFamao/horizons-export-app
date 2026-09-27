import React, { useState, useEffect } from 'react';
import { getAllCountries } from '@/lib/countries';
import { normalizeCountry } from '@/lib/profileLocation';

export default function CountryDisplay({ code, prefix }) {
  const value = normalizeCountry(code);
  const [resolved, setResolved] = useState(null);
  const [failedFlag, setFailedFlag] = useState(null);
  useEffect(() => {
    let active = true;
    if (value) getAllCountries().then(countries => {
      const country = countries.find(item => item.code?.toUpperCase() === value || item.name?.toLowerCase() === value.toLowerCase());
      if (active) setResolved({ value, country });
    }).catch(() => { if (active) setResolved({ value, country: null }); });
    return () => { active = false; };
  }, [value]);
  if (!value) return null;
  const country = resolved?.value === value ? resolved.country : null;
  const flagCode = normalizeCountry(country?.code || value);
  const flagUrl = /^[A-Z]{2}$/.test(flagCode) ? `https://flagcdn.com/w40/${flagCode.toLowerCase()}.png` : null;
  const name = country?.name || value;
  return <span className="inline-flex min-w-0 items-center gap-2">
    {flagUrl && failedFlag !== flagUrl && <img src={flagUrl} alt={`${flagCode} flag`} className="h-4 w-6 shrink-0 rounded-sm object-cover shadow-sm" onError={() => setFailedFlag(flagUrl)} />}
    <span className="text-sm text-gray-600 break-words">{prefix ? `${prefix} ` : ''}{name}</span>
  </span>;
}
