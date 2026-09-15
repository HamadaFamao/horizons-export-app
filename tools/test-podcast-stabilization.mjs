import test from 'node:test';
import assert from 'node:assert/strict';
import {studioJoinPath, activePodcast, admissionAction} from '../src/lib/collaborationRecovery.js';
import {watchCollaborationSignals} from '../src/lib/collaborationRealtime.js';

test('notification opens exact session with invitation and a fresh retry attempt', () => {
  const one = new URL(studioJoinPath('session', 'invitation'), 'https://famo.test');
  const two = new URL(studioJoinPath('session', 'invitation'), 'https://famo.test');
  assert.equal(one.pathname, '/creator/session/session');
  assert.equal(one.searchParams.get('invitation'), 'invitation');
  assert.notEqual(one.searchParams.get('attempt'), two.searchParams.get('attempt'));
});
test('admission accepts once; a reserved member reconnects without accepting again', () => {
  assert.equal(admissionAction('invitation', null), 'accept');
  assert.equal(admissionAction('invitation', {status: 'joined'}), 'join');
  assert.equal(admissionAction(null, {status: 'joined'}), 'join');
});
test('recovery ignores ended sessions and supports both preparing and started', () => {
  for (const status of ['preparing', 'started']) assert.equal(activePodcast([{status: 'ended'}, {id: 'active', status}]).id, 'active');
  assert.equal(activePodcast([{status: 'ended'}]), undefined);
});
function fixture() {
  const channels = [], removed = [];
  return {channels, removed, client: {
    channel() { const c = {on(_event, filter, callback) {c.filter = filter; c.event = callback; return c;}, subscribe(callback) {c.status = callback; return c;}}; channels.push(c); return c; },
    async removeChannel(c) {removed.push(c); c.status('CLOSED');},
  }};
}
test('Realtime failure recreates channel and refreshes missed state on recovery', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const f = fixture(), updates = [], states = [];
  const stop = watchCollaborationSignals(f.client, 'user', () => updates.push(true), state => states.push(state));
  const old = f.channels[0]; assert.equal(old.filter.filter, 'user_id=eq.user');
  old.status('SUBSCRIBED'); old.event(); old.status('CHANNEL_ERROR'); old.status('TIMED_OUT');
  t.mock.timers.tick(1000); await Promise.resolve(); await Promise.resolve();
  assert.equal(f.channels.length, 2); assert.deepEqual(f.removed, [old]);
  const before = updates.length; old.event(); assert.equal(updates.length, before);
  f.channels[1].status('SUBSCRIBED'); assert.equal(updates.length, before + 1);
  assert.deepEqual(states, [true, false, false, true]); stop();
});
test('unmount cancels reconnect and ignores stale events', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const f = fixture(); let updates = 0;
  const stop = watchCollaborationSignals(f.client, 'user', () => updates++);
  f.channels[0].status('CLOSED'); stop(); t.mock.timers.tick(60000); await Promise.resolve();
  f.channels[0].event(); assert.equal(f.channels.length, 1); assert.equal(updates, 0);
});
