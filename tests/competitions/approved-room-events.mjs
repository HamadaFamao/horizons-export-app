import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {installIdentitySource} from '../../server/security/local-candidate/install-identity.mjs';
import {installApprovedGiftActivity} from '../../server/security/local-candidate/install-approved-gift-activity.mjs';
import {installApprovedRoomEvents} from '../../server/security/local-candidate/install-approved-room-events.mjs';
import {realtimeProvider} from './realtime-provider.mjs';
const require=createRequire(import.meta.url),{RealtimeClient}=require('@supabase/realtime-js'),WS=require('ws');
const out='docs/competitions/evidence/room-events-2026-10-13';fs.mkdirSync(out,{recursive:true});
const results=[],clients=[];let f,rt,failed,preservation;
const until=async(fn,label)=>{const end=Date.now()+20000;while(Date.now()<end){if(await fn())return;await delay(100);}throw Error('Timed out '+label);};
let renew=async()=>{};
const check=async(name,fn)=>{console.log('CHECK '+name);try{if(name!=='local advisors')await renew();await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
try{
 console.log('Booting actual local providers');
 f=await fullAuthFixture({a11FullComposition:true,a11AdvisorFixes:true,viewDisclosureFixes:true,realtimeProvider:true});
 await installIdentitySource(f.db);await installApprovedGiftActivity(f.db);preservation=await installApprovedRoomEvents(f.db);
 const q=(s,p)=>f.db.pool.query(s,p),admin=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}finally{await c.query('rollback');c.release();}};
 const roomId=randomUUID(),other=randomUUID(),sessions={};
 await admin("update profiles set avatar_url='/branding/logo-primary.png',settings=jsonb_build_object('profileVisibility','public','blurPhotosForNonMatches',false)");
 await admin("insert into live_rooms(id,owner_user_id,title,status,visibility,is_locked,lock_pin,lock_expires_at,max_mics,avatar_url) values($1,$2,'LOCAL ROOM — trusted events','active','public',true,'9327',clock_timestamp()+interval '1 day',4,'/branding/logo-primary.png')",[roomId,f.users.owner.id]);
 await admin("insert into live_rooms(id,owner_user_id,title,status,visibility,max_mics,avatar_url) values($1,$2,'Other local room','active','public',4,'/branding/logo-primary.png')",[other,f.users.expiry.id]);
 await admin('update wallets set coins=2000000');
 rt=await realtimeProvider(f);
 await admin("alter publication supabase_realtime add table public.approved_room_events");
 await admin("create policy approved_room_join on realtime.messages for select to authenticated using(extension='broadcast' and realtime.topic() like 'approved_room_v1:%' and famo_activity.session_ok())");
 for(const name of Object.keys(f.users)){const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);sessions[name]=r.data;}
 const rest=async(path,name='viewer',body,method)=>{const r=await fetch(f.restURL+path,{method:method||(body?'POST':'GET'),headers:{...(name?{Authorization:'Bearer '+sessions[name].access_token}:{}),'Content-Type':'application/json',Prefer:'return=representation'},body:body?JSON.stringify(body):undefined});const text=await r.text();return {status:r.status,data:text?JSON.parse(text):null};};
 const rpc=(name,args,actor='viewer')=>rest('/rpc/'+name,actor,args);
 renew=async()=>{for(const [name,s] of Object.entries(sessions)){const claims=JSON.parse(Buffer.from(s.access_token.split('.')[1],'base64url'));if(claims.exp-Date.now()/1000>50)continue;const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:s.refresh_token}});assert.equal(r.status,200);sessions[name]=r.data;for(const c of clients.filter(c=>c.testName===name))await c.setAuth(r.data.access_token);}};
 await until(async()=>(await rpc('approved_room_access',{p_room_id:roomId})).status===200,'schema cache');
 for(const name of ['viewer','editor'])assert.equal((await rpc('join_live_room',{p_room_id:roomId,p_pin:'9327'},name)).data.success,true);
 const subscribe=async(name)=>{class T extends WS{constructor(url,protocols){super(url,protocols,{headers:{host:rt.host}});}}
  const client=new RealtimeClient(rt.url.replace('http:','ws:')+'/socket',{params:{apikey:rt.anonKey},transport:T,timeout:30000});clients.push(client);client.testName=name;await client.setAuth(sessions[name].access_token);
  const received=[],system=[],channel=client.channel('approved_room_v1:'+roomId,{config:{private:true,broadcast:{self:true,ack:true}}});
  channel.on('system',{},p=>{system.push(p);console.log('SYSTEM '+name,JSON.stringify(p));});
  channel.on('postgres_changes',{event:'INSERT',schema:'public',table:'approved_room_events'},p=>received.push(p));
  const status=await new Promise(r=>channel.subscribe(s=>{if(['SUBSCRIBED','CHANNEL_ERROR','TIMED_OUT'].includes(s))r(s);}));
  assert.equal(status,'SUBSCRIBED');await until(()=>system.some(p=>p.status==='ok'),'CDC system readiness');return {channel,received,client};
 };
 const read=(actor='viewer')=>rpc('read_approved_room_events',{p_room_id:roomId},actor);
 let member,outsider;
 await check('real private CDC gives admitted members opaque notifications only',async()=>{
  member=await subscribe('viewer');outsider=await subscribe('ordinary');
  await admin("update live_rooms set title='Trusted changed title' where id=$1",[roomId]);

  await until(()=>member.received.length>0,'room CDC');await delay(500);assert.equal(outsider.received.length,0);
  assert.deepEqual(Object.keys(member.received.at(-1).new).sort(),['id','recorded_at']);
  assert.equal((await read()).status,200);assert.equal((await read('ordinary')).status,403);
 });
 await check('non-admitted clients cannot read source rows or forge server notifications',async()=>{
  for(const table of ['live_room_participants','live_room_mic_seats','live_room_roles','room_songs','room_spin_sessions','room_music_state']){
   const r=await rest('/'+table+'?room_id=eq.'+roomId,'ordinary');assert.equal(r.status,200,JSON.stringify(r));assert.deepEqual(r.data,[],table);
  }
  assert.ok((await rest('/approved_room_events','viewer',{id:randomUUID()})).status>=400);
  assert.ok((await rpc('approved_room_command',{p_room_id:roomId,p_request_id:randomUUID(),p_kind:'pk_score_updated',p_data:{score_a:999999}})).status>=400);
  const count=member.received.length;await member.channel.send({type:'broadcast',event:'kick',payload:{user_id:f.users.owner.id}});
  await delay(400);assert.equal(member.received.length,count);
 });
 await check('music authority derives actor and song; replay is stable; conflicting key rejected',async()=>{
  const song=(await admin("insert into room_songs(room_id,uploaded_by,title,file_url,sort_order) values($1,$2,'Local song','/local-song.ogg',0) returning id",[roomId,f.users.owner.id])).rows[0].id;
  const args={p_room_id:roomId,p_request_id:randomUUID(),p_kind:'music_playing',p_data:{action:'play',song_id:song,started_by:f.users.ordinary.id}};
  assert.equal((await rpc('approved_room_command',args)).status,403);
  const r=await rpc('approved_room_command',args,'owner');assert.equal(r.status,200,JSON.stringify(r));
  const count=(await q('select count(*)::int n from approved_room_events')).rows[0].n;
  assert.deepEqual((await rpc('approved_room_command',args,'owner')).data,r.data);
  assert.equal((await q('select count(*)::int n from approved_room_events')).rows[0].n,count);
  assert.ok((await rpc('approved_room_command',{...args,p_data:{action:'stop'}},'owner')).status>=400);
  assert.equal((await rest('/room_music_state?room_id=eq.'+roomId)).data[0].started_by,f.users.owner.id);
  assert.ok((await rpc('approved_room_command',{...args,p_request_id:randomUUID(),p_room_id:other},'owner')).status>=400);
 });
 await check('emoji derives actor, validates installed catalog and rate limits; rollback emits nothing',async()=>{
  const r=await rpc('approved_room_command',{p_room_id:roomId,p_request_id:randomUUID(),p_kind:'room_emoji',p_data:{emoji_id:'smile',user_id:f.users.owner.id,is_on_seat:true}});
  assert.equal(r.status,200,JSON.stringify(r));const e=(await read()).data.find(x=>x.id===r.data.event_id);assert.equal(e.command.user_id,f.users.viewer.id);assert.equal(e.command.is_on_seat,false);
  assert.ok((await rpc('approved_room_command',{p_room_id:roomId,p_request_id:randomUUID(),p_kind:'room_emoji',p_data:{emoji_id:'https://evil.invalid'}})).status>=400);
  const before=(await q('select count(*)::int n from approved_room_events')).rows[0].n;
  await q("begin;set local role postgres;update live_rooms set title='ROLLBACK PRIVATE' where id='"+roomId+"';rollback;");
  assert.equal((await q('select count(*)::int n from approved_room_events')).rows[0].n,before);
  for(let i=0;i<20;i++)await rpc('approved_room_command',{p_room_id:roomId,p_request_id:randomUUID(),p_kind:'room_emoji',p_data:{emoji_id:'smile'}},'editor');
  const limited=await rpc('approved_room_command',{p_room_id:roomId,p_request_id:randomUUID(),p_kind:'room_emoji',p_data:{emoji_id:'smile'}},'editor');assert.ok(limited.status>=400);
 });
 await check('source INSERT UPDATE DELETE all become opaque INSERT; no deleted content or trivia answers',async()=>{
  const id=(await admin("insert into room_songs(room_id,uploaded_by,title,file_url) values($1,$2,'DELETE SECRET','/synthetic') returning id",[roomId,f.users.owner.id])).rows[0].id;
  await admin("update room_songs set title='UPDATED PRIVATE' where id=$1",[id]);await admin('delete from room_songs where id=$1',[id]);
  const rows=(await read()).data.filter(e=>e.source==='room_songs'&&e.row_key.id===id);
  assert.deepEqual(rows.map(e=>e.operation).sort(),['DELETE','INSERT','UPDATE']);assert.ok(!JSON.stringify(rows).includes('PRIVATE'));assert.ok(!JSON.stringify(rows).includes('SECRET'));
 });
 await check('chat, mic decisions and Spin results originate in unchanged trusted RPCs',async()=>{
  const msg=await rpc('send_live_room_message',{p_room_id:roomId,p_content_type:'text',p_content:'Server accepted local chat',p_attachment_url:null});
  assert.equal(msg.data.success,true,JSON.stringify(msg));
  const request=await rpc('request_live_room_mic',{p_room_id:roomId,p_note:null});
  assert.equal(request.data.success,true,JSON.stringify(request));
  const decision=await rpc('decide_live_room_mic_request',{p_request_id:request.data.request_id,p_decision:'approve',p_seat_no:1,p_note:null},'owner');
  assert.equal(decision.data.success,true,JSON.stringify(decision));
  assert.equal((await rest('/live_room_mic_seats?room_id=eq.'+roomId+'&seat_no=eq.1')).data[0].user_id,f.users.viewer.id);
  const game=await rpc('create_spin_session',{p_room_id:roomId,p_max_players:4,p_entry_cost:100},'owner');
  assert.equal(game.status,200,JSON.stringify(game));assert.ok(game.data.id);
  for(const name of ['viewer','editor'])assert.equal((await rpc('join_spin_session',{p_session_id:game.data.id,p_user_id:f.users[name].id},name)).data.success,true);
  assert.deepEqual((await rest('/room_spin_players?session_id=eq.'+game.data.id,'ordinary')).data,[]);
  assert.ok((await rest('/room_spin_sessions?id=eq.'+game.data.id,'viewer',{winner_coins:999999},'PATCH')).status>=400);
  const start=await rpc('start_spin_session',{p_session_id:game.data.id},'owner');assert.equal(start.data.success,true,JSON.stringify(start));
  await delay(5200);
  const end=await rpc('finish_spin_session',{p_session_id:game.data.id,p_winner_seat:start.data.winner_seat},'owner');
  assert.equal(end.data.success,true,JSON.stringify(end));
  const rows=(await read()).data;
  for(const source of ['live_room_messages','live_room_mic_requests','live_room_mic_seats','room_spin_sessions','room_spin_players'])assert.ok(rows.some(e=>e.source===source),source);
  assert.equal(JSON.stringify(rows).includes('Server accepted local chat'),false);
 });
 await check('Trivia correctness counts come from accepted answers; options stay private and retries do not inflate',async()=>{
  const session=(await admin('insert into room_trivia_sessions(room_id,created_by,total_questions,entry_cost) values($1,$2,2,0) returning id',[roomId,f.users.owner.id])).rows[0].id;
  for(const n of [1,2])await admin("insert into room_trivia_questions(session_id,question_order,question_text,option_a,option_b,option_c,option_d,correct_answer) values($1,$2,'Local question','Alpha','Beta','Gamma','Delta','A')",[session,n]);
  const joined=await rpc('join_trivia_session',{p_session_id:session,p_user_id:f.users.viewer.id});assert.equal(joined.data.success,true,JSON.stringify(joined));
  for(const n of [1,2]){
   await admin("update room_trivia_sessions set status='active',current_question=$2,question_started_at=clock_timestamp() where id=$1",[session,n]);
   const args={p_session_id:session,p_user_id:f.users.viewer.id,p_question_order:n,p_answer:n===1?'A':'B',p_time_taken_ms:0};
   const r=await rpc('submit_trivia_answer',args);assert.equal(r.data.success,true,JSON.stringify(r));
   assert.equal((await rpc('submit_trivia_answer',args)).data.replayed,true);
  }
  const counts=await rpc('approved_trivia_counts',{p_session_id:session});assert.equal(counts.status,200);
  assert.deepEqual(counts.data,[{user_id:f.users.viewer.id,correct:1,wrong:1}]);
  assert.equal((await rpc('approved_trivia_counts',{p_session_id:session},'ordinary')).status,403);
  assert.ok((await rest('/room_trivia_players?select=answers&session_id=eq.'+session)).status>=400);
  await admin("update room_trivia_sessions set status='finished',finished_at=clock_timestamp() where id=$1",[session]);
 });
 await check('revocation on an open socket stops new events and REST; readmission uses trusted RPC',async()=>{
  await delay(500);await admin('update live_room_participants set left_at=clock_timestamp() where room_id=$1 and user_id=$2',[roomId,f.users.viewer.id]);
  await delay(400);const count=member.received.length;await admin("update live_rooms set welcome_message='After revoke' where id=$1",[roomId]);
  await delay(800);assert.equal(member.received.length,count);assert.equal((await read()).status,403);
  assert.deepEqual((await rest('/room_songs?room_id=eq.'+roomId)).data,[]);
  assert.equal((await rpc('join_live_room',{p_room_id:roomId,p_pin:'9327'})).data.success,true);
  await admin("update live_rooms set welcome_message='Readmitted' where id=$1",[roomId]);await until(()=>member.received.length>count,'readmission');
 });
 await check('room ban on existing socket denies reads, commands and trusted rejoin',async()=>{
  await admin('insert into live_room_bans(room_id,user_id,banned_by,is_active) values($1,$2,$3,true)',[roomId,f.users.viewer.id,f.users.owner.id]);
  await delay(400);const count=member.received.length;await admin("update live_rooms set welcome_message='After ban' where id=$1",[roomId]);await delay(800);
  assert.equal(member.received.length,count);assert.equal((await read()).status,403);
  assert.equal((await rpc('join_live_room',{p_room_id:roomId,p_pin:'9327'})).data.success,false);
  assert.equal((await rpc('approved_room_command',{p_room_id:roomId,p_request_id:randomUUID(),p_kind:'room_emoji',p_data:{emoji_id:'smile'}})).status,403);
  await admin('update live_room_bans set is_active=false,revoked_at=clock_timestamp() where room_id=$1 and user_id=$2',[roomId,f.users.viewer.id]);
  assert.equal((await rpc('join_live_room',{p_room_id:roomId,p_pin:'9327'})).data.success,true);
 });
 await check('full application Room page: actual Auth, CDC, mobile, revoke, ban, refresh and account switch',async()=>{
  const {roomEventsBrowser}=await import('./room-events-browser.mjs');await roomEventsBrowser({f,rt,roomId,admin,renew,rpc});
 });
 await check('local advisors',async()=>{
  const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:5*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  JSON.parse(r.stdout);fs.writeFileSync(out+'/local-advisors.json',r.stdout);
 });
}catch(e){failed=e;console.error(e.stack);if(rt)console.error(await rt.logs());}
finally{
 for(const c of clients){await c.removeAllChannels().catch(()=>{});c.disconnect();}
 if(rt)await rt.stop();if(f)await f.stop();
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,actualProviders:true,preservation,passed:results.filter(r=>r.passed).length,failed:failed?1:0,results},null,2));
}process.exit(failed?1:0);
