import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Layout from '@/components/Layout';
import PostCard from '@/components/PostCard';
import { useAuth } from '@/contexts/AuthContext';
import { loadHomePosts } from '@/lib/homeApi';
import { hashtagName } from '@/lib/hashtags';

export default function HashtagPage() {
  const { t } = useTranslation();
  const { tag } = useParams();
  const { user } = useAuth();
  let name;
  try {
    name = hashtagName(tag);
  } catch {
    // Invalid hashtag format
  }

  return (
    <Layout>
      {name ? (
        <Results key={name + ':' + (user?.id || 'guest')} name={name} userId={user?.id} />
      ) : (
        <main className="p-6">
          <h1>{t('s1.hashtag.invalid_title')}</h1>
          <Link to="/">{t('s1.hashtag.back_home')}</Link>
        </main>
      )}
    </Layout>
  );
}

function Results({ name, userId }) {
  const { t } = useTranslation();
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [more, setMore] = useState(true);
  const state = useRef({
    active: true,
    busy: false,
    offset: 0,
    before: new Date().toISOString(),
  });

  async function refreshPost(postId) {
    try {
      const result = await loadHomePosts({
        postId,
        userId,
        limit: 1,
      });
      setPosts((old) =>
        old.flatMap((post) => (post.id === postId ? result.posts : post))
      );
    } catch {
      /* ignore transient refresh failure */
    }
  }

  async function next() {
    const s = state.current;
    if (!s.active || s.busy || !more) return;
    s.busy = true;
    setLoading(true);
    setError(false);
    try {
      const result = await loadHomePosts({
        hashtag: name,
        userId,
        offset: s.offset,
        before: s.before,
        limit: 12,
      });
      if (!s.active) return;
      setPosts((old) => [
        ...new Map([...old, ...result.posts].map((p) => [String(p.id), p])).values(),
      ]);
      s.offset += 12;
      setMore(result.hasMore);
    } catch {
      if (s.active) setError(true);
    } finally {
      s.busy = false;
      if (s.active) setLoading(false);
    }
  }

  useEffect(() => {
    const s = state.current;
    s.active = true;
    void next();
    return () => {
      s.active = false;
    };
  }, []);

  return (
    <main className="max-w-2xl mx-auto px-3 py-5 pb-24 text-foreground">
      <Link to="/" className="underline">
        {t('s1.hashtag.home')}
      </Link>
      <h1 className="text-2xl font-bold my-4 break-words">#{name}</h1>
      <p className="text-sm mb-4">{t('s1.hashtag.subtitle')}</p>
      <div className="space-y-4">
        {posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            currentUserId={userId}
            onUpdate={() => refreshPost(post.id)}
          />
        ))}
      </div>
      {loading && (
        <p role="status" className="p-4">
          {t('s1.hashtag.loading')}
        </p>
      )}
      {error ? (
        <div role="alert" className="p-4">
          {t('s1.hashtag.load_error')}{' '}
          <button onClick={next} className="underline">
            {t('s1.common.retry')}
          </button>
        </div>
      ) : (
        !loading &&
        (more ? (
          <button className="border rounded-full px-5 py-3 my-4" onClick={next}>
            {t('s1.hashtag.load_more')}
          </button>
        ) : (
          <p className="p-4">
            {posts.length ? t('s1.hashtag.reached_end') : t('s1.hashtag.empty')}
          </p>
        ))
      )}
    </main>
  );
}
