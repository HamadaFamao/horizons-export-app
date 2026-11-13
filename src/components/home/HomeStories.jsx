import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import MediaViewer from '@/components/MediaViewer';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabaseClient';
import { loadActiveHomeStories, recordFeedImpressions } from '@/lib/homeApi';

export default function HomeStories({ stories = undefined }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [index, setIndex] = useState(null);
  const [fetchedStories, setFetchedStories] = useState([]);

  useEffect(() => {
    if (Array.isArray(stories)) return undefined;
    let active = true;
    loadActiveHomeStories(30).then((rows) => {
      if (active) setFetchedStories(rows);
    });
    return () => {
      active = false;
    };
  }, [stories]);

  const rawStories = Array.isArray(stories) ? stories : fetchedStories;

  const items = useMemo(() => {
    const now = Date.now();
    return rawStories
      .filter(
        (story) =>
          story &&
          story.id &&
          (story.url || story.media_url) &&
          story.name &&
          ['photo', 'video'].includes(story.type) &&
          Date.parse(story.expiresAt) > now
      )
      .slice(0, 30);
  }, [rawStories]);

  // Show the bar whenever user is signed in (for `+ Add Story`) OR active stories exist
  if (!user?.id && items.length === 0) return null;

  const ownerAvatar =
    user?.avatar_url ||
    user?.user_metadata?.avatar_url ||
    '/default-avatar.svg';

  const recordStoryPlay = (story) => {
    const postId = Number(story.postId ?? story.id);
    if (!Number.isInteger(postId) || postId <= 0) return;
    void recordFeedImpressions([postId]);
    if (user?.id) {
      void supabase
        .rpc('increment_post_view_with_cooldown', {
          p_post_id: postId,
          p_user_id: user.id,
        })
        .catch(() => {});
    }
  };

  const viewerItems = items.map((story) => ({
    url: story.url || story.media_url,
    type: story.type,
    title: story.caption || story.title || story.name,
    poster: story.poster || story.thumbnail || undefined,
    creator: story.creator || {
      id: story.user_id,
      name: story.name,
      avatar_url: story.avatar,
      profile_id: story.profile_id,
    },
    onPlay: () => recordStoryPlay(story),
  }));

  return (
    <section
      className="home-stories"
      aria-label={t('feed_moments.stories.aria_label')}
    >
      <div className="items-start [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {user?.id && (
          <button
            type="button"
            onClick={() => navigate('/create-moment?mode=story')}
            aria-label={t('feed_moments.stories.add_story_aria')}
            className="group relative"
          >
            <div className="relative mx-auto h-[58px] w-[58px]">
              <img
                src={ownerAvatar}
                alt=""
                loading="lazy"
                className="h-[58px] w-[58px] rounded-full border-2 border-dashed border-rose-400 object-cover p-[3px] transition group-hover:border-rose-500"
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                    e.currentTarget.src = '/default-avatar.svg';
                  }
                }}
              />
              <i
                aria-hidden="true"
                className="absolute bottom-0 end-0 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-sm"
              >
                <Plus size={12} strokeWidth={3} />
              </i>
            </div>
            <span className="font-semibold text-rose-600">
              {t('feed_moments.stories.add_story')}
            </span>
          </button>
        )}

        {items.map((story, position) => (
          <button
            type="button"
            key={story.id}
            onClick={() => setIndex(position)}
            aria-label={t('feed_moments.stories.story_by', {
              name: story.name,
            })}
            className="group"
          >
            <img
              src={story.thumbnail || story.avatar || '/default-avatar.svg'}
              alt=""
              loading="lazy"
              className="transition group-hover:scale-105"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith('/default-avatar.svg')) {
                  e.currentTarget.src = '/default-avatar.svg';
                }
              }}
            />
            <span>{story.name}</span>
          </button>
        ))}
      </div>
      <MediaViewer
        items={viewerItems}
        index={index}
        onIndexChange={setIndex}
        onClose={() => setIndex(null)}
      />
    </section>
  );
}
