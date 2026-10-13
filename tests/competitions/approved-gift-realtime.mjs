import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {createRequire} from 'node:module';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installApprovedGiftActivity} from '../../server/security/local-candidate/install-approved-gift-activity.mjs';
import {realtimeProvider} from './realtime-provider.mjs';
const require=createRequire(import.meta.url),{RealtimeClient}=require('@supabase/realtime-js'),WS=require('ws');
const out='docs/competitions/evidence/approved-gift-realtime-2026-10-13';
fs.mkdirSync(out,{recursive:true});
const results=[],clients=[];let f,rt,failed,preservation;
let renew=async()=>{};
const check=async(name,fn)=>{console.log('CHECK '+name);try{await renew();await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
const until=async(fn,label,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(100);}throw Error('Timed out: '+label);};
try{
 console.log('Booting isolated full A11 + actual GoTrue/PostgREST/Realtime');
 f=await fullAuthFixture({a11FullComposition:true,a11AdvisorFixes:true,viewDisclosureFixes:true,realtimeProvider:true});
 await installIdentitySource(f.db);preservation=await installApprovedGiftActivity(f.db);
 const q=(s,p)=>f.db.pool.query(s,p),admin=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}finally{await c.query('rollback');c.release();}},rooms={public:randomUUID(),locked:randomUUID()},sessions={};
 await q(`begin;set local role postgres;
  update profiles set avatar_url='https://synthetic.invalid/avatar',settings=jsonb_build_object('profileVisibility','public','blurPhotosForNonMatches',false);
  update wallets set coins=2000000;
  update gift_catalog set cost=5000,show_in_global_ticker=true,is_room_gift_enabled=true where id=1;
  commit;`);
 for(const [key,id] of Object.entries(rooms)){
  await admin("insert into live_rooms(id,owner_user_id,title,status,visibility,is_locked,max_mics,avatar_url) values($1,$2,$3,'active','public',$4,4,'https://synthetic.invalid/room')",
   [id,f.users[key==='locked'?'expiry':'owner'].id,'Synthetic '+key,key==='locked']);
  for(const n of ['editor','viewer'])await admin('insert into live_room_participants(room_id,user_id,admitted_at) values($1,$2,clock_timestamp())',[id,f.users[n].id]);
 }
 rt=await realtimeProvider(f);console.log('Providers ready');
 for(const n of Object.keys(f.users)){
  const r=await f.auth('/token?grant_type=password',{data:f.credentials[n]});assert.equal(r.status,200);sessions[n]=r.data;
 }
 const rest=async(path,name='editor',body)=>{const r=await fetch(f.restURL+path,{method:body?'POST':'GET',
  headers:{...(name?{Authorization:'Bearer '+sessions[name].access_token}:{}),'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 await until(async()=>(await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:null})).status===200,'PostgREST approved RPC schema reload');
 const send=async(room='public',req=randomUUID(),quantity=1)=>{
  const payload={p_room_id:rooms[room],p_receiver_id:f.users[room==='locked'?'expiry':'owner'].id,p_gift_id:1,p_message:null,p_quantity:quantity};
  const r=await rest('/rpc/send_gift_request','editor',{p_request_id:req,p_operation:'room',p_payload:payload});
  assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.success,true,JSON.stringify(r));return {request:req,...r.data};
 };
 const subscribe=async(name,{privateChannel=true,topic='approved_gifts_v1',table='live_room_gift_events',filter,token=sessions[name]?.access_token||'bad'}={})=>{
  class Transport extends WS{constructor(url,protocols){super(url,protocols,{headers:{host:rt.host}});this.on('unexpected-response',(_req,res)=>console.log('WS handshake status',res.statusCode));}}
  const client=new RealtimeClient(rt.url.replace('http:','ws:')+'/socket',{params:{apikey:rt.anonKey},transport:Transport,timeout:8000});
  clients.push(client);client.testName=name;await client.setAuth(token);
  const received=[],statuses=[],channel=client.channel(topic,{config:{private:privateChannel,broadcast:{ack:true,self:true}}});
  channel.on('postgres_changes',{event:'INSERT',schema:'public',table,...(filter?{filter}:{})},p=>received.push(p));
  channel.on('broadcast',{event:'forged'},p=>received.push(p));
  const status=await new Promise(resolve=>{channel.subscribe((s,e)=>{statuses.push({status:s,error:e?.message||e?.toString?.()});if(['SUBSCRIBED','CHANNEL_ERROR','TIMED_OUT'].includes(s))resolve(s);});});
  return {client,channel,received,status,statuses,name};
 };
 renew=async()=>{for(const [name,s] of Object.entries(sessions)){const claims=JSON.parse(Buffer.from(s.access_token.split('.')[1],'base64url'));if(claims.exp-Date.now()/1000>40)continue;const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:s.refresh_token}});assert.equal(r.status,200);sessions[name]=r.data;for(const c of clients.filter(c=>c.testName===name))await c.setAuth(r.data.access_token);}};
 let admitted,outsider,globalFeed;
 await check('real provider admits authenticated CDC and rejects public/legacy topic downgrades',async()=>{
  admitted=await subscribe('viewer',{filter:'room_id=eq.'+rooms.locked});assert.equal(admitted.status,'SUBSCRIBED',JSON.stringify(admitted.statuses));
  outsider=await subscribe('ordinary',{filter:'room_id=eq.'+rooms.locked});assert.equal(outsider.status,'SUBSCRIBED');
  globalFeed=await subscribe('ordinary',{table:'approved_gift_activity'});assert.equal(globalFeed.status,'SUBSCRIBED');
  assert.notEqual((await subscribe('ordinary',{privateChannel:false,topic:'lr_'+rooms.locked})).status,'SUBSCRIBED');
  assert.notEqual((await subscribe('ordinary',{topic:'lr_'+rooms.locked})).status,'SUBSCRIBED');
 });
 await check('locked room event reaches admitted member; non-admitted websocket and REST see no event',async()=>{
  const s=await send('locked');await until(()=>admitted.received.some(p=>String(p.new.id)===String(s.result.event_id)),'admitted locked Gift');
  await delay(1000);assert.equal(outsider.received.length,0);assert.equal(globalFeed.received.length,0);
  assert.deepEqual((await rest('/live_room_gift_events?room_id=eq.'+rooms.locked,'ordinary')).data,[]);
  assert.equal((await q('select count(*)::int n from approved_gift_activity')).rows[0].n,0);
 });
 await check('trusted public success produces one opaque notification and privacy-safe server DTO',async()=>{
  const s=await send();await until(()=>globalFeed.received.length>0,'Global trusted Gift');
  const row=globalFeed.received.at(-1).new;assert.deepEqual(Object.keys(row).sort(),['id','recorded_at']);
  const r=await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:row.id});assert.equal(r.status,200);
  assert.equal(r.data.length,1);assert.equal(r.data[0].source,'server-approved-gift-v1');assert.equal(r.data[0].sender_name,'User');
  assert.equal(r.data[0].sender_avatar,null);assert.equal(r.data[0].room_id,rooms.public);
  const before=globalFeed.received.length;const replay=await send('public',s.request);assert.equal(replay.replayed,true);
  await delay(800);assert.equal(globalFeed.received.length,before);
 });
 await check('admission revocation is enforced on an already-connected subscription',async()=>{
  const before=admitted.received.length;await admin('update live_room_participants set left_at=clock_timestamp() where room_id=$1 and user_id=$2',[rooms.locked,f.users.viewer.id]);
  await send('locked');await delay(1200);assert.equal(admitted.received.length,before);assert.equal(outsider.received.length,0);
 });
 await check('rollback and failed settlement publish no Global notification',async()=>{
  const before=(await q('select count(*)::int n from approved_gift_activity')).rows[0].n;
  const c=await f.db.pool.connect();try{
   await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(JSON.parse(Buffer.from(sessions.editor.access_token.split('.')[1],'base64url')))]);
   await c.query('select send_gift_request($1,$2,$3)',[randomUUID(),'room',{p_room_id:rooms.public,p_receiver_id:f.users.owner.id,p_gift_id:1,p_quantity:1}]);
   await c.query('rollback');
  }finally{await c.query('rollback');c.release();}
  const r=await rest('/rpc/send_gift_request','editor',{p_request_id:randomUUID(),p_operation:'room',p_payload:{p_room_id:rooms.public,p_receiver_id:f.users.owner.id,p_gift_id:1,p_quantity:9999}});
  assert.ok(r.status>=400);assert.equal((await q('select count(*)::int n from approved_gift_activity')).rows[0].n,before);
 });

 await check('clients cannot insert approved events, call capture, or forge a private/public Broadcast',async()=>{
  const c=await f.db.pool.connect();try{await c.query('begin;set local role authenticated');await assert.rejects(c.query('select famo_activity.capture()'),e=>e.code==='42501');}finally{await c.query('rollback');c.release();}
  const written=await rest('/approved_gift_activity','ordinary',{id:randomUUID()});assert.ok(written.status>=400);
  assert.ok((await rest('/rpc/read_approved_gift_activity',null,{p_id:null})).status>=400);
  const before=outsider.received.length;
  await outsider.channel.send({type:'broadcast',event:'forged',payload:{sender_name:'FORGED_PRIVATE'}});
  for(const privateValue of [true,false]){
   const r=await fetch(rt.url+'/api/broadcast',{method:'POST',headers:{Host:rt.host,Authorization:'Bearer '+sessions.ordinary.access_token,'Content-Type':'application/json'},
    body:JSON.stringify({messages:[{topic:'approved_gifts_v1',event:'forged',payload:{sender_name:'FORGED_HTTP'},private:privateValue}]})});
   assert.ok(r.status>=400,'client HTTP Broadcast must be rejected: '+r.status);
  }
  await delay(600);assert.equal(outsider.received.length,before);
 });
 await check('current room lock hides old approved DTO; unlocking never promotes a private Gift',async()=>{
  await send();const id=(await q('select id from approved_gift_activity order by recorded_at desc limit 1')).rows[0].id;
  assert.equal((await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:id})).data.length,1);
  await admin('update live_rooms set is_locked=true where id=$1',[rooms.public]);
  assert.deepEqual((await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:id})).data,[]);
  const before=(await q('select count(*)::int n from approved_gift_activity')).rows[0].n;
  await send();await admin('update live_rooms set is_locked=false where id=$1',[rooms.public]);
  assert.equal((await q('select count(*)::int n from approved_gift_activity')).rows[0].n,before);
 });
 await check('active room ban stops events for a previously admitted open socket',async()=>{
  await admin('update live_room_participants set left_at=null,admitted_at=clock_timestamp() where room_id=$1 and user_id=$2',[rooms.locked,f.users.viewer.id]);
  await send('locked');const before=admitted.received.length;await until(()=>admitted.received.length>before,'readmission event');
  await admin('insert into live_room_bans(room_id,user_id,banned_by,is_active,banned_until) values($1,$2,$3,true,null)',[rooms.locked,f.users.viewer.id,f.users.expiry.id]);
  const count=admitted.received.length;await send('locked');await delay(700);assert.equal(admitted.received.length,count);
 });
 await check('blocking and account deletion state suppress Global delivery and current reads',async()=>{
  await admin('insert into blocks(blocker,blocked) values($1,$2)',[f.users.ordinary.id,f.users.editor.id]);
  const count=globalFeed.received.length;await send();await delay(700);assert.equal(globalFeed.received.length,count);
  assert.deepEqual((await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:null})).data,[]);
  await admin('delete from blocks where blocker=$1 and blocked=$2',[f.users.ordinary.id,f.users.editor.id]);
  await send();const id=(await q('select id from approved_gift_activity order by recorded_at desc limit 1')).rows[0].id;
  // Provider-owned account lifecycle state, synthetic fixture only; source reader must fail closed.
  await admin('update auth.users set deleted_at=clock_timestamp() where id=$1',[f.users.editor.id]);
  assert.deepEqual((await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:id})).data,[]);
  await admin('update auth.users set deleted_at=null where id=$1',[f.users.editor.id]);
 });
 await check('accepted identity privacy resolves names; private image URLs never enter the DTO',async()=>{
  await admin("insert into famo_identity.visibility(user_id,audience,display) values($1,'everyone','full'),($2,'everyone','full') on conflict(user_id) do update set audience='everyone',display='full'",[f.users.editor.id,f.users.owner.id]);
  await send();const id=(await q('select id from approved_gift_activity order by recorded_at desc limit 1')).rows[0].id;
  const r=await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:id});assert.equal(r.data[0].sender_name,'Local Auth editor');
  assert.equal(r.data[0].receiver_name,'Local Auth owner');assert.equal(r.data[0].sender_avatar,null);
  await admin("update famo_identity.visibility set display='hidden' where user_id=$1",[f.users.editor.id]);
  assert.equal((await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:id})).data[0].sender_name,'User');
 });
 await check('catalog revocation and non-approved Gifts cannot produce eligible Global activity',async()=>{
  await admin('update gift_catalog set show_in_global_ticker=false where id=1');
  const before=(await q('select count(*)::int n from approved_gift_activity')).rows[0].n;
  await send();assert.equal((await q('select count(*)::int n from approved_gift_activity')).rows[0].n,before);
  assert.deepEqual((await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:null})).data,[]);
  await admin('update gift_catalog set show_in_global_ticker=true where id=1');
 });
 await check('token refresh and reconnect retain server enforcement; request replay does not duplicate',async()=>{
  const rotated=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:sessions.ordinary.refresh_token}});
  assert.equal(rotated.status,200);sessions.ordinary=rotated.data;
  await globalFeed.client.setAuth(rotated.data.access_token);
  const start=globalFeed.received.length,s=await send();await until(()=>globalFeed.received.length>start,'refreshed socket');
  await globalFeed.client.removeAllChannels();globalFeed.client.disconnect();
  globalFeed=await subscribe('ordinary',{table:'approved_gift_activity'});assert.equal(globalFeed.status,'SUBSCRIBED');
  const replay=await send('public',s.request);assert.equal(replay.replayed,true);await delay(600);assert.equal(globalFeed.received.length,0);
  await send();await until(()=>globalFeed.received.length>0,'reconnected socket');
 });
 await check('logout invalidates reads and delivery even when the old JWT and socket remain',async()=>{
  assert.equal((await f.auth('/logout',{token:sessions.ordinary.access_token,method:'POST'})).status,204);
  const before=globalFeed.received.length;await send();await delay(700);assert.equal(globalFeed.received.length,before);
  assert.ok((await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:null})).status>=400);
  const login=await f.auth('/token?grant_type=password',{data:f.credentials.ordinary});assert.equal(login.status,200);sessions.ordinary=login.data;
 });
 await check('anonymous and tampered JWTs cannot join the private CDC channel',async()=>{
  assert.notEqual((await subscribe('guest',{token:rt.anonKey})).status,'SUBSCRIBED');
  const t=sessions.ordinary.access_token.split('.');const claims=JSON.parse(Buffer.from(t[1],'base64url'));claims.sub=f.users.owner.id;t[1]=Buffer.from(JSON.stringify(claims)).toString('base64url');
  assert.notEqual((await subscribe('tampered',{token:t.join('.')})).status,'SUBSCRIBED');
 });

 await check('public Broadcast Gifts use the same trusted source; private Broadcast Gifts stay excluded',async()=>{
  await admin("insert into famo_private.broadcast_config(singleton,classic_public_enabled) values(true,true) on conflict(singleton) do update set classic_public_enabled=true");
  for(const visibility of ['public','private']){
   const host=f.users[visibility==='public'?'owner':'expiry'].id,channel=randomUUID(),bid=randomUUID();
   await admin("insert into famo_private.broadcast_channels(id,owner_id,title,visibility) values($1,$2,'Synthetic channel',$3)",[channel,host,visibility]);
   await admin("insert into famo_private.broadcasts(id,host_id,request_id,title,visibility,state,channel_id,rollout_scope) values($1,$2,$3,'Synthetic broadcast',$4,'live',$5,'classic')",[bid,host,randomUUID(),visibility,channel]);
   await admin("insert into famo_private.broadcast_members(broadcast_id,user_id,role,admitted,joined_at) values($1,$2,'viewer',true,clock_timestamp())",[bid,f.users.editor.id]);
   if(visibility==='private')await admin('insert into famo_private.broadcast_access(broadcast_id,user_id) values($1,$2)',[bid,f.users.editor.id]);
   const req=randomUUID(),payload={p_broadcast_id:bid,p_receiver_id:host,p_gift_id:1,p_quantity:1};
   const r=await rest('/rpc/send_gift_request','editor',{p_request_id:req,p_operation:'broadcast',p_payload:payload});
   assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.success,true);
   const p=(await q('select id from famo_activity.provenance where broadcast_id=$1',[bid])).rows;
   assert.equal(p.length,visibility==='public'?1:0);
   if(p.length){const dto=await rest('/rpc/read_approved_gift_activity','ordinary',{p_id:p[0].id});assert.equal(dto.data[0].broadcast_id,bid);assert.equal(dto.data[0].room_id,null);}
  }
 });

 await check('real browser Global adapter at 320, 390 and 1280 clears on logout',async()=>{
  const {approvedGiftBrowser}=await import('./approved-gift-browser.mjs');await approvedGiftBrowser({f,rt,send});
 });

 await check('local security and performance advisors complete on the final composition',async()=>{
  const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  JSON.parse(r.stdout);fs.writeFileSync(out+'/local-advisors.json',r.stdout);
 });
 console.log('Provider and browser tests complete');
}catch(e){failed=e;console.error(e.stack);if(rt)console.error(await rt.logs());}
finally{
 for(const c of clients)await c.removeAllChannels().catch(()=>{});for(const c of clients)c.disconnect();
 if(rt)await rt.stop();if(f)await f.stop();
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,realData:false,provider:'actual Supabase Realtime + GoTrue + PostgREST',images:{realtime:rt?.image,...f?.evidence.images},preservation,passed:results.filter(r=>r.passed).length,failed:failed?1:0,results},null,2));
}
// All task-owned containers and pools were stopped before ending this standalone CLI.
// The installed SDK can retain a reconnect fallback timer after a denied channel.
process.exit(failed?1:0);
