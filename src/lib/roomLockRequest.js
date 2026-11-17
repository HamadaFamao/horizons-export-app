import i18n from '@/i18n';

const pending = new Map();

export function sanitizeFourDigitPin(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 4);
}

export function isValidFourDigitPin(value) {
  return /^\d{4}$/.test(String(value || ''));
}

export function isRoomActivelyLocked(room, nowMs = Date.now()) {
  if (!room?.is_locked) return false;
  if (!room?.lock_expires_at) return true;
  const expiresMs = Date.parse(room.lock_expires_at);
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

/**
 * Extend from the existing unexpired lock expiry when renewing/extending,
 * preserving remaining paid duration rather than overwriting from `now`.
 */
export function computeExtendedLockExpiry(currentExpiresAt, durationHours, nowMs = Date.now()) {
  const hours = Number(durationHours || 0);
  if (!Number.isFinite(hours) || hours <= 0) return null;
  const currentMs = currentExpiresAt ? Date.parse(currentExpiresAt) : NaN;
  const baseMs = Number.isFinite(currentMs) && currentMs > nowMs ? currentMs : nowMs;
  return new Date(baseMs + hours * 3600 * 1000).toISOString();
}

// Retain the same operation ID after an uncertain network response. Never store
// the PIN itself, and never clear a pending operation before server confirmation.
export async function roomLockRequest(actorId, roomId, locked, duration, pin) {
  const key = `famo:room-lock:${actorId}:${roomId}`;
  const bytes = new TextEncoder().encode(JSON.stringify([locked, duration, pin]));
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('');
  let previous = pending.get(key);
  try {
    previous = JSON.parse(sessionStorage.getItem(key)) || previous;
  } catch {
    /* in-memory fallback */
  }
  const request =
    previous?.digest === digest ? previous : { digest, id: crypto.randomUUID() };
  pending.set(key, request);
  try {
    sessionStorage.setItem(key, JSON.stringify(request));
  } catch {
    /* in-memory fallback */
  }
  return {
    id: request.id,
    confirm() {
      if (pending.get(key)?.id === request.id) pending.delete(key);
      try {
        if (JSON.parse(sessionStorage.getItem(key))?.id === request.id) {
          sessionStorage.removeItem(key);
        }
      } catch {
        /* in-memory fallback */
      }
    },
  };
}

export function roomLockError(error, translateFn = null) {
  const tr = typeof translateFn === 'function' ? translateFn : (key, opts) => i18n.t(key, opts);
  const message = String(
    error?.error_code || error?.error || error?.message || error || ''
  ).toLowerCase();

  if (message.includes('insufficient_coins')) {
    return tr('s2.roomModals.lockErrInsufficientCoins');
  }
  if (
    message.includes('room_management_required') ||
    message.includes('not_authorized') ||
    message.includes('forbidden')
  ) {
    return tr('s2.roomModals.lockErrManagementRequired');
  }
  if (message.includes('active_lock_plan_required')) {
    return tr('s2.roomModals.lockErrActivePlanRequired');
  }
  if (message.includes('invalid_lock_pin')) {
    return tr('s2.roomModals.enterValid4DigitPin');
  }
  if (message.includes('invalid_lock_plan')) {
    return tr('s2.roomModals.lockErrInvalidPlan');
  }
  if (message.includes('room_not_found')) {
    return tr('s2.liveRoom.roomNotFound');
  }
  if (message.includes('not_authenticated') || message.includes('authentication_required')) {
    return tr('s2.roomModals.lockErrAuthRequired');
  }
  if (message.includes('request_conflict')) {
    return tr('s2.roomModals.lockErrRequestConflict');
  }
  return tr('s2.roomModals.lockErrUnconfirmed');
}
