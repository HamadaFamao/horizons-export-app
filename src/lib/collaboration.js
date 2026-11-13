import {supabase} from '@/lib/supabaseClient';
import i18n from '@/i18n';
const ERROR_KEYS={
 collaboration_full:'full',
 collaboration_unavailable:'unavailable',
 collaboration_not_started:'notStarted',
 collaboration_ended:'ended',
 collaboration_already_active:'alreadyActive',
 collaboration_invitation_answered:'invitationAnswered',
 collaboration_invitation_expired:'invitationExpired',
 collaboration_media_unavailable:'mediaUnavailable',
 profile_quality_required:'profileQualityRequired',
 collaboration_rate_limit:'rateLimit',
 collaboration_host_required:'hostRequired',
 collaboration_target_invalid:'targetInvalid',
};
export async function collaboration(action,body={}){
 const {data,error}=await supabase.functions.invoke('creator-collaboration',{body:{...body,action}});
 if(error){let code='collaboration_request_failed';try{code=(await error.context?.json())?.error||code;}catch{/* Network errors have no response body. */}throw Error(code);}
 if(data?.error)throw Error(data.error);return data;
}
export function collaborationMessage(error,ar=false){
 const key=ERROR_KEYS[error?.message]||'default';
 return i18n.t(`s3.collab.errors.${key}`,ar===true?{lng:'ar'}:undefined);
}
