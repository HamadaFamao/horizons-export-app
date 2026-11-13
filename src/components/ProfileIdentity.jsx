import React, { memo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ProfileIdentityBadges from './ProfileIdentityBadges';
import { getOnlineStatus } from '@/lib/lastSeenUtils';
import { getVipInfo } from '@/utils/vip';
import './profile/social-identity.css';
import { getStaffPresentation } from '@/lib/staffPresentation';

function formatRelativeAgo(timestamp, lang) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.round((date.getTime() - Date.now()) / 1000);
  const absSec = Math.abs(diffSec);
  try {
    const rtf = new Intl.RelativeTimeFormat(lang || 'en', { numeric: 'auto' });
    if (absSec < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
    if (absSec < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
    if (absSec < 604800) return rtf.format(Math.round(diffSec / 86400), 'day');
    return date.toLocaleDateString(lang || undefined, { month: 'short', day: 'numeric' });
  } catch {
    return date.toLocaleDateString(lang || undefined);
  }
}

function ProfileIdentity({
  profile,
  subtitle,
  linked = true,
  compact = false,
  newTab = false,
  children,
}) {
  const { t, i18n } = useTranslation();
  if (!profile) return null;

  const lang = i18n.resolvedLanguage || i18n.language || 'en';
  const status = getOnlineStatus(profile);
  const vip = getStaffPresentation(profile) ? { isVip: false } : getVipInfo(profile);
  const ts = profile.last_seen || profile.last_seen_at;

  const presenceLabel = status.isOnline
    ? t('s1.presence.online_dot')
    : ts
      ? t('s1.presence.last_seen_time', { time: formatRelativeAgo(ts, lang) })
      : profile.presence?.online === false
        ? t('s1.presence.offline')
        : t('s1.presence.last_seen_recently');

  const content = (
    <>
      <span className="relative shrink-0 inline-flex">
        <img
          className="famo-identity-avatar social-identity__avatar"
          data-vip-tier={vip.isVip ? vip.tier : undefined}
          src={profile.avatar_url || '/default-avatar.svg'}
          alt=""
          loading="lazy"
          onError={(event) => {
            if (!event.currentTarget.src.endsWith('/default-avatar.svg')) {
              event.currentTarget.src = '/default-avatar.svg';
            }
          }}
        />
        {(profile.last_seen != null || profile.presence) && !status.hidden && (
          <span
            role="img"
            aria-label={status.isOnline ? t('s1.presence.online') : t('s1.presence.offline')}
            className={`absolute bottom-0 end-0 w-3 h-3 rounded-full border-2 border-white ${
              status.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
            }`}
          />
        )}
      </span>
      <span className="social-identity__body">
        <strong>{profile.name || t('s1.common.famo_member')}</strong>
        <ProfileIdentityBadges profile={profile} />
        {subtitle ? (
          <small>{subtitle}</small>
        ) : (
          !compact && <small>{t('s1.profile_id.label', { value: profile.profile_id })}</small>
        )}
        {(profile.last_seen != null || profile.presence) && !status.hidden && !compact && (
          <small>{presenceLabel}</small>
        )}
      </span>
    </>
  );

  return (
    <div className={`social-identity ${compact ? 'social-identity--compact' : ''}`}>
      {linked && (profile.profile_id || profile.id) ? (
        <Link
          className="social-identity__link"
          target={newTab ? '_blank' : undefined}
          rel={newTab ? 'noopener noreferrer' : undefined}
          to={`/user/${profile.profile_id || profile.id}`}
        >
          {content}
        </Link>
      ) : (
        <div className="social-identity__link">{content}</div>
      )}
      {children && <div className="social-identity__actions">{children}</div>}
    </div>
  );
}

export default memo(ProfileIdentity);
