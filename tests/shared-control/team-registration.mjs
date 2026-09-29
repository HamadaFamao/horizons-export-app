import assert from 'node:assert/strict';

// Disposable PostgreSQL fixtures only; never imported by application code.
export async function prepareTeam(sql,bids,uid,id){
 await sql(`update famo_private.live_pk_config set enabled=true;
 insert into famo_private.live_pk_preferences select id,true from profiles on conflict(host_id) do update set accept_challenges=true;
 update famo_private.broadcasts set observed_at=clock_timestamp();
 delete from famo_private.live_pk_reservations where broadcast_id in(${bids.map(b=>`'${b}'`).join(',')});
 insert into famo_private.live_pk_sessions(id,state,mode,invited_by,duration_seconds,revision,setup_until,team_config_revision,team_countdown_id,team_countdown_until)
 values('${id}','media_pending','team2v2','${uid(1)}',60,2,clock_timestamp()+interval '5 minutes',1,gen_random_uuid(),clock_timestamp()-interval '1 second');
 insert into famo_private.live_pk_team_slots(pk_id,slot,team_side,host_id,broadcast_id,status,accepted_at,host_identity,host_sid,context_generation,source_observed_at,ready_at,ready_contract)
 select '${id}',v.slot,left(v.slot,1),b.host_id,b.id,'accepted',clock_timestamp(),m.identity,'PA_'||v.n,c.generation,clock_timestamp(),clock_timestamp(),
 jsonb_build_object('revision',1,'configRevision',1,'hostSid','PA_'||v.n,'identity',m.identity,'contextGeneration',c.generation)
 from (values ${bids.map((b,i)=>`(${i+1},'${['A1','A2','B1','B2'][i]}','${b}'::uuid)`).join(',')}) v(n,slot,bid)
 join famo_private.broadcasts b on b.id=v.bid join famo_private.broadcast_members m on m.broadcast_id=b.id and m.user_id=b.host_id
 join famo_private.broadcast_contexts c on c.actor_id=b.host_id;
 insert into famo_private.live_pk_reservations select broadcast_id,'${id}'::uuid from famo_private.live_pk_team_slots where pk_id='${id}';`);
 return {pkId:id,rosterRevision:2,configRevision:1,broadcasts:bids};
}

