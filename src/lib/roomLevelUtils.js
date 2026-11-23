// Client-side helper mirroring public.room_xp_threshold_for_level(integer)
// and public.calculate_room_level_from_xp(bigint).
export const ROOM_MAX_LEVEL = 100;

export const ROOM_LEVEL_THRESHOLDS = Object.freeze(
  (() => {
    const thresholds = [
      0,      // index 0 (unused sentinel so thresholds[1..100] matches Lv.1..100)
      0,      // Lv.1
      5000,   // Lv.2
      15000,  // Lv.3
      30000,  // Lv.4
      50000,  // Lv.5
      75000,  // Lv.6
      105000, // Lv.7
      145000, // Lv.8
      195000, // Lv.9
      250000, // Lv.10
    ];

    for (let k = 11; k <= 20; k += 1) {
      thresholds[k] = thresholds[k - 1] + 80000 + 10000 * (k - 11);
    }
    for (let k = 21; k <= 30; k += 1) {
      thresholds[k] = thresholds[k - 1] + 210000 + 20000 * (k - 21);
    }
    for (let k = 31; k <= 40; k += 1) {
      thresholds[k] = thresholds[k - 1] + 415000 + 30000 * (k - 31);
    }
    for (let k = 41; k <= 50; k += 1) {
      thresholds[k] = thresholds[k - 1] + 775000 + 50000 * (k - 41);
    }
    for (let k = 51; k <= 60; k += 1) {
      thresholds[k] = thresholds[k - 1] + 1330000 + 60000 * (k - 51);
    }
    for (let k = 61; k <= 75; k += 1) {
      thresholds[k] = thresholds[k - 1] + 1900000 + 100000 * (k - 61);
    }
    for (let k = 76; k <= 90; k += 1) {
      thresholds[k] = thresholds[k - 1] + 3560000 + 120000 * (k - 76);
    }
    for (let k = 91; k <= ROOM_MAX_LEVEL; k += 1) {
      thresholds[k] = thresholds[k - 1] + 5360000 + 120000 * (k - 91);
    }

    return thresholds;
  })()
);

const ROOM_LEVEL_TIERS = Object.freeze({
  bronze: Object.freeze({
    id: 'bronze',
    labelKey: 's2.roomCore.levelTier_bronze',
    pillClass:
      'bg-gradient-to-r from-amber-700 via-orange-700 to-amber-800 text-amber-50 border border-amber-500/50 shadow-sm',
    cardClass:
      'bg-gradient-to-br from-orange-50 via-amber-50/90 to-stone-100 border border-amber-300/70 shadow-[0_4px_15px_-5px_rgba(180,83,9,0.28)]',
    barClass: 'bg-gradient-to-r from-amber-600 via-orange-500 to-amber-700',
  }),
  silver: Object.freeze({
    id: 'silver',
    labelKey: 's2.roomCore.levelTier_silver',
    pillClass:
      'bg-gradient-to-r from-slate-500 via-slate-600 to-zinc-600 text-white border border-slate-300/60 shadow-sm',
    cardClass:
      'bg-gradient-to-br from-slate-100 via-zinc-50 to-sky-50/80 border border-slate-300/80 shadow-[0_4px_15px_-5px_rgba(100,116,139,0.3)]',
    barClass: 'bg-gradient-to-r from-slate-400 via-slate-500 to-sky-500',
  }),
  gold: Object.freeze({
    id: 'gold',
    labelKey: 's2.roomCore.levelTier_gold',
    pillClass:
      'bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500 text-white border border-yellow-300/70 shadow-sm',
    cardClass:
      'bg-gradient-to-br from-amber-100 via-yellow-50 to-orange-100 border border-amber-300/70 shadow-[0_4px_15px_-5px_rgba(251,191,36,0.4)]',
    barClass: 'bg-gradient-to-r from-amber-500 via-yellow-500 to-orange-500',
  }),
  diamond: Object.freeze({
    id: 'diamond',
    labelKey: 's2.roomCore.levelTier_diamond',
    pillClass:
      'bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-500 text-white border border-cyan-300/60 shadow-sm',
    cardClass:
      'bg-gradient-to-br from-cyan-50 via-sky-50 to-indigo-100 border border-cyan-300/70 shadow-[0_4px_15px_-5px_rgba(14,165,233,0.35)]',
    barClass: 'bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-500',
  }),
  royal: Object.freeze({
    id: 'royal',
    labelKey: 's2.roomCore.levelTier_royal',
    pillClass:
      'bg-gradient-to-r from-purple-600 via-fuchsia-600 to-rose-600 text-white border border-fuchsia-300/60 shadow-sm',
    cardClass:
      'bg-gradient-to-br from-purple-100 via-fuchsia-50 to-rose-100 border border-purple-300/70 shadow-[0_4px_15px_-5px_rgba(147,51,234,0.38)]',
    barClass: 'bg-gradient-to-r from-purple-600 via-fuchsia-500 to-amber-500',
  }),
});

