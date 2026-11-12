const key = (actor, thread) => `famo:share-send:v1:${actor}:${thread}`;
const pending = new Map();
const sessionStore = () => { try { return globalThis.sessionStorage; } catch { return undefined; } };
export function readShareAttempt(actor, thread, storage = sessionStore()) {
  const name = key(actor, thread);
  try { return JSON.parse(storage?.getItem(name) || 'null') || pending.get(name) || null; }
  catch { return pending.get(name) || null; }
}
export function createShareAttempt(actor, thread, content, text, storage = sessionStore()) {
  const existing = readShareAttempt(actor, thread, storage);
  if (existing) return existing; // An unconfirmed request must be resolved, not silently replaced.
  const attempt = { requestId: crypto.randomUUID(), content, text: text.trim() };
  pending.set(key(actor, thread), attempt);
  try { storage?.setItem(key(actor, thread), JSON.stringify(attempt)); } catch { /* Same-page retries remain protected. */ }
  return attempt;
}
export function clearShareAttempt(actor, thread, storage = sessionStore()) {
  pending.delete(key(actor, thread));
  try { storage?.removeItem(key(actor, thread)); } catch { /* Storage can be unavailable in private browsing. */ }
}

export async function deliverSharedMessage(client, actor, thread, attempt) {
  let failure;
  try {
    const { data, error } = await client.rpc('send_shared_content_message', {
      p_thread_id: thread, p_request_id: attempt.requestId, p_content: attempt.content, p_text: attempt.text,
    });
    if (!error && data?.message?.id) return data.message;
    failure = error;
  } catch (error) { failure = error; }
  // A lost HTTP response is not proof of a failed transaction.
  try {
    const { data } = await client.from('messages').select('*').eq('sender_id', actor)
      .eq('client_request_id', attempt.requestId).eq('thread_id', thread).maybeSingle();
    if (data?.id) return data;
  } catch { /* Retain the same request ID for the next retry. */ }
  const rejected = ['42501', '22023', '23514'].includes(failure?.code);
  const error = new Error(rejected
    ? 'This share could not be sent. Check that this chat is available and try again.'
    : 'Delivery is not confirmed yet. Retry safely — the same share will not be sent twice.');
  error.deliveryUncertain = !rejected;
  throw error;
}
