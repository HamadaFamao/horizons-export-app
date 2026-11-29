import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import i18n, { ensureLocaleLoaded } from '@/i18n';
await Promise.all([ensureLocaleLoaded('en'), ensureLocaleLoaded('ar')]);
import {
  ALL_MODES,
  BROADCASTER_HORIZONS,
  BROADCASTER_TYPES,
  CAREER_HONOR_TIERS,
  COMPETITION_TYPES,
  REWARD_KINDS,
  broadcasterHorizon,
  honorTierMeta,
  isBroadcaster,
  isPointScored,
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
  featuredBroadcasterByHorizon,
  featuredBroadcasters,
} from '../../src/features/competitions/public-selection.js';
import { parseEconomics } from '../../src/features/competitions/cycle-target.js';
import { SAMPLE_GIFTS } from './mock-adapter.mjs';

const PUBLIC_RPC_PATH = fileURLToPath(
  new URL('../../src/features/competitions/public-rpc-api.js', import.meta.url)
);
const compiledRpc = await build({
  entryPoints: [PUBLIC_RPC_PATH],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  define: { 'import.meta.env': '{}' },
});
const { createPublicCompetitionRPC } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiledRpc.outputFiles[0].text).toString('base64')
);

test('monthlyWindow and yearlyWindow handle 28/29/30/31-day Oslo months, DST transitions, and yearly bounds', () => {
  for (const [monthStart, hours] of [
    ['2027-02-01', 28 * 24],
    ['2028-02-01', 29 * 24],
    ['2027-04-01', 30 * 24],
    ['2027-01-01', 31 * 24],
    ['2027-03-01', 31 * 24 - 1],
    ['2027-10-01', 31 * 24 + 1],
  ]) {
    const win = monthlyWindow(monthStart);
    assert.equal(win.cycle_date, monthStart);
    assert.equal(win.timezone, 'Europe/Oslo');
    assert.equal((Date.parse(win.ends_at) - Date.parse(win.starts_at)) / 3600000, hours);
  }

  assert.throws(() => monthlyWindow('2027-03-02'));
  assert.throws(() => monthlyWindow('2027-13-01'));
  assert.throws(() => monthlyWindow('not-a-month'));

  const y2026 = yearlyWindow('2026-01-01');
  assert.equal(y2026.cycle_date, '2026-01-01');
  assert.equal(y2026.timezone, 'Europe/Oslo');
  assert.equal(y2026.starts_at, '2025-12-31T23:00:00.000Z');
  assert.equal(y2026.ends_at, '2026-12-31T23:00:00.000Z');
  assert.equal((Date.parse(y2026.ends_at) - Date.parse(y2026.starts_at)) / 3600000, 365 * 24);

  const y2028 = yearlyWindow('2028-01-01');
  assert.equal((Date.parse(y2028.ends_at) - Date.parse(y2028.starts_at)) / 3600000, 366 * 24);

  assert.throws(() => yearlyWindow('2026-02-01'));
  assert.throws(() => yearlyWindow('2019-01-01'));
  assert.throws(() => yearlyWindow('bad-year'));
});

