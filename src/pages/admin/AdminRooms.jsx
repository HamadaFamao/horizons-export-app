import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import {
  Loader2,
  Search,
  Ban,
  Unlock,
  MessageSquare,
  Mic,
  MicOff,
  Trash2,
  Shield,
  RefreshCw,
  Power,
  LogOut,
  Users,
  Settings2,
} from 'lucide-react';
import RoomEditorDialog from '@/components/admin/RoomEditorDialog';
import { useAdminPermissions } from '@/contexts/AdminPermissionsContext';
import {
  evacuateDemoVisitors,
  fetchDemoVisitorConfig,
  updateDemoVisitorConfig,
} from '@/lib/demoVisitorsService';

const DEFAULT_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="80" height="80">
      <rect width="80" height="80" rx="16" fill="#e5e7eb"/>
      <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-size="30">🏠</text>
    </svg>
  `);

const isRoomEffectivelyLocked = (room) => {
  if (!room?.is_locked) return false;
  if (!room?.lock_expires_at) return true;
  const expiresMs = new Date(room.lock_expires_at).getTime();
  return Number.isFinite(expiresMs) && expiresMs > Date.now();
};

const hasExpiredLock = (room) => {
  if (!room?.is_locked || !room?.lock_expires_at) return false;
  const expiresMs = new Date(room.lock_expires_at).getTime();
  return Number.isFinite(expiresMs) && expiresMs <= Date.now();
};

const isVideoMediaUrl = (url) => /\.(mp4|webm|mov)(\?.*)?$/i.test(String(url || '').trim());

export default function AdminRooms() {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [editor, setEditor] = useState(null);
  const [filters, setFilters] = useState({});
  const requestVersion = useRef(0);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const PAGE_SIZE = 20;

  // Modals
  const [managingRoom, setManagingRoom] = useState(null);
  const [roomUsers, setRoomUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Demo visitors quick control
  const [demoConfig, setDemoConfig] = useState(null);
  const [demoLoading, setDemoLoading] = useState(true);
  const [demoBusy, setDemoBusy] = useState(false);

  const { permissions, staffRole } = useAdminPermissions();
  const { toast } = useToast();
  const { t, i18n } = useTranslation();
  const isManager =
    staffRole === 'manager' ||
    staffRole === 'admin' ||
    staffRole === 'super_admin' ||
    Boolean(permissions?.can_manage_rooms);

  const loadDemoConfig = useCallback(async () => {
    setDemoLoading(true);
    try {
      const cfg = await fetchDemoVisitorConfig();
      if (cfg && typeof cfg === 'object') {
        setDemoConfig(cfg);
      }
    } catch (e) {
      console.warn('[AdminRooms] fetchDemoVisitorConfig failed:', e);
    } finally {
      setDemoLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDemoConfig();
  }, [loadDemoConfig]);

  const handleToggleDemoVisitors = async () => {
    if (demoBusy) return;
    setDemoBusy(true);
    try {
      const nextEnabled = !Boolean(demoConfig?.enabled);
      const updated = await updateDemoVisitorConfig({ enabled: nextEnabled });
      if (updated && typeof updated === 'object') {
        setDemoConfig(updated);
      } else {
        await loadDemoConfig();
      }
      toast({ title: t('s4.admin.demoVisitors.savedToast') });
    } catch (e) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' });
    } finally {
      setDemoBusy(false);
    }
  };

  const handleEvacuateDemoVisitors = async () => {
    if (demoBusy) return;
    setDemoBusy(true);
    try {
      const res = await evacuateDemoVisitors(null);
      const count = Number(res?.evacuated_count ?? res?.count ?? 0);
      toast({ title: t('s4.admin.demoVisitors.evacuatedToast', { count }) });
      await loadDemoConfig();
    } catch (e) {
      toast({ title: 'Error', description: e.message, variant: 'destructive' });
    } finally {
      setDemoBusy(false);
    }
  };

  // ============================================
  // FETCH ROOMS
  // ============================================
  const fetchRooms = async (currentPage = page) => {
    const request = ++requestVersion.current;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_rooms_directory', {
        p_search: searchTerm.trim(),
        p_filters: filters,
        p_page: currentPage,
      });
      if (error) throw error;
      if (request !== requestVersion.current) return;
      setRooms(data?.rooms || []);
      setTotalCount(data?.count || 0);
    } catch (e) {
      if (request === requestVersion.current) {
        toast({ title: 'Error', description: e.message, variant: 'destructive' });
      }
    } finally {
      if (request === requestVersion.current) setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(0);
      fetchRooms(0);
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  useEffect(() => {
    const channel = supabase
      .channel('admin-rooms-changes')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'live_rooms' },
        (payload) => {
          setRooms((prev) =>
            prev.map((r) => (r.id === payload.new.id ? { ...r, ...payload.new } : r))
          );
          setManagingRoom((prev) =>
            prev?.id === payload.new.id ? { ...prev, ...payload.new } : prev
          );
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(0);
    fetchRooms(0);
  };

  // ============================================
  // FETCH ROOM USERS
  // ============================================
  const fetchRoomUsers = async (roomId) => {
    setLoadingUsers(true);
    try {
      const { data } = await supabase
        .from('live_room_mic_seats')
        .select('seat_no, user_id, locked')
        .eq('room_id', roomId)
        .not('user_id', 'is', null);

      const userIds = (data || []).map((s) => s.user_id).filter(Boolean);
      let profilesMap = {};
      if (userIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase.rpc(
          'admin_room_profile_cards',
          { p_ids: userIds }
        );
        if (profilesError) throw profilesError;
        (profiles || []).forEach((p) => {
          profilesMap[p.id] = p;
        });
      }

      setRoomUsers(
        (data || []).map((s) => ({
          ...s,
          seat_index: s.seat_no,
          is_muted: s.locked,
          profile: profilesMap[s.user_id] || null,
        }))
      );
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingUsers(false);
    }
  };

  // ============================================
  // ROOM ACTIONS
  // ============================================

  // حظر غرفة
  const handleBanRoom = async (room) => {
    if (!window.confirm(`Archive room "${room.title}"? All room data will be preserved.`)) return;
    const { error } = await supabase.rpc('admin_manage_room', {
      p_action: 'update',
      p_room_id: room.id,
      p_values: { status: 'archived' },
      p_expected_updated_at: room.updated_at,
    });
    if (!error) {
      toast({ title: '⛔ Room archived' });
      fetchRooms();
      const adminCh = supabase.channel(`lr_${room.id}`);
      await adminCh.send({
        type: 'broadcast',
        event: 'admin_room_update',
        payload: { room_id: room.id, is_active: false, action: 'ban' },
      });
      supabase.removeChannel(adminCh);
    } else {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    }
  };

  // فك حظر غرفة
  const handleUnbanRoom = async (room) => {
    const { error } = await supabase.rpc('admin_manage_room', {
      p_action: 'update',
      p_room_id: room.id,
      p_values: { status: 'active' },
      p_expected_updated_at: room.updated_at,
    });
    if (!error) {
      toast({ title: '✅ Room activated' });
      fetchRooms();
    } else {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    }
  };

  // فتح قفل الغرفة (للأدمن فقط)
  const handleUnlockRoom = async (room) => {
    if (!isManager || !room?.id) return;
    const { data, error } = await supabase.rpc('unlock_live_room_secure', {
      p_room_id: room.id,
    });
    if (!error && data?.success !== false) {
      toast({ title: '🔓 Room unlocked' });
      try {
        const roomCh = supabase.channel(`lr_${room.id}`);
        await roomCh.send({
          type: 'broadcast',
          event: 'room_unlocked',
          payload: { room_id: room.id },
        });
        await roomCh.send({
          type: 'broadcast',
          event: 'admin_room_update',
          payload: {
            room_id: room.id,
            is_locked: false,
            lock_expires_at: null,
            action: 'unlock',
          },
        });
        supabase.removeChannel(roomCh);

        const lobbyCh = supabase.channel('rooms_lobby_lock_rt');
        await lobbyCh.send({
          type: 'broadcast',
          event: 'room_unlocked',
          payload: { room_id: room.id },
        });
        supabase.removeChannel(lobbyCh);
      } catch {
        // Non-fatal broadcast sync
      }

      setRooms((prev) =>
        prev.map((r) =>
          r.id === room.id
            ? { ...r, is_locked: false, has_pin: false, lock_expires_at: null }
            : r
        )
      );
      if (managingRoom?.id === room.id) {
        setManagingRoom((prev) =>
          prev ? { ...prev, is_locked: false, has_pin: false, lock_expires_at: null } : prev
        );
      }
      fetchRooms();
    } else {
      toast({
        title: 'Error',
        description: error?.message || data?.error || 'Failed to unlock room',
        variant: 'destructive',
      });
    }
  };

  // إغلاق الشات
  const handleToggleChat = async (room) => {
    const newVal = !room.chat_disabled;
    const { error } = await supabase
      .from('live_rooms')
      .update({ chat_disabled: newVal })
      .eq('id', room.id)
      .select('id,chat_disabled');

    if (!error) {
      toast({ title: newVal ? '🔇 Chat disabled' : '💬 Chat enabled' });
      const adminCh = supabase.channel(`lr_${room.id}`);
      await adminCh.send({
        type: 'broadcast',
        event: 'admin_room_update',
        payload: { room_id: room.id, chat_disabled: newVal, action: 'chat_toggle' },
      });
      supabase.removeChannel(adminCh);
      setRooms((prev) =>
        prev.map((r) => (r.id === room.id ? { ...r, chat_disabled: newVal } : r))
      );
      setManagingRoom((prev) =>
        prev?.id === room.id ? { ...prev, chat_disabled: newVal } : prev
      );
    } else {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    }
  };

  // مسح خلفية الغرفة
  const handleClearBackground = async (room) => {
    if (!window.confirm('Clear room background?')) return;
    const { error } = await supabase
      .from('live_rooms')
      .update({ background_url: null })
      .eq('id', room.id);
    if (!error) {
      toast({ title: '🗑️ Background cleared' });
      fetchRooms();
      const adminCh = supabase.channel(`lr_${room.id}`);
      await adminCh.send({
        type: 'broadcast',
        event: 'admin_room_update',
        payload: { room_id: room.id, background_url: null, action: 'clear_background' },
      });
      supabase.removeChannel(adminCh);
      if (managingRoom?.id === room.id) {
        setManagingRoom((prev) => ({ ...prev, background_url: null }));
      }
    }
  };

  // كتم مايك مستخدم
  const handleMuteUser = async (roomId, userId) => {
    const { error } = await supabase
      .from('live_room_mic_seats')
      .update({ locked: true })
      .eq('room_id', roomId)
      .eq('user_id', userId);
    if (!error) {
      toast({ title: '🔇 User muted' });
      setRoomUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, is_muted: true } : u))
      );
    }
  };

  // فك كتم مايك مستخدم
  const handleUnmuteUser = async (roomId, userId) => {
    const { error } = await supabase
      .from('live_room_mic_seats')
      .update({ locked: false })
      .eq('room_id', roomId)
      .eq('user_id', userId);
    if (!error) {
      toast({ title: '🎤 User unmuted' });
      setRoomUsers((prev) =>
        prev.map((u) => (u.user_id === userId ? { ...u, is_muted: false } : u))
      );
    }
  };

  // طرد مستخدم من الغرفة
  const handleKickUser = async (roomId, userId, profile) => {
    if (profile?.moderation_protected) {
      toast({ title: '⚠️ Cannot kick admin users', variant: 'destructive' });
      return;
    }
    if (!window.confirm(`Kick ${profile?.name} from room?`)) return;
    const { error } = await supabase
      .from('live_room_mic_seats')
      .delete()
      .eq('room_id', roomId)
      .eq('user_id', userId);
    if (!error) {
      toast({ title: '👢 User kicked' });
      setRoomUsers((prev) => prev.filter((u) => u.user_id !== userId));
    }
  };

  // حظر مستخدم من داخل الغرفة
  const handleBanUserFromRoom = async (userId, profile) => {
    if (profile?.moderation_protected) {
      toast({ title: '⚠️ Cannot ban admin users', variant: 'destructive' });
      return;
    }
    if (
      !window.confirm(
        `Ban ${profile?.name}? This will ban them from the entire platform for 24h.`
      )
    ) {
      return;
    }
    const { error } = await supabase.from('user_bans').upsert(
      {
        user_id: userId,
        banned_until: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        reason: 'Banned by admin from room',
        is_active: true,
        banned_by: (await supabase.auth.getUser()).data?.user?.id,
      },
      { onConflict: 'user_id' }
    );
    if (!error) {
      toast({ title: '⛔ User banned for 24h' });
      setRoomUsers((prev) => prev.filter((u) => u.user_id !== userId));
    }
  };

  // ============================================
  // RENDER
  // ============================================
  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h1 className="text-2xl font-bold">Rooms Management</h1>
        <div className="flex items-center gap-2">
          <Button onClick={() => setEditor({ mode: 'create', room: null })}>Create Room</Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchRooms();
              loadDemoConfig();
            }}
          >
            <RefreshCw className="h-4 w-4 me-1" /> Refresh
          </Button>
        </div>
      </div>

      {/* Quick Demo Visitors Toggle Bar */}
      <div
        dir={i18n.dir()}
        className={`mb-5 rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
          demoConfig?.enabled
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-slate-50 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div
            className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${
              demoConfig?.enabled
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-200 text-slate-600'
            }`}
          >
            <Users className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-900">
                {t('s4.admin.demoVisitors.quickBarTitle')}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold border ${
                  demoConfig?.enabled
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {demoLoading
                  ? '...'
                  : demoConfig?.enabled
                    ? t('s4.admin.demoVisitors.statusActive')
                    : t('s4.admin.demoVisitors.statusOff')}
              </span>
              {demoConfig ? (
                <span className="text-xs text-slate-600">
                  {t('s4.admin.demoVisitors.quickBarSessionsCount', {
                    active: Number(demoConfig.active_sessions_count || 0),
                    pool: Number(demoConfig.pool_count || 0),
                  })}
                </span>
              ) : null}
            </div>
            {demoConfig ? (
              <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500">
                <span>
                  {t('s4.admin.demoVisitors.roomsSurfaceShort')}:{' '}
                  <strong>{demoConfig.apply_to_voice_rooms ? 'ON' : 'OFF'}</strong>
                </span>
                <span>·</span>
                <span>
                  {t('s4.admin.demoVisitors.broadcastsSurfaceShort')}:{' '}
                  <strong>{demoConfig.apply_to_broadcasts ? 'ON' : 'OFF'}</strong>
                </span>
                <span>·</span>
                <span>
                  {t('s4.admin.demoControl.onlineShort', {
                    defaultValue: 'Online',
                  })}:{' '}
                  <strong>
                    {demoConfig.online_presence_enabled
                      ? `ON (${Number(demoConfig.online_now_count || 0)})`
                      : 'OFF'}
                  </strong>
                </span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={demoConfig?.enabled ? 'outline' : 'default'}
            disabled={demoLoading || demoBusy}
            onClick={handleToggleDemoVisitors}
            className={`gap-1.5 ${
              demoConfig?.enabled
                ? 'border-amber-300 text-amber-800 hover:bg-amber-50'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {demoBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Power className="h-3.5 w-3.5" />
            )}
            {demoConfig?.enabled
              ? t('s4.admin.demoVisitors.quickBarToggleOff')
              : t('s4.admin.demoVisitors.quickBarToggleOn')}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={demoLoading || demoBusy}
            onClick={handleEvacuateDemoVisitors}
            className="gap-1.5 border-rose-200 text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('s4.admin.demoVisitors.evacuateBtn')}
          </Button>

          <Link
            to="/admin/seed#demo-visitors"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            <Settings2 className="h-3.5 w-3.5" />
            {t('s4.admin.demoVisitors.quickBarConfigureLink')}
          </Link>
        </div>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2 mb-6">
        <Input
          placeholder="Room name, owner or ID…"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <Button type="submit" disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : <Search />}
        </Button>
      </form>

      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          aria-label="Filter category"
          placeholder="Category slug"
          value={filters.category || ''}
          onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
        />
        <Input
          aria-label="Filter owner"
          placeholder="Owner name or profile ID"
          value={filters.owner || ''}
          onChange={(e) => setFilters((f) => ({ ...f, owner: e.target.value }))}
        />
        <select
          aria-label="Quality"
          className="h-10 min-w-0 rounded-md border bg-white px-3 text-sm"
          value={filters.quality || ''}
          onChange={(e) => setFilters((f) => ({ ...f, quality: e.target.value }))}
        >
          <option value="">All quality states</option>
          <option value="profile">Missing Profile Photo</option>
          <option value="cover">Missing Room Cover</option>
          <option value="ready">Ready</option>
          <option value="attention">Needs Attention</option>
        </select>
        {[
          [
            'status',
            'All states',
            [
              ['active', 'Active'],
              ['draft', 'Draft'],
              ['archived', 'Archived'],
            ],
          ],
          [
            'presence',
            'Any activity',
            [
              ['online', 'Online'],
              ['offline', 'Offline'],
            ],
          ],
          [
            'visibility',
            'Any visibility',
            [
              ['public', 'Public'],
              ['hidden', 'Hidden'],
            ],
          ],
          [
            'missing',
            'All images',
            [
              ['cover', 'Missing Image'],
              ['background', 'Missing Background'],
            ],
          ],
          ['sort', 'Newest', [['oldest', 'Oldest']]],
        ].map(([key, label, options]) => (
          <select
            key={key}
            aria-label={label}
            className="h-10 min-w-0 rounded-md border bg-white px-3 text-sm"
            value={filters[key] || ''}
            onChange={(e) => setFilters((f) => ({ ...f, [key]: e.target.value }))}
          >
            <option value="">{label}</option>
            {options.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        ))}
        <Button
          variant="outline"
          onClick={() => {
            setSearchTerm('');
            setFilters({});
          }}
        >
          Reset filters
        </Button>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        Online counts participants seen in the last 2 minutes. Draft and Archived preserve all room data.
      </p>
      <div className="bg-white rounded-lg shadow-md overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Room</TableHead>
              <TableHead>ID</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead>Users</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Chat</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="text-center">
                  <Loader2 className="mx-auto animate-spin" />
                </TableCell>
              </TableRow>
            ) : (
              rooms.map((room) => {
                const locked = isRoomEffectivelyLocked(room);
                const expiredLock = hasExpiredLock(room);
                const isVideoCover = Boolean(room.avatar_url) && isVideoMediaUrl(room.avatar_url);

                return (
                  <TableRow key={room.id} className={!room.is_active ? 'opacity-50 bg-red-50' : ''}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {isVideoCover ? (
                          <video
                            src={room.avatar_url}
                            muted
                            loop
                            autoPlay
                            playsInline
                            className="w-10 h-10 min-w-10 min-h-10 rounded-lg object-cover bg-gray-200"
                          />
                        ) : (
                          <img
                            src={room.avatar_url || DEFAULT_AVATAR}
                            onError={(e) => {
                              e.currentTarget.onerror = null;
                              e.currentTarget.src = DEFAULT_AVATAR;
                            }}
                            alt="room"
                            width={40}
                            height={40}
                            loading="lazy"
                            className="w-10 h-10 min-w-10 min-h-10 rounded-lg object-cover bg-gray-200"
                          />
                        )}
                        <div>
                          <p className="font-medium text-sm">{room.title || 'Untitled'}</p>
                          {!room.avatar_url?.trim() && (
                            <span className="text-xs font-medium text-amber-700 block">
                              Missing Cover
                            </span>
                          )}
                          {locked ? (
                            <span className="text-xs text-amber-600 font-medium block">
                              🔒 Locked
                              {room.lock_expires_at
                                ? ` (until ${new Date(room.lock_expires_at).toLocaleDateString()})`
                                : ''}
                            </span>
                          ) : expiredLock ? (
                            <span className="text-xs text-slate-500 block">🔓 Lock Expired</span>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-slate-500">#{room.public_room_id}</TableCell>
                    <TableCell>
                      <div className="text-sm">
                        <p className="font-medium">{room.owner?.name || '—'}</p>
                        <p className="text-xs text-slate-400">#{room.owner?.profile_id}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <span className="text-sm font-medium">{room.participant_count}</span>
                    </TableCell>
                    <TableCell>
                      {room.is_active ? (
                        <span className="text-xs font-bold text-green-600 bg-green-50 px-2 py-1 rounded-full">
                          Active
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-full capitalize">
                          {room.status || 'archived'}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {room.chat_disabled ? (
                        <span className="text-xs text-red-500">Disabled</span>
                      ) : (
                        <span className="text-xs text-green-500">Enabled</span>
                      )}
                    </TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {new Date(room.created_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 flex-wrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditor({ mode: 'edit', room })}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setEditor({ mode: 'transfer', room })}
                        >
                          Owner
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setManagingRoom(room);
                            fetchRoomUsers(room.id);
                          }}
                          title="Manage Room"
                        >
                          <Shield className="h-4 w-4" />
                        </Button>

                        {(locked || expiredLock) && isManager && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-amber-600 hover:bg-amber-50"
                            onClick={() => handleUnlockRoom(room)}
                            title="Unlock Room"
                          >
                            <Unlock className="h-4 w-4" />
                          </Button>
                        )}

                        <Button
                          variant="outline"
                          size="sm"
                          className={
                            room.chat_disabled
                              ? 'text-green-600 hover:bg-green-50'
                              : 'text-slate-600 hover:bg-slate-50'
                          }
                          onClick={() => handleToggleChat(room)}
                          title={room.chat_disabled ? 'Enable Chat' : 'Disable Chat'}
                        >
                          {room.chat_disabled ? (
                            <MessageSquare className="h-4 w-4" />
                          ) : (
                            <MessageSquare className="h-4 w-4 text-red-500" />
                          )}
                        </Button>

                        {room.is_active ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-red-600 hover:bg-red-50"
                            onClick={() => handleBanRoom(room)}
                            title="Archive Room"
                          >
                            <Ban className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-green-600 hover:bg-green-50"
                            onClick={() => handleUnbanRoom(room)}
                            title="Activate Room"
                          >
                            <Unlock className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
            {!loading && rooms.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center p-4 text-gray-500">
                  No rooms found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {editor && (
        <RoomEditorDialog
          key={editor.room?.id || 'new'}
          {...editor}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            fetchRooms();
            toast({ title: 'Room saved' });
          }}
        />
      )}
      <div className="flex items-center justify-between mt-4 px-2">
        <span className="text-sm text-slate-500">
          Showing {Math.min(page * PAGE_SIZE + 1, totalCount)}–
          {Math.min((page + 1) * PAGE_SIZE, totalCount)} of {totalCount} rooms
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0 || loading}
            onClick={() => {
              setPage((p) => p - 1);
              fetchRooms(page - 1);
            }}
          >
            ← Prev
          </Button>
          <span className="text-sm font-medium">
            Page {page + 1} of {Math.ceil(totalCount / PAGE_SIZE) || 1}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={(page + 1) * PAGE_SIZE >= totalCount || loading}
            onClick={() => {
              setPage((p) => p + 1);
              fetchRooms(page + 1);
            }}
          >
            Next →
          </Button>
        </div>
      </div>

      {/* ============================================ */}
      {/* MANAGE ROOM MODAL */}
      {/* ============================================ */}
      <Dialog open={!!managingRoom} onOpenChange={(o) => !o && setManagingRoom(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              🛡️ Manage Room: {managingRoom?.title}{' '}
              <span className="text-slate-400 text-sm">#{managingRoom?.public_room_id}</span>
            </DialogTitle>
          </DialogHeader>

          {managingRoom && (
            <div className="space-y-6 py-2">
              {/* Room Info */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">Owner</p>
                  <p className="font-medium">{managingRoom.owner?.name || '—'}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">Participants</p>
                  <p className="font-medium">{managingRoom.participant_count}</p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">Status</p>
                  <p
                    className={`font-medium ${
                      managingRoom.is_active ? 'text-green-600' : 'text-red-600'
                    }`}
                  >
                    {managingRoom.is_active ? 'Active' : 'Banned'}
                  </p>
                </div>
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">Chat</p>
                  <p
                    className={`font-medium ${
                      managingRoom.chat_disabled ? 'text-red-600' : 'text-green-600'
                    }`}
                  >
                    {managingRoom.chat_disabled ? 'Disabled' : 'Enabled'}
                  </p>
                </div>
              </div>

              {/* Room Controls */}
              <div>
                <Label className="text-base font-semibold">🎮 Room Controls</Label>
                <div className="flex flex-wrap gap-2 mt-3">
                  {(isRoomEffectivelyLocked(managingRoom) || hasExpiredLock(managingRoom)) &&
                    isManager && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-amber-600"
                        onClick={() => handleUnlockRoom(managingRoom)}
                      >
                        <Unlock className="h-4 w-4 me-1" /> Unlock Room
                      </Button>
                    )}

                  <Button
                    variant="outline"
                    size="sm"
                    className={managingRoom.chat_disabled ? 'text-green-600' : 'text-red-600'}
                    onClick={() => handleToggleChat(managingRoom)}
                  >
                    {managingRoom.chat_disabled ? (
                      <>
                        <MessageSquare className="h-4 w-4 me-1" /> Enable Chat
                      </>
                    ) : (
                      <>
                        <MessageSquare className="h-4 w-4 me-1" /> Disable Chat
                      </>
                    )}
                  </Button>

                  {managingRoom.background_url && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600"
                      onClick={() => handleClearBackground(managingRoom)}
                    >
                      <Trash2 className="h-4 w-4 me-1" /> Clear Background
                    </Button>
                  )}

                  {managingRoom.is_active ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600"
                      onClick={() => {
                        handleBanRoom(managingRoom);
                        setManagingRoom(null);
                      }}
                    >
                      <Ban className="h-4 w-4 me-1" /> Ban Room
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-green-600"
                      onClick={() => {
                        handleUnbanRoom(managingRoom);
                        setManagingRoom(null);
                      }}
                    >
                      <Unlock className="h-4 w-4 me-1" /> Unban Room
                    </Button>
                  )}
                </div>
              </div>

              {/* Room Users */}
              <div>
                <Label className="text-base font-semibold">
                  👥 Room Participants ({roomUsers.length})
                </Label>
                {loadingUsers ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="animate-spin" />
                  </div>
                ) : roomUsers.length === 0 ? (
                  <p className="text-sm text-slate-500 mt-2">No participants in this room</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {roomUsers.map((seat) => {
                      const isAdminUser = seat.profile?.moderation_protected;
                      return (
                        <div
                          key={seat.user_id}
                          className={`flex items-center justify-between p-3 rounded-lg border ${
                            isAdminUser
                              ? 'bg-purple-50 border-purple-100'
                              : 'bg-slate-50 border-slate-100'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-400">Seat {seat.seat_index}</span>
                            <p className="text-sm font-medium">{seat.profile?.name || '—'}</p>
                            {isAdminUser && (
                              <span className="text-xs bg-purple-100 text-purple-700 px-1.5 py-0.5 rounded font-bold">
                                {seat.profile?.staff_label || 'Admin'}
                              </span>
                            )}
                            {seat.is_muted && (
                              <span className="text-xs text-red-500">🔇 Muted</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            {!isAdminUser && (
                              <>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    seat.is_muted
                                      ? handleUnmuteUser(managingRoom.id, seat.user_id)
                                      : handleMuteUser(managingRoom.id, seat.user_id)
                                  }
                                  title={seat.is_muted ? 'Unmute' : 'Mute'}
                                >
                                  {seat.is_muted ? (
                                    <Mic className="h-3 w-3 text-green-600" />
                                  ) : (
                                    <MicOff className="h-3 w-3 text-red-600" />
                                  )}
                                </Button>

                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-orange-600 hover:bg-orange-50"
                                  onClick={() =>
                                    handleKickUser(managingRoom.id, seat.user_id, seat.profile)
                                  }
                                  title="Kick User"
                                >
                                  👢
                                </Button>

                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="text-red-600 hover:bg-red-50"
                                  onClick={() => handleBanUserFromRoom(seat.user_id, seat.profile)}
                                  title="Ban User"
                                >
                                  <Ban className="h-3 w-3" />
                                </Button>
                              </>
                            )}
                            {isAdminUser && (
                              <span className="text-xs text-purple-500 italic">Protected</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setManagingRoom(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
