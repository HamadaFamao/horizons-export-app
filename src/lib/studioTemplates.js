import { supabase } from '@/lib/supabaseClient';

export const TEMPLATE_CATEGORIES = [
  { id: 'all', label: 'All', labelAr: 'الكل', icon: '✨' },
  { id: 'trending', label: 'Trending', labelAr: 'رائج', icon: '🔥' },
  { id: 'cinema', label: 'Cinema', labelAr: 'سينما', icon: '🎬' },
  { id: 'celebration', label: 'Celebration', labelAr: 'احتفالات', icon: '🎉' },
  { id: 'love', label: 'Love', labelAr: 'رومانسية', icon: '❤️' },
  { id: 'travel', label: 'Travel', labelAr: 'سفر', icon: '✈️' },
  { id: 'eid', label: 'Eid', labelAr: 'العيد', icon: '🌙' },
  { id: 'quote', label: 'Quotes', labelAr: 'اقتباسات', icon: '💬' },
  { id: 'magazine', label: 'Magazine', labelAr: 'مجلة', icon: '📰' },
  { id: 'promo', label: 'Promo', labelAr: 'ترويجي', icon: '🛍️' },
  { id: 'aesthetic', label: 'Aesthetic', labelAr: 'جمالي', icon: '🌅' },
];

export const FRAME_STYLES = [
  { id: 'none', label: 'Clean', labelAr: 'بدون إطار' },
  { id: 'cinema_bars', label: 'Cinema Bars', labelAr: 'أشرطة سينمائية' },
  { id: 'royal_gold', label: 'Royal Gold', labelAr: 'ذهبي ملكي' },
  { id: 'neon_glow', label: 'Neon Glow', labelAr: 'إطار نيون' },
  { id: 'polaroid', label: 'Polaroid', labelAr: 'بولارويد' },
  { id: 'magazine', label: 'Magazine', labelAr: 'غلاف مجلة' },
  { id: 'minimal_border', label: 'Minimal', labelAr: 'إطار ناعم' },
  { id: 'soft_frame', label: 'Soft Glow', labelAr: 'إضاءة ناعمة' },
];

export const MOTION_PRESETS = [
  { id: 'zoom_in', label: 'Zoom In', labelAr: 'تكبير تدريجي' },
  { id: 'zoom_out', label: 'Zoom Out', labelAr: 'تصغير تدريجي' },
  { id: 'pan_up', label: 'Float Up', labelAr: 'حركة لأعلى' },
  { id: 'pan_right', label: 'Pan Right', labelAr: 'تحريك يمين' },
  { id: 'pulse', label: 'Beat Pulse', labelAr: 'نبض إيقاعي' },
  { id: 'slide_zoom', label: 'Slide Zoom', labelAr: 'زوم جانبي' },
  { id: 'rotate_cw', label: 'Rotate', labelAr: 'تدوير ناعم' },
  { id: 'rotate_360', label: '360° Spin', labelAr: 'دوران 360°' },
  { id: 'tilt_sway', label: 'Pendulum Sway', labelAr: 'تأرجح مائل' },
  { id: 'shake_beat', label: 'Beat Shake', labelAr: 'اهتزاز إيقاعي' },
  { id: 'ken_burns', label: 'Diagonal Sweep', labelAr: 'مسح قطري سينمائي' },
  { id: 'shatter_assemble', label: 'Shatter Assemble', labelAr: 'تجميع قطع متناثرة' },
];

export const TRANSITION_PRESETS = [
  { id: 'fade', label: 'Crossfade', labelAr: 'تلاشي ناعم' },
  { id: 'flash', label: 'Flash Cut', labelAr: 'وميض سريع' },
  { id: 'slide_left', label: 'Slide Cut', labelAr: 'انتقال منزلق' },
  { id: 'shatter', label: 'Shatter Pieces', labelAr: 'تجزيء وتناثر' },
  { id: 'spin_whip', label: 'Spin Whip', labelAr: 'التفاف سريع' },
  { id: 'zoom_burst', label: 'Zoom Burst', labelAr: 'انفجار زوم' },
  { id: 'split_curtain', label: 'Split Curtain', labelAr: 'انقسام ستارة' },
  { id: 'flip_card', label: '3D Card Flip', labelAr: 'قلب البطاقة' },
];

