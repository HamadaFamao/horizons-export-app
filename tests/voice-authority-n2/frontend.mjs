import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createVoiceSeatCleanupGate} from '../../src/lib/voiceSeatCleanup.js';
let count=0;
async function test(name,fn){await fn();count++;console.log('PASS '+name);}
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
for(const page of ['LiveRoomPage','LandingPage']) {
 const source=fs.readFileSync(new URL('../../src/pages/'+page+'.jsx',import.meta.url),'utf8');
 const gate=createVoiceSeatCleanupGate(),calls=[],client={rpc:async(n,p)=>{calls.push([n,p]);return{data:0,error:null};}};
 const context={seatCleanupGateRef:{current:gate},supabase:client,roomId:'room-a',user:{id:'actor-a'},admitVoiceRoom:async()=>({data:{success:true},error:null}),setIsJoinedToRoom:()=>{},setAdmittedContext:()=>{},setShowJoinPinModal:()=>{},setJoinPinInput:()=>{},setJoinPinError:()=>{},setErr:()=>{},loadActiveParticipants:async()=>{}};
 // Execute the real page's two integration callbacks, not a rewritten admission flow.
 const cleanupSource=source.slice(source.indexOf('  const cleanupStaleMicSeats ='),source.indexOf('  const loadMicSeats ='));
 const admissionSource=source.slice(source.indexOf('  const ensureJoinedToRoom ='),source.indexOf('  const touchPresence ='));
 const callbacks=new Function(...Object.keys(context),cleanupSource+admissionSource+';return {cleanupStaleMicSeats,ensureJoinedToRoom};')(...Object.values(context));
 gate.setContext('room-a','actor-a');
 await test(page+' no cleanup before admission; seat query remains independent',async()=>{await callbacks.cleanupStaleMicSeats();assert.equal(calls.length,0);assert.match(source,/await cleanupStaleMicSeats\(\);\s+let \{ data, error \} = await supabase\s+\.from\("live_room_mic_seats"\)/);});
 await test(page+' real admission callback immediately enables cleanup',async()=>{assert.equal(await callbacks.ensureJoinedToRoom(),true);assert.equal(calls.length,1);assert.deepEqual(calls[0][1],{p_room_id:'room-a'});});
 await test(page+' existing polling closure sees new admission',async()=>{await callbacks.cleanupStaleMicSeats();assert.equal(calls.length,2);});
 await test(page+' leave synchronously suppresses cleanup',async()=>{const leave=source.slice(source.indexOf('  const leaveRoomPresence ='),source.indexOf('  const leaveRoomPresence =')+250);assert.match(leave,/seatCleanupGateRef.current.leave\(roomId, user\?\.id\)/);gate.leave('room-a','actor-a');await callbacks.cleanupStaleMicSeats();assert.equal(calls.length,2);});
 await test(page+' reconnect/re-entry through accepted callback',async()=>{assert.equal(await callbacks.ensureJoinedToRoom(),true);assert.equal(calls.length,3);});
 await test(page+' room change invalidates old callback',async()=>{gate.setContext('room-b','actor-a');await callbacks.cleanupStaleMicSeats();assert.equal(calls.length,3);});
 await test(page+' user change invalidates old callback',async()=>{gate.setContext('room-a','actor-b');await callbacks.cleanupStaleMicSeats();assert.equal(calls.length,3);});
 await test(page+' failed admission never enables cleanup',async()=>{gate.setContext('room-a','actor-a');const failed={...context,admitVoiceRoom:async()=>({error:new Error('denied')})};const cb=new Function(...Object.keys(failed),cleanupSource+admissionSource+';return {cleanupStaleMicSeats,ensureJoinedToRoom};')(...Object.values(failed));assert.equal(await cb.ensureJoinedToRoom(),false);await cb.cleanupStaleMicSeats();assert.equal(calls.length,3);});
}
await test('late admission response cannot restore cleanup after leave or room switch',async()=>{const g=createVoiceSeatCleanupGate();g.setContext('r','u');const ticket=g.begin('r','u');g.leave('r','u');g.accept(ticket);assert.equal(await g.cleanup({rpc:()=>{throw Error('called');}},'r','u'),false);g.setContext('s','u');g.accept(ticket);assert.equal(await g.cleanup({rpc:()=>{throw Error('called');}},'s','u'),false);});
await test('denied cleanup stops repeated polling; ordinary seat load continues',async()=>{const g=createVoiceSeatCleanupGate();g.setContext('r','u');g.accept(g.begin('r','u'));let calls=0,reads=0;const c={rpc:async()=>{calls++;return{error:{code:'42501'}};}};const load=async()=>{await g.cleanup(c,'r','u');reads++;};await load();await load();assert.equal(calls,1);assert.equal(reads,2);});
await test('concurrent polls coalesce without retries',async()=>{const g=createVoiceSeatCleanupGate();g.setContext('r','u');g.accept(g.begin('r','u'));const d=deferred();let calls=0;const c={rpc:()=>{calls++;return d.promise;}};const a=g.cleanup(c,'r','u'),b=g.cleanup(c,'r','u');assert.equal(calls,1);d.resolve({data:0});assert.deepEqual(await Promise.all([a,b]),[true,true]);});
await test('old denied response cannot disable a new admission',async()=>{const g=createVoiceSeatCleanupGate();g.setContext('r','u');g.accept(g.begin('r','u'));const d=deferred(),old=g.cleanup({rpc:()=>d.promise},'r','u');g.leave('r','u');g.accept(g.begin('r','u'));d.resolve({error:{code:'42501'}});await old;assert.equal(await g.cleanup({rpc:async()=>({data:0})},'r','u'),true);});
await test('transport failure resolves safely without internal retry',async()=>{const g=createVoiceSeatCleanupGate();g.setContext('r','u');g.accept(g.begin('r','u'));let n=0;assert.equal(await g.cleanup({rpc:async()=>{n++;throw Error('offline');}},'r','u'),false);assert.equal(n,1);});
console.log('N2 FRONTEND TOTAL '+count+' PASS');
