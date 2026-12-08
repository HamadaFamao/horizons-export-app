import {supabase} from '@/lib/supabaseClient';
import {recordBroadcastDiagnostic} from '@/lib/broadcastDiagnostics';
import {confirmLiveSwitch} from './liveContext';
const RETRYABLE_ACTIONS=new Set(['capabilities','context_read','read','setup_read','mine','discover','channel_read','invitations','setup_save','presentation_save','create']);
export async function broadcast(action,body={}){
 const {skipContextCheck=false,...cleanBody}=body;
 if(['join','enter','preview_join','guest_accept','guest_request','moderator_guest_join'].includes(action)&&!skipContextCheck){
  const {context}=await broadcast('context_read');
  if(action==='preview_join'&&context?.broadcastId){
   if(cleanBody.surface!=='home'||context.phase!=='active'||context.role!=='viewer'||cleanBody.sourceBroadcastId!==context.broadcastId||!cleanBody.sourceIdentity)throw Error('broadcast_context_conflict');
   cleanBody.sourceGeneration=context.generation;
  }
  if(context?.phase==='switching'&&context.destinationId!==cleanBody.broadcastId)throw Error('broadcast_switch_pending');
  if(action!=='preview_join'&&context&&(context.phase==='switching'||context.broadcastId&&context.broadcastId!==cleanBody.broadcastId)){
   if(action==='preview_join')throw Error('broadcast_context_conflict');
   const next=await confirmLiveSwitch(context,cleanBody.broadcastId);
   if(!next)throw Error('broadcast_switch_cancelled');
   cleanBody.contextGeneration=next.generation;
  }else if(context)cleanBody.contextGeneration=context.generation;
 }
 const maxAttempts=RETRYABLE_ACTIONS.has(action)?2:1;
 for(let attempt=0;attempt<maxAttempts;attempt++){
  const started=performance.now();
  const {data,error}=await supabase.functions.invoke('famo-live',{body:{...cleanBody,action}});
  if(error){
   let code='broadcast_request_failed';
   const status=error.context?.status??null;
   try{code=(await error.context?.json())?.error||code;}catch{/* Network failure */}
   const transient=!error.context||(status!==null&&status>=502)||code==='broadcast_request_failed';
   if(attempt+1<maxAttempts&&transient){
    await new Promise(resolve=>setTimeout(resolve,600));
    continue;
   }
   recordBroadcastDiagnostic('api_failure',action,performance.now()-started);
   throw Error(code);
  }
  recordBroadcastDiagnostic('api_success',action,performance.now()-started);
  if(data?.error)throw Error(data.error);
  return data;
 }
}
export function broadcastMessage(error){
 const contextMessages={broadcast_viewer_required:'Swipe between Lives is available only while watching as a Viewer.',broadcast_preview_unavailable:'This preview is no longer available.',broadcast_context_conflict:'You already have an active Live. Return to it or choose Switch Live.',broadcast_context_changed:'Your Live changed on another device. Check your current Live and retry.',broadcast_switch_pending:'Leaving your previous Live safely. Retry when cleanup finishes.',broadcast_switch_cancelled:'You stayed in your current Live.',broadcast_pk_guests_unavailable:'Guest management is unavailable during PK.',broadcast_pk_active:'Visibility cannot be changed during an active PK battle.',pk_host_only_required:'End existing Guest seats before pairing for PK.'};
 if(contextMessages[error?.message])return contextMessages[error.message];
 const messages={broadcast_beta_unavailable:'Live isn’t available for this account.',broadcast_invitation_batch_limit:'This group is larger than the current safe invitation limit. Individual sharing is still available.',broadcast_join_required:'Join Live before interacting.',broadcast_chat_muted:'Chat is muted for you in this Live.',broadcast_slow_mode:'Slow mode is active. Wait a few seconds before sending another message.',broadcast_host_disconnected:'Wait for the host to reconnect.',broadcast_invitation_changed:'This invitation has expired or was already answered.',broadcast_full:'All four Guest seats are occupied.',broadcast_rate_limit:'Please wait a moment before trying again.',broadcast_disabled:'Live is not available yet. Please try again later.',broadcast_creator_required:'Open Creator Studio first to activate your existing Creator Profile.',profile_quality_required:'Add your profile photo and display name before creating a Live.',broadcast_unavailable:'This broadcast is unavailable or you do not have access.',broadcast_ended:'This broadcast has ended.',broadcast_not_started:'The host has not gone Live yet.',broadcast_media_unavailable:'The media service is temporarily unavailable. Your broadcast details are safe. Retry shortly.',broadcast_changed:'Your connection changed. Rejoin this broadcast.',broadcast_host_required:'Only the host can do that.',broadcast_auth_required:'Please sign in again.'};
 return messages[error?.message]||'That did not finish. Check your connection and retry.';
}
