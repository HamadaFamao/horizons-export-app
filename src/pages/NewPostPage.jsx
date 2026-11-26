import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { ArrowLeft, Film, Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import PostUploader from '@/components/PostUploader';
import { getComments, getPostById } from '@/lib/postsService';
import './creator-studio.css';

export default function NewPostPage() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');

  const paramType = searchParams.get('type');
  const defaultType = ['photo', 'video', 'text'].includes(paramType)
    ? paramType
    : 'video';

  const commentOnPostParam = searchParams.get('commentOnPost');
  const replyPostParam = searchParams.get('replyPost');
  const replyCommentParam = searchParams.get('replyComment');

  const momentShortcutParams = new URLSearchParams();
  if (commentOnPostParam) momentShortcutParams.set('commentOnPost', commentOnPostParam);
  if (replyPostParam) momentShortcutParams.set('replyPost', replyPostParam);
  if (replyCommentParam) momentShortcutParams.set('replyComment', replyCommentParam);
  const momentShortcutQuery = momentShortcutParams.toString();
  const momentShortcutUrl = momentShortcutQuery ? `/create-moment?${momentShortcutQuery}` : '/create-moment';
  const storyShortcutParams = new URLSearchParams(momentShortcutParams);
  storyShortcutParams.set('mode', 'story');
  const storyShortcutUrl = `/create-moment?${storyShortcutParams.toString()}`;

  const [sourceVideoPost, setSourceVideoPost] = useState(
    () => location.state?.sourceVideoPost || null
  );
  const [replyToComment, setReplyToComment] = useState(
    () => location.state?.replyToComment || null
  );

  useEffect(() => {
    if (location.state?.sourceVideoPost) {
      setSourceVideoPost(location.state.sourceVideoPost);
      return;
    }
    const postId = Number(commentOnPostParam);
    if (!postId) return;
    let alive = true;
    getPostById(postId).then((res) => {
      if (alive && res?.success && res.post) setSourceVideoPost(res.post);
    });
    return () => {
      alive = false;
    };
  }, [commentOnPostParam, location.state?.sourceVideoPost]);

  useEffect(() => {
    if (location.state?.replyToComment) {
      setReplyToComment(location.state.replyToComment);
      return;
    }
    const postId = Number(replyPostParam);
    const commentId = replyCommentParam ? String(replyCommentParam) : '';
    if (!postId || !commentId) return;
    let alive = true;
    getComments(postId, { limit: 100 }).then((res) => {
      if (!alive || !res?.success) return;
      const flat = [];
      (res.comments || []).forEach((c) => {
        flat.push(c);
        (c.replies || []).forEach((r) => flat.push(r));
      });
      const match = flat.find((c) => String(c.id) === commentId);
      if (match) {
        setReplyToComment({
          postId,
          commentId: String(match.id),
          parentId: match.parentId ? Number(match.parentId) : Number(match.id),
          authorName: match.author?.name || 'User',
          authorAvatar: match.author?.avatar_url || '',
          commentText: match.content || '',
        });
      }
    });
    return () => {
      alive = false;
    };
  }, [replyPostParam, replyCommentParam, location.state?.replyToComment]);

  return (
    <main className="creator-entry quick-post" dir={isRtl ? 'rtl' : 'ltr'}>
      <Helmet>
        <title>{t('studio_ai.new_post.page_title')}</title>
      </Helmet>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link className="creator-back" to="/">
          <ArrowLeft size={18} />
          {t('studio_ai.new_post.back_home')}
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={momentShortcutUrl}
            state={{ sourceVideoPost, replyToComment }}
            className="inline-flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-800 transition hover:bg-purple-100 dark:border-purple-500/40 dark:bg-purple-950/50 dark:text-purple-200 dark:hover:bg-purple-900/60"
          >
            <Film size={14} aria-hidden="true" />
            {t('studio_ai.new_post.create_moment_shortcut')}
          </Link>
          <Link
            to={storyShortcutUrl}
            state={{ sourceVideoPost, replyToComment }}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/60"
          >
            <Sparkles size={14} aria-hidden="true" />
            {t('studio_ai.new_post.create_story_shortcut')}
          </Link>
        </div>
      </div>

      <div className="creator-heading">
        <span>{t('studio_ai.new_post.eyebrow')}</span>
        <h1>{t('studio_ai.new_post.heading')}</h1>
        <p>{t('studio_ai.new_post.subheading')}</p>
      </div>

      {loading ? (
        <p role="status">{t('studio_ai.new_post.account_loading')}</p>
      ) : user ? (
        <PostUploader
          initialType={defaultType}
          defaultOpenCamera={searchParams.get('camera') === '1'}
          defaultOpenAiModal={searchParams.get('ai') === '1'}
          initialAiPrompt={searchParams.get('prompt') || ''}
          sourceVideoPost={sourceVideoPost}
          replyToComment={replyToComment}
          onPostCreated={(created) => {
            const targetId = created?.postId || created?.id;
            if (targetId) {
              navigate(`/post/${targetId}`);
            } else {
              navigate('/');
            }
          }}
        />
      ) : (
        <div className="creator-signin">
          <p>{t('studio_ai.new_post.sign_in_prompt')}</p>
          <Link to="/auth">{t('studio_ai.new_post.sign_in_btn')}</Link>
        </div>
      )}
    </main>
  );
}
