function integer(value) {
  try {
    const result = BigInt(value ?? 0);
    return result >= 0n ? result : 0n;
  } catch {
    return 0n;
  }
}

// Admin-only aggregate from accepted_gift_entries; never sum a truncated leaderboard.
export function exactGiftProgress(cycle, target) {
  const raw = cycle?.accepted_gift_quantity;
  const sent = typeof raw === 'string' && /^\d+$/.test(raw) ? BigInt(raw) : null;
  const remaining = target == null || sent == null ? null : target > sent ? target - sent : 0n;
  const percent = target && sent != null ? Math.min(100, Number(sent * 1000n / target) / 10) : 0;
  return { sent, remaining, percent };
}

export function coinPrizeTotal(rewardTiers = []) {
  return rewardTiers.reduce((total, tier) => {
    const positions = Math.max(0, Number(tier.rank_to) - Number(tier.rank_from) + 1);
    if (!Number.isSafeInteger(positions) || !positions) return total;
    const tierCoins = (tier.rewards || []).reduce((sum, reward) =>
      reward.kind === 'coins' ? sum + integer(reward.amount) : sum, 0n);
    return total + tierCoins * BigInt(positions);
  }, 0n);
}

export function cycleGiftTarget(cycle, catalog = []) {
  const gift = cycle?.gift_snapshot || {};
  const catalogGift = catalog.find(item => String(item.id) === String(cycle?.featured_gift_id ?? gift.id));
  const giftCost = integer(gift.cost ?? catalogGift?.cost);
  const coinPrizes = coinPrizeTotal(cycle?.reward_tiers);
  return {
    giftCost,
    coinPrizes,
    target: giftCost > 0n && coinPrizes > 0n ? (coinPrizes + giftCost - 1n) / giftCost : null,
  };
}

export function sentGiftProgress(board, displayLimit) {
  if (!board?.available || !Array.isArray(board.rows)) return null;
  const scores = new Map(board.rows.map(row => [String(row.user_id), integer(row.score)]));
  if (board.my_entry?.user_id != null && !scores.has(String(board.my_entry.user_id))) {
    scores.set(String(board.my_entry.user_id), integer(board.my_entry.score));
  }
  const sent = [...scores.values()].reduce((total, score) => total + score, 0n);
  const hasOutsideOwnRank = Number(board.my_entry?.rank) > displayLimit;
  const complete = board.rows.length < displayLimit && !hasOutsideOwnRank;
  return { sent, complete };
}
