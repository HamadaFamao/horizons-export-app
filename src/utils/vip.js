export function getVipInfo(profile) {
  const now = new Date();

  // Check if profile has required VIP fields
  // We explicitly check is_vip because sometimes we might want to soft-disable VIP without clearing dates
  if (!profile?.is_vip || !profile?.vip_number || !profile?.vip_until) {
    return {
      isVip: false,
      label: null,
      tier: null,
      xpBonusPct: 0,
      expiresLabel: null,
      expiresAt: null,
      remainingDays: null,
    };
  }

  // Parse vip_until timestamp
  const expiresAt = new Date(profile.vip_until);
  
  // Check if date is valid and not in the past
  if (isNaN(expiresAt.getTime()) || expiresAt <= now) {
    return {
      isVip: false,
      label: null,
      tier: null,
      xpBonusPct: 0,
      expiresLabel: null,
      expiresAt: null,
      remainingDays: null,
    };
  }

  // Calculate remaining days
  const msDiff = expiresAt.getTime() - now.getTime();
  const remainingDays = Math.ceil(msDiff / (1000 * 60 * 60 * 24));

  // Get VIP tier label
  let label = "";
  // Ensure tier is a number
  const tier = Number(profile.vip_number);

  switch (tier) {
    case 1:
      label = "Spark Week";
      break;
    case 2:
      label = "VIP Silver";
      break;
    case 3:
      label = "VIP Gold";
      break;
    case 4:
      label = "VIP Platinum";
      break;
    case 5:
      label = "VIP Diamond Elite";
      break;
    default:
      label = tier >= 5 ? "VIP Diamond Elite" : "VIP";
  }

  // Generate expiry label
  let expiresLabel = "";
  if (remainingDays > 1) {
    expiresLabel = `Expires in ${remainingDays} days`;
  } else if (remainingDays === 1) {
    expiresLabel = "Expires in 1 day";
  } else {
    // Should be caught by expiresAt <= now check, but safe fallback
    expiresLabel = "";
  }

  return {
    isVip: true,
    label,
    tier,
    xpBonusPct: getVipXpBonusPct(tier),
    expiresLabel,
    expiresAt,
    remainingDays,
  };
}

export function getVipStyle(vipNumber) {
  // Returns badge and avatar ring classes based on VIP tier
  
  if (!vipNumber || vipNumber === 0) {
    return {
      badgeClassName: null, // Don't show badge
      avatarRingClassName: '', // No ring
    };
  }

  switch (vipNumber) {
    case 1: // Spark Week - Light purple
      return {
        badgeClassName: 'bg-purple-100 text-purple-700',
        avatarRingClassName: 'ring-2 ring-purple-300',
      };

    case 2: // VIP Silver - Silver/Grey
      return {
        badgeClassName: 'bg-slate-100 text-slate-700',
        avatarRingClassName: 'ring-2 ring-slate-400',
      };

    case 3: // VIP Gold - Current gold style (unchanged)
      return {
        badgeClassName: 'bg-yellow-50 text-yellow-700',
        avatarRingClassName: 'ring-4 ring-yellow-400',
      };

    case 4: // VIP Platinum - Gradient
      return {
        badgeClassName: 'bg-gradient-to-r from-purple-500 to-blue-500 text-white',
        avatarRingClassName: 'ring-4 ring-purple-400',
      };

    case 5: // VIP Diamond Elite - Highest Subscription Tier
      return {
        badgeClassName: 'bg-gradient-to-r from-cyan-500 via-indigo-600 to-fuchsia-600 text-white shadow-sm',
        avatarRingClassName: 'ring-4 ring-cyan-400',
      };

    default:
      return {
        badgeClassName: 'bg-yellow-50 text-yellow-700',
        avatarRingClassName: 'ring-4 ring-yellow-400',
      };
  }
}

/**
 * Checks whether a user profile holds the highest subscription tier (`VIP Diamond Elite`, tier 5).
 */
export function isVipDiamondElite(profile) {
  if (!profile) return false;
  const now = new Date();
  const hasUnexpiredVip =
    Boolean(profile.is_vip) &&
    (!profile.vip_until || (!isNaN(new Date(profile.vip_until).getTime()) && new Date(profile.vip_until) > now));

  const tierNum = Number(profile.vip_number) || 0;
  const planSlug = String(profile.plan || profile.subscription_plan || '').toLowerCase();
  const badgeSlug = String(profile.public_badge || '').toLowerCase();

  if (hasUnexpiredVip && (tierNum >= 5 || planSlug.includes('diamond') || badgeSlug.includes('diamond'))) {
    return true;
  }

  return false;
}

export const AI_VIDEO_COIN_PRICE = 300;

export const VIP_XP_BONUS_PCT = {
  0: 0,
  1: 10,
  2: 15,
  3: 25,
  4: 35,
  5: 50,
};

export function getVipXpBonusPct(vipTier) {
  const n = Number(vipTier) || 0;
  if (n <= 0) return 0;
  if (n >= 5) return VIP_XP_BONUS_PCT[5];
  return VIP_XP_BONUS_PCT[Math.floor(n)] ?? 0;
}

export const VIP_AI_MONTHLY_QUOTAS = {
  0: 0,
  1: 2,
  2: 4,
  3: 10,
  4: 25,
  5: -1, // Unlimited
};

/**
 * Checks whether a profile belongs to Staff / Admin / Manager (unrestricted AI access).
 */
export function isStaffOrAdminProfile(profile) {
  if (!profile) return false;
  return Boolean(
    profile.isAdminOrManager ||
      profile.canSeeAdminPanel ||
      profile.isadmin === true ||
      (profile.admin_role && String(profile.admin_role).trim() !== '') ||
      (profile.staff_role && String(profile.staff_role).trim() !== '')
  );
}

/**
 * Returns local fallback entitlement metadata before/alongside RPC `get_ai_video_entitlement()`.
 */
export function getVipAiQuotaInfo(profile, { bypassVipGate = false } = {}) {
  const isStaff = Boolean(bypassVipGate || isStaffOrAdminProfile(profile));
  const vipInfo = getVipInfo(profile);
  const diamond = isVipDiamondElite(profile);
  const tier = diamond ? 5 : vipInfo.isVip ? Number(vipInfo.tier) || 0 : 0;
  const isUnlimited = Boolean(isStaff || tier >= 5);
  const monthlyLimit = isUnlimited ? -1 : VIP_AI_MONTHLY_QUOTAS[tier] ?? 0;
  const walletCoins = Math.max(
    0,
    Number(profile?.coins ?? profile?.wallet_coins ?? profile?.balance ?? 0) || 0
  );

  return {
    isStaff,
    isUnlimited,
    vipTier: tier,
    vipLabel: vipInfo.label || (diamond ? 'VIP Diamond Elite' : null),
    monthlyLimit,
    coinPrice: AI_VIDEO_COIN_PRICE,
    walletCoins,
  };
}
