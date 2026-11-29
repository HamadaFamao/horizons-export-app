import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import i18n, { ensureLocaleLoaded } from '@/i18n';
await Promise.all([ensureLocaleLoaded('en'), ensureLocaleLoaded('ar')]);
import {
  ALL_MODES,
  COMPETITION_TYPES,
  CREATOR_HONOR_TIERS,
  CREATOR_HORIZONS,
  CREATOR_TYPES,
  REWARD_KINDS,
  creatorHonorTierMeta,
  creatorHorizon,
  honorTierMeta,
  isPointScored,
  isVideoCreator,
  newDraft,
  rewardDetail,
  rewardName,
  validateDraft,
} from '../../src/features/competitions/model.js';
import {
  monthlyWindow,
  nextCycleDateForType,
  recurringConfiguration,
  windowForCompetitionType,
  yearlyWindow,
} from '../../src/features/competitions/weekly-calendar.js';
import {
  featuredCreatorByHorizon,
  featuredCreators,
} from '../../src/features/competitions/public-selection.js';
import { parseEconomics } from '../../src/features/competitions/cycle-target.js';
import {
  CHAMPIONSHIP_FRAMES,
  DESIGN_REWARD_CATALOG,
  REWARD_SOURCE_BY_CODE,
  STORE_COLLECTION,
  frameForRank,
  getRewardSource,
  mergeStoreCatalogWithDb,
} from '../../src/features/accessories/catalog.js';
import { SAMPLE_GIFTS } from './mock-adapter.mjs';

const PUBLIC_RPC_PATH = fileURLToPath(
  new URL('../../src/features/competitions/public-rpc-api.js', import.meta.url)
);
const compiledPublicRpc = await build({
  entryPoints: [PUBLIC_RPC_PATH],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  define: { 'import.meta.env': '{}' },
});
const { createPublicCompetitionRPC } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiledPublicRpc.outputFiles[0].text).toString('base64')
);

const SETTINGS_RPC_PATH = fileURLToPath(
  new URL('../../src/features/competitions/settings-rpc-api.js', import.meta.url)
);
const compiledSettingsRpc = await build({
  entryPoints: [SETTINGS_RPC_PATH],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  define: { 'import.meta.env': '{}' },
});
const {
  CREATOR_HORIZON_BY_SERIES,
  CREATOR_RULE_NUMERIC_KEYS,
  CREATOR_SERIES_CODES,
  SERIES_CODE_MAP,
  allowedModesForSeries,
  normalizeConfiguration,
  normalizeCreatorRules,
  normalizeSeriesCode,
} = await import(
  'data:text/javascript;base64,' + Buffer.from(compiledSettingsRpc.outputFiles[0].text).toString('base64')
);

const ROOT_DIR = fileURLToPath(new URL('../../', import.meta.url));
const SRC_DIR = path.join(ROOT_DIR, 'src');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const PKG_URL = pathToFileURL(path.join(ROOT_DIR, 'package.json')).href;
globalThis.__p15TestI18n = i18n;