export const MOTION_SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5];

export const TEMPLATE_GRADIENTS = [
  { id: 'midnight', label: 'Midnight Gold', value: 'linear-gradient(135deg,#0f172a,#1e293b,#78350f)' },
  { id: 'neon', label: 'Neon Pop', value: 'linear-gradient(135deg,#1e1b4b,#7c3aed,#db2777)' },
  { id: 'emerald', label: 'Royal Emerald', value: 'linear-gradient(135deg,#022c22,#065f46,#ca8a04)' },
  { id: 'rose', label: 'Romantic Rose', value: 'linear-gradient(135deg,#4c0519,#9d174d,#f472b6)' },
  { id: 'ocean', label: 'Ocean Sky', value: 'linear-gradient(135deg,#082f49,#0369a1,#22d3ee)' },
  { id: 'sunset', label: 'Sunset Glow', value: 'linear-gradient(135deg,#431407,#9f1239,#f59e0b)' },
];

export const DEFAULT_PREVIEW_IMAGES_BY_SLUG = {
  'cinema-spotlight': ['/live-studios/night.webp', '/live-studios/modern.webp'],
  'beat-flash-reel': [
    '/creator-photos/music.webp',
    '/creator-photos/live.webp',
    '/creator-photos/gaming.webp',
    '/room-backgrounds/abstract.webp',
  ],
  'royal-gold-moment': ['/creator-photos/showcase-rewards.webp', '/creator-photos/competitions.webp'],
  'romantic-love-story': [
    '/creator-photos/crush.webp',
    '/room-backgrounds/softpink.webp',
    '/creator-photos/story.webp',
  ],
  'polaroid-memories': [
    '/creator-photos/daily.webp',
    '/creator-photos/cooking.webp',
    '/creator-photos/story.webp',
  ],
  'travel-postcards': [
    '/creator-photos/travel.webp',
    '/room-backgrounds/nature.webp',
    '/room-backgrounds/xnature.webp',
    '/room-backgrounds/xxnature.webp',
  ],
  'birthday-celebration': [
    '/creator-photos/funny.webp',
    '/creator-photos/music.webp',
    '/creator-photos/showcase-rewards.webp',
  ],
  'eid-royal-greeting': ['/room-backgrounds/stars.webp', '/creator-photos/showcase-rewards.webp'],
  'daily-quote-card': ['/live-studios/minimal.webp', '/room-backgrounds/dark.webp'],
  'magazine-cover-star': ['/live-studios/modern.webp', '/creator-photos/podcast.webp'],
  'brand-promo-showcase': [
    '/creator-photos/business.webp',
    '/creator-photos/podcast.webp',
    '/creator-photos/competitions.webp',
  ],
  'sunset-aesthetic-vibe': ['/room-backgrounds/xnature.webp', '/room-backgrounds/soft.webp'],
};

export const DEFAULT_PREVIEW_IMAGES_BY_CATEGORY = {
  trending: ['/creator-photos/music.webp', '/creator-photos/live.webp', '/creator-photos/gaming.webp'],
  cinema: ['/live-studios/night.webp', '/live-studios/modern.webp'],
  celebration: ['/creator-photos/funny.webp', '/creator-photos/showcase-rewards.webp'],
  love: ['/creator-photos/crush.webp', '/room-backgrounds/softpink.webp'],
  travel: ['/creator-photos/travel.webp', '/room-backgrounds/nature.webp', '/room-backgrounds/xnature.webp'],
  eid: ['/room-backgrounds/stars.webp', '/creator-photos/showcase-rewards.webp'],
  quote: ['/live-studios/minimal.webp', '/room-backgrounds/dark.webp'],
  magazine: ['/live-studios/modern.webp', '/creator-photos/podcast.webp'],
  promo: ['/creator-photos/business.webp', '/creator-photos/competitions.webp'],
  aesthetic: ['/room-backgrounds/xnature.webp', '/room-backgrounds/soft.webp'],
};

