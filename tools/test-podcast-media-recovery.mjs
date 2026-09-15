import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {EventEmitter} from 'node:events';
import {RoomEvent, Track} from 'livekit-client';
const source = fs.readFileSync('src/hooks/useCollaborationMedia.js', 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export default function', 'function');
const hook = new Function('useEffect', 'useRef', 'useState', 'Room', 'RoomEvent', 'Track', source + '\nreturn useCollaborationMedia();');
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  let state; const rooms = [], cleanup = [];
  class Room extends EventEmitter {
    constructor() { super(); this.localParticipant = {identity: 'test', trackPublications: new Map(), getTrackPublication: () => null}; this.remoteParticipants = new Map(); rooms.push(this); }
    async connect() {this.connected = true;}
    async disconnect() {this.connected = false;}
  }
  const media = hook(fn => cleanup.push(fn()), value => ({current: value}), value => {state = value; return [state, next => {state = typeof next === 'function' ? next(state) : next;}];}, Room, RoomEvent, Track);
  return {media, rooms, get state() {return state;}, dispose: () => cleanup.forEach(fn => fn?.())};
}
test('late failed token request cannot disconnect a newer Podcast connection', async () => {
  const f = fixture(); let reject;
  const old = f.media.connect(() => new Promise((_resolve, fail) => {reject = fail;})); await tick();
  assert.equal(await f.media.connect(async () => ({url: 'test', token: 'test'})), true);
  reject(Error('old request failed')); assert.equal(await old, false);
  assert.equal(f.state.status, 'connected'); assert.equal(f.rooms.at(-1).connected, true); f.dispose();
});
test('overlapping connection starts preserve only the newest attempt', async () => {
  const f = fixture(); const token = async () => ({url: 'test', token: 'test'});
  assert.deepEqual(await Promise.all([f.media.connect(token), f.media.connect(token)]), [false, true]);
  assert.equal(f.rooms.length, 1); assert.equal(f.state.status, 'connected'); f.dispose();
});
test('unmount during slow disconnect prevents a late connection and token request', async () => {
  const f = fixture(); await f.media.connect(async () => ({url: 'test', token: 'test'}));
  let finish, requested = false; f.rooms[0].disconnect = () => new Promise(resolve => {finish = resolve;});
  const next = f.media.connect(async () => {requested = true; return {};}); f.dispose(); finish();
  assert.equal(await next, false); assert.equal(requested, false);
});
