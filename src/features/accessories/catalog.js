import i18n from '@/i18n';
import { resolveStoreDurationOptions } from '../../lib/seasonalCatalog.js';

// Original reusable artwork & pricing presentation registry synchronized with DB store_catalog_items.
const CATALOG_IDS = {
  'championship-sovereign-v1': '7f29be12-fbdf-44c9-a08b-8b00f29fbed8',
  'championship-moonlight-v1': '0ea2e1b0-1667-4f72-ad68-00725de9af20',
  'championship-ember-v1': 'd07d2391-223d-422e-a3a9-ea12fd6a46fb',
  'championship-rose-laurel-v1': '9155a104-f8f9-425a-a9da-285fed5a5a1a',
  'famo-aurora-v1': '771c1c14-7386-435b-a245-f9187fcd7550',
  'famo-velvet-v1': '96744659-9bae-48d4-a6de-00a7b01086b8',
  'famo-regalia-v1': '6ec9af37-c7e1-4751-a4fe-95c92dd7f654',
  'famo-classic-gold-line-v1': '27fb7b7c-3c61-4faf-802f-7772cd45a4b9',
  'famo-platinum-silk-v1': 'accd6201-b9ad-4b6f-8fb3-0bf80b0019f6',
  'famo-pearl-blush-v1': '08cdcda8-7a26-4e81-85ee-2c553992e475',
  'famo-emerald-calm-v1': '436b9ab3-5927-4aa7-8df6-b4c1f9bd8c60',
  'famo-obsidian-noir-v1': 'd3b3f3fd-e4c9-4e80-8f20-acc7291e83d3',
  'famo-starkeeper-v1': '9e0d4aa2-9774-487a-a905-ea1120564fb3',
  'famo-rose-voice-v1': 'd11c7a0f-ef52-420f-a2f4-652f061c1a20',
  'famo-royal-mark-v1': '93dc9c30-5372-482c-a8af-cf240273add7',
  'famo-golden-crest-v1': 'de5ded9e-0b0f-4336-86e9-83969febae03',
  'famo-neon-pulse-badge-v1': 'cc0b80c2-b741-4619-8904-0ccf1caec100',
  'famo-velvet-heart-v1': '9675d679-5f9c-4017-8523-70cb5f579432',
  'famo-emerald-shield-v1': '7205862d-02ba-44ac-8338-71357274000f',
  'famo-sapphire-star-v1': '1a0f79c0-128c-4afd-8746-e9da28287296',
  'famo-obsidian-crown-v1': '301b743c-4691-4200-8993-0ade7d92541a',
  'famo-diamond-wings-v1': 'e59cccf7-d9af-4278-8907-093343cfaf3f',
  'famo-rose-chat-v1': 'd26f476d-15f8-4730-a0b7-3276494c8225',
  'famo-ocean-chat-v1': '7c446677-7253-4bd2-a057-a65e2162dcd6',
  'famo-midnight-chat-v1': '7aed0949-d652-4341-a222-a8e3ab329c12',
  'famo-pearl-minimal-chat-v1': '44ac07fa-e7b1-4f5b-8e2e-f4805e09d673',
  'famo-royal-gold-chat-v1': 'f0415892-da82-409c-8236-daccca3a3f2d',
  'famo-sunset-blush-chat-v1': '12c93e0f-ae00-46fe-84d2-3d8205d729be',
  'famo-emerald-silk-chat-v1': 'e1826c08-6823-41e7-8f26-ea5f3502628e',
  'famo-neon-cyber-chat-v1': '2f61a88d-4eb9-4f65-8289-a07ea04b0290',
  'famo-obsidian-luxe-chat-v1': 'd9d7f3be-1699-4f2f-86d9-1384df5f766e',
  'famo-celestial-aurora-chat-v1': '90929022-45a2-4187-896f-36ab65f114b8',
  'famo-rose-roadster-v1': 'ddf968d5-92b3-4f9f-a184-de6b09c46631',
  'famo-aurora-coupe-v1': '95fb4d97-ca96-459f-ad3d-6546f8ed922c',
  'famo-royal-airship-v1': 'da2447cb-9d94-40d8-aec3-3766ec9b2727',
  'famo-phantom-gt-v1': 'a670450a-0a38-42ee-804c-4dcfb85e22ad',
  'famo-crimson-ferrari-v1': '6a8c382f-c365-43e8-83b4-73cb4858ba95',
  'famo-neon-cyberblade-v1': '54c0ad98-4b3b-4f3a-854b-a94cd850d6f4',
  'famo-imperial-yacht-v1': '9a75b39c-bc43-4f97-8176-3d13987e0921',
  'famo-sky-falcon-jet-v1': '204b4ddb-59e1-458c-8a58-fbdcfb587c3c',
  'famo-emerald-carriage-v1': '450999b9-1eb4-4454-839e-28a1c9a8e3bc',
  'famo-celestial-pegasus-v1': 'd4a2dd64-7356-4fd3-850f-51f8124c77b9',
  // Exclusive 1-of-1 Grand All-Gifts Championship Cosmetics (Never Purchasable)
  'gc-s1-vehicle-v1': '11110001-7401-4a01-9c01-000000000101',
  'gc-s1-frame-v1': '11110001-7401-4a01-9c01-000000000102',
  'gc-s1-badge-v1': '11110001-7401-4a01-9c01-000000000103',
  'gc-s2-vehicle-v1': '11110001-7401-4a01-9c01-000000000201',
  'gc-s2-frame-v1': '11110001-7401-4a01-9c01-000000000202',
  'gc-s2-badge-v1': '11110001-7401-4a01-9c01-000000000203',
  'gc-s3-vehicle-v1': '11110001-7401-4a01-9c01-000000000301',
  'gc-s3-frame-v1': '11110001-7401-4a01-9c01-000000000302',
  'gc-s3-badge-v1': '11110001-7401-4a01-9c01-000000000303',
  'gc-r1-vehicle-v1': '11110001-7401-4a01-9c01-000000000401',
  'gc-r1-frame-v1': '11110001-7401-4a01-9c01-000000000402',
  'gc-r1-badge-v1': '11110001-7401-4a01-9c01-000000000403',
  'gc-r2-vehicle-v1': '11110001-7401-4a01-9c01-000000000501',
  'gc-r2-frame-v1': '11110001-7401-4a01-9c01-000000000502',
  'gc-r2-badge-v1': '11110001-7401-4a01-9c01-000000000503',
  'gc-r3-vehicle-v1': '11110001-7401-4a01-9c01-000000000601',
  'gc-r3-frame-v1': '11110001-7401-4a01-9c01-000000000602',
  'gc-r3-badge-v1': '11110001-7401-4a01-9c01-000000000603',
  // Exclusive Weekly Gift Championship Vehicles (Sender #2/#3 & Receiver #1/#2/#3)
  'wg-s2-vehicle-v1': '22220001-7402-4a02-9c02-000000000201',
  'wg-s3-vehicle-v1': '22220001-7402-4a02-9c02-000000000301',
  'wg-r1-vehicle-v1': '22220001-7402-4a02-9c02-000000000401',
  'wg-r2-vehicle-v1': '22220001-7402-4a02-9c02-000000000501',
  'wg-r3-vehicle-v1': '22220001-7402-4a02-9c02-000000000601',
};