const FALLBACK_PREVIEW_IMAGES = [
  '/creator-photos/travel.webp',
  '/creator-photos/music.webp',
  '/live-studios/modern.webp',
  '/room-backgrounds/stars.webp',
];

export const ASPECT_RATIO_DIMENSIONS = {
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 720, height: 720 },
  '16:9': { width: 1280, height: 720 },
};

const VALID_MOTION_IDS = new Set(MOTION_PRESETS.map((m) => m.id));
const VALID_TRANSITION_IDS = new Set(TRANSITION_PRESETS.map((tr) => tr.id));
const VALID_FRAME_IDS = new Set(FRAME_STYLES.map((f) => f.id));

const VARIED_FILTER_POOL = ['vivid', 'warm', 'cool', 'dramatic', 'sunset', 'dreamy', 'mint', 'vintage'];
const VARIED_MOTION_POOL = [
  'ken_burns',
  'rotate_cw',
  'shatter_assemble',
  'rotate_360',
  'tilt_sway',
  'shake_beat',
  'zoom_out',
  'pulse',
];
const VARIED_TRANSITION_POOL = [
  'shatter',
  'spin_whip',
  'zoom_burst',
  'split_curtain',
  'flip_card',
  'flash',
  'slide_left',
  'fade',
];
const VARIED_SPEED_POOL = [1, 1.25, 1.5, 0.75, 1.25, 1.5, 1, 1.25];

export function clampMotionSpeed(value, fallback = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(2.5, Math.max(0.5, Math.round(n * 100) / 100));
}

