export const SOCIAL_KINDS = ['followers', 'following', 'friends', 'mutual'];
export const PRIVACY_SECTIONS = [
  ['profile', 'Profile visibility'], ['posts', 'Posts'],
  ['friends', 'Friends list'], ['followers', 'Followers'], ['following', 'Following'],
  ['photos', 'Photos'], ['videos', 'Videos'], ['saved', 'Saved posts'], ['liked', 'Liked posts'],
  ['achievements', 'Achievements'], ['agency', 'Agency'], ['family', 'Family'],
  ['online', 'Online status'], ['last_seen', 'Last seen'], ['level', 'Level'], ['vip', 'VIP'],
  ['comments', 'Comments'], ['gifts', 'Gifts'],
];
export const AUDIENCES = [['everyone', 'Everyone'], ['friends', 'Friends only'], ['mutual', 'Shared friends'], ['nobody', 'Nobody']];
export const DISCLOSURES = [['full', 'Show section'], ['count', 'Show only total'], ['hidden', 'Hide completely']];
export const COUNT_SECTIONS = new Set(['friends','followers','following','photos','videos','saved','liked','achievements','posts','comments','gifts']);
export const defaultPrivacy = () => Object.fromEntries(PRIVACY_SECTIONS.map(([key]) => [key, { audience: ['saved','liked'].includes(key) ? 'nobody' : 'everyone', display: 'full' }]));
export function normalizePrivacy(input) {
  const result = defaultPrivacy();
  for (const [key] of PRIVACY_SECTIONS) {
    const value = input?.[key];
    if (AUDIENCES.some(([id]) => id === value?.audience)) result[key].audience = value.audience;
    if (DISCLOSURES.some(([id]) => id === value?.display) && (value.display !== 'count' || COUNT_SECTIONS.has(key))) result[key].display = value.display;
  }
  return result;
}
export function friendState(status) {
  if (status === 'accepted' || status === 'friends') return 'friends';
  if (status === 'pending') return 'pending_sent';
  return ['pending_sent','pending_received'].includes(status) ? status : 'none';
}
// Present server decisions only. This is not an authorization mechanism.
export function sectionDisplay(access, section) {
  return access?.[section]?.display || 'full';
}
