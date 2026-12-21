import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Trash2, Eye, MessageCircle, Heart, Share2, Bookmark, Music2, Sparkles, Clock, Rocket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { ensureStudioSvgFilters, getFilterCss } from '@/lib/postFilters';
import {
  adminManageScheduledPost,
  formatScheduledCountdown,
  isPostScheduledFuture,
  parseScheduleDateTimeInput,
  toLocalDateTimeInputValue,
} from '@/lib/scheduledPostsService';

const VISIBILITY_KEYS = {
  public: 's1.user_posts.vis_public',
  friends: 's1.user_posts.vis_friends',
  private: 's1.user_posts.vis_private',
};

export default function UserPostsList({ userId, userName, onPostDeleted }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const isAr = String(lang || '').toLowerCase().startsWith('ar');
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [busyScheduleId, setBusyScheduleId] = useState(null);
  const [rescheduleId, setRescheduleId] = useState(null);
  const [rescheduleVal, setRescheduleVal] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    ensureStudioSvgFilters();
  }, []);

  useEffect(() => {
    fetchUserPosts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, filter]);

  const fetchUserPosts = async () => {
    if (!userId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc('admin_inspect_user_posts', {
        p_user_id: userId,
      });

      if (error) throw error;
      const rows = data || [];
      setPosts(
        rows.filter((post) => {
          if (filter === 'all') return true;
          if (filter === 'scheduled') return isPostScheduledFuture(post);
          if (filter === 'moments') return post.content_kind === 'moment';
          if (filter === 'stories') return post.content_kind === 'story';
          if (filter === 'standard') return !post.content_kind;
          if (filter === 'photos') return post.type === 'photo';
          if (filter === 'videos') return post.type === 'video';
          return true;
        })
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
    navigate(`/post/${postId}`);
  };

  const handleScheduleAction = async (postId, action, scheduledAt = null) => {
    setBusyScheduleId(postId);
    try {
      await adminManageScheduledPost({ postId, action, scheduledAt });
      toast({
        title:
          action === 'publish_now'
            ? isAr
              ? '🚀 تم نشر المنشور فوراً'
              : '🚀 Published now'
            : isAr
              ? '🕒 تم تعديل موعد النشر'
              : '🕒 Rescheduled',
      });
      setRescheduleId(null);
      await fetchUserPosts();
    } catch (err) {
      toast({ title: t('common.error'), description: err.message, variant: 'destructive' });
    } finally {
      setBusyScheduleId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'all', label: t('s1.user_posts.filter_all') },
          { id: 'scheduled', label: isAr ? '📅 مجدول' : '📅 Scheduled' },
          { id: 'standard', label: t('s1.user_posts.filter_posts', '📝 Posts') },
          { id: 'moments', label: t('s1.user_posts.filter_moments', '🎬 Moments') },
          { id: 'stories', label: t('s1.user_posts.filter_stories', '✨ Stories') },
          { id: 'photos', label: t('s1.user_posts.filter_photos') },
          { id: 'videos', label: t('s1.user_posts.filter_videos') },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition ${
              filter === tab.id
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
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
            const filterCss = getFilterCss(post.filter_preset);
            const isVerticalShort =
              post.content_kind === 'moment' || post.content_kind === 'story';
            return (
              <div
                key={post.id}
                className="bg-white rounded-lg border border-gray-200 overflow-hidden"
              >
                <div className="p-3 border-b border-gray-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-semibold text-gray-900 truncate">{userName}</p>
                        {isPostScheduledFuture(post) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            <Clock className="h-2.5 w-2.5" />
                            {isAr
                              ? `مجدول · ${formatScheduledCountdown(post.scheduled_at, true)}`
                              : `Scheduled · ${formatScheduledCountdown(post.scheduled_at, false)}`}
                          </span>
                        )}
                        {post.content_kind === 'moment' && (
                          <span className="inline-flex items-center rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200">
                            🎬 Moment 9:16
                          </span>
                        )}
                        {post.content_kind === 'story' && (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            ✨ Story 24h
                          </span>
                        )}
                        {post.filter_preset && post.filter_preset !== 'none' && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-purple-700">
                            <Sparkles className="h-2.5 w-2.5" />
                            {post.filter_preset}
                          </span>
                        )}
                        {post.audio_track_id && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-semibold text-cyan-800">
                            <Music2 className="h-2.5 w-2.5" />
                            Audio
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500">
                        {isPostScheduledFuture(post)
                          ? `${isAr ? 'موعد النشر:' : 'Scheduled for:'} ${new Date(post.scheduled_at).toLocaleString(lang)}`
                          : t('s1.user_posts.date_at_time', {
                              date: new Date(post.created_at).toLocaleDateString(lang),
                              time: new Date(post.created_at).toLocaleTimeString(lang),
                            })}
                      </p>
                      {isPostScheduledFuture(post) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {rescheduleId === post.id ? (
                            <>
                              <input
                                type="datetime-local"
                                value={rescheduleVal}
                                min={toLocalDateTimeInputValue(Date.now() + 60 * 1000)}
                                onChange={(e) => setRescheduleVal(e.target.value)}
                                className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px]"
                                dir="ltr"
                              />
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyScheduleId === post.id}
                                onClick={() => {
                                  const chk = parseScheduleDateTimeInput(rescheduleVal);
                                  if (!chk.valid) {
                                    toast({
                                      title: isAr ? 'اختر موعداً صالحاً في المستقبل' : 'Pick a valid future time',
                                      variant: 'destructive',
                                    });
                                    return;
                                  }
                                  void handleScheduleAction(post.id, 'reschedule', chk.iso);
                                }}
                                className="h-6 px-2 text-[10px] bg-amber-600 hover:bg-amber-700 text-white"
                              >
                                {isAr ? 'حفظ' : 'Save'}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setRescheduleId(null)}
                                className="h-6 px-2 text-[10px]"
                              >
                                {isAr ? 'إلغاء' : 'Cancel'}
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyScheduleId === post.id}
                                onClick={() => void handleScheduleAction(post.id, 'publish_now')}
                                className="h-6 px-2 text-[10px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                              >
                                <Rocket className="h-2.5 w-2.5" />
                                {isAr ? 'نشر الآن' : 'Publish Now'}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyScheduleId === post.id}
                                onClick={() => {
                                  setRescheduleId(post.id);
                                  setRescheduleVal(toLocalDateTimeInputValue(post.scheduled_at));
                                }}
                                className="h-6 px-2 text-[10px] gap-1"
                              >
                                <Clock className="h-2.5 w-2.5" />
                                {isAr ? 'تعديل الموعد' : 'Reschedule'}
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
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
                  <div
                    className={`relative bg-gray-900 overflow-hidden mx-auto ${
                      isVerticalShort ? 'aspect-[9/16] max-h-80' : 'aspect-video max-h-80'
                    }`}
                  >
                    {post.type === 'video' ? (
                      <video
                        src={post.media_url}
                        poster={post.thumbnail_url || undefined}
                        style={filterCss !== 'none' ? { filter: filterCss } : undefined}
                        className={`w-full h-full ${isVerticalShort ? 'object-cover' : 'object-contain'}`}
                        controls
                      />
                    ) : (
                      <img
                        src={post.media_url}
                        alt={t('s1.user_posts.post_alt')}
                        style={filterCss !== 'none' ? { filter: filterCss } : undefined}
                        className="w-full h-full object-contain"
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
