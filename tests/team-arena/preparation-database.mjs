import assert from 'node:assert/strict';
import {teamMediaPreparationCommand} from '../../supabase/functions/famo-live-pk/preparation.mjs';
export async function preparationCases({sql,cmd,uid,bids,pending,read,cancel,versions}){
 let request=50000;const intentions=new Map();
 const db=(actor,action,body)=>sql("select public.live_pk_media_preparation('"+actor+"','"+action+"','"+JSON.stringify(body)+"')").then(JSON.parse);
 const observed=new Map();
 const command=async(a,act,b)=>{const snap=await cmd(Number(a.slice(-12)),act,b);for(const session of snap.assemblies||[])for(const q of session.slots)if(q.host_identity)observed.set('famo-live-'+q.broadcast_id+'|'+q.host_identity,{sid:q.host_sid,identity:q.host_identity});return snap;};
 const participant=async(room,identity)=>({...observed.get(room+'|'+identity),tracks:[{sid:'TR_camera',type:1,source:1},{sid:'TR_mic',type:0,source:2}]});
 const control=teamMediaPreparationCommand({enabled:()=>true,command,db,participant});
 const body=p=>({pkId:p.id,broadcastId:bids[0]}),call=async(p,act='team_media_prepare',extra={})=>{const result=await control(uid(1),act,{...body(p),...(act==='team_media_preparation_read'?{}:{requestId:uid(request++)}),...(act==='team_media_prepare'?{expectedRevision:p.revision,expectedConfigRevision:p.team_config_revision}:act==='team_media_preparation_cancel'?{expectedPreparationId:intentions.get(p.id)||uid(99998)}:{}),...extra});if(result.preparationId)intentions.set(p.id,result.preparationId);return result;};
 const counts=()=>sql("select jsonb_build_object('exports',(select count(*) from famo_private.pk_shared_exports where state<>'CLOSED'),'observers',(select count(*) from famo_private.pk_shared_observers where state<>'CLOSED'),'operations',(select count(*) from famo_private.pk_shared_operations))").then(JSON.parse);
 const cleanup=async p=>{await call(p,'team_media_preparation_cancel');const v=(await read(1)).find(x=>x.id===p.id);if(v)await cancel(1,v);};
 let p=await pending();
 for(const role of ['anon','authenticated'])await assert.rejects(sql("set role "+role+";select public.live_pk_media_preparation('"+uid(1)+"','read','"+JSON.stringify(body(p))+"')"),/permission denied/);
 await assert.rejects(control(uid(7),'team_media_prepare',{pkId:p.id,broadcastId:bids[0],requestId:uid(request++)}),/pk_/);
 await assert.rejects(db(uid(6),'prepare',{pkId:p.id,broadcastId:bids[5],requestId:uid(request++)}),/pk_unavailable/);
 await assert.rejects(call(p,'team_media_prepare',{authority:{sources:[]}}),/pk_invalid/);
 const capture=teamMediaPreparationCommand({enabled:()=>true,command,participant,db:async(a,act,b)=>b});
 const captured=await capture(uid(1),'team_media_prepare',{...body(p),requestId:uid(request++),expectedRevision:p.revision,expectedConfigRevision:p.team_config_revision});
 await assert.rejects(sql("begin;insert into famo_private.pk_shared_exports(pk_id,roster_revision,room_name) values('"+uid(99001)+"',1,'famo-team-export-local-conflict');select public.live_pk_media_preparation('"+uid(1)+"','prepare','"+JSON.stringify(captured)+"');commit;"),/pk_shared_one_qa|shared_/);
 assert.deepEqual(await counts(),{exports:0,observers:0,operations:0});
 await sql("create function public.d2_capacity_fault() returns trigger language plpgsql as $$begin if new.actor_id='"+uid(4)+"' then raise exception 'pk_preparation_capacity';end if;return new;end$$;create trigger d2_capacity_fault before insert on famo_private.pk_shared_observers for each row execute function public.d2_capacity_fault();");
 await assert.rejects(call(p),/pk_preparation_capacity/);assert.deepEqual(await counts(),{exports:0,observers:0,operations:0});
 await sql("drop trigger d2_capacity_fault on famo_private.pk_shared_observers;drop function public.d2_capacity_fault();");
 const before=await sql("select jsonb_agg(to_jsonb(b) order by id) from famo_private.broadcasts b");
 const requestId=uid(request++),retryBody=await capture(uid(1),'team_media_prepare',{...body(p),requestId,expectedRevision:p.revision,expectedConfigRevision:p.team_config_revision});
 const parallel=await Promise.all(Array.from({length:6},()=>db(uid(1),'prepare',retryBody)));intentions.set(p.id,parallel[0].preparationId);
 assert.equal(parallel.every(x=>x.prepared),true,JSON.stringify(parallel)+await sql("select row_to_json(i) from famo_private.live_pk_media_preparations i where pk_id='"+p.id+"'"));assert.equal(new Set(parallel.map(x=>x.pkId)).size,1);assert.deepEqual(await counts(),{exports:1,observers:4,operations:0});
 await assert.rejects(call(p,'team_media_preparation_cancel',{requestId,expectedPreparationId:parallel[0].preparationId}),/pk_request_conflict/);
 await assert.rejects(call(p,'team_media_prepare',{expectedRevision:p.revision-1}),/pk_changed/);
 await assert.rejects(call(p,'team_media_preparation_cancel',{expectedPreparationId:uid(99997)}),/pk_changed/);
 assert.deepEqual(await counts(),{exports:1,observers:4,operations:0});
 const row=JSON.parse(await sql("select to_jsonb(i) from famo_private.live_pk_media_preparations i where pk_id='"+p.id+"'"));
 const scope=JSON.parse(await sql("select jsonb_build_object('exportId',id,'pkId',pk_id,'generation',generation,'rosterRevision',roster_revision) from famo_private.pk_shared_exports where id='"+row.export_id+"'"));
 for(const action of ['prepare','dispatch','activate'])await assert.rejects(sql("select public.pk_shared_control('"+action+"','"+JSON.stringify(scope)+"')"),/shared_preparation_inert/);
 const duplicate=JSON.parse(await sql("select public.pk_shared_control('reserve','"+JSON.stringify({...scope,actorId:uid(1),contextGeneration:1})+"')"));assert.equal(duplicate.role,'HOST');assert.deepEqual(await counts(),{exports:1,observers:4,operations:0});
 await assert.rejects(sql("select public.pk_shared_control('reserve','"+JSON.stringify({...scope,actorId:uid(6),contextGeneration:1})+"')"),/shared_preparation_inert/);
 assert.doesNotMatch(JSON.stringify(parallel[0]),/hostSid|publications|identity|exportId|generation|token/);
 assert.equal(await sql("select starts_at is null and ends_at is null and state='media_pending' from famo_private.live_pk_sessions where id='"+p.id+"'"),'t');
 assert.equal(await sql("select count(*) from famo_private.live_pk_gifts"),'0');
 assert.equal(await sql("select jsonb_agg(to_jsonb(b) order by id) from famo_private.broadcasts b"),before);
 await call(p,'team_media_preparation_cancel');assert.deepEqual(await counts(),{exports:0,observers:0,operations:0});await cleanup(p);
 // Every binding mutation retires the never-dispatched plan without a provider ACK.
 if(!process.env.D2_QUICK)for(const mutation of ['revision','config','context','sid','block','ban','qa','end','expiry','publication','cancelled']){
  p=await pending();await call(p);
  let q='';
  if(mutation==='revision')q="update famo_private.live_pk_sessions set revision=revision+1 where id='"+p.id+"'";
  if(mutation==='config')q="update famo_private.live_pk_sessions set team_config_revision=team_config_revision+1 where id='"+p.id+"'";
  if(mutation==='context')q="update famo_private.broadcast_contexts set generation=generation+1 where actor_id='"+uid(2)+"'";
  if(mutation==='sid')versions.set(uid(2),'newPreparationSid');
  if(mutation==='block')q="insert into public.blocks values('"+uid(2)+"','"+uid(3)+"')";
  if(mutation==='ban')q="update auth.users set banned_until=clock_timestamp()+interval '1 hour' where id='"+uid(2)+"'";
  if(mutation==='qa')q="update famo_private.broadcast_qa_accounts set expires_at=clock_timestamp()-interval '1 second' where user_id='"+uid(1)+"'";
  if(mutation==='end')q="update famo_private.broadcasts set state='ended',ended_at=clock_timestamp() where id='"+bids[1]+"'";
  if(mutation==='expiry')q="update famo_private.live_pk_media_preparations set expires_at=clock_timestamp()-interval '1 second' where pk_id='"+p.id+"'";
  if(mutation==='publication')q="update famo_private.live_pk_media_preparations set source_observations=jsonb_set(source_observations,'{0,publications,0,sid}','\"TR_old\"') where pk_id='"+p.id+"'";
  if(mutation==='cancelled')await cancel(1,(await read(1))[0]);
  if(q)await sql(q);
  if(mutation==='qa')await assert.rejects(call(p),/pk_unavailable|pk_host_required/);
  const result=await call(p,'team_media_preparation_read');assert.equal(result.prepared,false,mutation);assert.ok(['INVALIDATED','CANCELLED'].includes(result.state),mutation);assert.deepEqual(await counts(),{exports:0,observers:0,operations:0});
  await sql("update famo_private.broadcast_qa_accounts set expires_at='infinity';delete from public.blocks;update auth.users set banned_until=null;update famo_private.broadcasts set state='live',ended_at=null,host_connected=true,observed_at=clock_timestamp();");await cleanup(p);
 }
 // A simulated unknown provider operation must retain capacity/fence, even on expiry.
 p=await pending();await call(p);const exp=await sql("select export_id from famo_private.live_pk_media_preparations where pk_id='"+p.id+"'");
 await sql("insert into famo_private.pk_shared_operations(id,export_id,slot,chain,kind,state) values(gen_random_uuid(),'"+exp+"',1,'{}','REMOVE','UNKNOWN');update famo_private.pk_shared_sources set state='QUARANTINED' where export_id='"+exp+"' and slot=1;update famo_private.live_pk_media_preparations set expires_at=clock_timestamp()-interval '1 second' where pk_id='"+p.id+"'");
 const unknown=await call(p,'team_media_preparation_read');assert.equal(unknown.state,'RETIREMENT_REQUIRED');assert.equal((await counts()).observers,4);
 assert.equal(await sql("select state from famo_private.pk_shared_operations where export_id='"+exp+"'"),'UNKNOWN');
 // Test-only rollback of injected DB rows, never a product reconciliation or provider ACK.
 await sql("delete from famo_private.pk_shared_operations where export_id='"+exp+"';update famo_private.pk_shared_sources set state='EMPTY' where export_id='"+exp+"'");await cleanup(p);
 assert.deepEqual(await counts(),{exports:0,observers:0,operations:0});
 console.log('PASS D2 installed authority, concurrent idempotency, four existing Host capacity leases, inert dispatch gate, frozen revision/config/SID/context/publications, access/block/ban/end/expiry invalidation, unknown fence retention, targeted cleanup, original/economy isolation');
}
