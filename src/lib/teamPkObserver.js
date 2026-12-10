// Receive-only 2vs2 transport using the authenticated Team gateway lease.
// Own/primary media stays in its original Live; this receiver never publishes.
import {validateTeamPkRoster} from './teamPkRoster.js';
export function createTeamPkObserver({Room,RoomEvent,DisconnectReason=null,request,document,onChange,beforeAudio,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}) {
 let generation=0,disposed=false,room=null,lease=null,context=null,expiry=null,poll=null,connecting=null,heartbeatFlight=null;
 const audio=new Map(),cleanupRequests=new Set(),withdrawnIdentities=new Set();
 const emit=value=>{if(!disposed)onChange(value);};
 const clearAudio=()=>{for(const {track,element} of audio.values()){track.detach(element);element.remove();}audio.clear();};
 const revoke=(old,oldContext)=>{if(!old||!oldContext)return Promise.resolve();const task=Promise.resolve(request('team_media_detach',{pkId:oldContext.pkId,observerId:old.observerId})).catch(()=>{});cleanupRequests.add(task);void task.finally(()=>cleanupRequests.delete(task));return task;};
 function retire(options={}){
  const {detach=true,status='disconnected'}=options||{};
  ++generation;clearTimer(expiry);clearTimer(poll);expiry=null;poll=null;connecting=null;heartbeatFlight=null;
  const oldRoom=room,oldLease=lease,oldContext=context;room=null;lease=null;clearAudio();withdrawnIdentities.clear();
  if(oldRoom)oldRoom.removeAllListeners();
  const disconnected=oldRoom?Promise.resolve(oldRoom.disconnect()).catch(()=>{}):Promise.resolve();
  const revoked=detach?revoke(oldLease,oldContext):Promise.resolve();emit({status,tracks:[],audioBlocked:false});
  return oldRoom||(detach&&oldLease)||cleanupRequests.size?Promise.allSettled([disconnected,revoked,...cleanupRequests]):null;
 }
 const invalid=()=>{throw Error('pk_team_media_unverified');};
 function validate(value,selection,started){
  if(!value||value.pkId!==selection.pkId||value.primaryId!==selection.primaryId||typeof value.observerId!=='string'||!value.observerId
   ||typeof value.token!=='string'||!value.token||typeof value.url!=='string'||!value.url.startsWith('wss://')
   ||!Number.isSafeInteger(value.generation)||value.generation<1||!Number.isFinite(value.validForMs)||value.validForMs<=0||value.validForMs>10000||started+value.validForMs<=now()
   )invalid();
  validateTeamPkRoster(value.hosts,selection.primaryId);
  return {...value,validUntil:started+value.validForMs};
 }
 function sync(ticket){
  if(ticket!==generation||!room||!lease)return;
  try{
   const tracks=[];
   for(const participant of room.remoteParticipants.values()){
    const host=lease.hosts.find(h=>h.identity===participant.identity);
    // Other receive-only connections share this room. They are not extra Hosts.
    // Never subscribe to them; an observer publishing media is still rejected.
    if(!host&&/^team-observer-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(participant.identity)
      &&participant.trackPublications.size===0)continue;
    if(!host&&withdrawnIdentities.has(participant.identity)){for(const p of participant.trackPublications.values())p.setSubscribed(false);continue;}
    if(!host||host.hostSid!==participant.sid)invalid();
    for(const publication of participant.trackPublications.values()){
     // Camera, microphone and original Music only. Never subscribe to another
     // Host/Guest introduced by a stale provider room or an unexpected source.
     const approved=['camera','microphone','unknown'].includes(publication.source)
      && (publication.kind==='video'?publication.source==='camera':publication.kind==='audio'&&publication.source!=='camera');
     if(!approved)invalid();
     const receive=host.broadcastId!==context.primaryId;
     if(publication.isSubscribed!==receive)publication.setSubscribed(receive);
     if(receive&&publication.kind==='video')publication.setVideoQuality?.(0);
     if(receive&&publication.track)tracks.push({broadcastId:host.broadcastId,actorId:host.actorId,slot:host.slot,side:host.side,
      identity:host.identity,participantSid:host.hostSid,sid:publication.trackSid,track:publication.track,kind:publication.kind,muted:publication.isMuted});
    }
   }
   const audible=tracks.filter(t=>t.kind==='audio'),wanted=new Set(audible.map(t=>t.sid));
   for(const [sid,entry] of audio)if(!wanted.has(sid)){entry.track.detach(entry.element);entry.element.remove();audio.delete(sid);}
   // Retire preview audio synchronously before attaching the team receiver.
   if(audible.length&&!audio.size)beforeAudio?.();
   for(const item of audible)if(!audio.has(item.sid)){
    const element=item.track.attach();element.dataset.teamPkAudio=item.sid;element.autoplay=true;document.body.appendChild(element);
    audio.set(item.sid,{track:item.track,element});void element.play().catch(()=>{if(ticket===generation)emit({audioBlocked:true});});
   }
   emit({status:room.state,tracks});
  }catch{retire();emit({status:'unavailable',error:'pk_team_media_unverified',tracks:[]});}
 }
 function arm(value,ticket){
  clearTimer(expiry);expiry=setTimer(()=>{if(ticket===generation){retire();emit({status:'unavailable',error:'pk_team_lease_expired',tracks:[]});}},Math.max(0,value.validUntil-now()));
 }
 function scheduleHeartbeat(ticket){
  clearTimer(poll);poll=null;
  if(ticket===generation&&lease&&!disposed&&!document.hidden&&now()<lease.validUntil)poll=setTimer(()=>{poll=null;void heartbeat(ticket);},2000);
 }
 async function heartbeat(ticket){
  if(ticket!==generation||!lease||disposed||document.hidden||heartbeatFlight?.ticket===ticket)return;
  const current=lease,currentContext=context,started=now(),flight={ticket};heartbeatFlight=flight;
  try{
   const fresh=await request('team_media_heartbeat',{pkId:currentContext.pkId,observerId:current.observerId});
   if(ticket!==generation)return;
   if(fresh?.observerId!==current.observerId||fresh.generation!==current.generation
    ||!Number.isFinite(fresh.validForMs)||fresh.validForMs<=0||fresh.validForMs>10000||started+fresh.validForMs<=now())invalid();
   validateTeamPkRoster(fresh.hosts,currentContext.primaryId,current.hosts);
   for(const old of current.hosts)if(!fresh.hosts.some(h=>h.identity===old.identity))withdrawnIdentities.add(old.identity);
   lease={...current,hosts:fresh.hosts,validUntil:started+fresh.validForMs};arm(lease,ticket);if(room?.state==='connected')sync(ticket);else clearAudio();
  }catch(error){if(ticket===generation){
   // Coordination/transport uncertainty never renews the existing bounded lease.
   if(!['pk_service_unverified','pk_media_pending','pk_media_busy','pk_worker_busy'].includes(error?.message)||now()>=current.validUntil){
    retire();emit({status:'unavailable',error:'pk_team_media_unverified',tracks:[]});
   }
  }}finally{
   if(heartbeatFlight===flight)heartbeatFlight=null;
   if(ticket===generation)scheduleHeartbeat(ticket);
  }
 }
 const sameSelection=(a,b)=>a?.pkId===b?.pkId&&a?.primaryId===b?.primaryId;
 function connect(selection){
  if(connecting?.ticket===generation&&sameSelection(connecting.selection,selection))return connecting.promise;
  if(room&&lease&&now()<lease.validUntil&&sameSelection(context,selection)&&['connected','reconnecting'].includes(room.state))return Promise.resolve();
  const promise=connectOnce(selection),flight={ticket:generation,selection:{pkId:selection.pkId,primaryId:selection.primaryId},promise};
  connecting=flight;
  void promise.finally(()=>{if(connecting===flight)connecting=null;});
  return promise;
 }
 async function connectOnce(selection){
  const cleanup=retire(),ticket=generation;if(cleanup)await cleanup;if(ticket!==generation||disposed||document.hidden)return;
  context={pkId:selection.pkId,primaryId:selection.primaryId};const selected=context;
  emit({status:'connecting',tracks:[]});let admitted;const started=now();
  try{
   admitted=await request('team_media_admit',selected);
   if(disposed||ticket!==generation||document.hidden){await revoke(admitted,selected);return;}
   lease=admitted;lease=validate(admitted,selected,started);arm(lease,ticket);
   const r=new Room({adaptiveStream:false,dynacast:false});room=r;
   for(const name of ['TrackSubscribed','TrackUnsubscribed','TrackPublished','TrackUnpublished','TrackMuted','TrackUnmuted','ParticipantConnected','ParticipantDisconnected'])if(RoomEvent[name])r.on(RoomEvent[name],()=>sync(ticket));
   if(RoomEvent.Reconnecting)r.on(RoomEvent.Reconnecting,()=>{if(ticket===generation){clearAudio();emit({status:'reconnecting',tracks:[]});}});
   if(RoomEvent.Reconnected)r.on(RoomEvent.Reconnected,()=>sync(ticket));
   if(RoomEvent.Disconnected)r.on(RoomEvent.Disconnected,reason=>{
     const isDuplicate=(DisconnectReason&&reason===DisconnectReason.DUPLICATE_IDENTITY)||reason===2||String(reason||'').toUpperCase().includes('DUPLICATE');
     if(ticket===generation)retire(isDuplicate?{detach:false,status:'duplicate'}:undefined);
    });
   scheduleHeartbeat(ticket);
   await r.connect(admitted.url,admitted.token,{autoSubscribe:false});
   if(ticket!==generation||disposed){r.removeAllListeners();await r.disconnect();return;}
   sync(ticket);
  }catch{if(ticket===generation){retire();emit({status:'unavailable',error:'pk_team_media_unverified',tracks:[]});}}
 }
 const visibility=()=>{if(document.hidden)retire();};document.addEventListener('visibilitychange',visibility);
 const dispose=()=>{if(disposed)return Promise.resolve();const stopped=retire();disposed=true;document.removeEventListener('visibilitychange',visibility);return stopped;};
 return {connect,disconnect:retire,startAudio:async()=>{
  const ticket=generation;try{await room?.startAudio();await Promise.all([...audio.values()].map(x=>x.element.play()));if(ticket===generation)emit({audioBlocked:false});}
  catch{if(ticket===generation)emit({audioBlocked:true});}
 },dispose,disposeSettled:async()=>{const flight=connecting?.promise;await dispose();await Promise.resolve(flight).catch(()=>{});await Promise.allSettled([...cleanupRequests]);},
 diagnostics:()=>({connected:!!room,ownedAudioElements:audio.size,hasLease:!!lease})};
}
