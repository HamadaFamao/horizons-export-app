export const EVENT_CATEGORIES = [
  {
    id: 'voice_room',
    labelEn: 'Voice Room',
    labelAr: 'غرفة صوتية',
    glow: 'from-violet-600 via-indigo-600 to-cyan-500',
    badgeClass: 'bg-violet-500/90 text-white border-violet-300/50',
    ringClass: 'ring-violet-400/35',
    chipActive: 'bg-violet-600 text-white border-violet-600 shadow-sm shadow-violet-500/30',
    chipIdle: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100 dark:bg-violet-950/40 dark:text-violet-200 dark:border-violet-800',
    ambientHex: '#7c3aed',
  },
  {
    id: 'live_stream',
    labelEn: 'Live Stream',
    labelAr: 'بث مباشر',
    glow: 'from-rose-600 via-pink-600 to-orange-500',
    badgeClass: 'bg-rose-500/90 text-white border-rose-300/50',
    ringClass: 'ring-rose-400/35',
    chipActive: 'bg-rose-600 text-white border-rose-600 shadow-sm shadow-rose-500/30',
    chipIdle: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800',
    ambientHex: '#e11d48',
  },
  {
    id: 'video_episode',
    labelEn: 'Video Episode',
    labelAr: 'حلقة فيديو',
    glow: 'from-amber-500 via-orange-500 to-yellow-400',
    badgeClass: 'bg-amber-500/95 text-slate-950 border-amber-200/60',
    ringClass: 'ring-amber-400/35',
    chipActive: 'bg-amber-500 text-slate-950 border-amber-500 shadow-sm shadow-amber-500/30',
    chipIdle: 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800',
    ambientHex: '#d97706',
  },
];

export const EVENT_CATEGORY_MAP = Object.fromEntries(EVENT_CATEGORIES.map((c) => [c.id, c]));

export function getEventCategoryMeta(categoryId) {
  return EVENT_CATEGORY_MAP[categoryId] || EVENT_CATEGORIES[0];
}

export const EVENT_FORMATS = [
  {
    id: 'card',
    labelEn: 'Interactive Card',
    labelAr: 'كارت فعالية تفاعلي',
    descEn: 'Appears in the main showcase grid and category discovery.',
    descAr: 'يظهر في شبكة الفعاليات الرئيسية وتبويبات الاكتشاف.',
    ratio: '4:5 / 1:1',
    defaultDailyCoins: 500,
    aspectClass: 'aspect-[4/5]',
  },
  {
    id: 'card_strip',
    labelEn: 'Interactive Card Strip',
    labelAr: 'شريط كروت تفاعلي',
    descEn: 'Swipeable horizontal showcase of 2–6 nights or episodes.',
    descAr: 'شريط أفقي قابل للسحب لعرض 2 إلى 6 ليالٍ أو حلقات.',
    ratio: '4:5 (×2–6 cards)',
    defaultDailyCoins: 1500,
    aspectClass: 'aspect-[4/5]',
  },
  {
    id: 'hero_banner',
    labelEn: 'Hero Wide Banner',
    labelAr: 'بانر عريض في الصدارة',
    descEn: 'Featured cinematic wide ribbon carousel at the top of Events.',
    descAr: 'بانر سينمائي عريض (702×220) أعلى صفحة الفعاليات.',
    ratio: '702×220 px',
    defaultDailyCoins: 2500,
    aspectClass: 'aspect-[702/220]',
  },
];

export const EVENT_FORMAT_MAP = Object.fromEntries(EVENT_FORMATS.map((f) => [f.id, f]));

