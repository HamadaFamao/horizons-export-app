import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { supabase } from '@/lib/supabaseClient';

export const RTL_LANGUAGES = new Set(['ar', 'ur', 'fa', 'he']);
export const EAGER_LANGUAGES = new Set();

export const SUPPORTED_LANGUAGES = [
  {
    code: 'ar',
    label: 'العربية',
    englishName: 'Arabic',
    shortLabel: 'AR',
    flag: '🇸🇦',
    dir: 'rtl',
    eager: false,
    aliases: ['arabic', 'عربي', 'العربيه'],
  },
  {
    code: 'en',
    label: 'English',
    englishName: 'English',
    shortLabel: 'EN',
    flag: '🇺🇸',
    dir: 'ltr',
    eager: false,
    aliases: ['en-us', 'en-gb', 'english'],
  },
  {
    code: 'nb',
    label: 'Norsk bokmål',
    englishName: 'Norwegian',
    shortLabel: 'NO',
    flag: '🇳🇴',
    dir: 'ltr',
    eager: false,
    aliases: ['no', 'nb-no', 'no-no', 'nn', 'norsk', 'norwegian', 'bokmål', 'bokmal'],
  },
  {
    code: 'tr',
    label: 'Türkçe',
    englishName: 'Turkish',
    shortLabel: 'TR',
    flag: '🇹🇷',
    dir: 'ltr',
    eager: false,
    aliases: ['turkce', 'turkish'],
  },
  {
    code: 'fr',
    label: 'Français',
    englishName: 'French',
    shortLabel: 'FR',
    flag: '🇫🇷',
    dir: 'ltr',
    eager: false,
    aliases: ['francais', 'french'],
  },
  {
    code: 'es',
    label: 'Español',
    englishName: 'Spanish',
    shortLabel: 'ES',
    flag: '🇪🇸',
    dir: 'ltr',
    eager: false,
    aliases: ['espanol', 'spanish'],
  },
  {
    code: 'de',
    label: 'Deutsch',
    englishName: 'German',
    shortLabel: 'DE',
    flag: '🇩🇪',
    dir: 'ltr',
    eager: false,
    aliases: ['german', 'deutsch'],
  },
  {
    code: 'pt',
    label: 'Português',
    englishName: 'Portuguese',
    shortLabel: 'PT',
    flag: '🇵🇹',
    dir: 'ltr',
    eager: false,
    aliases: ['portugues', 'portuguese', 'pt-br'],
  },
  {
    code: 'it',
    label: 'Italiano',
    englishName: 'Italian',
    shortLabel: 'IT',
    flag: '🇮🇹',
    dir: 'ltr',
    eager: false,
    aliases: ['italian'],
  },
  {
    code: 'nl',
    label: 'Nederlands',
    englishName: 'Dutch',
    shortLabel: 'NL',
    flag: '🇳🇱',
    dir: 'ltr',
    eager: false,
    aliases: ['dutch', 'hollands'],
  },
  {
    code: 'pl',
    label: 'Polski',
    englishName: 'Polish',
    shortLabel: 'PL',
    flag: '🇵🇱',
    dir: 'ltr',
    eager: false,
    aliases: ['polish'],
  },
  {
    code: 'ru',
    label: 'Русский',
    englishName: 'Russian',
    shortLabel: 'RU',
    flag: '🇷🇺',
    dir: 'ltr',
    eager: false,
    aliases: ['russian', 'russkiy'],
  },
  {
    code: 'ur',
    label: 'اردو',
    englishName: 'Urdu',
    shortLabel: 'UR',
    flag: '🇵🇰',
    dir: 'rtl',
    eager: false,
    aliases: ['urdu'],
  },
  {
    code: 'fa',
    label: 'فارسی',
    englishName: 'Persian',
    shortLabel: 'FA',
    flag: '🇮🇷',
    dir: 'rtl',
    eager: false,
    aliases: ['farsi', 'persian'],
  },
  {
    code: 'hi',
    label: 'हिन्दी',
    englishName: 'Hindi',
    shortLabel: 'HI',
    flag: '🇮🇳',
    dir: 'ltr',
    eager: false,
    aliases: ['hindi'],
  },
  {
    code: 'id',
    label: 'Bahasa Indonesia',
    englishName: 'Indonesian',
    shortLabel: 'ID',
    flag: '🇮🇩',
    dir: 'ltr',
    eager: false,
    aliases: ['indonesian', 'indonesia'],
  },
  {
    code: 'ms',
    label: 'Bahasa Melayu',
    englishName: 'Malay',
    shortLabel: 'MS',
    flag: '🇲🇾',
    dir: 'ltr',
    eager: false,
    aliases: ['malay', 'melayu'],
  },
  {
    code: 'vi',
    label: 'Tiếng Việt',
    englishName: 'Vietnamese',
    shortLabel: 'VI',
    flag: '🇻🇳',
    dir: 'ltr',
    eager: false,
    aliases: ['tieng viet', 'vietnamese'],
  },
  {
    code: 'zh',
    label: '中文',
    englishName: 'Chinese',
    shortLabel: 'ZH',
    flag: '🇨🇳',
    dir: 'ltr',
    eager: false,
    aliases: ['chinese', 'mandarin', 'zh-cn', 'zh-tw'],
  },
  {
    code: 'ja',
    label: '日本語',
    englishName: 'Japanese',
    shortLabel: 'JA',
    flag: '🇯🇵',
    dir: 'ltr',
    eager: false,
    aliases: ['japanese', 'nihongo'],
  },
  {
    code: 'ko',
    label: '한국어',
    englishName: 'Korean',
    shortLabel: 'KO',
    flag: '🇰🇷',
    dir: 'ltr',
    eager: false,
    aliases: ['korean', 'hanguk'],
  },
];

