import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPETITION_TYPES,
  isCoinScored,
  newDraft,
  rankGapInfo,
  validateDraft,
} from '../../src/features/competitions/model.js';
import { featuredGrandGifts, featuredWeekly } from '../../src/features/competitions/public-selection.js';
import { exactGiftProgress, parseEconomics } from '../../src/features/competitions/cycle-target.js';
import { STORE_COLLECTION } from '../../src/features/accessories/catalog.js';
import { SAMPLE_GIFTS } from './mock-adapter.mjs';

const GC_SLUGS = [
  'gc-s1-chariot', 'gc-s1-crown', 'gc-s1-emperor',
  'gc-s2-jet', 'gc-s2-halo', 'gc-s2-prince',
  'gc-s3-phoenix', 'gc-s3-wreath', 'gc-s3-knight',
  'gc-r1-coach', 'gc-r1-tiara', 'gc-r1-sovereign',
  'gc-r2-pegasus', 'gc-r2-prism', 'gc-r2-icon',
  'gc-r3-yacht', 'gc-r3-laurel', 'gc-r3-luminary',
];

test('weekly_all_gifts draft validates with null featured_gift_id and empty gift_pool across 6 Top-3 tiers', () => {
  assert.ok(COMPETITION_TYPES.includes('weekly_all_gifts'));
  const draft = newDraft('2026-11-23T00:00:00Z', SAMPLE_GIFTS, false, 'weekly_all_gifts');
  assert.equal(draft.competition_type, 'weekly_all_gifts');
  assert.equal(draft.scoring_unit, 'coins');
  assert.equal(draft.featured_gift_id, null);
  assert.deepEqual(draft.gift_pool, []);
  assert.equal(draft.reward_tiers.length, 6);
  assert.deepEqual(
    draft.reward_tiers.map((t) => `${t.mode}:${t.rank_from}-${t.rank_to}`),
    ['sender:1-1', 'sender:2-2', 'sender:3-3', 'receiver:1-1', 'receiver:2-2', 'receiver:3-3']
  );
  assert.deepEqual(validateDraft(draft, SAMPLE_GIFTS), []);

  // Assigning valid non-coin exclusive items passes cleanly
  const sampleItem = STORE_COLLECTION.find((item) => item.slug === 'gc-s1-chariot');
  assert.ok(sampleItem);
  draft.reward_tiers[0].rewards = [
    { kind: 'vehicle', item_id: sampleItem.catalog_id, revision: sampleItem.revision, duration_days: 7 },
  ];
  assert.deepEqual(validateDraft(draft, SAMPLE_GIFTS), []);

  // Rejects invalid coin amounts even when mixed into tiers
  draft.reward_tiers[0].rewards.push({ kind: 'coins', amount: 0 });
  assert.match(validateDraft(draft, SAMPLE_GIFTS).join(' '), /Coin amount/);
});

test('isCoinScored identifies weekly_all_gifts and explicit coins scoring_unit', () => {
  assert.equal(isCoinScored({ competition_type: 'weekly_all_gifts' }), true);
  assert.equal(isCoinScored({ competition_type: 'weekly_gift', scoring_unit: 'coins' }), true);
  assert.equal(isCoinScored({ competition_type: 'weekly_gift', scoring_unit: 'gifts' }), false);
  assert.equal(isCoinScored(null), false);
});

