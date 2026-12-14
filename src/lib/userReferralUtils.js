export function buildUserReferralUrl(origin, referralCode, path = '/') {
  const safeOrigin = String(origin || 'https://getfamo.com').replace(/\/+$/, '');
  const cleanCode = String(referralCode || '').trim().toUpperCase();
  const rawPath = String(path || '/').trim();
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (!cleanCode) return `${safeOrigin}${normalizedPath}`;

  try {
    const url = new URL(normalizedPath, safeOrigin);
    url.searchParams.set('ref', cleanCode);
    return url.toString();
  } catch {
    const sep = normalizedPath.includes('?') ? '&' : '?';
    return `${safeOrigin}${normalizedPath}${sep}ref=${encodeURIComponent(cleanCode)}`;
  }
}

export function buildContextReferralOptions({
  currentPath = '/',
  profileId = null,
  crushCardId = null,
  isAr = true,
} = {}) {
  const options = [];
  const seen = new Set();
  const pushOption = (id, label, path) => {
    const clean = String(path || '').trim() || '/';
    if (seen.has(clean)) return;
    seen.add(clean);
    options.push({ id, label, path: clean });
  };

  if (currentPath) {
    pushOption('current', isAr ? 'الصفحة الحالية' : 'Current Page', currentPath);
  }
  if (profileId) {
    pushOption('profile', isAr ? 'ملفي الشخصي' : 'My Profile', `/user/${profileId}`);
  }
  if (crushCardId) {
    pushOption('crush_card', isAr ? 'بطاقتي في نبض فامو' : 'My Famo Pulse Card', `/crush?card=${crushCardId}`);
  } else {
    pushOption('crush', isAr ? 'نبض فامو' : 'Famo Pulse', '/crush');
  }
  pushOption('home', isAr ? 'الرئيسية' : 'Home', '/');
  return options;
}

export function calculateReferralCommissionGems(coinsPurchased, ratePct = 5) {
  const coins = Math.max(0, Number(coinsPurchased || 0));
  const rate = Math.max(0, Number(ratePct || 0));
  if (!Number.isFinite(coins) || !Number.isFinite(rate) || coins <= 0 || rate <= 0) return 0;
  return Math.floor((coins * rate) / 100);
}