export const SUPPORTED_LANGUAGE_CODES = SUPPORTED_LANGUAGES.map((item) => item.code);

export const LANGUAGE_CODE_ALIASES = {
  no: 'nb',
  'nb-no': 'nb',
  'no-no': 'nb',
  nn: 'nb',
  'nn-no': 'nb',
};

export const LOCALE_LOADERS = {
  ar: () => import('./locales/ar.json'),
  en: () => import('./locales/en.json'),
  nb: () => import('./locales/nb.json'),
  tr: () => import('./locales/tr.json'),
  fr: () => import('./locales/fr.json'),
  es: () => import('./locales/es.json'),
  de: () => import('./locales/de.json'),
  pt: () => import('./locales/pt.json'),
  it: () => import('./locales/it.json'),
  nl: () => import('./locales/nl.json'),
  pl: () => import('./locales/pl.json'),
  ru: () => import('./locales/ru.json'),
  ur: () => import('./locales/ur.json'),
  fa: () => import('./locales/fa.json'),
  hi: () => import('./locales/hi.json'),
  id: () => import('./locales/id.json'),
  ms: () => import('./locales/ms.json'),
  vi: () => import('./locales/vi.json'),
  zh: () => import('./locales/zh.json'),
  ja: () => import('./locales/ja.json'),
  ko: () => import('./locales/ko.json'),
};

export const LANGUAGE_STORAGE_KEY = 'i18nextLng';
export const LEGACY_LANGUAGE_STORAGE_KEY = 'language';
export const SESSION_LANGUAGE_OVERRIDE_KEY = 'famo_lang_session_override';
export const EXPLICIT_LANGUAGE_KEY = 'famo_lang_explicit_v1';

// Default cleanly to English unless user explicitly chose a language previously
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    if (window.localStorage.getItem(EXPLICIT_LANGUAGE_KEY) !== '1') {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
      window.localStorage.setItem(LEGACY_LANGUAGE_STORAGE_KEY, 'en');
    }
  }
} catch {
  // Ignore localStorage restrictions
}

const I18N_NAMESPACES = ['translation', 'common', 'profile', 'auth'];
const loadedLocales = new Set();
const pendingLocaleLoads = new Map();
const loadingSubscribers = new Set();
let activeLoadingLanguage = null;

const notifyLoadingSubscribers = () => {
  loadingSubscribers.forEach((listener) => {
    try {
      listener(activeLoadingLanguage);
    } catch {
      // Ignore subscriber errors
    }
  });
};

