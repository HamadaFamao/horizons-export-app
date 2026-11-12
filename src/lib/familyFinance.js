const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;

export function payoutProgress(tiers, gems) {
  const amount = Math.max(0, number(gems));
  const ordered = [...tiers].filter(t => number(t.min_gems) > 0).sort((a, b) => a.min_gems - b.min_gems);
  const current = [...ordered].reverse().find(t => amount >= number(t.min_gems) && (t.max_gems == null || amount <= number(t.max_gems))) || null;
  const next = ordered.find(t => number(t.min_gems) > amount) || null;
  const base = current ? number(current.min_gems) : 0;
  return { current, next, amount, ordered, remaining: next ? number(next.min_gems) - amount : 0,
    percent: next ? Math.min(100, Math.max(0, (amount - base) / (number(next.min_gems) - base) * 100)) : ordered.length ? 100 : 0 };
}

export function familyReportRows(members, ownerUserId) {
  return members.filter(m => m.user_id !== ownerUserId).map(m => ({
    user_id: m.user_id, name: m.profile?.name || 'Unknown', profile_id: m.profile?.profile_id,
    method: m.withdrawal_method || 'agent', before: number(m.gems_before_join), carried: number(m.carried_over_gems),
    after: number(m.gems_after_join), total: number(m.current_gems), agentShare: number(m.agent_share_gems),
    withdrawable: number(m.withdrawable_gems), memberUsd: m.payout_usd == null ? null : number(m.payout_usd), agentUsd: null,
  })).sort((a, b) => b.total - a.total);
}

export function reportTotals(rows) {
  return rows.reduce((sum, row) => ({ total: sum.total + row.total, commission: sum.commission + row.agentShare, withdrawable: sum.withdrawable + row.withdrawable }), { total: 0, commission: 0, withdrawable: 0 });
}
