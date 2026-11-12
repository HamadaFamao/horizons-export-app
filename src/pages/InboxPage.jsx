import ProfileIdentity from '@/components/ProfileIdentity';
import useSharedIdentities from '@/hooks/useSharedIdentities';
import React, { useState, useEffect } from 'react';
import { Helmet } from 'react-helmet';
import { useAuth } from '@/contexts/AuthContext';
import { fetchUserThreads, formatMessageTime } from '@/lib/messagingUtils';
import { messagePreview } from '@/lib/messagePreview';
import AppHeader from '@/components/AppHeader';
import FamilyChatEntry from '@/components/family/FamilyChatEntry';
import FamoInboxEntry from '@/components/FamoInboxEntry';
import { Loader2, Inbox as InboxIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';

const threadIdentity = (thread) => ({
  id:
    thread.other_user?.id ??
    thread.otherUserProfile?.id ??
    thread.other_user_id ??
    thread.otherUserId ??
    null,
  profile_id:
    thread.other_user?.profile_id ??
    thread.otherUserProfile?.profile_id ??
    thread.other_user_profile_id ??
    null,
  name:
    thread.other_user?.name ??
    thread.otherUserProfile?.name ??
    thread.other_user_name ??
    null,
  avatar_url:
    thread.other_user?.avatar_url ??
    thread.otherUserProfile?.avatar_url ??
    thread.other_user_avatar_url ??
    null,
});

const InboxPage = () => {
  const { user, loading: authLoading } = useAuth();
  const { t, i18n } = useTranslation('common');
  const [threads, setThreads] = useState([]);
  const identityFor = useSharedIdentities(threads.map(threadIdentity));
  const [loading, setLoading] = useState(true);

  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');

  useEffect(() => {
    let cancelled = false;

    const loadThreads = async () => {
      if (!user?.id) {
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const data = await fetchUserThreads(user.id, { limit: 50, offset: 0 });
        if (!cancelled) {
          setThreads(Array.isArray(data) ? data : []);
        }
      } catch (error) {
        console.error('Error fetching inbox threads:', error);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    if (!authLoading) {
      loadThreads();
    }

    return () => {
      cancelled = true;
    };
  }, [user?.id, authLoading]);

  if (authLoading) {
    return (
      <>
        <Helmet>
          <title>{t('inbox', { defaultValue: 'Inbox' })} - Famo</title>
        </Helmet>
        <AppHeader />
        <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50">
          <Loader2 className="w-12 h-12 animate-spin text-rose-500" />
        </div>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <Helmet>
          <title>{t('inbox', { defaultValue: 'Inbox' })} - Famo</title>
        </Helmet>
        <AppHeader />
        <main className="container mx-auto px-4 py-8 text-center">
          <h1 className="text-3xl font-bold gradient-text mb-4">
            {t('inbox', { defaultValue: 'Inbox' })}
          </h1>
          <p className="text-gray-600 mb-6">
            {t('login_to_view_inbox', { defaultValue: 'Please log in to view your inbox.' })}
          </p>
          <Button asChild className="btn-gradient text-white">
            <Link to="/auth">{t('login', { defaultValue: 'Log In' })}</Link>
          </Button>
        </main>
      </>
    );
  }

  return (
    <>
      <Helmet>
        <title>{t('inbox', { defaultValue: 'Inbox' })} - Famo</title>
        <meta
          name="description"
          content={t('inbox_description', {
            defaultValue: 'View your conversations and messages on Famo.',
          })}
        />
      </Helmet>
      <div className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50">
        <AppHeader />
        <main className="container mx-auto px-4 py-8 max-w-3xl">
          <h1 className="text-3xl font-bold gradient-text mb-6">
            {t('inbox', { defaultValue: 'Inbox' })}
          </h1>
          <FamoInboxEntry />
          <FamilyChatEntry />
          {loading ? (
            <div className="flex justify-center items-center py-20">
              <Loader2 className="w-12 h-12 animate-spin text-rose-500" />
            </div>
          ) : threads.length > 0 ? (
            <div className="bg-white rounded-lg shadow-md overflow-hidden">
              {threads.map((thread) => {
                const id = thread.thread_id || thread.id;
                const subtitle =
                  messagePreview(thread.last_message_body || thread.lastMessage || '') ||
                  t('no_messages_yet', { defaultValue: 'No messages yet' });
                const timestamp = thread.last_message_created_at || thread.lastMessageTime;

                return (
                  <Link key={id} to={`/messages/${id}`}>
                    <div className="flex items-center justify-between gap-3 p-4 border-b hover:bg-gray-50 transition-colors">
                      <ProfileIdentity
                        compact
                        linked={false}
                        profile={identityFor(threadIdentity(thread))}
                        subtitle={subtitle}
                      />
                      <div className="text-xs text-gray-400 whitespace-nowrap">
                        {formatMessageTime(timestamp, isAr)}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-20 bg-white/50 rounded-lg shadow-sm">
              <InboxIcon className="mx-auto h-16 w-16 text-gray-400" />
              <p className="mt-4 text-xl font-semibold text-gray-700">
                {t('no_messages_yet', { defaultValue: 'No messages yet' })}
              </p>
              <p className="mt-2 text-gray-500">
                Start a conversation to see your messages here.
              </p>
            </div>
          )}
        </main>
      </div>
    </>
  );
};

export default InboxPage;