function attachLocalizedNameGetters(baseObj, freeze = true) {
  const { slug, defaultNameEn, defaultNameAr } = baseObj;
  Object.defineProperties(baseObj, {
    name: {
      enumerable: true,
      configurable: !freeze,
      get: () => {
        if (slug) {
          const translated = i18n.t(`s4.catalog.items.${slug}`, {
            defaultValue: defaultNameEn || slug,
          });
          if (translated && translated !== `s4.catalog.items.${slug}`) return translated;
        }
        return i18n.language?.startsWith('ar')
          ? defaultNameAr || defaultNameEn || ''
          : defaultNameEn || defaultNameAr || '';
      },
    },
    name_ar: {
      enumerable: true,
      configurable: !freeze,
      get: () => {
        if (slug) {
          const translated = i18n.t(`s4.catalog.items.${slug}`, {
            lng: 'ar',
            defaultValue: defaultNameAr || defaultNameEn || slug,
          });
          if (translated && translated !== `s4.catalog.items.${slug}`) return translated;
        }
        return defaultNameAr || defaultNameEn || '';
      },
    },
  });
  return freeze ? Object.freeze(baseObj) : baseObj;
}

export function getCatalogItemName(item) {
  if (!item) return '';
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');
  if (isAr && item.custom_name_ar) return item.custom_name_ar;
  if (!isAr && item.custom_name_en) return item.custom_name_en;
  if (item.slug) {
    const key = `s4.catalog.items.${item.slug}`;
    const res = i18n.t(key, { defaultValue: '' });
    if (res && res !== key) return res;
  }
  return (isAr ? item.name_ar || item.name_en : item.name_en || item.name_ar) || item.name || '';
}

function makeRewardSource(competition, mode, rank) {
  const path = competition === 'weekly_all_gifts' ? 'grand-gifts' : 'weekly-gift';
  return Object.freeze({
    competition,
    mode,
    rank,
    route: `/championships/${path}?tab=${mode}`,
    labelKey: `s4.store.rewardSources.${competition}_${mode}_${rank}`,
  });
}

const GRAND_GIFT_REWARD_SOURCES = Object.fromEntries(
  [
    ['s1', 'sender', 1],
    ['s2', 'sender', 2],
    ['s3', 'sender', 3],
    ['r1', 'receiver', 1],
    ['r2', 'receiver', 2],
    ['r3', 'receiver', 3],
  ].flatMap(([slot, mode, rank]) => {
    const source = makeRewardSource('weekly_all_gifts', mode, rank);
    return ['vehicle', 'frame', 'badge'].map((part) => [`gc-${slot}-${part}-v1`, source]);
  })
);

export const REWARD_SOURCE_BY_CODE = Object.freeze({
  ...GRAND_GIFT_REWARD_SOURCES,
  'championship-sovereign-v1': makeRewardSource('weekly_gift', 'sender', 1),
  'famo-rose-roadster-v1': makeRewardSource('weekly_gift', 'sender', 1),
  'championship-ember-v1': makeRewardSource('weekly_gift', 'sender', 2),
  'wg-s2-vehicle-v1': makeRewardSource('weekly_gift', 'sender', 2),
  'championship-moonlight-v1': makeRewardSource('weekly_gift', 'sender', 3),
  'wg-s3-vehicle-v1': makeRewardSource('weekly_gift', 'sender', 3),
  'championship-rose-laurel-v1': makeRewardSource('weekly_gift', 'receiver', 1),
  'wg-r1-vehicle-v1': makeRewardSource('weekly_gift', 'receiver', 1),
  'famo-rose-chat-v1': makeRewardSource('weekly_gift', 'receiver', 2),
  'wg-r2-vehicle-v1': makeRewardSource('weekly_gift', 'receiver', 2),
  'famo-starkeeper-v1': makeRewardSource('weekly_gift', 'receiver', 3),
  'wg-r3-vehicle-v1': makeRewardSource('weekly_gift', 'receiver', 3),
});

