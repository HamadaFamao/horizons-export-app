import i18n from '@/i18n';

// Original reusable artwork & pricing presentation registry synchronized with DB store_catalog_items.
const CATALOG_IDS = {
  'championship-sovereign-v1': '7f29be12-fbdf-44c9-a08b-8b00f29fbed8',
  'championship-moonlight-v1': '0ea2e1b0-1667-4f72-ad68-00725de9af20',
  'championship-ember-v1': 'd07d2391-223d-422e-a3a9-ea12fd6a46fb',
  'championship-rose-laurel-v1': '9155a104-f8f9-425a-a9da-285fed5a5a1a',
  'famo-aurora-v1': '771c1c14-7386-435b-a245-f9187fcd7550',
  'famo-velvet-v1': '96744659-9bae-48d4-a6de-00a7b01086b8',
  'famo-regalia-v1': '6ec9af37-c7e1-4751-a4fe-95c92dd7f654',
  'famo-starkeeper-v1': '9e0d4aa2-9774-487a-a905-ea1120564fb3',
  'famo-rose-voice-v1': 'd11c7a0f-ef52-420f-a2f4-652f061c1a20',
  'famo-royal-mark-v1': '93dc9c30-5372-482c-a8af-cf240273add7',
  'famo-rose-chat-v1': 'd26f476d-15f8-4730-a0b7-3276494c8225',
  'famo-ocean-chat-v1': '7c446677-7253-4bd2-a057-a65e2162dcd6',
  'famo-midnight-chat-v1': '7aed0949-d652-4341-a222-a8e3ab329c12',
  'famo-rose-roadster-v1': 'ddf968d5-92b3-4f9f-a184-de6b09c46631',
  'famo-aurora-coupe-v1': '95fb4d97-ca96-459f-ad3d-6546f8ed922c',
  'famo-royal-airship-v1': 'da2447cb-9d94-40d8-aec3-3766ec9b2727',
};

function attachLocalizedNameGetters(baseObj, freeze = true) {
  const { slug } = baseObj;
  Object.defineProperties(baseObj, {
    name: {
      enumerable: true,
      configurable: !freeze,
      get: () => i18n.t(`s4.catalog.items.${slug}`),
    },
    name_ar: {
      enumerable: true,
      configurable: !freeze,
      get: () => i18n.t(`s4.catalog.items.${slug}`, { lng: 'ar' }),
    },
  });
  return freeze ? Object.freeze(baseObj) : baseObj;
}

export function getCatalogItemName(item) {
  if (!item) return '';
  if (item.slug) return i18n.t(`s4.catalog.items.${item.slug}`);
  return item.name || '';
}

const RAW_CHAMPIONSHIP_FRAMES = [
  { id: 'championship-sovereign-v1', slug: 'sovereign', rank: 1, tone: 'gold' },
  { id: 'championship-moonlight-v1', slug: 'moonlight', rank: 2, tone: 'silver' },
  { id: 'championship-ember-v1', slug: 'ember', rank: 3, tone: 'bronze' },
  { id: 'championship-rose-laurel-v1', slug: 'rose-laurel', rank: 10, tone: 'rose' },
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
  catalog_status: 'published',
}));

export const CHAMPIONSHIP_FRAMES = RAW_CHAMPIONSHIP_FRAMES.map((item) =>
  attachLocalizedNameGetters({ ...item }, true)
);

export function frameForRank(rank) {
  return CHAMPIONSHIP_FRAMES.find((item) => rank > 0 && rank <= item.rank) || null;
}

export function accessoryOffer(item) {
  if (item.acquisition === 'vip') {
    return { kind: 'vip', price: null, minVipTier: item.min_vip_tier || 2 };
  }
  if (item.acquisition === 'reward') return { kind: 'reward', price: null };
  if (item.acquisition === 'coins' && Number(item.price_coins) > 0) {
    return { kind: 'coins', price: Number(item.price_coins), priceUsd: Number(item.price_usd || Number(item.price_coins) / 1000) };
  }
  return { kind: 'unpriced', price: null };
}

