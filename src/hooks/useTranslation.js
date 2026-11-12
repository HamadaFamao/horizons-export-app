import { useCallback } from 'react';
import { useTranslation as useReactI18next } from 'react-i18next';
import { normalizeLanguage, getLanguageDirection } from '@/i18n';

export function useTranslation(ns = 'common', options) {
  const { t: i18nT, i18n, ready } = useReactI18next(ns, options);

  const t = useCallback(
    (key, defaultValueOrOptions, maybeOptions) => {
      if (!key) return '';
      if (typeof defaultValueOrOptions === 'string') {
        const mergedOptions =
          maybeOptions && typeof maybeOptions === 'object'
            ? { defaultValue: defaultValueOrOptions, ...maybeOptions }
            : { defaultValue: defaultValueOrOptions };
        return i18nT(key, mergedOptions);
      }
      return i18nT(key, defaultValueOrOptions);
    },
    [i18nT]
  );

  const language = normalizeLanguage(i18n.resolvedLanguage || i18n.language || 'en');
  const dir = getLanguageDirection(language);

  return {
    t,
    i18n,
    ready,
    language,
    dir,
    isRTL: dir === 'rtl',
  };
}

export default useTranslation;
