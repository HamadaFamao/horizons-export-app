import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installCompletePackage} from '../../server/competitions/release-candidate/complete-package.mjs';
import {installManagementSession} from '../../server/security/local-candidate/install-management-session.mjs';
import {installIdentityRoomsPackage} from '../../server/security/release-candidate/identity-rooms-package.mjs';
import {fingerprint} from '../../server/competitions/release-candidate/catalog.mjs';
import {workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
const out='docs/competitions/evidence/identity-rooms-package-2026-10-13';fs.mkdirSync(out,{recursive:true});
const manifest=JSON.parse(fs.readFileSync('server/security/release-candidate/identity-rooms-manifest.json'));
const checks=[];let f,failed,preserved;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(e){checks.push({name,passed:false,error:e.message});throw e;}};
try{
 f=await fullAuthFixture({a11FullComposition:true,installCompetition:async db=>{
  await installCompletePackage(db);await installManagementSession(db);const q=(s,p)=>db.pool.query(s,p),before=(await q(workerPredecessorsSQL)).rows;
  await check('remote targets and arbitrary users fail before opening a database connection',async()=>{
   for(const options of [{host:'example.invalid',user:'competition_test'},{host:'127.0.0.1',user:'postgres'}])await assert.rejects(()=>installIdentityRoomsPackage({pool:{options,connect(){throw Error('MUST_NOT_CONNECT');}}}),e=>e.code==='ERR_ASSERTION');
  });
  await check('unexpected predecessor fails before adding identity tables or roles',async()=>{
   await q('create function public.identity_package_drift() returns int language sql as $$select 1$$');
   await assert.rejects(()=>installIdentityRoomsPackage(db),/identity_rooms_predecessor_drift/);
   assert.equal((await q("select to_regnamespace('famo_identity') n")).rows[0].n,null);
   await q('drop function public.identity_package_drift()');assert.equal(await fingerprint({query:q}),manifest.before);
  });
  const wrap=inject=>({pool:{options:db.pool.options,async connect(){const c=await db.pool.connect();return {release:()=>c.release(),query:(s,p)=>inject(c,s,p)};}}});
  await check('interruption after private media but before room installation rolls back all six stages',async()=>{
   const broken=wrap(async(c,s,p)=>{if(typeof s==='string'&&s.includes('create schema famo_identity;')){await c.query(s.split('-- gift_activity\n')[0]);throw Error('injected_mid_package_disconnect');}return c.query(s,p);});
   await assert.rejects(()=>installIdentityRoomsPackage(broken),/injected_mid_package_disconnect/);
   assert.equal(await fingerprint({query:q}),manifest.before);
  });
  await check('lost commit acknowledgement followed by retry retains one exact installed package',async()=>{
   let committed=false;const lost=wrap(async(c,s,p)=>{const r=await c.query(s,p);if(s==='commit'&&!committed){committed=true;throw Error('injected_lost_commit_reply');}return r;});
   await assert.rejects(()=>installIdentityRoomsPackage(lost),/injected_lost_commit_reply/);assert.equal(committed,true);
   assert.equal(await fingerprint({query:q}),manifest.after);assert.deepEqual(await installIdentityRoomsPackage(db),{alreadyInstalled:true});
  });
  await check('retry rejects reference-data drift even when catalog fingerprint is unchanged',async()=>{
   await q("insert into famo_room_stream.emoji_catalog values('unexpected-test-emoji')");
   assert.equal(await fingerprint({query:q}),manifest.after);await assert.rejects(()=>installIdentityRoomsPackage(db),/identity_rooms_emoji_catalog_drift/);
   await q("delete from famo_room_stream.emoji_catalog where id='unexpected-test-emoji'");assert.deepEqual(await installIdentityRoomsPackage(db),{alreadyInstalled:true});
  });
  await check('accepted Gift VIP Staff Admin worker and management functions remain byte-exact',async()=>{
   const after=(await q(workerPredecessorsSQL)).rows;
   for(const prior of before){const now=after.find(n=>n.identity===prior.identity);if(prior.identity==='famo_private.quality_complete(uuid)'){assert.equal(now.acl,prior.acl);assert.equal(now.owner,prior.owner);}else assert.deepEqual(now,prior,prior.identity);}
   preserved=before.length-1;assert.equal(preserved,manifest.existingFunctionsPreserved);
  });
  await check('client roles receive no identity media or cleanup capability and no direct event writes',async()=>{
   for(const role of ['anon','authenticated','service_role'])for(const fn of ['famo_identity.begin_avatar_upload(uuid,uuid,text,text)','famo_identity.claim_media_cleanup()','famo_identity.read_my_avatar_object(uuid)'])assert.equal((await q("select has_function_privilege($1,$2,'EXECUTE') ok",[role,fn])).rows[0].ok,false);
   for(const role of ['anon','authenticated'])for(const table of ['public.approved_gift_activity','public.approved_room_events','public.live_room_gift_events'])assert.equal((await q("select has_table_privilege($1,$2,'INSERT,UPDATE,DELETE,TRUNCATE') or has_any_column_privilege($1,$2,'INSERT,UPDATE') ok",[role,table])).rows[0].ok,false);
   for(const role of ['famo_identity_host','famo_identity_gc']){const r=(await q('select rolcanlogin,rolsuper,rolbypassrls,rolcreaterole from pg_roles where rolname=$1',[role])).rows[0];assert.deepEqual(r,{rolcanlogin:false,rolsuper:false,rolbypassrls:false,rolcreaterole:false});}
  });
 }});
 const admin=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}finally{await c.query('rollback');c.release();}};
 const sessions={},rooms={public:randomUUID(),locked:randomUUID()};
 for(const name of Object.keys(f.users)){const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);sessions[name]=r.data;}
 const rest=async(path,who='viewer',body)=>{const r=await fetch(f.restURL+path,{method:body?'POST':'GET',headers:{...(who?{Authorization:'Bearer '+sessions[who].access_token}:{}),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const text=await r.text();return {status:r.status,data:text?JSON.parse(text):null};};
 const rpc=(name,args,who='viewer')=>rest('/rpc/'+name,who,args);
 await admin("update profiles set avatar_url='/synthetic-profile.png',settings=jsonb_build_object('profileVisibility','public','blurPhotosForNonMatches',false)");
 await admin('update wallets set coins=2000000');await admin('update gift_catalog set cost=5000,show_in_global_ticker=true where id=1');
 for(const [name,id] of Object.entries(rooms)){await admin("insert into live_rooms(id,owner_user_id,title,status,visibility,is_locked,lock_pin,lock_expires_at,max_mics,avatar_url) values($1,$2,$3,'active','public',$4,'9327',clock_timestamp()+interval '1 day',4,'/synthetic-room.png')",[id,f.users[name==='locked'?'expiry':'owner'].id,'Local package '+name,name==='locked']);for(const who of ['viewer','editor']){const r=await rpc('join_live_room',{p_room_id:id,p_pin:name==='locked'?'9327':null},who);assert.equal(r.data.success,true,JSON.stringify(r));}}
 const gift=async(room='public',key=randomUUID())=>{const r=await rpc('send_gift_request',{p_request_id:key,p_operation:'room',p_payload:{p_room_id:rooms[room],p_receiver_id:f.users[room==='locked'?'expiry':'owner'].id,p_gift_id:1,p_quantity:1}},'editor');assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.result.success,true,JSON.stringify(r));return {key,...r.data};};
 await check('actual Gift acceptance and approved public activity coexist; retry retains the original timestamp',async()=>{
  const s=await gift();const accepted=await admin('select r.request_id,g.accepted_at,g.id from famo_gift_acceptance.requests r join famo_gift_acceptance.groups g on g.id=r.group_id where r.request_id=$1',[s.key]);assert.equal(accepted.rowCount,1);assert.ok(accepted.rows[0].accepted_at);
  const events=await admin('select id from public.approved_gift_activity');assert.equal(events.rowCount,1);
  const read=await rpc('read_approved_gift_activity',{p_id:events.rows[0].id},'ordinary');assert.equal(read.status,200);assert.equal(read.data.length,1);assert.equal(read.data[0].sender_avatar,null);assert.equal(read.data[0].sender_name,'User');
  assert.equal((await gift('public',s.key)).replayed,true);assert.deepEqual((await admin('select r.request_id,g.accepted_at,g.id from famo_gift_acceptance.requests r join famo_gift_acceptance.groups g on g.id=r.group_id where r.request_id=$1',[s.key])).rows,accepted.rows);assert.equal((await admin('select id from public.approved_gift_activity')).rowCount,1);
 });
 await check('locked room Gift has a settlement receipt but no global attribution and outsiders cannot read history',async()=>{
  await gift('locked');assert.equal((await admin('select id from public.approved_gift_activity')).rowCount,1);
  assert.deepEqual((await rest('/live_room_gift_events?room_id=eq.'+rooms.locked,'ordinary')).data,[]);
  assert.equal((await rest('/live_room_gift_events?room_id=eq.'+rooms.locked)).data.length,1);
  assert.ok((await rpc('read_approved_room_events',{p_room_id:rooms.locked},'ordinary')).status>=400);
 });
 await check('approved room commands keep server actor, original receipt, and reject conflicting key reuse',async()=>{
  const args={p_room_id:rooms.locked,p_request_id:randomUUID(),p_kind:'room_emoji',p_data:{emoji_id:manifest.emojiIds[0],sender_id:f.users.owner.id}};
  const first=await rpc('approved_room_command',args);assert.equal(first.status,200);assert.equal(first.data.accepted,true);assert.deepEqual((await rpc('approved_room_command',args)).data,first.data);
  assert.ok((await rpc('approved_room_command',{...args,p_data:{emoji_id:manifest.emojiIds[1]}})).status>=400);
  const events=await rpc('read_approved_room_events',{p_room_id:rooms.locked});const found=events.data.find(x=>x.id===first.data.event_id);assert.equal(found.command.sender_id,f.users.viewer.id);
 });
 await check('withdrawn admission blocks existing token reads and room command replay',async()=>{
  await admin('update live_room_participants set left_at=clock_timestamp() where room_id=$1 and user_id=$2',[rooms.locked,f.users.viewer.id]);
  assert.ok((await rpc('read_approved_room_events',{p_room_id:rooms.locked})).status>=400);
  assert.deepEqual((await rest('/live_room_gift_events?room_id=eq.'+rooms.locked)).data,[]);
  assert.ok((await rpc('approved_room_command',{p_room_id:rooms.locked,p_request_id:randomUUID(),p_kind:'room_emoji',p_data:{emoji_id:manifest.emojiIds[0]}})).status>=400);
 });
 await check('rollback removes Gift settlement receipts, global activity and room notifications together',async()=>{
  const counts=async()=> (await admin('select (select count(*) from famo_gift_acceptance.groups)::int gifts,(select count(*) from public.approved_gift_activity)::int activity,(select count(*) from public.approved_room_events)::int rooms')).rows;
  const before=await counts(),c=await f.db.pool.connect();try{await c.query('begin;set local role authenticated');const claims=JSON.parse(Buffer.from(sessions.editor.access_token.split('.')[1],'base64url'));await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(claims)]);await c.query('select send_gift_request($1,$2,$3)',[randomUUID(),'room',{p_room_id:rooms.public,p_receiver_id:f.users.owner.id,p_gift_id:1,p_quantity:1}]);await c.query('rollback');}finally{await c.query('rollback');c.release();}assert.deepEqual(await counts(),before);
 });
 await check('Auth ban and logout deny the existing session without changing the approved read contract',async()=>{
  await admin("update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id=$1",[f.users.editor.id]);assert.ok((await rpc('read_approved_room_events',{p_room_id:rooms.public},'editor')).status>=400);await admin('update auth.users set banned_until=null where id=$1',[f.users.editor.id]);
  assert.equal((await rpc('read_approved_room_events',{p_room_id:rooms.public},'editor')).status,200);
  assert.equal((await f.auth('/logout',{method:'POST',token:sessions.editor.access_token})).status,204);assert.ok((await rpc('read_approved_room_events',{p_room_id:rooms.public},'editor')).status>=400);
 });
}catch(e){failed=e;console.error(e.stack);}finally{fs.writeFileSync(out+'/package-results.json',JSON.stringify({localOnly:true,complete:!failed,setup_error:failed&&!checks.some(x=>!x.passed)?failed.message:null,checks,passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,preserved,manifestSHA:manifest.sha256,provider:f?.evidence,scope:'Actual PostgreSQL/GoTrue/PostgREST composition; no WebSocket delivery claim'},null,2));if(f)await f.stop();}
if(failed)process.exitCode=1;