test('nextCycleDateForType and windowForCompetitionType resolve all 4 broadcaster horizons in Europe/Oslo', () => {
  // Daily Oslo winter boundary (UTC+1) & summer boundary (UTC+2)
  assert.equal(nextCycleDateForType('broadcaster_daily', '2026-11-24T22:59:59Z'), '2026-11-24');
  assert.equal(nextCycleDateForType('broadcaster_daily', '2026-11-24T23:00:00Z'), '2026-11-25');
  assert.equal(nextCycleDateForType('broadcaster_daily', '2026-07-01T21:59:59Z'), '2026-07-01');
  assert.equal(nextCycleDateForType('broadcaster_daily', '2026-07-01T22:00:00Z'), '2026-07-02');

  // Weekly Oslo boundary (next Monday)
  assert.equal(nextCycleDateForType('broadcaster_weekly', '2026-10-18T21:59:59Z'), '2026-10-19');
  assert.equal(nextCycleDateForType('broadcaster_weekly', '2026-10-18T22:00:00Z'), '2026-10-26');

  // Monthly Oslo boundary (1st of Oslo month)
  assert.equal(nextCycleDateForType('broadcaster_monthly', '2026-11-30T22:59:59Z'), '2026-11-01');
  assert.equal(nextCycleDateForType('broadcaster_monthly', '2026-11-30T23:00:00Z'), '2026-12-01');

  // Yearly Oslo boundary (Jan 1 of Oslo year)
  assert.equal(nextCycleDateForType('broadcaster_yearly', '2026-12-31T22:59:59Z'), '2026-01-01');
  assert.equal(nextCycleDateForType('broadcaster_yearly', '2026-12-31T23:00:00Z'), '2027-01-01');

  assert.equal(windowForCompetitionType('broadcaster_daily', '2026-11-24').cycle_date, '2026-11-24');
  assert.equal(windowForCompetitionType('broadcaster_weekly', '2026-11-23').cycle_date, '2026-11-23');
  assert.equal(windowForCompetitionType('broadcaster_monthly', '2026-11-01').cycle_date, '2026-11-01');
  assert.equal(windowForCompetitionType('broadcaster_yearly', '2026-01-01').cycle_date, '2026-01-01');
});

