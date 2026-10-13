import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {viewSecurityFixture} from './view-security-fixture.mjs';
import {installViewDisclosureFixes,viewScope,viewSnapshotSQL} from '../../server/security/local-candidate/install-view-disclosure.mjs';
const out='docs/competitions/evidence/view-security-2026-10-13';fs.mkdirSync(out,{recursive:true});
const results=[];let f,failed,installed,afterMatrix,baselineChatReads;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}catch(e){results.push({name,passed:false,error:e.message});throw e;}};
try{
 f=await viewSecurityFixture();const q=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}catch(e){await c.query('rollback');throw e;}finally{c.release();}};
 const read=async(view,name='ordinary',filter='')=>{const r=await f.rest('/'+view+'?select=*'+filter,name);assert.equal(r.status,200,view+' '+name+' '+JSON.stringify(r));return r.data;};
 const deny=async(view,name=null)=>{const r=await f.rest('/'+view+'?select=*',name);assert.ok([401,403].includes(r.status),view+' '+JSON.stringify(r));};
 const ids=f.ids.rooms,uid=n=>f.users[n].id;
 const refresh=async n=>{const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:f.sessions[n].refresh_token}});assert.equal(r.status,200);f.sessions[n]=r.data;};
 const history=['live_room_gift_events','v_live_room_gift_events_full','v_room_top_senders_24h','v_room_top_senders_alltime','v_room_top_receivers_24h','v_room_top_receivers_alltime'];
 const ranks=['v_live_rooms_rank_1h','v_live_rooms_rank_24h','v_rooms_by_gift_activity_24h','v_live_room_mic_seat_earnings'];
 const baselineViews=JSON.parse(fs.readFileSync('docs/competitions/evidence/a11-advisor-2026-10-13/wizard/local-advisors.json')).filter(x=>x.level==='ERROR');
 const baselineResults=[];
 for(const view of new Set(baselineViews.map(x=>x.metadata.name))){
  const rows={};for(const role of [null,'ordinary','owner','editor','viewer'])rows[role??'anon']=await f.rest('/'+view+'?select=*&limit=50',role);
  baselineResults.push({view,rows});
 }
 fs.writeFileSync(out+'/baseline-probe.json',JSON.stringify({localOnly:true,ids:f.ids,users:Object.fromEntries(Object.entries(f.users).map(([k,v])=>[k,v.id])),results:baselineResults},null,2)+'\n');
 await check('baseline proves outsider/anonymous history, contact, banned Family and chat map disclosures',async()=>{
  for(const role of [null,'ordinary']){
   assert.equal((await read('v_live_room_gift_events_full',role)).length,4);
   assert.equal((await read('v_active_recharge_agents_dropdown',role))[0].contact_info,'PRIVATE_CONTACT');
   assert.ok((await read('v_agencies_with_members_count',role)).some(x=>x.ban_reason==='PRIVATE_BAN_REASON'));
   const maps=await read('v_agency_chat_map',role);assert.equal(maps.length,2);assert.ok(maps.some(x=>x.agency_id===f.ids.bannedFamily),'legacy map incorrectly includes another Family of same owner');
  }
  assert.equal((await read('v_active_vip','ordinary')).length,1);
  baselineChatReads=await f.rest('/agency_chats?select=*','editor');
  assert.equal(baselineChatReads.status,403);assert.equal(baselineChatReads.data.code,'42501');assert.equal(baselineChatReads.data.message,'permission denied for table profiles');
 });
 await check('predecessor drift rejects the whole candidate before mutation',async()=>{
  const before=(await q("select relacl::text acl from pg_class where oid='live_room_gift_events'::regclass")).rows;
  await q('alter view public.v_active_vip set(security_barrier=true)');
  await assert.rejects(installViewDisclosureFixes(f.db));
  assert.deepEqual((await q("select relacl::text acl from pg_class where oid='live_room_gift_events'::regclass")).rows,before);
  assert.equal((await q("select count(*)::int n from pg_policy where polname='competition_room_gift_history_admission'")).rows[0].n,0);
  await q('alter view public.v_active_vip reset(security_barrier)');
  installed=await installViewDisclosureFixes(f.db);
 });
 await check('all 26 ERROR views remain callable for their intended roles after hardening',async()=>{
  afterMatrix=[];
  const old=JSON.parse(fs.readFileSync(out+'/baseline-probe.json'));
  for(const {view} of old.results){
   const rows={};for(const role of [null,'ordinary','owner','editor','viewer','expiry'])rows[role??'anon']=await f.rest('/'+view+'?select=*&limit=50',role);
   afterMatrix.push({view,rows});
  }
  fs.writeFileSync(out+'/after-probe.json',JSON.stringify({localOnly:true,ids:f.ids,results:afterMatrix},null,2)+'\n');
  for(const item of afterMatrix)for(const [actor,r] of Object.entries(item.rows)){
   assert.ok([200,401,403].includes(r.status),item.view+' '+actor+' '+JSON.stringify(r));
   if(actor==='editor'&&item.view!=='v_users_admin')assert.equal(r.status,200,item.view+' must remain usable by authorized member '+JSON.stringify(r));
  }
 });
 await check('room history/rankings require actual admission including locked rooms; Staff alone is insufficient',async()=>{
  for(const view of [...history,...ranks]){
   await deny(view);
   assert.equal((await read(view,'ordinary','&room_id=eq.'+ids.locked)).length,0,view);
   assert.equal((await read(view,'owner','&room_id=eq.'+ids.locked)).length,0,'Staff '+view);
   const allowed=await read(view,'editor');
   assert.ok(allowed.some(x=>x.room_id===ids.locked),view+' admitted locked');
   assert.ok(allowed.some(x=>x.room_id===ids.public),view+' admitted public');
   assert.ok(allowed.every(x=>[ids.public,ids.locked].includes(x.room_id)),view+' hidden/archive excluded');
  }
  const detail=(await read('v_live_room_gift_events_full','editor','&room_id=eq.'+ids.locked))[0];
  assert.equal(detail.coins_spent,10);assert.equal(detail.gems_awarded,5);
  assert.ok(detail.sender_name?.startsWith('Synthetic '));assert.ok(detail.gift_name_en);
 });
 await check('departure, ban, visibility and archive revoke history with existing and refreshed sessions',async()=>{
  await q('update live_room_participants set left_at=clock_timestamp() where room_id=$1 and user_id=$2',[ids.locked,uid('editor')]);
  assert.deepEqual(await read('v_room_top_senders_alltime','editor','&room_id=eq.'+ids.locked),[]);
  await refresh('editor');assert.deepEqual(await read('live_room_gift_events','editor','&room_id=eq.'+ids.locked),[]);
  await q('update live_room_participants set left_at=null,admitted_at=clock_timestamp(),is_banned=false,banned_until=null where room_id=$1 and user_id=$2',[ids.locked,uid('editor')]);
  await q('insert into live_room_bans(room_id,user_id,banned_by,is_active) values($1,$2,$3,true)',[ids.locked,uid('editor'),uid('expiry')]);
  assert.deepEqual(await read('v_live_room_gift_events_full','editor','&room_id=eq.'+ids.locked),[]);
  await q('update live_room_bans set revoked_at=clock_timestamp() where room_id=$1 and user_id=$2',[ids.locked,uid('editor')]);
  // Removing a ban does not restore admission: simulate a separate trusted readmission.
  await q('update live_room_participants set left_at=null,admitted_at=clock_timestamp(),is_banned=false,banned_until=null where room_id=$1 and user_id=$2',[ids.locked,uid('editor')]);
  assert.equal((await read('v_live_room_gift_events_full','editor','&room_id=eq.'+ids.locked)).length,1);
  await q("update live_rooms set visibility='hidden' where id=$1",[ids.locked]);
  assert.deepEqual(await read('v_live_room_gift_events_full','editor','&room_id=eq.'+ids.locked),[]);
  await q("update live_rooms set visibility='public',status='archived',is_active=false where id=$1",[ids.locked]);
  assert.deepEqual(await read('v_live_room_gift_events_full','expiry','&room_id=eq.'+ids.locked),[]);
  await q("update live_rooms set status='active',is_active=true where id=$1",[ids.locked]);
  await q('update live_room_participants set left_at=null,admitted_at=clock_timestamp(),is_banned=false,banned_until=null where room_id=$1 and user_id=$2',[ids.locked,uid('editor')]);
  assert.equal((await read('v_live_room_gift_events_full','editor','&room_id=eq.'+ids.locked)).length,1);
  assert.equal((await q('select count(*)::int n from live_room_gift_events')).rows[0].n,4,'Gift records retained');
 });
 await check('room rosters and mic requests obey existing room visibility without widening admission authority',async()=>{
  for(const view of ['v_live_room_participants','v_live_room_mic_requests']){
   await deny(view);
   assert.deepEqual(await read(view,'editor','&room_id=eq.'+ids.hidden),[]);
   assert.deepEqual(await read(view,'editor','&room_id=eq.'+ids.archived),[]);
   assert.ok((await read(view,'editor','&room_id=eq.'+ids.locked)).length>0);
  }
 });
 await check('agent contact is owner-only and existing public recharge directory remains usable',async()=>{
  await deny('v_active_recharge_agents_dropdown');assert.deepEqual(await read('v_active_recharge_agents_dropdown'),[]);
  assert.equal((await read('v_active_recharge_agents_dropdown','editor'))[0].contact_info,'PRIVATE_CONTACT');
  const rpc=await f.rest('/rpc/get_active_recharge_agents_for_user','ordinary','POST',{});assert.equal(rpc.status,200,JSON.stringify(rpc));
  assert.ok(rpc.data.length);assert.ok(rpc.data.every(x=>!('contact_info' in x)));
 });
 await check('public active Family badges survive; banned badges and outsider management details are excluded',async()=>{
  for(const role of [null,'ordinary']){
   const rows=await read('v_user_agency',role);assert.equal(rows.length,2);assert.ok(rows.every(x=>x.agency_id===f.ids.family));
  }
  await deny('v_agencies_with_members_count');assert.deepEqual(await read('v_agencies_with_members_count'),[]);
  const managed=await read('v_agencies_with_members_count','owner');assert.equal(managed.find(x=>x.id===f.ids.family).members_count,2);
  assert.ok(managed.some(x=>x.ban_reason==='PRIVATE_BAN_REASON'));
 });
 await check('Family chat map requires current membership and does not recurse through agency_chats RLS',async()=>{
  await deny('v_agency_chat_map');assert.deepEqual(await read('v_agency_chat_map'),[]);
  assert.deepEqual((await read('v_agency_chat_map','editor')).map(x=>x.agency_id),[f.ids.family]);
  assert.deepEqual(await f.rest('/agency_chats?select=*','editor'),baselineChatReads,'legacy direct-table denial is unchanged; do not widen profile grants');
  await q('update agency_memberships set left_at=clock_timestamp() where agency_id=$1 and user_id=$2',[f.ids.family,uid('editor')]);
  assert.deepEqual(await read('v_agency_chat_map','editor'),[]);
  await refresh('editor');assert.deepEqual(await read('v_agency_chat_map','editor'),[]);
  await q('update agency_memberships set left_at=null where agency_id=$1 and user_id=$2',[f.ids.family,uid('editor')]);
  assert.equal((await read('v_agency_chat_map','editor')).length,1);
 });
 await check('VIP and discovery respect A11 Quality visibility; public active catalogs stay available',async()=>{
  assert.deepEqual(await read('v_active_vip',null),[]);assert.deepEqual(await read('v_active_vip'),[]);
  assert.equal((await read('v_active_vip','viewer'))[0].user_id,uid('viewer'));
  for(const v of ['vw_discover','v_profiles_discover']){assert.equal((await read(v,'ordinary')).length,4);assert.deepEqual(await read(v,'viewer'),[]);}
  for(const v of ['v_gift_catalog','v_active_gift_catalog'])assert.equal((await read(v,null)).length,2);
 });
 await check('post privacy/block and room message admission survive identity projection changes',async()=>{
  assert.deepEqual((await read('v_posts_with_stats')).map(p=>p.id),[7001]);assert.equal((await read('v_posts_with_stats','editor')).length,2);
  await q('insert into blocks(blocker,blocked) values($1,$2)',[uid('ordinary'),uid('editor')]);
  assert.deepEqual(await read('v_posts_with_stats'),[]);
  await q('delete from blocks where blocker=$1 and blocked=$2',[uid('ordinary'),uid('editor')]);
  assert.deepEqual(await read('v_live_room_messages'),[]);
  assert.equal((await read('v_live_room_messages','editor'))[0].content,'PRIVATE_ROOM_MESSAGE');
 });
 await check('alternate identity joins do not reveal a Quality-hidden name/avatar',async()=>{
  await q('insert into live_room_participants(room_id,user_id,admitted_at) values($1,$2,clock_timestamp())',[ids.locked,uid('ordinary')]);
  await q('update profiles set avatar_url=null where id=$1',[uid('editor')]);
  assert.deepEqual(await read('v_user_profile_public','ordinary','&id=eq.'+uid('editor')),[]);
  const gift=(await read('v_live_room_gift_events_full','ordinary','&room_id=eq.'+ids.locked))[0];
  assert.equal(gift.sender_name,null);assert.equal(gift.sender_avatar,null);
  const msg=(await read('v_live_room_messages','ordinary'))[0];assert.equal(msg.sender_name,'User');assert.equal(msg.sender_avatar_url,null);
  const post=(await read('v_posts_with_stats','ordinary'))[0];assert.equal(post.user_name,null);assert.equal(post.user_avatar,null);
  await q("update profiles set avatar_url='https://synthetic.invalid/restored' where id=$1",[uid('editor')]);
 });
 await check('self private reader and Admin email reader preserve A11 caller/capability boundaries',async()=>{
  for(const role of ['ordinary','editor'])assert.deepEqual((await read('v_user_profile_with_wallet',role)).map(p=>p.id),[uid(role)]);
  await deny('v_users_admin');await deny('v_users_admin','ordinary');await deny('v_users_admin','editor');
  assert.equal((await read('v_users_admin','owner')).length,5);
  await q('insert into staff_user_permissions(user_id,can_manage_users) values($1,true)',[uid('editor')]);
  assert.equal((await read('v_users_admin','editor')).length,5);
  await q('update staff_user_permissions set can_manage_users=false where user_id=$1',[uid('editor')]);
  await deny('v_users_admin','editor');await refresh('editor');await deny('v_users_admin','editor');
 });
 await check('hardened views grant no client mutations; no new direct Gift writes',async()=>{
  for(const name of [...viewScope.invoker,...viewScope.owner])for(const role of ['anon','authenticated']){
   const r=(await q("select has_table_privilege($1,$2,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') allowed",[role,name])).rows[0];assert.equal(r.allowed,false,name+' '+role);
  }
  assert.equal((await q("select has_table_privilege('authenticated','live_room_gift_events','INSERT,UPDATE,DELETE') allowed")).rows[0].allowed,false);
  await assert.rejects(installViewDisclosureFixes(f.db),'reapplication must not silently accept a changed predecessor');
 });
 await check('local advisor preserves all findings and records actual remaining owner-context errors',async()=>{
  const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:4*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});
  const data=JSON.parse(r.stdout);fs.writeFileSync(out+'/local-advisors-without-media.json',JSON.stringify(data,null,2)+'\n');
  assert.equal(data.filter(x=>x.level==='ERROR').length,11);
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 if(f)await f.stop();
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?.message,results,installed,preExistingDirectChatDenial:baselineChatReads,productionMutation:false,cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;
