import i18n from '@/i18n';

export const FREE_MIC_COUNT_OPTIONS = Object.freeze([2, 4, 6]);
export const ALLOWED_MIC_COUNT_OPTIONS = Object.freeze([2, 4, 6, 9, 12]);

export const ROOM_MIC_PLANS = Object.freeze({
  9: Object.freeze({
    seats: 9,
    monthlyCoins: 20000,
    yearlyCoins: 180000,
    yearlyFullCoins: 240000,
    yearlyDiscountPct: 25,
    monthlyDays: 30,
    yearlyDays: 365,
  }),
  12: Object.freeze({
    seats: 12,
    monthlyCoins: 30000,
    yearlyCoins: 270000,
    yearlyFullCoins: 360000,
    yearlyDiscountPct: 25,
    monthlyDays: 30,
    yearlyDays: 365,
  }),
});

const pendingMicPlanRequests = new Map();

export function normalizeAllowedMicCount(value, fallback = 6) {
  const num = Number(value);
  return ALLOWED_MIC_COUNT_OPTIONS.includes(num) ? num : fallback;
}

export function getEffectiveRoomMicPlan(room, nowMs = Date.now()) {
  const rawPlanSeats = Number(room?.mic_plan_seats || 6);
  const expiresAt = room?.mic_plan_expires_at || null;
  const expiresMs = expiresAt ? Date.parse(expiresAt) : NaN;
  const isPaidActive =
    rawPlanSeats > 6 &&
    Number.isFinite(expiresMs) &&
    expiresMs > nowMs;

  const planSeats = isPaidActive ? (rawPlanSeats >= 12 ? 12 : 9) : 6;

  return {
    planSeats,
    expiresAt: isPaidActive ? expiresAt : null,
    isPaidActive,
    unlockedSeats: (count) => {
      const c = Number(count);
      if (FREE_MIC_COUNT_OPTIONS.includes(c)) return true;
      if (c === 9) return isPaidActive && planSeats >= 9;
      if (c === 12) return isPaidActive && planSeats >= 12;
      return false;
    },
  };
}

export async function roomMicPlanRequest(actorId, roomId, seats, billingCycle) {
  const normalizedCycle = String(billingCycle || '').toLowerCase() === 'yearly' ? 'yearly' : 'monthly';
  const key = `famo:room-mic-plan:${actorId}:${roomId}`;
  const bytes = new TextEncoder().encode(JSON.stringify([Number(seats), normalizedCycle]));
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');

  let previous = pendingMicPlanRequests.get(key);
  try {
    previous = JSON.parse(sessionStorage.getItem(key)) || previous;
  } catch {
    /* in-memory fallback */
  }

  const request =
    previous?.digest === digest ? previous : { digest, id: crypto.randomUUID() };
  pendingMicPlanRequests.set(key, request);
  try {
    sessionStorage.setItem(key, JSON.stringify(request));
  } catch {
    /* in-memory fallback */
  }

  return {
    id: request.id,
    confirm() {
      if (pendingMicPlanRequests.get(key)?.id === request.id) {
        pendingMicPlanRequests.delete(key);
      }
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

export async function subscribeRoomMicPlan(client, { roomId, seats, billingCycle, actorId }) {
  if (!client || typeof client.rpc !== 'function') {
    throw new Error('mic_plan_client_missing');
  }
  const uid =
    actorId || (await client.auth?.getSession?.())?.data?.session?.user?.id || null;
  if (!uid) {
    throw new Error('not_authenticated');
  }
  const normalizedSeats = Number(seats) === 12 ? 12 : 9;
  const normalizedCycle = String(billingCycle || '').toLowerCase() === 'yearly' ? 'yearly' : 'monthly';

  const req = await roomMicPlanRequest(uid, roomId, normalizedSeats, normalizedCycle);
  const { data, error } = await client.rpc('subscribe_room_mic_plan_secure', {
    p_room_id: roomId,
    p_seats: normalizedSeats,
    p_billing_cycle: normalizedCycle,
    p_request_id: req.id,
  });

  if (error) {
    if (String(error?.message || '').toLowerCase().includes('insufficient_coins')) {
      req.confirm();
    }
    throw error;
  }
  if (!data || data.success === false) {
    if (String(data?.error || '').toLowerCase().includes('insufficient_coins')) {
      req.confirm();
    }
    throw new Error(data?.error || 'mic_plan_subscribe_failed');
  }

  req.confirm();
  return data;
}

export function roomMicPlanError(error, translateFn = null) {
  const tr = typeof translateFn === 'function' ? translateFn : (k, o) => i18n.t(k, o);
  const msg = String(error?.error_code || error?.error || error?.message || error || '').toLowerCase();

  if (msg.includes('insufficient_coins')) {
    return tr('s2.roomModals.micPlans.errInsufficientCoins');
  }
  if (msg.includes('mic_plan_required')) {
    return tr('s2.roomModals.micPlans.errSubscriptionRequired');
  }
  if (msg.includes('invalid_max_mics') || msg.includes('invalid_mic_plan')) {
    return tr('s2.roomModals.micPlans.errInvalidTier');
  }
  if (msg.includes('room_management_required') || msg.includes('not_authorized')) {
    return tr('s2.roomModals.lockErrManagementRequired');
  }
  if (msg.includes('not_authenticated')) {
    return tr('s2.roomModals.lockErrAuthRequired');
  }
  if (msg.includes('request_conflict')) {
    return tr('s2.roomModals.lockErrConflict');
  }
  return tr('s2.roomModals.actionFailed');
}
