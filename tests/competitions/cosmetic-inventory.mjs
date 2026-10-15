import {installAppearance,appearanceCases} from './cosmetic-appearance-cases.mjs';
import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';import {installTrial} from './trial-release.fixture.mjs';
const out='docs/competitions/evidence/'+(process.env.COSMETIC_APPEARANCE==='1'?'cosmetic-appearance':'cosmetic-inventory')+'-2026-10-15';fs.mkdirSync(out,{recursive:true});let f,failure;const checks=[];
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
try{
 f=await fullAuthFixture({a11FullComposition:true,authAlgorithm:'HS256',jwtExpirySeconds:900,initialCycleDate:'2030-01-07',installCompetition:async db=>{
  await installTrial(db);const c=await db.pool.connect();try{
   await c.query('set role postgres');
   await c.query(fs.readFileSync('server/competitions/trial-release/manual-stop-candidate.sql','utf8'));
   await c.query(fs.readFileSync('supabase/migrations/20261015003309_competition_store_catalog.sql','utf8'));
   await c.query(fs.readFileSync('supabase/migrations/20261015004559_competition_cosmetic_inventory_local.sql','utf8'));
   await c.query(fs.readFileSync('server/competitions/local-candidate/cosmetic-trial-bridge.sql','utf8'));
   if(process.env.COSMETIC_APPEARANCE==='1')await installAppearance(c);
  }finally{c.release();}
 }});
 const q=(s,p)=>f.db.pool.query(s,p),login=async name=>(await f.auth('/token?grant_type=password',{data:f.credentials[name]})).data;
 let editor=await login('editor'),ordinary=await login('ordinary');
 const rpc=async(name,data={},token=ordinary.access_token)=>{const r=await fetch(f.restURL+'/rpc/'+name,{method:'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});return {status:r.status,data:await r.json()};};
 const settings=(op,input)=>rpc('competition_admin_settings',{p_op:op,p_input:input},editor.access_token);
 const awards=[{kind:'accessory',item_id:'7f29be12-fbdf-44c9-a08b-8b00f29fbed8',revision:1,duration_days:7},{kind:'title_badge',item_id:'9e0d4aa2-9774-487a-a905-ea1120564fb3',revision:1},{kind:'accessory',item_id:'d26f476d-15f8-4730-a0b7-3276494c8225',revision:1,duration_days:7}];
 await q("insert into public.staff_user_permissions(user_id,can_manage_rewards) values($1,true) on conflict(user_id) do update set can_manage_rewards=true",[f.users.editor.id]);
 await q("update public.profiles set staff_role='manager' where id=$1",[f.users.editor.id]);
 const saved=await settings('defaults',{expectedRevision:0,expectedPool:[],gift_pool:[{gift_id:2,enabled:true,rotation_order:0}],configuration:{title:'LOCAL cosmetic test',banner:{image_url:'',alt:''},eligibility_text:'Synthetic local awards only.',leaderboard_display_limit:50,reward_tiers:[{mode:'sender',rank_from:1,rank_to:1,rewards:awards}]}});assert.equal(saved.status,200,JSON.stringify(saved));
 const start=async()=>{const r=await rpc('competition_trial_admin',{p_op:'start',p_input:{requestId:randomUUID(),giftId:2,expectedRevision:1,coinsBudget:0}},editor.access_token);assert.equal(r.status,200,JSON.stringify(r));return r.data.draft;};
 const stop=(c,decision,requestId=randomUUID(),token=editor.access_token)=>rpc('competition_trial_stop',{p_input:{competitionId:c.id,expectedRevision:c.revision,decision,requestId}},token);
 await q("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
 await q('update public.wallets set coins=100000 where user_id=$1',[f.users.ordinary.id]);
 const receiver=await f.auth('/signup',{data:{email:'cosmetic-receiver@competition.test',password:randomUUID()+'!Aa9'}});assert.equal(receiver.status,200);
 const send=async()=>{const r=await rpc('send_gift_request',{p_request_id:randomUUID(),p_operation:'profile',p_payload:{p_gift_id:2,p_receiver_id:receiver.data.user.id}});assert.equal(r.status,200,JSON.stringify(r));};
 let c=await start();await send();
 await check('cancel local cycle produces no cosmetic ownership',async()=>{assert.equal((await stop(c,'cancel')).status,200);assert.equal((await rpc('cosmetic_inventory_read')).data.items.length,0);});
 c=await start();await send();const requestId=randomUUID();let owned;
 await check('ordinary user cannot grant; privileged stop grants all three types atomically',async()=>{
  assert.equal((await stop(c,'award',requestId,ordinary.access_token)).status,403);
  const r=await stop(c,'award',requestId);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.summary.grant_count,3);assert.equal(r.data.summary.coins_granted,'0');
  const bag=await rpc('cosmetic_inventory_read');assert.equal(bag.status,200,JSON.stringify(bag));owned=bag.data.items;assert.equal(owned.length,3);assert.deepEqual(owned.map(x=>x.slot).sort(),['badge','chat_bubble','frame']);assert.equal(bag.data.purchase_enabled,false);
  const frame=owned.find(x=>x.slot==='frame');assert.equal(Date.parse(frame.expires_at)-Date.parse(frame.granted_at),7*86400000);assert.equal(owned.find(x=>x.slot==='badge').expires_at,null);
 });
 await check('lost response and concurrent replay retain original ownership and expiry',async()=>{
  const snapshot=(await q('select * from famo_private.cosmetic_awards order by id')).rows;
  const rs=await Promise.all([stop(c,'award',requestId),stop(c,'award',requestId)]);assert(rs.every(x=>x.status===200&&x.data.replayed));
  assert.deepEqual((await q('select * from famo_private.cosmetic_awards order by id')).rows,snapshot);
  assert.equal((await stop(c,'award')).status,409);
 });
 await check('owner equip/remove, stale revision conflict, other-account isolation, and denied grant ACL',async()=>{
  let revision='0';for(const x of owned){const r=await rpc('cosmetic_inventory_equip',{p_slot:x.slot,p_award:x.award_id,p_expected_revision:revision});assert.equal(r.status,200,JSON.stringify(r));revision=r.data.revision;assert(r.data.items.find(i=>i.award_id===x.award_id).equipped);}
  const frame=owned.find(x=>x.slot==='frame');assert.equal((await rpc('cosmetic_inventory_equip',{p_slot:'frame',p_award:frame.award_id,p_expected_revision:'0'})).status,200,'same equip is idempotent');
  assert.equal((await rpc('cosmetic_inventory_equip',{p_slot:'frame',p_award:null,p_expected_revision:'0'})).status,409);
  const removed=await rpc('cosmetic_inventory_equip',{p_slot:'frame',p_award:null,p_expected_revision:revision});assert.equal(removed.status,200);assert(!removed.data.items.find(x=>x.slot==='frame').equipped);
  assert.equal((await rpc('cosmetic_inventory_equip',{p_slot:'badge',p_award:frame.award_id,p_expected_revision:removed.data.revision})).status,403);
  assert.equal((await rpc('cosmetic_inventory_read',{},receiver.data.access_token)).data.items.length,0);
  assert.equal((await rpc('cosmetic_inventory_equip',{p_slot:'frame',p_award:frame.award_id,p_expected_revision:'0'},receiver.data.access_token)).status,403);
  for(const role of ['anon','authenticated','service_role']){const p=(await q("select has_function_privilege($1,'famo_private.grant_competition_cosmetic(jsonb)','execute') can_grant,has_table_privilege($1,'famo_private.cosmetic_awards','insert') write",[role])).rows[0];assert.deepEqual(p,{can_grant:false,write:false});}
 });
 if(process.env.COSMETIC_APPEARANCE==='1')await appearanceCases({f,q,rpc,ordinary,receiver,owned,check});
 await check('same frozen grant identity rejects conflicting reuse and live Staff revocation',async()=>{
  const context=(await q('select context from famo_private.cosmetic_awards order by id limit 1')).rows[0].context;
  const conn=await f.db.pool.connect();try{await conn.query('begin;set local role postgres');await conn.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify(JSON.parse(Buffer.from(editor.access_token.split('.')[1],'base64url')))]);
   await assert.rejects(conn.query('select famo_private.grant_competition_cosmetic($1)',[{...context,extra:'conflict'}]),/cosmetic_grant_conflict/);
  }finally{await conn.query('rollback');conn.release();}
  await q('update public.staff_user_permissions set can_manage_rewards=false where user_id=$1',[f.users.editor.id]);assert.equal((await stop(c,'award',requestId)).status,403);
  await q('update public.staff_user_permissions set can_manage_rewards=true where user_id=$1',[f.users.editor.id]);
 });
 await check('expired fixture entitlement cannot equip or appear active; catalogue retirement rolls all awards back',async()=>{
  // Historical expiry fixture only; grant path above uses actual server time and seven-day duration.
  const frame=owned.find(x=>x.slot==='frame');const expired=(await q("insert into famo_private.cosmetic_awards(user_id,competition_id,mode,rule_id,reward_ordinal,item_id,revision,context,granted_at,expires_at) select user_id,competition_id,mode,rule_id,999,item_id,revision,context,clock_timestamp()-interval '8 days',clock_timestamp()-interval '1 day' from famo_private.cosmetic_awards where id=$1 returning id",[frame.award_id])).rows[0].id;
  const bag=(await rpc('cosmetic_inventory_read')).data;assert.equal(bag.items.find(x=>x.award_id===expired).available,false);
  assert.equal((await rpc('cosmetic_inventory_equip',{p_slot:'frame',p_award:expired,p_expected_revision:bag.revision})).status,403);
  const next=await start();await send();const before=(await q('select count(*)::int n from famo_private.cosmetic_awards')).rows[0].n;
  await q("update famo_private.virtual_items set status='retired' where id=$1",[awards[1].item_id]);
  if(process.env.COSMETIC_APPEARANCE==='1'){const appearance=await rpc('cosmetic_appearance_read',{p_surface:'profile',p_context:f.users.ordinary.id,p_targets:[f.users.ordinary.id]});assert.equal(appearance.status,200);assert(!appearance.data.items.some(x=>x.slot==='badge'));}
  const r=await stop(next,'award');assert.notEqual(r.status,200);assert.equal((await q('select count(*)::int n from famo_private.cosmetic_awards')).rows[0].n,before);
  assert.equal((await q('select count(*)::int n from famo_competitions.trial_awards where competition_id=$1',[next.id])).rows[0].n,0);
  assert.equal((await q('select state from famo_competitions.cycles where id=$1',[next.id])).rows[0].state,'active');assert.equal((await stop(next,'cancel')).status,200);
 });
 await check('revocation immediately removes equipped appearance and cannot be reversed or alter receipt',async()=>{
  const badge=owned.find(x=>x.slot==='badge');await q('update famo_private.cosmetic_awards set revoked_at=clock_timestamp() where id=$1',[badge.award_id]);
  const bag=(await rpc('cosmetic_inventory_read')).data,b=bag.items.find(x=>x.award_id===badge.award_id);assert.equal(b.available,false);assert.equal(b.equipped,false);
  assert.equal((await rpc('cosmetic_inventory_equip',{p_slot:'badge',p_award:badge.award_id,p_expected_revision:bag.revision})).status,403);
  await assert.rejects(q('update famo_private.cosmetic_awards set revoked_at=null where id=$1',[badge.award_id]),/cosmetic_award_immutable/);
  await assert.rejects(q("update famo_private.cosmetic_awards set expires_at=clock_timestamp()+interval '99 days' where id=$1",[badge.award_id]),/cosmetic_award_immutable/);
 });
 await check('real refresh preserves inventory; blocked account and logout deny old-token reads/equip',async()=>{
  const refreshed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:ordinary.refresh_token}});assert.equal(refreshed.status,200);ordinary=refreshed.data;
  assert.equal((await rpc('cosmetic_inventory_read')).data.items.length,4);
  await q('update public.profiles set is_blocked=true where id=$1',[f.users.ordinary.id]);assert.notEqual((await rpc('cosmetic_inventory_read')).status,200);
  await q('update public.profiles set is_blocked=false where id=$1',[f.users.ordinary.id]);assert.equal((await rpc('cosmetic_inventory_read')).status,200);
  await f.auth('/logout',{token:ordinary.access_token,method:'POST'});assert.notEqual((await rpc('cosmetic_inventory_read')).status,200);
  assert.notEqual((await rpc('cosmetic_inventory_equip',{p_slot:'frame',p_award:owned[0].award_id,p_expected_revision:'4'})).status,200);
 });
}catch(e){failure=e.message;console.error(e);}finally{await f?.stop();fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,realAuth:true,checks,passed:checks.length,failure},null,2));if(failure)process.exitCode=1;}
