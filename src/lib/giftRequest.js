const pending = new Map();
const batches = new Map();
const inFlightBatches = new Map();
const canonicalPayload = payload => JSON.stringify(Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined).sort(([a], [b]) => a.localeCompare(b))));
const hash = async value => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join('');

const operationFor = (name, payload) => ({
  send_gift_secure: 'chat',
  send_profile_gift: 'profile',
  send_post_gift: 'post',
  frontend_send_live_room_gift: 'room',
  send_live_room_gift: 'room',
  send_broadcast_gift: 'broadcast',
  send_live_pk_gift: 'live_pk',
  use_bag_gift: 'bag',
  send_gift: payload.p_gift_type !== undefined ? 'legacy' : 'legacy_id',
})[name];

// Preserve existing {data,error} callers and all gift business rules. A retry after
// an uncertain response retains its operation ID, including a page reload.
export async function giftRequest(client, actorId, name, payload, { scope = '', retain = false } = {}) {
  if (!actorId) actorId = (await client.auth.getSession()).data?.session?.user?.id;
  const operation = operationFor(name, payload);
  if (!actorId || !operation) return { data: null, error: { message: 'Invalid gift request.' } };
  const canonical = canonicalPayload(payload);
  const digest = await hash(`${scope ? `${scope}:` : ''}${operation}:${canonical}`);
  const key = `famo:gift-request:${actorId}:${digest}`;
  let requestId = pending.get(key);
  try { requestId = sessionStorage.getItem(key) || requestId; } catch { /* Memory fallback. */ }
  if (!requestId) requestId = crypto.randomUUID();
  pending.set(key, requestId);
  try { sessionStorage.setItem(key, requestId); } catch { /* Memory fallback. */ }
  const response = await client.rpc('send_gift_request', { p_request_id: requestId, p_operation: operation, p_payload: payload });
  if (response.error || !response.data || !Object.hasOwn(response.data, 'result')) {
    return { ...response, error: response.error || { message: 'Gift delivery could not be confirmed. Please retry.' } };
  }
  const confirm = () => {
    if (pending.get(key) === requestId) pending.delete(key);
    try { if (sessionStorage.getItem(key) === requestId) sessionStorage.removeItem(key); } catch { /* Memory fallback. */ }
  };
  if (!retain) confirm();
  return { ...response, data: response.data.result, replayed: response.data.replayed, confirm };
}

// A multi-recipient send remains one user intent across response loss/partial
// failure. Keep confirmed recipients' IDs until the entire intent is confirmed.
// The server still authorizes and charges each gift; this never restores funds.
export async function giftRequestBatch(client, actorId, name, payloads, { balance, totalCost, onDelivered } = {}) {
  if (!actorId || !payloads.length) throw new Error('Please select a recipient.');
  const key = `famo:gift-batch:${actorId}:${await hash(`${name}:${payloads.map(canonicalPayload).sort().join('|')}`)}`;
  if (inFlightBatches.has(key)) return inFlightBatches.get(key);
  const operation = (async () => {
    let scope = batches.get(key);
    try { scope = sessionStorage.getItem(key) || scope; } catch { /* Memory fallback. */ }
    if (!scope && balance < totalCost) throw new Error(`Not enough coins. Need ${totalCost} coins.`);
    scope ||= crypto.randomUUID();
    batches.set(key, scope);
    try { sessionStorage.setItem(key, scope); } catch { /* Memory fallback. */ }
    const receipts = [];
    for (const payload of payloads) {
      const receipt = await giftRequest(client, actorId, name, payload, { scope, retain: true });
      if (receipt.error || !receipt.data?.success) throw receipt.error || new Error(receipt.data?.error || 'Gift delivery could not be confirmed. Please retry.');
      receipts.push(receipt);
      if (!receipt.replayed) onDelivered?.(payload, receipt.data);
    }
    receipts.forEach(receipt => receipt.confirm());
    if (batches.get(key) === scope) batches.delete(key);
    try { if (sessionStorage.getItem(key) === scope) sessionStorage.removeItem(key); } catch { /* Memory fallback. */ }
    return receipts;
  })();
  inFlightBatches.set(key, operation);
  try { return await operation; } finally { if (inFlightBatches.get(key) === operation) inFlightBatches.delete(key); }
}
