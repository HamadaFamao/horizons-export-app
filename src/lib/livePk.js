import {supabase} from '@/lib/supabaseClient';
export async function livePk(action,body={}){
 const {data,error}=await supabase.functions.invoke('famo-live-pk',{body:{...body,action}});
 if(error){let code='pk_service_unverified';try{code=(await error.context?.json())?.error||code;}catch{/* Non-JSON gateway stays uncertainty. */}throw Error(code);}
 if(data?.error)throw Error(data.error);return data;
}
export function pkMessage(error){return ({pk_host_only_required:'End existing Guest seats before pairing for PK.',pk_unavailable:'PK is unavailable or access has changed.',pk_media_pending:'The rival is reconnecting. Try again shortly.',pk_media_busy:'PK is updating. Try again shortly.',pk_reserved:'One of these creators is already in a PK challenge.',pk_rival_unavailable:'This creator is no longer available for challenges.',pk_changed:'The setup changed. Review it and tap Ready again.',pk_recovery_exhausted:'Rival media could not recover safely. Your own Live is continuing.',pk_host_unavailable:'Return to your Live before managing PK.',pk_scoring_closed:'This battle is no longer accepting Gifts.'})[error?.message]||'PK could not be confirmed. Your Live is continuing. Please retry.';}