export async function registrationCases({sql,run,ctl,bids,uid}){
 const id=uid(890),body=await prepareTeam(sql,bids,uid,id);
 const freshness="update famo_private.broadcasts set observed_at=clock_timestamp();update famo_private.live_pk_team_slots set source_observed_at=clock_timestamp();";
 const reject=async(mutation,override={},pattern=/shared_/) => assert.rejects(sql(`begin;${freshness}${mutation};select public.pk_shared_control('register','${JSON.stringify({...body,...override})}');rollback;`),pattern);
 await reject('',{pkId:uid(889)},/shared_team_required/);
 await reject(`update famo_private.live_pk_sessions set mode='1v1',state='setup' where id='${id}'`,{},/shared_existing_1v1/);
 await reject('',{mode:'team2v2'},/shared_invalid/);
 await reject('',{teamAuthority:{mode:'team2v2'}},/shared_invalid/);
 await reject('',{rosterRevision:1},/shared_team_changed/);
 await reject('',{configRevision:2},/shared_team_changed/);
 await reject('',{configRevision:null},/shared_team_changed/);
 await reject('',{actorId:uid(5)},/shared_invalid/);
 await reject('',{slots:['A1','B1','A2','B2']},/shared_invalid/);
 await reject('',{broadcasts:[bids[1],bids[0],...bids.slice(2)]},/shared_team_roster/);
 await reject('',{broadcasts:bids.slice(0,3)},/shared_invalid/);
 await reject('',{broadcasts:[...bids,bids[0]]},/shared_invalid/);
 await reject('',{broadcasts:[bids[0],bids[0],bids[2],bids[3]]},/shared_team_roster/);
 await reject(`delete from famo_private.live_pk_team_slots where pk_id='${id}' and slot='B2'`,{},/shared_team_roster/);
 await reject(`update famo_private.live_pk_team_slots set host_id='${uid(5)}' where pk_id='${id}' and slot='B2'`,{},/shared_team_source_changed/);
 await reject(`update famo_private.live_pk_team_slots set host_id='${uid(1)}' where pk_id='${id}' and slot='B2'`,{},/shared_team_roster|duplicate key/);
 await reject(`update famo_private.live_pk_team_slots set broadcast_id='${bids[0]}' where pk_id='${id}' and slot='B2'`,{},/shared_team_roster|duplicate key/);
 await reject(`update famo_private.live_pk_sessions set state='cancelled',result='{}',closed_at=clock_timestamp() where id='${id}'`,{},/shared_team_unavailable/);
 await reject(`update famo_private.live_pk_sessions set setup_until=clock_timestamp()-interval '1 second' where id='${id}'`,{},/shared_team_unavailable/);
 await reject(`update famo_private.live_pk_sessions set state='assembled' where id='${id}'`,{},/shared_team_unavailable/);
 await reject(`update famo_private.live_pk_team_slots set ready_contract=null where pk_id='${id}' and slot='B2'`,{},/shared_team_source_changed/);
 await reject(`update famo_private.live_pk_team_slots set source_observed_at=clock_timestamp()-interval '6 seconds' where pk_id='${id}' and slot='B2'`,{},/shared_team_source_changed/);
 await reject(`update famo_private.live_pk_team_slots set context_generation=context_generation+1 where pk_id='${id}' and slot='B2'`,{},/shared_team_source_changed/);
 await reject(`delete from famo_private.live_pk_reservations where pk_id='${id}' and broadcast_id='${bids[3]}'`,{},/shared_team_source_changed/);
 await reject(`update famo_private.broadcast_qa_accounts set expires_at=clock_timestamp()-interval '1 second' where user_id='${uid(4)}'`,{},/shared_team_source_changed|shared_access_denied/);
 await reject(`insert into public.blocks values('${uid(2)}','${uid(3)}')`,{},/shared_access_denied/);
 await reject(`update famo_private.live_pk_team_slots set team_side='A' where pk_id='${id}' and slot='B2'`,{},/shared_team_roster/);
 for(const role of ['anon','authenticated','service_role'])await assert.rejects(sql(`set role ${role};select famo_private.pk_shared_team_registration_authority('${JSON.stringify(body)}');`),/permission denied/);
 assert.equal(await sql(`select count(*) from famo_private.pk_shared_exports`),'0');
 await sql(freshness);
 const admissions=await Promise.allSettled(Array.from({length:8},()=>ctl('register',body)));
 assert.equal(admissions.filter(x=>x.status==='fulfilled').length,1);
 const good=admissions.find(x=>x.status==='fulfilled').value;
 assert.equal(good.pk_id,id);assert.equal(good.team_authority.configRevision,1);assert.equal(good.team_authority.revision,2);
 assert.equal(good.team_authority.readyRevision,1);assert.equal(good.team_authority.roster.length,4);
 const scope={exportId:good.id,pkId:id,generation:good.generation,rosterRevision:2};
 const snapshot=await ctl('snapshot',scope);
 assert.deepEqual(snapshot.sources.map(s=>s.broadcast_id),bids);
 await assert.rejects(ctl('register',body),/shared_team_source_changed|duplicate key/);
 await ctl('closing',scope);await ctl('closed',{...scope,confirmedRoom:good.room_name,terminal:'delete_ack'});
 await sql(`select famo_private.live_pk_team_cancel('${id}','local_fixture_complete');`);
 // A cancellation which wins the authoritative lock cannot race through admission.
 const racing=await prepareTeam(sql,bids,uid,uid(891));
 const holder=run(`begin;select pg_advisory_xact_lock(7220922,1);select 'LOCK_READY';select pg_sleep(0.4);select famo_private.live_pk_team_cancel('${racing.pkId}','local_race');commit;`);
 await holder.barrier;
 await assert.rejects(ctl('register',racing),/shared_team_unavailable/);await holder.done;
 assert.equal(await sql("select count(*) from famo_private.pk_shared_exports where state<>'CLOSED'"),'0');
 if(await sql("select to_regclass('famo_private.pk_shared_diagnostic_authority') is not null")==='t'){
  const diag={pkId:uid(895),rosterRevision:1,expectedSourceCount:3,broadcasts:bids.slice(0,3)};
  await assert.rejects(ctl('register',diag),/shared_diagnostic_required/);
  await assert.rejects(ctl('register',{...diag,diagnosticMode:'qa_three_host',diagnosticAuthorityId:uid(896)}),/shared_diagnostic_denied/);
  await sql(freshness);
  await sql("insert into famo_private.pk_shared_diagnostic_authority(id,pk_id,broadcast_ids,observer_actor_id,enabled,expires_at) values('"+uid(896)+"','"+uid(895)+"',array["+bids.slice(0,3).map(b=>"'"+b+"'::uuid").join(',')+"],'"+uid(1)+"',true,clock_timestamp()+interval '1 minute');");
  const de=await ctl('register',{...diag,diagnosticMode:'qa_three_host',diagnosticAuthorityId:uid(896)});
  assert.equal(de.expected_source_count,3);assert.equal(de.team_authority,null);
  const ds={pkId:de.pk_id,exportId:de.id,generation:de.generation,rosterRevision:de.roster_revision};
  await ctl('closing',ds);await ctl('closed',{...ds,confirmedRoom:de.room_name,terminal:'delete_ack'});
  for(const role of ['anon','authenticated','service_role'])await assert.rejects(sql('set role '+role+";update famo_private.pk_shared_diagnostic_authority set enabled=true;"),/permission denied/);
  console.log('PASS operator-only three-source diagnostic preserved; no inferred/client diagnostic admission');
 }
 await sql(freshness);
 const ordinary=JSON.parse(await sql("select public.live_pk_gateway('"+uid(1)+"','invite','"+JSON.stringify({broadcastId:bids[0],rivalId:bids[1],duration:60,requestId:uid(892)})+"')"));
 assert.equal(ordinary.session.mode,'1v1');
 await assert.rejects(ctl('register',{...body,pkId:ordinary.session.id}),/shared_existing_1v1/);
 await sql("select public.live_pk_gateway('"+uid(2)+"','decline','"+JSON.stringify({broadcastId:bids[1],pkId:ordinary.session.id,requestId:uid(893)})+"')");
 console.log('PASS exact Team registration/frozen authority, 1v1/forged/stale/roster/state/access rejection, sealed helper and cancellation race');
}