test('rankGapInfo handles Top-3 prizeCutoff accurately for ranked and unranked users', () => {
  const rows = [
    { rank: 1, score: 150000 },
    { rank: 2, score: 120000 },
    { rank: 3, score: 95000 },
    { rank: 4, score: 40000 },
  ];
  assert.deepEqual(
    rankGapInfo({ mode: 'sender', rows, myEntry: { rank: 1, score: 150000 }, prizeCutoff: 3 }),
    {
      mode: 'sender',
      status: 'leader',
      myRank: 1,
      myScore: 150000,
      targetRank: 1,
      targetScore: 150000,
      delta: 0,
      leadOverSecond: 30000,
      prizeCutoff: 3,
      rowsCount: 4,
    }
  );
  const rank3 = rankGapInfo({ mode: 'sender', rows, myEntry: { rank: 3, score: 95000 }, prizeCutoff: 3 });
  assert.equal(rank3.status, 'top3');
  assert.equal(rank3.targetRank, 2);
  assert.equal(rank3.delta, 25001);

  const rank4 = rankGapInfo({ mode: 'receiver', rows, myEntry: { rank: 4, score: 40000 }, prizeCutoff: 3 });
  assert.equal(rank4.status, 'ranked');
  assert.equal(rank4.targetRank, 3);
  assert.equal(rank4.delta, 55001);

  const unrankedFilled = rankGapInfo({ mode: 'sender', rows, myEntry: null, prizeCutoff: 3 });
  assert.equal(unrankedFilled.status, 'unranked_top10_cut');
  assert.equal(unrankedFilled.targetRank, 3);
  assert.equal(unrankedFilled.delta, 95001);

  const unrankedOpen = rankGapInfo({ mode: 'sender', rows: rows.slice(0, 2), myEntry: null, prizeCutoff: 3 });
  assert.equal(unrankedOpen.status, 'unranked_open_top10');
  assert.equal(unrankedOpen.delta, 1);
});

test('featuredWeekly and featuredGrandGifts prioritize active > earliest scheduled > latest finished and skip cancelled', () => {
  const cycles = [
    { id: 'c1', competition_type: 'weekly_gift', state: 'active', cancellation_reason: 'Cancelled by admin', starts_at: '2026-11-16T00:00:00Z', ends_at: '2026-11-23T00:00:00Z' },
    { id: 'w-sched-2', competition_type: 'weekly_gift', state: 'scheduled', starts_at: '2026-12-07T00:00:00Z', ends_at: '2026-12-14T00:00:00Z' },
    { id: 'w-sched-1', competition_type: 'weekly_gift', state: 'scheduled', starts_at: '2026-11-30T00:00:00Z', ends_at: '2026-12-07T00:00:00Z' },
    { id: 'w-settled', competition_type: 'weekly_gift', state: 'settled', starts_at: '2026-11-09T00:00:00Z', ends_at: '2026-11-16T00:00:00Z' },
    { id: 'g-active', competition_type: 'weekly_all_gifts', state: 'active', starts_at: '2026-11-23T00:00:00Z', ends_at: '2026-11-30T00:00:00Z' },
    { id: 'g-sched', competition_type: 'weekly_all_gifts', state: 'scheduled', starts_at: '2026-11-30T00:00:00Z', ends_at: '2026-12-07T00:00:00Z' },
  ];
  assert.equal(featuredWeekly(cycles)?.id, 'w-sched-1');
  assert.equal(featuredGrandGifts(cycles)?.id, 'g-active');
  assert.equal(featuredGrandGifts([]), null);
});

