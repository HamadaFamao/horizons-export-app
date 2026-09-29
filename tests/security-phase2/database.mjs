import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const base=process.env.SECURITY_TEST_DIR||path.dirname(fileURLToPath(import.meta.url));
const exe=process.env.PSQL_PATH;if(!exe)throw Error('PSQL_PATH required (local PostgreSQL 17)');
process.env.PGOPTIONS='-c timezone=UTC';
const db='security_phase2_'+Date.now(),results=[];
function run(q,database=db){return new Promise((resolve,reject)=>{const p=spawn(exe,['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54338','-U','postgres','-d',database],{windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);p.on('close',c=>c?reject(Error(err)):resolve(out.trim()));p.stdin.end(q);});}
const file=n=>fs.readFileSync(path.join(base,n),'utf8');
const pred=JSON.parse(file('predecessors.json'));
const migrationName='20260929223945_security_phase2_financial_read_authority.sql';
const source=path.resolve(base,'../../supabase/migrations',migrationName);
const migration=fs.readFileSync(fs.existsSync(source)?source:path.join(base,migrationName),'utf8');
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const as=(role,n,q)=>"begin;set local role "+role+";select set_config('request.jwt.claim.sub','"+(n?uid(n):'')+"',true);"+q+";rollback;";
const scalar=async q=>(await run(q)).split('\n').at(-1);
async function test(name,fn){await fn();results.push(name);console.log('PASS '+name);}
const deny=(q,re=/permission denied|not_authorized/)=>assert.rejects(run(q),re);
const readSnapshot="select jsonb_build_object('wallets',(select jsonb_agg(to_jsonb(t) order by user_id) from wallets t),'requests',(select jsonb_agg(to_jsonb(t) order by id) from gem_withdrawal_requests t),'events',(select jsonb_agg(to_jsonb(t) order by id) from agency_gift_events t),'conversions',(select jsonb_agg(to_jsonb(t) order by id) from gem_to_coin_conversions t),'history',(select jsonb_agg(to_jsonb(t) order by id) from withdrawal_history t),'audit',(select jsonb_agg(to_jsonb(t) order by id) from audit_log t))::text";
await run('create database '+db,'postgres');
try{
 await run(file('fixture.sql'));
 const actual=JSON.parse(await scalar(pred.snapshotSQL));
 assert.deepEqual(actual,pred.snapshot,'fixture must reproduce exact guarded Cloud metadata');
 console.log('PASS exact predecessor fixture');
 await run("alter table wallets add unique(user_id);");
 for(let i=1;i<=8;i++)await run("insert into auth.users(id,email)values('"+uid(i)+"','fixture"+i+"@example.invalid');insert into profiles(id,profile_id,name,referral_code,referred_by,isadmin)values('"+uid(i)+"',"+(1000+i)+",'Fixture "+i+"','r"+i+"',"+([1,6].includes(i)?"'r2'":i===3?"'r4'":"null")+",false);insert into wallets(user_id,coins,gems)values('"+uid(i)+"',100,10000);");
 await run("update profiles set isadmin=true,staff_role='manager' where id='"+uid(5)+"';update profiles set staff_role='finance' where id='"+uid(7)+"';");
 await run("insert into agencies(id,owner_user_id)values('"+uid(101)+"','"+uid(2)+"'),('"+uid(102)+"','"+uid(4)+"');");
 for(const [n,a]of [[1,101],[6,101],[3,102]])await run("insert into agency_memberships(agency_id,user_id,joined_at,withdrawal_method)values('"+uid(a)+"','"+uid(n)+"',now()-interval '1 day','agent');");
 await run("insert into agency_withdrawal_cycles(id,agency_user_id,cycle_month,status,members_gems)values(9,'"+uid(2)+"',date_trunc('month',now())::date,'open',8000);");
 for(const n of [3,8])await run("insert into recharge_agents(user_id,profile_id,name,is_active)values('"+uid(n)+"',"+(1000+n)+",'Agent "+n+"',true);insert into recharge_agent_topups(agent_user_id,agent_profile_id,amount,reason)values('"+uid(n)+"',"+(1000+n)+",1000,'fixture');insert into recharge_agent_transfers(agent_user_id,amount)values('"+uid(n)+"',200);");
 await run("insert into wallet_events(user_id,event_type,coins_delta,gems_delta,description)values('"+uid(1)+"','fixture',7,0,'self fixture'),('"+uid(3)+"','fixture',9,0,'other fixture');insert into gift_catalog(id)values(1);insert into sent_gifts(id)values(1),(2);");
 for(const [a,n,id]of [[101,1,1],[102,3,2]])await run("insert into agency_gift_events(agency_id,client_user_id,sent_gift_id,gift_id,coins_spent,display_gems,economic_usd,net_usd,agency_usd,created_at)values('"+uid(a)+"','"+uid(n)+"',"+id+",1,100,50,1,0.7,0.3,now());");
 for(const n of [1,3])await run("insert into gem_to_coin_conversions(user_id,gems_before,gems_converted,gems_after,coins_before,coins_added,coins_after)values('"+uid(n)+"',2000,1000,1000,0,100,100);");
 await run("insert into gem_withdrawal_requests(id,user_id,gems_requested,status,cycle_id)values(10,'"+uid(2)+"',5000,'pending',9);insert into reward_history(user_profile_id,source_profile_id,type,gems_delta)values(1002,1001,'gift_agent_share',50),(1004,1003,'gift_agent_share',70);");
 const contracts=[
 ['wallet self',as('authenticated',1,"select jsonb_agg(to_jsonb(t))::text from get_wallet_activity('"+uid(1)+"') t")],
 ['recharge current',as('authenticated',3,"select get_recharge_agent_balance_for_current_user()")],
 ['admin wallet inspection',as('authenticated',5,"select admin_get_wallet_info(1003)::text")],
 ['owner earnings',as('authenticated',2,"select jsonb_agg(to_jsonb(t))::text from get_agent_client_earnings() t")],
 ['owner totals',as('authenticated',2,"select row_to_json(t)::text from get_agent_gem_totals() t")],
 ['owner balances',as('authenticated',2,"select jsonb_agg(to_jsonb(t))::text from get_agent_client_balances() t")]
 ];
 const beforeContracts=await Promise.all(contracts.map(c=>scalar(c[1])));
 const beforeData=await scalar(readSnapshot);
 const mutations=[
 ['conversion + actual cycle tally',as('authenticated',1,"select convert_gems_to_coins(1000)::text;select jsonb_build_object('coins',(select coins from wallets where user_id='"+uid(1)+"'),'gems',(select gems from wallets where user_id='"+uid(1)+"'))::text")],
 ['trusted audit',as('service_role',null,"select log_withdrawal_request_audit(10,'fixture');select count(*) from withdrawal_history")],
 ['recharge transfer',as('authenticated',3,"select recharge_agent_send_coins(1001,100,'fixture')::text")],
 ['admin recharge deduction',as('authenticated',5,"select admin_deduct_coins_from_recharge_agent(1003,50,'fixture')::text")]
 ];
 // Conversion assertion uses owner read after resetting role, avoiding unrelated fixture RLS.
 mutations[0][1]=as('authenticated',1,"select convert_gems_to_coins(1000)::text;reset role;select jsonb_build_object('coins',(select coins from wallets where user_id='"+uid(1)+"'),'gems',(select gems from wallets where user_id='"+uid(1)+"'),'cycle',(select members_gems from agency_withdrawal_cycles where id=9))::text");
 const beforeMutations=await Promise.all(mutations.map(c=>run(c[1])));
 assert.deepEqual(JSON.parse(beforeMutations[0].split('\n').at(-1)),{coins:200,gems:9000,cycle:6000});
 assert.equal(beforeMutations[1].split('\n').at(-1),'1');
 assert.equal(JSON.parse(beforeMutations[2].split('\n').at(-1)).success,true);
 assert.equal(JSON.parse(beforeMutations[3].split('\n').at(-1)).success,true);
 for(const [name,change]of [
 ['ACL drift','revoke select on agency_gift_events from anon;'],
 ['RLS drift','alter table withdrawal_history enable row level security;'],
 ['policy drift','create policy unexpected on withdrawal_history using(true);'],
 ['column ACL drift','grant select(status) on withdrawal_history to authenticated;'],
 ['function drift',"alter function public.get_wallet_activity(uuid) set search_path='public';"],
 ['dependency drift',"create function public.unexpected_dependency() returns bigint language sql as $$select count(*) from public.withdrawal_history$$;"],
 ['authority drift',"alter function public.is_staff_member() set search_path='public';"]
 ])await test('guard rejects '+name,()=>deny('begin;'+change+migration,/predecessor_mismatch/));
 await run(migration);
 await test('repeat migration fails closed',()=>deny(migration,/predecessor_mismatch/));
 for(let i=0;i<contracts.length;i++)await test('unchanged '+contracts[i][0],async()=>assert.equal(await scalar(contracts[i][1]),beforeContracts[i]));
 await test('wallet rejects cross user',()=>deny(as('authenticated',1,"select * from get_wallet_activity('"+uid(3)+"')")));
 await test('wallet rejects null selector',()=>deny(as('authenticated',1,"select * from get_wallet_activity(null)")));
 await test('wallet rejects null actor',()=>deny(as('authenticated',null,"select * from get_wallet_activity('"+uid(1)+"')")));
 await test('wallet no invented admin override',()=>deny(as('authenticated',5,"select * from get_wallet_activity('"+uid(1)+"')")));
 await test('wallet metadata cannot spoof authority',()=>deny(as('authenticated',1,"select set_config('request.jwt.claims','{\"user_metadata\":{\"isadmin\":true}}',true);select * from get_wallet_activity('"+uid(3)+"')")));
 const internals=['get_recharge_agent_balance','get_recharge_agent_available_balance','debug_recharge_agent_balance','debug_agent_client_earnings'];
 for(const role of ['anon','authenticated'])for(const f of internals)await test(role+' direct '+f+' denied',()=>deny(as(role,3,"select * from "+f+"('"+uid(8)+"')")));
 await test('anon wallet denied',()=>deny(as('anon',null,"select * from get_wallet_activity('"+uid(1)+"')")));
 for(const role of ['anon','authenticated'])for(const table of ['v_agent_client_earnings','v_agency_member_dashboard','agency_gift_events','withdrawal_history'])await test(role+' direct '+table+' read denied',()=>deny(as(role,1,"select * from "+table)));
 for(const role of ['anon','authenticated'])await test(role+' audit invocation denied',()=>deny(as(role,1,"select log_withdrawal_request_audit(10,'forged')")));
 await test('own conversions only',async()=>assert.equal(await scalar(as('authenticated',1,"select count(*) from gem_to_coin_conversions")),'1'));
 await test('cross user conversion denied',async()=>assert.equal(await scalar(as('authenticated',1,"select count(*) from gem_to_coin_conversions where user_id='"+uid(3)+"'")),'0'));
 await test('anon conversions denied',()=>deny(as('anon',null,"select * from gem_to_coin_conversions")));
 for(const role of ['anon','authenticated'])for(const op of ["insert into withdrawal_history(request_id)values(10)","update withdrawal_history set status='paid'","delete from withdrawal_history","insert into gem_to_coin_conversions default values","update gem_to_coin_conversions set coins_added=999","delete from gem_to_coin_conversions","insert into agency_gift_events default values"])await test(role+' write denied '+op.split(' ').slice(0,3).join(' '),()=>deny(as(role,1,op)));
 await test('owner only sees own agency client',async()=>assert.equal(await scalar(as('authenticated',2,"select count(*) from get_agent_client_earnings() where client_id='"+uid(3)+"'")),'0'));
 await test('member cannot read unrelated member earnings',async()=>assert.equal(await scalar(as('authenticated',1,"select count(*) from get_agent_client_earnings()")),'0'));
 await test('unrelated user no agency earnings',async()=>assert.equal(await scalar(as('authenticated',8,"select count(*) from get_agent_client_earnings()")),'0'));
 await test('finance label alone no new inspection grant',async()=>assert.equal(JSON.parse(await scalar(as('authenticated',7,"select admin_get_wallet_info(1003)::text"))).error,'not_authorized'));
 await test('read tests leave balances/history unchanged',async()=>assert.equal(await scalar(readSnapshot),beforeData));
 for(let i=0;i<mutations.length;i++)await test('unchanged synthetic '+mutations[i][0],async()=>assert.equal(await run(mutations[i][1]),beforeMutations[i]));
 await test('fabricated audit ID cannot create records',async()=>assert.equal(await scalar(as('service_role',null,"select log_withdrawal_request_audit(999999,'fixture');select count(*) from withdrawal_history")),'0'));
 for(const f of pred.snapshot.functions.filter(f=>!f.name.startsWith('public.get_wallet_activity('))){
  await test('exact unchanged body '+f.name,async()=>{
   const actual=JSON.parse(await scalar("select to_json(pg_get_functiondef('"+f.name.replace(/\bp_\w+\s+/g,'')+"'::regprocedure))::text"));
   assert.equal(actual,f.definition);
  });
 }
 await test('wallet economic read query exact',async()=>{const body=JSON.parse(await scalar("select to_json(prosrc)::text from pg_proc where oid='public.get_wallet_activity(uuid)'::regprocedure"));const old=pred.snapshot.functions.find(f=>f.name.startsWith('public.get_wallet_activity(')).definition.match(/AS \$function\$([\s\S]*?)\$function\$/)[1].trim();assert.ok(body.includes(old));});
 await test('unrelated guarded metadata preserved',async()=>{const post=JSON.parse(await scalar(pred.snapshotSQL));for(const key of ['triggers','fks','dependent_views','rules'])assert.deepEqual(post[key],pred.snapshot[key]);for(const r of post.relations){const before=pred.snapshot.relations.find(x=>x.name===r.name);assert.equal(r.view,before.view);assert.deepEqual(r.columns,before.columns);if(!['agency_gift_events','gem_to_coin_conversions','withdrawal_history','v_agent_client_earnings','v_agency_member_dashboard'].includes(r.name))assert.deepEqual(r,before);}for(const f of post.functions){const old=pred.snapshot.functions.find(x=>x.name===f.name);if(!/public\.(get_wallet_activity|get_recharge_agent_balance|get_recharge_agent_available_balance|debug_recharge_agent_balance|debug_agent_client_earnings|log_withdrawal_request_audit)\(/.test(f.name))assert.deepEqual(f,old);}assert.equal(post.policies.length,1);assert.equal(post.policies[0].policyname,'conversion_history_self_read');});
 console.log(JSON.stringify({passed:results.length+1,failed:0,tests:results,economyDefinitionsChanged:0,cloudMutations:0}));
} finally {await run('drop database '+db+' with(force)','postgres');console.log('CLEANUP removed '+db);}
