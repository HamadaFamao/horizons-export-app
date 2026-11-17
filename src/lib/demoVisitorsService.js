import { supabase } from './supabaseClient.js';

const VALID_SURFACES = new Set(['voice_room', 'broadcast']);

function normalizeSurface(surface) {
  if (!surface) return null;
  const val = String(surface).trim().toLowerCase();
  return VALID_SURFACES.has(val) ? val : null;
}

/**
 * Fetch the singleton Demo Visitors configuration and live session stats (admin/staff only).
 */
export async function fetchDemoVisitorConfig() {
  const { data, error } = await supabase.rpc('get_demo_visitor_config');
  if (error) throw error;
  return data || {
    enabled: false,
    apply_to_voice_rooms: true,
    apply_to_broadcasts: true,
    min_visitors_per_surface: 2,
    max_visitors_per_surface: 6,
    min_stay_seconds: 45,
    max_stay_seconds: 420,
    pool_count: 0,
    active_sessions_count: 0,
    voice_room_sessions_count: 0,
    broadcast_sessions_count: 0,
    updated_at: null,
  };
}

/**
 * Update the singleton Demo Visitors configuration (admin/staff only).
 * Disabling master switch or a surface toggle immediately clears matching active sessions server-side.
 */
export async function updateDemoVisitorConfig(patch = {}) {
  const safePatch = patch && typeof patch === 'object' ? patch : {};
  const { data, error } = await supabase.rpc('update_demo_visitor_config', {
    p_patch: safePatch,
  });
  if (error) throw error;
  return data;
}

/**
 * Immediately evacuate all active demo visitor sessions (or only for a single surface).
 */
export async function evacuateDemoVisitors(surface = null) {
  const normalizedSurface = normalizeSurface(surface);
  const { data, error } = await supabase.rpc('evacuate_demo_visitors', {
    p_surface: normalizedSurface,
  });
  if (error) throw error;
  return data || { success: true, evacuated_count: 0, surface: normalizedSurface };
}

/**
 * Advance & read demo visitor presence for an active surface ('voice_room' or 'broadcast').
 * Returns `{ enabled: boolean, visitors: Array<{ user_id, name, avatar_url, country, is_demo_visitor: true, entered_at, leave_after }> }`.
 */
export async function tickSurfaceDemoVisitors(surface, contextId) {
  const normalizedSurface = normalizeSurface(surface);
  if (!normalizedSurface || !contextId) {
    return { enabled: false, visitors: [] };
  }

  try {
    const { data, error } = await supabase.rpc('tick_surface_demo_visitors', {
      p_surface: normalizedSurface,
      p_context_id: contextId,
    });

    if (error || !data) {
      return { enabled: false, visitors: [] };
    }

    const rawVisitors = Array.isArray(data.visitors) ? data.visitors : [];
    const visitors = rawVisitors
      .filter((v) => v && v.user_id)
      .map((v) => ({
        user_id: v.user_id,
        id: v.user_id,
        name: v.name || v.display_name || 'Guest',
        display_name: v.display_name || v.name || 'Guest',
        avatar_url: v.avatar_url || null,
        country: v.country || null,
        vip_number: v.vip_number || null,
        verified: Boolean(v.verified),
        is_demo_visitor: true,
        entered_at: v.entered_at || null,
        leave_after: v.leave_after || null,
      }));

    return {
      enabled: Boolean(data.enabled),
      visitors,
    };
  } catch {
    return { enabled: false, visitors: [] };
  }
}

/**
 * Read active demo visitor counts grouped by context_id for lobby displays.
 */
export async function fetchActiveDemoVisitorCounts(surface = 'voice_room') {
  const normalizedSurface = normalizeSurface(surface) || 'voice_room';
  try {
    const { data, error } = await supabase.rpc('get_active_demo_visitor_counts', {
      p_surface: normalizedSurface,
    });
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      return {};
    }
    return data;
  } catch {
    return {};
  }
}
