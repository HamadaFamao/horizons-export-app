import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  Loader2,
  Mic,
  Lock,
  Unlock,
  Plus,
  Sparkles,
  RefreshCw,
  Heart,
  Users,
  Crown,
  Medal,
  Search,
  X,
  Home,
  Pin,
  Swords,
  Gamepad2,
} from 'lucide-react';
import DisplayLocation from '@/components/visual/DisplayLocation';
import CreateRoomModal from '@/components/CreateRoomModal';
import { BusinessCategoryChip, PromotedDisclosureChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { getRoomsBusinessMeta } from '@/lib/phase6Service';
import { fetchActiveDemoVisitorCounts } from '@/lib/demoVisitorsService';
import { fetchActiveRoomGamesSummary, getRoomActiveGameMeta } from '@/lib/roomGameIndicators';
import SpinWheelIcon from '@/components/games/SpinWheelIcon';
import RaceGameIcon from '@/components/games/RaceGameIcon';
import LudoGameIcon from '@/components/games/LudoGameIcon';
import TriviaGameIcon from '@/components/games/TriviaGameIcon';
import FamoHeartMark from '@/components/FamoHeartMark';
import { formatCompactTapCount } from '@/lib/roomTapCount';

function renderActiveGameIcon(activeGameMeta) {
  if (activeGameMeta?.key === 'spin') return <SpinWheelIcon className="w-3 h-3" />;
  if (activeGameMeta?.key === 'race') return <RaceGameIcon className="w-3 h-3" />;
  if (activeGameMeta?.key === 'ludo') return <LudoGameIcon className="w-3 h-3" />;
  if (activeGameMeta?.key === 'trivia') return <TriviaGameIcon className="w-3 h-3" />;
  if (activeGameMeta?.key === 'pk') return <Swords className="w-3 h-3" aria-hidden="true" />;
  return <Gamepad2 className="w-3 h-3" aria-hidden="true" />;
}

const DEFAULT_ROOMS_ERROR = '__DEFAULT_ROOMS_LOAD_ERROR__';
const ROOM_SELECT_FIELDS =
  'id,title,topic,description,category,visibility,mic_mode,avatar_url,is_locked,lock_expires_at,max_mics,mic_plan_seats,mic_plan_expires_at,is_active,status,created_at,owner_user_id,public_room_id,business_page_id';
const ROOMS_CACHE_TTL_MS = 15_000;

let roomsLobbyCache = null;

function readFreshRoomsCache(userId) {
  const userKey = userId ? String(userId) : 'guest';
  if (
    !roomsLobbyCache ||
    roomsLobbyCache.userKey !== userKey ||
    !Array.isArray(roomsLobbyCache.rooms) ||
    Date.now() - Number(roomsLobbyCache.fetchedAt || 0) >= ROOMS_CACHE_TTL_MS
  ) {
    return null;
  }
  return roomsLobbyCache;
}

function writeRoomsCache(userId, rooms, followedIds = null) {
  const userKey = userId ? String(userId) : 'guest';
  const prevFollowed =
    roomsLobbyCache?.userKey === userKey && Array.isArray(roomsLobbyCache.followedIds)
      ? roomsLobbyCache.followedIds
      : [];
  roomsLobbyCache = {
    userKey,
    rooms: Array.isArray(rooms) ? rooms : [],
    followedIds: Array.isArray(followedIds) ? followedIds : prevFollowed,
    fetchedAt: Date.now(),
  };
}

const ROOM_WINNER_BADGE_META = {
  1: {
    rank: 1,
    labelKey: 's2.roomsLobby.dailyWinnerRank1',
    defaultLabel: 'Room of the Day #1',
    pillClass:
      'bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 text-amber-950 border-amber-500/90 shadow-md shadow-amber-950/25 dark:from-amber-400 dark:via-yellow-300 dark:to-amber-500 dark:text-slate-950 dark:border-amber-200/80',
    cardClass:
      'border-amber-400/90 ring-2 ring-amber-400/45 shadow-md shadow-amber-500/15 dark:border-amber-400/75 dark:ring-amber-400/35',
  },
  2: {
    rank: 2,
    labelKey: 's2.roomsLobby.dailyWinnerRank2',
    defaultLabel: 'Top Room #2',
    pillClass:
      'bg-gradient-to-r from-slate-200 via-white to-slate-300 text-slate-900 border-slate-400/90 shadow-md shadow-slate-950/25 dark:from-slate-300 dark:via-slate-100 dark:to-slate-400 dark:text-slate-950 dark:border-slate-200/80',
    cardClass:
      'border-slate-400/90 ring-2 ring-slate-300/60 shadow-md shadow-slate-400/15 dark:border-slate-400/70 dark:ring-slate-400/35',
  },
  3: {
    rank: 3,
    labelKey: 's2.roomsLobby.dailyWinnerRank3',
    defaultLabel: 'Top Room #3',
    pillClass:
      'bg-gradient-to-r from-orange-300 via-amber-200 to-orange-400 text-orange-950 border-orange-500/90 shadow-md shadow-orange-950/25 dark:from-orange-400 dark:via-amber-300 dark:to-orange-500 dark:text-slate-950 dark:border-orange-200/80',
    cardClass:
      'border-orange-400/90 ring-2 ring-orange-400/45 shadow-md shadow-orange-500/15 dark:border-orange-400/70 dark:ring-orange-400/35',
  },
};

function chunkArray(items, size = 40) {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

function isRoomEffectivelyLocked(room) {
  if (!room?.is_locked) return false;
  if (!room?.lock_expires_at) return true;
  const expiresMs = new Date(room.lock_expires_at).getTime();
  return Number.isFinite(expiresMs) && expiresMs > Date.now();
}

function isVideoMediaUrl(url) {
  return /\.(mp4|webm|mov)(\?.*)?$/i.test(String(url || '').trim());
}

export default function RoomsLobby() {
  const navigate = useNavigate();
  const { user, session } = useAuth();
  const { t, i18n } = useTranslation();
  const currentUserId = user?.id || session?.user?.id || null;

  const [rooms, setRooms] = useState(
    () => readFreshRoomsCache(currentUserId)?.rooms || []
  );
  const [recentRoomIds, setRecentRoomIds] = useState([]);
  const [followedRoomIds, setFollowedRoomIds] = useState(
    () => new Set(readFreshRoomsCache(currentUserId)?.followedIds || [])
  );
  const [failedCoverIds, setFailedCoverIds] = useState(() => new Set());
  const [activeTab, setActiveTab] = useState('popular');
  const [loading, setLoading] = useState(() => !readFreshRoomsCache(currentUserId));
  const [revalidating, setRevalidating] = useState(false);
  const [err, setErr] = useState('');
  const [openCreate, setOpenCreate] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const createParam = searchParams.get('create') === '1';
  const nextGameParam = searchParams.get('nextGame') || '';
  const autoCreateHandledRef = useRef(false);
  const fetchVersionRef = useRef(0);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;

  const markCoverFailed = useCallback((roomId) => {
    const key = String(roomId || '');
    if (!key) return;
    setFailedCoverIds((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const fetchRooms = useCallback(
    async ({ silent = false } = {}) => {
      const requestVersion = ++fetchVersionRef.current;
      const hasExistingRooms = roomsRef.current.length > 0;
      const blocking = !silent && !hasExistingRooms;
      setErr('');
      if (blocking) {
        setLoading(true);
      } else {
        setRevalidating(true);
      }

      try {
        if (currentUserId) {
          void Promise.resolve(
            supabase.rpc('cleanup_stale_live_room_participants', {
              p_room_id: null,
              p_idle_seconds: 90,
            })
          ).catch(() => {});
        }

        let roomsQuery = supabase
          .from('live_rooms')
          .select(ROOM_SELECT_FIELDS)
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(500);

        if (currentUserId) {
          roomsQuery = roomsQuery.or(
            `visibility.eq.public,owner_user_id.eq.${currentUserId}`
          );
        } else {
          roomsQuery = roomsQuery.eq('visibility', 'public');
        }

        const ownRoomPromise = currentUserId
          ? supabase
              .from('live_rooms')
              .select(ROOM_SELECT_FIELDS)
              .eq('owner_user_id', currentUserId)
              .eq('is_active', true)
              .maybeSingle()
          : Promise.resolve({ data: null });

        const [{ data, error }, ownRes] = await Promise.all([
          roomsQuery,
          ownRoomPromise,
        ]);
        if (error) throw error;
        if (requestVersion !== fetchVersionRef.current) return;

        const rawRooms = Array.isArray(data) ? [...data] : [];
        if (
          ownRes?.data?.id &&
          !rawRooms.some((r) => String(r.id) === String(ownRes.data.id))
        ) {
          rawRooms.unshift(ownRes.data);
        }

        const baseRooms = rawRooms.filter(
          (r) =>
            r.is_active !== false &&
            (r.visibility !== 'hidden' ||
              (currentUserId && String(r.owner_user_id) === String(currentUserId)))
        );

        if (baseRooms.length === 0) {
          setRooms([]);
          setFailedCoverIds(new Set());
          writeRoomsCache(currentUserId, []);
          return;
        }

        const roomIds = baseRooms.map((r) => r.id).filter(Boolean);
        const chunks = chunkArray(roomIds, 40);
        const freshCutoff = new Date(Date.now() - 120 * 1000).toISOString();

        const [
          participantResults,
          followsResults,
          metaMap,
          demoCountsMap,
          activeGamesMap,
          winnerBadgesList,
          dailyEngagementRows,
        ] = await Promise.all([
          Promise.all(
            chunks.map((chunk) =>
              supabase
                .from('live_room_participants')
                .select('room_id, user_id')
                .in('room_id', chunk)
                .is('left_at', null)
                .not('is_banned', 'is', true)
                .or(`last_seen_at.is.null,last_seen_at.gt.${freshCutoff}`)
                .limit(1000)
            )
          ),
          Promise.all(
            chunks.map((chunk) =>
              supabase
                .from('live_room_follows')
                .select('room_id')
                .in('room_id', chunk)
                .limit(1000)
            )
          ),
          getRoomsBusinessMeta(roomIds).catch(() => ({})),
          currentUserId
            ? fetchActiveDemoVisitorCounts('voice_room').catch(() => ({}))
            : Promise.resolve({}),
          fetchActiveRoomGamesSummary(roomIds).catch(() => ({})),
          Promise.resolve(supabase.rpc('get_active_room_winner_badges'))
            .then(({ data: badgeData, error: badgeErr }) =>
              badgeErr || !Array.isArray(badgeData) ? [] : badgeData
            )
            .catch(() => []),
          Promise.resolve(supabase.rpc('get_rooms_daily_engagement_scores', { p_room_ids: roomIds }))
            .then(({ data: engData, error: engErr }) =>
              engErr || !Array.isArray(engData) ? [] : engData
            )
            .catch(() => []),
        ]);

        if (requestVersion !== fetchVersionRef.current) return;

        const dailyEngagementByRoomId = {};
        for (const row of Array.isArray(dailyEngagementRows) ? dailyEngagementRows : []) {
          const rid = String(row?.room_id || '');
          if (rid) dailyEngagementByRoomId[rid] = Number(row?.total_points || 0);
        }

        const winnerBadgeByRoomId = {};
        for (const badge of Array.isArray(winnerBadgesList)
          ? winnerBadgesList
          : []) {
          const rid = String(badge?.room_id || '');
          const rankNum = Number(badge?.rank);
          if (!rid || ![1, 2, 3].includes(rankNum)) continue;
          const existing = winnerBadgeByRoomId[rid];
          if (!existing || rankNum < existing.rank) {
            winnerBadgeByRoomId[rid] = {
              competition_id: badge.competition_id || null,
              room_id: rid,
              owner_user_id: badge.owner_user_id || null,
              rank: rankNum,
              score: badge.score != null ? String(badge.score) : null,
              cycle_date: badge.cycle_date || null,
              awarded_at: badge.awarded_at || null,
              expires_at: badge.expires_at || null,
            };
          }
        }

        const participantSetsByRoom = {};
        for (const res of participantResults) {
          for (const row of res?.data || []) {
            const rid = String(row.room_id || '');
            const uid = String(row.user_id || '');
            if (!rid || !uid) continue;
            if (!participantSetsByRoom[rid])
              participantSetsByRoom[rid] = new Set();
            participantSetsByRoom[rid].add(uid);
          }
        }

        const followsByRoomId = {};
        for (const res of followsResults) {
          for (const row of res?.data || []) {
            const rid = String(row.room_id || '');
            if (!rid) continue;
            followsByRoomId[rid] = (followsByRoomId[rid] || 0) + 1;
          }
        }

        const mergedRooms = baseRooms.map((room) => {
          const rid = String(room.id);
          const realSet = participantSetsByRoom[rid] || new Set();
          const demoCount = Math.max(0, Number(demoCountsMap?.[rid] || 0));
          const totalParticipants = realSet.size + demoCount;
          const meta = metaMap[room.id] || metaMap[rid] || null;
          const gameSummary = activeGamesMap[rid] || null;
          const winnerBadge = winnerBadgeByRoomId[rid] || null;
          return {
            ...room,
            participant_count: totalParticipants,
            follows_count: followsByRoomId[rid] || 0,
            business_page: meta?.business_page || null,
            business_name:
              meta?.business_name || meta?.business_page?.name || null,
            is_promoted: Boolean(meta?.is_promoted),
            active_game_summary: gameSummary,
            active_games: gameSummary?.active_games || [],
            daily_winner_rank: winnerBadge?.rank ?? null,
            daily_winner_badge: winnerBadge,
            daily_engagement_points: dailyEngagementByRoomId[rid] ?? Number(room.like_count || 0),
          };
        });

        setFailedCoverIds(new Set());
        setRooms(mergedRooms);
        writeRoomsCache(currentUserId, mergedRooms);
      } catch (e) {
        if (requestVersion !== fetchVersionRef.current) return;
        console.error(e);
        setErr(e?.message || DEFAULT_ROOMS_ERROR);
        if (!hasExistingRooms) {
          setRooms([]);
        }
      } finally {
        if (requestVersion === fetchVersionRef.current) {
          setLoading(false);
          setRevalidating(false);
        }
      }
    },
    [currentUserId]
  );

  const fetchUserFollows = useCallback(async () => {
    if (!currentUserId) return;
    const { data } = await supabase
      .from('live_room_follows')
      .select('room_id')
      .eq('user_id', currentUserId);
    const ids = (data || []).map((r) => String(r.room_id));
    setFollowedRoomIds(new Set(ids));
    if (roomsLobbyCache && roomsLobbyCache.userKey === String(currentUserId)) {
      roomsLobbyCache.followedIds = ids;
    }
  }, [currentUserId]);

  useEffect(() => {
    const fresh = readFreshRoomsCache(currentUserId);
    if (fresh) {
      setRooms(fresh.rooms);
      setFollowedRoomIds(new Set(fresh.followedIds || []));
      setLoading(false);
      void fetchRooms({ silent: true });
    } else {
      void fetchRooms({ silent: false });
    }
  }, [currentUserId, fetchRooms]);

  useEffect(() => {
    let refreshTimer = null;
    let gameRefreshTimer = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        fetchRooms();
      }, 600);
    };
    const scheduleGamesRefresh = () => {
      if (gameRefreshTimer) clearTimeout(gameRefreshTimer);
      gameRefreshTimer = setTimeout(async () => {
        const gameMap = await fetchActiveRoomGamesSummary([]);
        setRooms((prev) =>
          prev.map((r) => {
            const summary = gameMap[String(r.id)] || null;
            return {
              ...r,
              active_game_summary: summary,
              active_games: summary?.active_games || [],
            };
          })
        );
      }, 350);
    };

    const lockChannel = supabase
      .channel('rooms_lobby_lock_rt')
      .on('broadcast', { event: 'room_locked' }, ({ payload }) => {
        if (!payload?.room_id) return;
        setRooms((prev) =>
          prev.map((room) =>
            String(room.id) === String(payload.room_id)
              ? {
                  ...room,
                  is_locked: true,
                  lock_expires_at:
                    payload.lock_expires_at !== undefined
                      ? payload.lock_expires_at
                      : room.lock_expires_at ?? null,
                }
              : room
          )
        );
      })
      .on('broadcast', { event: 'room_unlocked' }, ({ payload }) => {
        if (!payload?.room_id) return;
        setRooms((prev) =>
          prev.map((room) =>
            String(room.id) === String(payload.room_id)
              ? { ...room, is_locked: false, lock_expires_at: null }
              : room
          )
        );
      })
      .on('broadcast', { event: 'room_updated' }, ({ payload }) => {
        if (!payload?.room_id) return;
        setRooms((prev) =>
          prev.map((room) => {
            if (String(room.id) !== String(payload.room_id)) return room;
            const nextAvatar =
              payload.avatar_url !== undefined ? payload.avatar_url : room.avatar_url;
            if (nextAvatar !== room.avatar_url) {
              setFailedCoverIds((curr) => {
                if (!curr.has(String(room.id))) return curr;
                const copy = new Set(curr);
                copy.delete(String(room.id));
                return copy;
              });
            }
            return {
              ...room,
              ...(payload.title !== undefined ? { title: payload.title } : {}),
              ...(payload.topic !== undefined ? { topic: payload.topic } : {}),
              ...(payload.description !== undefined ? { description: payload.description } : {}),
              ...(payload.category !== undefined ? { category: payload.category } : {}),
              ...(payload.visibility !== undefined ? { visibility: payload.visibility } : {}),
              ...(payload.mic_mode !== undefined ? { mic_mode: payload.mic_mode } : {}),
              ...(payload.avatar_url !== undefined ? { avatar_url: payload.avatar_url } : {}),
              ...(payload.is_locked !== undefined ? { is_locked: payload.is_locked } : {}),
              ...(payload.lock_expires_at !== undefined
                ? { lock_expires_at: payload.lock_expires_at }
                : {}),
            };
          })
        );
      })
      .subscribe();

    const pgChannel = supabase
      .channel('rooms_lobby_live_rooms_pg')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'live_rooms' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            scheduleRefresh();
            return;
          }
          if (payload.eventType === 'DELETE') {
            const removedId = String(payload.old?.id || '');
            if (!removedId) return;
            setRooms((prev) => {
              const next = prev.filter((r) => String(r.id) !== removedId);
              writeRoomsCache(currentUserId, next);
              return next;
            });
            return;
          }
          if (payload.eventType === 'UPDATE' && payload.new?.id) {
            const updated = payload.new;
            const visible =
              updated.is_active !== false &&
              (updated.visibility !== 'hidden' ||
                (currentUserId && String(updated.owner_user_id) === String(currentUserId)));
            setRooms((prev) => {
              const exists = prev.some((r) => String(r.id) === String(updated.id));
              if (!visible) {
                const next = prev.filter((r) => String(r.id) !== String(updated.id));
                writeRoomsCache(currentUserId, next);
                return next;
              }
              if (!exists) {
                scheduleRefresh();
                return prev;
              }
              const next = prev.map((r) =>
                String(r.id) === String(updated.id)
                  ? {
                      ...r,
                      title: updated.title ?? r.title,
                      topic: updated.topic ?? r.topic,
                      description: updated.description ?? r.description,
                      category: updated.category ?? r.category,
                      visibility: updated.visibility ?? r.visibility,
                      mic_mode: updated.mic_mode ?? r.mic_mode,
                      avatar_url: updated.avatar_url ?? r.avatar_url,
                      is_locked: Boolean(updated.is_locked),
                      lock_expires_at: updated.lock_expires_at ?? null,
                      max_mics: updated.max_mics ?? r.max_mics,
                      mic_plan_seats: updated.mic_plan_seats ?? r.mic_plan_seats,
                      mic_plan_expires_at:
                        updated.mic_plan_expires_at !== undefined
                          ? updated.mic_plan_expires_at
                          : r.mic_plan_expires_at,
                      is_active: updated.is_active !== false,
                      business_page_id: updated.business_page_id ?? r.business_page_id,
                    }
                  : r
              );
              writeRoomsCache(currentUserId, next);
              return next;
            });
          }
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_spin_sessions' }, scheduleGamesRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_race_sessions' }, scheduleGamesRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_ludo_sessions' }, scheduleGamesRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_trivia_sessions' }, scheduleGamesRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_room_pk_sessions' }, scheduleGamesRefresh)
      .subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      if (gameRefreshTimer) clearTimeout(gameRefreshTimer);
      supabase.removeChannel(lockChannel);
      supabase.removeChannel(pgChannel);
    };
  }, [fetchRooms, currentUserId]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('recent_room_ids');
      if (saved) {
        const ids = JSON.parse(saved);
        if (Array.isArray(ids)) {
          setRecentRoomIds(ids.filter((id) => id));
        }
      }
    } catch (error) {
      console.warn('[RoomsLobby] unable to read recent_room_ids', error);
    }
  }, []);

  useEffect(() => {
    if (!currentUserId) {
      setFollowedRoomIds(new Set());
      return;
    }
    fetchUserFollows();
  }, [currentUserId, fetchUserFollows]);

  const saveRecentRoomIds = (ids) => {
    try {
      window.localStorage.setItem('recent_room_ids', JSON.stringify(ids));
    } catch (error) {
      console.warn('[RoomsLobby] unable to save recent_room_ids', error);
    }
  };

  const addRecentRoom = (roomId) => {
    const normalized = String(roomId);
    const next = [
      normalized,
      ...recentRoomIds.filter((id) => String(id) !== normalized),
    ].slice(0, 5);
    setRecentRoomIds(next);
    saveRecentRoomIds(next);
  };

  const handleOpenRoom = (roomId, suffix = '') => {
    addRecentRoom(roomId);
    navigate(`/rooms/${roomId}${suffix}`);
  };

  const renderRoomCard = (
    room,
    actionLabel,
    actionVariant = 'outline',
    gridMode = false
  ) => {
    const resolvedActionLabel = actionLabel || t('s2.roomsLobby.join');
    const isLocked = isRoomEffectivelyLocked(room);
    const hasValidCover = Boolean(room.avatar_url) && !failedCoverIds.has(String(room.id));
    const isVideoAvatar = hasValidCover && isVideoMediaUrl(room.avatar_url);
    const activeGameMeta = getRoomActiveGameMeta(room);
    const winnerRank = Number(room?.daily_winner_rank ?? room?.daily_winner_badge?.rank);
    const winnerBadgeMeta = ROOM_WINNER_BADGE_META[winnerRank] || null;

    return (
      <div
        key={room.id}
        className={`bg-white border border-slate-200 dark:bg-slate-900 dark:border-slate-700/80 rounded-3xl overflow-hidden hover:shadow-xl transition cursor-pointer flex flex-col ${
          gridMode ? 'w-full' : 'min-w-[220px] sm:min-w-[240px] flex-none'
        } ${winnerBadgeMeta ? winnerBadgeMeta.cardClass : ''}`}
        onClick={() => handleOpenRoom(room.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenRoom(room.id);
          }
        }}
      >
        <div className="relative w-full aspect-square bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden">
          {hasValidCover ? (
            isVideoAvatar ? (
              <video
                src={room.avatar_url}
                className="w-full h-full object-cover"
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                onError={() => markCoverFailed(room.id)}
              />
            ) : (
              <img
                src={room.avatar_url}
                alt={room.title || t('s2.roomsLobby.roomFallback')}
                className="w-full h-full object-cover"
                loading="lazy"
                onError={() => markCoverFailed(room.id)}
              />
            )
          ) : (
            <Mic className="w-8 h-8 text-slate-400 dark:text-slate-500" />
          )}
          {room.is_promoted && (
            <div className="absolute top-2 start-2 z-10">
              <PromotedDisclosureChip />
            </div>
          )}
          {winnerBadgeMeta && (
            <div className="absolute bottom-2 inset-x-2 z-10 flex items-center justify-start pointer-events-none">
              <span
                data-testid="room-daily-winner-badge"
                title={t('s2.roomsLobby.dailyWinnerBadgeHint')}
                aria-label={`${t(winnerBadgeMeta.labelKey, {
                  defaultValue: winnerBadgeMeta.defaultLabel,
                })} — ${t('s2.roomsLobby.dailyWinnerBadgeHint')}`}
                className={`inline-flex items-center gap-1 max-w-full rounded-full border px-2 py-1 text-[10px] sm:text-[11px] font-bold leading-none ${winnerBadgeMeta.pillClass}`}
              >
                {winnerBadgeMeta.rank === 1 ? (
                  <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : (
                  <Medal className="w-3 h-3 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">
                  {t(winnerBadgeMeta.labelKey, {
                    defaultValue: winnerBadgeMeta.defaultLabel,
                  })}
                </span>
              </span>
            </div>
          )}
        </div>

        <div className="p-2.5 flex flex-col flex-1">
          <div className="mb-1.5 flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-1 text-xs sm:text-sm flex items-center gap-1">
                <span className="truncate">{room.title}</span>
                {room.business_page?.is_verified && (
                  <VerifiedCheckBadge verified size="sm" tone="light" />
                )}
              </h3>
              {room.business_page ? (
                <div className="mt-0.5 flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300 truncate max-w-[110px]">
                    {room.business_page.name || room.business_name}
                  </span>
                  <BusinessCategoryChip category={room.business_page.category} compact />
                  {activeGameMeta ? (
                    <span
                      data-testid="room-lobby-active-game-badge"
                      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold shrink-0 animate-pulse ${activeGameMeta.badgeClass}`}
                    >
                      {renderActiveGameIcon(activeGameMeta)}
                      <span>{t(activeGameMeta.labelKey, { defaultValue: activeGameMeta.defaultLabel })}</span>
                    </span>
                  ) : null}
                </div>
              ) : room.topic || activeGameMeta ? (
                <div className="mt-0.5 flex items-center gap-1.5 min-w-0 flex-wrap">
                  {room.topic ? (
                    <p className="inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-300 line-clamp-1 truncate min-w-0">
                      <Pin className="w-3 h-3 shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true" />
                      <span className="truncate">{room.topic}</span>
                    </p>
                  ) : null}
                  {activeGameMeta ? (
                    <span
                      data-testid="room-lobby-active-game-badge"
                      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold shrink-0 animate-pulse ${activeGameMeta.badgeClass}`}
                    >
                      {renderActiveGameIcon(activeGameMeta)}
                      <span>{t(activeGameMeta.labelKey, { defaultValue: activeGameMeta.defaultLabel })}</span>
                    </span>
                  ) : null}
                </div>
              ) : room.category ? (
                <span className="inline-block mt-0.5 rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                  {t(`s2.roomsLobby.category_${room.category}`, {
                    defaultValue: t(`s2.roomModals.category_${room.category}`, {
                      defaultValue: room.category,
                    }),
                  })}
                </span>
              ) : null}
            </div>
            {isLocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700/70 shrink-0">
                <Lock className="w-3 h-3" />
                {t('s2.roomsLobby.locked')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/70 shrink-0">
                <Unlock className="w-3 h-3" />
                {t('s2.roomsLobby.open')}
              </span>
            )}
          </div>

          <div className="mb-1.5 flex items-center gap-3 text-xs font-medium">
            <span
              className={`flex items-center gap-1 ${
                room.participant_count > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-400 dark:text-slate-400'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {room.participant_count || 0}
            </span>
            <span className="flex items-center gap-1 text-rose-500 dark:text-rose-400">
              <Heart className="w-3.5 h-3.5" fill="currentColor" />
              {room.follows_count || 0}
            </span>
            {Number(room.daily_engagement_points ?? room.like_count ?? 0) > 0 ? (
              <span
                data-testid="room-lobby-engagement-pill"
                className="inline-flex items-center gap-1 text-pink-600 dark:text-pink-300 font-bold tabular-nums"
              >
                <FamoHeartMark size={13} />
                <span>{formatCompactTapCount(room.daily_engagement_points ?? room.like_count ?? 0)}</span>
              </span>
            ) : null}
          </div>

          <div className="mt-auto pt-1 flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant={actionVariant}
              className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenRoom(room.id);
              }}
            >
              {resolvedActionLabel}
            </Button>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono" dir="ltr">
                {room.public_room_id
                  ? `#${room.public_room_id}`
                  : `#${String(room.id).slice(0, 8)}`}
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const myRoom = useMemo(
    () =>
      rooms.find(
        (room) => currentUserId && String(room.owner_user_id) === String(currentUserId)
      ),
    [rooms, currentUserId]
  );

  const popularRooms = useMemo(
    () =>
      [...rooms].sort((a, b) => {
        if (Boolean(b.is_promoted) !== Boolean(a.is_promoted)) {
          return b.is_promoted ? 1 : -1;
        }
        const aWinnerRank = [1, 2, 3].includes(Number(a.daily_winner_rank))
          ? Number(a.daily_winner_rank)
          : 99;
        const bWinnerRank = [1, 2, 3].includes(Number(b.daily_winner_rank))
          ? Number(b.daily_winner_rank)
          : 99;
        if (aWinnerRank !== bWinnerRank) {
          return aWinnerRank - bWinnerRank;
        }
        const aEngagement = Number(a.daily_engagement_points ?? a.like_count ?? 0);
        const bEngagement = Number(b.daily_engagement_points ?? b.like_count ?? 0);
        if (bEngagement !== aEngagement) return bEngagement - aEngagement;
        const aCount = Number(a.participant_count || 0);
        const bCount = Number(b.participant_count || 0);
        if (bCount !== aCount) return bCount - aCount;
        const aTime = new Date(a.created_at).getTime() || 0;
        const bTime = new Date(b.created_at).getTime() || 0;
        return bTime - aTime;
      }),
    [rooms]
  );

  const recentRooms = useMemo(() => {
    if (!recentRoomIds.length) return [];
    return recentRoomIds
      .map((id) => rooms.find((room) => String(room.id) === String(id)))
      .filter(Boolean);
  }, [recentRoomIds, rooms]);

  const favoriteRooms = useMemo(() => {
    return rooms.filter((room) => followedRoomIds.has(String(room.id)));
  }, [rooms, followedRoomIds]);

  const activeTabRooms = useMemo(() => {
    let base;
    if (activeTab === 'favorites') base = favoriteRooms;
    else if (activeTab === 'recent') base = recentRooms;
    else base = popularRooms;

    if (!searchQuery.trim()) return base;

    const q = searchQuery.trim().toLowerCase().replace(/^#/, '');
    return base.filter((room) => {
      const titleMatch = (room.title || '').toLowerCase().includes(q);
      const topicMatch = (room.topic || '').toLowerCase().includes(q);
      const categoryMatch = (room.category || '').toLowerCase().includes(q);
      const descriptionMatch = (room.description || '').toLowerCase().includes(q);
      const businessName = (room.business_page?.name || room.business_name || '').toLowerCase();
      const businessMatch = businessName.includes(q);
      const publicIdMatch = String(room.public_room_id || '').toLowerCase().includes(q);
      const uuidShortMatch = String(room.id || '').slice(0, 8).toLowerCase().includes(q);
      const uuidFullMatch = String(room.id || '').toLowerCase().includes(q);
      return (
        titleMatch ||
        topicMatch ||
        categoryMatch ||
        descriptionMatch ||
        businessMatch ||
        publicIdMatch ||
        uuidShortMatch ||
        uuidFullMatch
      );
    });
  }, [activeTab, favoriteRooms, recentRooms, popularRooms, searchQuery]);

  const hasRooms = useMemo(() => Array.isArray(rooms) && rooms.length > 0, [rooms]);

  const hasOwnActiveRoom = useMemo(
    () =>
      Boolean(currentUserId) &&
      Array.isArray(rooms) &&
      rooms.some((room) => String(room.owner_user_id) === String(currentUserId)),
    [rooms, currentUserId]
  );

  useEffect(() => {
    if (!createParam) {
      autoCreateHandledRef.current = false;
      return;
    }
    if (loading || autoCreateHandledRef.current) return;
    autoCreateHandledRef.current = true;
    if (myRoom?.id && nextGameParam === 'trivia') {
      navigate(`/rooms/${myRoom.id}?game=trivia&create=1`, { replace: true });
      return;
    }
    if (!hasOwnActiveRoom) {
      setOpenCreate(true);
    }
  }, [createParam, nextGameParam, loading, myRoom?.id, hasOwnActiveRoom, navigate]);

  const errorText = err === DEFAULT_ROOMS_ERROR ? t('s2.roomsLobby.loadFailed') : err;
  const isRefreshing = loading || revalidating;

  return (
    <div dir={i18n.dir()} className="p-4 sm:p-6 max-w-5xl mx-auto text-slate-900 dark:text-slate-100">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
            {t('s2.roomsLobby.heading')}
          </h1>
          <button
            type="button"
            onClick={() => fetchRooms({ silent: rooms.length > 0 })}
            disabled={isRefreshing}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            aria-label={t('s2.roomsLobby.refreshRoomsAria')}
          >
            {isRefreshing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {loading && rooms.length === 0 ? (
            <div
              aria-hidden="true"
              className="h-9 w-28 sm:w-32 animate-pulse rounded-full bg-slate-200 dark:bg-slate-800"
            />
          ) : null}
          {myRoom ? (
            <button
              type="button"
              onClick={() => handleOpenRoom(myRoom.id)}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-200 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Home className="w-4 h-4 shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
              <span>{t('s2.roomsLobby.myRoom')}</span>
            </button>
          ) : null}
          {!loading && !hasOwnActiveRoom ? (
            <Button
              onClick={() => setOpenCreate(true)}
              className="hidden sm:inline-flex gap-2 rounded-full dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400"
            >
              <Plus className="w-4 h-4" />
              {t('s2.roomsLobby.createRoom')}
            </Button>
          ) : null}
        </div>
      </div>

      <DisplayLocation locationKey="rooms.lobby.banner" />

      <div className="mb-6 flex flex-wrap items-center gap-2 border border-slate-200 rounded-full bg-white p-1 shadow-sm dark:border-slate-700/80 dark:bg-slate-900">
        {[
          { id: 'popular', label: t('s2.roomsLobby.tabPopular') },
          { id: 'favorites', label: t('s2.roomsLobby.tabFavorites') },
          { id: 'recent', label: t('s2.roomsLobby.tabRecent') },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              activeTab === tab.id
                ? 'bg-slate-900 text-white shadow-sm dark:bg-amber-500 dark:text-slate-950'
                : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="mb-5 relative flex items-center">
        <Search
          className="pointer-events-none absolute start-4 h-5 w-5 text-slate-500 dark:text-slate-400"
          aria-hidden="true"
        />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          aria-label={t('s2.roomsLobby.searchPlaceholderExtended', {
            defaultValue: t('s2.roomsLobby.searchPlaceholder'),
          })}
          placeholder={t('s2.roomsLobby.searchPlaceholderExtended', {
            defaultValue: t('s2.roomsLobby.searchPlaceholder'),
          })}
          className="w-full min-h-[46px] rounded-full border border-slate-200 bg-white ps-11 pe-11 py-2.5 text-base font-medium text-slate-900 placeholder:text-slate-500 shadow-sm transition focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 dark:border-slate-700/80 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-cyan-400 dark:focus:ring-cyan-400/25"
        />
        {searchQuery ? (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={t('s2.roomsLobby.clearSearchAria')}
            className="absolute end-2 inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Error */}
      {errorText ? (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm dark:bg-red-950/40 dark:border-red-800/70 dark:text-red-300">
          {errorText}
        </div>
      ) : null}

      {/* Content */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 flex items-center justify-center gap-3 dark:bg-slate-900 dark:border-slate-700/80">
          <Loader2 className="w-5 h-5 animate-spin text-cyan-600 dark:text-cyan-400" />
          <span className="text-slate-600 dark:text-slate-300">{t('s2.roomsLobby.loadingRooms')}</span>
        </div>
      ) : !hasRooms ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center dark:bg-slate-900 dark:border-slate-700/80">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 mb-3">
            <Mic className="w-6 h-6 text-slate-700 dark:text-slate-200" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t('s2.roomsLobby.noActiveRooms')}
          </h2>
          <p className="text-slate-600 dark:text-slate-300 mt-1 text-sm">
            {t('s2.roomsLobby.beFirstToStart')}
          </p>

          <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-2">
            <Button
              variant="outline"
              className="dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              onClick={() => fetchRooms({ silent: false })}
              disabled={isRefreshing}
            >
              {t('s2.roomsLobby.refresh')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {activeTab === 'popular'
                  ? t('s2.roomsLobby.popularRoomsHeading')
                  : activeTab === 'favorites'
                  ? t('s2.roomsLobby.favoriteRoomsHeading')
                  : t('s2.roomsLobby.recentRoomsHeading')}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-300">
                {activeTab === 'popular'
                  ? t('s2.roomsLobby.popularRoomsDesc')
                  : activeTab === 'favorites'
                  ? t('s2.roomsLobby.favoriteRoomsDesc')
                  : t('s2.roomsLobby.recentRoomsDesc')}
              </p>
            </div>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:border dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-300">
              {t('s2.roomsLobby.roomsCount', { count: activeTabRooms.length })}
            </span>
          </div>

          {activeTabRooms.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {activeTabRooms.map((room) =>
                renderRoomCard(room, t('s2.roomsLobby.join'), 'outline', true)
              )}
            </div>
          ) : (
            <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center text-slate-600 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-300">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                {t('s2.roomsLobby.noRoomsInTab')}
              </p>
              <p className="text-sm">{t('s2.roomsLobby.noRoomsInTabHint')}</p>
            </div>
          )}
        </div>
      )}

      {!loading && !hasOwnActiveRoom ? (
        <button
          type="button"
          onClick={() => setOpenCreate(true)}
          className="sm:hidden fixed bottom-[80px] end-5 z-50 min-w-[160px] rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-pink-500 text-white px-4 py-3 flex items-center justify-center gap-2 shadow-2xl shadow-fuchsia-500/30 hover:shadow-[0_0_30px_rgba(236,72,153,0.45)]"
          aria-label={t('s2.roomsLobby.createRoom')}
        >
          <Sparkles className="w-4 h-4" />
          <span className="text-sm font-semibold">{t('s2.roomsLobby.createRoom')}</span>
        </button>
      ) : null}

      {/* Modal */}
      <CreateRoomModal
        open={openCreate}
        onClose={() => {
          setOpenCreate(false);
          if (searchParams.has('create') || searchParams.has('nextGame')) {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('create');
            nextParams.delete('nextGame');
            setSearchParams(nextParams, { replace: true });
          }
        }}
        onCreated={(room) => {
          setOpenCreate(false);
          roomsLobbyCache = null;
          void fetchRooms({ silent: true });
          const roomId = room?.id || room;
          if (roomId) {
            handleOpenRoom(
              roomId,
              nextGameParam === 'trivia' ? '?game=trivia&create=1' : ''
            );
          }
        }}
      />
    </div>
  );
}