export function getRewardSource(item) {
  if (!item) return null;
  if (typeof item === 'string') return REWARD_SOURCE_BY_CODE[item] || null;
  if (item.rewardSource) return item.rewardSource;
  const code = item.item_code || item.design_id || item.id;
  return (code && REWARD_SOURCE_BY_CODE[code]) || null;
}

const RAW_CHAMPIONSHIP_FRAMES = [
  { id: 'championship-sovereign-v1', slug: 'sovereign', rank: 1, tone: 'gold', defaultNameEn: 'Sovereign Classic', defaultNameAr: 'إطار السيادة الكلاسيكي' },
  { id: 'championship-ember-v1', slug: 'ember', rank: 2, tone: 'bronze', defaultNameEn: 'Ember Classic', defaultNameAr: 'إطار الجمر البرونزي' },
  { id: 'championship-moonlight-v1', slug: 'moonlight', rank: 3, tone: 'silver', defaultNameEn: 'Moonlight Classic', defaultNameAr: 'إطار ضوء القمر' },
  { id: 'championship-rose-laurel-v1', slug: 'rose-laurel', rank: 10, tone: 'rose', defaultNameEn: 'Rose Quartz Classic', defaultNameAr: 'إطار الورد الهادئ' },
].map((item) => ({
  ...item,
  kind: 'accessory',
  subtype: 'avatar_frame',
  revision: 1,
  acquisition: 'reward',
  price_coins: null,
  price_usd: null,
  min_vip_tier: null,
  image_url: `/accessories/championship/${item.slug}.svg`,
  style_meta: { frame_style: 'classic_minimal' },
  catalog_status: 'published',
}));

export const CHAMPIONSHIP_FRAMES = RAW_CHAMPIONSHIP_FRAMES.map((item) =>
  attachLocalizedNameGetters(
    { ...item, rewardSource: REWARD_SOURCE_BY_CODE[item.id] || null },
    true
  )
);

export function frameForRank(rank) {
  return (
    [...CHAMPIONSHIP_FRAMES]
      .sort((a, b) => a.rank - b.rank)
      .find((item) => rank > 0 && rank <= item.rank) || null
  );
}

export function accessoryOffer(item) {
  if (!item) return { kind: 'unpriced', price: null };
  if (item.acquisition === 'vip') {
    return { kind: 'vip', price: null, minVipTier: item.min_vip_tier || 2 };
  }
  if (item.acquisition === 'reward') return { kind: 'reward', price: null };
  if (item.acquisition === 'coins') {
    const options = resolveStoreDurationOptions(item);
    if (options.length > 0) {
      const lowestOpt = options.reduce(
        (min, opt) => (opt.price_coins < min.price_coins ? opt : min),
        options[0]
      );
      return {
        kind: 'coins',
        price: lowestOpt.price_coins,
        priceUsd: lowestOpt.price_usd,
        durationDays: lowestOpt.days ?? null,
        hasMultipleDurations: options.length > 1,
      };
    }
    const rawPrice = Number(item.price_coins);
    if (Number.isInteger(rawPrice) && rawPrice > 0) {
      return {
        kind: 'coins',
        price: rawPrice,
        priceUsd: Number(item.price_usd || rawPrice / 1000),
        durationDays: item.default_duration_days ?? null,
        hasMultipleDurations: false,
      };
    }
  }
  return { kind: 'unpriced', price: null };
}

const RAW_FRAMES = [
  { id: 'famo-aurora-v1', slug: 'aurora', tone: 'teal', acquisition: 'coins', price_coins: 2500, price_usd: 2.5, defaultNameEn: 'Aurora Calm', defaultNameAr: 'إطار الشفق الهادئ' },
  { id: 'famo-velvet-v1', slug: 'velvet', tone: 'violet', acquisition: 'coins', price_coins: 3000, price_usd: 3.0, defaultNameEn: 'Velvet Calm', defaultNameAr: 'إطار المخمل الهادي' },
  { id: 'famo-regalia-v1', slug: 'regalia', tone: 'gold', acquisition: 'vip', min_vip_tier: 4, defaultNameEn: 'Regalia Champagne', defaultNameAr: 'إطار الشمبانيا الملكي', dir: 'collection' },
  { id: 'famo-classic-gold-line-v1', slug: 'classic-gold-line', tone: 'gold', acquisition: 'coins', price_coins: 2000, price_usd: 2.0, defaultNameEn: 'Classic 24K Line', defaultNameAr: 'خط الذهب الكلاسيكي', dir: 'collection' },
  { id: 'famo-platinum-silk-v1', slug: 'platinum-silk', tone: 'silver', acquisition: 'coins', price_coins: 2200, price_usd: 2.2, defaultNameEn: 'Platinum Silk', defaultNameAr: 'حرير البلاتين الهادئ', dir: 'collection' },
  { id: 'famo-pearl-blush-v1', slug: 'pearl-blush', tone: 'rose', acquisition: 'coins', price_coins: 2400, price_usd: 2.4, defaultNameEn: 'Pearl Blush', defaultNameAr: 'لؤلؤ الورد الهادئ', dir: 'collection' },
  { id: 'famo-emerald-calm-v1', slug: 'emerald-calm', tone: 'emerald', acquisition: 'coins', price_coins: 2800, price_usd: 2.8, defaultNameEn: 'Emerald Calm', defaultNameAr: 'الزمرد الكلاسيكي الهادئ', dir: 'collection' },
  { id: 'famo-obsidian-noir-v1', slug: 'obsidian-noir', tone: 'obsidian', acquisition: 'vip', min_vip_tier: 3, defaultNameEn: 'Obsidian Noir', defaultNameAr: 'الأوبسيديان الداكن VIP', dir: 'collection' },
].map(({ dir = 'championship', ...item }) => ({
  ...item,
  kind: 'accessory',
  subtype: 'avatar_frame',
  revision: 1,
  min_vip_tier: item.min_vip_tier ?? null,
  price_coins: item.price_coins ?? null,
  price_usd: item.price_usd ?? null,
  image_url: `/accessories/${dir}/${item.slug}.svg`,
  style_meta: { frame_style: 'classic_minimal' },
  catalog_status: 'published',
}));

