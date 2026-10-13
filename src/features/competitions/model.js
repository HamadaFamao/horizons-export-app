export const MODES = ['sender', 'receiver'];
export const REWARD_KINDS = ['coins', 'vip', 'vehicle', 'accessory', 'profile_frame', 'title_badge'];
export const CLOSED_STATES = ['settled', 'archived', 'cancelled'];

export const GIFT_ACCEPTANCE_V1 = 'gift_acceptance_v1';
export function scoringContract(cycle) {
  return cycle.contract_version == null ? 'settled_at' : cycle.contract_version === GIFT_ACCEPTANCE_V1 ? GIFT_ACCEPTANCE_V1 : 'unknown';
}
// Presentation integrity only; authorization and finalization belong to the server.
export function validateLeaderboardResponse(cycle, result, mode) {
  if (!result.available) return result;
  if (result.mode !== mode) throw new Error('Leaderboard mode does not match the requested view.');
  const contract = scoringContract(cycle);
  if (contract === 'unknown' || (cycle.contract_version ?? null) !== (result.contract_version ?? null))
    throw new Error('Leaderboard scoring contract does not match this competition.');
  if (contract === GIFT_ACCEPTANCE_V1) {
    if (result.state !== cycle.state || typeof result.final !== 'boolean' || typeof result.rewards_granted !== 'boolean')
      throw new Error('Leaderboard state is not supported by the acceptance contract.');
    if (result.rewards_granted && (!['settled','archived'].includes(cycle.state) || cycle.cancellation_reason ||
      !result.final || !Number.isFinite(Date.parse(result.rewards_completed_at))))
      throw new Error('Leaderboard reward completion evidence is inconsistent.');
    if (result.final ? !Number.isFinite(Date.parse(result.closed_at)) : result.closed_at !== null)
      throw new Error('Leaderboard closure evidence is inconsistent.');
  }
  return result;
}
// Exact integer text from PostgreSQL; do not round bigint counts through Number.
export function quantityText(value, ar = false) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) throw Error('Unsafe Gift quantity.');
  if (!/^(0|[1-9][0-9]*)$/.test(String(value))) throw Error('Invalid Gift quantity.');
  return BigInt(value).toLocaleString(ar ? 'ar' : 'en');
}
export function leaderboardCycle(cycle, result) {
  if (!result?.competition) return cycle; // Existing closed/unavailable adapters.
  const snapshot = result.competition;
  if (snapshot.id !== cycle.id || snapshot.contract_version !== cycle.contract_version)
    throw Error('Leaderboard competition does not match the requested view.');
  return snapshot;
}
export function rankingPresentation(cycle, result) {
  const cancelled = cycle.state === 'cancelled' || Boolean(cycle.cancellation_reason);
  const matching = scoringContract(cycle) !== 'unknown' && (cycle.contract_version ?? null) === (result?.contract_version ?? null);
  const accepted = scoringContract(cycle) === GIFT_ACCEPTANCE_V1;
  const eligible = (accepted ? ['settlement_pending', 'settled', 'archived'] : ['settled', 'archived']).includes(cycle.state);
  const closure = !accepted || (result?.state === cycle.state && Number.isFinite(Date.parse(result?.closed_at)));
  const final = !cancelled && matching && eligible && closure && result?.final === true;
  // Only an explicit completion assertion from the read authority can confirm rewards.
  const granted = final && accepted && ['settled','archived'].includes(cycle.state) &&
    result.rewards_granted === true && Number.isFinite(Date.parse(result.rewards_completed_at));
  return { final, rewards: granted ? 'granted' : final && accepted && result.rewards_granted === false ? 'pending' : 'unconfirmed' };
}
export const competitionPath = id => '/championships/' + encodeURIComponent(id);
export const clone = value => structuredClone(value);
export function safeArtwork(value) {
  if (typeof value !== 'string' || /[\\\s]/.test(value)) return null;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? value : null; } catch { return null; }
}
export function tierForRank(tiers, mode, rank) {
  return (tiers || []).find(t => t.mode === mode && rank >= t.rank_from && rank <= t.rank_to) || null;
}
export function winnerCount(tiers, mode) {
  return (tiers || []).filter(t => t.mode === mode).reduce((total, t) => total + t.rank_to - t.rank_from + 1, 0);
}
export function groupCompetitions(cycles) {
  return {
    active: cycles.filter(c => c.state === 'active'),
    upcoming: cycles.filter(c => c.state === 'scheduled'),
    finished: cycles.filter(c => ['settlement_pending', 'settled', 'archived', 'cancelled'].includes(c.state)),
  };
}
export function countdown(cycle, serverNow) {
  if (cycle.cancellation_reason) return { kind: 'cancelled', seconds: 0 };
  if (cycle.state === 'draft') return { kind: 'draft', seconds: 0 };
  if (['cancelled', 'settled', 'archived', 'settlement_pending'].includes(cycle.state)) return { kind: cycle.state, seconds: 0 };
  if (!Number.isFinite(serverNow)) return { kind: 'syncing', seconds: 0 };
  const start = Date.parse(cycle.starts_at), end = Date.parse(cycle.ends_at);
  if (serverNow >= end) return { kind: 'refresh', seconds: 0 };
  if (serverNow < start) return { kind: 'starts', seconds: Math.ceil((start - serverNow) / 1000) };
  return { kind: cycle.state === 'active' ? 'ends' : 'refresh', seconds: cycle.state === 'active' ? Math.ceil((end - serverNow) / 1000) : 0 };
}
export function durationText(seconds, arabic = false) {
  const d = Math.floor(seconds / 86400), h = Math.floor(seconds % 86400 / 3600), m = Math.floor(seconds % 3600 / 60), s = seconds % 60;
  return d + (arabic ? ' ي ' : 'd ') + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
export function periodText(cycle, arabic = false) {
  try {
    const format = new Intl.DateTimeFormat(arabic ? 'ar' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: cycle.timezone });
    return format.format(new Date(cycle.starts_at)) + ' — ' + format.format(new Date(cycle.ends_at)) + ' · ' + cycle.timezone;
  } catch { return arabic ? 'الموعد غير محدد' : 'Schedule not set'; }
}
export function statusText(state, ar = false) {
  const labels = {
    draft: ['Draft', 'مسودة'], scheduled: ['Upcoming', 'قريبًا'], active: ['Live now', 'جارية الآن'],
    settlement_pending: ['Ended · results pending', 'انتهت · النتائج قيد المراجعة'],
    settled: ['Final results', 'النتائج النهائية'], archived: ['Archived results', 'أرشيف النتائج'], cancelled: ['Cancelled', 'ملغاة'],
  };
  return (labels[state] || ['Unavailable', 'غير متاحة'])[ar ? 1 : 0];
}
export function visibleLeaderboard(result, cycle) {
  const limit = Math.min(200, Math.max(50, cycle.leaderboard_display_limit));
  return { ...result, rows: (result?.rows || []).filter(r => r.rank > 0 && r.rank <= limit).sort((a, b) => a.rank - b.rank) };
}
export function newDraft(serverTime, catalog = []) {
  const start = new Date(Date.parse(serverTime) + 7 * 86400000), end = new Date(start.getTime() + 7 * 86400000);
  return {
    id: null, revision: 0, state: 'draft', title: 'Weekly Gift Championship', competition_type: 'weekly_gift',
    cycle_date: start.toISOString().slice(0, 10), timezone: 'UTC', starts_at: start.toISOString(), ends_at: end.toISOString(),
    featured_gift_id: catalog.find(g => g.is_active)?.id ?? null, gift_override_id: null,
    gift_pool: catalog.filter(g => g.is_active).map((g, i) => ({ gift_id: g.id, enabled: true, rotation_order: i })),
    banner: { image_url: '', alt: '' }, eligibility_text: '', leaderboard_display_limit: 50,
    reward_tiers: [[1, 1], [2, 2], [3, 3], [4, 10]].map(([from, to], i) => ({ id: 'new-sender-' + i, mode: 'sender', rank_from: from, rank_to: to, rewards: [] })),
  };
}
// UI validation only. A future trusted server adapter must independently validate every command.
export function validateDraft(draft, catalog) {
  const errors = [];
  if (!draft.title?.trim() || draft.title.trim().length > 160) errors.push('Add a title of 1–160 characters.');
  if (draft.state !== 'draft') errors.push('Only drafts can be edited.');
  if (draft.competition_type !== 'weekly_gift') errors.push('Only Weekly Gift is available in this version.');
  if (!Number.isFinite(Date.parse(draft.starts_at)) || !Number.isFinite(Date.parse(draft.ends_at)) || Date.parse(draft.ends_at) <= Date.parse(draft.starts_at)) errors.push('End must be after start.');
  try { new Intl.DateTimeFormat('en', { timeZone: draft.timezone }).format(); } catch { errors.push('Use a valid timezone.'); }
  if (!Number.isInteger(draft.leaderboard_display_limit) || draft.leaderboard_display_limit < 50 || draft.leaderboard_display_limit > 200) errors.push('Leaderboard display must be between 50 and 200.');
  const eligible = (draft.gift_pool || []).filter(p => p.enabled && catalog.some(g => g.id === p.gift_id && g.is_active)).map(p => p.gift_id);
  if (!eligible.length) errors.push('Select at least one active Gift for the weekly pool.');
  if (!eligible.includes(draft.featured_gift_id)) errors.push('The featured Gift must be active and in the approved pool.');
  if (draft.gift_override_id != null && !eligible.includes(draft.gift_override_id)) errors.push('The weekly override must be in the active pool.');
  if (draft.banner?.image_url && !safeArtwork(draft.banner.image_url)) errors.push('Use a local image path or an HTTPS artwork URL.');
  for (const mode of MODES) {
    const tiers = (draft.reward_tiers || []).filter(t => t.mode === mode).sort((a, b) => a.rank_from - b.rank_from);
    tiers.forEach((tier, i) => {
      if (!Number.isInteger(tier.rank_from) || !Number.isInteger(tier.rank_to) || tier.rank_from < 1 || tier.rank_to < tier.rank_from || tier.rank_to > 10000) errors.push('Use valid winner positions from 1 to 10000.');
      if (i && tier.rank_from <= tiers[i - 1].rank_to) errors.push('Winner tiers cannot overlap within the same leaderboard.');
      if (tier.rewards.length > 32) errors.push('Use at most 32 rewards per tier.');
      for (const reward of tier.rewards) {
        if (!REWARD_KINDS.includes(reward.kind)) errors.push('Unknown reward type.');
        if (reward.kind === 'coins' && (!Number.isInteger(reward.amount) || reward.amount < 1 || reward.amount > 999999999)) errors.push('Set a positive integer Coin amount.');
        if (reward.kind === 'vip' && (!Number.isInteger(reward.tier) || reward.tier < 1 || reward.tier > 4 || !Number.isInteger(reward.days) || reward.days < 1 || reward.days > 999)) errors.push('VIP needs a level from 1–4 and a duration from 1–999 days.');
        if (!['coins', 'vip'].includes(reward.kind)) {
          if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reward.item_id || '') || !Number.isInteger(reward.revision) || reward.revision < 1 || reward.revision > 999999999) errors.push('Select a catalog item and a valid pinned revision for each cosmetic reward.');
          if (reward.duration_days != null && (!Number.isInteger(reward.duration_days) || reward.duration_days < 1 || reward.duration_days > 9999)) errors.push('Set a valid cosmetic duration or leave it permanent.');
        }
      }
    });
  }
  if ((draft.reward_tiers || []).some(t => !MODES.includes(t.mode))) errors.push('Unknown leaderboard mode.');
  return [...new Set(errors)];
}
export function rewardName(reward, ar = false) {
  const names = { coins: ['Coins', 'Coins'], vip: ['VIP', 'VIP'], vehicle: ['Vehicle', 'مركبة'], accessory: ['Accessory', 'إكسسوار'], profile_frame: ['Profile frame', 'إطار الملف'], title_badge: ['Title / badge', 'لقب / شارة'] };
  return (names[reward.kind] || ['Reward', 'جائزة'])[ar ? 1 : 0];
}
export function rewardDetail(reward, ar = false) {
  if (reward.kind === 'coins') return reward.amount ? Number(reward.amount).toLocaleString(ar ? 'ar' : 'en') + ' Coins' : (ar ? 'القيمة لم تُحدد' : 'Amount not set');
  if (reward.kind === 'vip') return (ar ? 'المستوى ' : 'Level ') + (reward.tier || '—') + ' · ' + (reward.days || '—') + (ar ? ' أيام' : ' days');
  return reward.duration_days ? reward.duration_days + (ar ? ' أيام' : ' days') : (ar ? 'حسب العنصر المحدد' : 'Configured catalog item');
}
