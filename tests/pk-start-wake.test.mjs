import test from 'node:test';
import assert from 'node:assert/strict';
import { readyWake, mediaWake } from '../supabase/functions/famo-live-pk/start-wake.mjs';
import { teamMedia } from '../supabase/functions/famo-live-pk/team-media.mjs';

test('readyWake wakes immediately with zero sleep when state transitions to media_pending', async () => {
  const sleeps = [];
  const wakes = [];
  const tasks = [];

  const handler = readyWake({
    command: async () => ({
      server_time: '2026-12-09T20:30:00.000Z',
      assemblies: [{
        id: 'pk-1',
        mode: 'team2v2',
        state: 'media_pending',
        team_countdown_until: '2026-12-09T20:30:00.000Z',
      }],
    }),
    wake: async (pkId) => { wakes.push(pkId); },
    waitUntil: (p) => { tasks.push(p); },
    sleep: async (ms) => { sleeps.push(ms); },
  });

  await handler('actor-1', 'lobby_ready', { pkId: 'pk-1', broadcastId: 'b-1' });
  await Promise.all(tasks);

  assert.deepEqual(sleeps, []);
  assert.deepEqual(wakes, ['pk-1']);
});

test('mediaWake retries across media_pending and stops immediately when battle starts', async () => {
  const sleeps = [];
  const tasks = [];
  let attempt = 0;

  const handler = mediaWake({
    request: async () => ({
      pkId: 'pk-2',
      observerId: 'obs-4',
      wakeRequired: true,
    }),
    wake: async (pkId) => {
      attempt += 1;
      if (attempt < 3) {
        return { team: [{ pkId, ok: true, state: 'media_pending', started: false }] };
      }
      return { team: [{ pkId, ok: true, state: 'battle', started: true }] };
    },
    waitUntil: (p) => { tasks.push(p); },
    sleep: async (ms) => { sleeps.push(ms); },
  });

  await handler('actor-4', 'team_media_admit', { pkId: 'pk-2', primaryId: 'b-4' });
  await Promise.all(tasks);

  assert.equal(attempt, 3);
  assert.deepEqual(sleeps, [350, 500, 750]);
});

test('mediaWake triggers 250ms wake on team_media_heartbeat when wakeRequired is true', async () => {
  const sleeps = [];
  const wakes = [];
  const tasks = [];

  const handler = mediaWake({
    request: async () => ({
      pkId: 'pk-3',
      observerId: 'obs-2',
      wakeRequired: true,
    }),
    wake: async (pkId) => {
      wakes.push(pkId);
      return { team: [{ pkId, ok: true, state: 'battle', started: true }] };
    },
    waitUntil: (p) => { tasks.push(p); },
    sleep: async (ms) => { sleeps.push(ms); },
  });

  await handler('actor-2', 'team_media_heartbeat', { pkId: 'pk-3', observerId: 'obs-2' });
  await Promise.all(tasks);

  assert.deepEqual(sleeps, [250]);
  assert.deepEqual(wakes, ['pk-3']);
});

test('teamMedia.sweep returns verify state and started flag', async () => {
  const pkId = '11111111-1111-4111-8111-111111111111';
  const exId = '22222222-2222-4222-8222-222222222222';
  const broadcastId = '33333333-3333-4333-8333-333333333333';
  const hostId = '44444444-4444-4444-8444-444444444444';
  const hostSid = 'PA_Host1';
  const identity = hostId;
  const obsIdentity = 'team-observer-1';
  const tracks = [{ sid: 'TR_Cam1', type: 'VIDEO', source: 'CAMERA' }];

  const statePayload = {
    active: true,
    runtime: { room_state: 'READY' },
    export: {
      id: exId,
      pk_id: pkId,
      generation: 1,
      roster_revision: 1,
      room_name: 'famo-team-export-' + exId,
      team_authority: { roster: [{ broadcastId, hostId, hostSid, identity, side: 'A', slot: 'A1' }] },
    },
    sources: [{ broadcast_id: broadcastId, host_identity: identity, host_sid: hostSid, state: 'READY', departed: false }],
    observers: [{ identity: obsIdentity, allowed: true, state: 'ACTIVE' }],
  };

  const media = teamMedia({
    url: 'wss://livekit.example.com',
    prepare: async () => true,
    db: async (_actor, action) => {
      if (action === 'candidates') {
        return [{ pkId, actorId: hostId, broadcastId, exportId: exId, cleanupPkIds: [] }];
      }
      if (action === 'claim' || action === 'fence') return statePayload;
      if (action === 'verify') return { verified: true, state: 'battle', started: true };
      return {};
    },
    provider: async (method) => {
      if (method === 'ListParticipants') {
        return {
          participants: [
            { identity, sid: hostSid, tracks },
            { identity: obsIdentity, sid: 'PA_Obs1', tracks: [] },
          ],
        };
      }
      if (method === 'GetParticipant') {
        return { identity, sid: hostSid, tracks };
      }
      return {};
    },
    sign: async () => 'jwt',
    sleep: async () => {},
  });

  const outcome = await media.sweep(pkId);
  assert.deepEqual(outcome, {
    team: [{ pkId, ok: true, state: 'battle', started: true }],
  });
});
