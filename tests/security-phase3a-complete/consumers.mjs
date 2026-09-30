import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import assert from 'node:assert/strict';import {pathToFileURL,fileURLToPath} from 'node:url';import {createRequire} from 'node:module';
const repo=process.env.SECURITY_SOURCE_DIR||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(path.join(repo,'package.json')),esbuild=require('esbuild');
const {admitVoiceRoom,publicVoiceRoomFields,VOICE_ROOM_PUBLIC_FIELDS}=await import(pathToFileURL(path.join(repo,'src/lib/voiceRoomAdmission.js')));
let passed=0;const test=async(n,f)=>{await f();passed++;console.log('PASS '+n);};
const rpcMock=replies=>{const calls=[];return{calls,rpc:async(name,args)=>{calls.push({name,args});if(!replies.length)throw Error('Unexpected RPC');return replies.shift();}};};
await test('candidate PIN goes only to authoritative join',async()=>{const c=rpcMock([{data:{success:true}}]);await admitVoiceRoom(c,'room','1234');assert.deepEqual(c.calls,[{name:'join_live_room',args:{p_room_id:'room',p_pin:'1234'}}]);});
await test('resume requires strict admission and successful heartbeat',async()=>{const c=rpcMock([{data:true},{data:{success:true}}]);await admitVoiceRoom(c,'room');assert.deepEqual(c.calls.map(x=>x.name),['room_admission_access','touch_live_room_presence']);});
await test('nonadmitted actor goes through server join',async()=>{const c=rpcMock([{data:false},{data:{success:false,error:'Room is locked. Please enter PIN.'}}]);assert.equal((await admitVoiceRoom(c,'room')).data.success,false);assert.equal(c.calls.at(-1).args.p_pin,null);});
await test('failed heartbeat cannot manufacture admission',async()=>{const c=rpcMock([{data:true},{data:{success:false}},{data:{success:false}}]);assert.equal((await admitVoiceRoom(c,'room')).data.success,false);assert.equal(c.calls.at(-1).name,'join_live_room');});
await test('realtime hydration drops secrets and arbitrary metadata',async()=>{assert.deepEqual(publicVoiceRoomFields({id:'r',title:'room',lock_pin:'1234',pin_hash:'secret',metadata:{admin:true},unexpected:true}),{id:'r',title:'room'});});
for(const name of ['LiveRoomPage','LandingPage']){
 const s=fs.readFileSync(path.join(repo,'src/pages',name+'.jsx'),'utf8');
 await test(name+' hydrates only explicit safe view',async()=>{assert.ok(s.includes('.from("voice_rooms_public")'));assert.ok(!/lock_pin|pin_hash/.test(s));});
 const a=s.indexOf('const ensureJoinedToRoom = async '),b=s.indexOf('  const touchPresence',a);
 const fn=s.slice(a+'const ensureJoinedToRoom = '.length,b).trim().replace(/;$/,'');
 function joinContext(reply){
  const state={};const c={roomId:'room',user:{id:'actor'},supabase:{},admitVoiceRoom:async()=>reply,
   setIsJoinedToRoom:x=>state.joined=x,setAdmittedContext:x=>state.admitted=x,
   setShowJoinPinModal:x=>state.modal=x,setJoinPinInput:x=>state.input=x,setJoinPinError:x=>state.pinError=x,
   setErr:x=>state.error=x,loadActiveParticipants:async()=>{},cleanupStaleMicSeats:async()=>{}};
  return {state,join:vm.runInNewContext('('+fn+')',c)};
 }
 await test(name+' success opens only matching actor/room context',async()=>{const c=joinContext({data:{success:true}});assert.equal(await c.join(),true);assert.equal(c.state.admitted,'room:actor');});
 await test(name+' denial clears local admission',async()=>{const c=joinContext({data:{success:false,error:'Room is unavailable'}});assert.equal(await c.join(),false);assert.equal(c.state.admitted,null);});
 if(name==='LiveRoomPage'){
  await test('PIN failure uses server error, no local comparison',async()=>{const c=joinContext({data:{success:false,error:'Incorrect PIN'}});await c.join('9999');assert.equal(c.state.modal,true);assert.equal(c.state.pinError,'Incorrect PIN');});
  await test('no PIN opens modal only after server requests it',async()=>{const c=joinContext({data:{success:false,error:'Room is locked. Please enter PIN.'}});await c.join();assert.equal(c.state.modal,true);assert.equal(c.state.pinError,'');});
  await test('ban failure is not disguised as PIN failure',async()=>{const c=joinContext({data:{success:false,error:'You are banned'}});await c.join();assert.equal(c.state.modal,false);assert.equal(c.state.error,'You are banned');});
 }
 const e=s.indexOf('if (!roomId || !user?.id || admittedContext'),end=s.indexOf('}, [roomId, user?.id, admittedContext]);',e);
 const effect=s.slice(e,end);
 for(const admitted of [null,'other:actor','room:other','room:actor']){
  await test(name+' token effect admission '+admitted,async()=>{
   let starts=0;const c={roomId:'room',user:{id:'actor'},admittedContext:admitted,startVoice:()=>starts++,stopVoice:()=>{},miniRoomActiveRef:{current:false}};
   vm.runInNewContext('(()=>{'+effect+'})()',c);assert.equal(starts,admitted==='room:actor'?1:0);
  });
 }
 const vs=s.indexOf('const startVoice = async '),ve=s.indexOf('  const stopVoice = ',vs);
 const voice=s.slice(vs+'const startVoice = '.length,ve).trim().replace(/;$/,'').replace('import.meta.env.VITE_LIVEKIT_URL',"'wss://fixture.invalid'");
 await test(name+' late token after cancellation never connects',async()=>{
  let resolve,connects=0;const attempt={current:0},c={roomId:'room',user:{id:'actor'},voiceAttemptRef:attempt,livekitRoomRef:{current:null},
   supabase:{functions:{invoke:()=>new Promise(r=>resolve=r)}},setVoiceError:()=>{},setVoiceStatus:()=>{},console:{error:()=>{}},connectVoice:async()=>{connects++;return{};}};
  const start=vm.runInNewContext('('+voice+')',c);const pending=start();attempt.current++;resolve({data:{token:'synthetic'}});await pending;assert.equal(connects,0);
 });
 await test(name+' late connection after cancellation is disconnected',async()=>{
  let resolve,disconnected=0;const attempt={current:0},room={current:null};
  const c={roomId:'room',user:{id:'actor'},voiceAttemptRef:attempt,livekitRoomRef:room,supabase:{functions:{invoke:async()=>({data:{token:'synthetic'}})}},
   setVoiceError:()=>{},setVoiceStatus:()=>{},console:{error:()=>{}},connectVoice:()=>new Promise(r=>resolve=r)};
  const start=vm.runInNewContext('('+voice+')',c);const pending=start();await new Promise(r=>setImmediate(r));attempt.current++;resolve({disconnect:()=>disconnected++});await pending;assert.equal(disconnected,1);assert.equal(room.current,null);
 });
}
const edge=fs.readFileSync(path.join(repo,'supabase/functions/livekit-token/index.ts'),'utf8');
const compiled=await esbuild.transform(edge.replace(/^import .*;\r?\n/gm,''),{loader:'ts',target:'es2022'});
async function tokenRequest({allowed=false,accessError=null,actor='actor',user='actor',jwt=true,room='room',authError=null}={}){
 let handler,signed=0;const calls=[];
 class Token{addGrant(g){this.grant=g;} async toJwt(){signed++;return 'synthetic-token';}}
 vm.runInNewContext(compiled.code,{serve:fn=>handler=fn,AccessToken:Token,
  createClient:()=>({auth:{getUser:async()=>({data:{user:actor?{id:actor}:null},error:authError})},rpc:async(name,args)=>{calls.push({name,args});return{data:allowed,error:accessError};}}),
  Deno:{env:{get:()=> 'synthetic'}},Response,console});
 const response=await handler(new Request('https://fixture.invalid',{method:'POST',headers:jwt?{Authorization:'Bearer synthetic'}:{},body:JSON.stringify({room,user})}));
 return{status:response.status,body:await response.json(),signed,calls};
}
await test('Edge TypeScript parses and transpiles',async()=>assert.ok(compiled.code.includes('room_admission_access')));
for(const state of ['outsider','left','removed','banned'])await test('token denied for '+state,async()=>{const r=await tokenRequest();assert.equal(r.status,403);assert.equal(r.signed,0);assert.equal(r.calls[0].name,'room_admission_access');});
await test('admitted actor receives existing grant path',async()=>{const r=await tokenRequest({allowed:true});assert.equal(r.status,200);assert.equal(r.signed,1);});
await test('token predicate error fails closed',async()=>assert.equal((await tokenRequest({allowed:true,accessError:{message:'failure'}})).status,403));
await test('token truthy nonboolean denied',async()=>assert.equal((await tokenRequest({allowed:'true'})).status,403));
await test('JWT actor equality preserved',async()=>{const r=await tokenRequest({allowed:true,user:'other'});assert.equal(r.status,401);assert.equal(r.signed,0);});
await test('missing JWT denied',async()=>assert.equal((await tokenRequest({allowed:true,jwt:false})).status,401));
await test('Family gateway exclusion preserved',async()=>{const r=await tokenRequest({allowed:true,room:'famo-family-meeting-test'});assert.equal(r.status,403);assert.equal(r.signed,0);});
await test('owner UI does not prefill a stored PIN',async()=>{const s=fs.readFileSync(path.join(repo,'src/components/room/RoomModals.jsx'),'utf8');assert.ok(!/lock_pin|pin_hash/.test(s));assert.ok(s.includes('Change PIN (free)'));assert.ok(s.includes('PIN enabled'));});
console.log(JSON.stringify({status:'PASS',passed,physicalMediaTest:false,realTokensRequested:false}));
