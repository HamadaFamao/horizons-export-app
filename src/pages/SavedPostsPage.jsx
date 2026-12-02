import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Bookmark, Heart, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import PostCard from '@/components/PostCard';
import FamoEmptyState from '@/components/FamoEmptyState';
import { attachPublicIdentity } from '@/lib/publicIdentity';
import { loadPostEngagement, mergePostEngagement } from '@/lib/postEngagement';
import {
  hydrateMissingPostAudio,
  hydrateMissingPostBusinessPages,
  normalizePost,
} from '@/lib/postsService';
import { cn } from '@/lib/utils';

const TAB_DEFS = [
  { key: 'saved', labelKey: 's1.collection.tab_saved', icon: Bookmark },
  { key: 'liked', labelKey: 's1.collection.tab_liked', icon: Heart },
];

const LIMIT = 12;

export default function SavedPostsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [authUserId, setAuthUserId] = useState(user?.id || null);

  useEffect(() => {
    if (user?.id) {
      setAuthUserId(user.id);
      return;
    }
    let alive = true;
    const getAuth = async () => {
      try {
        const {
          data: { user: authUser },
        } = await supabase.auth.getUser();
        if (alive) setAuthUserId(authUser?.id || null);
      } catch {
        if (alive) setAuthUserId(null);
      }
    };
    void getAuth();
    return () => {
      alive = false;
    };
  }, [user?.id]);

  const offsetRef = useRef(0);
  const initialTab = searchParams.get('tab') === 'liked' ? 'liked' : 'saved';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const fetchPosts = useCallback(
    async (reset = false) => {
      if (!authUserId) {
        setLoading(false);
        return;
      }
      if (reset) setLoading(true);
      else setLoadingMore(true);

      try {
        const currentOffset = reset ? 0 : offsetRef.current;
        const sourceTable = activeTab === 'saved' ? 'post_saves' : 'post_likes';

        const { data: linkRows } = await supabase
          .from(sourceTable)
          .select('post_id')
          .eq('user_id', authUserId)
          .order('created_at', { ascending: false })
          .range(currentOffset, currentOffset + LIMIT - 1);

        const postIds = (linkRows || []).map((r) => r.post_id);
        if (postIds.length === 0) {
          if (reset) setPosts([]);
          setHasMore(false);
          return;
        }

        const { data: rawPosts, error } = await supabase
          .from('posts')
          .select(
            `
            id, user_id, business_page_id, type, caption, media_url,
            thumbnail_url, duration_seconds, view_count,
            visibility, is_pinned, repost_of,
            filter_preset, text_overlays, trim_start_sec, trim_end_sec,
            audio_track_id, audio_volume, original_audio,
            is_active, created_at
          `
          )
          .in('id', postIds)
          .eq('is_active', true);

        if (error) throw error;

        const orderIndex = new Map(postIds.map((id, idx) => [String(id), idx]));
        const orderedRaw = [...(rawPosts || [])].sort(
          (a, b) => (orderIndex.get(String(a.id)) ?? 0) - (orderIndex.get(String(b.id)) ?? 0)
        );

        const postsData = await attachPublicIdentity(supabase, orderedRaw);
        const counts = await loadPostEngagement(
          supabase,
          (postsData || []).map((p) => p.id),
          authUserId
        );

        let savedIds = new Set();
        if (activeTab === 'liked' && postsData.length > 0) {
          const { data: savesData } = await supabase
            .from('post_saves')
            .select('post_id')
            .eq('user_id', authUserId)
            .in(
              'post_id',
              postsData.map((p) => p.id)
            );
          savedIds = new Set((savesData || []).map((s) => String(s.post_id)));
        }

        const merged = mergePostEngagement(
          (postsData || []).map((p) => ({
            ...p,
            user_name: p.profiles?.name || t('s1.common.famo_member'),
            user_avatar: p.profiles?.avatar_url || null,
            user_profile_id: p.profiles?.profile_id ?? null,
            identity: p.profiles || null,
            save_count: 0,
            gift_count: 0,
            total_gems_from_gifts: 0,
            is_liked: activeTab === 'liked',
            is_saved: activeTab === 'saved' ? true : savedIds.has(String(p.id)),
          })),
          counts
        );

        const normalized = merged.map((item) => ({
          ...item,
          ...normalizePost(item),
          profiles: item.profiles || item.identity || null,
          identity: item.identity || item.profiles || null,
        }));

        await Promise.all([
          hydrateMissingPostAudio(normalized),
          hydrateMissingPostBusinessPages(normalized),
        ]);

        if (reset) {
          setPosts(normalized);
          offsetRef.current = currentOffset + postIds.length;
        } else {
          setPosts((prev) => {
            const seen = new Set(prev.map((p) => String(p.id)));
            return [...prev, ...normalized.filter((p) => !seen.has(String(p.id)))];
          });
          offsetRef.current = currentOffset + postIds.length;
        }
        setHasMore(postIds.length === LIMIT);
      } catch (err) {
        console.error('[SavedPostsPage] error:', err);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [authUserId, activeTab, t]
  );

  useEffect(() => {
    if (!authUserId) return;
    offsetRef.current = 0;
    void fetchPosts(true);
  }, [activeTab, authUserId, fetchPosts]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
    setPosts([]);
    setHasMore(true);
  };

  return (
    <Layout>
      <div className="min-h-screen bg-gray-50 pb-20">
        <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-white px-4 py-3 shadow-sm">
          <button
            onClick={() => navigate(-1)}
            className="rounded-full p-2 transition hover:bg-gray-100"
            aria-label={t('s1.collection.back_aria')}
          >
            <ArrowLeft className="h-5 w-5 text-gray-700" />
          </button>
          <h1 className="text-lg font-bold text-gray-900">{t('s1.collection.title')}</h1>
        </div>

        <div className="mx-auto max-w-lg space-y-4 px-4 pt-4">
          <div className="flex gap-2 rounded-2xl border bg-white p-1.5 shadow-sm">
            {TAB_DEFS.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  onClick={() => handleTabChange(tab.key)}
                  className={cn(
                    'flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-medium transition',
                    activeTab === tab.key
                      ? tab.key === 'saved'
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'bg-rose-500 text-white shadow-sm'
                      : 'text-gray-500 hover:bg-gray-50'
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="py-16 text-center">
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-400" />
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
                  currentUserId={user?.id || authUserId}
                  onUpdate={() => fetchPosts(true)}
                />
              ))}

              {hasMore && (
                <button
                  onClick={() => fetchPosts(false)}
                  disabled={loadingMore}
                  className="w-full rounded-xl py-3 text-sm font-medium text-indigo-600 transition hover:bg-indigo-50 disabled:opacity-50"
                >
                  {loadingMore ? (
                    <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                  ) : (
                    t('s1.collection.load_more')
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
