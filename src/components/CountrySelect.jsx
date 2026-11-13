import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getAllCountries } from '@/lib/countries';
import { Loader2 } from 'lucide-react';

export default function CountrySelect({
  value,
  onChange,
  placeholder,
  disabled = false,
}) {
  const { t, i18n } = useTranslation();
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState(null);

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

  useEffect(() => {
    const loadCountries = async () => {
      try {
        setLoading(true);
        setErrorCode(null);
        const data = await getAllCountries();
        if (data && data.length > 0) {
          setCountries(data);
        } else {
          setErrorCode('none');
        }
      } catch (err) {
        console.error('Error loading countries:', err);
        setErrorCode('failed');
      } finally {
        setLoading(false);
      }
    };

    loadCountries();
  }, []);

  const handleChange = (e) => {
    const selectedCode = e.target.value;
    onChange(selectedCode || null);
  };

  const getCountryLabel = (country) => {
    const code = country?.code?.toUpperCase?.() || '';
    if (/^[A-Z]{2}$/.test(code) && regionDisplay) {
      try {
        const translated = regionDisplay.of(code);
        if (translated) return translated;
      } catch {
        // Fallback to country.name
      }
    }
    return country.name;
  };

  const effectivePlaceholder = placeholder || t('s1.country.select_placeholder');
  const errorMessage =
    errorCode === 'none'
      ? t('s1.country.none_available')
      : errorCode === 'failed'
        ? t('s1.country.load_failed')
        : '';

  return (
    <div className="w-full">
      <div className="relative">
        <select
          value={value || ''}
          onChange={handleChange}
          disabled={disabled || loading}
          className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition appearance-none bg-white pe-10 text-gray-900"
        >
          <option value="">
            {loading ? t('s1.country.loading') : effectivePlaceholder}
          </option>

          {countries.length > 0 ? (
            countries.map((country) => (
              <option key={country.code} value={country.code}>
                {getCountryLabel(country)}
              </option>
            ))
          ) : (
            !loading && <option disabled>{t('s1.country.none_available')}</option>
          )}
        </select>

        <div className="absolute end-4 top-1/2 transform -translate-y-1/2 pointer-events-none text-gray-400">
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 14l-7 7m0 0l-7-7m7 7V3"
              />
            </svg>
          )}
        </div>
      </div>

      {errorMessage && !loading && (
        <p className="mt-2 text-xs text-amber-600">
          ⚠️ {errorMessage}. {t('s1.country.can_save_other_fields')}
        </p>
      )}
    </div>
  );
}
