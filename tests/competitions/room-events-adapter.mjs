// Presentation ordering only; this client double is NOT authorization evidence.
import assert from 'node:assert/strict';import fs from 'node:fs';import {build} from 'esbuild';import {setTimeout as delay} from 'node:timers/promises';
const bundle=await build({entryPoints:['src/lib/approvedRoomEvents.js'],bundle:true,write:false,platform:'node',format:'esm',define:{'import.meta.env':'{"DEV":true}'}});
const {installLocalRoomEvents,createRoomEventChannel}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
globalThis.location={hostname:'127.0.0.1',origin:'http://127.0.0.1:7000'};
const session=(id,n=1)=>({user:{id},access_token:'a.'+Buffer.from(JSON.stringify({session_id:id,iat:n})).toString('base64url')+'.b'});
const results=[];const check=async(name,fn)=>{await fn();results.push({name,passed:true});console.log('PASS '+name);};
function lab(){
 let auth,access=true,resolveRow;const manifests=[],channels=[],output=[],commands=[];
 const c={supabaseUrl:location.origin,auth:{onAuthStateChange(fn){auth=fn;return{data:{subscription:{unsubscribe(){}}}};},async getSession(){return {data:{session:session('A')}};}},realtime:{async setAuth(){}},
  channel(){const ch={on(t,f,cb){ch.event=cb;return ch;},subscribe(cb){cb('SUBSCRIBED');return ch;}};channels.push(ch);return ch;},async removeChannel(){},
  rpc(name,args){if(name==='read_approved_room_events')return new Promise(r=>manifests.push(r));if(name==='approved_room_access')return Promise.resolve({data:access});if(name==='approved_room_command'){commands.push(args);return Promise.resolve({data:{accepted:true}});}throw Error(name);},
  from(){const q={select(){return q;},eq(){return q;},maybeSingle(){return new Promise(r=>resolveRow=r);}};return q;}
 };installLocalRoomEvents(c);
 const ch=createRoomEventChannel(c,'room').on('postgres_changes',{event:'*',table:'live_rooms'},p=>output.push(p)).subscribe();
 return {c,ch,output,commands,channels,manifests,auth:s=>auth('TOKEN_REFRESHED',s),row:d=>resolveRow({data:d}),deny:()=>access=false,stop:()=>ch.unsubscribe()};
}
const event=id=>({id,source:'live_rooms',row_key:{id:'room'},operation:'UPDATE',recorded_at:new Date().toISOString()});
await check('unregistered production client has no publish or read transport',async()=>{
 const c={rpc(){throw Error('must not call');}};const ch=createRoomEventChannel(c,'room');let state;ch.subscribe(s=>state=s);await delay(0);assert.equal(state,'CHANNEL_ERROR');assert.equal(await ch.send({event:'gift',payload:{event_id:'already-settled'}}),'canonical_source_required');await assert.rejects(ch.send({event:'room_emoji'}),/unavailable/);
});
await check('forged semantic state is ignored; only specific presentation commands call the server',async()=>{
 const t=lab();try{assert.equal(await t.ch.send({event:'kick',payload:{user_id:'victim'}}),'canonical_source_required');assert.equal(t.commands.length,0);await t.ch.send({event:'room_emoji',payload:{emoji_id:'smile',user_id:'spoof'}});assert.equal(t.commands[0].p_data.user_id,undefined);}finally{t.stop();}
});
await check('revocation after manifest but before hydration prevents rendering',async()=>{
 const t=lab();try{await delay(0);t.manifests.shift()({data:[event('1')]});await delay(0);t.deny();t.row({id:'room',title:'PRIVATE'});await delay(0);assert.deepEqual(t.output,[]);}finally{t.stop();}
});
await check('account switch retires a delayed canonical read',async()=>{
 const t=lab();try{await delay(0);t.manifests.shift()({data:[event('1')]});await delay(0);t.auth(session('B'));t.row({id:'room',title:'OLD ACCOUNT'});await delay(0);assert.deepEqual(t.output,[]);}finally{t.stop();}
});
await check('same session refresh drops old response and reconciliation renders current state once',async()=>{
 const t=lab();try{await delay(0);const old=t.manifests.shift();t.auth(session('A',2));old({data:[event('1')]});await delay(0);t.manifests.shift()({data:[event('1')]});await delay(0);t.row({id:'room',title:'CURRENT'});await delay(0);assert.equal(t.output.length,1);t.channels.at(-1).event({new:{title:'FORGED'}});await delay(0);t.manifests.shift()({data:[event('1')]});await delay(0);assert.equal(t.output.length,1);}finally{t.stop();}
});
await check('unmount removes consumer before delayed response; no old payload renders',async()=>{
 const t=lab();await delay(0);const resolve=t.manifests.shift();t.stop();resolve({data:[event('late')]});await delay(0);assert.deepEqual(t.output,[]);
});
const {roomGameResult}=await import('../../src/lib/roomGameResult.js');
await check('canonical finished results retain team prize semantics and stable session identity',async()=>{
 const row={id:'session',status:'finished',winner_id:null,team_mode:true,winner_team:'A',winner_coins:180,finished_at:'2026-10-13T00:00:00Z'};
 const result=roomGameResult('ludo',row);assert.equal(result.game_type,'ludo_team');assert.equal(result.per_player_prize,180);assert.equal(result.id,'ludo_result_session');
 assert.deepEqual(roomGameResult('ludo',row),result);assert.equal(roomGameResult('spin',row),null);assert.equal(roomGameResult('ludo',{...row,status:'playing'}),null);
});
await check('approved-only capability skips unsupported public joins while preserving Family reconciliation',async()=>{
 const {watchCurrentFamily}=await import('../../src/lib/currentFamily.js');
 const {registerApprovedRealtimeOnly}=await import('../../src/lib/realtimeCapabilities.js');
 let joins=0,reads=0,removed=0,tick;
 const channel={on(){return this;},subscribe(){return this;}};
 const client={channel(){joins++;return channel;},removeChannel(){removed++;}};
 const view={addEventListener(){},removeEventListener(){},setInterval(fn){tick=fn;return 1;},clearInterval(){}};
 const page={...view,visibilityState:'visible'};
 const reset=registerApprovedRealtimeOnly(client);
 const stop=watchCurrentFamily({client,userId:'viewer',familyId:null,refresh:()=>reads++,view,page});
 assert.equal(joins,0);tick();assert.equal(reads,1);stop();assert.equal(removed,0);reset();
 watchCurrentFamily({client,userId:'viewer',familyId:null,refresh:()=>reads++,view,page})();
 assert.equal(joins,1);assert.equal(removed,1);
});
fs.mkdirSync('docs/competitions/evidence/room-events-2026-10-13',{recursive:true});fs.writeFileSync('docs/competitions/evidence/room-events-2026-10-13/adapter.json',JSON.stringify({scope:'presentation races only',passed:results.length,results},null,2));
