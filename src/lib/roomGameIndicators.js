import { supabase } from '@/lib/supabaseClient';

export const GAME_BADGE_META = {
  spin: {
    key: 'spin',
    emoji: '🎡',
    labelKey: 's2.gamesLobby.spinName',
    defaultLabel: 'Spin Wheel',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
  },
  race: {
    key: 'race',
    emoji: '🪜',
    labelKey: 's2.gamesLobby.raceName',
    defaultLabel: 'Race Game',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200/80',
  },
  ludo: {
    key: 'ludo',
    emoji: '🎲',
    labelKey: 's2.gamesLobby.ludoName',
    defaultLabel: 'Famo Ludo',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200/80',
  },
  trivia: {
    key: 'trivia',
    emoji: '🧠',
    labelKey: 's2.gamesLobby.triviaName',
    defaultLabel: 'Trivia',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200/80',
  },
  pk: {
    key: 'pk',
    emoji: '⚔️',
    labelKey: 's2.gamesLobby.pkName',
    defaultLabel: 'PK Battle',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200/80',
  },
};

export async function fetchActiveRoomGamesSummary(roomIds = []) {
  try {
    const cleanIds = Array.isArray(roomIds)
      ? roomIds.filter(Boolean).map((id) => String(id))
      : [];
    const { data, error } = await supabase.rpc('get_active_room_games_summary', {
      p_room_ids: cleanIds.length ? cleanIds : null,
    });
    if (error) return {};
    const map = {};
    for (const row of data || []) {
      const rid = String(row.room_id || '');
      if (!rid) continue;
      map[rid] = {
        room_id: rid,
        active_games: Array.isArray(row.active_games) ? row.active_games : [],
        primary_game: row.primary_game || row.active_games?.[0] || null,
      };
    }
    return map;
  } catch {
    return {};
  }
}

export function getRoomActiveGameMeta(room) {
  const key = room?.active_game_summary?.primary_game || room?.active_games?.[0] || null;
  if (!key) return null;
  return GAME_BADGE_META[key] || GAME_BADGE_META.spin;
}