test('parseEconomics handles all 4 profit_status outcomes, targets, and stale draft edits', () => {
  const mkReward = (amount) => [{ mode: 'sender', rank_from: 1, rank_to: 1, rewards: amount > 0 ? [{ kind: 'coins', amount }] : [] }];

  // 1. covered_profit
  const covered = parseEconomics({
    featured_gift_id: '106',
    accepted_gift_quantity: '4500',
    reward_tiers: mkReward(31500),
    target_economics: {
      version: 'economics-v2',
      status: 'ready',
      profit_status: 'covered_profit',
      prize_coins: '31500',
      gift_id: '106',
      target_gifts: '4037',
      target_gifts_standard: '1000',
      sent_gifts: '4500',
      prize_value_usd: '27.9123',
      sent_net_profit_usd: '31.1211',
      net_balance_usd: '3.2088',
    },
  });
  assert.equal(covered.unchanged, true);
  assert.equal(covered.profitStatus, 'covered_profit');
  assert.equal(covered.target, 4037n);
  assert.equal(covered.standardTarget, 1000n);
  assert.equal(covered.remaining, 0n);
  assert.equal(covered.percent, 100);

  // 2. expense_gap
  const gap = parseEconomics({
    featured_gift_id: '106',
    accepted_gift_quantity: '36',
    reward_tiers: mkReward(31500),
    target_economics: {
      version: 'economics-v2',
      status: 'ready',
      profit_status: 'expense_gap',
      prize_coins: '31500',
      gift_id: '106',
      target_gifts: '4037',
      target_gifts_standard: '1000',
      sent_gifts: '36',
      net_balance_usd: '-27.6633',
    },
  });
  assert.equal(gap.profitStatus, 'expense_gap');
  assert.equal(gap.remaining, 4001n);
  assert.equal(gap.standardRemaining, 964n);

  // 3. zero_coin_prizes (Grand All-Gifts)
  const grandZero = parseEconomics({
    featured_gift_id: null,
    accepted_gift_quantity: '107',
    accepted_coin_volume: '875542',
    reward_tiers: mkReward(0),
    target_economics: {
      version: 'economics-v2',
      status: 'no_coin_prizes',
      profit_status: 'zero_coin_prizes',
      prize_coins: '0',
      gift_id: null,
      circulated_coins: '875542',
      sent_gifts: '107',
      sent_net_profit_usd: '43.31',
    },
  });
  assert.equal(grandZero.unchanged, true);
  assert.equal(grandZero.profitStatus, 'zero_coin_prizes');
  assert.equal(grandZero.circulatedCoins, 875542n);
  assert.equal(grandZero.sent, 107n);

  // 4. negative_margin_expense
  const negative = parseEconomics({
    featured_gift_id: '200',
    reward_tiers: mkReward(10000),
    target_economics: {
      version: 'economics-v2',
      status: 'non_positive_margin',
      profit_status: 'negative_margin_expense',
      prize_coins: '10000',
      gift_id: '200',
    },
  });
  assert.equal(negative.profitStatus, 'negative_margin_expense');
  assert.equal(negative.target, null);

  // 5. Stale draft invalidation when unsaved prize coins change
  const stale = parseEconomics(
    {
      featured_gift_id: '106',
      reward_tiers: mkReward(31500),
      target_economics: {
        version: 'economics-v2',
        status: 'ready',
        profit_status: 'expense_gap',
        prize_coins: '31500',
        gift_id: '106',
        target_gifts: '4037',
      },
    },
    { featured_gift_id: '106', reward_tiers: mkReward(99999) }
  );
  assert.equal(stale.unchanged, false);
  assert.equal(stale.target, null);
  assert.deepEqual(exactGiftProgress({ accepted_gift_quantity: '50' }, 200n), {
    sent: 50n,
    remaining: 150n,
    percent: 25,
  });
});

test('all 18 Grand All-Gifts exclusive cosmetics are non-purchasable reward-only items in STORE_COLLECTION', () => {
  const gcItems = STORE_COLLECTION.filter((item) => item.slug?.startsWith('gc-'));
  assert.equal(gcItems.length, 18);
  assert.deepEqual(gcItems.map((i) => i.slug).sort(), [...GC_SLUGS].sort());
  for (const item of gcItems) {
    assert.equal(item.acquisition, 'reward', `${item.slug} must be reward-only`);
    assert.equal(item.price_coins, null, `${item.slug} price_coins must be null`);
    assert.equal(item.price_usd, null, `${item.slug} price_usd must be null`);
    assert.match(item.catalog_id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    assert.ok(item.image_url?.startsWith('/accessories/grand-championship/'));
    assert.ok(item.name && item.name_ar && item.defaultNameEn && item.defaultNameAr);
  }
});
