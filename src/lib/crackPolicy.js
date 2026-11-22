// Shared policy, egg economy defaults, checkpoint helpers, Bag gift tiers,
// and announcement thresholds for Crack! across Voice Rooms and Games Arcade.

export const CRACK_MULTIPLIERS = Object.freeze([1, 3, 10]);

export const CRACK_CHECKPOINT_ORDERS = Object.freeze([6, 9]);

export const CRACK_EVENT_BANNER_MIN_EXCLUSIVE = 5000;

export const CRACK_GLOBAL_BANNER_MIN = 50000;

export const CRACK_EGG12_GIFT_DROP_PROB = 0.35;

export const CRACK_DEFAULT_EGGS = Object.freeze([
  Object.freeze({
    id: 1,
    egg_order: 1,
    group_name: 'normal',
    base_cost: 100,
    base_win: 150,
    max_attempts: 1,
    win_prob: 0.56,
    is_checkpoint: false,
    color: '#f8fafc',
  }),
  Object.freeze({
    id: 2,
    egg_order: 2,
    group_name: 'normal',
    base_cost: 150,
    base_win: 250,
    max_attempts: 2,
    win_prob: 0.50,
    is_checkpoint: false,
    color: '#fef3c7',
  }),
  Object.freeze({
    id: 3,
    egg_order: 3,
    group_name: 'normal',
    base_cost: 200,
    base_win: 360,
    max_attempts: 2,
    win_prob: 0.47,
    is_checkpoint: false,
    color: '#fde68a',
  }),
  Object.freeze({
    id: 4,
    egg_order: 4,
    group_name: 'normal',
    base_cost: 300,
    base_win: 600,
    max_attempts: 2,
    win_prob: 0.42,
    is_checkpoint: false,
    color: '#fed7aa',
  }),
  Object.freeze({
    id: 5,
    egg_order: 5,
    group_name: 'normal',
    base_cost: 500,
    base_win: 1100,
    max_attempts: 2,
    win_prob: 0.38,
    is_checkpoint: false,
    color: '#fecaca',
  }),
  Object.freeze({
    id: 6,
    egg_order: 6,
    group_name: 'bronze',
    base_cost: 800,
    base_win: 1920,
    max_attempts: 3,
    win_prob: 0.35,
    is_checkpoint: true,
    color: '#d97706',
  }),
  Object.freeze({
    id: 7,
    egg_order: 7,
    group_name: 'bronze',
    base_cost: 1000,
    base_win: 2600,
    max_attempts: 3,
    win_prob: 0.32,
    is_checkpoint: false,
    color: '#b45309',
  }),
  Object.freeze({
    id: 8,
    egg_order: 8,
    group_name: 'bronze',
    base_cost: 1500,
    base_win: 4200,
    max_attempts: 3,
    win_prob: 0.30,
    is_checkpoint: false,
    color: '#92400e',
  }),
  Object.freeze({
    id: 9,
    egg_order: 9,
    group_name: 'silver',
    base_cost: 2000,
    base_win: 6000,
    max_attempts: 4,
    win_prob: 0.28,
    is_checkpoint: true,
    color: '#cbd5e1',
  }),
  Object.freeze({
    id: 10,
    egg_order: 10,
    group_name: 'silver',
    base_cost: 3000,
    base_win: 9600,
    max_attempts: 4,
    win_prob: 0.26,
    is_checkpoint: false,
    color: '#94a3b8',
  }),
  Object.freeze({
    id: 11,
    egg_order: 11,
    group_name: 'silver',
    base_cost: 5000,
    base_win: 17000,
    max_attempts: 4,
    win_prob: 0.25,
    is_checkpoint: false,
    color: '#64748b',
  }),
  Object.freeze({
    id: 12,
    egg_order: 12,
    group_name: 'gold',
    base_cost: 8000,
    base_win: 28800,
    max_attempts: 5,
    win_prob: 0.22,
    is_checkpoint: false,
    color: '#f59e0b',
  }),
]);

export const CRACK_GIFT_TIERS = Object.freeze({
  1: Object.freeze({
    multiplier: 1,
    code: 'crack_golden_egg',
    name_en: 'Golden Egg Relic',
    icon_url: '/games/crack/golden-egg-relic.svg',
    gems_awarded: 5000,
  }),
  3: Object.freeze({
    multiplier: 3,
    code: 'crack_royal_hammer',
    name_en: 'Royal Hammer',
    icon_url: '/games/crack/royal-hammer.svg',
    gems_awarded: 15000,
  }),
  10: Object.freeze({
    multiplier: 10,
    code: 'crack_imperial_phoenix',
    name_en: 'Imperial Phoenix Egg',
    icon_url: '/games/crack/imperial-phoenix-egg.svg',
    gems_awarded: 50000,
  }),
});