export const EVENT_LAYOUT_PRESETS = [
  {
    id: 'spotlight_split',
    labelEn: 'Spotlight Split',
    labelAr: 'توزيع متوازن',
    descEn: 'Portrait spotlight on one side, bold headline on the other.',
    descAr: 'صورة المضيف بإضاءة محيطية مع العنوان في الجهة المقابلة.',
  },
  {
    id: 'center_premiere',
    labelEn: 'Center Premiere',
    labelAr: 'عرض مركزي',
    descEn: 'Symmetrical cinema-stage headline with centered glow.',
    descAr: 'تصميم سينمائي متماثل مع عنوان مركزي بارز.',
  },
  {
    id: 'magazine_ribbon',
    labelEn: 'Magazine Ribbon',
    labelAr: 'شريط عصري',
    descEn: 'Editorial diagonal stripe with crisp framed host portrait.',
    descAr: 'خط مائل تحريري أنيق مع إطار بارز لصورة المضيف.',
  },
  {
    id: 'host_duet',
    labelEn: 'Host × Guest Duet',
    labelAr: 'ثنائي المضيف والضيف',
    descEn: 'Dual overlapping portrait medallions for collaborations.',
    descAr: 'إطار مزدوج للمضيف والضيف مثالي للحلقات والحوارات.',
  },
];

export const EVENT_FONT_OPTIONS = [
  { id: 'Cairo', labelEn: 'Cairo (Bold Modern)', labelAr: 'القاهرة (عصري عريض)' },
  { id: 'Tajawal', labelEn: 'Tajawal (Clean)', labelAr: 'تجوال (واضح وأنيق)' },
  { id: 'Changa', labelEn: 'Changa (Geometric)', labelAr: 'شانجا (هندسي قوي)' },
  { id: 'Amiri', labelEn: 'Amiri (Classic)', labelAr: 'أميري (كلاسيكي فاخر)' },
  { id: 'Outfit', labelEn: 'Outfit (Studio)', labelAr: 'Outfit (لاتيني عصري)' },
];

export const EVENT_TITLE_SIZES = [
  { id: 'sm', labelEn: 'S', labelAr: 'صغير' },
  { id: 'md', labelEn: 'M', labelAr: 'وسط' },
  { id: 'lg', labelEn: 'L', labelAr: 'كبير' },
];

export const EVENT_TEXT_COLORS = [
  { hex: '#ffffff', label: 'White' },
  { hex: '#fde68a', label: 'Gold' },
  { hex: '#a5f3fc', label: 'Cyan' },
  { hex: '#fecdd3', label: 'Rose' },
  { hex: '#0f172a', label: 'Ink' },
];

export const EVENT_ACCENT_COLORS = [
  { hex: '#38bdf8', label: 'Sky' },
  { hex: '#fb7185', label: 'Coral' },
  { hex: '#fbbf24', label: 'Amber' },
  { hex: '#a78bfa', label: 'Violet' },
  { hex: '#34d399', label: 'Emerald' },
];

export const EVENT_TEXT_POSITIONS = [
  { id: 'top', labelEn: 'Top', labelAr: 'أعلى' },
  { id: 'center', labelEn: 'Center', labelAr: 'وسط' },
  { id: 'bottom', labelEn: 'Bottom', labelAr: 'أسفل' },
];

const LOCAL_AI_VARIANTS = [
  { template_id: 'neon_stage', layout_preset: 'spotlight_split', font_family: 'Cairo', title_size: 'lg', text_color: '#ffffff', accent_color: '#38bdf8', headline_align: 'start', text_position: 'center', visual_style: 'spotlight_beams' },
  { template_id: 'royal_gala', layout_preset: 'center_premiere', font_family: 'Amiri', title_size: 'lg', text_color: '#fde68a', accent_color: '#fbbf24', headline_align: 'center', text_position: 'center', visual_style: 'cinema_frame' },
  { template_id: 'arena_clash', layout_preset: 'magazine_ribbon', font_family: 'Changa', title_size: 'lg', text_color: '#ffffff', accent_color: '#fb7185', headline_align: 'start', text_position: 'bottom', visual_style: 'geometric_grid' },
  { template_id: 'golden_premiere', layout_preset: 'spotlight_split', font_family: 'Tajawal', title_size: 'md', text_color: '#fde68a', accent_color: '#fbbf24', headline_align: 'start', text_position: 'center', visual_style: 'cinema_frame' },
  { template_id: 'velvet_voice', layout_preset: 'host_duet', font_family: 'Cairo', title_size: 'md', text_color: '#a5f3fc', accent_color: '#a78bfa', headline_align: 'start', text_position: 'bottom', visual_style: 'glow_waves' },
  { template_id: 'clean_editorial', layout_preset: 'magazine_ribbon', font_family: 'Outfit', title_size: 'lg', text_color: '#fecdd3', accent_color: '#34d399', headline_align: 'center', text_position: 'center', visual_style: 'geometric_grid' },
];

