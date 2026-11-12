export const GIFT_RECIPIENT_UNAVAILABLE = 'gift_recipient_unavailable';
export const HOST_UNAVAILABLE_MESSAGE = "The host is currently unavailable. Gifts can't be delivered right now.";

export function isGiftRecipientUnavailable(error) {
  return [error?.error_code, error?.error, error?.code, error?.message, error].some(value => value === GIFT_RECIPIENT_UNAVAILABLE);
}

// Only approved user-facing messages; never display raw Database errors.
export function roomGiftErrorMessage(error) {
  if (isGiftRecipientUnavailable(error)) return HOST_UNAVAILABLE_MESSAGE;
  const code = error?.error_code || error?.error || error?.message || error;
  return ({
    not_authenticated: 'Please sign in to send a gift.',
    cannot_gift_yourself: 'Please choose another person to receive your gift.',
    insufficient_coins: 'You do not have enough coins for this gift.',
    gift_not_found: 'This gift is currently unavailable. Please choose another gift.',
    gift_not_available_in_room: 'This gift is not available in this room.',
    'Gift not in bag or out of stock': 'You have no more of this gift in your bag.',
  })[code] || 'Your gift could not be delivered. Please try again later.';
}
