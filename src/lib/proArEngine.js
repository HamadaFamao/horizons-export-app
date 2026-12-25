/**
 * FAMO Pro AR Studio Engine — Provider-Agnostic Architecture
 * Primary driver: DeepAR Web SDK (v5.6.22) + @deepar/beauty (v1.1.0-beta)
 *   - GPU 3D Face Mesh, Beauty/Makeup, Sculpting, 3D PBR Accessories, GPU Backgrounds
 * Secondary adapter: Snap Camera Kit Web (ready for head-to-head comparison once approved)
 *
 * Activation env vars:
 *   VITE_DEEPAR_LICENSE_KEY  — DeepAR Web SDK license key bound to getfamo.com
 *   VITE_PRO_AR_PROVIDER     — 'deepar' | 'snap' (defaults to 'deepar' when key is set)
 *   VITE_PRO_AR_ENABLED      — optional '1' override to expose Pro AR UI during local testing
 */

export const DEEPAR_CDN_ROOT = 'https://cdn.jsdelivr.net/npm/deepar@5.6.22/';
export const DEEPAR_BEAUTY_CDN_ROOT = 'https://cdn.jsdelivr.net/npm/@deepar/beauty@1.1.0-beta/dist/';
export const DEEPAR_QUICKSTART_EFFECTS_ROOT =
  'https://cdn.jsdelivr.net/gh/DeepARSDK/quickstart-web-js-npm@main/public/effects/';

export function getDeepArLicenseKey() {
  return String(import.meta.env?.VITE_DEEPAR_LICENSE_KEY || '').trim();
}

export function getSnapCameraKitApiToken() {
  return String(import.meta.env?.VITE_SNAP_CAMERA_KIT_API_TOKEN || '').trim();
}