export function buildLocalAiEventDesign(input = {}) {
  const seed = Math.max(0, Math.floor(Number(input.variant_seed || 0)));
  const isAr = String(input.event_language || 'en').toLowerCase().startsWith('ar');
  let pick = LOCAL_AI_VARIANTS[seed % LOCAL_AI_VARIANTS.length];
  if (input.current_template_id && pick.template_id === input.current_template_id) {
    pick = LOCAL_AI_VARIANTS[(seed + 1) % LOCAL_AI_VARIANTS.length];
  }
  return {
    ...pick,
    layout_preset: input.has_guest && seed % 2 === 1 ? 'host_duet' : pick.layout_preset,
    suggested_subtitle: isAr
      ? 'انضم الآن وشاركنا أجمل اللحظات المباشرة'
      : 'Join live guests, surprises & real-time moments',
    source: 'heuristic',
  };
}

/**
 * Fair same-day rotation:
 * - live_now events stay at the very front (shuffled among themselves)
 * - upcoming events are grouped by local calendar day (YYYY-MM-DD ascending)
 * - within each day bucket, Fisher-Yates shuffle ensures every concurrent
 *   event gets fair top exposure on every visit or reload.
 */
export function fairRotateEventsByDay(items = []) {
  if (!Array.isArray(items) || items.length <= 1) return Array.isArray(items) ? items : [];
  const buckets = new Map();

  for (const item of items) {
    let key = '9999-99-99';
    if (item?.status === 'live_now') {
      key = '0000-00-00';
    } else if (item?.starts_at) {
      const d = new Date(item.starts_at);
      if (!Number.isNaN(d.getTime())) {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        key = `${y}-${m}-${day}`;
      }
    }
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(item);
  }

  const orderedKeys = [...buckets.keys()].sort();
  const result = [];
  for (const key of orderedKeys) {
    const arr = [...buckets.get(key)];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    result.push(...arr);
  }
  return result;
}

