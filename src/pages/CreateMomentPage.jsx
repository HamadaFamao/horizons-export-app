import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Helmet } from 'react-helmet';
import { Video } from 'lucide-react';
import AccountStudioDraft from '@/components/studio/AccountStudioDraft';
import { studioReleasePolicy } from '@/lib/audioStudio/releasePolicy.mjs';
import { getComments, getPostById } from '@/lib/postsService';
import './create-moment.css';

export default function CreateMomentPage() {
  const { t, i18n } = useTranslation();
  const isRtl =
    typeof i18n.dir === 'function'
      ? i18n.dir() === 'rtl'
      : /^(ar|ur|fa)\b/i.test(i18n.language || '');
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const release = studioReleasePolicy(import.meta.env);
  const isVisible = import.meta.env?.VITE_STUDIO_RELEASE !== '0';
  const canPublish = import.meta.env?.VITE_STUDIO_PUBLISH !== '0' && !release.review;

  const mode = searchParams.get('mode') === 'story' ? 'story' : 'moment';
  const defaultOpenAi = searchParams.get('ai') === '1';
  const initialAiPrompt = searchParams.get('prompt') || location.state?.initialAiPrompt || '';
  const initialAiVideo = location.state?.aiGeneratedVideo || null;
  const businessPageId = searchParams.get('page') || location.state?.businessPageId || null;
  const initialAudioTrackId = searchParams.get('audio') || location.state?.audioTrackId || null;
  const initialTemplateId = searchParams.get('template') || location.state?.templateId || null;

  const commentOnPostParam = searchParams.get('commentOnPost');
  const replyPostParam = searchParams.get('replyPost');
  const replyCommentParam = searchParams.get('replyComment');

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
    if (!postId) {
      setSourceVideoPost(null);
      return;
    }
    let alive = true;
    getPostById(postId).then((res) => {
      if (alive && res?.success && res.post) {
        setSourceVideoPost(res.post);
      }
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
    if (!postId || !commentId) {
      setReplyToComment(null);
      return;
    }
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

  const handleModeChange = useCallback(
    (nextMode) => {
      const next = new URLSearchParams(searchParams);
      if (nextMode === 'story') {
        next.set('mode', 'story');
      } else {
        next.delete('mode');
      }
      next.delete('ai');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const newPostParams = new URLSearchParams();
  newPostParams.set('type', 'video');
  if (commentOnPostParam) newPostParams.set('commentOnPost', commentOnPostParam);
  if (replyPostParam) newPostParams.set('replyPost', replyPostParam);
  if (replyCommentParam) newPostParams.set('replyComment', replyCommentParam);
  const newPostUrl = `/new-post?${newPostParams.toString()}`;

  return (
    <main className="create-moment-page" dir={isRtl ? 'rtl' : 'ltr'}>
      <Helmet>
        <title>
          {mode === 'story'
            ? t('studio_ai.moment_page.title_story')
            : t('studio_ai.moment_page.title_moment')}
        </title>
      </Helmet>
      <header className="moment-page-header">
        <Link to={businessPageId ? `/business/${businessPageId}` : '/profile'}>
          {businessPageId
            ? t('phase6.moments.back_to_business_page', { defaultValue: '← Back to Business Page' })
            : t('studio_ai.moment_page.back_profile')}
        </Link>
        <Link to="/" aria-label={t('studio_ai.moment_page.home_aria')}>
          <img src="/branding/famo-mark-approved-transparent.png" alt="" />
          <strong>FAMO</strong>
        </Link>
      </header>
      <div className="mb-2 flex justify-end">
        <Link
          to={newPostUrl}
          state={{ sourceVideoPost, replyToComment }}
          className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50/90 px-3 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:bg-indigo-900/70"
        >
          <Video className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {t('studio_ai.moment_page.switch_long_video', {
              defaultValue: 'Switch to Long-Form Video Post',
            })}
          </span>
        </Link>
      </div>
      {isVisible ? (
        <AccountStudioDraft
          mode={mode}
          onModeChange={handleModeChange}
          publishEnabled={canPublish}
          initialAiVideo={initialAiVideo}
          initialAiPrompt={initialAiPrompt}
          defaultOpenAi={defaultOpenAi}
          sourceVideoPost={sourceVideoPost}
          replyToComment={replyToComment}
          defaultBusinessPageId={businessPageId}
          initialAudioTrackId={initialAudioTrackId}
          initialTemplateId={initialTemplateId}
        />
      ) : (
        <p>{t('studio_ai.moment_page.unavailable')}</p>
      )}
    </main>
  );
}
