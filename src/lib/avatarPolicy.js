/**
 * Shared profile avatar & business space default media policy helpers.
 */

export const TEMP_PROFILE_CARTOON_URL = '/defaults/temp-profile-cartoon.svg';
export const DEFAULT_BUSINESS_LOGO_URL = '/defaults/business-space-logo.svg';

const PLACEHOLDER_AVATAR_PATHS = new Set([
  '/defaults/temp-profile-cartoon.svg',
  '/default-avatar.svg',
  '/default-avatar.png',
]);

const PLACEHOLDER_AVATAR_REGEX =
  /(^\/defaults\/|temp-profile-cartoon|default[-_]?avatar|placeholder|ui-avatars|dicebear)/i;

export function isPlaceholderAvatarUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return true;
  const withoutOrigin = raw
    .replace(/^https?:\/\/[^/]+/i, '')
    .split('?')[0]
    .split('#')[0]
    .trim();
  return (
    PLACEHOLDER_AVATAR_PATHS.has(raw) ||
    PLACEHOLDER_AVATAR_PATHS.has(withoutOrigin) ||
    PLACEHOLDER_AVATAR_REGEX.test(withoutOrigin) ||
    PLACEHOLDER_AVATAR_REGEX.test(raw)
  );
}

export function hasRealAvatar(person) {
  if (!person || typeof person !== 'object') return false;
  if (person.avatar_is_placeholder === true) return false;
  return !isPlaceholderAvatarUrl(person.avatar_url);
}

export function profileNeedsRealAvatar(profile) {
  if (!profile) return false;
  if (profile.avatar_is_placeholder === true) return true;
  return isPlaceholderAvatarUrl(profile.avatar_url);
}

export function resolveBusinessLogoUrl(logoUrl) {
  const raw = String(logoUrl || '').trim();
  return raw || DEFAULT_BUSINESS_LOGO_URL;
}
