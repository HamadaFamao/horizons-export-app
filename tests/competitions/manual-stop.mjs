import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';
import {fullAuthFixture} from './full-auth-fixture.mjs';import {installTrial} from './trial-release.fixture.mjs';
const out='docs/competitions/evidence/manual-stop-2026-10-14';fs.mkdirSync(out,{recursive:true});let f,failure,installation;const checks=[];
const check=async(name,fn)=>{console.log('CHECK '+name);await fn();checks.push({name,passed:true});console.log('PASS '+name);};
try{
 f=await fullAuthFixture({a11FullComposition:true,authAlgorithm:'HS256',jwtExpirySeconds:900,initialCycleDate:'2030-01-07',installCompetition:async db=>{
  installation=await installTrial(db);const c=await db.pool.connect();
  try{await c.query('begin;set local role postgres');const before=(await c.query("select n.nspname,p.proname,pg_get_functiondef(p.oid) body,p.proacl::text acl,p.proowner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private','staff_fairness_lab') order by p.oid")).rows;
  const predecessors=JSON.parse(fs.readFileSync('server/competitions/trial-release/stop-predecessors.json'));for(const x of predecessors){const a=(await c.query('select md5(pg_get_functiondef(oid)) hash,proacl::text acl,pg_get_userbyid(proowner) owner from pg_proc where oid=$1::regprocedure',[x.schema+'.'+x.signature.replace(/^famo_competitions\./,'')])).rows[0];if(a.hash!==x.definition_md5||a.acl!==x.acl)console.log('PREFLIGHT_DIFF',x.name,{actual:a,expected:{hash:x.definition_md5,acl:x.acl}});}await c.query(fs.readFileSync('server/competitions/trial-release/manual-stop-candidate.sql','utf8'));
  const after=(await c.query("select n.nspname,p.proname,pg_get_functiondef(p.oid) body,p.proacl::text acl,p.proowner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','famo_private','staff_fairness_lab') order by p.oid")).rows;
  const allowed=new Set(['competition_trial_admin','competition_admin_settings','competition_public_read']);for(let i=0;i<before.length;i++){if(allowed.has(before[i].proname)){assert.equal(after[i].acl,before[i].acl);assert.equal(after[i].proowner,before[i].proowner);}else assert.deepEqual(after[i],before[i]);}
  await c.query('commit');}catch(e){await c.query('rollback');throw e;}finally{c.release();}
 }});
 const q=(s,p)=>f.db.pool.query(s,p),login=async name=>(await f.auth('/token?grant_type=password',{data:f.credentials[name]})).data;
 let editor=await login('editor'),ordinary=await login('ordinary');
 const rpc=async(name,data,token=editor.access_token)=>{const r=await fetch(f.restURL+'/rpc/'+name,{method:'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});return {status:r.status,data:await r.json()};};
 const admin=(op,input={})=>rpc('competition_trial_admin',{p_op:op,p_input:input});
 const stop=(input,token)=>rpc('competition_trial_stop',{p_input:input},token);
 const settings=(op,input={})=>rpc('competition_admin_settings',{p_op:op,p_input:input});
 const tiers=[[1,1,10000,4],[2,2,8000,3],[3,3,5000,2],[4,10,3000,1]].map(([rank_from,rank_to,amount,tier])=>({mode:'sender',rank_from,rank_to,rewards:[{kind:'coins',amount},{kind:'vip',tier,days:7}]}));
 await q("insert into public.staff_user_permissions(user_id,can_manage_rewards) values($1,true) on conflict(user_id) do update set can_manage_rewards=true",[f.users.editor.id]);
 const saved=await settings('defaults',{expectedRevision:0,expectedPool:[],gift_pool:[{gift_id:2,enabled:true,rotation_order:0}],configuration:{title:'Big Heart test',banner:{image_url:'',alt:''},eligibility_text:'Manual stop: award or cancel.',leaderboard_display_limit:50,reward_tiers:tiers}});assert.equal(saved.status,200,JSON.stringify(saved));
 const start=async()=>{const r=await admin('start',{requestId:randomUUID(),giftId:2,expectedRevision:1,coinsBudget:44000});assert.equal(r.status,200,JSON.stringify(r));return r.data.draft;};
 const stopBody=(c,decision)=>({competitionId:c.id,expectedRevision:c.revision,decision,requestId:randomUUID()});
 await q("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
 const people=[];for(let i=0;i<13;i++){const r=await f.auth('/signup',{data:{email:'manual-stop-'+i+'@competition.test',password:randomUUID()+'!Aa9'}});assert.equal(r.status,200);people.push(r.data);}
 await q('update public.wallets set coins=100000 where user_id=any($1::uuid[])',[people.map(p=>p.user.id)]);
 const send=async(i)=>{const r=await rpc('send_gift_request',{p_request_id:randomUUID(),p_operation:'profile',p_payload:{p_gift_id:2,p_receiver_id:people[12].user.id}},people[i].access_token);assert.equal(r.status,200,JSON.stringify(r));return r;};
 const snapshot=async()=>(await q('select p.id,w.coins,p.is_vip,p.vip_number,p.vip_until::text from public.profiles p join public.wallets w on w.user_id=p.id where p.id=any($1::uuid[]) order by p.id',[people.map(x=>x.user.id)])).rows;
 let c=await start(),cancelInput=stopBody(c,'cancel');
 await check('unauthorized callers, non-Admin award execution and client reward/timestamp injection fail closed',async()=>{
  assert.equal((await stop(cancelInput,ordinary.access_token)).status,403);
  assert.equal((await stop(cancelInput,null)).status,401);
  assert.equal((await stop(stopBody(c,'award'))).status,403);
  assert.equal((await stop({...cancelInput,rewards:[{kind:'coins',amount:1}]})).status,400);
  assert.equal((await stop({...cancelInput,stopped_at:'2030-01-01'})).status,400);
  assert.equal((await admin('cancel',{competitionId:c.id,expectedRevision:c.revision})).status,409);
 });
 await check('cancel with a real Gift preserves all balances and VIP; retries cannot create awards',async()=>{
  await send(0);const before=await snapshot(),r=await stop(cancelInput);assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.summary.grant_count,0);
  assert.equal((await stop(cancelInput)).data.replayed,true);assert.equal((await stop({...cancelInput,decision:'award'})).status,403);
  assert.deepEqual(await snapshot(),before);assert.equal((await q('select count(*)::int n from famo_competitions.trial_awards')).rows[0].n,0);
  await send(0);assert.equal((await q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[c.id])).rows[0].n,1);
 });
 await q("update public.profiles set staff_role='manager' where id=$1",[f.users.editor.id]);
 c=await start();for(let i=0;i<12;i++)for(let n=0;n<12-i;n++)await send(i);
 await q("update public.profiles set is_vip=true,vip_number=case id when $1 then 1 when $2 then 4 else 2 end,vip_until=now()+interval '9 days' where id=any($3::uuid[])",[people[0].user.id,people[1].user.id,people.slice(0,3).map(x=>x.user.id)]);
 let awardInput=stopBody(c,'award'),before;
 await check('late entitlement failure rolls back earlier Coins awards, frozen results, stop receipt and state',async()=>{
  await q("update public.profiles set is_vip=false,vip_until=now()+interval '5 days' where id=$1",[people[4].user.id]);
  before=await snapshot();const r=await stop(awardInput);assert.notEqual(r.status,200,JSON.stringify(r));assert.match(r.data.message,/entitlement_inconsistent/);
  assert.deepEqual(await snapshot(),before);assert.equal((await q('select count(*)::int n from famo_competitions.trial_awards where competition_id=$1',[c.id])).rows[0].n,0);
  assert.equal((await q('select state from famo_competitions.cycles where id=$1',[c.id])).rows[0].state,'active');
  assert.equal((await q('select closed_at from famo_competitions.acceptance_windows where competition_id=$1',[c.id])).rows[0].closed_at,null);
  assert.equal((await q('select count(*)::int n from famo_competitions.accepted_results where competition_id=$1',[c.id])).rows[0].n,0);
  await q('update public.profiles set vip_until=null where id=$1',[people[4].user.id]);before=await snapshot();
 });
 await check('permission withdrawal while an award waits rolls back Coins, VIP and the manual stop',async()=>{
  const lock=await f.db.pool.connect();let pending;
  try{await lock.query('begin');const blocker=(await lock.query('select pg_backend_pid() pid')).rows[0].pid;await lock.query('select 1 from public.wallets where user_id=$1 for update',[people[0].user.id]);
  pending=stop(awardInput);let waiting=false;for(let n=0;n<25;n++){const r=await q('select exists(select 1 from pg_stat_activity where $1=any(pg_blocking_pids(pid))) waiting',[blocker]);if(r.rows[0].waiting){waiting=true;break;}await new Promise(r=>setTimeout(r,50));}assert.ok(waiting,'Award must reach the held wallet lock');
  await q('update public.staff_user_permissions set can_manage_rewards=false where user_id=$1',[f.users.editor.id]);await lock.query('commit');
  const r=await pending;assert.equal(r.status,403,JSON.stringify(r));assert.deepEqual(await snapshot(),before);
  assert.equal((await q('select state from famo_competitions.cycles where id=$1',[c.id])).rows[0].state,'active');
  assert.equal((await q('select count(*)::int n from famo_competitions.trial_awards where competition_id=$1',[c.id])).rows[0].n,0);
  }finally{await lock.query('rollback');lock.release();await pending?.catch(()=>{});await q('update public.staff_user_permissions set can_manage_rewards=true where user_id=$1',[f.users.editor.id]);}
 });
 await check('finish now grants exactly 44000 Coins and ten VIP awards; Receiver and ranks 11/12 receive nothing',async()=>{
  const concurrent=await Promise.all([stop(awardInput),stop(awardInput)]);assert.ok(concurrent.every(x=>x.status===200),JSON.stringify(concurrent));assert.equal(concurrent.filter(x=>x.data.replayed===false).length,1);const r=concurrent[0];assert.equal(r.data.summary.coins_granted,'44000');assert.equal(r.data.summary.grant_count,20);assert.equal(r.data.summary.winner_count,10);
  const after=await snapshot();for(let i=0;i<13;i++){const a=after.find(x=>x.id===people[i].user.id),b=before.find(x=>x.id===a.id);const amount=i===0?10000:i===1?8000:i===2?5000:i<10?3000:0;assert.equal(a.coins,b.coins+amount);if(i<10){assert.equal(Number(a.vip_number),i===0||i===1?4:i===2?2:1);if(i<3)assert.equal(Date.parse(a.vip_until),Date.parse((await q("select ($1::timestamptz+interval '7 days')::text expiry",[b.vip_until])).rows[0].expiry));}else assert.deepEqual(a,b);}
  assert.equal((await q('select state from famo_competitions.cycles where id=$1',[c.id])).rows[0].state,'settled');
  const board=await rpc('competition_public_read',{p_op:'leaderboard',p_input:{competitionId:c.id,mode:'sender'}},people[0].access_token);assert.equal(board.status,200);assert.equal(board.data.final,true);assert.equal(board.data.rewards_granted,true);assert.equal(board.data.rows.length,12);assert.equal(board.data.rows[10].rule_id,null);
 });
 await check('lost-response replay and competing stop choices cannot double-pay or change the completed decision',async()=>{
  const beforeRetry=await snapshot();const results=await Promise.all([stop(awardInput),stop(awardInput)]);for(const r of results){assert.equal(r.status,200);assert.equal(r.data.replayed,true);}
  assert.deepEqual(await snapshot(),beforeRetry);
  assert.equal((await stop({...awardInput,decision:'cancel'})).status,409);assert.equal((await stop({...awardInput,requestId:randomUUID()})).status,409);
  assert.equal((await stop({...cancelInput,decision:'award'})).status,409);
  assert.equal((await q('select count(*)::int n from famo_competitions.trial_awards where competition_id=$1',[c.id])).rows[0].n,20);
  const count=(await q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[c.id])).rows[0].n;await send(0);
  assert.equal((await q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[c.id])).rows[0].n,count);
 });
 await check('current permission revocation blocks replay; finished trial permits another immediate test in the same week',async()=>{
  await q('update public.staff_user_permissions set can_manage_rewards=false where user_id=$1',[f.users.editor.id]);
  assert.equal((await stop(awardInput)).status,403);
  await q('update public.staff_user_permissions set can_manage_rewards=true where user_id=$1',[f.users.editor.id]);
  const next=await start();assert.notEqual(next.id,c.id);assert.equal((await stop(stopBody(next,'cancel'))).status,200);
 });
 if(process.env.COMPETITION_STOP_BROWSER==='1')await (await import('./manual-stop-browser.mjs')).runManualStopBrowser({f,out,check,send});
}catch(e){failure=e.message;console.error(e);}finally{await f?.stop();fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,realAuth:true,installation,checks,passed:checks.length,failure},null,2));if(failure)process.exitCode=1;}