export const getLoadingLanguage = () => activeLoadingLanguage;

export const subscribeLanguageLoading = (listener) => {
  if (typeof listener !== 'function') {
    return () => {};
  }
  loadingSubscribers.add(listener);
  return () => {
    loadingSubscribers.delete(listener);
  };
};

export const normalizeLanguage = (lng) => {
  if (typeof lng !== 'string' || !lng.trim()) {
    return 'en';
  }
  const cleaned = lng.trim().toLowerCase().replace(/_/g, '-');
  if (LANGUAGE_CODE_ALIASES[cleaned]) {
    return LANGUAGE_CODE_ALIASES[cleaned];
  }
  const base = cleaned.split('-')[0];
  if (LANGUAGE_CODE_ALIASES[base]) {
    return LANGUAGE_CODE_ALIASES[base];
  }
  return SUPPORTED_LANGUAGE_CODES.includes(base) ? base : 'en';
};

export const isLocaleBundleLoaded = (lng) => {
  if (typeof lng !== 'string' || !lng.trim()) return false;
  return loadedLocales.has(normalizeLanguage(lng));
};

export const isRTLLanguage = (lng) => {
  if (typeof lng !== 'string' || !lng.trim()) {
    return false;
  }
  const normalized = normalizeLanguage(lng);
  const base = lng.trim().toLowerCase().split(/[-_]/)[0];
  return RTL_LANGUAGES.has(normalized) || RTL_LANGUAGES.has(base);
};

export const getLanguageDirection = (lng) => {
  return isRTLLanguage(lng) ? 'rtl' : 'ltr';
};

export const applyDocumentDirection = (lng) => {
  const normalized = normalizeLanguage(lng);
  const dir = getLanguageDirection(normalized);

  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = normalized;
    document.documentElement.dir = dir;
    document.documentElement.translate = false;
    document.documentElement.setAttribute('translate', 'no');
    document.documentElement.classList.add('notranslate');
    document.documentElement.classList.toggle('rtl', dir === 'rtl');
    document.documentElement.classList.toggle('ltr', dir === 'ltr');
    if (document.body) {
      document.body.translate = false;
      document.body.setAttribute('translate', 'no');
      document.body.classList.add('notranslate');
    }
  }

  return { language: normalized, dir };
};

export const persistLanguageLocally = (lng, markExplicit = false) => {
  const normalized = normalizeLanguage(lng);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
      window.localStorage.setItem(LEGACY_LANGUAGE_STORAGE_KEY, normalized);
      if (markExplicit) {
        window.localStorage.setItem(EXPLICIT_LANGUAGE_KEY, '1');
      }
    }
    if (markExplicit && typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_LANGUAGE_OVERRIDE_KEY, normalized);
    }
  } catch {
    // Ignore storage quota / private mode restrictions
  }
  return normalized;
};

let lastSyncedUserLangKey = null;

export const syncLanguagePreferenceToDb = async (lng) => {
  const normalized = persistLanguageLocally(lng, true);

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData?.session?.user?.id;
    if (!userId) {
      return { synced: false, reason: 'unauthenticated', language: normalized };
    }

    const dedupeKey = `${userId}:${normalized}`;
    if (lastSyncedUserLangKey === dedupeKey) {
      return { synced: true, cached: true, language: normalized };
    }

    const { error } = await supabase.rpc('update_my_user_settings', {
      p_patch: { language: normalized, language_explicit: true },
    });

    if (error) {
      console.warn('[i18n] Non-fatal warning syncing language via update_my_user_settings:', error.message);
      return { synced: false, reason: error.message, language: normalized };
    }

    lastSyncedUserLangKey = dedupeKey;
    return { synced: true, language: normalized };
  } catch (err) {
    console.warn('[i18n] Non-fatal exception syncing language preference:', err);
    return { synced: false, reason: 'exception', language: normalized };
  }
};

const registerLocaleNamespaces = (lng, localeData) => {
  I18N_NAMESPACES.forEach((ns) => {
    i18n.addResourceBundle(lng, ns, localeData, true, true);
  });
};

