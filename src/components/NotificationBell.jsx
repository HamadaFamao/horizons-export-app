import {broadcast,broadcastMessage} from '@/lib/broadcast';
import useCollaborationInvitations from '@/hooks/useCollaborationInvitations';
import CollaborationInvitations from '@/components/collaboration/CollaborationInvitations';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { unreadActivity } from '@/lib/familyActivity';
import { FamilyActivityNotifications } from '@/components/family/FamilyActivityBadge';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import { Bell, UserPlus, Heart, MessageCircle, Bookmark, Gift, Users, UserCheck, Share2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import { loadAdminNotifications, FAMO_SYSTEM_LOGO, FAMO_READ_EVENT, markFamoMessagesRead } from '@/lib/adminMessages';
import { useToast } from '@/components/ui/use-toast';

const NOTIFICATION_ICONS = {
  admin_system: { icon: Bell, color: 'text-blue-500', bg: 'bg-blue-50' },
  friend_request: { icon: UserPlus, color: 'text-blue-500', bg: 'bg-blue-50' },
  friend_accepted: { icon: UserCheck, color: 'text-green-500', bg: 'bg-green-50' },
  follow: { icon: Users, color: 'text-purple-500', bg: 'bg-purple-50' },
  post_like: { icon: Heart, color: 'text-rose-500', bg: 'bg-rose-50' },
  post_comment: { icon: MessageCircle, color: 'text-blue-500', bg: 'bg-blue-50' },
  post_save: { icon: Bookmark, color: 'text-indigo-500', bg: 'bg-indigo-50' },
  post_repost: { icon: Share2, color: 'text-green-500', bg: 'bg-green-50' },
  post_gift: { icon: Gift, color: 'text-purple-500', bg: 'bg-purple-50' },
  comment_reply: { icon: MessageCircle, color: 'text-green-500', bg: 'bg-green-50' },
  gift_received: { icon: Gift, color: 'text-amber-500', bg: 'bg-amber-50' },
};

const NOTIFICATION_MESSAGES = {
  friend_request: (name) => `${name} sent you a friend request`,
  friend_accepted: (name) => `${name} accepted your friend request`,
  follow: (name) => `${name} started following you`,
  post_like: (name) => `${name} liked your post`,
  post_comment: (name) => `${name} commented on your post`,
  post_save: (name) => `${name} saved your post`,
  post_repost: (name) => `${name} reposted your post`,
  post_gift: (name) => `${name} sent a gift on your video`,
  comment_reply: (name) => `${name} replied to your comment`,
  gift_received: (name) => `${name} sent you a gift`,
};

export default function NotificationBell({ className }) {
  const { user } = useAuth();
  const collaborationInvites = useCollaborationInvitations();
  const familyUnread = unreadActivity(useFamilyActivity()).length;
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [liveInvites,setLiveInvites]=useState({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [friendRequests, setFriendRequests] = useState([]);
  const [handledNotifs, setHandledNotifs] = useState(new Set());
  const panelRef = useRef(null);
  const panelContentRef = useRef(null);
  const refreshOpenRef=useRef(null);
  const currentUserRef = useRef(user?.id);
  currentUserRef.current = user?.id;

  useEffect(() => {
    setAdminUnreadCount(0);
    setNotifications([]);
    setOpen(false);
    if (!user?.id) return;
    let active = true;
    const refresh = async () => {
      const { data, error } = await supabase.rpc('get_my_admin_system_messages', { p_count_only: true });
      if (active && !error) setAdminUnreadCount(data?.unread || 0);
    };
    refresh();
    // Polling also discovers scheduled deliveries and catches reconnect gaps.
    const timer = setInterval(refresh, 30000);
    const channel = supabase.channel(`admin-messages:${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_recipients', filter: `user_id=eq.${user.id}` }, refresh)
      .subscribe();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(FAMO_READ_EVENT, refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(FAMO_READ_EVENT, refresh);
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    fetchUnreadCount();

    // Realtime subscription
    const channel = supabase
      .channel('notifications')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, () => {
        fetchUnreadCount();
        refreshOpenRef.current?.();
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [user?.id]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target) &&
          (!panelContentRef.current || !panelContentRef.current.contains(e.target))) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchUnreadCount = async () => {
    if (!user?.id) return;
    const { count } = await supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false);
    setUnreadCount(count || 0);

    // Friend requests count
    const { count: frCount } = await supabase
      .from('user_friends')
      .select('*', { count: 'exact', head: true })
      .eq('addressee_id', user.id)
      .eq('status', 'pending');
    setFriendRequests(frCount || 0);
  };

  const fetchNotifications = async () => {
    const viewerId = user?.id;
    if (!viewerId) return;
    setLoading(true);
    try {
      const { data } = await supabase.rpc('get_notifications', {
        p_limit: 30,
        p_offset: 0,
      });
      let adminRows = [];
      if((data||[]).some(n=>n.type==='live_invitation')){try{const r=await broadcast('live_notifications');if(currentUserRef.current===viewerId)setLiveInvites(Object.fromEntries(r.items.map(i=>[i.id,i])));}catch{if(currentUserRef.current===viewerId){setLiveInvites({});toast({title:'Live invitations could not load. Reopen Notifications to retry.',variant:'destructive'});}}}

      try {
        const admin = await loadAdminNotifications(supabase);
        adminRows = admin.rows;
        setAdminUnreadCount(admin.unread);
      } catch (error) {
        console.error('[ADMIN_MESSAGES_LOAD_ERROR]', error);
        if (currentUserRef.current === viewerId) toast({ title: 'تعذر تحميل رسائل النظام. اقفل الإشعارات وافتحها لإعادة المحاولة.', variant: 'destructive' });
      }
      if (currentUserRef.current !== viewerId) return;
      setNotifications([...(data || []), ...adminRows].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
      const unreadIds = adminRows.filter(row => !row.is_read).map(row => row.recipient_id);
      if (unreadIds.length) {
        await markFamoMessagesRead(supabase, viewerId, unreadIds);
        {
          const countResult = await supabase.rpc('get_my_admin_system_messages', { p_count_only: true });
          if (!countResult.error && currentUserRef.current === viewerId) setAdminUnreadCount(countResult.data?.unread || 0);
        }
      }
      // Mark all as read
      await supabase.rpc('mark_notifications_read');
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  };

  refreshOpenRef.current=open?fetchNotifications:null;

  const handleOpen = () => {
    setOpen(!open);
    if (!open) fetchNotifications();
  };

  const handleNotificationClick = async (notif) => {
    if(notif.type==='live_invitation'){const invite=liveInvites[notif.entity_id];if(!invite)return;try{await broadcast('channel_read',{channelId:invite.channel_id});setOpen(false);navigate('/live/channel/'+invite.channel_id);}catch(e){toast({title:broadcastMessage(e),variant:'destructive'});}return;}

    if (notif.type === 'admin_system') {
      setOpen(false);
      navigate(`/messages/system?recipient=${encodeURIComponent(notif.recipient_id)}`);
      return;
    }
    setOpen(false);
    // لو الإشعار عنده actor، نروح لبروفايله
    if (notif.actor_profile_id) {
      navigate(`/user/${notif.actor_profile_id}`);
    }
  };

  const handleFriendAction = async (requesterId, action) => {
    const { data } = await supabase.rpc('handle_friend_request', {
      p_target_id: requesterId,
      p_action: action,
    });
    if (data?.success) {
      setHandledNotifs(prev => new Set([...prev, requesterId]));
      fetchNotifications();
      fetchUnreadCount();
    }
  };

  return (
    <div className={cn('relative', className)} ref={panelRef}>
      {/* Bell Button */}
      <button
        onClick={handleOpen}
        className="relative p-2 hover:bg-gray-100 rounded-full transition"
      >
        <Bell className="w-6 h-6 text-gray-700" />
        {unreadCount + adminUnreadCount + familyUnread + collaborationInvites.items.length > 0 && (
          <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[10px] font-bold min-w-[18px] h-[18px] rounded-full flex items-center justify-center px-1">
            {unreadCount + adminUnreadCount + familyUnread + collaborationInvites.items.length > 99 ? '99+' : unreadCount + adminUnreadCount + familyUnread + collaborationInvites.items.length}
          </span>
        )}
      </button>

      {/* Panel */}
      {open && typeof document !== 'undefined' && createPortal(
        <div ref={panelContentRef} className="fixed inset-x-4 top-16 sm:inset-x-auto sm:right-4 sm:w-80 w-auto max-h-[calc(100dvh-5rem)] bg-white rounded-2xl shadow-xl border border-gray-100 z-[10000] overflow-hidden flex flex-col">
          {/* Header */}
          <div className="px-4 py-3 border-b flex items-center justify-between">
            <h3 className="font-bold text-gray-900">Notifications</h3>
            {friendRequests > 0 && (
              <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-0.5 rounded-full">
                {friendRequests} friend request{friendRequests > 1 ? 's' : ''}
              </span>
            )}
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
            {collaborationInvites.error && <p className="p-3 text-sm" role="status">Podcast invitations are temporarily unavailable. <button onClick={collaborationInvites.refresh}>Retry</button></p>}
            <button className="w-full text-left p-3 font-semibold" onClick={() => {setOpen(false); navigate('/invitations');}}>🎙 Invitation Center</button>
            <CollaborationInvitations items={collaborationInvites.items} refresh={collaborationInvites.refresh} onNavigate={() => setOpen(false)} />
            <FamilyActivityNotifications onNavigate={() => setOpen(false)} />
            {loading ? (
              <div className="py-8 text-center text-gray-400 text-sm">Loading...</div>
            ) : notifications.length === 0 ? (familyUnread || collaborationInvites.items.length ? null : (
              <div className="py-8 text-center">
                <Bell className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                <p className="text-gray-400 text-sm">No notifications yet</p>
              </div>
            )) : (
              notifications.map(notif => {
                const config = NOTIFICATION_ICONS[notif.type] || NOTIFICATION_ICONS.follow;
                const Icon = config.icon;
                const liveInvite=notif.type==='live_invitation'?liveInvites[notif.entity_id]:null;
                const message = notif.type==='live_invitation' ? (liveInvite?liveInvite.sender_name+' invited you to watch '+(liveInvite.sender_is_host?'their':liveInvite.host_name+"’s")+' Live: '+liveInvite.live_title:'Live invitation is no longer available to this account.') : notif.type === 'admin_system'
                  ? [notif.title, notif.content].filter(Boolean).join(' — ')
                  : NOTIFICATION_MESSAGES[notif.type]?.(notif.actor_name || 'Someone') || 'New notification';

                return (
                  <div
                    key={notif.id}
                    className={cn(
                      'flex items-start gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer transition',
                      !notif.is_read && 'bg-blue-50/30'
                    )}
                    onClick={() => handleNotificationClick(notif)}
                  >
                    {/* Avatar */}
                    <div className="relative shrink-0">
                      <img
                        src={notif.type === 'admin_system' ? FAMO_SYSTEM_LOGO : liveInvite?.avatar_url || notif.actor_avatar || '/default-avatar.svg'}
                        className="w-10 h-10 rounded-full object-cover"
                        onError={(e) => { if (notif.type !== 'admin_system') e.currentTarget.src = '/default-avatar.svg'; }}
                      />
                      <div className={cn('absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center', config.bg)}>
                        <Icon className={cn('w-3 h-3', config.color)} />
                      </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-gray-800 leading-snug">{message}</p>{liveInvite&&<><small>{liveInvite.channel_title} · {liveInvite.state==='ended'?'Ended · Open Channel':'LIVE · Watch'}</small>{liveInvite.cover_url&&<img src={liveInvite.cover_url} alt="" loading="lazy" className="w-full max-h-28 object-cover rounded-lg"/>}</>}
                      {notif.type === 'admin_system' && notif.mediaUrl && (
                        /\.(mp4|webm|mov)$/i.test(notif.media_path)
                          ? <video src={notif.mediaUrl} controls preload="metadata" playsInline onClick={event => event.stopPropagation()} />
                          : <img src={notif.mediaUrl} alt={notif.title || 'مرفق رسالة النظام'} loading="lazy" />
                      )}
                      {notif.type === 'admin_system' && notif.mediaError && <p role="alert">تعذر تحميل المرفق. اقفل الإشعارات وافتحها لإعادة المحاولة.</p>}
                      <p className="text-xs text-gray-400 mt-0.5">
                        {formatDistanceToNow(new Date(notif.created_at), { addSuffix: true })}
                      </p>

                      {notif.type === 'friend_request' && (
                        <p className="text-xs text-indigo-500 mt-1">
                          Tap to view profile →
                        </p>
                      )}

                      {notif.type === 'follow' && (
                        <p className="text-xs text-purple-500 mt-1">
                          Tap to view profile →
                        </p>
                      )}
                    </div>

                    {!notif.is_read && (
                      <div className="w-2 h-2 bg-blue-500 rounded-full shrink-0 mt-2" />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}


