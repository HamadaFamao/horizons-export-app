import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Loader2, Mic, Lock, Unlock, Plus, Sparkles, RefreshCw, Heart, Users } from 'lucide-react';
import DisplayLocation from '@/components/visual/DisplayLocation';
import CreateRoomModal from '@/components/CreateRoomModal';
import { BusinessCategoryChip, PromotedDisclosureChip, VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { getRoomsBusinessMeta } from '@/lib/phase6Service';

const DEFAULT_ROOMS_ERROR = '__DEFAULT_ROOMS_LOAD_ERROR__';

export default function RoomsLobby() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';

  const [rooms, setRooms] = useState([]);
  const [recentRoomIds, setRecentRoomIds] = useState([]);
  const [followedRoomIds, setFollowedRoomIds] = useState(new Set());
  const [activeTab, setActiveTab] = useState('popular');
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [openCreate, setOpenCreate] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchRooms = async () => {
    setErr('');
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('live_rooms')
        .select('id,title,topic,avatar_url,is_locked,max_mics,is_active,created_at,owner_user_id,public_room_id,business_page_id')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;

      const baseRooms = Array.isArray(data) ? data : [];
      if (baseRooms.length === 0) {
        setRooms([]);
        return;
      }

      const roomIds = baseRooms.map((r) => r.id).filter(Boolean);

      const [{ data: participantCounts }, { data: followsCounts }, metaMap] = await Promise.all([
        supabase
          .from('live_room_participants')
          .select('room_id, user_id')
          .in('room_id', roomIds)
          .is('left_at', null),
        supabase
          .from('live_room_follows')
          .select('room_id')
          .in('room_id', roomIds),
        getRoomsBusinessMeta(roomIds),
      ]);

      const countsByRoomId = (participantCounts || []).reduce((acc, row) => {
        const roomId = String(row.room_id);
        acc[roomId] = (acc[roomId] || 0) + 1;
        return acc;
      }, {});

      const followsByRoomId = (followsCounts || []).reduce((acc, row) => {
        const roomId = String(row.room_id);
        acc[roomId] = (acc[roomId] || 0) + 1;
        return acc;
      }, {});

      const mergedRooms = baseRooms.map((room) => ({
        ...room,
        participant_count: countsByRoomId[String(room.id)] || 0,
        follows_count: followsByRoomId[String(room.id)] || 0,
        business_page: metaMap[room.id]?.business_page || null,
        is_promoted: Boolean(metaMap[room.id]?.is_promoted),
      }));

      setRooms(mergedRooms);
    } catch (e) {
      console.error(e);
      setErr(e?.message || DEFAULT_ROOMS_ERROR);
      setRooms([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchUserFollows = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase
      .from('live_room_follows')
      .select('room_id')
      .eq('user_id', user.id);
    setFollowedRoomIds(new Set((data || []).map((r) => String(r.room_id))));
  }, [user?.id]);

  useEffect(() => {
    window.history.replaceState(null, '', '/rooms');
    fetchRooms();
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel('rooms_lobby_lock_rt')
      .on('broadcast', { event: 'room_locked' }, ({ payload }) => {
        setRooms((prev) =>
          prev.map((room) =>
            room.id === payload?.room_id ? { ...room, is_locked: true } : room
          )
        );
      })
      .on('broadcast', { event: 'room_unlocked' }, ({ payload }) => {
        setRooms((prev) =>
          prev.map((room) =>
            room.id === payload?.room_id ? { ...room, is_locked: false } : room
          )
        );
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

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
    if (!user?.id) {
      setFollowedRoomIds(new Set());
      return;
    }
    fetchUserFollows();
  }, [user?.id, fetchUserFollows]);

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

  const handleOpenRoom = (roomId) => {
    addRecentRoom(roomId);
    navigate(`/rooms/${roomId}`);
  };

  const renderRoomCard = (
    room,
    actionLabel,
    actionVariant = 'outline',
    gridMode = false
  ) => {
    const resolvedActionLabel = actionLabel || t('s2.roomsLobby.join');
    return (
      <div
        key={room.id}
        className={`bg-white border rounded-3xl overflow-hidden hover:shadow-xl transition cursor-pointer flex flex-col ${
          gridMode ? 'w-full' : 'min-w-[220px] sm:min-w-[240px] flex-none'
        }`}
        onClick={() => handleOpenRoom(room.id)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleOpenRoom(room.id);
        }}
      >
        <div className="relative w-full aspect-square bg-slate-100 flex items-center justify-center overflow-hidden">
          {room.avatar_url ? (
            <img
              src={room.avatar_url}
              alt={room.title || t('s2.roomsLobby.roomFallback')}
              className="w-full h-full object-cover"
              loading="lazy"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                e.currentTarget.parentElement.innerHTML =
                  '<svg class="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path></svg>';
              }}
            />
          ) : (
            <Mic className="w-8 h-8 text-slate-400" />
          )}
          {room.is_promoted && (
            <div className="absolute top-2 start-2 z-10">
              <PromotedDisclosureChip />
            </div>
          )}
        </div>

        <div className="p-2 flex flex-col flex-1">
          <div className="mb-1 flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold text-slate-900 line-clamp-1 text-xs flex items-center gap-1">
                <span className="truncate">{room.title}</span>
                {room.business_page?.is_verified && <VerifiedCheckBadge verified size="sm" />}
              </h3>
              {room.business_page ? (
                <div className="mt-0.5 flex items-center gap-1 flex-wrap">
                  <span className="text-[10px] font-medium text-amber-700 truncate max-w-[110px]">
                    {room.business_page.name}
                  </span>
                  <BusinessCategoryChip category={room.business_page.category} compact />
                </div>
              ) : room.topic ? (
                <p className="text-[10px] text-slate-500 line-clamp-1 mt-0.5">
                  📌 {room.topic}
                </p>
              ) : null}
            </div>
            {room.is_locked ? (
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                <Lock className="w-3 h-3" />
                {t('s2.roomsLobby.locked')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Unlock className="w-3 h-3" />
                {t('s2.roomsLobby.open')}
              </span>
            )}
          </div>

          <div className="mb-1 flex items-center gap-3 text-xs font-medium">
            <span
              className={`flex items-center gap-1 ${
                room.participant_count > 0 ? 'text-emerald-600' : 'text-slate-400'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {room.participant_count || 0}
            </span>
            <span className="flex items-center gap-1 text-rose-400">
              <Heart className="w-3.5 h-3.5" fill="currentColor" />
              {room.follows_count || 0}
            </span>
          </div>

          <div className="mt-auto pt-1 flex items-center justify-between gap-2">
            <Button
              size="sm"
              variant={actionVariant}
              onClick={(e) => {
                e.stopPropagation();
                handleOpenRoom(room.id);
              }}
            >
              {resolvedActionLabel}
            </Button>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 font-mono">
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
        (room) => user?.id && String(room.owner_user_id) === String(user.id)
      ),
    [rooms, user?.id]
  );

  const popularRooms = useMemo(
    () =>
      [...rooms].sort((a, b) => {
        if (Boolean(b.is_promoted) !== Boolean(a.is_promoted)) {
          return b.is_promoted ? 1 : -1;
        }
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
      const idMatch = String(room.public_room_id || '').includes(q);
      return titleMatch || topicMatch || idMatch;
    });
  }, [activeTab, favoriteRooms, recentRooms, popularRooms, searchQuery]);

  const hasRooms = useMemo(() => Array.isArray(rooms) && rooms.length > 0, [rooms]);

  const hasOwnActiveRoom = useMemo(
    () =>
      Array.isArray(rooms) &&
      rooms.some((room) => String(room.owner_user_id) === String(user?.id)),
    [rooms, user?.id]
  );

  const errorText = err === DEFAULT_ROOMS_ERROR ? t('s2.roomsLobby.loadFailed') : err;

  return (
    <div dir={i18n.dir()} className="p-4 sm:p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            {t('s2.roomsLobby.heading')}
          </h1>
          <button
            type="button"
            onClick={fetchRooms}
            disabled={loading}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            aria-label={t('s2.roomsLobby.refreshRoomsAria')}
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-2">
          {myRoom ? (
            <button
              type="button"
              onClick={() => navigate(`/rooms/${myRoom.id}`)}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-200"
            >
              <span>🏠</span>
              <span>{t('s2.roomsLobby.myRoom')}</span>
            </button>
          ) : null}
          {!hasOwnActiveRoom ? (
            <Button onClick={() => setOpenCreate(true)} className="gap-2">
              <Plus className="w-4 h-4" />
              {t('s2.roomsLobby.createRoom')}
            </Button>
          ) : null}
        </div>
      </div>

      <DisplayLocation locationKey="rooms.lobby.banner" />

      <div className="mb-6 flex flex-wrap items-center gap-2 border border-slate-200 rounded-full bg-white p-1 shadow-sm">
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
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="mb-4 relative">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('s2.roomsLobby.searchPlaceholder')}
          className={`w-full border border-slate-200 rounded-full px-4 py-2.5 text-sm bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-300 ${
            isRtl ? 'pl-10' : 'pr-10'
          }`}
        />
        {searchQuery ? (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={t('s2.roomsLobby.clearSearchAria')}
            className={`absolute ${
              isRtl ? 'left-3' : 'right-3'
            } top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-lg`}
          >
            ×
          </button>
        ) : (
          <span
            className={`absolute ${
              isRtl ? 'left-3' : 'right-3'
            } top-1/2 -translate-y-1/2 text-slate-400 text-sm`}
          >
            🔍
          </span>
        )}
      </div>

      {/* Error */}
      {errorText ? (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-lg p-3 text-sm">
          {errorText}
        </div>
      ) : null}

      {/* Content */}
      {loading ? (
        <div className="bg-white border rounded-xl p-10 flex items-center justify-center gap-3">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-slate-600">{t('s2.roomsLobby.loadingRooms')}</span>
        </div>
      ) : !hasRooms ? (
        <div className="bg-white border rounded-xl p-10 text-center">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-slate-100 mb-3">
            <Mic className="w-6 h-6 text-slate-700" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            {t('s2.roomsLobby.noActiveRooms')}
          </h2>
          <p className="text-slate-600 mt-1 text-sm">
            {t('s2.roomsLobby.beFirstToStart')}
          </p>

          <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-2">
            <Button variant="outline" onClick={fetchRooms} disabled={loading}>
              {t('s2.roomsLobby.refresh')}
            </Button>

            <Button onClick={() => setOpenCreate(true)} className="gap-2">
              <Plus className="w-4 h-4" />
              {t('s2.roomsLobby.createRoom')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                {activeTab === 'popular'
                  ? t('s2.roomsLobby.popularRoomsHeading')
                  : activeTab === 'favorites'
                  ? t('s2.roomsLobby.favoriteRoomsHeading')
                  : t('s2.roomsLobby.recentRoomsHeading')}
              </h2>
              <p className="text-sm text-slate-500">
                {activeTab === 'popular'
                  ? t('s2.roomsLobby.popularRoomsDesc')
                  : activeTab === 'favorites'
                  ? t('s2.roomsLobby.favoriteRoomsDesc')
                  : t('s2.roomsLobby.recentRoomsDesc')}
              </p>
            </div>
            <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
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
            <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center text-slate-600">
              <p className="text-sm font-semibold text-slate-900 mb-2">
                {t('s2.roomsLobby.noRoomsInTab')}
              </p>
              <p className="text-sm">{t('s2.roomsLobby.noRoomsInTabHint')}</p>
            </div>
          )}
        </div>
      )}

      {!hasOwnActiveRoom ? (
        <button
          type="button"
          onClick={() => setOpenCreate(true)}
          className={`sm:hidden fixed bottom-[80px] ${
            isRtl ? 'left-5' : 'right-5'
          } z-50 min-w-[180px] rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-pink-500 text-white px-4 py-3 flex items-center justify-center gap-2 shadow-2xl shadow-fuchsia-500/30 hover:shadow-[0_0_30px_rgba(236,72,153,0.45)] animate-pulse`}
          aria-label={t('s2.roomsLobby.createRoom')}
        >
          <Sparkles className="w-4 h-4" />
          <span className="text-sm font-semibold">{t('s2.roomsLobby.createRoom')}</span>
        </button>
      ) : null}

      {/* Modal */}
      <CreateRoomModal
        open={openCreate}
        onClose={() => setOpenCreate(false)}
        onCreated={(room) => {
          setOpenCreate(false);
          fetchRooms();
          const roomId = room?.id || room;
          if (roomId) navigate(`/rooms/${roomId}`);
        }}
      />
    </div>
  );
}