export const EVENT_TEMPLATES = [
  {
    id: 'neon_stage',
    labelEn: 'Neon Stage',
    labelAr: 'مسرح نيون',
    descEn: 'Electric night-show energy for live streams and parties.',
    descAr: 'طاقة سهرات ليلية للبث المباشر والحفلات.',
    bgClass: 'bg-gradient-to-br from-[#0f0c29] via-[#302b63] to-[#ff2d75]',
    orbOne: 'bg-fuchsia-500/45',
    orbTwo: 'bg-cyan-400/35',
    accentText: 'text-cyan-200',
    titleText: 'text-white',
    subtitleText: 'text-white/85',
    chipBg: 'bg-white/15 border-white/25 text-white',
    patternStyle: {
      backgroundImage: 'radial-gradient(rgba(255,255,255,0.16) 1px, transparent 1px)',
      backgroundSize: '20px 20px',
    },
    previewSwatch: 'linear-gradient(135deg, #0f0c29 0%, #302b63 55%, #ff2d75 100%)',
  },
  {
    id: 'velvet_voice',
    labelEn: 'Velvet Voice',
    labelAr: 'مخمل الصوت',
    descEn: 'Warm lounge lighting crafted for voice rooms & talks.',
    descAr: 'إضاءة دافئة مصممة للغرف الصوتية والوناسة.',
    bgClass: 'bg-gradient-to-br from-[#1b1035] via-[#3b1d6e] to-[#0e7490]',
    orbOne: 'bg-violet-400/45',
    orbTwo: 'bg-sky-300/35',
    accentText: 'text-violet-200',
    titleText: 'text-white',
    subtitleText: 'text-violet-50/85',
    chipBg: 'bg-violet-950/50 border-violet-300/30 text-violet-100',
    patternStyle: {
      backgroundImage: 'radial-gradient(circle at 80% 20%, rgba(167,139,250,0.32), transparent 45%)',
    },
    previewSwatch: 'linear-gradient(135deg, #1b1035 0%, #3b1d6e 52%, #0e7490 100%)',
  },
  {
    id: 'golden_premiere',
    labelEn: 'Golden Premiere',
    labelAr: 'عرض ذهبي أول',
    descEn: 'Cinema spotlight built for video episodes & podcasts.',
    descAr: 'أجواء سينمائية فاخرة لحلقات الفيديو والبودكاست.',
    bgClass: 'bg-gradient-to-br from-[#18120c] via-[#3f2a14] to-[#b45309]',
    orbOne: 'bg-amber-400/40',
    orbTwo: 'bg-yellow-200/25',
    accentText: 'text-amber-200',
    titleText: 'text-amber-50',
    subtitleText: 'text-amber-100/85',
    chipBg: 'bg-amber-950/60 border-amber-300/35 text-amber-100',
    patternStyle: {
      backgroundImage: 'linear-gradient(120deg, rgba(251,191,36,0.14) 0%, transparent 45%, rgba(251,191,36,0.08) 100%)',
    },
    previewSwatch: 'linear-gradient(135deg, #18120c 0%, #3f2a14 55%, #b45309 100%)',
  },
  {
    id: 'arena_clash',
    labelEn: 'Arena Clash',
    labelAr: 'ساحة التحدي',
    descEn: 'High-contrast versus glow for PK nights and contests.',
    descAr: 'تباين حاد مثالي لتحديات PK والمسابقات الحماسية.',
    bgClass: 'bg-gradient-to-br from-[#1e0a1e] via-[#7f1d1d] to-[#1d4ed8]',
    orbOne: 'bg-orange-500/45',
    orbTwo: 'bg-blue-400/40',
    accentText: 'text-orange-200',
    titleText: 'text-white',
    subtitleText: 'text-white/85',
    chipBg: 'bg-black/35 border-white/25 text-white',
    patternStyle: {
      backgroundImage: 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.05) 0, rgba(255,255,255,0.05) 2px, transparent 2px, transparent 14px)',
    },
    previewSwatch: 'linear-gradient(135deg, #1e0a1e 0%, #7f1d1d 48%, #1d4ed8 100%)',
  },
  {
    id: 'royal_gala',
    labelEn: 'Royal Gala',
    labelAr: 'أمسية ملكية',
    descEn: 'Emerald and champagne elegance for family celebrations.',
    descAr: 'أناقة الزمرد والذهب لحفلات العائلات والمناسبات الخاصة.',
    bgClass: 'bg-gradient-to-br from-[#06221e] via-[#065f46] to-[#a16207]',
    orbOne: 'bg-emerald-300/35',
    orbTwo: 'bg-amber-300/35',
    accentText: 'text-emerald-200',
    titleText: 'text-white',
    subtitleText: 'text-emerald-50/85',
    chipBg: 'bg-emerald-950/55 border-amber-300/35 text-amber-100',
    patternStyle: {
      backgroundImage: 'radial-gradient(rgba(253,230,138,0.18) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    },
    previewSwatch: 'linear-gradient(135deg, #06221e 0%, #065f46 55%, #a16207 100%)',
  },
  {
    id: 'clean_editorial',
    labelEn: 'Clean Editorial',
    labelAr: 'تصميم تحريري أنيق',
    descEn: 'Crisp studio palette for interviews, culture & learning.',
    descAr: 'ألوان استوديو هادئة للحوارات والثقافة والمحتوى المعرفي.',
    bgClass: 'bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#334155]',
    orbOne: 'bg-teal-400/30',
    orbTwo: 'bg-sky-400/25',
    accentText: 'text-teal-200',
    titleText: 'text-white',
    subtitleText: 'text-slate-200',
    chipBg: 'bg-white/10 border-white/20 text-slate-100',
    patternStyle: {
      backgroundImage: 'linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)',
      backgroundSize: '28px 28px',
    },
    previewSwatch: 'linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #334155 100%)',
  },
];

export const EVENT_TEMPLATE_MAP = Object.fromEntries(EVENT_TEMPLATES.map((t) => [t.id, t]));

export function getEventTemplateMeta(templateId) {
  return EVENT_TEMPLATE_MAP[templateId] || EVENT_TEMPLATES[0];
}

