import i18n from '@/i18n';
const STATUS_KEYS = {
  pending: 'pending',
  accepted: 'accepted',
  declined: 'declined',
  expired: 'expired',
  cancelled: 'cancelled',
};
export function invitationStatus(item, now = Date.now()) {
  if (item.status === 'revoked') return 'cancelled';
  const status = item.status || 'pending';
  return status === 'pending' && new Date(item.valid_until || item.expires_at).getTime() <= now ? 'expired' : status;
}
export function invitationLabel(status, ar) {
  const key = STATUS_KEYS[status] || 'pending';
  return i18n.t(`s3.collab.invitationStatus.${key}`, ar === true ? { lng: 'ar' } : undefined);
}
export function invitationTime(value, ar) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const locale = ar === true ? 'ar-EG' : (i18n.resolvedLanguage || i18n.language || undefined);
  return date.toLocaleString(locale === 'ar' ? 'ar-EG' : locale, { dateStyle: 'medium', timeStyle: 'short' });
}
