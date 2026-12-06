import i18n from '@/i18n';

export const CONTENT_CATEGORIES = [
  { id: 'daily', labelAr: 'يوميات', labelEn: 'Daily', type: 'photo', tag: '#يوميات' },
  { id: 'story', labelAr: 'قصص وكتابة', labelEn: 'Stories', type: 'text', tag: '#قصة' },
  { id: 'cooking', labelAr: 'طبخ ووصفات', labelEn: 'Cooking', type: 'photo', tag: '#طبخ' },
  { id: 'travel', labelAr: 'سفر وفلوجات', labelEn: 'Travel', type: 'photo', tag: '#سفر' },
  { id: 'funny', labelAr: 'كوميديا ومقالب', labelEn: 'Comedy', type: 'video', tag: '#كوميديا' },
  { id: 'competitions', labelAr: 'مسابقات وتحديات', labelEn: 'Challenges', type: 'video', tag: '#مسابقة' },
];

const LEGACY_CATEGORY_SET = new Set(CONTENT_CATEGORIES.map((c) => c.id));

const STUDIO_DEFS = [
  {
    id: 'create',
    type: 'video',
    color: '#7c3aed',
    photo: '1455390582262-044cdead277a',
    nameAr: 'النشر والفيديو',
    nameEn: 'Create & Reels',
    headlineAr: 'صوّر، اكتب، وانشر ريلز وصور احترافية بتصنيفات جاهزة',
    headlineEn: 'Publish videos, photos, and stories with smart categories',
    hintAr: 'اختر التصنيف (يوميات، طبخ، سفر، كوميديا...) وانطلق فوراً',
    hintEn: 'Pick a category (Daily, Cooking, Travel, Comedy...) and publish fast',
  },
  {
    id: 'podcast',
    type: 'video',
    color: '#a36543',
    photo: '1668605335608-0b74662e45e2',
    nameAr: 'البودكاست',
    nameEn: 'Podcast Studio',
    headlineAr: 'استوديو بودكاست سينمائي يجمعك بضيفك بإضاءة وألوان موحّدة',
    headlineEn: 'Unified cinematic podcast studio for hosts and guests',
    hintAr: 'توحيد تلقائي للألوان والإضاءة مع خيار الكروما أو العزل الذكي',
    hintEn: 'Shared lighting & color grading with Chroma Key or Smart AI mode',
  },
  {
    id: 'gaming',
    type: 'video',
    color: '#2563eb',
    photo: '1542751371-adc38448a05e',
    nameAr: 'استوديو الألعاب',
    nameEn: 'Gaming & Screen',
    headlineAr: 'بث الألعاب مباشرة مع مشاركة الشاشة ومقاطع اللعب',
    headlineEn: 'Stream live gameplay with Screen Share & upload highlights',
    hintAr: 'تفعيل مشاركة الشاشة متاح داخل البث المباشر للألعاب بضغطة واحدة',
    hintEn: 'Launch Live Broadcast and tap Screen Share directly from the studio bar',
  },
  {
    id: 'music',
    type: 'audio',
    color: '#0d9488',
    photo: '1511379938547-c1f69419868d',
    nameAr: 'الصوت والموسيقى',
    nameEn: 'Audio & Music',
    headlineAr: 'مكتبة فامو المرخّصة وإدارة مقاطع الصوت القصيرة (حتى 60ث)',
    headlineEn: 'Licensed Famo audio library & protected short-clip uploads',
    hintAr: 'المقاطع الخاصة بحد أقصى 60 ثانية، والنشر العام يتم بعد مراجعة الإدارة',
    hintEn: 'Personal clips cap at 60s; global sharing requires admin review',
  },
  {
    id: 'live',
    type: 'video',
    color: '#e11d48',
    photo: '1493225457124-a3eb161ffa5f',
    nameAr: 'البث المباشر',
    nameEn: 'Live Studio',
    headlineAr: 'إدارة البث المباشر، طبقات الشاشة، الاستطلاعات وأهداف الهدايا',
    headlineEn: 'Go live with screen overlays, polls, PK duels, and gift goals',
    hintAr: 'جهّز عنوان البث وطبقات الشاشة أو تصفح البثوث الحالية',
    hintEn: 'Prepare your live stage overlays or browse active streams',
  },
  {
    id: 'earnings',
    type: 'text',
    color: '#d97706',
    photo: '1554224155-6726b3ff858f',
    nameAr: 'الأرباح والمتجر',
    nameEn: 'Earnings & Store',
    headlineAr: 'تتبّع جواهرك، أرباح الهدايا، المتجر الرقمي، وطلبات السحب',
    headlineEn: 'Track gems, gift earnings, digital store sales, and withdrawals',
    hintAr: 'إدارة شاملة لدخل المبدعين والوصول السريع للمتجر الرقمي والمحفظة',
    hintEn: 'Manage creator monetization, digital store, and payout wallet',
  },
];

function isArabicLocale() {
  return String(i18n?.language || '').toLowerCase().startsWith('ar');
}

export const creatorStudios = STUDIO_DEFS.map((def) => ({
  id: def.id,
  type: def.type,
  color: def.color,
  photo: def.photo,
  get label() {
    return isArabicLocale() ? def.nameAr : def.nameEn;
  },
  get en() {
    return def.nameEn;
  },
  get ar() {
    return def.nameAr;
  },
  get headline() {
    return isArabicLocale() ? def.headlineAr : def.headlineEn;
  },
  get arabicHeadline() {
    return def.headlineAr;
  },
  get hint() {
    return isArabicLocale() ? def.hintAr : def.hintEn;
  },
  get arabicHint() {
    return def.hintAr;
  },
  get alt() {
    return isArabicLocale() ? def.nameAr : def.nameEn;
  },
}));

export function resolveLegacyStudioCategory(rawId) {
  const clean = String(rawId || '').trim().toLowerCase();
  return LEGACY_CATEGORY_SET.has(clean) ? clean : 'daily';
}

export function studioById(id) {
  const clean = String(id || '').trim().toLowerCase();
  if (LEGACY_CATEGORY_SET.has(clean)) {
    return creatorStudios[0];
  }
  return creatorStudios.find((studio) => studio.id === clean) || creatorStudios[0];
}