async function bundleFeatureModule(relSrcPath) {
  const entry = path.join(SRC_DIR, relSrcPath);
  const compiled = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    define: {
      'import.meta.env': '{}',
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    banner: {
      js: `import { createRequire as __p15CreateRequire } from 'node:module'; const require = __p15CreateRequire(${JSON.stringify(PKG_URL)});`,
    },
    plugins: [
      {
        name: 'p15-test-stubs',
        setup(b) {
          b.onResolve({ filter: /\.css$/ }, (args) => ({ path: args.path, namespace: 'stub-css' }));
          b.onLoad({ filter: /.*/, namespace: 'stub-css' }, () => ({ contents: '', loader: 'js' }));
          b.onResolve({ filter: /^@\/i18n$/ }, () => ({ path: 'i18n', namespace: 'stub-i18n' }));
          b.onLoad({ filter: /.*/, namespace: 'stub-i18n' }, () => ({
            contents: 'export default globalThis.__p15TestI18n;',
            loader: 'js',
          }));
          b.onResolve({ filter: /^@\/lib\/economyService$/ }, () => ({
            path: 'economyService',
            namespace: 'stub-econ',
          }));
          b.onLoad({ filter: /.*/, namespace: 'stub-econ' }, () => ({
            contents:
              'export async function fetchStoreCatalogItems(...args) { return globalThis.__p15FetchStoreCatalogItems ? globalThis.__p15FetchStoreCatalogItems(...args) : []; }',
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

const {
  clearStoreRewardCatalogCache,
  mergeRewardCatalogWithStore,
  useStoreRewardCatalog,
} = await bundleFeatureModule('features/competitions/useStoreRewardCatalog.js');

const {
  catalogPresentation,
  localizedCatalogPresentation,
  resolveRewardItem,
} = await bundleFeatureModule('features/competitions/RewardCatalogPicker.jsx');

const LOCALES_DIR = fileURLToPath(new URL('../../src/locales', import.meta.url));
const ALL_LOCALES = [
  'ar', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja',
  'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ru', 'tr', 'ur', 'vi', 'zh',
];

function flattenKeys(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flattenKeys(value, fullKey, out);
    } else {
      out[fullKey] = value;
    }
  }
  return out;
}

function extractPlaceholders(str) {
  return [...String(str).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
}

test('weekly-calendar.js resolves all 4 video_creator_* horizons in Europe/Oslo and preserves creator_rules', () => {
  assert.equal(nextCycleDateForType('video_creator_daily', '2026-11-24T22:59:59Z'), '2026-11-24');
  assert.equal(nextCycleDateForType('video_creator_daily', '2026-11-24T23:00:00Z'), '2026-11-25');
  assert.equal(nextCycleDateForType('video_creator_daily', '2026-07-01T21:59:59Z'), '2026-07-01');
  assert.equal(nextCycleDateForType('video_creator_daily', '2026-07-01T22:00:00Z'), '2026-07-02');

  assert.equal(nextCycleDateForType('video_creator_weekly', '2026-10-18T21:59:59Z'), '2026-10-19');
  assert.equal(nextCycleDateForType('video_creator_weekly', '2026-10-18T22:00:00Z'), '2026-10-26');

  assert.equal(nextCycleDateForType('video_creator_monthly', '2026-11-30T22:59:59Z'), '2026-11-01');
  assert.equal(nextCycleDateForType('video_creator_monthly', '2026-11-30T23:00:00Z'), '2026-12-01');

  assert.equal(nextCycleDateForType('video_creator_yearly', '2026-12-31T22:59:59Z'), '2026-01-01');
  assert.equal(nextCycleDateForType('video_creator_yearly', '2026-12-31T23:00:00Z'), '2027-01-01');

  assert.equal(windowForCompetitionType('video_creator_daily', '2026-11-24').cycle_date, '2026-11-24');
  assert.equal(windowForCompetitionType('video_creator_weekly', '2026-11-23').cycle_date, '2026-11-23');
  assert.deepEqual(windowForCompetitionType('video_creator_monthly', '2026-11-01'), monthlyWindow('2026-11-01'));
  assert.deepEqual(windowForCompetitionType('video_creator_yearly', '2026-01-01'), yearlyWindow('2026-01-01'));

  const draft = {
    id: 'vc-1',
    state: 'draft',
    starts_at: '2026-11-24T23:00:00Z',
    ends_at: '2026-11-25T23:00:00Z',
    title: 'Daily Video Creators Championship',
    eligibility_text: 'Public moment videos only.',
    banner: { image_url: '', alt: '' },
    leaderboard_display_limit: 50,
    creator_rules: {
      min_videos_count: 1,
      min_unique_engagers: 5,
      completed_view_points: 4,
      view_points: 1,
      like_points: 3,
      comment_points: 8,
      save_points: 12,
      share_points: 15,
      gift_coin_weight_pct: 20,
      gift_points_cap_per_cycle: 500,
    },
    reward_tiers: [
      {
        id: 'drop-me',
        mode: 'creator',
        rank_from: 1,
        rank_to: 1,
        rewards: [{ kind: 'honor_stars', stars: 3, horizon: 'daily', track: 'video_creator' }],
      },
    ],
  };

  const config = recurringConfiguration(draft);
  assert.deepEqual(Object.keys(config), [
    'title',
    'eligibility_text',
    'banner',
    'leaderboard_display_limit',
    'reward_tiers',
    'creator_rules',
  ]);
  assert.deepEqual(config.creator_rules, draft.creator_rules);
  assert.equal(config.reward_tiers[0].id, undefined);

  // Deep clone guard
  config.creator_rules.min_videos_count = 99;
  assert.equal(draft.creator_rules.min_videos_count, 1);

  const nonCreatorConfig = recurringConfiguration({
    title: 'Weekly',
    eligibility_text: '',
    banner: { image_url: '', alt: '' },
    leaderboard_display_limit: 50,
    reward_tiers: [],
  });
  assert.equal('creator_rules' in nonCreatorConfig, false);
});

test('model.js covers CREATOR_TYPES, CREATOR_HONOR_TIERS, isVideoCreator, creatorHorizon, and isPointScored', () => {
  assert.deepEqual(CREATOR_TYPES, [
    'video_creator_daily',
    'video_creator_weekly',
    'video_creator_monthly',
    'video_creator_yearly',
  ]);
  assert.deepEqual(CREATOR_HORIZONS, ['daily', 'weekly', 'monthly', 'yearly']);
  for (const type of CREATOR_TYPES) {
    assert.ok(COMPETITION_TYPES.includes(type));
    assert.equal(isVideoCreator({ competition_type: type }), true);
    assert.equal(isPointScored({ competition_type: type }), true);
  }
  assert.ok(ALL_MODES.includes('creator'));
  assert.ok(REWARD_KINDS.includes('honor_stars'));

  assert.equal(isVideoCreator({ competition_type: 'broadcaster_daily' }), false);
  assert.equal(isVideoCreator({ competition_type: 'daily_voice_rooms' }), false);
  assert.equal(isVideoCreator({ competition_type: 'weekly_gift' }), false);
  assert.equal(isVideoCreator(null), false);

  assert.equal(creatorHorizon({ competition_type: 'video_creator_daily' }), 'daily');
  assert.equal(creatorHorizon({ competition_type: 'video_creator_weekly' }), 'weekly');
  assert.equal(creatorHorizon({ competition_type: 'video_creator_monthly' }), 'monthly');
  assert.equal(creatorHorizon({ competition_type: 'video_creator_yearly' }), 'yearly');
  assert.equal(creatorHorizon({ horizon: 'monthly', competition_type: 'video_creator_daily' }), 'monthly');
  assert.equal(creatorHorizon({ competition_type: 'broadcaster_daily' }), null);
  assert.equal(creatorHorizon(null), null);

  assert.equal(CREATOR_HONOR_TIERS.length, 6);
  assert.deepEqual(CREATOR_HONOR_TIERS.map((t) => t.tier), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(CREATOR_HONOR_TIERS.map((t) => t.minStars), [1, 5, 15, 40, 100, 250]);
  for (const tierInfo of CREATOR_HONOR_TIERS) {
    assert.equal(creatorHonorTierMeta(tierInfo.tier), tierInfo);
    assert.equal(creatorHonorTierMeta(String(tierInfo.tier)), tierInfo);
    assert.equal(honorTierMeta(tierInfo.tier, 'video_creator'), tierInfo);
    assert.ok(i18n.exists(tierInfo.titleKey));
    assert.ok(i18n.exists(tierInfo.perkKey));
  }
  assert.equal(creatorHonorTierMeta(0), null);
  assert.equal(creatorHonorTierMeta(7), null);
  assert.equal(creatorHonorTierMeta(null), null);

  const sampleHonor = { kind: 'honor_stars', stars: 15, horizon: 'weekly', track: 'video_creator' };
  assert.equal(rewardName(sampleHonor), i18n.t('s3.competitions.rewardKinds.honorStars'));
  assert.equal(rewardDetail(sampleHonor), i18n.t('s3.competitions.rewards.honorStarsDetail', { stars: '15' }));
  assert.equal(rewardName(sampleHonor, true), i18n.t('s3.competitions.rewardKinds.honorStars', { lng: 'ar' }));
});

test('model.js newDraft builds creator defaults with honor_stars and zero default coins across all 4 series', () => {
  const expectedSpecs = [
    ['video_creator_daily', 'daily', [3, 2, 1], 1, 5, 500, 's3.competitions.creators.dailyTitle'],
    ['video_creator_weekly', 'weekly', [15, 10, 8], 2, 15, 2000, 's3.competitions.creators.weeklyTitle'],
    ['video_creator_monthly', 'monthly', [45, 35, 25], 4, 40, 6000, 's3.competitions.creators.monthlyTitle'],
    ['video_creator_yearly', 'yearly', [250, 175, 150], 12, 120, 20000, 's3.competitions.creators.yearlyTitle'],
  ];

  for (const [type, horizon, stars, minVideos, minEngagers, giftCap, titleKey] of expectedSpecs) {
    const draft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, type);
    assert.equal(draft.competition_type, type);
    assert.equal(draft.horizon, horizon);
    assert.equal(draft.scoring_unit, 'points');
    assert.equal(draft.featured_gift_id, null);
    assert.deepEqual(draft.gift_pool, []);
    assert.equal(draft.timezone, 'Europe/Oslo');
    assert.equal(draft.title, i18n.t(titleKey));
    assert.equal(draft.creator_rules.min_videos_count, minVideos);
    assert.equal(draft.creator_rules.min_unique_engagers, minEngagers);
    assert.equal(draft.creator_rules.completed_view_points, 4);
    assert.equal(draft.creator_rules.view_points, 1);
    assert.equal(draft.creator_rules.like_points, 3);
    assert.equal(draft.creator_rules.comment_points, 8);
    assert.equal(draft.creator_rules.save_points, 12);
    assert.equal(draft.creator_rules.share_points, 15);
    assert.equal(draft.creator_rules.gift_coin_weight_pct, 20);
    assert.equal(draft.creator_rules.gift_points_cap_per_cycle, giftCap);

    assert.deepEqual(
      draft.reward_tiers.map((t) => ({ mode: t.mode, from: t.rank_from, to: t.rank_to, rewards: t.rewards })),
      stars.map((s, i) => ({
        mode: 'creator',
        from: i + 1,
        to: i + 1,
        rewards: [{ kind: 'honor_stars', stars: s, horizon, track: 'video_creator' }],
      }))
    );

    const hasCoins = draft.reward_tiers.some((t) => t.rewards.some((r) => r.kind === 'coins'));
    assert.equal(hasCoins, false);

    const arDraft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, true, type);
    assert.equal(arDraft.title, i18n.t(titleKey, { lng: 'ar' }));
  }
});

test('model.js validateDraft accepts valid creator drafts + optional coins and rejects invalid rules or honor_stars', () => {
  for (const type of CREATOR_TYPES) {
    const valid = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, type);
    assert.deepEqual(validateDraft(valid, SAMPLE_GIFTS), []);
  }

  const base = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, 'video_creator_weekly');

  const withCoins = structuredClone(base);
  withCoins.reward_tiers[0].rewards.push({ kind: 'coins', amount: 10000 });
  assert.deepEqual(validateDraft(withCoins, SAMPLE_GIFTS), []);

  const minBoundary = structuredClone(base);
  minBoundary.creator_rules.min_videos_count = 1;
  minBoundary.creator_rules.min_unique_engagers = 1;
  minBoundary.creator_rules.gift_coin_weight_pct = 0;
  minBoundary.creator_rules.gift_points_cap_per_cycle = 0;
  assert.deepEqual(validateDraft(minBoundary, SAMPLE_GIFTS), []);

  const maxBoundary = structuredClone(base);
  maxBoundary.creator_rules.min_videos_count = 5000;
  maxBoundary.creator_rules.min_unique_engagers = 100000;
  maxBoundary.creator_rules.gift_coin_weight_pct = 200;
  maxBoundary.creator_rules.gift_points_cap_per_cycle = 1000000;
  assert.deepEqual(validateDraft(maxBoundary, SAMPLE_GIFTS), []);

  for (const badVideos of [0, 5001, 1.5, 'abc']) {
    const d = structuredClone(base);
    d.creator_rules.min_videos_count = badVideos;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.creators.invalidMinVideos'),
    ]);
  }

  for (const badEngagers of [0, 100001, 2.5, 'abc']) {
    const d = structuredClone(base);
    d.creator_rules.min_unique_engagers = badEngagers;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.creators.invalidMinEngagers'),
    ]);
  }

  for (const badWeight of [-1, 201, 15.5, 'abc']) {
    const d = structuredClone(base);
    d.creator_rules.gift_coin_weight_pct = badWeight;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidGiftWeight'),
    ]);
  }

  for (const badCap of [-1, 1000001, 12.5, 'abc']) {
    const d = structuredClone(base);
    d.creator_rules.gift_points_cap_per_cycle = badCap;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidGiftCap'),
    ]);
  }

  for (const badHonor of [
    { kind: 'honor_stars', stars: 0, horizon: 'weekly', track: 'video_creator' },
    { kind: 'honor_stars', stars: 501, horizon: 'weekly', track: 'video_creator' },
    { kind: 'honor_stars', stars: 2.5, horizon: 'weekly', track: 'video_creator' },
    { kind: 'honor_stars', stars: 10, horizon: 'hourly', track: 'video_creator' },
    { kind: 'honor_stars', stars: 10, horizon: 'weekly', track: 'unknown_track' },
  ]) {
    const d = structuredClone(base);
    d.reward_tiers[0].rewards = [badHonor];
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidHonorStars'),
    ]);
  }

  const badCoins = structuredClone(base);
  badCoins.reward_tiers[0].rewards.push({ kind: 'coins', amount: 0 });
  assert.deepEqual(validateDraft(badCoins, SAMPLE_GIFTS), [
    i18n.t('s3.competitions.validation.positiveCoinAmount'),
  ]);

  const wrongMode = structuredClone(base);
  wrongMode.reward_tiers.push({
    id: 'bad-broadcaster',
    mode: 'broadcaster',
    rank_from: 1,
    rank_to: 1,
    rewards: [{ kind: 'coins', amount: 100 }],
  });
  assert.deepEqual(validateDraft(wrongMode, SAMPLE_GIFTS), [
    i18n.t('s3.competitions.validation.unknownMode'),
  ]);
});

