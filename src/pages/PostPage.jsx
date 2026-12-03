import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import { useAuth } from '@/contexts/AuthContext';
import Layout from '@/components/Layout';
import { loadPostEngagement } from '@/lib/postEngagement';
import { loadPublicIdentity } from '@/lib/publicIdentity';
import {
  getPostById,
  hydrateMissingPostAudio,
  hydrateMissingPostBusinessPages,
  hydrateMissingPostGiftEligibility,
  normalizePost,
} from '@/lib/postsService';
import PostCard from '@/components/PostCard';
import PostSeriesBar from '@/components/posts/PostSeriesBar';

export default function PostPage() {
  const { t } = useTranslation();
  const { postId } = useParams();
  const [searchParams] = useSearchParams();
  const highlightCommentId = searchParams.get('comment') || null;
  const navigate = useNavigate();
  const { user } = useAuth();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorCode, setErrorCode] = useState(null);

  const loadSinglePost = useCallback(async () => {
    if (!postId) return null;

    if (user?.id) {
      const rpcRes = await getPostById(postId);
      if (rpcRes.success && rpcRes.post) {
        let enriched = rpcRes.post;
        try {
          const byId = await loadPublicIdentity(supabase, [enriched.user_id].filter(Boolean));
          const pub = byId.get(enriched.user_id);
          if (pub) {
            const mergedProfile = {
              ...(enriched.profiles || {}),
              ...(enriched.identity || {}),
              ...pub,
            };
            enriched = {
              ...enriched,
              user_name: pub.name || enriched.user_name || t('s1.common.famo_member'),
              user_avatar: pub.avatar_url ?? enriched.user_avatar ?? null,
              user_profile_id: pub.profile_id ?? enriched.user_profile_id ?? null,
              profiles: mergedProfile,
              identity: mergedProfile,
            };
          }
        } catch {
          /* keep RPC author identity */
        }
        return enriched;
      }
      if (
        rpcRes.error === 'not_found' ||
        rpcRes.error === 'blocked' ||
        rpcRes.error === 'forbidden'
      ) {
        throw Object.assign(new Error('unavailable'), { code: 'unavailable' });
      }
    }

    const { data, error: fetchError } = await supabase.rpc('get_shared_content', {
      p_kind: 'post',
      p_id: postId,
    });
    if (fetchError) throw fetchError;
    if (!data?.available) {
      throw Object.assign(new Error('unavailable'), { code: 'unavailable' });
    }

    const [counts, extraRowRes, identityMap] = await Promise.all([
      loadPostEngagement(supabase, [data.id], user?.id),
      supabase
        .from('posts')
        .select(
          'id, business_page_id, activity_type, view_count, filter_preset, text_overlays, trim_start_sec, trim_end_sec, audio_track_id, audio_volume, original_audio, repost_of'
        )
        .eq('id', data.id)
        .maybeSingle(),
      loadPublicIdentity(supabase, [data.user_id].filter(Boolean)).catch(() => new Map()),
    ]);

    const engagement = counts.get(String(data.id));
    if (!engagement) {
      throw Object.assign(new Error('unavailable'), { code: 'unavailable' });
    }

    const extra = extraRowRes?.data || {};
    const pub = identityMap.get(data.user_id) || null;
    const memberFallback = t('s1.common.famo_member');
    const rawCombined = {
      id: data.id,
      user_id: data.user_id,
      user_name: pub?.name || data.user_name || memberFallback,
      user_avatar: pub?.avatar_url ?? data.user_avatar,
      user_profile_id: pub?.profile_id ?? data.user_profile_id,
      profiles: pub || {
        id: data.user_id,
        name: data.user_name || memberFallback,
        avatar_url: data.user_avatar,
        profile_id: data.user_profile_id,
      },
      identity: pub || null,
      type: data.type,
      caption: data.caption,
      media_url: data.media_url,
      thumbnail_url: data.thumbnail_url,
      duration_seconds: data.duration_seconds,
      visibility: data.visibility,
      is_active: data.is_active,
      is_pinned: data.is_pinned,
      created_at: data.created_at,
      view_count: extra.view_count ?? 0,
      filter_preset: extra.filter_preset ?? 'none',
      text_overlays: extra.text_overlays ?? [],
      trim_start_sec: extra.trim_start_sec ?? null,
      trim_end_sec: extra.trim_end_sec ?? null,
      audio_track_id: extra.audio_track_id ?? null,
      audio_volume: extra.audio_volume ?? 1,
      original_audio: extra.original_audio ?? true,
      repost_of: extra.repost_of ?? null,
      business_page_id: extra.business_page_id ?? null,
      activity_type: extra.activity_type ?? null,
      ...engagement,
      save_count: 0,
      gift_count: 0,
      total_gems_from_gifts: 0,
      is_saved: false,
    };

    const normalized = normalizePost(rawCombined);
    await Promise.all([
      hydrateMissingPostAudio([normalized]),
      hydrateMissingPostBusinessPages([normalized]),
      hydrateMissingPostGiftEligibility([normalized]),
    ]);
    return {
      ...rawCombined,
      ...normalized,
      profiles: rawCombined.profiles,
      identity: rawCombined.identity || rawCombined.profiles,
    };
  }, [postId, user?.id, t]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorCode(null);
    setPost(null);

    loadSinglePost()
      .then((loaded) => {
        if (!active) return;
        if (!loaded) {
          setErrorCode('unavailable');
        } else {
          setPost(loaded);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setErrorCode(err?.code === 'unavailable' ? 'unavailable' : 'load_failed');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadSinglePost]);

  const handleRefreshInPlace = async () => {
    try {
      const updated = await loadSinglePost();
      if (updated) setPost(updated);
      else navigate('/');
    } catch {
      navigate('/');
    }
  };

  return (
    <Layout>
      <div className="min-h-screen bg-gray-50 px-4 py-4 pb-20 dark:bg-slate-950">
        <div className="mx-auto max-w-lg">
          <button
            onClick={() => navigate(-1)}
            className="mb-4 inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('s1.post_page.back')}
          </button>

          {loading ? (
            <div className="py-16 text-center">
              <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-400" />
            </div>
          ) : errorCode ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-gray-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              {errorCode === 'unavailable'
                ? t('s1.post_page.unavailable')
                : t('s1.post_page.load_failed')}
            </div>
          ) : (
            <div className="space-y-3">
              <PostSeriesBar
                postId={post.id}
                seriesPreview={post.series}
                isOwner={Boolean(user?.id && post?.user_id && String(user.id) === String(post.user_id))}
                alwaysLoad
                onSelectPost={(targetId) => navigate(`/post/${targetId}`)}
                onSeriesUpdated={handleRefreshInPlace}
                className="rounded-2xl border shadow-sm"
              />
              <PostCard
                post={post}
                currentUserId={user?.id}
                onUpdate={handleRefreshInPlace}
                initialOpenComments={Boolean(highlightCommentId)}
                highlightCommentId={highlightCommentId}
                hideSeriesBar
              />
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
