import React from 'react';
import { Crown, Home, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { FAMILY_HQ_PATH } from '@/lib/familyHeadquarters';
import './family-identity.css';

export default function FamilyBadge({ name, headquarters = false }) {
  const { t } = useTranslation();
  const familyName = name?.trim();
  if (!familyName) return null;
  const Tag = headquarters ? Link : 'span';
  return (
    <Tag
      {...(headquarters ? { to: FAMILY_HQ_PATH, title: t('s4.familyCore.badge.openHeadquarters') } : {})}
      className={`family-identity-badge${headquarters ? ' family-identity-badge--entrance' : ''}`}
      aria-label={
        headquarters
          ? t('s4.familyCore.badge.headquartersAria', { name: familyName })
          : t('s4.familyCore.badge.familyAria', { name: familyName })
      }
    >
      <Home size={15} strokeWidth={1.7} aria-hidden="true" />
      <bdi>{familyName}</bdi>
    </Tag>
  );
}

export function FamilyLeaderBadge() {
  const { t } = useTranslation();
  return (
    <span className="family-leader-badge">
      <Crown size={14} strokeWidth={1.7} aria-hidden="true" />
      {t('s4.familyCore.badge.leader')}
    </span>
  );
}

export function FamilyBelonging({ name, isLeader = false }) {
  const { t, i18n } = useTranslation();
  if (!name?.trim()) return null;
  const trimmedName = name.trim();
  return (
    <span className="family-belonging" dir={i18n.dir()}>
      {isLeader
        ? t('s4.familyCore.badge.belongingLeaderPrefix')
        : t('s4.familyCore.badge.belongingMemberPrefix')}{' '}
      <bdi>{trimmedName}</bdi>
    </span>
  );
}

export function FamilyModeratorBadge() {
  const { t } = useTranslation();
  return (
    <span className="family-leader-badge family-moderator-badge">
      <Shield size={14} aria-hidden="true" />
      {t('s4.familyCore.badge.moderator')}
    </span>
  );
}