const RAW_BADGES = [
  { id: 'famo-starkeeper-v1', slug: 'starkeeper', acquisition: 'reward', tone: 'gold', defaultNameEn: 'Star Keeper', defaultNameAr: 'شارة حارس النجوم' },
  { id: 'famo-rose-voice-v1', slug: 'rose-voice', acquisition: 'coins', price_coins: 1800, price_usd: 1.8, tone: 'rose', defaultNameEn: 'Rose Voice', defaultNameAr: 'شارة صوت الورد' },
  { id: 'famo-royal-mark-v1', slug: 'royal-mark', acquisition: 'vip', min_vip_tier: 3, tone: 'violet', defaultNameEn: 'Royal Mark', defaultNameAr: 'الوسام الملكي' },
  { id: 'famo-golden-crest-v1', slug: 'golden-crest', acquisition: 'coins', price_coins: 1500, price_usd: 1.5, tone: 'gold', defaultNameEn: 'Golden Crest', defaultNameAr: 'شعار التاج الذهبي' },
  { id: 'famo-neon-pulse-badge-v1', slug: 'neon-pulse-badge', acquisition: 'coins', price_coins: 1600, price_usd: 1.6, tone: 'neon', defaultNameEn: 'Neon Pulse', defaultNameAr: 'شارة النبض النيون' },
  { id: 'famo-velvet-heart-v1', slug: 'velvet-heart', acquisition: 'coins', price_coins: 1700, price_usd: 1.7, tone: 'rose', defaultNameEn: 'Velvet Heart', defaultNameAr: 'شارة القلب المخملي' },
  { id: 'famo-emerald-shield-v1', slug: 'emerald-shield', acquisition: 'coins', price_coins: 1900, price_usd: 1.9, tone: 'emerald', defaultNameEn: 'Emerald Shield', defaultNameAr: 'درع الزمرد الملكي' },
  { id: 'famo-sapphire-star-v1', slug: 'sapphire-star', acquisition: 'coins', price_coins: 2100, price_usd: 2.1, tone: 'sapphire', defaultNameEn: 'Sapphire Star', defaultNameAr: 'نجمة الياقوت الأزرق' },
  { id: 'famo-obsidian-crown-v1', slug: 'obsidian-crown', acquisition: 'vip', min_vip_tier: 2, tone: 'obsidian', defaultNameEn: 'Obsidian Crown', defaultNameAr: 'تاج الأوبسيديان VIP' },
  { id: 'famo-diamond-wings-v1', slug: 'diamond-wings', acquisition: 'vip', min_vip_tier: 4, tone: 'silver', defaultNameEn: 'Diamond Wings', defaultNameAr: 'أجنحة الألماس VIP' },
].map((item) => ({
  ...item,
  kind: 'title_badge',
  subtype: 'badge',
  revision: 1,
  min_vip_tier: item.min_vip_tier ?? null,
  price_coins: item.price_coins ?? null,
  price_usd: item.price_usd ?? null,
  image_url: `/accessories/collection/${item.slug}.svg`,
  style_meta: {},
  catalog_status: 'published',
}));

