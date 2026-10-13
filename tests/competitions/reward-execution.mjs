import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {rewardFixture} from './reward-execution.fixture.mjs';
import {loopbackPgProxy} from './loopback-pg-proxy.mjs';
import {createLocalRewardCommands} from '../../server/competitions/local-candidate/reward-commands.mjs';
import {createLocalSessionVerifier,bindLocalSessionPool} from '../../server/competitions/local-candidate/session-bridge.mjs';
const out='docs/competitions/evidence/reward-execution-2026-10-13';
fs.mkdirSync(out,{recursive:true});
const results=[],notes=[];let f,failed,grants,vips,coins,baselineAdvisors;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();results.push({name,passed:true});console.log('PASS '+name);}
 catch(e){results.push({name,passed:false,error:e.message});throw e;}};
const eventually=async fn=>{for(let i=0;i<100;i++){if(await fn())return;await delay(30);}throw Error('Timed out waiting for controlled local condition');};
const cli=async(db=f.db)=>{const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),
 'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],
 {windowsHide:true,timeout:60000,maxBuffer:6*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});return JSON.parse(r.stdout);};
const bearer=(name='owner')=>'Bearer '+f.sessions[name].access_token;
const arg=g=>({grantId:g.grant_id,expectedContext:g.context});
const grant=(g,name='owner')=>f.commands[g.context.reward.kind==='coins'?'grantCoins':'grantVIP'](bearer(name),arg(g));
const count=async g=>(await f.q('select count(*)::int n from famo_competition_rewards.receipts where grant_id=$1',[g.grant_id])).rows[0].n;
const profile=async()=> (await f.q("select jsonb_build_object('tier',vip_number,'active',is_vip,'expiry',vip_until) value from profiles where id=$1",[f.users.editor.id])).rows[0].value;
async function adminSQL(sql,params){const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(sql,params);await c.query('commit');return r;}finally{await c.query('rollback');c.release();}}
async function resetVIP(tier=4,expiry='2030-10-20T00:00:00Z',active=true){await adminSQL('update profiles set is_vip=$2,vip_number=$3,vip_until=$4 where id=$1',[f.users.editor.id,active,tier,expiry]);}
async function assertExpiry(days,tier){const p=await profile();assert.equal(p.tier,tier);const expected=(await f.q("select extract(epoch from ('2030-10-20T00:00:00Z'::timestamptz+$1*interval '1 day'))*1000 value",[days])).rows[0].value;assert.equal(Date.parse(p.expiry),Number(expected));}
async function proxyGrant(g){
 const proxy=await loopbackPgProxy(f.db),verify=createLocalSessionVerifier({issuer:f.issuer,jwks:f.jwks}),token=bearer(),principal=await verify(token);
 let holdCommit=false;
 const pool={options:f.db.pool.options,connect:async()=>({query:(sql,...params)=>{if(holdCommit&&/^commit\b/i.test(sql))proxy.hold();return proxy.client.query(sql,...params);},release:()=>{}})};
 const c=await bindLocalSessionPool(pool,principal,()=>verify(token)).connect();
 await c.query('begin isolation level read committed');
 await c.query("set local role famo_competition_grant_host");
 const kind=g.context.reward.kind==='coins'?'coins':'vip';
 const receipt=(await c.query('select famo_competition_rewards.grant_'+kind+'($1,$2,$3,$4) value',[f.seriesId,g.grant_id,g.context,randomUUID()])).rows[0].value;
 await c.query('select famo_competition_rewards.require_authority()');await c.query('reset role');
 return {proxy,c,receipt,armCommitLoss:()=>{holdCommit=true;}};
}
try{
 f=await rewardFixture({beforeRewards:async db=>{baselineAdvisors=await cli(db);fs.writeFileSync(out+'/advisors-before.json',JSON.stringify(baselineAdvisors,null,2));}});console.log('AUTH + A11 + GIFT + REWARDS READY');
 await check('open competition cannot prepare grants; Gift retry creates only original units',async()=>{
  const units=(await f.q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[f.cycleId])).rows[0].n;
  assert.equal(units,2);
  await assert.rejects(()=>f.commands.prepare(bearer(),{competitionId:f.cycleId}),/results_not_frozen/);
 });
 await check('real Gift freeze produces immutable identities for Sender and Receiver rewards',async()=>{
  await eventually(async()=> (await f.q('select clock_timestamp()>=ends_at ready from famo_competitions.cycles where id=$1',[f.cycleId])).rows[0].ready);
  await f.q('select famo_competitions.freeze_accepted($1)',[f.cycleId]);
  const prior=(await f.q('select score::text,rank::text from famo_competitions.accepted_results where competition_id=$1',[f.cycleId])).rows;
  assert.deepEqual(prior,[{score:'2',rank:'1'},{score:'2',rank:'1'}]);
  grants=await f.commands.prepare(bearer(),{competitionId:f.cycleId});
  assert.equal(grants.length,30);
  assert.deepEqual(await f.commands.prepare(bearer(),{competitionId:f.cycleId}),grants);
  vips=grants.filter(g=>g.context.reward.kind==='vip').sort((a,b)=>a.context.reward_ordinal-b.context.reward_ordinal);
  coins=grants.filter(g=>g.context.reward.kind==='coins').sort((a,b)=>a.context.reward_ordinal-b.context.reward_ordinal);
  await f.send();assert.deepEqual((await f.q('select score::text,rank::text from famo_competitions.accepted_results where competition_id=$1',[f.cycleId])).rows,prior);
 });
 await check('private host privileges deny client roles, direct table writes and public RPC access',async()=>{
  const roles=(await f.q("select rolsuper,rolcanlogin,rolbypassrls,rolinherit from pg_roles where rolname='famo_competition_grant_host'")).rows[0];
  assert.deepEqual(roles,{rolsuper:false,rolcanlogin:false,rolbypassrls:false,rolinherit:false});
  for(const role of ['anon','authenticated','service_role']){
   assert.equal((await f.q("select has_schema_privilege($1,'famo_competition_rewards','USAGE') allowed",[role])).rows[0].allowed,false);
   assert.equal((await f.q("select has_function_privilege($1,'famo_competition_rewards.grant_vip(uuid,uuid,jsonb,uuid)','EXECUTE') allowed",[role])).rows[0].allowed,false);
  }
  assert.equal((await f.q("select has_table_privilege('famo_competition_grant_host','profiles','UPDATE') allowed")).rows[0].allowed,false);
  assert.equal((await f.q("select has_table_privilege('famo_competition_grant_host','famo_competition_rewards.receipts','INSERT') allowed")).rows[0].allowed,false);
  const r=await fetch(f.restURL+'/rpc/grant_vip',{method:'POST',headers:{Authorization:bearer('ordinary'),'Content-Type':'application/json'},body:JSON.stringify({})});
  assert.equal(r.status,404);
 });
 await check('review permission alone, ordinary user and forged token cannot grant',async()=>{
  await assert.rejects(()=>grant(vips[0],'viewer'),/not_authorized/);
  await assert.rejects(()=>grant(vips[0],'ordinary'),/not_authorized/);
  await assert.rejects(()=>f.commands.grantVIP(bearer()+'x',arg(vips[0])),/session_invalid/);
  assert.equal(await count(vips[0]),0);
 });
 await check('higher current VIP remains higher and expiry extends exactly seven days',async()=>{
  await resetVIP();const r=await grant(vips[0]);assert.equal(r.effective_tier,4);await assertExpiry(7,4);assert.equal(await count(vips[0]),1);
 });
 await check('equal tier extends; higher prize upgrades while preserving remaining time',async()=>{
  await resetVIP(2);await grant(vips[1]);await assertExpiry(7,2);
  await resetVIP(2);await grant(vips[2]);await assertExpiry(7,4);
 });
 await check('expired and absent entitlement activate using existing model',async()=>{
  await resetVIP(4,'2000-01-01T00:00:00Z');const a=await grant(vips[3]);assert.equal(a.effective_tier,2);assert.ok(Date.parse(a.after.expires_at)>Date.now()+6*86400000);
  await resetVIP(null,null,false);const b=await grant(vips[4]);assert.equal(b.effective_tier,2);assert.ok(Date.parse(b.after.expires_at)>Date.now()+6*86400000);
 });
 await check('replay and concurrent same-key retry extend only once, distinct grants each extend once',async()=>{
  await resetVIP();const receipts=await Promise.all(Array.from({length:6},()=>grant(vips[5])));
  for(const r of receipts)assert.deepEqual(r,receipts[0]);await assertExpiry(7,4);assert.equal(await count(vips[5]),1);
  assert.deepEqual(await grant(vips[5]),receipts[0]);await grant(vips[6]);await assertExpiry(14,4);
 });
 await check('conflicting same-key context and cross-series calls fail closed',async()=>{
  for(const change of [{reward:{kind:'vip',tier:4,days:50}},{user_id:f.users.owner.id},{reward_ordinal:99}]){
   await assert.rejects(()=>f.commands.grantVIP(bearer(),{grantId:vips[5].grant_id,expectedContext:{...vips[5].context,...change}}),/context_conflict/);
  }
  const other=createLocalRewardCommands({pool:f.db.pool,seriesId:randomUUID(),issuer:f.issuer,jwks:f.jwks});
  await assert.rejects(()=>other.grantVIP(bearer(),arg(vips[7])),/scope_invalid/);
 });
 await check('receipt-write failure rolls back VIP mutation; retry applies once',async()=>{
  await resetVIP();
  await f.q("create function famo_competition_rewards.test_fail_receipt() returns trigger language plpgsql as $$begin raise exception 'injected_receipt_failure';end$$;create trigger test_fail before insert on famo_competition_rewards.receipts for each row execute function famo_competition_rewards.test_fail_receipt()");
  try{await assert.rejects(()=>grant(vips[7]),/injected_receipt_failure/);await assertExpiry(0,4);assert.equal(await count(vips[7]),0);}
  finally{await f.q('drop trigger test_fail on famo_competition_rewards.receipts;drop function famo_competition_rewards.test_fail_receipt()');}
  await grant(vips[7]);await assertExpiry(7,4);
 });
 await check('disconnect before COMMIT rolls back VIP and receipt, retry succeeds once',async()=>{
  await resetVIP();const {proxy}=await proxyGrant(vips[8]);
  try{assert.equal(await count(vips[8]),0);proxy.cut();}finally{await proxy.stop();}
  await eventually(async()=> (await profile()).tier===4);
  await assertExpiry(0,4);assert.equal(await count(vips[8]),0);await grant(vips[8]);await assertExpiry(7,4);
 });
 await check('lost actual COMMIT response returns original receipt on retry',async()=>{
  await resetVIP();const {proxy,c,receipt,armCommitLoss}=await proxyGrant(vips[9]);
  try{
   armCommitLoss();const commit=c.query('commit').then(()=>({ok:true}),error=>({error}));
   await eventually(async()=>proxy.heldCommandTags().includes('COMMIT'));
   proxy.cut();assert.ok((await commit).error);assert.equal(await count(vips[9]),1);
   assert.deepEqual(await grant(vips[9]),receipt);await assertExpiry(7,4);notes.push({fault:'COMMIT CommandComplete held then connection cut',grant_id:vips[9].grant_id});
  }finally{await proxy.stop();}
 });
 await check('concurrent authorized VIP upgrade is observed under the profile lock',async()=>{
  await resetVIP(2);const blocker=await f.db.pool.connect();let pending;
  try{
   await blocker.query('begin');await blocker.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[f.users.owner.id]);
   await blocker.query('select public.activate_vip_plan($1,4,30)',[f.users.editor.id]);
   pending=grant(vips[10]);
   await eventually(async()=> (await f.q("select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and query like '%famo_competition_rewards.grant_vip%'")).rows[0].n>0);
   await blocker.query('commit');await pending;await assertExpiry(37,4);
  }finally{await blocker.query('rollback');blocker.release();await pending?.catch(()=>{});}
 });
 await check('Admin permission revocation during lock wait rolls back every grant effect',async()=>{
  await resetVIP();const blocker=await f.db.pool.connect();let pending;
  try{
   await blocker.query('begin');await blocker.query('select 1 from profiles where id=$1 for update',[f.users.editor.id]);
   pending=grant(vips[11]).then(value=>({value}),error=>({error}));
   await eventually(async()=> (await f.q("select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and query like '%famo_competition_rewards.grant_vip%'")).rows[0].n>0);
   await f.setPermission('owner',{can_review_competition_results:false});
   await blocker.query('commit');assert.match((await pending).error?.message||'',/not_authorized/);
   await assertExpiry(0,4);assert.equal(await count(vips[11]),0);
  }finally{await blocker.query('rollback');blocker.release();await pending;await f.setPermission('owner',{can_review_competition_results:true});}
 });
 await check('logout during profile lock wait prevents commit; new authenticated session can retry',async()=>{
  await resetVIP();const blocker=await f.db.pool.connect();let pending;
  try{
   await blocker.query('begin');await blocker.query('select 1 from profiles where id=$1 for update',[f.users.editor.id]);
   pending=grant(vips[12]).then(value=>({value}),error=>({error}));
   await eventually(async()=> (await f.q("select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and query like '%famo_competition_rewards.grant_vip%'")).rows[0].n>0);
   const logout=await f.auth('/logout',{token:f.sessions.owner.access_token,method:'POST'});assert.equal(logout.status,204);
   await blocker.query('commit');assert.match((await pending).error?.message||'',/not_authorized|session_invalid/);
   await assertExpiry(0,4);assert.equal(await count(vips[12]),0);
  }finally{await blocker.query('rollback');blocker.release();await pending;await f.login();}
  await grant(vips[12]);await assertExpiry(7,4);
 });
 await check('invalid entitlement, deleted recipient and unavailable cosmetic authority fail without receipts',async()=>{
  await resetVIP(4,'2030-10-20T00:00:00Z',false);
  await assert.rejects(()=>grant(vips[13]),/entitlement_inconsistent/);assert.equal(await count(vips[13]),0);
  await resetVIP();await f.q('update auth.users set deleted_at=clock_timestamp() where id=$1',[f.users.editor.id]);
  try{await assert.rejects(()=>grant(vips[14]),/recipient_unavailable/);assert.equal(await count(vips[14]),0);}finally{await f.q('update auth.users set deleted_at=null where id=$1',[f.users.editor.id]);}
  for(const g of grants.filter(g=>g.adapter==='authority_unavailable')){await assert.rejects(()=>grant(g),/adapter_unavailable/);assert.equal(await count(g),0);}
 });
 await check('Coins require approved full configured budget; conflicting budget reuse is rejected',async()=>{
  await assert.rejects(()=>grant(coins[0]),/budget_required/);
  await assert.rejects(()=>f.commands.approveBudget(bearer(),{competitionId:f.cycleId,coinsLimit:'424'}),/budget_insufficient/);
  const args={competitionId:f.cycleId,coinsLimit:'425'};
  const a=await f.commands.approveBudget(bearer(),args);assert.equal(a.configured_maximum,'425');
  assert.deepEqual(await f.commands.approveBudget(bearer(),args),a);
  await assert.rejects(()=>f.commands.approveBudget(bearer(),{...args,coinsLimit:'500'}),/budget_conflict/);
 });
 await check('concurrent Coins replay credits once with correct immutable wallet and reward history',async()=>{
  const before=(await f.q('select coins,gems from wallets where user_id=$1',[f.users.ordinary.id])).rows[0];
  const all=await Promise.all(Array.from({length:5},()=>grant(coins[0])));
  for(const r of all)assert.deepEqual(r,all[0]);
  const after=(await f.q('select coins,gems from wallets where user_id=$1',[f.users.ordinary.id])).rows[0];
  assert.equal(after.coins,before.coins+100);assert.equal(after.gems,before.gems);
  assert.equal((await f.q("select count(*)::int n from wallet_events where meta->>'grant_id'=$1",[coins[0].grant_id])).rows[0].n,1);
  assert.equal((await f.q("select count(*)::int n from reward_history where meta->>'grant_id'=$1",[coins[0].grant_id])).rows[0].n,1);
 });
 await check('Coins receipt failure rolls back balance, history, wallet event and budget spending',async()=>{
  const before=(await f.q('select coins from wallets where user_id=$1',[f.users.ordinary.id])).rows[0].coins;
  await f.q("create function famo_competition_rewards.test_fail_receipt() returns trigger language plpgsql as $$begin raise exception 'injected_receipt_failure';end$$;create trigger test_fail before insert on famo_competition_rewards.receipts for each row execute function famo_competition_rewards.test_fail_receipt()");
  try{
   await assert.rejects(()=>grant(coins[1]),/injected_receipt_failure/);
   assert.equal((await f.q('select coins from wallets where user_id=$1',[f.users.ordinary.id])).rows[0].coins,before);
   for(const table of ['reward_history','wallet_events'])assert.equal((await f.q("select count(*)::int n from "+table+" where meta->>'grant_id'=$1",[coins[1].grant_id])).rows[0].n,0);
   assert.equal(await count(coins[1]),0);
  }finally{await f.q('drop trigger test_fail on famo_competition_rewards.receipts;drop function famo_competition_rewards.test_fail_receipt()');}
 });
 await check('Coins lost COMMIT response and parallel distinct grants remain within budget',async()=>{
  const {proxy,c,receipt,armCommitLoss}=await proxyGrant(coins[2]);
  let other;
  try{other=grant(coins[1]);
   await eventually(async()=> (await f.q("select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and query like '%famo_competition_rewards.grant_coins%'")).rows[0].n>0);
   armCommitLoss();const pending=c.query('commit').then(()=>({ok:true}),error=>({error}));
   await eventually(async()=>proxy.heldCommandTags().includes('COMMIT'));proxy.cut();assert.ok((await pending).error);assert.deepEqual(await grant(coins[2]),receipt);await other;
  }finally{await proxy.stop();await other?.catch(()=>{});}
  await grant(coins[3]);
  const spent=(await f.q("select sum((receipt->>'coins')::integer)::int n from famo_competition_rewards.receipts where receipt->>'kind'='coins'")).rows[0].n;
  assert.equal(spent,425);assert.equal(await count(coins[3]),1);
 });
 await check('token refresh preserves grant identity; source authority and historical closed results unchanged',async()=>{
  const r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:f.sessions.owner.refresh_token}});
  assert.equal(r.status,200);f.sessions.owner=r.data;
  const prior=await grant(vips[0]);assert.deepEqual(await grant(vips[0]),prior);
  await f.assertAuthority();assert.equal((await f.q('select count(*)::int n from famo_competitions.grants')).rows[0].n,0);
  assert.equal((await f.q('select state from famo_competitions.cycles where id=$1',[f.cycleId])).rows[0].state,'settlement_pending');
  for(const table of ['grants','receipts','budgets']){
   const key=table==='grants'?'id':'competition_id';
   if(table==='receipts'){await assert.rejects(()=>f.q('delete from famo_competition_rewards.receipts'),/history_immutable/);continue;}
   await assert.rejects(()=>f.q('update famo_competition_rewards.'+table+' set '+key+'='+key),/history_immutable/);
  }
 });
 await check('local database advisors report no findings in the new private reward schema',async()=>{
  const after=await cli();fs.writeFileSync(out+'/local-advisors.json',JSON.stringify(after,null,2));
  const added=after.filter(r=>!baselineAdvisors.some(b=>b.cache_key===r.cache_key));
  fs.writeFileSync(out+'/advisor-delta.json',JSON.stringify({added,removed:baselineAdvisors.filter(b=>!after.some(r=>r.cache_key===b.cache_key))},null,2));
  assert.equal(after.filter(r=>r.metadata?.schema==='famo_competition_rewards').length,0);
  const triage=[];
  for(const finding of added){
   assert.equal(finding.level,'WARN');assert.equal(finding.name,'multiple_permissive_policies');
   const match=finding.cache_key.match(/_famo_competition_grant_host_(SELECT|INSERT|UPDATE|DELETE)$/);assert.ok(match);
   const table=finding.metadata.schema+'.'+finding.metadata.name,action=match[1];
   const rights=(await f.q("select has_table_privilege('famo_competition_grant_host',$1,$2) table_allowed,"+
    "case when $2='DELETE' then false else has_any_column_privilege('famo_competition_grant_host',$1,$2) end column_allowed",[table,action])).rows[0];
   assert.equal(rights.table_allowed,false);assert.equal(rights.column_allowed,false);
   const c=await f.db.pool.connect(),quote=x=>'"'+x.replaceAll('"','""')+'"';
   try{await c.query('begin;set local role famo_competition_grant_host');
    if(action==='SELECT')await assert.rejects(()=>c.query('select 1 from '+quote(finding.metadata.schema)+'.'+quote(finding.metadata.name)+' limit 0'),e=>e.code==='42501');
   }finally{await c.query('rollback');c.release();}
   triage.push({cache_key:finding.cache_key,relation:table,action,...rights,disposition:'Existing PUBLIC policy multiplicity enumerated for new role; table and column ACLs deny access. Policies retained unchanged.'});
  }
  fs.writeFileSync(out+'/advisor-triage.json',JSON.stringify({newSecurityErrors:0,newPrivateSchemaFindings:0,retainedPerformanceWarnings:triage},null,2));
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 if(f)await f.stop();
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,passed:results.filter(r=>r.passed).length,failed:failed?1:0,failure:failed?.message,
  results,notes,installed:f?.installed,provider:f?.evidence,productionMutation:false,realDataUsed:false,cleanup:true},null,2)+'\n');
}
if(failed)process.exitCode=1;
