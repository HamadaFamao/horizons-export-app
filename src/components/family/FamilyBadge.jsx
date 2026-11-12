import React from 'react';
import { Crown, Home, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { FAMILY_HQ_PATH } from '@/lib/familyHeadquarters';
import './family-identity.css';

export default function FamilyBadge({ name, headquarters = false }) {
  const { i18n } = useTranslation();
  const familyName = name?.trim();
  if (!familyName) return null;
  const ar = i18n.language?.startsWith('ar');
  const Tag = headquarters ? Link : 'span';
  return <Tag
    {...(headquarters ? { to: FAMILY_HQ_PATH, title: ar ? 'ادخل مقر عيلتك' : 'Open your Family Headquarters' } : {})}
    className={`family-identity-badge${headquarters ? ' family-identity-badge--entrance' : ''}`}
    aria-label={headquarters ? `${familyName} · ${ar ? 'مقر العيلة' : 'Family Headquarters'}` : `${ar ? 'العيلة' : 'Family'}: ${familyName}`}>
    <Home size={15} strokeWidth={1.7} aria-hidden="true" />
    <bdi>{familyName}</bdi>
  </Tag>;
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
