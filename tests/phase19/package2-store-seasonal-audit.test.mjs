import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import {
  formatRemainingValidity,
  getSeasonalBadgeLabel,
  isSeasonalItemActiveNow,
  isSeasonalItemVisible,
  resolveStoreDurationOptions,
  sortSeasonalFirst,
} from '../../src/lib/seasonalCatalog.js';
import {
  buildGiftCreatePayload,
  buildGiftUpdatePatch,
  fromDateTimeLocalValue,
  giftToFormState,
  toDateTimeLocalValue,
} from '../../src/lib/adminGiftPayload.js';

const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const SRC_DIR = path.join(ROOT_DIR, 'src');
const LOCALES_DIR = path.join(SRC_DIR, 'locales');
const PKG_URL = pathToFileURL(path.join(ROOT_DIR, 'package.json')).href;

const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi',
  'id', 'it', 'ja', 'ko', 'ms', 'nb', 'nl',
  'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

const HORIZONS = ['daily', 'weekly', 'monthly', 'yearly'];

const HORIZON_AUDIT_BASES = [
  'confirmEnable',
  'autoEnabledNotice',
  'autoPausedNotice',
  'automationTitle',
  'kpiModeActive',
  'createFormTitle',
  'cycleStartDateLabel',
  'createDraftSubmit',
  'rewardsSavedAndSynced',
  'defaultsSaved',
  'launchActive',
  'launchPaused',
  'trialDescription',
];

const PHASE19_NEW_KEYS = [
  's3.competitions.rewards.permanentItem',
  's3.competitions.admin.blankMeansPermanent',
  's3.competitions.admin.authorityProductionBodyHonorTrack',
  's3.competitions.admin.rewardsEditableNoticeHonorTrack',
  's3.competitions.admin.honorContractNote',
  's3.competitions.admin.ops.confirmSettleHonorTrack',
  's3.competitions.target.dailyCirculatedCoins',
  's3.competitions.target.monthlyCirculatedCoins',
  's3.competitions.target.yearlyCirculatedCoins',
  ...HORIZON_AUDIT_BASES.flatMap((base) =>
    HORIZONS.map((h) => `s3.competitions.horizonAudit.${base}_${h}`)
  ),
  'phase19.seasonal.badge_default',
  'phase19.seasonal.active_pill',
  'phase19.seasonal.off_season_pill',
  'phase19.validity.unlimited',
  'phase19.validity.expired',
  'phase19.validity.days_left',
  'phase19.validity.hours_left',
  'phase19.validity.duration_days',
  'phase19.gifts.exclusive_badge',
  'phase19.gifts.exclusive_panel_title',
  'phase19.gifts.exclusive_recipient_label',
  'phase19.gifts.exclusive_recipient_hint',
  'phase19.gifts.exclusive_validity_label',
  'phase19.gifts.exclusive_preset_days',
  'phase19.gifts.exclusive_unlimited',
  'phase19.gifts.exclusive_valid_until',
  'phase19.gifts.seasonal_panel_title',
  'phase19.gifts.seasonal_enable',
  'phase19.gifts.season_label_en',
  'phase19.gifts.season_label_ar',
  'phase19.gifts.season_starts_at',
  'phase19.gifts.season_ends_at',
  'phase19.gifts.clear_date',
  'phase19.gifts.season_manual_active',
  'phase19.gifts.season_manual_hint',
  'phase19.gifts.pin_priority',
  'phase19.gifts.pin_priority_hint',
  'phase19.gifts.quick_season_enable',
  'phase19.gifts.quick_season_disable',
  'phase19.gifts.season_manual_enabled_toast',
  'phase19.gifts.season_manual_disabled_toast',
  'phase19.gifts.bag_validity_label',
  'phase19.gifts.bag_validity_permanent',
  'phase19.gifts.bag_validity_custom',
  'phase19.gifts.bag_validity_custom_days',
  'phase19.gifts.bag_validity_custom_invalid',
  'phase19.store.seasonal_badge',
  'phase19.store.multi_duration_badge',
  'phase19.store.days_badge',
  'phase19.store.permanent_badge',
  'phase19.store.equipped_badge',
  'phase19.store.choose_duration',
  'phase19.store.duration_days',
  'phase19.store.duration_permanent',
  'phase19.store.remaining_validity',
  'phase19.store.remaining_less_hour',
  'phase19.store.extend_or_upgrade_hint',
  'phase19.store.equipped_active',
  'phase19.store.equip_now_btn',
  'phase19.store.equipping_btn',
  'phase19.store.equip_success_title',
  'phase19.store.equip_success_desc',
  'phase19.store.open_inventory',
  'phase19.store.owned_permanent_note',
  'phase19.store.buy_for_coins_duration',
  'phase19.store.gift_for_coins_duration',
  'phase19.checkout.duration_label',
  'phase19.checkout.equip_immediately_label',
  'phase19.checkout.equipped_active',
  'phase19.checkout.equip_now_btn',
  'phase19.checkout.equip_success_title',
  'phase19.checkout.equip_success_desc',
  'phase19.admin_store.duration_section_title',
  'phase19.admin_store.default_duration_label',
  'phase19.admin_store.default_duration_placeholder',
  'phase19.admin_store.default_duration_hint',
  'phase19.admin_store.tiers_title',
  'phase19.admin_store.add_standard_tiers_btn',
  'phase19.admin_store.add_tier_btn',
  'phase19.admin_store.tier_days_label',
  'phase19.admin_store.tier_coins_label',
  'phase19.admin_store.tier_usd_label',
  'phase19.admin_store.tier_permanent_placeholder',
  'phase19.admin_store.tier_remove_aria',
  'phase19.admin_store.no_tiers_hint',
  'phase19.admin_store.seasonal_section_title',
  'phase19.admin_store.is_seasonal_label',
  'phase19.admin_store.season_manual_active_label',
  'phase19.admin_store.season_label_en',
  'phase19.admin_store.season_label_ar',
  'phase19.admin_store.season_starts_at',
  'phase19.admin_store.season_ends_at',
  'phase19.admin_store.pin_priority_label',
  'phase19.admin_store.seasonal_badge',
  'phase19.admin_store.seasonal_active_badge',
  'phase19.admin_store.seasonal_off_badge',
  'phase19.admin_store.toggle_season_on',
  'phase19.admin_store.toggle_season_off',
  'phase19.admin_store.duration_permanent_badge',
  'phase19.admin_store.duration_days_badge',
  'phase19.admin_store.tiers_count_badge',
];

