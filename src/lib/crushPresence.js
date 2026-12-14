export const ONLINE_WINDOW_MS = 15 * 60 * 1000;

export function formatCrushPresence({
  isOnline = false,
  lastActiveAt = null,
  isAr = true,
  nowMs = Date.now(),
} = {}) {
  const ts = lastActiveAt ? Date.parse(lastActiveAt) : NaN;
  const withinWindow = Number.isFinite(ts) && ts > 0 && nowMs - ts <= ONLINE_WINDOW_MS;
  if (Boolean(isOnline) || withinWindow) {
    return {
      online: true,
      label: isAr ? 'نشط الآن' : 'Active now',
      shortLabel: isAr ? 'أونلاين' : 'Online',
    };
  }

  if (!Number.isFinite(ts) || ts <= 0) return null;

  const diffMs = Math.max(0, nowMs - ts);
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) {
    return {
      online: false,
      label: isAr ? `آخر ظهور منذ ${mins} د` : `Last seen ${mins}m ago`,
      shortLabel: isAr ? `منذ ${mins} د` : `${mins}m ago`,
    };
  }

  const hrs = Math.floor(mins / 60);
  if (hrs < 24) {
    return {
      online: false,
      label: isAr ? `آخر ظهور منذ ${hrs} س` : `Last seen ${hrs}h ago`,
      shortLabel: isAr ? `منذ ${hrs} س` : `${hrs}h ago`,
    };
  }

  const days = Math.floor(hrs / 24);
  if (days < 7) {
    return {
      online: false,
      label: isAr ? `آخر ظهور منذ ${days} ي` : `Last seen ${days}d ago`,
      shortLabel: isAr ? `منذ ${days} ي` : `${days}d ago`,
    };
  }

  return {
    online: false,
    label: isAr ? 'آخر ظهور منذ أكثر من أسبوع' : 'Last seen 1w+ ago',
    shortLabel: isAr ? '+أسبوع' : '1w+',
  };
}
