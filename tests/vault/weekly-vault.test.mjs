import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import {
  DEFAULT_VAULT_TIERS,
  FORBIDDEN_TERMS_RE,
  MAIN_MAX_NUMBER,
  MAIN_PICK_COUNT,
  STAR_MAX_NUMBER,
  USD_PER_GEM_ESTIMATE,
  WEEKDAY_KEYS,
  estimateVaultUsdReserve,
  evaluateCombinationMatch,
  formatVaultCountdown,
  formatVaultSubtitle,
  formatVaultTierLabel,
  formatVaultTitle,
  isSafeHybridVaultPayout,
  normalizeVaultGiftCode,
  quickPickCombination,
  runDemoVaultDraw,
  validateCombination,
} from '../../src/features/vault/model.js';

const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const SRC_DIR = path.join(ROOT_DIR, 'src');
const LOCALES_DIR = path.join(SRC_DIR, 'locales');
const VAULT_DIR = path.join(SRC_DIR, 'features/vault');

const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi',
  'id', 'it', 'ja', 'ko', 'ms', 'nb', 'nl',
  'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

const EXPECTED_ERROR_CODES = [
  'authentication_required',
  'staff_loyalty_ineligible',
  'loyalty_track_disabled',
  'loyalty_activity_requirement_unmet',
  'kyc_verification_required',
  'already_entered_loyalty_round',
  'age_restriction_18_plus',
  'age_verification_required',
  'invalid_main_pick_count',
  'invalid_main_pick_range',
  'invalid_star_pick_range',
  'price_changed',
  'premium_round_limit_reached',
  'insufficient_coins',
  'recipient_not_found',
  'cannot_gift_self',
  'gift_code_not_found',
  'gift_code_already_claimed',
  'gift_code_revoked',
  'gift_code_expired',
  'cannot_redeem_own_gift_code',
  'admin_permission_required',
  'cannot_resize_pool_with_entries',
  'round_not_open',
  'vault_not_active',
];

async function loadVaultApiWithMockSupabase() {
  const entryPath = path.join(VAULT_DIR, 'vault-api.js');
  const compiled = await build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    define: {
      'import.meta.env': '{}',
    },
    plugins: [
      {
        name: 'vault-test-supabase-stub',
        setup(b) {
          b.onResolve({ filter: /^@\/lib\/customSupabaseClient$/ }, () => ({
            path: 'supabase-stub',
            namespace: 'vault-supabase-stub',
          }));
          b.onLoad({ filter: /.*/, namespace: 'vault-supabase-stub' }, () => ({
            contents: `
              export const supabase = {
                async rpc(fnName, params) {
                  if (globalThis.__vaultTestRpc) {
                    return globalThis.__vaultTestRpc(fnName, params);
                  }
                  return { data: null, error: null };
                }
              };
            `,
            loader: 'js',
          }));
          b.onResolve({ filter: /^@\// }, (args) => ({
            path: path.join(SRC_DIR, args.path.slice(2)),
          }));
        },
      },
    ],
  });

  return import(
    'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].text).toString('base64')
  );
}

const { mapVaultErrorKey, vaultRead, vaultAction, vaultAdmin } =
  await loadVaultApiWithMockSupabase();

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

test('Vault model constants and DEFAULT_VAULT_TIERS match PostgreSQL configuration', () => {
  assert.equal(MAIN_PICK_COUNT, 5);
  assert.equal(MAIN_MAX_NUMBER, 36);
  assert.equal(STAR_MAX_NUMBER, 8);
  assert.equal(USD_PER_GEM_ESTIMATE, 0.0007);
  assert.deepEqual(WEEKDAY_KEYS, ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);

  assert.equal(DEFAULT_VAULT_TIERS.length, 6);
  assert.deepEqual(
    DEFAULT_VAULT_TIERS.map((t) => t.key),
    ['tier_1', 'tier_2', 'tier_3', 'tier_4', 'tier_5', 'tier_6']
  );
  assert.equal(DEFAULT_VAULT_TIERS[0].loyalty_gems, 1500000);
  assert.equal(DEFAULT_VAULT_TIERS[0].premium_coins, 1500000);
  assert.equal(DEFAULT_VAULT_TIERS[0].premium_vip_tier, 5);
  assert.equal(DEFAULT_VAULT_TIERS[0].premium_vip_days, 30);
});

