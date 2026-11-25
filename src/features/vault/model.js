export const MAIN_PICK_COUNT = 5;
export const MAIN_MAX_NUMBER = 36;
export const STAR_MAX_NUMBER = 8;
export const USD_PER_GEM_ESTIMATE = 0.0007;
export const FORBIDDEN_TERMS_RE = /\b(lotto|lottery|flax|casino|gambling|raffle)\b/i;
export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const DEFAULT_VAULT_TIERS = [
  {
    key: 'tier_1',
    main_matches: 5,
    star_match: true,
    label_en: 'Grand Vault (5+1)',
    label_ar: 'الخزنة الكبرى (5+1)',
    loyalty_gems: 1500000,
    premium_coins: 1500000,
    premium_vip_tier: 5,
    premium_vip_days: 30,
  },
  {
    key: 'tier_2',
    main_matches: 5,
    star_match: false,
    label_en: 'Royal Key (5+0)',
    label_ar: 'المفتاح الملكي (5+0)',
    loyalty_gems: 400000,
    premium_coins: 450000,
    premium_vip_tier: 4,
    premium_vip_days: 14,
  },
  {
    key: 'tier_3',
    main_matches: 4,
    star_match: true,
    label_en: 'Golden Safe (4+1)',
    label_ar: 'الخزنة الذهبية (4+1)',
    loyalty_gems: 120000,
    premium_coins: 150000,
    premium_vip_tier: 3,
    premium_vip_days: 7,
  },
  {
    key: 'tier_4',
    main_matches: 4,
    star_match: false,
    label_en: 'Silver Crest (4+0)',
    label_ar: 'الوسام الفضي (4+0)',
    loyalty_gems: 35000,
    premium_coins: 45000,
    premium_vip_tier: 2,
    premium_vip_days: 3,
  },
  {
    key: 'tier_5',
    main_matches: 3,
    star_match: true,
    label_en: 'Bronze Spark (3+1)',
    label_ar: 'الشرارة البرونزية (3+1)',
    loyalty_gems: 10000,
    premium_coins: 12000,
    premium_vip_tier: 1,
    premium_vip_days: 2,
  },
  {
    key: 'tier_6',
    main_matches: 2,
    star_match: true,
    label_en: 'Lucky Key (2+1)',
    label_ar: 'مفتاح الحظ (2+1)',
    loyalty_gems: 2000,
    premium_coins: 2500,
    premium_vip_tier: 1,
    premium_vip_days: 1,
  },
];

function sanitizeMainMax(mainMax) {
  const n = Math.floor(Number(mainMax));
  if (!Number.isFinite(n) || n < MAIN_PICK_COUNT) return MAIN_MAX_NUMBER;
  return n;
}

function sanitizeStarMax(starMax) {
  const n = Math.floor(Number(starMax));
  if (!Number.isFinite(n) || n < 1) return STAR_MAX_NUMBER;
  return n;
}

/**
 * Generates 5 distinct ascending integers in [1..mainMax] and 1 star integer in [1..starMax].
 */
