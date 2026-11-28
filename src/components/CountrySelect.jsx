import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getAllCountries } from '@/lib/countries';
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react';
import { useVisualViewportKeyboard } from '@/hooks/useVisualViewportKeyboard';

function normalizeSearchText(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

function stripArabicArticle(normStr) {
  return normStr.startsWith('ال') && normStr.length > 2 ? normStr.slice(2) : normStr;
}

export default function CountrySelect({
  value,
  onChange,
  placeholder,
  disabled = false,
  label,
  dark = false,
}) {
  const { t, i18n } = useTranslation();
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIdx, setHighlightIdx] = useState(0);

  const containerRef = useRef(null);
  const searchInputRef = useRef(null);
  const listRef = useRef(null);
  const { viewportHeight, offsetTop, isSmallViewport } = useVisualViewportKeyboard();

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
    let active = true;
    const loadCountries = async () => {
      try {
        setLoading(true);
        setErrorCode(null);
        const data = await getAllCountries();
        if (!active) return;
        if (data && data.length > 0) {
          setCountries(data);
        } else {
          setErrorCode('none');
        }
      } catch (err) {
        console.error('Error loading countries:', err);
        if (active) setErrorCode('failed');
      } finally {
        if (active) setLoading(false);
      }
    };

    loadCountries();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [open]);

  useEffect(() => {
    if (open) {
      setHighlightIdx(0);
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 20);
      return () => clearTimeout(timer);
    } else {
      setQuery('');
    }
  }, [open]);

  const enrichedCountries = useMemo(() => {
    return countries.map((country) => {
      const code = (country?.code || '').toUpperCase();
      let localized = country?.name || '';
      if (/^[A-Z]{2}$/.test(code) && regionDisplay) {
        try {
          const translated = regionDisplay.of(code);
          if (translated) localized = translated;
        } catch {
          // keep fallback
        }
      }
      if (!localized && country?.nameAr) {
        localized = country.nameAr;
      }
      const normLocalized = normalizeSearchText(localized);
      const normAr = normalizeSearchText(country?.nameAr || '');
      const normEn = normalizeSearchText(country?.name || '');
      return {
        ...country,
        code,
        localized,
        normLocalized,
        normLocalizedNoAl: stripArabicArticle(normLocalized),
        normAr,
        normArNoAl: stripArabicArticle(normAr),
        normEn,
        normCode: code.toLowerCase(),
      };
    });
  }, [countries, regionDisplay]);

  const normalizedValue = (value || '').toUpperCase();
  const selectedCountry = useMemo(
    () => enrichedCountries.find((c) => c.code === normalizedValue) || null,
    [enrichedCountries, normalizedValue]
  );

  const filteredCountries = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return enrichedCountries;
    const qNoAl = stripArabicArticle(q);

    const ranked = [];
    for (const c of enrichedCountries) {
      let score = -1;
      if (c.normCode === q) {
        score = 0;
      } else if (
        c.normLocalized.startsWith(q) ||
        c.normLocalizedNoAl.startsWith(qNoAl) ||
        c.normAr.startsWith(q) ||
        c.normArNoAl.startsWith(qNoAl) ||
        c.normEn.startsWith(q)
      ) {
        score = 1;
      } else if (
        c.normLocalized.includes(q) ||
        c.normLocalizedNoAl.includes(qNoAl) ||
        c.normAr.includes(q) ||
        c.normArNoAl.includes(qNoAl) ||
        c.normEn.includes(q) ||
        c.normCode.includes(q)
      ) {
        score = 2;
      }
      if (score >= 0) {
        ranked.push({ country: c, score });
      }
    }

    ranked.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return a.country.localized.localeCompare(b.country.localized, lang);
    });

    return ranked.map((r) => r.country);
  }, [enrichedCountries, query, lang]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-idx="${highlightIdx}"]`);
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightIdx, open]);

  const handleSelect = (code) => {
    onChange?.(code || null);
    setOpen(false);
    setQuery('');
  };

  const handleClear = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onChange?.(null);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) =>
        filteredCountries.length ? (prev + 1) % filteredCountries.length : 0
      );
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) =>
        filteredCountries.length
          ? (prev - 1 + filteredCountries.length) % filteredCountries.length
          : 0
      );
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const target = filteredCountries[highlightIdx] || filteredCountries[0];
      if (target) {
        handleSelect(target.code);
      }
    }
  };

  const effectivePlaceholder = placeholder || t('s1.country.select_placeholder');
  const errorMessage =
    errorCode === 'none'
      ? t('s1.country.none_available')
      : errorCode === 'failed'
        ? t('s1.country.load_failed')
        : '';

  return (
    <div ref={containerRef} className="w-full relative">
      {label && (
        <label className={`block text-xs font-medium mb-1 ${dark ? 'text-white/80' : 'text-gray-700'}`}>
          {label}
        </label>
      )}

      <div className="relative flex items-center">
        <button
          type="button"
          disabled={disabled || loading}
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="listbox"
          className={`w-full flex items-center justify-between gap-2 px-3 py-2 border rounded-xl text-sm text-start transition focus:outline-none focus:ring-2 ${
            dark
              ? `bg-white/5 text-white focus:ring-amber-400/40 ${
                  open ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-white/15 hover:border-white/30'
                }`
              : `bg-white focus:ring-rose-300 ${
                  open ? 'border-rose-400 ring-2 ring-rose-100' : 'border-gray-200 hover:border-gray-300'
                }`
          } ${disabled || loading ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          <span className="flex items-center gap-2 min-w-0 truncate">
            {selectedCountry ? (
              <>
                {selectedCountry.flagUrl ? (
                  <img
                    src={selectedCountry.flagUrl}
                    alt=""
                    className="h-3.5 w-5 rounded-[2px] object-cover shrink-0 border border-white/10"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : selectedCountry.flagEmoji ? (
                  <span className="text-base leading-none shrink-0">
                    {selectedCountry.flagEmoji}
                  </span>
                ) : null}
                <span className={`truncate font-medium ${dark ? 'text-white' : 'text-gray-900'}`}>
                  {selectedCountry.localized}
                </span>
              </>
            ) : (
              <span className={`truncate ${dark ? 'text-white/50' : 'text-gray-500'}`}>
                {loading ? t('s1.country.loading') : effectivePlaceholder}
              </span>
            )}
          </span>

          <span className={`flex items-center gap-1 shrink-0 ${dark ? 'text-white/60' : 'text-gray-400'}`}>
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ChevronDown
                className={`w-4 h-4 transition-transform ${
                  open ? `rotate-180 ${dark ? 'text-amber-300' : 'text-rose-500'}` : ''
                }`}
              />
            )}
          </span>
        </button>

        {selectedCountry && !disabled && !loading && (
          <button
            type="button"
            onClick={handleClear}
            title={t('common.clear')}
            aria-label={t('common.clear')}
            className={`absolute end-8 top-1/2 -translate-y-1/2 rounded-full p-1 ${
              dark ? 'text-white/50 hover:bg-white/10 hover:text-white' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700'
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && !loading && (
        <>
          {isSmallViewport && (
            <div
              className="fixed inset-0 z-[215] bg-black/40"
              onClick={() => setOpen(false)}
            />
          )}
          <div
            role="listbox"
            style={
              isSmallViewport
                ? {
                    top: `${Math.max(8, offsetTop + 8)}px`,
                    maxHeight: `${Math.max(200, viewportHeight - 16)}px`,
                  }
                : undefined
            }
            className={`${
              isSmallViewport
                ? 'fixed inset-x-2.5 z-[220] flex flex-col rounded-2xl border shadow-2xl overflow-hidden'
                : 'absolute start-0 end-0 top-full z-[90] mt-1.5 rounded-2xl border shadow-2xl overflow-hidden'
            } ${dark ? 'border-white/15 bg-[#141724] text-white' : 'border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'}`}
          >
            <div
              className={`p-2 border-b flex items-center gap-2 shrink-0 ${
                dark ? 'border-white/10 bg-white/[0.04]' : 'border-gray-100 bg-gray-50/80 dark:border-slate-800 dark:bg-slate-950/60'
              }`}
            >
              <div className="relative flex-1 min-w-0">
                <Search className={`w-4 h-4 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none ${dark ? 'text-white/45' : 'text-gray-400'}`} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={t('crush.country_search_placeholder')}
                  className={`w-full rounded-xl border ps-9 pe-8 py-2 text-base sm:text-sm focus:outline-none ${
                    dark
                      ? 'border-white/15 bg-white/5 text-white placeholder:text-white/40 focus:border-amber-400'
                      : 'border-gray-200 bg-white text-gray-900 placeholder:text-gray-400 focus:border-rose-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-400'
                  }`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className={`absolute end-2 top-1/2 -translate-y-1/2 rounded-full p-1 ${
                      dark ? 'text-white/50 hover:bg-white/10 hover:text-white' : 'text-gray-400 hover:bg-gray-100 hover:text-gray-600'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {isSmallViewport && (
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className={`shrink-0 rounded-xl border p-2 ${
                    dark ? 'border-white/15 bg-white/5 text-white/80 hover:bg-white/10' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div
              ref={listRef}
              className={
                isSmallViewport
                  ? 'flex-1 min-h-0 overflow-y-auto p-1.5 space-y-0.5'
                  : 'max-h-60 overflow-y-auto p-1.5 space-y-0.5'
              }
            >
              {filteredCountries.length === 0 ? (
                <div className={`py-6 px-3 text-center text-xs ${dark ? 'text-white/55' : 'text-gray-500'}`}>
                  {t('crush.country_no_results')}
                </div>
              ) : (
                filteredCountries.map((country, idx) => {
                  const isSelected = country.code === normalizedValue;
                  const isHighlighted = idx === highlightIdx;
                  return (
                    <button
                      key={country.code}
                      data-idx={idx}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onClick={() => handleSelect(country.code)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-sm transition ${
                        dark
                          ? isSelected
                            ? 'bg-amber-500/20 text-amber-200 font-semibold'
                            : isHighlighted
                              ? 'bg-white/10 text-white'
                              : 'text-white/80 hover:bg-white/5'
                          : isSelected
                            ? 'bg-rose-50 text-rose-700 font-semibold'
                            : isHighlighted
                              ? 'bg-gray-100 text-gray-900'
                              : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {country.flagUrl ? (
                          <img
                            src={country.flagUrl}
                            alt=""
                            className="h-3.5 w-5 rounded-[2px] object-cover shrink-0 border border-white/10"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : country.flagEmoji ? (
                          <span className="text-base leading-none shrink-0">
                            {country.flagEmoji}
                          </span>
                        ) : null}
                        <span className="truncate">{country.localized}</span>
                        {country.name &&
                          country.localized.toLowerCase() !== country.name.toLowerCase() && (
                            <span className={`truncate text-[11px] ${dark ? 'text-white/45' : 'text-gray-400'}`}>
                              ({country.name})
                            </span>
                          )}
                      </span>

                      {isSelected && <Check className={`w-4 h-4 shrink-0 ${dark ? 'text-amber-300' : 'text-rose-600'}`} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}

      {errorMessage && !loading && (
        <p className="mt-2 text-xs text-amber-600">
          ⚠️ {errorMessage}. {t('s1.country.can_save_other_fields')}
        </p>
      )}
    </div>
  );
}
