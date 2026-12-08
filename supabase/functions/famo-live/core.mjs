export const BROADCAST_PREFIX = 'famo-live-';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function broadcastRoom(id){if(!uuid.test(id||''))throw Error('broadcast_invalid');return BROADCAST_PREFIX+id;}
export function broadcastId(room){const id=String(room||'').slice(BROADCAST_PREFIX.length);return String(room).startsWith(BROADCAST_PREFIX)&&uuid.test(id)?id:null;}
export function broadcastGrant(room,role,micBlocked=false,mediaSuspended=false,musicAllowed=false,cameraBlocked=false,audioOnly=false){
 if(!broadcastId(room)||!['host','viewer','guest'].includes(role))throw Error('broadcast_invalid');
 if(mediaSuspended)return {room,roomJoin:true,canSubscribe:true,canPublish:false,canPublishSources:[],canPublishData:false,canUpdateOwnMetadata:false};
 const can=role==='host'||role==='guest';
 const allowCam=can&&!cameraBlocked&&!audioOnly;
 const allowMic=can&&!micBlocked;
 const sources=[...(musicAllowed===true&&allowMic?[0]:[]),...(allowCam?[1]:[]),...(allowMic?[2]:[]),...(role==='host'?[3,4]:[])];
 return {room,roomJoin:true,canSubscribe:true,canPublish:sources.length>0,canPublishSources:sources,canPublishData:false,canUpdateOwnMetadata:false};
}
const permissions=(role,micBlocked=false,musicAllowed=false,cameraBlocked=false,audioOnly=false)=>{
 const can=role==='host'||role==='guest';
 const allowCam=can&&!cameraBlocked&&!audioOnly;
 const allowMic=can&&!micBlocked;
 const sources=[...(musicAllowed===true&&allowMic?[0]:[]),...(allowCam?[1]:[]),...(allowMic?[2]:[]),...(role==='host'?[3,4]:[])];
 return {canSubscribe:true,canPublish:sources.length>0,canPublishSources:sources,canPublishData:false,canUpdateMetadata:false};
};
const actualActive=p=>p.state===2||p.state==='ACTIVE';
// Cloud's raw Twirp JSON uses snake_case and named protobuf enums. SDK objects
// use camelCase and numeric enums. Compare the same effective grant, not wire form.
const sourceIds={UNKNOWN:0,CAMERA:1,MICROPHONE:2,SCREEN_SHARE:3,SCREEN_SHARE_AUDIO:4};
const sources=value=>[...new Set((value||[]).map(x=>typeof x==='string'&&Object.hasOwn(sourceIds,x)?sourceIds[x]:x))].sort((a,b)=>String(a).localeCompare(String(b)));
export function broadcastPermissionsMatch(current,desired){
 const field=(camel,snake)=>current[camel]??current[snake];
 return field('canPublish','can_publish')===desired.canPublish&&field('canSubscribe','can_subscribe')===desired.canSubscribe&&
  (field('canPublishData','can_publish_data')??false)===desired.canPublishData&&
  (field('canUpdateMetadata','can_update_metadata')??false)===desired.canUpdateMetadata&&
  JSON.stringify(sources(field('canPublishSources','can_publish_sources')))===JSON.stringify(sources(desired.canPublishSources));
}
export async function reconcileBroadcast({id,worker,live,force=false}){
 const room=broadcastRoom(id),claim=await worker('claim',{broadcastId:id,force});
 if(claim.busy||claim.missing)return;
 // LiveKit errors are NOT an empty roster: preserve last observation on failure.
 const roster=(await live('ListParticipants',{room},true))?.participants||[];
 const participants=roster.map(p=>({identity:p.identity,active:actualActive(p),media:(p.tracks||[]).some(t=>[1,2,3,'CAMERA','MICROPHONE','SCREEN_SHARE'].includes(t.source)&&!t.muted)}));
 const result=await worker('sync',{broadcastId:id,lease:claim.lease,participants});
 if(result.stale)return;
 for(const identity of result.remove||[])await live('RemoveParticipant',{room,identity,revokeTokenTs:Math.floor(Date.now()/1000)+30},true);
 if(result.ended){await live('DeleteRoom',{room},true);return;}
 // Correct accidental SDK/provider grant drift as well as denying forged roles.
 for(const person of roster){
  const member=result.permissions?.find(m=>m.identity===person.identity);if(!member)continue;
  const desired=permissions(member.mediaSuspended?'viewer':member.role,member.micBlocked,member.musicAllowed,member.cameraBlocked,member.audioOnly),current=person.permission||{};
  if(!broadcastPermissionsMatch(current,desired)){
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
export async function broadcastRequest({actor,body,db,worker,live,sign,waitUntil=null}){
 if(!actor)throw Error('broadcast_auth_required');
 const actions=['live_resolve','live_summary','channel_read','channel_favorite','channel_moderator','stage_layout','setup_read','setup_save','mine','discover','create','read','join','start','end','leave','allow','revoke','join_audience','leave_audience','chat_read','chat_send','guest_request','guest_invite','guest_accept','guest_decline','guest_cancel','guest_leave','guest_remove','guest_mute','guest_allow_mic','moderator_set','chat_delete','chat_mute','audience_kick','audience_ban','stage_delegate','stage_reclaim','invitations','audience'];
 actions.push('invite_group_preview','invite_group_send','live_notifications','channel_moderators','moderator_guest_join','host_away','host_return','guest_suspend','guest_resume','channel_follow','channel_collections','channel_bans','channel_ban','channel_unban');
 actions.push('chat_react','host_navigation_start','host_navigation_end');
 actions.push('enter','preview_join','preview_read','preview_leave','presentation_save','welcome_save','emoji_send');
 actions.push('context_read','context_switch','context_finish','viewer_resume','capabilities');
 actions.push('guest_camera_block','guest_camera_allow','guest_audio_mode','guest_set_turn','guests_mute_all','guests_clear_all','stage_seats_configure');
 actions.push('like_burst','chat_pin','chat_settings','gift_goal_set','poll_create','poll_vote','poll_close','qa_toggle','qa_ask','qa_manage');
 actions.push('schedule_list','schedule_create','schedule_cancel','schedule_remind_toggle','schedule_mark_started','pk_penalty_set','visibility_set');
 if(!actions.includes(body?.action))throw Error('broadcast_invalid');
 if(body.action==='viewer_resume'){
  const input={broadcastId:body.broadcastId,contextGeneration:body.contextGeneration,identity:body.identity};
  const validate=s=>{if(s.context?.phase!=='active'||s.context.broadcastId!==input.broadcastId||s.context.generation!==input.contextGeneration||s.self?.role!=='viewer'||!s.self.admitted||!s.self.joined_at||s.self.identity!==input.identity||s.broadcast?.state!=='live')throw Error('broadcast_context_changed');return s;};
  let state=await db(actor,'viewer_resume',input);
  if(state.previewState==='retiring'){await drainBroadcastJobs({worker,live});state=await db(actor,'viewer_resume',input);}
  if(state.previewState==='retiring')throw Error('broadcast_media_unavailable');
  validate(state);
  await reconcileBroadcast({id:input.broadcastId,worker,live,force:true});
  validate(await db(actor,'viewer_resume',input));
  const token=await sign({identity:input.identity,name:'Viewer',grant:broadcastGrant(broadcastRoom(input.broadcastId),'viewer')});
  const fresh=validate(await db(actor,'viewer_resume',input));
  return {...fresh,token};
 }
 if(['context_switch','context_finish'].includes(body.action)){

  const input={broadcastId:body.broadcastId,operationId:body.operationId,generation:body.generation,intent:body.intent,...(body.abandonReservation===true?{abandonReservation:true}:{})};
  let result=await db(actor,body.action,input);
  if(result.previewState==='retiring'){
   await drainBroadcastJobs({worker,live});result=await db(actor,body.action,input);
   if(result.previewState==='retiring')throw Error('broadcast_media_unavailable');
  }
  if(result.switchState==='retiring'){
   await drainBroadcastJobs({worker,live});
   result=await db(actor,'context_finish',input);
  }
  return result;
 }
 // Allowlist input, never pass trusted worker/identity/count/role fields through.
 const input={audience:body.audience,permanent:body.permanent,channelId:body.channelId,layout:body.layout,order:body.order,...(body.action==='stage_layout'&&body.presentation?{presentation:body.presentation}:{}),category:body.category,cameraFacing:body.cameraFacing,moderatorIds:body.moderatorIds,broadcastId:body.broadcastId,title:body.title,visibility:body.visibility,requestId:body.requestId,userId:body.userId,invitationId:body.invitationId,enabled:body.enabled,text:body.text,before:body.before,offset:body.offset,messageId:body.messageId,...(body.action==='leave'?{identity:body.identity}:{})};
 if(['leave','host_away','host_return','guest_suspend','guest_resume'].includes(body.action))input.identity=body.identity;
 if(['join','enter','preview_join'].includes(body.action))input.contextGeneration=body.contextGeneration;
 if(body.action==='preview_join')Object.assign(input,{surface:body.surface,sourceBroadcastId:body.sourceBroadcastId,sourceGeneration:body.sourceGeneration,sourceIdentity:body.sourceIdentity});
 if(['preview_read','preview_leave'].includes(body.action))Object.assign(input,{previewGeneration:body.previewGeneration,identity:body.identity});
 if(body.action==='channel_ban')Object.assign(input,{scope:body.scope,durationSeconds:body.durationSeconds,reason:body.reason});
 if(body.action==='channel_unban')input.banId=body.banId;
 if(body.action==='chat_send')Object.assign(input,{replyTo:body.replyTo,mentions:body.mentions});
 if(['chat_react','emoji_send'].includes(body.action))input.emoji=body.emoji;
 if(body.action==='chat_read')input.history=body.history===true;
 if(['host_navigation_start','host_navigation_end'].includes(body.action))input.identity=body.identity;
 if(body.action==='presentation_save')Object.assign(input,{scope:body.scope,background:body.background,...(Object.hasOwn(body,'coverUrl')?{coverUrl:body.coverUrl}:{})});
 if(body.action==='stage_seats_configure')Object.assign(input,{...(Object.hasOwn(body,'maxGuestSeats')?{maxGuestSeats:body.maxGuestSeats}:{}),...(Object.hasOwn(body,'lockedSeats')?{lockedSeats:body.lockedSeats}:{}),...(Object.hasOwn(body,'guestJoinMode')?{guestJoinMode:body.guestJoinMode}:{}),...(Object.hasOwn(body,'guestTurnSeconds')?{guestTurnSeconds:body.guestTurnSeconds}:{}),...(Object.hasOwn(body,'guestsEnabled')?{guestsEnabled:body.guestsEnabled}:{})});
 if(body.action==='guest_set_turn'&&Object.hasOwn(body,'seconds'))input.seconds=body.seconds;
 if(body.action==='like_burst'&&Object.hasOwn(body,'count'))input.count=body.count;
 if(body.action==='chat_settings')Object.assign(input,{...(Object.hasOwn(body,'slowModeSeconds')?{slowModeSeconds:body.slowModeSeconds}:{}),...(Object.hasOwn(body,'chatHistoryVisible')?{chatHistoryVisible:body.chatHistoryVisible}:{})});
 if(body.action==='gift_goal_set')Object.assign(input,{...(Object.hasOwn(body,'clear')?{clear:body.clear}:{}),...(Object.hasOwn(body,'targetCoins')?{targetCoins:body.targetCoins}:{}),...(Object.hasOwn(body,'giftId')?{giftId:body.giftId}:{}),...(Object.hasOwn(body,'giftName')?{giftName:body.giftName}:{}),...(Object.hasOwn(body,'giftIcon')?{giftIcon:body.giftIcon}:{}),...(Object.hasOwn(body,'targetGifts')?{targetGifts:body.targetGifts}:{}),...(Object.hasOwn(body,'preserveProgress')?{preserveProgress:body.preserveProgress}:{})});
 if(body.action==='poll_create')Object.assign(input,{...(Object.hasOwn(body,'question')?{question:body.question}:{}),...(Object.hasOwn(body,'options')?{options:body.options}:{}),...(Object.hasOwn(body,'durationSeconds')?{durationSeconds:body.durationSeconds}:{})});
 if(body.action==='poll_vote')Object.assign(input,{...(Object.hasOwn(body,'pollId')?{pollId:body.pollId}:{}),...(Object.hasOwn(body,'optionId')?{optionId:body.optionId}:{})});
 if(body.action==='poll_close'&&Object.hasOwn(body,'clear'))input.clear=body.clear;
 if(body.action==='qa_manage')Object.assign(input,{...(Object.hasOwn(body,'questionId')?{questionId:body.questionId}:{}),...(Object.hasOwn(body,'qaAction')?{qaAction:body.qaAction}:{})});
 if(body.action==='schedule_create')Object.assign(input,{description:body.description,coverUrl:body.coverUrl,scheduledAt:body.scheduledAt});
 if(['schedule_cancel','schedule_remind_toggle','schedule_mark_started'].includes(body.action))input.scheduleId=body.scheduleId;
 if(body.action==='pk_penalty_set')Object.assign(input,{...(Object.hasOwn(body,'clear')?{clear:body.clear}:{}),...(Object.hasOwn(body,'durationSeconds')?{durationSeconds:body.durationSeconds}:{}),...(Object.hasOwn(body,'winnerName')?{winnerName:body.winnerName}:{}),...(Object.hasOwn(body,'loserName')?{loserName:body.loserName}:{}),...(Object.hasOwn(body,'pkId')?{pkId:body.pkId}:{}),...(Object.hasOwn(body,'penaltyAction')?{penaltyAction:body.penaltyAction}:{}),...(Object.hasOwn(body,'loserHostIds')?{loserHostIds:body.loserHostIds}:{}),...(Object.hasOwn(body,'presetIndex')?{presetIndex:body.presetIndex}:{}),...(Object.hasOwn(body,'nextTitle')?{nextTitle:body.nextTitle}:{}),...(Object.hasOwn(body,'nextPresetIndex')?{nextPresetIndex:body.nextPresetIndex}:{})});
 if(body.action==='visibility_set'&&Object.hasOwn(body,'syncChannel'))input.syncChannel=body.syncChannel===true;
 if(['stage_layout','stage_delegate','stage_reclaim','guest_accept','guest_invite','host_navigation_end'].includes(body.action)){
  // Verify API access before provider observation, then refresh Host connectivity.
  const current=await db(actor,'read',{broadcastId:input.broadcastId});
  const host=current.broadcast.host_id===actor;
  const moderator=current.self?.admitted&&current.self?.joined_at&&current.self?.moderator;
  if(body.action!=='guest_accept'&&!host&&!(body.action==='guest_invite'&&moderator))throw Error('broadcast_host_required');
  if(body.action==='guest_accept'){
   const invitation=current.requests?.find(r=>r.id===input.invitationId);
   if(!invitation||!(invitation.kind==='invite'&&invitation.user_id===actor||invitation.kind==='request'&&(host||moderator)))throw Error('broadcast_host_required');
  }
  const obsAt=current.broadcast?.observed_at?Date.parse(current.broadcast.observed_at):0;
  const skipStageReconcile=['stage_layout','guest_invite','guest_accept','stage_delegate'].includes(body.action)&&current.broadcast?.host_connected===true&&obsAt>0&&(Date.now()-obsAt)<9000;
  if(!skipStageReconcile)await reconcileBroadcast({id:input.broadcastId,worker,live,force:true});
 }
 // Validate the actor/source before querying provider state; no fixture or token yet.
 if(body.action==='preview_join'){
  const checked=await db(actor,'preview_check',input);
  if(checked.sourceBroadcastId){
   const roster=await live('ListParticipants',{room:broadcastRoom(checked.sourceBroadcastId)});
   if(!roster?.participants?.some(p=>p.identity===input.sourceIdentity&&actualActive(p)))throw Error('broadcast_preview_unavailable');
  }
 }
 let state=await db(actor,body.action,input);
 // Bounded continuation of the same operation, never a new admission intent.
 if(state.previewState==='retiring'){
  await drainBroadcastJobs({worker,live});
  state=await db(actor,body.action,input);
  if(state.previewState==='retiring')throw Error('broadcast_media_unavailable');
 }
 if(['preview_join','preview_read','preview_leave'].includes(body.action)){
  if(body.action==='preview_read'&&state.preview?.sourceBroadcastId){
   const roster=await live('ListParticipants',{room:broadcastRoom(state.preview.sourceBroadcastId)});
   if(!roster?.participants?.some(p=>p.identity===state.preview.sourceIdentity&&actualActive(p)))throw Error('broadcast_preview_unavailable');
   return db(actor,'preview_read',input);
  }
  if(body.action!=='preview_join')return state;
  const id=state.broadcast?.id,p=state.preview;
  if(!id||!p?.identity||!p.generation)throw Error('broadcast_preview_unavailable');
  await reconcileBroadcast({id,worker,live});
  const check={broadcastId:id,identity:p.identity,previewGeneration:p.generation};
  await db(actor,'preview_read',check);
  const token=await sign({identity:p.identity,name:'Preview',grant:broadcastGrant(broadcastRoom(id),'viewer')});
  const fresh=await db(actor,'preview_read',check);
  if(fresh.preview?.identity!==p.identity||fresh.preview?.generation!==p.generation)throw Error('broadcast_preview_unavailable');
  return {...fresh,token};
 }
 if(!state.broadcast){
  if(body.action==='channel_ban')await drainBroadcastJobs({worker,live});
  return state;
 }
 const id=state.broadcast.id;
 if(state.retirementOnly){
  if(!['end','leave','read'].includes(body.action))throw Error('broadcast_unavailable');
  const pending=await drainBroadcastJobs({worker,live});
  return {...state,mediaCleanupPending:pending>0};
 }
 // These transactions do not change media rights. Their committed snapshot is
 // already authoritative; unrelated provider cleanup must not delay feedback.
 if(['chat_mute','chat_delete','join_audience','guest_request','guest_invite','guest_decline','guest_cancel','stage_layout','stage_delegate','stage_reclaim','allow','stage_seats_configure','guest_set_turn','like_burst','chat_pin','chat_settings','gift_goal_set','poll_create','poll_vote','poll_close','qa_toggle','qa_ask','qa_manage','pk_penalty_set','visibility_set'].includes(body.action))return state;
 if(body.action==='read'&&state.broadcast?.state==='live'){
  const readObsAt=state.broadcast.observed_at?Date.parse(state.broadcast.observed_at):0;
  if(readObsAt>0&&(Date.now()-readObsAt)<12000)return state;
 }
 if((body.action==='end'&&state.broadcast?.state==='ended')||body.action==='leave'){
  const cleanup=drainBroadcastJobs({worker,live}).catch(()=>0);
  if(typeof waitUntil==='function'){waitUntil(cleanup);return state;}
  await Promise.race([cleanup,new Promise(resolve=>setTimeout(resolve,1200))]);
  return state;
 }
 const pendingCleanup=await drainBroadcastJobs({worker,live});
 if(['join','enter','preview_join'].includes(body.action)&&pendingCleanup)throw Error('broadcast_media_unavailable');
 const fastJoin=['join','enter'].includes(body.action)&&state.broadcast?.state==='live'&&state.broadcast?.host_connected===true&&state.broadcast?.observed_at&&(Date.now()-Date.parse(state.broadcast.observed_at))<12000;
 const shouldReconcile=!fastJoin&&['start','read','join','enter','preview_join','moderator_set','guest_mute','guest_allow_mic','guest_camera_block','guest_camera_allow','guest_audio_mode','guests_mute_all'].includes(body.action);
 if(shouldReconcile)await reconcileBroadcast({id,worker,live,force:['start','moderator_set','guest_mute','guest_allow_mic','guest_camera_block','guest_camera_allow','guest_audio_mode','guests_mute_all'].includes(body.action)});
 if(body.action==='guest_accept'&&state.broadcast)return state;
 const canSkipPreSignRead=!shouldReconcile&&['join','enter'].includes(body.action)&&state.broadcast?.id===id&&Boolean(state.self?.identity);
 if(!canSkipPreSignRead)state=await db(actor,'read',{broadcastId:id});
 if(['join','enter','preview_join'].includes(body.action)){
  if(state.broadcast.state==='ended'||!state.self?.admitted)throw Error('broadcast_ended');
  const role=state.self.role,identity=state.self.identity;
  if(body.action==='preview_join'&&(role!=='viewer'||state.self.joined_at||state.broadcast.visibility!=='public'))throw Error('broadcast_preview_unavailable');
  if(role==='host'&&state.broadcast.host_id!==actor)throw Error('broadcast_host_required');
  const authorizedBeforeSigning=broadcastGrant(broadcastRoom(id),role,state.self.mic_blocked,state.self.media_suspended,state.self.music_allowed,state.self.camera_blocked,state.self.audio_only);
  // The pinned signing SDK supports only named camera/microphone sources.
  // Music is granted after connection by authoritative UpdateParticipant reconciliation.
  const token=await sign({identity,name:role==='host'?state.host.name:role==='guest'?'Guest':'Viewer',grant:broadcastGrant(broadcastRoom(id),role,state.self.mic_blocked,state.self.media_suspended,false,state.self.camera_blocked,state.self.audio_only)});
  const fresh=await db(actor,'read',{broadcastId:id});
  if(fresh.broadcast.state==='ended'||!fresh.self?.admitted||fresh.self.identity!==identity||fresh.self.role!==role)throw Error('broadcast_changed');
  if(state.context&&(fresh.context?.phase!=='active'||fresh.context?.broadcastId!==id||fresh.context?.generation!==state.context.generation))throw Error('broadcast_context_changed');
  if(JSON.stringify(broadcastGrant(broadcastRoom(id),role,fresh.self.mic_blocked,fresh.self.media_suspended,fresh.self.music_allowed,fresh.self.camera_blocked,fresh.self.audio_only))!==JSON.stringify(authorizedBeforeSigning))throw Error('broadcast_changed');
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