test('recurringConfiguration preserves and deep-clones broadcast_rules while omitting durable draft fields', () => {
  const draft = {
    id: 'bc-1',
    state: 'draft',
    starts_at: '2026-11-24T23:00:00Z',
    ends_at: '2026-11-25T23:00:00Z',
    title: 'Daily Broadcasters Championship',
    eligibility_text: 'Public broadcasts only.',
    banner: { image_url: '', alt: '' },
    leaderboard_display_limit: 50,
    broadcast_rules: {
      min_broadcast_minutes: 15,
      min_unique_viewers: 5,
      min_viewer_seconds: 120,
      viewer_points: 10,
      viewer_cap_per_broadcast: 40,
      chatter_points: 8,
      chatter_cap_per_broadcast: 50,
      emoji_points: 3,
      emoji_cap_per_broadcast: 60,
      follower_points: 20,
      follower_cap_per_cycle: 40,
      pk_win_points: 100,
      pk_win_cap_per_cycle: 20,
      gift_coin_weight_pct: 20,
      gift_points_cap_per_cycle: 500,
    },
    reward_tiers: [
      {
        id: 'drop-me',
        mode: 'broadcaster',
        rank_from: 1,
        rank_to: 1,
        rewards: [{ kind: 'honor_stars', stars: 3, horizon: 'daily', track: 'broadcaster' }],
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
    'broadcast_rules',
  ]);
  assert.deepEqual(config.broadcast_rules, draft.broadcast_rules);
  assert.equal(config.reward_tiers[0].id, undefined);

  // Deep clone guard
  config.broadcast_rules.min_broadcast_minutes = 99;
  assert.equal(draft.broadcast_rules.min_broadcast_minutes, 15);

  const weeklyConfig = recurringConfiguration({
    title: 'Weekly',
    eligibility_text: '',
    banner: { image_url: '', alt: '' },
    leaderboard_display_limit: 50,
    reward_tiers: [],
  });
  assert.equal('broadcast_rules' in weeklyConfig, false);
});

test('model helpers cover broadcaster series, horizons, point scoring, and career honor tiers', () => {
  assert.deepEqual(BROADCASTER_TYPES, [
    'broadcaster_daily',
    'broadcaster_weekly',
    'broadcaster_monthly',
    'broadcaster_yearly',
  ]);
  assert.deepEqual(BROADCASTER_HORIZONS, ['daily', 'weekly', 'monthly', 'yearly']);
  for (const type of BROADCASTER_TYPES) {
    assert.ok(COMPETITION_TYPES.includes(type));
    assert.equal(isBroadcaster({ competition_type: type }), true);
    assert.equal(isPointScored({ competition_type: type }), true);
  }
  assert.ok(ALL_MODES.includes('broadcaster'));
  assert.ok(REWARD_KINDS.includes('honor_stars'));

  assert.equal(isBroadcaster({ competition_type: 'daily_voice_rooms' }), false);
  assert.equal(isBroadcaster({ competition_type: 'weekly_gift' }), false);
  assert.equal(isBroadcaster(null), false);

  assert.equal(broadcasterHorizon({ competition_type: 'broadcaster_daily' }), 'daily');
  assert.equal(broadcasterHorizon({ competition_type: 'broadcaster_weekly' }), 'weekly');
  assert.equal(broadcasterHorizon({ competition_type: 'broadcaster_monthly' }), 'monthly');
  assert.equal(broadcasterHorizon({ competition_type: 'broadcaster_yearly' }), 'yearly');
  assert.equal(broadcasterHorizon({ horizon: 'monthly', competition_type: 'broadcaster_daily' }), 'monthly');
  assert.equal(broadcasterHorizon({ competition_type: 'weekly_gift' }), null);
  assert.equal(broadcasterHorizon(null), null);

  assert.equal(CAREER_HONOR_TIERS.length, 6);
  assert.deepEqual(CAREER_HONOR_TIERS.map((t) => t.tier), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(CAREER_HONOR_TIERS.map((t) => t.minStars), [1, 5, 15, 40, 100, 250]);
  for (const tierInfo of CAREER_HONOR_TIERS) {
    assert.equal(honorTierMeta(tierInfo.tier), tierInfo);
    assert.equal(honorTierMeta(String(tierInfo.tier)), tierInfo);
    assert.ok(i18n.exists(tierInfo.titleKey));
    assert.ok(i18n.exists(tierInfo.perkKey));
  }
  assert.equal(honorTierMeta(0), null);
  assert.equal(honorTierMeta(7), null);
  assert.equal(honorTierMeta(null), null);

  const sampleHonor = { kind: 'honor_stars', stars: 15, horizon: 'weekly', track: 'broadcaster' };
  assert.equal(rewardName(sampleHonor), i18n.t('s3.competitions.rewardKinds.honorStars'));
  assert.equal(rewardDetail(sampleHonor), i18n.t('s3.competitions.rewards.honorStarsDetail', { stars: '15' }));
  assert.equal(rewardName(sampleHonor, true), i18n.t('s3.competitions.rewardKinds.honorStars', { lng: 'ar' }));
});

test('newDraft builds defaults with honor_stars and zero default coins for all 4 broadcaster_* series', () => {
  const expectedSpecs = [
    ['broadcaster_daily', 'daily', [3, 2, 1], 15, 5, 500, 's3.competitions.broadcasters.dailyTitle'],
    ['broadcaster_weekly', 'weekly', [15, 10, 8], 60, 15, 2000, 's3.competitions.broadcasters.weeklyTitle'],
    ['broadcaster_monthly', 'monthly', [45, 35, 25], 240, 40, 6000, 's3.competitions.broadcasters.monthlyTitle'],
    ['broadcaster_yearly', 'yearly', [250, 175, 150], 1200, 120, 20000, 's3.competitions.broadcasters.yearlyTitle'],
  ];

  for (const [type, horizon, stars, minMins, minViewers, giftCap, titleKey] of expectedSpecs) {
    const draft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, type);
    assert.equal(draft.competition_type, type);
    assert.equal(draft.horizon, horizon);
    assert.equal(draft.scoring_unit, 'points');
    assert.equal(draft.featured_gift_id, null);
    assert.deepEqual(draft.gift_pool, []);
    assert.equal(draft.timezone, 'Europe/Oslo');
    assert.equal(draft.title, i18n.t(titleKey));
    assert.equal(draft.broadcast_rules.min_broadcast_minutes, minMins);
    assert.equal(draft.broadcast_rules.min_unique_viewers, minViewers);
    assert.equal(draft.broadcast_rules.gift_coin_weight_pct, 20);
    assert.equal(draft.broadcast_rules.gift_points_cap_per_cycle, giftCap);

    assert.deepEqual(
      draft.reward_tiers.map((t) => ({ mode: t.mode, from: t.rank_from, to: t.rank_to, rewards: t.rewards })),
      stars.map((s, i) => ({
        mode: 'broadcaster',
        from: i + 1,
        to: i + 1,
        rewards: [{ kind: 'honor_stars', stars: s, horizon, track: 'broadcaster' }],
      }))
    );

    const hasCoins = draft.reward_tiers.some((t) => t.rewards.some((r) => r.kind === 'coins'));
    assert.equal(hasCoins, false);

    const arDraft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, true, type);
    assert.equal(arDraft.title, i18n.t(titleKey, { lng: 'ar' }));
  }
});