export function quickPickCombination(mainMax = MAIN_MAX_NUMBER, starMax = STAR_MAX_NUMBER) {
  const safeMainMax = sanitizeMainMax(mainMax);
  const safeStarMax = sanitizeStarMax(starMax);

  const pool = Array.from({ length: safeMainMax }, (_, idx) => idx + 1);
  for (let i = 0; i < MAIN_PICK_COUNT; i += 1) {
    const swapIdx = i + Math.floor(Math.random() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[swapIdx];
    pool[swapIdx] = tmp;
  }

  const pickedMain = pool.slice(0, MAIN_PICK_COUNT).sort((a, b) => a - b);
  const pickedStar = Math.floor(Math.random() * safeStarMax) + 1;

  return { pickedMain, pickedStar };
}

/**
 * Validates a 5+1 vault number combination against pool bounds.
 */
export function validateCombination(
  main,
  star,
  mainMax = MAIN_MAX_NUMBER,
  starMax = STAR_MAX_NUMBER
) {
  const safeMainMax = sanitizeMainMax(mainMax);
  const safeStarMax = sanitizeStarMax(starMax);

  if (!Array.isArray(main) || main.length !== MAIN_PICK_COUNT) {
    return {
      valid: false,
      reason: 'invalid_main_pick_count',
      sortedMain: [],
      star: null,
    };
  }

  const parsedMain = main.map((value) =>
    value === null || value === undefined || value === '' ? NaN : Number(value)
  );
  const hasInvalidMain = parsedMain.some(
    (num) => !Number.isInteger(num) || num < 1 || num > safeMainMax
  );
  if (hasInvalidMain || new Set(parsedMain).size !== MAIN_PICK_COUNT) {
    return {
      valid: false,
      reason: 'invalid_main_pick_range',
      sortedMain: [],
      star: null,
    };
  }

  const sortedMain = [...parsedMain].sort((a, b) => a - b);
  const parsedStar =
    star === null || star === undefined || star === '' ? NaN : Number(star);

  if (!Number.isInteger(parsedStar) || parsedStar < 1 || parsedStar > safeStarMax) {
    return {
      valid: false,
      reason: 'invalid_star_pick_range',
      sortedMain,
      star: null,
    };
  }

  return {
    valid: true,
    reason: null,
    sortedMain,
    star: parsedStar,
  };
}

/**
 * Evaluates a user's 5+1 pick against drawn winning numbers and prize tiers.
 */
export function evaluateCombinationMatch(
  pickedMain,
  pickedStar,
  winMain,
  winStar,
  tiers = DEFAULT_VAULT_TIERS
) {
  const pickedSet = new Set(
    (Array.isArray(pickedMain) ? pickedMain : [])
      .map(Number)
      .filter(Number.isInteger)
  );
  const winSet = new Set(
    (Array.isArray(winMain) ? winMain : [])
      .map(Number)
      .filter(Number.isInteger)
  );

  const matchedMain = [...pickedSet]
    .filter((num) => winSet.has(num))
    .sort((a, b) => a - b);
  const matchedMainCount = matchedMain.length;

  const cleanPickedStar =
    pickedStar === null || pickedStar === undefined || pickedStar === ''
      ? NaN
      : Number(pickedStar);
  const cleanWinStar =
    winStar === null || winStar === undefined || winStar === ''
      ? NaN
      : Number(winStar);
  const matchedStar =
    Number.isInteger(cleanPickedStar) &&
    Number.isInteger(cleanWinStar) &&
    cleanPickedStar === cleanWinStar;

  const tierList = Array.isArray(tiers) && tiers.length > 0 ? tiers : DEFAULT_VAULT_TIERS;
  const tier =
    tierList.find(
      (item) =>
        Number(item?.main_matches) === matchedMainCount &&
        Boolean(item?.star_match) === matchedStar
    ) || null;

  return {
    matchedMain,
    matchedMainCount,
    matchedStar,
    tier,
  };
}

/**
 * Runs a client-side simulated draw for guest/demo previews without persisting to the database.
 */
export function runDemoVaultDraw(
  pickedMain,
  pickedStar,
  mainMax = MAIN_MAX_NUMBER,
  starMax = STAR_MAX_NUMBER,
  tiers = DEFAULT_VAULT_TIERS
) {
  const tiersOverride = Array.isArray(mainMax) ? mainMax : tiers;
  const resolvedMainMax = Array.isArray(mainMax) ? MAIN_MAX_NUMBER : mainMax;
  const resolvedStarMax = Array.isArray(mainMax) ? STAR_MAX_NUMBER : starMax;

  const { pickedMain: winningMain, pickedStar: winningStar } = quickPickCombination(
    resolvedMainMax,
    resolvedStarMax
  );
  const evaluation = evaluateCombinationMatch(
    pickedMain,
    pickedStar,
    winningMain,
    winningStar,
    tiersOverride
  );

  return {
    winningMain,
    winningStar,
    evaluation,
  };
}

/**
 * Normalizes a prepaid vault coupon code to trimmed uppercase without whitespace.
 */
export function normalizeVaultGiftCode(raw) {
  if (raw == null) return '';
  return String(raw).trim().replace(/\s+/g, '').toUpperCase();
}

/**
 * Enforces Safe Hybrid payout isolation between Free Loyalty Gems and Premium/Gifted Coins + VIP Days.
 */
export function isSafeHybridVaultPayout(entryTier, payout = {}) {
  if (!['loyalty_free', 'premium', 'gifted'].includes(entryTier)) {
    return false;
  }

  const source = payout && typeof payout === 'object' ? payout : {};
  const coins = Number(source.coins ?? source.coins_won ?? source.coins_awarded ?? 0);
  const gems = Number(source.gems ?? source.gems_won ?? source.gems_awarded ?? 0);
  const vipDays = Number(
    source.vipDays ?? source.vip_days ?? source.vip_days_won ?? source.vip_days_awarded ?? 0
  );

  if (!Number.isFinite(coins) || !Number.isFinite(gems) || !Number.isFinite(vipDays)) {
    return false;
  }
  if (coins < 0 || gems < 0 || vipDays < 0) {
    return false;
  }

  if (entryTier === 'loyalty_free') {
    return coins === 0 && vipDays === 0;
  }

  return gems === 0;
}

/**
 * Estimates USD reserve backing a Gems budget, rounded to 2 decimal places.
 */
export function estimateVaultUsdReserve(
  gemsBudget,
  usdPerGem = USD_PER_GEM_ESTIMATE
) {
  const gems = Math.max(0, Number(gemsBudget) || 0);
  const rate = Math.max(0, Number(usdPerGem) || 0);
  return Math.round(gems * rate * 100) / 100;
}

export function formatVaultTitle(config, isAr = false) {
  if (!config) return '';
  if (isAr) {
    return config.title_ar || config.title_en || config.title || '';
  }
  return config.title_en || config.title_ar || config.title || '';
}

export function formatVaultSubtitle(config, isAr = false) {
  if (!config) return '';
  if (isAr) {
    return config.subtitle_ar || config.subtitle_en || config.subtitle || '';
  }
  return config.subtitle_en || config.subtitle_ar || config.subtitle || '';
}

export function formatVaultTierLabel(tier, isAr = false) {
  if (!tier) return '';
  if (typeof tier === 'string') {
    const found = DEFAULT_VAULT_TIERS.find((item) => item.key === tier);
    if (found) {
      return isAr ? found.label_ar : found.label_en;
    }
    return tier;
  }
  if (isAr) {
    return (
      tier.label_ar ||
      tier.labelAr ||
      tier.matched_tier_label_ar ||
      tier.label_en ||
      tier.labelEn ||
      tier.matched_tier_label_en ||
      formatVaultTierLabel(tier.key || tier.matched_tier_key, true) ||
      ''
    );
  }
  return (
    tier.label_en ||
    tier.labelEn ||
    tier.matched_tier_label_en ||
    tier.label_ar ||
    tier.labelAr ||
    tier.matched_tier_label_ar ||
    formatVaultTierLabel(tier.key || tier.matched_tier_key, false) ||
    ''
  );
}

/**
 * Computes remaining countdown components until the target draw ISO timestamp.
 */
export function formatVaultCountdown(drawAtIso, nowMs = Date.now()) {
  if (!drawAtIso) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  }

  const targetMs =
    drawAtIso instanceof Date
      ? drawAtIso.getTime()
      : typeof drawAtIso === 'number'
        ? drawAtIso
        : Date.parse(String(drawAtIso));

  if (!Number.isFinite(targetMs)) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  }

  const refNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const diffMs = targetMs - refNow;
  if (diffMs <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0, totalSeconds: 0 };
  }

  const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    expired: false,
    days,
    hours,
    minutes,
    seconds,
    totalSeconds,
  };
}