test('quickPickCombination produces 5 unique ascending integers 1..36 and star 1..8', () => {
  for (let i = 0; i < 40; i += 1) {
    const { pickedMain, pickedStar } = quickPickCombination();
    assert.equal(pickedMain.length, 5);
    assert.equal(new Set(pickedMain).size, 5);
    for (let idx = 0; idx < pickedMain.length; idx += 1) {
      assert.ok(Number.isInteger(pickedMain[idx]));
      assert.ok(pickedMain[idx] >= 1 && pickedMain[idx] <= 36);
      if (idx > 0) {
        assert.ok(pickedMain[idx] > pickedMain[idx - 1], 'pickedMain must be ascending');
      }
    }
    assert.ok(Number.isInteger(pickedStar));
    assert.ok(pickedStar >= 1 && pickedStar <= 8);
  }

  const custom = quickPickCombination(20, 4);
  assert.equal(custom.pickedMain.length, 5);
  assert.ok(custom.pickedMain.every((n) => n >= 1 && n <= 20));
  assert.ok(custom.pickedStar >= 1 && custom.pickedStar <= 4);
});

test('validateCombination rejects invalid counts, duplicates, out-of-range numbers, and sorts valid picks', () => {
  assert.deepEqual(validateCombination([1, 2, 3, 4], 5), {
    valid: false,
    reason: 'invalid_main_pick_count',
    sortedMain: [],
    star: null,
  });
  assert.deepEqual(validateCombination([1, 2, 3, 4, 5, 6], 5), {
    valid: false,
    reason: 'invalid_main_pick_count',
    sortedMain: [],
    star: null,
  });
  assert.equal(validateCombination(null, 3).reason, 'invalid_main_pick_count');

  // Duplicates
  assert.equal(validateCombination([3, 8, 8, 15, 22], 4).valid, false);
  assert.equal(validateCombination([3, 8, 8, 15, 22], 4).reason, 'invalid_main_pick_range');

  // Out-of-range main
  assert.equal(validateCombination([0, 5, 12, 20, 30], 4).reason, 'invalid_main_pick_range');
  assert.equal(validateCombination([1, 5, 12, 20, 37], 4).reason, 'invalid_main_pick_range');
  assert.equal(validateCombination([1, 5, 12.5, 20, 30], 4).reason, 'invalid_main_pick_range');

  // Out-of-range star
  const badStarZero = validateCombination([31, 4, 19, 7, 25], 0);
  assert.equal(badStarZero.valid, false);
  assert.equal(badStarZero.reason, 'invalid_star_pick_range');
  assert.deepEqual(badStarZero.sortedMain, [4, 7, 19, 25, 31]);

  assert.equal(validateCombination([1, 2, 3, 4, 5], 9).reason, 'invalid_star_pick_range');
  assert.equal(validateCombination([1, 2, 3, 4, 5], null).reason, 'invalid_star_pick_range');
  assert.equal(validateCombination([1, 2, 3, 4, 5], '').reason, 'invalid_star_pick_range');

  // Valid unsorted input -> sorted ascending
  assert.deepEqual(validateCombination([36, 3, 21, 9, 14], 7), {
    valid: true,
    reason: null,
    sortedMain: [3, 9, 14, 21, 36],
    star: 7,
  });
});

