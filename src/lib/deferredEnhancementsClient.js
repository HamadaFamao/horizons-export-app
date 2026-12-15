import { supabase } from '@/lib/supabaseClient';

export {
  DEFERRED_CATEGORIES,
  DEFERRED_PRIORITIES,
  DEFERRED_STATUSES,
  filterDeferredEnhancements,
  summarizeDeferredEnhancements,
} from '@/lib/deferredEnhancementsHelpers';

export async function listDeferredEnhancements() {
  const { data, error } = await supabase.rpc('admin_list_deferred_enhancements');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function saveDeferredEnhancement(payload = {}) {
  const { data, error } = await supabase.rpc('admin_upsert_deferred_enhancement', {
    p_id: payload.id || null,
    p_title: payload.title || '',
    p_category: payload.category || 'general',
    p_priority: payload.priority || 'medium',
    p_status: payload.status || 'deferred',
    p_target_timing: payload.target_timing || '',
    p_trigger_conditions: payload.trigger_conditions || '',
    p_details: payload.details || '',
    p_estimated_cost: payload.estimated_cost || '',
  });
  if (error) throw error;
  return data;
}

export async function setDeferredEnhancementStatus(id, status, completionNote = '') {
  const { data, error } = await supabase.rpc('admin_set_deferred_enhancement_status', {
    p_id: id,
    p_status: status,
    p_completion_note: completionNote || '',
  });
  if (error) throw error;
  return data;
}

export async function deleteDeferredEnhancement(id) {
  const { data, error } = await supabase.rpc('admin_delete_deferred_enhancement', {
    p_id: id,
  });
  if (error) throw error;
  return data;
}