export function getSnapLensGroupIds() {
  return String(import.meta.env?.VITE_SNAP_LENS_GROUP_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

export function isSnapCameraKitConfigured() {
  return Boolean(getSnapCameraKitApiToken() && getSnapLensGroupIds().length > 0);
}

export function getActiveArProvider() {
  const configured = String(import.meta.env?.VITE_PRO_AR_PROVIDER || '').trim().toLowerCase();
  if (configured === 'snap' || configured === 'deepar') return configured;
  if (getDeepArLicenseKey()) return 'deepar';
  if (isSnapCameraKitConfigured()) return 'snap';
  return 'none';
}

export function isProArStudioEnabled() {
  return Boolean(
    getDeepArLicenseKey() ||
      isSnapCameraKitConfigured() ||
      import.meta.env?.VITE_PRO_AR_ENABLED === '1'
  );
}

export function hexToRgba(hex, alpha = 255) {
  const cleaned = String(hex || '').trim().replace(/^#/, '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return { r: 200, g: 62, b: 91, a: Math.max(0, Math.min(255, Math.round(alpha))) };
  }
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
    a: Math.max(0, Math.min(255, Math.round(alpha))),
  };
}

/**
 * Per-element Beauty & Makeup control schema (mapped directly to @deepar/beauty parameters).
 */
export const PRO_BEAUTY_SCHEMA = {
  skin: {
    smoothing: { min: 0, max: 100, default: 0 },
    foundationAmount: { min: 0, max: 100, default: 0 },
    foundationTone: { type: 'template', default: 'light3' },
  },
  sculpt: {
    faceShape: { min: -60, max: 80, default: 0 },
    jawlineShape: { min: -60, max: 80, default: 0 },
    noseSize: { min: -60, max: 60, default: 0 },
    eyeSize: { min: -40, max: 80, default: 0 },
    lipFullness: { min: -40, max: 80, default: 0 },
    eyebrowsThickness: { min: -60, max: 60, default: 0 },
    eyebrowsHeight: { min: -60, max: 60, default: 0 },
  },
  lips: {
    lipstickEnabled: { type: 'boolean', default: false },
    shade: { type: 'template', default: 'matteNude' },
    amount: { min: 0, max: 100, default: 65 },
    glossEnabled: { type: 'boolean', default: false },
    gloss: { type: 'template', default: 'basic' },
    glossAmount: { min: 0, max: 100, default: 50 },
  },
  eyes: {
    eyeshadowEnabled: { type: 'boolean', default: false },
    eyeshadowLook: { type: 'template', default: 'basic' },
    eyeshadowColor: { type: 'hex', default: '#6d4c41' },
    eyelinerEnabled: { type: 'boolean', default: false },
    eyelinerLook: { type: 'template', default: 'wingEyes' },
    eyelashesEnabled: { type: 'boolean', default: false },
    eyelashesLook: { type: 'template', default: 'normal2' },
    eyeColorEnabled: { type: 'boolean', default: false },
    eyeColor: { type: 'hex', default: '#4e7a5b' },
  },
  cheeks: {
    blushIntensity: { min: 0, max: 100, default: 0 },
    blushColor: { type: 'hex', default: '#e28482' },
    blushArea: { type: 'template', default: 'oval' },
    contourIntensity: { min: 0, max: 100, default: 0 },
    contourShade: { type: 'template', default: 'shade2' },
    highlighterIntensity: { min: 0, max: 100, default: 0 },
    highlighterColor: { type: 'hex', default: '#f7e5db' },
    cheekGlitter: { type: 'boolean', default: false },
  },
};

export const PRO_FOUNDATION_TONES = [
  { id: 'light1', hex: '#fff9e8', label: 'Fair 1', labelAr: 'فاتح 1' },
  { id: 'light3', hex: '#e5b7aa', label: 'Light Rosy', labelAr: 'فاتح وردي' },
  { id: 'light6', hex: '#f7d39e', label: 'Warm Light', labelAr: 'فاتح دافئ' },
  { id: 'medium1', hex: '#dbb593', label: 'Medium 1', labelAr: 'متوسط 1' },
  { id: 'medium4', hex: '#c68259', label: 'Warm Medium', labelAr: 'متوسط دافئ' },
  { id: 'dark1', hex: '#a3755b', label: 'Deep 1', labelAr: 'داكن 1' },
  { id: 'dark3', hex: '#664426', label: 'Deep Rich', labelAr: 'داكن غني' },
];

export const PRO_LIPSTICK_SHADES = [
  { id: 'matteNude', hex: '#c38b7d', label: 'Matte Nude', labelAr: 'نيود مطفي' },
  { id: 'softPink', hex: '#e598aa', label: 'Soft Pink', labelAr: 'وردي ناعم' },
  { id: 'mattePink', hex: '#d46a88', label: 'Matte Pink', labelAr: 'وردي مطفي' },
  { id: 'criminallyCoral', hex: '#e36e5d', label: 'Coral', labelAr: 'مرجاني' },
  { id: 'matteRed', hex: '#c5283d', label: 'Matte Red', labelAr: 'أحمر مطفي' },
  { id: 'rubyRedRouge', hex: '#9e1930', label: 'Ruby Red', labelAr: 'أحمر ياقوتي' },
  { id: 'matteDarkRed', hex: '#731426', label: 'Dark Red', labelAr: 'أحمر داكن' },
  { id: 'cherryCharm', hex: '#9c2246', label: 'Cherry', labelAr: 'كرزي' },
  { id: 'caramel', hex: '#a96b53', label: 'Caramel', labelAr: 'كراميل' },
  { id: 'midnightPlum', hex: '#5f264a', label: 'Plum', labelAr: 'برقوقي' },
];

export const PRO_LIPGLOSS_TEMPLATES = [
  { id: 'basic', label: 'Clear Gloss', labelAr: 'لمعة صافية' },
  { id: 'cristalFrost', label: 'Crystal Frost', labelAr: 'كريستال' },
  { id: 'goldenHourglass', label: 'Golden Glow', labelAr: 'لمعة ذهبية' },
  { id: 'pinkDiamondSparkle', label: 'Pink Diamond', labelAr: 'ألماس وردي' },
];

export const PRO_EYELINER_LOOKS = [
  { id: 'basic', label: 'Basic', labelAr: 'كلاسيك' },
  { id: 'smooth', label: 'Smooth', labelAr: 'ناعم' },
  { id: 'wingEyes', label: 'Winged', labelAr: 'مجنح' },
  { id: 'drama', label: 'Drama', labelAr: 'درامي' },
  { id: 'vivid', label: 'Vivid', labelAr: 'واضح' },
];

export const PRO_EYESHADOW_LOOKS = [
  { id: 'basic', label: 'Soft', labelAr: 'ناعم' },
  { id: 'cateye', label: 'Cat Eye', labelAr: 'عين القطة' },
  { id: 'smokey', label: 'Smokey', labelAr: 'سموكي' },
  { id: 'winged', label: 'Winged', labelAr: 'مجنح' },
];

export const PRO_EYELASH_LOOKS = [
  { id: 'subtle1', label: 'Subtle', labelAr: 'خفيف' },
  { id: 'normal2', label: 'Natural', labelAr: 'طبيعي' },
  { id: 'cateye2', label: 'Cat Eye', labelAr: 'مسحوب' },
  { id: 'long', label: 'Long', labelAr: 'طويل' },
  { id: 'dense3', label: 'Volume', labelAr: 'كثيف' },
  { id: 'kardashian', label: 'Glam', labelAr: 'فخم' },
];

export const PRO_EYE_COLORS = [
  { id: 'hazel', hex: '#7a5c3a', label: 'Hazel', labelAr: 'عسلي' },
  { id: 'emerald', hex: '#3d7a5a', label: 'Emerald', labelAr: 'زمردي' },
  { id: 'ocean', hex: '#356f99', label: 'Ocean Blue', labelAr: 'أزرق محيطي' },
  { id: 'amber', hex: '#b88639', label: 'Honey Amber', labelAr: 'كهرماني' },
  { id: 'gray', hex: '#6e7c85', label: 'Misty Gray', labelAr: 'رمادي ضبابي' },
  { id: 'violet', hex: '#6c5699', label: 'Royal Violet', labelAr: 'بنفسجي ملكي' },
];

export const PRO_BLUSH_COLORS = [
  { id: 'light', hex: '#e8a082', label: 'Peach', labelAr: 'خوخي' },
  { id: 'lightRed', hex: '#e28482', label: 'Rosy', labelAr: 'وردي' },
  { id: 'red', hex: '#c6727c', label: 'Berry', labelAr: 'توتي' },
  { id: 'dark', hex: '#ba776d', label: 'Terracotta', labelAr: 'دافئ' },
];

export const PRO_BLUSH_SHAPES = [
  { id: 'oval', label: 'Oval', labelAr: 'بيضاوي' },
  { id: 'round', label: 'Round', labelAr: 'دائري' },
  { id: 'heart', label: 'Heart', labelAr: 'قلب' },
  { id: 'long', label: 'Sculpted', labelAr: 'مسحوب' },
];

export const PRO_CONTOUR_SHADES = [
  { id: 'shade1', hex: '#cc9e6d', label: 'Light', labelAr: 'فاتح' },
  { id: 'shade2', hex: '#937260', label: 'Soft', labelAr: 'ناعم' },
  { id: 'shade3', hex: '#a37768', label: 'Warm', labelAr: 'دافئ' },
  { id: 'shade4', hex: '#916044', label: 'Medium', labelAr: 'متوسط' },
  { id: 'shade5', hex: '#6d4c38', label: 'Deep', labelAr: 'داكن' },
];

export const PRO_ACCESSORY_CATEGORIES = [
  { id: 'all', icon: '✨', label: 'All', labelAr: 'الكل' },
  { id: 'hats', icon: '⛑️', label: 'Hats & Crowns', labelAr: 'قبعات وتيجان' },
  { id: 'glasses', icon: '🕶️', label: 'Glasses', labelAr: 'نظارات' },
  { id: 'jewelry', icon: '💎', label: 'Jewelry & Piercing', labelAr: 'حلق وبيرسينج' },
  { id: 'masks', icon: '🎭', label: 'Masks', labelAr: 'أقنعة' },
  { id: 'cartoon', icon: '🐨', label: '3D Cartoon', labelAr: 'كرتون 3D' },
  { id: 'scenes', icon: '🌌', label: 'FX & Scenes', labelAr: 'مؤثرات ومشاهد' },
];

/**
 * Verified DeepAR Web SDK 5.6.22 + official DeepARSDK quickstart .deepar 3D effects hosted on jsDelivr.
 */
export const PRO_ACCESSORY_CATALOG = [
  {
    id: 'none',
    category: 'all',
    slot: 'famo_accessory',
    icon: '🚫',
    label: 'None',
    labelAr: 'بدون',
    swatch: 'linear-gradient(135deg, #334155, #64748b)',
    deeparUrl: null,
    snapLensId: null,
  },
  {
    id: 'aviators_3d',
    category: 'glasses',
    slot: 'famo_accessory',
    icon: '🕶️',
    label: '3D Aviators',
    labelAr: 'نظارات أفياتور',
    swatch: 'linear-gradient(135deg, #0f172a, #ca8a04)',
    deeparUrl: `${DEEPAR_CDN_ROOT}effects/aviators`,
    snapLensId: null,
  },
  {
    id: 'wayfarer_3d',
    category: 'glasses',
    slot: 'famo_accessory',
    icon: '👓',
    label: 'Ray-Ban 3D',
    labelAr: 'نظارات وايفارير',
    swatch: 'linear-gradient(135deg, #1e293b, #38bdf8)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}ray-ban-wayfarer.deepar`,
    snapLensId: null,
  },
  {
    id: 'neon_horns_3d',
    category: 'hats',
    slot: 'famo_accessory',
    icon: '😈',
    label: 'Neon Horns',
    labelAr: 'قرون نيون',
    swatch: 'linear-gradient(135deg, #7c3aed, #ec4899)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}Neon_Devil_Horns.deepar`,
    snapLensId: null,
  },
  {
    id: 'vendetta_mask_3d',
    category: 'masks',
    slot: 'famo_accessory',
    icon: '🎭',
    label: 'Vendetta Mask',
    labelAr: 'قناع فينديتا',
    swatch: 'linear-gradient(135deg, #18181b, #e4e4e7)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}Vendetta_Mask.deepar`,
    snapLensId: null,
  },
  {
    id: 'fire_aura_3d',
    category: 'scenes',
    slot: 'famo_accessory',
    icon: '🔥',
    label: 'Fire Aura',
    labelAr: 'هالة نارية',
    swatch: 'linear-gradient(135deg, #b91c1c, #f97316, #fde047)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}Fire_Effect.deepar`,
    snapLensId: null,
  },
  {
    id: 'pixel_hearts_3d',
    category: 'scenes',
    slot: 'famo_accessory',
    icon: '💖',
    label: 'Pixel Hearts',
    labelAr: 'قلوب بيكسل',
    swatch: 'linear-gradient(135deg, #db2777, #f472b6)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}Pixel_Hearts.deepar`,
    snapLensId: null,
  },
  {
    id: 'lion_3d',
    category: 'masks',
    slot: 'famo_accessory',
    icon: '🦁',
    label: '3D Lion',
    labelAr: 'أسد 3D',
    swatch: 'linear-gradient(135deg, #78350f, #f59e0b)',
    deeparUrl: `${DEEPAR_CDN_ROOT}effects/lion`,
    snapLensId: null,
  },
  {
    id: 'koala_3d',
    category: 'cartoon',
    slot: 'famo_accessory',
    icon: '🐨',
    label: '3D Koala',
    labelAr: 'كوالا 3D',
    swatch: 'linear-gradient(135deg, #475569, #94a3b8)',
    deeparUrl: `${DEEPAR_CDN_ROOT}effects/koala`,
    snapLensId: null,
  },
  {
    id: 'dalmatian_3d',
    category: 'cartoon',
    slot: 'famo_accessory',
    icon: '🐶',
    label: '3D Dalmatian',
    labelAr: 'جرو 3D',
    swatch: 'linear-gradient(135deg, #1e293b, #e2e8f0)',
    deeparUrl: `${DEEPAR_CDN_ROOT}effects/dalmatian`,
    snapLensId: null,
  },
  {
    id: 'flower_crown_3d',
    category: 'hats',
    slot: 'famo_accessory',
    icon: '🌸',
    label: 'Flower Crown',
    labelAr: 'تاج الزهور',
    swatch: 'linear-gradient(135deg, #ec4899, #fde68a)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}flower_face.deepar`,
    snapLensId: null,
  },
  {
    id: 'cartoon_exaggerator_3d',
    category: 'cartoon',
    slot: 'famo_accessory',
    icon: '😜',
    label: 'Cartoon Face',
    labelAr: 'كرتون تعبيري',
    swatch: 'linear-gradient(135deg, #f59e0b, #ef4444)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}Emotions_Exaggerator.deepar`,
    snapLensId: null,
  },
  {
    id: 'humanoid_3d',
    category: 'cartoon',
    slot: 'famo_accessory',
    icon: '🤖',
    label: '3D Humanoid',
    labelAr: 'أفاتار 3D',
    swatch: 'linear-gradient(135deg, #0ea5e9, #6366f1)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}Humanoid.deepar`,
    snapLensId: null,
  },
  {
    id: 'galaxy_scene_3d',
    category: 'scenes',
    slot: 'famo_env',
    icon: '🌌',
    label: '3D Galaxy Scene',
    labelAr: 'مجرة 3D',
    swatch: 'linear-gradient(135deg, #1e1b4b, #9333ea, #06b6d4)',
    deeparUrl: `${DEEPAR_CDN_ROOT}effects/galaxy_background`,
    snapLensId: null,
  },
  {
    id: 'viking_helmet_3d',
    category: 'hats',
    slot: 'famo_accessory',
    icon: '⛑️',
    label: 'Viking Helmet',
    labelAr: 'خوذة فايكنج',
    swatch: 'linear-gradient(135deg, #475569, #b45309)',
    deeparUrl: `${DEEPAR_QUICKSTART_EFFECTS_ROOT}viking_helmet.deepar`,
    snapLensId: null,
  },
];

export function mergeArEffectCatalog(dbRows = [], fallbackCatalog = PRO_ACCESSORY_CATALOG) {
  const noneItem =
    fallbackCatalog.find((item) => item.id === 'none') || PRO_ACCESSORY_CATALOG[0];
  if (!Array.isArray(dbRows) || dbRows.length === 0) {
    return fallbackCatalog;
  }
  const mapped = dbRows
    .filter((row) => row && row.is_active !== false && row.effect_url)
    .map((row) => ({
      id: String(row.slug || row.id),
      dbId: row.id || null,
      category: String(row.category || 'other'),
      slot: row.slot === 'famo_env' ? 'famo_env' : 'famo_accessory',
      icon: String(row.icon || '✨'),
      previewImageUrl: row.preview_image_url || null,
      label: String(row.name || row.slug || '3D Effect'),
      labelAr: String(row.name_ar || row.name || row.slug || '3D Effect'),
      swatch: String(row.swatch || 'linear-gradient(135deg, #6366f1, #ec4899)'),
      deeparUrl: String(row.effect_url),
      snapLensId: null,
    }));
  if (mapped.length === 0) return fallbackCatalog;
  return [noneItem, ...mapped];
}

/**
 * Curated Full-Frame Studio / Cartoon / Glam visual styles layered cleanly over DeepAR GPU output.
 */
export const PRO_STYLE_CATALOG = [
  {
    id: 'none',
    slot: 'style',
    icon: '✨',
    label: 'Natural',
    labelAr: 'طبيعي',
    swatch: 'linear-gradient(135deg, #475569, #94a3b8)',
    cssFilter: '',
    deeparUrl: null,
    snapLensId: null,
  },
  {
    id: 'studio_glow',
    slot: 'style',
    icon: '💡',
    label: 'Studio Glow',
    labelAr: 'إضاءة استوديو',
    swatch: 'linear-gradient(135deg, #fbbf24, #f472b6)',
    cssFilter: 'brightness(1.06) contrast(1.04) saturate(1.12)',
    deeparUrl: null,
    snapLensId: null,
  },
  {
    id: 'cartoon_pop',
    slot: 'style',
    icon: '🎨',
    label: '3D Cartoon',
    labelAr: 'كرتون 3D',
    swatch: 'linear-gradient(135deg, #ec4899, #8b5cf6, #06b6d4)',
    cssFilter: 'contrast(1.18) saturate(1.48) brightness(1.05)',
    deeparUrl: null,
    snapLensId: null,
  },
  {
    id: 'anime_studio',
    slot: 'style',
    icon: '🌸',
    label: 'Anime Studio',
    labelAr: 'أنمي 3D',
    swatch: 'linear-gradient(135deg, #c084fc, #f9a8d4, #67e8f9)',
    cssFilter: 'brightness(1.08) contrast(1.1) saturate(1.32) hue-rotate(-6deg)',
    deeparUrl: null,
    snapLensId: null,
  },
  {
    id: 'golden_glam',
    slot: 'style',
    icon: '👑',
    label: 'Golden Glam',
    labelAr: 'تألق ذهبي',
    swatch: 'linear-gradient(135deg, #92400e, #f59e0b, #fde68a)',
    cssFilter: 'sepia(0.18) saturate(1.22) brightness(1.04) contrast(1.06)',
    deeparUrl: null,
    snapLensId: null,
  },
  {
    id: 'cyber_neon',
    slot: 'style',
    icon: '⚡',
    label: 'Cyber Neon',
    labelAr: 'نيون سايبر',
    swatch: 'linear-gradient(135deg, #06b6d4, #7c3aed, #ec4899)',
    cssFilter: 'contrast(1.2) saturate(1.38) hue-rotate(14deg)',
    deeparUrl: null,
    snapLensId: null,
  },
  {
    id: 'velvet_noir',
    slot: 'style',
    icon: '🖤',
    label: 'Velvet Noir',
    labelAr: 'أبيض وأسود فاخر',
    swatch: 'linear-gradient(135deg, #09090b, #52525b, #e4e4e7)',
    cssFilter: 'grayscale(1) contrast(1.2) brightness(1.03)',
    deeparUrl: null,
    snapLensId: null,
  },
];

export const PRO_BEAUTY_LOOKS = [
  {
    id: 'natural_glow',
    icon: '🌿',
    label: 'Natural Glow',
    labelAr: 'إشراقة طبيعية',
    swatch: 'linear-gradient(135deg, #f3d5c1, #e8a082)',
    beauty: {
      skin: { smoothing: 42, foundationAmount: 18, foundationTone: 'light3' },
      sculpt: { faceShape: 12, jawlineShape: 10, noseSize: -8, eyeSize: 10, lipFullness: 10, eyebrowsThickness: 6, eyebrowsHeight: 4 },
      lips: { lipstickEnabled: true, shade: 'matteNude', amount: 35, glossEnabled: true, gloss: 'basic', glossAmount: 35 },
      eyes: { eyeshadowEnabled: false, eyelashesEnabled: true, eyelashesLook: 'subtle1', eyelinerEnabled: false, eyeColorEnabled: false },
      cheeks: { blushIntensity: 26, blushColor: '#e8a082', blushArea: 'oval', contourIntensity: 18, contourShade: 'shade1', highlighterIntensity: 24, cheekGlitter: false },
    },
  },
  {
    id: 'soft_glam',
    icon: '💗',
    label: 'Soft Glam',
    labelAr: 'جلام ناعم',
    swatch: 'linear-gradient(135deg, #e598aa, #c38b7d)',
    beauty: {
      skin: { smoothing: 62, foundationAmount: 35, foundationTone: 'light3' },
      sculpt: { faceShape: 18, jawlineShape: 16, noseSize: -14, eyeSize: 18, lipFullness: 16, eyebrowsThickness: 10, eyebrowsHeight: 6 },
      lips: { lipstickEnabled: true, shade: 'softPink', amount: 65, glossEnabled: true, gloss: 'pinkDiamondSparkle', glossAmount: 45 },
      eyes: { eyeshadowEnabled: true, eyeshadowLook: 'basic', eyeshadowColor: '#8d5b68', eyelinerEnabled: true, eyelinerLook: 'smooth', eyelashesEnabled: true, eyelashesLook: 'normal2', eyeColorEnabled: false },
      cheeks: { blushIntensity: 42, blushColor: '#e28482', blushArea: 'oval', contourIntensity: 32, contourShade: 'shade2', highlighterIntensity: 40, cheekGlitter: false },
    },
  },
  {
    id: 'red_carpet',
    icon: '💋',
    label: 'Red Carpet',
    labelAr: 'السجادة الحمراء',
    swatch: 'linear-gradient(135deg, #9e1930, #f59e0b)',
    beauty: {
      skin: { smoothing: 72, foundationAmount: 48, foundationTone: 'light6' },
      sculpt: { faceShape: 24, jawlineShape: 22, noseSize: -18, eyeSize: 22, lipFullness: 20, eyebrowsThickness: 14, eyebrowsHeight: 8 },
      lips: { lipstickEnabled: true, shade: 'rubyRedRouge', amount: 82, glossEnabled: true, gloss: 'goldenHourglass', glossAmount: 32 },
      eyes: { eyeshadowEnabled: true, eyeshadowLook: 'smokey', eyeshadowColor: '#4e342e', eyelinerEnabled: true, eyelinerLook: 'wingEyes', eyelashesEnabled: true, eyelashesLook: 'kardashian', eyeColorEnabled: false },
      cheeks: { blushIntensity: 48, blushColor: '#c6727c', blushArea: 'long', contourIntensity: 46, contourShade: 'shade3', highlighterIntensity: 55, cheekGlitter: false },
    },
  },
  {
    id: 'porcelain_studio',
    icon: '✨',
    label: 'Porcelain Studio',
    labelAr: 'بشرة بورسلان',
    swatch: 'linear-gradient(135deg, #fce7f3, #dbeafe)',
    beauty: {
      skin: { smoothing: 82, foundationAmount: 55, foundationTone: 'light1' },
      sculpt: { faceShape: 28, jawlineShape: 20, noseSize: -16, eyeSize: 26, lipFullness: 18, eyebrowsThickness: 4, eyebrowsHeight: 6 },
      lips: { lipstickEnabled: true, shade: 'mattePink', amount: 58, glossEnabled: true, gloss: 'cristalFrost', glossAmount: 50 },
      eyes: { eyeshadowEnabled: true, eyeshadowLook: 'cateye', eyeshadowColor: '#7c5d78', eyelinerEnabled: true, eyelinerLook: 'basic', eyelashesEnabled: true, eyelashesLook: 'long', eyeColorEnabled: true, eyeColor: '#6e7c85' },
      cheeks: { blushIntensity: 44, blushColor: '#e28482', blushArea: 'round', contourIntensity: 24, contourShade: 'shade1', highlighterIntensity: 52, cheekGlitter: true },
    },
  },
  {
    id: 'golden_hour',
    icon: '🌅',
    label: 'Golden Hour',
    labelAr: 'الساعة الذهبية',
    swatch: 'linear-gradient(135deg, #c68259, #fbbf24)',
    beauty: {
      skin: { smoothing: 54, foundationAmount: 30, foundationTone: 'medium1' },
      sculpt: { faceShape: 16, jawlineShape: 18, noseSize: -10, eyeSize: 14, lipFullness: 14, eyebrowsThickness: 12, eyebrowsHeight: 5 },
      lips: { lipstickEnabled: true, shade: 'caramel', amount: 68, glossEnabled: true, gloss: 'goldenHourglass', glossAmount: 55 },
      eyes: { eyeshadowEnabled: true, eyeshadowLook: 'winged', eyeshadowColor: '#8d5524', eyelinerEnabled: true, eyelinerLook: 'vivid', eyelashesEnabled: true, eyelashesLook: 'cateye2', eyeColorEnabled: true, eyeColor: '#b88639' },
      cheeks: { blushIntensity: 46, blushColor: '#ba776d', blushArea: 'heart', contourIntensity: 42, contourShade: 'shade4', highlighterIntensity: 62, cheekGlitter: false },
    },
  },
];

export function createDefaultProBeautyState() {
  return {
    skin: { smoothing: 0, foundationAmount: 0, foundationTone: 'light3' },
    sculpt: {
      faceShape: 0,
      jawlineShape: 0,
      noseSize: 0,
      eyeSize: 0,
      lipFullness: 0,
      eyebrowsThickness: 0,
      eyebrowsHeight: 0,
    },
    lips: {
      lipstickEnabled: false,
      shade: 'matteNude',
      amount: 65,
      glossEnabled: false,
      gloss: 'basic',
      glossAmount: 50,
    },
    eyes: {
      eyeshadowEnabled: false,
      eyeshadowLook: 'basic',
      eyeshadowColor: '#6d4c41',
      eyelinerEnabled: false,
      eyelinerLook: 'wingEyes',
      eyelashesEnabled: false,
      eyelashesLook: 'normal2',
      eyeColorEnabled: false,
      eyeColor: '#4e7a5b',
    },
    cheeks: {
      blushIntensity: 0,
      blushColor: '#e28482',
      blushArea: 'oval',
      contourIntensity: 0,
      contourShade: 'shade2',
      highlighterIntensity: 0,
      highlighterColor: '#f7e5db',
      cheekGlitter: false,
    },
  };
}

export function createDefaultProArState() {
  return {
    beauty: createDefaultProBeautyState(),
    accessoryId: 'none',
    styleId: 'none',
    activeLookId: null,
    compareOriginal: false,
  };
}

export function hasActiveProBeauty(beauty) {
  if (!beauty || typeof beauty !== 'object') return false;
  const s = beauty.skin || {};
  if ((Number(s.smoothing) || 0) > 0 || (Number(s.foundationAmount) || 0) > 0) return true;
  const sc = beauty.sculpt || {};
  if (
    Object.values(sc).some((v) => Math.abs(Number(v) || 0) > 0)
  ) {
    return true;
  }
  const l = beauty.lips || {};
  if (Boolean(l.lipstickEnabled) || Boolean(l.glossEnabled)) return true;
  const e = beauty.eyes || {};
  if (
    Boolean(e.eyeshadowEnabled) ||
    Boolean(e.eyelinerEnabled) ||
    Boolean(e.eyelashesEnabled) ||
    Boolean(e.eyeColorEnabled)
  ) {
    return true;
  }
  const c = beauty.cheeks || {};
  if (
    (Number(c.blushIntensity) || 0) > 0 ||
    (Number(c.contourIntensity) || 0) > 0 ||
    (Number(c.highlighterIntensity) || 0) > 0 ||
    Boolean(c.cheekGlitter)
  ) {
    return true;
  }
  return false;
}

export function hasActiveProArState(state) {
  if (!state || typeof state !== 'object') return false;
  if (hasActiveProBeauty(state.beauty)) return true;
  if (state.accessoryId && state.accessoryId !== 'none') return true;
  if (state.styleId && state.styleId !== 'none') return true;
  return false;
}

export function getProStyleCssFilter(styleId) {
  const item = PRO_STYLE_CATALOG.find((s) => s.id === styleId);
  return item?.cssFilter || '';
}

async function safeApply(fn) {
  try {
    await fn();
    return true;
  } catch {
    /* Ignore individual unsupported beta template/parameter failures */
    return false;
  }
}

export function syncActiveBeautyNodes(rawDeepAr, beautyState) {
  if (!rawDeepAr || typeof rawDeepAr.changeParameterBool !== 'function') return;
  const next = normalizeProBeautyState(beautyState);
  const { eyes, lips } = next;

  try {
    if (eyes.eyeColorEnabled) {
      const rgba = hexToRgba(eyes.eyeColor || '#4e7a5b', 90);
      rawDeepAr.changeParameterBool('EyeColoring', '', 'enabled', true);
      if (typeof rawDeepAr.changeParameterVector === 'function') {
        rawDeepAr.changeParameterVector(
          'leftEye',
          'MeshRenderer',
          'u_color',
          rgba.r / 255,
          rgba.g / 255,
          rgba.b / 255,
          rgba.a / 255
        );
        rawDeepAr.changeParameterVector(
          'rightEye',
          'MeshRenderer',
          'u_color',
          rgba.r / 255,
          rgba.g / 255,
          rgba.b / 255,
          rgba.a / 255
        );
      }
    }
    if (eyes.eyelashesEnabled) {
      rawDeepAr.changeParameterBool('base_eyelashes', '', 'enabled', true);
    }
    if (eyes.eyelinerEnabled) {
      rawDeepAr.changeParameterBool('baseEyeliner', '', 'enabled', true);
    }
    if (eyes.eyeshadowEnabled) {
      rawDeepAr.changeParameterBool('EyeshadowBasic', '', 'enabled', true);
    }
    if (lips.lipstickEnabled) {
      rawDeepAr.changeParameterBool('lips', '', 'enabled', true);
    }
    if (lips.glossEnabled) {
      rawDeepAr.changeParameterBool('gloss_shiny', '', 'enabled', true);
    }
  } catch {
    /* Ignore when baseBeauty scene is not currently loaded */
  }
}

export const DEEPAR_EFFECT_CACHE_NAME = 'famo-deepar-effects-v1';

const effectBufferCache = new Map();
let activeUserEffectFetches = 0;

async function fetchDeepArEffectBuffer(url) {
  if (effectBufferCache.has(url)) {
    return effectBufferCache.get(url);
  }
  const p = (async () => {
    // Try persistent browser Cache API first for instant reload switches
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(DEEPAR_EFFECT_CACHE_NAME);
        const cached = await cache.match(url);
        if (cached) {
          return await cached.arrayBuffer();
        }
      } catch {
        /* Ignore Cache API unavailability (private mode / insecure origin) */
      }
    }

    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(DEEPAR_EFFECT_CACHE_NAME);
        void cache.put(url, res.clone()).catch(() => {});
      } catch {
        /* Ignore cache quota/storage errors */
      }
    }
    return await res.arrayBuffer();
  })().catch((err) => {
    effectBufferCache.delete(url);
    throw err;
  });
  effectBufferCache.set(url, p);
  return p;
}