test('evaluateCombinationMatch recognizes all 6 prize tiers and returns null for non-winning matches', () => {
  const winMain = [4, 11, 18, 25, 33];
  const winStar = 6;

  // 5+1 -> tier_1
  const t1 = evaluateCombinationMatch([33, 4, 25, 11, 18], 6, winMain, winStar);
  assert.equal(t1.tier?.key, 'tier_1');
  assert.equal(t1.matchedMainCount, 5);
  assert.equal(t1.matchedStar, true);
  assert.deepEqual(t1.matchedMain, [4, 11, 18, 25, 33]);

  // 5+0 -> tier_2
  const t2 = evaluateCombinationMatch([4, 11, 18, 25, 33], 2, winMain, winStar);
  assert.equal(t2.tier?.key, 'tier_2');
  assert.equal(t2.matchedMainCount, 5);
  assert.equal(t2.matchedStar, false);

  // 4+1 -> tier_3
  const t3 = evaluateCombinationMatch([4, 11, 18, 25, 36], 6, winMain, winStar);
  assert.equal(t3.tier?.key, 'tier_3');
  assert.equal(t3.matchedMainCount, 4);
  assert.equal(t3.matchedStar, true);

  // 4+0 -> tier_4
  const t4 = evaluateCombinationMatch([4, 11, 18, 25, 36], 1, winMain, winStar);
  assert.equal(t4.tier?.key, 'tier_4');
  assert.equal(t4.matchedMainCount, 4);
  assert.equal(t4.matchedStar, false);

  // 3+1 -> tier_5
  const t5 = evaluateCombinationMatch([4, 11, 18, 30, 31], 6, winMain, winStar);
  assert.equal(t5.tier?.key, 'tier_5');
  assert.equal(t5.matchedMainCount, 3);
  assert.equal(t5.matchedStar, true);

  // 2+1 -> tier_6
  const t6 = evaluateCombinationMatch([4, 11, 1, 2, 3], 6, winMain, winStar);
  assert.equal(t6.tier?.key, 'tier_6');
  assert.equal(t6.matchedMainCount, 2);
  assert.equal(t6.matchedStar, true);

  // Non-winning combinations: 3+0, 1+1, 0+0 -> null
  assert.equal(evaluateCombinationMatch([4, 11, 18, 1, 2], 3, winMain, winStar).tier, null);
  assert.equal(evaluateCombinationMatch([4, 1, 2, 3, 5], 6, winMain, winStar).tier, null);
  assert.equal(evaluateCombinationMatch([1, 2, 3, 5, 7], 8, winMain, winStar).tier, null);
});

test('runDemoVaultDraw returns valid winning numbers and evaluation without throwing', () => {
  const demo = runDemoVaultDraw([5, 12, 19, 24, 31], 4);
  assert.equal(demo.winningMain.length, 5);
  assert.equal(new Set(demo.winningMain).size, 5);
  assert.ok(demo.winningMain.every((n) => n >= 1 && n <= 36));
  assert.ok(demo.winningStar >= 1 && demo.winningStar <= 8);
  assert.equal(typeof demo.evaluation.matchedMainCount, 'number');
  assert.equal(typeof demo.evaluation.matchedStar, 'boolean');
  assert.ok(demo.evaluation.tier === null || typeof demo.evaluation.tier.key === 'string');

  // Also accepts tiers override as 3rd argument
  const customDemo = runDemoVaultDraw([1, 2, 3, 4, 5], 1, DEFAULT_VAULT_TIERS);
  assert.equal(customDemo.winningMain.length, 5);
});

test('isSafeHybridVaultPayout enforces strict track payout isolation', () => {
  // Compliant combinations
  assert.equal(isSafeHybridVaultPayout('loyalty_free', { coins: 0, gems: 1500000, vipDays: 0 }), true);
  assert.equal(isSafeHybridVaultPayout('loyalty_free', { coins: 0, gems: 0, vipDays: 0 }), true);
  assert.equal(isSafeHybridVaultPayout('premium', { coins: 1500000, gems: 0, vipDays: 30 }), true);
  assert.equal(isSafeHybridVaultPayout('gifted', { coins: 450000, gems: 0, vipDays: 14 }), true);

  // Blocked: Gems on premium or gifted
  assert.equal(isSafeHybridVaultPayout('premium', { coins: 5000, gems: 1, vipDays: 0 }), false);
  assert.equal(isSafeHybridVaultPayout('gifted', { coins: 0, gems: 100, vipDays: 3 }), false);

  // Blocked: Coins or VIP on loyalty_free
  assert.equal(isSafeHybridVaultPayout('loyalty_free', { coins: 100, gems: 1000, vipDays: 0 }), false);
  assert.equal(isSafeHybridVaultPayout('loyalty_free', { coins: 0, gems: 1000, vipDays: 1 }), false);

  // Blocked: negative, NaN, or unknown tier
  assert.equal(isSafeHybridVaultPayout('loyalty_free', { coins: 0, gems: -5, vipDays: 0 }), false);
  assert.equal(isSafeHybridVaultPayout('premium', { coins: -1, gems: 0, vipDays: 0 }), false);
  assert.equal(isSafeHybridVaultPayout('premium', { coins: Number.NaN, gems: 0, vipDays: 0 }), false);
  assert.equal(isSafeHybridVaultPayout('unknown_tier', { coins: 0, gems: 0, vipDays: 0 }), false);
});

