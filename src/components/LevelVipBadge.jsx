import VipBadge from '@/components/VipBadge';
import LevelBadge from '@/components/LevelBadge';
import React from 'react';

/**
 * Compact Level and VIP badge component for visitor profiles
 * Shows level and VIP status in a horizontal row
 */
export default function LevelVipBadge({ level, isVip, vipNumber, vipExpiresAt, className = '' }) {
  if (!level && !isVip) {
    return null;
  }

  // Check if VIP is still active
  const isVipActive = isVip && (!vipExpiresAt || new Date(vipExpiresAt) > new Date());

  return (
    <div className={`flex items-center gap-2 flex-wrap justify-center ${className}`}>
      {/* Level badge */}
      {level && (
        <LevelBadge level={level} size="sm" />
      )}

      {/* VIP badge */}
      {isVipActive && (
        <VipBadge tier={vipNumber} />
      )}
    </div>
  );
}