const RAW_BUBBLES = [
  { id: 'famo-rose-chat-v1', slug: 'rose-chat', acquisition: 'reward', tone: 'rose', defaultNameEn: 'Rose Whisper', defaultNameAr: 'همسة الورد', style_meta: { bg: 'linear-gradient(130deg,#fff1f7,#f6d1e4)', border: '#d78bb0', text: '#462c3c' } },
  { id: 'famo-ocean-chat-v1', slug: 'ocean-chat', acquisition: 'coins', price_coins: 2000, price_usd: 2.0, tone: 'teal', defaultNameEn: 'Ocean Echo', defaultNameAr: 'صدى المحيط', style_meta: { bg: 'linear-gradient(130deg,#f0fdff,#bae6fd)', border: '#38bdf8', text: '#0c4a6e' } },
  { id: 'famo-midnight-chat-v1', slug: 'midnight-chat', acquisition: 'vip', min_vip_tier: 2, tone: 'violet', defaultNameEn: 'Midnight Starlight', defaultNameAr: 'ليل النجوم', style_meta: { bg: 'linear-gradient(130deg,#1e1b4b,#312e81)', border: '#a78bfa', text: '#f5f3ff' } },
  { id: 'famo-pearl-minimal-chat-v1', slug: 'pearl-minimal-chat', acquisition: 'coins', price_coins: 1600, price_usd: 1.6, tone: 'pearl', defaultNameEn: 'Pearl Minimal', defaultNameAr: 'فقاعة اللؤلؤ الهادئة', style_meta: { bg: 'linear-gradient(130deg,#ffffff,#f1f5f9)', border: '#cbd5e1', text: '#1e293b' } },
  { id: 'famo-royal-gold-chat-v1', slug: 'royal-gold-chat', acquisition: 'coins', price_coins: 1800, price_usd: 1.8, tone: 'gold', defaultNameEn: 'Royal Gold Bubble', defaultNameAr: 'فقاعة الذهب الملكي', style_meta: { bg: 'linear-gradient(130deg,#fffbeb,#fde68a)', border: '#d97706', text: '#78350f' } },
  { id: 'famo-sunset-blush-chat-v1', slug: 'sunset-blush-chat', acquisition: 'coins', price_coins: 1900, price_usd: 1.9, tone: 'rose', defaultNameEn: 'Sunset Blush', defaultNameAr: 'فقاعة غسق الورد', style_meta: { bg: 'linear-gradient(130deg,#fff7ed,#fed7aa)', border: '#f97316', text: '#9a3412' } },
  { id: 'famo-emerald-silk-chat-v1', slug: 'emerald-silk-chat', acquisition: 'coins', price_coins: 2000, price_usd: 2.0, tone: 'emerald', defaultNameEn: 'Emerald Silk Bubble', defaultNameAr: 'فقاعة حرير الزمرد', style_meta: { bg: 'linear-gradient(130deg,#ecfdf5,#a7f3d0)', border: '#10b981', text: '#064e3b' } },
  { id: 'famo-neon-cyber-chat-v1', slug: 'neon-cyber-chat', acquisition: 'coins', price_coins: 2200, price_usd: 2.2, tone: 'neon', defaultNameEn: 'Neon Cyber Bubble', defaultNameAr: 'فقاعة السايبر النيون', style_meta: { bg: 'linear-gradient(130deg,#090d16,#1e1b4b)', border: '#22d3ee', text: '#e0f2fe' } },
  { id: 'famo-obsidian-luxe-chat-v1', slug: 'obsidian-luxe-chat', acquisition: 'vip', min_vip_tier: 3, tone: 'obsidian', defaultNameEn: 'Obsidian Luxe Bubble', defaultNameAr: 'فقاعة الأوبسيديان VIP', style_meta: { bg: 'linear-gradient(130deg,#111827,#1f2937)', border: '#d4af37', text: '#fef3c7' } },
  { id: 'famo-celestial-aurora-chat-v1', slug: 'celestial-aurora-chat', acquisition: 'vip', min_vip_tier: 4, tone: 'sapphire', defaultNameEn: 'Celestial Aurora Bubble', defaultNameAr: 'فقاعة الشفق السماوي VIP', style_meta: { bg: 'linear-gradient(130deg,#0c4a6e,#4c1d95)', border: '#60a5fa', text: '#f0f9ff' } },
].map((item) => ({
  ...item,
  kind: 'accessory',
  subtype: 'chat_bubble',
  revision: 1,
  min_vip_tier: item.min_vip_tier ?? null,
  price_coins: item.price_coins ?? null,
  price_usd: item.price_usd ?? null,
  image_url: `/accessories/collection/${item.slug}.svg`,
  catalog_status: 'published',
}));

