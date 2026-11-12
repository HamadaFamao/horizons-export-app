import React from 'react';
import { getStaffPresentation } from '@/lib/staffPresentation';

export default function StaffIdentityBadge({profile}) {
  const staff = getStaffPresentation(profile);
  if (!staff) return null;
  return <span className="inline-flex items-center gap-1 rounded-full border border-cyan-600/30 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-800 dark:text-cyan-200"><span aria-hidden="true">🛡️</span>{staff.label}</span>;
}