export function getCurrentContestMonth(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTemplateDisplayTitle(template, isArabic = false) {
  if (!template) return '';
  if (isArabic) return template.title_ar || template.title || '';
  return template.title || template.title_ar || '';
}

export function getTemplateDisplayDescription(template, isArabic = false) {
  if (!template) return '';
  if (isArabic) return template.description_ar || template.description || '';
  return template.description || template.description_ar || '';
}

export function getLayerDefaultText(layer, isArabic = false) {
  if (!layer || typeof layer !== 'object') return '';
  if (isArabic) return String(layer.text ?? layer.text_en ?? '');
  return String(layer.text_en ?? layer.text ?? '');
}

export function getTemplatePreviewImages(template) {
  const fromRecipe = Array.isArray(template?.recipe?.preview_images)
    ? template.recipe.preview_images.filter((p) => typeof p === 'string' && p.startsWith('/'))
    : [];
  if (fromRecipe.length > 0) return fromRecipe;

  if (template?.slug && DEFAULT_PREVIEW_IMAGES_BY_SLUG[template.slug]) {
    return DEFAULT_PREVIEW_IMAGES_BY_SLUG[template.slug];
  }

  if (template?.preview_poster_url && typeof template.preview_poster_url === 'string') {
    const categoryList = DEFAULT_PREVIEW_IMAGES_BY_CATEGORY[template.category] || FALLBACK_PREVIEW_IMAGES;
    return [template.preview_poster_url, ...categoryList.filter((p) => p !== template.preview_poster_url)];
  }

  if (template?.category && DEFAULT_PREVIEW_IMAGES_BY_CATEGORY[template.category]) {
    return DEFAULT_PREVIEW_IMAGES_BY_CATEGORY[template.category];
  }

  return FALLBACK_PREVIEW_IMAGES;
}

export function normalizeTemplateRecipe(rawRecipe) {
  const recipe = rawRecipe && typeof rawRecipe === 'object' ? rawRecipe : {};
  const baseFilter = typeof recipe.filter_preset === 'string' ? recipe.filter_preset : 'none';
  const baseMotion = VALID_MOTION_IDS.has(recipe.motion) ? recipe.motion : 'zoom_in';
  const baseSpeed = clampMotionSpeed(recipe.motion_speed, 1);
  const baseTransition = VALID_TRANSITION_IDS.has(recipe.transition) ? recipe.transition : 'fade';

  const textLayers = Array.isArray(recipe.text_layers)
    ? recipe.text_layers
        .filter((l) => l && typeof l === 'object')
        .slice(0, 6)
        .map((l, idx) => ({
          id: String(l.id || `t${idx + 1}`),
          label: String(l.label || `Text ${idx + 1}`),
          label_ar: String(l.label_ar || l.label || `نص ${idx + 1}`),
          text: String(l.text ?? '').slice(0, 120),
          text_en: l.text_en != null ? String(l.text_en).slice(0, 120) : null,
          x: Math.min(0.95, Math.max(0.05, Number(l.x ?? 0.5))),
          y: Math.min(0.94, Math.max(0.06, Number(l.y ?? (idx === 0 ? 0.18 : 0.82)))),
          size: Math.min(0.11, Math.max(0.025, Number(l.size ?? 0.058))),
          color: typeof l.color === 'string' && l.color ? l.color : '#ffffff',
          stylePreset: typeof l.stylePreset === 'string' ? l.stylePreset : 'glass',
          start_sec: Math.max(0, Number(l.start_sec ?? 0)),
          end_sec: Math.max(0.5, Number(l.end_sec ?? 60)),
        }))
    : [];

  const previewImages = Array.isArray(recipe.preview_images)
    ? recipe.preview_images
        .filter((p) => typeof p === 'string' && p.startsWith('/'))
        .slice(0, 8)
    : [];

  const slots = Array.isArray(recipe.slots)
    ? recipe.slots
        .filter((s) => s && typeof s === 'object')
        .slice(0, 8)
        .map((s, idx) => ({
          index: Number.isInteger(Number(s.index)) ? Number(s.index) : idx,
          filter_preset: typeof s.filter_preset === 'string' ? s.filter_preset : baseFilter,
          motion: VALID_MOTION_IDS.has(s.motion) ? s.motion : baseMotion,
          motion_speed: clampMotionSpeed(s.motion_speed, baseSpeed),
          transition: VALID_TRANSITION_IDS.has(s.transition) ? s.transition : baseTransition,
        }))
    : [];

  return {
    gradient:
      typeof recipe.gradient === 'string' && recipe.gradient.includes('gradient')
        ? recipe.gradient
        : TEMPLATE_GRADIENTS[0].value,
    filter_preset: baseFilter,
    frame_style: VALID_FRAME_IDS.has(recipe.frame_style) ? recipe.frame_style : 'none',
    motion: baseMotion,
    motion_speed: baseSpeed,
    transition: baseTransition,
    default_audio_track_id: recipe.default_audio_track_id || null,
    preview_images: previewImages,
    slots,
    text_layers: textLayers,
  };
}

export function resolveSlotRecipe(recipe, slotIndex = 0) {
  const normalized = normalizeTemplateRecipe(recipe);
  const idx = Math.max(0, Number(slotIndex) || 0);
  const override =
    normalized.slots.find((s) => s.index === idx) ||
    normalized.slots[idx] ||
    null;

  return {
    index: idx,
    filter_preset: override?.filter_preset || normalized.filter_preset || 'none',
    motion: VALID_MOTION_IDS.has(override?.motion) ? override.motion : normalized.motion,
    motion_speed: clampMotionSpeed(override?.motion_speed ?? normalized.motion_speed, 1),
    transition: VALID_TRANSITION_IDS.has(override?.transition)
      ? override.transition
      : normalized.transition,
  };
}

export function buildVariedSlots(slotCount = 3, baseRecipe = {}) {
  const count = Math.min(8, Math.max(1, Number(slotCount) || 1));
  const offset = Math.floor(Math.random() * VARIED_MOTION_POOL.length);
  const result = [];
  for (let i = 0; i < count; i += 1) {
    result.push({
      index: i,
      filter_preset: VARIED_FILTER_POOL[(i + offset) % VARIED_FILTER_POOL.length],
      motion: VARIED_MOTION_POOL[(i + offset) % VARIED_MOTION_POOL.length],
      motion_speed: VARIED_SPEED_POOL[(i + offset) % VARIED_SPEED_POOL.length],
      transition:
        i === 0 && baseRecipe?.transition
          ? baseRecipe.transition
          : VARIED_TRANSITION_POOL[(i + offset) % VARIED_TRANSITION_POOL.length],
    });
  }
  return result;
}

export function normalizeTemplateRow(row) {
  if (!row || typeof row !== 'object' || !row.id) return null;
  const aspect = ['9:16', '1:1', '16:9'].includes(row.aspect_ratio) ? row.aspect_ratio : '9:16';
  const duration = Math.min(60, Math.max(4, Number(row.duration_sec) || 12));
  const slotCount = Math.min(8, Math.max(1, Number(row.slot_count) || 1));
  return {
    id: String(row.id),
    slug: row.slug || null,
    title: String(row.title || row.title_ar || 'Untitled Template'),
    title_ar: row.title_ar ? String(row.title_ar) : null,
    description: row.description ? String(row.description) : '',
    description_ar: row.description_ar ? String(row.description_ar) : '',
    category: String(row.category || 'trending'),
    aspect_ratio: aspect,
    duration_sec: duration,
    slot_count: slotCount,
    recipe: normalizeTemplateRecipe(row.recipe),
    preview_poster_url: row.preview_poster_url || null,
    preview_accent: row.preview_accent || row.recipe?.gradient || TEMPLATE_GRADIENTS[0].value,
    creator_id: row.creator_id || null,
    creator_name: row.creator_name || null,
    creator_avatar_url: row.creator_avatar_url || null,
    creator_verified: Boolean(row.creator_verified),
    is_official: Boolean(row.is_official),
    is_vip_only: Boolean(row.is_vip_only),
    is_featured: Boolean(row.is_featured),
    is_active: row.is_active !== false,
    visibility: row.visibility === 'public' ? 'public' : 'private',
    moderation_status: ['pending', 'approved', 'rejected'].includes(row.moderation_status)
      ? row.moderation_status
      : 'approved',
    moderation_note: row.moderation_note || null,
    contest_month: row.contest_month || getCurrentContestMonth(),
    usage_count: Number(row.usage_count || 0),
    unique_users_count: Number(row.unique_users_count || 0),
    created_at: row.created_at || null,
  };
}

export function validateCreateTemplatePayload(input) {
  const title = String(input?.title || '').trim();
  const titleAr = String(input?.title_ar || '').trim();
  if (!title && !titleAr) {
    return { valid: false, error: 'title_required' };
  }
  const duration = Math.min(60, Math.max(4, Number(input?.duration_sec) || 12));
  const slotCount = Math.min(8, Math.max(1, Number(input?.slot_count) || 1));
  const aspect = ['9:16', '1:1', '16:9'].includes(input?.aspect_ratio)
    ? input.aspect_ratio
    : '9:16';
  const visibility = input?.visibility === 'public' ? 'public' : 'private';
  const recipe = normalizeTemplateRecipe(input?.recipe);

  return {
    valid: true,
    payload: {
      title: title || titleAr,
      title_ar: titleAr || null,
      description: String(input?.description || '').trim(),
      description_ar: String(input?.description_ar || '').trim(),
      category: String(input?.category || 'trending'),
      aspect_ratio: aspect,
      duration_sec: duration,
      slot_count: slotCount,
      visibility,
      preview_accent: input?.preview_accent || recipe.gradient,
      recipe,
    },
  };
}

export async function listStudioTemplates({
  scope = 'discover',
  category = 'all',
  search = '',
  limit = 40,
} = {}) {
  const { data, error } = await supabase.rpc('list_studio_templates', {
    p_scope: scope,
    p_category: category,
    p_search: search || null,
    p_limit: limit,
  });
  if (error) throw error;
  const rows = Array.isArray(data) ? data : [];
  return rows.map(normalizeTemplateRow).filter(Boolean);
}

export async function getStudioTemplate(templateId) {
  if (!templateId) return null;
  const { data, error } = await supabase.rpc('get_studio_template', {
    p_template_id: templateId,
  });
  if (error) throw error;
  return normalizeTemplateRow(data);
}

export async function createUserStudioTemplate(input) {
  const checked = validateCreateTemplatePayload(input);
  if (!checked.valid) {
    return { success: false, error: checked.error };
  }
  const { data, error } = await supabase.rpc('create_user_studio_template', {
    p_payload: checked.payload,
  });
  if (error) throw error;
  return {
    ...data,
    template: data?.template ? normalizeTemplateRow(data.template) : null,
  };
}

export async function deleteUserStudioTemplate(templateId) {
  const { data, error } = await supabase.rpc('delete_user_studio_template', {
    p_template_id: templateId,
  });
  if (error) throw error;
  return data;
}

export async function recordTemplateUsage(templateId, postId = null) {
  if (!templateId) return { success: false };
  const numericPostId = postId != null && Number.isFinite(Number(postId)) ? Number(postId) : null;
  const { data, error } = await supabase.rpc('record_template_usage', {
    p_template_id: templateId,
    p_post_id: numericPostId,
  });
  if (error) {
    console.warn('[studioTemplates] recordTemplateUsage warning:', error.message || error);
    return { success: false, error: error.message };
  }
  if (numericPostId && data?.success) {
    badgeCache.delete(numericPostId);
  }
  return data;
}

export async function getMonthlyTemplateContestLeaderboard(month = null, limit = 20) {
  const { data, error } = await supabase.rpc('get_monthly_template_contest_leaderboard', {
    p_month: month || getCurrentContestMonth(),
    p_limit: limit,
  });
  if (error) throw error;
  return {
    month: data?.month || month || getCurrentContestMonth(),
    entries: Array.isArray(data?.entries) ? data.entries : [],
  };
}

export async function adminListStudioTemplates(status = 'all', limit = 100) {
  const { data, error } = await supabase.rpc('admin_list_studio_templates', {
    p_status: status,
    p_limit: limit,
  });
  if (error) throw error;
  return {
    success: Boolean(data?.success),
    items: (Array.isArray(data?.items) ? data.items : []).map(normalizeTemplateRow).filter(Boolean),
  };
}

export async function adminReviewStudioTemplate(templateId, decision, note = '') {
  const { data, error } = await supabase.rpc('admin_review_studio_template', {
    p_template_id: templateId,
    p_decision: decision,
    p_note: note || null,
  });
  if (error) throw error;
  return data;
}

export async function adminUpdateStudioTemplate(templateId, patch = {}) {
  const { data, error } = await supabase.rpc('admin_update_studio_template', {
    p_template_id: templateId,
    p_is_vip_only: typeof patch.is_vip_only === 'boolean' ? patch.is_vip_only : null,
    p_is_featured: typeof patch.is_featured === 'boolean' ? patch.is_featured : null,
    p_is_active: typeof patch.is_active === 'boolean' ? patch.is_active : null,
  });
  if (error) throw error;
  return data;
}

// Micro-batched, cached lookup for PostCard "Use This Template" badges (25ms coalescing window)
const badgeCache = new Map();
const pendingPostIds = new Set();
const pendingResolvers = new Map();
let batchTimer = null;

async function flushBadgeBatch() {
  batchTimer = null;
  const ids = Array.from(pendingPostIds);
  pendingPostIds.clear();
  if (!ids.length) return;

  const byId = new Map();
  try {
    const { data, error } = await supabase.rpc('get_post_template_badges', {
      p_post_ids: ids,
    });
    if (!error && Array.isArray(data)) {
      for (const item of data) {
        const pid = Number(item?.post_id);
        if (pid) byId.set(pid, item);
      }
    }
  } catch {
    // Non-blocking badge fetch; resolve null on transient error
  }

  for (const id of ids) {
    const value = byId.get(id) || null;
    badgeCache.set(id, value);
    const list = pendingResolvers.get(id) || [];
    pendingResolvers.delete(id);
    for (const resolve of list) {
      resolve(value);
    }
  }
}

export function getPostTemplateBadge(postId) {
  const id = Number(postId);
  if (!Number.isFinite(id) || id <= 0) return Promise.resolve(null);
  if (badgeCache.has(id)) return Promise.resolve(badgeCache.get(id));

  return new Promise((resolve) => {
    const list = pendingResolvers.get(id) || [];
    list.push(resolve);
    pendingResolvers.set(id, list);
    pendingPostIds.add(id);
    if (!batchTimer) {
      batchTimer = setTimeout(() => {
        void flushBadgeBatch();
      }, 25);
    }
  });
}

export function clearPostTemplateBadgeCache() {
  badgeCache.clear();
}