const RAW_VEHICLES = [
  { id: 'famo-rose-roadster-v1', slug: 'rose-roadster', acquisition: 'reward', tone: 'rose', defaultNameEn: 'Rose Roadster', defaultNameAr: 'رودستر الورد الكلاسيكي', style_meta: { motion: 'hyper_drift', accent: '#f472b6' } },
  { id: 'wg-s2-vehicle-v1', slug: 'wg-s2-ember-gt', dir: 'championship', acquisition: 'reward', tone: 'bronze', defaultNameEn: 'Ember Flame GT', defaultNameAr: 'مركبة الجمر الفائقة GT', style_meta: { motion: 'hyper_drift', accent: '#f97316', blend_mode: 'screen' } },
  { id: 'wg-s3-vehicle-v1', slug: 'wg-s3-moon-cruiser', dir: 'championship', acquisition: 'reward', tone: 'silver', defaultNameEn: 'Moonlight Silver Cruiser', defaultNameAr: 'طراد ضوء القمر الفضي', style_meta: { motion: 'royal_glide', accent: '#cbd5e1', blend_mode: 'screen' } },
  { id: 'wg-r1-vehicle-v1', slug: 'wg-r1-rose-carriage', dir: 'championship', acquisition: 'reward', tone: 'rose', defaultNameEn: 'Rose Laurel Royal Carriage', defaultNameAr: 'عربة إكليل الورد الملكية', style_meta: { motion: 'royal_glide', accent: '#f472b6', blend_mode: 'screen' } },
  { id: 'wg-r2-vehicle-v1', slug: 'wg-r2-velvet-yacht', dir: 'championship', acquisition: 'reward', tone: 'violet', defaultNameEn: 'Rose Whisper Sky Yacht', defaultNameAr: 'يخت همسة الورد السماوي', style_meta: { motion: 'ocean_wave', accent: '#c084fc', blend_mode: 'screen' } },
  { id: 'wg-r3-vehicle-v1', slug: 'wg-r3-star-chariot', dir: 'championship', acquisition: 'reward', tone: 'gold', defaultNameEn: 'Star Keeper Astral Chariot', defaultNameAr: 'مركبة حارس النجوم السماوية', style_meta: { motion: 'celestial_flight', accent: '#fbbf24', blend_mode: 'screen' } },
  { id: 'famo-aurora-coupe-v1', slug: 'aurora-coupe', acquisition: 'coins', price_coins: 8500, price_usd: 8.5, tone: 'teal', defaultNameEn: 'Aurora Coupe', defaultNameAr: 'كوبيه الشفق', style_meta: { motion: 'hyper_drift', accent: '#2dd4bf' } },
  { id: 'famo-royal-airship-v1', slug: 'royal-airship', acquisition: 'vip', min_vip_tier: 5, tone: 'gold', defaultNameEn: 'Royal Airship', defaultNameAr: 'المنطاد الملكي السماوي', style_meta: { motion: 'sky_descent', accent: '#f59e0b' } },
  { id: 'famo-phantom-gt-v1', slug: 'phantom-gt', acquisition: 'coins', price_coins: 7500, price_usd: 7.5, tone: 'gold', defaultNameEn: 'Phantom Gold GT', defaultNameAr: 'فانتوم الذهبية GT', style_meta: { motion: 'hyper_drift', accent: '#f59e0b' } },
  { id: 'famo-crimson-ferrari-v1', slug: 'crimson-ferrari', acquisition: 'coins', price_coins: 8000, price_usd: 8.0, tone: 'rose', defaultNameEn: 'Crimson Hypercar', defaultNameAr: 'السيارة القرمزية الفائقة', style_meta: { motion: 'hyper_drift', accent: '#ef4444' } },
  { id: 'famo-neon-cyberblade-v1', slug: 'neon-cyberblade', acquisition: 'coins', price_coins: 9000, price_usd: 9.0, tone: 'neon', defaultNameEn: 'Neon Cyberblade', defaultNameAr: 'مركبة النيون المستقبلية', style_meta: { motion: 'cyber_warp', accent: '#22d3ee' } },
  { id: 'famo-imperial-yacht-v1', slug: 'imperial-yacht', acquisition: 'coins', price_coins: 12000, price_usd: 12.0, tone: 'sapphire', defaultNameEn: 'Imperial Yacht', defaultNameAr: 'اليخت الإمبراطوري', style_meta: { motion: 'ocean_wave', accent: '#38bdf8' } },
  { id: 'famo-sky-falcon-jet-v1', slug: 'sky-falcon-jet', acquisition: 'coins', price_coins: 15000, price_usd: 15.0, tone: 'silver', defaultNameEn: 'Sky Falcon Jet', defaultNameAr: 'طائرة الصقر الخاصة', style_meta: { motion: 'sky_descent', accent: '#e2e8f0' } },
  { id: 'famo-emerald-carriage-v1', slug: 'emerald-carriage', acquisition: 'vip', min_vip_tier: 3, tone: 'emerald', defaultNameEn: 'Emerald Carriage', defaultNameAr: 'عربة الزمرد الملكية VIP', style_meta: { motion: 'royal_glide', accent: '#10b981' } },
  { id: 'famo-celestial-pegasus-v1', slug: 'celestial-pegasus', acquisition: 'vip', min_vip_tier: 5, tone: 'gold', defaultNameEn: 'Celestial Pegasus', defaultNameAr: 'بيغاسوس السماوي VIP', style_meta: { motion: 'celestial_flight', accent: '#fbbf24' } },
].map(({ dir = 'collection', ...item }) => ({
  ...item,
  kind: 'vehicle',
  subtype: 'vehicle',
  revision: 1,
  min_vip_tier: item.min_vip_tier ?? null,
  price_coins: item.price_coins ?? null,
  price_usd: item.price_usd ?? null,
  image_url:
    item.image_url ||
    (dir === 'championship'
      ? `/accessories/championship/${item.slug}.svg`
      : `/accessories/collection/${item.slug}.svg`),
  catalog_status: 'published',
}));

const RAW_GRAND_CHAMPIONSHIP_FRAMES = [
  { id: 'gc-s1-frame-v1', slug: 'gc-s1-crown', tone: 'gold', defaultNameEn: "Emperor's Solar Crown", defaultNameAr: 'إطار تاج الإمبراطور' },
  { id: 'gc-s2-frame-v1', slug: 'gc-s2-halo', tone: 'sapphire', defaultNameEn: 'Sapphire Platinum Halo', defaultNameAr: 'إطار هالة الياقوت' },
  { id: 'gc-s3-frame-v1', slug: 'gc-s3-wreath', tone: 'bronze', defaultNameEn: 'Molten Phoenix Wreath', defaultNameAr: 'إطار إكليل الفينيكس' },
  { id: 'gc-r1-frame-v1', slug: 'gc-r1-tiara', tone: 'rose', defaultNameEn: 'Sovereign Rose Tiara', defaultNameAr: 'إطار تاج النجم المتوّج' },
  { id: 'gc-r2-frame-v1', slug: 'gc-r2-prism', tone: 'violet', defaultNameEn: 'Amethyst Crystal Prism', defaultNameAr: 'إطار بلورة الجمشت' },
  { id: 'gc-r3-frame-v1', slug: 'gc-r3-laurel', tone: 'emerald', defaultNameEn: 'Emerald Laurel Aura', defaultNameAr: 'إطار غار الزمرد' },
].map((item) => ({
  ...item,
  kind: 'accessory',
  subtype: 'avatar_frame',
  revision: 1,
  acquisition: 'reward',
  price_coins: null,
  price_usd: null,
  min_vip_tier: null,
  image_url: `/accessories/grand-championship/${item.slug}.svg`,
  style_meta: { frame_style: 'classic_minimal' },
  catalog_status: 'published',
}));

