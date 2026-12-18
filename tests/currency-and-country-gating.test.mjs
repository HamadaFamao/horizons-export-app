import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_USD_RATES,
  convertUsdToCurrency,
  formatPriceFromUsd,
  getCurrencyForCountry,
  isGatewayAllowedForUser,
  normalizeCountryCode,
  resolveCountryFromProfile,
} from '../src/lib/currencyDisplay.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const readText = (relPath) =>
  fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('Country targeting allows Vipps in Norway (NO) and hides it in other countries', () => {
  assert.equal(
    isGatewayAllowedForUser({
      allowedCountries: ['NO'],
      matchMode: 'ip_or_profile',
      ipCountry: 'NO',
      profileCountry: 'EG',
    }),
    true
  );

  // Traveler holding Norwegian profile stays eligible under ip_or_profile
  assert.equal(
    isGatewayAllowedForUser({
      allowedCountries: ['NO'],
      matchMode: 'ip_or_profile',
      ipCountry: 'SE',
      profileCountry: 'NO',
    }),
    true
  );

  // Strict ip_only mode blocks traveler outside NO
  assert.equal(
    isGatewayAllowedForUser({
      allowedCountries: ['NO'],
      matchMode: 'ip_only',
      ipCountry: 'SE',
      profileCountry: 'NO',
    }),
    false
  );

  // Egypt/Saudi user does NOT see Vipps
  assert.equal(
    isGatewayAllowedForUser({
      allowedCountries: ['NO'],
      matchMode: 'ip_or_profile',
      ipCountry: 'EG',
      profileCountry: 'EG',
    }),
    false
  );

  // Global ALL gateway appears everywhere
  assert.equal(
    isGatewayAllowedForUser({
      allowedCountries: ['ALL'],
      matchMode: 'ip_only',
      ipCountry: 'SA',
      profileCountry: '',
    }),
    true
  );
});

test('Local currency mapping and USD conversion work accurately across Norway, Egypt, Saudi Arabia, and Eurozone', () => {
  assert.equal(normalizeCountryCode('norway'), 'NO');
  assert.equal(normalizeCountryCode('مصر'), 'EG');
  assert.equal(getCurrencyForCountry('NO'), 'NOK');
  assert.equal(getCurrencyForCountry('EG'), 'EGP');
  assert.equal(getCurrencyForCountry('SA'), 'SAR');
  assert.equal(getCurrencyForCountry('DE'), 'EUR');
  assert.equal(getCurrencyForCountry(''), 'USD');

  assert.equal(
    resolveCountryFromProfile({ living_in_country_code: 'NO', from_country_code: 'EG' }),
    'NO'
  );

  // NOK respects admin vipps_nok_per_usd rate
  assert.equal(convertUsdToCurrency(10, 'NOK', DEFAULT_USD_RATES, 11.2), 112);
  assert.equal(
    formatPriceFromUsd(10, { currency: 'NOK', rates: DEFAULT_USD_RATES, vippsNokPerUsd: 10.8 }),
    '108 NOK'
  );
  assert.equal(
    formatPriceFromUsd(10, { currency: 'USD', rates: DEFAULT_USD_RATES, includeUsdSuffix: true }),
    '$10.00 USD'
  );
  assert.equal(
    formatPriceFromUsd(10, { currency: 'EGP', rates: DEFAULT_USD_RATES }),
    '495 EGP'
  );
  assert.equal(
    formatPriceFromUsd(10, { currency: 'SAR', rates: DEFAULT_USD_RATES }),
    '37.50 SAR'
  );
});

test('DB migration, /api/geo endpoint, UI toggle, CheckoutModal, CoinPacksSection, PlansPage, and AdminPlans are wired', () => {
  const sql = readText('supabase/migrations/20261218203000_gateway_country_targeting.sql');
  const geo = readText('api/geo.mjs');
  const vercelCfg = readText('vercel.json');
  const modal = readText('src/components/economy/PayPalCheckoutModal.jsx');
  const packs = readText('src/components/CoinPacksSection.jsx');
  const plans = readText('src/pages/PlansPage.jsx');
  const adminPlans = readText('src/pages/admin/AdminPlans.jsx');

  assert.match(sql, /vipps_allowed_countries/);
  assert.match(sql, /paypal_allowed_countries/);
  assert.match(sql, /stripe_allowed_countries/);
  assert.match(sql, /gateway_country_match_mode/);
  assert.match(sql, /admin_save_gateway_country_rules/);

  assert.match(geo, /x-vercel-ip-country/);
  assert.match(geo, /Vercel-CDN-Cache-Control.*no-store/);
  assert.match(geo, /open\.er-api\.com\/v6\/latest\/USD/);
  assert.match(vercelCfg, /"api\/geo\.mjs"/);

  assert.match(modal, /isGatewayAllowedForUser/);
  assert.match(modal, /CurrencyTogglePill/);
  assert.match(modal, /effectiveVippsEnabled/);

  assert.match(packs, /useDisplayCurrency/);
  assert.match(packs, /CurrencyTogglePill/);
  assert.match(plans, /useDisplayCurrency/);
  assert.match(plans, /CurrencyTogglePill/);

  assert.match(adminPlans, /data-testid="admin-gateway-country-rules-card"/);
  assert.match(adminPlans, /adminSaveGatewayCountryRules/);
});
