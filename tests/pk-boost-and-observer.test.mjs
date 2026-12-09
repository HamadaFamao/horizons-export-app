import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pkBoostMilestone,
  pkPrevMilestone,
  getSideBoostState,
  computeGiftCombo,
} from '../src/lib/pkBoost.js';
import { createTeamPkObserver } from '../src/lib/teamPkObserver.js';

test('pkBoostMilestone produces exact 5k -> 20k -> 50k -> 100k -> 200k -> 400k -> 800k progression', () => {
  const actual = [0, 1, 2, 3, 4, 5, 6].map((step) => pkBoostMilestone(step));
  assert.deepEqual(actual, [5000, 20000, 50000, 100000, 200000, 400000, 800000]);
  assert.equal(pkPrevMilestone(0), 0);
  assert.equal(pkPrevMilestone(1), 5000);
  assert.equal(pkPrevMilestone(2), 20000);
  assert.equal(pkPrevMilestone(3), 50000);
});

test('getSideBoostState tracks countdown when active and remaining points/progress when inactive', () => {
  const now = Date.parse('2026-12-09T21:00:00.000Z');
  const active = getSideBoostState({
    score: 6200,
    boostUntil: '2026-12-09T21:00:14.200Z',
    boostStep: 1,
    nextTarget: 20000,
    now,
  });
  assert.equal(active.active, true);
  assert.equal(active.remainingSec, 15);
  assert.equal(active.nextTarget, 20000);
  assert.equal(active.remainingPoints, 13800);

  const inactive = getSideBoostState({
    score: 2500,
    boostUntil: null,
    boostStep: 0,
    now,
  });
  assert.equal(inactive.active, false);
  assert.equal(inactive.remainingSec, 0);
  assert.equal(inactive.remainingPoints, 2500);
  assert.equal(Math.round(inactive.progressPct), 50);
});

test('computeGiftCombo detects side combo within sliding window and ignores stale gifts', () => {
  const now = Date.parse('2026-12-09T21:00:10.000Z');
  const combo = computeGiftCombo({
    recentGifts: [
      { side: 'A', accepted_at: '2026-12-09T21:00:08.000Z' },
      { side: 'A', accepted_at: '2026-12-09T21:00:09.000Z' },
      { side: 'B', accepted_at: '2026-12-09T21:00:07.500Z' },
      { side: 'B', accepted_at: '2026-12-09T20:59:50.000Z' }, // stale > 6s
    ],
    now,
  });
  assert.deepEqual(combo, { side: 'A', count: 2 });

  const none = computeGiftCombo({
    recentGifts: [{ side: 'A', accepted_at: '2026-12-09T21:00:09.000Z' }],
    now,
  });
  assert.equal(none, null);
});

test('createTeamPkObserver keeps server lease on DUPLICATE_IDENTITY and detaches on normal disconnect', async () => {
  const RoomEvent = { Disconnected: 'disconnected' };
  const DisconnectReason = { DUPLICATE_IDENTITY: 2 };
  let activeRoom = null;

  class MockRoom {
    constructor() {
      this.state = 'connected';
      this.remoteParticipants = new Map();
      this.handlers = new Map();
      activeRoom = this;
    }
    on(event, fn) { this.handlers.set(event, fn); }
    removeAllListeners() { this.handlers.clear(); }
    async connect() {}
    async disconnect() { this.state = 'disconnected'; }
    trigger(event, arg) { this.handlers.get(event)?.(arg); }
  }

  const fakeDoc = { hidden: false, addEventListener() {}, removeEventListener() {} };
  const makeRequest = (actions) => async (action) => {
    actions.push(action);
    if (action === 'team_media_admit') {
      return {
        pkId: 'pk-1',
        primaryId: 'b-1',
        observerId: 'obs-1',
        token: 'jwt-1',
        url: 'wss://lk.example.com',
        generation: 1,
        validForMs: 8000,
        hosts: [
          { broadcastId: 'b-1', actorId: 'a-1', identity: 'a-1', hostSid: 'PA_1', slot: 'A1', side: 'A' },
          { broadcastId: 'b-2', actorId: 'a-2', identity: 'a-2', hostSid: 'PA_2', slot: 'B1', side: 'B' },
        ],
      };
    }
    return {};
  };

  // Case 1: DUPLICATE_IDENTITY -> does NOT call team_media_detach, emits status: 'duplicate'
  const actionsDup = [];
  const statusesDup = [];
  const obsDup = createTeamPkObserver({
    Room: MockRoom,
    RoomEvent,
    DisconnectReason,
    request: makeRequest(actionsDup),
    document: fakeDoc,
    onChange: (patch) => { if (patch.status) statusesDup.push(patch.status); },
  });
  await obsDup.connect({ pkId: 'pk-1', primaryId: 'b-1' });
  activeRoom.trigger(RoomEvent.Disconnected, DisconnectReason.DUPLICATE_IDENTITY);
  await Promise.resolve();
  assert.ok(!actionsDup.includes('team_media_detach'));
  assert.equal(statusesDup.at(-1), 'duplicate');
  await obsDup.dispose();

  // Case 2: Normal disconnect -> DOES call team_media_detach
  const actionsNorm = [];
  const statusesNorm = [];
  const obsNorm = createTeamPkObserver({
    Room: MockRoom,
    RoomEvent,
    DisconnectReason,
    request: makeRequest(actionsNorm),
    document: fakeDoc,
    onChange: (patch) => { if (patch.status) statusesNorm.push(patch.status); },
  });
  await obsNorm.connect({ pkId: 'pk-1', primaryId: 'b-1' });
  activeRoom.trigger(RoomEvent.Disconnected, 1);
  await Promise.resolve();
  assert.ok(actionsNorm.includes('team_media_detach'));
  assert.equal(statusesNorm.at(-1), 'disconnected');
  await obsNorm.dispose();
});