const RAW_GRAND_CHAMPIONSHIP_BADGES = [
  { id: 'gc-s1-badge-v1', slug: 'gc-s1-emperor', tone: 'gold', defaultNameEn: 'Emperor of Generosity', defaultNameAr: 'إمبراطور العطاء' },
  { id: 'gc-s2-badge-v1', slug: 'gc-s2-prince', tone: 'sapphire', defaultNameEn: 'Prince of Giving', defaultNameAr: 'أمير الكرم' },
  { id: 'gc-s3-badge-v1', slug: 'gc-s3-knight', tone: 'bronze', defaultNameEn: 'Knight of Gifts', defaultNameAr: 'فارس الهدايا' },
  { id: 'gc-r1-badge-v1', slug: 'gc-r1-sovereign', tone: 'rose', defaultNameEn: 'Sovereign Star', defaultNameAr: 'نجم فامو المتوّج' },
  { id: 'gc-r2-badge-v1', slug: 'gc-r2-icon', tone: 'violet', defaultNameEn: 'Radiant Icon', defaultNameAr: 'أيقونة الأسبوع' },
  { id: 'gc-r3-badge-v1', slug: 'gc-r3-luminary', tone: 'emerald', defaultNameEn: 'Rising Luminary', defaultNameAr: 'نجم الصعود' },
].map((item) => ({
  ...item,
  kind: 'title_badge',
  subtype: 'badge',
  revision: 1,
  acquisition: 'reward',
  price_coins: null,
  price_usd: null,
  min_vip_tier: null,
  image_url: `/accessories/grand-championship/${item.slug}.svg`,
  style_meta: {},
  catalog_status: 'published',
}));

const RAW_GRAND_CHAMPIONSHIP_VEHICLES = [
  { id: 'gc-s1-vehicle-v1', slug: 'gc-s1-chariot', tone: 'gold', defaultNameEn: 'Solaris Imperial Chariot', defaultNameAr: 'عربة سولاريس الإمبراطورية', style_meta: { motion: 'celestial_flight', accent: '#f59e0b', blend_mode: 'screen' } },
  { id: 'gc-s2-vehicle-v1', slug: 'gc-s2-jet', tone: 'sapphire', defaultNameEn: 'Sapphire Sovereign Jet', defaultNameAr: 'طائرة الياقوت الملكية', style_meta: { motion: 'sky_descent', accent: '#38bdf8', blend_mode: 'screen' } },
  { id: 'gc-s3-vehicle-v1', slug: 'gc-s3-phoenix', tone: 'bronze', defaultNameEn: 'Crimson Phoenix Hypercar', defaultNameAr: 'فينيكس القرمزية الفائقة', style_meta: { motion: 'hyper_drift', accent: '#f97316', blend_mode: 'screen' } },
  { id: 'gc-r1-vehicle-v1', slug: 'gc-r1-coach', tone: 'rose', defaultNameEn: 'Celestial Swan Coach', defaultNameAr: 'عربة البجعة السماوية', style_meta: { motion: 'royal_glide', accent: '#f472b6', blend_mode: 'screen' } },
  { id: 'gc-r2-vehicle-v1', slug: 'gc-r2-pegasus', tone: 'violet', defaultNameEn: 'Amethyst Astral Pegasus', defaultNameAr: 'بيغاسوس الجمشت السماوي', style_meta: { motion: 'cyber_warp', accent: '#a855f7', blend_mode: 'screen' } },
  { id: 'gc-r3-vehicle-v1', slug: 'gc-r3-yacht', tone: 'emerald', defaultNameEn: 'Emerald Mirage Yacht', defaultNameAr: 'يخت سراب الزمرد', style_meta: { motion: 'ocean_wave', accent: '#10b981', blend_mode: 'screen' } },
].map((item) => ({
  ...item,
  kind: 'vehicle',
  subtype: 'vehicle',
  revision: 1,
  acquisition: 'reward',
  price_coins: null,
  price_usd: null,
  min_vip_tier: null,
  image_url: `/accessories/grand-championship/${item.slug}.svg`,
  catalog_status: 'published',
}));

const RAW_ALL_STORE_ITEMS = [
  ...RAW_CHAMPIONSHIP_FRAMES,
  ...RAW_GRAND_CHAMPIONSHIP_FRAMES,
  ...RAW_FRAMES,
  ...RAW_GRAND_CHAMPIONSHIP_BADGES,
  ...RAW_BADGES,
  ...RAW_BUBBLES,
  ...RAW_GRAND_CHAMPIONSHIP_VEHICLES,
  ...RAW_VEHICLES,
];

export const STORE_COLLECTION = RAW_ALL_STORE_ITEMS.map((item) =>
  attachLocalizedNameGetters(
    {
      ...item,
      catalog_id: CATALOG_IDS[item.id],
      rewardSource: REWARD_SOURCE_BY_CODE[item.id] || null,
    },
    true
  )
);

export const ACCESSORY_COLLECTION = STORE_COLLECTION.filter((item) => item.subtype !== 'vehicle');

export const DESIGN_REWARD_CATALOG = RAW_ALL_STORE_ITEMS.map((item) =>
  attachLocalizedNameGetters(
    {
      ...item,
      catalog_id: CATALOG_IDS[item.id],
      design_id: item.id,
      id: CATALOG_IDS[item.id],
      grant_available: false,
      rewardSource: REWARD_SOURCE_BY_CODE[item.id] || null,
    },
    false
  )
);

