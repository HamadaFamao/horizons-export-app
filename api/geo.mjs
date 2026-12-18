// Zero-cost IP country detection + cached USD FX rates for local currency display.
// Uses Vercel's automatic x-vercel-ip-country header and never caches IP country at CDN level.

const DEFAULT_USD_RATES = {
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

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
let cachedRates = null;
let cachedAtMs = 0;

function extractIpCountry(headers = {}) {
  const raw =
    headers['x-vercel-ip-country'] ||
    headers['X-Vercel-IP-Country'] ||
    headers['cf-ipcountry'] ||
    '';
  const cleaned = String(raw || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(cleaned) && cleaned !== 'XX' && cleaned !== 'T1') {
    return cleaned;
  }
  return '';
}

async function resolveFxRates() {
  const now = Date.now();
  if (cachedRates && now - cachedAtMs < SIX_HOURS_MS) {
    return { rates: cachedRates, rateSource: 'cache', updatedAt: new Date(cachedAtMs).toISOString() };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const resp = await fetch('https://open.er-api.com/v6/latest/USD', {
      method: 'GET',
      signal: controller.signal,
    });
    if (resp.ok) {
      const data = await resp.json().catch(() => null);
      const rawRates = data?.rates;
      if (rawRates && typeof rawRates === 'object') {
        const merged = { ...DEFAULT_USD_RATES };
        for (const code of Object.keys(DEFAULT_USD_RATES)) {
          const val = Number(rawRates[code]);
          if (Number.isFinite(val) && val > 0) {
            merged[code] = Number(val.toFixed(code === 'USD' ? 0 : 4));
          }
        }
        merged.USD = 1;
        cachedRates = merged;
        cachedAtMs = now;
        return { rates: merged, rateSource: 'live_fx', updatedAt: new Date(now).toISOString() };
      }
    }
  } catch {
    /* keep fallback */
  } finally {
    clearTimeout(timer);
  }

  return {
    rates: cachedRates || { ...DEFAULT_USD_RATES },
    rateSource: 'fallback',
    updatedAt: new Date(cachedAtMs || now).toISOString(),
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (!['GET', 'HEAD'].includes(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }));
    return;
  }

  const ipCountry = extractIpCountry(req.headers);
  const fx = await resolveFxRates();

  res.statusCode = 200;
  res.end(
    req.method === 'HEAD'
      ? undefined
      : JSON.stringify({
          ok: true,
          ipCountry,
          rates: fx.rates,
          rateSource: fx.rateSource,
          updatedAt: fx.updatedAt,
        })
  );
}
