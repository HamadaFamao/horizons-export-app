export function invitationStatus(item, now = Date.now()) {
  if (item.status === 'revoked') return 'cancelled';
  const status = item.status || 'pending';
  return status === 'pending' && new Date(item.valid_until || item.expires_at).getTime() <= now ? 'expired' : status;
}
export function invitationLabel(status, ar) {
  const labels = {pending: ['Pending', 'في انتظار الرد'], accepted: ['Accepted', 'تم القبول'], declined: ['Declined', 'تم الرفض'], expired: ['Expired', 'انتهت الصلاحية'], cancelled: ['Cancelled', 'تم الإلغاء']};
  return (labels[status] || labels.pending)[ar ? 1 : 0];
}
export function invitationTime(value, ar) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(ar ? 'ar-EG' : undefined, {dateStyle: 'medium', timeStyle: 'short'});
}