test('normalizeVaultGiftCode, estimateVaultUsdReserve, formatVaultCountdown, and label helpers work deterministically', () => {
  assert.equal(normalizeVaultGiftCode('  famo-vlt-ab12  '), 'FAMO-VLT-AB12');
  assert.equal(normalizeVaultGiftCode(' famo  vlt  99 '), 'FAMOVLT99');
  assert.equal(normalizeVaultGiftCode(null), '');
  assert.equal(normalizeVaultGiftCode(undefined), '');

  assert.equal(estimateVaultUsdReserve(2500000), 1750);
  assert.equal(estimateVaultUsdReserve(1500000), 1050);
  assert.equal(estimateVaultUsdReserve(123), 0.09);
  assert.equal(estimateVaultUsdReserve(-200), 0);

  const nowMs = Date.parse('2026-11-25T12:00:00Z');
  const futureIso = '2026-11-27T19:30:15Z';
  assert.deepEqual(formatVaultCountdown(futureIso, nowMs), {
    expired: false,
    days: 2,
    hours: 7,
    minutes: 30,
    seconds: 15,
    totalSeconds: 199815,
  });

  assert.deepEqual(formatVaultCountdown('2026-11-25T12:00:00Z', nowMs), {
    expired: true,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    totalSeconds: 0,
  });
  assert.equal(formatVaultCountdown('', nowMs).expired, true);
  assert.equal(formatVaultCountdown('not-a-date', nowMs).expired, true);

  const cfg = {
    title_en: 'FAMO Weekly Vault',
    title_ar: 'خزنة الأسبوع',
    subtitle_en: 'Sub EN',
    subtitle_ar: 'Sub AR',
  };
  assert.equal(formatVaultTitle(cfg, false), 'FAMO Weekly Vault');
  assert.equal(formatVaultTitle(cfg, true), 'خزنة الأسبوع');
  assert.equal(formatVaultSubtitle(cfg, false), 'Sub EN');
  assert.equal(formatVaultSubtitle(cfg, true), 'Sub AR');
  assert.equal(formatVaultTierLabel('tier_1', false), 'Grand Vault (5+1)');
  assert.equal(formatVaultTierLabel('tier_1', true), 'الخزنة الكبرى (5+1)');
});

