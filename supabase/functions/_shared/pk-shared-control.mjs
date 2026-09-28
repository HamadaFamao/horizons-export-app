// Internal QA primitive; no user-facing HTTP entrypoint or client provider ACKs.
export function sharedControl({db,provider,uuid=()=>crypto.randomUUID()}) {
 const scope=e=>({exportId:e.id,pkId:e.pk_id,generation:e.generation,rosterRevision:e.roster_revision});
 const tracks=p=>(p?.tracks||[]).map(t=>({sid:t.sid,type:t.type,source:t.source})).sort((a,b)=>a.sid.localeCompare(b.sid));
 async function execute(e,s,kind,operationId=uuid()) {
  let current;
  if(kind==='FORWARD') {
   await db('authorize_source',{...scope(e),slot:s.slot});
   current=await provider('GetParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity});
   if(!current?.sid||current.identity!==s.host_identity)throw Error('shared_source_changed');
  }else if(kind==='REMOVE')current={sid:s.host_sid,tracks:s.publications};
  else throw Error('shared_invalid_kind');
  const chain={...scope(e),room:e.room_name,slot:s.slot,epoch:s.source_epoch,broadcastId:s.broadcast_id,hostId:s.host_id,identity:s.host_identity,hostSid:current.sid,publications:tracks(current)};
  const body={...scope(e),slot:s.slot,epoch:s.source_epoch,kind,operationId,hostSid:current.sid,publications:chain.publications,chain};
  const op=await db('prepare',body);
  if(op.state==='SUCCEEDED')return {idempotent:true,operationId};
  if(op.state!=='RESERVED')throw Error('shared_operation_unresolved');
  const dispatched=await db('dispatch',body);
  const completion={...body,dispatchKey:dispatched.dispatchKey};
  try {
   if(kind==='FORWARD') {
    const check=await provider('GetParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity});
    if(check?.sid!==current.sid||JSON.stringify(tracks(check))!==JSON.stringify(chain.publications))throw Error('shared_source_changed');
    await db('validate_dispatch',completion);
    await provider('ForwardParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity,destinationRoom:e.room_name});
   }else await provider('RemoveParticipant',{room:e.room_name,identity:s.host_identity});
  }catch(error){
   try{await db('unknown',completion);}catch{/* DISPATCHED itself is a permanent fence. */}
   throw error;
  }
  // If DB completion fails, never resend provider mutation; retain the durable fence.
  await db('result',{...completion,terminal:'provider_ack',result:{kind,providerAcknowledged:true}});
  if(kind==='FORWARD') {
   const p=await provider('GetParticipant',{room:'famo-live-'+s.broadcast_id,identity:s.host_identity});
   const snap=await db('snapshot',scope(e)),newer=snap.sources.find(x=>x.slot===s.slot);
   let allowed=true;try{await db('authorize_source',{...scope(e),slot:s.slot});}catch{allowed=false;}
   if(!allowed||p?.sid!==current.sid||JSON.stringify(tracks(p))!==JSON.stringify(chain.publications)){
    if(newer.source_epoch!==s.source_epoch+1||newer.host_sid!==current.sid||newer.state!=='READY')throw Error('shared_stale_completion');
    await execute(e,newer,'REMOVE');throw Error('shared_source_changed');
   }
  }
  return {operationId};
 }
 async function close(e) {
  await db('closing',scope(e));
  await provider('DeleteRoom',{room:e.room_name});
  await db('closed',{...scope(e),confirmedRoom:e.room_name,terminal:'delete_ack'});
 }
 async function retireObserver(e,l,operationId=uuid()) {
  const b={...scope(e),actorId:l.actor_id,leaseId:l.id,operationId};
  await db('retire_observer',b);
  await provider('RemoveParticipant',{room:e.room_name,identity:l.identity});
  await db('observer_closed',{...b,terminal:'remove_ack'});
 }
 return {execute,close,retireObserver};
}
