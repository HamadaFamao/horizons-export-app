import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import i18n from '@/i18n';
import {
  ALL_MODES,
  COMPETITION_TYPES,
  isPointScored,
  isVoiceRooms,
  newDraft,
  validateDraft,
} from '../../src/features/competitions/model.js';
import {
  dailyWindow,
  nextDailyDate,
  recurringConfiguration,
} from '../../src/features/competitions/weekly-calendar.js';
import { featuredVoiceRooms } from '../../src/features/competitions/public-selection.js';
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

test('dailyWindow and nextDailyDate handle Europe/Oslo daily boundaries across DST transitions', () => {
  for (const [day, hours] of [
    ['2027-01-15', 24],
    ['2027-03-28', 23],
    ['2027-10-31', 25],
  ]) {
    const win = dailyWindow(day);
    assert.equal(win.cycle_date, day);
    assert.equal(win.timezone, 'Europe/Oslo');
    assert.equal((Date.parse(win.ends_at) - Date.parse(win.starts_at)) / 3600000, hours);
  }

  assert.throws(() => dailyWindow('2027-02-30'));
  assert.throws(() => dailyWindow('not-a-date'));

  // Winter UTC+1 boundary
  assert.equal(nextDailyDate('2026-11-24T22:59:59Z'), '2026-11-24');
  assert.equal(nextDailyDate('2026-11-24T23:00:00Z'), '2026-11-25');

  // Summer UTC+2 boundary
  assert.equal(nextDailyDate('2026-07-01T21:59:59Z'), '2026-07-01');
  assert.equal(nextDailyDate('2026-07-01T22:00:00Z'), '2026-07-02');
});

test('recurringConfiguration preserves and deep-clones room_rules while omitting durable draft fields', () => {
  const draft = {
    id: 'vr-1',
    state: 'draft',
    starts_at: '2026-11-24T23:00:00Z',
    title: 'Daily Voice Rooms Championship',
    eligibility_text: 'Public unlocked rooms only.',
    banner: { image_url: '', alt: '' },
    leaderboard_display_limit: 50,
    room_rules: {
      min_qualified_speakers: 6,
      min_unmuted_seconds: 600,
      visitor_points: 15,
      visitor_cap: 40,
      speaker_points: 25,
      speaker_cap: 20,
      chatter_points: 5,
      chatter_cap: 60,
    },
    reward_tiers: [
      { id: 'drop-me', mode: 'room', rank_from: 1, rank_to: 1, rewards: [{ kind: 'coins', amount: 15000 }] },
    ],
  };

  const config = recurringConfiguration(draft);
  assert.deepEqual(Object.keys(config), [
    'title',
    'eligibility_text',
    'banner',
    'leaderboard_display_limit',
    'reward_tiers',
    'room_rules',
  ]);
  assert.deepEqual(config.room_rules, draft.room_rules);
  assert.equal(config.reward_tiers[0].id, undefined);

  // Deep clone guard
  config.room_rules.min_qualified_speakers = 12;
  assert.equal(draft.room_rules.min_qualified_speakers, 6);

  // Non-voice-room drafts without room_rules do not gain an empty room_rules key
  const weeklyConfig = recurringConfiguration({
    title: 'Weekly',
    eligibility_text: '',
    banner: { image_url: '', alt: '' },
    leaderboard_display_limit: 50,
    reward_tiers: [],
  });
  assert.equal('room_rules' in weeklyConfig, false);
});