test('mapVaultErrorKey maps all 25 known RPC errors, aliases, and generic fallback cleanly', async () => {
  for (const code of EXPECTED_ERROR_CODES) {
    assert.equal(mapVaultErrorKey(code), `s3.vault.errors.${code}`);
    assert.equal(
      mapVaultErrorKey({ message: `PostgREST error: ${code}` }),
      `s3.vault.errors.${code}`
    );
  }

  assert.equal(mapVaultErrorKey('not_authenticated'), 's3.vault.errors.authentication_required');
  assert.equal(mapVaultErrorKey('JWT expired'), 's3.vault.errors.authentication_required');
  assert.equal(
    mapVaultErrorKey('duplicate key value violates unique constraint "famo_vault_one_loyalty_per_round_idx"'),
    's3.vault.errors.already_entered_loyalty_round'
  );
  assert.equal(mapVaultErrorKey('cannot_gift_to_self'), 's3.vault.errors.cannot_gift_self');
  assert.equal(mapVaultErrorKey('gift_code_not_unclaimed'), 's3.vault.errors.gift_code_already_claimed');
  assert.equal(mapVaultErrorKey('round_not_found'), 's3.vault.errors.round_not_open');
  assert.equal(mapVaultErrorKey('some_unrecognized_failure'), 's3.vault.errors.generic');
  assert.equal(mapVaultErrorKey(null), 's3.vault.errors.generic');

  // Verify RPC wrappers normalize inputs and delegate cleanly
  const rpcCalls = [];
  globalThis.__vaultTestRpc = async (fnName, params) => {
    rpcCalls.push({ fnName, params });
    return { data: { ok: true }, error: null };
  };
  try {
    await vaultRead.getOverview();
    await vaultRead.previewGiftCode('  famo-vlt-test1234  ');
    await vaultRead.lookupRecipient('10025');
    await vaultAction.enterLoyaltyFree({ pickedMain: [1, 2, 3, 4, 5], pickedStar: 6, dedicationTo: 'VIP' });
    await vaultAdmin.runDrawNow('round-1');

    assert.deepEqual(rpcCalls[0], { fnName: 'weekly_vault_read', params: { p_op: 'overview', p_input: {} } });
    assert.deepEqual(rpcCalls[1], {
      fnName: 'weekly_vault_read',
      params: { p_op: 'preview_gift_code', p_input: { code: 'FAMO-VLT-TEST1234' } },
    });
    assert.deepEqual(rpcCalls[2], {
      fnName: 'lookup_recipient_by_profile_id',
      params: { p_profile_id: 10025 },
    });
    assert.equal(rpcCalls[3].fnName, 'weekly_vault_action');
    assert.equal(rpcCalls[3].params.p_op, 'enter_loyalty_free');
    assert.equal(rpcCalls[4].fnName, 'weekly_vault_admin');
    assert.equal(rpcCalls[4].params.p_op, 'run_draw_now');
  } finally {
    delete globalThis.__vaultTestRpc;
  }
});

test('FORBIDDEN_TERMS_RE catches prohibited words without false positives on vault copy', () => {
  const blocked = [
    ['lot', 'to'].join(''),
    ['Lot', 'tery'].join(''),
    ['fl', 'ax'].join(''),
    ['ca', 'sino'].join(''),
    ['gamb', 'ling'].join(''),
    ['raf', 'fle'].join(''),
  ];
  for (const word of blocked) {
    assert.equal(FORBIDDEN_TERMS_RE.test(`FAMO ${word} vault`), true, `Should match ${word}`);
  }
  assert.equal(FORBIDDEN_TERMS_RE.test('FAMO Weekly Vault Safe Hybrid 5+1 Draw'), false);
  assert.equal(FORBIDDEN_TERMS_RE.test('Free Loyalty Gems & Premium Coins + VIP Days'), false);
});

