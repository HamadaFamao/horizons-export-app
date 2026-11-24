function integer(value) {
  try {
    const result = BigInt(value ?? 0);
    return result >= 0n ? result : 0n;
  } catch {
    return 0n;
  }
}

function optionalInteger(value) {
  return typeof value === 'string' && /^\d+$/.test(value) ? BigInt(value) : null;
}

// Admin-only aggregate from accepted_gift_entries; never sum a truncated leaderboard.
export function exactGiftProgress(cycle, target) {
  const sent = optionalInteger(cycle?.accepted_gift_quantity ?? cycle?.target_economics?.sent_gifts);
  const remaining = target == null || sent == null ? null : target > sent ? target - sent : 0n;
  const percent = target && sent != null ? Math.min(100, Number((sent * 1000n) / target) / 10) : 0;
  return { sent, remaining, percent };
}

export function parseEconomics(savedCycle, draftCycle) {
  const q = savedCycle?.target_economics || draftCycle?.target_economics || null;
  const activeCycle = draftCycle ?? savedCycle;
  const livePrizeCoins = coinPrizeTotal(activeCycle?.reward_tiers);
  const giftId = activeCycle?.featured_gift_id != null ? String(activeCycle.featured_gift_id) : null;
  const isV2 = q?.version === 'economics-v2';
  const isV1 = q?.version === 'conservative-v1';
  const unchanged = Boolean(
    q &&
    String(livePrizeCoins) === q.prize_coins &&
    (q.gift_id == null ? giftId == null : giftId === q.gift_id)
  );

  const target = unchanged && (isV2 || isV1) && q?.status === 'ready'
    ? optionalInteger(q.target_gifts)
    : null;
  const standardTarget = unchanged && isV2 && q?.status === 'ready'
    ? optionalInteger(q.target_gifts_standard)
    : null;

  const { sent, remaining, percent } = exactGiftProgress(savedCycle || draftCycle, target);
  const standardProgress = exactGiftProgress(savedCycle || draftCycle, standardTarget);
  const circulatedCoins = optionalInteger(
    savedCycle?.accepted_coin_volume ?? draftCycle?.accepted_coin_volume ?? q?.circulated_coins
  );

  const prizeValueUsd = q?.prize_value_usd != null ? Number(q.prize_value_usd) : null;
  const sentNetProfitUsd = q?.sent_net_profit_usd != null
    ? Number(q.sent_net_profit_usd)
    : (sent != null && q?.net_usd_per_gift != null ? Number(sent) * Number(q.net_usd_per_gift) : null);
  const netBalanceUsd = q?.net_balance_usd != null
    ? Number(q.net_balance_usd)
    : (sentNetProfitUsd != null && prizeValueUsd != null ? sentNetProfitUsd - prizeValueUsd : null);

  let profitStatus = q?.profit_status || null;
  if (!profitStatus && unchanged && q) {
    if (livePrizeCoins === 0n) profitStatus = 'zero_coin_prizes';
    else if (q.status === 'non_positive_margin') profitStatus = 'negative_margin_expense';
    else if (netBalanceUsd != null) profitStatus = netBalanceUsd >= 0 ? 'covered_profit' : 'expense_gap';
  }

  return {
    q,
    isV2,
    isV1,
    unchanged,
    livePrizeCoins,
    target,
    standardTarget,
    sent,
    remaining,
    percent,
    standardRemaining: standardProgress.remaining,
    circulatedCoins,
    prizeValueUsd,
    sentNetProfitUsd,
    netBalanceUsd,
    profitStatus,
    qualifiedRoomsCount: q?.qualified_rooms_count != null ? Number(q.qualified_rooms_count) : null,
    qualifiedBroadcastersCount: q?.qualified_broadcasters_count != null ? Number(q.qualified_broadcasters_count) : null,
    activeBroadcastersCount: q?.active_broadcasters_count != null ? Number(q.active_broadcasters_count) : null,
    qualifiedCreatorsCount: q?.qualified_creators_count != null ? Number(q.qualified_creators_count) : null,
    activeCreatorsCount: q?.active_creators_count != null ? Number(q.active_creators_count) : null,
    coinsEnabled: Boolean(q?.coins_enabled) || livePrizeCoins > 0n,
    isHonorsOnly: q?.status === 'honors_only' || (livePrizeCoins === 0n && Boolean(q?.competition_type?.startsWith('broadcaster_') || q?.competition_type?.startsWith('video_creator_'))),
  };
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
