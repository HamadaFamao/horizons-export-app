import { supabase } from '@/lib/supabaseClient';

export const LIVE_LEADERBOARD_TABS = ['hosts', 'pk', 'supporters', 'active'];
export const LIVE_LEADERBOARD_PERIODS = ['daily', 'weekly', 'monthly'];

export function normalizeLeaderboardTab(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return LIVE_LEADERBOARD_TABS.includes(clean) ? clean : 'hosts';
}

export function normalizeLeaderboardPeriod(raw) {
  const clean = String(raw || '').trim().toLowerCase();
  return LIVE_LEADERBOARD_PERIODS.includes(clean) ? clean : 'daily';
}

export async function fetchLiveBroadcastLeaderboard({
  tab = 'hosts',
  period = 'daily',
  limit = 50,
} = {}) {
  const safeTab = normalizeLeaderboardTab(tab);
  const safePeriod = normalizeLeaderboardPeriod(period);
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);

  const { data, error } = await supabase.rpc('get_live_broadcast_leaderboard', {
    p_tab: safeTab,
    p_period: safePeriod,
    p_limit: safeLimit,
  });

  if (error) throw error;

  const payload = data && typeof data === 'object' ? data : {};
  return {
    tab: normalizeLeaderboardTab(payload.tab || safeTab),
    period: normalizeLeaderboardPeriod(payload.period || safePeriod),
    period_start: payload.period_start || null,
    live_now_count: Number(payload.live_now_count || 0),
    total_ranked: Number(payload.total_ranked || 0),
    entries: Array.isArray(payload.entries) ? payload.entries : [],
    my_rank: payload.my_rank && typeof payload.my_rank === 'object' ? payload.my_rank : null,
  };
}

export function formatLiveDuration(minutes, isAr = false) {
  const total = Math.max(0, Math.floor(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours <= 0) {
    return isAr ? `${mins}د` : `${mins}m`;
  }
  if (mins === 0) {
    return isAr ? `${hours}س` : `${hours}h`;
  }
  return isAr ? `${hours}س ${mins}د` : `${hours}h ${mins}m`;
}

export function getLiveWatchPath(entry) {
  if (!entry) return '/live';
  if (entry.active_channel_id) {
    return `/live/channel/${entry.active_channel_id}`;
  }
  if (entry.active_broadcast_id) {
    return `/live/${entry.active_broadcast_id}`;
  }
  return '/live';
}

export function getLeaderboardProfilePath(entry) {
  if (!entry) return '/';
  const identifier = entry.profile_id || entry.user_id;
  return identifier ? `/u/${identifier}` : '/';
}
