import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const bin=path.resolve('.vercel/phase-a-postgres/minimal/pgsql/bin/psql.exe');
const args=['-X','-q','-t','-A','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54329','-U','phasea','-d','phase_a_legacy_review_security'];
function start(query){
 const c=spawn(bin,args,{windowsHide:true});let out='',err='',signal;
 const ready=new Promise(r=>{signal=r;});
 const done=new Promise((resolve,reject)=>{c.on('error',reject);c.stdout.on('data',b=>{out+=b;if(out.includes('LOCK_READY'))signal();});c.stderr.on('data',b=>{err+=b;});c.on('close',code=>code===0?resolve(out.trim()):reject(new Error(err)));});
 c.stdin.on('error',()=>{});c.stdin.end(query);return{ready,done};
}
const sql=q=>start(q).done;
const migration=fs.readFileSync('supabase/migrations/20260915202759_phase_a_legacy_race_manual_review.sql','utf8');
const session=JSON.parse(migration.match(/null::public.room_race_sessions,'(.*?)'::jsonb/s)[1]);
const players=JSON.parse(migration.match(/null::public.room_race_players,'(.*?)'::jsonb/s)[1]);
const catalog=JSON.parse(fs.readFileSync('docs/security-review/phase-a/catalog-before.json'));
let setup='';
for(const t of catalog.tables.filter(t=>['room_race_sessions','room_race_players','wallets','wallet_events','audit_log'].includes(t.name))){
 for(const c of t.columns){const seq=c.default?.match(/nextval\('([^']+)'/);if(seq)setup+=`create sequence if not exists ${seq[1]};`;}
 setup+=`create table public.${t.name}(${[...t.columns.map(c=>`"${c.name}" ${c.type}${c.default?' default '+c.default:''}${c.notnull?' not null':''}`),...t.constraints.filter(c=>c.type!=='f').map(c=>`constraint "${c.name}" ${c.definition}`)].join(',')});`;
}
const functions=JSON.parse(fs.readFileSync('docs/security-review/phase-a/functions-before.json'));
setup+='alter table audit_log alter column id add generated always as identity;';
for(const f of functions.filter(f=>['join_race_session','cancel_race_session'].includes(f.name)))setup+=f.definition+';';
const guest='00000000-0000-4000-8000-000000009991';
setup+=`insert into room_race_sessions select * from jsonb_populate_record(null::room_race_sessions,'${JSON.stringify(session)}');
 insert into room_race_players select * from jsonb_populate_recordset(null::room_race_players,'${JSON.stringify(players)}');
 insert into wallets(user_id,coins) values('${session.created_by}',777),('${guest}',1000);`;
await sql(setup);
const a=start(migration.replace(/COMMIT;\s*$/,"select 'LOCK_READY';select pg_sleep(5);COMMIT;"));
let timer;try{await Promise.race([a.ready,a.done.then(()=>{throw new Error('missing barrier');}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('barrier timed out')),15000);})]);}finally{clearTimeout(timer);}
const b=start(`select join_race_session('${session.id}','${guest}');`);
await a.done;assert.equal(JSON.parse(await b.done).success,false);
assert.equal(JSON.parse(await sql(`select cancel_race_session('${session.id}','${session.created_by}');`)).success,false);
const state=JSON.parse(await sql(`select json_build_object('status',(select status from room_race_sessions where id='${session.id}'),
 'coins',(select sum(coins) from wallets),'players',(select count(*) from room_race_players),'audit',(select count(*) from audit_log),'reviews',(select count(*) from famo_private.legacy_game_manual_reviews));`));
assert.deepEqual(state,{status:'legacy_manual_review',coins:1777,players:1,audit:1,reviews:1});
await sql(migration);
assert.equal(await sql('select count(*) from audit_log'),'1');
console.log('PASS native cutover race: legacy join waits for quarantine commit and cannot debit; legacy cancel cannot refund; one review/audit on retry');
console.log('Synthetic PostgreSQL fixture excludes unrelated foreign keys; full-schema rehearsal covers those separately. No Production changes.');