/**
 * Returns true when an egg order is an official Safety Checkpoint (#6 or #9).
 */
export function isCrackCheckpoint(eggOrder) {
  const order = Number(eggOrder);
  return order === 6 || order === 9;
}

/**
 * Computes the guaranteed checkpoint floor (1, 6, or 9) for a given egg order.
 */
export function getCrackCheckpointFloor(eggOrder) {
  const order = Number(eggOrder || 1);
  if (order >= 9) return 9;
  if (order >= 6) return 6;
  return 1;
}

/**
 * Maps remaining vs. max attempts to a progressive visual crack damage stage (0..4).
 */
export function computeCrackDamageStage(attemptsLeft, maxAttempts) {
  const max = Number(maxAttempts);
  const left = attemptsLeft === null || attemptsLeft === undefined ? max : Number(attemptsLeft);
  if (!Number.isFinite(max) || !Number.isFinite(left)) return 0;
  return Math.max(0, Math.min(4, Math.trunc(max - left)));
}

/**
 * Resolves a localized Crack Bag gift name via `s2.crackGame.gifts.${code}`
 * with graceful fallback to the provided English/catalog name or code.
 */
export function resolveCrackGiftName(t, giftCode, fallbackName) {
  const code = typeof giftCode === 'string' ? giftCode.trim() : '';
  const tierFallback = Object.values(CRACK_GIFT_TIERS).find((g) => g.code === code)?.name_en || '';
  const fallback =
    typeof fallbackName === 'string' && fallbackName.trim()
      ? fallbackName.trim()
      : tierFallback || code;

  if (typeof t === 'function' && code) {
    return t(`s2.crackGame.gifts.${code}`, {
      defaultValue: fallback || code || '',
    });
  }

  return fallback || '';
}

/**
 * Resolves the exclusive Egg #12 Bag Gift metadata for a given multiplier tier (1, 3, or 10),
 * preferring live catalog metadata when available and falling back to CRACK_GIFT_TIERS.
 */
export function resolveCrackTierGift(multiplier, catalogGifts) {
  const multNum = Number(multiplier || 1);
  const validMult = multNum === 10 ? 10 : multNum === 3 ? 3 : 1;
  const fallbackTier = CRACK_GIFT_TIERS[validMult] || CRACK_GIFT_TIERS[1];

  if (Array.isArray(catalogGifts) && catalogGifts.length > 0) {
    const matched = catalogGifts.find(
      (g) =>
        g &&
        (Number(g.multiplier) === validMult ||
          (typeof g.code === 'string' && g.code.trim() === fallbackTier.code))
    );
    if (matched) {
      return {
        ...fallbackTier,
        ...matched,
        multiplier: validMult,
        code: matched.code || fallbackTier.code,
        name_en: matched.name_en || matched.name || fallbackTier.name_en,
        icon_url: matched.icon_url || fallbackTier.icon_url,
        gems_awarded: Number(matched.gems_awarded ?? fallbackTier.gems_awarded),
      };
    }
  }

  return { ...fallbackTier };
}

/**
 * Evaluates whether a Crack strike outcome qualifies for room chat posting
 * and room/global event banners (> 5000 exclusive, >= 50000 global).
 */
export function evaluateCrackWinAnnouncements({
  cracked,
  winAmount = 0,
  giftId = null,
  giftName = null,
  giftGems = 0,
} = {}) {
  const safeCoins = Math.max(0, Number(winAmount || 0) || 0);
  const safeGems = Math.max(0, Number(giftGems || 0) || 0);
  const isWin = Boolean(cracked && (safeCoins > 0 || Boolean(giftId || giftName)));
  const totalWinValue = safeCoins + safeGems;
  const shouldPostChat = isWin;
  const shouldTriggerBanner = isWin && totalWinValue > CRACK_EVENT_BANNER_MIN_EXCLUSIVE;
  const isGlobalBanner = shouldTriggerBanner && totalWinValue >= CRACK_GLOBAL_BANNER_MIN;

  return {
    isWin,
    totalWinValue,
    shouldPostChat,
    shouldTriggerBanner,
    isGlobalBanner,
  };
}
