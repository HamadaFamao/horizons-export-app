import i18n from '@/i18n';

export const SOCIAL_KINDS = ['followers', 'following', 'friends', 'mutual'];

function createDynamicPair(id, translationKey, fallback) {
  const pair = [id, ''];
  Object.defineProperty(pair, 1, {
    get: () => i18n.t(translationKey, { defaultValue: fallback }),
    enumerable: true,
    configurable: false,
  });
  return pair;
}

const SECTION_DEFS = [
  ['profile', 's1.privacy.sec_profile', 'Profile visibility'],
  ['posts', 's1.privacy.sec_posts', 'Posts'],
  ['friends', 's1.privacy.sec_friends', 'Friends list'],
  ['followers', 's1.privacy.sec_followers', 'Followers'],
  ['following', 's1.privacy.sec_following', 'Following'],
  ['photos', 's1.privacy.sec_photos', 'Photos'],
  ['videos', 's1.privacy.sec_videos', 'Videos'],
  ['saved', 's1.privacy.sec_saved', 'Saved posts'],
  ['liked', 's1.privacy.sec_liked', 'Liked posts'],
  ['achievements', 's1.privacy.sec_achievements', 'Achievements'],
  ['agency', 's1.privacy.sec_agency', 'Agency'],
  ['family', 's1.privacy.sec_family', 'Family'],
  ['online', 's1.privacy.sec_online', 'Online status'],
  ['last_seen', 's1.privacy.sec_last_seen', 'Last seen'],
  ['level', 's1.privacy.sec_level', 'Level'],
  ['vip', 's1.privacy.sec_vip', 'VIP'],
  ['comments', 's1.privacy.sec_comments', 'Comments'],
  ['gifts', 's1.privacy.sec_gifts', 'Gifts'],
];

const AUDIENCE_DEFS = [
  ['everyone', 's1.privacy.aud_everyone', 'Everyone'],
  ['friends', 's1.privacy.aud_friends', 'Friends only'],
  ['mutual', 's1.privacy.aud_mutual', 'Shared friends'],
  ['nobody', 's1.privacy.aud_nobody', 'Nobody'],
];

const DISCLOSURE_DEFS = [
  ['full', 's1.privacy.disc_full', 'Show section'],
  ['count', 's1.privacy.disc_count', 'Show only total'],
  ['hidden', 's1.privacy.disc_hidden', 'Hide completely'],
];

export const PRIVACY_SECTIONS = SECTION_DEFS.map(([id, key, fb]) => createDynamicPair(id, key, fb));
export const AUDIENCES = AUDIENCE_DEFS.map(([id, key, fb]) => createDynamicPair(id, key, fb));
export const DISCLOSURES = DISCLOSURE_DEFS.map(([id, key, fb]) => createDynamicPair(id, key, fb));

export function getPrivacySections() {
  return SECTION_DEFS.map(([id, key, fb]) => [id, i18n.t(key, { defaultValue: fb })]);
}

export function getPrivacySectionLabel(sectionKey) {
  if (sectionKey === 'gifts') {
    return i18n.t('s1.privacy.sec_gift_history', { defaultValue: 'Gift history' });
  }
  if (sectionKey === 'comments') {
    return i18n.t('s1.privacy.sec_comment_history', { defaultValue: 'Comment history' });
  }
  const found = SECTION_DEFS.find(([id]) => id === sectionKey);
  return found ? i18n.t(found[1], { defaultValue: found[2] }) : sectionKey;
}

export function getAudiences() {
  return AUDIENCE_DEFS.map(([id, key, fb]) => [id, i18n.t(key, { defaultValue: fb })]);
}

export function getDisclosures() {
  return DISCLOSURE_DEFS.map(([id, key, fb]) => [id, i18n.t(key, { defaultValue: fb })]);
}

export const COUNT_SECTIONS = new Set([
  'friends',
  'followers',
  'following',
  'photos',
  'videos',
  'saved',
  'liked',
  'achievements',
  'posts',
  'comments',
  'gifts',
]);

export const defaultPrivacy = () =>
  Object.fromEntries(
    PRIVACY_SECTIONS.map(([key]) => [
      key,
      { audience: ['saved', 'liked'].includes(key) ? 'nobody' : 'everyone', display: 'full' },
    ])
  );

export function normalizePrivacy(input) {
  const result = defaultPrivacy();
  for (const [key] of PRIVACY_SECTIONS) {
    const value = input?.[key];
    if (AUDIENCES.some(([id]) => id === value?.audience)) result[key].audience = value.audience;
    if (
      DISCLOSURES.some(([id]) => id === value?.display) &&
      (value.display !== 'count' || COUNT_SECTIONS.has(key))
    ) {
      result[key].display = value.display;
    }
  }
  return result;
}

export function friendState(status) {
  if (status === 'accepted' || status === 'friends') return 'friends';
  if (status === 'pending') return 'pending_sent';
  return ['pending_sent', 'pending_received'].includes(status) ? status : 'none';
}

// Present server decisions only. This is not an authorization mechanism.
export function sectionDisplay(access, section) {
  return access?.[section]?.display || 'full';
}
