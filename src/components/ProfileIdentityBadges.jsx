import React, { memo } from 'react';
import LevelBadge from './LevelBadge';
import VipBadge from './VipBadge';
import { getVipInfo } from '@/utils/vip';
import { getLevelFromXp } from '@/lib/xpLevelUtils';
import { getStaffPresentation } from '@/lib/staffPresentation';
import StaffIdentityBadge from './StaffIdentityBadge';

// Uses profile data already loaded by the parent, without fetching or inferring status.
function ProfileIdentityBadges({ profile }) {
  if (!profile) return null;
  if (getStaffPresentation(profile)) return <StaffIdentityBadge profile={profile}/>;
  const vip = getVipInfo(profile);
  const level = profile.xp != null ? getLevelFromXp(profile.xp)?.currentLevel : profile.level;
  if (!level && !vip.isVip) return null;
  return <div className="inline-flex items-center flex-wrap gap-2">
    {level ? <LevelBadge level={level} size="xs"/> : null}
    {vip.isVip ? <VipBadge tier={vip.tier} compact/> : null}
  </div>;
}
export default memo(ProfileIdentityBadges);
