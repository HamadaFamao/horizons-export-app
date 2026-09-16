export const BROADCAST_PREFIX = 'famo-live-';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function broadcastRoom(id){if(!uuid.test(id||''))throw Error('broadcast_invalid');return BROADCAST_PREFIX+id;}
export function broadcastId(room){const id=String(room||'').slice(BROADCAST_PREFIX.length);return String(room).startsWith(BROADCAST_PREFIX)&&uuid.test(id)?id:null;}
export function broadcastGrant(room,role,micBlocked=false){
 if(!broadcastId(room)||!['host','viewer','guest'].includes(role))throw Error('broadcast_invalid');
 return {room,roomJoin:true,canSubscribe:true,canPublish:role==='host'||role==='guest',canPublishSources:role==='host'||role==='guest'?(micBlocked?[1]:[1,2]):[],canPublishData:false,canUpdateOwnMetadata:false};
}
const permissions=(role,micBlocked=false)=>({canSubscribe:true,canPublish:role==='host'||role==='guest',canPublishSources:role==='host'||role==='guest'?(micBlocked?[1]:[1,2]):[],canPublishData:false,canUpdateMetadata:false});
const actualActive=p=>p.state===2||p.state==='ACTIVE';
export async function reconcileBroadcast({id,worker,live,force=false}){
 const room=broadcastRoom(id),claim=await worker('claim',{broadcastId:id,force});
 if(claim.busy||claim.missing)return;
 // LiveKit errors are NOT an empty roster: preserve last observation on failure.
 const roster=(await live('ListParticipants',{room},true))?.participants||[];
 const participants=roster.map(p=>({identity:p.identity,active:actualActive(p),media:(p.tracks||[]).some(t=>[1,2,'CAMERA','MICROPHONE'].includes(t.source)&&!t.muted)}));
 const result=await worker('sync',{broadcastId:id,lease:claim.lease,participants});
 if(result.stale)return;
 for(const identity of result.remove||[])await live('RemoveParticipant',{room,identity,revokeTokenTs:Math.floor(Date.now()/1000)+30},true);
 if(result.ended){await live('DeleteRoom',{room},true);return;}
 // Correct accidental SDK/provider grant drift as well as denying forged roles.
 for(const person of roster){
  const member=result.permissions?.find(m=>m.identity===person.identity);if(!member)continue;
  const desired=permissions(member.role,member.micBlocked),current=person.permission||{};
  if(current.canPublish!==desired.canPublish||current.canSubscribe!==true||current.canPublishData===true||current.canUpdateMetadata===true||JSON.stringify(current.canPublishSources||[])!==JSON.stringify(desired.canPublishSources)){
   await live('UpdateParticipant',{room,identity:person.identity,permission:desired});
  }
 }
}
export async function drainBroadcastJobs({worker,live}){
 const {jobs=[]}=await worker('jobs');let pending=0;
 for(const job of jobs){try{
  const room=broadcastRoom(job.broadcast_id);
  for(const identity of job.identities)await live('RemoveParticipant',{room,identity,revokeTokenTs:Math.floor(Date.now()/1000)+30},true);
  if(job.kind==='end')await live('DeleteRoom',{room},true);
  await worker('ack',{jobId:job.id});
 }catch{pending++;await worker('failure',{jobId:job.id,error:'media_cleanup_retry'});}}
 return pending;
}
export async function broadcastRequest({actor,body,db,worker,live,sign}){
 if(!actor)throw Error('broadcast_auth_required');
 const actions=['mine','discover','create','read','join','start','end','leave','allow','revoke','join_audience','leave_audience','chat_read','chat_send','guest_request','guest_invite','guest_accept','guest_decline','guest_cancel','guest_leave','guest_remove','guest_mute','guest_allow_mic','moderator_set','chat_delete','chat_mute','audience_kick','audience_ban','stage_delegate','stage_reclaim','invitations','audience'];
 if(!actions.includes(body?.action))throw Error('broadcast_invalid');
 // Allowlist input, never pass trusted worker/identity/count/role fields through.
 const input={broadcastId:body.broadcastId,title:body.title,visibility:body.visibility,requestId:body.requestId,userId:body.userId,invitationId:body.invitationId,enabled:body.enabled,text:body.text,before:body.before,offset:body.offset,messageId:body.messageId};
 if(['stage_delegate','stage_reclaim','guest_accept','guest_invite'].includes(body.action)){
  // Verify API access before provider observation, then refresh Host connectivity.
  const current=await db(actor,'read',{broadcastId:input.broadcastId});
  const host=current.broadcast.host_id===actor;
  if(body.action!=='guest_accept'&&!host)throw Error('broadcast_host_required');
  if(body.action==='guest_accept'){
   const invitation=current.requests?.find(r=>r.id===input.invitationId);
   const moderator=current.self?.admitted&&current.self?.joined_at&&current.self?.moderator;
   if(!invitation||!(invitation.kind==='invite'&&invitation.user_id===actor||invitation.kind==='request'&&(host||moderator)))throw Error('broadcast_host_required');
  }
  await reconcileBroadcast({id:input.broadcastId,worker,live,force:true});
 }
 let state=await db(actor,body.action,input);
 if(!state.broadcast)return state;
 const id=state.broadcast.id;
 const pendingCleanup=await drainBroadcastJobs({worker,live});
 if(body.action==='join'&&pendingCleanup)throw Error('broadcast_media_unavailable');
 if(['start','read','join'].includes(body.action))await reconcileBroadcast({id,worker,live,force:body.action==='start'});
 state=await db(actor,'read',{broadcastId:id});
 if(body.action==='join'){
  if(state.broadcast.state==='ended'||!state.self?.admitted)throw Error('broadcast_ended');
  const role=state.self.role,identity=state.self.identity;
  if(role==='host'&&state.broadcast.host_id!==actor)throw Error('broadcast_host_required');
  const token=await sign({identity,name:role==='host'?state.host.name:role==='guest'?'Guest':'Viewer',grant:broadcastGrant(broadcastRoom(id),role,state.self.mic_blocked)});
  const fresh=await db(actor,'read',{broadcastId:id});
  if(fresh.broadcast.state==='ended'||!fresh.self?.admitted||fresh.self.identity!==identity||fresh.self.role!==role)throw Error('broadcast_changed');
  return {...fresh,token};
 }
 return state;
}
export async function broadcastSweep(deps){
 const {ids=[]}=await deps.worker('heartbeat');let failed=0;
 for(const id of ids){try{await reconcileBroadcast({...deps,id});}catch{failed++;}}
 const pending=await drainBroadcastJobs(deps);
 if(!failed&&!pending)await deps.worker('healthy');
 return {checked:ids.length,failed,pending};
}
