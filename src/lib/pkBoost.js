/**
 * Returns the cumulative PK score threshold required to unlock/extend the 20s 2x boost
 * at zero-based step `step`: 5,000 -> 20,000 -> 50,000 -> 100,000 -> 200,000 -> 400,000...
 */
export function pkBoostMilestone(step) {
  const s = Math.max(0, Math.floor(Number(step) || 0));
  if (s === 0) return 5000;
  if (s === 1) return 20000;
  return 50000 * (2 ** Math.min(s - 2, 40));
}

/**
 * Returns the previous milestone threshold for progress calculation inside the current tier.
 */
export function pkPrevMilestone(step) {
  const s = Math.max(0, Math.floor(Number(step) || 0));
  if (s <= 0) return 0;
  if (s === 1) return 5000;
  if (s === 2) return 20000;
  return pkBoostMilestone(s - 1);
}

/**
 * Computes per-side 2x boost status, remaining seconds, remaining points to next milestone,
 * and percentage progress within the current milestone tier.
 */
export function getSideBoostState({ score = 0, boostUntil = null, boostStep = 0, nextTarget = null, now = Date.now() } = {}) {
  const step = Math.max(0, Math.floor(Number(boostStep) || 0));
  const target = Number(nextTarget) > 0 ? Number(nextTarget) : pkBoostMilestone(step);
  const prev = pkPrevMilestone(step);
  const untilMs = boostUntil ? Date.parse(boostUntil) : 0;
  const active = Number.isFinite(untilMs) && untilMs > now;
  const remainingSec = active ? Math.max(1, Math.ceil((untilMs - now) / 1000)) : 0;
  const currentScore = Math.max(0, Number(score) || 0);
  const remainingPoints = Math.max(0, target - currentScore);
  const span = Math.max(1, target - prev);
  const progressPct = Math.max(0, Math.min(100, ((currentScore - prev) / span) * 100));
  return {
    active,
    remainingSec,
    nextTarget: target,
    remainingPoints,
    progressPct,
    step,
  };
}

/**
 * Computes active rapid gift streak ("Combo") per side inside a short sliding time window.
 */
export function computeGiftCombo({ recentGifts = [], now = Date.now(), windowMs = 6000 } = {}) {
  if (!Array.isArray(recentGifts) || !recentGifts.length) return null;
  const counts = { A: 0, B: 0 };
  for (const g of recentGifts) {
    const side = g?.side;
    if (side !== 'A' && side !== 'B') continue;
    const at = Date.parse(g.accepted_at);
    if (!Number.isFinite(at)) continue;
    const age = now - at;
    if (age <= windowMs && age >= -2000) {
      counts[side] += 1;
    }
  }
  if (counts.A < 2 && counts.B < 2) return null;
  if (counts.A === counts.B) return { side: recentGifts[recentGifts.length - 1]?.side || 'A', count: counts.A };
  return counts.A > counts.B ? { side: 'A', count: counts.A } : { side: 'B', count: counts.B };
}

/**
 * Plays a lightweight Web Audio rising chime and subtle haptic buzz when 2x boost activates.
 */
export function playPkBoostSound({ vibrate = (ms) => globalThis.navigator?.vibrate?.(ms) } = {}) {
  try {
    vibrate?.([30, 25, 55]);
  } catch { /* Vibration unsupported */ }
  try {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const base = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, base + idx * 0.085);
      gain.gain.setValueAtTime(0.001, base + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.08, base + idx * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, base + idx * 0.085 + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(base + idx * 0.085);
      osc.stop(base + idx * 0.085 + 0.15);
    });
    setTimeout(() => { void ctx.close().catch(() => {}); }, 600);
  } catch { /* Audio blocked */ }
}
