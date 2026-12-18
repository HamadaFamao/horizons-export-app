import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { fetchEconomyConfig } from '@/lib/economyService';
import {
  DEFAULT_USD_RATES,
  convertUsdToCurrency,
  formatPriceFromUsd,
  getCurrencyForCountry,
  normalizeAllowedCountries,
  normalizeCountryCode,
  resolveCountryFromProfile,
} from '@/lib/currencyDisplay';

const STORAGE_KEY = 'famo_display_currency_mode';
const CURRENCY_MODE_EVENT = 'famo-currency-mode-changed';

let geoCache = null;
let geoPromise = null;
let econConfigCache = null;
let econConfigPromise = null;

function readStoredMode() {
  if (typeof window === 'undefined') return 'local';
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    return val === 'usd' ? 'usd' : 'local';
  } catch {
    return 'local';
  }
}

async function fetchGeoOnce() {
  if (geoCache) return geoCache;
  if (!geoPromise) {
    geoPromise = fetch('/api/geo', { method: 'GET', credentials: 'same-origin' })
      .then(async (resp) => {
        if (!resp.ok) throw new Error('geo_unavailable');
        const data = await resp.json();
        geoCache = {
          ipCountry: normalizeCountryCode(data?.ipCountry),
          rates:
            data?.rates && typeof data.rates === 'object'
              ? { ...DEFAULT_USD_RATES, ...data.rates }
              : { ...DEFAULT_USD_RATES },
        };
        return geoCache;
      })
      .catch(() => {
        geoCache = { ipCountry: '', rates: { ...DEFAULT_USD_RATES } };
        return geoCache;
      })
      .finally(() => {
        geoPromise = null;
      });
  }
  return geoPromise;
}

async function fetchEconomyConfigOnce() {
  if (econConfigCache) return econConfigCache;
  if (!econConfigPromise) {
    econConfigPromise = fetchEconomyConfig()
      .then((cfg) => {
        econConfigCache = cfg || null;
        return econConfigCache;
      })
      .catch(() => null)
      .finally(() => {
        econConfigPromise = null;
      });
  }
  return econConfigPromise;
}

export function useDisplayCurrency() {
  const { user } = useAuth();
  const [displayMode, setDisplayModeState] = useState(readStoredMode);
  const [geoState, setGeoState] = useState(() => ({
    loading: !geoCache,
    ipCountry: geoCache?.ipCountry || '',
    rates: geoCache?.rates || DEFAULT_USD_RATES,
  }));
  const [econState, setEconState] = useState(() => econConfigCache);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [geo, cfg] = await Promise.all([fetchGeoOnce(), fetchEconomyConfigOnce()]);
      if (!mounted) return;
      if (geo) {
        setGeoState({
          loading: false,
          ipCountry: geo.ipCountry || '',
          rates: geo.rates || DEFAULT_USD_RATES,
        });
      }
      if (cfg) setEconState(cfg);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSync = () => setDisplayModeState(readStoredMode());
    window.addEventListener(CURRENCY_MODE_EVENT, onSync);
    return () => window.removeEventListener(CURRENCY_MODE_EVENT, onSync);
  }, []);

  const setDisplayMode = useCallback((nextMode) => {
    const clean = nextMode === 'usd' ? 'usd' : 'local';
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, clean);
      } catch {
        /* ignore storage error */
      }
      window.dispatchEvent(new Event(CURRENCY_MODE_EVENT));
    }
    setDisplayModeState(clean);
  }, []);

  const toggleCurrency = useCallback(() => {
    setDisplayMode(displayMode === 'usd' ? 'local' : 'usd');
  }, [displayMode, setDisplayMode]);

  const profileCountry = useMemo(() => resolveCountryFromProfile(user), [user]);
  const ipCountry = geoState.ipCountry || '';
  const detectedCountry = ipCountry || profileCountry || '';
  const localCurrency = useMemo(() => getCurrencyForCountry(detectedCountry), [detectedCountry]);

  const vippsNokPerUsd = useMemo(() => {
    const raw = Number(econState?.vipps_nok_per_usd || 10.8);
    return Number.isFinite(raw) && raw >= 1 ? raw : 10.8;
  }, [econState?.vipps_nok_per_usd]);

  const gatewayCountryRules = useMemo(
    () => ({
      vipps: normalizeAllowedCountries(econState?.vipps_allowed_countries, ['NO']),
      paypal: normalizeAllowedCountries(econState?.paypal_allowed_countries, ['ALL']),
      stripe: normalizeAllowedCountries(econState?.stripe_allowed_countries, ['ALL']),
      matchMode:
        String(econState?.gateway_country_match_mode || 'ip_or_profile').toLowerCase() === 'ip_only'
          ? 'ip_only'
          : 'ip_or_profile',
    }),
    [
      econState?.vipps_allowed_countries,
      econState?.paypal_allowed_countries,
      econState?.stripe_allowed_countries,
      econState?.gateway_country_match_mode,
    ]
  );

  const isShowingLocal = displayMode === 'local' && localCurrency !== 'USD';
  const activeCurrency = isShowingLocal ? localCurrency : 'USD';

  const formatPrice = useCallback(
    (amountUsd, opts = {}) =>
      formatPriceFromUsd(amountUsd, {
        currency: activeCurrency,
        rates: geoState.rates,
        vippsNokPerUsd,
        includeUsdSuffix: opts.includeUsdSuffix ?? false,
      }),
    [activeCurrency, geoState.rates, vippsNokPerUsd]
  );

  const formatLocal = useCallback(
    (amountUsd, opts = {}) =>
      formatPriceFromUsd(amountUsd, {
        currency: localCurrency,
        rates: geoState.rates,
        vippsNokPerUsd,
        includeUsdSuffix: opts.includeUsdSuffix ?? false,
      }),
    [localCurrency, geoState.rates, vippsNokPerUsd]
  );

  const formatUsd = useCallback(
    (amountUsd, includeSuffix = true) =>
      formatPriceFromUsd(amountUsd, {
        currency: 'USD',
        rates: geoState.rates,
        vippsNokPerUsd,
        includeUsdSuffix: includeSuffix,
      }),
    [geoState.rates, vippsNokPerUsd]
  );

  return {
    loading: geoState.loading,
    ipCountry,
    profileCountry,
    detectedCountry,
    localCurrency,
    activeCurrency,
    displayMode,
    isShowingLocal,
    setDisplayMode,
    toggleCurrency,
    rates: geoState.rates,
    vippsNokPerUsd,
    gatewayCountryRules,
    formatPrice,
    formatLocal,
    formatUsd,
    convertUsdToCurrency: (amountUsd, curr = activeCurrency) =>
      convertUsdToCurrency(amountUsd, curr, geoState.rates, vippsNokPerUsd),
  };
}
