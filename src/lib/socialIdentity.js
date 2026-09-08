import { supabase } from '@/lib/supabaseClient';
import { SOCIAL_KINDS, PRIVACY_SECTIONS, normalizePrivacy } from './socialIdentityModel';

export const privacyApiEnabled = import.meta.env.VITE_PROFILE_PRIVACY_ENFORCED === 'true';
export const socialApiEnabled = privacyApiEnabled || import.meta.env.VITE_SOCIAL_IDENTITY_API_ENABLED === 'true';
const requireResult = ({ data, error }) => {
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'Unable to complete this request');
  return data;
};
const requirePrivacy = data => {
  const normalized = normalizePrivacy(data?.settings);
  if (data?.enforced !== true || !PRIVACY_SECTIONS.every(([key]) => data?.settings?.[key]?.audience === normalized[key].audience && data.settings[key].display === normalized[key].display)) {
    throw new Error('Privacy protection has not been activated for all sections. No complete protection has been confirmed.');
  }
  return normalized;
};
export async function getSocialConnections(profileId, kind, offset = 0) {
  if (!SOCIAL_KINDS.includes(kind)) throw new Error('Unknown connection list');
  if (!socialApiEnabled) return { available: false, items: [], display: 'unavailable' };
  const data = requireResult(await supabase.rpc('social_connections_v1', { p_profile_id: String(profileId), p_kind: kind, p_offset: offset, p_limit: 24 }));
  if (!data || !Array.isArray(data.items)) throw new Error('Invalid connection response');
  return { ...data, available: true };
}
export async function getSocialProfile(profileId) {
  const data = requireResult(await supabase.rpc('social_profile_v1', { p_profile_id: String(profileId) }));
  if (data?.access?.profile?.display === 'hidden') return {profile:null,access:{profile:{display:'hidden'}},social:{}};
  if (!data?.profile || !data.access || !data.social) throw new Error('Profile not found or incomplete response');
  return data;
}
export async function getSharedIdentities(ids) {
  const rows = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const data = requireResult(await supabase.rpc('social_identities_v1', {p_user_ids:ids.slice(offset,offset+100)}));
    if (!Array.isArray(data)) throw new Error('Invalid identity response');
    rows.push(...data);
  }
  return rows;
}
export async function getPrivacy() {
  if (!privacyApiEnabled) return null;
  const data = requireResult(await supabase.rpc('profile_privacy_get_v1'));
  return requirePrivacy(data);
}
export async function savePrivacy(settings) {
  if (!privacyApiEnabled) throw new Error('Privacy protection is awaiting activation');
  const data = requireResult(await supabase.rpc('profile_privacy_set_v1', { p_settings: settings }));
  return requirePrivacy(data);
}
export async function getProfileSection(profileId, section, offset = 0) {
  if (!socialApiEnabled) return { display: 'unavailable', items: [] };
  const data = requireResult(await supabase.rpc('social_profile_section_v1', { p_profile_id: String(profileId), p_section: section, p_offset: offset, p_limit: 24 }));
  if (!data || !Array.isArray(data.items)) throw new Error('Invalid section response');
  return data;
}
