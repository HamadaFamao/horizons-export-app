import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
export async function installAppearance(c){
 // Reuse exact checked-in identity policy bodies; no permissive substitutes for Security.
 await c.query('create schema if not exists famo_identity');
 const files=['server/security/rest-candidate/20261014061620_competition_identity_rest_authority.sql','supabase/migrations/20261014200037_competition_shared_profile_identity.sql'];
 for(const [file,names] of [[files[0],['account_ok']],[files[1],['can_disclose','profile_photo_visible']]]){
  const sql=fs.readFileSync(file,'utf8');for(const name of names){const start=sql.indexOf('function famo_identity.'+name+'('),begin=sql.lastIndexOf('create ',start),end=sql.indexOf('$f$;',start)+4;assert(begin>=0&&end>start);await c.query(sql.slice(begin,end));await c.query('revoke all on function famo_identity.'+name+'(uuid) from public,anon,authenticated,service_role');}
 }
 const before=(await c.query("select oid,pg_get_functiondef(oid) body,proacl::text acl from pg_proc where oid in('famo_identity.can_disclose(uuid)'::regprocedure,'famo_identity.profile_photo_visible(uuid)'::regprocedure,'public.room_admission_access(uuid)'::regprocedure,'public.competition_trial_stop(jsonb)'::regprocedure)")).rows;
 await c.query(fs.readFileSync('supabase/migrations/20261015034432_cosmetic_appearance_privacy_local.sql','utf8'));
 assert.deepEqual((await c.query("select oid,pg_get_functiondef(oid) body,proacl::text acl from pg_proc where oid=any($1::oid[])",[before.map(x=>x.oid)])).rows.sort((a,b)=>a.oid-b.oid),before.sort((a,b)=>a.oid-b.oid));
}
export async function appearanceCases({f,q,rpc,ordinary,receiver,owned,check}){
 const target=f.users.ordinary.id,viewer=receiver.data.user.id,token=receiver.data.access_token;
 const read=(surface='profile',context=target,targets=[target],jwt=token)=>rpc('cosmetic_appearance_read',{p_surface:surface,p_context:context,p_targets:targets},jwt);
 let bag=(await rpc('cosmetic_inventory_read')).data;const frame=owned.find(x=>x.slot==='frame');assert.equal((await rpc('cosmetic_inventory_equip',{p_slot:'frame',p_award:frame.award_id,p_expected_revision:bag.revision})).status,200);
 const original=(await q('select settings from profiles where id=$1',[target])).rows[0].settings;
 await check('public profile reveals only equipped cosmetics; owner and unauthenticated boundaries',async()=>{
  const r=await read();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.items.length,3);assert.equal(r.data.viewer_id,viewer);assert.equal(r.data.valid_for_ms,5000);
  for(const x of r.data.items){assert.deepEqual(Object.keys(x).sort(),['image_url','item_id','name','revision','slot','user_id']);assert.equal(x.user_id,target);}
  assert.equal((await read('profile',target,[viewer])).status,400);assert.notEqual((await read('profile',target,[target],null)).status,200);
  assert.equal((await read('profile',target,[target],ordinary.access_token)).data.items.length,3);
 });
 await check('hidden profile and hidden photos obey the unchanged identity authority',async()=>{
  await q("update profiles set settings=coalesce(settings,'{}')||'{\"profileVisibility\":\"private\"}'::jsonb where id=$1",[target]);assert.equal((await read()).data.items.length,0);
  assert.equal((await read('profile',target,[target],ordinary.access_token)).data.items.length,3);
  await q("update profiles set settings=coalesce(settings,'{}')||'{\"profileVisibility\":\"public\",\"photoVisibility\":\"private\"}'::jsonb where id=$1",[target]);assert.deepEqual((await read()).data.items.map(x=>x.slot).sort(),['badge','chat_bubble']);
  await q('update profiles set settings=$2 where id=$1',[target,original]);
 });
 await check('block in either direction suppresses appearances; old message metadata cannot authorize a read',async()=>{
  for(const [a,b] of [[viewer,target],[target,viewer]]){await q('insert into blocks(blocker,blocked) values($1,$2)',[a,b]);assert.equal((await read()).data.items.length,0);await q('delete from blocks where blocker=$1 and blocked=$2',[a,b]);}
 });
 const existing=(await q('select id from threads where (user_a=$1 and user_b=$2) or (user_a=$2 and user_b=$1)',[target,viewer])).rows[0];const thread=existing?.id||randomUUID();if(!existing)await q('insert into threads(id,user_a,user_b) values($1,$2,$3)',[thread,target,viewer]);
 await check('direct conversation membership is required and cannot be swapped for another user',async()=>{
  assert.equal((await read('thread',thread,[target,viewer])).data.items.length,3);
  const outsider=(await f.auth('/token?grant_type=password',{data:f.credentials.viewer})).data;
  assert.equal((await read('thread',thread,[target],outsider.access_token)).status,403);
  assert.equal((await read('thread',randomUUID(),[target])).status,403);
  await q('insert into blocks(blocker,blocked) values($1,$2)',[viewer,target]);assert.equal((await read('thread',thread,[target])).status,403);await q('delete from blocks where blocker=$1 and blocked=$2',[viewer,target]);
 });
 const room=randomUUID();const seed=await f.db.pool.connect();try{await seed.query('begin;set local role postgres');await seed.query("insert into live_rooms(id,owner_user_id,title,is_locked,is_active,status,visibility,lock_pin,lock_expires_at) values($1,$2,'Local cosmetics private room',true,true,'active','public','1234',now()+interval '1 day')",[room,f.users.owner.id]);await seed.query("insert into live_room_messages(room_id,sender_user_id,content_type,content) values($1,$2,'text','Synthetic local message')",[room,target]);await seed.query('commit');}finally{seed.release();}
 await check('locked room requires approved admission, hides unrelated IDs and withdraws appearance on leave',async()=>{
  assert.equal((await read('room',room,[target])).status,403);
  const denied=await rpc('join_live_room',{p_room_id:room,p_pin:'wrong'},token);assert.equal(denied.data.success,false);await new Promise(resolve=>setTimeout(resolve,(denied.data.retry_after||2)*1000+100));
  const joined=await rpc('join_live_room',{p_room_id:room,p_pin:'1234'},token);assert.equal(joined.data.success,true,JSON.stringify(joined));
  const r=await read('room',room,[target]);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.items.length,3);
  assert.equal((await read('room',room,[viewer])).data.items.length,0);
  const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');await c.query('update live_room_participants set left_at=clock_timestamp() where room_id=$1 and user_id=$2',[room,viewer]);await c.query('commit');}finally{c.release();}assert.equal((await read('room',room,[target])).status,403);
 });
 await check('deleted target and blocked viewer cannot disclose cosmetics',async()=>{
  await q('update auth.users set deleted_at=clock_timestamp() where id=$1',[target]);assert.equal((await read()).data.items.length,0);await q('update auth.users set deleted_at=null where id=$1',[target]);
  await q('update profiles set is_blocked=true where id=$1',[viewer]);assert.notEqual((await read()).status,200);await q('update profiles set is_blocked=false where id=$1',[viewer]);
 });
 await check('refresh retains authorized projection; logout invalidates the existing access token',async()=>{
  const refreshed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:receiver.data.refresh_token}});assert.equal(refreshed.status,200);
  const jwt=refreshed.data.access_token;assert.equal((await read('profile',target,[target],jwt)).data.items.length,3);await f.auth('/logout',{token:jwt,method:'POST'});assert.notEqual((await read('profile',target,[target],jwt)).status,200);
 });
}
