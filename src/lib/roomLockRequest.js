const pending = new Map();

// Retain the same operation ID after an uncertain network response. Never store
// the PIN itself, and never clear a pending operation before server confirmation.
export async function roomLockRequest(actorId, roomId, locked, duration, pin) {
  const key = `famo:room-lock:${actorId}:${roomId}`;
  const bytes = new TextEncoder().encode(JSON.stringify([locked, duration, pin]));
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(value => value.toString(16).padStart(2, '0')).join('');
  let previous = pending.get(key);
  try { previous = JSON.parse(sessionStorage.getItem(key)) || previous; } catch { /* in-memory fallback */ }
  const request = previous?.digest === digest ? previous : { digest, id: crypto.randomUUID() };
  pending.set(key, request);
  try { sessionStorage.setItem(key, JSON.stringify(request)); } catch { /* in-memory fallback */ }
  return {
    id: request.id,
    confirm() {
      if (pending.get(key)?.id === request.id) pending.delete(key);
      try {
        if (JSON.parse(sessionStorage.getItem(key))?.id === request.id) sessionStorage.removeItem(key);
      } catch { /* in-memory fallback */ }
    },
  };
}

export function roomLockError(error) {
  const message = String(error?.message || '');
  if (message.includes('insufficient_coins')) return 'Not enough Coins for this room lock plan.';
  if (message.includes('room_management_required')) return 'Only the room owner or an authorized moderator can manage this lock.';
  if (message.includes('active_lock_plan_required')) return 'Choose a room lock plan to continue.';
  if (message.includes('invalid_lock_pin')) return 'Enter a valid 4-digit PIN.';
  return 'The room lock could not be confirmed. Please retry; the same request will not charge twice.';
}
