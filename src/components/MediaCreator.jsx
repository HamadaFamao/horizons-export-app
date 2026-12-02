import useConnectionStats from '@/hooks/useConnectionStats';
import { setConnectionFollow } from '@/lib/connections';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import CountryDisplay from '@/components/CountryDisplay';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';
import { getBusinessPageDetail, toggleFollowBusinessPage } from '@/lib/phase6Service';
import { profileLocations } from '@/lib/profileLocation';
import { Link, useNavigate } from 'react-router-dom';

export default function MediaCreator({ profile, onOpenProfile }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const bp = profile?.business_page || null;
  const isBusiness = Boolean(bp && (bp.id || bp.slug || bp.name));
  const [following, setFollowing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [errorState, setErrorState] = useState(null);
  const connection = useConnectionStats(isBusiness ? null : profile.profile_id);

  useEffect(() => {
    if (isBusiness) return;
    setFollowing(connection.stats ? Boolean(connection.stats.is_following) : null);
    setErrorState(connection.error ? { raw: connection.error } : null);
  }, [isBusiness, connection.stats, connection.error]);

  useEffect(() => {
    if (!isBusiness || !bp?.id) return undefined;
    let active = true;
    getBusinessPageDetail(bp.slug || bp.id)
      .then((res) => {
        if (active && res) setFollowing(Boolean(res.is_following));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isBusiness, bp?.id, bp?.slug]);

  const follow = async () => {
    if (!user) {
      navigate('/auth');
      return;
    }
    setBusy(true);
    setErrorState(null);
    try {
      if (isBusiness && bp?.id) {
        const res = await toggleFollowBusinessPage(bp.id);
        setFollowing(Boolean(res?.following));
      } else {
        const data = await setConnectionFollow(profile.id, !following);
        if (!data?.success) {
          setErrorState({ key: 's1.media_creator.update_follow_error' });
          return;
        }
        setFollowing(Boolean(data.following));
      }
    } catch (e) {
      setErrorState({ raw: e.message });
    } finally {
      setBusy(false);
    }
  };

  const errorText = errorState?.key ? t(errorState.key) : errorState?.raw || '';
  const displayName = isBusiness
    ? bp.name
    : profile.name || t('s1.common.famo_member');
  const displayAvatar = isBusiness
    ? bp.logo_url || profile.avatar_url || '/default-avatar.svg'
    : profile.avatar_url || '/default-avatar.svg';
  const targetUrl = isBusiness
    ? `/business/${bp.slug || bp.id}`
    : `/user/${profile.profile_id || profile.id}`;
  const hideFollowBtn = isBusiness
    ? Boolean(user?.id && bp.owner_user_id && String(bp.owner_user_id) === String(user.id))
    : Boolean(!profile.id || profile.id === user?.id);

  return (
    <div className="famo-media-creator">
      <Link
        className="famo-media-creator-link"
        to={targetUrl}
        replace
        onClick={onOpenProfile}
        aria-label={t('s1.media_creator.open_profile_aria', {
          name: displayName || t('s1.media_creator.creator_fallback'),
        })}
      >
        <img
          src={displayAvatar}
          alt=""
          className={isBusiness ? '!rounded-xl' : undefined}
        />
        <div>
          <strong className="inline-flex items-center gap-1">
            <span>{displayName}</span>
            {isBusiness && <VerifiedCheckBadge verified={Boolean(bp.is_verified)} size="sm" tone="dark" />}
          </strong>
          {!isBusiness && <CountryDisplay code={profileLocations(profile).living} />}
        </div>
      </Link>
      {!hideFollowBtn && (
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
