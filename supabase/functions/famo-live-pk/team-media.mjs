import {singleFlight} from './single-flight.mjs';
import {claimRuntime} from './claim-runtime.mjs';
import {sharedControl} from './team-shared-control.mjs';
const room=/^famo-team-export-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const live=/^famo-live-[0-9a-f-]{36}$/;
export function teamProviderGrant(method,body){
 if(method==='GetParticipant'&&live.test(body.room))return {roomAdmin:true,room:body.room};
 if(method==='ForwardParticipant'&&live.test(body.room)&&room.test(body.destinationRoom))return {roomAdmin:true,room:body.room,destinationRoom:body.destinationRoom};
 if(method==='CreateRoom'&&room.test(body.name))return {roomCreate:true};
 if(method==='DeleteRoom'&&room.test(body.room))return {roomCreate:true};
 if(['ListParticipants','GetParticipant','RemoveParticipant'].includes(method)&&room.test(body.room))return {roomAdmin:true,room:body.room};
 throw Error('pk_invalid');
}
const publications=p=>(p?.tracks||[]).map(t=>({sid:t.sid,type:t.type,source:t.source})).sort((a,b)=>a.sid.localeCompare(b.sid));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const approved=p=>Array.isArray(p?.tracks)&&p.tracks.length<=3&&p.tracks.every(t=>/^TR_[A-Za-z0-9_-]+$/.test(t.sid)&&
 ([1,'VIDEO'].includes(t.type)?[1,'CAMERA'].includes(t.source):[0,'AUDIO'].includes(t.type)&&[0,2,'UNKNOWN','MICROPHONE'].includes(t.source)));
