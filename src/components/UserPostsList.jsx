import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Trash2, Eye, MessageCircle, Heart, Share2, Bookmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEFAULT_AVATAR } from '@/lib/constants';

const VISIBILITY_KEYS = {
  public: 's1.user_posts.vis_public',
  friends: 's1.user_posts.vis_friends',
  private: 's1.user_posts.vis_private',
};

export default function UserPostsList({ userId, userName, onPostDeleted }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const { toast } = useToast();

  useEffect(() => {
    fetchUserPosts();
  }, [userId, filter]);

  const fetchUserPosts = async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_inspect_user_posts', {
        p_user_id: userId,
      });

      if (error) throw error;
      setPosts(
        (data || []).filter(
          (post) =>
            filter === 'all' || post.type === (filter === 'photos' ? 'photo' : 'video')
        )
      );
    } catch (err) {
      toast({
        title: t('s1.user_posts.fetch_error'),
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDeletePost = async (postId) => {
    if (!window.confirm(t('s1.user_posts.confirm_delete'))) return;

    try {
      const { error } = await supabase.rpc('admin_hide_user_post', {
        p_user_id: userId,
        p_post_id: postId,
      });

      if (error) throw error;

      toast({ title: t('s1.user_posts.post_deleted') });
      setPosts(posts.filter((p) => p.id !== postId));
      if (onPostDeleted) onPostDeleted();
    } catch (err) {
      toast({
        title: t('s1.user_posts.delete_error'),
        description: err.message,
        variant: 'destructive',
      });
    }
  };

  const handleViewPost = (postId) => {
    window.location.href = `/post/${postId}`;
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <button
          onClick={() => setFilter('all')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            filter === 'all'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          {t('s1.user_posts.filter_all')}
        </button>
        <button
          onClick={() => setFilter('photos')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            filter === 'photos'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          {t('s1.user_posts.filter_photos')}
        </button>
        <button
          onClick={() => setFilter('videos')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            filter === 'videos'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          {t('s1.user_posts.filter_videos')}
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : posts.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          <p>{t('s1.user_posts.empty')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const visKey = VISIBILITY_KEYS[post.visibility];
            const visibilityLabel = visKey ? t(visKey) : post.visibility;
            return (
              <div
                key={post.id}
                className="bg-white rounded-lg border border-gray-200 overflow-hidden"
              >
                <div className="p-3 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div>
                      <p className="text-sm font-semibold text-gray-900">{userName}</p>
                      <p className="text-xs text-gray-500">
                        {t('s1.user_posts.date_at_time', {
                          date: new Date(post.created_at).toLocaleDateString(lang),
                          time: new Date(post.created_at).toLocaleTimeString(lang),
                        })}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleViewPost(post.id)}
                      title={t('s1.user_posts.view_post')}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-red-600 hover:bg-red-50"
                      onClick={() => handleDeletePost(post.id)}
                      title={t('s1.user_posts.delete_post')}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {post.media_url && (
                  <div className="relative bg-gray-100 aspect-square overflow-hidden">
                    {post.type === 'video' ? (
                      <video
                        src={post.media_url}
                        className="w-full h-full object-cover"
                        controls
                      />
                    ) : (
                      <img
                        src={post.media_url}
                        alt={t('s1.user_posts.post_alt')}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          e.target.src = DEFAULT_AVATAR;
                        }}
                      />
                    )}
                  </div>
                )}

                {post.caption && (
                  <div className="p-3 border-t border-gray-100">
                    <p className="text-sm text-gray-700">{post.caption}</p>
                  </div>
                )}

                <div className="px-3 py-2 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
                  <span>{t('s1.user_posts.views', { num: post.view_count || 0 })}</span>
                  <span>{t('s1.user_posts.visibility_label', { visibility: visibilityLabel })}</span>
                </div>

                <div className="px-3 py-2 border-t border-gray-100 flex items-center justify-between text-gray-600">
                  <button className="flex items-center gap-2 text-xs hover:text-red-600 transition">
                    <Heart className="w-4 h-4" />
                    <span>{t('s1.user_posts.like')}</span>
                  </button>
                  <button className="flex items-center gap-2 text-xs hover:text-blue-600 transition">
                    <MessageCircle className="w-4 h-4" />
                    <span>{t('s1.user_posts.comment')}</span>
                  </button>
                  <button className="flex items-center gap-2 text-xs hover:text-green-600 transition">
                    <Share2 className="w-4 h-4" />
                    <span>{t('s1.user_posts.share')}</span>
                  </button>
                  <button className="flex items-center gap-2 text-xs hover:text-yellow-600 transition">
                    <Bookmark className="w-4 h-4" />
                    <span>{t('s1.user_posts.save')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