test('public-selection.js featuredCreatorByHorizon and featuredCreators select across all 4 horizons cleanly', () => {
  const cycles = [
    { id: 'w-active', competition_type: 'weekly_gift', state: 'active', starts_at: '2026-11-23T00:00:00Z', ends_at: '2026-11-30T00:00:00Z' },
    { id: 'vc-d-cancelled', competition_type: 'video_creator_daily', state: 'active', cancellation_reason: 'Admin stop', starts_at: '2026-11-24T00:00:00Z', ends_at: '2026-11-25T00:00:00Z' },
    { id: 'vc-d-sched-late', competition_type: 'video_creator_daily', state: 'scheduled', starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-27T00:00:00Z' },
    { id: 'vc-d-sched-early', competition_type: 'video_creator_daily', state: 'scheduled', starts_at: '2026-11-25T00:00:00Z', ends_at: '2026-11-26T00:00:00Z' },
    { id: 'vc-w-settled-old', competition_type: 'video_creator_weekly', state: 'settled', starts_at: '2026-11-09T00:00:00Z', ends_at: '2026-11-16T00:00:00Z' },
    { id: 'vc-w-settled-new', competition_type: 'video_creator_weekly', state: 'settled', starts_at: '2026-11-16T00:00:00Z', ends_at: '2026-11-23T00:00:00Z' },
    { id: 'vc-m-active', competition_type: 'video_creator_monthly', state: 'active', starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-12-01T00:00:00Z' },
    { id: 'vc-y-sched', competition_type: 'video_creator_yearly', state: 'scheduled', starts_at: '2027-01-01T00:00:00Z', ends_at: '2028-01-01T00:00:00Z' },
  ];

  const byHorizon = featuredCreatorByHorizon(cycles);
  assert.equal(byHorizon.daily?.id, 'vc-d-sched-early');
  assert.equal(byHorizon.weekly?.id, 'vc-w-settled-new');
  assert.equal(byHorizon.monthly?.id, 'vc-m-active');
  assert.equal(byHorizon.yearly?.id, 'vc-y-sched');

  // featuredCreators resolves weekly > daily > monthly > yearly across non-null horizon picks
  assert.equal(featuredCreators(cycles)?.id, 'vc-w-settled-new');

  const noWeekly = cycles.filter((c) => c.competition_type !== 'video_creator_weekly');
  assert.equal(featuredCreators(noWeekly)?.id, 'vc-d-sched-early');

  const monthlyOnly = [cycles.find((c) => c.id === 'vc-m-active')];
  assert.equal(featuredCreators(monthlyOnly)?.id, 'vc-m-active');

  assert.deepEqual(featuredCreatorByHorizon([]), { daily: null, weekly: null, monthly: null, yearly: null });
  assert.equal(featuredCreators([]), null);
});

test('cycle-target.js parseEconomics extracts honors_only, qualifiedCreatorsCount, and activeCreatorsCount', () => {
  const draft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, 'video_creator_daily');

  const honorsOnly = parseEconomics({
    ...draft,
    target_economics: {
      version: 'economics-v2',
      status: 'honors_only',
      profit_status: 'zero_coin_prizes',
      competition_type: 'video_creator_daily',
      prize_coins: '0',
      gift_id: null,
      coins_enabled: false,
      qualified_creators_count: 14,
      active_creators_count: 37,
    },
  });
  assert.equal(honorsOnly.livePrizeCoins, 0n);
  assert.equal(honorsOnly.isHonorsOnly, true);
  assert.equal(honorsOnly.coinsEnabled, false);
  assert.equal(honorsOnly.qualifiedCreatorsCount, 14);
  assert.equal(honorsOnly.activeCreatorsCount, 37);
  assert.equal(honorsOnly.unchanged, true);

  const draftWithCoins = structuredClone(draft);
  draftWithCoins.reward_tiers[0].rewards.push({ kind: 'coins', amount: 5000 });
  const coinsEnabled = parseEconomics({
    ...draftWithCoins,
    target_economics: {
      version: 'economics-v2',
      status: 'ready',
      profit_status: 'expense_gap',
      competition_type: 'video_creator_daily',
      prize_coins: '5000',
      gift_id: null,
      coins_enabled: true,
      qualified_creators_count: 0,
      active_creators_count: 0,
    },
  });
  assert.equal(coinsEnabled.livePrizeCoins, 5000n);
  assert.equal(coinsEnabled.isHonorsOnly, false);
  assert.equal(coinsEnabled.coinsEnabled, true);
  assert.equal(coinsEnabled.qualifiedCreatorsCount, 0);
  assert.equal(coinsEnabled.activeCreatorsCount, 0);

  const missingCounts = parseEconomics({
    ...draft,
    target_economics: {},
  });
  assert.equal(missingCounts.qualifiedCreatorsCount, null);
  assert.equal(missingCounts.activeCreatorsCount, null);
});

test('settings-rpc-api.js maps SERIES_CODE_MAP, allowedModesForSeries, normalizeCreatorRules, and normalizeConfiguration', () => {
  assert.equal(SERIES_CODE_MAP.creators, 'video_creator_daily');
  assert.equal(SERIES_CODE_MAP['video-creators'], 'video_creator_daily');
  for (const horizon of ['daily', 'weekly', 'monthly', 'yearly']) {
    const canonical = `video_creator_${horizon}`;
    assert.equal(SERIES_CODE_MAP[`creator-${horizon}`], canonical);
    assert.equal(SERIES_CODE_MAP[`video-creator-${horizon}`], canonical);
    assert.equal(SERIES_CODE_MAP[canonical], canonical);
    assert.equal(normalizeSeriesCode(`creator-${horizon}`), canonical);
    assert.equal(normalizeSeriesCode(`video-creator-${horizon}`), canonical);
    assert.equal(CREATOR_HORIZON_BY_SERIES[canonical], horizon);
    assert.ok(CREATOR_SERIES_CODES.includes(canonical));
    assert.deepEqual(allowedModesForSeries(`creator-${horizon}`), ['creator']);
    assert.deepEqual(allowedModesForSeries(canonical), ['creator']);
  }
  assert.deepEqual(allowedModesForSeries('creators'), ['creator']);
  assert.ok(allowedModesForSeries('unknown_series').includes('creator'));

  assert.deepEqual(CREATOR_RULE_NUMERIC_KEYS, [
    'min_videos_count',
    'min_unique_engagers',
    'completed_view_points',
    'view_points',
    'like_points',
    'comment_points',
    'save_points',
    'share_points',
    'gift_coin_weight_pct',
    'gift_points_cap_per_cycle',
  ]);

  assert.equal(normalizeCreatorRules(null), undefined);
  assert.equal(normalizeCreatorRules([]), undefined);
  assert.deepEqual(
    normalizeCreatorRules({
      min_videos_count: '2.9',
      min_unique_engagers: '15',
      completed_view_points: 4.4,
      view_points: '1',
      like_points: '3',
      comment_points: '8',
      save_points: '12',
      share_points: '15',
      gift_coin_weight_pct: '20',
      gift_points_cap_per_cycle: '2000',
      ignored_undefined: undefined,
    }),
    {
      min_videos_count: 2,
      min_unique_engagers: 15,
      completed_view_points: 4,
      view_points: 1,
      like_points: 3,
      comment_points: 8,
      save_points: 12,
      share_points: 15,
      gift_coin_weight_pct: 20,
      gift_points_cap_per_cycle: 2000,
    }
  );

  const normalizedConfig = normalizeConfiguration(
    {
      title: 'Weekly Creators',
      eligibility_text: 'Public videos',
      banner: { image_url: '', alt: '' },
      leaderboard_display_limit: 50,
      creator_rules: { min_videos_count: '3', min_unique_engagers: '25', gift_points_cap_per_cycle: '2500' },
      broadcast_rules: { min_broadcast_minutes: 60 },
      reward_tiers: [
        {
          mode: 'creator',
          rank_from: 1,
          rank_to: 1,
          rewards: [{ kind: 'honor_stars', stars: '15' }],
        },
        {
          mode: 'broadcaster',
          rank_from: 1,
          rank_to: 1,
          rewards: [{ kind: 'honor_stars', stars: 15 }],
        },
      ],
    },
    'creator-weekly'
  );
  assert.deepEqual(normalizedConfig.creator_rules, {
    min_videos_count: 3,
    min_unique_engagers: 25,
    gift_points_cap_per_cycle: 2500,
  });
  assert.equal('broadcast_rules' in normalizedConfig, false);
  assert.equal(normalizedConfig.reward_tiers.length, 1);
  assert.deepEqual(normalizedConfig.reward_tiers[0].rewards, [
    { kind: 'honor_stars', stars: 15, horizon: 'weekly', track: 'video_creator' },
  ]);
});

test('public-rpc-api.js bypasses progressive identity loader for mode === "creator"', async (t) => {
  const rpcCalls = [];
  let identityCalls = 0;

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    rpcCalls.push({ url, op: body.p_op, input: body.p_input });

    return Response.json({
      available: true,
      user_id: 'viewer-1',
      mode: 'creator',
      final: false,
      rows: [
        {
          user_id: 'creator-1',
          rank: 1,
          score: 2150,
          is_qualified: true,
          videos_count: 4,
          unique_engagers: 48,
          honor_stars: 45,
          honor_tier: 4,
          equipped_tier: 4,
          top_video_id: 'post-99',
          display_name: 'Lina Cinema',
        },
      ],
    });
  });

  const rpc = createPublicCompetitionRPC({
    accessToken: 'member-token',
    userId: 'viewer-1',
    url: 'https://wymywyrdahtahkfxxkkt.supabase.co',
    key: 'anon-key',
    identitySource: {
      viewerId: 'viewer-1',
      boardContext: true,
      async read() {
        identityCalls++;
        return { available: true, viewer_id: 'viewer-1', identities: [] };
      },
    },
  });

  const progressUpdates = [];
  const creatorBoard = await rpc.getLeaderboard('vc-cycle-1', 'creator', {
    onProgress: (partial) => progressUpdates.push(partial),
  });

  assert.equal(identityCalls, 0);
  assert.equal(progressUpdates.length, 0);
  assert.equal(creatorBoard.available, true);
  assert.equal(creatorBoard.mode, 'creator');
  assert.equal(creatorBoard.identity_state, undefined);
  assert.equal(creatorBoard.rows[0].display_name, 'Lina Cinema');
  assert.equal(creatorBoard.rows[0].top_video_id, 'post-99');
  assert.equal(rpcCalls.length, 1);
  assert.deepEqual(rpcCalls[0].input, { competitionId: 'vc-cycle-1', mode: 'creator' });
});

