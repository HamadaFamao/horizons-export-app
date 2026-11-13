import i18n from '@/i18n';
import { visualDestination, visualText } from './visualContent.js';
import { layoutItems } from './visualLayout.js';

export const HOME_ENTRANCE_LOCATIONS = [
  {
    key: 'home.entrance',
    get label() {
      return i18n.t('feed_moments.entrance.location_welcome');
    },
    layout: 'hero',
    enabled: true,
  },
  {
    key: 'home.moments',
    get label() {
      return i18n.t('feed_moments.entrance.location_moments');
    },
    layout: 'slides',
    enabled: true,
  },
];

export function homeEntranceCopy(items, arabic = false) {
  const isAr =
    Boolean(arabic) ||
    String(i18n.resolvedLanguage || i18n.language || '').startsWith('ar');
  const item = layoutItems(items || [])[0];
  return {
    id: item?.id,
    title:
      visualText(item, 'title', isAr) ||
      i18n.t('feed_moments.entrance.default_title'),
    description:
      visualText(item, 'description', isAr) ||
      i18n.t('feed_moments.entrance.default_description'),
    kicker:
      visualText(item, 'cta', isAr) ||
      i18n.t('feed_moments.entrance.default_kicker'),
  };
}

export function homeManagedMoments(items, arabic = false) {
  const isAr =
    Boolean(arabic) ||
    String(i18n.resolvedLanguage || i18n.language || '').startsWith('ar');
  return layoutItems(items || []).flatMap((item) => {
    const href = visualDestination(item.destination);
    const title = visualText(item, 'title', isAr);
    return href?.startsWith('/') && title ? [{ id: item.id, title, href }] : [];
  });
}

export async function ensureHomeEntranceLocation(key, request) {
  const space = HOME_ENTRANCE_LOCATIONS.find((item) => item.key === key);
  if (!space) {
    throw new Error(i18n.t('feed_moments.entrance.unknown_location'));
  }
  const catalog = await request('catalog');
  if (catalog.locations.some((item) => item.key === key)) return catalog;
  await request('location.save', {
    key: space.key,
    label: space.label,
    layout: space.layout,
    enabled: space.enabled,
  });
  return request('catalog');
}
