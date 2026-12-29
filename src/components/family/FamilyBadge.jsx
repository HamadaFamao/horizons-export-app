import React from 'react';
import { Briefcase, Crown, Home, Megaphone, Shield, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { FAMILY_HQ_PATH } from '@/lib/familyHeadquarters';
import './family-identity.css';

export default function FamilyBadge({ name, headquarters = false, pendingCount = 0 }) {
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
      {pendingCount > 0 && (
        <span
          className="ms-1 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold shadow-sm animate-pulse"
          aria-label={`${pendingCount} pending`}
        >
          {pendingCount > 99 ? '99+' : pendingCount}
        </span>
      )}
    </Tag>
  );
}

export function FamilyLeaderBadge({ agencyType = 'creator_management' }) {
  const { t, i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');
  const normalized = String(agencyType || 'creator_management').trim().toLowerCase();

  if (normalized === 'ad_agency') {
    return (
      <span className="family-leader-badge family-leader-badge--ad-agent">
        <Megaphone size={13} strokeWidth={1.8} aria-hidden="true" />
        {isAr ? 'وكيل إعلاني' : 'Ads Agent'}
      </span>
    );
  }

  if (normalized === 'hybrid') {
    return (
      <span className="family-leader-badge family-leader-badge--full-service">
        <Sparkles size={13} strokeWidth={1.8} aria-hidden="true" />
        {isAr ? 'مدير وكالة شاملة' : 'Full-Service Agent'}
      </span>
    );
  }

  return (
    <span className="family-leader-badge">
      <Crown size={14} strokeWidth={1.7} aria-hidden="true" />
      {t('s4.familyCore.badge.leader')}
    </span>
  );
}

export function AdAgencyTeamBadge({ agencyName, role = 'designer' }) {
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || 'en')
    .toLowerCase()
    .startsWith('ar');
  const roleLabelMap = {
    designer: isAr ? 'مصمم إعلانات' : 'Ad Designer',
    campaign_manager: isAr ? 'مدير حملات' : 'Campaign Manager',
    account_manager: isAr ? 'مدير حسابات' : 'Account Manager',
    creator_partner: isAr ? 'شريك مبدع' : 'Creator Partner',
  };
  const roleLabel = roleLabelMap[role] || (isAr ? 'فريق إعلانات' : 'Ad Team');
  return (
    <span className="family-leader-badge family-leader-badge--ad-team">
      <Briefcase size={12} strokeWidth={1.8} aria-hidden="true" />
      {agencyName ? (
        <>
          <bdi>{agencyName}</bdi> · {roleLabel}
        </>
      ) : (
        roleLabel
      )}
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
