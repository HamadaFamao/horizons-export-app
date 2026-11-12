// Per-tab round ledger survives component/observer replacement. It contains no credentials.
const rounds = new Map();
const storageKey = 'famo.pk.final10.v1';
export function pkRoundCues(session, now, storage) {
  if (!session?.id || !Number.isFinite(now)) return [];
  if (!storage) { try { storage = globalThis.sessionStorage; } catch { /* Restricted storage. */ } }
  if (!rounds.has(session.id)) {
    let saved;
    try { saved = JSON.parse(storage?.getItem(storageKey) || '{}')[session.id]; } catch { /* Memory-only if storage is unavailable. */ }
    rounds.set(session.id, saved || { remaining: null, warning: false, haptic: false });
  }
  const entry = rounds.get(session.id), cues = [];
  const remaining = (Date.parse(session.ends_at) - now) / 1000;
  if (session.state === 'battle' && remaining > 0) {
    // A late first mount is not a crossing; never replay an event on reconnect.
    for (const [name, threshold] of [['haptic', 11], ['warning', 10]]) {
      if (!entry[name] && remaining <= threshold) {
        entry[name] = true;
        if (entry.remaining > threshold && remaining > threshold - 1.5) cues.push(name);
      }
    }
  } else if (session.result || ['result', 'cancelled'].includes(session.state)) {
    entry.warning = entry.haptic = true;
  }
  if (Number.isFinite(remaining)) entry.remaining = remaining;
  while (rounds.size > 32) rounds.delete(rounds.keys().next().value);
  try { storage?.setItem(storageKey, JSON.stringify(Object.fromEntries(rounds))); } catch { /* Idempotency remains in memory. */ }
  return cues;
}
