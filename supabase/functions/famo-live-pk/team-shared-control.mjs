// Internal QA primitive; no user-facing HTTP entrypoint or client provider ACKs.
export function sharedControl({db,provider,uuid=()=>crypto.randomUUID(),validateSource=()=>{}}) {
 const scope=e=>({exportId:e.id,pkId:e.pk_id,generation:e.generation,rosterRevision:e.roster_revision});
 const tracks=p=>(p?.tracks||[]).map(t=>({sid:t.sid,type:t.type,source:t.source})).sort((a,b)=>a.sid.localeCompare(b.sid));
 async function execute(e,s,kind,operationId=uuid()) {
  let current;
  if(kind==='FORWARD') {
   // Read-only provider observation can overlap SQL authorization. Settle both
   // before reserving/dispatching anything or returning to owner cleanup.
   const initial=await Promise.allSettled([
    db('authorize_source',{...scope(e),slot:s.slot}),
    provider('GetParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity})
   ]);
   if(initial[0].status==='rejected')throw initial[0].reason;
   if(initial[1].status==='rejected')throw initial[1].reason;
   current=initial[1].value;
   if(!current?.sid||current.identity!==s.host_identity)throw Error('shared_source_changed');
   validateSource(e,s,current);
  }else if(kind==='REMOVE')current={sid:s.host_sid,tracks:s.publications};
  else throw Error('shared_invalid_kind');
  const chain={...scope(e),room:e.room_name,slot:s.slot,epoch:s.source_epoch,broadcastId:s.broadcast_id,hostId:s.host_id,identity:s.host_identity,hostSid:current.sid,publications:tracks(current)};
  const body={...scope(e),slot:s.slot,epoch:s.source_epoch,kind,operationId,hostSid:current.sid,publications:chain.publications,chain};
  const op=await db('prepare',body);
  if(op.state==='SUCCEEDED')return {idempotent:true,operationId};
  if(op.state!=='RESERVED')throw Error('shared_operation_unresolved');
  // Compare before crossing the durable dispatch fence. Track churn on the
  // same authorized host is not a provider request with an unknown outcome.
  if(kind==='FORWARD') {
   let check;
   try{check=await provider('GetParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity});}
   catch(error){await db('abort_unsent',body);throw error;}
   if(check?.sid!==current.sid||check?.identity!==s.host_identity)throw Error('shared_source_changed');
   if(JSON.stringify(tracks(check))!==JSON.stringify(chain.publications)){
    await db('abort_unsent',body);throw Error('pk_publications_pending');
   }
  }
  const dispatched=await db('dispatch',body);
  const completion={...body,dispatchKey:dispatched.dispatchKey};
  try {
   if(kind==='FORWARD') {
    await db('validate_dispatch',completion);
    await provider('ForwardParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity,destinationRoom:e.room_name});
   }else await provider('RemoveParticipant',{room:e.room_name,identity:s.host_identity},true);
  }catch(error){
   try{await db('unknown',completion);}catch{/* DISPATCHED itself is a permanent fence. */}
   throw error;
  }
  // If DB completion fails, never resend provider mutation; retain the durable fence.
  await db('result',{...completion,terminal:'provider_ack',result:{kind,providerAcknowledged:true}});
  if(kind==='FORWARD') {
   // All three checks observe the completed operation. They do not depend on
   // each other's result. Finish each check before accepting or compensating;
   // keep the same authorization and epoch checks, without extra lease time.
   const checks=await Promise.allSettled([
    provider('GetParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity}),
    db('snapshot',scope(e)),
    db('authorize_source',{...scope(e),slot:s.slot})
   ]);
   if(checks[0].status==='rejected')throw checks[0].reason;
   if(checks[1].status==='rejected')throw checks[1].reason;
   const p=checks[0].value,snap=checks[1].value,newer=snap.sources.find(x=>x.slot===s.slot);
   const allowed=checks[2].status==='fulfilled';
   if(!allowed||p?.sid!==current.sid||p?.identity!==s.host_identity){
    if(newer.source_epoch!==s.source_epoch+1||newer.host_sid!==current.sid||newer.state!=='READY')throw Error('shared_stale_completion');
    await execute(e,newer,'REMOVE');throw Error('shared_source_changed');
   }
  }
  return {operationId};
 }
 async function close(e) {
  await db('closing',scope(e));
  await provider('DeleteRoom',{room:e.room_name},true);
  await db('closed',{...scope(e),confirmedRoom:e.room_name,terminal:'delete_ack'});
 }
 async function retireObserver(e,l,operationId=uuid()) {
  const b={...scope(e),actorId:l.actor_id,leaseId:l.id,operationId};
  await db('retire_observer',b);
  await provider('RemoveParticipant',{room:e.room_name,identity:l.identity,revokeTokenTs:String(Math.floor(Date.now()/1000)+60)},true);
  await db('observer_closed',{...b,terminal:'remove_ack'});
 }
 return {execute,close,retireObserver};
}

