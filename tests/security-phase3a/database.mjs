import os from 'node:os';
import fs from 'node:fs';import path from 'node:path';import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {fileURLToPath} from 'node:url';
const base=process.env.SECURITY_TEST_DIR||path.dirname(fileURLToPath(import.meta.url));
const repo=process.env.SECURITY_SOURCE_DIR||path.resolve(base,'../..');
const exe=process.env.PSQL_PATH;if(!exe)throw Error('PSQL_PATH required; disposable loopback PostgreSQL 17 on port 54339');
const db='security_phase3a_'+Date.now(),results=[];const migrationName='20260929231548_security_phase3a_trusted_room_admission.sql';
const pred=JSON.parse(fs.readFileSync(path.join(base,'predecessors.json'),'utf8'));
const migrationPath=path.join(base,'proposed-admission.json');
const migration=JSON.parse(fs.readFileSync(migrationPath,'utf8')).sql;
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function run(q,database=db,file=null){return new Promise((resolve,reject)=>{const p=spawn(exe,['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54339','-U','postgres','-d',database,...(file?['-f',file]:[])],{windowsHide:true,stdio:['pipe','pipe','pipe']});let out='',err='';p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.on('error',reject);p.on('close',c=>c?reject(Error(err)):resolve(out.trim()));p.stdin.on('error',()=>{});p.stdin.end(file?undefined:"set timezone='UTC';"+q);});}
const as=(n,q,commit=false,role='authenticated')=>"begin;set local role "+role+";select set_config('request.jwt.claim.sub','"+(n?uid(n):"")+"',true);"+q+";"+(commit?"commit":"rollback")+";";
const scalar=async q=>(await run(q)).split('\n').at(-1);
const json=async q=>JSON.parse(await scalar(q));
const test=async(name,fn)=>{await fn();results.push(name);console.log('PASS '+name);};
const deny=q=>assert.rejects(run(q),/permission denied|room_admission_required|server_admission_required|participant_update_denied|room_access_denied/);
const access=(n,r)=>scalar(as(n,"select public.room_admission_access('"+uid(r)+"')"));
const join=(n,r,pin=null)=>json(as(n,"select public.join_live_room('"+uid(r)+"',"+(pin===null?'null':"'"+pin+"'")+")",true));
const call=(n,f,r,commit=false)=>json(as(n,"select public."+f+"('"+uid(r)+"')",commit));
const fixtureDir=fs.mkdtempSync(path.join(os.tmpdir(),'famo-phase3a-legacy-'));
const fixturePath=path.join(fixtureDir,'fixture.sql');
fs.writeFileSync(fixturePath,JSON.parse(fs.readFileSync(path.join(base,'fixture.json'),'utf8')).sql);
await run('create database '+db,'postgres');
try{
 await run('',db,fixturePath);
 assert.ok(JSON.stringify(JSON.parse(await scalar(pred.snapshotSQL)))===JSON.stringify(pred.snapshot),'exact predecessor fixture mismatch');results.push('exact Cloud predecessor fixture');
 for(const [name,change]of [
 ['participant grants','grant insert on live_room_pk_sessions to authenticated;'],
 ['participant policy','drop policy live_room_participants_upsert_self on live_room_participants;'],
 ['entry trigger','alter table live_room_participants disable trigger rooms_management_entry;'],
 ['entry function',"alter function public.join_live_room(uuid,text) set search_path='public';"],
 ['new dependency',"create function public.unexpected_admission_dependency() returns bigint language sql as $$select count(*) from live_room_participants$$;"]
 ])await test('drift guard '+name,()=>assert.rejects(run('begin;'+change+migration),/phase3a_predecessor_mismatch/));
 await run(migration);
 await test('repeat application fails closed',()=>assert.rejects(run(migration),/phase3a_predecessor_mismatch/));
 // Synthetic seeding as maintenance: avoids unrelated room-creation billing/triggers.
 let seed="begin;set local session_replication_role=replica;";
 for(let i=1;i<=9;i++)seed+="insert into auth.users(id)values('"+uid(i)+"');insert into profiles(id,profile_id,name,isadmin,staff_role)values('"+uid(i)+"',"+(1000+i)+",'Fixture "+i+"',false,"+(i===6?"'moderator'":"null")+");";
 seed+="insert into staff_user_permissions(user_id,can_manage_rooms)values('"+uid(6)+"',true);";
 for(const [r,owner,vis,locked,expiry,status]of [[101,1,'public',false,null,'active'],[102,1,'public',true,"now()+interval '1 day'",'active'],[103,1,'public',true,"now()-interval '1 day'",'active'],[104,1,'hidden',false,null,'active'],[105,9,'hidden',false,null,'active'],[106,1,'public',false,null,'archived']]){
 seed+="insert into live_rooms(id,owner_user_id,title,status,visibility,is_active,is_locked,lock_pin,lock_expires_at)values('"+uid(r)+"','"+uid(owner)+"','Fixture "+r+"','"+status+"','"+vis+"',"+(status==='active')+","+locked+",'1234',"+(expiry||'null')+");";
 }
 seed+="insert into live_room_roles(room_id,user_id,role,is_active)values('"+uid(102)+"','"+uid(4)+"','mod',true),('"+uid(104)+"','"+uid(4)+"','mod',true),('"+uid(102)+"','"+uid(7)+"','admin',true);";
 seed+="insert into live_room_bans(room_id,user_id,banned_by,is_active,banned_until)values('"+uid(102)+"','"+uid(5)+"','"+uid(1)+"',true,null);";
 seed+="insert into live_room_participants(room_id,user_id,left_at)values('"+uid(102)+"','"+uid(3)+"',null),('"+uid(102)+"','"+uid(8)+"',now());";
 for(const [id,r]of [[201,102],[202,104]])seed+="insert into live_room_pk_sessions(id,room_id,mode,status,created_by,score_a,score_b)values('"+uid(id)+"','"+uid(r)+"','1v1','live','"+uid(1)+"',10,20);";
 seed+="commit;";await run(seed);
 await test('public discovery remains available before admission',async()=>assert.equal(await scalar(as(3,"select count(*) from live_rooms where id='"+uid(102)+"'")),'1'));
 await test('outsider protected admission false despite discoverability',async()=>assert.equal(await access(3,102),'f'));
 await test('legacy fabricated current row is not grandfathered',async()=>assert.equal(await scalar(as(3,"select can_access_live_room('"+uid(102)+"')")),'f'));
 await test('public unlocked join succeeds',async()=>assert.equal((await join(2,101)).success,true));
 await test('public current participant admitted',async()=>assert.equal(await access(2,101),'t'));
 await test('own participant display retained',async()=>assert.equal(await scalar(as(2,"select count(*) from live_room_participants where room_id='"+uid(101)+"' and user_id=auth.uid()")),'1'));
 await test('host participant display retained',async()=>assert.equal(await scalar(as(1,"select count(*) from live_room_participants where room_id='"+uid(101)+"'")),'1'));
 await test('public heartbeat RPC succeeds',async()=>assert.equal((await call(2,'touch_live_room_presence',101,true)).success,true));
 await test('direct heartbeat clamps client future timestamp',async()=>{await run(as(2,"update live_room_participants set last_seen_at=now()+interval '10 years' where room_id='"+uid(101)+"' and user_id=auth.uid()",true));assert.equal(await scalar("select last_seen_at<now()+interval '3 seconds' from live_room_participants where room_id='"+uid(101)+"' and user_id='"+uid(2)+"'"),'t');});
 await test('public repeated join remains one participant',async()=>{await join(2,101);assert.equal(await scalar("select count(*) from live_room_participants where room_id='"+uid(101)+"' and user_id='"+uid(2)+"'"),'1');});
 await test('PIN absent denied',async()=>assert.equal((await join(2,102)).success,false));
 await test('PIN wrong denied',async()=>assert.equal((await join(2,102,'0000')).success,false));
 await test('legacy row cannot gain PIN admission by touch RPC',async()=>assert.equal((await call(3,'touch_live_room_presence',102,true)).success,false));
 await test('legacy row cannot gain PIN admission by touch alias',async()=>{await run(as(3,"select live_room_touch('"+uid(102)+"')",true));assert.equal(await access(3,102),'f');});
 for(const role of ['anon','authenticated']){
 await test(role+' direct participant INSERT denied',()=>deny(as(3,"insert into live_room_participants(room_id,user_id)values('"+uid(101)+"','"+uid(3)+"')",false,role)));
 await test(role+' direct participant DELETE denied',()=>deny(as(3,"delete from live_room_participants where user_id='"+uid(3)+"'",false,role)));
 }
 for(const [field,value]of [['room_id',"'"+uid(101)+"'"],['user_id',"'"+uid(1)+"'"],['admitted_at','now()'],['joined_at','now()'],['is_banned','false'],['banned_until','null']])
 await test('direct authority field '+field+' denied',()=>deny(as(3,"update live_room_participants set "+field+"="+value+" where room_id='"+uid(102)+"' and user_id=auth.uid()")));
 await test('stale direct left_at reset denied',()=>deny(as(8,"update live_room_participants set left_at=null where user_id=auth.uid()")));
 await test('stale heartbeat cannot restore membership',async()=>{assert.equal((await call(8,'touch_live_room_presence',102,true)).success,false);assert.equal(await access(8,102),'f');});
 await test('outsider protected PK score denied',()=>deny(as(3,"select get_live_room_pk_score('"+uid(201)+"')")));
 await test('anonymous protected PK score denied',()=>deny(as(null,"select get_live_room_pk_score('"+uid(201)+"')",false,'anon')));
 await test('client metadata cannot forge admission',async()=>assert.equal(await scalar(as(3,"select set_config('request.jwt.claims','{\"user_metadata\":{\"admitted\":true,\"role\":\"owner\"}}',true);select room_admission_access('"+uid(102)+"')")),'f'));
 await test('correct PIN admits',async()=>assert.equal((await join(2,102,'1234')).success,true));
 await test('admitted locked participant protected score shape',async()=>assert.deepEqual(await call(2,'get_live_room_pk_score',201),{success:true,pk_session_id:uid(201),score_a:10,score_b:20}));
 await test('locked admission survives heartbeat/resume',async()=>{assert.equal((await call(2,'touch_live_room_presence',102,true)).success,true);assert.equal(await access(2,102),'t');});
 await test('cross-room private known ID denied',()=>deny(as(2,"select get_live_room_pk_score('"+uid(202)+"')")));
 await test('private ordinary join denied',async()=>assert.equal((await join(2,104,'1234')).success,false));
 await test('private mod has no invented invitation entitlement',async()=>assert.equal((await join(4,104,'1234')).success,false));
 await test('owner retains private access and join',async()=>{assert.equal(await access(1,104),'t');assert.equal((await join(1,104)).success,true);});
 await test('existing management staff private entry preserved',async()=>assert.equal((await join(6,104)).success,true));
 await test('owner bypasses PIN',async()=>assert.equal((await join(1,102)).success,true));
 await test('existing exact active mod bypasses PIN',async()=>assert.equal((await join(4,102)).success,true));
 await test('admin label alone has no new PIN bypass',async()=>assert.equal((await join(7,102)).success,false));
 await test('banned actor denied even with correct PIN',async()=>{assert.equal((await join(5,102,'1234')).success,false);assert.equal(await access(5,102),'f');});
 await test('expired lock allows normal no-PIN join',async()=>assert.equal((await join(3,103)).success,true));
 await test('inactive/closed room entry denied',async()=>assert.equal((await join(3,106)).success,false));
 await test('concurrent correct-PIN replay creates one participant',async()=>{const r=await Promise.all(Array.from({length:8},()=>join(2,102,'1234')));assert.ok(r.every(x=>x.success));assert.equal(await scalar("select count(*) from live_room_participants where room_id='"+uid(102)+"' and user_id='"+uid(2)+"' and admitted_at is not null and left_at is null"),'1');});
 await test('leave RPC retires admission',async()=>{assert.equal((await call(2,'leave_live_room',102,true)).success,true);assert.equal(await access(2,102),'f');});
 await test('left user cannot resume by heartbeat',async()=>assert.equal((await call(2,'touch_live_room_presence',102,true)).success,false));
 await test('left user cannot reset left_at directly',()=>deny(as(2,"update live_room_participants set left_at=null where room_id='"+uid(102)+"' and user_id=auth.uid()")));
 await test('fresh PIN required after leave',async()=>{assert.equal((await join(2,102)).success,false);assert.equal((await join(2,102,'1234')).success,true);});
 await test('normal direct leave fallback retires admission',async()=>{await run(as(2,"update live_room_participants set left_at=now(),last_seen_at=now() where room_id='"+uid(102)+"' and user_id=auth.uid()",true));assert.equal(await access(2,102),'f');await join(2,102,'1234');});
 await test('host direct removal retires target without admission grant',async()=>{await run(as(1,"update live_room_participants set left_at=now() where room_id='"+uid(102)+"' and user_id='"+uid(2)+"'",true));assert.equal(await access(2,102),'f');});
 await test('moderator cannot revive removed target directly',()=>deny(as(4,"update live_room_participants set left_at=null where room_id='"+uid(102)+"' and user_id='"+uid(2)+"'")));
 await test('banning current participant revokes admission',async()=>{await join(2,102,'1234');await run(as(1,"insert into live_room_bans(room_id,user_id,banned_by,is_active)values('"+uid(102)+"','"+uid(2)+"',auth.uid(),true)",true));assert.equal(await access(2,102),'f');assert.equal(await scalar("select admitted_at is null from live_room_participants where room_id='"+uid(102)+"' and user_id='"+uid(2)+"'"),'t');});
 await test('unban does not resurrect old admission',async()=>{await run(as(1,"update live_room_bans set is_active=false,revoked_at=now() where room_id='"+uid(102)+"' and user_id='"+uid(2)+"'",true));assert.equal(await access(2,102),'f');assert.equal((await join(2,102,'1234')).success,true);});
 await test('legacy moderated kick still retires admission',async()=>{const x=await json(as(1,"select kick_user('"+uid(102)+"','"+uid(2)+"',1)",true));assert.equal(x.success,true);assert.equal(await access(2,102),'f');});
 await test('legacy unban retains removed state',async()=>{assert.equal((await json(as(1,"select unban_user('"+uid(102)+"','"+uid(2)+"')",true))).success,true);assert.equal(await access(2,102),'f');});
 await test('unrelated actor cannot use moderation RPC',async()=>assert.equal((await json(as(3,"select ban_user('"+uid(102)+"','"+uid(4)+"')"))).success,false));
 await test('no-argument leave retires all own admissions',async()=>{await join(2,102,'1234');await run(as(2,"select leave_live_room()",true));assert.equal(await access(2,102),'f');assert.equal(await access(2,101),'f');});
 await test('stale cleanup invalidates marker',async()=>{await join(2,101);await run("update live_room_participants set last_seen_at=now()-interval '1 day' where room_id='"+uid(101)+"' and user_id='"+uid(2)+"';select cleanup_stale_live_room_participants('"+uid(101)+"',180);");assert.equal(await access(2,101),'f');});
 // Deliberately demonstrate the remaining blocker with synthetic data, never a Cloud PIN.
 const leakedPin=await scalar(as(8,"select lock_pin from public.live_rooms where id='"+uid(102)+"'"));
 assert.equal(await access(8,102),'f');
 assert.equal(leakedPin,'1234');
 assert.equal((await join(8,102,leakedPin)).success,true);
 assert.deepEqual(await call(8,'get_live_room_pk_score',201),{success:true,pk_session_id:uid(201),score_a:10,score_b:20});
 console.log('CONFIRMED BLOCKER: ordinary non-admitted client reads synthetic stored PIN, joins, and obtains protected score');
 const after=JSON.parse(await scalar(pred.snapshotSQL));
 const changedNames=new Set(['join_live_room','can_access_live_room','get_live_room_pk_score','touch_live_room_presence','live_room_touch','leave_live_room','live_room_leave','kick_user','ban_user','unban_user']);
 for(const f of pred.snapshot.functions){if(changedNames.has(f.name.match(/\.([^(]+)\(/)[1]))continue;await test('definition/ACL preserved '+f.name,async()=>assert.deepEqual(after.functions.find(x=>x.name===f.name),f));}
 for(const n of ['live_room_mic_sessions','live_room_pk_sessions','live_room_pk_participants','v_users_admin','_profiles_orphans_backup','trigger_debug_logs','counters','agency_gift_events','gem_to_coin_conversions','withdrawal_history','v_agent_client_earnings','v_agency_member_dashboard'])
 await test('Phase 3B or prior security relation unchanged '+n,async()=>assert.deepEqual(after.relations.find(x=>x.name===n),pred.snapshot.relations.find(x=>x.name===n)));
 await test('all existing views and FKs preserved',async()=>{assert.deepEqual(after.dependent_views,pred.snapshot.dependent_views);assert.deepEqual(after.fks,pred.snapshot.fks);});
 const hash=createHash('sha256').update(migration).digest('hex');
 console.log(JSON.stringify({status:'BLOCKED_PIN_DISCLOSURE',passed:results.length,failed:0,knownSecurityBlockers:1,migrationSHA256:hash}));
 process.exitCode=2; // Explicitly not a security acceptance PASS.
}finally{await run('drop database if exists '+db+' with (force)','postgres');console.log('CLEANUP disposable database removed');fs.rmSync(fixtureDir,{recursive:true,force:true});}
