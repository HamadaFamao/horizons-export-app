import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { useTranslation as useI18NextTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import {
  RTL_LANGUAGES,
  SUPPORTED_LANGUAGES,
  SUPPORTED_LANGUAGE_CODES,
  SESSION_LANGUAGE_OVERRIDE_KEY,
  normalizeLanguage,
  isRTLLanguage,
  getLanguageDirection,
  applyDocumentDirection,
  ensureLocaleLoaded,
  syncLanguagePreferenceToDb,
  getLoadingLanguage,
  subscribeLanguageLoading,
} from '@/i18n';

export const LanguageContext = createContext(null);

export const LanguageProvider = ({ children }) => {
  const { t, i18n } = useI18NextTranslation('common');
  const auth = useAuth();
  const user = auth?.user ?? null;

  const [language, setLanguage] = useState(() =>
    normalizeLanguage(i18n.language || i18n.resolvedLanguage || 'en')
  );
  const [loadingLanguage, setLoadingLanguage] = useState(() => getLoadingLanguage());
  const hydratedUserIdRef = useRef(null);

  useEffect(() => {
    return subscribeLanguageLoading((nextLoadingLang) => {
      setLoadingLanguage(nextLoadingLang);
    });
  }, []);

  useEffect(() => {
    const handleLanguageChange = (lng) => {
      const normalized = normalizeLanguage(lng);
      setLanguage(normalized);
      applyDocumentDirection(normalized);
    };

    i18n.on('languageChanged', handleLanguageChange);
    handleLanguageChange(i18n.language || i18n.resolvedLanguage || 'en');

    return () => {
      i18n.off('languageChanged', handleLanguageChange);
    };
  }, [i18n]);

  useEffect(() => {
    let cancelled = false;

    const hydrateUserLanguage = async () => {
      if (!user?.id) {
        hydratedUserIdRef.current = null;
        return;
      }

      if (hydratedUserIdRef.current === user.id) {
        return;
      }
      hydratedUserIdRef.current = user.id;

      let sessionOverride = null;
      try {
        if (typeof window !== 'undefined' && window.sessionStorage) {
          sessionOverride = window.sessionStorage.getItem(SESSION_LANGUAGE_OVERRIDE_KEY);
        }
      } catch {
        sessionOverride = null;
      }

      if (sessionOverride) {
        const normalizedOverride = normalizeLanguage(sessionOverride);
        if (SUPPORTED_LANGUAGE_CODES.includes(normalizedOverride)) {
          await ensureLocaleLoaded(normalizedOverride);
          void syncLanguagePreferenceToDb(normalizedOverride);
          return;
        }
      }

      let dbSettings =
        user?.settings && typeof user.settings === 'object' ? user.settings : null;

      if (!dbSettings) {
        try {
          const { data, error } = await supabase
            .from('v_user_profile_with_wallet')
            .select('settings')
            .eq('id', user.id)
            .maybeSingle();

          if (!error && data?.settings && typeof data.settings === 'object') {
            dbSettings = data.settings;
          }
        } catch {
          // Ignore non-fatal self-profile settings read error
        }
      }

      const dbLanguage =
        dbSettings?.language_explicit === true ? dbSettings.language : null;

      if (cancelled || typeof dbLanguage !== 'string' || !dbLanguage.trim()) {
        return;
      }

      const normalizedDbLang = normalizeLanguage(dbLanguage);
      const currentNormalized = normalizeLanguage(i18n.language || i18n.resolvedLanguage);

      if (normalizedDbLang !== currentNormalized) {
        await i18n.changeLanguage(normalizedDbLang, { skipDbSync: true });
      } else {
        await ensureLocaleLoaded(normalizedDbLang);
      }
    };

    void hydrateUserLanguage();

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.settings?.language, i18n]);

  const changeLanguage = useCallback(
    async (lng) => {
      const normalized = normalizeLanguage(lng);
      await ensureLocaleLoaded(normalized);
      return i18n.changeLanguage(normalized);
    },
    [i18n]
  );

  const dir = getLanguageDirection(language);
  const isRTL = isRTLLanguage(language);
  const isLoadingLanguage = Boolean(loadingLanguage);

  const value = useMemo(
    () => ({
      language,
      currentLanguage: language,
      dir,
      isRTL,
      isLoadingLanguage,
      loadingLanguage,
      rtlLanguages: RTL_LANGUAGES,
      t,
      i18n,
      changeLanguage,
      supportedLanguages: SUPPORTED_LANGUAGES,
    }),
    [language, dir, isRTL, isLoadingLanguage, loadingLanguage, t, i18n, changeLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  const { t, i18n } = useI18NextTranslation('common');

  if (context) {
    return context;
  }

  const language = normalizeLanguage(i18n.language || i18n.resolvedLanguage || 'en');
  const dir = getLanguageDirection(language);
  const loadingLanguage = getLoadingLanguage();

  return {
    language,
    currentLanguage: language,
    dir,
    isRTL: isRTLLanguage(language),
    isLoadingLanguage: Boolean(loadingLanguage),
    loadingLanguage,
    rtlLanguages: RTL_LANGUAGES,
    t,
    i18n,
    changeLanguage: async (lng) => {
      const normalized = normalizeLanguage(lng);
      await ensureLocaleLoaded(normalized);
      return i18n.changeLanguage(normalized);
    },
    supportedLanguages: SUPPORTED_LANGUAGES,
  };
};

export default LanguageContext;
