import React, { memo } from 'react';
import { Link } from 'react-router-dom';
import ProfileIdentityBadges from './ProfileIdentityBadges';
import { getOnlineStatus } from '@/lib/lastSeenUtils';
import { getVipInfo } from '@/utils/vip';
import './profile/social-identity.css';
import { getStaffPresentation } from '@/lib/staffPresentation';

function ProfileIdentity({ profile, subtitle, linked = true, compact = false, newTab = false, children }) {
  if (!profile) return null;
  const status = getOnlineStatus(profile);
  const vip = getStaffPresentation(profile) ? {isVip: false} : getVipInfo(profile);
  const content = <><span className="relative shrink-0 inline-flex"><img className="famo-identity-avatar social-identity__avatar" data-vip-tier={vip.isVip ? vip.tier : undefined}
    src={profile.avatar_url || '/default-avatar.svg'} alt="" loading="lazy"
    onError={event => { if (!event.currentTarget.src.endsWith('/default-avatar.svg')) event.currentTarget.src = '/default-avatar.svg'; }} />
    {(profile.last_seen != null || profile.presence) && !status.hidden && <span role="img" aria-label={status.isOnline ? 'Online' : 'Offline'} className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white ${status.isOnline ? 'bg-emerald-500' : 'bg-slate-300'}`}/>}</span>
    <span className="social-identity__body"><strong>{profile.name || 'Famo member'}</strong><ProfileIdentityBadges profile={profile} />
      {subtitle ? <small>{subtitle}</small> : !compact && <small>ID: {profile.profile_id}</small>}
      {(profile.last_seen != null || profile.presence) && !status.hidden && !compact && <small>{status.isOnline ? '● Online' : status.text}</small>}
    </span></>;
  return <div className={`social-identity ${compact ? 'social-identity--compact' : ''}`}>
    {linked && (profile.profile_id || profile.id) ? <Link className="social-identity__link" target={newTab ? '_blank' : undefined} rel={newTab ? 'noopener noreferrer' : undefined} to={`/user/${profile.profile_id || profile.id}`}>{content}</Link> : <div className="social-identity__link">{content}</div>}
    {children && <div className="social-identity__actions">{children}</div>}
  </div>;
}
export default memo(ProfileIdentity);
