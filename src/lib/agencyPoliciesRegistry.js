import { supabase } from '@/lib/supabaseClient';

export const PARTNER_OFFER_TYPES = Object.freeze({
  CREATOR_MANAGEMENT: 'creator_management',
  AD_AGENCY: 'ad_agency',
  HYBRID: 'hybrid',
  RECHARGE_AGENT: 'recharge_agent',
  REGIONAL_DIVISION: 'regional_division',
});

export const PARTNER_OFFER_MODES = Object.freeze({
  NEW: 'new',
  UPGRADE: 'upgrade',
});

export const PARTNER_OFFER_TYPE_LIST = Object.freeze([
  PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT,
  PARTNER_OFFER_TYPES.AD_AGENCY,
  PARTNER_OFFER_TYPES.HYBRID,
  PARTNER_OFFER_TYPES.RECHARGE_AGENT,
  PARTNER_OFFER_TYPES.REGIONAL_DIVISION,
]);

export const PARTNER_DOCS_BUCKET = 'agency_uploads';

const ALLOWED_DOC_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

export function isArabicLocale(locale) {
  return String(locale || '').toLowerCase().startsWith('ar');
}

function num(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizePartnerConfig(liveConfig) {
  const cfg = liveConfig && typeof liveConfig === 'object' ? liveConfig : {};
  const dual = cfg.dual_track_agencies && typeof cfg.dual_track_agencies === 'object' ? cfg.dual_track_agencies : {};
  const sp = cfg.influencer_sponsorships && typeof cfg.influencer_sponsorships === 'object' ? cfg.influencer_sponsorships : {};
  const div = cfg.regional_divisions && typeof cfg.regional_divisions === 'object' ? cfg.regional_divisions : {};
  const adPricing = cfg.ad_pricing && typeof cfg.ad_pricing === 'object' ? cfg.ad_pricing : {};
  const dailyRates = adPricing.daily_rates_coins && typeof adPricing.daily_rates_coins === 'object' ? adPricing.daily_rates_coins : {};
  const geoMult = adPricing.geo_multipliers && typeof adPricing.geo_multipliers === 'object' ? adPricing.geo_multipliers : {};
  const bulkTiers = Array.isArray(cfg.recharge_agent_bulk_tiers) && cfg.recharge_agent_bulk_tiers.length > 0
    ? cfg.recharge_agent_bulk_tiers
    : [
        { min_usd: 1000, max_usd: 4999, base_coins: 1000000, bonus_coins: 100000, bonus_percent: 10 },
        { min_usd: 5000, max_usd: 9999, base_coins: 5000000, bonus_coins: 750000, bonus_percent: 15 },
        { min_usd: 10000, max_usd: 19999, base_coins: 10000000, bonus_coins: 2000000, bonus_percent: 20 },
        { min_usd: 20000, max_usd: null, base_coins: 20000000, bonus_coins: 5000000, bonus_percent: 25 },
      ];

  return {
    coinsPerUsd: num(cfg.coins_per_usd, 1000),
    minWithdrawalUsd: num(cfg.min_withdrawal_usd, 100),
    leaderCommissionPct: Math.round(num(cfg.leader_commission_rate, 0.2) * 1000) / 10,
    leaderGemUsdRate: num(cfg.leader_gem_usd_rate, 0.0005),
    creatorReferralRatePct: num(dual.creator_referral_rate_pct, 5),
    creatorReferralWindowDays: num(dual.creator_referral_window_days, 90),
    adAgencyCommissionPct: num(dual.ad_agency_commission_pct, 8),
    adAgencyNewClientReferralPct: num(dual.ad_agency_new_client_referral_rate_pct, 5),
    adAgencyNewClientWindowDays: num(dual.ad_agency_new_client_window_days, 90),
    promoCardPresets: Array.isArray(dual.promo_card_presets_coins) ? dual.promo_card_presets_coins : [5000, 15000, 30000, 50000, 100000],
    sponsorshipPlatformFeePct: num(sp.platform_fee_pct, 15),
    sponsorshipMinBudgetCoins: num(sp.min_budget_coins, 5000),
    sponsorshipMaxAgencySplitPct: num(sp.max_agency_split_pct, 50),
    divisionFamilyAdRatePct: num(div.default_family_ad_rate_pct, 3),
    divisionRechargeRatePct: num(div.default_recharge_volume_rate_pct, 1.5),
    divisionCompetitionBonuses: (() => {
      const cb = div.competition_bonuses && typeof div.competition_bonuses === 'object' ? div.competition_bonuses : {};
      return {
        daily_pct: num(cb.daily_pct, 5),
        daily_podium_bonus_coins: num(cb.daily_podium_bonus_coins, 250),
        weekly_pct: num(cb.weekly_pct, 10),
        weekly_podium_bonus_coins: num(cb.weekly_podium_bonus_coins, 500),
        monthly_pct: num(cb.monthly_pct, 12),
        monthly_podium_bonus_coins: num(cb.monthly_podium_bonus_coins, 2000),
        yearly_seasonal_pct: num(cb.yearly_seasonal_pct, 15),
        yearly_seasonal_podium_bonus_coins: num(cb.yearly_seasonal_podium_bonus_coins, 5000),
        pk_live_pct: num(cb.pk_live_pct, 8),
        pk_live_podium_bonus_coins: num(cb.pk_live_podium_bonus_coins, 500),
        arcade_templates_pct: num(cb.arcade_templates_pct, 8),
      };
    })(),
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
    rechargeBulkTiers: bulkTiers,
    familyCreationCoins: num(cfg.kyc_fees?.family_creation_coins, 5000),
  };
}

export function getPartnerTypeMeta(partnerType, locale = 'en') {
  const ar = isArabicLocale(locale);
  const map = {
    [PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT]: {
      id: PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT,
      label: ar ? 'وكالة إدارة المبدعين والعائلة' : 'Creator Management & Family Agency',
      shortLabel: ar ? 'إدارة مبدعين' : 'Creator Agency',
      badge: ar ? 'المسار 1 — المبدعين' : 'Track 1 — Creators',
      color: 'indigo',
    },
    [PARTNER_OFFER_TYPES.AD_AGENCY]: {
      id: PARTNER_OFFER_TYPES.AD_AGENCY,
      label: ar ? 'وكالة الإعلانات المعتمدة' : 'Certified Advertising Agency',
      shortLabel: ar ? 'وكالة إعلانات' : 'Ad Agency',
      badge: ar ? 'المسار 2 — الإعلانات' : 'Track 2 — Advertising',
      color: 'amber',
    },
    [PARTNER_OFFER_TYPES.HYBRID]: {
      id: PARTNER_OFFER_TYPES.HYBRID,
      label: ar ? 'وكالة شاملة متكاملة (مبدعين + إعلانات)' : 'Full-Service Agency (Creators + Ads)',
      shortLabel: ar ? 'وكالة شاملة' : 'Full-Service Agency',
      badge: ar ? 'المسار المزدوج الكامل' : 'Dual-Track Full Service',
      color: 'purple',
    },
    [PARTNER_OFFER_TYPES.RECHARGE_AGENT]: {
      id: PARTNER_OFFER_TYPES.RECHARGE_AGENT,
      label: ar ? 'وكيل الشحن الرسمي المعتمد' : 'Official Recharge Agency',
      shortLabel: ar ? 'وكيل شحن' : 'Recharge Agent',
      badge: ar ? 'المدفوعات والعملات' : 'Coins & Liquidity',
      color: 'emerald',
    },
    [PARTNER_OFFER_TYPES.REGIONAL_DIVISION]: {
      id: PARTNER_OFFER_TYPES.REGIONAL_DIVISION,
      label: ar ? 'الإدارة الإقليمية الفرعية' : 'Regional Sub-Administration',
      shortLabel: ar ? 'إدارة إقليمية' : 'Regional Division',
      badge: ar ? 'شريك استراتيجي إقليمي' : 'Regional Strategic Partner',
      color: 'sky',
    },
  };
  return map[partnerType] || map[PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT];
}

export function getPartnerPolicySpec(partnerType, { locale = 'en', liveConfig = {}, payoutTiers = [], customTerms = {} } = {}) {
  const ar = isArabicLocale(locale);
  const c = normalizePartnerConfig(liveConfig);
  const terms = customTerms && typeof customTerms === 'object' ? customTerms : {};
  const meta = getPartnerTypeMeta(partnerType, locale);

  const customRefPct =
    terms.custom_referral_rate_pct !== '' && terms.custom_referral_rate_pct != null
      ? num(terms.custom_referral_rate_pct, null)
      : null;
  const customAdPct =
    terms.custom_ad_commission_pct !== '' && terms.custom_ad_commission_pct != null
      ? num(terms.custom_ad_commission_pct, null)
      : null;
  const customDivFamPct =
    terms.family_ad_rate_pct !== '' && terms.family_ad_rate_pct != null
      ? num(terms.family_ad_rate_pct, null)
      : null;
  const customDivRechPct =
    terms.recharge_volume_rate_pct !== '' && terms.recharge_volume_rate_pct != null
      ? num(terms.recharge_volume_rate_pct, null)
      : null;

  const effectiveRefPct = customRefPct ?? c.creatorReferralRatePct;
  const effectiveAdPct = customAdPct ?? c.adAgencyCommissionPct;
  const effectiveDivFamPct = customDivFamPct ?? c.divisionFamilyAdRatePct;
  const effectiveDivRechPct = customDivRechPct ?? c.divisionRechargeRatePct;

  const activeTiers = Array.isArray(payoutTiers) && payoutTiers.length > 0
    ? payoutTiers.filter((t) => t && t.is_active !== false && num(t.payout_usd, 0) > 0)
    : [];

  const commonDocs = ar
    ? [
        { key: 'id_front', label: 'صورة الهوية الوطنية أو جواز السفر (الوجه الأمامي)', required: true },
        { key: 'id_selfie', label: 'صورة سيلفي مباشرة مع الهوية (عبر كاميرا فامو المباشرة)', required: true },
        { key: 'business_proof', label: 'السجل التجاري / ترخيص النشاط (إن وجد)', required: false },
        { key: 'supporting', label: 'مستند إضافي / سابقة أعمال / إثبات الحساب البنكي', required: false },
      ]
    : [
        { key: 'id_front', label: 'National ID or Passport (Front Side)', required: true },
        { key: 'id_selfie', label: 'Live Selfie Holding ID (captured via FAMO Live Camera)', required: true },
        { key: 'business_proof', label: 'Commercial Registration / Business License (if available)', required: false },
        { key: 'supporting', label: 'Additional Proof / Portfolio / Bank Account Evidence', required: false },
      ];

  const commonSecurityDepositTerm = ar
    ? 'مبلغ التأمين المالي المسترد (اختياري): قد تطلب الإدارة العليا مبلغ تأمين مسترد بعد المراجعة والموافقة المبدئية. يُحفظ صافي مبلغ التأمين في حساب احتياطي بنكي مخصص ومقيّد لا يُصرف ولا يُستخدم من قِبل فامو، وتُعرض رسوم بوابات الدفع بشفافية حتى يصل صافي التأمين كاملاً (أو بدون رسوم عبر التحويل البنكي). يُفعَّل الحساب تلقائياً فور سداد التأمين إلكترونياً (أو بعد اعتماد إيصال التحويل البنكي)، وتملك الإدارة صلاحية الإعفاء من التأمين وتفعيل الشراكة يدوياً، كما يُسترد صافي التأمين بالكامل عند إنهاء الشراكة دون مخالفات.'
    : 'Optional Refundable Security Deposit: After preliminary approval, HQ Administration may optionally request a refundable security deposit. The net deposit is held in a dedicated restricted bank reserve (never spent or used by FAMO). Online gateway fees are itemized transparently so the exact net deposit arrives in full (or 0% gateway fee via Bank Transfer). Partnerships activate automatically once online payment clears (or upon HQ verification of the bank receipt). HQ may also waive the deposit and activate manually. The net deposit is refunded upon clean partnership closure without violations.';

  const commonUpgradeMergeTerm = ar
    ? 'الترقية والدمج (بدون إعادة توثيق): يمكن للشريك المعتمد لاحقاً طلب ترقية أو دمج نشاط إضافي (مثل إضافة وكالة إعلانات أو عائلة أو وكالة شحن) داخل نفس الكيان الموثّق دون إعادة رفع الهوية أو السيلفي، وتقديم بيانات التشغيل الجديدة فقط.'
    : 'Partner Upgrade & Merge (No KYC Re-Upload): Verified partners may later add or merge additional capabilities (such as Ad Agency, Creator Family, or Recharge Agent) in-place under their existing verified identity without re-uploading ID or selfie documents — only the new operational details are required.';

  const commonCompliance = ar
    ? [
        'الالتزام بالسن القانوني لأعضاء العائلة والمضيفين والشركاء حسب قوانين دولة الإقامة (بحد أدنى 18 سنة أو أعلى حيث يفرض القانون المحلي)، ويُمنع منعاً باتاً إشراك القُصّر.',
        'يُمنع الاحتيال أو استخدام الحسابات الوهمية أو التلاعب بنسب الإحالات أو الجواهر.',
        'يُمنع فرض رسوم مخفية على الأعضاء أو المعلنين خارج السياسات المعتمدة من فامو.',
        'يجب الحفاظ على سرية بيانات العملاء والمستندات وعدم تداولها مع أطراف خارجية.',
        'الالتزام الكامل بمعايير المحتوى الآمن واحترام المستخدمين ومنع خطاب الكراهية أو المحتوى غير القانوني.',
        'تحتفظ الإدارة بحق إيقاف أو تعليق الشراكة وإلغاء العمولات غير المستحقة عند ثبوت المخالفة.',
      ]
    : [
        'All family members, hosts, and partners must meet the legal age of majority under their country of residence laws (minimum 18+, or higher where local law requires). Onboarding minors is strictly prohibited.',
        'Fraud, fake accounts, self-referral abuse, or manipulation of gems/attribution metrics are strictly prohibited.',
        'Charging hidden or unauthorized fees to creators, members, or advertisers outside official FAMO policy is forbidden.',
        'Strict confidentiality must be maintained for all client accounts, budgets, and KYC records.',
        'Full compliance with FAMO Community Safety Guidelines, anti-harassment, and local laws is mandatory.',
        'FAMO Administration reserves the right to suspend partnerships and reverse unearned commissions in case of violations.',
      ];

  if (partnerType === PARTNER_OFFER_TYPES.CREATOR_MANAGEMENT) {
    return {
      ...meta,
      subtitle: ar
        ? 'دليل السياسات والعمولات الرسمية لوكالات إدارة المضيفين وصنّاع المحتوى والعائلات'
        : 'Official policy & commission brochure for Host, Creator & Family Management Agencies',
      summary: ar
        ? 'تعمل وكالة إدارة المبدعين كشريك رسمي لاستقطاب المضيفين والمنشئين وتدريبهم ورفع نشاطهم داخل غرف الصوت والبث المباشر والمنشورات، مقابل عمولة شهرية شفافة من الجواهر بالإضافة إلى عمولة إحالات مستمرة. يتم السحب ذاتياً ومباشرة من قِبل كل عضو دون وساطة مدير العائلة.'
        : 'Creator Management Agencies recruit, coach, and grow hosts and creators across Voice Rooms, Live Broadcasts, and Posts—earning transparent monthly gem commissions plus ongoing referral earnings. Each member withdraws their own earnings directly without family leader intermediation.',
      commissionHighlights: [
        {
          label: ar ? 'عمولة مدير الوكالة من الجواهر' : 'Agency Leader Gem Commission',
          value: `${c.leaderCommissionPct}%`,
          detail: ar ? `سعر التحويل المرجعي: $${c.leaderGemUsdRate} / جوهرة` : `Reference rate: $${c.leaderGemUsdRate} / gem`,
          isCustom: false,
        },
        {
          label: ar ? 'عمولة إحالة المستخدمين والشحن' : 'Creator Referral Commission',
          value: `${effectiveRefPct}%`,
          detail: ar ? `مدة الإسناد: ${c.creatorReferralWindowDays} يوماً` : `Attribution window: ${c.creatorReferralWindowDays} days`,
          isCustom: customRefPct !== null,
        },
        {
          label: ar ? 'الحد الأدنى للسحب' : 'Minimum Withdrawal',
          value: ar ? 'حسب وسيلة السحب' : 'By Payout Method',
          detail: ar
            ? 'فئات جواهر ثابتة بدءاً من 10,000 جوهرة · سحب ذاتي مباشر'
            : 'Fixed gem tiers starting at 10,000 Gems · Direct self-withdrawal',
          isCustom: false,
        },
      ],
      tables: [
        {
          title: ar ? 'فئات تحويل الجواهر الثابتة (Fixed Gem Tiers)' : 'Fixed Gem Payout Tiers',
          columns: ar ? ['فئة الجواهر الثابتة', 'قيمة الربح (USD)'] : ['Fixed Gem Tier', 'Payout (USD)'],
          rows: activeTiers.map((tier) => [
            ar
              ? `${Number(tier.min_gems || 0).toLocaleString('en-US')} جوهرة`
              : `${Number(tier.min_gems || 0).toLocaleString('en-US')} Gems`,
            `$${Number(tier.payout_usd || 0).toFixed(2)}`,
          ]),
        },
      ],
      responsibilities: ar
        ? [
            'استقطاب مضيفين ومنشئين حقيقيين وتأهيلهم لاستخدام الغرف الصوتية والبث المباشر باحترافية.',
            'متابعة التزام الأعضاء بسياسات المحتوى والسن القانوني وجودة الجلسات ومواعيد الدورات الشهرية.',
            'إدارة المشرفين واستوديو اجتماعات العائلة (دردشة مدمجة، قبول طلبات الصعود، مرفقات، و60 دقيقة تسجيل أسبوعي مجاني محفوظ 48 ساعة).',
            'مراجعة سجل حركات الجواهر ومصدرها وإنجازات العائلة وقائمة الأكثر أرباحاً في كل دورة، والتنسيق المباشر مع إدارة فامو.',
          ]
        : [
            'Recruit authentic hosts and creators and coach them to run engaging Voice Rooms and Live Broadcasts.',
            'Monitor member compliance with community standards, legal age requirements, session quality, and monthly cycle deadlines.',
            'Manage Family Moderators and run Family Studio Meetings (inline chat, raise-hand/stage approval, attachments, minimize bar, and 60 free weekly recording minutes saved for 48 hours).',
            'Track the detailed Gems & Source Ledger, Family Achievements, and cycle top-earners leaderboard while coordinating directly with FAMO HQ.',
          ],
      termsAndConditions: ar
        ? [
            'السحب ذاتي ومباشر لأعضاء الوكالة بدون وساطة مدير العائلة؛ ولا يمكن لمدير العائلة سحب أرباح المجموعة بالكامل.',
            'تُتاح طلبات سحب الأرباح في الأسبوع الأول من كل شهر (من يوم 1 إلى يوم 7) عند فتح الدورة من لوحة الإدارة، بحد أقصى طلب سحب واحد لكل مستخدم في كل دورة.',
            'يُحدّد الحد الأدنى للسحب حسب وسيلة السحب المختارة وحسب فئة الجواهر الثابتة (وليس بمبلغ 100$ موحّد).',
            'يختار المستخدم بنفسه فئة الجواهر الثابتة المطلوب سحبها ويحتفظ بباقي الجواهر في محفظته دون أي إلزام بسحب كامل الرصيد في نفس الدورة.',
            'تُضاف عمولة مدير العائلة تلقائياً إلى محفظة الجواهر الخاصة به مع سجل تفصيلي للرصيد السابق وحركات الإضافة والخصم والمصدر، ويستخدم نموذج السحب الموحد نفسه لمنع الازدواج.',
            'يمكن للأعضاء تنفيذ السحب الذاتي عبر وسائل السحب المعتمدة (مثل وكيل الشحن الرسمي، PayPal، المحافظ المحلية، أو التحويل البنكي).',
            `تستمر عمولة الإحالات بنسبة ${effectiveRefPct}% لمدة ${c.creatorReferralWindowDays} يوماً لكل مستخدم جديد مُسند عبر كود الوكالة.`,
            'يمكن للمبدعين والمصممين أعضاء العائلة التعاون مع وكالات الإعلان المعتمدة دون مغادرة العائلة.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
            'تخضع كل عملية تسجيل أو انضمام أو إحالة للتحقق الآلي لمنع الحسابات المكررة.',
          ]
        : [
            'Withdrawals are direct and self-service for each member without family leader intermediation; family leaders cannot collect or withdraw pooled member earnings.',
            'Withdrawal requests open during the first week of each month (days 1 to 7) when opened by Administration, limited to 1 withdrawal request per user per cycle.',
            'Minimum withdrawal amounts follow the selected payout method and fixed gem tier (no flat $100 minimum).',
            'Users choose which fixed gem tier to withdraw and keep all remaining gems in their wallet—there is no obligation to cash out the full balance in one cycle.',
            'Family Leader commissions post automatically to the leader’s unified Gems wallet with a detailed source & timestamp ledger (opening balance, commissions, direct gifts, and deductions) using one unified withdrawal form.',
            'Members complete direct self-withdrawal via approved channels (such as Official Recharge Agent, PayPal, local wallets, or bank transfer).',
            `Referral commission (${effectiveRefPct}%) applies for ${c.creatorReferralWindowDays} days per attributed new user.`,
            'Creators and designers inside a Creator Family may also collaborate with Certified Advertising Agencies without leaving their family.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
            'All sign-ups, memberships, and referrals pass automated anti-duplicate verification.',
          ],
      prohibitedActions: commonCompliance,
      requiredDocuments: commonDocs,
    };
  }

  if (partnerType === PARTNER_OFFER_TYPES.AD_AGENCY) {
    const basePost = c.dailyRates.promoted_post;
    const singleCoins = Math.round(basePost * c.geoMultipliers.single_country);
    const multiCoins = Math.round(basePost * c.geoMultipliers.multi_country);
    const globalCoins = Math.round(basePost * c.geoMultipliers.global);
    const singlePct = Math.round((c.geoMultipliers.single_country - 1) * 100);
    const multiPct = Math.round((c.geoMultipliers.multi_country - 1) * 100);
    const globalPct = Math.round((c.geoMultipliers.global - 1) * 100);

    return {
      ...meta,
      subtitle: ar
        ? 'دليل السياسات والمزايا المالية والعمولات الرسمية لوكالات الإعلانات والتفويض الترويجي'
        : 'Official policy, commercial freedom & commission brochure for Certified Advertising Agencies',
      summary: ar
        ? 'تمنح وكالة الإعلانات مصدرَي دخل متكاملين: (1) عمولة إضافية مباشرة تدفعها منصة فامو نفسها على ميزانية الترويج والنشر واستقطاب المعلنين الجدد، و(2) حرية تسعير تجارية كاملة لخدمات التصميم والمنتجات الرقمية والمساحات الجاهزة (يحددها المصمم وتحدد الوكالة نسبتها عند التفويض لكل حملة) وكذلك تسعير إعلانات المشاهير والمذيعين بالاتفاق المباشر مع مقدم المحتوى.'
        : 'Certified Advertising Agencies earn from two complementary revenue pillars: (1) extra direct commissions paid by FAMO itself on promotion/publishing spend and new-advertiser referrals, and (2) full commercial pricing freedom over creative design, digital products, ready-made ad spaces (with agency-defined delegation splits per campaign), and celebrity/broadcaster sponsored ads agreed directly with the creator or host.',
      commissionHighlights: [
        {
          label: ar ? 'عمولة المنصة على الترويج والنشر' : 'Platform Promotion Commission',
          value: `${effectiveAdPct}%`,
          detail: ar
            ? 'عمولة إضافية تدفعها منصة فامو نفسها من أسعار الترويج والنشر'
            : 'Extra commission paid directly by FAMO on ad & promotion spend',
          isCustom: customAdPct !== null,
        },
        {
          label: ar ? 'عمولة استقطاب معلنين جدد' : 'New Advertiser Referral Bonus',
          value: `${c.adAgencyNewClientReferralPct}%`,
          detail: ar
            ? `تدفعها المنصة على شحن العملاء الجدد لمدة ${c.adAgencyNewClientWindowDays} يوماً`
            : `Paid by FAMO on new client recharges for ${c.adAgencyNewClientWindowDays} days`,
          isCustom: false,
        },
        {
          label: ar ? 'تسعير التصميم والرعايات والمشاهير' : 'Creative, Digital & Influencer Pricing',
          value: ar ? 'حرية كاملة' : 'Full Freedom',
          detail: ar
            ? 'تسعير التصميم والمنتجات الرقمية والمساحات الجاهزة وإعلانات المشاهير وتحديد نسبة الوكالة لكل حملة'
            : 'Set custom design, digital product, ready-space & influencer prices plus agency split per campaign',
          isCustom: false,
        },
      ],
      tables: [
        {
          title: ar
            ? `الأسعار اليومية المرجعية للترويج والنشر (كل ${c.coinsPerUsd.toLocaleString('en-US')} عملة = 1 دولار أمريكي)`
            : `Reference Daily Promotion Rates (${c.coinsPerUsd.toLocaleString('en-US')} Coins = $1 USD)`,
          columns: ar ? ['نوع الإعلان', 'السعر اليومي (Coins)', 'معادل USD'] : ['Ad Format', 'Daily Rate (Coins)', 'USD Approx.'],
          rows: [
            [
              ar ? 'منشور ممول' : 'Promoted Post',
              c.dailyRates.promoted_post.toLocaleString('en-US'),
              `$${(c.dailyRates.promoted_post / c.coinsPerUsd).toFixed(2)}`,
            ],
            [
              ar ? 'غرفة / بث مباشر ممول' : 'Promoted Room / Live',
              c.dailyRates.promoted_room_live.toLocaleString('en-US'),
              `$${(c.dailyRates.promoted_room_live / c.coinsPerUsd).toFixed(2)}`,
            ],
            [
              ar ? 'بانر إعلاني رئيسي' : 'Main Banner',
              c.dailyRates.banner.toLocaleString('en-US'),
              `$${(c.dailyRates.banner / c.coinsPerUsd).toFixed(2)}`,
            ],
            [
              ar ? 'رف كاروسيل مميز' : 'Featured Carousel Shelf',
              c.dailyRates.carousel_shelf.toLocaleString('en-US'),
              `$${(c.dailyRates.carousel_shelf / c.coinsPerUsd).toFixed(2)}`,
            ],
          ],
        },
        {
          title: ar ? 'تسعير الاستهداف الجغرافي (كيف يُحسب سعر الإعلان حسب النطاق؟)' : 'Geographic Targeting Pricing (How Scope Affects Daily Price)',
          columns: ar
            ? ['نطاق الاستهداف الجغرافي', 'معامل السعر', 'الشرح', 'مثال (منشور ممول/يوم)']
            : ['Geographic Scope', 'Price Multiplier', 'Explanation', 'Example (Promoted Post/day)'],
          rows: [
            [
              ar ? 'دولة واحدة' : 'Single Country',
              `${c.geoMultipliers.single_country.toFixed(1)}x`,
              ar
                ? singlePct === 0
                  ? 'السعر الأساسي بدون أي زيادة (استهداف دولة واحدة)'
                  : `تعديل السعر بنسبة ${singlePct}% لدولة واحدة`
                : singlePct === 0
                  ? 'Base price with no surcharge (1 target country)'
                  : `${singlePct}% adjustment for 1 country`,
              ar
                ? `${singleCoins.toLocaleString('en-US')} عملة ($${(singleCoins / c.coinsPerUsd).toFixed(2)})`
                : `${singleCoins.toLocaleString('en-US')} Coins ($${(singleCoins / c.coinsPerUsd).toFixed(2)})`,
            ],
            [
              ar ? 'عدة دول' : 'Multi-Country',
              `${c.geoMultipliers.multi_country.toFixed(1)}x`,
              ar
                ? `زيادة ${multiPct}% عن السعر الأساسي للوصول إلى عدة دول مختارة`
                : `+${multiPct}% over base price to reach multiple selected countries`,
              ar
                ? `${multiCoins.toLocaleString('en-US')} عملة ($${(multiCoins / c.coinsPerUsd).toFixed(2)})`
                : `${multiCoins.toLocaleString('en-US')} Coins ($${(multiCoins / c.coinsPerUsd).toFixed(2)})`,
            ],
            [
              ar ? 'استهداف عالمي' : 'Global',
              `${c.geoMultipliers.global.toFixed(1)}x`,
              ar
                ? `زيادة ${globalPct}% عن السعر الأساسي للنشر العالمي في كل الدول`
                : `+${globalPct}% over base price for global reach across all countries`,
              ar
                ? `${globalCoins.toLocaleString('en-US')} عملة ($${(globalCoins / c.coinsPerUsd).toFixed(2)})`
                : `${globalCoins.toLocaleString('en-US')} Coins ($${(globalCoins / c.coinsPerUsd).toFixed(2)})`,
            ],
          ],
        },
      ],
      responsibilities: ar
        ? [
            'توقيع تفويضات واضحة وموافقة صريحة من المعلنين والمصممين والمشاهير قبل إطلاق أي حملة باسمهم (المنشورات، المساحات، الغرف الصوتية، والبث المباشر).',
            'بناء ونشر باقات خدمات الوكالة عبر صفحة العروض العامة (/ad-agency/offers) واستقبال طلبات العملاء المنظمة والموافقة عليها.',
            'إدارة فريق المصممين والمبدعين الرقميين (يمكنهم التعاون مع الوكالة دون مغادرة عائلاتهم) واعتماد ملفات المتاجر الرقمية للصنّاع الصاعدين.',
            'إدارة دعوات وتعاون المشاهير لإعلانات الفيديو (للمؤهلين: 10,000+ متابع، 100 ساعة بث، و100 ساعة مشاهدات فيديو) مع احترام حق كل مذيع في قبول أو رفض أي عرض.',
          ]
        : [
            'Obtain explicit delegation approval from advertisers, designers, and creators across Posts, Business Spaces, Voice Rooms, and Live Broadcasts.',
            'Build and publish custom service packages on the public Agency Offers Page (/ad-agency/offers) and manage incoming Client Requests cleanly.',
            'Manage multi-role agency teams (designers & creators collaborate without leaving their Creator Family) and review Rising Creator digital store approval requests.',
            'Coordinate voluntary Celebrity Video-Ad collaborations (eligible creators: 10,000+ followers, 100h live, 100h video views) while respecting every host’s right to accept or decline any brief.',
          ],
      termsAndConditions: ar
        ? [
            `نسبة ${effectiveAdPct}% هي عمولة إضافية تدفعها منصة فامو نفسها من أسعار الترويج والنشر عبر نظام التفويض وبطاقات الترويج — وليست سقف دخل الوكالة.`,
            `عند استقطاب عميل إعلاني جديد يحصل الشريك على عمولة إضافية بنسبة ${c.adAgencyNewClientReferralPct}% تدفعها المنصة لمدة ${c.adAgencyNewClientWindowDays} يوماً.`,
            'أسعار التصميم وبيع المنتجات الرقمية والمساحات الإعلانية الجاهزة يحددها المصمم عضو الوكالة بحرية، وتحدد الوكالة نسبتها الخاصة أثناء التفويض للمصمم حسب كل حملة أو إعلان.',
            'تتمتع الوكالة بحرية كاملة في تحديد سعر الإعلان المفوّض للمشاهير والمؤثرين والمذيعين حسب الاتفاق المباشر مع مقدم المحتوى أو المذيع، ويمكن للمذيع تعديل حده الأدنى في أي وقت مع إشعار الوكالة.',
            'يحق للمعلن إلغاء التفويض أو استرداد الرصيد غير المنفق من بطاقة الترويج في أي وقت.',
            'لا يجوز تشغيل إعلانات تتعلق بالمحتوى المحظور أو الاحتيال المالي أو المنتجات غير المرخصة.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
          ]
        : [
            `The ${effectiveAdPct}% rate is an extra commission paid directly by FAMO itself on promotion & publishing spend via delegations and Promo Cards—not a cap on total agency revenue.`,
            `New-advertiser referrals earn an additional ${c.adAgencyNewClientReferralPct}% paid by FAMO for ${c.adAgencyNewClientWindowDays} days.`,
            'Designers affiliated with the agency freely set prices for creative design, digital products, and ready-made ad spaces; the agency sets its own commission/split rate during delegation per campaign or ad.',
            'The agency has full freedom to set and negotiate delegated ad campaign prices for celebrities, influencers, and broadcasters directly with the content creator or host, and creators may adjust their minimum price/duration anytime (notifying the agency).',
            'Advertisers may revoke delegation or refund unspent Promo Card balances at any time.',
            'Campaigns promoting prohibited content, financial scams, or unlicensed products are strictly banned.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
          ],
      prohibitedActions: commonCompliance,
      requiredDocuments: commonDocs,
    };
  }

  if (partnerType === PARTNER_OFFER_TYPES.HYBRID) {
    const netPoolPct = Math.max(0, 100 - c.sponsorshipPlatformFeePct);
    const exampleGross = 10000;
    const exampleFee = Math.floor((exampleGross * c.sponsorshipPlatformFeePct) / 100);
    const exampleNet = exampleGross - exampleFee;
    const exampleAgency20 = Math.floor((exampleNet * 20) / 100);
    const exampleCreator80 = exampleNet - exampleAgency20;

    return {
      ...meta,
      subtitle: ar
        ? 'دليل السياسات والعمولات الشامل للوكالات الشاملة (إدارة المبدعين + الإعلانات + الرعايات)'
        : 'Complete policy & commission brochure for Full-Service Agencies (Creators + Ads + Sponsorships)',
      summary: ar
        ? 'أعلى فئة تشغيلية للوكالات في فامو: تجمع بين إدارة المضيفين والعائلات وصنّاع المحتوى، وبين إدارة الحملات الإعلانية وبطاقات الترويج بعمولة مباشرة من المنصة، إضافة إلى حرية تسعير التصميم والمنتجات الرقمية والمساحات الجاهزة وتنظيم صفقات وإعلانات المشاهير والمذيعين بالاتفاق المباشر.'
        : 'FAMO’s top-tier agency classification combining Creator & Family Management, Certified Advertising Campaigns (with platform-paid commissions), full pricing freedom for design/digital products/ready-made spaces, and direct influencer/broadcaster sponsorship deals.',
      commissionHighlights: [
        {
          label: ar ? 'عمولة المبدعين / الجواهر' : 'Creator Gem Commission',
          value: `${c.leaderCommissionPct}%`,
          detail: ar ? `بالإضافة لإحالات ${effectiveRefPct}% (${c.creatorReferralWindowDays} يوماً)` : `Plus ${effectiveRefPct}% referral (${c.creatorReferralWindowDays}d)`,
          isCustom: customRefPct !== null,
        },
        {
          label: ar ? 'عمولة الحملات الإعلانية' : 'Ad Campaign Commission',
          value: `${effectiveAdPct}%`,
          detail: ar ? `عملاء جدد: ${c.adAgencyNewClientReferralPct}%` : `New clients: ${c.adAgencyNewClientReferralPct}%`,
          isCustom: customAdPct !== null,
        },
        {
          label: ar ? 'صفقات رعاية المشاهير (Escrow)' : 'Influencer Sponsorship Deals (Escrow)',
          value: ar ? `حتى ${c.sponsorshipMaxAgencySplitPct}% من الصافي` : `Up to ${c.sponsorshipMaxAgencySplitPct}% of Net`,
          detail: ar
            ? `تُخصم ${c.sponsorshipPlatformFeePct}% رسوم ضمان للمنصة، والباقي ${netPoolPct}% يُقسَّم بالاتفاق (حد أدنى ${c.sponsorshipMinBudgetCoins.toLocaleString('en-US')} عملة)`
            : `${c.sponsorshipPlatformFeePct}% platform escrow fee deducted first; remaining ${netPoolPct}% split by agreement (min ${c.sponsorshipMinBudgetCoins.toLocaleString('en-US')} Coins)`,
          isCustom: false,
        },
      ],
      tables: [
        {
          title: ar ? 'ملخص المسارات المفعّلة للوكالة الشاملة' : 'Full-Service Agency Enabled Revenue Tracks',
          columns: ar ? ['المسار', 'النسبة / القيمة', 'ملاحظات التشغيل'] : ['Track', 'Rate / Cap', 'Operational Note'],
          rows: [
            [ar ? 'إدارة المضيفين والجواهر' : 'Host / Creator Gems', `${c.leaderCommissionPct}%`, ar ? 'وفق دورات السحب الشهرية' : 'Per monthly payout cycles'],
            [ar ? 'إحالات المستخدمين والشحن' : 'Creator & Recharge Referrals', `${effectiveRefPct}%`, ar ? `نافذة ${c.creatorReferralWindowDays} يوماً` : `${c.creatorReferralWindowDays}-day attribution`],
            [ar ? 'إدارة الإعلانات وبطاقات الترويج' : 'Ads & Promo Cards', `${effectiveAdPct}%`, ar ? 'تفويض صريح من العميل' : 'Requires client delegation'],
            [
              ar ? 'صفقات رعاية المشاهير (Escrow)' : 'Influencer Sponsorships (Escrow)',
              ar ? `حتى ${c.sponsorshipMaxAgencySplitPct}% من الصافي` : `Up to ${c.sponsorshipMaxAgencySplitPct}% of net`,
              ar
                ? `تُخصم ${c.sponsorshipPlatformFeePct}% رسوم ضمان للمنصة، ويُقسَّم ${netPoolPct}% بين الوكالة والمذيع بالاتفاق (حد أدنى ${c.sponsorshipMinBudgetCoins.toLocaleString('en-US')} عملة)`
                : `${c.sponsorshipPlatformFeePct}% platform escrow fee, remaining ${netPoolPct}% split by agreement (min ${c.sponsorshipMinBudgetCoins.toLocaleString('en-US')} Coins)`,
            ],
          ],
        },
      ],
      responsibilities: ar
        ? [
            'تعيين مسؤولين مؤهلين لكل مسار (مسؤول مبدعين ومسؤول إعلانات) وإدارة كل نشاط عبر تبويبه المستقل داخل لوحة الوكالة الشاملة.',
            'إدارة العقود والتفويضات وباقات العروض العامة (/ad-agency/offers) وتعاون المشاهير بشفافية تامة دون تضارب مصالح بين المعلنين والمضيفين.',
            'الحفاظ على معايير الجودة والالتزام الكامل بجميع سياسات المبدعين والإعلانات والشحن في فامو.',
            'تقديم تقارير أداء شهرية ومساعدة العلامات التجارية على بناء حملات عالية العائد.',
          ]
        : [
            'Assign dedicated leads for each track and manage Creator Family, Advertising Agency, and (if merged) Recharge Agency inside separate top-level workspace tabs.',
            'Manage sponsorships, delegations, public Agency Offer Packages (/ad-agency/offers), and celebrity briefs transparently without conflicts of interest.',
            'Maintain strict adherence to Creator Management, Advertising, and Recharge policies.',
            'Deliver monthly performance reports and help brands execute high-ROI campaigns.',
          ],
      termsAndConditions: ar
        ? [
            'تُطبّق جميع شروط وكالة المبدعين ووكالة الإعلانات معاً على الوكالة الشاملة (السحب الذاتي المباشر من يوم 1 إلى 7، طلب واحد لكل دورة، فئات جواهر ثابتة مع الاحتفاظ بباقي الجواهر، وحد أدنى حسب وسيلة السحب، مع حرية تسعير التصميم والمنتجات الرقمية والمساحات الجاهزة وإعلانات المشاهير).',
            `في صفقات رعاية المشاهير المؤمّنة بالضمان (Escrow، بحد أدنى ${c.sponsorshipMinBudgetCoins.toLocaleString('en-US')} عملة): تُخصم أولاً رسوم المنصة (${c.sponsorshipPlatformFeePct}%) مقابل الوساطة وحماية المبلغ، ثم يُقسَّم الصافي (${netPoolPct}%) بين الوكالة والمذيع/المبدع حسب الاتفاق بينهما بسقف أقصى ${c.sponsorshipMaxAgencySplitPct}% للوكالة لحماية حقوق المذيعين. مثال لصفقة بقيمة ${exampleGross.toLocaleString('en-US')} عملة ($${(exampleGross / c.coinsPerUsd).toFixed(0)}): رسوم المنصة ${exampleFee.toLocaleString('en-US')} عملة، والصافي ${exampleNet.toLocaleString('en-US')} عملة — وعند اتفاق 20% للوكالة تحصل الوكالة على ${exampleAgency20.toLocaleString('en-US')} عملة والمذيع على ${exampleCreator80.toLocaleString('en-US')} عملة.`,
            'يمكن للإدارة مراجعة النسب المخصصة كل ربع سنة حسب حجم النشاط وجودة الامتثال.',
            'في حالة مخالفة أحد المسارين يمكن تقييده مؤقتاً أو سحب الصلاحية مع إشعار مسبق.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
          ]
        : [
            'All Creator Management and Advertising Agency terms apply concurrently (direct self-withdrawal days 1–7, 1 request per cycle, fixed gem tiers keeping remaining gems, method-driven minimum, plus full pricing freedom for design/digital products/ready-made spaces and influencer ads).',
            `For Escrow-protected influencer sponsorship deals (minimum ${c.sponsorshipMinBudgetCoins.toLocaleString('en-US')} Coins): FAMO deducts a ${c.sponsorshipPlatformFeePct}% escrow fee first, then the remaining ${netPoolPct}% net pool is split between the agency and creator/broadcaster by mutual agreement (agency share capped at ${c.sponsorshipMaxAgencySplitPct}% of net to protect creators). Example for a ${exampleGross.toLocaleString('en-US')}-Coin ($${(exampleGross / c.coinsPerUsd).toFixed(0)}) deal: ${exampleFee.toLocaleString('en-US')} Coins platform fee, ${exampleNet.toLocaleString('en-US')} Coins net pool — at a 20% agreed split, the agency earns ${exampleAgency20.toLocaleString('en-US')} Coins and the creator receives ${exampleCreator80.toLocaleString('en-US')} Coins.`,
            'Custom rate overrides are reviewed quarterly based on volume and compliance score.',
            'Violations on one track may lead to temporary restriction of that track with prior notice.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
          ],
      prohibitedActions: commonCompliance,
      requiredDocuments: commonDocs,
    };
  }

  if (partnerType === PARTNER_OFFER_TYPES.RECHARGE_AGENT) {
    return {
      ...meta,
      subtitle: ar
        ? 'دليل السياسات وشرائح البونص الرسمية لوكلاء الشحن المعتمدين في فامو'
        : 'Official policy & wholesale bonus tiers for Certified FAMO Recharge Agents',
      summary: ar
        ? 'يعمل وكيل الشحن الرسمي كوسيط سيولة معتمد يوفّر للمستخدمين طرق الدفع المحلية الموثوقة لشحن العملات داخل التطبيق مقابل شرائح بونص جملة تصاعدية مع حماية كاملة عبر نظام الضمان (Escrow).'
        : 'Official Recharge Agents act as trusted local liquidity partners, enabling users to purchase Coins using local payment methods while earning tiered wholesale bonus Coins backed by Escrow protection.',
      commissionHighlights: [
        {
          label: ar ? 'بونص الشحن بالجملة' : 'Wholesale Bonus Range',
          value: `${c.rechargeBulkTiers[0]?.bonus_percent ?? 10}% – ${c.rechargeBulkTiers[c.rechargeBulkTiers.length - 1]?.bonus_percent ?? 25}%`,
          detail: ar ? 'تصاعدي حسب حجم الدفعة بالدولار' : 'Scales with USD wholesale purchase tier',
          isCustom: false,
        },
        {
          label: ar ? 'سعر الصرف المرجعي' : 'Base Exchange Rate',
          value: ar
            ? `${c.coinsPerUsd.toLocaleString('en-US')} عملة = 1 دولار`
            : `${c.coinsPerUsd.toLocaleString('en-US')} Coins = $1`,
          detail: ar ? 'قبل احتساب بونص الشريحة' : 'Before wholesale bonus Coins',
          isCustom: false,
        },
        {
          label: ar ? 'حماية العمليات' : 'Order Protection',
          value: ar ? 'نظام الضمان Escrow' : 'Escrow Protected',
          detail: ar ? 'تجميد تلقائي للعملات حتى تأكيد الاستلام' : 'Coins held securely until confirmed',
          isCustom: false,
        },
      ],
      tables: [
        {
          title: ar ? 'شرائح الشراء بالجملة والبونص لوكلاء الشحن' : 'Recharge Agent Wholesale Bonus Tiers',
          columns: ar ? ['قيمة الدفعة (USD)', 'العملات الأساسية', 'البونص المجاني', 'نسبة البونص'] : ['Tier (USD)', 'Base Coins', 'Bonus Coins', 'Bonus %'],
          rows: c.rechargeBulkTiers.map((tier) => [
            tier.max_usd != null
              ? `$${num(tier.min_usd, 0).toLocaleString('en-US')} – $${num(tier.max_usd, 0).toLocaleString('en-US')}`
              : `$${num(tier.min_usd, 0).toLocaleString('en-US')}+`,
            num(tier.base_coins, 0).toLocaleString('en-US'),
            `+${num(tier.bonus_coins, 0).toLocaleString('en-US')}`,
            `${num(tier.bonus_percent, 0)}%`,
          ]),
        },
      ],
      responsibilities: ar
        ? [
            'توفير وسائل دفع محلية واضحة وموثوقة مع تحديث حالة التوفر بخطوة تأكيد (متاح الآن / بعيد قريباً / غير متصل).',
            'تنفيذ طلبات الشحن والرد على العملاء بسرعة، واستقبال كشوف السحب الشهرية المجمّعة ورفع إيصالات الدفع للمراجعة.',
            'الالتزام الكامل بأسعار التحويل والعملات الرسمية ومراجعة سجل المحفظة التفصيلي (شحن مباشر، تعويض سحب أرباح، عمولات، وتحويلات عملاء).',
            'الاحتفاظ بإيصالات التحويل المالية للرد على أي استفسار أو نزاع داخل المنصة.',
          ]
        : [
            'Offer reliable local payment methods and maintain live availability with 2-step confirmation (Active / Away / Offline).',
            'Fulfill Coin orders promptly, process consolidated monthly creator payout manifests, and upload verified payment receipts.',
            'Respect official pricing and track the detailed Activity Ledger (direct top-ups, payout compensations, commissions, client transfers, and escrow releases).',
            'Retain payment receipts to quickly resolve any verification or dispute inquiries.',
          ],
      termsAndConditions: ar
        ? [
            'لا تُمنح صلاحية وكيل الشحن الرسمي إلا بعد اجتياز التحقق من الهوية (KYC) ومراجعة الإدارة.',
            'تخضع جميع الطلبات لتأكيد الإيصال وحجز الرصيد عبر نظام الضمان (Escrow).',
            'عند صرف أرباح المستخدمين عبر كشف السحب المجمّع، يُعوَّض وكيل الشحن تلقائياً بالعملات حسب أسعار الجملة (1,000 عملة/دولار + 5% للدفعات أقل من $1,000، ومن 10% إلى 25% مطابقة لشرائح الجملة من $1,000 فأكثر) مع عرض قيمة التعويض في كل خطوة.',
            'يحق للإدارة إيقاف أو سحب شارة الوكيل فوراً عند ثبوت تأخير متكرر أو شكاوى احتيال.',
            'الرصيد المشترى بالجملة غير قابل للاسترداد النقدي بعد استخدام جزء منه، إلا في حالات استثنائية مثل إغلاق الوكالة أو إيقافها وتُسوّى وفق مراجعة الإدارة.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
          ]
        : [
            'Official Recharge Agent status requires passing identity verification (KYC) and admin approval.',
            'Orders are safeguarded via Escrow coin holds pending verified payment receipt.',
            'When fulfilling consolidated monthly creator payout manifests, Recharge Agents receive automatic wholesale Coin compensation (1,000 Coins/$1 + 5% bonus below $1,000, scaling 10%–25% for $1,000+ matching bulk tiers), displayed transparently at every step.',
            'Administration may immediately suspend or revoke agent status for repeated delays or fraud complaints.',
            'Wholesale balances are non-refundable once partially disbursed, except in exceptional cases such as agency closure or suspension subject to Administration review.',
            commonUpgradeMergeTerm,
            commonSecurityDepositTerm,
          ],
      prohibitedActions: [
        ...commonCompliance,
        ...(ar
          ? ['يُمنع منعاً باتاً التحويل إلى حسابات غير مطابقة لاسم الوكيل أو طلب كلمات مرور المستخدمين.']
          : ['Never transfer funds through unverified third-party accounts or ask users for account passwords.']),
      ],
      requiredDocuments: commonDocs,
    };
  }

  // REGIONAL_DIVISION
  const cb = c.divisionCompetitionBonuses;
  const minCompPct = Math.min(cb.daily_pct, cb.weekly_pct, cb.monthly_pct, cb.yearly_seasonal_pct, cb.pk_live_pct, cb.arcade_templates_pct);
  const maxCompPct = Math.max(cb.daily_pct, cb.weekly_pct, cb.monthly_pct, cb.yearly_seasonal_pct, cb.pk_live_pct, cb.arcade_templates_pct);
  const exMonthlyPrize = 20000;
  const exMonthlyPctBonus = Math.floor((exMonthlyPrize * cb.monthly_pct) / 100);
  const exMonthlyTotal = exMonthlyPctBonus + cb.monthly_podium_bonus_coins;

  return {
    ...meta,
    subtitle: ar
      ? 'دليل السياسات والعمولات ومكافآت المسابقات الرسمية للإدارات الإقليمية الفرعية'
      : 'Official policy, override commissions & competition win bonus brochure for Regional Sub-Administrations',
    summary: ar
      ? 'تمثل الإدارة الإقليمية الفرعية الذراع التوسعية الرسمية لمنصة فامو في دولة أو مجموعة دول محددة، وتحقق مصدرَي عائد قويَين: (1) عمولات إشرافية مستمرة من نشاط الوكالات والإعلانات ووكلاء الشحن التابعين لها، و(2) مكافآت فوز تلقائية إضافية تدفعها منصة فامو نفسها دون أي خصم من جائزة الفائز كلما حققت أي عائلة أو وكالة أو مبدع تابع للإدارة فوزاً أو صدارة في أي مسابقة أو فعالية أو تقييم. كما يمتلك المدير الإقليمي صلاحية تحويل أو بيع عملاته المكتسبة مباشرة بدون رسوم تحويل (0%) إلى محفظة أي وكيل شحن معتمد أو إلى محفظة أي مستخدم مباشرة من بوابة الإدارة الإقليمية.'
      : 'Regional Sub-Administrations serve as FAMO’s official regional expansion arm across designated countries—earning from two strong revenue pillars: (1) recurring override commissions from supervised agencies, ads, and recharge agents, and (2) automatic extra competition & evaluation bonuses paid directly by FAMO (with zero deduction from the winner’s prize) whenever an affiliated family, agency, or creator wins or reaches the podium. Regional Directors also hold direct Coin transfer/sale authorization (0% platform transfer fee) from their Regional Division Portal straight into any Certified Recharge Agent’s inventory wallet or directly into any user’s wallet.',
    commissionHighlights: [
      {
        label: ar ? 'عمولة الوكالات والإعلانات الإقليمية' : 'Regional Family & Ad Override',
        value: `${effectiveDivFamPct}%`,
        detail: ar ? 'من نشاط الوكالات والعائلات التابعة للإدارة' : 'On supervised family & ad agency activity',
        isCustom: customDivFamPct !== null,
      },
      {
        label: ar ? 'عمولة حجم الشحن الإقليمي' : 'Regional Recharge Volume Override',
        value: `${effectiveDivRechPct}%`,
        detail: ar ? 'من حجم عمليات وكلاء الشحن المرتبطين بالإدارة' : 'On linked recharge agent volume',
        isCustom: customDivRechPct !== null,
      },
      {
        label: ar ? 'مكافآت الفوز بالمسابقات والفعاليات' : 'Competition & Event Win Bonuses',
        value: `${minCompPct}% – ${maxCompPct}%`,
        detail: ar
          ? `لكل فائز من الإدارة في المراكز الـ 3 الأولى + مكافأة صدارة ثابتة كاملة حتى ${cb.yearly_seasonal_podium_bonus_coins.toLocaleString('en-US')} عملة`
          : `Per affiliated Top-3 winner + full fixed podium bonus up to ${cb.yearly_seasonal_podium_bonus_coins.toLocaleString('en-US')} Coins`,
        isCustom: false,
      },
      {
        label: ar ? 'تسييل وبيع العملات المباشر' : 'Direct Coin Transfer & Sale',
        value: ar ? '0% رسوم' : '0% Fee',
        detail: ar
          ? 'تحويل مباشر من البوابة لمحفظة وكيل شحن أو لمحفظة أي مستخدم'
          : 'Direct transfer from portal to any Recharge Agent or user wallet',
        isCustom: false,
      },
    ],
    tables: [
      {
        title: ar ? 'أولاً: هيكل العمولات الإشرافية المستمرة للإدارة الإقليمية' : '1. Recurring Regional Division Override Structure',
        columns: ar ? ['مصدر العائد', 'النسبة الافتراضية / المخصصة', 'النطاق'] : ['Revenue Source', 'Default / Custom Rate', 'Scope'],
        rows: [
          [
            ar ? 'وكالات المبدعين والإعلانات' : 'Creator & Ad Agencies',
            `${effectiveDivFamPct}%`,
            ar ? 'جميع الوكالات المسندة للإدارة الإقليمية' : 'All agencies assigned to division',
          ],
          [
            ar ? 'وكلاء الشحن المحليون' : 'Local Recharge Agents',
            `${effectiveDivRechPct}%`,
            ar ? 'جميع وكلاء الشحن المسندين للإدارة الإقليمية' : 'All recharge agents assigned to division',
          ],
        ],
      },
      {
        title: ar ? 'ثانياً: مكافآت المسابقات والتقييمات والفعاليات (مفصّلة لكل مسابقة)' : '2. Competition & Event Win Bonus Schedule (Per Event)',
        columns: ar
          ? ['المسابقة / الفعالية', 'نسبة مكافأة الإدارة', 'مكافأة الصدارة الثابتة (تُصرف كاملة فوق النسبة)']
          : ['Competition / Event', 'Division Bonus Rate', 'Fixed Podium Bonus (Paid in Full on Top of %)'],
        rows: [
          [
            ar ? 'البطولة السنوية والفعاليات الموسمية الكبرى' : 'Yearly Championship & Major Seasonal Events',
            `${cb.yearly_seasonal_pct}%`,
            ar
              ? `+ ${cb.yearly_seasonal_podium_bonus_coins.toLocaleString('en-US')} عملة كاملة لكل فائز من الإدارة في المراكز الـ 3 الأولى`
              : `+ ${cb.yearly_seasonal_podium_bonus_coins.toLocaleString('en-US')} Coins in full per affiliated Top-3 winner`,
          ],
          [
            ar ? 'البطولة الشهرية الكبرى والتصنيف الشهري' : 'Monthly Championship & Monthly Rankings',
            `${cb.monthly_pct}%`,
            ar
              ? `+ ${cb.monthly_podium_bonus_coins.toLocaleString('en-US')} عملة كاملة لكل فائز من الإدارة في المراكز الـ 3 الأولى`
              : `+ ${cb.monthly_podium_bonus_coins.toLocaleString('en-US')} Coins in full per affiliated Top-3 winner`,
          ],
          [
            ar ? 'البطولة الأسبوعية للمبدعين والهدايا' : 'Weekly Creator & Gift Championship',
            `${cb.weekly_pct}%`,
            ar
              ? `+ ${cb.weekly_podium_bonus_coins.toLocaleString('en-US')} عملة كاملة لكل فائز من الإدارة في المراكز الـ 3 الأولى`
              : `+ ${cb.weekly_podium_bonus_coins.toLocaleString('en-US')} Coins in full per affiliated Top-3 winner`,
          ],
          [
            ar ? 'مسابقات الفرق وتحديات PK والبث والغرف' : 'Team PK, Live Broadcast & Voice Room Challenges',
            `${cb.pk_live_pct}%`,
            ar
              ? `+ ${cb.pk_live_podium_bonus_coins.toLocaleString('en-US')} عملة كاملة لكل فائز من الإدارة في المراكز الأولى`
              : `+ ${cb.pk_live_podium_bonus_coins.toLocaleString('en-US')} Coins in full per affiliated podium winner`,
          ],
          [
            ar ? 'مسابقات الأركيد وقوالب الفيديو الشهرية' : 'Arcade & Monthly Video Template Contests',
            `${cb.arcade_templates_pct}%`,
            ar
              ? 'تُضاف تلقائياً لكل فائز من أعضاء الإدارة'
              : 'Auto-credited per winning affiliated member',
          ],
          [
            ar ? 'البطولات والتقييمات اليومية' : 'Daily Championships & Evaluations',
            `${cb.daily_pct}%`,
            ar
              ? `+ ${cb.daily_podium_bonus_coins.toLocaleString('en-US')} عملة كاملة عند تحقيق المركز الأول اليومي`
              : `+ ${cb.daily_podium_bonus_coins.toLocaleString('en-US')} Coins in full for daily #1 win`,
          ],
        ],
      },
    ],
    responsibilities: ar
      ? [
          'قيادة خطة التوسع المحلي وإرسال دعوات استقطاب أو ترقية/دمج مباشرة (#ID) لوكالات المبدعين ووكلاء الإعلانات ووكلاء الشحن داخل النطاق الجغرافي.',
          'بناء فريق إشراف إقليمي (حتى 12 مساعداً بصلاحيات يحددها المدير الإقليمي بنفسه) ومراقبة مؤشرات أداء العائلات والوكالات التابعة.',
          'مراجعة إيصالات الدفع لطلبات السحب المنفذة عبر وكلاء الشحن التابعين للإدارة قبل الاعتماد النهائي من الإدارة العليا.',
          'تطبيق الحظر المؤقت الوقائي (5 إلى 60 دقيقة) على المستخدمين أو الغرف أو البث التابع للإدارة فقط مع إشعار تلقائي للإدارة العليا للمراجعة.',
          'تحفيز العائلات والوكالات والمبدعين على المشاركة الفعّالة في المسابقات اليومية والأسبوعية والشهرية والموسمية لتحقيق مراكز متقدمة ومكافآت مستمرة.',
        ]
      : [
          'Lead local expansion by sending direct recruitment and Upgrade/Merge (#ID) invites for creator agencies, ad agencies, and recharge agents in the assigned region.',
          'Build a regional staff team (up to 12 assistants with director-managed permissions) and track KPIs across supervised families and agencies.',
          'Pre-review payment proof receipts submitted by affiliated recharge agents before HQ Administration finalization.',
          'Exercise temporary regional moderation (5–60 min suspensions) for users, Voice Rooms, or Live Streams strictly inside the division, triggering an instant HQ Admin alert for final review.',
          'Coach affiliated families, agencies, and creators to compete actively in daily, weekly, monthly, and seasonal championships.',
        ],
    termsAndConditions: ar
      ? [
          'النطاق الجغرافي والحصريات (إن وجدت) تُحدد كتابياً في الشروط المخصصة لكل عرض.',
          'محفظة أرباح الإدارة الإقليمية مفصولة تماماً عن المحفظة الشخصية للمدير وعن رصيد الجواهر الشخصي.',
          `تُحتسب العمولات الإشرافية آلياً (${effectiveDivFamPct}% وكالات/إعلانات و${effectiveDivRechPct}% شحن) وقابلة للمراجعة الإدارية عند أي عمليات استرداد.`,
          `جميع مكافآت المسابقات والفعاليات (${minCompPct}% – ${maxCompPct}% + مكافآت الصدارة) تدفعها منصة فامو مباشرة كمكافأة إضافية للإدارة الإقليمية دون أي خصم من جائزة الفائز، وتُضاف تلقائياً إلى سجل أرباح البوابة الإقليمية.`,
          'آلية استحقاق المراكز الـ 3 الأولى: لا يُشترط أن تكون المراكز الثلاثة كلها من نفس الإدارة؛ بل تستحق الإدارة المكافأة عن كل فائز فردي تابع لها يحقق أي مركز من المراكز الـ 3 الأولى (الأول أو الثاني أو الثالث). وإذا حقق فائزان أو ثلاثة من نفس الإدارة المراكز الأولى، تُصرف مكافأة مستقلة عن كل فائز.',
          `مكافأة الصدارة الثابتة تُصرف كاملة فوق النسبة المئوية (وليست مضروبة فيها): مثال لبطولة شهرية بجائزة فائز قدرها ${exMonthlyPrize.toLocaleString('en-US')} عملة — تحصل الإدارة على ${cb.monthly_pct}% (${exMonthlyPctBonus.toLocaleString('en-US')} عملة) بالإضافة إلى مكافأة الصدارة الثابتة كاملة (${cb.monthly_podium_bonus_coins.toLocaleString('en-US')} عملة) بإجمالي ${exMonthlyTotal.toLocaleString('en-US')} عملة، دون أي خصم من جائزة الفائز.`,
          'صلاحية صرف وبيع العملات المباشر (0% رسوم تحويل) + السحب النقدي الشهري: يحق للمدير الإقليمي تحويل أو بيع عملات الإدارة بأسعار الجملة لوكلاء الشحن المعتمدين (ويُعرض وكلاء إدارته أولاً) أو بسعر المستخدم النهائي لمحفظة أي مستخدم عبر (#ID)، أو تقديم طلب سحب نقدي شهري من محفظة الإدارة.',
          commonSecurityDepositTerm,
          'لا تمنح الإدارة الإقليمية حق تمثيل فامو قانونياً أو توقيع عقود خارجية دون تفويض خطي مسبق.',
          'تحتفظ الإدارة العليا بصلاحية تقييم الأداء ربع السنوي وإعادة هيكلة النطاق الجغرافي عند ضعف النتائج.',
        ]
      : [
          'Territory scope and any exclusivity are defined explicitly in the offer’s custom terms.',
          'The Regional Division earnings wallet is strictly separated from the Director’s personal Coin wallet and personal Gems balance.',
          `Override commissions (${effectiveDivFamPct}% agencies/ads, ${effectiveDivRechPct}% recharge) are tracked automatically and subject to reversal on refunds.`,
          `All competition & event win bonuses (${minCompPct}% – ${maxCompPct}% + podium Coins) are paid directly by FAMO as an extra incentive with zero deduction from the winner’s prize, and appear automatically in the Regional Division Portal ledger.`,
          'Top-3 podium eligibility (per individual winner): all 3 ranks do NOT need to belong to the same division. The division earns a bonus for each affiliated family, agency, or creator who finishes in ANY Top-3 rank (#1, #2, or #3) — and if 2 or 3 winners belong to the same division, a separate bonus is paid for each winner.',
          `Full fixed podium bonus on top of percentage (NOT multiplied): e.g., for a Monthly Championship winner prize of ${exMonthlyPrize.toLocaleString('en-US')} Coins, the division earns ${cb.monthly_pct}% (${exMonthlyPctBonus.toLocaleString('en-US')} Coins) PLUS the full fixed podium bonus (${cb.monthly_podium_bonus_coins.toLocaleString('en-US')} Coins) = ${exMonthlyTotal.toLocaleString('en-US')} Coins total, with zero deduction from the winner’s prize.`,
          'Direct Coin transfer & liquidation right (0% fee) + Monthly Cashout: Regional Directors may transfer/sell division Coins at wholesale pricing to Certified Recharge Agents (division agents prioritized first), at standard user pricing to any user wallet by #profile_id, or submit a monthly cashout request from the division wallet.',
          commonSecurityDepositTerm,
          'Regional divisions may not bind FAMO legally or sign external contracts without prior written authorization.',
          'HQ conducts quarterly performance reviews and may adjust territory assignments if targets are missed.',
        ],
    prohibitedActions: [
      ...commonCompliance,
      ...(ar
        ? ['يُمنع إنشاء وكالات صورية تحت الإدارة الإقليمية لتضخيم العمولات الإشرافية أو تجاوز الصلاحيات الممنوحة.']
        : ['Creating shell agencies to inflate override earnings or exceeding granted administrative authority is prohibited.']),
    ],
      requiredDocuments: [
        ...(ar
          ? [
              { key: 'id_front', label: 'صورة الهوية أو جواز السفر للمدير الإقليمي (أمامي)', required: true },
              { key: 'id_selfie', label: 'صورة سيلفي مباشرة مع الهوية (عبر كاميرا فامو المباشرة)', required: true },
              { key: 'business_proof', label: 'سجل تجاري / كيان قانوني في الدولة المستهدفة', required: false },
              { key: 'supporting', label: 'خطة التوسع أو سابقة الأعمال في إدارة الفرق والوكالات', required: false },
            ]
          : [
              { key: 'id_front', label: 'Regional Director ID or Passport (Front Side)', required: true },
              { key: 'id_selfie', label: 'Live Selfie Holding ID (captured via FAMO Live Camera)', required: true },
              { key: 'business_proof', label: 'Company Registration / Legal Entity in Target Region', required: false },
              { key: 'supporting', label: 'Expansion Plan / Track Record Managing Agencies', required: false },
            ]),
      ],
  };
}

export function buildOfferInviteMessage({
  partnerType,
  offerTitle,
  inviteUrl,
  locale = 'en',
  liveConfig = {},
  customTerms = {},
  recipientName = '',
  expiresDays = 30,
  offerMode = 'new',
}) {
  const ar = locale === 'ar';
  const both = locale === 'both';
  const isUpgrade = String(offerMode || 'new') === 'upgrade';
  const specAr = getPartnerPolicySpec(partnerType, { locale: 'ar', liveConfig, customTerms });
  const specEn = getPartnerPolicySpec(partnerType, { locale: 'en', liveConfig, customTerms });

  const arBlock = [
    `مرحباً ${recipientName || 'شريكنا العزيز'}،`,
    '',
    isUpgrade
      ? `يسر إدارة منصة فامو (FAMO) إرسال طلب ترقية / دمج شراكة: ${offerTitle || specAr.label}`
      : `يسر إدارة منصة فامو (FAMO) إرسال: ${offerTitle || specAr.label}`,
    '',
    'أبرز المزايا والنسب المعتمدة:',
    ...specAr.commissionHighlights.map((h) => `• ${h.label}: ${h.value} (${h.detail})`),
    '',
    isUpgrade
      ? 'هويتك موثّقة مسبقاً — لا حاجة لإعادة رفع الهوية أو السيلفي. يرجى فتح الرابط التالي لاستكمال تفاصيل النشاط المضاف فقط وإرساله للاعتماد:'
      : 'يرجى فتح الرابط الخاص التالي للاطلاع على كامل السياسات والشروط، ثم تعبئة نموذج البيانات وإرفاق مستندات التوثيق وإعادة الإرسال للمراجعة والاعتماد:',
    inviteUrl,
    '',
    `هذا العرض صالح لمدة ${expiresDays} يوماً.`,
  ].join('\n');

  const enBlock = [
    `Hello ${recipientName || 'Partner'},`,
    '',
    isUpgrade
      ? `FAMO Administration is pleased to send you a Partner Upgrade / Merge Offer: ${offerTitle || specEn.label}`
      : `FAMO Administration is pleased to send you: ${offerTitle || specEn.label}`,
    '',
    'Key Commission Highlights:',
    ...specEn.commissionHighlights.map((h) => `• ${h.label}: ${h.value} (${h.detail})`),
    '',
    isUpgrade
      ? 'Your identity is already verified — no ID or selfie re-upload is required. Please open your private link below to provide the operational details for the added capability and submit for approval:'
      : 'Please open your private link below to review the full policies and terms, fill in your application data, attach verification documents, and submit for approval:',
    inviteUrl,
    '',
    `This offer is valid for ${expiresDays} days.`,
  ].join('\n');

  if (both) return `${arBlock}\n\n——————————\n\n${enBlock}`;
  return ar ? arBlock : enBlock;
}

export async function adminMergeAgencies({
  sourceAgencyId,
  targetAgencyId,
  upgradeToHybrid = true,
  includeSourceOwnerAsMember = true,
  reason = '',
}) {
  const { data, error } = await supabase.rpc('admin_merge_agencies', {
    p_source_agency_id: sourceAgencyId,
    p_target_agency_id: targetAgencyId,
    p_upgrade_to_hybrid: Boolean(upgradeToHybrid),
    p_include_source_owner_as_member: Boolean(includeSourceOwnerAsMember),
    p_reason: reason?.trim() || null,
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'merge_failed');
  return data;
}

export async function lookupPartnerUpgradeProfile(profileId) {
  const pid = Number(String(profileId || '').replace(/[^0-9]/g, ''));
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error('invalid_profile_id');
  }
  const { data, error } = await supabase.rpc('lookup_partner_upgrade_profile', {
    p_profile_id: pid,
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'profile_not_found');
  return data;
}

export async function adminCreatePartnerOffer(payload) {
  const { data, error } = await supabase.rpc('admin_create_partner_offer', {
    p_payload: payload,
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'offer_create_failed');
  return data;
}

export async function adminListPartnerOffers({ status = 'all', partnerType = 'all' } = {}) {
  const { data, error } = await supabase.rpc('admin_list_partner_offers', {
    p_status: status || 'all',
    p_partner_type: partnerType || 'all',
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export const DEPOSIT_GATEWAY_FEES = {
  stripe_card: { pct: 0.034, fixedUsd: 0.3 },
  stripe_vipps_nok: { pct: 0.029, fixedUsd: 0.3 },
  paypal: { pct: 0.044, fixedUsd: 0.3 },
  vipps: { pct: 0.025, fixedUsd: 0.25 },
  bank_transfer: { pct: 0, fixedUsd: 0 },
};

export function computeDepositGatewayBreakdown(netUsd, method = 'stripe_card') {
  const cleanNet = Math.max(0, Number(netUsd) || 0);
  const feeSpec = DEPOSIT_GATEWAY_FEES[method] || DEPOSIT_GATEWAY_FEES.stripe_card;
  if (cleanNet <= 0) {
    return { netUsd: 0, feeUsd: 0, grossUsd: 0, method };
  }
  if (feeSpec.pct === 0 && feeSpec.fixedUsd === 0) {
    return {
      netUsd: Number(cleanNet.toFixed(2)),
      feeUsd: 0,
      grossUsd: Number(cleanNet.toFixed(2)),
      method,
    };
  }
  const grossUsd = Math.ceil(((cleanNet + feeSpec.fixedUsd) / (1 - feeSpec.pct)) * 100) / 100;
  const feeUsd = Math.max(0, Number((grossUsd - cleanNet).toFixed(2)));
  return {
    netUsd: Number(cleanNet.toFixed(2)),
    feeUsd,
    grossUsd: Number(grossUsd.toFixed(2)),
    method,
  };
}

export async function adminReviewPartnerOffer({
  offerId,
  decision,
  adminNote = '',
  autoProvision = true,
  requireDeposit = false,
  depositAmountUsd = null,
  depositDueDays = 14,
  depositNote = '',
}) {
  const { data, error } = await supabase.rpc('admin_review_partner_offer', {
    p_offer_id: offerId,
    p_decision: decision,
    p_admin_note: adminNote?.trim() || null,
    p_auto_provision: Boolean(autoProvision),
    p_require_deposit: Boolean(requireDeposit),
    p_deposit_amount_usd:
      requireDeposit && depositAmountUsd !== null && String(depositAmountUsd).trim() !== ''
        ? Number(depositAmountUsd)
        : null,
    p_deposit_due_days: Number(depositDueDays) || 14,
    p_deposit_note: depositNote?.trim() || null,
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'review_failed');
  return data;
}

export async function submitPartnerDepositBankProof({ token, proofPath, transferReference = '' }) {
  const { data, error } = await supabase.rpc('submit_partner_deposit_bank_proof', {
    p_token: String(token || '').trim(),
    p_proof_path: String(proofPath || '').trim(),
    p_transfer_reference: transferReference?.trim() || null,
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'submit_bank_proof_failed');
  return data;
}

export async function adminListPartnerDeposits({ status = 'all' } = {}) {
  const { data, error } = await supabase.rpc('admin_list_partner_deposits', {
    p_status: status || 'all',
  });
  if (error) throw error;
  return data || { deposits: [], summary: {} };
}

export async function adminManagePartnerDeposit({
  depositId,
  action,
  note = '',
  amountUsd = null,
  dueDays = null,
  reference = '',
}) {
  const { data, error } = await supabase.rpc('admin_manage_partner_deposit', {
    p_deposit_id: depositId,
    p_action: action,
    p_note: note?.trim() || null,
    p_amount_usd:
      amountUsd !== null && amountUsd !== undefined && String(amountUsd).trim() !== ''
        ? Number(amountUsd)
        : null,
    p_due_days:
      dueDays !== null && dueDays !== undefined && String(dueDays).trim() !== ''
        ? Number(dueDays)
        : null,
    p_reference: reference?.trim() || null,
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'deposit_action_failed');
  return data;
}

export async function getMyPartnerSecurityDeposits() {
  const { data, error } = await supabase.rpc('get_my_partner_security_deposits');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function getPartnerOfferByToken(token) {
  const { data, error } = await supabase.rpc('get_partner_offer_by_token', {
    p_token: String(token || '').trim(),
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'offer_load_failed');
  return data;
}

export async function submitPartnerOfferApplication({ token, applicantData, documentPaths }) {
  const { data, error } = await supabase.rpc('submit_partner_offer_application', {
    p_token: String(token || '').trim(),
    p_applicant_data: applicantData,
    p_document_paths: documentPaths,
  });
  if (error) throw error;
  if (data?.success === false) throw new Error(data.error || 'submit_failed');
  return data;
}

export async function uploadPartnerOfferDocument({ offerId, userId, file, docType = 'supporting' }) {
  if (!file) throw new Error('No file selected');
  const ext = ALLOWED_DOC_TYPES[file.type];
  if (!ext) {
    throw new Error('Unsupported format. Upload JPG, PNG, WebP, or PDF.');
  }
  if (file.size === 0 || file.size > MAX_DOC_BYTES) {
    throw new Error('File must be between 1 byte and 10 MB.');
  }
  const safeDoc = String(docType || 'supporting').replace(/[^a-z0-9_-]/gi, '_').slice(0, 40);
  const path = `partner-offers/${offerId}/${userId}/${Date.now()}_${safeDoc}.${ext}`;
  const { error } = await supabase.storage.from(PARTNER_DOCS_BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type,
  });
  if (error) throw error;
  return {
    path,
    doc_type: safeDoc,
    file_name: file.name || `${safeDoc}.${ext}`,
    mime_type: file.type,
    byte_size: file.size,
    uploaded_at: new Date().toISOString(),
  };
}

export async function createSignedOfferDocumentUrl(path, expiresIn = 3600) {
  if (!path) return null;
  const { data, error } = await supabase.storage
    .from(PARTNER_DOCS_BUCKET)
    .createSignedUrl(path, expiresIn);
  if (error) throw error;
  return data?.signedUrl || null;
}
