// Pure JS registry for FAMO's 6 standalone, public, mobile-first executive partner presentations.
// Zero React or Supabase imports so Node unit tests can import this directly.

export const PRESENTATION_SLUGS = Object.freeze({
  CREATOR_FAMILY_MANAGER: 'creator-family-manager',
  CONTENT_CREATORS: 'content-creators',
  ADVERTISING_AGENCY: 'advertising-agency',
  DIGITAL_CREATOR: 'digital-creator',
  RECHARGE_AGENT: 'recharge-agent',
  REGIONAL_DIRECTOR: 'regional-director',
});

export const PRESENTATION_LIST = Object.freeze([
  PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER,
  PRESENTATION_SLUGS.CONTENT_CREATORS,
  PRESENTATION_SLUGS.ADVERTISING_AGENCY,
  PRESENTATION_SLUGS.DIGITAL_CREATOR,
  PRESENTATION_SLUGS.RECHARGE_AGENT,
  PRESENTATION_SLUGS.REGIONAL_DIRECTOR,
]);

export const DEFAULT_PUBLIC_PAYOUT_TIERS = Object.freeze([
  { min_gems: 10000, payout_usd: 5 },
  { min_gems: 15000, payout_usd: 8 },
  { min_gems: 20000, payout_usd: 11 },
  { min_gems: 25000, payout_usd: 14 },
  { min_gems: 30000, payout_usd: 17 },
  { min_gems: 40000, payout_usd: 23 },
  { min_gems: 50000, payout_usd: 30 },
  { min_gems: 75000, payout_usd: 46 },
  { min_gems: 100000, payout_usd: 65 },
  { min_gems: 150000, payout_usd: 100 },
  { min_gems: 200000, payout_usd: 140 },
  { min_gems: 250000, payout_usd: 175 },
  { min_gems: 300000, payout_usd: 210 },
  { min_gems: 350000, payout_usd: 245 },
  { min_gems: 400000, payout_usd: 280 },
  { min_gems: 450000, payout_usd: 315 },
  { min_gems: 500000, payout_usd: 350 },
  { min_gems: 600000, payout_usd: 420 },
  { min_gems: 700000, payout_usd: 490 },
  { min_gems: 800000, payout_usd: 560 },
  { min_gems: 1000000, payout_usd: 700 },
]);

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function fmt(value) {
  return Number(value || 0).toLocaleString('en-US');
}

export function isArabicPresentationLocale(locale) {
  return String(locale || '').toLowerCase().startsWith('ar');
}

export function extractPresentationLiveMetrics(liveConfig = {}, payoutTiers = []) {
  const cfg = liveConfig && typeof liveConfig === 'object' ? liveConfig : {};
  const dual = cfg.dual_track_agencies && typeof cfg.dual_track_agencies === 'object' ? cfg.dual_track_agencies : {};
  const sp = cfg.influencer_sponsorships && typeof cfg.influencer_sponsorships === 'object' ? cfg.influencer_sponsorships : {};
  const div = cfg.regional_divisions && typeof cfg.regional_divisions === 'object' ? cfg.regional_divisions : {};
  const cb = div.competition_bonuses && typeof div.competition_bonuses === 'object' ? div.competition_bonuses : {};
  const adPricing = cfg.ad_pricing && typeof cfg.ad_pricing === 'object' ? cfg.ad_pricing : {};
  const dailyRates = adPricing.daily_rates_coins && typeof adPricing.daily_rates_coins === 'object' ? adPricing.daily_rates_coins : {};
  const geoMult = adPricing.geo_multipliers && typeof adPricing.geo_multipliers === 'object' ? adPricing.geo_multipliers : {};
  const ct = cfg.creator_tiers && typeof cfg.creator_tiers === 'object' ? cfg.creator_tiers : {};
  const t1 = ct.tier1_post_gifts || {};
  const t2 = ct.tier2_view_rewards || {};
  const t3 = ct.tier3_profile_gifts || {};

  const bulkTiers =
    Array.isArray(cfg.recharge_agent_bulk_tiers) && cfg.recharge_agent_bulk_tiers.length > 0
      ? cfg.recharge_agent_bulk_tiers
      : [
          { min_usd: 1000, max_usd: 4999, base_coins: 1000000, bonus_coins: 100000, bonus_percent: 10 },
          { min_usd: 5000, max_usd: 9999, base_coins: 5000000, bonus_coins: 750000, bonus_percent: 15 },
          { min_usd: 10000, max_usd: 19999, base_coins: 10000000, bonus_coins: 2000000, bonus_percent: 20 },
          { min_usd: 20000, max_usd: null, base_coins: 20000000, bonus_coins: 5000000, bonus_percent: 25 },
        ];

  const cleanTiers =
    Array.isArray(payoutTiers) && payoutTiers.filter((t) => t && t.is_active !== false && num(t.payout_usd, 0) > 0).length > 0
      ? payoutTiers.filter((t) => t && t.is_active !== false && num(t.payout_usd, 0) > 0)
      : DEFAULT_PUBLIC_PAYOUT_TIERS;

  return {
    coinsPerUsd: num(cfg.coins_per_usd, 1000),
    leaderCommissionPct: Math.round(num(cfg.leader_commission_rate, 0.2) * 1000) / 10,
    leaderGemUsdRate: num(cfg.leader_gem_usd_rate, 0.0005),
    creatorReferralPct: num(dual.creator_referral_rate_pct, 5),
    creatorReferralDays: num(dual.creator_referral_window_days, 90),
    adCommissionPct: num(dual.ad_agency_commission_pct, 8),
    adNewClientPct: num(dual.ad_agency_new_client_referral_rate_pct, 5),
    adNewClientDays: num(dual.ad_agency_new_client_window_days, 90),
    spFeePct: num(sp.platform_fee_pct, 15),
    spMinCoins: num(sp.min_budget_coins, 5000),
    spMaxSplitPct: num(sp.max_agency_split_pct, 50),
    divFamilyAdPct: num(div.default_family_ad_rate_pct, 3),
    divRechargePct: num(div.default_recharge_volume_rate_pct, 1.5),
    compBonuses: {
      dailyPct: num(cb.daily_pct, 5),
      dailyCoins: num(cb.daily_podium_bonus_coins, 250),
      weeklyPct: num(cb.weekly_pct, 10),
      weeklyCoins: num(cb.weekly_podium_bonus_coins, 500),
      monthlyPct: num(cb.monthly_pct, 12),
      monthlyCoins: num(cb.monthly_podium_bonus_coins, 2000),
      yearlyPct: num(cb.yearly_seasonal_pct, 15),
      yearlyCoins: num(cb.yearly_seasonal_podium_bonus_coins, 5000),
      pkLivePct: num(cb.pk_live_pct, 8),
      pkLiveCoins: num(cb.pk_live_podium_bonus_coins, 500),
      arcadePct: num(cb.arcade_templates_pct, 8),
    },
    dailyRates: {
      promoted_post: num(dailyRates.promoted_post, 1500),
      promoted_room_live: num(dailyRates.promoted_room_live, 2500),
      banner: num(dailyRates.banner, 3000),
      carousel_shelf: num(dailyRates.carousel_shelf, 4000),
    },
    geoMultipliers: {
      single_country: num(geoMult.single_country, 1),
      multi_country: num(geoMult.multi_country, 1.4),
      global: num(geoMult.global, 1.8),
    },
    creatorTiers: {
      t1Followers: num(t1.min_followers, 500),
      t1RoomLevel: num(t1.min_room_level, 5),
      t1Views: num(t1.min_video_views, 1000),
      t2Followers: num(t2.min_followers, 1000),
      t2Views: num(t2.min_video_views, 5000),
      t2GemsPer1k: num(t2.gems_per_1000_views, 200),
      t3Followers: num(t3.min_followers, 10000),
      t3Hours: num(t3.min_broadcast_hours, 300),
    },
    bulkTiers,
    payoutTiers: cleanTiers,
    withdrawalStartDay: num(cfg.withdrawal_cycle?.window_start_day, 1),
    withdrawalEndDay: num(cfg.withdrawal_cycle?.window_end_day, 7),
  };
}

export function getPresentationSummaryCard(slug, { locale = 'en', liveConfig = {}, payoutTiers = [] } = {}) {
  const spec = getPresentationSpec(slug, { locale, liveConfig, payoutTiers });
  return {
    slug: spec.slug,
    categoryTag: spec.categoryTag,
    title: spec.title,
    subtitle: spec.subtitle,
    theme: spec.theme,
    headlineStats: spec.heroStats.slice(0, 2),
  };
}