const RAW_EXTRA_FRAMES = [
  { id: 'famo-aurora-v1', slug: 'aurora', tone: 'teal', price_coins: 2500, price_usd: 2.5 },
  { id: 'famo-velvet-v1', slug: 'velvet', tone: 'violet', price_coins: 3000, price_usd: 3.0 },
].map((item) => ({
  ...item,
  kind: 'accessory',
  subtype: 'avatar_frame',
  revision: 1,
  acquisition: 'coins',
  min_vip_tier: null,
  image_url: `/accessories/championship/${item.slug}.svg`,
  catalog_status: 'published',
}));

const RAW_NEW_DESIGNS = [
  {
    id: 'famo-regalia-v1',
    slug: 'regalia',
    subtype: 'avatar_frame',
    acquisition: 'vip',
    min_vip_tier: 4,
    tone: 'gold',
    kind: 'accessory',
    revision: 1,
    price_coins: null,
    price_usd: null,
    image_url: '/accessories/collection/regalia.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-starkeeper-v1',
    slug: 'starkeeper',
    subtype: 'badge',
    acquisition: 'reward',
    min_vip_tier: null,
    tone: 'gold',
    kind: 'title_badge',
    revision: 1,
    price_coins: null,
    price_usd: null,
    image_url: '/accessories/collection/starkeeper.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-rose-voice-v1',
    slug: 'rose-voice',
    subtype: 'badge',
    acquisition: 'coins',
    min_vip_tier: null,
    tone: 'rose',
    kind: 'title_badge',
    revision: 1,
    price_coins: 1800,
    price_usd: 1.8,
    image_url: '/accessories/collection/rose-voice.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-royal-mark-v1',
    slug: 'royal-mark',
    subtype: 'badge',
    acquisition: 'vip',
    min_vip_tier: 3,
    tone: 'violet',
    kind: 'title_badge',
    revision: 1,
    price_coins: null,
    price_usd: null,
    image_url: '/accessories/collection/royal-mark.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-rose-chat-v1',
    slug: 'rose-chat',
    subtype: 'chat_bubble',
    acquisition: 'reward',
    min_vip_tier: null,
    tone: 'rose',
    kind: 'accessory',
    revision: 1,
    price_coins: null,
    price_usd: null,
    image_url: '/accessories/collection/rose-chat.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-ocean-chat-v1',
    slug: 'ocean-chat',
    subtype: 'chat_bubble',
    acquisition: 'coins',
    min_vip_tier: null,
    tone: 'teal',
    kind: 'accessory',
    revision: 1,
    price_coins: 2000,
    price_usd: 2.0,
    image_url: '/accessories/collection/ocean-chat.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-midnight-chat-v1',
    slug: 'midnight-chat',
    subtype: 'chat_bubble',
    acquisition: 'vip',
    min_vip_tier: 2,
    tone: 'violet',
    kind: 'accessory',
    revision: 1,
    price_coins: null,
    price_usd: null,
    image_url: '/accessories/collection/midnight-chat.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-rose-roadster-v1',
    slug: 'rose-roadster',
    subtype: 'vehicle',
    acquisition: 'reward',
    min_vip_tier: null,
    tone: 'rose',
    kind: 'vehicle',
    revision: 1,
    price_coins: null,
    price_usd: null,
    image_url: '/accessories/collection/rose-roadster.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-aurora-coupe-v1',
    slug: 'aurora-coupe',
    subtype: 'vehicle',
    acquisition: 'coins',
    min_vip_tier: null,
    tone: 'teal',
    kind: 'vehicle',
    revision: 1,
    price_coins: 8500,
    price_usd: 8.5,
    image_url: '/accessories/collection/aurora-coupe.svg',
    catalog_status: 'published',
  },
  {
    id: 'famo-royal-airship-v1',
    slug: 'royal-airship',
    subtype: 'vehicle',
    acquisition: 'vip',
    min_vip_tier: 5,
    tone: 'gold',
    kind: 'vehicle',
    revision: 1,
    price_coins: null,
    price_usd: null,
    image_url: '/accessories/collection/royal-airship.svg',
    catalog_status: 'published',
  },
];

const RAW_ALL_STORE_ITEMS = [
  ...RAW_CHAMPIONSHIP_FRAMES,
  ...RAW_EXTRA_FRAMES,
  ...RAW_NEW_DESIGNS,
];

export const STORE_COLLECTION = RAW_ALL_STORE_ITEMS.map((item) =>
  attachLocalizedNameGetters({ ...item, catalog_id: CATALOG_IDS[item.id] }, true)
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
    },
    false
  )
);
