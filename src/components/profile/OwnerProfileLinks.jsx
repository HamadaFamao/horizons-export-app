import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, User, Heart, MessageCircle, Crown, Mic, Building2, Megaphone } from 'lucide-react';

const KIND_KEYS = {
  friends: 's1.owner_links.friends',
  followers: 's1.owner_links.followers',
  following: 's1.owner_links.following',
};

export default function OwnerProfileLinks({ profileId }) {
  const { t } = useTranslation();

  const links = [
    ...(profileId
      ? ['friends', 'followers', 'following'].map((kind) => ({
          to: `/user/${profileId}/connections/${kind}`,
          label: t(KIND_KEYS[kind]),
          detail: t('s1.owner_links.social_connections'),
          icon: User,
        }))
      : []),
    ...(profileId
      ? [
          {
            to: `/user/${profileId}`,
            label: t('s1.owner_links.public_profile'),
            detail: t('s1.owner_links.social_overview'),
            icon: User,
          },
        ]
      : []),
    {
      to: '/inbox',
      label: t('s1.owner_links.inbox'),
      detail: t('s1.owner_links.conversations'),
      icon: MessageCircle,
    },
    {
      to: '/matches',
      label: t('s1.owner_links.matches'),
      detail: t('s1.owner_links.your_connections'),
      icon: Heart,
    },
    {
      to: '/plans',
      label: t('s1.owner_links.vip_plans'),
      detail: t('s1.owner_links.explore_membership'),
      icon: Crown,
    },
    {
      to: '/rooms',
      label: t('s1.owner_links.rooms_gifts'),
      detail: t('s1.owner_links.gift_bag_detail'),
      icon: Mic,
    },
    {
      to: '/business',
      label: t('phase6.links.business_pages', { defaultValue: 'صفحات الأعمال والشركات' }),
      detail: t('phase6.links.business_pages_desc', { defaultValue: 'أنشئ واجهة مشروعك دون تعديل حسابك' }),
      icon: Building2,
    },
    {
      to: '/ads',
      label: t('phase6.links.ads_center', { defaultValue: 'مركز الإعلانات والترويج' }),
      detail: t('phase6.links.ads_center_desc', { defaultValue: 'روّج منشوراتك وغرفك وكروتك التفاعلية' }),
      icon: Megaphone,
    },
  ];

  return (
    <details className="owner-profile__links">
      <summary>
        {t('s1.owner_links.explore_profile')} <ChevronRight aria-hidden="true" size={16} />
      </summary>
      <nav aria-label={t('s1.owner_links.shortcuts_aria')}>
        {links.map(({ to, label, detail, icon: Icon }) => (
          <Link key={to} to={to}>
            <Icon aria-hidden="true" size={18} />
            <span>
              {label}
              <small>{detail}</small>
            </span>
            <ChevronRight aria-hidden="true" size={14} />
          </Link>
        ))}
      </nav>
    </details>
  );
}
