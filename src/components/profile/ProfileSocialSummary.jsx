import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useConnectionStats from '@/hooks/useConnectionStats';

const KIND_KEYS = {
  friends: 's1.social_summary.friends',
  followers: 's1.social_summary.followers',
  following: 's1.social_summary.following',
};

export default function ProfileSocialSummary({ profileId }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || undefined;
  const { stats, error, refresh } = useConnectionStats(profileId);

  return (
    <section
      aria-label={t('s1.social_summary.aria_label')}
      className="rounded-2xl border border-slate-100 bg-white p-4"
    >
      <div className="grid grid-cols-3 gap-2 text-center">
        {['friends', 'followers', 'following'].map((kind) => (
          <Link
            className="min-h-[44px] rounded-xl focus-visible:ring-2 focus-visible:ring-violet-500"
            key={kind}
            to={`/user/${profileId}/connections/${kind}`}
          >
            <strong className="block text-xl text-slate-800">
              {stats ? Number(stats[kind] || 0).toLocaleString(lang) : '—'}
            </strong>
            <span className="text-[11px] text-slate-500">{t(KIND_KEYS[kind])}</span>
          </Link>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs mt-3">
          {error} <button onClick={refresh}>{t('s1.common.retry')}</button>
        </p>
      )}
    </section>
  );
}
