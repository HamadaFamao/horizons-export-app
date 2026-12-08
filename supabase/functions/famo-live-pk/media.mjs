import {singleFlight,serialFlight} from './single-flight.mjs';
import {claimRuntime} from './claim-runtime.mjs';
// Durable state and authorization live in PostgreSQL. This actor owns no in-memory authority.
export function providerGrant(method,body){
 if(!['ListRooms','GetParticipant','ListParticipants','CreateRoom','DeleteRoom','ForwardParticipant','RemoveParticipant'].includes(method))throw Error('pk_invalid');
 const isolated=/^famo-pk-[0-9a-f-]{36}$/;
 if(['DeleteRoom','RemoveParticipant'].includes(method)&&!isolated.test(String(body.room)))throw Error('pk_invalid');
 if(method==='CreateRoom'&&!isolated.test(String(body.name)))throw Error('pk_invalid');
 if(method==='ForwardParticipant'&&(!/^famo-live-[0-9a-f-]{36}$/.test(String(body.room))||!isolated.test(String(body.destinationRoom))))throw Error('pk_invalid');
 // LiveKit RoomServiceClient requires roomCreate for BOTH CreateRoom and DeleteRoom.
 // This short-lived server credential is never returned to a client.
 return {roomAdmin:true,room:body.room,roomCreate:['CreateRoom','DeleteRoom'].includes(method),roomList:method==='ListRooms',destinationRoom:body.destinationRoom};
}
export function pkMedia({db,provider,sign,url,uuid=()=>crypto.randomUUID(),event=()=>{}}){
 const emit=(operation,pkId,extra={})=>event({event:'live_pk_media',operation,pkId,at:Date.now(),...extra});
 const call=(actor,action,body,diagnostic)=>db(actor,action,body,diagnostic);
 const uncertain=error=>/^(famo_rpc|livekit_provider)_(non_json|gateway_failure|transport_failure)$/.test(error.classification||'');
 function deferUncertain(pkId,extra={}){
  // No ownership proof means no destructive provider request. Durable non-CLOSED
  // rows remain visible to the existing worker; unknown scope never becomes a room-prefix sweep.
  emit('cleanup_pending',pkId,{classification:'authority_unverified',...extra});
 }
 async function remove(room,identity){await provider('RemoveParticipant',{room,identity,revokeTokenTs:String(Math.floor(Date.now()/1000)+60)},true);}
 function reconcile(pkId,targetId=null,{force=false}={}){
  const run=()=>serialFlight(JSON.stringify(['pk-owner',url,pkId]),()=>runReconcile(pkId,targetId));
  return force?run():singleFlight(JSON.stringify(['pk-reconcile',url,pkId,targetId]),run);
 }
 async function runReconcile(pkId,targetId=null){
  const owner=uuid();let state;
  let diagnostic={stage:'reconcile'};
  const owned=(action,body={})=>call(null,action,{pkId,owner,...body},diagnostic);
  const fence=()=>owned('fence');
  const remote=async(method,body,missing=false)=>{await fence();const r=await provider(method,body,missing);await fence();return r;};
  async function closeObserver(o,ex){await remote('RemoveParticipant',{room:ex.room_name,identity:o.identity,revokeTokenTs:String(Math.floor(Date.now()/1000)+60)},true);await owned('observer_closed',{observerId:o.id});o.state='CLOSED';}
  async function drain(ex){
   await owned('export_update',{exportId:ex.id,generation:ex.generation,state:'DRAINING'});
   await remote('DeleteRoom',{room:ex.room_name},true);
   // Successful room deletion is also authoritative observer removal.
   for(const o of state.observers.filter(v=>v.export_id===ex.id&&v.state!=='CLOSED')){await owned('observer_closed',{observerId:o.id});o.state='CLOSED';}
   await owned('export_update',{exportId:ex.id,generation:ex.generation,state:'CLOSED'});ex.state='CLOSED';emit('export_closed',pkId,{generation:ex.generation});
  }
  try{
   state=await claimRuntime(()=>owned('claim'),{busyCode:'pk_media_busy',sleep:ms=>new Promise(resolve=>setTimeout(resolve,ms))});
   for(const o of state.observers){
    const ex=state.exports.find(e=>e.id===o.export_id);
    // claim omits CLOSED exports, but their revoked leases can outlive a failed
    // acknowledgement. export_id is the database FK and canonical room suffix;
    // retire only that exact observer, under this PK's current owner fence.
    if(!ex||!o.allowed||o.state==='REVOKED')await closeObserver(o,ex||{room_name:'famo-pk-'+o.export_id});
   }
   if(!state.active){for(const ex of state.exports)if(ex.state!=='CLOSED')await drain(ex);return {active:false};}
   // A withdrawn accepted Host must be retired even while other lobby Hosts remain.
   for(const ex of state.exports)if(ex.state!=='CLOSED'&&!state.sides.some(s=>s.broadcast_id===ex.broadcast_id))await drain(ex);
   // Admission materializes its requested destination only. The periodic worker
   // still checks every source; adding a Host must not rebuild the whole lobby.
   // Independent export rooms must stay fresh within their existing lease
   // window. Await all sources before releasing ownership or starting cleanup.
   const refreshed=await Promise.allSettled(state.sides.filter(s=>!targetId||s.broadcast_id===targetId).map(async side=>{
    let ex=state.exports.find(e=>e.broadcast_id===side.broadcast_id&&e.state!=='CLOSED');
    let created=false;
    try{
    diagnostic={stage:'reconcile_export',sourceBroadcastId:side.broadcast_id,destinationBroadcastId:state.sides.find(s=>s.broadcast_id!==side.broadcast_id)?.broadcast_id,exportId:ex?.id,generation:ex?.generation};
    const source=side.identity?await remote('GetParticipant',{room:side.source_room,identity:side.identity},true):null;
    if(!source){if(ex)await drain(ex);return;}
    if(ex&&ex.state==='READY'&&ex.host_sid===source.sid){
     const roster=await remote('ListParticipants',{room:ex.room_name},true);
     // Admission can commit while provider calls are in flight. The initial
     // claim is not a current authorization roster: re-read authoritative
     // access under the same owner before classifying a newly joined observer.
     const current=await owned('claim');
     if(!current.active)throw Error('pk_closed');
     const allowedObservers=new Set(current.observers.filter(o=>o.export_id===ex.id&&['PENDING','ACTIVE'].includes(o.state)&&o.allowed).map(o=>o.identity));
     const participants=roster?.participants||[];
     const valid=participants.some(p=>p.identity===side.identity&&p.sid===source.sid)&&participants.every(p=>p.identity===side.identity||allowedObservers.has(p.identity)&&!(p.tracks?.length));
     if(valid){await owned('export_update',{exportId:ex.id,generation:ex.generation,state:'READY',tracks:normalizeTracks(source.tracks)});return;}
     emit('export_roster_changed',pkId,{generation:ex.generation,hostPresent:participants.some(p=>p.identity===side.identity&&p.sid===source.sid),unexpectedCount:participants.filter(p=>p.identity!==side.identity&&(!allowedObservers.has(p.identity)||p.tracks?.length)).length});
    }
    // A new original Host provider session is never substituted by Main Stage/Guest.
    if(ex)await drain(ex);
    ex=await owned('allocate',{broadcastId:side.broadcast_id,hostIdentity:side.identity,hostSid:source.sid});state.exports.push(ex);created=true;
    if(!(await fence()).active)throw Error('pk_closed');
    await remote('CreateRoom',{name:ex.room_name,emptyTimeout:30,departureTimeout:10,maxParticipants:8});
    if(!(await fence()).active)throw Error('pk_closed');
    await remote('ForwardParticipant',{room:side.source_room,identity:side.identity,destinationRoom:ex.room_name});
    const roster=await remote('ListParticipants',{room:ex.room_name});
    if(roster?.participants?.length!==1||roster.participants[0].identity!==side.identity||roster.participants[0].sid!==source.sid)throw Error('pk_export_unverified');
    const current=await remote('GetParticipant',{room:side.source_room,identity:side.identity},true);
    if(!current||current.sid!==source.sid)throw Error('pk_source_changed');
    await owned('export_update',{exportId:ex.id,generation:ex.generation,state:'READY',tracks:normalizeTracks(current.tracks)});ex.state='READY';
    emit('export_ready',pkId,{generation:ex.generation});
    }catch(error){
     // A failed source may retire its own new export, never healthy siblings.
     // Unknown outcomes and lost ownership stay with the fenced worker. Existing
     // leases still expire and every heartbeat rechecks database authority.
     if(created&&ex&&error.message!=='pk_stale_owner'&&!uncertain(error)){
      try{await drain(ex);}catch{emit('cleanup_pending',pkId,{generation:ex.generation});}
     }
     throw error;
    }
   }));
   const failed=refreshed.find(result=>result.status==='rejected');
   if(failed)throw failed.reason;
   return {active:true};
  }catch(error){
   emit('reconcile_failed',pkId,{classification:error.classification||error.message?.match(/^pk_[a-z_]+$/)?.[0]||'service_unverified',status:error.status||null});
   // Do not let an expired actor mutate a room now governed by a newer owner.
   // A transport timeout is not evidence that every verified export is unsafe.
   // Keep durable rows for the fenced worker. Existing observer leases still
   // expire and reauthorize; no new token is issued by this failed operation.
   // Definitive access loss is handled by claim/closeObserver and inactive
   // cleanup above. A reconciliation failure is not a revoke-all command.
   if(uncertain(error))deferUncertain(pkId);
   throw error;
  }finally{if(state)try{await owned('release');}catch{/* A newer owner must not be released. */}}
 }
 async function revokeLease(actor,pkId,observerId){
  // An in-flight request can finish after Sleeping/Return admitted a new lease.
  // The existing detach RPC checks actor + PK + lease ownership, including
  // after access loss. Never let this request revoke another generation's lease.
  let lease;try{lease=await call(actor,'detach',{pkId,observerId},{stage:'failed_lease_cleanup'});}catch(e){if(uncertain(e))deferUncertain(pkId,{observerId});throw e;}
  await remove(lease.room,lease.identity);
  emit('failed_lease_removed',pkId,{observerId});
  // Rows remain REVOKED until the fenced reconciler confirms cleanup.
 }
 async function admission(actor,body){
  const {pkId,primaryId,targetId}=body;let lease;
  try{
   // admit itself checks actor, both Live contexts, access and the target export.
   // Avoid a duplicate global-lock transaction before the same guarded admission.
   try{lease=await call(actor,'admit',{pkId,primaryId,...(targetId?{targetId}:{})});}catch(e){
    if(!['pk_media_pending','pk_observer_cleanup_required'].includes(e.message))throw e;
    const superseded=e.message==='pk_observer_cleanup_required';
    if(superseded)await call(actor,'supersede',{pkId,primaryId,...(targetId?{targetId}:{})});
    await reconcile(pkId,targetId,{force:superseded});lease=await call(actor,'admit',{pkId,primaryId,...(targetId?{targetId}:{})});
   }
   const token=await sign({identity:lease.identity,room:lease.room});
   const media=await call(actor,'commit',{pkId,observerId:lease.id});
   return {token,url,observerId:lease.id,identity:lease.identity,room:lease.room,...media};
  }catch(error){if(lease)try{await revokeLease(actor,pkId,lease.id);}catch{emit('cleanup_pending',pkId,{observerId:lease.id});}throw error;}
 }
 async function request(actor,action,body){
  const {pkId}=body;
  if(action==='admit')return admission(actor,body);
  if(action==='source'){
   // The gateway checks Host ownership, exact publication SID + MID, and current generation.
   // Authenticated publisher packet telemetry is corroboration, not provider-attested packet truth.
   return call(actor,'source',body);
  }
  if(action==='detach'){
   const lease=await call(actor,'detach',body);await remove(lease.room,lease.identity);
   try{await reconcile(pkId);}catch(error){
    // Removal is complete; a fenced worker already owns durable row cleanup.
    // Contention is not failed revocation. All other errors remain visible.
    if(error.message!=='pk_media_busy')throw error;
    emit('detached_cleanup_deferred',pkId,{observerId:body.observerId});
   }return {};
  }
  try{
   if(action==='heartbeat'){
    let state;
    try{state=await call(actor,'heartbeat',body);}catch(error){
     if(error.message!=='pk_observer_unavailable')throw error;
     // One reconciliation, with fresh authorization, can materialize a new
     // original Host session. Uncertainty/denial still follows fail-closed.
     await call(actor,'authorize',{pkId});await reconcile(pkId);
     state=await call(actor,'heartbeat',body);
    }
    if(!state.replaceHostSession)return state;
    await remove(state.room,state.identity);
    return {replacement:await admission(actor,{pkId,primaryId:state.primaryId,targetId:state.targetId})};
   }
   if(action==='recover'){
    // Actor-local repair: no reconcile, forward, delete-room or original participant mutation.
    const scope=await call(actor,'recover_probe',body);
    const source=await provider('GetParticipant',{room:scope.sourceRoom,identity:scope.hostIdentity},true);
    if(!source||source.sid!==scope.hostSid)throw Error('pk_media_unproven');
    const lease=await call(actor,'recover',{...body,verifiedHostSid:source.sid,verifiedTracks:normalizeTracks(source.tracks)});
    try{
     await remove(lease.room,lease.oldIdentity);
     await call(actor,'recovery_removed',body);
     const token=await sign({identity:lease.identity,room:lease.room});
     const current=await provider('GetParticipant',{room:scope.sourceRoom,identity:scope.hostIdentity},true);
     const media=await call(actor,'commit',{pkId,observerId:lease.id,verifiedHostSid:current?.sid,verifiedTracks:normalizeTracks(current?.tracks)});
     return {token,url,observerId:lease.id,identity:lease.identity,room:lease.room,...media};
    }catch(error){try{await revokeLease(actor,pkId,lease.id);}catch{deferUncertain(pkId,{observerId:lease.id});}throw error;}
   }
   throw Error('pk_invalid');
  }catch(error){
   if(!uncertain(error)&&!['pk_media_busy','pk_worker_busy','pk_media_unproven','pk_recovery_exhausted','pk_recovery_replayed','pk_invalid','pk_observer_superseded'].includes(error.message))try{await revokeLease(actor,pkId,body.observerId);}catch{emit('cleanup_pending',pkId,{observerId:body.observerId});}
   throw error;
  }
 }
 async function sweep(){let work;try{work=await call(null,'work',{});}catch(e){if(uncertain(e))deferUncertain(null,{stage:'work_inventory'});throw e;}const results=[];for(const pkId of work.sessions){try{await reconcile(pkId);results.push({pkId,ok:true});}catch(e){results.push({pkId,ok:false,busy:e.message==='pk_media_busy'});}}return {results};}
 return {reconcile,request,sweep};
}
export function normalizeTracks(tracks=[]){return tracks.map(t=>({sid:t.sid,mid:t.mid,source:({1:'camera',2:'microphone',0:'music',CAMERA:'camera',MICROPHONE:'microphone',UNKNOWN:'music'})[t.source]||'unapproved',muted:!!t.muted}));}


