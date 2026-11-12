export const PROFILE_QUALITY_MESSAGE = 'Add a profile photo and display name so people can recognize you before you create or join your Family.';
export const ROOM_COVER_MESSAGE = 'Your room needs a cover image. Adding a cover helps people recognize and join your room.';
export function profileComplete(profile) {
  return Boolean(profile?.name?.trim() && profile?.avatar_url?.trim());
}
export function qualityMode(status, deferred = false) {
  if (!status?.enabled || status.complete) return 'open';
  if (!status.existing) return 'required';
  return deferred ? 'browse' : 'optional';
}
export function qualityError(error, fallback = 'We could not save that yet. Please try again.') {
  const message = error?.message || '';
  if (message.includes('profile_quality_required')) return PROFILE_QUALITY_MESSAGE;
  if (message.includes('room_cover_required')) return ROOM_COVER_MESSAGE;
  return fallback;
}
