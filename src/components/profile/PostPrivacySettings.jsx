import { Eye, MessageCircle, Gift, Repeat2, Bookmark } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getAudiences } from '@/lib/socialIdentityModel';
import {
  POST_PERMISSIONS,
  normalizePostPrivacy,
  postPrivacyEnabled,
  loadPostPrivacy,
  savePostPrivacy,
} from '@/lib/postPrivacy';

const permissionIcons = {
  visibility: Eye,
  comments: MessageCircle,
  gifts: Gift,
  sharing: Repeat2,
  saving: Bookmark,
};

const PERMISSION_KEYS = {
  visibility: 's1.post_privacy.perm_visibility',
  comments: 's1.post_privacy.perm_comments',
  gifts: 's1.post_privacy.perm_gifts',
  sharing: 's1.post_privacy.perm_sharing',
  saving: 's1.post_privacy.perm_saving',
};

const VISIBILITY_LABELS = {
  public: 's1.user_posts.vis_public',
  friends: 's1.user_posts.vis_friends',
  private: 's1.user_posts.vis_private',
};

export default function PostPrivacySettings({ postId, userId, currentVisibility }) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(() => normalizePostPrivacy());
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [noticeCode, setNoticeCode] = useState('');
  const [retry, setRetry] = useState(0);
  const key = `famo:post-privacy-draft:${userId}:${postId}`;

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError('');
    setNoticeCode('');
    (async () => {
      try {
        const value = postPrivacyEnabled
          ? await loadPostPrivacy(postId)
          : JSON.parse(localStorage.getItem(key) || 'null');
        if (!cancelled) setSettings(normalizePostPrivacy(value));
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [postId, key, retry]);

  const save = async () => {
    if (busy || !userId) return;
    setBusy(true);
    setError('');
    setNoticeCode('');
    try {
      if (postPrivacyEnabled) {
        setSettings(await savePostPrivacy(postId, settings));
        setNoticeCode('saved');
      } else {
        localStorage.setItem(key, JSON.stringify(settings));
        setNoticeCode('draft');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const rawVis = currentVisibility || 'public';
  const currentVisLabel = VISIBILITY_LABELS[rawVis] ? t(VISIBILITY_LABELS[rawVis]) : rawVis;
  const audiences = getAudiences();

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        {t('s1.post_privacy.current_visibility')} <strong>{currentVisLabel}</strong>
      </p>
      {!postPrivacyEnabled && (
        <p className="p-3 rounded-xl bg-amber-50 text-amber-900 text-sm" role="status">
          {t('s1.post_privacy.preview_only_notice')}
        </p>
      )}
      <fieldset disabled={busy || !userId || !!error} className="space-y-3">
        <legend className="sr-only">{t('s1.post_privacy.legend')}</legend>
        {POST_PERMISSIONS.map(([id, rawLabel]) => {
          const Icon = permissionIcons[id];
          const permLabel = PERMISSION_KEYS[id] ? t(PERMISSION_KEYS[id]) : rawLabel;
          return (
            <label
              key={id}
              className="grid gap-2 rounded-xl border border-slate-100 p-3 text-sm font-medium"
            >
              <span className="flex items-center gap-2">
                <Icon size={18} aria-hidden="true" />
                {permLabel}
              </span>
              {id === 'gifts' && (
                <span className="text-xs font-normal text-slate-500">
                  {t('s1.post_privacy.gifts_help')}
                </span>
              )}
              <select
                aria-label={t('s1.post_privacy.select_aria', { permission: permLabel })}
                value={settings[id]}
                onChange={(event) => {
                  setSettings((previous) => ({ ...previous, [id]: event.target.value }));
                  setNoticeCode('');
                }}
                className="min-w-0 border rounded-xl p-3 bg-white"
              >
                {audiences.map(([value, text]) => (
                  <option key={value} value={value}>
                    {id === 'gifts' && value === 'nobody'
                      ? t('s1.post_privacy.nobody_gifts_off')
                      : text}
                  </option>
                ))}
              </select>
              {id === 'gifts' && settings.gifts === 'nobody' && (
                <span className="text-xs text-amber-800">
                  {postPrivacyEnabled
                    ? t('s1.post_privacy.gifts_disabled_active')
                    : t('s1.post_privacy.gifts_disabled_draft')}
                </span>
              )}
            </label>
          );
        })}
      </fieldset>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}{' '}
          <button
            onClick={() => setRetry((value) => value + 1)}
            className="underline min-h-[44px]"
          >
            {t('s1.common.retry')}
          </button>
        </p>
      )}
      {noticeCode && (
        <p role="status" className="text-sm text-slate-600">
          {noticeCode === 'saved'
            ? t('s1.post_privacy.notice_saved')
            : t('s1.post_privacy.notice_draft_saved')}
        </p>
      )}
      <button
        disabled={busy || !!error || !userId}
        onClick={save}
        className="social-action w-full"
      >
        {busy
          ? t('s1.post_privacy.loading')
          : postPrivacyEnabled
            ? t('s1.post_privacy.save_btn')
            : t('s1.post_privacy.save_draft_btn')}
      </button>
    </div>
  );
}