// Server observations only. No request body supplies provider acknowledgements,
// roster identities, primary context generations, or worker ownership.
export function teamMedia({db,provider,sign,url,prepare,uuid=()=>crypto.randomUUID(),event=()=>{},now=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 const phase=(stage,pkId,started,extra={})=>{try{event({operation:'team_start_phase',stage,pkId,elapsedMs:Math.max(0,Math.round(now()-started)),...extra});}catch{/* Diagnostics never control media or authority. */}};
 const uncertain=error=>/^(famo_rpc|livekit_provider)_(non_json|gateway_failure|transport_failure)$/.test(error.classification||'')||['pk_media_busy','pk_worker_busy','pk_publications_pending','pk_roster_changed','pk_observation_expired'].includes(error.message);
 const reconciling=new Map();
 function reconcile(pkId){
  if(reconciling.has(pkId))return reconciling.get(pkId);
  const task=singleFlight(JSON.stringify(['team-reconcile',url,pkId]),()=>runReconcile(pkId)).finally(()=>{if(reconciling.get(pkId)===task)reconciling.delete(pkId);});
  reconciling.set(pkId,task);return task;
 }
 async function runReconcile(pkId){
  const started=now(),owner=uuid(),owned=(action,body={})=>db(null,action,{pkId,owner,...body});let state;
  const fence=async()=>{state=await owned('fence');return state;};
  // Time room setup and source-control dependencies. Emit enums and elapsed time,
  // never request/response bodies, credentials or provider participant data.
  const roomStep=async(stage,operation)=>{
   const began=now();let succeeded=false;
   try{const result=await operation();succeeded=true;return result;}
   finally{phase(stage,pkId,began,{succeeded});}
  };
  const remote=async(method,body,missing=false)=>{
   // GetParticipant is a server-only observation, never a grant or provider
   // mutation. Its result is fenced by authorize_source/prepare/dispatch and
   // final SQL verification. Avoid two extra global-lock RPCs per observation.
   if(method==='GetParticipant')return provider(method,body,missing);
   if(method==='CreateRoom'){
    await roomStep('room_guard_before_complete',()=>owned('guard',{kind:method}));
    const result=await roomStep('room_provider_complete',()=>provider(method,body,missing));
    await roomStep('room_guard_after_complete',()=>owned('guard',{kind:method}));return result;
   }
   if(method==='ForwardParticipant'){
    await roomStep('forward_guard_before_complete',()=>owned('guard',{kind:method}));
    const result=await roomStep('forward_provider_complete',()=>provider(method,body,missing));
    await roomStep('forward_guard_after_complete',()=>owned('guard',{kind:method}));return result;
   }
   await owned('guard',{kind:method});const result=await provider(method,body,missing);
   await owned('guard',{kind:method});return result;
  };
  const control=sharedControl({
   db:(operation,payload)=>['authorize_source','prepare','dispatch','validate_dispatch','result'].includes(operation)
    ?roomStep('control_'+operation+'_complete',()=>owned('control',{operation,payload}))
    :owned('control',{operation,payload}),
   provider:remote,uuid,
   validateSource:(ex,source,current)=>{
    const expected=ex.team_authority?.roster?.find(h=>h.broadcastId===source.broadcast_id);
    if(current.sid!==expected?.hostSid||current.identity!==source.host_identity)throw Error('pk_source_changed');
   }
  });
  const retireObservers=async(ex,leases)=>{
   const began=now();phase('observer_cleanup_begin',pkId,began,{count:leases.length});
   // Independent receive-only identities; keep each durable retire/ACK chain.
   // Bound fan-out and settle the entire batch before releasing the owner or
   // deleting the room. A failed retirement never grants admission or retries.
   for(let i=0;i<leases.length;i+=4){
    const outcomes=await Promise.allSettled(leases.slice(i,i+4).map(lease=>control.retireObserver(ex,lease,lease.retirement_id||uuid())));
    const failed=outcomes.find(result=>result.status==='rejected');if(failed)throw failed.reason;
   }
   phase('observer_cleanup_complete',pkId,began,{count:leases.length});
  };
  try{
   state=await claimRuntime(()=>owned('claim'),{sleep,now,onBusy:attempt=>phase('claim_busy_wait',pkId,started,{attempt})});const ex=state.export;phase('claim_complete',pkId,started);
   if(['DISPATCHED','UNKNOWN'].includes(state.runtime.room_state)){
    await owned('invalidate');event({operation:'team_room_outcome_unknown',pkId});return;
   }
   if(!state.active){await retireObservers(ex,state.observers);await control.close(ex);return;}
   await retireObservers(ex,state.observers.filter(lease=>lease.state==='RETIRING'||lease.allowed!==true));
   if(state.runtime.room_state==='NEW'){
    const roomStarted=now();phase('room_create_begin',pkId,roomStarted);
    await roomStep('room_dispatch_complete',()=>owned('room_dispatch'));
    try{await remote('CreateRoom',{name:ex.room_name,emptyTimeout:30,departureTimeout:10,maxParticipants:1004});}
    catch(error){try{await owned('room_unknown');}catch{}throw error;}
    await roomStep('room_ack_complete',()=>owned('room_ack',{room:ex.room_name}));phase('room_ready',pkId,started);
    phase('room_create_complete',pkId,roomStarted);
   }
   await fence();
   // A post-result withdrawal removes only its own forwarded replica. Durable
   // REMOVE operations retain their usual dispatch/UNKNOWN fences.
   const departing=state.sources.filter(s=>s.departed&&s.state==='READY');
   for(const source of departing)await control.execute(ex,source,'REMOVE');
   if(departing.length)await fence();state.sources=state.sources.filter(s=>!s.departed);
   // Independent source operations share this durable owner, but retain their
   // own dispatch keys and before/after authorization fences. Finish every
   // in-flight task before cleanup/release, including on a sibling failure.
   const forwarding=await Promise.allSettled(state.sources.map(async source=>{
    if(source.state==='READY')return;
    // sharedControl checks this same frozen roster SID on its initial fresh
    // observation, then keeps the pre-dispatch recheck and final SQL proof.
    if(source.state==='EMPTY')await control.execute(ex,source,'FORWARD');
    else throw Error('pk_export_unverified');
   }));
   const failed=forwarding.find(result=>result.status==='rejected');
   if(failed)throw failed.reason;
   phase('forwarding_finished',pkId,started);
   await fence();state.sources=state.sources.filter(s=>!s.departed);
   if(!state.active)throw Error('pk_source_changed');
   await owned('guard',{kind:'ListParticipants'});
   const observedAt=now(),observedSources=state.sources,observedObservers=state.observers;
   // Independent read-only provider observations share a single bounded window.
   const [roster,...originals]=await Promise.all([
    provider('ListParticipants',{room:ex.room_name},true),
    ...state.sources.map(source=>provider('GetParticipant',{room:'famo-live-'+source.broadcast_id,identity:source.host_identity},true))
   ]);
   // Refresh the roster under the same durable owner after provider reads.
   // A departure invalidates only this observation, never the whole gathering.
   await fence();
   if(!state.active)throw Error('pk_source_changed');
   const currentSources=state.sources.filter(s=>!s.departed);
   if(!same(observedSources.map(s=>s.broadcast_id).sort(),currentSources.map(s=>s.broadcast_id).sort()))throw Error('pk_roster_changed');
   state.sources=currentSources;
   const participants=roster?.participants||[];
   // Keep the receive-only identities captured for this provider observation.
   // Final SQL checks current leases; an expiry during the read is not a rogue
   // publisher and must not invalidate the whole room. Tracks remain forbidden.
   const permitted=new Set(observedObservers.filter(l=>l.allowed===true&&['RESERVED','ACTIVE'].includes(l.state)).map(l=>l.identity));
   const proof=[];
   for(const [index,source] of state.sources.entries()){
    const original=originals[index];
    const replica=participants.find(p=>p.identity===source.host_identity);
    const expected=ex.team_authority.roster.find(h=>h.broadcastId===source.broadcast_id);
    if((!original||original.sid!==expected.hostSid)&&state.sources.length>=3&&(state.runtime.gathering===true||state.sources.length===4)){
     const dep=await owned('depart_source',{actorId:source.host_id});
     if(dep?.gatheringKept===true){
      await fence();
      for(const ds of state.sources.filter(s=>s.departed&&s.state==='READY'))await control.execute(ex,ds,'REMOVE');
      event({operation:'team_source_departed_kept_gathering',pkId});
      return {verified:false,state:'result',started:false};
     }
    }
    if(!approved(original)||!approved(replica)||original.sid!==expected.hostSid||replica.sid!==original.sid||source.host_sid!==original.sid
       )throw Error('pk_source_changed');
    if(!same(publications(original),publications(replica)))throw Error('pk_publications_pending');
    proof.push({broadcastId:source.broadcast_id,identity:source.host_identity,hostSid:original.sid,publications:publications(original)});
   }
   const receivers=participants.filter(p=>!state.sources.some(s=>s.host_identity===p.identity));
   const known=new Set(observedObservers.map(l=>l.identity));
   // A known receive-only lease can expire after the initial cleanup and before
   // this observation. Defer without renewing proof or granting admission; the
   // next claim retires it. Unknown identities or publishing remain fatal.
   if(receivers.some(p=>!known.has(p.identity)||p.tracks?.length))throw Error('pk_export_unverified');
   if(receivers.some(p=>!permitted.has(p.identity)))throw Error('pk_roster_changed');
   const verified=await owned('verify',{at:new Date(observedAt).toISOString(),sources:proof,connectedObservers:participants.filter(p=>permitted.has(p.identity)).map(p=>p.identity)});
   phase('roster_verified',pkId,started,{connectedObserverCount:participants.filter(p=>permitted.has(p.identity)).length});
   return verified;
  }catch(error){
   // Failed observations do not prove that four authorized sources disappeared.
   // Do not refresh verified_at or extend a lease; expiry remains fail-closed.
   // Unknown dispatch outcomes retain their durable quarantine for the next sweep.
   if(uncertain(error))event({operation:'team_observation_deferred',pkId});
   if(error.message!=='pk_stale_owner'&&!uncertain(error)&&state){
    try{await owned('invalidate');await fence();for(const lease of state.observers)await control.retireObserver(state.export,lease,lease.retirement_id||uuid());if(!['DISPATCHED','UNKNOWN'].includes(state.runtime.room_state))await control.close(state.export);else event({operation:'team_cleanup_pending',pkId});}catch{event({operation:'team_cleanup_pending',pkId});}
   }
   throw error;
  }finally{if(state)try{await owned('release');}catch{}}
 }
 async function request(actor,action,body){
  const operation={team_media_admit:'admit',team_media_heartbeat:'heartbeat',team_media_detach:'detach',team_media_read:'read',team_media_discover:'discover',team_media_close_gathering:'close_gathering',team_media_round_request:'round_request',team_media_round_ready:'round_ready',team_media_leave_gathering:'leave_gathering',team_media_replace_player:'replace_player',team_media_switch_duel:'switch_duel'}[action];
  if(!operation)throw Error('pk_invalid');
  if(operation!=='admit')return db(actor,operation,body);
  const started=now();let lease;
  try{
   lease=await db(actor,'admit',body);
   const token=await sign({room:lease.room,identity:lease.identity});
   const committed=await db(actor,'commit',{pkId:body.pkId,observerId:lease.observerId});
   phase('observer_admission_committed',body.pkId,started,{observerId:lease.observerId});
   return {...committed,url,token};
  }catch(error){if(lease)try{await db(actor,'detach',{pkId:body.pkId,observerId:lease.observerId});}catch{}throw error;}
 }
 async function sweep(onlyPk=null){
  const candidates=(await db(null,'candidates',{})).filter(c=>!onlyPk||c.pkId===onlyPk),results=[],started=now();
  const run=async item=>{
   const result=await singleFlight(JSON.stringify(['team-start',url,item.pkId]),()=>runStart(item));
   results.push(result);
  };
  const runStart=async item=>{
   const preflightStarted=now();phase('preflight_begin',item.pkId,preflightStarted);
   let startOwner=null;
   try{
    // SQL lists only retired ancestors in this same logical gathering. Existing
    // reconcile/closing authority and UNKNOWN fences still decide every cleanup.
    // Do not wait for the periodic sweep to retire obsolete source reservations.
    for(const ancestor of item.cleanupPkIds||[])await reconcile(ancestor);
    if(!item.exportId){
     const owner=uuid(),claim=await db(null,'start_claim',{pkId:item.pkId,owner});
     if(!claim.acquired){return {pkId:item.pkId,ok:true,busy:true};}
     startOwner=owner;
    }
    if(!item.exportId){
     // Retain the elected preparation owner across a bounded countdown bridge.
     // Every attempt re-observes sources and revalidates SQL authority. Never
     // retry a thrown failure, renew a proof locally, or skip consent/countdown.
     let prepared=false;
     for(let attempt=0;attempt<5;attempt++){
      if(attempt){if(now()-preflightStarted>=8000)break;await sleep(400);}
      if(await prepare(item)!==false){prepared=true;break;}
     }
     if(!prepared){phase('preflight_pending',item.pkId,preflightStarted);return {pkId:item.pkId,ok:true,pending:true};}
    }
    phase('preflight_complete',item.pkId,preflightStarted);
    const verified=await reconcile(item.pkId);return {pkId:item.pkId,ok:true,state:verified?.state||null,started:Boolean(verified?.started)};
   }catch(error){event({operation:'team_reconcile_failed',pkId:item.pkId,error:/^(pk|shared)_[a-z_]+$/.test(error.message)?error.message:'unverified'});return {pkId:item.pkId,ok:false};}
   finally{if(startOwner)try{await db(null,'start_release',{pkId:item.pkId,owner:startOwner});}catch{}}
  };
  for(let i=0;i<candidates.length&&now()-started<35000;i+=2)await Promise.all(candidates.slice(i,i+2).map(run));
  return {team:results};
 }
 return {request,sweep,reconcile};
}


