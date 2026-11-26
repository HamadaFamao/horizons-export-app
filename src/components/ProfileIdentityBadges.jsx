import React, { memo } from 'react';
import LevelBadge from './LevelBadge';
import VipBadge from './VipBadge';
import { getVipInfo } from '@/utils/vip';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import { getStaffPresentation } from '@/lib/staffPresentation';
import StaffIdentityBadge from './StaffIdentityBadge';
import { VerifiedCheckBadge } from '@/components/business/BusinessBadges';

// Uses profile data already loaded by the parent, without fetching or inferring status.
function ProfileIdentityBadges({ profile }) {
  if (!profile) return null;
  const isVerified = Boolean(
    profile.verified && (!profile.verified_until || new Date(profile.verified_until) > new Date())
  );
  if (getStaffPresentation(profile)) {
    return (
      <span className="inline-flex items-center gap-1.5 flex-wrap">
        <StaffIdentityBadge profile={profile} />
        <VerifiedCheckBadge verified={isVerified} size="sm" />
      </span>
    );
  }
  const vip = getVipInfo(profile);
  const xpNum = Number(profile?.xp);
  const levelNum = Number(profile?.level);
  const level =
    (profile?.xp != null && Number.isFinite(xpNum) && xpNum > 0
      ? getLevelFromXp(xpNum)?.currentLevel
      : Number.isFinite(levelNum) && levelNum > 0
        ? levelNum
        : 1) || 1;
  if (!level && !vip.isVip && !isVerified) return null;
  return (
    <div className="inline-flex items-center flex-wrap gap-1.5">
      <VerifiedCheckBadge verified={isVerified} size="sm" />
      {level ? <LevelBadge level={level} size="xs" /> : null}
      {vip.isVip ? <VipBadge tier={vip.tier} compact /> : null}
    </div>
  );
}
export default memo(ProfileIdentityBadges);
