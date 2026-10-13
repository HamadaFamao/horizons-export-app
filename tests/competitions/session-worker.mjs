import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {fork,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {rewardFixture} from './reward-execution.fixture.mjs';
import {loopbackPgProxy} from './loopback-pg-proxy.mjs';
import {installCompetitionOperations} from '../../server/competitions/local-candidate/install-operations.mjs';
import {installCompetitionWorker,workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
import {createLocalWorkerCommands} from '../../server/competitions/local-candidate/worker-commands.mjs';
import {startLocalCompetitionWorker} from '../../server/competitions/local-candidate/competition-worker.mjs';
import {runWorkerBrowser} from './session-worker-browser.mjs';
const out='docs/competitions/evidence/session-worker-2026-10-13';
fs.mkdirSync(out,{recursive:true});
const checks=[],children=new Set(),logs=[],workers=new Set();
let f,server,handler,base,commands,installed,failed,advisorsBefore,advisorsAfter,predecessors;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(e){checks.push({name,passed:false,error:e.message});throw e;}};
const until=async(fn,label,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(30);}throw Error('Timeout: '+label);};
const all={can_view_competitions:true,can_manage_competitions:true,can_publish_competitions:true,can_review_competition_results:true};
const auth=(name='owner')=>'Bearer '+f.sessions[name].access_token;
const config=()=>({pool:f.db.pool,seriesId:f.seriesId,issuer:f.issuer,jwks:f.jwks});
const step=()=>commands.step(auth(),randomUUID());
const sql=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}finally{await c.query('rollback');c.release();}};
const api=async(path,data)=>{const r=await fetch(base+'/__competition_local/api'+path,{method:data?'POST':'GET',
 headers:{Origin:base,Authorization:auth(),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});
 assert.equal(r.status,200,await r.clone().text());return r.json();};
const save=async(d,patch)=> (await api('/save',{draft:{...d,...patch},expectedRevision:d.revision,expectedPool:d.gift_pool})).draft;
const op=(operation,id,extra={})=>api('/operations',{operation,competitionId:id,...extra});
const status=id=>api('/operations/'+id);
const rewards=()=>[{id:randomUUID(),mode:'sender',rank_from:1,rank_to:1,rewards:[{kind:'coins',amount:100}]},
 {id:randomUUID(),mode:'receiver',rank_from:1,rank_to:1,rewards:[{kind:'vip',tier:2,days:7}]}];
const publish=async d=>{await op('approve_budget',d.id,{expectedRevision:d.revision,coinsLimit:'100'});await op('publish',d.id,{expectedRevision:d.revision});};
const wallet=async()=>Number((await f.q('select coins from wallets where user_id=$1',[f.users.ordinary.id])).rows[0].coins);
const vip=async()=> (await f.q('select vip_number,vip_until,is_vip from profiles where id=$1',[f.users.editor.id])).rows[0];
const receipts=async()=>Number((await f.q('select count(*)::int n from famo_competition_rewards.receipts')).rows[0].n);
const events=async id=>(await f.q('select operation,outcome,reason from famo_competition_worker.events where competition_id=$1 order by id',[id])).rows;
const send=async({key=randomUUID(),client}={})=>{
 const c=client||await f.db.pool.connect();try{
  await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[f.users.ordinary.id]);
  const r=(await c.query('select public.send_gift_request($1,$2,$3) value',[key,'profile',JSON.stringify({p_gift_id:1,p_receiver_id:f.users.editor.id})])).rows[0].value;
  assert.equal(r.success??r.result?.success,true);if(!client)await c.query('commit');return r;
 }finally{if(!client){await c.query('rollback');c.release();}}
};
const refresh=async()=>{const old=f.sessions.owner,r=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:old.refresh_token}});assert.equal(r.status,200);f.sessions.owner=r.data;return old;};
const spawn=()=>{
 const child=fork(resolve('server/competitions/local-candidate/run-local-competition-worker.mjs'),[],{windowsHide:true,
  stdio:['ignore','pipe','pipe','ipc'],env:{...process.env,COMPETITION_WORKER_LOCAL_ONLY:'synthetic',
   COMPETITION_WORKER_ACCESS_TOKEN:f.sessions.owner.access_token,COMPETITION_AUTH_ISSUER:f.issuer,
   COMPETITION_WORKER_PG_PORT:String(f.db.pool.options.port),COMPETITION_SERIES_ID:f.seriesId,COMPETITION_WORKER_INTERVAL_MS:'100'}});
 children.add(child);child.stdout.on('data',d=>logs.push(d.toString()));child.stderr.on('data',d=>logs.push(d.toString()));
 child.done=new Promise(r=>child.once('exit',(code,signal)=>{children.delete(child);r({code,signal});}));return child;
};
const stop=async child=>{if(child.connected)child.send({type:'stop'});const r=await child.done;assert.equal(r.code,0,JSON.stringify(r));};
const start=async(opts={})=>{const w=await startLocalCompetitionWorker({localOnly:'synthetic',...config(),authorizationProvider:async()=>auth(),intervalMs:100,...opts});workers.add(w);return w;};
const advisors=async()=>{const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),
 'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],
 {windowsHide:true,timeout:60000,maxBuffer:6*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});return JSON.parse(r.stdout);};
