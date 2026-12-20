import { loadPublicIdentity } from '@/lib/publicIdentity';
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { Helmet } from 'react-helmet';
import AppHeader from '@/components/AppHeader';
import { Button } from '@/components/ui/button';
import { Loader2, ArrowLeft, Unlock } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { useToast } from '@/components/ui/use-toast';

const BlockedUsersPage = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  useEffect(() => {
    const fetchBlockedUsers = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        navigate('/auth');
        return;
      }

      const { data, error } = await supabase
        .from('blocks')
        .select('blocked')
        .eq('blocker', user.id);

      if (error) {
        console.error('Error fetching blocked users:', error);
      } else if (data) {
        try {
          const identities = await loadPublicIdentity(
            supabase,
            data.map((item) => item.blocked)
          );
          setBlockedUsers(
            data.map((item) => identities.get(item.blocked) || { id: item.blocked })
          );
        } catch (identityError) {
          console.error('Error fetching blocked user identities:', identityError);
        }
      }

      setLoading(false);
    };

    fetchBlockedUsers();
  }, [navigate]);

  const handleUnblock = async (blockedUserId) => {
    if (!blockedUserId) return;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    const { data, error } = await supabase.rpc('toggle_user_block', {
      p_target_user_id: blockedUserId,
    });

    if (error) {
      toast({
        title: t('s1.common.error'),
        description: error.message || t('s1.blocked.unblock_error'),
        variant: 'destructive',
      });
      return;
    }

    if (data?.blocked === true) {
      const { error: retryError } = await supabase.rpc('toggle_user_block', {
        p_target_user_id: blockedUserId,
      });
      if (retryError) {
        toast({
          title: t('s1.common.error'),
          description: retryError.message || t('s1.blocked.unblock_error'),
          variant: 'destructive',
        });
        return;
      }
    }

    setBlockedUsers((prev) => prev.filter((u) => u.id !== blockedUserId));
    toast({
      title: t('s1.blocked.unblocked_title'),
      description: t('s1.blocked.unblocked_desc'),
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-sky-600 dark:text-cyan-400" />
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>{t('s1.blocked.page_title')}</title>
      </Helmet>
      <AppHeader />
      <div className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-orange-50 py-8">
        <div className="container mx-auto px-4 max-w-2xl">
          <div className="flex items-center gap-4 mb-6">
            <Button variant="ghost" onClick={() => navigate('/settings')}>
              <ArrowLeft className="w-5 h-5 me-2" /> {t('s1.blocked.back')}
            </Button>
            <h1 className="text-2xl font-bold gradient-text">{t('s1.blocked.heading')}</h1>
          </div>

          <div className="space-y-4">
            {blockedUsers.length === 0 ? (
              <div className="bg-white rounded-xl shadow-sm p-8 text-center text-gray-500">
                <Unlock className="w-12 h-12 mx-auto mb-4 text-gray-300" />
                <p>{t('s1.blocked.empty')}</p>
              </div>
            ) : (
              blockedUsers.map((blockedUser) => {
                const displayName = blockedUser.name || t('s1.common.user');
                return (
                  <div
                    key={blockedUser.id}
                    className="bg-white/80 backdrop-blur-sm p-4 rounded-xl shadow-sm flex items-center justify-between border border-white"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar>
                        <AvatarImage src={blockedUser.avatar_url || DEFAULT_AVATAR} />
                        <AvatarFallback>{displayName[0]}</AvatarFallback>
                      </Avatar>
                      <div>
                        <h3 className="font-bold text-gray-800">{displayName}</h3>
                        <p className="text-xs text-gray-500">
                          {blockedUser.age ? `${blockedUser.age} • ` : ''}
                          {blockedUser.living_in || t('s1.blocked.unknown_location')}
                        </p>
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleUnblock(blockedUser.id)}
                      className="text-xs"
                    >
                      {t('s1.blocked.unblock_btn')}
                    </Button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export default BlockedUsersPage;
