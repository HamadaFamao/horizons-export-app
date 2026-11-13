import useConnectionStats from '@/hooks/useConnectionStats';
import { setConnectionFollow } from '@/lib/connections';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import CountryDisplay from '@/components/CountryDisplay';
import { profileLocations } from '@/lib/profileLocation';
import { Link, useNavigate } from 'react-router-dom';

export default function MediaCreator({ profile, onOpenProfile }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [following, setFollowing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errorState, setErrorState] = useState(null);
  const connection = useConnectionStats(profile.profile_id);

  useEffect(() => {
    setFollowing(connection.stats ? Boolean(connection.stats.is_following) : null);
    setErrorState(connection.error ? { raw: connection.error } : null);
  }, [connection.stats, connection.error]);

  const follow = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    setBusy(true);
    setErrorState(null);
    try {
      const data = await setConnectionFollow(profile.id, !following);
      if (!data?.success) {
        setErrorState({ key: 's1.media_creator.update_follow_error' });
        return;
      }
      setFollowing(Boolean(data.following));
    } catch (e) {
      setErrorState({ raw: e.message });
    } finally {
      setBusy(false);
    }
  };

  const errorText = errorState?.key ? t(errorState.key) : errorState?.raw || '';

  return (
    <div className="famo-media-creator">
      <Link
        className="famo-media-creator-link"
        to={`/user/${profile.profile_id || profile.id}`}
        replace
        onClick={onOpenProfile}
        aria-label={t('s1.media_creator.open_profile_aria', {
          name: profile.name || t('s1.media_creator.creator_fallback'),
        })}
      >
        <img src={profile.avatar_url || '/default-avatar.svg'} alt="" />
        <div>
          <strong>{profile.name || t('s1.common.famo_member')}</strong>
          <CountryDisplay code={profileLocations(profile).living} />
        </div>
      </Link>
      {profile.id && profile.id !== user?.id && (
        <button disabled={busy || (Boolean(user) && following === null)} onClick={follow}>
          {busy
            ? '…'
            : following
              ? t('s1.connections.following')
              : user && following === null
                ? errorText
                  ? t('s1.media_creator.unavailable')
                  : t('s1.media_creator.checking')
                : t('s1.connections.follow')}
        </button>
      )}
      {errorText && <small role="alert">{errorText}</small>}
    </div>
  );
}
