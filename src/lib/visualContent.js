import i18n from '@/i18n';

export const VISUAL_TYPES = ['Hero', 'Banner', 'Card', 'Slide', 'Promotion', 'Campaign'];
export const VISUAL_LAYOUTS = ['hero', 'banner', 'cards', 'slides'];
export const VISUAL_BUCKET = 'admin-content';

const VISUAL_TYPE_KEYS = {
  Hero: 's1.visual.type_hero',
  Banner: 's1.visual.type_banner',
  Card: 's1.visual.type_card',
  Slide: 's1.visual.type_slide',
  Promotion: 's1.visual.type_promotion',
  Campaign: 's1.visual.type_campaign',
};

export function getVisualTypeLabel(type) {
  const key = VISUAL_TYPE_KEYS[type];
  return key ? i18n.t(key, { defaultValue: type }) : String(type || '');
}

export function visualDestination(value) {
  if (!value || typeof value !== 'string' || /[\s\\]/.test(value)) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

export function visualText(item, key, arabic = false) {
  const useAr = arabic || Boolean(i18n.language && i18n.language.startsWith('ar'));
  return (useAr && item?.[`${key}_ar`]) || item?.[key] || '';
}

export function visualIsCurrent(item, now = Date.now()) {
  return (!item.start || Date.parse(item.start) <= now) && (!item.end || Date.parse(item.end) > now);
}

export function visualError(error) {
  const code = error?.message;
  if (code === 'visual_management_required') {
    return i18n.t('s1.visual.err_management_required', { defaultValue: 'You do not have permission to manage visual content.' });
  }
  if (code === 'visual_stale_revision') {
    return i18n.t('s1.visual.err_stale_revision', { defaultValue: 'Someone changed this item. Reload it before saving your changes.' });
  }
  if (code === 'visual_preview_required') {
    return i18n.t('s1.visual.err_preview_required', { defaultValue: 'Preview the saved draft before publishing.' });
  }
  if (code === 'visual_save_first') {
    return i18n.t('s1.visual.err_save_first', { defaultValue: 'Save your draft changes first.' });
  }
  if (code === 'visual_invalid_link') {
    return i18n.t('s1.visual.err_invalid_link', { defaultValue: 'Use an application path starting with / or a full HTTPS link.' });
  }
  if (code === 'visual_invalid_schedule') {
    return i18n.t('s1.visual.err_invalid_schedule', { defaultValue: 'The end date must be after the start date.' });
  }
  if (code === 'visual_location_required') {
    return i18n.t('s1.visual.err_location_required', { defaultValue: 'Choose at least one Display Location.' });
  }
  if (code === 'visual_asset_missing') {
    return i18n.t('s1.visual.err_asset_missing', { defaultValue: 'This image is unavailable. Choose another image.' });
  }
  if (code === 'visual_invalid_upload') {
    return i18n.t('s1.visual.err_invalid_upload', { defaultValue: 'The image could not be registered. Please retry the upload.' });
  }
  if (code === 'visual_invalid_content') {
    return i18n.t('s1.visual.err_invalid_content', { defaultValue: 'Add a title and check the content fields.' });
  }
  if (error?.code === 'PGRST202') {
    return i18n.t('s1.visual.err_unavailable_env', { defaultValue: 'Visual Content Management is not available on this environment yet.' });
  }
  return i18n.t('s1.visual.err_generic', {
    defaultValue: 'The change could not be completed. Your published content is unchanged. Please try again.',
  });
}

export function newVisual(location) {
  return {
    type: 'Card',
    title: i18n.t('s1.visual.new_visual_title', { defaultValue: 'New visual' }),
    title_ar: '',
    description: '',
    description_ar: '',
    alt: '',
    asset_id: null,
    mobile_asset_id: null,
    destination: '',
    cta: i18n.t('s1.visual.default_cta', { defaultValue: 'Explore' }),
    cta_ar: i18n.t('s1.visual.default_cta', { lng: 'ar', defaultValue: 'استكشف' }),
    accent: '#6d5dfc',
    key: '',
    placements: location ? [{ location, order: 0, start: null, end: null }] : [],
  };
}

export function localDateInput(value) {
  if (!value) return '';
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
