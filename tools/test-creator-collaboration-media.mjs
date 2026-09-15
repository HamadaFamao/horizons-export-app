import test from 'node:test';
import assert from 'node:assert/strict';
import {collaborationRoom, collaborationSources, deliverCollaborationJobs} from '../supabase/functions/creator-collaboration/media.mjs';

const session = '00000000-0000-4000-8000-000000000001';
const job = (action, id = action) => ({id, session_id: session, action, identities: ['membership-generation']});
test('media namespace rejects arbitrary Rooms and Family names', () => {
  assert.equal(collaborationRoom(session), `famo-creator-collaboration-${session}`);
  for (const value of ['famo-family-meeting-anything', '../room', '', null]) assert.throws(() => collaborationRoom(value));
});
test('camera/microphone only: no screen sharing or data grant', () => {
  assert.deepEqual(collaborationSources(false), [1, 2]);
  assert.deepEqual(collaborationSources(true), [1]);
});
test('host mute removes microphone publication permission before muting track', async () => {
  const calls=[], ack=[];
  await deliverCollaborationJobs({jobs:[job('mute')],live:async(method,body)=>{calls.push({method,body});return {tracks:[{sid:'mic',source:2},{sid:'cam',source:1}]};},acknowledge:async id=>ack.push(id)});
  assert.deepEqual(calls.map(c=>c.method), ['GetParticipant','UpdateParticipant','MutePublishedTrack','RemoveParticipant']);
  assert.deepEqual(calls[1].body.permission.canPublishSources,[1]);
  assert.equal(calls[2].body.trackSid,'mic');
  assert.equal(calls[2].body.muted,true);
  assert.deepEqual(ack,['mute']);
});
test('failed delivery is never acknowledged; earlier successes remain acknowledged', async () => {
  const ack=[];
  await assert.rejects(()=>deliverCollaborationJobs({jobs:[job('remove','one'),job('end','two')],live:async method=>{if(method==='DeleteRoom')throw Error('offline');},acknowledge:async id=>ack.push(id)}),/offline/);
  assert.deepEqual(ack,['one']);
});
test('end revokes issued tokens then deletes only the collaboration room', async () => {
  const calls=[];
  await deliverCollaborationJobs({jobs:[job('end')],now:()=>100000,live:async(method,body)=>calls.push({method,body}),acknowledge:async()=>{}});
  assert.deepEqual(calls.map(c=>c.method),['RemoveParticipant','DeleteRoom']);
  assert.equal(calls[0].body.revokeTokenTs,130);
  assert.ok(calls.every(c=>c.body.room===collaborationRoom(session)));
});
test('unknown jobs fail closed without a media call or acknowledgement', async () => {
  await assert.rejects(()=>deliverCollaborationJobs({jobs:[job('record')],live:async()=>assert.fail(),acknowledge:async()=>assert.fail()}),/invalid_job/);
});