export function mergeStoreCatalogWithDb(staticItems = STORE_COLLECTION, dbRows = []) {
  const byCode = new Map();
  const byVirtualId = new Map();
  (dbRows || []).forEach((row) => {
    if (row?.item_code) byCode.set(row.item_code, row);
    if (row?.virtual_item_id) byVirtualId.set(row.virtual_item_id, row);
  });

  const seenCodes = new Set();
  const seenVirtualIds = new Set();
  const merged = (staticItems || []).map((item) => {
    if (item?.id) seenCodes.add(item.id);
    if (item?.catalog_id) seenVirtualIds.add(item.catalog_id);
    const dbRow = byCode.get(item.id) || (item.catalog_id ? byVirtualId.get(item.catalog_id) : null);
    const code = dbRow?.item_code || item.id;
    if (code) seenCodes.add(code);
    if (dbRow?.virtual_item_id) seenVirtualIds.add(dbRow.virtual_item_id);
    const rewardSource = item?.rewardSource || REWARD_SOURCE_BY_CODE[code] || null;
    if (!dbRow) {
      return item?.rewardSource !== undefined ? item : { ...item, rewardSource };
    }
    return {
      ...item,
      catalog_id: dbRow.virtual_item_id || item.catalog_id,
      revision: dbRow.revision ?? item.revision,
      slot: dbRow.slot || item.slot,
      subtype: dbRow.subtype || item.subtype,
      acquisition: dbRow.acquisition_mode || item.acquisition,
      price_coins: dbRow.price_coins ?? item.price_coins,
      price_usd: dbRow.price_usd ?? item.price_usd,
      min_vip_tier: dbRow.min_vip_tier ?? item.min_vip_tier,
      image_url: dbRow.image_url || item.image_url,
      tone: dbRow.tone || item.tone,
      style_meta: { ...(item.style_meta || {}), ...(dbRow.style_meta || {}) },
      custom_name_en: dbRow.name_en || item.defaultNameEn,
      custom_name_ar: dbRow.name_ar || item.defaultNameAr,
      sort_order: dbRow.sort_order ?? item.sort_order ?? null,
      updated_at: dbRow.updated_at || item.updated_at || null,
      default_duration_days: dbRow.default_duration_days ?? item.default_duration_days ?? null,
      duration_options: Array.isArray(dbRow.duration_options)
        ? dbRow.duration_options
        : Array.isArray(item.duration_options)
          ? item.duration_options
          : [],
      is_seasonal: Boolean(dbRow.is_seasonal ?? item.is_seasonal ?? false),
      season_label_en: dbRow.season_label_en ?? item.season_label_en ?? null,
      season_label_ar: dbRow.season_label_ar ?? item.season_label_ar ?? null,
      season_starts_at: dbRow.season_starts_at ?? item.season_starts_at ?? null,
      season_ends_at: dbRow.season_ends_at ?? item.season_ends_at ?? null,
      season_manual_active: Boolean(dbRow.season_manual_active ?? item.season_manual_active ?? false),
      pin_priority: Number(dbRow.pin_priority ?? item.pin_priority ?? 0),
      is_active: dbRow.is_active !== false,
      rewardSource,
    };
  });

  // Also include dynamically created DB store items added via Admin Studio!
  (dbRows || []).forEach((dbRow) => {
    if (!dbRow?.item_code || seenCodes.has(dbRow.item_code)) return;
    if (dbRow.virtual_item_id && seenVirtualIds.has(dbRow.virtual_item_id)) return;
    if (dbRow.is_active === false) return;
    const subtype = dbRow.subtype || 'avatar_frame';
    const fallbackSlot =
      subtype === 'vehicle'
        ? 'vehicle'
        : subtype === 'badge'
          ? 'badge'
          : subtype === 'chat_bubble'
            ? 'chat_bubble'
            : 'frame';
    const slug = dbRow.item_code.replace(/^famo-/, '').replace(/-v\d+$/, '');
    merged.push({
      id: dbRow.item_code,
      slug,
      catalog_id: dbRow.virtual_item_id,
      revision: dbRow.revision || 1,
      kind: subtype === 'vehicle' ? 'vehicle' : subtype === 'badge' ? 'title_badge' : 'accessory',
      subtype,
      slot: dbRow.slot || fallbackSlot,
      acquisition: dbRow.acquisition_mode || 'coins',
      price_coins: dbRow.price_coins ?? null,
      price_usd: dbRow.price_usd ?? null,
      min_vip_tier: dbRow.min_vip_tier ?? null,
      tone: dbRow.tone || 'gold',
      style_meta: dbRow.style_meta || {},
      image_url: dbRow.image_url || `/accessories/collection/${slug}.svg`,
      name: dbRow.name_en || dbRow.item_code,
      name_en: dbRow.name_en || dbRow.item_code,
      name_ar: dbRow.name_ar || dbRow.name_en || dbRow.item_code,
      custom_name_en: dbRow.name_en,
      custom_name_ar: dbRow.name_ar,
      sort_order: dbRow.sort_order ?? null,
      updated_at: dbRow.updated_at || null,
      default_duration_days: dbRow.default_duration_days ?? null,
      duration_options: Array.isArray(dbRow.duration_options) ? dbRow.duration_options : [],
      is_seasonal: Boolean(dbRow.is_seasonal),
      season_label_en: dbRow.season_label_en ?? null,
      season_label_ar: dbRow.season_label_ar ?? null,
      season_starts_at: dbRow.season_starts_at ?? null,
      season_ends_at: dbRow.season_ends_at ?? null,
      season_manual_active: Boolean(dbRow.season_manual_active),
      pin_priority: Number(dbRow.pin_priority || 0),
      is_active: dbRow.is_active !== false,
      catalog_status: 'published',
      rewardSource: REWARD_SOURCE_BY_CODE[dbRow.item_code] || null,
    });
  });

  return merged;
}
