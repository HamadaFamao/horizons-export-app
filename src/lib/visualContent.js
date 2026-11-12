export const VISUAL_TYPES = ['Hero', 'Banner', 'Card', 'Slide', 'Promotion', 'Campaign'];
export const VISUAL_LAYOUTS = ['hero', 'banner', 'cards', 'slides'];
export const VISUAL_BUCKET = 'admin-content';
export function visualDestination(value) {
  if (!value || typeof value !== 'string' || /[\s\\]/.test(value)) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch { return null; }
}
export function visualText(item, key, arabic = false) { return (arabic && item?.[`${key}_ar`]) || item?.[key] || ''; }
export function visualIsCurrent(item, now = Date.now()) { return (!item.start || Date.parse(item.start) <= now) && (!item.end || Date.parse(item.end) > now); }
export function visualError(error) {
  const messages = {
    visual_management_required: 'You do not have permission to manage visual content.',
    visual_stale_revision: 'Someone changed this item. Reload it before saving your changes.',
    visual_preview_required: 'Preview the saved draft before publishing.',
    visual_save_first: 'Save your draft changes first.',
    visual_invalid_link: 'Use an application path starting with / or a full HTTPS link.',
    visual_invalid_schedule: 'The end date must be after the start date.',
    visual_location_required: 'Choose at least one Display Location.',
    visual_asset_missing: 'This image is unavailable. Choose another image.',
    visual_invalid_upload: 'The image could not be registered. Please retry the upload.',
    visual_invalid_content: 'Add a title and check the content fields.',
  };
  return messages[error?.message] || (error?.code === 'PGRST202' ? 'Visual Content Management is not available on this environment yet.' : 'The change could not be completed. Your published content is unchanged. Please try again.');
}
export function newVisual(location) { return {type:'Card',title:'New visual',title_ar:'',description:'',description_ar:'',alt:'',asset_id:null,mobile_asset_id:null,destination:'',cta:'Explore',cta_ar:'استكشف',accent:'#6d5dfc',key:'',placements:location?[{location,order:0,start:null,end:null}]:[]}; }
export function localDateInput(value) {
  if (!value) return '';
  const d=new Date(value); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
