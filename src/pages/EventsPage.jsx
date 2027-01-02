import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Helmet } from 'react-helmet';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CalendarDays,
  CheckCheck,
  Clock,
  Film,
  Gift,
  Loader2,
  Mic,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import AppHeader from '@/components/AppHeader';
import LiveSchedulesSection from '@/components/broadcast/LiveSchedulesSection';
import useModalBackClose from '@/hooks/useModalBackClose';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { localizeNotificationRow } from '@/lib/localizeSystemNotification';
import {
  creatorCancelPendingEvent,
  creatorMarkEventLive,
  getCreatorEventsPublicFeed,
  getMyCreatorEventsStudio,
  listMyCreatorEventNotifications,
  markMyCreatorEventNotificationsRead,
  toggleCreatorEventReminder,
} from '@/lib/creatorEventsService';
import { fairRotateEventsByDay } from '@/lib/creatorEventsTemplates';
import EventHeroCarousel from '@/components/events/EventHeroCarousel';
import EventCardStripShelf from '@/components/events/EventCardStripShelf';
import EventCard from '@/components/events/EventCard';
import EventDetailModal from '@/components/events/EventDetailModal';
import CreateCreatorEventModal from '@/components/events/CreateCreatorEventModal';

const STATUS_BADGE = {
  pending_review: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
  approved: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  live_now: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  rejected: 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300',
  cancelled: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function EventsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();

  const locale = i18n.resolvedLanguage || i18n.language || 'en';
  const isAr = String(locale).toLowerCase().startsWith('ar');
  const dir = i18n.dir() || (isAr ? 'rtl' : 'ltr');

  const [category, setCategory] = useState('all');
  const [onlyReminded, setOnlyReminded] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [feed, setFeed] = useState({
    hero_banners: [],
    card_strips: [],
    event_cards: [],
    happening_soon: [],
    counts: {},
    settings: null,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyRemindId, setBusyRemindId] = useState(null);

  const [studioData, setStudioData] = useState({
    creator_profile: null,
    settings: null,
    coin_balance: 0,
    available_passes: [],
    my_events: [],
    my_rooms: [],
    my_posts: [],
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [myEventsOpen, setMyEventsOpen] = useState(false);
  const [notifsOpen, setNotifsOpen] = useState(false);
  const [eventNotifs, setEventNotifs] = useState([]);
  const [eventNotifsUnread, setEventNotifsUnread] = useState(0);
  const [eventNotifsLoading, setEventNotifsLoading] = useState(false);
  const [markingNotifsRead, setMarkingNotifsRead] = useState(false);
  const [detailEvent, setDetailEvent] = useState(null);
  const [busyActionId, setBusyActionId] = useState(null);

  useModalBackClose(myEventsOpen, () => setMyEventsOpen(false), 'my-events');
  useModalBackClose(notifsOpen, () => setNotifsOpen(false), 'events-notifs');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(tick);
  }, []);

  const loadFeed = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await getCreatorEventsPublicFeed({
          category,
          onlyReminded,
          search: debouncedSearch,
        });
        setFeed({
          hero_banners: fairRotateEventsByDay(res?.hero_banners || []),
          card_strips: fairRotateEventsByDay(res?.card_strips || []),
          event_cards: fairRotateEventsByDay(res?.event_cards || []),
          happening_soon: fairRotateEventsByDay(res?.happening_soon || []),
          counts: res?.counts || {},
          settings: res?.settings || null,
        });
      } catch {
        // Keep page graceful
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [category, onlyReminded, debouncedSearch]
  );

  const loadStudio = useCallback(async () => {
    if (!user?.id) {
      setStudioData({
        creator_profile: null,
        settings: null,
        coin_balance: 0,
        available_passes: [],
        my_events: [],
        my_rooms: [],
        my_posts: [],
      });
      return;
    }
    try {
      const res = await getMyCreatorEventsStudio();
      setStudioData({
        creator_profile: res?.creator_profile || null,
        settings: res?.settings || null,
        coin_balance: Number(res?.coin_balance || 0),
        available_passes: res?.available_passes || [],
        my_events: res?.my_events || [],
        my_rooms: res?.my_rooms || [],
        my_posts: res?.my_posts || [],
      });
    } catch {
      // Non-blocking
    }
  }, [user?.id]);

  const loadEventNotifs = useCallback(async () => {
    if (!user?.id) {
      setEventNotifs([]);
      setEventNotifsUnread(0);
      return;
    }
    setEventNotifsLoading(true);
    try {
      const res = await listMyCreatorEventNotifications(40);
      setEventNotifs(Array.isArray(res?.items) ? res.items : []);
      setEventNotifsUnread(Number(res?.unread_count || 0));
    } catch {
      // Non-blocking
    } finally {
      setEventNotifsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  useEffect(() => {
    void loadStudio();
  }, [loadStudio]);

  useEffect(() => {
    void loadEventNotifs();
    if (!user?.id) return undefined;
    const channel = supabase
      .channel(`creator-event-notifs:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const et = String(payload?.new?.entity_type || payload?.old?.entity_type || '');
          if (!et || et.startsWith('creator_event')) {
            void loadEventNotifs();
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, loadEventNotifs]);

  const handleMarkAllEventNotifsRead = async () => {
    if (markingNotifsRead || eventNotifsUnread <= 0) return;
    setMarkingNotifsRead(true);
    try {
      await markMyCreatorEventNotificationsRead(null);
      setEventNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setEventNotifsUnread(0);
      toast({
        title: t('eventsHub.notifications.markedAllRead', {
          defaultValue: isAr ? 'تم تحديد جميع إشعارات الفعاليات كمقروءة' : 'All event notifications marked as read',
        }),
      });
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setMarkingNotifsRead(false);
    }
  };

  const handleEventNotifClick = async (n) => {
    if (!n) return;
    if (!n.is_read) {
      try {
        await markMyCreatorEventNotificationsRead([n.id]);
        setEventNotifs((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
        );
        setEventNotifsUnread((c) => Math.max(0, c - 1));
      } catch {
        // Non-blocking
      }
    }
    const et = String(n.entity_type || '');
    setNotifsOpen(false);
    if (et === 'creator_event_review') {
      const isHqAdmin =
        Boolean(user?.isadmin) ||
        ['admin', 'manager', 'super_admin'].includes(String(user?.admin_role || '').toLowerCase()) ||
        ['manager', 'super_admin'].includes(String(user?.staff_role || '').toLowerCase());
      navigate(isHqAdmin ? '/admin/events' : '/partner/division');
      return;
    }
    if (et === 'creator_event_gift_pass') {
      setCreateOpen(true);
      return;
    }
    if (
      et === 'creator_event_approved' ||
      et === 'creator_event_rejected' ||
      et === 'creator_event_stopped' ||
      et === 'creator_event_refund'
    ) {
      setMyEventsOpen(true);
      return;
    }
    if (et === 'creator_event_live') {
      void loadFeed(true);
      const found =
        n.entity_id && allPublicEvents.find((ev) => String(ev.id) === String(n.entity_id));
      if (found) {
        setDetailEvent(found);
      }
    }
  };

  const getEventNotifBadgeMeta = (entityType) => {
    const et = String(entityType || '');
    if (et === 'creator_event_approved') {
      return {
        label: t('eventsHub.notifications.badgeApproved', { defaultValue: isAr ? 'تمت الموافقة' : 'Approved' }),
        className: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
      };
    }
    if (et === 'creator_event_rejected' || et === 'creator_event_stopped') {
      return {
        label: t('eventsHub.notifications.badgeRejected', { defaultValue: isAr ? 'تحديث' : 'Rejected' }),
        className: 'border-red-300 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/50 dark:text-red-300',
      };
    }
    if (et === 'creator_event_live') {
      return {
        label: t('eventsHub.notifications.badgeLive', { defaultValue: isAr ? 'مباشر' : 'Live' }),
        className: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
      };
    }
    if (et === 'creator_event_gift_pass') {
      return {
        label: t('eventsHub.notifications.badgeGiftPass', { defaultValue: isAr ? 'قسيمة مهداة' : 'Gift Pass' }),
        className: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
      };
    }
    if (et === 'creator_event_review') {
      return {
        label: t('eventsHub.notifications.badgeReview', { defaultValue: isAr ? 'مراجعة' : 'Review' }),
        className: 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
      };
    }
    return {
      label: t('eventsHub.notifications.badgeUpdate', { defaultValue: isAr ? 'تحديث' : 'Update' }),
      className: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    };
  };

  const allPublicEvents = useMemo(
    () => [...feed.hero_banners, ...feed.card_strips, ...feed.event_cards],
    [feed]
  );

  useEffect(() => {
    const deepId = searchParams.get('event');
    if (deepId && allPublicEvents.length > 0 && !detailEvent) {
      const found = allPublicEvents.find((e) => e.id === deepId);
      if (found) setDetailEvent(found);
    }
  }, [searchParams, allPublicEvents, detailEvent]);

  const handleOpenCreate = () => {
    if (!user) {
      toast({ title: isAr ? 'سجّل الدخول أولاً لإنشاء فعالية' : 'Sign in first to create an event' });
      navigate('/auth');
      return;
    }
    setCreateOpen(true);
  };

  const handleToggleRemind = async (ev) => {
    if (!user) {
      toast({ title: isAr ? 'سجّل الدخول لتفعيل التذكير' : 'Sign in to enable reminders' });
      navigate('/auth');
      return;
    }
    if (!ev?.id || busyRemindId) return;
    setBusyRemindId(ev.id);
    try {
      const res = await toggleCreatorEventReminder(ev.id);
      const patch = (item) =>
        item.id === ev.id
          ? {
              ...item,
              is_reminded: Boolean(res?.reminded),
              reminder_count: Number(res?.reminder_count ?? item.reminder_count ?? 0),
            }
          : item;
      setFeed((prev) => ({
        ...prev,
        hero_banners: prev.hero_banners.map(patch),
        card_strips: prev.card_strips.map(patch),
        event_cards: prev.event_cards.map(patch),
        happening_soon: prev.happening_soon.map(patch),
      }));
      if (detailEvent?.id === ev.id) {
        setDetailEvent((prev) => (prev ? patch(prev) : null));
      }
      toast({
        title: res?.reminded
          ? isAr ? 'تم تفعيل التذكير!' : 'Reminder enabled!'
          : isAr ? 'تم إلغاء التذكير' : 'Reminder removed',
      });
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyRemindId(null);
    }
  };

  const handleShare = async (ev) => {
    const shareUrl = `${window.location.origin}/events?event=${ev.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: ev.title, url: shareUrl });
        return;
      }
    } catch {
      // Fallback to clipboard
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast({ title: isAr ? 'تم نسخ رابط الفعالية' : 'Event link copied' });
    } catch {
      toast({ title: shareUrl });
    }
  };

  const handleGoLive = async (ev) => {
    setBusyActionId(ev.id);
    try {
      const res = await creatorMarkEventLive(ev.id);
      toast({
        title: isAr ? 'فعاليتك الآن مباشر!' : 'Your event is LIVE now!',
        description: isAr
          ? `تم إشعار ${res?.notified_count || 0} من المهتمين.`
          : `Notified ${res?.notified_count || 0} reminded users.`,
      });
      await Promise.all([loadStudio(), loadFeed(true)]);
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCancelPending = async (ev) => {
    setBusyActionId(ev.id);
    try {
      const res = await creatorCancelPendingEvent(ev.id);
      toast({
        title: isAr ? 'تم إلغاء الطلب' : 'Pending event cancelled',
        description:
          Number(res?.refunded_coins || 0) > 0
            ? isAr
              ? `تم استرداد ${res.refunded_coins} عملة لمحفظتك.`
              : `${res.refunded_coins} Coins refunded to your wallet.`
            : undefined,
      });
      await Promise.all([loadStudio(), loadFeed(true)]);
    } catch (err) {
      toast({ variant: 'destructive', title: err.message });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCloseDetail = (open) => {
    if (!open) {
      setDetailEvent(null);
      if (searchParams.get('event')) {
        const next = new URLSearchParams(searchParams);
        next.delete('event');
        setSearchParams(next, { replace: true });
      }
    }
  };

  const filterTabs = [
    { id: 'all', label: t('eventsHub.filters.all', { defaultValue: 'All' }), icon: Sparkles, count: feed.counts?.all },
    { id: 'voice_room', label: t('eventsHub.filters.voiceRooms', { defaultValue: 'Voice Rooms' }), icon: Mic, count: feed.counts?.voice_room },
    { id: 'live_stream', label: t('eventsHub.filters.liveStreams', { defaultValue: 'Live Streams' }), icon: Radio, count: feed.counts?.live_stream },
    { id: 'video_episode', label: t('eventsHub.filters.videoEpisodes', { defaultValue: 'Video Episodes' }), icon: Film, count: feed.counts?.video_episode },
    { id: 'starting_soon', label: t('eventsHub.filters.startingSoon', { defaultValue: 'Starting Soon' }), icon: Clock, count: feed.counts?.starting_soon },
  ];

  const hasAnyShowcase =
    feed.hero_banners.length > 0 || feed.card_strips.length > 0 || feed.event_cards.length > 0;

  return (
    <>
      <Helmet>
        <title>{isAr ? 'الفعاليات | فامو' : 'Events | FAMO'}</title>
      </Helmet>
      <AppHeader />

      <main
        dir={dir}
        className="min-h-[100dvh] bg-gradient-to-b from-slate-50 via-white to-slate-100 pb-20 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900"
      >
        <div className="mx-auto max-w-6xl space-y-3.5 px-3 py-2.5 sm:space-y-4 sm:px-6 sm:py-4">
          {/* Ultra-Compact Single-Row Top Bar */}
          <header className="flex items-center justify-between gap-2">
            <h1 className="flex items-center gap-1.5 text-lg sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white truncate">
              <CalendarDays className="w-5 h-5 text-indigo-500 shrink-0" />
              <span className="truncate">{t('eventsHub.title', { defaultValue: 'Events' })}</span>
            </h1>

            <div className="flex items-center gap-1.5 shrink-0">
              {user && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMyEventsOpen(true)}
                  className="h-8 rounded-full gap-1 px-2.5 text-[11px] font-bold"
                >
                  <span>{t('eventsHub.myEvents', { defaultValue: 'My Events' })}</span>
                  {studioData.my_events.length > 0 && (
                    <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                      {studioData.my_events.length}
                    </Badge>
                  )}
                </Button>
              )}

              {user && (
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => {
                    setNotifsOpen(true);
                    void loadEventNotifs();
                  }}
                  aria-label={t('eventsHub.notifications.buttonAria', {
                    defaultValue: isAr ? 'إشعارات الفعاليات' : 'Events notifications',
                  })}
                  className="relative h-8 w-8 rounded-full"
                >
                  <Bell className="w-3.5 h-3.5" />
                  {eventNotifsUnread > 0 && (
                    <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-black flex items-center justify-center shadow">
                      {eventNotifsUnread > 99 ? '99+' : eventNotifsUnread}
                    </span>
                  )}
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                onClick={handleOpenCreate}
                className="h-8 rounded-full bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-amber-500 text-white hover:opacity-95 px-3 text-[11px] font-extrabold gap-1 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('eventsHub.createEvent', { defaultValue: 'Create' })}</span>
                {studioData.available_passes.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-white/25 px-1 text-[10px]">
                    <Gift className="w-2.5 h-2.5" />
                    {studioData.available_passes.length}
                  </span>
                )}
              </Button>

              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => void Promise.all([loadFeed(true), loadStudio(), loadEventNotifs()])}
                disabled={refreshing}
                className="h-8 w-8 rounded-full"
                aria-label={isAr ? 'تحديث' : 'Refresh'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              </Button>
            </div>
          </header>

          {/* Section 1: Compact 702×220 Hero Wide Banner Carousel */}
          <EventHeroCarousel
            items={feed.hero_banners}
            isAr={isAr}
            locale={locale}
            nowMs={nowMs}
            busyRemindId={busyRemindId}
            onToggleRemind={handleToggleRemind}
            onOpenDetail={setDetailEvent}
            onShare={handleShare}
            onOpenCreate={handleOpenCreate}
          />

          {/* Section 2: Smart Filter Pills + Search */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {filterTabs.map((tab) => {
                const Icon = tab.icon;
                const active = !onlyReminded && category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setOnlyReminded(false);
                      setCategory(tab.id);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white shadow-sm dark:border-white dark:bg-white dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span className="whitespace-nowrap">{tab.label}</span>
                    {Number(tab.count || 0) > 0 && (
                      <span className="opacity-70 text-[10px]">({tab.count})</span>
                    )}
                  </button>
                );
              })}

              {user && (
                <button
                  type="button"
                  onClick={() => setOnlyReminded((v) => !v)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-all ${
                    onlyReminded
                      ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Bell className="w-3 h-3 shrink-0" />
                  <span className="whitespace-nowrap">{t('eventsHub.filters.myReminders', { defaultValue: 'My Reminders' })}</span>
                </button>
              )}
            </div>

            <div className="relative w-full sm:w-56 shrink-0">
              <Search className="pointer-events-none absolute top-1/2 start-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('eventsHub.searchPlaceholder', { defaultValue: 'Search events or creators...' })}
                className="h-8 rounded-full ps-8 text-xs bg-white dark:bg-slate-900"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-[140px] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
            </div>
          ) : (
            <>
              {/* Section 3: Happening Soon Strip */}
              {feed.happening_soon.length > 0 && category === 'all' && !onlyReminded && (
                <section className="space-y-2">
                  <div className="flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-rose-500" />
                    <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                      {t('eventsHub.sections.happeningSoon', { defaultValue: 'Happening Soon' })}
                    </h2>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {feed.happening_soon.map((ev) => (
                      <div key={`soon-${ev.id}`} className="w-[165px] sm:w-[195px] shrink-0 snap-start">
                        <EventCard
                          event={ev}
                          isAr={isAr}
                          locale={locale}
                          nowMs={nowMs}
                          busyRemindId={busyRemindId}
                          onToggleRemind={handleToggleRemind}
                          onOpenDetail={setDetailEvent}
                          onShare={handleShare}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Section 4: Interactive Card Strips */}
              {feed.card_strips.length > 0 && (
                <div className="space-y-3.5">
                  {feed.card_strips.map((strip) => (
                    <EventCardStripShelf
                      key={strip.id}
                      event={strip}
                      isAr={isAr}
                      nowMs={nowMs}
                      busyRemindId={busyRemindId}
                      onToggleRemind={handleToggleRemind}
                      onOpenDetail={setDetailEvent}
                      onShare={handleShare}
                    />
                  ))}
                </div>
              )}

              {/* Section 5: Interactive Event Cards Grid */}
              {feed.event_cards.length > 0 && (
                <section className="space-y-2.5">
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    {t('eventsHub.sections.allEvents', { defaultValue: 'Featured Events' })}
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {feed.event_cards.map((ev) => (
                      <EventCard
                        key={ev.id}
                        event={ev}
                        isAr={isAr}
                        locale={locale}
                        nowMs={nowMs}
                        busyRemindId={busyRemindId}
                        onToggleRemind={handleToggleRemind}
                        onOpenDetail={setDetailEvent}
                        onShare={handleShare}
                      />
                    ))}
                  </div>
                </section>
              )}

              {!hasAnyShowcase && (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-6 text-center dark:border-slate-800 dark:bg-slate-900/50">
                  <Sparkles className="mx-auto mb-1.5 h-7 w-7 text-amber-500/80" />
                  <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                    {t('eventsHub.empty.title', { defaultValue: 'No featured events match right now' })}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {t('eventsHub.empty.subtitle', {
                      defaultValue: 'Be the first creator to spotlight your upcoming voice room, live show, or video episode.',
                    })}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleOpenCreate}
                    className="mt-3 rounded-full bg-indigo-600 text-white hover:bg-indigo-500 gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t('eventsHub.createEvent', { defaultValue: 'Create Event' })}</span>
                  </Button>
                </div>
              )}
            </>
          )}

          {/* Section 6: Free Upcoming Scheduled Lives Strip */}
          <section className="rounded-2xl border border-slate-200 bg-white/90 p-3 sm:p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Radio className="w-3 h-3 text-rose-500" />
                <span>{t('eventsHub.sections.freeScheduledLives', { defaultValue: 'Free Upcoming Scheduled Lives' })}</span>
              </span>
            </div>
            <LiveSchedulesSection user={user} />
          </section>
        </div>
      </main>

      {/* Create Event Studio Modal */}
      <CreateCreatorEventModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        isAr={isAr}
        settings={studioData.settings || feed.settings}
        creatorProfile={studioData.creator_profile}
        coinBalance={studioData.coin_balance}
        availablePasses={studioData.available_passes}
        myRooms={studioData.my_rooms}
        myPosts={studioData.my_posts}
        onSuccess={() => {
          void Promise.all([loadStudio(), loadFeed(true)]);
        }}
      />

      {/* Event Detail Modal */}
      <EventDetailModal
        event={detailEvent}
        open={Boolean(detailEvent)}
        onOpenChange={handleCloseDetail}
        isAr={isAr}
        locale={locale}
        nowMs={nowMs}
        busyRemindId={busyRemindId}
        onToggleRemind={handleToggleRemind}
        onShare={handleShare}
      />

      {/* Dedicated Events Notifications Modal */}
      <Dialog open={notifsOpen} onOpenChange={setNotifsOpen}>
        <DialogContent
          dir={dir}
          className="w-[95vw] max-w-lg max-h-[85dvh] overflow-y-auto rounded-2xl p-0 dark:bg-slate-900 dark:border-slate-800 [&>button:last-child]:hidden"
        >
          <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
            <DialogHeader className="text-start">
              <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
                <Bell className="w-4 h-4 text-indigo-500" />
                <span>
                  {t('eventsHub.notifications.title', {
                    defaultValue: isAr ? 'إشعارات الفعاليات' : 'Events Notifications',
                  })}
                </span>
                {eventNotifsUnread > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[10px] font-black text-white">
                    {eventNotifsUnread > 99 ? '99+' : eventNotifsUnread}
                  </span>
                )}
              </DialogTitle>
            </DialogHeader>
            <div className="flex items-center gap-1.5 shrink-0">
              {eventNotifsUnread > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={markingNotifsRead}
                  onClick={() => void handleMarkAllEventNotifsRead()}
                  className="h-7 rounded-full text-[11px] gap-1 px-2.5"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>
                    {t('eventsHub.notifications.markAllRead', {
                      defaultValue: isAr ? 'قراءة الكل' : 'Mark Read',
                    })}
                  </span>
                </Button>
              )}
              <button
                type="button"
                onClick={() => setNotifsOpen(false)}
                aria-label={isAr ? 'إغلاق' : 'Close'}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="p-3.5 space-y-2">
            {eventNotifsLoading && eventNotifs.length === 0 ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              </div>
            ) : eventNotifs.length === 0 ? (
              <div className="py-10 px-4 text-center space-y-1.5">
                <Bell className="mx-auto w-7 h-7 text-slate-300 dark:text-slate-600" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  {t('eventsHub.notifications.emptyTitle', {
                    defaultValue: isAr ? 'لا توجد إشعارات فعاليات بعد' : 'No event notifications yet',
                  })}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t('eventsHub.notifications.emptySubtitle', {
                    defaultValue: isAr
                      ? 'تحديثات الفعاليات، الموافقات، التذكيرات، والقسائم المهداة تظهر هنا.'
                      : 'Event approvals, live reminders, review alerts, and gift passes appear here.',
                  })}
                </p>
              </div>
            ) : (
              eventNotifs.map((n) => {
                const badgeMeta = getEventNotifBadgeMeta(n.entity_type);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void handleEventNotifClick(n)}
                    className={`w-full text-start rounded-xl border p-3 transition space-y-1.5 ${
                      n.is_read
                        ? 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900'
                        : 'border-indigo-300 bg-indigo-50/60 hover:bg-indigo-50 dark:border-indigo-500/40 dark:bg-indigo-950/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className={`text-[10px] ${badgeMeta.className}`}>
                        {badgeMeta.label}
                      </Badge>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-400">
                          {new Date(n.created_at).toLocaleString(locale, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {!n.is_read && (
                          <span
                            aria-label={t('eventsHub.notifications.unreadLabel', {
                              defaultValue: isAr ? 'غير مقروء' : 'Unread',
                            })}
                            className="h-2 w-2 rounded-full bg-red-500 shrink-0"
                          />
                        )}
                      </div>
                    </div>
                    <p className="text-xs font-medium leading-relaxed text-slate-800 dark:text-slate-100">
                      {localizeNotificationRow(n, t)}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Creator's Own Events & Status Modal */}
      <Dialog open={myEventsOpen} onOpenChange={setMyEventsOpen}>
        <DialogContent
          dir={dir}
          className="w-[95vw] max-w-2xl max-h-[88dvh] overflow-y-auto rounded-2xl p-0 dark:bg-slate-900 dark:border-slate-800 [&>button:last-child]:hidden"
        >
          <div className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
            <DialogHeader className="text-start">
              <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
                <CalendarDays className="w-4 h-4 text-indigo-500" />
                <span>{t('eventsHub.myEvents', { defaultValue: 'My Events' })}</span>
              </DialogTitle>
            </DialogHeader>
            <button
              type="button"
              onClick={() => setMyEventsOpen(false)}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-3 p-4">
            {studioData.available_passes.length > 0 && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
                    <Gift className="w-4 h-4" />
                    {isAr
                      ? `لديك ${studioData.available_passes.length} قسيمة فعالية مهداة من الإدارة`
                      : `You have ${studioData.available_passes.length} complimentary admin pass(es)`}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setMyEventsOpen(false);
                      setCreateOpen(true);
                    }}
                    className="h-7 rounded-full bg-emerald-600 text-white text-[11px]"
                  >
                    {isAr ? 'استخدمها الآن' : 'Use Now'}
                  </Button>
                </div>
              </div>
            )}

            {studioData.my_events.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                {isAr ? 'لم تقم بإنشاء أي فعاليات بعد.' : 'You have not created any events yet.'}
              </p>
            ) : (
              studioData.my_events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{ev.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>{ev.display_format.replace('_', ' ')}</span>
                        <span>· {ev.duration_days}d</span>
                        <span>· {new Date(ev.starts_at).toLocaleString(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                        {ev.assigned_division_name && <span>· {ev.assigned_division_name}</span>}
                      </div>
                    </div>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[ev.status] || ''}`}>
                      {ev.status.replace('_', ' ')}
                    </Badge>
                  </div>

                  {ev.review_note && (
                    <div className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      <strong>{isAr ? 'ملاحظة المراجع:' : 'Reviewer note:'}</strong> {ev.review_note}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-500">
                      {ev.funding_source === 'admin_gift'
                        ? isAr ? 'قسيمة مجانية' : 'Complimentary pass'
                        : `${Number(ev.total_cost_coins || 0).toLocaleString()} Coins (${ev.escrow_status})`}
                      {' · '}
                      {Number(ev.reminder_count || 0)} {isAr ? 'مهتم' : 'reminded'}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {ev.status === 'pending_review' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busyActionId === ev.id}
                          onClick={() => void handleCancelPending(ev)}
                          className="h-7 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50 gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isAr ? 'إلغاء واسترداد' : 'Cancel & Refund'}</span>
                        </Button>
                      )}
                      {ev.status === 'approved' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyActionId === ev.id}
                          onClick={() => void handleGoLive(ev)}
                          className="h-7 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold gap-1"
                        >
                          <Radio className="w-3 h-3" />
                          <span>{isAr ? 'انطلقت الآن!' : 'Go Live Now!'}</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
