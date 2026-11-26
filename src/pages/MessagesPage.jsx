import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { fetchUserThreads, formatMessageTime } from '@/lib/messagingUtils';
import { messagePreview } from '@/lib/messagePreview';
import { ArrowLeft, MessageCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AppHeader from '@/components/AppHeader';
import FamoInboxEntry from '@/components/FamoInboxEntry';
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

  const [threads, setThreads] = useState([]);
  const identityFor = useSharedIdentities(threads.map((thread) => thread.otherUserProfile));
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [hasError, setHasError] = useState(false);
  const [doNotDisturb, setDoNotDisturb] = useState(false);
  const [togglingDND, setTogglingDND] = useState(false);

  useEffect(() => {
    const loadThreads = async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          navigate('/auth');
          return;
        }

        setCurrentUser(user);

        const { data } = await supabase
          .from('v_user_profile_with_wallet')
          .select('do_not_disturb')
          .eq('id', user.id)
          .maybeSingle();
        setDoNotDisturb(!!data?.do_not_disturb);

        const userThreads = await fetchUserThreads(user.id);
        setThreads(userThreads);
        setHasError(false);
      } catch (err) {
        console.error('Error loading threads:', err);
        setHasError(true);
      } finally {
        setLoading(false);
      }
    };

    loadThreads();
  }, [navigate]);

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

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex flex-col">
        <AppHeader />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="w-12 h-12 animate-spin text-rose-500" />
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
        className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 flex flex-col"
      >
        <AppHeader />

        <div className="container mx-auto px-4 py-8 flex-1 flex flex-col max-w-3xl">
          <div className="bg-white/80 dark:bg-slate-900/95 backdrop-blur-sm rounded-2xl shadow-xl border border-pink-100 dark:border-slate-800 flex-1 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="p-4 border-b border-pink-100 dark:border-slate-800 flex items-center justify-between bg-white dark:bg-slate-900">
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
              <button
                onClick={toggleDND}
                disabled={togglingDND}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold transition ${
                  doNotDisturb
                    ? 'bg-red-100 text-red-600 border border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60'
                    : 'bg-gray-100 text-gray-600 border border-gray-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                }`}
              >
                {togglingDND ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : doNotDisturb ? (
                  t('s2.messagesPage.dndOnBadge')
                ) : (
                  t('s2.messagesPage.dndOffBadge')
                )}
              </button>
            </div>

            {/* Threads List */}
            <div className="flex-1 overflow-y-auto">
              <FamoInboxEntry />
              <FamilyChatEntry />
              {hasError ? (
                <div className="flex items-center justify-center h-full text-red-500">
                  {t('s2.messagesPage.loadError')}
                </div>
              ) : (
                <>
                  {threads.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-gray-500 dark:text-slate-400 p-8 text-center">
                      <div className="w-16 h-16 bg-rose-100 dark:bg-rose-950/60 rounded-full flex items-center justify-center mb-4">
                        <MessageCircle className="w-8 h-8 text-rose-500 dark:text-rose-400" />
                      </div>
                      <p className="text-lg font-semibold text-gray-700 dark:text-slate-200">
                        {t('s2.messagesPage.noMessagesYet')}
                      </p>
                      <p className="text-sm text-gray-500 dark:text-slate-400 max-w-xs mt-1">
                        {t('s2.messagesPage.emptySubtitle')}
                      </p>
                      <Button
                        onClick={() => navigate('/')}
                        className="mt-4 btn-gradient text-white"
                      >
                        {t('s2.messagesPage.findMatchesBtn')}
                      </Button>
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-100 dark:divide-slate-800">
                      {threads.map((thread) => {
                        const unreadCount = getThreadUnread(thread.id);
                        const previewText = messagePreview(thread.lastMessage);

                        return (
                          <div
                            key={thread.id}
                            onClick={() => handleThreadClick(thread.id)}
                            className={`p-4 cursor-pointer transition-colors duration-200 ${
                              unreadCount > 0
                                ? 'bg-rose-50/60 dark:bg-rose-950/40 hover:bg-rose-50 dark:hover:bg-rose-950/55'
                                : 'hover:bg-rose-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <div className="flex gap-4 items-center">
                              <div className="relative">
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
                                  <div className="absolute -top-1 -right-1 bg-rose-500 text-white text-xs font-bold h-5 w-5 flex items-center justify-center rounded-full border border-white dark:border-slate-800">
                                    {unreadCount > 99 ? '99+' : unreadCount}
                                  </div>
                                )}
                              </div>

                              <div className="flex-1 min-w-0">
                                <div className="flex justify-between items-start mb-1">
                                  <h3
                                    className={`text-lg truncate pr-2 ${
                                      unreadCount > 0
                                        ? 'font-bold text-gray-900 dark:text-slate-100'
                                        : 'font-semibold text-gray-900 dark:text-slate-100'
                                    }`}
                                  >
                                    {thread.otherUserProfile?.name ||
                                      t('s2.messagesPage.unknownUser')}
                                    {thread.otherUserProfile?.age && (
                                      <span className="text-sm font-normal text-gray-500 dark:text-slate-400 ml-2">
                                        {thread.otherUserProfile.age}
                                      </span>
                                    )}
                                  </h3>
                                  <span className="text-xs text-gray-400 dark:text-slate-400 whitespace-nowrap mt-1">
                                    {formatMessageTime(thread.lastMessageTime, isRtl)}
                                  </span>
                                </div>
                                <ProfileIdentityBadges
                                  profile={identityFor(thread.otherUserProfile)}
                                />
                                <p
                                  className={`text-sm truncate ${
                                    unreadCount > 0 ||
                                    thread.lastMessageSenderId === currentUser?.id
                                      ? 'text-gray-700 dark:text-slate-200 font-medium'
                                      : 'text-gray-500 dark:text-slate-400'
                                  }`}
                                >
                                  {thread.lastMessageSenderId === currentUser?.id
                                    ? t('s2.messagesPage.youPrefix')
                                    : ''}
                                  {previewText}
                                </p>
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
    </>
  );
}