const PHASE19_SOURCE_FILES = [
  'src/lib/seasonalCatalog.js',
  'src/lib/economyService.js',
  'src/features/accessories/catalog.js',
  'src/features/store/Storefront.jsx',
  'src/components/economy/PayPalCheckoutModal.jsx',
  'src/pages/PayPalReturnPage.jsx',
  'src/pages/admin/AdminPremiumIds.jsx',
  'src/lib/adminGiftPayload.js',
  'src/pages/AdminGiftsPage.jsx',
  'src/lib/stageGiftCatalog.js',
  'src/components/room/GiftPanel.jsx',
  'src/components/GiftPanel.jsx',
  'src/components/PostGiftPanel.jsx',
  'src/components/ChatGiftModal.jsx',
  'src/features/competitions/model.js',
  'src/features/competitions/AdminCompetitions.jsx',
  'src/features/competitions/WeeklyDefaultsEditor.jsx',
  'src/features/competitions/AdminTrialControls.jsx',
  'src/features/competitions/CycleTargetCard.jsx',
  'src/features/competitions/AdminOperations.jsx',
];

const UI_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}]/gu;

function readSrc(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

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

function extractRegion(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Could not find start marker: ${startMarker}`);
  const end = endMarker ? source.indexOf(endMarker, start) : source.length;
  assert.notEqual(end, -1, `Could not find end marker: ${endMarker}`);
  return source.slice(start, end);
}

async function bundleWithStubs(entryRelPath) {
  const entryPath = path.join(ROOT_DIR, entryRelPath);
  globalThis.__p19TestI18n = await loadI18n();

  const compiled = await build({
    entryPoints: [entryPath],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    define: { 'import.meta.env': '{}' },
    banner: {
      js: `import { createRequire as __p19CreateRequire } from 'node:module'; const require = __p19CreateRequire(${JSON.stringify(PKG_URL)});`,
    },
    plugins: [
      {
        name: 'phase19-test-stubs',
        setup(b) {
          b.onResolve({ filter: /^(?:@\/lib\/supabaseClient|\.\/supabaseClient)$/ }, () => ({
            path: 'supabase-stub',
            namespace: 'p19-supabase-stub',
          }));
          b.onLoad({ filter: /.*/, namespace: 'p19-supabase-stub' }, () => ({
            contents: `
              export const supabase = {
                async rpc(fnName, params) {
                  if (globalThis.__p19TestRpc) {
                    return globalThis.__p19TestRpc(fnName, params);
                  }
                  return { data: null, error: null };
                },
                functions: {
                  async invoke(fnName, opts) {
                    if (globalThis.__p19TestFunctionsInvoke) {
                      return globalThis.__p19TestFunctionsInvoke(fnName, opts);
                    }
                    return { data: { ok: true }, error: null };
                  },
                },
                from() {
                  return {
                    select() { return { eq: async () => ({ data: [], error: null }) }; },
                  };
                },
              };
            `,
            loader: 'js',
          }));

          b.onResolve({ filter: /^@\/i18n(?:\.js)?$/ }, () => ({
            path: 'i18n-stub',
            namespace: 'p19-i18n-stub',
          }));
          b.onLoad({ filter: /.*/, namespace: 'p19-i18n-stub' }, () => ({
            contents: 'export default globalThis.__p19TestI18n;',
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
    `data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`
  );
}

async function loadCompetitionModel() {
  try {
    return await import('../../src/features/competitions/model.js');
  } catch {
    return bundleWithStubs('src/features/competitions/model.js');
  }
}

async function loadI18n() {
  try {
    const mod = await import('@/i18n');
    return mod.default;
  } catch {
    const req = createRequire(PKG_URL);
    const i18next = req('i18next');
    if (!i18next.isInitialized) {
      const en = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
      const ar = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));
      await i18next.init({
        lng: 'en',
        fallbackLng: 'en',
        resources: { en: { translation: en }, ar: { translation: ar } },
        interpolation: { escapeValue: false },
      });
    }
    return i18next;
  }
}

test('seasonalCatalog.js: active window, visibility, localized labels, top-row sorting, durations & validity', () => {
  const nowMs = Date.parse('2026-06-15T12:00:00Z');
  const activeStart = '2026-06-01T00:00:00Z';
  const activeEnd = '2026-06-30T23:59:59Z';
  const pastEnd = '2026-05-31T23:59:59Z';
  const futureStart = '2026-07-01T00:00:00Z';

  assert.equal(isSeasonalItemActiveNow(null, nowMs), false);
  assert.equal(isSeasonalItemActiveNow({ is_seasonal: false, season_manual_active: true }, nowMs), false);
  assert.equal(isSeasonalItemActiveNow({ is_seasonal: true, season_manual_active: false }, nowMs), false);
  assert.equal(
    isSeasonalItemActiveNow({ is_seasonal: true, season_manual_active: true, season_starts_at: futureStart }, nowMs),
    true
  );
  assert.equal(
    isSeasonalItemActiveNow({ is_seasonal: true, season_starts_at: activeStart, season_ends_at: activeEnd }, nowMs),
    true
  );
  assert.equal(
    isSeasonalItemActiveNow({ is_seasonal: true, season_starts_at: activeStart, season_ends_at: pastEnd }, nowMs),
    false
  );
  assert.equal(
    isSeasonalItemActiveNow({ is_seasonal: true, season_starts_at: futureStart }, nowMs),
    false
  );
  assert.equal(
    isSeasonalItemActiveNow({ is_seasonal: true, season_ends_at: activeEnd }, nowMs),
    true
  );

  assert.equal(isSeasonalItemVisible(null, nowMs), false);
  assert.equal(isSeasonalItemVisible({ is_seasonal: false }, nowMs), true);
  assert.equal(isSeasonalItemVisible({ is_seasonal: true, season_manual_active: false }, nowMs), false);
  assert.equal(isSeasonalItemVisible({ is_seasonal: true, season_manual_active: true }, nowMs), true);

  assert.equal(
    getSeasonalBadgeLabel({ season_label_en: '  Ramadan Special ', season_label_ar: ' إصدار رمضان ' }, false),
    'Ramadan Special'
  );
  assert.equal(
    getSeasonalBadgeLabel({ season_label_en: '  Ramadan Special ', season_label_ar: ' إصدار رمضان ' }, true),
    'إصدار رمضان'
  );
  assert.equal(getSeasonalBadgeLabel({ season_label_en: '   ', season_label_ar: 'حصري' }, false), 'حصري');
  assert.equal(getSeasonalBadgeLabel({ season_label_en: '  ', season_label_ar: '' }, true), null);

  const items = [
    { id: 'reg-1', sort_order: 1, is_seasonal: false },
    { id: 'seas-low', sort_order: 1, is_seasonal: true, season_manual_active: true, pin_priority: 5 },
    { id: 'seas-high-b', sort_order: 20, is_seasonal: true, season_manual_active: true, pin_priority: 10 },
    { id: 'seas-high-a', sort_order: 5, is_seasonal: true, season_manual_active: true, pin_priority: 10 },
    { id: 'feat-gift', sort_order: 99, is_seasonal: false },
    { id: 'reg-2', sort_order: 2, is_seasonal: false },
  ];
  const sorted = sortSeasonalFirst(items, { featuredGiftId: 'feat-gift', nowMs });
  assert.notEqual(sorted, items);
  assert.deepEqual(
    sorted.map((x) => x.id),
    ['feat-gift', 'seas-high-a', 'seas-high-b', 'seas-low', 'reg-1', 'reg-2']
  );

  assert.deepEqual(resolveStoreDurationOptions({ acquisition: 'vip', price_coins: 1000 }), []);
  assert.deepEqual(
    resolveStoreDurationOptions({
      acquisition: 'coins',
      duration_options: [
        { days: null, price_coins: 5000, price_usd: 5, label_en: 'Lifetime' },
        { days: 30, price_coins: 2000 },
        { days: 7, price_coins: 800, price_usd: 0.8 },
        { days: -3, price_coins: 100 },
        { days: 7, price_coins: 999 },
      ],
    }),
    [
      { days: 7, price_coins: 800, price_usd: 0.8 },
      { days: 30, price_coins: 2000, price_usd: 2 },
      { days: null, price_coins: 5000, price_usd: 5, label_en: 'Lifetime' },
    ]
  );
  assert.deepEqual(
    resolveStoreDurationOptions({
      acquisition: 'coins',
      default_duration_days: 15,
      price_coins: 1500,
    }),
    [{ days: 15, price_coins: 1500, price_usd: 1.5 }]
  );

  assert.deepEqual(formatRemainingValidity(null, nowMs), {
    expired: false,
    isPermanent: true,
    days: 0,
    hours: 0,
  });
  assert.deepEqual(formatRemainingValidity('2026-06-15T12:00:00Z', nowMs), {
    expired: true,
    isPermanent: false,
    days: 0,
    hours: 0,
  });
  assert.deepEqual(formatRemainingValidity('2026-06-17T17:30:00Z', nowMs), {
    expired: false,
    isPermanent: false,
    days: 2,
    hours: 5,
  });
});

test('catalog.js & economyService.js: 65 static items preserved, metadata merged, RPC params & equipStoreAwardNow verified', async () => {
  const catalog = await bundleWithStubs('src/features/accessories/catalog.js');
  assert.equal(catalog.STORE_COLLECTION.length, 65);
  assert.equal(catalog.DESIGN_REWARD_CATALOG.length, 65);
  assert.equal(catalog.STORE_COLLECTION.filter((i) => i.acquisition === 'reward').length, 30);

  const merged = catalog.mergeStoreCatalogWithDb(catalog.STORE_COLLECTION, [
    {
      item_code: 'famo-aurora-v1',
      acquisition_mode: 'coins',
      price_coins: 2500,
      price_usd: 2.5,
      default_duration_days: 30,
      duration_options: [
        { days: 7, price_coins: 700, price_usd: 0.7 },
        { days: null, price_coins: 2500, price_usd: 2.5 },
      ],
      is_seasonal: true,
      season_label_en: 'Eid Special',
      season_label_ar: 'إصدار العيد',
      season_starts_at: '2026-06-01T00:00:00Z',
      season_ends_at: '2026-06-30T00:00:00Z',
      season_manual_active: true,
      pin_priority: 50,
      sort_order: 3,
      is_active: true,
    },
    {
      item_code: 'famo-custom-lantern-v1',
      virtual_item_id: '99990001-0000-4000-8000-000000000001',
      subtype: 'avatar_frame',
      name_en: 'Ramadan Lantern',
      name_ar: 'فانوس رمضان',
      acquisition_mode: 'coins',
      price_coins: 1200,
      price_usd: 1.2,
      default_duration_days: 14,
      duration_options: [],
      is_seasonal: true,
      season_label_en: 'Ramadan',
      season_label_ar: 'رمضان',
      season_manual_active: true,
      pin_priority: 80,
      sort_order: 1,
      is_active: true,
    },
  ]);

  const aurora = merged.find((i) => i.id === 'famo-aurora-v1');
  assert.equal(aurora.default_duration_days, 30);
  assert.equal(aurora.duration_options.length, 2);
  assert.equal(aurora.is_seasonal, true);
  assert.equal(aurora.season_label_ar, 'إصدار العيد');
  assert.equal(aurora.pin_priority, 50);

  const offer = catalog.accessoryOffer(aurora);
  assert.deepEqual(offer, {
    kind: 'coins',
    price: 700,
    priceUsd: 0.7,
    durationDays: 7,
    hasMultipleDurations: true,
  });

  const dynamicItem = merged.find((i) => i.id === 'famo-custom-lantern-v1');
  assert.ok(dynamicItem);
  assert.equal(dynamicItem.default_duration_days, 14);
  assert.equal(dynamicItem.is_seasonal, true);
  assert.equal(dynamicItem.pin_priority, 80);

  const econ = await bundleWithStubs('src/lib/economyService.js');
  const rpcCalls = [];
  const edgeCalls = [];
  globalThis.__p19TestRpc = async (fnName, params) => {
    rpcCalls.push({ fnName, params });
    if (fnName === 'cosmetic_inventory_read') {
      return { data: { revision: 12 }, error: null };
    }
    if (fnName === 'cosmetic_inventory_equip') {
      return { data: { revision: 13, equipped: { frame: params.p_award } }, error: null };
    }
    return { data: { ok: true }, error: null };
  };
  globalThis.__p19TestFunctionsInvoke = async (fnName, opts) => {
    edgeCalls.push({ fnName, body: opts?.body });
    return { data: { ok: true, id: 'ORD-1' }, error: null };
  };

  try {
    await econ.purchaseOrGiftStoreCosmetic({
      itemCode: 'famo-aurora-v1',
      durationDays: 7,
      equipNow: true,
      expectedCoins: 700,
    });
    assert.deepEqual(rpcCalls[0], {
      fnName: 'purchase_or_gift_store_cosmetic',
      params: {
        p_item_code: 'famo-aurora-v1',
        p_recipient_profile_id: null,
        p_message: null,
        p_expected_coins: 700,
        p_duration_days: 7,
        p_equip_now: true,
      },
    });

    await econ.createPayPalOrder({
      orderKind: 'store_item',
      itemKey: 'famo-aurora-v1',
      storeDurationDays: 30,
    });
    assert.equal(edgeCalls[0].body.storeDurationDays, 30);

    await econ.adminUpsertStoreCatalogItem({
      item_code: 'famo-custom-lantern-v1',
      subtype: 'avatar_frame',
      name_en: 'Lantern',
      name_ar: 'فانوس',
      acquisition_mode: 'coins',
      price_coins: 1200,
      price_usd: 1.2,
      default_duration_days: 14,
      duration_options: [{ days: 14, price_coins: 1200, price_usd: 1.2 }],
      is_seasonal: true,
      season_label_en: 'Ramadan',
      season_label_ar: 'رمضان',
      season_starts_at: '2026-03-01T00:00:00Z',
      season_ends_at: '2026-04-01T00:00:00Z',
      season_manual_active: true,
      pin_priority: 80,
    });
    assert.equal(rpcCalls[1].fnName, 'admin_upsert_store_catalog_item');
    assert.equal(rpcCalls[1].params.p_default_duration_days, 14);
    assert.equal(rpcCalls[1].params.p_is_seasonal, true);
    assert.equal(rpcCalls[1].params.p_season_label_ar, 'رمضان');
    assert.equal(rpcCalls[1].params.p_season_manual_active, true);
    assert.equal(rpcCalls[1].params.p_pin_priority, 80);

    await econ.adminGrantGiftToUserBag({
      targetUserId: 'user-1',
      giftId: 9,
      quantity: 3,
      durationDays: 15,
    });
    assert.equal(rpcCalls[2].fnName, 'admin_grant_gift_to_user_bag');
    assert.equal(rpcCalls[2].params.p_duration_days, 15);

    const equipRes = await econ.equipStoreAwardNow('frame', 'award-77');
    assert.equal(equipRes.revision, 13);
    assert.equal(rpcCalls[3].fnName, 'cosmetic_inventory_read');
    assert.deepEqual(rpcCalls[4], {
      fnName: 'cosmetic_inventory_equip',
      params: {
        p_slot: 'frame',
        p_award: 'award-77',
        p_expected_revision: '12',
      },
    });
  } finally {
    delete globalThis.__p19TestRpc;
    delete globalThis.__p19TestFunctionsInvoke;
  }
});

test('adminGiftPayload.js: giftToFormState, buildGiftCreatePayload & buildGiftUpdatePatch round-trip exclusive & seasonal columns', () => {
  const originalGift = {
    id: 42,
    code: 'ramadan_crescent',
    name_en: 'Golden Crescent',
    name_ar: 'الهلال الذهبي',
    category: 'exclusive',
    cost: 500,
    gems_awarded: 500,
    reward_level: 14,
    sort_order: 2,
    is_active: true,
    is_room_gift_enabled: true,
    is_profile_gift_enabled: true,
    show_in_room_chat: true,
    show_in_room_overlay: true,
    show_in_global_ticker: false,
    is_vip_only: false,
    is_lucky: false,
    is_exclusive: true,
    exclusive_user_id: '11111111-2222-4333-8444-555555555555',
    exclusive_valid_until: '2026-07-15T18:30:00+00:00',
    bag_only: false,
    chat_unlock_hours: 0,
    is_seasonal: true,
    season_label_en: 'Ramadan',
    season_label_ar: 'رمضان',
    season_starts_at: '2026-03-01T00:00:00+00:00',
    season_ends_at: '2026-03-31T23:59:00+00:00',
    season_manual_active: true,
    pin_priority: 25,
    animation_type: 'floating',
    animation_duration_ms: 4000,
    effect_level: 'medium',
    metadata: { presentation: { blend_mode: 'screen' } },
  };

  const form = giftToFormState(originalGift);
  assert.equal(form.exclusive_user_id, originalGift.exclusive_user_id);
  assert.equal(form.exclusive_valid_until, originalGift.exclusive_valid_until);
  assert.equal(form.is_seasonal, true);
  assert.equal(form.season_label_en, 'Ramadan');
  assert.equal(form.season_label_ar, 'رمضان');
  assert.equal(form.season_starts_at, originalGift.season_starts_at);
  assert.equal(form.season_ends_at, originalGift.season_ends_at);
  assert.equal(form.season_manual_active, true);
  assert.equal(form.pin_priority, 25);

  // Semantic ISO timestamp matching produces empty update patch
  const unchangedPatch = buildGiftUpdatePatch(originalGift, {
    ...form,
    exclusive_valid_until: '2026-07-15T18:30:00.000Z',
    season_starts_at: '2026-03-01T00:00:00.000Z',
    season_ends_at: '2026-03-31T23:59:00.000Z',
  });
  assert.deepEqual(unchangedPatch, {});

  // Create payload preserves all 7 seasonal columns + exclusive validity
  const created = buildGiftCreatePayload(form);
  assert.equal(created.exclusive_user_id, originalGift.exclusive_user_id);
  assert.equal(created.exclusive_valid_until, '2026-07-15T18:30:00.000Z');
  assert.equal(created.is_seasonal, true);
  assert.equal(created.season_label_en, 'Ramadan');
  assert.equal(created.season_label_ar, 'رمضان');
  assert.equal(created.season_starts_at, '2026-03-01T00:00:00.000Z');
  assert.equal(created.season_ends_at, '2026-03-31T23:59:00.000Z');
  assert.equal(created.season_manual_active, true);
  assert.equal(created.pin_priority, 25);

  // Modified exclusive & seasonal fields produce exact diff patch
  const editedPatch = buildGiftUpdatePatch(originalGift, {
    ...form,
    exclusive_user_id: '99999999-2222-4333-8444-555555555555',
    exclusive_valid_until: '2026-08-01T12:00:00Z',
    season_label_ar: 'ليالي رمضان',
    season_manual_active: false,
    pin_priority: 40,
  });
  assert.deepEqual(editedPatch, {
    exclusive_user_id: '99999999-2222-4333-8444-555555555555',
    exclusive_valid_until: '2026-08-01T12:00:00.000Z',
    season_label_ar: 'ليالي رمضان',
    season_manual_active: false,
    pin_priority: 40,
  });

  // Turning off is_exclusive & is_seasonal clears dependent columns cleanly
  const cleared = buildGiftCreatePayload({ ...form, is_exclusive: false, is_seasonal: false });
  assert.equal(cleared.exclusive_user_id, null);
  assert.equal(cleared.exclusive_valid_until, null);
  assert.equal(cleared.season_label_en, null);
  assert.equal(cleared.season_label_ar, null);
  assert.equal(cleared.season_starts_at, null);
  assert.equal(cleared.season_ends_at, null);
  assert.equal(cleared.season_manual_active, false);

  const localStr = toDateTimeLocalValue('2026-06-15T14:45:00Z');
  assert.match(localStr, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.ok(Number.isFinite(Date.parse(fromDateTimeLocalValue(localStr))));
});

test('competitions/model.js: rewardDetail Permanent/دائم, getSeriesHorizonKind & isHonorOnlySeries', async () => {
  const model = await loadCompetitionModel();
  const i18n = await loadI18n();

  assert.equal(model.rewardDetail({ kind: 'vehicle', item_id: 'v1', duration_days: null }), 'Permanent');
  assert.equal(model.rewardDetail({ kind: 'vehicle', item_id: 'v1', duration_days: null }, true), 'دائم');
  assert.equal(model.rewardDetail({ kind: 'profile_frame', item_id: 'f1' }), 'Permanent');
  assert.equal(model.rewardDetail({ kind: 'accessory', item_id: 'a1' }, true), 'دائم');
  assert.equal(model.rewardDetail({ kind: 'title_badge', item_id: 'b1' }), 'Permanent');
  assert.equal(
    model.rewardDetail({ kind: 'vehicle', item_id: 'v1', duration_days: 7 }),
    i18n.t('s3.competitions.rewards.durationDays', { days: 7 })
  );
  assert.equal(
    model.rewardDetail({ kind: 'honor_stars', stars: 15, horizon: 'weekly', track: 'broadcaster' }),
    i18n.t('s3.competitions.rewards.honorStarsDetail', { stars: '15' })
  );

  // Horizon kind detection across daily / weekly / monthly / yearly
  assert.equal(model.getSeriesHorizonKind('daily_voice_rooms'), 'daily');
  assert.equal(model.getSeriesHorizonKind('voice-rooms'), 'daily');
  assert.equal(model.getSeriesHorizonKind('broadcaster_daily'), 'daily');
  assert.equal(model.getSeriesHorizonKind('broadcaster-daily'), 'daily');
  assert.equal(model.getSeriesHorizonKind('video_creator_daily'), 'daily');
  assert.equal(model.getSeriesHorizonKind('creator-daily'), 'daily');
  assert.equal(model.getSeriesHorizonKind('weekly_gift'), 'weekly');
  assert.equal(model.getSeriesHorizonKind('weekly_all_gifts'), 'weekly');
  assert.equal(model.getSeriesHorizonKind('broadcaster_weekly'), 'weekly');
  assert.equal(model.getSeriesHorizonKind('video_creator_weekly'), 'weekly');
  assert.equal(model.getSeriesHorizonKind('broadcaster_monthly'), 'monthly');
  assert.equal(model.getSeriesHorizonKind('video_creator_monthly'), 'monthly');
  assert.equal(model.getSeriesHorizonKind('broadcaster_yearly'), 'yearly');
  assert.equal(model.getSeriesHorizonKind('video_creator_yearly'), 'yearly');
  assert.equal(model.getSeriesHorizonKind({ competition_type: 'broadcaster_monthly' }), 'monthly');

  // Honor-only series detection
  for (const series of [
    'broadcaster_daily',
    'broadcaster_weekly',
    'broadcaster_monthly',
    'broadcaster_yearly',
    'video_creator_daily',
    'video_creator_weekly',
    'video_creator_monthly',
    'video_creator_yearly',
    { competition_type: 'broadcaster_daily' },
    { competition_type: 'video_creator_yearly' },
  ]) {
    assert.equal(model.isHonorOnlySeries(series), true);
  }
  for (const nonHonor of ['weekly_gift', 'weekly_all_gifts', 'daily_voice_rooms', null]) {
    assert.equal(model.isHonorOnlySeries(nonHonor), false);
  }
});

test('Source wiring & zero-emoji checks across all Phase 19 Store, Gift, Checkout, and Competition files', () => {
  const storefront = readSrc('src/features/store/Storefront.jsx');
  assert.match(storefront, /isSeasonalItemVisible/);
  assert.match(storefront, /sortSeasonalFirst/);
  assert.match(storefront, /resolveStoreDurationOptions/);
  assert.match(storefront, /getSeasonalBadgeLabel/);
  assert.match(storefront, /formatRemainingValidity/);
  assert.match(storefront, /equipStoreAwardNow/);
  assert.match(storefront, /ownedByItemId/);
  assert.match(storefront, /storeDurationDays/);
  assert.match(storefront, /showEquipToggle/);
  assert.equal(UI_EMOJI_RE.test(storefront), false, 'Storefront.jsx must contain zero raw unicode UI emojis');

  const checkoutModal = readSrc('src/components/economy/PayPalCheckoutModal.jsx');
  assert.match(checkoutModal, /storeDurationDays\s*=/);
  assert.match(checkoutModal, /durationLabel\s*=/);
  assert.match(checkoutModal, /showEquipToggle\s*=/);
  assert.match(checkoutModal, /equipNow\s*=/);
  assert.match(checkoutModal, /onToggleEquipNow\s*=/);
  assert.match(checkoutModal, /equipStoreAwardNow/);
  assert.equal(UI_EMOJI_RE.test(checkoutModal), false, 'PayPalCheckoutModal.jsx must contain zero raw unicode UI emojis');

  const paypalReturn = readSrc('src/pages/PayPalReturnPage.jsx');
  assert.match(paypalReturn, /equipStoreAwardNow/);
  assert.match(paypalReturn, /order_kind === 'store_item'/);
  assert.match(paypalReturn, /phase19\.checkout\.equip_now_btn/);
  assert.equal(UI_EMOJI_RE.test(paypalReturn), false, 'PayPalReturnPage.jsx must contain zero raw unicode UI emojis');

  const adminPremium = readSrc('src/pages/admin/AdminPremiumIds.jsx');
  assert.match(adminPremium, /resolveStoreDurationOptions/);
  assert.match(adminPremium, /isSeasonalItemActiveNow/);
  assert.match(adminPremium, /getSeasonalBadgeLabel/);
  assert.match(adminPremium, /default_duration_days/);
  assert.match(adminPremium, /duration_options/);
  assert.match(adminPremium, /season_manual_active/);
  assert.match(adminPremium, /pin_priority/);
  const adminPremiumDurationBlock = extractRegion(
    adminPremium,
    "phase19.admin_store.duration_section_title",
    "phase19.admin_store.no_tiers_hint"
  );
  const adminPremiumSeasonalBlock = extractRegion(
    adminPremium,
    "phase19.admin_store.seasonal_section_title",
    "phase19.admin_store.pin_priority_label"
  );
  assert.equal(UI_EMOJI_RE.test(adminPremiumDurationBlock), false);
  assert.equal(UI_EMOJI_RE.test(adminPremiumSeasonalBlock), false);

  const adminGifts = readSrc('src/pages/AdminGiftsPage.jsx');
  assert.match(adminGifts, /AdminUserLookupField/);
  assert.match(adminGifts, /toDateTimeLocalValue/);
  assert.match(adminGifts, /fromDateTimeLocalValue/);
  assert.match(adminGifts, /isSeasonalItemActiveNow/);
  assert.match(adminGifts, /formatRemainingValidity/);
  assert.match(adminGifts, /adminGrantGiftToUserBag/);
  assert.match(adminGifts, /exclusive_user_id/);
  assert.match(adminGifts, /exclusive_valid_until/);
  assert.match(adminGifts, /bag_validity_label/);
  const adminGiftsFormPanels = extractRegion(
    adminGifts,
    '{/* Custom / Exclusive Gift Validity & Recipient */}',
    'phase19.gifts.pin_priority_hint'
  );
  const adminGiftsBagValidityBlock = extractRegion(
    adminGifts,
    "phase19.gifts.bag_validity_label",
    "phase19.gifts.bag_validity_custom_days"
  );
  assert.equal(UI_EMOJI_RE.test(adminGiftsFormPanels), false);
  assert.equal(UI_EMOJI_RE.test(adminGiftsBagValidityBlock), false);

  const roomGiftPanel = readSrc('src/components/room/GiftPanel.jsx');
  assert.match(roomGiftPanel, /isSeasonalItemVisible/);
  assert.match(roomGiftPanel, /sortSeasonalFirst/);
  assert.match(roomGiftPanel, /isSeasonalItemActiveNow/);
  assert.match(roomGiftPanel, /getSeasonalBadgeLabel/);
  assert.match(roomGiftPanel, /formatRemainingValidity/);
  assert.match(roomGiftPanel, /expires_at:\s*item\.expires_at\s*\|\|\s*null/);
  assert.match(roomGiftPanel, /data-seasonal-gift=/);

  const profileGiftPanel = readSrc('src/components/GiftPanel.jsx');
  assert.match(profileGiftPanel, /isSeasonalItemVisible/);
  assert.match(profileGiftPanel, /sortSeasonalFirst/);
  assert.match(profileGiftPanel, /isSeasonalItemActiveNow/);
  assert.match(profileGiftPanel, /getSeasonalBadgeLabel/);
  assert.match(profileGiftPanel, /data-seasonal-gift=/);

  const postGiftPanel = readSrc('src/components/PostGiftPanel.jsx');
  for (const col of [
    'sort_order',
    'is_seasonal',
    'season_label_en',
    'season_label_ar',
    'season_starts_at',
    'season_ends_at',
    'season_manual_active',
    'pin_priority',
  ]) {
    assert.ok(postGiftPanel.includes(col), `PostGiftPanel.jsx select must include ${col}`);
  }
  assert.match(postGiftPanel, /isSeasonalItemVisible/);
  assert.match(postGiftPanel, /sortSeasonalFirst/);
  assert.match(postGiftPanel, /data-seasonal-gift=/);

  const chatGiftModal = readSrc('src/components/ChatGiftModal.jsx');
  for (const col of [
    'is_seasonal',
    'season_label_en',
    'season_label_ar',
    'season_starts_at',
    'season_ends_at',
    'season_manual_active',
    'pin_priority',
  ]) {
    assert.ok(chatGiftModal.includes(col), `ChatGiftModal.jsx select must include ${col}`);
  }
  assert.match(chatGiftModal, /isSeasonalItemVisible/);
  assert.match(chatGiftModal, /sortSeasonalFirst/);
  assert.match(chatGiftModal, /data-seasonal-gift=/);

  const adminComps = readSrc('src/features/competitions/AdminCompetitions.jsx');
  assert.match(adminComps, /getSeriesHorizonKind/);
  assert.match(adminComps, /isHonorOnlySeries/);
  assert.match(adminComps, /s3\.competitions\.horizonAudit\.confirmEnable_/);
  assert.match(adminComps, /s3\.competitions\.admin\.authorityProductionBodyHonorTrack/);
  assert.match(adminComps, /s3\.competitions\.admin\.rewardsEditableNoticeHonorTrack/);
  assert.match(adminComps, /s3\.competitions\.admin\.honorContractNote/);
  assert.match(adminComps, /s3\.competitions\.rewards\.permanentItem/);
  assert.match(adminComps, /s3\.competitions\.admin\.blankMeansPermanent/);
  assert.equal(UI_EMOJI_RE.test(adminComps), false, 'AdminCompetitions.jsx must contain zero raw unicode UI emojis');

  const weeklyDefaults = readSrc('src/features/competitions/WeeklyDefaultsEditor.jsx');
  assert.match(weeklyDefaults, /getSeriesHorizonKind/);
  assert.match(weeklyDefaults, /s3\.competitions\.horizonAudit\.defaultsSaved_/);
  assert.match(weeklyDefaults, /s3\.competitions\.horizonAudit\.launchActive_/);
  assert.match(weeklyDefaults, /s3\.competitions\.horizonAudit\.launchPaused_/);
  assert.equal(UI_EMOJI_RE.test(weeklyDefaults), false, 'WeeklyDefaultsEditor.jsx must contain zero raw unicode UI emojis');

  const trialControls = readSrc('src/features/competitions/AdminTrialControls.jsx');
  assert.match(trialControls, /getSeriesHorizonKind/);
  assert.match(trialControls, /s3\.competitions\.horizonAudit\.trialDescription_/);
  assert.equal(UI_EMOJI_RE.test(trialControls), false);

  const cycleTargetCard = readSrc('src/features/competitions/CycleTargetCard.jsx');
  assert.match(cycleTargetCard, /getSeriesHorizonKind/);
  assert.match(cycleTargetCard, /s3\.competitions\.target\.dailyCirculatedCoins/);
  assert.match(cycleTargetCard, /s3\.competitions\.target\.monthlyCirculatedCoins/);
  assert.match(cycleTargetCard, /s3\.competitions\.target\.yearlyCirculatedCoins/);
  assert.equal(UI_EMOJI_RE.test(cycleTargetCard), false);

  const adminOps = readSrc('src/features/competitions/AdminOperations.jsx');
  assert.match(adminOps, /isHonorOnlySeries/);
  assert.match(adminOps, /s3\.competitions\.admin\.ops\.confirmSettleHonorTrack/);
  assert.equal(UI_EMOJI_RE.test(adminOps), false);
});

test('Phase 19 i18n: all 21 locale JSON files have key & placeholder parity, source coverage, and pure Arabic', () => {
  const enJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const arJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));
  const enFlat = flattenKeys(enJson);
  const arFlat = flattenKeys(arJson);
  const enAllKeys = Object.keys(enFlat).sort();

  for (const key of PHASE19_NEW_KEYS) {
    assert.ok(key in enFlat, `Missing Phase 19 key ${key} in en.json`);
    assert.ok(key in arFlat, `Missing Phase 19 key ${key} in ar.json`);
  }

  const literalKeyRe = /\b(?:i18n\.)?t\(\s*(['"`])([a-zA-Z0-9_.-]+)\1/gs;
  for (const relPath of PHASE19_SOURCE_FILES) {
    const content = readSrc(relPath);
    for (const match of content.matchAll(literalKeyRe)) {
      const key = match[2];
      if (!key.includes('.') || key.includes('${')) continue;
      assert.ok(key in enFlat, `Missing key ${key} (referenced in ${relPath}) in en.json`);
      assert.ok(key in arFlat, `Missing key ${key} (referenced in ${relPath}) in ar.json`);
    }
  }

  for (const lang of ALL_LOCALES) {
    const parsed = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, `${lang}.json`), 'utf8'));
    const flat = flattenKeys(parsed);
    const langKeys = Object.keys(flat).sort();

    assert.deepEqual(
      langKeys,
      enAllKeys,
      `${lang}.json full key hierarchy differs from en.json`
    );

    for (const key of PHASE19_NEW_KEYS) {
      const val = flat[key];
      assert.equal(typeof val, 'string', `${lang}.${key} must be a string`);
      assert.ok(val.trim().length > 0, `${lang}.${key} must not be empty`);
      assert.deepEqual(
        extractPlaceholders(val),
        extractPlaceholders(enFlat[key]),
        `${lang}.${key} placeholders must match en.json`
      );

      if (lang === 'ar') {
        assert.notEqual(val, enFlat[key], `ar.${key} must not fall back to English`);
        const stripped = val
          .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '')
          .replace(/\b(FAMO|VIP|USD)\b/g, '');
        assert.equal(
          /[A-Za-z]{3,}/.test(stripped),
          false,
          `ar.${key} contains unexpected Latin text: "${val}"`
        );
      }
    }
  }
});
