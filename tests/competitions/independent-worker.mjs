import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {randomUUID,generateKeyPairSync,sign} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {rewardFixture} from './reward-execution.fixture.mjs';
import {installCompetitionOperations} from '../../server/competitions/local-candidate/install-operations.mjs';
import {installCompetitionWorker,workerPredecessorsSQL} from '../../server/competitions/local-candidate/install-worker.mjs';
import {installIndependentWorker,machineChanges} from '../../server/competitions/local-candidate/install-independent-worker.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
import {createLocalMachineAdmin} from '../../server/competitions/local-candidate/machine-admin.mjs';
import {createLocalMachineGateway,createIsolatedLocalMachineGateway,machineIssuer,machinePath,digest} from '../../server/competitions/local-candidate/machine-gateway.mjs';
import {createLocalMachineClient,startIndependentLocalWorker} from '../../server/competitions/local-candidate/independent-worker.mjs';
import {createLocalWorkerCommands} from '../../server/competitions/local-candidate/worker-commands.mjs';
import {runWorkerBrowser} from './session-worker-browser.mjs';
import {prepareRelease} from './release-checks.mjs';
import {runReleaseProcesses} from './release-processes.mjs';
import {quiesceLocalGateway} from '../../server/competitions/release-candidate/quiesce.mjs';
const releaseMode=process.env.COMPETITION_RELEASE_REHEARSAL==='1';
const out='docs/competitions/evidence/'+(releaseMode?'gateway-release-2026-10-13':process.env.COMPETITION_RELEASE_REHEARSAL==='legacy-regression'?'gateway-legacy-regression-2026-10-13':'independent-worker-2026-10-13');fs.mkdirSync(out,{recursive:true});
let f,server,handler,gateway,base,admin,failed,installed,before,after,advisorsBefore,advisorsAfter,holdCommit=false,commitWaiting=false,releaseCommit,commitGate,dropReply=false;
const checks=[],logs=[],workers=[],gatewayEvents=[];let gatewayPool;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(e){checks.push({name,passed:false,error:e.message});throw e;}};
const until=async(fn,label,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(30);}throw Error('Timeout '+label);};
const token=(name='owner')=>'Bearer '+f.sessions[name].access_token;
const sql=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}finally{await c.query('rollback');c.release();}};
const api=async(path,data)=>{const r=await fetch(base+'/__competition_local/api'+path,{method:data?'POST':'GET',headers:{Origin:base,Authorization:token(),...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined});assert.equal(r.status,200,await r.clone().text());return r.json();};
const op=(operation,id,extra={})=>api('/operations',{operation,competitionId:id,...extra});
const rewards=()=>[{id:randomUUID(),mode:'sender',rank_from:1,rank_to:1,rewards:[{kind:'coins',amount:100}]},{id:randomUUID(),mode:'receiver',rank_from:1,rank_to:1,rewards:[{kind:'vip',tier:2,days:7}]}];
const save=async(d,patch)=> (await api('/save',{draft:{...d,...patch},expectedRevision:d.revision,expectedPool:d.gift_pool})).draft;
const publish=async d=>{await op('approve_budget',d.id,{expectedRevision:d.revision,coinsLimit:'100'});await op('publish',d.id,{expectedRevision:d.revision});};
const newMachine=()=>{const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});return {machineId:randomUUID(),keyId:randomUUID(),privateKey:keys.privateKey,jwk:{...keys.publicKey.export({format:'jwk'}),alg:'ES256'},expiresAt:new Date(Date.now()+1800000).toISOString()};};
const register=m=>admin.register(token(),m);
const delegate=async(m,c,expiresAt=new Date(Date.now()+600000).toISOString())=>{const d={delegationId:randomUUID(),machineId:m.machineId,seriesId:f.seriesId,competitionId:c.id,expiresAt};await admin.delegate(token(),d);return d;};
const client=m=>createLocalMachineClient({origin:base,...m});
const state=async d=>(await f.q('select * from famo_competition_machine.jobs where delegation_id=$1',[d.delegationId])).rows[0];
const receipts=async()=> (await f.q('select count(*)::int n from famo_competition_rewards.receipts')).rows[0].n;
const wallet=async()=>Number((await f.q('select coins from wallets where user_id=$1',[f.users.ordinary.id])).rows[0].coins);
const vip=async()=> (await f.q('select vip_number,vip_until,is_vip from profiles where id=$1',[f.users.editor.id])).rows[0];
const result=async(m,d)=>{const r=await client(m).step(d.delegationId);assert.equal(r.status,200,JSON.stringify(r));return r.data;};
const customProof=(m,d,{claims={},headers={},body=JSON.stringify({delegation_id:d.delegationId}),key=m.privateKey}={})=>{
 const now=Math.floor(Date.now()/1000),h={alg:'ES256',typ:'JWT',kid:m.keyId,...headers};
 const p={iss:machineIssuer,aud:base,sub:m.machineId,jti:randomUUID(),iat:now,exp:now+30,htm:'POST',htu:base+machinePath,body_sha256:digest(body),...claims};
 const encoded=Buffer.from(JSON.stringify(h)).toString('base64url')+'.'+Buffer.from(JSON.stringify(p)).toString('base64url');
 return {token:encoded+'.'+sign('sha256',Buffer.from(encoded),{key,dsaEncoding:'ieee-p1363'}).toString('base64url'),body,expiresAt:p.exp*1000};
};
const hold=()=>{holdCommit=true;commitWaiting=false;commitGate=new Promise(r=>releaseCommit=r);};
const unblock=()=>{releaseCommit?.();releaseCommit=null;};
const revokeWhileWaiting=async(m,d,action)=>{
 const lock=await f.db.pool.connect();let pending;
 try{
  await lock.query('begin');await lock.query('select id from profiles where id=any($1::uuid[]) for update',[[f.users.ordinary.id,f.users.editor.id]]);
  pending=client(m).step(d.delegationId);
  await until(async()=> (await f.q("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'select famo_competition_machine.step%'")).rowCount>0,'machine reward lock');
  await action();await lock.query('commit');assert.equal((await pending).status,403);
 }finally{await lock.query('rollback');lock.release();if(pending)await pending;}
};
const advisors=async()=>{const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],{windowsHide:true,timeout:60000,maxBuffer:6*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});return JSON.parse(r.stdout);};
try{
 f=await rewardFixture({seedCycle:false});console.log('Real Auth/full A11 fixture ready');
 await installCompetitionOperations(f.db);await installCompetitionWorker(f.db);before=(await f.q(workerPredecessorsSQL)).rows;
 advisorsBefore=await advisors();
 if(releaseMode){const r=await prepareRelease({f,check});gatewayPool=r.pool;installed={...r.installed,changedDefinitions:machineChanges};}
 else installed=await installIndependentWorker(f.db);
 after=(await f.q(workerPredecessorsSQL)).rows;
 await f.setPermission('owner',{can_view_competitions:true,can_manage_competitions:true,can_publish_competitions:true,can_review_competition_results:true});
 admin=createLocalMachineAdmin({pool:f.db.pool,issuer:f.issuer,jwks:f.jwks});
 server=createServer((req,res)=>{
  if(req.url===machinePath){
   if(dropReply){dropReply=false;const end=res.end.bind(res);res.end=(...a)=>{if(res.statusCode===200){res.destroy();return res;}return end(...a);};}
   return gateway(req,res);
  }return handler(req,res);
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base,enableOperations:true,enablePublishedReads:true});
 const wrappedPool={options:(gatewayPool||f.db.pool).options,connect:async()=>{const c=await (gatewayPool||f.db.pool).connect();let stepQuery=false;return {
  query:async(s,p)=>{if(s.startsWith('select famo_competition_machine.step'))stepQuery=true;
   if(/^commit\b/i.test(s)&&stepQuery&&holdCommit){holdCommit=false;commitWaiting=true;await commitGate;}return c.query(s,p);},
  release:e=>c.release(e)
 };}};
 const makeGateway=options=>(releaseMode?createIsolatedLocalMachineGateway:createLocalMachineGateway)({pool:wrappedPool,origin:base,onEvent:event=>gatewayEvents.push(event),...options});
 gateway=makeGateway();
 const m=newMachine(),other=newMachine();let live,d;
 const w=await api('/workspace');let future=await save({...w.competitions.find(c=>c.id===f.draft.id),gift_pool:w.gift_pool},{title:'Future machine scope',reward_tiers:rewards()});
 await check('only four declared definitions change; existing owners/ACLs and unrelated guards remain',async()=>{
  assert.equal(installed.changedDefinitions.length,4);
  for(const old of before){const now=after.find(x=>x.schema===old.schema&&x.identity===old.identity);assert.equal(now.owner,old.owner);assert.equal(now.acl,old.acl);if(!machineChanges.includes(old.identity))assert.deepEqual(now,old);}
 });
 await check('machine schema, context and authority helpers are inaccessible to clients/service_role',async()=>{
  for(const role of ['anon','authenticated','service_role']){
   assert.equal((await f.q("select has_schema_privilege($1,'famo_competition_machine','USAGE') ok",[role])).rows[0].ok,false);
   assert.equal((await f.q("select has_function_privilege($1,'famo_competition_machine.step(uuid,uuid,text,timestamptz,uuid)','EXECUTE') ok",[role])).rows[0].ok,false);
  }
  assert.equal((await f.q("select has_table_privilege('famo_competition_machine_host','famo_competition_machine.contexts','INSERT') ok")).rows[0].ok,false);
  const c=await f.db.pool.connect();try{await c.query('begin;set local role famo_competition_machine_host');
   await assert.rejects(()=>c.query('select famo_competition_machine.context_actor()'),e=>e.code==='42501');
  }finally{await c.query('rollback');c.release();}
 });
 await check('real Admin registers immutable public key; Staff, forged sessions and private key material are denied',async()=>{
  await assert.rejects(()=>admin.register(token('viewer'),m),e=>e.code==='42501');
  await assert.rejects(()=>admin.register('Bearer fake',m),e=>e.status===401);
  await assert.rejects(()=>admin.register(token(),{...m,jwk:{...m.jwk,d:'secret'}}),/public_key/);
  await assert.rejects(()=>admin.register(token(),{...m,machineId:f.users.owner.id}),/registration_invalid/);
  await register(m);await register(m);await register(other);
  await assert.rejects(()=>admin.register(token(),{...m,jwk:other.jwk}),e=>e.code==='40001');
  await assert.rejects(()=>f.q('update famo_competition_machine.machines set jwk=$1 where id=$2',[JSON.stringify(other.jwk),m.machineId]),/immutable/);
 });
 await check('delegation requires publication and approved immutable budget; worker cannot approve or publish',async()=>{
  await assert.rejects(()=>delegate(m,future),e=>e.code==='P0002');await publish(future);
  const bad=await fetch(base+'/__competition_machine_local/v1/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.notEqual(bad.status,200);
 });
 const fd=await delegate(m,future);
 if(releaseMode)await runReleaseProcesses({pool:gatewayPool,machine:m,delegation:fd,check,out});
 if(releaseMode){
  await check('gateway rejects body abuse, bounds rate and exposes only redacted aggregate telemetry',async()=>{
   const response=await fetch(base+machinePath,{method:'POST',headers:{'Content-Type':'application/json'},body:'x'.repeat(257)});
   assert.equal(response.status,413);
   gateway=makeGateway({limits:{burst:1,refillPerSecond:1,maxConcurrent:1}});
   assert.equal((await client(m).step(fd.delegationId)).status,200);
   assert.equal((await client(m).step(fd.delegationId)).status,429);
   assert.equal(gateway.status().limited,1);assert.equal(gateway.status().active,0);
   assert.ok(gatewayEvents.length>0);
   for(const event of gatewayEvents)assert.deepEqual(Object.keys(event).sort(),['durationMs','event','outcome','status']);
   gateway=makeGateway();
  });
  await check('unexpected gateway role/schema privilege drift fails closed before running a signed step',async()=>{
   await sql('grant usage on schema public to famo_competition_gateway_login');
   try{assert.equal((await client(m).step(fd.delegationId)).status,500);}
   finally{await sql('revoke usage on schema public from famo_competition_gateway_login');}
   assert.equal((await client(m).step(fd.delegationId)).status,200);
  });
  await check('inbound role, column and sequence grants are detected as Security drift',async()=>{
   const cases=[
    ['grant famo_competition_machine_host to authenticated','revoke famo_competition_machine_host from authenticated'],
    ['grant select(jti) on famo_competition_machine.requests to famo_competition_machine_host','revoke select(jti) on famo_competition_machine.requests from famo_competition_machine_host'],
    ['grant usage on sequence famo_competition_machine.events_id_seq to famo_competition_machine_host','revoke usage on sequence famo_competition_machine.events_id_seq from famo_competition_machine_host']
   ];
   for(const [grant,revoke] of cases){await sql(grant);try{assert.equal((await client(m).step(fd.delegationId)).status,500);}finally{await sql(revoke);}}
   assert.equal((await client(m).step(fd.delegationId)).status,200);
  });
 }
 await check('signature, expiry, issuer, audience, method, body and algorithm confusion all fail closed',async()=>{
  for(const opts of [{key:other.privateKey},{claims:{aud:'wrong'}},{claims:{iss:'wrong'}},{claims:{exp:1}},{claims:{iat:Math.floor(Date.now()/1000)+10}},{claims:{htm:'GET'}},{claims:{body_sha256:'bad'}},{claims:{role:'service_role'}},{headers:{jwk:other.jwk}},{headers:{alg:'HS256'}}]){
   const r=await client(m).send(customProof(m,fd,opts));assert.equal(r.status,401,JSON.stringify(r));
  }
  const r=await client(other).step(fd.delegationId);assert.equal(r.status,403);
 });
 await check('signed jti replay returns the same durable result; conflicting reuse is rejected',async()=>{
  const request=await client(m).proof(fd.delegationId);const [a,b]=await Promise.all([client(m).send(request),client(m).send(request)]);
  assert.equal(a.status,200);assert.deepEqual(a,b);const claims=JSON.parse(Buffer.from(request.token.split('.')[1],'base64url'));
  assert.equal((await client(m).send(customProof(m,fd,{claims:{...claims,exp:claims.exp-1}}))).status,409);
  assert.equal((await f.q('select count(*)::int n from famo_competition_machine.requests where machine_id=$1 and jti=$2',[m.machineId,claims.jti])).rows[0].n,1);
 });
 await check('explicit delegation survives real provider logout; an ordinary user still cannot revoke it',async()=>{
  assert.equal((await f.auth('/logout',{method:'POST',token:f.sessions.owner.access_token})).status,204);
  assert.equal((await client(m).step(fd.delegationId)).status,200);
  await assert.rejects(()=>admin.revoke(token('ordinary'),{machineId:m.machineId}),e=>e.code==='42501');
  await f.login();
 });
 await check('independent loop replaces an expired proof after actual network delay without needing Admin login',async()=>{
  const normal=client(m);let first=true,delayed=true;
  const delayedClient={
   proof:async id=>{if(!first)return normal.proof(id);first=false;const now=Math.floor(Date.now()/1000);return customProof(m,fd,{claims:{iat:now,exp:now+1}});},
   send:async request=>{if(delayed){delayed=false;await delay(1150);}return normal.send(request);}
  };
  const w=startIndependentLocalWorker({client:delayedClient,delegationId:fd.delegationId,intervalMs:100,onEvent:s=>logs.push(s)});workers.push(w);
  try{await until(()=>Promise.resolve(w.status().ticks>0),'fresh proof accepted');assert.ok(w.status().retries>0);assert.equal(w.status().phase,'running');}
  finally{await w.stop();}
 });
 live=await save((await api('/drafts',{cycleDate:'2030-01-13'})).draft,{title:'Worker settled local championship',featured_gift_id:1,gift_override_id:1,starts_at:new Date(Date.now()+15000).toISOString(),ends_at:new Date(Date.now()+22000).toISOString(),reward_tiers:rewards()});
 await publish(live);d=await delegate(m,live);
 await sql('update wallets set coins=10000 where user_id=$1',[f.users.ordinary.id]);
 await sql("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
 await sql("update profiles set is_vip=true,vip_number=4,vip_until='2030-10-20T00:00:00Z' where id=$1",[f.users.editor.id]);
 await check('independent machine drives the unchanged Gift acceptance lifecycle and frozen reward preparation',async()=>{
  assert.equal((await result(m,d)).operation,'wait');await until(()=>Promise.resolve(Date.now()>Date.parse(live.starts_at)+20),'start');
  assert.equal((await result(m,d)).operation,'start');
  const c=await f.db.pool.connect();try{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[f.users.ordinary.id]);
   const r=(await c.query('select send_gift_request($1,$2,$3) value',[randomUUID(),'profile',JSON.stringify({p_gift_id:1,p_receiver_id:f.users.editor.id})])).rows[0].value;
   assert.equal(r.success??r.result?.success,true);await c.query('commit');
  }finally{await c.query('rollback');c.release();}
  await until(()=>Promise.resolve(Date.now()>Date.parse(live.ends_at)+20),'end');assert.equal((await result(m,d)).operation,'freeze');
  assert.equal((await result(m,d)).operation,'prepare');assert.equal(await receipts(),0);
 });
 const bw=await wallet(),bv=await vip();
 await check('approver permission revocation during reward wait rolls back award, receipt and progress',async()=>{
  await revokeWhileWaiting(m,d,()=>f.setPermission('owner',{can_review_competition_results:false}));
  assert.equal(await receipts(),0);assert.equal(await wallet(),bw);assert.deepEqual(await vip(),bv);
  assert.equal((await f.q('select count(*)::int n from famo_competition_machine.contexts')).rows[0].n,0);
  await f.setPermission('owner',{can_review_competition_results:true});
 });
 await check('delegation revocation during reward wait fails closed and explicit re-delegation reuses frozen grants',async()=>{
  await revokeWhileWaiting(m,d,()=>admin.revoke(token(),{machineId:m.machineId,delegationId:d.delegationId}));
  assert.equal((await client(m).step(d.delegationId)).status,403);assert.equal(await receipts(),0);
  await admin.revoke(token(),{machineId:m.machineId,delegationId:d.delegationId});
  d=await delegate(m,live);assert.equal((await f.q('select count(*)::int n from famo_competition_rewards.grants')).rows[0].n,2);
 });
 await check('machine key revocation during a blocked reward aborts execution, including valid signed proofs',async()=>{
  await admin.revoke(token(),{machineId:m.machineId,delegationId:d.delegationId});
  const od=await delegate(other,live);
  await revokeWhileWaiting(other,od,()=>admin.revoke(token(),{machineId:other.machineId}));
  assert.equal((await client(other).step(od.delegationId)).status,403);assert.equal(await receipts(),0);
  await admin.revoke(token(),{machineId:other.machineId,delegationId:od.delegationId});d=await delegate(m,live);
 });
 await check('delegation expiry while a grant is waiting rolls everything back; expiry cannot be extended in place',async()=>{
  await admin.revoke(token(),{machineId:m.machineId,delegationId:d.delegationId});
  d=await delegate(m,live,new Date(Date.now()+1000).toISOString());
  await revokeWhileWaiting(m,d,()=>until(()=>Promise.resolve(Date.now()>Date.parse(d.expiresAt)+25),'delegation expiry'));
  assert.equal(await receipts(),0);
  await assert.rejects(()=>f.q("update famo_competition_machine.delegations set expires_at=clock_timestamp()+interval '1 hour' where id=$1",[d.delegationId]),/immutable/);
  await admin.revoke(token(),{machineId:m.machineId,delegationId:d.delegationId});d=await delegate(m,live);
 });
 await check('lock contention returns a durable retry with bounded server-clock delay and no partial award',async()=>{
  const c=await f.db.pool.connect();let r;
  try{await c.query('begin');await c.query('select id from profiles where id=any($1::uuid[]) for update',[[f.users.ordinary.id,f.users.editor.id]]);
   r=await result(m,d);assert.equal(r.outcome,'retry');assert.equal(await receipts(),0);assert.ok(Date.parse(r.next_at)>Date.now());
  }finally{await c.query('rollback');c.release();}
  await until(()=>Promise.resolve(Date.now()>Date.parse(r.next_at)+20),'retry due');
 });
 await check('proof expiry at deferred COMMIT check rejects a completed but uncommitted reward',async()=>{
  hold();let pending;
  try{const now=Math.floor(Date.now()/1000),request=customProof(m,d,{claims:{iat:now,exp:now+3}});
   pending=client(m).send(request);await until(()=>Promise.resolve(commitWaiting),'commit withheld');
   await until(()=>Promise.resolve(Date.now()>request.expiresAt+50),'proof expiry');unblock();assert.equal((await pending).status,403);
  }finally{unblock();if(pending)await pending;}
  assert.equal(await receipts(),0);assert.equal(await wallet(),bw);assert.deepEqual(await vip(),bv);
 });
 await check('lost HTTP acknowledgement and exact retry produce one durable reward receipt',async()=>{
  const request=await client(m).proof(d.delegationId);dropReply=true;await assert.rejects(()=>client(m).send(request));
  assert.equal(await receipts(),1);
  if(releaseMode){
   // Recreate both listener and handler; durable replay is not an in-memory cache.
   const port=server.address().port;await new Promise(r=>{server.close(r);server.closeAllConnections();});
   gateway=makeGateway();server=createServer((req,res)=>req.url===machinePath?gateway(req,res):handler(req,res));
   await new Promise(r=>server.listen(port,'127.0.0.1',r));
  }
  const [a,b]=await Promise.all([client(m).send(request),client(m).send(request)]);assert.equal(a.status,200);assert.deepEqual(a,b);assert.equal(await receipts(),1);
 });
 await check('two independent signed worker loops finish without duplicated Coins or VIP extension',async()=>{
  const a=startIndependentLocalWorker({client:client(m),delegationId:d.delegationId,intervalMs:100,onEvent:s=>logs.push(s)});
  const b=startIndependentLocalWorker({client:client(m),delegationId:d.delegationId,intervalMs:100,onEvent:s=>logs.push(s)});workers.push(a,b);
  await Promise.all([a.finished,b.finished]);assert.equal(a.status().phase,'complete');assert.equal(b.status().phase,'complete');
  assert.equal(await receipts(),2);assert.equal(await wallet(),bw+100);
  const v=await vip();assert.equal(v.vip_number,'4');assert.equal(v.vip_until.toISOString(),(await f.q("select $1::timestamptz+interval '7 days' expected",[bv.vip_until])).rows[0].expected.toISOString());
  const s=await api('/operations/'+live.id);assert.equal(s.state,'settled');assert.equal(s.budget.spent,'100');
  assert.equal((await f.q('select count(*)::int n from famo_competition_rewards.receipts where actor_id=$1',[m.machineId])).rows[0].n,2);
 });
 await check('final authority seal serializes accepted execution before revocation acknowledgement',async()=>{
  hold();let pending,revoking,revoked=false;
  try{
   pending=client(m).step(fd.delegationId);await until(()=>Promise.resolve(commitWaiting),'final sealed request');
   revoking=admin.revoke(token(),{machineId:m.machineId}).then(r=>{revoked=true;return r;});
   await until(async()=> (await f.q("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'select famo_competition_machine.revoke%'")).rowCount>0,'revocation waits for seal');
   assert.equal(revoked,false);unblock();assert.equal((await pending).status,200);await revoking;
  }finally{unblock();if(pending)await pending;if(revoking)await revoking;}
  assert.equal((await client(m).step(fd.delegationId)).status,403);
 });
 await check('independent worker stops on machine revocation and cannot use a fresh forged Admin claim',async()=>{
  const w=startIndependentLocalWorker({client:client(m),delegationId:fd.delegationId,intervalMs:100});workers.push(w);await w.finished;assert.equal(w.status().phase,'authorization_required');
  assert.equal((await client(m).send(customProof(m,fd,{claims:{role:'service_role'}}))).status,403);
 });
 if(releaseMode)await check('explicit new-key replacement completes a settled cycle without repeating existing reward grants',async()=>{
  const replacement=newMachine();await register(replacement);
  await admin.revoke(token(),{machineId:m.machineId,delegationId:d.delegationId});
  const replacementDelegation=await delegate(replacement,live);
  const beforeWallet=await wallet(),beforeVIP=await vip();
  assert.equal((await result(replacement,replacementDelegation)).state,'complete');
  assert.equal(await receipts(),2);assert.equal(await wallet(),beforeWallet);assert.deepEqual(await vip(),beforeVIP);
 });
 await check('session-bound human worker and ordinary VIP authority still work under the unchanged human contract',async()=>{
  const commands=createLocalWorkerCommands({pool:f.db.pool,seriesId:f.seriesId,issuer:f.issuer,jwks:f.jwks});
  await commands.enroll(token(),future.id);assert.equal((await commands.step(token(),randomUUID())).operation,'wait');
  const c=await f.db.pool.connect();try{
   await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[f.users.owner.id]);
   await c.query('select activate_vip_plan($1,4,1)',[f.users.editor.id]);await c.query('rollback');
   await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)",[f.users.ordinary.id]);
   await assert.rejects(()=>c.query('select activate_vip_plan($1,4,1)',[f.users.editor.id]),e=>e.code==='42501');
  }finally{await c.query('rollback');c.release();}
 });
 await runWorkerBrowser({f,out,check,competition:live});
 await check('only documented Security definitions changed; Advisors and logs contain no new leakage',async()=>{
  const final=(await f.q(workerPredecessorsSQL)).rows;assert.deepEqual(final,after);
  advisorsAfter=await advisors();
  const prior=new Map(advisorsBefore.map(x=>[x.cache_key,x])),next=new Map(advisorsAfter.map(x=>[x.cache_key,x]));
  assert.ok([...prior.keys()].every(k=>next.has(k)),'No finding silently disappeared');
  const additions=advisorsAfter.filter(x=>!prior.has(x.cache_key));const classification=[];
  for(const finding of additions){
   assert.equal(finding.name,'multiple_permissive_policies');assert.equal(finding.level,'WARN');assert.deepEqual(finding.categories,['PERFORMANCE']);
   const counterpart=prior.get(finding.cache_key.replaceAll('famo_competition_machine_host','famo_competition_grant_host').replaceAll('famo_competition_gateway_login','famo_competition_grant_host'));assert.ok(counterpart,'Only an existing PUBLIC-policy role expansion is allowed');
   const table=finding.metadata.schema+'.'+finding.metadata.name,action=finding.cache_key.split('_').at(-1);
   const allowed=(await f.q('select has_table_privilege($1,$2,$3) ok',[finding.cache_key.includes('famo_competition_gateway_login')?'famo_competition_gateway_login':'famo_competition_machine_host',table,action])).rows[0].ok;
   assert.equal(allowed,false,table+' '+action+' must not be a direct host privilege');
   classification.push({finding:finding.cache_key,existingCounterpart:counterpart.cache_key,directTablePrivilege:false});
  }
  assert.equal(additions.length,releaseMode?60:30);
  fs.writeFileSync(out+'/advisor-classification.json',JSON.stringify({oldFindings:advisorsBefore.length,newFindings:advisorsAfter.length,addedPerformanceWarnings:classification,noNewSecurityErrors:true},null,2));

  assert.equal((await f.q('select count(*)::int n from famo_competition_machine.contexts')).rows[0].n,0);
  for(const value of [m.machineId,f.users.owner.id,...Object.values(f.sessions).map(s=>s.access_token)])assert.ok(!JSON.stringify({logs,gatewayEvents}).includes(value));
  fs.writeFileSync(out+'/gateway-telemetry.json',JSON.stringify({redacted:true,events:gatewayEvents},null,2));
 });
 if(releaseMode)await check('rollback disables only the gateway identity and preserves all reward/audit receipts',async()=>{
  const before=(await f.q('select count(*)::int rewards from famo_competition_rewards.receipts')).rows[0];
  const requests=(await f.q('select count(*)::int n from famo_competition_machine.requests')).rows[0].n;
  const q=await quiesceLocalGateway(f.db);assert.equal(q.loginDisabled,true);
  assert.notEqual((await client(m).step(fd.delegationId)).status,200);
  assert.deepEqual((await f.q('select count(*)::int rewards from famo_competition_rewards.receipts')).rows[0],before);
  assert.equal((await f.q('select count(*)::int n from famo_competition_machine.requests')).rows[0].n,requests);
  assert.equal((await f.q("select rolcanlogin from pg_roles where rolname='famo_competition_gateway_login'")).rows[0].rolcanlogin,false);
  assert.equal((await f.q("select pg_has_role('famo_competition_gateway_login','famo_competition_machine_host','MEMBER') value")).rows[0].value,false);
 });

}catch(e){failed=e;console.error(e.stack);}
finally{
 unblock();for(const w of workers)await w.stop();
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,complete:!failed,checks,passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,setup_error:failed&&!checks.some(x=>!x.passed)?failed.message:null,installed},null,2));
 if(advisorsBefore)fs.writeFileSync(out+'/advisors-before.json',JSON.stringify(advisorsBefore,null,2));if(advisorsAfter)fs.writeFileSync(out+'/advisors-after.json',JSON.stringify(advisorsAfter,null,2));
 if(server)await new Promise(r=>{server.close(r);server.closeAllConnections();});if(gatewayPool)await gatewayPool.end();if(f)await f.stop();
}
if(failed)process.exitCode=1;
