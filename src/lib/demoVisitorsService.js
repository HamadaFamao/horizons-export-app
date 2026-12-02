import { supabase } from './supabaseClient.js';

const VALID_SURFACES = new Set(['voice_room', 'broadcast']);
const SUPPORTED_POST_LANGS = new Set(['ar', 'en', 'fr', 'tr', 'es', 'de', 'nb']);

function normalizeSurface(surface) {
  if (!surface) return null;
  const val = String(surface).trim().toLowerCase();
  return VALID_SURFACES.has(val) ? val : null;
}

/**
 * Detect a post's language from explicit language metadata or caption text.
 * Supports: 'ar', 'en', 'fr', 'tr', 'es', 'de', 'nb'.
 */
export function detectPostLanguage(caption = '', explicitLanguage = null) {
  const rawExplicit = String(explicitLanguage || '').trim().toLowerCase();
  if (rawExplicit && rawExplicit !== 'auto') {
    const base = rawExplicit.split(/[-_]/)[0];
    const normalized = base === 'no' ? 'nb' : base;
    if (SUPPORTED_POST_LANGS.has(normalized)) {
      return normalized;
    }
  }

  const text = String(caption || '').trim();
  if (!text) return 'ar';

  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text)) return 'ar';
  if (/[ğşıİçöüĞŞIÇÖÜ]/.test(text) && /[ğşıİ]/.test(text)) return 'tr';
  if (/[æøåÆØÅ]/.test(text)) return 'nb';
  if (/[ñ¿¡]/.test(text) || /\b(hola|gracias|buenos|hermoso|excelente|amigos|muy)\b/i.test(text)) return 'es';
  if (/ß/.test(text) || /[äöüÄÖÜ]/.test(text) || /\b(hallo|danke|schön|wunderbar|super|heute|liebe)\b/i.test(text)) return 'de';
  if (/[éèêëàâùûôîïçœ]/i.test(text) || /\b(bonjour|merci|magnifique|superbe|bravo|salut|avec)\b/i.test(text)) return 'fr';
  if (/[çöüÇÖÜ]/.test(text) && /\b(merhaba|harika|teşekkürler|güzel|çok)\b/i.test(text)) return 'tr';
  if (/[a-zA-Z]/.test(text)) return 'en';

  return 'ar';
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
    online_presence_enabled: false,
    online_min_count: 12,
    online_max_count: 28,
    online_rotation_minutes: 8,
    show_in_active_circle: true,
    online_now_count: 0,
    online_last_tick_at: null,
    active_targeted_visits_count: 0,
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

/**
 * Immediately rotate/refresh online presence for demo accounts (admin/staff).
 */
export async function triggerDemoOnlineRefresh() {
  const { data, error } = await supabase.rpc('trigger_demo_online_refresh');
  if (error) throw error;
  return data;
}

/**
 * Fetch active rooms, active broadcasts, and active targeted demo visit campaigns (admin/staff).
 */
export async function fetchDemoVisitTargets() {
  const { data, error } = await supabase.rpc('list_demo_visit_targets');
  if (error) throw error;
  return {
    activeRooms: Array.isArray(data?.active_rooms) ? data.active_rooms : [],
    activeBroadcasts: Array.isArray(data?.active_broadcasts) ? data.active_broadcasts : [],
    targetedVisits: Array.isArray(data?.targeted_visits) ? data.targeted_visits : [],
  };
}

/**
 * Start or update a targeted demo visit campaign for a specific active room or broadcast.
 */
export async function upsertDemoTargetedVisit({
  surface,
  contextId,
  targetCount = 5,
  durationMinutes = 15,
}) {
  const normalizedSurface = normalizeSurface(surface);
  if (!normalizedSurface || !contextId) {
    throw new Error('invalid_target');
  }
  const { data, error } = await supabase.rpc('upsert_demo_targeted_visit', {
    p_surface: normalizedSurface,
    p_context_id: contextId,
    p_target_count: Number(targetCount || 5),
    p_duration_minutes: Number(durationMinutes || 15),
  });
  if (error) throw error;
  return data;
}

/**
 * Immediately stop and evacuate a targeted demo visit campaign.
 */
export async function stopDemoTargetedVisit({
  visitId = null,
  surface = null,
  contextId = null,
} = {}) {
  const { data, error } = await supabase.rpc('stop_demo_targeted_visit', {
    p_visit_id: visitId || null,
    p_surface: normalizeSurface(surface),
    p_context_id: contextId || null,
  });
  if (error) throw error;
  return data;
}

/**
 * Extract a numeric Post ID from a pasted Famo post/moment URL, `#ID`, or bare digits.
 * Returns empty string for plain text author/caption queries.
 */
export function extractPostIdFromInput(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{1,12}$/.test(s)) return s;
  const hashMatch = s.match(/^#\s*(\d{1,12})$/);
  if (hashMatch) return hashMatch[1];
  const urlMatch = s.match(
    /(?:\/(?:post|posts|moment|moments|reel|reels)\/|[?&](?:id|post|postId|moment)=|#)\s*(\d{1,12})(?:[^0-9]|$)/i
  );
  if (urlMatch) return urlMatch[1];
  return '';
}

/**
 * List recent active posts and engagement logs for Admin Demo Post Engagement.
 */
export async function fetchDemoEngagementPosts(search = '', limit = 50, kind = 'all') {
  const { data, error } = await supabase.rpc('list_demo_engagement_posts', {
    p_search: search?.trim() || null,
    p_limit: Number(limit || 50),
    p_kind: String(kind || 'all').trim().toLowerCase() || 'all',
  });
  if (error) throw error;
  return {
    extractedId: data?.extracted_id ? String(data.extracted_id) : '',
    counts: data?.counts || { standard: 0, moment: 0 },
    posts: Array.isArray(data?.posts) ? data.posts : [],
    recentLogs: Array.isArray(data?.recent_logs) ? data.recent_logs : [],
  };
}

/**
 * Execute demo engagement (views, likes, language-matched comments) on a specific post.
 */
export async function runDemoPostEngagement({
  postId,
  views = 0,
  likes = 0,
  comments = 0,
  language = 'auto',
  customComments = null,
}) {
  const cleanId = Number(postId);
  if (!Number.isFinite(cleanId) || cleanId <= 0) {
    throw new Error('invalid_post_id');
  }
  const cleanCustom = Array.isArray(customComments)
    ? customComments.map((c) => String(c || '').trim()).filter(Boolean)
    : null;

  const { data, error } = await supabase.rpc('run_demo_post_engagement', {
    p_post_id: Math.trunc(cleanId),
    p_views: Math.max(0, Math.trunc(Number(views) || 0)),
    p_likes: Math.max(0, Math.trunc(Number(likes) || 0)),
    p_comments: Math.max(0, Math.trunc(Number(comments) || 0)),
    p_language: String(language || 'auto').trim().toLowerCase() || 'auto',
    p_custom_comments: cleanCustom && cleanCustom.length > 0 ? cleanCustom : null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'demo_engagement_failed');
  }
  return data;
}
