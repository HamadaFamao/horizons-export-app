import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_RAMADAN_SYMBOLS,
  DEFAULT_WINTER_SYMBOLS,
  FORBIDDEN_TERMS_RE,
  THEME_PRESETS,
  USD_PER_GEM_ESTIMATE,
  buildDefaultDeck,
  buildDemoScratchWindows,
  computeDayUnlockInfo,
  estimateMaxUsdReserve,
  formatCountdownParts,
  formatSeasonSubtitle,
  formatSeasonTitle,
  formatSymbolLabel,
  isSafeHybridCompliantPayout,
  normalizeGiftCode,
  summarizeOddsTable,
} from '../../src/features/seasonal/model.js';

const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const LOCALES_DIR = path.join(ROOT_DIR, 'src/locales');
const SEASONAL_DIR = path.join(ROOT_DIR, 'src/features/seasonal');
const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi',
  'id', 'it', 'ja', 'ko', 'ms', 'nb', 'nl',
  'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

function flattenKeys(obj, prefix = '', out = {}) {
  for (const [key, val] of Object.entries(obj || {})) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      flattenKeys(val, next, out);
    } else {
      out[next] = val;
    }
  }
  return out;
}

function extractPlaceholders(str) {
  return [...String(str).matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((m) => m[1]).sort();
}

test('THEME_PRESETS, default 10-symbol ladders, and buildDefaultDeck match Safe Hybrid defaults', () => {
  assert.equal(USD_PER_GEM_ESTIMATE, 0.0007);
  assert.deepEqual(Object.keys(THEME_PRESETS), ['winter_advent', 'ramadan_lanterns', 'custom']);
  assert.equal(THEME_PRESETS.winter_advent.defaultDays, 24);
  assert.equal(THEME_PRESETS.ramadan_lanterns.defaultDays, 30);

  assert.equal(DEFAULT_WINTER_SYMBOLS.length, 10);
  assert.equal(DEFAULT_WINTER_SYMBOLS[0].key, 'candy_cane');
  assert.equal(DEFAULT_WINTER_SYMBOLS[0].count_required, 3);
  assert.equal(DEFAULT_WINTER_SYMBOLS[9].key, 'santa_grand');
  assert.equal(DEFAULT_WINTER_SYMBOLS[9].count_required, 12);

  assert.equal(DEFAULT_RAMADAN_SYMBOLS.length, 10);
  assert.equal(DEFAULT_RAMADAN_SYMBOLS[0].key, 'crescent_candle');
  assert.equal(DEFAULT_RAMADAN_SYMBOLS[0].count_required, 3);
  assert.equal(DEFAULT_RAMADAN_SYMBOLS[9].key, 'golden_crescent');
  assert.equal(DEFAULT_RAMADAN_SYMBOLS[9].count_required, 12);

  const winterDeck = buildDefaultDeck('winter_advent');
  assert.equal(winterDeck.premium.length, 15);
  assert.equal(winterDeck.loyalty_free.length, 15);
  assert.equal(
    winterDeck.premium.reduce((sum, s) => sum + s.total_slots, 0),
    10000
  );
  assert.equal(
    winterDeck.loyalty_free.reduce((sum, s) => sum + s.total_slots, 0),
    10000
  );

  const ramadanDeck = buildDefaultDeck('ramadan_lanterns');
  assert.equal(ramadanDeck.premium[0].symbol_key, 'golden_crescent');
  assert.equal(ramadanDeck.loyalty_free[0].symbol_key, 'golden_crescent');
});

test('computeDayUnlockInfo handles 24-day Winter locked/ready/expired windows and 30-day Ramadan Last 10 Nights', () => {
  const winterSeason = {
    theme_preset: 'winter_advent',
    status: 'active',
    starts_on: '2026-12-01',
    days_count: 24,
    claim_deadline_days: 14,
  };

  assert.deepEqual(computeDayUnlockInfo(winterSeason, 1, '2026-11-24'), {
    day: 1,
    unlockDateStr: '2026-12-01',
    status: 'locked',
    isRamadanLastTen: false,
  });
  assert.deepEqual(computeDayUnlockInfo(winterSeason, 24, '2026-11-24'), {
    day: 24,
    unlockDateStr: '2026-12-24',
    status: 'locked',
    isRamadanLastTen: false,
  });

  assert.equal(computeDayUnlockInfo(winterSeason, 1, '2026-12-10').status, 'ready');
  assert.equal(computeDayUnlockInfo(winterSeason, 10, '2026-12-10').status, 'ready');
  assert.equal(computeDayUnlockInfo(winterSeason, 11, '2026-12-10').status, 'locked');

  // Claim deadline: Dec 24 + 14 days = Jan 7, 2027
  assert.equal(computeDayUnlockInfo(winterSeason, 24, '2027-01-07').status, 'ready');
  assert.equal(computeDayUnlockInfo(winterSeason, 1, '2027-01-08').status, 'expired');
  assert.equal(computeDayUnlockInfo(winterSeason, 24, '2027-01-08').status, 'expired');

  // Archived or draft seasons mark unlocked days as expired
  assert.equal(
    computeDayUnlockInfo({ ...winterSeason, status: 'archived' }, 1, '2026-12-10').status,
    'expired'
  );
  assert.equal(
    computeDayUnlockInfo({ ...winterSeason, status: 'draft' }, 1, '2026-12-10').status,
    'expired'
  );

  // 30-day Ramadan Lanterns: days 21..30 are Last 10 Nights
  const ramadanSeason = {
    theme_preset: 'ramadan_lanterns',
    status: 'active',
    starts_on: '2027-02-08',
    days_count: 30,
    claim_deadline_days: 14,
  };
  assert.deepEqual(computeDayUnlockInfo(ramadanSeason, 1, '2027-02-07'), {
    day: 1,
    unlockDateStr: '2027-02-08',
    status: 'locked',
    isRamadanLastTen: false,
  });
  assert.deepEqual(computeDayUnlockInfo(ramadanSeason, 20, '2027-03-01'), {
    day: 20,
    unlockDateStr: '2027-02-27',
    status: 'ready',
    isRamadanLastTen: false,
  });
  assert.deepEqual(computeDayUnlockInfo(ramadanSeason, 21, '2027-03-01'), {
    day: 21,
    unlockDateStr: '2027-02-28',
    status: 'ready',
    isRamadanLastTen: true,
  });
  assert.deepEqual(computeDayUnlockInfo(ramadanSeason, 30, '2027-03-09'), {
    day: 30,
    unlockDateStr: '2027-03-09',
    status: 'ready',
    isRamadanLastTen: true,
  });

  // 29-day Ramadan variant also highlights final 10 nights (20..29)
  assert.equal(computeDayUnlockInfo({ ...ramadanSeason, days_count: 29 }, 19, '2027-03-01').isRamadanLastTen, false);
  assert.equal(computeDayUnlockInfo({ ...ramadanSeason, days_count: 29 }, 20, '2027-03-01').isRamadanLastTen, true);
});

test('isSafeHybridCompliantPayout enforces strict separation between Coins+VIP and Withdrawable Gems', () => {
  assert.equal(isSafeHybridCompliantPayout('premium', { coins: 5000, gems: 0, vipDays: 7 }), true);
  assert.equal(isSafeHybridCompliantPayout('gifted', { coins: 1500, gems: 0, vipDays: 3 }), true);
  assert.equal(isSafeHybridCompliantPayout('premium', { coins: 500, gems: 1, vipDays: 0 }), false);
  assert.equal(isSafeHybridCompliantPayout('gifted', { coins: 0, gems: 250, vipDays: 0 }), false);

  assert.equal(isSafeHybridCompliantPayout('loyalty_free', { coins: 0, gems: 1000, vipDays: 0 }), true);
  assert.equal(isSafeHybridCompliantPayout('loyalty_free', { coins: -1, gems: 100, vipDays: 0 }), false);
  assert.equal(isSafeHybridCompliantPayout('loyalty_free', { coins: 0, gems: -5, vipDays: 0 }), false);
  assert.equal(isSafeHybridCompliantPayout('premium', { coins: 100, gems: 0, vipDays: -2 }), false);
  assert.equal(isSafeHybridCompliantPayout('premium', { coins: Number.NaN, gems: 0, vipDays: 0 }), false);
});

test('buildDemoScratchWindows creates 3 interactive demo windows for instant match, near-miss, and symbol collection', () => {
  const winterWindows = buildDemoScratchWindows('winter_advent');
  assert.equal(winterWindows.length, 3);
  assert.equal(winterWindows[0].day, 1);
  assert.equal(winterWindows[0].demoKind, 'instant_win');
  assert.equal(winterWindows[0].instantWinAmount, 1000);
  assert.equal(
    winterWindows[0].corners.filter((v) => v === 1000).length,
    3
  );
  assert.equal(winterWindows[0].symbolKey, 'candy_cane');

  assert.equal(winterWindows[1].day, 2);
  assert.equal(winterWindows[1].demoKind, 'near_miss');
  assert.equal(winterWindows[1].instantWinAmount, 0);
  const w2Counts = new Map();
  for (const val of winterWindows[1].corners) {
    w2Counts.set(val, (w2Counts.get(val) || 0) + 1);
  }
  assert.ok(Math.max(...w2Counts.values()) < 3);

  assert.equal(winterWindows[2].day, 3);
  assert.equal(winterWindows[2].demoKind, 'symbol_complete');
  assert.equal(winterWindows[2].countRequired, 3);

  const ramadanWindows = buildDemoScratchWindows('ramadan_lanterns');
  assert.equal(ramadanWindows[0].symbolKey, 'crescent_candle');

  const customWindows = buildDemoScratchWindows('custom', [{ key: 'north_star', count_required: 5 }]);
  assert.equal(customWindows[0].symbolKey, 'north_star');
  assert.equal(customWindows[2].countRequired, 5);
});

test('normalizeGiftCode, formatSeason helpers, and estimateMaxUsdReserve behave deterministically', () => {
  assert.equal(normalizeGiftCode('  famo-win-ab12  '), 'FAMO-WIN-AB12');
  assert.equal(normalizeGiftCode(' fámò ràm 99!? '), 'FAMORAM99');
  assert.equal(normalizeGiftCode(null), '');
  assert.equal(normalizeGiftCode(undefined), '');

  const season = {
    title_en: 'FAMO Winter Advent',
    title_ar: '24 يوم مفاجآت الشتاء',
    subtitle_en: 'English sub',
    subtitle_ar: 'عنوان فرعي',
  };
  assert.equal(formatSeasonTitle(season, false), 'FAMO Winter Advent');
  assert.equal(formatSeasonTitle(season, true), '24 يوم مفاجآت الشتاء');
  assert.equal(formatSeasonSubtitle(season, false), 'English sub');
  assert.equal(formatSeasonSubtitle(season, true), 'عنوان فرعي');
  assert.equal(formatSymbolLabel('golden_crescent', false), 'Grand Golden Crescent');
  assert.equal(formatSymbolLabel('golden_crescent', true), 'الهلال الذهبي الكبير');

  assert.equal(estimateMaxUsdReserve(1000000), 700);
  assert.equal(estimateMaxUsdReserve(150000), 105);
  assert.equal(estimateMaxUsdReserve(123), 0.09);
  assert.equal(estimateMaxUsdReserve(-500), 0);
});

test('formatCountdownParts computes pre-launch countdowns and post-start completion accurately', () => {
  const beforeStart = formatCountdownParts(
    '2026-12-01',
    '2026-11-29',
    Date.parse('2026-11-29T18:30:15Z')
  );
  assert.deepEqual(beforeStart, {
    started: false,
    days: 1,
    hours: 5,
    minutes: 29,
    seconds: 45,
  });

  assert.deepEqual(
    formatCountdownParts('2026-12-01', '2026-12-01', Date.parse('2026-12-01T00:00:00Z')),
    { started: true, days: 0, hours: 0, minutes: 0, seconds: 0 }
  );
  assert.deepEqual(
    formatCountdownParts('2026-12-01', '2026-12-10', Date.parse('2026-12-10T12:00:00Z')),
    { started: true, days: 0, hours: 0, minutes: 0, seconds: 0 }
  );
  assert.deepEqual(
    formatCountdownParts('2026-12-01', '2026-11-30', Date.parse('2026-12-01T01:00:00Z')),
    { started: false, days: 1, hours: 0, minutes: 0, seconds: 0 }
  );
  assert.deepEqual(formatCountdownParts('', '2026-11-24', 0), {
    started: true,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
});

test('summarizeOddsTable calculates deck totals, odds ratios, and isolates track payouts', () => {
  const prizeOdds = {
    premium: {
      total_deck_cards: 10000,
      remaining_deck_cards: 9850,
      prizes: [
        {
          kind: 'symbol',
          symbol_key: 'santa_grand',
          total_slots: 2,
          remaining_slots: 2,
          premium_coins: 1000000,
          premium_vip_tier: 4,
          premium_vip_days: 30,
          loyalty_gems: 150000,
        },
        {
          kind: 'instant',
          instant_amount: 5000,
          total_slots: 150,
          remaining_slots: 140,
        },
      ],
    },
    loyalty_free: {
      total_deck_cards: 10000,
      remaining_deck_cards: 9920,
      prizes: [
        {
          kind: 'symbol',
          symbol_key: 'santa_grand',
          total_slots: 1,
          remaining_slots: 1,
          premium_coins: 1000000,
          premium_vip_tier: 4,
          premium_vip_days: 30,
          loyalty_gems: 150000,
        },
      ],
    },
  };

  const premSummary = summarizeOddsTable(prizeOdds, 'premium');
  assert.equal(premSummary.totalCards, 10000);
  assert.equal(premSummary.remainingCards, 9850);
  assert.equal(premSummary.rows[0].oddsRatioText, '1 : 5000');
  assert.equal(premSummary.rows[0].coins, 1000000);
  assert.equal(premSummary.rows[0].gems, 0);
  assert.equal(premSummary.rows[0].loyalty_gems, 0);
  assert.equal(premSummary.rows[0].vipTier, 4);
  assert.equal(premSummary.rows[0].vipDays, 30);
  assert.equal(premSummary.rows[1].oddsRatioText, '1 : 67');
  assert.equal(premSummary.rows[1].coins, 5000);

  const loySummary = summarizeOddsTable(prizeOdds, 'loyalty_free');
  assert.equal(loySummary.totalCards, 10000);
  assert.equal(loySummary.remainingCards, 9920);
  assert.equal(loySummary.rows[0].oddsRatioText, '1 : 10000');
  assert.equal(loySummary.rows[0].gems, 150000);
  assert.equal(loySummary.rows[0].coins, 0);
  assert.equal(loySummary.rows[0].premium_coins, 0);
  assert.equal(loySummary.rows[0].vipTier, 0);
  assert.equal(loySummary.rows[0].vipDays, 0);
});

test('FORBIDDEN_TERMS_RE blocks restricted terms cleanly without false positives', () => {
  const blocked = [
    ['lot', 'to'].join(''),
    ['Lot', 'tery'].join(''),
    ['fl', 'ax'].join(''),
    ['ca', 'sino'].join(''),
    ['gamb', 'ling'].join(''),
    ['raf', 'fle'].join(''),
  ];
  for (const word of blocked) {
    assert.equal(FORBIDDEN_TERMS_RE.test(`FAMO ${word} event`), true, `Should match ${word}`);
  }
  assert.equal(FORBIDDEN_TERMS_RE.test('FAMO Winter Advent Scratch Calendar'), false);
  assert.equal(FORBIDDEN_TERMS_RE.test('FAMO Ramadan Lanterns Safe Hybrid'), false);
});

test('all 21 locale JSON files have identical s3.seasonal + nav keys, full JSX key coverage, and zero FORBIDDEN_TERMS_RE matches', () => {
  const enJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const arJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));

  assert.equal(enJson.s4?.admin?.layout?.nav?.seasonalEvents, 'Seasonal Calendars');
  assert.equal(arJson.s4?.admin?.layout?.nav?.seasonalEvents, 'النتائج الموسمية');

  const enSeasonalFlat = flattenKeys(enJson.s3?.seasonal, 's3.seasonal');
  const enKeys = Object.keys(enSeasonalFlat).sort();
  assert.ok(enKeys.length >= 370, `Expected >= 370 s3.seasonal keys, got ${enKeys.length}`);

  // Verify every literal key used in seasonal JSX/JS + AdminLayout + ChampionshipsHub exists in en.json & ar.json
  const filesToScan = [
    ...fs.readdirSync(SEASONAL_DIR)
      .filter((f) => /\.(js|jsx)$/.test(f))
      .map((f) => path.join(SEASONAL_DIR, f)),
    path.join(ROOT_DIR, 'src/pages/admin/AdminLayout.jsx'),
    path.join(ROOT_DIR, 'src/features/competitions/ChampionshipsHub.jsx'),
  ];

  const arSeasonalFlat = flattenKeys(arJson.s3?.seasonal, 's3.seasonal');
  const literalKeyRe = /(['"`])((?:s3\.seasonal|s4\.admin\.layout\.nav\.seasonalEvents)[^'"`]*)\1/g;

  for (const filePath of filesToScan) {
    const content = fs.readFileSync(filePath, 'utf8');
    if (filePath.startsWith(SEASONAL_DIR)) {
      const scanText = filePath.endsWith('model.js')
        ? content.replace(/export const FORBIDDEN_TERMS_RE = .*?;\r?\n/, '')
        : content;
      assert.equal(
        FORBIDDEN_TERMS_RE.test(scanText),
        false,
        `Forbidden term found in ${path.basename(filePath)}`
      );
    }

    for (const match of content.matchAll(literalKeyRe)) {
      const key = match[2];
      if (key.includes('${')) continue;
      if (key === 's4.admin.layout.nav.seasonalEvents') {
        assert.ok(enJson.s4?.admin?.layout?.nav?.seasonalEvents, 'Missing nav key in en.json');
        assert.ok(arJson.s4?.admin?.layout?.nav?.seasonalEvents, 'Missing nav key in ar.json');
      } else {
        assert.ok(key in enSeasonalFlat, `Missing key ${key} (from ${path.basename(filePath)}) in en.json`);
        assert.ok(key in arSeasonalFlat, `Missing key ${key} (from ${path.basename(filePath)}) in ar.json`);
      }
    }
  }

  // Verify 100% key parity, placeholder parity, non-empty strings, no AR English leftovers, and zero forbidden terms across all 21 locales
  for (const lang of ALL_LOCALES) {
    const parsed = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${lang}.json`), 'utf8'));
    const navVal = parsed.s4?.admin?.layout?.nav?.seasonalEvents;
    assert.equal(typeof navVal, 'string', `${lang} missing s4.admin.layout.nav.seasonalEvents`);
    assert.ok(navVal.trim().length > 0, `${lang} s4.admin.layout.nav.seasonalEvents must not be empty`);
    assert.equal(FORBIDDEN_TERMS_RE.test(navVal), false, `${lang} nav seasonalEvents matched forbidden term`);

    const seasonalObj = parsed.s3?.seasonal;
    assert.ok(seasonalObj && typeof seasonalObj === 'object', `${lang}.json missing s3.seasonal`);
    const flat = flattenKeys(seasonalObj, 's3.seasonal');
    const keys = Object.keys(flat).sort();

    assert.deepEqual(
      keys,
      enKeys,
      `${lang}.json s3.seasonal key hierarchy differs from en.json`
    );

    for (const key of enKeys) {
      const val = flat[key];
      assert.equal(typeof val, 'string', `${lang}.${key} must be a string`);
      assert.ok(val.trim().length > 0, `${lang}.${key} must not be empty`);
      assert.deepEqual(
        extractPlaceholders(val),
        extractPlaceholders(enSeasonalFlat[key]),
        `${lang}.${key} placeholders must match en.json`
      );
      assert.equal(
        FORBIDDEN_TERMS_RE.test(val),
        false,
        `${lang}.${key} contains prohibited wording`
      );
      if (lang === 'ar') {
        assert.notEqual(val, enSeasonalFlat[key], `ar.${key} must not fall back to English`);
        const stripped = val
          .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '')
          .replace(/\b(FAMO-WIN|FAMO|VIP|KYC|USD|EN|AR)\b/g, '')
          .replace(/\/seasonal\//g, '');
        assert.equal(
          /[A-Za-z]{3,}/.test(stripped),
          false,
          `ar.${key} contains unexpected English text: "${val}"`
        );
      }
    }
  }
});
