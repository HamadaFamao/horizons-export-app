import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageMeeting, meetingError, watchFamilyMeeting } from '../src/lib/familyMeeting.js';

test('only the canonical leader receives meeting management controls', () => {
  for (const role of [undefined,null,'member','moderator','admin']) assert.equal(canManageMeeting({role}),false);
  assert.equal(canManageMeeting({role:'leader'}),true); assert.equal(canManageMeeting(null),false);
});
test('meeting errors give recoverable messages and do not expose raw database errors', () => {
  assert.match(meetingError({message:'meeting_changed'}),/Refresh/);
  assert.match(meetingError({message:'meeting_removed'}),/removed/);
  assert.ok(!meetingError({message:'secret database internals'}).includes('secret'));
  assert.match(meetingError({message:'family_leader_required'},true),/قائد/);
});
function fixture() {
  const listeners = new Map(), pending = [], states = [], calls = [];
  let tick, time = 0, cleared = false;
  const page = { hidden:false,addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n) };
  const view = { addEventListener:page.addEventListener,removeEventListener:page.removeEventListener,setInterval:f=>{tick=f;return 1;},clearInterval:()=>{cleared=true;} };
  const client={rpc:(_,args)=>{calls.push(args);return new Promise(resolve=>pending.push(resolve));}};
  const watcher=watchFamilyMeeting({client,familyId:'f',onState:s=>states.push(s),page,view,now:()=>time});
  return {watcher,page,calls,states,listeners,tick:()=>tick(),advance:n=>{time+=n;},cleared:()=>cleared,async resolve(data,error=null){pending.shift()({data,error}); await new Promise(resolve=>setImmediate(resolve));}};
}
const snapshot={role:'member',meeting:{id:'m'},participants:[],self:{joined:true}};
test('polling uses the active meeting and heartbeat only for joined participants', async () => {
  const f=fixture(); assert.equal(f.calls[0].p_action,'read'); await f.resolve(snapshot);
  f.advance(21000); f.tick(); assert.equal(f.calls[1].p_action,'heartbeat'); assert.equal(f.calls[1].p_meeting_id,'m'); await f.resolve(snapshot);
  f.tick(); assert.equal(f.calls[2].p_action,'read'); await f.resolve({...snapshot,self:{joined:false}});
  f.advance(21000); f.tick(); assert.equal(f.calls[3].p_action,'read'); await f.resolve(snapshot); f.watcher.stop();
});
test('in-flight reads cannot overlap mutations or restore state after unmount', async () => {
  const f=fixture(); const queued=f.watcher.run('join'); assert.equal(f.calls.length,1);
  f.watcher.stop(); const count=f.states.length; await f.resolve(snapshot); assert.equal(await queued,false); assert.equal(f.states.length,count); assert.equal(f.listeners.size,0); assert.equal(f.cleared(),true);
});
test('a click during a background refresh waits for the current meeting ID before sending', async () => {
  const f=fixture(); const join=f.watcher.run('join'); assert.equal(f.calls.length,1);
  await f.resolve(snapshot); assert.equal(f.calls[1].p_action,'join'); assert.equal(f.calls[1].p_meeting_id,'m');
  await f.resolve(snapshot); assert.equal(await join,true); f.watcher.stop();
});
test('an action queued for an older meeting never switches to a replacement meeting', async () => {
  const f=fixture(); await f.resolve(snapshot); f.tick(); const end=f.watcher.run('end');
  await f.resolve({...snapshot,meeting:{id:'replacement'}}); assert.equal(f.calls.at(-1).p_meeting_id,'m');
  await f.resolve(null,{message:'meeting_changed'}); assert.equal(await end,false); f.watcher.stop();
});
test('membership loss clears prior meeting identity and a retry recovers cleanly', async () => {
  const f=fixture(); await f.resolve(snapshot); f.tick(); await f.resolve(null,{message:'family_membership_required'});
  assert.equal(f.states.at(-1).data,null); assert.equal(f.states.at(-1).error.message,'family_membership_required');
  f.tick(); await f.resolve({...snapshot,self:{joined:false}}); assert.equal(f.states.at(-1).error,null); f.watcher.stop();
});
test('hidden waiting tabs pause polling and joined tabs keep their media lease', async () => {
  const f=fixture(); await f.resolve({...snapshot,self:{joined:false}}); f.page.hidden=true; f.tick(); assert.equal(f.calls.length,1);
  f.page.hidden=false; f.listeners.get('visibilitychange')(); assert.equal(f.calls.length,2); await f.resolve(snapshot); f.watcher.stop();
});
