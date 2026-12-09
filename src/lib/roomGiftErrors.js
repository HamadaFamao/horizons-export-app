import i18n from '@/i18n';

export const GIFT_RECIPIENT_UNAVAILABLE = 'gift_recipient_unavailable';
export const RECEIVER_NOT_IN_ROOM = 'receiver_not_in_room';
export const CANNOT_GIFT_DEMO_VISITOR = 'cannot_gift_demo_visitor';

// Kept for backwards compatibility; callers should prefer roomGiftErrorMessage(error, t).
export const HOST_UNAVAILABLE_MESSAGE = i18n.t('s2.roomCore.hostUnavailable');

function extractErrorCode(error) {
  return String(
    error?.error_code || error?.error || error?.code || error?.message || error || ''
  ).trim();
}

export function isGiftRecipientUnavailable(error) {
  return [error?.error_code, error?.error, error?.code, error?.message, error].some(
    (value) => value === GIFT_RECIPIENT_UNAVAILABLE
  );
}

export function isReceiverNotInRoomError(error) {
  const code = extractErrorCode(error).toLowerCase();
  return (
    code === RECEIVER_NOT_IN_ROOM ||
    code.includes('receiver_not_in_room') ||
    code.includes('recipient_not_in_room') ||
    code.includes('user_not_in_room')
  );
}

export function isDemoVisitorGiftError(error) {
  const code = extractErrorCode(error).toLowerCase();
  return (
    code === CANNOT_GIFT_DEMO_VISITOR ||
    code.includes('cannot_gift_demo_visitor') ||
    code.includes('demo_visitor')
  );
}

// Only approved user-facing localized messages; never display raw Database errors.
export function roomGiftErrorMessage(error, translateFn = null) {
  const tr = typeof translateFn === 'function' ? translateFn : (key, opts) => i18n.t(key, opts);

  if (isGiftRecipientUnavailable(error)) {
    return tr('s2.roomCore.hostUnavailable');
  }
  if (isDemoVisitorGiftError(error)) {
    return tr('s2.roomCore.giftErrDemoVisitor');
  }
  if (isReceiverNotInRoomError(error)) {
    return tr('s2.roomCore.giftErrRecipientLeft');
  }

  const rawCode = extractErrorCode(error);
  const normalized = rawCode.toLowerCase();

  if (normalized === 'not_authenticated' || normalized.includes('authentication_required')) {
    return tr('s2.roomCore.giftErrSignIn');
  }
  if (normalized === 'cannot_gift_yourself' || normalized.includes('cannot_gift_yourself')) {
    return tr('s2.roomCore.giftErrSelf');
  }
  if (normalized === 'insufficient_coins' || normalized.includes('insufficient_coins')) {
    return tr('s2.roomCore.giftErrCoins');
  }
  if (normalized === 'gift_not_found' || normalized.includes('gift_not_found')) {
    return tr('s2.roomCore.giftErrNotFound');
  }
  if (
    normalized === 'gift_not_available_in_room' ||
    normalized.includes('gift_not_available_in_room')
  ) {
    return tr('s2.liveRoom.giftErrNotAvailableInRoom');
  }
  if (normalized.includes('pk_teammate_gift_blocked')) {
    return String(i18n?.resolvedLanguage || i18n?.language || '').toLowerCase().startsWith('ar')
      ? 'لا يمكنك إرسال هدية لفريقك أثناء PK — يمكنك الإرسال للمنافسين فقط.'
      : 'You can only gift opponents during PK, not your own team.';
  }
  if (normalized.includes('pk_scoring_closed')) {
    return String(i18n?.resolvedLanguage || i18n?.language || '').toLowerCase().startsWith('ar')
      ? 'انتهى وقت احتساب نقاط جولة PK.'
      : 'PK round scoring has closed.';
  }
  if (normalized.includes('vip_only') || normalized.includes('is_vip_only') || normalized.includes('gift_requires_vip')) {
    return tr('s2.roomCore.giftVipOnly');
  }
  if (normalized.includes('gift_requires_bag_item')) {
    return String(i18n?.resolvedLanguage || i18n?.language || '').toLowerCase().startsWith('ar')
      ? 'هذه الهدية من هدايا الحقيبة — يمكنك إرسالها من تبويب «الحقيبة» إذا كنت تمتلكها.'
      : 'This is a Bag gift — send it from your Bag tab if you own it.';
  }
  if (normalized.includes('bag_gift_expired')) {
    return String(i18n?.resolvedLanguage || i18n?.language || '').toLowerCase().startsWith('ar')
      ? 'انتهت صلاحية هذه الهدية في حقيبتك.'
      : 'This bag gift has expired.';
  }
  if (normalized.includes('gift_season_closed')) {
    return String(i18n?.resolvedLanguage || i18n?.language || '').toLowerCase().startsWith('ar')
      ? 'انتهى موسم هذه الهدية حالياً.'
      : 'This seasonal gift is currently closed.';
  }
  if (normalized.includes('gift_not_available')) {
    return String(i18n?.resolvedLanguage || i18n?.language || '').toLowerCase().startsWith('ar')
      ? 'هذه الهدية غير متاحة حالياً.'
      : 'This gift is currently unavailable.';
  }
  if (normalized.includes('exclusive')) {
    return tr('s2.roomCore.giftErrExclusive');
  }
  if (/out of stock|not in bag|bag_empty|bag_item/i.test(rawCode)) {
    return tr('s2.roomCore.giftErrBagEmpty');
  }
  if (normalized.includes('not_enough_coins_need:')) {
    const coins = normalized.split(':')[1] || '';
    return tr('s2.roomCore.notEnoughCoinsNeed', { coins });
  }

  return tr('s2.roomCore.giftErrFailed');
}
