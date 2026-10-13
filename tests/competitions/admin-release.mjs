import {installMemberConnections} from '../../server/security/release-candidate/member-connections.mjs';
import {provisionMemberPools} from './member-connections.fixture.mjs';
import {createRestrictedMemberHTTP} from '../../server/security/release-candidate/member-http.mjs';
const memberConnections=process.env.COMPETITION_MEMBER_CONNECTIONS==='true';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve} from 'node:path';
import {completeAdminFixture} from './complete-admin.fixture.mjs';
import {createIsolatedAdminHTTP} from '../../server/competitions/release-candidate/admin-http.mjs';
import {checkAdminRevocation} from './admin-connection-checks.mjs';
import {runAdminProcess} from './admin-process.mjs';
import {checkRestrictedMachineAdmin} from './admin-machine-checks.mjs';
import {createLocalCompetitionHTTP} from '../../server/competitions/local-candidate/authenticated-http.mjs';
import {runOperationsBrowser} from './admin-operations-browser.mjs';
const out=process.env.COMPETITION_ADMIN_EVIDENCE_DIR||'docs/competitions/evidence/admin-connection-2026-10-13';
fs.mkdirSync(out,{recursive:true});
const checks=[];let f,server,handler,base,failed,dropReply=false,disableOperations=false,installed,advisorsBefore,advisorsAfter,memberPools;
const check=async(name,fn)=>{console.log('CHECK '+name);try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(e){checks.push({name,passed:false,error:e.message});throw e;}};
const until=async(fn,label,ms=20000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await delay(40);}throw Error('Timeout: '+label);};
const advisors=async()=>{const r=await promisify(execFile)(process.execPath,[resolve(process.env.APPDATA,'npm/node_modules/supabase/dist/supabase.js'),
 'db','advisors','--db-url','postgresql://competition_test@127.0.0.1:'+f.db.pool.options.port+'/postgres?sslmode=disable','--type','all','--output','json'],
 {windowsHide:true,timeout:60000,maxBuffer:6*1024*1024,env:{...process.env,SUPABASE_TELEMETRY_DISABLED:'true'}});return JSON.parse(r.stdout);};
const all={can_view_competitions:true,can_manage_competitions:true,can_publish_competitions:true,can_review_competition_results:true};
const api=async(path,{name='owner',token,data,origin=base}={})=>{
 const response=await fetch(base+'/__competition_local/api'+path,{method:data?'POST':'GET',
 headers:{Origin:origin,Authorization:token??'Bearer '+f.sessions[name].access_token,...(data?{'Content-Type':'application/json'}:{})},
 body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)});
 return {status:response.status,data:await response.json(),cache:response.headers.get('cache-control')};
};
const op=(operation,competitionId,extra={},name='owner')=>api('/operations',{name,data:{operation,competitionId,...extra}});
const status=async id=>{const r=await api('/operations/'+id);assert.equal(r.status,200,JSON.stringify(r));return r.data;};
const draft=async id=>{const r=await api('/workspace');assert.equal(r.status,200);return {...r.data.competitions.find(c=>c.id===id),gift_pool:r.data.gift_pool};};
const save=async(d,patch={})=>{const r=await api('/save',{data:{draft:{...d,...patch},expectedRevision:d.revision,expectedPool:d.gift_pool}});assert.equal(r.status,200,JSON.stringify(r));return r.data.draft;};
const approve=(d,limit='100')=>op('approve_budget',d.id,{expectedRevision:d.revision,coinsLimit:limit});
const publish=d=>op('publish',d.id,{expectedRevision:d.revision});
const rewards=()=>[{id:randomUUID(),mode:'sender',rank_from:1,rank_to:1,rewards:[{kind:'coins',amount:100}]},
 {id:randomUUID(),mode:'receiver',rank_from:1,rank_to:1,rewards:[{kind:'vip',tier:2,days:7}]}];
