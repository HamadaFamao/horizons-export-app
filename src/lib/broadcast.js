import {supabase} from '@/lib/supabaseClient';
export async function broadcast(action,body={}){
 const {data,error}=await supabase.functions.invoke('famo-live',{body:{...body,action}});
 if(error){let code='broadcast_request_failed';try{code=(await error.context?.json())?.error||code;}catch{/* Network failure */}throw Error(code);}
 if(data?.error)throw Error(data.error);return data;
}
export function broadcastMessage(error){
 const messages={broadcast_join_required:'Join Live before interacting.',broadcast_chat_muted:'Chat is muted for you in this Live.',broadcast_host_disconnected:'Wait for the host to reconnect.',broadcast_invitation_changed:'This invitation has expired or was already answered.',broadcast_full:'All four Guest seats are occupied.',broadcast_rate_limit:'Please wait before creating another broadcast.',broadcast_disabled:'Live is not available yet. Please try again later.',broadcast_creator_required:'Open Creator Studio first to activate your existing Creator Profile.',profile_quality_required:'Add your profile photo and display name before creating a Live.',broadcast_unavailable:'This broadcast is unavailable or you do not have access.',broadcast_ended:'This broadcast has ended.',broadcast_not_started:'The host has not gone Live yet.',broadcast_media_unavailable:'The media service is temporarily unavailable. Your broadcast details are safe. Retry shortly.',broadcast_changed:'Your connection changed. Rejoin this broadcast.',broadcast_host_required:'Only the host can do that.',broadcast_auth_required:'Please sign in again.'};
 return messages[error?.message]||'That did not finish. Check your connection and retry.';
}
