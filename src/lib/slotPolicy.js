// Shared policy, normalization, payline detection, and announcement thresholds
// for Lucky Slots 4x4 across Voice Rooms and Games Arcade.

export const SLOT_BET_OPTIONS = Object.freeze([100, 500, 1000, 5000]);

export const SLOT_EVENT_BANNER_MIN_EXCLUSIVE = 5000;

export const SLOT_GLOBAL_BANNER_MIN = 50000;

export const SLOT_SYMBOL_KEYS = Object.freeze([
  'cherry',
  'lemon',
  'grape',
  'star',
  'bell',
  'diamond',
  'trophy',
]);

export const EMOJI_TO_SLOT_SYMBOL = Object.freeze({
  '🍒': 'cherry',
  '🍋': 'lemon',
  '🍇': 'grape',
  '⭐': 'star',
  '⭐️': 'star',
  '🔔': 'bell',
  '💎': 'diamond',
  '🏆': 'trophy',
});

export const SLOT_SYMBOL_TO_EMOJI = Object.freeze({
  cherry: '🍒',
  lemon: '🍋',
  grape: '🍇',
  star: '⭐',
  bell: '🔔',
  diamond: '💎',
  trophy: '🏆',
});

const SYMBOL_KEY_SET = new Set(SLOT_SYMBOL_KEYS);

const DECORATIVE_SLOT_GRID = Object.freeze([
  Object.freeze(['cherry', 'star', 'diamond', 'bell']),
  Object.freeze(['lemon', 'trophy', 'grape', 'cherry']),
  Object.freeze(['bell', 'grape', 'star', 'lemon']),
  Object.freeze(['star', 'cherry', 'lemon', 'grape']),
]);

function resolveKnownSlotSymbol(raw) {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === '🎰') return null;

  if (EMOJI_TO_SLOT_SYMBOL[trimmed]) {
    return EMOJI_TO_SLOT_SYMBOL[trimmed];
  }

  const strippedEmoji = trimmed.replace(/\uFE0F/g, '');
  if (EMOJI_TO_SLOT_SYMBOL[strippedEmoji]) {
    return EMOJI_TO_SLOT_SYMBOL[strippedEmoji];
  }

  const lower = trimmed.toLowerCase();
  return SYMBOL_KEY_SET.has(lower) ? lower : null;
}

/**
 * Normalizes a raw symbol key or emoji into a canonical slot symbol key.
 * Defaults unknown or placeholder ('🎰') values safely to 'star'.
 */
export function normalizeSlotSymbol(raw) {
  return resolveKnownSlotSymbol(raw) || 'star';
}

/**
 * Resolves a localized slot gift name via i18next key `s2.slotGame.gifts.${giftCode}`
 * with graceful fallback to the provided name or code.
 */
export function resolveSlotGiftName(t, giftCode, fallbackName) {
  const code = typeof giftCode === 'string' ? giftCode.trim() : '';
  const fallback = typeof fallbackName === 'string' && fallbackName.trim()
    ? fallbackName.trim()
    : code;

  if (typeof t === 'function' && code) {
    return t(`s2.slotGame.gifts.${code}`, {
      defaultValue: fallback || code || '',
    });
  }

  return fallback || '';
}

/**
 * Evaluates whether a slot outcome qualifies for room chat posting and
 * room/global large-win event banners (> 5000 exclusive, >= 50000 global).
 */
export function evaluateSlotWinAnnouncements({
  resultType,
  coinsWon = 0,
  giftId = null,
  giftName = null,
  giftGems = 0,
} = {}) {
  const safeCoins = Math.max(0, Number(coinsWon || 0) || 0);
  const safeGems = Math.max(0, Number(giftGems || 0) || 0);
  const isWin = Boolean(
    resultType
      && resultType !== 'no_win'
      && (safeCoins > 0 || Boolean(giftId || giftName)),
  );
  const totalWinValue = safeCoins + safeGems;
  const shouldPostChat = isWin;
  const shouldTriggerBanner = isWin && totalWinValue > SLOT_EVENT_BANNER_MIN_EXCLUSIVE;
  const isGlobalBanner = shouldTriggerBanner && totalWinValue >= SLOT_GLOBAL_BANNER_MIN;

  return {
    isWin,
    totalWinValue,
    shouldPostChat,
    shouldTriggerBanner,
    isGlobalBanner,
  };
}

/**
 * Scans a 4x4 slot grid across horizontal rows 0..3 for 3-consecutive
 * or 4-consecutive horizontal symbol matches.
 */
export function detectRowMatchLines(grid) {
  if (!Array.isArray(grid)) return [];

  const lines = [];
  for (let rowIdx = 0; rowIdx < 4; rowIdx += 1) {
    const row = Array.isArray(grid[rowIdx]) ? grid[rowIdx] : null;
    if (!row || row.length < 4) continue;

    const s0 = resolveKnownSlotSymbol(row[0]);
    const s1 = resolveKnownSlotSymbol(row[1]);
    const s2 = resolveKnownSlotSymbol(row[2]);
    const s3 = resolveKnownSlotSymbol(row[3]);

    if (s0 && s0 === s1 && s1 === s2 && s2 === s3) {
      lines.push({
        line_index: rowIdx,
        symbol: s0,
        match_count: 4,
        cells: [
          [rowIdx, 0],
          [rowIdx, 1],
          [rowIdx, 2],
          [rowIdx, 3],
        ],
      });
    } else if (s0 && s0 === s1 && s1 === s2) {
      lines.push({
        line_index: rowIdx,
        symbol: s0,
        match_count: 3,
        cells: [
          [rowIdx, 0],
          [rowIdx, 1],
          [rowIdx, 2],
        ],
      });
    } else if (s1 && s1 === s2 && s2 === s3) {
      lines.push({
        line_index: rowIdx,
        symbol: s1,
        match_count: 3,
        cells: [
          [rowIdx, 1],
          [rowIdx, 2],
          [rowIdx, 3],
        ],
      });
    }
  }

  return lines;
}

/**
 * Returns a balanced 4x4 matrix of symbol keys with zero winning rows
 * for initial pre-spin cabinet display.
 */
export function createDecorativeSlotGrid() {
  return DECORATIVE_SLOT_GRID.map((row) => [...row]);
}
