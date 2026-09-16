import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

// Dedicated LOCAL database, synthetic actors only. Never accepts a remote URL.
const binary=path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe');
const databaseName=`sharing_regression_${process.pid}`;
function start(sql,database=databaseName) {
 const child=spawn(binary,['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d',database],{windowsHide:true});
 let output='',error='',resolveReady;
 const ready=new Promise(r=>{resolveReady=r;});
 const done=new Promise((resolve,reject)=>{child.on('error',reject);child.stdout.on('data',b=>{output+=b;if(output.includes('LOCK_READY'))resolveReady();});child.stderr.on('data',b=>error+=b);child.on('close',code=>code?reject(new Error(error)):resolve(output.trim()));});
 child.stdin.end(sql);return {ready,done};
}
const sql=(s,d)=>start(s,d).done;
await sql(`create database ${databaseName}`,'postgres');
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json'));
const functions=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
let setup=`create schema auth;create schema famo_private;set check_function_bodies=off;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema public,auth to authenticated;`;
for(const name of ['messages','threads','profiles','posts','live_rooms','user_follows','blocks']) {
 const t=catalog.tables.find(t=>t.schema==='public'&&t.name===name);
 setup+=`create table public.${name}(${t.columns.map(c=>`"${c.name}" ${c.type}${name==='messages'&&c.name==='id'?' generated always as identity':''}`).join(',')});`;
}
setup+=`alter table messages add primary key(id);alter table messages alter column created_at set default now();
alter table messages enable row level security;
create policy read_members on messages for select to authenticated using(exists(select 1 from threads where id=thread_id and auth.uid() in(user_a,user_b)));
create policy send_actor on messages for insert to authenticated with check(sender_id=auth.uid());
grant select,insert on messages to authenticated;grant select on threads to authenticated;
create table sharing_unread_probe(thread_id uuid primary key,n int not null);
create function sharing_count_insert() returns trigger language plpgsql security definer set search_path=public as $$begin insert into sharing_unread_probe values(new.thread_id,1) on conflict(thread_id) do update set n=sharing_unread_probe.n+1;return new;end$$;
create trigger sharing_count_insert after insert on messages for each row execute function sharing_count_insert();`;
for(const name of ['connections_allowed','connections_mutual']) setup+=functions.find(f=>f.schema==='famo_private'&&f.name===name).definition+';';
await sql(setup+fs.readFileSync('supabase/migrations/20260916022052_shared_content_messages.sql','utf8'));
const sender='00000000-0000-4000-8000-000000000001',recipient='00000000-0000-4000-8000-000000000002',thread='00000000-0000-4000-8000-000000000010';
await sql(`insert into profiles(id,is_blocked) values('${sender}',false),('${recipient}',false);insert into threads(id,user_a,user_b,open_until) values('${thread}','${sender}','${recipient}',now()+interval '1 day');`);
const identity=`set role authenticated;select set_config('request.jwt.claim.sub','${sender}',false);`;
const call=`select send_shared_content_message('${thread}','00000000-0000-4000-8000-000000000100','{"version":1,"kind":"post","id":"60"}','')::text;`;
const first=start(`begin;${identity}${call}select 'LOCK_READY';select pg_sleep(2);commit;`);
let timer;
try { await Promise.race([first.ready,first.done.then(()=>{throw new Error('missing concurrency barrier');}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('barrier timeout')),10000);})]); }
finally {clearTimeout(timer);}
const second=start(identity+call);
const [a,b]=await Promise.all([first.done,second.done]);
assert.match(a,/"replayed": false/);assert.match(b,/"replayed": true/);
assert.equal(await sql('select count(*) from messages'),'1');
assert.equal(await sql('select n from sharing_unread_probe'),'1');
assert.match(await sql(identity+call),/"replayed": true/);
assert.equal(await sql('select count(*) from messages'),'1');
console.log('PASS native PostgreSQL: concurrent requests persist exactly one message and execute the insert trigger once; retry after commit replays the same message. 6 assertions.');
