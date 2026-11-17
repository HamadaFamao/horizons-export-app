// Client-side helper mirroring public.calculate_room_level_from_xp(bigint).
// Level L (1..100) requires cumulative XP = 500 * (L - 1) * L:
//   Lv.1 -> 0 XP | Lv.2 -> 1,000 XP | Lv.3 -> 3,000 XP | Lv.4 -> 6,000 XP ...
export const ROOM_MAX_LEVEL = 100;

export function getRoomXpThresholdForLevel(level) {
  const safeLevel = Math.max(1, Math.min(ROOM_MAX_LEVEL, Math.floor(Number(level) || 1)));
  if (safeLevel <= 1) return 0;
  return 500 * (safeLevel - 1) * safeLevel;
}

export function calculateRoomLevelFromXp(xp) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  if (safeXp < 1000) return 1;

  let lvl = Math.min(
    ROOM_MAX_LEVEL,
    Math.max(1, Math.floor((1 + Math.sqrt(1 + safeXp / 125)) / 2))
  );

  while (lvl < ROOM_MAX_LEVEL && safeXp >= 500 * lvl * (lvl + 1)) {
    lvl += 1;
  }
  while (lvl > 1 && safeXp < 500 * (lvl - 1) * lvl) {
    lvl -= 1;
  }
  return lvl;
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