export async function prewarmDeepArEffects(
  urls = [],
  { concurrency = 1, maxCount = 3, delayMs = 2500, isCancelled = () => false } = {}
) {
  const unique = [];
  const seen = new Set();
  for (const raw of Array.isArray(urls) ? urls : []) {
    const u = String(raw || '').trim();
    if (!u || !/^https?:\/\//i.test(u) || seen.has(u) || effectBufferCache.has(u)) continue;
    seen.add(u);
    unique.push(u);
    if (unique.length >= maxCount) break;
  }
  if (unique.length === 0) return;

  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  if (isCancelled()) return;

  let idx = 0;
  const worker = async () => {
    while (idx < unique.length) {
      if (isCancelled()) return;
      // Always yield network bandwidth & main thread when the user tapped a 3D mask
      let waited = 0;
      while (activeUserEffectFetches > 0 && waited < 6000) {
        if (isCancelled()) return;
        await new Promise((resolve) => setTimeout(resolve, 250));
        waited += 250;
      }
      if (isCancelled() || activeUserEffectFetches > 0) return;

      const target = unique[idx++];
      try {
        await fetchDeepArEffectBuffer(target);
      } catch {
        /* Best-effort background warm-up */
      }
    }
  };
  const workers = Array.from({ length: Math.min(concurrency, unique.length) }, () => worker());
  await Promise.all(workers);
}

function normalizeProBeautyState(beautyState) {
  const d = createDefaultProBeautyState();
  const b = beautyState && typeof beautyState === 'object' ? beautyState : {};
  return {
    skin: { ...d.skin, ...(b.skin || {}) },
    sculpt: { ...d.sculpt, ...(b.sculpt || {}) },
    lips: { ...d.lips, ...(b.lips || {}) },
    eyes: { ...d.eyes, ...(b.eyes || {}) },
    cheeks: { ...d.cheeks, ...(b.cheeks || {}) },
  };
}

/**
 * Safely applies ONLY changed FAMO Pro Beauty parameters SEQUENTIALLY onto @deepar/beauty
 * so its internal non-reentrant PluginRunner and async texture loads never clobber sibling layers.
 */
export async function applyProBeautyState(
  beautyInstance,
  beautyState,
  { compareOriginal = false, prevBeauty = null, prevCompareOriginal = null, rawDeepAr = null } = {}
) {
  if (!beautyInstance) {
    return {
      beauty: normalizeProBeautyState(beautyState),
      compareOriginal: Boolean(compareOriginal),
      hadErrors: false,
      hadTextureChange: false,
    };
  }
  if (beautyInstance?.pluginRunner?.effectControllerPromise) {
    await safeApply(() => beautyInstance.pluginRunner.effectControllerPromise);
  }
  const next = normalizeProBeautyState(beautyState);
  const prev = prevBeauty ? normalizeProBeautyState(prevBeauty) : null;
  const cmp = Boolean(compareOriginal);
  const prevCmp = prevCompareOriginal === null ? null : Boolean(prevCompareOriginal);

  if (prevCmp === null || cmp !== prevCmp) {
    await safeApply(() => beautyInstance.disable?.(cmp));
  }
  if (cmp) {
    return { beauty: next, compareOriginal: cmp, hadErrors: false, hadTextureChange: false };
  }

  // If we were previously in compareOriginal mode, re-apply diffs against prev (or full if null)
  const forceAll = !prev;
  const tasks = [];
  let hadTextureChange = false;
  const push = (fn, isTexture = false) => {
    tasks.push(fn);
    if (isTexture) hadTextureChange = true;
  };

  const { skin, sculpt, lips, eyes, cheeks } = next;
  const pSkin = prev?.skin;
  const pSculpt = prev?.sculpt;
  const pLips = prev?.lips;
  const pEyes = prev?.eyes;
  const pCheeks = prev?.cheeks;

  // Skin smoothing + Foundation
  if (forceAll || (Number(skin.smoothing) || 0) !== (Number(pSkin?.smoothing) || 0)) {
    push(() => beautyInstance.skinSmoothing?.set(Number(skin.smoothing) || 0));
  }
  const fAmt = Number(skin.foundationAmount) || 0;
  const pfAmt = Number(pSkin?.foundationAmount) || 0;
  if (forceAll || fAmt !== pfAmt) {
    push(() => beautyInstance.faceMakeup?.foundation?.amount?.set(fAmt));
  }
  if (fAmt > 0 && skin.foundationTone && (forceAll || pfAmt === 0 || skin.foundationTone !== pSkin?.foundationTone)) {
    push(() => beautyInstance.faceMakeup?.foundation?.color?.setTemplate(skin.foundationTone));
  }

  // Sculpt / Face Morphing
  for (const field of ['faceShape', 'jawlineShape', 'noseSize', 'eyeSize', 'lipFullness', 'eyebrowsThickness', 'eyebrowsHeight']) {
    const nv = Number(sculpt[field]) || 0;
    const pv = Number(pSculpt?.[field]) || 0;
    if (forceAll || nv !== pv) {
      push(() => beautyInstance.faceMorphing?.[field]?.set(nv));
    }
  }

  // Lips
  const lipOn = Boolean(lips.lipstickEnabled);
  const pLipOn = Boolean(pLips?.lipstickEnabled);
  if (forceAll || lipOn !== pLipOn) {
    push(() => beautyInstance.lipMakeup?.lipstick?.enable?.set(lipOn));
  }
  if (lipOn) {
    if (forceAll || !pLipOn || lips.shade !== pLips?.shade) {
      push(() => beautyInstance.lipMakeup?.lipstick?.shade?.setTemplate(lips.shade || 'matteNude'), true);
    }
    const lAmt = Number(lips.amount) || 0;
    if (forceAll || !pLipOn || lAmt !== (Number(pLips?.amount) || 0)) {
      push(() => beautyInstance.lipMakeup?.lipstick?.amount?.set(lAmt));
    }
  }
  const glossOn = Boolean(lips.glossEnabled);
  const pGlossOn = Boolean(pLips?.glossEnabled);
  if (forceAll || glossOn !== pGlossOn) {
    push(() => beautyInstance.lipMakeup?.lipGloss?.enable?.set(glossOn));
  }
  if (glossOn) {
    if (forceAll || !pGlossOn || lips.gloss !== pLips?.gloss) {
      push(() => beautyInstance.lipMakeup?.lipGloss?.gloss?.setTemplate(lips.gloss || 'basic'), true);
    }
    const gAmt = Number(lips.glossAmount) || 0;
    if (forceAll || !pGlossOn || gAmt !== (Number(pLips?.glossAmount) || 0)) {
      push(() => beautyInstance.lipMakeup?.lipGloss?.amount?.set(gAmt));
    }
  }

  // Eyes (enable/look/color applied sequentially so siblings stay active)
  const shadowOn = Boolean(eyes.eyeshadowEnabled);
  const pShadowOn = Boolean(pEyes?.eyeshadowEnabled);
  if (forceAll || shadowOn !== pShadowOn) {
    push(() => beautyInstance.eyeMakeup?.eyeshadow?.basic?.enable?.set(shadowOn));
  }
  if (shadowOn) {
    if (forceAll || !pShadowOn || eyes.eyeshadowLook !== pEyes?.eyeshadowLook) {
      push(() => beautyInstance.eyeMakeup?.eyeshadow?.basic?.look?.setTemplate(eyes.eyeshadowLook || 'basic'), true);
    }
    if (forceAll || !pShadowOn || eyes.eyeshadowColor !== pEyes?.eyeshadowColor) {
      push(() =>
        beautyInstance.eyeMakeup?.eyeshadow?.basic?.color?.set(hexToRgba(eyes.eyeshadowColor || '#6d4c41', 180))
      );
    }
  }
  const linerOn = Boolean(eyes.eyelinerEnabled);
  const pLinerOn = Boolean(pEyes?.eyelinerEnabled);
  if (forceAll || linerOn !== pLinerOn) {
    push(() => beautyInstance.eyeMakeup?.eyeliner?.enable?.set(linerOn));
  }
  if (linerOn && (forceAll || !pLinerOn || eyes.eyelinerLook !== pEyes?.eyelinerLook)) {
    push(() => beautyInstance.eyeMakeup?.eyeliner?.look?.setTemplate(eyes.eyelinerLook || 'wingEyes'), true);
  }
  const lashOn = Boolean(eyes.eyelashesEnabled);
  const pLashOn = Boolean(pEyes?.eyelashesEnabled);
  if (forceAll || lashOn !== pLashOn) {
    push(() => beautyInstance.eyeMakeup?.eyelashes?.enable?.set(lashOn));
  }
  if (lashOn && (forceAll || !pLashOn || eyes.eyelashesLook !== pEyes?.eyelashesLook)) {
    push(() => beautyInstance.eyeMakeup?.eyelashes?.look?.setTemplate(eyes.eyelashesLook || 'normal2'), true);
  }
  const eyeColOn = Boolean(eyes.eyeColorEnabled);
  const pEyeColOn = Boolean(pEyes?.eyeColorEnabled);
  if (forceAll || eyeColOn !== pEyeColOn) {
    push(() => beautyInstance.eyeEnhancements?.eyeColor?.enable?.set(eyeColOn));
  }
  if (eyeColOn && (forceAll || !pEyeColOn || eyes.eyeColor !== pEyes?.eyeColor)) {
    push(() =>
      beautyInstance.eyeEnhancements?.eyeColor?.color?.set(hexToRgba(eyes.eyeColor || '#4e7a5b', 90))
    );
  }

  // Cheeks (Blush, Contour, Highlighter, Glitter)
  const bInt = Number(cheeks.blushIntensity) || 0;
  const pbInt = Number(pCheeks?.blushIntensity) || 0;
  if (forceAll || bInt !== pbInt) {
    push(() => beautyInstance.faceMakeup?.blush?.intensity?.set(bInt));
  }
  if (bInt > 0) {
    if (forceAll || pbInt === 0 || cheeks.blushArea !== pCheeks?.blushArea) {
      push(() => beautyInstance.faceMakeup?.blush?.applicationArea?.setTemplate(cheeks.blushArea || 'oval'), true);
    }
    if (forceAll || pbInt === 0 || cheeks.blushColor !== pCheeks?.blushColor) {
      push(() =>
        beautyInstance.faceMakeup?.blush?.color?.set(hexToRgba(cheeks.blushColor || '#e28482', 255))
      );
    }
  }
  const cInt = Number(cheeks.contourIntensity) || 0;
  const pcInt = Number(pCheeks?.contourIntensity) || 0;
  if (forceAll || cInt !== pcInt) {
    push(() => beautyInstance.faceMakeup?.contouring?.intensity?.set(cInt));
  }
  if (cInt > 0 && (forceAll || pcInt === 0 || cheeks.contourShade !== pCheeks?.contourShade)) {
    push(() =>
      beautyInstance.faceMakeup?.contouring?.color?.setTemplate(cheeks.contourShade || 'shade2')
    );
  }
  const hInt = Number(cheeks.highlighterIntensity) || 0;
  const phInt = Number(pCheeks?.highlighterIntensity) || 0;
  if (forceAll || hInt !== phInt) {
    push(() => beautyInstance.faceMakeup?.highlighter?.intensity?.set(hInt));
  }
  if (hInt > 0 && (forceAll || phInt === 0 || cheeks.highlighterColor !== pCheeks?.highlighterColor)) {
    push(() =>
      beautyInstance.faceMakeup?.highlighter?.color?.set(hexToRgba(cheeks.highlighterColor || '#f7e5db', 255))
    );
  }
  const glitOn = Boolean(cheeks.cheekGlitter);
  const pGlitOn = Boolean(pCheeks?.cheekGlitter);
  if (forceAll || glitOn !== pGlitOn) {
    push(() => beautyInstance.faceMakeup?.cheekGlitter?.enable?.set(glitOn));
  }

  let hadErrors = false;
  for (const fn of tasks) {
    const ok = await safeApply(fn);
    if (!ok) hadErrors = true;
  }

  if (rawDeepAr) {
    syncActiveBeautyNodes(rawDeepAr, next);
  }

  return { beauty: next, compareOriginal: cmp, hadErrors, hadTextureChange };
}

/**
 * DeepAR Web SDK Driver (lazy-loads `deepar` and `@deepar/beauty` on demand).
 */
export async function createDeepArDriver({
  licenseKey = getDeepArLicenseKey(),
  previewElement,
  canvas,
  effect = null,
  rootPath = DEEPAR_CDN_ROOT,
  beautyRootPath = DEEPAR_BEAUTY_CDN_ROOT,
  additionalOptions = {},
} = {}) {
  if (!licenseKey) {
    throw new Error('deepar_license_key_missing');
  }
  const deepar = await import('deepar');
  const mergedCameraConfig = additionalOptions.cameraConfig
    ? additionalOptions.cameraConfig
    : canvas
      ? { disableDefaultCamera: true }
      : { facingMode: 'user' };

  const instance = await deepar.initialize({
    licenseKey,
    rootPath,
    ...(previewElement ? { previewElement } : {}),
    ...(canvas ? { canvas } : {}),
    ...(effect ? { effect } : {}),
    additionalOptions: {
      hint: ['faceModelsPredownload'],
      ...additionalOptions,
      cameraConfig: mergedCameraConfig,
    },
  });

  // Cap WASM render loop to 30fps so Beauty + 3D mask switching stays snappy on mobile GPUs
  try {
    instance.setFps?.(30);
  } catch {
    /* ignore */
  }

  let beautyInstance = null;
  let beautyInitPromise = null;
  let lastAppliedBeauty = null;
  let lastAppliedCompare = null;
  let beautyApplying = false;
  let pendingBeautyCall = null;
  let accessorySeq = 0;
  let destroyed = false;
  let lastBgSignature = '';
  let lastAccessoryId = 'none';
  let activeAccessorySlot = null;

  let beautyReassertTimer = null;

  const scheduleBeautyNodeReassert = (beautyState) => {
    if (beautyReassertTimer) clearTimeout(beautyReassertTimer);
    beautyReassertTimer = setTimeout(() => {
      beautyReassertTimer = null;
      if (destroyed || lastAppliedCompare) return;
      syncActiveBeautyNodes(instance, beautyState);
    }, 180);
  };

  const ensureBeauty = async () => {
    if (destroyed) return null;
    if (beautyInstance) return beautyInstance;
    if (!beautyInitPromise) {
      beautyInitPromise = (async () => {
        const Beauty = await import('@deepar/beauty');
        const created = await Beauty.initializeBeauty(instance, beautyRootPath);
        if (destroyed) {
          created?.shutdown?.();
          return null;
        }
        if (created?.pluginRunner?.effectControllerPromise) {
          await safeApply(() => created.pluginRunner.effectControllerPromise);
        }
        beautyInstance = created;
        return created;
      })().catch((err) => {
        beautyInitPromise = null;
        throw err;
      });
    }
    return beautyInitPromise;
  };

  const flushBeautyQueue = async () => {
    if (beautyApplying || destroyed) return;
    beautyApplying = true;
    try {
      while (pendingBeautyCall && !destroyed) {
        const job = pendingBeautyCall;
        pendingBeautyCall = null;
        const active = hasActiveProBeauty(job.beautyState);
        if (!active && !beautyInstance) continue;
        const beauty = await ensureBeauty();
        if (!beauty || destroyed) return;
        const applied = await applyProBeautyState(beauty, job.beautyState, {
          ...job.opts,
          prevBeauty: lastAppliedBeauty,
          prevCompareOriginal: lastAppliedCompare,
          rawDeepAr: instance,
        });
        if (!applied.hadErrors) {
          lastAppliedBeauty = applied.beauty;
          lastAppliedCompare = applied.compareOriginal;
        }
        if (!applied.compareOriginal && applied.hadTextureChange) {
          scheduleBeautyNodeReassert(applied.beauty);
        }
      }
    } finally {
      beautyApplying = false;
      if (pendingBeautyCall && !destroyed) {
        void flushBeautyQueue();
      }
    }
  };

  return {
    provider: 'deepar',
    raw: instance,
    getCanvas() {
      return instance.getCanvas?.() || canvas || null;
    },
    setVideoElement(videoEl, mirror = true) {
      if (destroyed || !videoEl) return;
      instance.setVideoElement?.(videoEl, Boolean(mirror));
    },
    ensureBeauty,
    async applyBeauty(beautyState, opts = {}) {
      if (destroyed) return;
      pendingBeautyCall = { beautyState, opts };
      await flushBeautyQueue();
    },
    prewarmAccessories(catalog = PRO_ACCESSORY_CATALOG) {
      if (destroyed) return;
      const list = Array.isArray(catalog) && catalog.length > 0 ? catalog : PRO_ACCESSORY_CATALOG;
      const urls = list
        .filter(
          (item) =>
            item &&
            item.deeparUrl &&
            item.id !== 'viking_helmet_3d' &&
            !String(item.deeparUrl).includes('viking_helmet')
        )
        .slice(0, 3)
        .map((item) => item.deeparUrl);
      void prewarmDeepArEffects(urls, {
        concurrency: 1,
        maxCount: 3,
        delayMs: 2500,
        isCancelled: () => destroyed,
      });
    },
    async applyAccessory(accessoryId = 'none', catalog = PRO_ACCESSORY_CATALOG) {
      if (destroyed) return;
      const normalized = String(accessoryId || 'none');
      if (normalized === lastAccessoryId) return;
      lastAccessoryId = normalized;
      const mySeq = ++accessorySeq;

      const list = Array.isArray(catalog) && catalog.length > 0 ? catalog : PRO_ACCESSORY_CATALOG;
      const def =
        list.find((a) => a.id === normalized) ||
        PRO_ACCESSORY_CATALOG.find((a) => a.id === normalized);
      // Clear previous mask immediately so UI responds instantaneously while the next .deepar downloads
      if (activeAccessorySlot) {
        try {
          instance.clearEffect?.(activeAccessorySlot);
        } catch {
          /* ignore */
        }
        activeAccessorySlot = null;
      }

      if (def && def.deeparUrl) {
        activeUserEffectFetches += 1;
        let buffer;
        try {
          buffer = await fetchDeepArEffectBuffer(def.deeparUrl).catch(() => def.deeparUrl);
        } finally {
          activeUserEffectFetches = Math.max(0, activeUserEffectFetches - 1);
        }
        if (destroyed || mySeq !== accessorySeq) return;
        await instance.switchEffect(buffer, { slot: def.slot, face: 0 });
        if (mySeq === accessorySeq) {
          activeAccessorySlot = def.slot;
        }
      }

      if (!destroyed && mySeq === accessorySeq && lastAppliedBeauty && !lastAppliedCompare && hasActiveProBeauty(lastAppliedBeauty)) {
        syncActiveBeautyNodes(instance, lastAppliedBeauty);
        scheduleBeautyNodeReassert(lastAppliedBeauty);
      }
    },
    async switchEffect(effectUrl, { slot = 'DEFAULT_SLOT', face = 0 } = {}) {
      if (destroyed) return;
      if (!effectUrl) {
        instance.clearEffect?.(slot);
        return;
      }
      await instance.switchEffect(effectUrl, { slot, face });
    },
    async clearEffect(slot = undefined) {
      if (destroyed) return;
      instance.clearEffect?.(slot);
    },
    async setBackground({ mode = 'none', imageUrl = null, blurStrength = 7 } = {}) {
      if (destroyed) return;
      const sig = `${mode}|${imageUrl || ''}|${blurStrength}`;
      if (sig === lastBgSignature) return;
      lastBgSignature = sig;

      if (mode === 'blur' && typeof instance.backgroundBlur === 'function') {
        await instance.backgroundReplacement?.(false, '');
        await instance.backgroundBlur(true, blurStrength);
        return;
      }
      if (mode === 'replace' && imageUrl && typeof instance.backgroundReplacement === 'function') {
        await instance.backgroundBlur?.(false, blurStrength);
        await instance.backgroundReplacement(true, imageUrl);
        return;
      }
      await instance.backgroundBlur?.(false, blurStrength);
      await instance.backgroundReplacement?.(false, '');
    },
    async startRecording() {
      return instance.startVideoRecording?.();
    },
    async stopRecording() {
      return instance.finishVideoRecording?.();
    },
    async takeScreenshot() {
      return instance.takeScreenshot?.();
    },
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      if (beautyReassertTimer) {
        clearTimeout(beautyReassertTimer);
        beautyReassertTimer = null;
      }
      try {
        beautyInstance?.shutdown?.();
      } catch {
        /* ignore */
      }
      beautyInstance = null;
      try {
        instance.shutdown?.();
      } catch {
        /* ignore */
      }
    },
  };
}

