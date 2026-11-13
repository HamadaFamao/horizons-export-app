import { attachPublicIdentity } from '@/lib/publicIdentity';
import { loadPostEngagement, mergePostEngagement } from '@/lib/postEngagement';
import FamoEmptyState from '@/components/FamoEmptyState';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import PostCard from '@/components/PostCard';
import { Loader2, Bookmark, Heart, ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

const TAB_DEFS = [
  { key: 'saved', labelKey: 's1.collection.tab_saved', icon: Bookmark },
  { key: 'liked', labelKey: 's1.collection.tab_liked', icon: Heart },
];

export default function ProfileCollection({ embeddedTab = null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [authUserId, setAuthUserId] = useState(null);

  useEffect(() => {
    if (embeddedTab) return;
    const getAuth = async () => {
      await supabase.auth.refreshSession();
      const {
        data: { user: authUser },
      } = await supabase.auth.getUser();
      setAuthUserId(authUser?.id || null);
    };
    getAuth();
  }, [embeddedTab]);

  useEffect(() => {
    if (embeddedTab) setAuthUserId(user?.id || null);
  }, [embeddedTab, user?.id]);

  const offsetRef = useRef(0);

  const initialTab = searchParams.get('tab') || 'saved';
  const [selectedTab, setActiveTab] = useState(initialTab);
  const activeTab = embeddedTab || selectedTab;
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const LIMIT = 12;

  const fetchPosts = useCallback(
    async (reset = false) => {
      if (!authUserId) return;
      if (reset) setLoading(true);
      else setLoadingMore(true);

      try {
        const currentOffset = reset ? 0 : offsetRef.current;
        let postIds = [];

        if (activeTab === 'saved') {
          const { data } = await supabase
            .from('post_saves')
            .select('post_id')
            .eq('user_id', authUserId)
            .order('created_at', { ascending: false })
            .range(currentOffset, currentOffset + LIMIT - 1);
          postIds = (data || []).map((r) => r.post_id);
        } else {
          const { data } = await supabase
            .from('post_likes')
            .select('post_id')
            .eq('user_id', authUserId)
            .order('created_at', { ascending: false })
            .range(currentOffset, currentOffset + LIMIT - 1);
          postIds = (data || []).map((r) => r.post_id);
        }

        if (postIds.length === 0) {
          if (reset) setPosts([]);
          setHasMore(false);
          return;
        }

        const { data: rawPosts, error } = await supabase
          .from('posts')
          .select(
            `
          id, user_id, type, caption, media_url,
          thumbnail_url, duration_seconds, view_count,
          is_active, created_at
        `
          )
          .in('id', postIds)
          .eq('is_active', true);

        if (error) throw error;
        const postsData = await attachPublicIdentity(supabase, rawPosts || []);

        const counts = await loadPostEngagement(
          supabase,
          (postsData || []).map((p) => p.id),
          authUserId
        );
        const mapped = mergePostEngagement(
          (postsData || []).map((p) => ({
            id: p.id,
            user_id: p.user_id,
            user_name: p.profiles?.name || t('s1.common.famo_member'),
            user_avatar: p.profiles?.avatar_url,
            user_profile_id: p.profiles?.profile_id,
            type: p.type,
            caption: p.caption,
            media_url: p.media_url,
            thumbnail_url: p.thumbnail_url,
            duration_seconds: p.duration_seconds,
            view_count: p.view_count,
            save_count: 0,
            gift_count: 0,
            total_gems_from_gifts: 0,
            is_liked: activeTab === 'liked',
            is_saved: activeTab === 'saved',
            created_at: p.created_at,
          })),
          counts
        );

        if (reset) {
          setPosts(mapped);
          offsetRef.current = currentOffset + postIds.length;
        } else {
          setPosts((prev) => [...prev, ...mapped]);
          offsetRef.current = currentOffset + postIds.length;
        }
        setHasMore(postIds.length === LIMIT);
      } catch (err) {
        console.error('[ProfileCollection] error:', err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [authUserId, activeTab, t]
  );

  useEffect(() => {
    if (!authUserId) return;
    fetchPosts(true);
  }, [activeTab, authUserId, fetchPosts]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
    setPosts([]);
    setHasMore(true);
  };

  const Container = embeddedTab ? React.Fragment : Layout;
  return (
    <Container>
      <div className={embeddedTab ? 'space-y-4' : 'min-h-screen bg-gray-50 pb-20'}>
        {!embeddedTab && (
          <div className="bg-white border-b sticky top-0 z-10 px-4 py-3 flex items-center gap-3 shadow-sm">
            <button
              onClick={() => navigate(-1)}
              className="p-2 hover:bg-gray-100 rounded-full transition"
              aria-label={t('s1.collection.back_aria')}
            >
              <ArrowLeft className="w-5 h-5 text-gray-700" />
            </button>
            <h1 className="text-lg font-bold text-gray-900">{t('s1.collection.title')}</h1>
          </div>
        )}

        <div className={embeddedTab ? 'space-y-4' : 'max-w-lg mx-auto px-4 pt-4 space-y-4'}>
          {!embeddedTab && (
            <div className="flex gap-2 bg-white rounded-2xl p-1.5 shadow-sm border">
              {TAB_DEFS.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.key}
                    onClick={() => handleTabChange(tab.key)}
                    className={cn(
                      'flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium transition',
                      activeTab === tab.key
                        ? tab.key === 'saved'
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-rose-500 text-white shadow-sm'
                        : 'text-gray-500 hover:bg-gray-50'
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    {t(tab.labelKey)}
                  </button>
                );
              })}
            </div>
          )}

          {loading ? (
            <div className="py-16 text-center">
              <Loader2 className="w-8 h-8 animate-spin mx-auto text-indigo-400" />
            </div>
          ) : posts.length === 0 ? (
            <FamoEmptyState
              title={
                activeTab === 'saved'
                  ? t('s1.collection.empty_saved_title')
                  : t('s1.collection.empty_liked_title')
              }
            >
              {activeTab === 'saved'
                ? t('s1.collection.empty_saved_desc')
                : t('s1.collection.empty_liked_desc')}
            </FamoEmptyState>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  currentUserId={user?.id}
                  onUpdate={() => fetchPosts(true)}
                />
              ))}

              {hasMore && (
                <button
                  onClick={() => fetchPosts(false)}
                  disabled={loadingMore}
                  className="w-full py-3 text-sm text-indigo-600 font-medium hover:bg-indigo-50 rounded-xl transition disabled:opacity-50"
                >
                  {loadingMore ? (
                    <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                  ) : (
                    t('s1.collection.load_more')
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Container>
  );
}
