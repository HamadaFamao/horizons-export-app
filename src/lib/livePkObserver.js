import {createReceiverEvidence} from './livePkReceiverEvidence.js';
import {createPkLiveness} from './livePkLiveness.js';
// One receive-only connection. Original-room media and music are never moved or republished.
export function createPkObserver({Room,RoomEvent,request,document,onChange,now=Date.now,retryDelays=[1000,2500]}){
 let room=null,lease=null,context=null,epoch=0,connectEpoch=0,disposed=false,timer=null,busy=false,recoveringSince=0,hostWaitSince=0,retryWait=null;
 const audio=new Map(),liveness=createPkLiveness(),evidence=createReceiverEvidence(),events=[];
 const emit=patch=>{if(!disposed)onChange(patch);};
 const record=(operation,extra={})=>{events.push({at:now(),operation,...extra});if(events.length>120)events.shift();};
 const tracks=()=>[...(room?.remoteParticipants?.values()||[])].flatMap(p=>[...p.trackPublications.values()].filter(pub=>pub.track).map(pub=>({sid:pub.trackSid,track:pub.track,kind:pub.kind,muted:pub.isMuted,identity:p.identity,participantSid:p.sid})));
 const snapshot=()=>{const participants=[...(room?.remoteParticipants?.values()||[])],video=participants.flatMap(p=>[...p.trackPublications.values()]).filter(p=>p.kind==='video');emit({status:room?.state||'disconnected',tracks:tracks(),cameraOff:participants.length>0&&(!video.length||video.every(p=>p.isMuted))});};
 const clearAudio=()=>{for(const {track,element} of audio.values()){track.detach(element);element.remove();}audio.clear();};
 const sync=()=>{
  const current=tracks().filter(t=>t.kind==='audio'),ids=new Set(current.map(t=>t.sid));
  for(const [sid,value] of audio)if(!ids.has(sid)){value.track.detach(value.element);value.element.remove();audio.delete(sid);}
  for(const t of current)if(!audio.has(t.sid)){const element=t.track.attach();element.dataset.pkAudio=t.sid;element.autoplay=true;document.body.appendChild(element);audio.set(t.sid,{track:t.track,element});void element.play().catch(()=>emit({audioBlocked:true}));}
  snapshot();
 };
 async function drop({notify=true}={}){
  retryWait?.();
  clearInterval(timer);timer=null;liveness.reset();evidence.clear();clearAudio();const old=room,oldLease=lease,oldContext=context;room=null;lease=null;++epoch;
  if(old){old.removeAllListeners();await old.disconnect();}
  if(notify&&oldLease&&oldContext)try{await request('detach',{pkId:oldContext.pkId,observerId:oldLease.observerId});}catch{record('cleanup_pending');}
  emit({status:'disconnected',tracks:[],cameraOff:false});
 }
 async function attach(credentials,ticket,admissionContext){
  if(disposed||ticket!==epoch||document.hidden){await request('detach',{pkId:admissionContext.pkId,observerId:credentials.observerId}).catch(()=>{});return;}
  lease=credentials;const r=new Room({adaptiveStream:false,dynacast:false});room=r;hostWaitSince=0;liveness.reset();
  for(const event of [RoomEvent.TrackSubscribed,RoomEvent.TrackUnsubscribed,RoomEvent.TrackMuted,RoomEvent.TrackUnmuted,RoomEvent.TrackPublished,RoomEvent.TrackUnpublished,RoomEvent.ParticipantDisconnected].filter(Boolean))r.on(event,sync);
  r.on(RoomEvent.Reconnecting,()=>{recoveringSince=now();liveness.reset();evidence.clear();emit({status:'reconnecting'});});
  r.on(RoomEvent.Reconnected,()=>{recoveringSince=0;liveness.reset();snapshot();});
  r.on(RoomEvent.Disconnected,()=>{liveness.reset();evidence.clear();clearAudio();emit({status:'disconnected',tracks:[],cameraOff:false});});
  await r.connect(credentials.url,credentials.token,{autoSubscribe:true});
  if(disposed||ticket!==epoch){await r.disconnect();return;}
  // Server-controlled export context is the authority boundary; no rival source-room token exists here.
  sync();record('attached',{generation:credentials.generation});timer=setInterval(tick,2500);void r.startAudio().catch(()=>emit({audioBlocked:true}));
 }
 async function connect(next){
  const attempt=++connectEpoch;await drop();if(attempt!==connectEpoch)return;context=next;if(disposed||document.hidden)return;emit({status:'connecting',error:''});const ticket=epoch;
  for(let retry=0;retry<=retryDelays.length;retry++){
   try{await attach(await request('admit',next),ticket,next);return;}catch(error){
    if(ticket!==epoch||disposed||attempt!==connectEpoch)return;
    // Initial export creation can be owned by the other Host's admission/cron.
    // Retry only these explicit coordination states; each admit reauthorizes.
    if(retry<retryDelays.length&&['pk_media_busy','pk_media_pending','pk_observer_cleanup_required'].includes(error.message)){
     record('admission_coordination_retry',{reason:error.message,attempt:retry+1});
     await new Promise(resolve=>{const handle=setTimeout(()=>{retryWait=null;resolve();},retryDelays[retry]);retryWait=()=>{clearTimeout(handle);retryWait=null;resolve();};});
     if(ticket!==epoch||disposed||document.hidden||attempt!==connectEpoch)return;continue;
    }
    await drop();emit({error:error.message,status:'disconnected'});record('admission_failed',{reason:error.message});return;
   }
  }
 }
 async function tick(){
  if(busy||disposed||!room||!lease||document.hidden)return;busy=true;
  const r=room,l=lease,ticket=epoch,tickContext=context,started=now();
  try{
   const expected=await request('heartbeat',{pkId:context.pkId,observerId:l.observerId});
   if(r!==room||ticket!==epoch){if(expected.replacement)await request('detach',{pkId:tickContext.pkId,observerId:expected.replacement.observerId}).catch(()=>{});return;}
   if(expected.awaitingHostSession){
    if(!hostWaitSince)hostWaitSince=now();
    if(now()-hostWaitSince>=30000)throw Error('pk_recovery_exhausted');
    clearAudio();if(r.state!=='disconnected')await r.disconnect();
    liveness.reset();emit({status:'reconnecting',tracks:[]});record('awaiting_host_session');return;
   }
   if(expected.replacement){
    const admissionContext=context;record('host_session_replaced');
    await drop({notify:false});await attach(expected.replacement,epoch,admissionContext);return;
   }
   if(r.state==='reconnecting'){
    if(now()-recoveringSince>30000)throw Error('pk_recovery_exhausted');return;
   }
   if(r.state!=='connected')throw Error('pk_observer_disconnected');
   const current=tracks();evidence.prune(current.map(t=>t.track));
   const received=[];for(const t of current){let stats;try{stats=await evidence.read(t.track);}catch{continue;}if(!t.muted&&stats&&t.identity===expected.hostIdentity&&t.participantSid===expected.hostSid)received.push({sid:t.sid,...stats});}
   if(ticket!==epoch||r!==room||document.hidden){liveness.reset();return;}
   const sourceEpoch=JSON.stringify([tickContext.pkId,l.observerId,expected.generation,expected.hostSid,expected.hostIdentity]);
   const stalled=liveness.sample({at:now(),connected:r.state==='connected',visible:!document.hidden,eligible:expected.recoveryEligible===true&&now()-started<=6000,epoch:sourceEpoch,expected:expected.tracks,received,sourceProgress:expected.sourceProgress});
   if(stalled.length&&ticket===epoch){
    record('stall',{sid:stalled[0].sid,ms:stalled[0].stalledMs});emit({status:'reconnecting'});
    // Reauthorization, durable actor budget and old-identity revocation happen on the server.
    const admissionContext=context,fresh=await request('recover',{pkId:context.pkId,observerId:l.observerId,trackSid:stalled[0].sid,mid:stalled[0].mid,generation:expected.generation,hostSid:expected.hostSid,operationId:crypto.randomUUID(),senderEpoch:stalled[0].senderEpoch,receiverEpoch:stalled[0].receiverEpoch});
    if(ticket!==epoch){await request('detach',{pkId:admissionContext.pkId,observerId:fresh.observerId}).catch(()=>{});return;}
    await drop({notify:false});await attach(fresh,epoch,admissionContext);
   }
  }catch(error){
   if(ticket!==epoch)return;
   if(error.message==='pk_media_unproven'){liveness.reset();return;}
   await drop();emit({error:error.message,status:'disconnected'});record('fail_closed',{reason:error.message});
  }finally{busy=false;}
 }
 const visibility=()=>{liveness.reset();if(document.hidden)void drop();else if(context&&!disposed)void connect(context);};
 document.addEventListener('visibilitychange',visibility);
 return {connect,disconnect:()=>{++connectEpoch;return drop();},startAudio:async()=>{try{await room?.startAudio();emit({audioBlocked:false});}catch{emit({audioBlocked:true});}},diagnostics:()=>events.slice(),dispose:()=>{disposed=true;++connectEpoch;document.removeEventListener('visibilitychange',visibility);return drop();}};
}