try{
 assert.ok(fs.statfsSync(resolve('.')).bavail*fs.statfsSync(resolve('.')).bsize>512*1024*1024);
 f=await rewardFixture({seedCycle:false});console.log('Full A11 / real Auth / reward fixture ready');
 await installCompetitionOperations(f.db);advisorsBefore=await advisors();
 predecessors=(await f.q(workerPredecessorsSQL)).rows;installed=await installCompetitionWorker(f.db);
 await f.setPermission('owner',all);
 commands=createLocalWorkerCommands(config());
 server=createServer((req,res)=>handler(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));
 base='http://127.0.0.1:'+server.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enableOperations:true,enablePublishedReads:true});
 const workspace=await api('/workspace');
 let future=await save({...workspace.competitions.find(c=>c.id===f.draft.id),gift_pool:workspace.gift_pool},{title:'Future manual enrollment',reward_tiers:rewards()});
 await check('local configuration and forged tokens fail closed',async()=>{
  assert.throws(()=>createLocalWorkerCommands({...config(),pool:{options:{host:'example.com',user:'competition_test'}}}));
  await assert.rejects(()=>startLocalCompetitionWorker({...config(),localOnly:'production',authorizationProvider:async()=>auth()}));
  await assert.rejects(()=>commands.step('Bearer fake',randomUUID()),e=>e.status===401);
 });
 await check('clients/service-role cannot access jobs or worker functions; trusted host has no table writes',async()=>{
  for(const role of ['anon','authenticated','service_role']){
   assert.equal((await f.q("select has_schema_privilege($1,'famo_competition_worker','USAGE') ok",[role])).rows[0].ok,false);
   assert.equal((await f.q("select has_function_privilege($1,'famo_competition_worker.step(uuid,uuid)','EXECUTE') ok",[role])).rows[0].ok,false);
   assert.equal((await f.q("select has_table_privilege($1,'famo_competition_worker.jobs','SELECT') ok",[role])).rows[0].ok,false);
  }
  assert.equal((await f.q("select has_table_privilege('famo_competition_grant_host','famo_competition_worker.jobs','UPDATE') ok")).rows[0].ok,false);
  for(const name of ['ordinary','viewer'])await assert.rejects(()=>commands.step(auth(name),randomUUID()),e=>e.code==='42501');
 });
 await check('worker never publishes or approves budget; enrollment requires an existing publication',async()=>{
  await assert.rejects(()=>commands.enroll(auth(),future.id),e=>e.code==='P0002');
  assert.equal((await step()).idle,true);assert.equal((await status(future.id)).approval,null);
  assert.equal((await status(future.id)).state,'draft');
  await publish(future);
 });
 await check('concurrent enrollment and pause/resume replay preserve one durable job and audit identity',async()=>{
  const [a,b]=await Promise.all([commands.enroll(auth(),future.id),commands.enroll(auth(),future.id)]);assert.deepEqual(a,b);
  await commands.pause(auth(),future.id);await commands.pause(auth(),future.id);assert.equal((await step()).idle,true);
  await commands.enroll(auth(),future.id);assert.equal((await commands.status(auth(),future.id)).state,'paused');
  await commands.resume(auth(),future.id);await commands.resume(auth(),future.id);
  assert.deepEqual((await events(future.id)).map(x=>x.operation),['enroll','pause','resume']);
  await assert.rejects(()=>f.q('update famo_competition_worker.jobs set operator_id=$1 where competition_id=$2',[f.users.ordinary.id,future.id]),/identity_immutable/);
  await assert.rejects(()=>f.q("delete from famo_competition_worker.events where competition_id=$1",[future.id]));
 });
 await check('server clock schedules a future cycle and two workers skip the same locked job',async()=>{
  const c=await f.db.pool.connect();try{
   await c.query('begin');await c.query('select competition_id from famo_competition_worker.jobs where competition_id=$1 for update',[future.id]);
   assert.equal((await step()).idle,true);
  }finally{await c.query('rollback');c.release();}
  const r=await step();assert.equal(r.operation,'wait');assert.equal(r.state,'waiting');
  assert.equal(Date.parse(r.next_at),Date.parse(future.starts_at));assert.equal((await step()).idle,true);
 });
 let live=await save((await api('/drafts',{cycleDate:'2030-01-13'})).draft,{title:'Worker settled local championship',
  featured_gift_id:1,gift_override_id:1,starts_at:new Date(Date.now()+6500).toISOString(),ends_at:new Date(Date.now()+14500).toISOString(),reward_tiers:rewards()});
 await publish(live);await commands.enroll(auth(),live.id);
 await sql("update wallets set coins=10000 where user_id=$1",[f.users.ordinary.id]);
 await sql("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
 await sql("update profiles set is_vip=true,vip_number=4,vip_until='2030-10-20T00:00:00Z' where id=$1",[f.users.editor.id]);
 await check('worker activates only after server start; real Gift replay counts once',async()=>{
  assert.equal((await step()).operation,'wait');await until(()=>Promise.resolve(Date.now()>Date.parse(live.starts_at)+20),'start');
  assert.equal((await step()).operation,'start');
  const key=randomUUID();await send({key});await send({key});
  assert.equal((await f.q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[live.id])).rows[0].n,1);
 });
 await check('accepted Gift lock delays freeze safely; durable bounded retry retains cutoff attribution',async()=>{
  const c=await f.db.pool.connect();try{
   await send({client:c});await c.query('set constraints all immediate');
   await until(()=>Promise.resolve(Date.now()>Date.parse(live.ends_at)+30),'end');
   const r=await step();assert.equal(r.outcome,'retry',JSON.stringify(r));assert.equal(r.last_reason,'lock_contention');
   assert.equal(r.failures,1);assert.ok(Date.parse(r.next_at)>Date.now());assert.equal((await step()).idle,true);
   assert.equal((await status(live.id)).closed_at,null);await c.query('commit');
   await until(()=>Promise.resolve(Date.now()>Date.parse(r.next_at)+20),'retry due');
  }finally{await c.query('rollback');c.release();}
  assert.equal((await step()).operation,'freeze');
  const before=await wallet();await send();assert.ok(await wallet()<before,'post-cutoff Gift itself remains valid');
  assert.deepEqual((await f.q('select mode,score::text from famo_competitions.accepted_results where competition_id=$1 order by mode',[live.id])).rows,
   [{mode:'receiver',score:'2'},{mode:'sender',score:'2'}]);
 });
 await check('worker prepares the frozen Sender Coins and Receiver VIP identities',async()=>{
  assert.equal((await step()).operation,'prepare');const s=await status(live.id);
  assert.equal(s.expected_grants,'2');assert.equal(s.grants.length,2);assert.equal(await receipts(),0);
 });
 const beforeWallet=await wallet(),beforeVip=await vip(),beforeEvents=await events(live.id);
 await check('killing the real worker process before COMMIT rolls back reward and job progress together',async()=>{
  const lock=await f.db.pool.connect();let child;
  try{
   await lock.query('select pg_advisory_lock(817226,43)');
   await f.q("create function public.fixture_worker_wait() returns trigger language plpgsql as $$begin perform pg_advisory_xact_lock(817226,43);return new;end$$;create trigger zz_fixture_worker_wait before insert on famo_competition_rewards.receipts for each row execute function public.fixture_worker_wait()");
   child=spawn();
   await until(async()=> (await f.q("select 1 from pg_stat_activity where application_name='competition_local_session_worker' and wait_event_type='Lock'")).rowCount>0,'worker receipt wait');
   child.kill('SIGKILL');await child.done;
   await until(async()=> (await f.q("select 1 from pg_stat_activity where application_name='competition_local_session_worker'")).rowCount===0,'crashed connection removed');
  }finally{
   if(child&&children.has(child)){child.kill('SIGKILL');await child.done;}
   await lock.query('select pg_advisory_unlock(817226,43)');lock.release();
   await f.q('drop trigger if exists zz_fixture_worker_wait on famo_competition_rewards.receipts;drop function if exists public.fixture_worker_wait()');
  }
  assert.equal(await receipts(),0);assert.equal(await wallet(),beforeWallet);assert.deepEqual(await vip(),beforeVip);assert.deepEqual(await events(live.id),beforeEvents);
 });
 await check('domain failure rolls back reward, blocks the job, and requires explicit resume',async()=>{
  await f.q("create function public.fixture_worker_reject() returns trigger language plpgsql as $$begin raise exception 'private synthetic failure';end$$;create trigger zz_fixture_worker_reject before insert on famo_competition_rewards.receipts for each row execute function public.fixture_worker_reject()");
  try{const r=await step();assert.equal(r.state,'blocked');assert.equal(r.last_reason,'operation_rejected');
   assert.ok(!JSON.stringify(r).includes('private synthetic'));assert.equal((await step()).idle,true);
   assert.equal(await wallet(),beforeWallet);assert.deepEqual(await vip(),beforeVip);assert.equal(await receipts(),0);
  }finally{await f.q('drop trigger zz_fixture_worker_reject on famo_competition_rewards.receipts;drop function public.fixture_worker_reject()');}
  await commands.resume(auth(),live.id);assert.equal((await commands.status(auth(),live.id)).state,'ready');
 });
 await check('revoking authority during reward lock wait rolls back every effect including job progress',async()=>{
  const lock=await f.db.pool.connect();let pending;const prior=await events(live.id);
  try{
   await lock.query('begin');await lock.query('select id from profiles where id=any($1::uuid[]) for update',[[f.users.editor.id,f.users.ordinary.id]]);
   pending=step().then(value=>({value}),error=>({error}));
   await until(async()=> (await f.q("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'select famo_competition_worker.step%'")).rowCount>0,'grant profile wait');
   await f.setPermission('owner',{can_review_competition_results:false});await lock.query('commit');
   assert.equal((await pending).error?.code,'42501');
  }finally{await lock.query('rollback');lock.release();if(pending)await pending;await f.setPermission('owner',{can_review_competition_results:true});}
  assert.equal(await receipts(),0);assert.equal(await wallet(),beforeWallet);assert.deepEqual(await vip(),beforeVip);assert.deepEqual(await events(live.id),prior);
 });
 await check('real TCP disconnect after COMMIT preserves receipt and progress with no duplicate grant',async()=>{
  const proxy=await loopbackPgProxy(f.db);let pending;
  try{
   const pool={options:f.db.pool.options,connect:async()=>({
    query:(s,p)=>{if(/^commit\b/i.test(s))proxy.hold();return proxy.client.query(s,p);},release:()=>{}
   })};
   pending=createLocalWorkerCommands({...config(),pool}).step(auth(),randomUUID()).then(value=>({value}),error=>({error}));
   await until(async()=>await receipts()===1&&proxy.heldCommandTags().includes('COMMIT'),'durable commit with response withheld');
   proxy.cut();assert.ok((await pending).error);
   assert.equal((await events(live.id)).filter(e=>e.operation==='grant'&&e.outcome==='progress').length,1);
  }finally{proxy.cut();if(pending)await pending;await proxy.stop();}
 });
 await check('two restarted worker processes finish once, preserve higher VIP and respect approved Coins budget',async()=>{
  const a=spawn(),b=spawn();
  try{await until(async()=> (await commands.status(auth(),live.id)).state==='complete','worker completion');}
  finally{await stop(a);await stop(b);}
  assert.equal(await receipts(),2);assert.equal(await wallet(),beforeWallet+100);
  const v=await vip();assert.equal(v.vip_number,'4');
  const expected=(await f.q("select $1::timestamptz + interval '7 days' expected",[beforeVip.vip_until])).rows[0].expected;
  assert.equal(v.vip_until.toISOString(),expected.toISOString());
  const s=await status(live.id);assert.equal(s.state,'settled');assert.equal(s.budget.spent,'100');assert.ok(s.grants.every(g=>g.state==='granted'));
  assert.equal((await events(live.id)).filter(e=>e.operation==='grant'&&e.outcome==='progress').length,2);
  for(let i=0;i<3;i++)assert.equal((await step()).idle,true);
  assert.equal(await receipts(),2);assert.equal(await wallet(),beforeWallet+100);assert.deepEqual(await vip(),v);
 });
 await check('crossing ends_at while activation waits retries into freeze and finishes a missed empty cycle',async()=>{
  let race=await save((await api('/drafts',{cycleDate:'2030-01-20'})).draft,{title:'Activation deadline race',
   featured_gift_id:1,gift_override_id:1,starts_at:new Date(Date.now()+3000).toISOString(),ends_at:new Date(Date.now()+3800).toISOString(),reward_tiers:rewards()});
  await publish(race);await commands.enroll(auth(),race.id);
  await f.q("create function public.fixture_worker_start_delay() returns trigger language plpgsql as $$begin if new.id::text=tg_argv[0] and new.state='active' then perform pg_sleep(greatest(0,extract(epoch from new.ends_at-clock_timestamp())+0.03));end if;return new;end$$");
  await f.q("create trigger aa_fixture_worker_start_delay before update on famo_competitions.cycles for each row execute function public.fixture_worker_start_delay('"+race.id+"')");
  try{
   await until(()=>Promise.resolve(Date.now()>Date.parse(race.starts_at)+20),'race start');
   const r=await step();assert.equal(r.operation,'start');assert.equal(r.state,'retry',JSON.stringify(r));assert.equal(r.last_reason,'lifecycle_changed');
   assert.equal((await status(race.id)).state,'scheduled');
   await until(()=>Promise.resolve(Date.now()>Date.parse(r.next_at)+20),'race retry');
   assert.equal((await step()).operation,'freeze');assert.equal((await step()).operation,'finish');
   assert.equal((await status(race.id)).state,'settled');assert.equal((await status(race.id)).expected_grants,'0');
   assert.equal(await receipts(),2);
  }finally{await f.q('drop trigger aa_fixture_worker_start_delay on famo_competitions.cycles;drop function public.fixture_worker_start_delay()');}
 });
 await check('provider refresh keeps the pinned session, observer failure cannot interrupt work',async()=>{
  const w=await start({onEvent:()=>{throw Error('observer only');}});
  try{await until(()=>Promise.resolve(w.status().ticks>0),'first tick');const before=w.status().ticks;
   const old=await refresh();assert.notEqual(f.sessions.owner.access_token,old.access_token);
   await until(()=>Promise.resolve(w.status().ticks>before+1),'refresh ticks');assert.equal(w.status().phase,'running');
  }finally{await w.stop();}
 });
 await check('switching account halts a running worker and leaks no principal or tokens to logs',async()=>{
  let token=auth();const w=await start({authorizationProvider:async()=>token,onEvent:s=>logs.push(JSON.stringify(s))});
  await until(()=>Promise.resolve(w.status().ticks>0),'account test running');token=auth('ordinary');
  await w.finished;assert.equal(w.status().phase,'authorization_required');assert.equal(w.status().running,false);
 });
 await check('new session needs explicit same-operator resume; old-session worker halts',async()=>{
  let token=auth();const w=await start({authorizationProvider:async()=>token});
  await until(()=>Promise.resolve(w.status().ticks>0),'old session running');
  await f.login();token=auth();await w.finished;assert.equal(w.status().phase,'authorization_required');
  assert.equal((await commands.status(auth(),future.id)).session_matches,false);
  await assert.rejects(()=>commands.enroll(auth(),future.id),e=>e.code==='40001');
  await assert.rejects(()=>commands.resume(auth('ordinary'),future.id),e=>e.code==='42501');
  await commands.resume(auth(),future.id);assert.equal((await commands.status(auth(),future.id)).session_matches,true);
  assert.equal((await step()).operation,'wait');
 });
 await check('provider logout halts the worker even while its JWT remains cryptographically valid',async()=>{
  const w=await start();await until(()=>Promise.resolve(w.status().ticks>0),'logout worker running');
  assert.equal((await f.auth('/logout',{method:'POST',token:f.sessions.owner.access_token})).status,204);
  await w.finished;assert.equal(w.status().phase,'authorization_required');
  await assert.rejects(()=>step(),e=>e.status===401);await f.login();
 });
 await check('real Auth session expiry halts the worker without changing grants',async()=>{
  const w=await start();await until(()=>Promise.resolve(w.status().ticks>0),'expiry worker running');
  const {session_id}=JSON.parse(Buffer.from(f.sessions.owner.access_token.split('.')[1],'base64url'));
  await sql("update auth.sessions set not_after=clock_timestamp()-interval '1 second' where id=$1",[session_id]);
  await w.finished;assert.equal(w.status().phase,'authorization_required');assert.equal(await receipts(),2);await f.login();
 });
 await check('real runner graceful stop and immediate startup stop leave no worker connections',async()=>{
  const child=spawn();await until(()=>Promise.resolve(logs.some(s=>s.includes('"ticks":'))),'process status');await stop(child);
  const early=spawn();early.send({type:'stop'});assert.equal((await early.done).code,0);
  assert.equal((await f.q("select 1 from pg_stat_activity where application_name='competition_local_session_worker'")).rowCount,0);
 });
 await runWorkerBrowser({f,out,check,competition:live});
 await check('existing function owners/ACLs/guards unchanged; worker adds no advisor findings or sensitive logs',async()=>{
  await f.assertAuthority();
  assert.deepEqual((await f.q(workerPredecessorsSQL)).rows.filter(x=>x.schema!=='famo_competition_worker'),predecessors);
  advisorsAfter=await advisors();const keys=x=>x.map(v=>v.cache_key||JSON.stringify(v)).sort();assert.deepEqual(keys(advisorsAfter),keys(advisorsBefore));
  for(const secret of [...Object.values(f.users).map(u=>u.id),...Object.values(f.sessions).flatMap(s=>[s.access_token,s.refresh_token])])assert.ok(!logs.join('').includes(secret));
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 for(const w of workers)await w.stop();
 for(const child of [...children]){child.kill('SIGKILL');await child.done;}
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,complete:!failed,checks,passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,setup_error:failed&&!checks.some(x=>!x.passed)?failed.message:null,installed},null,2));
 if(advisorsBefore)fs.writeFileSync(out+'/advisors-before.json',JSON.stringify(advisorsBefore,null,2));
 if(advisorsAfter)fs.writeFileSync(out+'/advisors-after.json',JSON.stringify(advisorsAfter,null,2));
 if(server)await new Promise(r=>{server.close(r);server.closeAllConnections();});
 if(f)await f.stop();
}
if(failed)process.exitCode=1;
