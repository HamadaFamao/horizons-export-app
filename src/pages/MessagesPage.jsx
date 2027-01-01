import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import {
  fetchUserThreads,
  formatMessageTime,
  getMyDmPrivacy,
  respondToDmRequest,
  setMyDmPrivacy,
} from '@/lib/messagingUtils';
import { messagePreview } from '@/lib/messagePreview';
import {
  ArrowLeft,
  BellOff,
  Check,
  Globe,
  Headphones,
  Inbox,
  Loader2,
  MessageCircle,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import AppHeader from '@/components/AppHeader';
import FamoInboxEntry from '@/components/FamoInboxEntry';
import ImportantInboxEntry from '@/components/ImportantInboxEntry';
import { DEFAULT_AVATAR } from '@/lib/constants';
import FamilyChatEntry from '@/components/family/FamilyChatEntry';
import { useUnread } from '@/context/UnreadContext';
import { useToast } from '@/components/ui/use-toast';

export default function MessagesPage() {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { getThreadUnread } = useUnread();
  const { toast } = useToast();
  const isRtl = i18n.dir() === 'rtl';
  const isAr = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase().startsWith('ar');

  const [threads, setThreads] = useState([]);
  const identityFor = useSharedIdentities(threads.map((thread) => thread.otherUserProfile));
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [hasError, setHasError] = useState(false);
  const [doNotDisturb, setDoNotDisturb] = useState(false);
  const [togglingDND, setTogglingDND] = useState(false);
  const [dmPrivacy, setDmPrivacy] = useState('everyone');
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [activeTab, setActiveTab] = useState('inbox'); // 'inbox' | 'requests'
  const [busyRequestId, setBusyRequestId] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const loadThreads = useCallback(async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        navigate('/auth');
        return;
      }

      setCurrentUser(user);

      const [privRes, userThreads] = await Promise.all([
        getMyDmPrivacy().catch(() => null),
        fetchUserThreads(user.id),
      ]);

      if (privRes) {
        setDoNotDisturb(Boolean(privRes.do_not_disturb));
        setDmPrivacy(privRes.dm_privacy === 'friends' ? 'friends' : 'everyone');
      } else {
        const { data } = await supabase
          .from('v_user_profile_with_wallet')
          .select('do_not_disturb')
          .eq('id', user.id)
          .maybeSingle();
        setDoNotDisturb(!!data?.do_not_disturb);
      }

      setThreads(userThreads);
      setHasError(false);
    } catch (err) {
      console.error('Error loading threads:', err);
      setHasError(true);
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  const { inboxThreads, incomingRequests } = useMemo(() => {
    const inbox = [];
    const requests = [];
    for (const th of threads) {
      const isIncomingReq =
        th.requestStatus === 'pending' &&
        th.requestedBy &&
        currentUser?.id &&
        th.requestedBy !== currentUser.id;
      if (isIncomingReq) {
        requests.push(th);
      } else {
        inbox.push(th);
      }
    }
    return { inboxThreads: inbox, incomingRequests: requests };
  }, [threads, currentUser?.id]);

  const handleThreadClick = (threadId) => {
    navigate(`/messages/${threadId}`);
  };

  const toggleDND = async () => {
    if (!currentUser?.id) return;
    setTogglingDND(true);
    try {
      const newDND = !doNotDisturb;
      const { error } = await supabase
        .from('profiles')
        .update({ do_not_disturb: newDND })
        .eq('id', currentUser.id);

      if (error) throw error;
      setDoNotDisturb(newDND);
      toast({
        title: newDND
          ? t('s2.messagesPage.dndOnToastTitle')
          : t('s2.messagesPage.dndOffToastTitle'),
        description: newDND
          ? t('s2.messagesPage.dndOnToastDesc')
          : t('s2.messagesPage.dndOffToastDesc'),
      });
    } catch (err) {
      toast({
        title: t('s2.messagesPage.errorTitle'),
        description: err.message || t('s2.messagesPage.unexpectedError'),
        variant: 'destructive',
      });
    } finally {
      setTogglingDND(false);
    }
  };

  const handleChangeDmPrivacy = async (nextPrivacy) => {
    if (!currentUser?.id || savingPrivacy || nextPrivacy === dmPrivacy) return;
    setSavingPrivacy(true);
    try {
      await setMyDmPrivacy(nextPrivacy);
      setDmPrivacy(nextPrivacy);
      toast({
        title: isAr ? 'تم تحديث خصوصية الرسائل' : 'Message privacy updated',
        description:
          nextPrivacy === 'friends'
            ? isAr
              ? 'رسائل غير الأصدقاء ستصل إلى تبويب طلبات المراسلة للموافقة أو الرفض.'
              : 'Non-friend messages will arrive under Message Requests.'
            : isAr
              ? 'يمكن للجميع مراسلتك مباشرة ما دام وضع عدم الإزعاج مغلقاً.'
              : 'Anyone can message you directly while Do Not Disturb is off.',
      });
    } catch (err) {
      toast({
        title: t('s2.messagesPage.errorTitle'),
        description: err?.message || t('s2.messagesPage.unexpectedError'),
        variant: 'destructive',
      });
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleRespondRequest = async (e, threadId, action) => {
    e.stopPropagation();
    if (!threadId || busyRequestId) return;
    setBusyRequestId(threadId);
    try {
      await respondToDmRequest(threadId, action);
      setThreads((prev) =>
        action === 'accept'
          ? prev.map((th) =>
              th.id === threadId ? { ...th, requestStatus: 'accepted' } : th
            )
          : prev.filter((th) => th.id !== threadId)
      );
      toast({
        title:
          action === 'accept'
            ? isAr
              ? 'تم قبول طلب المراسلة ونقل المحادثة إلى البريد'
              : 'Request accepted and moved to inbox'
            : isAr
              ? 'تم رفض طلب المراسلة'
              : 'Request declined',
      });
    } catch (err) {
      toast({
        title: t('s2.messagesPage.errorTitle'),
        description: err?.message,
        variant: 'destructive',
      });
    } finally {
      setBusyRequestId(null);
    }
  };

  const displayedThreads = activeTab === 'requests' ? incomingRequests : inboxThreads;

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
        <AppHeader />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-12 h-12 animate-spin text-indigo-500" />
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{t('s2.messagesPage.pageTitle')}</title>
      </Helmet>
      <div
        dir={i18n.dir()}
        className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col"
      >
        <AppHeader />

        <div className="container mx-auto px-4 py-6 flex-1 flex flex-col max-w-3xl">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-800 flex-1 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-slate-100 dark:border-slate-800 space-y-3 bg-white dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate('/')}
                    aria-label={t('s2.messagesPage.backHomeAria')}
                    className="md:hidden"
                  >
                    <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
                  </Button>
                  <h1 className="text-2xl font-bold gradient-text">
                    {t('s2.messagesPage.heading')}
                  </h1>
                </div>
                <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="messages-header-support-btn"
                  onClick={() => navigate('/support')}
                  title={isAr ? 'مركز الدعم الذكي' : 'AI Support Center'}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 transition"
                >
                  <Headphones className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  data-testid="messages-settings-btn"
                  onClick={() => setSettingsOpen(true)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    doNotDisturb
                      ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  <Settings className="h-3.5 w-3.5 shrink-0" />
                  <span>{isAr ? 'إعدادات الشات' : 'Chat Settings'}</span>
                  {doNotDisturb ? (
                    <span className="rounded-full bg-amber-200/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-950 dark:bg-amber-900 dark:text-amber-100">
                      {isAr ? 'عدم إزعاج' : 'DND'}
                    </span>
                  ) : dmPrivacy === 'friends' ? (
                    <span className="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                      {isAr ? 'الأصدقاء' : 'Friends'}
                    </span>
                  ) : null}
                </button>
                </div>
              </div>

              {/* Inbox / Requests Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
                  <button
                    type="button"
                    data-testid="messages-tab-inbox"
                    onClick={() => setActiveTab('inbox')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      activeTab === 'inbox'
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Inbox className="w-3.5 h-3.5" />
                    <span>{isAr ? 'المحادثات' : 'Inbox'}</span>
                    <span className="text-[10px] opacity-70">({inboxThreads.length})</span>
                  </button>
                  <button
                    type="button"
                    data-testid="messages-tab-requests"
                    onClick={() => setActiveTab('requests')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      activeTab === 'requests'
                        ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{isAr ? 'طلبات المراسلة' : 'Requests'}</span>
                    {incomingRequests.length > 0 && (
                      <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-black text-white">
                        {incomingRequests.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Threads List */}
            <div className="flex-1 overflow-y-auto">
              {activeTab === 'inbox' && (
                <>
                  <FamoInboxEntry />
                  <ImportantInboxEntry />
                  <FamilyChatEntry />
                </>
              )}
              {hasError ? (
                <div className="flex items-center justify-center h-full text-red-500 p-8">
                  {t('s2.messagesPage.loadError')}
                </div>
              ) : (
                <>
                  {displayedThreads.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-slate-500 dark:text-slate-400 p-8 text-center">
                      <div className="w-16 h-16 bg-indigo-50 dark:bg-indigo-950/60 rounded-full flex items-center justify-center mb-4">
                        <MessageCircle className="w-8 h-8 text-indigo-500 dark:text-indigo-400" />
                      </div>
                      <p className="text-lg font-semibold text-slate-800 dark:text-slate-200">
                        {activeTab === 'requests'
                          ? isAr
                            ? 'لا توجد طلبات مراسلة معلّقة'
                            : 'No pending message requests'
                          : t('s2.messagesPage.noMessagesYet')}
                      </p>
                      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xs mt-1">
                        {activeTab === 'requests'
                          ? isAr
                            ? 'عند تفعيل «الأصدقاء فقط»، ستظهر هنا رسائل المستخدمين الجدد للموافقة أو الرفض.'
                            : 'When set to Friends only, messages from non-friends appear here.'
                          : t('s2.messagesPage.emptySubtitle')}
                      </p>
                      {activeTab === 'inbox' && (
                        <Button
                          onClick={() => navigate('/')}
                          className="mt-4 btn-gradient text-white"
                        >
                          {t('s2.messagesPage.findMatchesBtn')}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {displayedThreads.map((thread) => {
                        const unreadCount = getThreadUnread(thread.id);
                        const previewText = messagePreview(thread.lastMessage);
                        const isIncomingReq = activeTab === 'requests';
                        const isOutgoingReq =
                          thread.requestStatus === 'pending' &&
                          thread.requestedBy === currentUser?.id;

                        return (
                          <div
                            key={thread.id}
                            onClick={() => handleThreadClick(thread.id)}
                            className={`p-4 cursor-pointer transition-colors duration-200 ${
                              unreadCount > 0
                                ? 'bg-indigo-50/60 dark:bg-indigo-950/35 hover:bg-indigo-50 dark:hover:bg-indigo-950/50'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <div className="flex gap-3.5 items-center">
                              <div className="relative shrink-0">
                                <img
                                  src={thread.otherUserProfile?.avatar_url || DEFAULT_AVATAR}
                                  alt={
                                    thread.otherUserProfile?.name ||
                                    t('s2.messagesPage.userFallback')
                                  }
                                  className="famo-identity-avatar w-14 h-14 rounded-full object-cover border-2 border-white dark:border-slate-800 shadow-sm"
                                  onError={(e) => {
                                    e.target.src = DEFAULT_AVATAR;
                                  }}
                                />
                                {unreadCount > 0 && (
                                  <div className="absolute -top-1 -end-1 bg-indigo-600 text-white text-xs font-bold h-5 w-5 flex items-center justify-center rounded-full border border-white dark:border-slate-800">
                                    {unreadCount > 99 ? '99+' : unreadCount}
                                  </div>
                                )}
                              </div>

                              <div className="flex-1 min-w-0">
                                <div className="flex justify-between items-start gap-2 mb-1">
                                  <h3 className="text-base truncate font-bold text-slate-900 dark:text-slate-100">
                                    {thread.otherUserProfile?.name ||
                                      t('s2.messagesPage.unknownUser')}
                                    {thread.otherUserProfile?.age && (
                                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ms-2">
                                        {thread.otherUserProfile.age}
                                      </span>
                                    )}
                                  </h3>
                                  <span className="text-[11px] text-slate-400 whitespace-nowrap mt-0.5">
                                    {formatMessageTime(thread.lastMessageTime, isRtl)}
                                  </span>
                                </div>
                                <ProfileIdentityBadges
                                  profile={identityFor(thread.otherUserProfile)}
                                />
                                <p className="text-sm truncate text-slate-600 dark:text-slate-300">
                                  {thread.lastMessageSenderId === currentUser?.id
                                    ? t('s2.messagesPage.youPrefix')
                                    : ''}
                                  {previewText}
                                </p>
                                {isOutgoingReq && (
                                  <span className="mt-1 inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                                    {isAr ? 'بانتظار موافقة الطرف الآخر' : 'Request pending'}
                                  </span>
                                )}
                                {isIncomingReq && (
                                  <div className="mt-2 flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={busyRequestId === thread.id}
                                      onClick={(e) => handleRespondRequest(e, thread.id, 'accept')}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 text-xs font-bold disabled:opacity-50"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      {isAr ? 'موافقة' : 'Accept'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busyRequestId === thread.id}
                                      onClick={(e) => handleRespondRequest(e, thread.id, 'reject')}
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-3 py-1 text-xs font-bold disabled:opacity-50"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                      {isAr ? 'رفض' : 'Decline'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Unified Chat Settings Dialog (Do Not Disturb + Who Can Message You) */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent
          dir={isAr ? 'rtl' : 'ltr'}
          data-testid="messages-settings-dialog"
          className="w-[92vw] max-w-md rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <DialogHeader className="rtl:ps-8 ltr:pe-8 space-y-1">
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
              <Settings className="h-5 w-5 text-sky-600 dark:text-cyan-400" />
              <span>{isAr ? 'إعدادات الشات والخصوصية' : 'Chat & Privacy Settings'}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'تحكم في من يمكنه مراسلتك وتفعيل وضع عدم الإزعاج من قائمة واحدة.'
                : 'Manage who can message you and Do Not Disturb from one place.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* 1. Do Not Disturb */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-700 dark:bg-slate-800/70">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      doNotDisturb
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                        : 'bg-white text-slate-600 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <BellOff className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {isAr ? 'وضع عدم الإزعاج' : 'Do Not Disturb'}
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {isAr
                        ? 'عند تفعيله لن يتمكن أي مستخدم من إرسال رسائل جديدة لك مؤقتاً.'
                        : 'When enabled, nobody can send you new direct messages.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={doNotDisturb}
                  disabled={togglingDND}
                  data-testid="messages-settings-dnd-toggle"
                  onClick={toggleDND}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-60 ${
                    doNotDisturb ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      doNotDisturb
                        ? isAr
                          ? '-translate-x-5'
                          : 'translate-x-5'
                        : isAr
                          ? '-translate-x-0.5'
                          : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold">
                <span
                  className={`h-2 w-2 rounded-full ${
                    doNotDisturb ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                />
                <span className="text-slate-600 dark:text-slate-300">
                  {togglingDND
                    ? isAr
                      ? 'جارٍ الحفظ...'
                      : 'Saving...'
                    : doNotDisturb
                      ? t('s2.messagesPage.dndOnBadge')
                      : t('s2.messagesPage.dndOffBadge')}
                </span>
              </div>
            </div>

            {/* 2. Who Can Message You (Option A: everyone vs friends + requests) */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200 px-0.5">
                {isAr ? 'من يمكنه مراسلتك مباشرة؟' : 'Who can message you directly?'}
              </p>

              <button
                type="button"
                disabled={savingPrivacy}
                data-testid="messages-settings-privacy-everyone"
                onClick={() => handleChangeDmPrivacy('everyone')}
                className={`w-full rounded-2xl border p-3 text-start transition flex items-start justify-between gap-3 ${
                  dmPrivacy === 'everyone'
                    ? 'border-sky-500 bg-sky-50/80 dark:border-cyan-500 dark:bg-cyan-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Globe className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-cyan-400" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {isAr ? 'الجميع (عام)' : 'Everyone'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr
                        ? 'تصل الرسائل الجديدة مباشرة إلى صندوق المحادثات ما دام عدم الإزعاج مغلقاً.'
                        : 'New messages go directly to your Inbox while Do Not Disturb is off.'}
                    </p>
                  </div>
                </div>
                {dmPrivacy === 'everyone' && (
                  <Check className="h-4 w-4 shrink-0 text-sky-600 dark:text-cyan-400 mt-0.5" />
                )}
              </button>

              <button
                type="button"
                disabled={savingPrivacy}
                data-testid="messages-settings-privacy-friends"
                onClick={() => handleChangeDmPrivacy('friends')}
                className={`w-full rounded-2xl border p-3 text-start transition flex items-start justify-between gap-3 ${
                  dmPrivacy === 'friends'
                    ? 'border-indigo-500 bg-indigo-50/80 dark:border-indigo-400 dark:bg-indigo-950/30'
                    : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/70'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {isAr ? 'الأصدقاء فقط (+ طلبات المراسلة)' : 'Friends Only (+ Requests)'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isAr
                        ? 'رسائل الأصدقاء تصل مباشرة إلى المحادثات، وغير الأصدقاء يصلون إلى طلبات المراسلة للموافقة أو الرفض.'
                        : 'Friends reach your Inbox directly; non-friends land in Message Requests for Accept/Decline.'}
                    </p>
                  </div>
                </div>
                {dmPrivacy === 'friends' && (
                  <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400 mt-0.5" />
                )}
              </button>
            </div>

            {/* 3. FAMO AI Support Center shortcut */}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
              <button
                type="button"
                data-testid="messages-settings-open-support"
                onClick={() => {
                  setSettingsOpen(false);
                  navigate('/support');
                }}
                className="w-full rounded-2xl border border-indigo-300 bg-gradient-to-r from-indigo-50 to-sky-50 hover:from-indigo-100 hover:to-sky-100 dark:border-indigo-700 dark:from-indigo-950/60 dark:to-sky-950/40 p-3 flex items-center justify-between gap-3 text-start transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Headphones className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-indigo-950 dark:text-indigo-100 truncate">
                      {isAr ? 'مركز الدعم الذكي والتذاكر' : 'FAMO AI Support Center'}
                    </p>
                    <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300 truncate">
                      {isAr ? 'تحدث مع المساعد الذكي أو افتح تذكرة دعم' : 'Chat with AI assistant or open a support ticket'}
                    </p>
                  </div>
                </div>
                <ArrowLeft className={`w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 ${isRtl ? '' : 'rotate-180'}`} />
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
