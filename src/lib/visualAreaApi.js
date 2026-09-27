import {invalidateVisualContent} from '@/lib/visualContentApi';
import {supabase} from '@/lib/supabaseClient';
export async function visualAreaRequest(area,action,payload={}){
 const {data,error}=await supabase.rpc('admin_visual_area',{p_action:action,p_area:area,p_payload:payload});
 if(error)throw error;
 if(action==='publish')invalidateVisualContent();
 return data;
}
export function areaDraftError(error){
 const messages={visual_area_stale:'Another manager changed this area. Your unsaved changes are kept. Choose which draft to continue with.',visual_area_conflict:'A visual changed outside this area draft. Resolve the conflict before publishing.',visual_area_preview_required:'Preview the latest saved area draft before publishing.',visual_area_shared_confirmation:'Review the other areas using these visuals before publishing.',visual_area_membership:'Keep at least one placement in this area.',visual_invalid_content:'A visual needs a title or has invalid content. Your draft is still saved.',visual_invalid_schedule:'Check the start and end dates before publishing.',visual_area_missing:'This application area is not registered.'};
 return messages[error?.message]||(error?.code==='PGRST202'?'Area Drafts are not activated on this environment yet. No changes have been published.':'Could not complete this action. Your changes are retained; retry when connected.');
}

export async function attachAreaUsage(assets){const usage=await visualAreaRequest('','media_usage',{asset_ids:assets.map(a=>a.id)});return assets.map(a=>({...a,area_usage:usage.filter(u=>u.asset_id===a.id)}));}
