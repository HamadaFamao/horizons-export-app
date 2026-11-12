// Persist only an opaque retry key and a payload digest, never payout details or tokens.
const prefix = 'famo:withdrawal-intent:v1:';
const inFlight = new Map();
export async function submitWithdrawal(client, { actor, token, payload, isCurrent }, storage = globalThis.sessionStorage) {
  if (!actor || !token || !isCurrent()) return null;
  const storageKey = prefix + actor;
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoded)), x => x.toString(16).padStart(2, '0')).join('');
  if (!isCurrent()) return null;
  let intent;
  try { intent = JSON.parse(storage.getItem(storageKey) || 'null'); }
  catch { throw new Error('Cannot safely recover the withdrawal retry key. Please keep this page open and try again.'); }
  if (intent && (typeof intent.key !== 'string' || intent.digest !== digest)) {
    throw new Error('A previous withdrawal is awaiting confirmation. Retry its unchanged details before starting a different request.');
  }
  if (!intent) {
    intent = { key: crypto.randomUUID(), digest };
    // Fail closed if storage is unavailable; never send an unrecorded retry key.
    storage.setItem(storageKey, JSON.stringify(intent));
  }
  const flightKey = actor + ':' + intent.key;
  let request = inFlight.get(flightKey);
  if (!request) {
    request = (async () => {
      const result = await client.rpc('create_gem_withdrawal_request_once', {
        p_key: intent.key, ...payload,
      }).setHeader('Authorization', 'Bearer ' + token);
      return result;
    })();
    inFlight.set(flightKey, request);
    request.finally(() => { if (inFlight.get(flightKey) === request) inFlight.delete(flightKey); }).catch(() => {});
  }
  try {
    const result = await request;
    if (!isCurrent()) return null;
    // Only the current session may acknowledge the result. A stale response must
    // retain its retry key so returning to that account cannot submit it again.
    if (!result.error && (result.data?.success === true || result.data?.success === false)) {
      if (storage.getItem(storageKey) === JSON.stringify(intent)) storage.removeItem(storageKey);
    }
    return { ...result, isCurrent };
  }
  catch (error) { if (!isCurrent()) return null; throw error; }
}