test('model helpers identify daily_voice_rooms, point scoring, and build default draft', () => {
  assert.ok(COMPETITION_TYPES.includes('daily_voice_rooms'));
  assert.ok(ALL_MODES.includes('room'));

  assert.equal(isVoiceRooms({ competition_type: 'daily_voice_rooms' }), true);
  assert.equal(isVoiceRooms({ competition_type: 'weekly_gift' }), false);
  assert.equal(isVoiceRooms({ competition_type: 'weekly_all_gifts' }), false);
  assert.equal(isVoiceRooms(null), false);

  assert.equal(isPointScored({ competition_type: 'daily_voice_rooms' }), true);
  assert.equal(isPointScored({ competition_type: 'weekly_gift', scoring_unit: 'points' }), true);
  assert.equal(isPointScored({ competition_type: 'weekly_gift', scoring_unit: 'gifts' }), false);
  assert.equal(isPointScored(null), false);

  const draft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, 'daily_voice_rooms');
  assert.equal(draft.competition_type, 'daily_voice_rooms');
  assert.equal(draft.scoring_unit, 'points');
  assert.equal(draft.featured_gift_id, null);
  assert.deepEqual(draft.gift_pool, []);
  assert.equal(draft.timezone, 'Europe/Oslo');
  assert.equal(draft.cycle_date, '2026-11-24');
  assert.equal(draft.title, i18n.t('s3.competitions.common.dailyVoiceRoomsChampionship'));

  assert.deepEqual(draft.room_rules, {
    min_qualified_speakers: 6,
    min_unmuted_seconds: 600,
    visitor_points: 15,
    visitor_cap: 40,
    speaker_points: 25,
    speaker_cap: 20,
    chatter_points: 5,
    chatter_cap: 60,
  });

  assert.deepEqual(
    draft.reward_tiers.map((t) => ({ mode: t.mode, from: t.rank_from, to: t.rank_to, rewards: t.rewards })),
    [
      { mode: 'room', from: 1, to: 1, rewards: [{ kind: 'coins', amount: 15000 }] },
      { mode: 'room', from: 2, to: 2, rewards: [{ kind: 'coins', amount: 10000 }] },
      { mode: 'room', from: 3, to: 3, rewards: [{ kind: 'coins', amount: 5000 }] },
    ]
  );

  const arDraft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, true, 'daily_voice_rooms');
  assert.equal(arDraft.title, i18n.t('s3.competitions.common.dailyVoiceRoomsChampionship', { lng: 'ar' }));
});

test('validateDraft accepts valid daily_voice_rooms drafts and rejects invalid room_rules or room tiers', () => {
  const valid = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, 'daily_voice_rooms');
  assert.deepEqual(validateDraft(valid, SAMPLE_GIFTS), []);

  // Boundary rule values pass
  const boundary = structuredClone(valid);
  boundary.room_rules.min_qualified_speakers = 1;
  boundary.room_rules.min_unmuted_seconds = 60;
  assert.deepEqual(validateDraft(boundary, SAMPLE_GIFTS), []);

  boundary.room_rules.min_qualified_speakers = 50;
  boundary.room_rules.min_unmuted_seconds = 7200;
  assert.deepEqual(validateDraft(boundary, SAMPLE_GIFTS), []);

  // Invalid min_qualified_speakers
  for (const badSpeakers of [0, 51, 2.5, 'abc']) {
    const d = structuredClone(valid);
    d.room_rules.min_qualified_speakers = badSpeakers;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.voiceRooms.invalidMinSpeakers'),
    ]);
  }

  // Invalid min_unmuted_seconds
  for (const badSeconds of [59, 7201, 90.5]) {
    const d = structuredClone(valid);
    d.room_rules.min_unmuted_seconds = badSeconds;
    assert.deepEqual(validateDraft(d, SAMPLE_GIFTS), [
      i18n.t('s3.competitions.voiceRooms.invalidMinSeconds'),
    ]);
  }

  // Rejects non-room mode tiers on daily_voice_rooms
  const wrongMode = structuredClone(valid);
  wrongMode.reward_tiers.push({
    id: 'bad-sender',
    mode: 'sender',
    rank_from: 1,
    rank_to: 1,
    rewards: [{ kind: 'coins', amount: 1000 }],
  });
  assert.deepEqual(validateDraft(wrongMode, SAMPLE_GIFTS), [
    i18n.t('s3.competitions.validation.unknownMode'),
  ]);

  // Rejects overlapping room tiers
  const overlap = structuredClone(valid);
  overlap.reward_tiers[0].rank_to = 2;
  assert.deepEqual(validateDraft(overlap, SAMPLE_GIFTS), [
    i18n.t('s3.competitions.validation.tiersOverlap'),
  ]);

  // Rejects invalid room tier rank range & coin amounts
  const badTier = structuredClone(valid);
  badTier.reward_tiers[0].rank_from = 0;
  badTier.reward_tiers[1].rewards[0].amount = 0;
  const errs = validateDraft(badTier, SAMPLE_GIFTS);
  assert.ok(errs.includes(i18n.t('s3.competitions.validation.validWinnerPositions')));
  assert.ok(errs.includes(i18n.t('s3.competitions.validation.positiveCoinAmount')));
});

