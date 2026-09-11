import React from 'react';
import { Crown, Home, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './family-identity.css';

// Identity only. Headquarters navigation remains at the existing entrance.
export default function FamilyBadge({ name }) {
  const { i18n } = useTranslation();
  const familyName = name?.trim();
  if (!familyName) return null;
  return <span className="family-identity-badge" aria-label={`${i18n.language?.startsWith('ar') ? 'العيلة' : 'Family'}: ${familyName}`}>
    <Home size={15} strokeWidth={1.7} aria-hidden="true" />
    <bdi>{familyName}</bdi>
  </span>;
}

export function FamilyLeaderBadge() {
  const { i18n } = useTranslation();
  return <span className="family-leader-badge">
    <Crown size={14} strokeWidth={1.7} aria-hidden="true" />
    {i18n.language?.startsWith('ar') ? 'قائد العيلة' : 'Family Leader'}
  </span>;
}

export function FamilyBelonging({ name, isLeader = false }) {
  const { i18n } = useTranslation();
  const ar = i18n.language?.startsWith('ar');
  if (!name?.trim()) return null;
  return <span className="family-belonging" dir={ar ? 'rtl' : 'ltr'}>
    {isLeader ? (ar ? 'العيلة: ' : 'Family: ') : (ar ? 'عضو في ' : 'Member of ')}<bdi>{name.trim()}</bdi>
  </span>;
}

export function FamilyModeratorBadge() {
  const { i18n } = useTranslation();
  return <span className="family-leader-badge family-moderator-badge"><Shield size={14} aria-hidden="true" />{i18n.language?.startsWith('ar') ? 'مشرف العيلة' : 'Family Moderator'}</span>;
}
