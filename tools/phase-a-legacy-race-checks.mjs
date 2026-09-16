import assert from 'node:assert/strict';
import fs from 'node:fs';
const migration='supabase/migrations/20260915202759_phase_a_legacy_race_manual_review.sql';
const source=fs.readFileSync(migration,'utf8');
// Exact nonfinancial snapshot embedded in the reviewable migration; no wallet history imported.
const session=JSON.parse(source.match(/null::public.room_race_sessions,'(.*?)'::jsonb/s)[1]);
const players=JSON.parse(source.match(/null::public.room_race_players,'(.*?)'::jsonb/s)[1]);
let original;
export async function legacyRaceFixture(db){
 await db.query('insert into auth.users(id,email) values($1,$2)',[session.created_by,'legacy-review@example.test']);
 await db.query("insert into profiles(id,name,avatar_url) values($1,'Synthetic Legacy Owner','https://example.test/legacy.webp')",[session.created_by]);
 await db.query('insert into wallets(user_id,coins) values($1,777) on conflict(user_id) do update set coins=777',[session.created_by]);
 await db.query("insert into live_rooms(id,public_room_id,owner_user_id,title,status,is_active,avatar_url) values($1,987649,$2,'Synthetic Legacy Room','active',true,'https://example.test/room.webp')",[session.room_id,session.created_by]);
 await db.query('insert into room_race_sessions select * from jsonb_populate_record(null::room_race_sessions,$1::jsonb)',[JSON.stringify(session)]);
 await db.query('insert into room_race_players select * from jsonb_populate_recordset(null::room_race_players,$1::jsonb)',[JSON.stringify(players)]);
 original=(await db.query('select to_jsonb(s) session,(select jsonb_agg(to_jsonb(p) order by id) from room_race_players p where session_id=s.id) players from room_race_sessions s where id=$1',[session.id])).rows[0];
}
export async function legacyRaceChecks(db){
 const snapshot=async()=>(await db.query("select jsonb_build_object('session',(select to_jsonb(s) from room_race_sessions s where id=$1),'players',(select jsonb_agg(to_jsonb(p) order by id) from room_race_players p where session_id=$1),'wallet',(select to_jsonb(w) from wallets w where user_id=$2),'audit',(select count(*) from audit_log where entity_id=$1::text),'reviews',(select count(*) from famo_private.legacy_game_manual_reviews where session_id=$1)) s",[session.id,session.created_by])).rows[0].s;
 const before=await snapshot();
 assert.deepEqual(before.session,{...original.session,status:'legacy_manual_review'});
 assert.deepEqual(before.players,original.players);assert.equal(before.wallet.coins,777);
 assert.equal(Number(before.audit),1);assert.equal(Number(before.reviews),1);
 assert.ok((await db.query('select famo_private.account_pending_finance($1::uuid[]) reasons',[[session.created_by]])).rows[0].reasons.includes('pending_race'));
 await db.exec(source);assert.deepEqual(await snapshot(),before);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[session.created_by]);
 await db.exec('set role authenticated');
 for(const rpc of ['join_race_session','leave_race_session','cancel_race_session','resign_race_game','roll_race_dice']){
  let result;
  try {result=(await db.query(`select ${rpc}($1,$2) r`,[session.id,session.created_by])).rows[0].r;}
  catch(e){assert.match(e.message,/session|turn|active|review/,rpc);continue;}
  assert.equal(result.success,false,rpc);
 }
 await assert.rejects(()=>db.query("select start_board_game_session('race',$1)",[session.id]),/session|waiting|review/);
 await assert.rejects(()=>db.query('update room_race_sessions set status=\'waiting\' where id=$1',[session.id]),/permission denied|review/);
 await db.exec('reset role');
 // Trusted automation cannot alter/reopen/delete the quarantined session either.
 await assert.rejects(()=>db.query('update room_race_sessions set status=\'waiting\' where id=$1',[session.id]),/legacy_manual_review/);
 await assert.rejects(()=>db.query('delete from room_race_players where session_id=$1',[session.id]),/legacy_manual_review/);
 await assert.rejects(()=>db.query('delete from room_race_sessions where id=$1',[session.id]),/legacy_manual_review/);
 await assert.rejects(()=>db.query('insert into room_race_players select * from jsonb_populate_recordset(null::room_race_players,$1::jsonb)',[JSON.stringify(players)]),/legacy_manual_review/);
 assert.deepEqual(await snapshot(),before);
 assert.equal((await db.query("select count(*)::int n from famo_private.board_game_finality where game='race' and session_id=$1",[session.id])).rows[0].n,0);
 console.log('PASS legacy quarantine: exact snapshot preserved, idempotent retry, no wallet/settlement effect, old/new actions and trusted row mutations denied');
 await db.exec('set role authenticated');
 await assert.rejects(()=>db.query("select send_gift_secure(1,$1,$2)",[session.created_by,session.created_by]),/permission denied/);
 for(const table of ['wallets','room_race_sessions','room_race_players','room_ludo_sessions','room_ludo_players']){
  await assert.rejects(()=>db.exec(`delete from ${table} where false`),/permission denied/);
 }
 const fresh=(await db.query("select create_board_game_session('race',$1,2,100,false) r",[session.room_id])).rows[0].r;
 assert.notEqual(fresh.id,session.id);
 assert.equal((await db.query('select join_race_session($1,$2) r',[fresh.id,session.created_by])).rows[0].r.success,true);
 assert.equal((await db.query('select leave_race_session($1,$2) r',[fresh.id,session.created_by])).rows[0].r.success,true);
 await db.query('select cancel_race_session($1,$2)',[fresh.id,session.created_by]);
 await db.exec('reset role');
 const after=await snapshot();assert.equal(after.wallet.coins,777);assert.deepEqual(after.session,before.session);assert.deepEqual(after.players,before.players);
 console.log('PASS client compatibility boundary: legacy unsafe write calls denied; current create/join/leave/cancel work in same room without touching quarantined funds');
}
export async function legacyRaceChangedEvidenceCheck(db){
 await db.query('update room_race_players set position=1 where session_id=$1',[session.id]);
 await assert.rejects(()=>db.exec(source),/legacy_race_evidence_changed_review_required/);
 await db.exec('rollback');
 assert.equal((await db.query('select status from room_race_sessions where id=$1',[session.id])).rows[0].status,'waiting');
 assert.equal((await db.query("select to_regclass('famo_private.legacy_game_manual_reviews') r")).rows[0].r,null);
 await db.query('update room_race_players set position=0 where session_id=$1',[session.id]);
 console.log('PASS changed historical evidence aborts quarantine transaction without altering state or creating a review record');
}