test('featuredVoiceRooms prioritizes active > earliest scheduled > latest finished and ignores cancelled or other series', () => {
  const cycles = [
    { id: 'w-active', competition_type: 'weekly_gift', state: 'active', starts_at: '2026-11-23T00:00:00Z', ends_at: '2026-11-30T00:00:00Z' },
    { id: 'vr-cancelled', competition_type: 'daily_voice_rooms', state: 'active', cancellation_reason: 'Admin stop', starts_at: '2026-11-24T00:00:00Z', ends_at: '2026-11-25T00:00:00Z' },
    { id: 'vr-sched-late', competition_type: 'daily_voice_rooms', state: 'scheduled', starts_at: '2026-11-26T00:00:00Z', ends_at: '2026-11-27T00:00:00Z' },
    { id: 'vr-sched-early', competition_type: 'daily_voice_rooms', state: 'scheduled', starts_at: '2026-11-25T00:00:00Z', ends_at: '2026-11-26T00:00:00Z' },
    { id: 'vr-settled-old', competition_type: 'daily_voice_rooms', state: 'settled', starts_at: '2026-11-21T00:00:00Z', ends_at: '2026-11-22T00:00:00Z' },
    { id: 'vr-settled-new', competition_type: 'daily_voice_rooms', state: 'settled', starts_at: '2026-11-22T00:00:00Z', ends_at: '2026-11-23T00:00:00Z' },
  ];

  // Earliest scheduled wins when no non-cancelled active cycle exists
  assert.equal(featuredVoiceRooms(cycles)?.id, 'vr-sched-early');

  // Active cycle takes top priority
  const withActive = [
    ...cycles,
    { id: 'vr-active', competition_type: 'daily_voice_rooms', state: 'active', starts_at: '2026-11-24T00:00:00Z', ends_at: '2026-11-25T00:00:00Z' },
  ];
  assert.equal(featuredVoiceRooms(withActive)?.id, 'vr-active');

  // Latest finished wins when only finished cycles exist
  assert.equal(
    featuredVoiceRooms(cycles.filter((c) => ['settled', 'archived', 'settlement_pending'].includes(c.state)))?.id,
    'vr-settled-new'
  );

  assert.equal(featuredVoiceRooms([]), null);
});

test('parseEconomics extracts qualifiedRoomsCount and total room Coin prizes cleanly', () => {
  const draft = newDraft('2026-11-24T12:00:00Z', SAMPLE_GIFTS, false, 'daily_voice_rooms');

  const withRooms = parseEconomics({
    ...draft,
    target_economics: {
      version: 'economics-v2',
      status: 'ready',
      profit_status: 'expense_gap',
      prize_coins: '30000',
      gift_id: null,
      qualified_rooms_count: 14,
    },
  });
  assert.equal(withRooms.livePrizeCoins, 30000n);
  assert.equal(withRooms.qualifiedRoomsCount, 14);
  assert.equal(withRooms.unchanged, true);

  const zeroRooms = parseEconomics({
    ...draft,
    target_economics: {
      qualified_rooms_count: 0,
    },
  });
  assert.equal(zeroRooms.qualifiedRoomsCount, 0);

  const missingRooms = parseEconomics({
    ...draft,
    target_economics: {},
  });
  assert.equal(missingRooms.qualifiedRoomsCount, null);
});

test('createPublicCompetitionRPC bypasses progressive identity loader for mode === "room"', async (t) => {
  const rpcCalls = [];
  let identityCalls = 0;

  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body);
    rpcCalls.push({ url, op: body.p_op, input: body.p_input });

    if (body.p_input?.mode === 'room') {
      return Response.json({
        available: true,
        user_id: 'viewer-1',
        mode: 'room',
        final: false,
        rows: [
          {
            user_id: 'owner-1',
            room_id: 'room-1',
            rank: 1,
            score: 2450,
            is_qualified: true,
            qualified_speakers: 7,
            min_qualified_speakers: 6,
            room_title: 'Evening Lounge',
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
  const roomBoard = await rpc.getLeaderboard('vr-cycle-1', 'room', {
    onProgress: (partial) => progressUpdates.push(partial),
  });

  assert.equal(identityCalls, 0);
  assert.equal(progressUpdates.length, 0);
  assert.equal(roomBoard.available, true);
  assert.equal(roomBoard.mode, 'room');
  assert.equal(roomBoard.identity_state, undefined);
  assert.equal(roomBoard.rows[0].room_title, 'Evening Lounge');
  assert.equal(rpcCalls.length, 1);
  assert.deepEqual(rpcCalls[0].input, { competitionId: 'vr-cycle-1', mode: 'room' });

  // Sanity check: non-room leaderboard modes still invoke progressive identity loader
  const senderBoard = await rpc.getLeaderboard('wg-cycle-1', 'sender');
  assert.equal(identityCalls, 1);
  assert.equal(senderBoard.identity_state, 'available');
  assert.equal(senderBoard.rows[0].display_name, 'Competitor user-1');
});