export function getPresentationSpec(slug, { locale = 'en', liveConfig = {}, payoutTiers = [] } = {}) {
  const ar = isArabicPresentationLocale(locale);
  const m = extractPresentationLiveMetrics(liveConfig, payoutTiers);
  const effectiveSlug = PRESENTATION_LIST.includes(slug) ? slug : PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER;
  const minComp = Math.min(
    m.compBonuses.dailyPct,
    m.compBonuses.weeklyPct,
    m.compBonuses.monthlyPct,
    m.compBonuses.yearlyPct,
    m.compBonuses.pkLivePct,
    m.compBonuses.arcadePct
  );
  const maxComp = Math.max(
    m.compBonuses.dailyPct,
    m.compBonuses.weeklyPct,
    m.compBonuses.monthlyPct,
    m.compBonuses.yearlyPct,
    m.compBonuses.pkLivePct,
    m.compBonuses.arcadePct
  );

  if (effectiveSlug === PRESENTATION_SLUGS.CREATOR_FAMILY_MANAGER) {
    return {
      slug: effectiveSlug,
      theme: {
        key: 'indigo',
        heroGradient: 'linear-gradient(135deg, #312e81 0%, #4f46e5 52%, #0f172a 100%)',
        twHero: 'from-indigo-900 via-indigo-600 to-slate-950',
        twAccentText: 'text-indigo-700 dark:text-indigo-300',
        twAccentBg: 'bg-indigo-50 dark:bg-indigo-950/40',
        twAccentBorder: 'border-indigo-200 dark:border-indigo-800/80',
        accentHex: '#4f46e5',
      },
      categoryTag: ar ? 'عرض الشراكة التنفيذي · إدارة العائلات' : 'Executive Partner Deck · Family Management',
      title: ar ? 'مدير عائلة المبدعين' : 'Creator Family Manager',
      subtitle: ar
        ? 'ابنِ عائلتك الإبداعية على فامو، طوّر المضيفين وصنّاع المحتوى، وحقق عمولة شهرية مستمرة بشفافية كاملة وسحب ذاتي مباشر للأعضاء.'
        : 'Build and lead your Creator Family on FAMO, coach live hosts & creators, and earn transparent recurring commissions with direct self-withdrawal for every member.',
      heroTagline: ar
        ? 'قيادة بلا وساطة مالية · أرباح تلقائية · استوديو اجتماعات متكامل'
        : 'Zero Custody Hassle · Automated Commissions · Built-in Meeting Studio',
      heroStats: [
        { value: `${m.leaderCommissionPct}%`, label: ar ? 'عمولة مدير العائلة' : 'Leader Gem Commission' },
        { value: `${m.creatorReferralPct}%`, label: ar ? `عمولة الإحالات (${m.creatorReferralDays} يوم)` : `Referral Bonus (${m.creatorReferralDays}d)` },
        { value: `${fmt(m.payoutTiers[0]?.min_gems || 10000)}`, label: ar ? 'أدنى فئة جواهر للسحب' : 'Min Fixed Gem Tier' },
        { value: `${m.withdrawalStartDay}–${m.withdrawalEndDay}`, label: ar ? 'نافذة السحب الشهري' : 'Monthly Payout Window' },
      ],
      valuePillars: ar
        ? [
            { title: 'عمولة شفافة وتلقائية', desc: `تُضاف عمولتك (${m.leaderCommissionPct}%) تلقائياً إلى محفظتك الموحدة مع سجل مفصّل يوضح الرصيد السابق وكل حركة باليوم والساعة ومصدرها.` },
            { title: 'سحب ذاتي مباشر للأعضاء', desc: 'يسحب كل عضو أرباحه بنفسه عبر وسيلة الدفع المناسبة له دون وساطة مدير العائلة، مما يزيل العبء المالي ويعزز ثقة المبدعين.' },
            { title: 'مرونة كاملة بدون منافسة مغلقة', desc: 'يمكن لمبدعيك ومصمميك التعاون مع وكالات الإعلان المعتمدة لتحقيق دخل إضافي دون مغادرة عائلتك أو خسارة عمولتك.' },
            { title: 'مسار ترقية إلى وكالة شاملة', desc: 'يمكنك مستقبلاً دمج وكالة إعلانات أو وكالة شحن في نفس كيانك الموثّق دون إعادة رفع الهوية أو السيلفي.' },
          ]
        : [
            { title: 'Transparent Automated Payouts', desc: `Your ${m.leaderCommissionPct}% commission posts directly to your unified Gems wallet with a timestamped ledger tracking opening balance, sources, and every movement.` },
            { title: 'Direct Member Self-Withdrawal', desc: 'Every member withdraws directly via their preferred method—zero custody risk, higher creator trust, and zero manual payout distribution burden.' },
            { title: 'Open Collaboration Ecosystem', desc: 'Your affiliated creators and designers can collaborate with Certified Ad Agencies for extra income without ever leaving your Creator Family.' },
            { title: 'Seamless Full-Service Upgrade', desc: 'Merge Advertising or Recharge capabilities later under your same verified identity with no ID or selfie re-upload required.' },
          ],
      earningPrograms: ar
        ? [
            { tag: 'مصدر الدخل 1', rate: `${m.leaderCommissionPct}%`, title: 'عمولة الجواهر من نشاط أعضاء العائلة', desc: `تحتسب تلقائياً على الجواهر التي يحققها المضيفون وصنّاع المحتوى في الغرف الصوتية والبث المباشر والهدايا (السعر المرجعي: $${m.leaderGemUsdRate} لكل جوهرة).` },
            { tag: 'مصدر الدخل 2', rate: `${m.creatorReferralPct}%`, title: 'عمولة إحالة المستخدمين والشحن', desc: `عمولة مستمرة لمدة ${m.creatorReferralDays} يوماً لكل مستخدم جديد ينضم عبر رابط الإحالة الخاص بوكالتك.` },
            { tag: 'مصدر الدخل 3', rate: 'مسابقات', title: 'إنجازات العائلة وتصنيف الصدارة', desc: 'فرص فوز أسبوعية وشهرية وموسمية ومباريات PK ترفع ظهور عائلتك وتجذب المضيفين الجدد والداعمين.' },
          ]
        : [
            { tag: 'Stream 1', rate: `${m.leaderCommissionPct}%`, title: 'Recurring Family Gem Commission', desc: `Calculated automatically on gems earned by your hosts & creators across Voice Rooms, Live Broadcasts, and gifts (reference rate: $${m.leaderGemUsdRate} / gem).` },
            { tag: 'Stream 2', rate: `${m.creatorReferralPct}%`, title: 'User & Recharge Referral Bonus', desc: `Ongoing ${m.creatorReferralDays}-day attribution bonus on every new user onboarded through your agency referral link.` },
            { tag: 'Stream 3', rate: 'Events', title: 'Family Achievements & Leaderboards', desc: 'Daily, weekly, monthly, seasonal, and Team PK rankings that boost visibility and attract high-performing hosts.' },
          ],
      rateTables: [
        {
          title: ar ? 'فئات تحويل الجواهر الثابتة (السحب الذاتي الشهري)' : 'Fixed Gem Withdrawal Tiers (Direct Monthly Payout)',
          columns: ar ? ['فئة الجواهر الثابتة', 'القيمة بالدولار (USD)'] : ['Fixed Gem Tier', 'Payout (USD)'],
          rows: m.payoutTiers
            .filter((t) => [10000, 20000, 30000, 50000, 75000, 100000, 150000, 250000, 500000, 1000000].includes(num(t.min_gems, 0)))
            .map((t) => [
              ar ? `${fmt(t.min_gems)} جوهرة` : `${fmt(t.min_gems)} Gems`,
              `$${num(t.payout_usd, 0).toFixed(2)}`,
            ]),
        },
      ],
      platformTools: ar
        ? [
            'لوحة أعضاء العائلة مرتّبة حسب الأكثر أرباحاً في كل دورة مع إجمالي الجواهر لكل عضو.',
            'إدارة المشرفين وتحديد صلاحياتهم داخل العائلة.',
            'استوديو اجتماعات العائلة: شات مدمج، قائمة الحضور، قبول طلبات الصعود للمشاركة، مرفقات وصور، وتصغير الاجتماع أثناء تصفح التطبيق.',
            'تسجيل اجتماعات العائلة: 60 دقيقة مجانية أسبوعياً تُحفظ لمدة 48 ساعة للأعضاء الغائبين، مع إمكانية التمديد بالعملات.',
            'شات العائلة المحمي مع معاينة الصور مباشرة داخل المحادثة.',
            'سجل تفصيلي لحركة الجواهر ومصدرها + نموذج سحب موحد مع المحفظة الشخصية.',
          ]
        : [
            'Top-earner member leaderboard per cycle with transparent member gem totals.',
            'Family Moderators panel to delegate day-to-day community supervision.',
            'Family Meeting Studio: inline chat, participant list, raise-hand/stage approval, image/file sharing, and floating minimize bar.',
            'Meeting Recordings: 60 free weekly minutes saved for 48 hours so absent members can catch up, expandable with Coins.',
            'Dedicated Family Chat with inline full-size image viewing.',
            'Detailed Gems & Source Ledger integrated with one unified withdrawal request form.',
          ],
      onboardingSteps: ar
        ? [
            { step: '01', title: 'استلام دعوة الشراكة الخاصة', desc: 'تصلك الدعوة المباشرة عبر رسائل فامو الرسمية برقم حسابك (#ID).' },
            { step: '02', title: 'تعبئة البيانات وتوثيق الهوية', desc: 'أرفق صورة الهوية (أمامي) وصورة سيلفي مباشرة عبر كاميرا فامو داخل صفحة العرض.' },
            { step: '03', title: 'مراجعة الإدارة والاعتماد', desc: 'يُراجع فريق الإدارة طلبك ويعتمد العائلة (مع خيار تأمين مالي مسترد عند الحاجة فقط).' },
            { step: '04', title: 'انطلاق العائلة واستقطاب المضيفين', desc: 'تظهر شارة الوكالة ولوحة الإدارة مباشرة لتبدأ بناء فريقك وتحقيق العمولات.' },
          ]
        : [
            { step: '01', title: 'Receive Private HQ Invitation', desc: 'Get your direct partner offer link bound to your FAMO account (#ID).' },
            { step: '02', title: 'Submit Details & Live KYC', desc: 'Upload your ID front side and capture a live selfie via FAMO Camera directly on the offer page.' },
            { step: '03', title: 'HQ Review & Approval', desc: 'Administration reviews your file and activates your family (optional refundable deposit only if requested).' },
            { step: '04', title: 'Launch & Grow Your Team', desc: 'Your verified badge and Family HQ dashboard activate immediately so you can recruit hosts and earn.' },
          ],
      termsHighlights: ar
        ? [
            `نافذة إرسال طلبات السحب من يوم ${m.withdrawalStartDay} إلى يوم ${m.withdrawalEndDay} من كل شهر عند فتح الدورة من لوحة الإدارة، بطلب واحد لكل مستخدم في كل دورة.`,
            'يختار كل عضو بنفسه فئة الجواهر الثابتة المطلوب سحبها ويحتفظ بباقي رصيد الجواهر في محفظته.',
            'يُحدّد الحد الأدنى للسحب حسب وسيلة الدفع المختارة (PayPal، وكيل الشحن الرسمي، المحافظ المحلية، أو التحويل البنكي).',
            'الالتزام بالسن القانوني (18+ أو أعلى حسب قوانين الدولة) ومنع الحسابات الوهمية أو الرسوم المخفية.',
          ]
        : [
            `Withdrawals open days ${m.withdrawalStartDay}–${m.withdrawalEndDay} each month when opened by HQ, limited to 1 request per user per cycle.`,
            'Members pick any fixed gem tier to withdraw and keep all remaining gems safely in their wallet.',
            'Minimum payout follows the chosen payout method (PayPal, Official Recharge Agent, local wallets, or bank transfer).',
            'Strict legal-age compliance (18+ or local majority), zero fake accounts, and zero hidden member fees.',
          ],
      safeguards: ar
        ? [
            'لا يمكن لمدير العائلة سحب أرباح الأعضاء نيابةً عنهم — حماية مالية كاملة للطرفين.',
            'سجل محاسبي غير قابل للتلاعب يوضح الرصيد السابق وكل حركة وتاريخها ومصدرها.',
            'عند طلب تأمين مالي مسترد اختياري يُحفظ في حساب احتياطي مقيّد ولا يُصرف من فامو ويُسترد عند الإغلاق السليم.',
          ]
        : [
            'Leaders cannot withdraw pooled member earnings—protecting both creators and managers.',
            'Immutable timestamped ledger displaying opening balances, commissions, gifts, and deductions.',
            'Any optional refundable security deposit is held in a dedicated restricted bank reserve and refunded on clean closure.',
          ],
      ctaTitle: ar ? 'جاهز لقيادة عائلة مبدعين ناجحة على فامو؟' : 'Ready to Lead a Top Creator Family on FAMO?',
      ctaSubtitle: ar
        ? 'تواصل مع إدارة فامو أو أحد المديرين الإقليميين للحصول على رابط التأسيس المباشر الخاص بحسابك.'
        : 'Connect with FAMO Administration or a Regional Director to receive your private onboarding invitation.',
    };
  }

  if (effectiveSlug === PRESENTATION_SLUGS.CONTENT_CREATORS) {
    return {
      slug: effectiveSlug,
      theme: {
        key: 'rose',
        heroGradient: 'linear-gradient(135deg, #881337 0%, #e11d48 52%, #0f172a 100%)',
        twHero: 'from-rose-950 via-rose-600 to-slate-950',
        twAccentText: 'text-rose-700 dark:text-rose-300',
        twAccentBg: 'bg-rose-50 dark:bg-rose-950/40',
        twAccentBorder: 'border-rose-200 dark:border-rose-800/80',
        accentHex: '#e11d48',
      },
      categoryTag: ar ? 'دليل المبدعين التنفيذي · البث والمحتوى' : 'Creator Growth Deck · Live & Content',
      title: ar ? 'صنّاع المحتوى والمبدعون والمذيعون' : 'Content Creators & Live Hosts',
      subtitle: ar
        ? 'حوّل شغفك وموهبتك إلى دخل حقيقي ومستمر عبر البث المباشر، الغرف الصوتية، هدايا المنشورات، مكافآت المشاهدات، وإعلانات المشاهير الاختيارية.'
        : 'Turn your voice, creativity, and audience into sustainable income through Live Streams, Voice Rooms, Post Gifts, View Rewards, and voluntary Celebrity Video Ads.',
      heroTagline: ar
        ? '5 مسارات ربح · سحب ذاتي مباشر · تحكم كامل في أسعار إعلاناتك'
        : '5 Income Streams · Direct Self-Payouts · Full Control Over Ad Pricing',
      heroStats: [
        { value: `${fmt(m.creatorTiers.t2GemsPer1k)}`, label: ar ? 'جوهرة / 1,000 مشاهدة مؤهلة' : 'Gems / 1,000 Qualified Views' },
        { value: `${fmt(m.payoutTiers[0]?.min_gems || 10000)}`, label: ar ? 'أدنى جواهر للسحب ($5)' : 'Min Withdrawal (10k Gems)' },
        { value: '10k+', label: ar ? 'متابع لبرنامج إعلانات المشاهير' : 'Followers for Celebrity Ads' },
        { value: `${m.withdrawalStartDay}–${m.withdrawalEndDay}`, label: ar ? 'أيام السحب كل شهر' : 'Monthly Payout Days' },
      ],
      valuePillars: ar
        ? [
            { title: 'سحب مباشر بدون وسطاء', desc: 'أرباحك من الجواهر لك وحدك بالكامل — تختار فئة الجواهر التي تريد سحبها في أيام السحب وتحتفظ بالباقي في محفظتك.' },
            { title: 'تدرّج واضح في مستويات الربح', desc: 'من 500 متابع فقط تفتح هدايا المنشورات، ثم مكافآت المشاهدات، ثم هدايا الملف الشخصي، وحتى تعاون العلامات التجارية.' },
            { title: 'استقلالية تامة مع الوكالات', desc: 'يمكنك الانضمام لعائلة مبدعين للتطوير، وفي نفس الوقت التعاون مع أي وكالة إعلانات أو رفض أي عرض إعلاني لا يناسبك.' },
            { title: 'أدوات إنتاج وبث احترافية', desc: 'فلاتر وتجميل AR متقدمة (DeepAR)، قوالب فيديو، غرف صوتية عالية الجودة، ومنافسات PK حماسية.' },
          ]
        : [
            { title: '100% Direct Self-Payouts', desc: 'Your earned Gems belong directly to you—pick any fixed gem tier to withdraw and keep the remaining balance safely in your wallet.' },
            { title: 'Clear Unlock Milestones', desc: 'Start monetizing post gifts at just 500 followers, unlock view rewards next, then profile gifts and brand sponsorship deals.' },
            { title: 'Creative Independence', desc: 'Join a Creator Family for coaching while freely collaborating with Ad Agencies—always keeping the right to accept or decline any ad brief.' },
            { title: 'Pro Studio & AR Tools', desc: 'Built-in DeepAR beauty & 3D effects, video templates, crystal-clear Voice Rooms, and exciting Team PK competitions.' },
          ],
      earningPrograms: ar
        ? [
            { tag: 'البث والغرف', rate: 'هدايا حية', title: 'الهدايا المباشرة في البث والغرف الصوتية', desc: 'استقبل هدايا تفاعلية عالية الجودة من جمهورك أثناء البث المباشر أو داخل الغرف الصوتية ومباريات PK وتتحول تلقائياً إلى جواهر.' },
            { tag: 'المستوى 1', rate: `${fmt(m.creatorTiers.t1Followers)}+ متابع`, title: 'هدايا المنشورات والفيديوهات', desc: `تُفعَّل عند تحقيق ${fmt(m.creatorTiers.t1Followers)} متابع أو مستوى غرفة ${m.creatorTiers.t1RoomLevel}+ مع ${fmt(m.creatorTiers.t1Views)} مشاهدة وسجل نظيف.` },
            { tag: 'المستوى 2', rate: `${fmt(m.creatorTiers.t2GemsPer1k)} جوهرة/1K`, title: 'مكافآت مشاهدات الفيديو', desc: `عند وصولك إلى ${fmt(m.creatorTiers.t2Followers)} متابع و${fmt(m.creatorTiers.t2Views)} مشاهدة تحصل على جواهر إضافية على كل 1,000 مشاهدة مؤهلة.` },
            { tag: 'إعلانات المشاهير', rate: 'سعرك الخاص', title: 'تفويض إعلانات الفيديو والعلامات التجارية', desc: 'بعد تخطي 10,000 متابع + 100 ساعة بث + 100 ساعة مشاهدات فيديو يمكنك تفعيل الترشيح الاختياري وتحديد الحد الأدنى لسعرك ومدتك.' },
          ]
        : [
            { tag: 'Live & Voice', rate: 'Live Gifts', title: 'Real-Time Broadcast & Voice Room Gifts', desc: 'Receive animated interactive gifts during Live Broadcasts, Voice Rooms, and PK battles—automatically credited as Gems.' },
            { tag: 'Tier 1', rate: `${fmt(m.creatorTiers.t1Followers)}+`, title: 'Post & Short-Video Gifts', desc: `Unlocks at ${fmt(m.creatorTiers.t1Followers)} followers or Room Level ${m.creatorTiers.t1RoomLevel}+ with ${fmt(m.creatorTiers.t1Views)} video views and clean standing.` },
            { tag: 'Tier 2', rate: `${fmt(m.creatorTiers.t2GemsPer1k)} / 1K Views`, title: 'Video View Rewards Program', desc: `Reach ${fmt(m.creatorTiers.t2Followers)} followers and ${fmt(m.creatorTiers.t2Views)} views to earn automatic Gems per 1,000 qualified views.` },
            { tag: 'Brand Deals', rate: 'Your Price', title: 'Celebrity Video-Ad Collaborations', desc: 'At 10,000+ followers + 100h live + 100h video views, opt in voluntarily, set your minimum price & duration, and accept/decline each brief freely.' },
          ],
      rateTables: [
        {
          title: ar ? 'متطلبات مستويات ربح المبدعين' : 'Creator Monetization Tier Requirements',
          columns: ar ? ['المستوى / البرنامج', 'الشرط الأساسي', 'الميزة / العائد'] : ['Tier / Program', 'Core Requirement', 'Reward / Benefit'],
          rows: [
            [
              ar ? 'المستوى 1: هدايا المنشورات' : 'Tier 1: Post Gifts',
              ar ? `${fmt(m.creatorTiers.t1Followers)} متابع + ${fmt(m.creatorTiers.t1Views)} مشاهدة (أو غرفة ${m.creatorTiers.t1RoomLevel})` : `${fmt(m.creatorTiers.t1Followers)} followers + ${fmt(m.creatorTiers.t1Views)} views (or Lvl ${m.creatorTiers.t1RoomLevel} room)`,
              ar ? 'استقبال الهدايا على المنشورات' : 'Receive gifts on posts',
            ],
            [
              ar ? 'المستوى 2: مكافآت المشاهدات' : 'Tier 2: View Rewards',
              ar ? `${fmt(m.creatorTiers.t2Followers)} متابع + ${fmt(m.creatorTiers.t2Views)} مشاهدة` : `${fmt(m.creatorTiers.t2Followers)} followers + ${fmt(m.creatorTiers.t2Views)} views`,
              ar ? `${fmt(m.creatorTiers.t2GemsPer1k)} جوهرة / 1,000 مشاهدة` : `${fmt(m.creatorTiers.t2GemsPer1k)} Gems / 1,000 views`,
            ],
            [
              ar ? 'المستوى 3: هدايا الملف الشخصي' : 'Tier 3: Profile Gifts',
              ar ? `${fmt(m.creatorTiers.t3Followers)} متابع + ${fmt(m.creatorTiers.t3Hours)} ساعة بث` : `${fmt(m.creatorTiers.t3Followers)} followers + ${fmt(m.creatorTiers.t3Hours)}h live`,
              ar ? 'هدايا مباشرة على البروفايل' : 'Direct profile gifting',
            ],
            [
              ar ? 'برنامج ترشيح المشاهير للإعلانات' : 'Celebrity Video-Ad Opt-In',
              ar ? '10,000 متابع + 100 ساعة بث + 100 ساعة مشاهدة' : '10,000 followers + 100h live + 100h video views',
              ar ? 'تحديد حد أدنى للسعر والظهور لوكالات الإعلان' : 'Set min price & visibility to Ad Agencies',
            ],
          ],
        },
        {
          title: ar ? 'أمثلة من فئات سحب الجواهر الثابتة' : 'Sample Fixed Gem Payout Tiers',
          columns: ar ? ['فئة الجواهر', 'قيمة السحب (USD)'] : ['Fixed Gem Tier', 'Payout (USD)'],
          rows: m.payoutTiers
            .filter((t) => [10000, 25000, 50000, 100000, 150000, 250000, 500000, 1000000].includes(num(t.min_gems, 0)))
            .map((t) => [
              ar ? `${fmt(t.min_gems)} جوهرة` : `${fmt(t.min_gems)} Gems`,
              `$${num(t.payout_usd, 0).toFixed(2)}`,
            ]),
        },
      ],
      platformTools: ar
        ? [
            'استوديو البث المباشر مع فلاتر وتجميل AR وتأثيرات 3D احترافية.',
            'الغرف الصوتية الجماعية والمباريات التنافسية (PK) والبطولات اليومية والأسبوعية والشهرية.',
            'شريط متابعة تقدمك نحو برنامج ترشيح المشاهير للإعلانات أعلى صفحة العائلة.',
            'صندوق دعوات وإشعارات هامة مخصص لضمان عدم ضياع أي عرض تعاون أو إعلان بين الإشعارات العادية.',
            'سجل محفظة جواهر مفصّل يوضح مصدر كل جوهرة بالتاريخ والساعة.',
          ]
        : [
            'Live Broadcast Studio with real-time DeepAR beauty filters and 3D effects.',
            'Multi-seat Voice Rooms, Team PK battles, and daily/weekly/monthly championships.',
            'Collapsible Celebrity Ad Nomination progress bar tracking followers, live hours, and video views.',
            'Dedicated Important Invitations Inbox so brand briefs & agency invites never get buried.',
            'Detailed Gems Wallet & Source Ledger showing the origin and timestamp of every Gem.',
          ],
      onboardingSteps: ar
        ? [
            { step: '01', title: 'أنشئ حسابك وجهّز بروفايلك', desc: 'أضف صورتك ونبذتك وحدد مجالك وابدأ نشر محتوى أصلي وجذاب.' },
            { step: '02', title: 'فعّل نشاطك في البث والغرف', desc: 'احصد المتابعين وساعات البث والمشاهدات لفتح مستويات الربح تلقائياً.' },
            { step: '03', title: 'تعاون مع عائلة أو وكالة إعلانات', desc: 'اختر عائلة للتدريب والدعم أو اقبل دعوات وكالات الإعلان بشروطك وأسعارك.' },
            { step: '04', title: 'اسحب أرباحك مباشرة شهرياً', desc: `أرسل طلب سحبك الذاتي خلال أيام ${m.withdrawalStartDay}–${m.withdrawalEndDay} عبر الوسيلة الأنسب لك.` },
          ]
        : [
            { step: '01', title: 'Create & Polish Your Profile', desc: 'Set up your avatar, bio, and niche—then start publishing authentic content.' },
            { step: '02', title: 'Stream, Host & Grow', desc: 'Build followers, live hours, and views to automatically unlock monetization tiers.' },
            { step: '03', title: 'Optional Family & Brand Deals', desc: 'Join a Creator Family for coaching and accept Ad Agency briefs on your own terms.' },
            { step: '04', title: 'Withdraw Directly Each Month', desc: `Submit 1 self-withdrawal request during days ${m.withdrawalStartDay}–${m.withdrawalEndDay} via your chosen payout channel.` },
          ],
      termsHighlights: ar
        ? [
            'السن القانوني 18+ (أو أعلى حسب قوانين دولة الإقامة) إلزامي لجميع المبدعين المؤهلين للسحب.',
            'تُحفظ أي صفقة رعاية مشاهير عبر نظام الضمان (Escrow) لحماية حق المذيع قبل التنفيذ.',
            'يمكنك تعديل الحد الأدنى لسعر إعلانك أو إيقاف ظهورك في قائمة المرشحين في أي وقت.',
            'يُمنع المحتوى غير القانوني أو المضلل أو استخدام مشاهدات/هدايا وهمية.',
          ]
        : [
            'Legal age of majority (18+ or higher where local law requires) is mandatory for creator payouts.',
            'Sponsored creator briefs are protected by Escrow before execution.',
            'Creators may update their minimum ad price/duration or opt out of agency listings anytime.',
            'Illegal content, harassment, fake engagement, or duplicate accounts are strictly prohibited.',
          ],
      safeguards: ar
        ? [
            'لا يُخصم من أرباحك عند حصول عائلتك أو الإدارة الإقليمية على مكافآت فوز المسابقات — تدفعها فامو من ميزانيتها.',
            'صفحة عروض الوكالة توضح حقوقك، ولا يُنشر أي إعلان باسمك إلا بموافقتك الصريحة على كل عرض.',
          ]
        : [
            'Regional Division & Family bonuses never deduct from your winner prize—FAMO pays them separately.',
            'No ad or sponsored video can ever run under your name without your explicit approval on that specific brief.',
          ],
      ctaTitle: ar ? 'ابدأ رحلتك كمبدع محترف على فامو اليوم' : 'Start Your Creator Journey on FAMO Today',
      ctaSubtitle: ar
        ? 'سجّل حسابك مجاناً، أنشئ محتواك، وافتح أبواب الدخل من جمهورك ومن العلامات التجارية.'
        : 'Sign up free, publish your best moments, and unlock audience & brand monetization.',
    };
  }

  if (effectiveSlug === PRESENTATION_SLUGS.ADVERTISING_AGENCY) {
    const basePost = m.dailyRates.promoted_post;
    const singleCoins = Math.round(basePost * m.geoMultipliers.single_country);
    const multiCoins = Math.round(basePost * m.geoMultipliers.multi_country);
    const globalCoins = Math.round(basePost * m.geoMultipliers.global);
    const netPoolPct = Math.max(0, 100 - m.spFeePct);

    return {
      slug: effectiveSlug,
      theme: {
        key: 'amber',
        heroGradient: 'linear-gradient(135deg, #78350f 0%, #d97706 52%, #0f172a 100%)',
        twHero: 'from-amber-950 via-amber-600 to-slate-950',
        twAccentText: 'text-amber-700 dark:text-amber-300',
        twAccentBg: 'bg-amber-50 dark:bg-amber-950/40',
        twAccentBorder: 'border-amber-200 dark:border-amber-800/80',
        accentHex: '#d97706',
      },
      categoryTag: ar ? 'عرض الشراكة التجاري · وكالات الإعلان' : 'Commercial Partner Deck · Ad Agencies',
      title: ar ? 'وكلاء الإعلان المعتمدون' : 'Certified Advertising Agencies',
      subtitle: ar
        ? 'منظومة متكاملة لإدارة الحملات الإعلانية، بطاقات الترويج، التصميم والمنتجات الرقمية، وإعلانات المشاهير — مع عمولة مباشرة من المنصة وحرية تسعير تجارية كاملة.'
        : 'A complete agency engine for promoted campaigns, Promo Cards, design & digital products, and celebrity sponsorships—combining platform-paid commissions with full pricing freedom.',
      heroTagline: ar
        ? 'عمولة تدفعها فامو + حرية تسعير كاملة + صفحة باقات وعروض عامة'
        : 'Platform-Paid Commissions + Full Pricing Freedom + Public Offers Page',
      heroStats: [
        { value: `${m.adCommissionPct}%`, label: ar ? 'عمولة المنصة على الترويج' : 'Platform Ad Commission' },
        { value: `${m.adNewClientPct}%`, label: ar ? `مكافأة عملاء جدد (${m.adNewClientDays} يوم)` : `New Client Bonus (${m.adNewClientDays}d)` },
        { value: `≤ ${m.spMaxSplitPct}%`, label: ar ? 'حصة الوكالة من صافي الرعاية' : 'Max Agency Split (Escrow)' },
        { value: ar ? 'حرة' : '100%', label: ar ? 'حرية تسعير التصميم والمشاهير' : 'Creative & Talent Pricing' },
      ],
      valuePillars: ar
        ? [
            { title: 'عمولة إضافية من فامو نفسها', desc: `تحصل على ${m.adCommissionPct}% من ميزانية الترويج والنشر المفوضة + ${m.adNewClientPct}% على شحن المعلنين الجدد لمدة ${m.adNewClientDays} يوماً دون تحميل العميل أي رسم إضافي.` },
            { title: 'حرية تسعير تجارية كاملة', desc: 'يحدد المصمم سعر التصميم والمنتج الرقمي والمساحات الجاهزة، وتحدد الوكالة نسبتها الخاصة عند التفويض، كما تتفاوض بحرية على أسعار إعلانات المشاهير.' },
            { title: 'صفحة باقات وعروض عامة خاصة بك', desc: 'رابط مخصص (/ad-agency/offers) يعرض باقاتك، مبدعيك المعتمدين، وقائمة المشاهير المرشحين في تبويبات منفصلة مع نموذج طلب مباشر للعملاء.' },
            { title: 'تعاون مرن مع المصممين دون ترك عائلاتهم', desc: 'يمكنك ضم مصممين ومبدعين محترفين لفريق وكالتك الإعلانية حتى لو كانوا أعضاء في عائلات مبدعين أخرى.' },
          ]
        : [
            { title: 'Extra Commission Paid by FAMO', desc: `Earn ${m.adCommissionPct}% on delegated promotion spend plus ${m.adNewClientPct}% on new advertiser recharges for ${m.adNewClientDays} days—paid directly by FAMO.` },
            { title: 'Total Commercial Pricing Freedom', desc: 'Designers price creative work, digital products, and ready-made spaces; your agency sets its split per campaign and negotiates celebrity ad pricing directly.' },
            { title: 'Public Agency Offers Showcase', desc: 'Your dedicated /ad-agency/offers page highlights service packages, verified creators, and celebrity partners in clean tabs with structured Client Requests.' },
            { title: 'Flexible Multi-Role Creative Team', desc: 'Recruit skilled designers and creators into your Ad Agency team without forcing them to leave their Creator Family.' },
          ],
      earningPrograms: ar
        ? [
            { tag: 'تدفعها المنصة', rate: `${m.adCommissionPct}%`, title: 'عمولة إدارة الترويج والنشر وبطاقات الترويج', desc: 'تُحتسب تلقائياً على جميع حملات المنشورات والغرف والبث المباشر والبانرات المفوضة لك.' },
            { tag: 'استقطاب عملاء', rate: `${m.adNewClientPct}%`, title: 'مكافأة استقطاب معلنين جدد', desc: `تدفعها فامو لمدة ${m.adNewClientDays} يوماً على شحن كل عميل جديد يسجل عبر رابط الإحالة الثابت لوكالتك.` },
            { tag: 'تصميم ومساحات', rate: 'تسعير حر', title: 'التصميم والمنتجات الرقمية والمساحات الجاهزة', desc: 'تحديد سعر مستقل لكل خدمة أو منتج رقمي مع ضبط نسبة الوكالة عند تفويض المصمم في كل حملة.' },
            { tag: 'رعايات Escrow', rate: `حتى ${m.spMaxSplitPct}%`, title: 'صفقات رعاية المشاهير والمذيعين', desc: `حد أدنى ${fmt(m.spMinCoins)} عملة: تُخصم ${m.spFeePct}% رسوم ضمان للمنصة ثم يُقسّم الصافي (${netPoolPct}%) بالاتفاق مع المذيع.` },
          ]
        : [
            { tag: 'Platform-Paid', rate: `${m.adCommissionPct}%`, title: 'Promotion & Promo Card Commission', desc: 'Auto-credited on delegated promoted posts, Voice Rooms, Live Broadcasts, banners, and carousels.' },
            { tag: 'Client Acquisition', rate: `${m.adNewClientPct}%`, title: 'New Advertiser Referral Bonus', desc: `Paid by FAMO for ${m.adNewClientDays} days on recharges by new advertisers referred via your permanent agency link.` },
            { tag: 'Creative Margin', rate: 'Custom', title: 'Design, Digital Products & Ready Spaces', desc: 'Full pricing freedom for design assets and store templates, with agency-defined commission splits per campaign.' },
            { tag: 'Escrow Deals', rate: `Up to ${m.spMaxSplitPct}%`, title: 'Celebrity & Broadcaster Sponsorships', desc: `Min ${fmt(m.spMinCoins)} Coins: ${m.spFeePct}% platform escrow fee deducted first; remaining ${netPoolPct}% split by agreement.` },
          ],
      rateTables: [
        {
          title: ar ? `الأسعار اليومية المرجعية للترويج (${fmt(m.coinsPerUsd)} عملة = $1 USD)` : `Reference Daily Promotion Rates (${fmt(m.coinsPerUsd)} Coins = $1 USD)`,
          columns: ar ? ['نوع الإعلان', 'السعر / يوم (Coins)', 'معادل USD'] : ['Ad Format', 'Daily Rate (Coins)', 'USD Approx.'],
          rows: [
            [ar ? 'منشور ممول' : 'Promoted Post', fmt(m.dailyRates.promoted_post), `$${(m.dailyRates.promoted_post / m.coinsPerUsd).toFixed(2)}`],
            [ar ? 'غرفة / بث مباشر ممول' : 'Promoted Room / Live', fmt(m.dailyRates.promoted_room_live), `$${(m.dailyRates.promoted_room_live / m.coinsPerUsd).toFixed(2)}`],
            [ar ? 'بانر إعلاني رئيسي' : 'Main Banner', fmt(m.dailyRates.banner), `$${(m.dailyRates.banner / m.coinsPerUsd).toFixed(2)}`],
            [ar ? 'رف كاروسيل مميز' : 'Featured Carousel Shelf', fmt(m.dailyRates.carousel_shelf), `$${(m.dailyRates.carousel_shelf / m.coinsPerUsd).toFixed(2)}`],
          ],
        },
        {
          title: ar ? 'معاملات الاستهداف الجغرافي (مثال على المنشور الممول/يوم)' : 'Geographic Targeting Multipliers (Promoted Post Example)',
          columns: ar ? ['النطاق الجغرافي', 'المعامل', 'التكلفة / يوم'] : ['Geo Scope', 'Multiplier', 'Example Daily Rate'],
          rows: [
            [ar ? 'دولة واحدة (الأساسي)' : 'Single Country (Base)', `${m.geoMultipliers.single_country.toFixed(1)}x`, `${fmt(singleCoins)} Coins ($${(singleCoins / m.coinsPerUsd).toFixed(2)})`],
            [ar ? 'عدة دول مختارة' : 'Multi-Country', `${m.geoMultipliers.multi_country.toFixed(1)}x`, `${fmt(multiCoins)} Coins ($${(multiCoins / m.coinsPerUsd).toFixed(2)})`],
            [ar ? 'استهداف عالمي' : 'Global Reach', `${m.geoMultipliers.global.toFixed(1)}x`, `${fmt(globalCoins)} Coins ($${(globalCoins / m.coinsPerUsd).toFixed(2)})`],
          ],
        },
      ],
      platformTools: ar
        ? [
            'زر تفويض وكالة إعلان مباشر من المنشورات والمساحات والغرف الصوتية والبث المباشر.',
            'باني باقات خدمات احترافي يغذّي صفحة عروض الوكالة العامة تلقائياً.',
            'قسم مخصص لطلبات العملاء (باقات + إعلانات مشاهير) مع رسالة العميل ورابط ملفه والمساحة المطلوبة.',
            'إرسال دعوات تعاون رسمية للمشاهير مع فصل المقبولين بالصورة الشخصية عن الدعوات المعلّقة.',
            'استقبال ومراجعة طلبات اعتماد تفعيل المتاجر الرقمية للمبدعين الصاعدين.',
            'رابط طلب انضمام مخصص للمصممين والمبدعين بأسئلة تقييمية جاهزة.',
          ]
        : [
            'Direct Ad Agency delegation triggers on Posts, Business Spaces, Voice Rooms, and Live Broadcasts.',
            'Package Builder powering your live public Agency Offers Page automatically.',
            'Dedicated Client Requests queue (packages + celebrity ads) with message, profile link & space context.',
            'Celebrity Video-Ad invite workflow separating approved partners (with avatars) from pending invites.',
            'Digital Store / Rising Creator portfolio review & approval queue inside your studio.',
            'Structured creator application form link with business-space & sales readiness questions.',
          ],
      onboardingSteps: ar
        ? [
            { step: '01', title: 'استلام دعوة وكالة الإعلان', desc: 'رابط خاص مرتبط برقم حسابك (#ID) يتضمن الشروط والنسب المعتمدة.' },
            { step: '02', title: 'إكمال البيانات والتوثيق المباشر', desc: 'أضف اسم الوكالة الفريد وبياناتك وأرفق الهوية وسيلفي كاميرا فامو المباشرة.' },
            { step: '03', title: 'الاعتماد والتفعيل الفوري', desc: 'بعد موافقة الإدارة تحصل على شارة "وكيل إعلاني" (Ads Agent) ولوحة الوكالة.' },
            { step: '04', title: 'انشر باقاتك وابدأ استقبال العملاء', desc: 'أنشئ باقاتك الأولى وضم فريق المصممين والمشاهير وشارك صفحة عروضك.' },
          ]
        : [
            { step: '01', title: 'Receive Private Ad Agency Offer', desc: 'Direct link tied to your FAMO #ID with official terms and commission rates.' },
            { step: '02', title: 'Submit Profile & Live KYC', desc: 'Pick a unique agency name, upload ID front side, and capture a live FAMO camera selfie.' },
            { step: '03', title: 'Approval & Instant Activation', desc: 'Receive your verified Ads Agent badge and full Ad Agency Studio upon approval.' },
            { step: '04', title: 'Publish Packages & Close Deals', desc: 'Launch service packages, onboard designers & celebrities, and share your public Offers URL.' },
          ],
      termsHighlights: ar
        ? [
            'أسماء الوكالات فريدة ومحمية داخل المنصة لمنع التشابه أو انتحال العلامات.',
            'يمكن للعميل إلغاء التفويض أو استرداد الرصيد غير المنفق من بطاقة الترويج في أي وقت.',
            'يملك المذيع أو المشهور كامل الحرية في قبول أو رفض أي طلب إعلان وتعديل سعره الأدنى في أي وقت.',
            'يمكن الترقية لاحقاً إلى وكالة شاملة (إضافة عائلة مبدعين أو وكالة شحن) دون إعادة توثيق.',
          ]
        : [
            'Agency names are enforced unique platform-wide to prevent impersonation.',
            'Clients may revoke delegation or refund unspent Promo Card balances anytime.',
            'Every celebrity/host retains full freedom to accept/decline briefs and update their minimum pricing.',
            'Eligible for in-place upgrade to a Full-Service Agency (add Family or Recharge) with zero KYC re-upload.',
          ],
      safeguards: ar
        ? [
            'حماية المعلنين والمذيعين عبر نظام الضمان (Escrow) في صفقات الرعاية.',
            'جميع الإعلانات تخضع لسياسات المحتوى الآمن والإفصاح الإعلاني الواضح.',
            'أي تأمين مالي مسترد اختياري يُحفظ في حساب احتياطي مقيّد ويُسترد عند إنهاء الشراكة السليم.',
          ]
        : [
            'Escrow safeguards both advertisers and creators on every sponsorship deal.',
            'Mandatory ad disclosure labels and strict commercial compliance standards.',
            'Any optional refundable security deposit is kept in a restricted reserve and refunded on clean closure.',
          ],
      ctaTitle: ar ? 'حوّل علاقاتك التجارية إلى وكالة إعلانات مربحة على فامو' : 'Launch Your Certified Ad Agency on FAMO',
      ctaSubtitle: ar
        ? 'اطلب دعوة التأسيس المباشرة من إدارة فامو وابدأ بناء محفظة عملائك ومبدعيك.'
        : 'Request your private onboarding invitation from FAMO HQ and start launching campaigns.',
    };
  }

  if (effectiveSlug === PRESENTATION_SLUGS.DIGITAL_CREATOR) {
    return {
      slug: effectiveSlug,
      theme: {
        key: 'violet',
        heroGradient: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 52%, #0f172a 100%)',
        twHero: 'from-violet-950 via-violet-600 to-slate-950',
        twAccentText: 'text-violet-700 dark:text-violet-300',
        twAccentBg: 'bg-violet-50 dark:bg-violet-950/40',
        twAccentBorder: 'border-violet-200 dark:border-violet-800/80',
        accentHex: '#7c3aed',
      },
      categoryTag: ar ? 'دليل المبدع الرقمي · التصميم والمتاجر' : 'Digital Creator Deck · Design & Store',
      title: ar ? 'المبدع الرقمي والمصمم' : 'Digital Creators & Designers',
      subtitle: ar
        ? 'أنشئ مساحة عملك الإبداعية ومتجرك الرقمي المحمي، بع تصاميمك وقوالبك ومنتجاتك الرقمية بحرية تسعير كاملة، واحتفظ بما يصل إلى 90% من كل عملية بيع.'
        : 'Launch your Creative Business Space and protected Digital Store, sell designs, templates, and digital files with full pricing freedom, and keep up to 90% of every sale.',
      heroTagline: ar
        ? 'احتفظ بنسبة 80% إلى 90% · تسعير حر · حماية تلقائية للملفات'
        : 'Keep 80%–90% · Full Pricing Freedom · Protected File Delivery',
      heroStats: [
        { value: '80%–90%', label: ar ? 'صافي ربح المبدع من المبيعات' : 'Creator Keeps Per Sale' },
        { value: '10%', label: ar ? 'أدنى عمولة (شريك النخبة)' : 'Lowest Fee (Elite Tier)' },
        { value: '7+', label: ar ? 'فئات منتجات رقمية مدعومة' : 'Digital Product Categories' },
        { value: '2', label: ar ? 'مصادر دخل (مباشر + وكالات)' : 'Direct Store + Agency Deals' },
      ],
      valuePillars: ar
        ? [
            { title: 'نسبة ربح تصاعدية لصالحك', desc: 'تبدأ بالاحتفاظ بـ 80% (صانع صاعد)، وترتفع تلقائياً إلى 85% (مصمم معتمد) ثم 90% (شريك النخبة) مع نمو مبيعاتك.' },
            { title: 'ملفاتك محمية ومسلّمة تلقائياً', desc: 'تُخزَّن ملفاتك في تخزين خاص مشفّر ولا تُفتح إلا للمشتري عبر رابط موقّت بعد إتمام الدفع بنجاح.' },
            { title: 'عروض خاصة للعملاء والوكالات', desc: 'أنشئ منتجاً مخصصاً لعميل محدد بالاتفاق، أو اعمل مع وكالات الإعلان المعتمدة دون الحاجة لترك عائلتك.' },
            { title: 'اعتماد سريع عبر الإدارة أو وكالة إعلان', desc: 'يمكن تفعيل متجرك الرقمي سواء عبر إدارة فامو أو بتوصية واعتماد وكالة إعلانات معتمدة.' },
          ]
        : [
            { title: 'Growing Creator Revenue Share', desc: 'Start keeping 80% (Rising Creator), auto-upgrade to 85% (Pro Designer), and reach 90% (Elite Studio) as your sales grow.' },
            { title: 'Protected File Delivery', desc: 'Your digital assets live in private encrypted storage and unlock only for verified buyers via signed download links after payment.' },
            { title: 'Custom Client Orders & Agencies', desc: 'Send private custom offers directly to clients, and collaborate with multiple Certified Ad Agencies without leaving your family.' },
            { title: 'Dual Approval Pathway', desc: 'Unlock your Digital Store either directly through HQ Administration or via endorsement from a Certified Advertising Agency.' },
          ],
      earningPrograms: ar
        ? [
            { tag: 'متجر عام', rate: '80%–90%', title: 'بيع المنتجات الرقمية الجاهزة', desc: 'تصاميم جرافيك، فيديو ومونتاج، ألبومات صور، قوالب مساحات جاهزة، ملفات صوتية، كتيبات PDF والمزيد.' },
            { tag: 'عمل مخصص', rate: 'تسعير حر', title: 'تنفيذ طلبات التصميم الخاصة للعملاء', desc: 'يحدد المبدع سعره بحرية ويسلّم الملف داخل منصة فامو محمياً بنظام الطلبات الخاصة.' },
            { tag: 'تعاون وكالات', rate: 'متعدد', title: 'العمل مع وكالات الإعلان المعتمدة', desc: 'نفّذ حملات وتصاميم للعملاء عبر وكالات الإعلان مع تحديد نسبة الوكالة بكل وضوح قبل كل حملة.' },
          ]
        : [
            { tag: 'Public Store', rate: '80%–90%', title: 'Ready-Made Digital Products', desc: 'Sell graphic designs, video/motion packs, photo assets, ready space templates, audio files, PDF e-books, and more.' },
            { tag: 'Custom Orders', rate: 'Your Price', title: 'Bespoke Client Design Deliverables', desc: 'Set custom pricing for individual clients and deliver protected files directly inside FAMO.' },
            { tag: 'Agency Track', rate: 'Flexible', title: 'Agency Campaign Collaborations', desc: 'Produce creatives for advertiser campaigns via Certified Ad Agencies with transparent per-campaign splits.' },
          ],
      rateTables: [
        {
          title: ar ? 'شرائح عمولة المتجر الرقمي وتدرّج المبدع' : 'Digital Store Creator Tiers & Revenue Share',
          columns: ar ? ['المستوى', 'إجمالي المبيعات (معادل USD)', 'حصة المنصة', 'صافي ربح المبدع'] : ['Tier', 'Total Sales (USD Eq.)', 'Platform Fee', 'Creator Keeps'],
          rows: [
            [ar ? 'صانع صاعد (Rising Creator)' : 'Rising Creator', '$0 – $999', '20%', '80%'],
            [ar ? 'مصمم معتمد (Pro Designer)' : 'Pro Designer', '$1,000 – $1,999', '15%', '85%'],
            [ar ? 'شريك النخبة (Elite Studio)' : 'Elite Studio', '$2,000+', '10%', '90%'],
          ],
        },
        {
          title: ar ? 'أنواع المنتجات الرقمية المدعومة في المتجر' : 'Supported Digital Product Types',
          columns: ar ? ['الفئة', 'أمثلة عملية'] : ['Category', 'Practical Examples'],
          rows: [
            [ar ? 'تصميم / جرافيك' : 'Design / Graphics', ar ? 'شعارات، هويات بصرية، بوسترات إعلانية، بنرات غرف' : 'Logos, brand kits, ad posters, room banners'],
            [ar ? 'فيديو / مونتاج' : 'Video / Motion', ar ? 'مقدمات، ريلز جاهزة، إعلانات قصيرة' : 'Intros, reel edits, short promo videos'],
            [ar ? 'قوالب مساحات جاهزة' : 'Ready Space Templates', ar ? 'تصميم وتجهيز واجهات مساحات أعمال كاملة' : 'Turnkey business space layouts & assets'],
            [ar ? 'صوتيات / PDF / صور' : 'Audio / PDF / Photos', ar ? 'مؤثرات صوتية، كتيبات إرشادية، حزم صور' : 'Sound packs, guides, asset bundles'],
          ],
        },
      ],
      platformTools: ar
        ? [
            'مساحة أعمال إبداعية متكاملة (Business Space) مع شريط عرض المنتجات الرقمية في الواجهة.',
            'بوابة إرسال طلب اعتماد المتجر الرقمي سواء للإدارة أو لوكالة إعلانات معتمدة.',
            'تبويب منفصل لكل وكالة إعلان تتعاون معها دون خلط بياناتها مع عائلتك أو وكالات أخرى.',
            'نشر تلقائي لمنشور عرض في التغذية عند إضافة منتج جديد لزيادة الوصول والمبيعات.',
            'مكتبة مشتريات رقمية موحدة للمشترين مع روابط تحميل موقّتة وآمنة.',
          ]
        : [
            'Full Creative Business Space with front-row Digital Store showcase strip.',
            'Built-in portfolio approval submission to HQ Admin or any Certified Ad Agency.',
            'Isolated workspace tab for every external Ad Agency you collaborate with—no clutter.',
            'Optional feed spotlight post generated automatically when publishing new digital items.',
            'Secure buyer library with signed expiring download links protecting your IP.',
          ],
      onboardingSteps: ar
        ? [
            { step: '01', title: 'أنشئ مساحة عملك الإبداعية', desc: 'افتح مساحة نشاطك على فامو وأضف نماذج أعمالك وسيرتك الاحترافية.' },
            { step: '02', title: 'اطلب اعتماد المتجر الرقمي', desc: 'أرسل ملف أعمالك للاعتماد من الإدارة أو عبر وكالة إعلان معتمدة.' },
            { step: '03', title: 'ارفع منتجاتك وحدد أسعارك', desc: 'ارفع الملفات المحمية وضع السعر الذي يناسبك مع عرض فوري للعملاء.' },
            { step: '04', title: 'بع وتوسّع مع الوكالات', desc: 'استقبل طلبات الشراء والتصاميم الخاصة وارتقِ من 80% إلى 90% صافي ربح.' },
          ]
        : [
            { step: '01', title: 'Launch Your Business Space', desc: 'Create your creative space on FAMO and showcase your best portfolio samples.' },
            { step: '02', title: 'Get Digital Store Approved', desc: 'Submit your portfolio to HQ Administration or a Certified Advertising Agency.' },
            { step: '03', title: 'Upload Assets & Set Prices', desc: 'Upload protected files, set your own prices, and publish directly to your storefront.' },
            { step: '04', title: 'Scale Sales & Agency Deals', desc: 'Fulfill public & custom client orders and grow from 80% to 90% creator keep rate.' },
          ],
      termsHighlights: ar
        ? [
            'يجب أن تكون جميع الملفات والمصنفات من ملكيتك أو مرخصة لك قانونياً وخالية من انتهاك حقوق النشر.',
            'يحتفظ المصمم بحرية تحديد أسعاره، وعند العمل عبر وكالة إعلانات يتفق الطرفان على نسبة الوكالة لكل حملة.',
            'الأسعار المرجعية للتحويل داخل المتجر الرقمي تخضع لإعدادات المنصة المعلنة بكل شفافية.',
          ]
        : [
            'All uploaded assets must be original or properly licensed with zero copyright infringement.',
            'Creators control their own prices; agency campaigns agree on a transparent split per delegation.',
            'All commissions and platform fee tiers (20% / 15% / 10%) are calculated automatically and shown live.',
          ],
      safeguards: ar
        ? [
            'تخزين خاص مشفّر وروابط تحميل موقّتة تمنع سرقة الملفات أو مشاركتها غير المصرح بها.',
            'تحصيل كامل قيمة المنتج قبل تسليم الملف يمنع مخاطر عدم السداد.',
          ]
        : [
            'Private encrypted storage and time-limited signed URLs protect your creative files.',
            'Guaranteed upfront checkout ensures you never deliver digital work unpaid.',
          ],
      ctaTitle: ar ? 'حوّل إبداعك إلى متجر رقمي يعمل لك 24/7' : 'Turn Your Creativity Into a 24/7 Digital Store',
      ctaSubtitle: ar
        ? 'أنشئ مساحتك الإبداعية على فامو اليوم وابدأ بيع تصاميمك وقوالبك بأمان واحترافية.'
        : 'Open your Business Space on FAMO today and monetize your designs safely.',
    };
  }

  if (effectiveSlug === PRESENTATION_SLUGS.RECHARGE_AGENT) {
    return {
      slug: effectiveSlug,
      theme: {
        key: 'emerald',
        heroGradient: 'linear-gradient(135deg, #064e3b 0%, #059669 52%, #0f172a 100%)',
        twHero: 'from-emerald-950 via-emerald-600 to-slate-950',
        twAccentText: 'text-emerald-700 dark:text-emerald-300',
        twAccentBg: 'bg-emerald-50 dark:bg-emerald-950/40',
        twAccentBorder: 'border-emerald-200 dark:border-emerald-800/80',
        accentHex: '#059669',
      },
      categoryTag: ar ? 'عرض الشراكة المالية · وكلاء الشحن' : 'Liquidity Partner Deck · Recharge Agents',
      title: ar ? 'وكلاء الشحن المعتمدون' : 'Official Recharge Agents',
      subtitle: ar
        ? 'كن شريك السيولة الرسمي في دولتك، اشترِ العملات بأسعار الجملة مع بونص تصاعدي حتى 25%، ونفّذ كشوف سحب الأرباح المجمّعة مع تعويض تلقائي بالعملات.'
        : 'Become FAMO’s certified local liquidity partner: buy wholesale Coins with up to 25% bonus and fulfill consolidated monthly creator payouts with automatic wholesale Coin compensation.',
      heroTagline: ar
        ? 'بونص جملة 10%–25% · حماية Escrow · تعويض تلقائي عن السحوبات'
        : '10%–25% Wholesale Bonus · Escrow Safety · Auto Payout Compensation',
      heroStats: [
        { value: `${m.bulkTiers[0]?.bonus_percent ?? 10}%–${m.bulkTiers[m.bulkTiers.length - 1]?.bonus_percent ?? 25}%`, label: ar ? 'بونص الشراء بالجملة' : 'Wholesale Bonus Range' },
        { value: `${fmt(m.coinsPerUsd)}`, label: ar ? 'عملة أساسية لكل $1' : 'Base Coins per $1 USD' },
        { value: '+5%–25%', label: ar ? 'بونص تعويض صرف الأرباح' : 'Payout Compensation Bonus' },
        { value: 'Escrow', label: ar ? 'حماية تلقائية لكل عملية' : 'Order Protection' },
      ],
      valuePillars: ar
        ? [
            { title: 'هامش ربح تصاعدي ومضمون', desc: `اشترِ رصيد العملات بالجملة بسعر أساسي ${fmt(m.coinsPerUsd)} عملة/$1 مع بونص مجاني يبدأ من 10% ويصل إلى 25% على الدفعات الكبيرة.` },
            { title: 'دخل إضافي من كشوف سحب الأرباح', desc: 'عند تنفيذ دفع أرباح المستخدمين عبر كشف السحب المجمّع، تُعوَّض فوراً بالعملات بأسعار الجملة (+5% لأقل من $1,000 و10%–25% للدفعات الأكبر).' },
            { title: 'سجل محاسبي تفصيلي ودقيق', desc: 'يفصّل لك السجل بين الشحن المباشر، تعويض السحوبات (برقم الطلب)، العمولات، وتحويلات العملاء بصورة العميل واسمه.' },
            { title: 'أمان تشغيلي وتقليل الأخطاء', desc: 'أزرار حالة التوفر (نشط / بعيد / غير متصل) محمية بخطوة تأكيد لمنع التغيير غير المقصود من الموبايل.' },
          ]
        : [
            { title: 'Escalating Wholesale Margins', desc: `Purchase inventory at ${fmt(m.coinsPerUsd)} base Coins/$1 with free wholesale bonuses scaling from 10% up to 25% on larger top-ups.` },
            { title: 'Monthly Payout Compensation Bonus', desc: 'Fulfill consolidated creator payout manifests and receive automatic wholesale Coin compensation (+5% under $1,000, 10%–25% matching bulk tiers above).' },
            { title: 'Audit-Grade Activity Ledger', desc: 'Clearly distinguishes direct top-ups, payout compensations (with request IDs), commissions, client transfers (with avatars), and escrow releases.' },
            { title: 'Safe Mobile Operations', desc: 'Live availability switches (Active / Away / Offline) include a confirmation step to prevent accidental taps on mobile.' },
          ],
      earningPrograms: ar
        ? [
            { tag: 'شحن مباشر', rate: '10%–25%', title: 'بونص الشراء بالجملة لبيع العملات', desc: 'كلما زاد حجم دفعتك زاد البونص المجاني من العملات وارتفع هامش ربحك المباشر.' },
            { tag: 'تعويض السحوبات', rate: '+5%–25%', title: 'تعويض تنفيذ كشوف السحب الشهرية', desc: 'تستقبل كشفاً مجمّعاً لعدة مستخدمين وترفع إيصالات الدفع، وتظهر قيمة تعويضك بالعملات بوضوح في كل خطوة.' },
            { tag: 'ثقة العملاء', rate: 'شارة رسمية', title: 'الظهور في دليل وكلاء الشحن الرسمي', desc: 'تظهر شارتك ووسائل الدفع المحلية المتاحة أمام جميع مستخدمي بلدك لشراء العملات أو استلام أرباحهم.' },
          ]
        : [
            { tag: 'Direct Sales', rate: '10%–25%', title: 'Wholesale Coin Inventory Bonus', desc: 'Larger wholesale batches unlock higher bonus Coin percentages, boosting your direct resale margin.' },
            { tag: 'Payout Manifests', rate: '+5%–25%', title: 'Creator Payout Compensation', desc: 'Pay out consolidated user withdrawal batches locally and earn instant wholesale Coin compensation displayed transparently upfront.' },
            { tag: 'Official Directory', rate: 'Verified', title: 'Featured Local Agent Listing', desc: 'Verified badge and local payment methods showcased directly to users in your country for both top-ups and payouts.' },
          ],
      rateTables: [
        {
          title: ar ? 'شرائح الشراء بالجملة والبونص لوكلاء الشحن' : 'Wholesale Coin Purchase & Bonus Tiers',
          columns: ar ? ['قيمة الدفعة (USD)', 'العملات الأساسية', 'البونص المجاني', 'النسبة'] : ['Batch (USD)', 'Base Coins', 'Bonus Coins', 'Bonus %'],
          rows: m.bulkTiers.map((tier) => [
            tier.max_usd != null ? `$${fmt(tier.min_usd)} – $${fmt(tier.max_usd)}` : `$${fmt(tier.min_usd)}+`,
            fmt(tier.base_coins),
            `+${fmt(tier.bonus_coins)}`,
            `${num(tier.bonus_percent, 0)}%`,
          ]),
        },
        {
          title: ar ? 'جدول تعويض صرف أرباح المستخدمين (بالعملات)' : 'Monthly Payout Manifest Compensation Rates',
          columns: ar ? ['إجمالي قيمة الكشف (USD)', 'السعر الأساسي', 'بونص التعويض'] : ['Manifest Total (USD)', 'Base Coins', 'Bonus %'],
          rows: [
            [ar ? 'أقل من $1,000' : 'Under $1,000', `${fmt(m.coinsPerUsd)} Coins / $1`, '+5%'],
            ['$1,000 – $4,999', `${fmt(m.coinsPerUsd)} Coins / $1`, '+10%'],
            ['$5,000 – $9,999', `${fmt(m.coinsPerUsd)} Coins / $1`, '+15%'],
            ['$10,000 – $19,999', `${fmt(m.coinsPerUsd)} Coins / $1`, '+20%'],
            ['$20,000+', `${fmt(m.coinsPerUsd)} Coins / $1`, '+25%'],
          ],
        },
      ],
      platformTools: ar
        ? [
            'لوحة وكيل الشحن المستقلة (أو تبويب مخصص داخل الوكالة الشاملة عند الدمج).',
            'إدارة طلبات السحب المحالة مع تنبيهات حمراء واضحة على الشارة والقائمة.',
            'كشوف سحب مجمّعة تعرض مجموع المبالغ المطلوبة وقيمة تعويضك بالعملات قبل الدفع وبعد الاعتماد.',
            'سجل محفظة تفصيلي مع تبويبات فلترة وبحث لكل نوع حركة مالية.',
            'خطوة تأكيد عند تغيير حالة التوفر لمنع التحويل العرضي إلى غير متصل.',
          ]
        : [
            'Dedicated Recharge Agent Panel (or isolated tab inside a merged Full-Service Agency).',
            'High-visibility red alert badges on assigned withdrawal payouts and proofs.',
            'Consolidated payout manifests showing user totals and exact wholesale Coin compensation at every stage.',
            'Filterable detailed activity ledger distinguishing top-ups, compensations, commissions, and transfers.',
            '2-step confirmation dialog on live availability switches (Active / Away / Offline).',
          ],
      onboardingSteps: ar
        ? [
            { step: '01', title: 'استلام دعوة وكيل الشحن', desc: 'رابط خاص مرتبط برقم حسابك (#ID) يتضمن الشرائح والسياسة الرسمية.' },
            { step: '02', title: 'تحديد وسائل الدفع والتوثيق المباشر', desc: 'أدخل وسائل الدفع المحلية المدعومة وأرفق الهوية وسيلفي كاميرا فامو المباشرة.' },
            { step: '03', title: 'المراجعة والتأمين الاختياري', desc: 'تراجع الإدارة طلبك (وقد تطلب تأميناً مالياً مسترداً يُحفظ في حساب مقيّد قبل التفعيل).' },
            { step: '04', title: 'بدء الشحن وتنفيذ السحوبات', desc: 'تظهر شارتك الرسمية فوراً وتبدأ استقبال طلبات الشحن وكشوف السحب المجمّعة.' },
          ]
        : [
            { step: '01', title: 'Receive Private Agent Offer', desc: 'Direct offer bound to your FAMO #ID listing official wholesale bonus tiers.' },
            { step: '02', title: 'List Payment Methods & Live KYC', desc: 'Specify supported local payment rails, upload ID front, and take a live FAMO camera selfie.' },
            { step: '03', title: 'Review & Optional Deposit', desc: 'HQ reviews your profile (optional refundable security deposit held in restricted reserve if required).' },
            { step: '04', title: 'Activate & Fulfill Orders', desc: 'Your verified Recharge Agent badge goes live for both top-ups and monthly payout manifests.' },
          ],
      termsHighlights: ar
        ? [
            'الالتزام الكامل بالأسعار الرسمية والرد السريع والاحتفاظ بإيصالات التحويل المالية.',
            'الرصيد المشترى بالجملة غير قابل للاسترداد النقدي بعد استخدام جزء منه، إلا في حالات استثنائية مثل إغلاق الوكالة أو إيقافها وتُسوّى وفق مراجعة الإدارة.',
            'يُمنع منعاً باتاً طلب كلمات مرور المستخدمين أو التحويل عبر حسابات طرف ثالث غير مطابقة.',
          ]
        : [
            'Honor official rates, respond promptly, and retain verified payment receipts.',
            'Wholesale balances are non-refundable once partially used, except in exceptional cases such as agency closure or suspension subject to HQ review.',
            'Never request user passwords or transact via unverified third-party accounts.',
          ],
      safeguards: ar
        ? [
            'نظام الضمان (Escrow) يحمي رصيد العملات أثناء التحويل حتى تأكيد استلام الدفع.',
            'تُراجع الإدارة الإقليمية والإدارة العليا إيصالات الدفع في كل كشف سحب قبل صرف التعويض.',
            'أي تأمين مالي مسترد اختياري يُحفظ في حساب بنكي مقيّد ولا يُصرف من فامو ويُسترد عند الإغلاق السليم.',
          ]
        : [
            'Escrow locks Coins securely during transactions until verified receipt confirmation.',
            'Regional Directors and HQ verify payout receipts on every manifest prior to releasing compensation.',
            'Any optional refundable security deposit is kept in a restricted reserve and refunded on clean closure.',
          ],
      ctaTitle: ar ? 'كن وكيل الشحن الرسمي الأول في منطقتك' : 'Become a Certified Recharge Agent in Your Region',
      ctaSubtitle: ar
        ? 'تواصل مع إدارة فامو أو المدير الإقليمي لاستلام عرض التأسيس الرسمي.'
        : 'Reach out to FAMO HQ or your Regional Director to receive your private onboarding offer.',
    };
  }

  // REGIONAL_DIRECTOR
  const cb = m.compBonuses;
  const exMonthlyPrize = 20000;
  const exMonthlyPctBonus = Math.floor((exMonthlyPrize * cb.monthlyPct) / 100);
  const exMonthlyTotal = exMonthlyPctBonus + cb.monthlyCoins;

  return {
    slug: effectiveSlug,
    theme: {
      key: 'sky',
      heroGradient: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 52%, #0f172a 100%)',
      twHero: 'from-sky-950 via-sky-600 to-slate-950',
      twAccentText: 'text-sky-700 dark:text-sky-300',
      twAccentBg: 'bg-sky-50 dark:bg-sky-950/40',
      twAccentBorder: 'border-sky-200 dark:border-sky-800/80',
      accentHex: '#0284c7',
    },
    categoryTag: ar ? 'عرض الشراكة الاستراتيجي · الإدارة الإقليمية' : 'Strategic Expansion Deck · Regional Division',
    title: ar ? 'المدير الإقليمي الفرعي' : 'Regional Division Director',
    subtitle: ar
      ? 'قُد توسع فامو في دولتك أو منطقتك، استقطب الوكالات ووكلاء الشحن، ابنِ فريقك الخاص (حتى 12 مساعداً)، واربح عمولات إشرافية مستمرة ومكافآت مسابقات وتسييل مباشر.'
      : 'Lead FAMO’s expansion across your country or region, recruit agencies & recharge agents, manage a staff team of up to 12 assistants, and earn recurring overrides plus competition win bonuses.',
    heroTagline: ar
      ? 'عمولات إشرافية + مكافآت مسابقات كاملة + تسييل مباشر 0% رسوم'
      : 'Override Commissions + Full Podium Bonuses + 0% Fee Coin Liquidation',
    heroStats: [
      { value: `${m.divFamilyAdPct}%`, label: ar ? 'عمولة الوكالات والإعلانات' : 'Agency & Ad Override' },
      { value: `${m.divRechargePct}%`, label: ar ? 'عمولة حجم الشحن' : 'Recharge Volume Override' },
      { value: `${minComp}%–${maxComp}%`, label: ar ? 'مكافآت الفوز بالمسابقات' : 'Competition Win Bonuses' },
      { value: '12', label: ar ? 'مساعدين بصلاحيات مخصصة' : 'Staff Seats w/ Permissions' },
    ],
    valuePillars: ar
      ? [
          { title: 'عمولات إشرافية متراكمة ومستمرة', desc: `تربح ${m.divFamilyAdPct}% من نشاط وكالات المبدعين والإعلانات التابعة لإدارتك، و${m.divRechargePct}% من حجم عمليات وكلاء الشحن المرتبطين بك.` },
          { title: 'مكافآت مسابقات لا تُخصم من الفائز', desc: `عند فوز أي مبدع أو عائلة أو وكالة من إدارتك في المراكز الـ 3 الأولى تحصل إدارتك على ${minComp}%–${maxComp}% + مكافأة صدارة ثابتة كاملة تدفعها فامو.` },
          { title: 'تسييل مرن لعملات الإدارة (0% رسوم)', desc: 'حوّل أو بع عملات محفظة الإدارة مباشرة بأسعار الجملة لوكلاء الشحن، أو بسعر المستخدم النهائي لأي مستخدم، أو اطلب سحباً نقدياً شهرياً.' },
          { title: 'بوابة قيادة متكاملة وصلاحيات إشرافية', desc: 'كوّن فريقك الخاص (حتى 12 مساعداً)، راجع إيصالات وكلاء الشحن قبل HQ، وطبّق حظراً مؤقتاً وقائياً (5–60 دقيقة) داخل إقليمك فقط.' },
        ]
      : [
          { title: 'Compounding Regional Overrides', desc: `Earn ${m.divFamilyAdPct}% on supervised Creator & Ad Agency activity plus ${m.divRechargePct}% on linked Recharge Agent volume.` },
          { title: 'Extra Competition Win Bonuses', desc: `Whenever any affiliated creator, family, or agency finishes Top-3, FAMO pays your division ${minComp}%–${maxComp}% plus the full fixed podium bonus—zero deduction from the winner.` },
          { title: 'Flexible 0% Fee Liquidation', desc: 'Transfer/sell separated division Coins at wholesale to Recharge Agents, at retail to any user (#ID), or submit a monthly cashout request.' },
          { title: 'Full Regional Command Portal', desc: 'Appoint up to 12 staff assistants with custom permissions, pre-review agent payout proofs, and issue 5–60 min temporary moderation inside your territory.' },
        ],
    earningPrograms: ar
      ? [
          { tag: 'عمولة مستمرة', rate: `${m.divFamilyAdPct}%`, title: 'نشاط الوكالات والعائلات والإعلانات', desc: 'عائد إشرافي مستمر من كل وكالة مبدعين أو إعلانات أو وكالة شاملة تابعة لإدارتك.' },
          { tag: 'حجم الشحن', rate: `${m.divRechargePct}%`, title: 'عمولة عمليات وكلاء الشحن الإقليميين', desc: 'ترتبط تلقائياً بكل وكيل شحن مُسنَد أو مستقطب عبر بوابة إدارتك.' },
          { tag: 'مكافآت فوز', rate: `${minComp}%–${maxComp}%`, title: 'مكافآت المسابقات والصدارة (فوق النسبة)', desc: `مثال بطولة شهرية بجائزة ${fmt(exMonthlyPrize)} عملة: ${cb.monthlyPct}% (${fmt(exMonthlyPctBonus)}) + ${fmt(cb.monthlyCoins)} مكافأة صدارة كاملة = ${fmt(exMonthlyTotal)} عملة.` },
        ]
      : [
          { tag: 'Recurring Override', rate: `${m.divFamilyAdPct}%`, title: 'Agencies, Families & Ads Activity', desc: 'Automatic monthly override from every Creator, Ad, or Full-Service Agency assigned to your division.' },
          { tag: 'Recharge Volume', rate: `${m.divRechargePct}%`, title: 'Linked Recharge Agent Volume', desc: 'Tracks automatically across every Recharge Agent recruited or assigned under your territory.' },
          { tag: 'Event Bonuses', rate: `${minComp}%–${maxComp}%`, title: 'Per-Winner Top-3 Competition Bonuses', desc: `Example monthly win (${fmt(exMonthlyPrize)} Coins): ${cb.monthlyPct}% (${fmt(exMonthlyPctBonus)}) + ${fmt(cb.monthlyCoins)} full podium bonus = ${fmt(exMonthlyTotal)} Coins.` },
        ],
    rateTables: [
      {
        title: ar ? 'جدول مكافآت المسابقات والفعاليات للإدارة الإقليمية' : 'Per-Event Regional Competition Win Bonuses',
        columns: ar ? ['المسابقة / الفعالية', 'نسبة المكافأة', 'مكافأة الصدارة الثابتة'] : ['Competition / Event', 'Bonus %', 'Fixed Podium Bonus'],
        rows: [
          [ar ? 'البطولة السنوية والموسمية الكبرى' : 'Yearly & Major Seasonal', `${cb.yearlyPct}%`, `+${fmt(cb.yearlyCoins)} Coins`],
          [ar ? 'البطولة الشهرية الكبرى' : 'Monthly Championship', `${cb.monthlyPct}%`, `+${fmt(cb.monthlyCoins)} Coins`],
          [ar ? 'البطولة الأسبوعية للمبدعين' : 'Weekly Championship', `${cb.weeklyPct}%`, `+${fmt(cb.weeklyCoins)} Coins`],
          [ar ? 'تحديات الفرق وPK والبث والغرف' : 'Team PK / Live / Voice', `${cb.pkLivePct}%`, `+${fmt(cb.pkLiveCoins)} Coins`],
          [ar ? 'مسابقات الأركيد وقوالب الفيديو' : 'Arcade & Video Templates', `${cb.arcadePct}%`, ar ? 'تلقائي لكل فائز' : 'Auto per winner'],
          [ar ? 'البطولات والتقييمات اليومية' : 'Daily Championships', `${cb.dailyPct}%`, `+${fmt(cb.dailyCoins)} Coins`],
        ],
      },
    ],
    platformTools: ar
      ? [
          'محفظة أرباح إقليمية منفصلة تماماً عن المحفظة الشخصية للمدير وعن رصيد الجواهر.',
          'بوابة استقطاب مباشرة وإرسال طلبات تأسيس أو ترقية/دمج (#ID) تُربط تلقائياً بإدارتك بعد الاعتماد.',
          'إدارة فريق العمل (حتى 12 مساعداً) مع لوحة تحديد صلاحيات دقيقة لكل مساعد.',
          'مراجعة إيصالات الدفع لوكلاء الشحن التابعين قبل الاعتماد النهائي من الإدارة العليا.',
          'أدوات حظر مؤقت (5–60 دقيقة) للمستخدمين والغرف والبث التابع لإدارتك مع إشعار فوري للإدارة العليا.',
          'نموذج تحويل/بيع أرباح يعرض وكلاء الشحن التابعين لك أولاً بصور البروفايل لدقة الاختيار.',
        ]
      : [
          'Strictly separated Regional Earnings Wallet (distinct from personal Coins & Gems).',
          'Direct recruitment & Upgrade/Merge (#ID) portal auto-linking approved partners to your division.',
          'Staff Management panel for up to 12 assistants with granular director-assigned permissions.',
          'Pre-review queue for affiliated Recharge Agent payout proof receipts prior to HQ finalization.',
          'Temporary regional moderation (5–60 min suspensions) scoped strictly to your division with HQ alert.',
          'Transfer/Liquidation flow listing your own division’s Recharge Agents first with profile avatars.',
        ],
    onboardingSteps: ar
      ? [
          { step: '01', title: 'تحديد النطاق واستلام العرض الاستراتيجي', desc: 'تُرسل لك الإدارة العليا عرضاً مخصصاً يشمل رمز الإقليم والدول والنسب.' },
          { step: '02', title: 'توثيق الهوية وخطة التوسع', desc: 'أرفق الهوية وسيلفي كاميرا فامو المباشرة (وخطتك أو سجلك التجاري إن وجد).' },
          { step: '03', title: 'اعتماد الإدارة العليا وتفعيل البوابة', desc: 'تُفعّل بوابة الإدارة الإقليمية وشارة المدير الإقليمي فور الاعتماد (أو سداد التأمين إن طُلب).' },
          { step: '04', title: 'بناء الفريق واستقطاب الوكالات', desc: 'عيّن مساعديك وابدأ دعوة الوكالات ووكلاء الشحن وتنمية المنافسة الإقليمية.' },
        ]
      : [
          { step: '01', title: 'Territory Scoping & Strategic Offer', desc: 'HQ issues a tailored offer specifying region code, countries, and override rates.' },
          { step: '02', title: 'Live KYC & Expansion Plan', desc: 'Upload ID front, capture live FAMO camera selfie, and optionally attach business proof or plan.' },
          { step: '03', title: 'HQ Approval & Portal Activation', desc: 'Your Regional Director badge and portal unlock upon approval (and optional deposit if requested).' },
          { step: '04', title: 'Build Staff & Scale Partners', desc: 'Appoint assistants, recruit agencies/agents, and drive regional championship wins.' },
        ],
    termsHighlights: ar
      ? [
          'لا يُشترط أن تكون المراكز الـ 3 الأولى كلها من نفس الإدارة؛ تُصرف مكافأة مستقلة عن كل فائز تابع لإدارتك في أي مركز من الـ 3 الأولى.',
          'مكافأة الصدارة الثابتة تُصرف كاملة فوق النسبة المئوية وليست مضروبة فيها.',
          'لا تمنح الإدارة الإقليمية حق تمثيل فامو قانونياً أو توقيع عقود خارجية دون تفويض خطي مسبق.',
          'تُراجع الإدارة العليا الأداء ربع السنوي لضمان جودة التوسع والنمو.',
        ]
      : [
          'All 3 Top-3 ranks do not need to come from one division—each affiliated winner earns a separate bonus.',
          'Fixed podium Coin bonuses are paid in FULL on top of the percentage (never multiplied).',
          'Regional Directors may not legally bind FAMO or sign external contracts without written authorization.',
          'Quarterly HQ performance reviews ensure sustainable growth and regional service quality.',
        ],
    safeguards: ar
      ? [
          'الحظر المؤقت الإقليمي (5–60 دقيقة) محصور في نطاق إدارتك فقط ويُرسل تلقائياً لإشراف الإدارة العليا.',
          'أي تأمين مالي مسترد اختياري يُحفظ في حساب احتياطي مقيّد ولا يُصرف من فامو ويُسترد عند الإغلاق السليم.',
        ]
      : [
          'Temporary regional suspensions (5–60 min) apply strictly to your division and instantly alert HQ.',
          'Any optional refundable security deposit is kept in a restricted reserve and refunded on clean closure.',
        ],
    ctaTitle: ar ? 'قُد توسع فامو في دولتك أو منطقتك' : 'Lead FAMO’s Expansion in Your Territory',
    ctaSubtitle: ar
      ? 'تواصل مع الإدارة العليا في فامو لمناقشة النطاق الجغرافي واستلام عرض الشراكة الإقليمي.'
      : 'Contact FAMO HQ to discuss territory assignment and receive your custom regional partnership offer.',
  };
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildStandalonePresentationHtml(spec, { locale = 'en', shareUrl = '' } = {}) {
  const ar = isArabicPresentationLocale(locale);
  const dir = ar ? 'rtl' : 'ltr';
  const lang = ar ? 'ar' : 'en';
  const safeShare = shareUrl || `https://getfamo.com/presentations/${spec.slug}?lang=${lang}`;
  const accent = spec?.theme?.accentHex || '#4f46e5';
  const heroGrad = spec?.theme?.heroGradient || 'linear-gradient(135deg, #312e81, #4f46e5, #0f172a)';

  const statsHtml = (spec.heroStats || [])
    .map(
      (s) =>
        `<div class="stat"><div class="stat-val">${escapeHtml(s.value)}</div><div class="stat-lbl">${escapeHtml(s.label)}</div></div>`
    )
    .join('');

  const pillarsHtml = (spec.valuePillars || [])
    .map(
      (p, idx) =>
        `<div class="card"><div class="pill-num">0${idx + 1}</div><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.desc)}</p></div>`
    )
    .join('');

  const earningsHtml = (spec.earningPrograms || [])
    .map(
      (e) =>
        `<div class="card earn"><div class="earn-top"><span class="tag">${escapeHtml(e.tag)}</span><span class="rate">${escapeHtml(e.rate)}</span></div><h3>${escapeHtml(e.title)}</h3><p>${escapeHtml(e.desc)}</p></div>`
    )
    .join('');

  const tablesHtml = (spec.rateTables || [])
    .map((tbl) => {
      const thead = (tbl.columns || []).map((c) => `<th>${escapeHtml(c)}</th>`).join('');
      const tbody = (tbl.rows || [])
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
        .join('');
      const cards = (tbl.rows || [])
        .map(
          (row) =>
            `<div class="m-row">${row
              .map(
                (cell, ci) =>
                  `<div class="m-kv"><span class="m-k">${escapeHtml(tbl.columns[ci] || '')}</span><span class="m-v">${escapeHtml(cell)}</span></div>`
              )
              .join('')}</div>`
        )
        .join('');
      return `<section class="section"><h2>${escapeHtml(tbl.title)}</h2><div class="desktop-tbl"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div><div class="mobile-cards">${cards}</div></section>`;
    })
    .join('');

  const toolsHtml = (spec.platformTools || [])
    .map((t) => `<div class="check-item"><span class="dot"></span><span>${escapeHtml(t)}</span></div>`)
    .join('');

  const stepsHtml = (spec.onboardingSteps || [])
    .map(
      (st) =>
        `<div class="step-card"><div class="step-no">${escapeHtml(st.step)}</div><h3>${escapeHtml(st.title)}</h3><p>${escapeHtml(st.desc)}</p></div>`
    )
    .join('');

  const termsHtml = (spec.termsHighlights || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  const safeHtml = (spec.safeguards || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(spec.title)} — FAMO</title>
<style>
  :root { --accent: ${accent}; --bg: #f8fafc; --card: #ffffff; --text: #0f172a; --muted: #475569; --border: #e2e8f0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: var(--bg); color: var(--text); line-height: 1.65; overflow-x: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .wrap { max-width: 960px; margin: 0 auto; padding: 14px; }
  .hero { background: ${heroGrad}; color: #fff; border-radius: 22px; padding: 28px 22px; box-shadow: 0 20px 40px -18px rgba(15,23,42,.38); }
  .brand { display: inline-flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; background: rgba(255,255,255,.14); border: 1px solid rgba(255,255,255,.25); padding: 6px 12px; border-radius: 999px; margin-bottom: 14px; }
  .hero h1 { font-size: clamp(24px, 5vw, 38px); line-height: 1.2; margin: 0 0 10px; font-weight: 900; }
  .hero p { font-size: clamp(14px, 2.5vw, 16px); margin: 0 0 12px; color: rgba(255,255,255,.92); max-width: 68ch; }
  .tagline { font-size: 12px; font-weight: 700; color: rgba(255,255,255,.88); margin-bottom: 18px; }
  .stats { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
  .stat { background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.22); border-radius: 14px; padding: 12px; }
  .stat-val { font-size: clamp(18px, 3.6vw, 24px); font-weight: 900; line-height: 1.15; }
  .stat-lbl { font-size: 11px; color: rgba(255,255,255,.86); margin-top: 3px; }
  .section { background: var(--card); border: 1px solid var(--border); border-radius: 18px; padding: 20px; margin-top: 16px; break-inside: avoid; }
  .section h2 { margin: 0 0 14px; font-size: 18px; font-weight: 800; color: var(--text); }
  .grid-2 { display: grid; grid-template-columns: 1fr; gap: 12px; }
  .card { border: 1px solid var(--border); border-radius: 14px; padding: 14px; background: #f8fafc; min-width: 0; }
  .card h3 { margin: 6px 0 4px; font-size: 15px; font-weight: 800; }
  .card p { margin: 0; font-size: 13px; color: var(--muted); }
  .pill-num { font-size: 11px; font-weight: 900; color: var(--accent); letter-spacing: .06em; }
  .earn-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .tag { font-size: 11px; font-weight: 700; color: var(--accent); background: #fff; border: 1px solid var(--border); padding: 2px 9px; border-radius: 999px; }
  .rate { font-size: 15px; font-weight: 900; color: var(--accent); }
  .desktop-tbl { display: none; overflow-x: auto; border: 1px solid var(--border); border-radius: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: start; }
  th { background: #f1f5f9; font-weight: 700; }
  tr:last-child td { border-bottom: 0; }
  .mobile-cards { display: flex; flex-direction: column; gap: 10px; }
  .m-row { border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; background: #f8fafc; }
  .m-kv { display: flex; justify-content: space-between; gap: 10px; font-size: 12.5px; padding: 2px 0; }
  .m-k { color: var(--muted); font-weight: 600; }
  .m-v { font-weight: 800; text-align: end; }
  .check-list { display: grid; grid-template-columns: 1fr; gap: 8px; }
  .check-item { display: flex; gap: 9px; align-items: flex-start; font-size: 13px; padding: 9px 11px; border: 1px solid var(--border); border-radius: 11px; background: #f8fafc; }
  .dot { width: 8px; height: 8px; border-radius: 999px; background: var(--accent); margin-top: 7px; flex-shrink: 0; }
  .step-card { border: 1px solid var(--border); border-radius: 14px; padding: 14px; background: #fff; }
  .step-no { display: inline-block; font-size: 11px; font-weight: 900; color: #fff; background: var(--accent); border-radius: 8px; padding: 2px 8px; }
  .step-card h3 { margin: 8px 0 4px; font-size: 14.5px; font-weight: 800; }
  .step-card p { margin: 0; font-size: 12.5px; color: var(--muted); }
  ul.clean { margin: 0; padding-inline-start: 18px; font-size: 13px; color: var(--muted); }
  ul.clean li { margin-bottom: 6px; }
  .cta { background: #0f172a; color: #fff; border-radius: 18px; padding: 24px 20px; margin-top: 16px; text-align: center; }
  .cta h2 { margin: 0 0 8px; font-size: 20px; font-weight: 900; }
  .cta p { margin: 0 0 14px; font-size: 13px; color: #cbd5e1; }
  .cta a { display: inline-block; background: var(--accent); color: #fff; text-decoration: none; font-weight: 800; font-size: 13px; padding: 10px 20px; border-radius: 999px; }
  .foot { text-align: center; font-size: 11px; color: #64748b; padding: 18px 8px 8px; word-break: break-word; }
  @media (min-width: 640px) {
    .wrap { padding: 24px; }
    .hero { padding: 38px 34px; }
    .stats { grid-template-columns: repeat(4, minmax(0,1fr)); }
    .grid-2 { grid-template-columns: repeat(2, minmax(0,1fr)); }
    .check-list { grid-template-columns: repeat(2, minmax(0,1fr)); }
    .desktop-tbl { display: block; }
    .mobile-cards { display: none; }
  }
  @media print {
    body { background: #fff; }
    .wrap { max-width: 100%; padding: 0; }
    .desktop-tbl { display: block; }
    .mobile-cards { display: none; }
    .section, .hero, .cta { break-inside: avoid; box-shadow: none; }
  }
</style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <div class="brand">FAMO · ${escapeHtml(spec.categoryTag)}</div>
      <h1>${escapeHtml(spec.title)}</h1>
      <p>${escapeHtml(spec.subtitle)}</p>
      <div class="tagline">${escapeHtml(spec.heroTagline)}</div>
      <div class="stats">${statsHtml}</div>
    </header>

    <section class="section">
      <h2>${ar ? 'لماذا الشراكة مع فامو؟' : 'Why Partner With FAMO?'}</h2>
      <div class="grid-2">${pillarsHtml}</div>
    </section>

    <section class="section">
      <h2>${ar ? 'برامج ومصادر الأرباح' : 'Earning Programs & Revenue Streams'}</h2>
      <div class="grid-2">${earningsHtml}</div>
    </section>

    ${tablesHtml}

    <section class="section">
      <h2>${ar ? 'الأدوات والمزايا الجاهزة داخل المنصة' : 'Built-In Platform Tools & Features'}</h2>
      <div class="check-list">${toolsHtml}</div>
    </section>

    <section class="section">
      <h2>${ar ? 'خطوات البدء والتفعيل' : 'How to Get Started'}</h2>
      <div class="grid-2">${stepsHtml}</div>
    </section>

    <section class="section">
      <div class="grid-2">
        <div>
          <h2>${ar ? 'أهم الشروط والسياسات' : 'Key Terms & Policies'}</h2>
          <ul class="clean">${termsHtml}</ul>
        </div>
        <div>
          <h2>${ar ? 'الضمانات والحماية' : 'Safeguards & Protection'}</h2>
          <ul class="clean">${safeHtml}</ul>
        </div>
      </div>
    </section>

    <section class="cta">
      <h2>${escapeHtml(spec.ctaTitle)}</h2>
      <p>${escapeHtml(spec.ctaSubtitle)}</p>
      <a href="${escapeHtml(safeShare)}">${ar ? 'فتح العرض المباشر على getfamo.com' : 'Open Live Deck on getfamo.com'}</a>
    </section>

    <footer class="foot">
      FAMO DIGITAL TALENT · https://getfamo.com · ${escapeHtml(safeShare)}
    </footer>
  </div>
</body>
</html>`;
}
