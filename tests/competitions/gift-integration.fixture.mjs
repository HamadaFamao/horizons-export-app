// Synthetic account/catalog/competition rows only. No Security function is replaced.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
export const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
export async function seedGiftAccounts(db){
 const c=await db.pool.connect();
 try{
  // Archived schema omits account provisioning services: seed only fixture identities,
  // then restore every trigger before any Gift/admission call is exercised.
  await c.query('begin;set local session_replication_role=replica');
  for(let n=1;n<=65;n++)await c.query(
   "insert into auth.users(id) values($1);",[uid(n)]);
  for(let n=1;n<=65;n++){
   await c.query("insert into profiles(id,profile_id,name,avatar_url,isadmin,is_blocked) values($1,$2,$3,'https://example.invalid/avatar.png',false,false)",[uid(n),9000+n,'Synthetic '+n]);
   await c.query('insert into wallets(user_id,coins,gems,level,xp) values($1,100000,100,1,0)',[uid(n)]);
  }
  await c.query("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do nothing");
  await c.query("insert into gift_catalog(id,code,name_en,cost,gems_awarded,is_active,is_room_gift_enabled,chat_unlock_hours) values(1,'acceptance-test','Synthetic Gift',10,5,true,true,2)");
  await c.query("insert into live_rooms(id,owner_user_id,title,status,visibility,is_active,is_locked) values($1,$2,'Synthetic Room','active','public',true,false)",[uid(500),uid(2)]);
  await c.query('insert into user_bag_items(user_id,gift_id,quantity) values($1,1,100)',[uid(1)]);
  await c.query("insert into posts(id,user_id,type,caption,visibility,is_active) overriding system value values(300,$1,'text','Synthetic Post','public',true)",[uid(2)]);
  await c.query("insert into agencies(id,name,owner_user_id) values($1,'Synthetic agency',$2)",[uid(600),uid(3)]);
  await c.query("insert into agency_memberships(agency_id,user_id,joined_at,withdrawal_method) values($1,$2,now()-interval '1 day','agent')",[uid(600),uid(2)]);
  await c.query('commit');
  assert.equal((await c.query('show session_replication_role')).rows[0].session_replication_role,'origin');
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
 const client=await db.pool.connect();
 try{
  await actorTransaction(client,1);
  const r=(await client.query('select public.join_live_room($1,null) as result',[uid(500)])).rows[0].result;
  assert.equal(r.success,true,JSON.stringify(r));await client.query('commit');
 }finally{await client.query('rollback');client.release();}
}
export async function actorTransaction(c,actor=1,isolation='read committed'){
 await c.query('begin isolation level '+isolation);
 await c.query('set local role authenticated');
 await c.query("select set_config('request.jwt.claim.sub',$1,true)",[uid(actor)]);
}
export function payload(op,extra={}){
 return {p_gift_id:1,...(op==='chat'?{p_recipient_id:uid(2)}:op==='post'?{p_post_id:300}:{p_receiver_id:uid(2)}),
 ...(['room','bag'].includes(op)?{p_room_id:uid(500)}:{}),...(op==='legacy'?{p_gift_type:'acceptance-test',p_coins_spent:10}:{}),...extra};
}
export async function request(c,op='chat',p=payload(op),key=randomUUID()){
 return (await c.query('select public.send_gift_request($1,$2,$3::jsonb) as result',[key,op,JSON.stringify(p)])).rows[0].result;
}
export async function submit(db,op='chat',p=payload(op),key=randomUUID(),actor=1){
 const c=await db.pool.connect();
 try{await actorTransaction(c,actor);const r=await request(c,op,p,key);await c.query('commit');return r;}
 catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
export async function createAcceptanceCycle(db,{endMs=3600000,startMs=-60000}={}){
 const id=randomUUID(),series=randomUUID();const c=await db.pool.connect();
 try{
  await c.query('begin');
  await c.query("insert into famo_competitions.series(id,code,title,timezone,week_day,start_local) values($1,$2,'Synthetic','UTC',0,'00:00')",[series,'synthetic_'+series.replaceAll('-','')]);
  await c.query("insert into famo_competitions.cycles(id,series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot) values($1,$2,current_date,'Synthetic','UTC',clock_timestamp()+$3*interval '1 millisecond',clock_timestamp()+$4*interval '1 millisecond',1,'{}')",[id,series,startMs,endMs]);
  for(const mode of ['sender','receiver'])await c.query("insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to,rewards) values($1,$2,1,10,$3)",[id,mode,JSON.stringify(mode==='sender'?[{kind:'coins',amount:100}]:[{kind:'vip',tier:2,days:7}])]);
  // Test data setup only. There is no publish/Staff API in this candidate.
  await c.query('alter table famo_competitions.cycles disable trigger competition_cycle_guard');
  await c.query("update famo_competitions.cycles set state='active' where id=$1",[id]);
  await c.query('alter table famo_competitions.cycles enable trigger competition_cycle_guard');
  await c.query('insert into famo_competitions.acceptance_windows(competition_id) values($1)',[id]);
  await c.query('commit');return {id,series};
 }catch(e){await c.query('rollback');throw e;}finally{c.release();}
}
export const economySQL="select jsonb_build_object('coins',(select coins from wallets where user_id='"+uid(1)+"'),'gems',(select gems from wallets where user_id='"+uid(2)+"'),'xp',(select xp from wallets where user_id='"+uid(1)+"'),'bag',(select quantity from user_bag_items where user_id='"+uid(1)+"' and gift_id=1),'sent',(select count(*) from sent_gifts),'room',(select count(*) from live_room_gift_events),'post',(select count(*) from post_gifts),'legacy',(select count(*) from gifts),'receipts',(select count(*) from famo_private.gift_requests),'messages',(select count(*) from messages),'commissions',(select count(*) from famo_private.agency_gift_commissions),'agency_gems',(select coalesce(sum(agent_earned_gems),0) from agency_withdrawal_cycles)) as value";
