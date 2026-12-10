import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/supabaseClient') {
      return { shortCircuit: true, url: 'famo-test://mock-supabase' };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'famo-test://mock-supabase') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `export const supabase = { from: () => ({ select: () => ({ in: async () => ({ data: [] }) }) }) };`,
      };
    }
    return nextLoad(url, context);
  },
});

const { collectLiveActivities, globalGiftPayload } = await import('../src/lib/liveActivityEvents.js');
const { dedupeTeamPkGifts } = await import('../src/lib/pkGiftCatalog.js');
const { teamPkLayout } = await import('../src/lib/teamPkLayout.js');
const { createTeamPkObserver } = await import('../src/lib/teamPkObserver.js');

const teamPkArenaSrc = fs.readFileSync(
  new URL('../src/components/broadcast/TeamPkArena.jsx', import.meta.url),
  'utf8'
);
const broadcastMediaSrc = fs.readFileSync(
  new URL('../src/lib/broadcastMedia.js', import.meta.url),
  'utf8'
);

test('collectLiveActivities + dedupeTeamPkGifts + globalGiftPayload deduplicate identical sent_gift_id while preserving rapid taps', () => {
  const now = Date.now();
  const seen = new Set();
  const gift1 = {
    id: 260,
    sent_gift_id: 9059,
    sender_id: 'sender-1',
    recipient_id: 'host-a',
    sender_name: 'Joe',
    recipient_name: 'Hamada',
    gift_id: 5,
    coins_spent: 100000,
    created_at: new Date(now).toISOString(),
  };
  const gift2 = {
    id: 261,
    sent_gift_id: 9060,
    sender_id: 'sender-1',
    recipient_id: 'host-a',
    sender_name: 'Joe',
    recipient_name: 'Hamada',
    gift_id: 4,
    coins_spent: 5000,
    created_at: new Date(now + 10).toISOString(),
  };
  const state = {
    broadcast: { id: 'b-1', visibility: 'public', state: 'live' },
    audience: [],
    guests: [],
    giftEvents: [gift1],
  };

  // First gift arrives via state.giftEvents
  const localEvents = collectLiveActivities(state, null, seen, now);
  assert.equal(localEvents.length, 1);
  assert.equal(localEvents[0].key, 'gift:9059');

  // Same sent_gift_id arriving via Team PK recent_gifts must be ignored
  const teamDupes = dedupeTeamPkGifts({
    recentGifts: [{ sent_gift_id: 9059, accepted_at: new Date(now).toISOString() }],
    seenSet: seen,
    now,
  });
  assert.equal(teamDupes.length, 0);

  // Rapid second gift of another sent_gift_id arrives cleanly
  const teamFresh = dedupeTeamPkGifts({
    recentGifts: [
      { sent_gift_id: 9059, accepted_at: new Date(now).toISOString() },
      { sent_gift_id: 9060, accepted_at: new Date(now + 10).toISOString() },
    ],
    seenSet: seen,
    now: now + 20,
  });
  assert.equal(teamFresh.length, 1);
  assert.equal(teamFresh[0].sent_gift_id, 9060);

  // Global payload uses sent_gift_id key so cross-host subscribers also deduplicate
  const globalPayload = globalGiftPayload(state, gift2, 'sender-1', () => ({ avatar_url: '' }));
  assert.equal(globalPayload.event_id, 'gift:9060');
  assert.equal(globalPayload.sent_gift_id, 9060);
});

test('teamPkLayout accounts for PkBattleBar between header and 2x2 grid', () => {
  const layout = teamPkLayout(840, 108);
  assert.ok(layout.battleBar >= 34);
  assert.ok(layout.videoTop >= layout.top + layout.header + layout.battleBar);
});

test('TeamPkArena removes diamond gem icon from PK tile contribution badge', () => {
  assert.doesNotMatch(teamPkArenaSrc, /team-tile-contrib[^>]*>.*💎/);
});

test('teamPkObserver requests LOW video quality (0) for quarter-screen 2v2 tiles', async () => {
  const qualities = [];
  class FakeRoom {
    constructor() {
      this.state = 'connected';
      this.remoteParticipants = new Map([
        ['h2', {
          identity: 'id-2',
          sid: 'PA_2',
          trackPublications: new Map([
            ['TR_2', {
              trackSid: 'TR_2',
              kind: 'video',
              source: 'camera',
              isMuted: false,
              isSubscribed: false,
              track: { attach: () => ({}), detach: () => {} },
              setSubscribed(v) { this.isSubscribed = v; },
              setVideoQuality(q) { qualities.push(q); },
            }],
          ]),
        }],
      ]);
    }
    on() {}
    removeAllListeners() {}
    async connect() {}
    async disconnect() {}
  }

  const hosts = [
    { broadcastId: 'b1', actorId: 'a1', slot: 'A1', side: 'A', identity: 'id-1', hostSid: 'PA_1' },
    { broadcastId: 'b2', actorId: 'a2', slot: 'B1', side: 'B', identity: 'id-2', hostSid: 'PA_2' },
    { broadcastId: 'b3', actorId: 'a3', slot: 'A2', side: 'A', identity: 'id-3', hostSid: 'PA_3' },
    { broadcastId: 'b4', actorId: 'a4', slot: 'B2', side: 'B', identity: 'id-4', hostSid: 'PA_4' },
  ];

  const obs = createTeamPkObserver({
    Room: FakeRoom,
    RoomEvent: { TrackSubscribed: 'TrackSubscribed' },
    request: async (action) => {
      if (action === 'team_media_admit') {
        return {
          pkId: 'pk-1',
          primaryId: 'b1',
          observerId: 'obs-1',
          token: 'tok',
          url: 'wss://lk.example.com',
          generation: 1,
          validForMs: 8000,
          hosts,
        };
      }
      return {};
    },
    document: { hidden: false, body: { appendChild: () => {} }, addEventListener: () => {}, removeEventListener: () => {} },
    onChange: () => {},
  });

  await obs.connect({ pkId: 'pk-1', primaryId: 'b1' });
  assert.ok(qualities.includes(0));
  await obs.disconnect({ detach: false });
  await obs.dispose();
});

test('broadcastMedia configures mobile thermal-friendly capture resolution and capped simulcast layers', () => {
  assert.match(broadcastMediaSrc, /width:854,height:480,frameRate:20/);
  assert.match(broadcastMediaSrc, /maxBitrate:650_000/);
  assert.match(broadcastMediaSrc, /videoSimulcastLayers:simLayers/);
});
