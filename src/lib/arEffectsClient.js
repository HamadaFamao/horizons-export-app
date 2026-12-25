import { supabase } from '@/lib/supabaseClient';

export const AR_EFFECTS_BUCKET = 'ar-effects';
export const MAX_AR_EFFECT_FILE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_AR_PREVIEW_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

const activeCatalogCache = new Map();
const CACHE_TTL_MS = 60 * 1000;

export function clearActiveStudioArEffectsCache() {
  activeCatalogCache.clear();
}

export async function listActiveStudioArEffects(provider = 'deepar', { force = false } = {}) {
  const key = String(provider || 'deepar').trim().toLowerCase();
  const cached = activeCatalogCache.get(key);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.items;
  }
  const { data, error } = await supabase.rpc('list_active_studio_ar_effects', {
    p_provider: key,
  });
  if (error) {
    throw error;
  }
  const items = Array.isArray(data?.items) ? data.items : [];
  activeCatalogCache.set(key, { at: Date.now(), items });
  return items;
}

export async function adminListStudioArEffects({
  search = '',
  category = 'all',
  includeInactive = true,
} = {}) {
  const { data, error } = await supabase.rpc('admin_list_studio_ar_effects', {
    p_search: search || null,
    p_category: category || 'all',
    p_include_inactive: Boolean(includeInactive),
  });
  if (error) throw error;
  if (data?.success === false) {
    throw new Error(data.error || 'forbidden');
  }
  return Array.isArray(data?.items) ? data.items : [];
}

export async function adminUpsertStudioArEffect(payload) {
  const { data, error } = await supabase.rpc('admin_upsert_studio_ar_effect', {
    p_payload: payload,
  });
  if (error) throw error;
  if (data?.success === false) {
    throw new Error(data.error || 'save_failed');
  }
  clearActiveStudioArEffectsCache();
  return data?.item || null;
}

export async function adminDeleteStudioArEffect(id) {
  const { data, error } = await supabase.rpc('admin_delete_studio_ar_effect', {
    p_id: id,
  });
  if (error) throw error;
  if (data?.success === false) {
    throw new Error(data.error || 'delete_failed');
  }
  clearActiveStudioArEffectsCache();
  return true;
}

function sanitizeFilename(name) {
  return String(name || 'asset')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
}

export async function adminUploadArEffectAsset(file, kind = 'effect') {
  if (!file) throw new Error('file_required');

  const safeName = sanitizeFilename(file.name);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (kind === 'preview') {
    const mime = String(file.type || '').toLowerCase();
    if (!mime.startsWith('image/')) {
      throw new Error('preview_must_be_image');
    }
    if (file.size > MAX_AR_PREVIEW_FILE_BYTES) {
      throw new Error('preview_file_too_large');
    }
    const path = `previews/${stamp}-${safeName || 'preview.png'}`;
    const { error } = await supabase.storage.from(AR_EFFECTS_BUCKET).upload(path, file, {
      contentType: mime,
      upsert: false,
      cacheControl: '31536000',
    });
    if (error) throw error;
    const { data } = supabase.storage.from(AR_EFFECTS_BUCKET).getPublicUrl(path);
    return { publicUrl: data?.publicUrl || '', path };
  }

  const lower = String(file.name || '').toLowerCase();
  if (!lower.endsWith('.deepar')) {
    throw new Error('effect_must_be_deepar');
  }
  if (file.size > MAX_AR_EFFECT_FILE_BYTES) {
    throw new Error('effect_file_too_large');
  }
  const path = `effects/${stamp}-${safeName || 'effect.deepar'}`;
  const { error } = await supabase.storage.from(AR_EFFECTS_BUCKET).upload(path, file, {
    contentType: 'application/octet-stream',
    upsert: false,
    cacheControl: '31536000',
  });
  if (error) throw error;
  const { data } = supabase.storage.from(AR_EFFECTS_BUCKET).getPublicUrl(path);
  return { publicUrl: data?.publicUrl || '', path };
}
