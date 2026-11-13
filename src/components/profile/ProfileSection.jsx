import MediaViewer from '@/components/MediaViewer';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { getProfileSection } from '@/lib/socialIdentity';
import { getPrivacySectionLabel } from '@/lib/socialIdentityModel';
import { supabase } from '@/lib/supabaseClient';
import PostCard from '@/components/PostCard';
import { Loader2 } from 'lucide-react';
import ProfileMediaGrid from './ProfileMediaGrid';

export default function ProfileSection({ profileId, section }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const version = useRef(0);
  const busy = useRef(false);

  const load = async (offset, ticket) => {
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      const data = await getProfileSection(profileId, section, offset);
      if (ticket === version.current) {
        setResult((previous) => ({
          ...data,
          items: offset
            ? [...(previous?.items || []), ...data.items].filter(
                (item, index, all) => all.findIndex((other) => other.id === item.id) === index
              )
            : data.items,
        }));
      }
    } catch (err) {
      if (ticket === version.current) setError(err.message);
    } finally {
      if (ticket === version.current) {
        setLoading(false);
        busy.current = false;
      }
    }
  };

  useEffect(() => {
    setResult(null);
    const ticket = ++version.current;
    load(0, ticket);
    return () => {
      version.current++;
      busy.current = false;
    };
  }, [profileId, section, retry]);

  const recordView = async (id) => {
    if (!user?.id) return;
    try {
      const { error: viewErr } = await supabase.rpc('increment_post_view_with_cooldown', {
        p_post_id: id,
        p_user_id: user.id,
      });
      if (viewErr) console.error('[ProfileSection] view count:', viewErr);
    } catch (err) {
      console.error('[ProfileSection] view count:', err);
    }
  };

  const [mediaIndex, setMediaIndex] = useState(null);
  const [mediaActionHost, setMediaActionHost] = useState(null);
  const playbackBridge = useRef(null);

  const media = (result?.items || [])
    .filter((item) => item.url || item.media_url)
    .map((item) => ({
      id: item.id,
      album_id: item.album_id,
      album_name: item.album_name,
      url: item.url || item.media_url,
      type: item.type || 'photo',
      title: item.caption,
      poster: item.thumbnail_url,
      onPlay: item.type === 'video' ? () => recordView(item.id) : undefined,
    }));

  return (
    <section
      className={section === 'posts' ? 'famo-wall space-y-4' : 'space-y-4'}
      aria-label={getPrivacySectionLabel(section)}
    >
      <MediaViewer
        onActionHost={setMediaActionHost}
        playbackBridge={playbackBridge.current}
        items={media}
        index={mediaIndex}
        onIndexChange={setMediaIndex}
        onClose={() => setMediaIndex(null)}
      />
      {result?.display === 'unavailable' && (
        <div className="social-state">{t('s1.profile_section.awaiting_activation')}</div>
      )}
      {result?.display === 'hidden' && (
        <div className="social-state">{t('s1.profile_section.private')}</div>
      )}
      {result?.display === 'count' && (
        <div className="social-state">
          <strong className="text-3xl block">
            {Number(result.total || 0).toLocaleString(lang)}
          </strong>
          {t('s1.profile_section.only_total_shared')}
        </div>
      )}
      {result?.display === 'full' &&
        (['photos', 'videos'].includes(section) ? (
          <ProfileMediaGrid items={media} />
        ) : (
          result.items.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              mediaActionHost={media[mediaIndex]?.id === post.id ? mediaActionHost : null}
              onOpenMedia={(id, bridge) => {
                playbackBridge.current = bridge;
                setMediaIndex(media.findIndex((item) => item.id === id));
              }}
              currentUserId={user?.id}
              onUpdate={() => setRetry((value) => value + 1)}
            />
          ))
        ))}
      {result?.display === 'full' && !result.items.length && (
        <div className="social-state">{t('s1.profile_section.empty')}</div>
      )}
      {error && (
        <div role="alert" className="social-state">
          {error}
          <button
            className="social-action block mx-auto mt-3"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('s1.common.try_again')}
          </button>
        </div>
      )}
      {loading && (
        <p role="status" className="py-6">
          <Loader2 className="animate-spin mx-auto" />
          <span className="sr-only">{t('s1.profile_section.loading_sr')}</span>
        </p>
      )}
      {result?.has_more && !error && (
        <button
          className="social-action w-full"
          disabled={loading}
          onClick={() => {
            if (!busy.current) load(result.next_offset, version.current);
          }}
        >
          {t('s1.profile_section.load_more')}
        </button>
      )}
    </section>
  );
}