const sql=async(s,p)=>{const c=await f.db.pool.connect();try{await c.query('begin;set local role postgres');const r=await c.query(s,p);await c.query('commit');return r;}finally{await c.query('rollback');c.release();}};
const wallet=async()=>Number((await f.q('select coins from wallets where user_id=$1',[f.users.ordinary.id])).rows[0].coins);
const vip=async()=> (await f.q('select vip_number,vip_until,is_vip from profiles where id=$1',[f.users.editor.id])).rows[0];
const send=async({key=randomUUID(),client}={})=>{
 const c=client||await f.db.pool.connect();
 try{await c.query('begin;set local role authenticated');await c.query("select set_config('request.jwt.claim.sub',$1,true)",[f.users.ordinary.id]);
 const r=(await c.query('select public.send_gift_request($1,$2,$3) value',[key,'profile',JSON.stringify({p_gift_id:1,p_receiver_id:f.users.editor.id})])).rows[0].value;
 assert.equal(r.success??r.result?.success,true,JSON.stringify(r));if(!client)await c.query('commit');return r;
 }finally{if(!client){await c.query('rollback');c.release();}}
};
try{
 const disk=fs.statfsSync(resolve('.'));assert.ok(disk.bavail*disk.bsize>=512*1024*1024,'Local full-stack test requires at least 512 MB free disk space');
 f=await completeAdminFixture(check,{afterComplete:(memberConnections||process.env.COMPETITION_MANAGEMENT_SESSION_GUARD==='true'||process.env.COMPETITION_IDENTITY_ROOMS_PACKAGE==='true')?async db=>{const {installManagementSession}=await import('../../server/security/local-candidate/install-management-session.mjs');await check('management view session guard composes with restricted Admin stack',()=>installManagementSession(db));if(memberConnections||process.env.COMPETITION_IDENTITY_ROOMS_PACKAGE==='true'){const {installIdentityRoomsPackage}=await import('../../server/security/release-candidate/identity-rooms-package.mjs');await check('compiled identity and room package composes before restricted Admin login activation',()=>installIdentityRoomsPackage(db));}if(memberConnections)await check('restricted member connections compose before login activation',()=>installMemberConnections(db));}:undefined});installed=f.installed;if(memberConnections)memberPools=await provisionMemberPools(f.db);advisorsBefore=await advisors();
 const createHTTP=config=>{
  const admin=createIsolatedAdminHTTP({...config,pool:f.adminPool});
  const published=memberConnections?createRestrictedMemberHTTP({...config,...memberPools}):createLocalCompetitionHTTP({...config,pool:f.db.pool,enableOperations:true,enablePublishedReads:true});
  // Public reads are a separate existing adapter. Every Admin route uses the restricted login.
  return (req,res)=>req.method==='GET'&&req.url.startsWith('/__competition_local/api/competitions')?published(req,res):admin(req,res);
 };
 await f.setPermission('owner',all);await f.setPermission('editor',{can_view_competitions:true,can_manage_competitions:true,can_publish_competitions:true});
 await f.login('editor');
 server=createServer((req,res)=>{
  if(dropReply&&req.method==='POST'&&req.url.endsWith('/operations')){
   dropReply=false;res.end=()=>{res.destroy();return res;}; // Disconnect only after the real handler commits and responds.
  }
  return handler(req,res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;
 const handlers=[createLocalCompetitionHTTP({...f,pool:f.db.pool,origin:base}),createHTTP({...f,origin:base})];
 handler=(req,res)=>handlers[disableOperations?0:1](req,res);
 let d=await save(await draft(f.draft.id),{reward_tiers:rewards()});
 await check('operations are opt-in and enforce origin, verified session and private SQL ACLs',async()=>{
  disableOperations=true;assert.equal((await api('/operations/'+d.id)).status,404);disableOperations=false;
  assert.equal((await api('/operations/'+d.id,{origin:'http://127.0.0.1:1'})).status,403);
  assert.equal((await api('/operations/'+d.id,{token:'Bearer fake'})).status,401);
  for(const role of ['anon','authenticated','service_role']){
   assert.equal((await f.q("select has_schema_privilege($1,'famo_competition_ops','USAGE') ok",[role])).rows[0].ok,false);
   assert.equal((await f.q("select has_function_privilege($1,'famo_competition_ops.publish(uuid,uuid,integer)','EXECUTE') ok",[role])).rows[0].ok,false);
  }
  assert.equal((await f.q("select has_table_privilege('famo_competition_grant_host','famo_competition_ops.budget_approvals','INSERT') ok")).rows[0].ok,false);
  const r=await fetch(f.restURL+'/rpc/publish',{method:'POST',headers:{Authorization:'Bearer '+f.sessions.owner.access_token,'Content-Type':'application/json'},body:'{}'});
  assert.equal(r.status,404);
 });
 await check('permissions separate view, publish, budget approval and real Admin reward authority',async()=>{
  assert.equal((await api('/operations/'+d.id,{name:'ordinary'})).status,403);
  assert.equal((await api('/operations/'+d.id,{name:'viewer'})).status,200);
  assert.equal((await op('approve_budget',d.id,{expectedRevision:d.revision,coinsLimit:'100'},'viewer')).status,403);
  assert.equal((await op('approve_budget',d.id,{expectedRevision:d.revision,coinsLimit:'100'},'editor')).status,403);
  assert.equal((await op('publish',d.id,{expectedRevision:d.revision},'viewer')).status,403);
  assert.equal((await api('/operations',{data:{operation:'approve_budget',competitionId:d.id,expectedRevision:d.revision,coinsLimit:'100',actor_id:f.users.owner.id}})).status,400);
 });
 await check('publication requires sufficient budget before any lifecycle or wallet effect',async()=>{
  assert.equal((await publish(d)).data.reason,'competition_budget_approval_required');
  assert.equal((await approve(d,'99')).data.reason,'competition_budget_insufficient');
  assert.equal((await status(d.id)).approval,null);
  assert.equal((await f.q('select count(*)::int n from famo_competition_rewards.budgets')).rows[0].n,0);
 });
 await check('concurrent approval retry returns the original receipt and conflicting reuse fails closed',async()=>{
  const [a,b]=await Promise.all([approve(d),approve(d)]);assert.equal(a.status,200);assert.deepEqual(a,b);
  assert.equal((await approve(d,'101')).status,409);
  assert.equal((await f.q('select count(*)::int n from famo_competition_ops.budget_approvals where competition_id=$1',[d.id])).rows[0].n,1);
 });
 await check('saving a new draft revision invalidates approval, including unchanged Coin liability',async()=>{
  d=await save(d,{title:'Reviewed local competition'});
  assert.equal((await status(d.id)).approval.current,false);
  assert.equal((await publish(d)).data.reason,'competition_budget_approval_required');
  assert.equal((await approve(d)).status,200);
 });
 await check('unavailable cosmetic authority and inactive Gift block publication',async()=>{
  await f.q("insert into famo_competitions.reward_tiers(competition_id,mode,rank_from,rank_to,rewards) values($1,'sender',2,2,$2)",[d.id,JSON.stringify([{kind:'vehicle',item_id:randomUUID(),revision:1}])]);
  // Direct fixture edit changes the context even if the cycle revision is unchanged.
  assert.equal((await publish(d)).data.reason,'competition_budget_approval_required');
  d=await save(await draft(d.id),{reward_tiers:rewards()});
  const before=(await f.q('select reward_tiers from (select jsonb_agg(rewards) reward_tiers from famo_competitions.reward_tiers where competition_id=$1) x',[d.id])).rows[0];
  assert.ok(before);
  await f.q("update famo_competitions.reward_tiers set rewards=$2 where competition_id=$1 and mode='receiver'",[d.id,JSON.stringify([{kind:'vehicle',item_id:randomUUID(),revision:1}])]);
  assert.equal((await approve(d)).status,200);
  assert.equal((await publish(d)).data.reason,'competition_reward_adapter_unavailable');
  d=await save(await draft(d.id),{reward_tiers:rewards()});assert.equal((await approve(d)).status,200);
  await sql('update gift_catalog set is_active=false where id=1');assert.notEqual((await publish(d)).status,200);
  await sql('update gift_catalog set is_active=true where id=1');
 });
 await check('publication rollback is atomic and a lost HTTP success retries without a second budget/window/event',async()=>{
  await f.q("create function public.fixture_reject_publish() returns trigger language plpgsql as $$begin if new.state='scheduled' then raise exception 'injected_publish_failure';end if;return new;end$$;create trigger zz_fixture_reject_publish before update on famo_competitions.cycles for each row execute function public.fixture_reject_publish()");
  assert.notEqual((await publish(d)).status,200);
  for(const table of ['famo_competition_ops.publications','famo_competition_rewards.budgets','famo_competitions.acceptance_windows'])
   assert.equal((await f.q('select count(*)::int n from '+table+' where competition_id=$1',[d.id])).rows[0].n,0);
  await f.q('drop trigger zz_fixture_reject_publish on famo_competitions.cycles;drop function public.fixture_reject_publish()');
  dropReply=true;await assert.rejects(()=>publish(d));
  const [a,b]=await Promise.all([publish(d),op('publish',d.id,{expectedRevision:d.revision},'editor')]);
  assert.equal(a.status,200,JSON.stringify(a));assert.deepEqual(a.data,b.data);
  assert.equal((await status(d.id)).state,'scheduled');
  assert.equal((await op('publish',d.id,{expectedRevision:d.revision+1})).status,409);
  assert.equal((await f.q("select count(*)::int n from famo_competition_ops.events where competition_id=$1 and operation='publish'",[d.id])).rows[0].n,1);
 });
 await check('revoking publish permission during a real lock wait rolls the operation back',async()=>{
  const c=await f.db.pool.connect();let pending;
  try{
   await c.query('begin');await c.query('select id from famo_competitions.series where id=$1 for update',[f.seriesId]);
   pending=op('publish',d.id,{expectedRevision:d.revision},'editor');
   await until(async()=> (await f.q("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'select famo_competition_admin.request%'")).rowCount>0,'publish row wait');
   await f.setPermission('editor',{can_publish_competitions:false});await c.query('commit');
   assert.equal((await pending).status,403);
  }finally{await c.query('rollback');c.release();if(pending)await pending;}
  await f.setPermission('editor',{can_publish_competitions:true});
 });
 const created=await api('/drafts',{data:{cycleDate:'2030-01-13'}});assert.equal(created.status,200);
 let live=await save(created.data.draft,{title:'Live synthetic reward cycle',featured_gift_id:1,gift_override_id:1,starts_at:new Date(Date.now()+15000).toISOString(),ends_at:new Date(Date.now()+24000).toISOString(),reward_tiers:rewards()});
 assert.equal((await approve(live)).status,200);assert.equal((await publish(live)).status,200);
 await sql("update wallets set coins=10000 where user_id=$1",[f.users.ordinary.id]);
 await sql("insert into famo_private.quality_gate_config(singleton,enabled) values(true,false) on conflict(singleton) do update set enabled=false");
 await check('server time gates activation and cutoff with real successful Gift units',async()=>{
  assert.equal((await op('start',live.id)).data.reason,'competition_activation_time_invalid');
  assert.equal((await op('freeze',live.id)).data.reason,'competition_not_ended');
  await until(()=>Promise.resolve(Date.now()>=Date.parse(live.starts_at)+30),'cycle start');
  assert.equal((await op('start',live.id)).status,200);
  const key=randomUUID();await send({key});await send({key});
  assert.equal((await f.q('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[live.id])).rows[0].n,1);
 });
 await check('acceptance lock timeout is retryable and freeze replays the same final results',async()=>{
  const c=await f.db.pool.connect();
  try{
   await send({client:c});
   // Enter the real deferred acceptance phase, then hold its transaction before COMMIT.
   await c.query('set constraints all immediate');
   await c.query('reset role'); // Fixture inspection only; API roles cannot read the private entries.
   assert.equal((await c.query('select count(*)::int n from famo_competitions.accepted_gift_entries where competition_id=$1',[live.id])).rows[0].n,2);
   await until(()=>Promise.resolve(Date.now()>Date.parse(live.ends_at)+30),'cycle end');
   const blocked=await op('freeze',live.id);
   assert.equal(blocked.data.reason,'competition_busy_retry',JSON.stringify(blocked));
   assert.equal((await status(live.id)).closed_at,null);
   await c.query('commit');
  }finally{await c.query('rollback');c.release();}
  assert.equal((await op('freeze',live.id,{},'viewer')).status,200);
  const prior=await status(live.id);assert.ok(prior.closed_at);
  await send();
  assert.equal((await op('freeze',live.id)).status,200);
  assert.equal((await status(live.id)).closed_at,prior.closed_at);
  assert.deepEqual((await f.q('select mode,score::text from famo_competitions.accepted_results where competition_id=$1 order by mode',[live.id])).rows,[{mode:'receiver',score:'2'},{mode:'sender',score:'2'}]);
 });
 let grants;
 await check('completion detects unprepared rewards and review Staff cannot prepare or execute grants',async()=>{
  assert.equal((await op('finish',live.id)).data.reason,'competition_rewards_incomplete');
  assert.equal((await op('prepare',live.id,{},'viewer')).status,403);
  const [a,b]=await Promise.all([op('prepare',live.id),op('prepare',live.id)]);assert.equal(a.status,200);assert.deepEqual(a.data.grants,b.data.grants);
  grants=a.data.grants;assert.equal(grants.length,2);
  assert.equal((await op('grant',live.id,{grantId:grants[0].grant_id},'viewer')).status,403);
  assert.equal((await op('grant',d.id,{grantId:grants[0].grant_id})).status,404);
  const text=JSON.stringify((await api('/operations/'+live.id,{name:'viewer'})).data);
  for(const secret of [f.users.ordinary.id,f.users.editor.id,'vip_until','context','approved_by'])assert.ok(!text.includes(secret));
 });
 const coinGrant=grants.find(g=>g.reward.kind==='coins'),vipGrant=grants.find(g=>g.reward.kind==='vip');
 await check('reward failure rolls back balance and receipt; lost HTTP success plus concurrent retry pays Coins once',async()=>{
  const before=await wallet();
  await f.q("create function public.fixture_reject_receipt() returns trigger language plpgsql as $$begin raise exception 'injected_receipt_failure';end$$;create trigger zz_fixture_reject_receipt before insert on famo_competition_rewards.receipts for each row execute function public.fixture_reject_receipt()");
  assert.notEqual((await op('grant',live.id,{grantId:coinGrant.grant_id})).status,200);assert.equal(await wallet(),before);
  await f.q('drop trigger zz_fixture_reject_receipt on famo_competition_rewards.receipts;drop function public.fixture_reject_receipt()');
  dropReply=true;await assert.rejects(()=>op('grant',live.id,{grantId:coinGrant.grant_id}));
  const result=await Promise.all([op('grant',live.id,{grantId:coinGrant.grant_id}),op('grant',live.id,{grantId:coinGrant.grant_id})]);
  assert.ok(result.every(r=>r.status===200));assert.equal(await wallet(),before+100);
  assert.equal((await status(live.id)).budget.spent,'100');
  assert.equal((await f.q("select count(*)::int n from wallet_events where event_type='competition_reward' and meta->>'grant_id'=$1",[coinGrant.grant_id])).rows[0].n,1);
 });
 await check('authority revocation while VIP waits prevents extension; restored authority can retry once',async()=>{
  await sql("update profiles set is_vip=true,vip_number=4,vip_until='2030-10-20T00:00:00Z' where id=$1",[f.users.editor.id]);
  const before=await vip(),c=await f.db.pool.connect();let pending;
  try{
   await c.query('begin');await c.query('select id from profiles where id=$1 for update',[f.users.editor.id]);
   pending=op('grant',live.id,{grantId:vipGrant.grant_id});
   await until(async()=> (await f.q("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'select famo_competition_admin.request%'")).rowCount>0,'VIP profile wait');
   await f.setPermission('owner',{can_review_competition_results:false});await c.query('commit');assert.equal((await pending).status,403);
  }finally{await c.query('rollback');c.release();if(pending)await pending;}
  assert.deepEqual(await vip(),before);await f.setPermission('owner',{can_review_competition_results:true});
  assert.equal((await op('grant',live.id,{grantId:vipGrant.grant_id})).status,200);
  const after=await vip();assert.equal(after.vip_number,'4');assert.ok(after.vip_until>before.vip_until);
  assert.equal((await op('grant',live.id,{grantId:vipGrant.grant_id})).status,200);assert.deepEqual(await vip(),after);
 });
 await check('all receipts permit finish/archive; retries and published status retain durable completion',async()=>{
  assert.equal((await op('finish',live.id,{},'viewer')).status,200);
  assert.equal((await op('finish',live.id)).status,200);
  assert.equal((await op('archive',live.id)).status,200);
  assert.equal((await op('archive',live.id)).status,200);
  assert.equal((await op('grant',live.id,{grantId:vipGrant.grant_id})).status,200);
  const read=await api('/competitions/'+live.id);assert.equal(read.status,200);assert.equal(read.data.competition.rewards_granted,true);
  const board=await api('/competitions/'+live.id+'/leaderboards/sender');assert.equal(board.data.rewards_granted,true);
  assert.equal((await status(live.id)).state,'archived');
 });
 await check('provider token refresh preserves authority and provider logout rejects operation replay',async()=>{
  await f.login();const old=f.sessions.owner;
  const refreshed=await f.auth('/token?grant_type=refresh_token',{data:{refresh_token:old.refresh_token}});
  assert.equal(refreshed.status,200);f.sessions.owner=refreshed.data;
  assert.equal((await api('/operations/'+live.id)).status,200);
  assert.equal((await f.auth('/logout',{method:'POST',token:refreshed.data.access_token})).status,204);
  assert.equal((await op('archive',live.id)).status,401);await f.login();
 });
 await checkRestrictedMachineAdmin({f,api,check,competitionId:d.id});
 await checkAdminRevocation({f,pool:f.adminPool,check,until,api,base});
 await runAdminProcess({f,check,out});
 await runOperationsBrowser({f,out,check,until,rewards,createHTTP});
 await check('restricted transport preserves all installed Gift/VIP/Staff guards and adds no runtime advisor drift',async()=>{
  await f.assertAuthority();advisorsAfter=await advisors();
  const keys=x=>x.map(v=>v.cache_key||JSON.stringify(v)).sort();
  assert.deepEqual(keys(advisorsAfter),keys(advisorsBefore));
 });
}catch(e){failed=e;console.error(e.stack);}
finally{
 fs.writeFileSync(out+'/results.json',JSON.stringify({localOnly:true,complete:!failed,setup_error:failed&&!checks.some(x=>!x.passed)?failed.message:null,checks,passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,installed},null,2));
 if(advisorsBefore)fs.writeFileSync(out+'/advisors-before.json',JSON.stringify(advisorsBefore,null,2));
 if(advisorsAfter)fs.writeFileSync(out+'/advisors-after.json',JSON.stringify(advisorsAfter,null,2));
 if(server)await new Promise(r=>{server.close(r);server.closeAllConnections();});
 if(memberPools)await Promise.allSettled(Object.values(memberPools).map(p=>p.end()));if(f)await f.stop();
}
if(failed)process.exitCode=1;