test('catalog.js covers all 65 Store items, 30 reward items, 5 new wg-*-vehicle-v1 championship vehicles, and mergeStoreCatalogWithDb', () => {
  assert.equal(STORE_COLLECTION.length, 65);
  assert.equal(DESIGN_REWARD_CATALOG.length, 65);

  const rewardItems = STORE_COLLECTION.filter((item) => item.acquisition === 'reward');
  assert.equal(rewardItems.length, 30);

  const designRewardItems = DESIGN_REWARD_CATALOG.filter((item) => item.acquisition === 'reward');
  assert.equal(designRewardItems.length, 30);

  for (const item of [...rewardItems, ...designRewardItems]) {
    const src = item.rewardSource;
    const code = item.design_id || item.id;
    assert.ok(src, `Missing rewardSource on ${code}`);
    assert.equal(item.price_coins, null, `Reward item ${code} price_coins must stay null`);
    assert.equal(item.price_usd, null, `Reward item ${code} price_usd must stay null`);
    assert.deepEqual(getRewardSource(item), src);
    assert.deepEqual(getRewardSource(code), src);
    assert.deepEqual(getRewardSource({ design_id: code }), src);
    assert.ok(['weekly_gift', 'weekly_all_gifts'].includes(src.competition));
    assert.ok(['sender', 'receiver'].includes(src.mode));
    assert.ok([1, 2, 3].includes(src.rank));
    assert.match(src.route, /^\/championships\/(weekly-gift|grand-gifts)\?tab=(sender|receiver)$/);
    assert.ok(src.labelKey.startsWith('s4.store.rewardSources.'));
    assert.ok(i18n.exists(src.labelKey), `Missing i18n key ${src.labelKey}`);
  }

  // Verify all 5 new Weekly Gift Championship vehicles (Sender #2/#3 & Receiver #1/#2/#3)
  const expectedWeeklyVehicles = [
    ['wg-s2-vehicle-v1', '22220001-7402-4a02-9c02-000000000201', 'wg-s2-ember-gt', 'sender', 2, 'Ember Flame GT', 'مركبة الجمر الفائقة GT'],
    ['wg-s3-vehicle-v1', '22220001-7402-4a02-9c02-000000000301', 'wg-s3-moon-cruiser', 'sender', 3, 'Moonlight Silver Cruiser', 'طراد ضوء القمر الفضي'],
    ['wg-r1-vehicle-v1', '22220001-7402-4a02-9c02-000000000401', 'wg-r1-rose-carriage', 'receiver', 1, 'Rose Laurel Royal Carriage', 'عربة إكليل الورد الملكية'],
    ['wg-r2-vehicle-v1', '22220001-7402-4a02-9c02-000000000501', 'wg-r2-velvet-yacht', 'receiver', 2, 'Rose Whisper Sky Yacht', 'يخت همسة الورد السماوي'],
    ['wg-r3-vehicle-v1', '22220001-7402-4a02-9c02-000000000601', 'wg-r3-star-chariot', 'receiver', 3, 'Star Keeper Astral Chariot', 'مركبة حارس النجوم السماوية'],
  ];

  for (const [id, uuid, slug, mode, rank, expectedEn, expectedAr] of expectedWeeklyVehicles) {
    const item = STORE_COLLECTION.find((entry) => entry.id === id);
    assert.ok(item, `Missing ${id} in STORE_COLLECTION`);
    assert.equal(item.catalog_id, uuid);
    assert.equal(item.slug, slug);
    assert.equal(item.kind, 'vehicle');
    assert.equal(item.subtype, 'vehicle');
    assert.equal(item.acquisition, 'reward');
    assert.equal('dir' in item, false, `${id} must strip dir metadata`);
    assert.equal(item.image_url, `/accessories/championship/${slug}.svg`);
    assert.deepEqual(item.rewardSource, {
      competition: 'weekly_gift',
      mode,
      rank,
      route: `/championships/weekly-gift?tab=${mode}`,
      labelKey: `s4.store.rewardSources.weekly_gift_${mode}_${rank}`,
    });
    assert.equal(item.name, expectedEn);
    assert.equal(item.name_ar, expectedAr);

    const svgPath = path.join(PUBLIC_DIR, 'accessories', 'championship', `${slug}.svg`);
    assert.equal(fs.existsSync(svgPath), true, `Missing SVG file ${svgPath}`);
    const svgSource = fs.readFileSync(svgPath, 'utf8');
    assert.match(svgSource, /viewBox="0 0 480 480"/);
    assert.equal(svgSource.includes('<script'), false);
  }

  // Non-reward items carry null rewardSource
  for (const nonReward of STORE_COLLECTION.filter((item) => item.acquisition !== 'reward')) {
    assert.equal(nonReward.rewardSource, null);
    assert.equal(getRewardSource(nonReward), null);
  }

  // Verify ember rank 2 & moonlight rank 3 (fixing swapped DB ranks)
  const ember = CHAMPIONSHIP_FRAMES.find((f) => f.id === 'championship-ember-v1');
  const moonlight = CHAMPIONSHIP_FRAMES.find((f) => f.id === 'championship-moonlight-v1');
  assert.equal(ember?.rank, 2);
  assert.equal(moonlight?.rank, 3);
  assert.equal(frameForRank(1)?.id, 'championship-sovereign-v1');
  assert.equal(frameForRank(2)?.id, 'championship-ember-v1');
  assert.equal(frameForRank(3)?.id, 'championship-moonlight-v1');
  assert.deepEqual(ember?.rewardSource, {
    competition: 'weekly_gift',
    mode: 'sender',
    rank: 2,
    route: '/championships/weekly-gift?tab=sender',
    labelKey: 's4.store.rewardSources.weekly_gift_sender_2',
  });
  assert.deepEqual(moonlight?.rewardSource, {
    competition: 'weekly_gift',
    mode: 'sender',
    rank: 3,
    route: '/championships/weekly-gift?tab=sender',
    labelKey: 's4.store.rewardSources.weekly_gift_sender_3',
  });

  // Verify famo-starkeeper-v1 is weekly_gift receiver rank 3
  const starkeeper = STORE_COLLECTION.find((item) => item.id === 'famo-starkeeper-v1');
  assert.deepEqual(starkeeper?.rewardSource, {
    competition: 'weekly_gift',
    mode: 'receiver',
    rank: 3,
    route: '/championships/weekly-gift?tab=receiver',
    labelKey: 's4.store.rewardSources.weekly_gift_receiver_3',
  });

  // Verify mergeStoreCatalogWithDb preserves rewardSource on static merges & attaches on DB-only rows
  const merged = mergeStoreCatalogWithDb(STORE_COLLECTION, [
    {
      item_code: 'championship-ember-v1',
      virtual_item_id: 'db-uuid-ember',
      revision: 4,
      acquisition_mode: 'reward',
      name_en: 'Ember Override',
      name_ar: 'الجمر المحدّث',
    },
    {
      item_code: 'wg-s2-vehicle-v1',
      virtual_item_id: '22220001-7402-4a02-9c02-000000000201',
      revision: 2,
      acquisition_mode: 'reward',
      image_url: 'https://cdn.example.supabase.co/storage/v1/object/public/cosmetics/wg-s2-ember-gt.png',
      style_meta: { video_url: 'https://cdn.example.supabase.co/storage/v1/object/public/cosmetics/wg-s2-ember-gt.mp4' },
    },
    {
      item_code: 'famo-starkeeper-v1',
      virtual_item_id: 'db-uuid-star',
      revision: 2,
      acquisition_mode: 'reward',
    },
    {
      item_code: 'gc-s1-vehicle-v1',
      virtual_item_id: 'db-uuid-gc',
      revision: 3,
      acquisition_mode: 'reward',
    },
    {
      item_code: 'custom-coin-frame-v1',
      virtual_item_id: 'db-uuid-custom',
      revision: 1,
      acquisition_mode: 'coins',
      price_coins: 1200,
      is_active: true,
    },
  ]);

  const mergedEmber = merged.find((i) => i.id === 'championship-ember-v1');
  assert.equal(mergedEmber?.catalog_id, 'db-uuid-ember');
  assert.deepEqual(mergedEmber?.rewardSource, REWARD_SOURCE_BY_CODE['championship-ember-v1']);

  const mergedWgS2 = merged.find((i) => i.id === 'wg-s2-vehicle-v1');
  assert.equal(
    mergedWgS2?.image_url,
    'https://cdn.example.supabase.co/storage/v1/object/public/cosmetics/wg-s2-ember-gt.png'
  );
  assert.equal(
    mergedWgS2?.style_meta?.video_url,
    'https://cdn.example.supabase.co/storage/v1/object/public/cosmetics/wg-s2-ember-gt.mp4'
  );
  assert.equal(mergedWgS2?.style_meta?.motion, 'hyper_drift');
  assert.deepEqual(mergedWgS2?.rewardSource, REWARD_SOURCE_BY_CODE['wg-s2-vehicle-v1']);

  const mergedStar = merged.find((i) => i.id === 'famo-starkeeper-v1');
  assert.deepEqual(mergedStar?.rewardSource, REWARD_SOURCE_BY_CODE['famo-starkeeper-v1']);

  const mergedGc = merged.find((i) => i.id === 'gc-s1-vehicle-v1');
  assert.deepEqual(mergedGc?.rewardSource, REWARD_SOURCE_BY_CODE['gc-s1-vehicle-v1']);

  const mergedCustom = merged.find((i) => i.id === 'custom-coin-frame-v1');
  assert.equal(mergedCustom?.rewardSource, null);

  // Merge when static item lacked rewardSource still restores from REWARD_SOURCE_BY_CODE
  const strippedStatic = [{ id: 'famo-starkeeper-v1', acquisition: 'reward', revision: 1 }];
  const restored = mergeStoreCatalogWithDb(strippedStatic, []);
  assert.deepEqual(restored[0].rewardSource, REWARD_SOURCE_BY_CODE['famo-starkeeper-v1']);
});

