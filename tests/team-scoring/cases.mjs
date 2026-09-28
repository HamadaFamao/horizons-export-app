import assert from 'node:assert/strict';
export async function scoringCases({sql,run,uid,bids,assembled,cmd,read,readyBody}){
let seq=50000;
const query=(actor,receiver,pk,quantity=1,request=uid(seq++),operation='live_pk')=>{
 const payload={...(operation==='live_pk'?{p_pk_id:pk}:{}),p_broadcast_id:operation==='broadcast'?bids[receiver-1]:bids[actor<=4?actor-1:0],p_receiver_id:uid(receiver),p_gift_id:1,p_quantity:quantity};
 return `set request.jwt.claim.sub='${uid(actor)}';select public.send_gift_request('${request}','${operation}','${JSON.stringify(payload)}');`;
};
const gift=(...args)=>sql(query(...args)).then(JSON.parse);
const count=table=>sql(`select count(*) from famo_private.${table}`).then(Number);
const freeze=pk=>sql(`insert into famo_private.live_pk_team_battles(pk_id,battle_id,battle_revision,roster_revision,config_revision,roster,starts_at,ends_at,state)
select id,gen_random_uuid(),1,revision,team_config_revision,famo_private.live_pk_team_competitive_roster(id),starts_at,ends_at,'active' from famo_private.live_pk_sessions where id='${pk}';`);
let p=await assembled();for(let n=1;n<=4;n++)await cmd(n,'team_ready',readyBody(p,n));
await sql(`update famo_private.live_pk_sessions set team_countdown_until=clock_timestamp()-interval '1 second' where id='${p.id}';`);
p=(await read(1))[0];assert.equal(p.state,'media_pending');
await assert.rejects(gift(1,2,p.id),/pk_scoring_closed/);
await assert.rejects(freeze(p.id),/pk_battle_authority_invalid|not-null/);
assert.equal(await count('live_pk_team_battles'),0);assert.equal(await count('live_pk_team_gifts'),0);
await assert.rejects(sql(`update famo_private.live_pk_sessions set state='battle' where id='${p.id}';`),/live_pk_mode_state/);
console.log('PASS reachable media_pending: zero activation/attribution; Team battle forbidden');
// ONLY disposable local database changes its state constraint. No activation
// helper or SQL equivalent exists in the shipped migration/gateway.
await sql(`alter table famo_private.live_pk_sessions drop constraint live_pk_mode_state;
alter table famo_private.live_pk_sessions add constraint live_pk_mode_state check(mode='1v1' or mode='team2v2' and state in('assembling','assembled','team_countdown','media_pending','battle','cancelled'));`);
const activate=async(pk,elapsed=1)=>{
 await sql(`update famo_private.live_pk_sessions set state='battle',starts_at=statement_timestamp()-interval '${elapsed} seconds',ends_at=statement_timestamp()-interval '${elapsed} seconds'+make_interval(secs=>duration_seconds) where id='${pk}'`);
 await freeze(pk);return JSON.parse(await sql(`select to_jsonb(c) from famo_private.live_pk_team_battles c where pk_id='${pk}'`));
};
let c=await activate(p.id);
await sql(`insert into famo_private.broadcast_members(broadcast_id,user_id,role,admitted,joined_at) values('${bids[0]}','${uid(5)}','viewer',true,now()),('${bids[1]}','${uid(5)}','viewer',true,now());`);
let r=await gift(5,1,p.id);assert.equal(r.result.side,'A');assert.equal(r.result.score_applied,10);
r=await gift(5,4,p.id);assert.equal(r.result.side,'B');assert.equal(r.result.score_applied,10);
r=await gift(1,4,p.id);assert.equal(r.result.side,'B');r=await gift(1,2,p.id);assert.equal(r.result.side,'A');
await assert.rejects(gift(1,1,p.id),/invalid_gift_request/);
for(const field of ['team_side','score','battle_revision','accepted_at','recipient_override']){
 await assert.rejects(sql(`set request.jwt.claim.sub='${uid(5)}';select public.send_gift_request('${uid(seq++)}','live_pk','${JSON.stringify({p_pk_id:p.id,p_broadcast_id:bids[0],p_receiver_id:uid(2),p_gift_id:1,[field]:'forged'})}');`),/invalid_gift_request/);
}
const request=uid(seq++);r=await gift(5,2,p.id,3,request);const replay=await gift(5,2,p.id,3,request);
assert.equal(replay.replayed,true);assert.deepEqual(replay.result,r.result);assert.equal(r.result.receipts.length,3);assert.equal(r.result.score_applied,30);
await assert.rejects(gift(5,3,p.id,3,request),/gift_request_conflict/);
const concurrent=uid(seq++);const pair=await Promise.all([gift(5,2,p.id,1,concurrent),gift(5,2,p.id,1,concurrent)]);assert.equal(pair.filter(x=>x.replayed).length,1);
assert.equal(await count('live_pk_team_gifts'),8);
await assert.rejects(sql(`select famo_private.live_pk_team_record_gift(${r.result.sent_gift_id});`),/pk_scoring_trigger_required/);
await sql(`insert into famo_private.live_pk_team_gifts select * from famo_private.live_pk_team_gifts where sent_gift_id=${r.result.sent_gift_id} on conflict(sent_gift_id) do nothing;`);assert.equal(await count('live_pk_team_gifts'),8);
assert.equal(await sql(`select coins from wallets where user_id='${uid(5)}'`),'99940');
assert.equal(await sql(`select gems from wallets where user_id='${uid(2)}'`),'25');
assert.equal(await count('agency_gift_commissions'),5);assert.equal(await sql('select agent_earned_gems from agency_withdrawal_cycles'),'5');
console.log('PASS recipient-side/opponent/teammate, self denial, quantity, durable replay/concurrency, Coins/Gems/agency');
await sql(`update famo_private.live_pk_team_slots set host_sid='PA_new' where pk_id='${p.id}' and slot='B2';`);
r=await gift(5,4,p.id);assert.equal(r.result.side,'B');
await assert.rejects(sql(`update famo_private.live_pk_team_battles set roster='[]' where pk_id='${p.id}'`),/pk_battle_immutable/);
await sql(`update famo_private.live_pk_sessions set team_config_revision=team_config_revision+1 where id='${p.id}'`);
await assert.rejects(gift(5,4,p.id),/pk_scoring_closed/);
let unchanged=await count('live_pk_team_gifts');await gift(5,2,null,1,uid(seq++),'broadcast');assert.equal(await count('live_pk_team_gifts'),unchanged);
await sql(`update famo_private.live_pk_sessions set team_config_revision=team_config_revision-1 where id='${p.id}';update famo_private.live_pk_team_slots set status='declined' where pk_id='${p.id}' and slot='B2';`);
await assert.rejects(gift(5,4,p.id),/pk_scoring_closed/);
await sql(`update famo_private.live_pk_team_slots set status='accepted' where pk_id='${p.id}' and slot='B2';insert into blocks values('${uid(5)}','${uid(4)}');`);
await assert.rejects(gift(5,2,p.id),/pk_scoring_closed/);
unchanged=await count('live_pk_team_gifts');await gift(5,2,null,1,uid(seq++),'broadcast');assert.equal(await count('live_pk_team_gifts'),unchanged+1);
await sql('delete from blocks');
await assert.rejects(sql(`select famo_private.live_pk_team_score_finish('${p.id}','${c.battle_id}',2,'cancelled','stale');`),/pk_battle_changed/);
console.log('PASS reconnect retains attribution; frozen identity, stale config/roster/battle and access denial');
const sums=()=>sql("select jsonb_build_object('coins',(select sum(coins) from wallets),'gems',(select sum(gems) from wallets),'gifts',(select count(*) from sent_gifts),'points',(select count(*) from famo_private.live_pk_team_gifts),'requests',(select count(*) from famo_private.gift_requests),'commission',(select count(*) from famo_private.agency_gift_commissions))");
const before=await sums();
await sql(`create function public.fail_gift_audit() returns trigger language plpgsql as $$begin raise exception 'test_audit_failure';end$$;create trigger z_fail after insert on sent_gifts for each row execute function public.fail_gift_audit();`);
await assert.rejects(gift(5,2,p.id,2),/test_audit_failure/);assert.equal(await sums(),before);await sql('drop trigger z_fail on sent_gifts');
for(const role of ['anon','authenticated','service_role']){
 const rights=JSON.parse(await sql(`select jsonb_build_object('contracts',has_table_privilege('${role}','famo_private.live_pk_team_battles','INSERT,UPDATE,DELETE'),'gifts',has_table_privilege('${role}','famo_private.live_pk_team_gifts','INSERT,UPDATE,DELETE'),'helper',has_function_privilege('${role}','famo_private.live_pk_team_record_gift(bigint)','EXECUTE'),'finish',has_function_privilege('${role}','famo_private.live_pk_team_score_finish(uuid,uuid,bigint,text,text)','EXECUTE'))`));assert.deepEqual(rights,{contracts:false,gifts:false,helper:false,finish:false});
}
await assert.rejects(sql('set role authenticated;select famo_private.live_pk_team_record_gift(1);'),/permission denied/);
await assert.rejects(sql("set role authenticated;insert into famo_private.live_pk_team_battles default values;"),/permission denied/);
await assert.rejects(sql("set role anon;update famo_private.live_pk_team_gifts set accepted_at=now();"),/permission denied/);
assert.equal(await sql("select count(*) from pg_class where oid in('famo_private.live_pk_team_battles'::regclass,'famo_private.live_pk_team_gifts'::regclass) and relrowsecurity"),'2');
assert.equal(await sql("select proacl::text from pg_proc where oid='public.send_gift_request(uuid,text,jsonb)'::regprocedure"),'{broadcast_test=X/broadcast_test,authenticated=X/broadcast_test}');
console.log('PASS financial/audit rollback and sealed direct-write/helper permissions');
// Exact microsecond boundary probes inject a clock ONLY into the local copy of
// the installed score writer. Product retains clock_timestamp() and no caller time.
await sql(`create function public.local_score_clock() returns timestamptz language sql as $$select current_setting('test.accepted_at')::timestamptz$$;
do $$declare d text;begin d=pg_get_functiondef('famo_private.live_pk_team_record_gift(bigint)'::regprocedure);execute replace(d,'t=clock_timestamp();','t=public.local_score_clock();');end$$;`);
const timing=async(expression,expected)=>{
 const oldCount=await count('live_pk_team_gifts');
 await sql(`set request.jwt.claim.sub='${uid(5)}';select set_config('test.accepted_at',(${expression})::text,false) from famo_private.live_pk_team_battles where pk_id='${p.id}';select public.send_gift_request('${uid(seq++)}','broadcast','${JSON.stringify({p_broadcast_id:bids[1],p_receiver_id:uid(2),p_gift_id:1})}');`);
 assert.equal(await count('live_pk_team_gifts'),oldCount+expected);
};
await timing("starts_at-interval '1 microsecond'",0);await timing('starts_at',1);await timing("starts_at+interval '1 second'",1);
await timing("ends_at-interval '5 seconds'",1);await timing('ends_at',0);await timing("ends_at+interval '1 microsecond'",0);
await sql(`do $$declare d text;begin d=pg_get_functiondef('famo_private.live_pk_team_record_gift(bigint)'::regprocedure);execute replace(d,'t=public.local_score_clock();','t=clock_timestamp();');end$$;`);
console.log('PASS start inclusive/end exclusive, normal/Final10 unchanged 1 Coin=1 point; local clock seam only');
await sql(`select famo_private.live_pk_team_cancel('${p.id}','local_cancel');`);
assert.equal(await sql(`select state from famo_private.live_pk_team_battles where pk_id='${p.id}'`),'cancelled');
await assert.rejects(gift(5,2,p.id),/pk_scoring_closed/);
let points=await count('live_pk_team_gifts');await gift(5,2,null,1,uid(seq++),'broadcast');assert.equal(await count('live_pk_team_gifts'),points);
console.log('PASS cancellation snapshots terminal history; ordinary Classic settlement produces no Team score');
// A real transaction holds the scoring lock and completes after the real end.
// Concurrent finalization waits, then includes the pre-cutoff acceptance once.
p=await assembled();c=await activate(p.id,59);
await sql(`create function public.delay_gift_completion() returns trigger language plpgsql as $$begin perform pg_sleep(1.3);return new;end$$;create trigger z_delay after insert on sent_gifts for each row execute function public.delay_gift_completion();`);
const inflight=run(`begin;select pg_advisory_xact_lock(7220922,1);select 'LOCK_READY';${query(5,2,p.id,2)}commit;`);
await inflight.barrier;
const finish=sql(`select famo_private.live_pk_team_score_finish('${p.id}','${c.battle_id}',1,'result','elapsed');`).then(JSON.parse);
await inflight.done;const result=await finish;assert.equal(result.team_a,10);assert.equal(result.team_b,0);assert.equal(result.winner,'A');
await sql('drop trigger z_delay on sent_gifts');
assert.deepEqual(JSON.parse(await sql(`select famo_private.live_pk_team_score_finish('${p.id}','${c.battle_id}',1,'result','elapsed');`)),result);
points=await count('live_pk_team_gifts');await gift(5,2,null,1,uid(seq++),'broadcast');assert.equal(await count('live_pk_team_gifts'),points);
await sql(`select famo_private.live_pk_team_cancel('${p.id}','cleanup');`);
console.log('PASS real end/result race, delayed response, immutable final snapshot, replay-safe finalizer');
// Existing 1v1 route, trigger and result authority remain real installed code.
const invited=await cmd(1,'invite',{rivalId:bids[1],duration:60});const pk=invited.session.id;
await cmd(2,'accept',{pkId:pk});
await sql(`update famo_private.live_pk_sessions set state='battle',starts_at=statement_timestamp()-interval '1 second',ends_at=statement_timestamp()-interval '1 second'+interval '60 seconds' where id='${pk}'`);
r=await gift(1,2,pk);assert.equal(r.result.score_applied,10);assert.equal(r.result.side,'B');
await sql(`update famo_private.live_pk_sessions set starts_at=statement_timestamp()-interval '61 seconds',ends_at=statement_timestamp()-interval '1 second' where id='${pk}'`);
const ordinary=JSON.parse(await sql(`select famo_private.live_pk_finish('${pk}','result','elapsed')`));assert.equal(ordinary.winner,'B');assert.equal(ordinary.sides.find(x=>x.side==='B').score,10);
console.log('PASS ordinary 1v1 financial Gift/scoring/result regression; no Team projection crossover');
}