test('validateDraft accepts valid broadcaster drafts + optional coins and rejects invalid rules or honor_stars', () => {
  for (const type of BROADCASTER_TYPES) {
    const valid = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, type);
    assert.deepEqual(validateDraft(valid, SAMPLE_GIFTS), []);
  }

  const base = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, 'broadcaster_weekly');

  // Optional Coin bonus added alongside honor_stars is valid
  const withCoins = structuredClone(base);
  withCoins.reward_tiers[0].rewards.push({ kind: 'coins', amount: 10000 });
  assert.deepEqual(validateDraft(withCoins, SAMPLE_GIFTS), []);

  // Boundary values for broadcast_rules pass
  const minBoundary = structuredClone(base);
  minBoundary.broadcast_rules.min_broadcast_minutes = 1;
  minBoundary.broadcast_rules.min_unique_viewers = 1;
  minBoundary.broadcast_rules.gift_coin_weight_pct = 0;
  minBoundary.broadcast_rules.gift_points_cap_per_cycle = 0;
  assert.deepEqual(validateDraft(minBoundary, SAMPLE_GIFTS), []);

  const maxBoundary = structuredClone(base);
  maxBoundary.broadcast_rules.min_broadcast_minutes = 50000;
  maxBoundary.broadcast_rules.min_unique_viewers = 50000;
  maxBoundary.broadcast_rules.gift_coin_weight_pct = 200;
  maxBoundary.broadcast_rules.gift_points_cap_per_cycle = 1000000;
  assert.deepEqual(validateDraft(maxBoundary, SAMPLE_GIFTS), []);

  for (const badMins of [0, 50001, 10.5, 'abc']) {
    const d = structuredClone(base);
    d.broadcast_rules.min_broadcast_minutes = badMins;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidMinMinutes'),
    ]);
  }

  for (const badViewers of [0, 50001, 4.2, 'abc']) {
    const d = structuredClone(base);
    d.broadcast_rules.min_unique_viewers = badViewers;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidMinViewers'),
    ]);
  }

  for (const badWeight of [-1, 201, 15.5, 'abc']) {
    const d = structuredClone(base);
    d.broadcast_rules.gift_coin_weight_pct = badWeight;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidGiftWeight'),
    ]);
  }

  for (const badCap of [-1, 1000001, 12.5, 'abc']) {
    const d = structuredClone(base);
    d.broadcast_rules.gift_points_cap_per_cycle = badCap;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidGiftCap'),
    ]);
  }

  for (const badHonor of [
    { kind: 'honor_stars', stars: 0, horizon: 'weekly', track: 'broadcaster' },
    { kind: 'honor_stars', stars: 501, horizon: 'weekly', track: 'broadcaster' },
    { kind: 'honor_stars', stars: 2.5, horizon: 'weekly', track: 'broadcaster' },
    { kind: 'honor_stars', stars: 10, horizon: 'hourly', track: 'broadcaster' },
    { kind: 'honor_stars', stars: 10, horizon: 'weekly', track: 'unknown_track' },
  ]) {
    const d = structuredClone(base);
    d.reward_tiers[0].rewards = [badHonor];
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.broadcasters.invalidHonorStars'),
    ]);
  }

  // Rejects zero optional coin amount and invalid tier mode
  const badCoins = structuredClone(base);
  badCoins.reward_tiers[0].rewards.push({ kind: 'coins', amount: 0 });
  assert.deepEqual(validateDraft(badCoins, SAMPLE_GIFTS), [
    i18n.t('s3.competitions.validation.positiveCoinAmount'),
  ]);

  const wrongMode = structuredClone(base);
  wrongMode.reward_tiers.push({
    id: 'bad-room',
    mode: 'room',
    rank_from: 1,
    rank_to: 1,
    rewards: [{ kind: 'coins', amount: 100 }],
  });
  assert.deepEqual(validateDraft(wrongMode, SAMPLE_GIFTS), [
    i18n.t('s3.competitions.validation.unknownMode'),
  ]);
});