export function getRoomXpThresholdForLevel(level) {
  const safeLevel = Math.max(1, Math.min(ROOM_MAX_LEVEL, Math.floor(Number(level) || 1)));
  return ROOM_LEVEL_THRESHOLDS[safeLevel];
}

export function calculateRoomLevelFromXp(xp) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  if (safeXp < ROOM_LEVEL_THRESHOLDS[2]) return 1;
  if (safeXp >= ROOM_LEVEL_THRESHOLDS[ROOM_MAX_LEVEL]) return ROOM_MAX_LEVEL;

  let lo = 1;
  let hi = ROOM_MAX_LEVEL;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    if (safeXp >= ROOM_LEVEL_THRESHOLDS[mid]) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo;
}

export function getRoomLevelTier(level) {
  const rawLevel = level && typeof level === 'object' ? level.room_level : level;
  const safeLevel = Math.max(1, Math.min(ROOM_MAX_LEVEL, Math.floor(Number(rawLevel) || 1)));
  if (safeLevel >= 80) return ROOM_LEVEL_TIERS.royal;
  if (safeLevel >= 50) return ROOM_LEVEL_TIERS.diamond;
  if (safeLevel >= 30) return ROOM_LEVEL_TIERS.gold;
  if (safeLevel >= 11) return ROOM_LEVEL_TIERS.silver;
  return ROOM_LEVEL_TIERS.bronze;
}

export function getRoomLevelProgress(roomOrLevel, maybeXp) {
  const isObject = roomOrLevel && typeof roomOrLevel === 'object';
  const rawXpInput = isObject ? roomOrLevel.room_xp : maybeXp;
  const rawLevelInput = isObject ? roomOrLevel.room_level : roomOrLevel;

  const fallbackLevel = Math.max(1, Math.min(ROOM_MAX_LEVEL, Math.floor(Number(rawLevelInput) || 1)));
  const floorForFallback = getRoomXpThresholdForLevel(fallbackLevel);
  const rawXp = Math.max(0, Math.floor(Number(rawXpInput) || 0));
  const totalXp = Math.max(rawXp, floorForFallback);
  const level = Math.max(fallbackLevel, calculateRoomLevelFromXp(totalXp));
  const isMaxLevel = level >= ROOM_MAX_LEVEL;
  const currentFloorXp = getRoomXpThresholdForLevel(level);
  const nextLevel = isMaxLevel ? ROOM_MAX_LEVEL : level + 1;
  const nextFloorXp = getRoomXpThresholdForLevel(nextLevel);
  const xpSpanForNext = isMaxLevel ? 0 : Math.max(1, nextFloorXp - currentFloorXp);
  const xpInLevel = isMaxLevel ? 0 : Math.max(0, totalXp - currentFloorXp);
  const remainingXp = isMaxLevel ? 0 : Math.max(0, nextFloorXp - totalXp);
  const progressPercent = isMaxLevel
    ? 100
    : Math.max(0, Math.min(100, Math.round((xpInLevel / xpSpanForNext) * 1000) / 10));

  return {
    level,
    nextLevel,
    isMaxLevel,
    totalXp,
    currentFloorXp,
    nextFloorXp,
    xpInLevel,
    xpSpanForNext,
    remainingXp,
    progressPercent,
  };
}
