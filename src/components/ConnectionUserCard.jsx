import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import ProfileIdentity from '@/components/ProfileIdentity';
import CountryDisplay from '@/components/CountryDisplay';
import { profileLocations } from '@/lib/profileLocation';
import { setConnectionFollow } from '@/lib/connections';

function resolveConnectionErrorKey(err) {
  const msg = err?.message || '';
  if (msg.includes('profile_quality_required')) return 's1.connections.err_profile_quality';
  if (msg.includes('auth_required')) return 's1.connections.err_auth_required';
  if (msg.includes('request_unavailable')) return 's1.connections.err_request_unavailable';
  if (msg.includes('unavailable')) return 's1.connections.err_unavailable';
  return 's1.connections.err_generic';
}

export default function ConnectionUserCard({ profile, children, showFollow = true, identity }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [following, setFollowing] = useState(!!profile.is_following);
  const [pending, setPending] = useState(false);
  const [errorKey, setErrorKey] = useState('');
  const lock = useRef(false);

  useEffect(() => {
    setFollowing(!!profile.is_following);
    setErrorKey('');
  }, [profile.id, profile.is_following]);

  const follow = async () => {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setErrorKey('');
    try {
      const data = await setConnectionFollow(profile.id, !following);
      setFollowing(data.following);
    } catch (e) {
      setErrorKey(resolveConnectionErrorKey(e));
    } finally {
      lock.current = false;
      setPending(false);
    }
  };

  const actions = (
    <div className="flex flex-wrap gap-2">
      {showFollow && user?.id !== profile.id && (
        <button
          className="social-action"
          disabled={pending}
          aria-pressed={following}
          onClick={follow}
        >
          {pending
            ? t('s1.connections.updating')
            : following
              ? t('s1.connections.following')
              : t('s1.connections.follow')}
        </button>
      )}
      {children}
    </div>
  );

  return (
    <article className="rounded-2xl border border-slate-100 bg-white p-4 min-w-0">
      {identity ? (
        <>
          {identity}
          {actions}
        </>
      ) : (
        <ProfileIdentity profile={profile} compact>
          {actions}
        </ProfileIdentity>
      )}
      <div className="mt-2 flex flex-wrap gap-3 items-center">
        <CountryDisplay code={profileLocations(profile).living} />
        {profile.creator && (
          <span className="text-xs rounded-full bg-violet-50 text-violet-700 px-2 py-1">
            {t('s1.connections.creator')}
          </span>
        )}
        {profile.is_friend && (
          <span className="text-xs text-emerald-700">{t('s1.connections.friends_badge')}</span>
        )}
      </div>
      {errorKey && (
        <p role="alert" className="text-sm text-rose-600 mt-2">
          {t(errorKey)}
        </p>
      )}
    </article>
  );
}
