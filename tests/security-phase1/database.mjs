import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const base=process.env.SECURITY_TEST_DIR||path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1'));
const exe=process.env.PSQL_PATH;if(!exe)throw Error('PSQL_PATH required');
const db='security_phase1_'+Date.now(), results=[];
function run(q,database=db){return new Promise((res,rej)=>{const p=spawn(exe,['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54338','-U','postgres','-d',database],{windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',rej);p.on('close',c=>c?rej(Error(err)):res(out.trim()));p.stdin.end(q);});}
const file=n=>fs.readFileSync(path.join(base,n),'utf8');
const migrationPath=path.resolve(base,'../../supabase/migrations/20260929221423_security_phase1_admin_internal.sql');
const migration=fs.readFileSync(fs.existsSync(migrationPath)?migrationPath:path.join(base,'20260929221423_security_phase1_admin_internal.sql'),'utf8');
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const as=(role,n,q)=>"begin; set local role "+role+"; select set_config('request.jwt.claim.sub','"+(n?uid(n):'')+"',true); "+q+"; rollback;";
const scalar=async q=>(await run(q)).split('\n').at(-1);
async function test(name,fn){await fn();results.push(name);console.log('PASS '+name);}
async function deny(q,pattern=/permission denied|not_authorized/){await assert.rejects(run(q),pattern);}
const stateSQL="select jsonb_build_object('functions',(select jsonb_agg(jsonb_build_object('name',p.oid::regprocedure::text,'def',pg_get_functiondef(p.oid),'acl',p.proacl::text) order by p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','famo_private') and p.proname<>'require_user_management_access'),'tables',(select jsonb_agg(jsonb_build_object('name',c.relname,'acl',c.relacl::text,'rls',c.relrowsecurity,'force',c.relforcerowsecurity) order by c.relname) from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v') and c.relname not in ('v_users_admin','_profiles_orphans_backup','trigger_debug_logs')),'triggers',(select jsonb_agg(pg_get_triggerdef(t.oid) order by t.oid) from pg_trigger t where not t.tgisinternal),'authACL',(select relacl::text from pg_class where oid='auth.users'::regclass))::text;";
await run('create database '+db,'postgres');
try{
 await run(file('fixture.sql')+file('fixture-grants.sql'));
 // Reinstall exact original CRLF bodies through JSON; psql normalizes input lines.
 for(const f of JSON.parse(file('predecessors.json')).authority.functions)await run('do $restore$ begin execute ($def$'+JSON.stringify(f.definition)+'$def$::jsonb #>> \'{}\'); end $restore$;');
 for(const f of JSON.parse(file('gift-predecessors.json')))await run('do $restore$ begin execute ($def$'+JSON.stringify(f.definition)+'$def$::jsonb #>> \'{}\'); end $restore$;');
 await run("insert into public.admin_role_permissions(role,can_manage_users) values ('manager',true),('moderator',true),('finance',false),('super_admin',false);");
 for(let i=1;i<=12;i++)await run("insert into auth.users(id,email) values ('"+uid(i)+"','fixture"+i+"@example.invalid');");
 await run("update profiles set name='Fixture '||profile_id; update profiles set staff_role='manager' where id='"+uid(2)+"'; update profiles set staff_role='moderator' where id in ('"+uid(3)+"','"+uid(4)+"'); update profiles set staff_role='finance' where id in ('"+uid(5)+"','"+uid(6)+"'); update profiles set isadmin=true where id='"+uid(7)+"'; update profiles set admin_role='admin' where id='"+uid(8)+"'; update profiles set staff_role='super_admin' where id='"+uid(9)+"'; insert into staff_user_permissions(user_id,can_manage_users) values ('"+uid(4)+"',false),('"+uid(6)+"',true),('"+uid(10)+"',true); insert into photos values ('"+uid(90)+"','"+uid(1)+"',null,'https://example.invalid/private','Private moderation fixture',true,false,now());");
 const before=await scalar(stateSQL);
 await test('predecessor exposed admin rows',async()=>assert.equal(await scalar(as('anon',null,'select count(*) from v_users_admin')),'12'));
 for(const [name,change] of [
 ['view drift',"create or replace view public.v_users_admin as "+JSON.parse(file('predecessors.json')).snapshot.objects.find(x=>x.name==='v_users_admin').view.replace(/;$/,' where false;')],
 ['ACL drift','revoke select on trigger_debug_logs from anon;'],
 ['RLS drift','alter table _profiles_orphans_backup enable row level security;'],
 ['policy drift','create policy unexpected on trigger_debug_logs for select using(true);'],
 ['column ACL drift','grant select(details) on trigger_debug_logs to anon;'],
 ['function dependency drift',"create function public.unexpected_dep() returns text language sql as $$select details from public.trigger_debug_logs limit 1$$;"],
 ['view dependency drift','create view public.unexpected_dep as select * from trigger_debug_logs;'],
 ['authority drift','revoke select on staff_user_permissions from authenticated;']
 ,['foreign-key dependency drift','create unique index debug_id_unique on trigger_debug_logs(id);create table public.unexpected_fk(id bigint references trigger_debug_logs(id));']
 ,['rule dependency drift','create rule unexpected_rule as on update to trigger_debug_logs do instead nothing;']
 ,['authority function drift',"alter function public.is_admin(uuid) set search_path='public';"]
 ])await test('guard rejects '+name,()=>deny('begin;'+change+migration,/predecessor_mismatch/));
 await run(migration);
 for(const f of JSON.parse(file('gift-predecessors.json')))await test('Gift exact accepted hash '+f.name,async()=>{const def=JSON.parse(await scalar("select to_json(pg_get_functiondef('public."+f.name+"'::regprocedure))::text"));assert.equal(createHash('sha256').update(def).digest('hex'),f.hash);});
 await test('unrelated functions, ACLs, RLS, triggers and auth.users grants exact',async()=>assert.equal(await scalar(stateSQL),before));
 await test('repeat application rejected',()=>deny(migration,/predecessor_mismatch/));
 await test('anon admin read denied',()=>deny(as('anon',null,'select * from v_users_admin')));
 await test('ordinary authenticated denied',()=>deny(as('authenticated',1,'select * from v_users_admin')));
 await test('null actor denied',()=>deny(as('authenticated',null,'select count(*) from v_users_admin')));
 for(const n of [2,3,6,7])await test('authorized operator '+n,async()=>assert.equal(await scalar(as('authenticated',n,'select count(*) from v_users_admin')),'12'));
 for(const n of [4,5,8,9,10])await test('unauthorized/overridden staff '+n,()=>deny(as('authenticated',n,'select * from v_users_admin')));
 await test('spoofed filter and user metadata cannot authorize',()=>deny(as('authenticated',1,"select set_config('request.jwt.claims','{\"user_metadata\":{\"isadmin\":true,\"can_manage_users\":true}}',true); select * from v_users_admin where user_uuid='"+uid(2)+"'")));
 await test('search by email and exact count retained',async()=>assert.equal(await scalar(as('authenticated',2,"select count(*) from v_users_admin where email ilike '%fixture1@%'")),'1'));
 await test('pagination retained',async()=>assert.equal(await scalar(as('authenticated',2,"select count(*) from (select * from v_users_admin order by profile_id limit 3 offset 2) s")),'3'));
 await test('name/profile search retained',async()=>assert.equal(await scalar(as('authenticated',2,"select count(*) from v_users_admin where name ilike 'Fixture %' and profile_id is not null")),'12'));
 await test('private photo moderation and email contract',async()=>assert.equal(await scalar(as('authenticated',2,"select (photos_count=1 and photos->0->>'is_public'='false' and email='fixture1@example.invalid')::text from v_users_admin where user_uuid='"+uid(1)+"'")),'true'));
 for(const change of ["update profiles set is_blocked=true where id='"+uid(2)+"'","update auth.users set banned_until=now()+interval '1 hour' where id='"+uid(2)+"'","insert into user_bans values ('"+uid(2)+"',true,null)"]){
 await test('ineligible operator denied: '+change.split(' ')[1],()=>deny('begin;'+change+';set local role authenticated;select set_config(\'request.jwt.claim.sub\',\''+uid(2)+'\',true);select * from v_users_admin;rollback;'));
 }
 await test('expired ban allows operator',async()=>assert.equal(await scalar('begin;insert into user_bans values(\''+uid(2)+'\',true,now()-interval \'1 hour\');set local role authenticated;select set_config(\'request.jwt.claim.sub\',\''+uid(2)+'\',true);select count(*) from v_users_admin;rollback;'),'12'));
 for(const role of ['anon','authenticated'])for(const table of ['_profiles_orphans_backup','trigger_debug_logs'])for(const verb of ['select','insert','update','delete']){
 const q={select:'select * from '+table,insert:'insert into '+table+' default values',update:'update '+table+' set '+(table==='trigger_debug_logs'?'details=null':'name=null'),delete:'delete from '+table}[verb];
 await test(role+' '+table+' '+verb+' denied',()=>deny(as(role,1,q)));
 }
 for(const table of ['_profiles_orphans_backup','trigger_debug_logs'])await test('trusted server '+table+' retained',async()=>{await run(as('service_role',null,'insert into '+table+' default values;select * from '+table));});
 for(const role of ['anon','authenticated'])await test(role+' auth.users still denied',()=>deny(as(role,1,'select email from auth.users')));
 await test('new helper inaccessible to anon',()=>deny(as('anon',null,'select famo_private.require_user_management_access()')));
 await test('signup triggers and profile sequence still work',async()=>{await run("insert into auth.users(id,email) values ('"+uid(30)+"','new@example.invalid');");assert.equal(await scalar("select count(*) from profiles where id='"+uid(30)+"' and profile_id is not null"),'1');});
 await test('concurrent unchanged signup distinct IDs',async()=>{await Promise.all([31,32].map(n=>run("insert into auth.users(id,email) values ('"+uid(n)+"','new"+n+"@example.invalid');")));assert.equal(await scalar("select count(distinct profile_id) from profiles where id in ('"+uid(31)+"','"+uid(32)+"')"),'2');});
 await test('signup rollback atomic',async()=>{await deny("begin;insert into auth.users(id,email) values('"+uid(33)+"','rollback@example.invalid');select 1/0;commit;",/division by zero/);assert.equal(await scalar("select count(*) from profiles where id='"+uid(33)+"'"),'0');});
 console.log(JSON.stringify({passed:results.length,failed:0,counters:'DEFERRED',tests:results}));
}finally{
 await run('drop database '+db+' with(force)','postgres');
 console.log('CLEANUP database removed '+db);
}
