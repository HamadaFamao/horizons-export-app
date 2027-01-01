import { supabase } from '@/lib/supabaseClient';

export function buildPresentationDeckUrl(accessToken, lang = null) {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://getfamo.com';
  const cleanToken = String(accessToken || '').trim();
  const base = `${origin}/deck/${encodeURIComponent(cleanToken)}`;
  if (!lang) return base;
  const cleanLang = String(lang).trim().toLowerCase();
  return /^[a-z]{2}(-[a-z]{2})?$/.test(cleanLang) ? `${base}?lang=${cleanLang}` : base;
}

export function buildPresentationHubUrl(hubToken, lang = null) {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://getfamo.com';
  const cleanToken = String(hubToken || '').trim();
  const base = `${origin}/decks/${encodeURIComponent(cleanToken)}`;
  if (!lang) return base;
  const cleanLang = String(lang).trim().toLowerCase();
  return /^[a-z]{2}(-[a-z]{2})?$/.test(cleanLang) ? `${base}?lang=${cleanLang}` : base;
}

export async function getPartnerPresentationByToken(token) {
  const { data, error } = await supabase.rpc('get_partner_presentation_by_token', {
    p_token: String(token || '').trim(),
  });
  if (error) throw error;
  if (!data || data.success === false) {
    throw new Error(data?.error || 'invalid_or_expired_link');
  }
  return data;
}

export async function getPartnerPresentationHubByToken(token) {
  const { data, error } = await supabase.rpc('get_partner_presentation_hub_by_token', {
    p_token: String(token || '').trim(),
  });
  if (error) throw error;
  if (!data || data.success === false) {
    throw new Error(data?.error || 'invalid_or_expired_link');
  }
  return data;
}

export async function getMyAuthorizedPresentationLinks() {
  const { data, error } = await supabase.rpc('get_my_authorized_presentation_links');
  if (error) throw error;
  return {
    isAdmin: Boolean(data?.is_admin),
    canRotate: Boolean(data?.can_rotate),
    links: Array.isArray(data?.links) ? data.links : [],
    hubLink: data?.hub_link || null,
  };
}

export async function adminRotatePresentationToken(slug) {
  const { data, error } = await supabase.rpc('admin_rotate_presentation_token', {
    p_slug: String(slug || '').trim(),
  });
  if (error) throw error;
  if (!data || data.success === false) {
    throw new Error(data?.error || 'rotate_failed');
  }
  return data;
}

export async function adminTogglePresentationLink(slug, isActive) {
  const { data, error } = await supabase.rpc('admin_toggle_presentation_link', {
    p_slug: String(slug || '').trim(),
    p_is_active: Boolean(isActive),
  });
  if (error) throw error;
  if (!data || data.success === false) {
    throw new Error(data?.error || 'toggle_failed');
  }
  return data;
}
