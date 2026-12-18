// Pure currency & per-gateway country eligibility helpers (zero DOM/React dependencies).

export const DEFAULT_USD_RATES = {
  USD: 1,
  NOK: 10.8,
  EUR: 0.92,
  GBP: 0.79,
  EGP: 49.5,
  SAR: 3.75,
  AED: 3.67,
  KWD: 0.31,
  QAR: 3.64,
  BHD: 0.376,
  OMR: 0.385,
  JOD: 0.709,
  IQD: 1310,
  MAD: 9.9,
  TND: 3.12,
  DZD: 134,
  LBP: 89500,
  TRY: 34.5,
  DKK: 6.87,
  SEK: 10.6,
  CHF: 0.88,
  CAD: 1.4,
  AUD: 1.54,
  INR: 84.5,
  PKR: 278,
  PHP: 58.2,
  IDR: 15900,
  MYR: 4.45,
  BRL: 5.8,
  MXN: 20.1,
};

export const COUNTRY_TO_CURRENCY = {
  NO: 'NOK',
  SJ: 'NOK',
  EG: 'EGP',
  SA: 'SAR',
  AE: 'AED',
  KW: 'KWD',
  QA: 'QAR',
  BH: 'BHD',
  OM: 'OMR',
  JO: 'JOD',
  IQ: 'IQD',
  MA: 'MAD',
  TN: 'TND',
  DZ: 'DZD',
  LB: 'LBP',
  PS: 'USD',
  TR: 'TRY',
  GB: 'GBP',
  DK: 'DKK',
  SE: 'SEK',
  CH: 'CHF',
  CA: 'CAD',
  AU: 'AUD',
  IN: 'INR',
  PK: 'PKR',
  PH: 'PHP',
  ID: 'IDR',
  MY: 'MYR',
  BR: 'BRL',
  MX: 'MXN',
  US: 'USD',
  // Eurozone
  AT: 'EUR',
  BE: 'EUR',
  CY: 'EUR',
  DE: 'EUR',
  EE: 'EUR',
  ES: 'EUR',
  FI: 'EUR',
  FR: 'EUR',
  GR: 'EUR',
  HR: 'EUR',
  IE: 'EUR',
  IT: 'EUR',
  LT: 'EUR',
  LU: 'EUR',
  LV: 'EUR',
  MT: 'EUR',
  NL: 'EUR',
  PT: 'EUR',
  SI: 'EUR',
  SK: 'EUR',
};

const CURRENCY_DECIMALS = {
  USD: 2,
  NOK: 0,
  EGP: 0,
  IQD: 0,
  DZD: 0,
  LBP: 0,
  IDR: 0,
  INR: 0,
  PKR: 0,
  DKK: 0,
  SEK: 0,
  KWD: 2,
  BHD: 2,
  OMR: 2,
  JOD: 2,
};

const COUNTRY_NAME_ALIASES = {
  norway: 'NO',
  norge: 'NO',
  النرويج: 'NO',
  egypt: 'EG',
  مصر: 'EG',
  'saudi arabia': 'SA',
  ksa: 'SA',
  السعودية: 'SA',
  'المملكة العربية السعودية': 'SA',
  uae: 'AED' === 'AE' ? 'AE' : 'AE',
  'united arab emirates': 'AE',
  الإمارات: 'AE',
  الامارات: 'AE',
  kuwait: 'KW',
  الكويت: 'KW',
  qatar: 'QA',
  قطر: 'QA',
  bahrain: 'BH',
  البحرين: 'BH',
  oman: 'OM',
  عمان: 'OM',
  jordan: 'JO',
  الأردن: 'JO',
  الاردن: 'JO',
  iraq: 'IQ',
  العراق: 'IQ',
  morocco: 'MA',
  المغرب: 'MA',
  tunisia: 'TN',
  تونس: 'TN',
  algeria: 'DZ',
  الجزائر: 'DZ',
  lebanon: 'LB',
  لبنان: 'LB',
  turkey: 'TR',
  türkiye: 'TR',
  تركيا: 'TR',
  denmark: 'DK',
  الدنمارك: 'DK',
  sweden: 'SE',
  السويد: 'SE',
  germany: 'DE',
  ألمانيا: 'DE',
  المانيا: 'DE',
  france: 'FR',
  فرنسا: 'FR',
  italy: 'IT',
  إيطاليا: 'IT',
  spain: 'ES',
  إسبانيا: 'ES',
  netherlands: 'NL',
  هولندا: 'NL',
  'united kingdom': 'GB',
  uk: 'GB',
  بريطانيا: 'GB',
  'united states': 'US',
  usa: 'US',
  أمريكا: 'US',
  امريكا: 'US',
  canada: 'CA',
  كندا: 'CA',
};