export const EVENT_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية (Arabic)' },
  { code: 'tr', label: 'Türkçe (Turkish)' },
  { code: 'fr', label: 'Français (French)' },
  { code: 'es', label: 'Español (Spanish)' },
  { code: 'de', label: 'Deutsch (German)' },
  { code: 'ur', label: 'اردو (Urdu)' },
  { code: 'fa', label: 'فارسی (Persian)' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'id', label: 'Bahasa Indonesia' },
  { code: 'ms', label: 'Bahasa Melayu' },
  { code: 'ru', label: 'Русский (Russian)' },
  { code: 'pt', label: 'Português (Portuguese)' },
  { code: 'it', label: 'Italiano (Italian)' },
  { code: 'nl', label: 'Nederlands (Dutch)' },
  { code: 'pl', label: 'Polski (Polish)' },
  { code: 'nb', label: 'Norsk (Norwegian)' },
  { code: 'vi', label: 'Tiếng Việt (Vietnamese)' },
  { code: 'zh', label: '中文 (Chinese)' },
  { code: 'ja', label: '日本語 (Japanese)' },
  { code: 'ko', label: '한국어 (Korean)' },
];

export const EVENT_DURATION_OPTIONS = [1, 3, 7];

export function formatEventCountdown(startsAt, nowMs = Date.now(), isAr = false, status = 'approved') {
  if (status === 'live_now') {
    return { isLive: true, label: isAr ? 'مباشر الآن' : 'LIVE NOW', parts: null };
  }
  const targetMs = Date.parse(startsAt || '');
  if (!Number.isFinite(targetMs)) {
    return { isLive: false, label: isAr ? 'قريباً' : 'Upcoming', parts: null };
  }
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) {
    if (diffSec > -2 * 3600) {
      return { isLive: false, label: isAr ? 'يبدأ الآن' : 'Starting now', parts: null };
    }
    return { isLive: false, label: isAr ? 'جارٍ أو انتهى' : 'In progress', parts: null };
  }
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.max(0, Math.floor((diffSec % 3600) / 60));
  const secs = Math.max(0, diffSec % 60);
  const pad = (n) => String(n).padStart(2, '0');

  if (days > 0) {
    return {
      isLive: false,
      label: isAr ? `بعد ${days} ي ${hours} س` : `In ${days}d ${hours}h`,
      parts: { d: pad(days), h: pad(hours), m: pad(mins), s: pad(secs) },
    };
  }
  if (hours > 0) {
    return {
      isLive: false,
      label: isAr ? `بعد ${hours} س ${mins} د` : `In ${hours}h ${mins}m`,
      parts: { d: '00', h: pad(hours), m: pad(mins), s: pad(secs) },
    };
  }
  return {
    isLive: false,
    label: isAr ? `بعد ${Math.max(1, mins)} د` : `In ${Math.max(1, mins)}m`,
    parts: { d: '00', h: '00', m: pad(mins), s: pad(secs) },
  };
}

export function resolveEventDestination(event) {
  if (!event) return { href: '/events', external: false };
  if (event.target_type === 'voice_room' && event.target_room_id) {
    return { href: `/rooms/${event.target_room_id}`, external: false };
  }
  if (event.target_type === 'live_stream') {
    if (event.target_broadcast_id) {
      return { href: `/live/${event.target_broadcast_id}`, external: false };
    }
    return { href: '/live', external: false };
  }
  if (event.target_type === 'post' && event.target_post_id) {
    return { href: `/post/${event.target_post_id}`, external: false };
  }
  if (event.target_type === 'external_url' && event.target_url) {
    const clean = String(event.target_url).trim();
    if (/^https?:\/\//i.test(clean)) {
      return { href: clean, external: true };
    }
    if (clean.startsWith('/')) {
      return { href: clean, external: false };
    }
  }
  if (event.creator_user_id) {
    return { href: `/user/${event.creator_user_id}`, external: false };
  }
  return { href: '/events', external: false };
}

export function computeEventTotalCoins(displayFormat, durationDays, settings = null) {
  const days = Math.max(1, Number(durationDays || 1));
  const daily =
    displayFormat === 'hero_banner'
      ? Number(settings?.hero_banner_daily_coins ?? 2500)
      : displayFormat === 'card_strip'
        ? Number(settings?.card_strip_daily_coins ?? 1500)
        : Number(settings?.card_daily_coins ?? 500);
  return Math.max(0, Math.round(daily * days));
}
