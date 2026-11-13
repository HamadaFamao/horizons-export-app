import { HomeEntranceView } from '@/components/home/HomeEntrance';
import { layoutItems } from '@/lib/visualLayout';
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Compass,
  Mic,
  BookOpen,
  Gamepad2,
  Music,
  Radio,
  Utensils,
  Plane,
  Sun,
  Smile,
  Trophy,
} from 'lucide-react';
import { HomeShowcaseView } from '@/components/home/ManagedHomeShowcase';
import { CreatorHeroView } from './ManagedCreatorHero';
import { VisualLocationView } from './DisplayLocation';
import { creatorStudios } from '@/lib/creatorStudios';
import '@/pages/creator-studio.css';
import '@/pages/home-experience.css';

const studioIcons = {
  podcast: Mic,
  story: BookOpen,
  gaming: Gamepad2,
  music: Music,
  live: Radio,
  cooking: Utensils,
  travel: Plane,
  daily: Sun,
  funny: Smile,
  competitions: Trophy,
};

export default function VisualManagementPreview({
  location,
  items,
  onSelect,
  mobile = false,
  selectedId,
  exact = false,
}) {
  const { t, i18n } = useTranslation();
  const dir = typeof i18n.dir === 'function' ? i18n.dir() : 'ltr';
  const isRtl = dir === 'rtl';

  const resolvedItems = layoutItems(items).map((item) =>
    mobile
      ? {
          ...item,
          image_url: item.mobile_image_url || item.image_url,
          mobile_image_url: null,
        }
      : item
  );

  if (!resolvedItems.length) {
    return <div className="vm-empty">{t('s1.visual_workspace.empty_preview')}</div>;
  }

  if (location?.key === 'home.entrance' || location?.key === 'home.moments') {
    return (
      <div className="famo-home">
        <div className="home-brand-entrance">
          <HomeEntranceView
            items={location.key === 'home.entrance' ? resolvedItems : []}
            ribbonItems={location.key === 'home.moments' ? resolvedItems : []}
            arabic={isRtl}
            preview
            onSelect={onSelect}
          />
        </div>
      </div>
    );
  }

  if (location?.key === 'home.explore') {
    return (
      <div className={exact ? undefined : 'vm-real-layout'}>
        <HomeShowcaseView
          items={resolvedItems}
          arabic={isRtl}
          selectedId={selectedId}
          onSelect={onSelect}
          preview
        />
      </div>
    );
  }

  const studio = creatorStudios.find((s) => location?.key === `creator.hero.${s.id}`);
  if (studio) {
    return (
      <div
        className={exact ? 'creator-entry--studio' : 'vm-real-layout creator-entry--studio'}
        dir={dir}
        onClickCapture={(event) => {
          if (event.target.closest('a')) event.preventDefault();
          if (onSelect) onSelect(resolvedItems[0].id);
        }}
      >
        <CreatorHeroView
          item={resolvedItems[0]}
          studio={studio}
          Icon={studioIcons[studio.id] || Compass}
        />
      </div>
    );
  }

  return (
    <VisualLocationView
      items={resolvedItems}
      layout={location?.layout}
      preview
      onSelect={onSelect}
    />
  );
}
