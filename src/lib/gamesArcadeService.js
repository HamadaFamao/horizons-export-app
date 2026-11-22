import { supabase } from '@/lib/supabaseClient';
import { fetchActiveRoomGamesSummary } from '@/lib/roomGameIndicators';

export async function fetchArcadeSpinLobby({ focusSessionId = null, inviteCode = null } = {}) {
  const { data, error } = await supabase.rpc('list_arcade_spin_lobby', {
    p_focus_session_id: focusSessionId || null,
    p_invite_code: inviteCode || null,
  });
  if (error) throw error;
  return data || {
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
    focused_session: null,
    staff_practice: false,
  };
}

export async function createArcadeSpinSession({
  mode = 'public',
  maxPlayers = 4,
  entryCost = 100,
  autoJoin = true,
} = {}) {
  const { data, error } = await supabase.rpc('create_arcade_spin_session', {
    p_mode: mode,
    p_max_players: Number(maxPlayers),
    p_entry_cost: Number(entryCost),
    p_auto_join: Boolean(autoJoin),
  });
  if (error) throw error;
  return data;
}

export async function joinArcadeSpinSession(sessionId = null, inviteCode = null) {
  const { data, error } = await supabase.rpc('join_arcade_spin_session', {
    p_session_id: sessionId || null,
    p_invite_code: inviteCode || null,
  });
  if (error) throw error;
  return data;
}

export async function quickJoinArcadeSpin(minCost = 100, maxCost = 500) {
  const { data, error } = await supabase.rpc('quick_join_arcade_spin', {
    p_min_cost: Number(minCost),
    p_max_cost: Number(maxCost),
  });
  if (error) throw error;
  return data;
}