test('useStoreRewardCatalog.js mergeRewardCatalogWithStore overrides static SVGs with live Store PNGs, preserves video_url, and adds new active rows', () => {
  assert.equal(typeof useStoreRewardCatalog, 'function');
  assert.equal(typeof clearStoreRewardCatalogCache, 'function');
  clearStoreRewardCatalogCache();

  const serverCatalog = [
    {
      id: '22220001-7402-4a02-9c02-000000000201',
      catalog_id: '22220001-7402-4a02-9c02-000000000201',
      code: 'wg-s2-vehicle-v1',
      kind: 'vehicle',
      subtype: 'vehicle',
      revision: 1,
      image_url: '/accessories/championship/wg-s2-ember-gt.svg',
      style_meta: { motion: 'hyper_drift', accent: '#f97316', blend_mode: 'screen' },
      name: 'Ember Flame GT',
    },
    {
      id: '7f29be12-fbdf-44c9-a08b-8b00f29fbed8',
      code: 'championship-sovereign-v1',
      kind: 'accessory',
      subtype: 'avatar_frame',
      revision: 1,
      image_url: '/accessories/championship/sovereign.svg',
      style_meta: { frame_style: 'classic_minimal' },
    },
    {
      id: 'server-alias-badge-id',
      item_code: 'famo-starkeeper-v1',
      kind: 'title_badge',
      subtype: 'badge',
      revision: 1,
      image_url: '/accessories/collection/starkeeper.svg',
      style_meta: {},
    },
  ];

  const liveVehiclePng = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/wg-s2-ember-gt.png';
  const liveVehicleMp4 = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/wg-s2-ember-gt.mp4';
  const liveFramePng = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/sovereign-live.png';
  const liveBadgePng = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/starkeeper-live.png';
  const liveNewVehiclePng = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/admin-dragon-jet.png';
  const liveNewVehicleMp4 = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/admin-dragon-jet.mp4';

  const storeRows = [
    // Matched by virtual_item_id (vehicle)
    {
      virtual_item_id: '22220001-7402-4a02-9c02-000000000201',
      item_code: 'wg-s2-vehicle-v1',
      subtype: 'vehicle',
      slot: 'vehicle',
      tone: 'gold',
      acquisition_mode: 'reward',
      image_url: liveVehiclePng,
      style_meta: { video_url: liveVehicleMp4 },
      name_en: 'Ember Flame GT Live',
      name_ar: 'مركبة الجمر المباشرة GT',
      is_active: true,
      sort_order: 2,
      updated_at: '2026-11-24T18:00:00Z',
    },
    // Matched by virtual_item_id (frame)
    {
      virtual_item_id: '7f29be12-fbdf-44c9-a08b-8b00f29fbed8',
      item_code: 'championship-sovereign-v1',
      subtype: 'avatar_frame',
      image_url: liveFramePng,
      is_active: true,
    },
    // Matched by item_code (badge with differing server id)
    {
      virtual_item_id: '9e0d4aa2-9774-487a-a905-ea1120564fb3',
      item_code: 'famo-starkeeper-v1',
      subtype: 'badge',
      image_url: liveBadgePng,
      name_en: 'Star Keeper Live',
      name_ar: 'حارس النجوم المحدّث',
      is_active: true,
    },
    // Newly added active Store rows not in serverCatalog
    {
      virtual_item_id: '99990001-0000-4000-8000-000000000001',
      item_code: 'admin-dragon-jet-v1',
      subtype: 'vehicle',
      slot: 'vehicle',
      tone: 'rose',
      acquisition_mode: 'coins',
      image_url: liveNewVehiclePng,
      style_meta: { video_url: liveNewVehicleMp4, motion: 'sky_descent' },
      name_en: 'Dragon Jet',
      name_ar: 'طائرة التنين',
      is_active: true,
    },
    {
      virtual_item_id: '99990001-0000-4000-8000-000000000002',
      item_code: 'admin-crown-frame-v1',
      subtype: 'avatar_frame',
      image_url: 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/admin-crown.png',
      name_en: 'Admin Crown Frame',
      name_ar: 'إطار التاج',
      is_active: true,
    },
    // Inactive row must be excluded
    {
      virtual_item_id: '99990001-0000-4000-8000-000000000099',
      item_code: 'retired-badge-v1',
      subtype: 'badge',
      image_url: 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/retired.png',
      is_active: false,
    },
  ];

  const merged = mergeRewardCatalogWithStore(serverCatalog, storeRows);

  const vehicle = merged.find((r) => r.code === 'wg-s2-vehicle-v1');
  assert.equal(vehicle?.image_url, liveVehiclePng);
  assert.equal(vehicle?.style_meta?.video_url, liveVehicleMp4);
  assert.equal(vehicle?.style_meta?.motion, 'hyper_drift');
  assert.equal(vehicle?.custom_name_en, 'Ember Flame GT Live');
  assert.equal(vehicle?.custom_name_ar, 'مركبة الجمر المباشرة GT');
  assert.equal(vehicle?.updated_at, '2026-11-24T18:00:00Z');

  const frame = merged.find((r) => r.code === 'championship-sovereign-v1');
  assert.equal(frame?.image_url, liveFramePng);
  assert.equal(frame?.style_meta?.frame_style, 'classic_minimal');

  const badge = merged.find((r) => r.item_code === 'famo-starkeeper-v1');
  assert.equal(badge?.image_url, liveBadgePng);
  assert.equal(badge?.catalog_id, '9e0d4aa2-9774-487a-a905-ea1120564fb3');
  assert.equal(badge?.custom_name_en, 'Star Keeper Live');

  const addedVehicle = merged.find((r) => r.item_code === 'admin-dragon-jet-v1');
  assert.equal(addedVehicle?.kind, 'vehicle');
  assert.equal(addedVehicle?.image_url, liveNewVehiclePng);
  assert.equal(addedVehicle?.style_meta?.video_url, liveNewVehicleMp4);

  const addedFrame = merged.find((r) => r.item_code === 'admin-crown-frame-v1');
  assert.equal(addedFrame?.kind, 'profile_frame');
  assert.equal(addedFrame?.subtype, 'avatar_frame');

  assert.equal(merged.some((r) => r.item_code === 'retired-badge-v1'), false);
});

