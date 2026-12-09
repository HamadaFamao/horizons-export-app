import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { teamMedia } from '../supabase/functions/famo-live-pk/team-media.mjs';

let mockLang = 'ar';
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/i18n') {
      return { shortCircuit: true, url: 'famo-test://mock-i18n' };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === 'famo-test://mock-i18n') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `export default {
          get language() { return ${JSON.stringify(mockLang)}; },
          get resolvedLanguage() { return ${JSON.stringify(mockLang)}; },
          t: (k) => k,
        };`,
      };
    }
    return nextLoad(url, context);
  },
});

const { roomGiftErrorMessage } = await import('../src/lib/roomGiftErrors.js');

test('roomGiftErrorMessage maps PK and catalog errors to clear localized messages', () => {
  const tr = (k) => k;
  assert.match(roomGiftErrorMessage({ message: 'pk_teammate_gift_blocked' }, tr), /فريقك|PK/);
  assert.equal(roomGiftErrorMessage({ message: 'gift_requires_vip' }, tr), 's2.roomCore.giftVipOnly');
  assert.match(roomGiftErrorMessage({ message: 'gift_requires_bag_item' }, tr), /الحقيبة/);
  assert.match(roomGiftErrorMessage({ message: 'gift_not_available' }, tr), /غير متاحة/);
  assert.match(roomGiftErrorMessage({ message: 'gift_season_closed' }, tr), /موسم/);
  assert.match(roomGiftErrorMessage({ message: 'pk_scoring_closed' }, tr), /انتهى وقت/);
});

test('teamMedia.sweep calls depart_source + REMOVE and keeps room open when 1 of 4 hosts disconnects', async () => {
  const pkId = '11111111-1111-4111-8111-111111111111';
  const exId = '22222222-2222-4222-8222-222222222222';
  const hosts = [1, 2, 3, 4].map((slotNum) => ({
    slot: slotNum === 1 ? 'A1' : slotNum === 2 ? 'A2' : slotNum === 3 ? 'B1' : 'B2',
    side: slotNum <= 2 ? 'A' : 'B',
    slotNum,
    broadcastId: `33333333-3333-4333-8333-33333333330${slotNum}`,
    hostId: `44444444-4444-4444-8444-44444444440${slotNum}`,
    identity: `44444444-4444-4444-8444-44444444440${slotNum}`,
    hostSid: `PA_Host${slotNum}`,
  }));
  const tracks = [{ sid: 'TR_Cam1', type: 'VIDEO', source: 'CAMERA' }];

  let departed = false;
  const dbActions = [];
  const providerCalls = [];

  const makeSources = () => hosts.map((h) => ({
    slot: h.slotNum,
    broadcast_id: h.broadcastId,
    host_id: h.hostId,
    host_identity: h.identity,
    host_sid: h.hostSid,
    state: 'READY',
    source_epoch: 1,
    publications: tracks,
    departed: departed && h.hostId === hosts[3].hostId,
  }));

  const media = teamMedia({
    url: 'wss://livekit.example.com',
    prepare: async () => true,
    db: async (_actor, action, body) => {
      dbActions.push(body?.operation ? `${action}:${body.operation}` : action);
      if (action === 'candidates') {
        return [{ pkId, actorId: hosts[0].hostId, broadcastId: hosts[0].broadcastId, exportId: exId, cleanupPkIds: [] }];
      }
      if (action === 'claim' || action === 'fence') {
        return {
          active: true,
          runtime: { room_state: 'READY', gathering: true },
          export: {
            id: exId,
            pk_id: pkId,
            generation: 1,
            roster_revision: 1,
            room_name: 'famo-team-export-' + exId,
            team_authority: { roster: hosts },
          },
          sources: makeSources(),
          observers: [],
        };
      }
      if (action === 'depart_source') {
        departed = true;
        return { departed: true, gatheringKept: true };
      }
      if (action === 'control' && body?.operation === 'prepare') {
        return { state: 'RESERVED' };
      }
      if (action === 'control' && body?.operation === 'dispatch') {
        return { dispatchKey: 'disp-1' };
      }
      return {};
    },
    provider: async (method, body) => {
      providerCalls.push(method);
      if (method === 'ListParticipants') {
        return { participants: hosts.map((h) => ({ identity: h.identity, sid: h.hostSid, tracks })) };
      }
      if (method === 'GetParticipant') {
        // Host 4 has ended its stream / disappeared from LiveKit
        if (body.room === 'famo-live-' + hosts[3].broadcastId) return null;
        const found = hosts.find((h) => 'famo-live-' + h.broadcastId === body.room);
        return found ? { identity: found.identity, sid: found.hostSid, tracks } : null;
      }
      return {};
    },
    sign: async () => 'jwt',
    sleep: async () => {},
  });

  const outcome = await media.sweep(pkId);
  assert.deepEqual(outcome, {
    team: [{ pkId, ok: true, state: 'result', started: false }],
  });
  assert.ok(dbActions.includes('depart_source'));
  assert.ok(providerCalls.includes('RemoveParticipant'));
  assert.ok(!dbActions.includes('invalidate'));
  assert.ok(!providerCalls.includes('DeleteRoom'));
});