export async function leaveArcadeSpinSession(sessionId) {
  const { data, error } = await supabase.rpc('leave_arcade_spin_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function cancelArcadeSpinSession(sessionId) {
  const { data, error } = await supabase.rpc('cancel_arcade_spin_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function triggerArcadeSpinSession(sessionId) {
  const { data, error } = await supabase.rpc('trigger_arcade_spin_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function requestArcadeSpinRematch(sessionId) {
  const { data, error } = await supabase.rpc('request_arcade_spin_rematch', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function finishArcadeSpinSession(sessionId) {
  const { data, error } = await supabase.rpc('finish_arcade_spin_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function listInvitableArcadeFriends(search = '') {
  const { data, error } = await supabase.rpc('list_invitable_arcade_friends', {
    p_search: search || null,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function inviteFriendToArcadeSpin(sessionId, friendId) {
  const { data, error } = await supabase.rpc('invite_friend_to_arcade_spin', {
    p_session_id: sessionId,
    p_friend_id: friendId,
  });
  if (error) throw error;
  return data;
}

export async function fetchGamesArcadeLeaderboard(period = '7d', limit = 25) {
  const { data, error } = await supabase.rpc('get_games_arcade_leaderboard', {
    p_period: period,
    p_limit: Number(limit || 25),
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function fetchArcadeHonorAndRewards() {
  const { data, error } = await supabase.rpc('get_arcade_honor_and_rewards');
  if (error) throw error;
  return data || { settings: { rank_rewards: [] }, honor_podium: [], latest_distribution: null };
}

export async function adminSaveArcadeRewardSettings({
  rankRewards,
  bannerTitleAr,
  bannerTitleEn,
}) {
  const { data, error } = await supabase.rpc('admin_save_arcade_reward_settings', {
    p_rank_rewards: rankRewards,
    p_banner_title_ar: bannerTitleAr || null,
    p_banner_title_en: bannerTitleEn || null,
  });
  if (error) throw error;
  return data;
}

export async function adminDistributeArcadeWeeklyRewards(note = '') {
  const { data, error } = await supabase.rpc('admin_distribute_arcade_weekly_rewards', {
    p_note: note || null,
  });
  if (error) throw error;
  return data;
}

export async function fetchLiveGamingRooms() {
  try {
    const summaryMap = await fetchActiveRoomGamesSummary([]);
    const roomIds = Object.keys(summaryMap);
    if (!roomIds.length) return [];
    const { data, error } = await supabase
      .from('live_rooms')
      .select('id, title, topic, avatar_url, is_locked')
      .in('id', roomIds.slice(0, 12))
      .eq('is_active', true)
      .eq('visibility', 'public');
    if (error || !Array.isArray(data)) return [];
    return data.map((room) => ({
      ...room,
      active_games: summaryMap[String(room.id)]?.active_games || [],
      primary_game: summaryMap[String(room.id)]?.primary_game || 'spin',
    }));
  } catch {
    return [];
  }
}

export async function fetchArcadeRaceLobby({ focusSessionId = null, inviteCode = null } = {}) {
  const { data, error } = await supabase.rpc('list_arcade_race_lobby', {
    p_focus_session_id: focusSessionId || null,
    p_invite_code: inviteCode || null,
  });
  if (error) throw error;
  return data || {
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
    focused_session: null,
    staff_practice: false,
  };
}

export async function createArcadeRaceSession({
  mode = 'public',
  maxPlayers = 4,
  entryCost = 100,
  teamMode = false,
  autoJoin = true,
} = {}) {
  const { data, error } = await supabase.rpc('create_arcade_race_session', {
    p_mode: mode,
    p_max_players: Number(maxPlayers),
    p_entry_cost: Number(entryCost),
    p_team_mode: Boolean(teamMode),
    p_auto_join: Boolean(autoJoin),
  });
  if (error) throw error;
  return data;
}

export async function joinArcadeRaceSession(sessionId = null, inviteCode = null) {
  const { data, error } = await supabase.rpc('join_arcade_race_session', {
    p_session_id: sessionId || null,
    p_invite_code: inviteCode || null,
  });
  if (error) throw error;
  return data;
}

export async function quickJoinArcadeRace(minCost = 100, maxCost = 500) {
  const { data, error } = await supabase.rpc('quick_join_arcade_race', {
    p_min_cost: Number(minCost),
    p_max_cost: Number(maxCost),
  });
  if (error) throw error;
  return data;
}

export async function leaveArcadeRaceSession(sessionId) {
  const { data, error } = await supabase.rpc('leave_arcade_race_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function cancelArcadeRaceSession(sessionId) {
  const { data, error } = await supabase.rpc('cancel_arcade_race_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function startArcadeRaceSession(sessionId) {
  const { data, error } = await supabase.rpc('start_arcade_race_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function rollArcadeRaceDice(sessionId, timeoutAuto = false) {
  const { data, error } = await supabase.rpc('roll_arcade_race_dice', {
    p_session_id: sessionId,
    p_timeout_auto: Boolean(timeoutAuto),
  });
  if (error) throw error;
  return data;
}

export async function resignArcadeRaceSession(sessionId) {
  const { data, error } = await supabase.rpc('resign_arcade_race_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function requestArcadeRaceRematch(sessionId) {
  const { data, error } = await supabase.rpc('request_arcade_race_rematch', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function inviteFriendToArcadeRace(sessionId, friendId) {
  const { data, error } = await supabase.rpc('invite_friend_to_arcade_race', {
    p_session_id: sessionId,
    p_friend_id: friendId,
  });
  if (error) throw error;
  return data;
}

export async function fetchArcadeLudoLobby({ focusSessionId = null, inviteCode = null } = {}) {
  const { data, error } = await supabase.rpc('list_arcade_ludo_lobby', {
    p_focus_session_id: focusSessionId || null,
    p_invite_code: inviteCode || null,
  });
  if (error) throw error;
  return data || {
    public_sessions: [],
    friends_sessions: [],
    my_invites: [],
    focused_session: null,
    staff_practice: false,
  };
}

export async function createArcadeLudoSession({
  mode = 'public',
  maxPlayers = 4,
  entryCost = 100,
  teamMode = false,
  gameVariant = 'classic',
  autoJoin = true,
} = {}) {
  const { data, error } = await supabase.rpc('create_arcade_ludo_session', {
    p_mode: mode,
    p_max_players: Number(maxPlayers),
    p_entry_cost: Number(entryCost),
    p_team_mode: Boolean(teamMode),
    p_game_variant: gameVariant === 'flash' ? 'flash' : 'classic',
    p_auto_join: Boolean(autoJoin),
  });
  if (error) throw error;
  return data;
}

export async function joinArcadeLudoSession(sessionId = null, inviteCode = null) {
  const { data, error } = await supabase.rpc('join_arcade_ludo_session', {
    p_session_id: sessionId || null,
    p_invite_code: inviteCode || null,
  });
  if (error) throw error;
  return data;
}

export async function quickJoinArcadeLudo(minCost = 100, maxCost = 500, gameVariant = null) {
  const { data, error } = await supabase.rpc('quick_join_arcade_ludo', {
    p_min_cost: Number(minCost),
    p_max_cost: Number(maxCost),
    p_game_variant: gameVariant || null,
  });
  if (error) throw error;
  return data;
}

export async function leaveArcadeLudoSession(sessionId) {
  const { data, error } = await supabase.rpc('leave_arcade_ludo_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function cancelArcadeLudoSession(sessionId) {
  const { data, error } = await supabase.rpc('cancel_arcade_ludo_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function startArcadeLudoSession(sessionId) {
  const { data, error } = await supabase.rpc('start_arcade_ludo_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function setArcadeLudoTeams(sessionId, assignments) {
  const { data, error } = await supabase.rpc('set_arcade_ludo_teams', {
    p_session_id: sessionId,
    p_assignments: assignments,
  });
  if (error) throw error;
  return data;
}

export async function rollArcadeLudoDice(sessionId, timeoutAuto = false) {
  const { data, error } = await supabase.rpc('roll_arcade_ludo_dice', {
    p_session_id: sessionId,
    p_timeout_auto: Boolean(timeoutAuto),
  });
  if (error) throw error;
  return data;
}

export async function moveArcadeLudoPiece(sessionId, pieceNumber, timeoutAuto = false) {
  const { data, error } = await supabase.rpc('move_arcade_ludo_piece', {
    p_session_id: sessionId,
    p_piece_number: pieceNumber == null ? null : Number(pieceNumber),
    p_timeout_auto: Boolean(timeoutAuto),
  });
  if (error) throw error;
  return data;
}

export async function resignArcadeLudoSession(sessionId) {
  const { data, error } = await supabase.rpc('resign_arcade_ludo_session', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function requestArcadeLudoRematch(sessionId) {
  const { data, error } = await supabase.rpc('request_arcade_ludo_rematch', {
    p_session_id: sessionId,
  });
  if (error) throw error;
  return data;
}

export async function inviteFriendToArcadeLudo(sessionId, friendId) {
  const { data, error } = await supabase.rpc('invite_friend_to_arcade_ludo', {
    p_session_id: sessionId,
    p_friend_id: friendId,
  });
  if (error) throw error;
  return data;
}

export async function listLiveTriviaHosts() {
  const { data, error } = await supabase.rpc('list_live_trivia_hosts');
  if (error) throw error;
  return data || {
    server_time: null,
    sessions: [],
    my_room: null,
    my_broadcast: null,
  };
}
