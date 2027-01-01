import { broadcast, broadcastMessage } from '@/lib/broadcast';
import useCollaborationInvitations from '@/hooks/useCollaborationInvitations';
import CollaborationInvitations from '@/components/collaboration/CollaborationInvitations';
import { useFamilyActivity } from '@/context/FamilyActivityContext.js';
import { unreadActivity } from '@/lib/familyActivity';
import { FamilyActivityNotifications } from '@/components/family/FamilyActivityBadge';
import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import {
  Bell,
  Briefcase,
  UserPlus,
  Heart,
  MessageCircle,
  Bookmark,
  Gift,
  Users,
  UserCheck,
  Share2,
  BadgeCheck,
  CheckCircle2,
  XCircle,
  Megaphone,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { loadAdminNotifications, FAMO_SYSTEM_LOGO, FAMO_READ_EVENT, markFamoMessagesRead } from '@/lib/adminMessages';
import { localizeAdminSystemMessage, localizeNotificationRow } from '@/lib/localizeSystemNotification';
import { useToast } from '@/components/ui/use-toast';

const OFFICIAL_SYSTEM_TYPES = new Set([
  'admin_system',
  'kyc_verified',
  'kyc_rejected',
  'ad_approved',
  'ad_rejected',
  'family_request_approved',
  'family_request_rejected',
  'monetization_unlocked',
  'system_notice',
]);

const POST_ENGAGEMENT_TYPES = new Set([
  'post_like',
  'post_comment',
  'comment_reply',
  'post_save',
  'post_repost',
  'post_share',
  'post_gift',
]);

const NOTIFICATION_ICONS = {
  admin_system: { icon: ShieldCheck, color: 'text-sky-600 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-950' },
  kyc_verified: { icon: BadgeCheck, color: 'text-sky-500 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-950' },
  kyc_rejected: { icon: XCircle, color: 'text-rose-500 dark:text-rose-300', bg: 'bg-rose-50 dark:bg-rose-950' },
  ad_approved: { icon: Megaphone, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  ad_rejected: { icon: XCircle, color: 'text-rose-500 dark:text-rose-300', bg: 'bg-rose-50 dark:bg-rose-950' },
  ad_delegation_invite: { icon: ShieldCheck, color: 'text-amber-600 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-950' },
  ad_client_delegated: { icon: Megaphone, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  ad_team_invite: { icon: Briefcase, color: 'text-amber-600 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-950' },
  ad_team_invite_accepted: { icon: UserCheck, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  ad_creator_application: { icon: Briefcase, color: 'text-indigo-600 dark:text-indigo-300', bg: 'bg-indigo-50 dark:bg-indigo-950' },
  ad_creator_application_reviewed: { icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  ad_celebrity_collab_invite: { icon: Megaphone, color: 'text-amber-600 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-950' },
  ad_celebrity_collab_responded: { icon: CheckCircle2, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  ad_celebrity_terms_updated: { icon: ShieldCheck, color: 'text-indigo-600 dark:text-indigo-300', bg: 'bg-indigo-50 dark:bg-indigo-950' },
  ad_client_request: { icon: Briefcase, color: 'text-rose-600 dark:text-rose-300', bg: 'bg-rose-50 dark:bg-rose-950' },
  ad_celebrity_selected: { icon: Megaphone, color: 'text-amber-600 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-950' },
  ad_client_request_updated: { icon: CheckCircle2, color: 'text-sky-600 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-950' },
  digital_seller_request: { icon: Gift, color: 'text-rose-600 dark:text-rose-300', bg: 'bg-rose-50 dark:bg-rose-950' },
  digital_seller_reviewed: { icon: BadgeCheck, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  agency_invite: { icon: Users, color: 'text-indigo-600 dark:text-indigo-300', bg: 'bg-indigo-50 dark:bg-indigo-950' },
  agency_post_published: { icon: CheckCircle2, color: 'text-sky-600 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-950' },
  promo_card_funded: { icon: Gift, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  creator_sponsorship: { icon: Gift, color: 'text-purple-600 dark:text-purple-300', bg: 'bg-purple-50 dark:bg-purple-950' },
  family_request_approved: { icon: ShieldCheck, color: 'text-emerald-600 dark:text-emerald-300', bg: 'bg-emerald-50 dark:bg-emerald-950' },
  family_request_rejected: { icon: XCircle, color: 'text-rose-500 dark:text-rose-300', bg: 'bg-rose-50 dark:bg-rose-950' },
  monetization_unlocked: { icon: Gift, color: 'text-amber-500 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-950' },
  system_notice: { icon: ShieldCheck, color: 'text-sky-600 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-950' },
  friend_request: { icon: UserPlus, color: 'text-blue-500 dark:text-blue-300', bg: 'bg-blue-50 dark:bg-blue-950' },
  friend_accepted: { icon: UserCheck, color: 'text-green-500 dark:text-emerald-300', bg: 'bg-green-50 dark:bg-emerald-950' },
  follow: { icon: Users, color: 'text-purple-500 dark:text-purple-300', bg: 'bg-purple-50 dark:bg-purple-950' },
  post_like: { icon: Heart, color: 'text-rose-500 dark:text-rose-300', bg: 'bg-rose-50 dark:bg-rose-950' },
  post_comment: { icon: MessageCircle, color: 'text-blue-500 dark:text-blue-300', bg: 'bg-blue-50 dark:bg-blue-950' },
  post_save: { icon: Bookmark, color: 'text-indigo-500 dark:text-indigo-300', bg: 'bg-indigo-50 dark:bg-indigo-950' },
  post_repost: { icon: Share2, color: 'text-green-500 dark:text-emerald-300', bg: 'bg-green-50 dark:bg-emerald-950' },
  post_share: { icon: Share2, color: 'text-sky-500 dark:text-sky-300', bg: 'bg-sky-50 dark:bg-sky-950' },
  post_gift: { icon: Gift, color: 'text-purple-500 dark:text-purple-300', bg: 'bg-purple-50 dark:bg-purple-950' },
  comment_reply: { icon: MessageCircle, color: 'text-green-500 dark:text-emerald-300', bg: 'bg-green-50 dark:bg-emerald-950' },
  gift_received: { icon: Gift, color: 'text-amber-500 dark:text-amber-300', bg: 'bg-amber-50 dark:bg-amber-950' },
};

const NOTIFICATION_MESSAGE_KEYS = {
  friend_request: 's1.notifications.msg_friend_request',
  friend_accepted: 's1.notifications.msg_friend_accepted',
  follow: 's1.notifications.msg_follow',
  post_like: 's1.notifications.msg_post_like',
  post_comment: 's1.notifications.msg_post_comment',
  post_save: 's1.notifications.msg_post_save',
  post_repost: 's1.notifications.msg_post_repost',
  post_share: 's1.notifications.msg_post_share',
  post_gift: 's1.notifications.msg_post_gift',
  comment_reply: 's1.notifications.msg_comment_reply',
  gift_received: 's1.notifications.msg_gift_received',
};

function formatRelativeTime(createdAt, lang) {
  if (!createdAt) return '';
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const absSec = Math.abs(diffSec);
  try {
    const rtf = new Intl.RelativeTimeFormat(lang || 'en', { numeric: 'auto' });
    if (absSec < 60) return rtf.format(diffSec, 'second');
    if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (absSec < 2592000) return rtf.format(Math.round(diffSec / 86400), 'day');
    if (absSec < 31536000) return rtf.format(Math.round(diffSec / 2592000), 'month');
    return rtf.format(Math.round(diffSec / 31536000), 'year');
  } catch {
    return date.toLocaleDateString(lang || undefined);
  }
}

export default function NotificationBell({ className }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const collaborationInvites = useCollaborationInvitations();
  const familyUnread = unreadActivity(useFamilyActivity()).length;
  const { toast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [liveInvites, setLiveInvites] = useState({});
  const [unreadCount, setUnreadCount] = useState(0);
  const [adminUnreadCount, setAdminUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [friendRequests, setFriendRequests] = useState(0);
  const panelRef = useRef(null);
  const panelContentRef = useRef(null);
  const refreshOpenRef = useRef(null);
  const currentUserRef = useRef(user?.id);
  currentUserRef.current = user?.id;

  const lang = i18n.resolvedLanguage || i18n.language || 'en';
  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';

  useEffect(() => {
    setAdminUnreadCount(0);
    setNotifications([]);
    setOpen(false);
    if (!user?.id) return;
    let active = true;
    const refresh = async () => {
      const { data, error } = await supabase.rpc('get_my_admin_system_messages', {
        p_count_only: true,
      });
      if (active && !error) setAdminUnreadCount(data?.unread || 0);
    };
    refresh();
    const timer = setInterval(refresh, 90000);
    const channel = supabase
      .channel(`admin-messages:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'message_recipients',
          filter: `user_id=eq.${user.id}`,
        },
        refresh
      )
      .subscribe();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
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

    const channel = supabase
      .channel('notifications')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          fetchUnreadCount();
          refreshOpenRef.current?.();
        }
      )
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [user?.id]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target) &&
        (!panelContentRef.current || !panelContentRef.current.contains(e.target))
      ) {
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
      if ((data || []).some((n) => n.type === 'live_invitation')) {
        try {
          const r = await broadcast('live_notifications');
          if (currentUserRef.current === viewerId) {
            setLiveInvites(Object.fromEntries(r.items.map((i) => [i.id, i])));
          }
        } catch {
          if (currentUserRef.current === viewerId) {
            setLiveInvites({});
            toast({
              title: t('s1.notifications.live_invites_load_error'),
              variant: 'destructive',
            });
          }
        }
      }

      try {
        const admin = await loadAdminNotifications(supabase);
        adminRows = admin.rows;
        setAdminUnreadCount(admin.unread);
      } catch (error) {
        console.error('[ADMIN_MESSAGES_LOAD_ERROR]', error);
        if (currentUserRef.current === viewerId) {
          toast({
            title: t('s1.notifications.system_messages_load_error'),
            variant: 'destructive',
          });
        }
      }
      if (currentUserRef.current !== viewerId) return;
      setNotifications(
        [...(data || []), ...adminRows].sort(
          (a, b) => new Date(b.created_at) - new Date(a.created_at)
        )
      );
      const unreadIds = adminRows.filter((row) => !row.is_read).map((row) => row.recipient_id);
      if (unreadIds.length) {
        await markFamoMessagesRead(supabase, viewerId, unreadIds);
        const countResult = await supabase.rpc('get_my_admin_system_messages', {
          p_count_only: true,
        });
        if (!countResult.error && currentUserRef.current === viewerId) {
          setAdminUnreadCount(countResult.data?.unread || 0);
        }
      }
      await supabase.rpc('mark_notifications_read');
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  };

  refreshOpenRef.current = open ? fetchNotifications : null;

  const handleOpen = () => {
    setOpen(!open);
    if (!open) fetchNotifications();
  };

  const handleNotificationClick = async (notif) => {
    if (notif.type === 'live_invitation') {
      const invite = liveInvites[notif.entity_id];
      if (!invite) return;
      try {
        await broadcast('channel_read', { channelId: invite.channel_id });
        setOpen(false);
        navigate('/live/channel/' + invite.channel_id);
      } catch (e) {
        toast({ title: broadcastMessage(e), variant: 'destructive' });
      }
      return;
    }

    if (notif.type === 'admin_system') {
      setOpen(false);
      navigate(`/messages/system?recipient=${encodeURIComponent(notif.recipient_id)}`);
      return;
    }
    setOpen(false);
    if (notif.type === 'kyc_verified' || notif.type === 'kyc_rejected') {
      navigate(notif.entity_type === 'business_page' ? '/business' : '/profile');
      return;
    }
    if (notif.entity_type === 'regional_division') {
      navigate('/partner/division');
      return;
    }
    if (notif.entity_type === 'partner_offer_submitted') {
      const isHqAdmin =
        Boolean(user?.isadmin) ||
        ['admin', 'manager', 'super_admin'].includes(String(user?.admin_role || '').toLowerCase()) ||
        ['manager', 'super_admin'].includes(String(user?.staff_role || '').toLowerCase());
      navigate(isHqAdmin ? '/admin/agencies?tab=requests' : '/partner/division');
      return;
    }
    if (notif.entity_type === 'partner_offer') {
      const offerMatch = String(notif.message || '').match(/\/partner-offer\/([a-f0-9]+)/i);
      navigate(offerMatch ? `/partner-offer/${offerMatch[1]}` : '/messages/system');
      return;
    }
    if (notif.entity_type === 'partner_offer_reviewed') {
      navigate('/partner/division');
      return;
    }
    if (notif.type === 'ad_approved' || notif.type === 'ad_rejected') {
      navigate('/ads');
      return;
    }
    if (notif.type === 'ad_delegation_invite' || notif.entity_type === 'ad_agency_delegation') {
      navigate(notif.type === 'ad_client_delegated' ? '/profile?space=family-hq#family-section-ad_studio' : '/ads?tab=delegations');
      return;
    }
    if (notif.type === 'digital_seller_request' || notif.type === 'ad_creator_application') {
      navigate('/profile?space=family-hq#family-section-ad_studio-creators');
      return;
    }
    if (notif.type === 'digital_seller_reviewed') {
      navigate('/business');
      return;
    }
    if (notif.type === 'ad_creator_application_reviewed') {
      navigate('/profile?space=family-hq#ad-team-invites');
      return;
    }
    if (notif.type === 'ad_team_invite' || notif.entity_type === 'ad_agency_team_invite') {
      navigate('/messages/invitations');
      return;
    }
    if (notif.type === 'ad_celebrity_collab_invite') {
      navigate('/messages/invitations');
      return;
    }
    if (notif.type === 'ad_celebrity_collab_responded' || notif.type === 'ad_celebrity_terms_updated') {
      navigate('/profile?space=family-hq#family-section-ad_studio');
      return;
    }
    if (notif.type === 'ad_client_request') {
      navigate('/profile?space=family-hq#family-section-ad_studio-requests');
      return;
    }
    if (notif.type === 'ad_celebrity_selected') {
      navigate('/messages/invitations');
      return;
    }
    if (notif.type === 'ad_client_request_updated') {
      navigate('/ads?tab=delegations');
      return;
    }
    if (notif.type === 'ad_team_invite_accepted') {
      navigate('/profile?space=family-hq#family-section-members');
      return;
    }
    if (notif.type === 'agency_invite') {
      navigate('/profile?space=family-hq');
      return;
    }
    if (
      notif.entity_type === 'creator_sponsorship' ||
      notif.entity_type === 'sponsorship_brief' ||
      String(notif.type || '').includes('sponsorship')
    ) {
      navigate('/ads?tab=sponsorships');
      return;
    }
    if (notif.entity_type === 'promo_card' || notif.type === 'promo_card_funded') {
      navigate('/profile?space=family#family-section-ad_studio');
      return;
    }
    if (notif.type === 'agency_post_published') {
      navigate(notif.entity_id ? `/post/${encodeURIComponent(notif.entity_id)}` : '/business');
      return;
    }
    if (notif.type === 'family_request_approved' || notif.type === 'family_request_rejected') {
      navigate('/agency');
      return;
    }
    if (notif.entity_type === 'withdrawal_assigned_agent') {
      navigate('/recharge-agent/withdrawals');
      return;
    }
    if (notif.entity_type === 'withdrawal_approved') {
      navigate('/wallet?tab=convert');
      return;
    }
    if (notif.entity_type === 'withdrawal_proof_submitted') {
      navigate('/admin/withdrawals?tab=batches');
      return;
    }
    if (notif.entity_type === 'family_meeting_invite') {
      navigate('/profile?space=family-meeting');
      return;
    }
    if (notif.entity_type === 'arcade_spin') {
      const codeMatch = String(notif.message || '').match(/#([A-Z0-9]{6})\b/i);
      navigate(
        codeMatch
          ? `/games?mode=friends&code=${encodeURIComponent(codeMatch[1].toUpperCase())}`
          : notif.entity_id
            ? `/games?spin=${encodeURIComponent(notif.entity_id)}`
            : '/games?mode=friends'
      );
      return;
    }
    if (notif.entity_type === 'arcade_race') {
      const codeMatch = String(notif.message || '').match(/#([A-Z0-9]{6})\b/i);
      navigate(
        codeMatch
          ? `/games?game=race&mode=friends&code=${encodeURIComponent(codeMatch[1].toUpperCase())}`
          : notif.entity_id
            ? `/games?game=race&race=${encodeURIComponent(notif.entity_id)}`
            : '/games?game=race&mode=friends'
      );
      return;
    }
    if (notif.entity_type === 'arcade_ludo') {
      const codeMatch = String(notif.message || '').match(/#([A-Z0-9]{6})\b/i);
      navigate(
        codeMatch
          ? `/games?game=ludo&mode=friends&code=${encodeURIComponent(codeMatch[1].toUpperCase())}`
          : notif.entity_id
            ? `/games?game=ludo&ludo=${encodeURIComponent(notif.entity_id)}`
            : '/games?game=ludo&mode=friends'
      );
      return;
    }
    if (
      (notif.entity_type === 'post' ||
        notif.entity_type === 'moment' ||
        POST_ENGAGEMENT_TYPES.has(notif.type)) &&
      notif.entity_id
    ) {
      navigate(`/post/${encodeURIComponent(notif.entity_id)}`);
      return;
    }
    if (notif.actor_profile_id) {
      navigate(`/user/${notif.actor_profile_id}`);
    }
  };

  const totalBadge =
    unreadCount + adminUnreadCount + familyUnread + collaborationInvites.items.length;

  return (
    <div className={cn('relative', className)} ref={panelRef}>
      <button
        onClick={handleOpen}
        aria-label={t('s1.notifications.bell_aria')}
        className="relative p-2 hover:bg-gray-100 dark:hover:bg-slate-800/80 rounded-full transition"
      >
        <Bell className="w-6 h-6 text-gray-700 dark:text-slate-200" />
        {totalBadge > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold min-w-[18px] h-[18px] rounded-full flex items-center justify-center px-1">
            {totalBadge > 99 ? '99+' : totalBadge}
          </span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelContentRef}
            dir={dir}
            className="fixed inset-x-4 top-16 sm:inset-x-auto sm:end-4 sm:w-80 w-auto max-h-[calc(100dvh-5rem)] bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-gray-100 dark:border-slate-700/80 z-[10000] overflow-hidden flex flex-col"
          >
            <div className="px-4 py-3 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-bold text-gray-900 dark:text-slate-100">{t('s1.notifications.title')}</h3>
              {friendRequests > 0 && (
                <span className="bg-blue-100 text-blue-700 dark:bg-sky-900/60 dark:text-sky-200 text-xs font-bold px-2 py-0.5 rounded-full">
                  {friendRequests === 1
                    ? t('s1.notifications.friend_request_single', { num: friendRequests })
                    : t('s1.notifications.friend_request_plural', { num: friendRequests })}
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-gray-50 dark:divide-slate-800">
              {collaborationInvites.error && (
                <p className="p-3 text-sm text-slate-700 dark:text-slate-200" role="status">
                  {t('s1.notifications.podcast_invites_unavailable')}{' '}
                  <button className="underline" onClick={collaborationInvites.refresh}>
                    {t('s1.common.retry')}
                  </button>
                </p>
              )}
              <button
                className="w-full text-start p-3 font-semibold text-amber-800 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 transition flex items-center gap-2 border-b border-amber-200/70 dark:border-amber-800/40"
                onClick={() => {
                  setOpen(false);
                  navigate('/messages/invitations');
                }}
              >
                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  {String(i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar')
                    ? 'مركز الدعوات والإشعارات الهامة'
                    : 'Important Invitations & Notices'}
                </span>
              </button>
              <button
                className="w-full text-start p-3 font-semibold text-slate-800 dark:text-slate-100 hover:bg-gray-100 dark:hover:bg-slate-800/80 transition"
                onClick={() => {
                  setOpen(false);
                  navigate('/invitations');
                }}
              >
                {t('s1.notifications.invitation_center')}
              </button>
              <CollaborationInvitations
                items={collaborationInvites.items}
                refresh={collaborationInvites.refresh}
                onNavigate={() => setOpen(false)}
              />
              <FamilyActivityNotifications onNavigate={() => setOpen(false)} />
              {loading ? (
                <div className="py-8 text-center text-gray-400 dark:text-slate-400 text-sm">
                  {t('s1.notifications.loading')}
                </div>
              ) : notifications.length === 0 ? (
                familyUnread || collaborationInvites.items.length ? null : (
                  <div className="py-8 text-center">
                    <Bell className="w-8 h-8 text-gray-300 dark:text-slate-600 mx-auto mb-2" />
                    <p className="text-gray-400 dark:text-slate-400 text-sm">{t('s1.notifications.empty')}</p>
                  </div>
                )
              ) : (
                notifications.map((notif) => {
                  const config = NOTIFICATION_ICONS[notif.type] || NOTIFICATION_ICONS.follow;
                  const Icon = config.icon;
                  const liveInvite =
                    notif.type === 'live_invitation' ? liveInvites[notif.entity_id] : null;
                  const isOfficialSystem =
                    OFFICIAL_SYSTEM_TYPES.has(notif.type) ||
                    (!notif.actor_profile_id && Boolean(notif.message) && notif.type !== 'post_gift');
                  const msgKey = NOTIFICATION_MESSAGE_KEYS[notif.type];
                  const actorName = notif.actor_name || t('s1.common.someone');

                  const message =
                    notif.type === 'live_invitation'
                      ? liveInvite
                        ? liveInvite.sender_is_host
                          ? t('s1.notifications.live_invite_own', {
                              sender: liveInvite.sender_name,
                              title: liveInvite.live_title,
                            })
                          : t('s1.notifications.live_invite_other', {
                              sender: liveInvite.sender_name,
                              host: liveInvite.host_name,
                              title: liveInvite.live_title,
                            })
                        : t('s1.notifications.live_invite_unavailable')
                      : notif.type === 'admin_system'
                        ? localizeAdminSystemMessage(notif, t).combined
                        : notif.type === 'post_gift'
                          ? localizeNotificationRow(notif, t)
                          : isOfficialSystem && notif.message
                            ? localizeNotificationRow(notif, t)
                            : msgKey
                              ? t(msgKey, { name: actorName })
                              : notif.message || t('s1.notifications.new_notification');

                  return (
                    <div
                      key={notif.id}
                      className={cn(
                        'flex items-start gap-3 px-4 py-3 hover:bg-gray-100 dark:hover:bg-slate-800/80 cursor-pointer transition',
                        !notif.is_read && 'bg-blue-50/40 dark:bg-sky-950/45'
                      )}
                      onClick={() => handleNotificationClick(notif)}
                    >
                      <div className="relative shrink-0">
                        <img
                          src={
                            isOfficialSystem
                              ? FAMO_SYSTEM_LOGO
                              : liveInvite?.avatar_url ||
                                notif.actor_avatar ||
                                '/default-avatar.svg'
                          }
                          alt=""
                          className="w-10 h-10 rounded-full object-cover"
                          onError={(e) => {
                            if (!isOfficialSystem) {
                              e.currentTarget.src = '/default-avatar.svg';
                            }
                          }}
                        />
                        <div
                          className={cn(
                            'absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center border border-white dark:border-slate-900',
                            config.bg
                          )}
                        >
                          <Icon className={cn('w-3 h-3', config.color)} />
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-gray-800 dark:text-slate-100 leading-snug">{message}</p>
                        {liveInvite && (
                          <>
                            <small className="text-xs text-slate-500 dark:text-slate-400">
                              {liveInvite.channel_title} ·{' '}
                              {liveInvite.state === 'ended'
                                ? t('s1.notifications.live_ended_open')
                                : t('s1.notifications.live_active_watch')}
                            </small>
                            {liveInvite.cover_url && (
                              <img
                                src={liveInvite.cover_url}
                                alt=""
                                loading="lazy"
                                className="w-full max-h-28 object-cover rounded-lg"
                              />
                            )}
                          </>
                        )}
                        {notif.type === 'admin_system' &&
                          notif.mediaUrl &&
                          (/\.(mp4|webm|mov)$/i.test(notif.media_path) ? (
                            <video
                              src={notif.mediaUrl}
                              controls
                              preload="metadata"
                              playsInline
                              onClick={(event) => event.stopPropagation()}
                            />
                          ) : (
                            <img
                              src={notif.mediaUrl}
                              alt={notif.title || t('s1.notifications.system_attachment_alt')}
                              loading="lazy"
                            />
                          ))}
                        {notif.type === 'admin_system' && notif.mediaError && (
                          <p role="alert">{t('s1.notifications.attachment_load_error')}</p>
                        )}
                        <p className="text-xs text-gray-400 dark:text-slate-400 mt-0.5">
                          {formatRelativeTime(notif.created_at, lang)}
                        </p>

                        {notif.type === 'friend_request' && (
                          <p className="text-xs text-indigo-500 dark:text-indigo-300 mt-1">
                            {t('s1.notifications.tap_view_profile')}
                          </p>
                        )}

                        {notif.type === 'follow' && (
                          <p className="text-xs text-purple-500 dark:text-purple-300 mt-1">
                            {t('s1.notifications.tap_view_profile')}
                          </p>
                        )}
                      </div>

                      {!notif.is_read && (
                        <div className="w-2 h-2 bg-blue-500 dark:bg-sky-400 rounded-full shrink-0 mt-2" />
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