test('featuredBroadcasterByHorizon and featuredBroadcasters select across all 4 horizons cleanly', () => {
  const cycles = [
    { id: 'w-active', competition_type: 'weekly_gift', state: 'active', starts_at: '2026-11-23T00:00:00Z', ends_at: '2026-11-30T00:00:00Z' },
    { id: 'bc-d-cancelled', competition_type: 'broadcaster_daily', state: 'active', cancellation_reason: 'Admin stop', starts_at: '2026-11-24T00:00:00Z', ends_at: '2026-11-25T00:00:00Z' },
    { id: 'bc-d-sched-late', competition_type: 'broadcaster_daily', state: 'scheduled', starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-27T00:00:00Z' },
    { id: 'bc-d-sched-early', competition_type: 'broadcaster_daily', state: 'scheduled', starts_at: '2026-11-25T00:00:00Z', ends_at: '2026-11-26T00:00:00Z' },
    { id: 'bc-w-settled-old', competition_type: 'broadcaster_weekly', state: 'settled', starts_at: '2026-11-09T00:00:00Z', ends_at: '2026-11-16T00:00:00Z' },
    { id: 'bc-w-settled-new', competition_type: 'broadcaster_weekly', state: 'settled', starts_at: '2026-11-16T00:00:00Z', ends_at: '2026-11-23T00:00:00Z' },
    { id: 'bc-m-active', competition_type: 'broadcaster_monthly', state: 'active', starts_at: '2026-11-01T00:00:00Z', ends_at: '2026-12-01T00:00:00Z' },
    { id: 'bc-y-sched', competition_type: 'broadcaster_yearly', state: 'scheduled', starts_at: '2027-01-01T00:00:00Z', ends_at: '2028-01-01T00:00:00Z' },
  ];

  const byHorizon = featuredBroadcasterByHorizon(cycles);
  assert.equal(byHorizon.daily?.id, 'bc-d-sched-early');
  assert.equal(byHorizon.weekly?.id, 'bc-w-settled-new');
  assert.equal(byHorizon.monthly?.id, 'bc-m-active');
  assert.equal(byHorizon.yearly?.id, 'bc-y-sched');

  // Active takes priority over earlier-horizon scheduled cycles
  assert.equal(featuredBroadcasters(cycles)?.id, 'bc-m-active');

  // Adding active daily puts daily first
  const withActiveDaily = [
    ...cycles,
    { id: 'bc-d-active', competition_type: 'broadcaster_daily', state: 'active', starts_at: '2026-11-24T00:00:00Z', ends_at: '2026-11-25T00:00:00Z' },
  ];
  assert.equal(featuredBroadcasters(withActiveDaily)?.id, 'bc-d-active');

  // Without active cycles, earliest ordered scheduled wins
  const noActive = cycles.filter((c) => c.state !== 'active');
  assert.equal(featuredBroadcasters(noActive)?.id, 'bc-d-sched-early');

  // Empty yields null
  assert.deepEqual(featuredBroadcasterByHorizon([]), { daily: null, weekly: null, monthly: null, yearly: null });
  assert.equal(featuredBroadcasters([]), null);
});

test('parseEconomics extracts isHonorsOnly, coinsEnabled, qualifiedBroadcastersCount, and activeBroadcastersCount', () => {
  const draft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, 'broadcaster_daily');

  const honorsOnly = parseEconomics({
    ...draft,
    target_economics: {
      version: 'economics-v2',
      status: 'honors_only',
      profit_status: 'zero_coin_prizes',
      competition_type: 'broadcaster_daily',
      prize_coins: '0',
      gift_id: null,
      coins_enabled: false,
      qualified_broadcasters_count: 9,
      active_broadcasters_count: 24,
    },
  });
  assert.equal(honorsOnly.livePrizeCoins, 0n);
  assert.equal(honorsOnly.isHonorsOnly, true);
  assert.equal(honorsOnly.coinsEnabled, false);
  assert.equal(honorsOnly.qualifiedBroadcastersCount, 9);
  assert.equal(honorsOnly.activeBroadcastersCount, 24);
  assert.equal(honorsOnly.unchanged, true);

  // When Admin enables optional Coin bonuses alongside honor_stars
  const draftWithCoins = structuredClone(draft);
  draftWithCoins.reward_tiers[0].rewards.push({ kind: 'coins', amount: 5000 });
  const coinsEnabled = parseEconomics({
    ...draftWithCoins,
    target_economics: {
      version: 'economics-v2',
      status: 'ready',
      profit_status: 'expense_gap',
      competition_type: 'broadcaster_daily',
      prize_coins: '5000',
      gift_id: null,
      coins_enabled: true,
      qualified_broadcasters_count: 0,
      active_broadcasters_count: 0,
    },
  });
  assert.equal(coinsEnabled.livePrizeCoins, 5000n);
  assert.equal(coinsEnabled.isHonorsOnly, false);
  assert.equal(coinsEnabled.coinsEnabled, true);
  assert.equal(coinsEnabled.qualifiedBroadcastersCount, 0);
  assert.equal(coinsEnabled.activeBroadcastersCount, 0);

  const missingCounts = parseEconomics({
    ...draft,
    target_economics: {},
  });
  assert.equal(missingCounts.qualifiedBroadcastersCount, null);
  assert.equal(missingCounts.activeBroadcastersCount, null);
});

