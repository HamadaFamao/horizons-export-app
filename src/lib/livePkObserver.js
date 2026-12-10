import {createReceiverEvidence} from './livePkReceiverEvidence.js';
import {createPkLiveness} from './livePkLiveness.js';
const isMobileDevice=doc=>{const view=doc?.defaultView;return Boolean(view&&(view.matchMedia?.('(pointer: coarse)')?.matches||(Number(view.innerWidth||0)>0&&view.innerWidth<=768)||/Android|iPhone|iPad|iPod|Mobile/i.test(view.navigator?.userAgent||'')));};
// One receive-only connection. Original-room media and music are never moved or republished.
export function createPkObserver({Room,RoomEvent,request,document,onChange,beforeAudio,now=Date.now,retryDelays=[1000,2500],reconnectDelays=[2000,4000,8000],setExpiry=setTimeout,clearExpiry=clearTimeout,setHeartbeat=setInterval,clearHeartbeat=clearInterval}){
 let room=null,lease=null,context=null,epoch=0,connectEpoch=0,disposed=false,timer=null,busy=false,recoveringSince=0,hostWaitSince=0,retryWait=null;
 let reconnectTimer=null,reconnectAttempt=0,expiryTimer=null,validUntil=0;
 let connecting=null,joining=null,heartbeatTask=null;const cleanupRequests=new Set();
 const detach=body=>{const task=Promise.resolve(request('detach',body));cleanupRequests.add(task);void task.finally(()=>cleanupRequests.delete(task)).catch(()=>{});return task;};
 const sameTarget=(a,b)=>a?.pkId===b?.pkId&&a?.primaryId===b?.primaryId&&a?.targetId===b?.targetId;
 const cancelReconnect=()=>{clearTimeout(reconnectTimer);reconnectTimer=null;};
 const retryable=error=>['pk_service_unverified','pk_media_busy','pk_media_pending','pk_observer_cleanup_required','pk_observer_unavailable','pk_observer_disconnected','pk_source_changed','pk_host_transition_timeout'].includes(error.message);
 const recover=error=>{
  if(disposed||document.hidden||!context||!retryable(error)||reconnectAttempt>=reconnectDelays.length)return;
  const target=context,attempt=connectEpoch,delay=reconnectDelays[reconnectAttempt++];
  cancelReconnect();record('reconnect_scheduled',{attempt:reconnectAttempt,reason:error.message});
  reconnectTimer=setTimeout(()=>{reconnectTimer=null;if(!disposed&&!document.hidden&&attempt===connectEpoch)void connect(target,true);},delay);
 };
 const audio=new Map(),liveness=createPkLiveness(),evidence=createReceiverEvidence(),events=[];
 const emit=patch=>{if(!disposed)onChange(patch);};
 const record=(operation,extra={})=>{events.push({at:now(),operation,...extra});if(events.length>120)events.shift();};
 const tracks=()=>[...(room?.remoteParticipants?.values()||[])].flatMap(p=>[...p.trackPublications.values()].filter(pub=>pub.track).map(pub=>({sid:pub.trackSid,track:pub.track,kind:pub.kind,muted:pub.isMuted,identity:p.identity,participantSid:p.sid})));
 const snapshot=()=>{const participants=[...(room?.remoteParticipants?.values()||[])],video=participants.flatMap(p=>[...p.trackPublications.values()]).filter(p=>p.kind==='video');emit({status:room?.state||'disconnected',tracks:tracks(),cameraOff:participants.length>0&&(!video.length||video.every(p=>p.isMuted))});};
 const clearAudio=()=>{for(const {track,element} of audio.values()){track.detach(element);element.remove();}audio.clear();};
 const sync=()=>{
  const quality=isMobileDevice(document)?0:1;
  for(const participant of room?.remoteParticipants?.values()||[]){
   for(const pub of participant.trackPublications?.values()||[]){
    if(pub.kind==='video'&&pub.isSubscribed)pub.setVideoQuality?.(quality);
   }
  }
  const current=tracks().filter(t=>t.kind==='audio'),ids=new Set(current.map(t=>t.sid));
  for(const [sid,value] of audio)if(!ids.has(sid)){value.track.detach(value.element);value.element.remove();audio.delete(sid);}
  if(current.length&&!audio.size)beforeAudio?.();
  for(const t of current)if(!audio.has(t.sid)){const element=t.track.attach();element.dataset.pkAudio=t.sid;element.autoplay=true;document.body.appendChild(element);audio.set(t.sid,{track:t.track,element});void element.play().catch(()=>emit({audioBlocked:true}));}
  snapshot();
 };
 function authorizeUntil(started){
  // The server grants at most 20 seconds. Count from request start, never from
  // receipt, and never extend the last authorization on an uncertain response.
  validUntil=started+20000;clearExpiry(expiryTimer);const ticket=epoch;
  expiryTimer=setExpiry(()=>{if(ticket!==epoch)return;const error=Error('pk_observer_unavailable');void drop();emit({status:'disconnected',error:error.message});record('lease_expired');recover(error);},Math.max(0,validUntil-now()));
 }
 async function drop({notify=true}={}){
  retryWait?.();
  clearHeartbeat(timer);timer=null;joining=null;clearExpiry(expiryTimer);expiryTimer=null;validUntil=0;liveness.reset();evidence.clear();clearAudio();const old=room,oldLease=lease,oldContext=context;room=null;lease=null;++epoch;
  if(old){old.removeAllListeners();await old.disconnect();}
  if(notify&&oldLease&&oldContext)void detach({pkId:oldContext.pkId,observerId:oldLease.observerId}).catch(()=>record('cleanup_pending'));
  emit({status:'disconnected',tracks:[],cameraOff:false});
 }
 async function attach(credentials,ticket,admissionContext,started){
  if(disposed||ticket!==epoch||document.hidden||started+20000<=now()){await detach({pkId:admissionContext.pkId,observerId:credentials.observerId}).catch(()=>{});return;}
  lease=credentials;authorizeUntil(started);const r=new Room({adaptiveStream:false,dynacast:false});room=r;hostWaitSince=0;liveness.reset();
  for(const event of [RoomEvent.TrackSubscribed,RoomEvent.TrackUnsubscribed,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.TrackPublished,RoomEvent.TrackUnpublished,RoomEvent.ParticipantDisconnected].filter(Boolean))r.on(event,sync);
  r.on(RoomEvent.Reconnecting,()=>{recoveringSince=now();liveness.reset();evidence.clear();emit({status:'reconnecting'});});
  r.on(RoomEvent.Reconnected,()=>{recoveringSince=0;liveness.reset();snapshot();});
  r.on(RoomEvent.Disconnected,()=>{liveness.reset();evidence.clear();clearAudio();emit({status:'disconnected',tracks:[],cameraOff:false});});
  // Joining can consume the short lease. Renew through the same server checks
  // while RTC negotiates; never report connected before the join resolves.
  joining=r;timer=setHeartbeat(tick,2500);
  await r.connect(credentials.url,credentials.token,{autoSubscribe:true});
  if(disposed||ticket!==epoch){await r.disconnect();return;}
  // Server-controlled export context is the authority boundary; no rival source-room token exists here.
  joining=null;sync();record('attached',{generation:credentials.generation});void r.startAudio().catch(()=>emit({audioBlocked:true}));
 }
 function connect(next,recovery=false){
  if(connecting&&sameTarget(connecting.target,next)&&connecting.ticket===connectEpoch)return connecting.task;
  const flight={target:next,ticket:0,task:null};
  const task=connectOnce(next,recovery);flight.ticket=connectEpoch;flight.task=task;connecting=flight;
  void task.finally(()=>{if(connecting===flight)connecting=null;}).catch(()=>{});
  return task;
 }
 async function connectOnce(next,recovery=false){
  if(!recovery&&room?.state==='connected'&&context?.pkId===next.pkId&&context?.primaryId===next.primaryId&&context?.targetId===next.targetId)return;
  cancelReconnect();if(!recovery)reconnectAttempt=0;
  const attempt=++connectEpoch;await drop();if(attempt!==connectEpoch)return;context=next;if(disposed||document.hidden)return;emit({status:'connecting',error:''});const ticket=epoch;
  for(let retry=0;retry<=retryDelays.length;retry++){
   try{const started=now();await attach(await request('admit',next),ticket,next,started);return;}catch(error){
    if(ticket!==epoch||disposed||attempt!==connectEpoch)return;
    // Initial export creation can be owned by the other Host's admission/cron.
    // Retry only these explicit coordination states; each admit reauthorizes.
    if(retry<retryDelays.length&&['pk_media_busy','pk_media_pending','pk_observer_cleanup_required'].includes(error.message)){
     record('admission_coordination_retry',{reason:error.message,attempt:retry+1});
     await new Promise(resolve=>{const handle=setTimeout(()=>{retryWait=null;resolve();},retryDelays[retry]);retryWait=()=>{clearTimeout(handle);retryWait=null;resolve();};});
     if(ticket!==epoch||disposed||document.hidden||attempt!==connectEpoch)return;continue;
    }
    await drop();emit({error:error.message,status:'disconnected'});record('admission_failed',{reason:error.message});recover(error);return;
   }
  }
 }
 function tick(){if(heartbeatTask)return heartbeatTask;const task=tickOnce();heartbeatTask=task;void task.finally(()=>{if(heartbeatTask===task)heartbeatTask=null;}).catch(()=>{});return task;}
 async function tickOnce(){
  if(busy||disposed||!room||!lease||document.hidden)return;busy=true;
  const r=room,l=lease,ticket=epoch,tickContext=context,started=now();
  try{
   const expected=await request('heartbeat',{pkId:context.pkId,observerId:l.observerId});
   if(r!==room||ticket!==epoch){if(expected.replacement)await detach({pkId:tickContext.pkId,observerId:expected.replacement.observerId}).catch(()=>{});return;}
   authorizeUntil(started);
   if(expected.awaitingHostSession){
    if(joining===r)throw Error('pk_source_changed');
    if(!hostWaitSince)hostWaitSince=now();
    if(now()-hostWaitSince>=30000)throw Error('pk_host_transition_timeout');
    clearAudio();if(r.state!=='disconnected')await r.disconnect();
    liveness.reset();emit({status:'reconnecting',tracks:[]});record('awaiting_host_session');return;
   }
   if(expected.replacement){
    const admissionContext=context;record('host_session_replaced');
    await drop({notify:false});await attach(expected.replacement,epoch,admissionContext,started);return;
   }
   if(joining===r)return;
   if(r.state==='reconnecting'){
    if(now()-recoveringSince>30000)throw Error('pk_recovery_exhausted');return;
   }
   if(r.state!=='connected')throw Error('pk_observer_disconnected');
   reconnectAttempt=0;emit({error:''});
   const current=tracks();evidence.prune(current.map(t=>t.track));
   const received=[];for(const t of current){let stats;try{stats=await evidence.read(t.track);}catch{continue;}if(!t.muted&&stats&&t.identity===expected.hostIdentity&&t.participantSid===expected.hostSid)received.push({sid:t.sid,...stats});}
   if(ticket!==epoch||r!==room||document.hidden){liveness.reset();return;}
   const sourceEpoch=JSON.stringify([tickContext.pkId,l.observerId,expected.generation,expected.hostSid,expected.hostIdentity]);
   const stalled=liveness.sample({at:now(),connected:r.state==='connected',visible:!document.hidden,eligible:expected.recoveryEligible===true&&now()-started<=6000,epoch:sourceEpoch,expected:expected.tracks,received,sourceProgress:expected.sourceProgress});
   if(stalled.length&&ticket===epoch){
    record('stall',{sid:stalled[0].sid,ms:stalled[0].stalledMs});emit({status:'reconnecting'});
    // Reauthorization, durable actor budget and old-identity revocation happen on the server.
    const admissionContext=context,recoveryStarted=now(),fresh=await request('recover',{pkId:context.pkId,observerId:l.observerId,trackSid:stalled[0].sid,mid:stalled[0].mid,generation:expected.generation,hostSid:expected.hostSid,operationId:crypto.randomUUID(),senderEpoch:stalled[0].senderEpoch,receiverEpoch:stalled[0].receiverEpoch});
    if(ticket!==epoch){await detach({pkId:admissionContext.pkId,observerId:fresh.observerId}).catch(()=>{});return;}
    await drop({notify:false});await attach(fresh,epoch,admissionContext,recoveryStarted);
   }
  }catch(error){
   if(ticket!==epoch)return;
   if(error.message==='pk_media_unproven'){liveness.reset();return;}
   // Coordination contention is not a revocation. Keep only the already granted
   // lease; the expiry timer still disconnects unless a later check succeeds.
   if(['pk_service_unverified','pk_media_busy','pk_worker_busy'].includes(error.message)&&(room?.state==='connected'||joining===room)&&now()<validUntil){liveness.reset();record('heartbeat_uncertain');return;}
   await drop();emit({error:error.message,status:'disconnected'});record('fail_closed',{reason:error.message});recover(error);
  }finally{busy=false;}
 }
 const visibility=()=>{liveness.reset();cancelReconnect();if(document.hidden){++connectEpoch;void drop();}else if(context&&!disposed)void connect(context);};
 document.addEventListener('visibilitychange',visibility);
 const dispose=()=>{disposed=true;cancelReconnect();++connectEpoch;document.removeEventListener('visibilitychange',visibility);return drop();};
 return {connect,disconnect:()=>{cancelReconnect();++connectEpoch;return drop();},startAudio:async()=>{try{await room?.startAudio();emit({audioBlocked:false});}catch{emit({audioBlocked:true});}},diagnostics:()=>events.slice(),dispose,disposeSettled:async()=>{const flights=[connecting?.task,heartbeatTask];await dispose();await Promise.allSettled(flights);await Promise.allSettled([...cleanupRequests]);}};
}