export function normalizeCountryCode(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (/^[a-zA-Z]{2}$/.test(cleaned)) {
    const upper = cleaned.toUpperCase();
    return upper === 'XX' || upper === 'T1' ? '' : upper;
  }
  const alias = COUNTRY_NAME_ALIASES[cleaned.toLowerCase()];
  return alias || '';
}

export function resolveCountryFromProfile(profile) {
  if (!profile || typeof profile !== 'object') return '';
  return (
    normalizeCountryCode(profile.living_in_country_code) ||
    normalizeCountryCode(profile.from_country_code) ||
    normalizeCountryCode(profile.country) ||
    ''
  );
}

export function getCurrencyForCountry(countryCode) {
  const code = normalizeCountryCode(countryCode);
  if (!code) return 'USD';
  return COUNTRY_TO_CURRENCY[code] || 'USD';
}

export function normalizeAllowedCountries(input, fallback = ['ALL']) {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[\s,;]+/)
      : [];
  const seen = new Set();
  for (const entry of rawList) {
    const token = String(entry || '').trim().toUpperCase();
    if (token === 'ALL' || token === '*' || /^[A-Z]{2}$/.test(token)) {
      seen.add(token === '*' ? 'ALL' : token);
    }
  }
  if (seen.size === 0) return [...fallback];
  return Array.from(seen);
}

export function isGatewayAllowedForUser({
  allowedCountries = ['ALL'],
  matchMode = 'ip_or_profile',
  ipCountry = '',
  profileCountry = '',
} = {}) {
  const normalized = normalizeAllowedCountries(allowedCountries, ['ALL']);
  if (normalized.includes('ALL')) return true;

  const allowedSet = new Set(normalized);
  const ip = normalizeCountryCode(ipCountry);
  const prof = normalizeCountryCode(profileCountry);
  const mode = String(matchMode || 'ip_or_profile').toLowerCase() === 'ip_only'
    ? 'ip_only'
    : 'ip_or_profile';

  if (mode === 'ip_only') {
    return Boolean(ip && allowedSet.has(ip));
  }
  return Boolean((ip && allowedSet.has(ip)) || (prof && allowedSet.has(prof)));
}

export function convertUsdToCurrency(
  amountUsd,
  currency = 'USD',
  rates = DEFAULT_USD_RATES,
  vippsNokPerUsd = null
) {
  const usd = Number(amountUsd || 0);
  if (!Number.isFinite(usd) || usd <= 0) return 0;

  const target = String(currency || 'USD').trim().toUpperCase() || 'USD';
  if (target === 'USD') return usd;

  let rate = null;
  if (target === 'NOK') {
    const adminNok = Number(vippsNokPerUsd);
    if (Number.isFinite(adminNok) && adminNok > 0) {
      rate = adminNok;
    }
  }
  if (!rate) {
    const fromRates = Number(rates?.[target]);
    if (Number.isFinite(fromRates) && fromRates > 0) {
      rate = fromRates;
    } else {
      rate = Number(DEFAULT_USD_RATES[target] || 1);
    }
  }
  return usd * rate;
}

export function formatPriceFromUsd(
  amountUsd,
  {
    currency = 'USD',
    rates = DEFAULT_USD_RATES,
    vippsNokPerUsd = null,
    includeUsdSuffix = true,
  } = {}
) {
  const usd = Number(amountUsd || 0);
  const safeUsd = Number.isFinite(usd) ? usd : 0;
  const target = String(currency || 'USD').trim().toUpperCase() || 'USD';

  if (target === 'USD') {
    return `$${safeUsd.toFixed(2)}${includeUsdSuffix ? ' USD' : ''}`;
  }

  const converted = convertUsdToCurrency(safeUsd, target, rates, vippsNokPerUsd);
  const decimals = CURRENCY_DECIMALS[target] !== undefined ? CURRENCY_DECIMALS[target] : 2;
  const factor = 10 ** decimals;
  const rounded = Math.round(converted * factor) / factor;

  const formattedNum = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);

  return `${formattedNum} ${target}`;
}
