import { supabase } from '@/lib/supabaseClient';
import { AUDIENCES } from './socialIdentityModel';

export const POST_PERMISSIONS = [['visibility','Visibility'],['comments','Comments'],['gifts','Gifts'],['sharing','Sharing'],['saving','Saving']];
export const postPrivacyEnabled = import.meta.env.VITE_POST_PRIVACY_ENFORCED === 'true';
export function normalizePostPrivacy(value) {
  return Object.fromEntries(POST_PERMISSIONS.map(([key]) => [key, AUDIENCES.some(([id]) => id === value?.[key]) ? value[key] : 'everyone']));
}
function checked({data,error}) {
  if (error) throw error;
  if (data?.enforced !== true || data?.version !== 1 || !POST_PERMISSIONS.every(([key]) => AUDIENCES.some(([id]) => id === data?.settings?.[key]))) {
    throw new Error('Post privacy is awaiting verified backend activation. No protection has been confirmed.');
  }
  return normalizePostPrivacy(data.settings);
}
export async function loadPostPrivacy(postId) {
  if (!postPrivacyEnabled) throw new Error('Post privacy is awaiting activation');
  return checked(await supabase.rpc('post_privacy_get_v1',{p_post_id:postId}));
}
export async function savePostPrivacy(postId,settings) {
  if (!postPrivacyEnabled) throw new Error('Post privacy is awaiting activation');
  return checked(await supabase.rpc('post_privacy_set_v1',{p_post_id:postId,p_settings:normalizePostPrivacy(settings)}));
}
