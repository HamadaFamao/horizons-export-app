export function buildUserReferralUrl(origin, referralCode, path = '/crush') {
  const safeOrigin = String(origin || 'https://getfamo.com').replace(/\/+$/, '');
  const cleanCode = String(referralCode || '').trim().toUpperCase();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!cleanCode) return `${safeOrigin}${normalizedPath}`;
  return `${safeOrigin}${normalizedPath}?ref=${encodeURIComponent(cleanCode)}`;
}

export function calculateReferralCommissionGems(coinsPurchased, ratePct = 5) {
  const coins = Math.max(0, Number(coinsPurchased || 0));
  const rate = Math.max(0, Number(ratePct || 0));
  if (!Number.isFinite(coins) || !Number.isFinite(rate) || coins <= 0 || rate <= 0) return 0;
  return Math.floor((coins * rate) / 100);
}