/**
 * Snap Camera Kit Web SDK Driver (lazy-loads `@snap/camera-kit` on demand).
 */
export async function createSnapCameraKitDriver({
  apiToken = getSnapCameraKitApiToken(),
  lensGroupIds = getSnapLensGroupIds(),
  canvas,
  mediaStream = null,
  mirror = true,
  facingMode = 'user',
  width = 540,
  height = 960,
} = {}) {
  if (!apiToken) {
    throw new Error('snap_camera_kit_api_token_missing');
  }
  const groupIds = Array.isArray(lensGroupIds)
    ? lensGroupIds.map((g) => String(g || '').trim()).filter(Boolean)
    : [];
  if (groupIds.length === 0) {
    throw new Error('snap_lens_group_ids_missing');
  }

  const snap = await import('@snap/camera-kit');
  const cameraKit = await snap.bootstrapCameraKit({ apiToken, logger: 'console' });
  const session = await cameraKit.createSession(
    canvas ? { liveRenderTarget: canvas } : undefined
  );

  let destroyed = false;
  let currentSource = null;
  let activeLensId = 'none';
  let renderW = width;
  let renderH = height;

  const setStream = async (
    stream,
    { mirror: nextMirror = mirror, facingMode: nextFacing = facingMode, width: w = renderW, height: h = renderH } = {}
  ) => {
    if (destroyed || !stream) return;
    renderW = w;
    renderH = h;
    const videoTracks = stream.getVideoTracks ? stream.getVideoTracks() : [];
    const videoOnlyStream =
      videoTracks.length > 0 && typeof MediaStream !== 'undefined'
        ? new MediaStream(videoTracks)
        : stream;

    const source = snap.createMediaStreamSource(videoOnlyStream, {
      transform: nextMirror ? snap.Transform2D.MirrorX : snap.Transform2D.Identity,
      cameraType: nextFacing === 'environment' ? 'environment' : 'user',
      disableSourceAudio: true,
    });
    currentSource = source;
    await session.setSource(source);
    await session.play('live');
    if (renderW > 0 && renderH > 0) {
      try {
        await source.setRenderSize(renderW, renderH);
      } catch {
        /* Some browsers/tracks fall back to native media stream dimensions */
      }
    }
  };

  if (mediaStream) {
    await setStream(mediaStream, { mirror, facingMode, width, height });
  } else {
    await session.play('live');
  }

  const groupResult = await cameraKit.lensRepository.loadLensGroups(groupIds);
  const rawLenses = Array.isArray(groupResult?.lenses) ? groupResult.lenses : [];
  const loadErrors = Array.isArray(groupResult?.errors) ? groupResult.errors : [];
  if (rawLenses.length === 0 && loadErrors.length > 0) {
    const errText = loadErrors
      .map((e) => String(e?.message || e || 'Unknown error'))
      .join(' | ');
    throw new Error(`Snap lens group load failed: ${errText}`);
  }
  if (loadErrors.length > 0 && typeof console !== 'undefined') {
    console.warn('[SnapCameraKit] Partial lens group errors:', loadErrors);
  }
  const seenIds = new Set();
  const normalizedLenses = rawLenses
    .filter((lens) => {
      const id = String(lens?.id || '');
      if (!id || seenIds.has(id)) return false;
      seenIds.add(id);
      return true;
    })
    .map((lens) => ({
      id: String(lens.id),
      name: String(lens.name || 'Snap Lens'),
      iconUrl: lens.iconUrl || lens.preview?.imageUrl || null,
      groupId: String(lens.groupId || groupIds[0]),
      raw: lens,
    }));
  const lensMap = new Map(normalizedLenses.map((l) => [l.id, l]));
  let lensApplySeq = 0;

  // Background pre-cache first 8 lenses so switching feels much faster
  if (rawLenses.length > 0 && typeof cameraKit.lensRepository.cacheLensContent === 'function') {
    void cameraKit.lensRepository.cacheLensContent(rawLenses.slice(0, 8), ['required']).catch(() => {});
  }

  return {
    provider: 'snap',
    raw: { cameraKit, session },
    getCanvas() {
      return session.output?.live || canvas || null;
    },
    getLenses() {
      return normalizedLenses;
    },
    setStream,
    async setRenderSize(w, h) {
      if (destroyed || !w || !h) return;
      renderW = w;
      renderH = h;
      if (currentSource && typeof currentSource.setRenderSize === 'function') {
        try {
          await currentSource.setRenderSize(w, h);
        } catch {
          /* ignore */
        }
      }
    },
    async applyLens(lensId = 'none') {
      if (destroyed) return;
      const normalized = String(lensId || 'none');
      if (normalized === activeLensId) return;
      activeLensId = normalized;
      const mySeq = ++lensApplySeq;
      if (normalized === 'none') {
        await session.removeLens();
        return;
      }
      const match = lensMap.get(normalized);
      if (!match || mySeq !== lensApplySeq) return;
      await session.applyLens(match.raw);
    },
    async destroy() {
      if (destroyed) return;
      destroyed = true;
      currentSource = null;
      try {
        await session.pause?.('live');
      } catch {
        /* ignore */
      }
      try {
        await session.destroy?.();
      } catch {
        /* ignore */
      }
      try {
        await cameraKit.destroy?.();
      } catch {
        /* ignore */
      }
    },
  };
}

/**
 * Unified factory — switches cleanly between DeepAR and Snap Camera Kit.
 */
export async function createProArEngine(options = {}) {
  const provider = options.provider || getActiveArProvider();
  if (provider === 'snap') {
    return createSnapCameraKitDriver(options);
  }
  if (provider === 'deepar') {
    return createDeepArDriver(options);
  }
  throw new Error('pro_ar_provider_not_configured');
}