test('all 21 locale JSON files have identical s3.vault + weeklyVault keys, full JSX/API coverage, zero AR leaks, and zero forbidden terms', () => {
  const enJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const arJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));

  assert.equal(enJson.s4?.admin?.layout?.nav?.weeklyVault, 'Weekly Vault');
  assert.equal(arJson.s4?.admin?.layout?.nav?.weeklyVault, 'خزنة الأسبوع');

  const enVaultFlat = flattenKeys(enJson.s3?.vault, 's3.vault');
  const enKeys = Object.keys(enVaultFlat).sort();
  assert.ok(enKeys.length >= 300, `Expected >= 300 s3.vault keys, got ${enKeys.length}`);

  const arVaultFlat = flattenKeys(arJson.s3?.vault, 's3.vault');

  // Verify every literal s3.vault.* and s4.admin.layout.nav.weeklyVault key across source files exists in en.json & ar.json
  const vaultSourceFiles = fs
    .readdirSync(VAULT_DIR)
    .filter((f) => /\.(js|jsx|css)$/.test(f))
    .map((f) => path.join(VAULT_DIR, f));

  const filesToScan = [
    ...vaultSourceFiles,
    path.join(SRC_DIR, 'pages/admin/AdminWeeklyVault.jsx'),
    path.join(SRC_DIR, 'pages/admin/AdminLayout.jsx'),
    path.join(SRC_DIR, 'features/competitions/ChampionshipsHub.jsx'),
    path.join(SRC_DIR, 'features/seasonal/SeasonalCalendarsHub.jsx'),
  ];

  const literalKeyRe = /(['"`])((?:s3\.vault|s4\.admin\.layout\.nav\.weeklyVault)[^'"`]*)\1/g;

  for (const filePath of filesToScan) {
    const content = fs.readFileSync(filePath, 'utf8');

    // Enforce zero forbidden terms in all vault source files & AdminWeeklyVault.jsx
    if (filePath.startsWith(VAULT_DIR) || filePath.endsWith('AdminWeeklyVault.jsx')) {
      const scanText = filePath.endsWith('model.js')
        ? content.replace(/export const FORBIDDEN_TERMS_RE = .*?;\r?\n/, '')
        : content;
      assert.equal(
        FORBIDDEN_TERMS_RE.test(scanText),
        false,
        `Forbidden term found in ${path.basename(filePath)}`
      );
      if (/\.(js|jsx)$/.test(filePath)) {
        assert.equal(
          /[🪙💎]/u.test(scanText),
          false,
          `Raw coin/gem unicode emoji found in ${path.basename(filePath)}`
        );
      }
    }

    for (const match of content.matchAll(literalKeyRe)) {
      const key = match[2];
      if (key.includes('${')) continue;
      if (key === 's4.admin.layout.nav.weeklyVault') {
        assert.ok(enJson.s4?.admin?.layout?.nav?.weeklyVault, 'Missing weeklyVault nav key in en.json');
        assert.ok(arJson.s4?.admin?.layout?.nav?.weeklyVault, 'Missing weeklyVault nav key in ar.json');
      } else {
        assert.ok(key in enVaultFlat, `Missing key ${key} (from ${path.basename(filePath)}) in en.json`);
        assert.ok(key in arVaultFlat, `Missing key ${key} (from ${path.basename(filePath)}) in ar.json`);
      }
    }
  }

  // Verify every mapVaultErrorKey code exists in s3.vault.errors
  for (const code of [...EXPECTED_ERROR_CODES, 'generic']) {
    const errKey = `s3.vault.errors.${code}`;
    assert.ok(errKey in enVaultFlat, `Missing error key ${errKey} in en.json`);
    assert.ok(errKey in arVaultFlat, `Missing error key ${errKey} in ar.json`);
  }

  // Verify 100% key parity, placeholder parity, non-empty strings, pure Arabic in ar.json, and zero forbidden terms across all 21 locales
  for (const lang of ALL_LOCALES) {
    const parsed = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${lang}.json`), 'utf8'));
    const navVal = parsed.s4?.admin?.layout?.nav?.weeklyVault;
    assert.equal(typeof navVal, 'string', `${lang} missing s4.admin.layout.nav.weeklyVault`);
    assert.ok(navVal.trim().length > 0, `${lang} weeklyVault nav label must not be empty`);
    assert.equal(FORBIDDEN_TERMS_RE.test(navVal), false, `${lang} weeklyVault nav matched forbidden term`);

    const vaultObj = parsed.s3?.vault;
    assert.ok(vaultObj && typeof vaultObj === 'object', `${lang}.json missing s3.vault`);
    const flat = flattenKeys(vaultObj, 's3.vault');
    const keys = Object.keys(flat).sort();

    assert.deepEqual(
      keys,
      enKeys,
      `${lang}.json s3.vault key hierarchy differs from en.json`
    );

    for (const key of enKeys) {
      const val = flat[key];
      assert.equal(typeof val, 'string', `${lang}.${key} must be a string`);
      assert.ok(val.trim().length > 0, `${lang}.${key} must not be empty`);
      assert.deepEqual(
        extractPlaceholders(val),
        extractPlaceholders(enVaultFlat[key]),
        `${lang}.${key} placeholders must match en.json`
      );
      assert.equal(
        FORBIDDEN_TERMS_RE.test(val),
        false,
        `${lang}.${key} contains prohibited wording`
      );

      if (lang === 'ar') {
        assert.notEqual(val, enVaultFlat[key], `ar.${key} must not fall back to English`);
        const stripped = val
          .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '')
          .replace(/\b(FAMO|VIP|USD)\b/g, '');
        assert.equal(
          /[A-Za-z]{3,}/.test(stripped),
          false,
          `ar.${key} contains unexpected English text: "${val}"`
        );
      }
    }
  }
});