export const ensureLocaleLoaded = async (lng) => {
  const normalized = normalizeLanguage(lng);

  if (loadedLocales.has(normalized)) {
    return true;
  }

  if (pendingLocaleLoads.has(normalized)) {
    return pendingLocaleLoads.get(normalized);
  }

  const loader = LOCALE_LOADERS[normalized];
  if (typeof loader !== 'function') {
    return false;
  }

  activeLoadingLanguage = normalized;
  notifyLoadingSubscribers();

  const loadPromise = loader()
    .then((mod) => {
      const localeData = mod?.default || mod;
      if (localeData && typeof localeData === 'object') {
        registerLocaleNamespaces(normalized, localeData);
        loadedLocales.add(normalized);
        return true;
      }
      return false;
    })
    .catch((err) => {
      console.error(`[i18n] Failed to lazy-load locale bundle "${normalized}":`, err);
      return false;
    })
    .finally(() => {
      pendingLocaleLoads.delete(normalized);
      if (activeLoadingLanguage === normalized) {
        activeLoadingLanguage =
          pendingLocaleLoads.size > 0 ? Array.from(pendingLocaleLoads.keys())[0] : null;
        notifyLoadingSubscribers();
      }
    });

  pendingLocaleLoads.set(normalized, loadPromise);
  return loadPromise;
};

const resources = {};

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    supportedLngs: SUPPORTED_LANGUAGE_CODES,
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    initImmediate: false,
    debug: false,
    ns: I18N_NAMESPACES,
    defaultNS: 'common',
    fallbackNS: I18N_NAMESPACES,
    detection: {
      order: ['querystring', 'localStorage', 'htmlTag'],
      lookupQuerystring: 'lng',
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ['localStorage'],
      convertDetectedLanguage: (lng) => normalizeLanguage(lng),
    },
    interpolation: {
      escapeValue: false,
    },
    react: {
      useSuspense: false,
      bindI18n: 'languageChanged loaded',
      bindI18nStore: 'added removed',
    },
    returnNull: false,
    returnEmptyString: false,
  });

i18n.dir = (lng) => getLanguageDirection(lng || i18n.resolvedLanguage || i18n.language || 'en');

const rawChangeLanguage = i18n.changeLanguage.bind(i18n);

i18n.changeLanguage = async (lng, callbackOrOptions) => {
  const isOptionsObject =
    callbackOrOptions !== null &&
    typeof callbackOrOptions === 'object' &&
    typeof callbackOrOptions !== 'function';

  const skipDbSync = Boolean(isOptionsObject && callbackOrOptions.skipDbSync);
  const callback = typeof callbackOrOptions === 'function' ? callbackOrOptions : undefined;

  const normalized = normalizeLanguage(lng);
  applyDocumentDirection(normalized);
  persistLanguageLocally(normalized, !skipDbSync);

  await ensureLocaleLoaded(normalized);

  const result = await rawChangeLanguage(normalized, callback);
  applyDocumentDirection(normalized);

  if (!skipDbSync) {
    void syncLanguagePreferenceToDb(normalized);
  }

  return result;
};

i18n.on('languageChanged', (lng) => {
  const normalized = normalizeLanguage(lng);
  applyDocumentDirection(normalized);
  persistLanguageLocally(normalized, false);
});

i18n.on('missingKey', (lngs) => {
  if (!loadedLocales.has('en')) {
    const list = Array.isArray(lngs) ? lngs : [lngs];
    if (list.some((item) => normalizeLanguage(item) !== 'en')) {
      void ensureLocaleLoaded('en');
    }
  }
});

const initialLanguage = normalizeLanguage(i18n.language || i18n.resolvedLanguage || 'en');
applyDocumentDirection(initialLanguage);

export const initialLocaleReady = ensureLocaleLoaded(initialLanguage).then((loaded) => {
  if (loaded) {
    const currentTarget = normalizeLanguage(i18n.language || initialLanguage);
    if (currentTarget === initialLanguage) {
      return rawChangeLanguage(initialLanguage);
    }
  }
  return undefined;
});

export default i18n;
