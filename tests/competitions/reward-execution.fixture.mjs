import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';
import {staffSnapshotSQL} from '../../server/competitions/local-candidate/install-staff-authority.mjs';
import {installGiftAcceptance,functionSnapshotSQL,existingAuthoritySQL} from '../../server/competitions/local-candidate/install-gift-acceptance.mjs';
import {installCompetitionRewards} from '../../server/competitions/local-candidate/install-rewards.mjs';
import {createLocalRewardCommands} from '../../server/competitions/local-candidate/reward-commands.mjs';
const canonical=value=>{
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==='acl'&&typeof v==='string'?'{' + v.slice(1,-1).split(',').sort().join(',')+'}':canonical(v)]));
 return value;
};
export async function rewardFixture({beforeRewards,seedCycle=true}={}){
 const f=await fullAuthFixture({a11FullComposition:true}),q=(s,p)=>f.db.pool.query(s,p);
 try{
  // Full A11 has an additional authentic FK missing from the older partial Staff fixture.
  // Accept exactly this known stronger constraint + ACL ordering; all other fields must match.
  const expected=JSON.parse(fs.readFileSync('tests/competitions/staff-authority-predecessors.json','utf8'));
  expected.relations.find(r=>r.name==='staff_user_permissions').constraints.push({
   name:'staff_user_permissions_user_id_fkey',definition:'FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE'});
  assert.deepEqual(canonical((await q(staffSnapshotSQL)).rows[0].value),canonical(expected));
  const before=(await q(functionSnapshotSQL)).rows,authority=(await q(existingAuthoritySQL)).rows[0].value;
  const c=await f.db.pool.connect();
  try{await c.query('begin;set local role postgres');await c.query(fs.readFileSync('server/competitions/local-candidate/staff-authority.sql','utf8'));await c.query('commit');}
  finally{await c.query('rollback');c.release();}
  const afterStaff=(await q(functionSnapshotSQL)).rows;
  for(const old of before)assert.deepEqual(afterStaff.find(a=>a.schema===old.schema&&a.name===old.name&&a.arguments===old.arguments),old);
  assert.deepEqual((await q(existingAuthoritySQL)).rows[0].value,authority);
  await f.setPermission('owner',{can_view_competitions:true,can_review_competition_results:true});
  await f.setPermission('viewer',{can_view_competitions:true,can_review_competition_results:true});
  // Compose the accepted local A11/view hardening before testing new reward authority.
  const {installA11AdvisorFixes}=await import('../../server/security/local-candidate/install-a11-advisor.mjs');
  const {installViewDisclosureFixes}=await import('../../server/security/local-candidate/install-view-disclosure.mjs');
  await installA11AdvisorFixes(f.db);await installViewDisclosureFixes(f.db);
  await installGiftAcceptance(f.db);
  if(beforeRewards)await beforeRewards(f.db);
  const installed=await installCompetitionRewards(f.db);
  const functions=(await q(functionSnapshotSQL)).rows,rights=(await q(existingAuthoritySQL)).rows[0].value;
  const sessions={};
  const login=async(name='owner')=>{const r=await f.auth('/token?grant_type=password',{data:f.credentials[name]});assert.equal(r.status,200);sessions[name]=r.data;return 'Bearer '+r.data.access_token;};
  await login();await login('viewer');await login('ordinary');
  const commands=createLocalRewardCommands({pool:f.db.pool,seriesId:f.seriesId,issuer:f.issuer,jwks:f.jwks});
  if(!seedCycle)return {...f,q,installed,commands,sessions,login,
   assertAuthority:async()=>{assert.deepEqual((await q(functionSnapshotSQL)).rows,functions);assert.deepEqual((await q(existingAuthoritySQL)).rows[0].value,rights);}};
  const cycleId=randomUUID();
  // Actual settled Gift units drive the results. Only publication is an explicit owner fixture.
  const vipRewards=Array.from({length:22},(_,i)=>({kind:'vip',tier:i===2?4:2,days:7}));
  const unknown=['vehicle','accessory','profile_frame','title_badge'].map(kind=>({kind,item_id:randomUUID(),revision:1}));
  const setup=await f.db.pool.connect();
  try{
   await setup.query('begin;set local role postgres');
   await setup.query("update wallets set coins=100000,gems=100 where user_id=any($1::uuid[])",[Object.values(f.users).map(u=>u.id)]);
   await setup.query("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
   await setup.query("insert into famo_competitions.cycles(id,series_id,cycle_date,title,timezone,starts_at,ends_at,featured_gift_id,gift_snapshot) values($1,$2,'2031-01-05','Synthetic reward cycle','UTC',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '4 seconds',1,'{}')",[cycleId,f.seriesId]);
   await setup.query("insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to,rewards) values($1,'sender',1,1,$2),($1,'receiver',1,1,$3)",[cycleId,JSON.stringify([{kind:'coins',amount:100},{kind:'coins',amount:200},{kind:'coins',amount:50},{kind:'coins',amount:75}]),JSON.stringify([...vipRewards,...unknown])]);
   await setup.query('alter table famo_competitions.cycles disable trigger competition_cycle_guard');
   await setup.query("update famo_competitions.cycles set state='active' where id=$1",[cycleId]);
   await setup.query('alter table famo_competitions.cycles enable trigger competition_cycle_guard');
   await setup.query('insert into famo_competitions.acceptance_windows(competition_id) values($1)',[cycleId]);
   await setup.query('commit');
  }finally{await setup.query('rollback');setup.release();}
  const send=async(key=randomUUID())=>{
   const client=await f.db.pool.connect();try{
    await client.query('begin;set local role authenticated');
    await client.query("select set_config('request.jwt.claim.sub',$1,true)",[f.users.ordinary.id]);
    const r=(await client.query('select public.send_gift_request($1,$2,$3) value',[key,'profile',JSON.stringify({p_gift_id:1,p_receiver_id:f.users.editor.id})])).rows[0].value;
    await client.query('commit');assert.equal(r.success??r.result?.success,true,JSON.stringify(r));return r;
   }finally{await client.query('rollback');client.release();}
  };
  const key=randomUUID();await send(key);await send(key);await send();
  return {...f,q,installed,commands,cycleId,sessions,login,send,
   assertAuthority:async()=>{assert.deepEqual((await q(functionSnapshotSQL)).rows,functions);assert.deepEqual((await q(existingAuthoritySQL)).rows[0].value,rights);}};
 }catch(e){await f.stop();throw e;}
}
