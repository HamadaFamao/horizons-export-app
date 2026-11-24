import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import i18n from '@/i18n';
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

test('catalog.js assigns valid rewardSource to all 25 reward items, fixes ember/moonlight ranks, and preserves rewardSource on merge', () => {
  const rewardItems = STORE_COLLECTION.filter((item) => item.acquisition === 'reward');
  assert.equal(rewardItems.length, 25);

  const designRewardItems = DESIGN_REWARD_CATALOG.filter((item) => item.acquisition === 'reward');
  assert.equal(designRewardItems.length, 25);

  for (const item of [...rewardItems, ...designRewardItems]) {
    const src = item.rewardSource;
    const code = item.design_id || item.id;
    assert.ok(src, `Missing rewardSource on ${code}`);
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

test('all 21 locale JSON files parse cleanly and have 100% parity + placeholders across every Phase 14 key', () => {
  const enJson = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const enFlat = flattenKeys(enJson);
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

  const legitCognates = new Set(['de:s3.competitions.creators.videosStatLabel']);

  for (const lang of ALL_LOCALES) {
    const filePath = path.join(LOCALES_DIR, `${lang}.json`);
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const flat = flattenKeys(parsed);

    const missing = enKeys.filter((k) => !(k in flat));
    const extra = Object.keys(flat).filter((k) => !(k in enFlat));
    assert.deepEqual(missing, [], `${lang}.json missing keys: ${missing.slice(0, 5).join(', ')}`);
    assert.deepEqual(extra, [], `${lang}.json extra keys: ${extra.slice(0, 5).join(', ')}`);

    for (const key of phase14Keys) {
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