test('createPublicCompetitionRPC bypasses progressive identity loader for mode === "broadcaster"', async (t) => {
  const rpcCalls = [];
  let identityCalls = 0;

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    rpcCalls.push({ url, op: body.p_op, input: body.p_input });

    if (body.p_input?.mode === 'broadcaster') {
      return Response.json({
        available: true,
        user_id: 'viewer-1',
        mode: 'broadcaster',
        final: false,
        rows: [
          {
            user_id: 'host-1',
            rank: 1,
            score: 1840,
            is_qualified: true,
            broadcast_minutes: 95,
            unique_viewers: 34,
            honor_stars: 42,
            honor_tier: 4,
            equipped_tier: 4,
            win_streak: 3,
            is_live_now: true,
            live_channel_id: 'chan-1',
            display_name: 'Nora Live',
          },
        ],
      });
    }

    return Response.json({
      available: true,
      user_id: 'viewer-1',
      mode: 'sender',
      final: false,
      rows: [{ user_id: 'user-1', rank: 1, score: 100 }],
      my_entry: null,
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
      async read(ids) {
        identityCalls++;
        const list = ids.length ? ids : ['user-1'];
        return {
          available: true,
          viewer_id: 'viewer-1',
          identities: list.map((id) => ({
            user_id: id,
            visible: true,
            display_name: 'Competitor ' + id,
            avatar_url: null,
            profile_hidden: false,
          })),
        };
      },
    },
  });

  const progressUpdates = [];
  const broadcasterBoard = await rpc.getLeaderboard('bc-cycle-1', 'broadcaster', {
    onProgress: (partial) => progressUpdates.push(partial),
  });

  assert.equal(identityCalls, 0);
  assert.equal(progressUpdates.length, 0);
  assert.equal(broadcasterBoard.available, true);
  assert.equal(broadcasterBoard.mode, 'broadcaster');
  assert.equal(broadcasterBoard.identity_state, undefined);
  assert.equal(broadcasterBoard.rows[0].display_name, 'Nora Live');
  assert.equal(broadcasterBoard.rows[0].honor_tier, 4);
  assert.equal(rpcCalls.length, 1);
  assert.deepEqual(rpcCalls[0].input, { competitionId: 'bc-cycle-1', mode: 'broadcaster' });

  // Sanity check: non-room/non-broadcaster modes still invoke progressive identity loader
  const senderBoard = await rpc.getLeaderboard('wg-cycle-1', 'sender');
  assert.equal(identityCalls, 1);
  assert.equal(senderBoard.identity_state, 'available');
  assert.equal(senderBoard.rows[0].display_name, 'Competitor user-1');
});
