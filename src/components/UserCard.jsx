import PremiumIdText from '@/components/PremiumIdText';
import ProfileIdentityBadges from '@/components/ProfileIdentityBadges';
import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Star } from 'lucide-react';
import { getOnlineStatus } from '@/lib/lastSeenUtils';
import { DEFAULT_AVATAR } from '@/lib/constants';
import { getVipInfo } from '@/utils/vip';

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

export default function UserCard({ profile }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language || 'en';
  const status = getOnlineStatus(profile);
  const vipInfo = getVipInfo(profile);
  const isVip = vipInfo.isVip;
  const ts = profile.last_seen || profile.last_seen_at;

  const presenceLabel = status.isOnline
    ? t('s1.presence.online')
    : ts
      ? t('s1.presence.last_seen_time', { time: formatRelativeAgo(ts, lang) })
      : profile.presence?.online === false
        ? t('s1.presence.offline')
        : t('s1.presence.last_seen_recently');

  return (
    <Link
      to={`/user/${profile.profile_id}`}
      className="block rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-500"
    >
      <motion.div
        className="relative aspect-[3/4] overflow-hidden rounded-2xl shadow-lg group bg-white"
        whileHover={{ scale: 1.03, transition: { duration: 0.2 } }}
      >
        <div className={`relative w-full h-full ${isVip ? 'p-1' : ''}`}>
          {isVip && (
            <div
              data-vip-tier={vipInfo.tier}
              className="famo-vip-frame absolute inset-0 border-4 border-yellow-400 rounded-xl z-10 pointer-events-none opacity-80"
            />
          )}

          <img
            src={profile.avatar_url || DEFAULT_AVATAR}
            onError={(e) => {
              e.target.src = DEFAULT_AVATAR;
            }}
            alt={profile.name}
            className="w-full h-full object-cover bg-gray-200 rounded-xl"
          />
        </div>

        <div className="absolute top-3 left-3 right-3 z-20">
          <ProfileIdentityBadges profile={profile} />
          <PremiumIdText
            number={profile.premium_id}
            expiresAt={profile.premium_expires_at}
            serverNow={profile.premium_server_now}
          />
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 to-transparent z-20">
          <h3 className="text-white text-lg sm:text-xl font-bold flex items-center gap-1">
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              {profile.name}
              {profile.age ? `, ${profile.age}` : ''}
            </span>
            {profile.verified && <Star className="w-4 h-4 text-blue-400 fill-current" />}
            {isVip && (
              <span className="text-sm ms-1" title={t('s1.user_card.vip_user')}>
                👑
              </span>
            )}
          </h3>

          {!status.hidden && (
            <div className="flex items-center gap-1.5 text-xs mt-1">
              <div
                className={`w-2 h-2 rounded-full ${
                  status.isOnline ? 'bg-green-500 border border-white' : 'bg-gray-400'
                }`}
              />
              <span
                className={
                  status.isOnline ? 'text-green-400 font-semibold' : 'text-gray-300'
                }
              >
                {presenceLabel}
              </span>
            </div>
          )}
        </div>
      </motion.div>
    </Link>
  );
}
