export function formatCompactTapCount(value) {
  const n = Number(value || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(Math.max(0, Math.floor(n)));
}

export function calculateTapEngagementPoints(taps) {
  const n = Math.max(0, Math.floor(Number(taps || 0)));
  return n >= 1 ? 1 + Math.floor((n - 1) / 100) : 0;
}
