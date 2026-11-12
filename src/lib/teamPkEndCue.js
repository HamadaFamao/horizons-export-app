const ledgerKey = 'famo.team-pk.end-cue.v1';
const playedInTab = new Set();

// Team PK only. The server clock and round timestamps determine the cue;
// playback never starts, finishes or changes a PK round.
export function createTeamPkEndCue({ createAudio = () => new Audio('/sounds/pk-audio/last-seconds.mp3'), storage, onBlocked = () => {} } = {}) {
  if (!storage) { try { storage = globalThis.sessionStorage; } catch { /* Storage may be restricted. */ } }
  let audio, previous, pending, disposed = false;
  const getAudio = () => {
    if (!audio) { audio = createAudio(); audio.preload = 'auto'; }
    return audio;
  };
  const hasPlayed = key => {
    if (playedInTab.has(key)) return true;
    try { return JSON.parse(storage?.getItem(ledgerKey) || '[]').includes(key); } catch { return false; }
  };
  const remember = key => {
    playedInTab.add(key);
    while (playedInTab.size > 32) playedInTab.delete(playedInTab.values().next().value);
    try {
      const saved = JSON.parse(storage?.getItem(ledgerKey) || '[]');
      storage?.setItem(ledgerKey, JSON.stringify([...new Set([...saved, key])].slice(-32)));
    } catch { /* Per-tab memory still deduplicates. */ }
  };
  const play = () => {
    if (disposed || !pending) return Promise.resolve(false);
    const key = pending.key;
    if (hasPlayed(key)) { pending = null; return Promise.resolve(false); }
    let attempt;
    try { const sound = getAudio(); sound.muted = false; sound.currentTime = 0; attempt = sound.play(); }
    catch { onBlocked(true); return Promise.resolve(false); }
    // Claim before awaiting play, so repeated timer/gesture events cannot overlap.
    remember(key);
    pending = null;
    return Promise.resolve(attempt).then(() => { if (!disposed) onBlocked(false); return true; }, () => {
      // A blocked attempt is still consumed; explicit Enable sound may retry it.
      if (!disposed) { pending = { key }; onBlocked(true); }
      return false;
    });
  };
  return {
    update(snapshot, now) {
      const start = Date.parse(snapshot?.startsAt), end = Date.parse(snapshot?.endsAt);
      if (!snapshot?.pkId || !Number.isFinite(start) || !Number.isFinite(end) || end <= start || !Number.isFinite(now)) return;
      const key = `${snapshot.pkId}:${start}:${end}`;
      if (previous?.key !== key) { previous = { key, remaining: end - now }; pending = null; }
      const remaining = end - now;
      if (!hasPlayed(key) && now >= start && previous.remaining > 0 && remaining <= 10000 && (previous.remaining > 10000 || remaining <= 0)) {
        pending = { key }; void play();
      }
      previous = { key, remaining };
    },
    enableSound() {
      if (disposed) return Promise.resolve(false);
      if (pending) {
        // Explicit gesture retries an autoplay rejection without a second cue later.
        playedInTab.delete(pending.key);
        try { storage?.setItem(ledgerKey, JSON.stringify(JSON.parse(storage?.getItem(ledgerKey) || '[]').filter(key => key !== pending.key))); } catch { /* Memory only. */ }
        return play();
      }
      // Prime this same audio element under the user's gesture for its later cue.
      try {
        const sound = getAudio(); sound.muted = true;
        const attempt = sound.play();
        return Promise.resolve(attempt).then(() => { if (!disposed) { sound.pause(); sound.currentTime = 0; sound.muted = false; onBlocked(false); } return true; }, () => { if (!disposed) onBlocked(true); return false; });
      } catch { onBlocked(true); return Promise.resolve(false); }
    },
    dispose() { disposed = true; pending = null; audio?.pause(); },
  };
}
