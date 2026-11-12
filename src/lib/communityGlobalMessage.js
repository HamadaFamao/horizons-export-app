const errors = {
  insufficient_coins: 'You need 100 Coins to send a global message.',
  invalid_message: 'Please write a message between 1 and 100 characters.',
  not_authenticated: 'Please sign in again to send your message.',
  room_access_denied: 'This room is no longer available to you.',
  request_conflict: 'This message changed while sending. Please review it and try again.',
  cooldown: 'Please wait five minutes between global messages.',
};

export function communityMessageError(error) {
  const key = error?.error || error?.message || '';
  return errors[key] || 'Your message could not be confirmed. Please check your connection and retry.';
}

// Preserve an uncertain request across retries/remounts in this browsing session.
// Never accept sender or cost from the UI: the RPC owns both.
export function communityMessageRequest(storage, userId, roomId, message, makeId = () => crypto.randomUUID()) {
  const key = `famo:community-message:${userId}`;
  let saved;
  try { saved = JSON.parse(storage?.getItem(key) || 'null'); } catch { /* storage unavailable */ }
  if (saved?.roomId === roomId && saved?.message === message && saved?.requestId) return saved;
  const request = { roomId, message, requestId: makeId() };
  try { storage?.setItem(key, JSON.stringify(request)); } catch { /* caller retains request in memory */ }
  return request;
}