test('RewardCatalogPicker.jsx catalogPresentation and resolveRewardItem prefer live Store image_url even across revisions', async () => {
  const wgS2Uuid = '22220001-7402-4a02-9c02-000000000201';
  const livePng = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/wg-s2-v4.png';
  const liveMp4 = 'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/store-assets/wg-s2-v4.mp4';

  const liveRowDifferentRevision = {
    id: wgS2Uuid,
    catalog_id: wgS2Uuid,
    code: 'wg-s2-vehicle-v1',
    item_code: 'wg-s2-vehicle-v1',
    revision: 4,
    kind: 'vehicle',
    image_url: livePng,
    style_meta: { video_url: liveMp4 },
    name_en: 'Ember GT Studio Edition',
    name_ar: 'مركبة الجمر إصدار الاستوديو',
  };

  const presented = catalogPresentation(liveRowDifferentRevision);
  assert.equal(presented?.slug, 'wg-s2-ember-gt');
  assert.equal(presented?.subtype, 'vehicle');
  assert.equal(presented?.image_url, livePng);
  assert.equal(presented?.style_meta?.video_url, liveMp4);
  assert.equal(presented?.style_meta?.motion, 'hyper_drift');
  assert.equal(presented?.custom_name_en, 'Ember GT Studio Edition');
  assert.equal(presented?.custom_name_ar, 'مركبة الجمر إصدار الاستوديو');

  // When row omits image_url, falls back cleanly to static SVG even when revision differs
  const fallbackPresented = catalogPresentation({
    id: wgS2Uuid,
    code: 'wg-s2-vehicle-v1',
    revision: 9,
  });
  assert.equal(fallbackPresented?.image_url, '/accessories/championship/wg-s2-ember-gt.svg');

  // resolveRewardItem matches reward pinned at revision 1 against live catalog row at revision 4
  const resolved = resolveRewardItem(
    { kind: 'vehicle', item_id: wgS2Uuid, revision: 1 },
    [liveRowDifferentRevision]
  );
  assert.equal(resolved?.image_url, livePng);
  assert.equal(resolved?.style_meta?.video_url, liveMp4);

  // Verify localizedCatalogPresentation respects EN and AR live custom names
  await i18n.changeLanguage('en');
  const enLocalized = localizedCatalogPresentation(liveRowDifferentRevision);
  assert.equal(enLocalized?.localizedName, 'Ember GT Studio Edition');

  await i18n.changeLanguage('ar');
  const arLocalized = localizedCatalogPresentation(liveRowDifferentRevision);
  assert.equal(arLocalized?.localizedName, 'مركبة الجمر إصدار الاستوديو');

  // Restore EN and verify static fallback resolution for a new wg-* vehicle when catalog is empty
  await i18n.changeLanguage('en');
  const wgR1Resolved = resolveRewardItem(
    { kind: 'vehicle', item_id: '22220001-7402-4a02-9c02-000000000401', revision: 1 },
    []
  );
  assert.equal(wgR1Resolved?.image_url, '/accessories/championship/wg-r1-rose-carriage.svg');
  assert.equal(wgR1Resolved?.localizedName, 'Rose Laurel Royal Carriage');
});

test('all 21 locale JSON files parse cleanly and have 100% parity + placeholders across every Phase 14 and Phase 15 key', () => {
  const enJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const arJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'ar.json'), 'utf8'));
  const enFlat = flattenKeys(enJson);
  const arFlat = flattenKeys(arJson);
  const enKeys = Object.keys(enFlat);

  const phase14Prefixes = [
    's4.store.rewardSources.',
    's3.competitions.common.videoCreatorsChampionship',
    's3.competitions.target.creatorsSubtitle',
    's3.competitions.target.qualifiedCreatorsLabel',
    's3.competitions.target.qualifiedCreatorsHint',
    's3.competitions.admin.ops.metricActiveCreators',
    's3.competitions.admin.ops.metricQualifiedCreators',
    's3.competitions.carousel.creatorsShortTag',
    's3.competitions.carousel.topCreatorBadge',
    's3.competitions.creators.',
  ];
  const phase14Keys = enKeys.filter((k) => phase14Prefixes.some((p) => k.startsWith(p)));
  assert.ok(phase14Keys.length >= 105, `Expected >= 105 Phase 14 keys, got ${phase14Keys.length}`);

  const phase15Expected = {
    's4.catalog.items.wg-s2-ember-gt': ['Ember Flame GT', 'مركبة الجمر الفائقة GT'],
    's4.catalog.items.wg-s3-moon-cruiser': ['Moonlight Silver Cruiser', 'طراد ضوء القمر الفضي'],
    's4.catalog.items.wg-r1-rose-carriage': ['Rose Laurel Royal Carriage', 'عربة إكليل الورد الملكية'],
    's4.catalog.items.wg-r2-velvet-yacht': ['Rose Whisper Sky Yacht', 'يخت همسة الورد السماوي'],
    's4.catalog.items.wg-r3-star-chariot': ['Star Keeper Astral Chariot', 'مركبة حارس النجوم السماوية'],
    's3.competitions.hero.prizesTriggerLabel': ['Prizes & Rewards', 'الجوائز والمكافآت'],
    's3.competitions.hero.prizesTriggerAria': ['View championship prizes and rewards', 'عرض جوائز ومكافآت البطولة'],
    's3.competitions.rewards.modalTitle': ['Championship Prizes & Rewards', 'جوائز ومكافآت البطولة'],
    's3.competitions.rewards.modalSubtitle': [
      'Explore every rank tier and exclusive reward for this cycle',
      'استعرض تفاصيل المراكز والجوائز الحصرية لهذه الدورة',
    ],
    's3.competitions.rewards.previewVehicleAria': ['Preview entrance vehicle', 'معاينة دخلة المركبة'],
    's3.competitions.rewards.closeModal': ['Close', 'إغلاق'],
  };
  const phase15Keys = Object.keys(phase15Expected);
  assert.equal(phase15Keys.length, 11);

  for (const [key, [expectedEn, expectedAr]] of Object.entries(phase15Expected)) {
    assert.equal(enFlat[key], expectedEn, `en.${key} mismatch`);
    assert.equal(arFlat[key], expectedAr, `ar.${key} mismatch`);
  }

  const requiredKeys = [...phase14Keys, ...phase15Keys];
  const legitCognates = new Set(['de:s3.competitions.creators.videosStatLabel']);

  for (const lang of ALL_LOCALES) {
    const filePath = path.join(LOCALES_DIR, `${lang}.json`);
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const flat = flattenKeys(parsed);

    const missing = enKeys.filter((k) => !(k in flat));
    const extra = Object.keys(flat).filter((k) => !(k in enFlat));
    assert.deepEqual(missing, [], `${lang}.json missing keys: ${missing.slice(0, 5).join(', ')}`);
    assert.deepEqual(extra, [], `${lang}.json extra keys: ${extra.slice(0, 5).join(', ')}`);

    for (const key of requiredKeys) {
      const value = flat[key];
      assert.equal(typeof value, 'string', `${lang}.${key} must be string`);
      assert.ok(value.trim().length > 0, `${lang}.${key} must not be empty`);
      assert.deepEqual(
        extractPlaceholders(value),
        extractPlaceholders(enFlat[key]),
        `${lang}.${key} placeholder mismatch`
      );
      if (lang !== 'en' && !legitCognates.has(`${lang}:${key}`)) {
        assert.notEqual(value, enFlat[key], `${lang}.${key} must not fall back to English`);
      }
    }
  }
});
