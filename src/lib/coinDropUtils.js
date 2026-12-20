export const MIN_COIN_DROP_AMOUNT = 1000;
export const MAX_COIN_DROP_AMOUNT = 1000000;
export const COIN_DROP_DURATION_SECONDS = 60;
export const COIN_DROP_AMOUNT_PRESETS = [1000, 2500, 5000, 10000, 25000, 50000];
export const COIN_DROP_SLOTS_PRESETS = [5, 10, 20, 30, 50];

export const COIN_DROP_ASSETS = {
  chest: '/gifts/coin-drop/mr-famo-chest.svg',
  plane: '/gifts/coin-drop/golden-plane.svg',
  eagle: '/gifts/coin-drop/golden-eagle.svg',
  coin: '/gifts/coin-drop/famo-coin.svg',
};

export function resolveCoinDropTier(totalCoins) {
  const amount = Number(totalCoins) || 0;
  if (amount >= 25000) return 'eagle';
  if (amount >= 5000) return 'plane';
  return 'chest';
}

export function getCoinDropTierMeta(tier, isAr = false) {
  const normalized = tier === 'eagle' || tier === 'plane' ? tier : 'chest';
  if (normalized === 'eagle') {
    return {
      id: 'eagle',
      label: isAr ? 'النسر الذهبي الملكي' : 'Royal Golden Eagle',
      subtitle: isAr ? '25,000 عملة فأكثر' : '25,000+ coins',
      badge: isAr ? 'أسطوري 🦅' : 'Legendary 🦅',
      assetUrl: COIN_DROP_ASSETS.eagle,
      gradientClass: 'from-amber-400 via-yellow-300 to-orange-500',
      surfaceClass:
        'border-amber-400/80 bg-gradient-to-r from-amber-950/90 via-yellow-900/80 to-orange-950/90',
      ringClass: 'ring-amber-300/80',
      coinCount: 24,
    };
  }
  if (normalized === 'plane') {
    return {
      id: 'plane',
      label: isAr ? 'الطائرة الذهبية' : 'Golden Plane',
      subtitle: isAr ? '5,000 – 24,999 عملة' : '5,000 – 24,999 coins',
      badge: isAr ? 'فخم ✈️' : 'Deluxe ✈️',
      assetUrl: COIN_DROP_ASSETS.plane,
      gradientClass: 'from-sky-400 via-amber-300 to-yellow-500',
      surfaceClass:
        'border-amber-300/75 bg-gradient-to-r from-slate-900/90 via-amber-950/85 to-slate-900/90',
      ringClass: 'ring-sky-300/70',
      coinCount: 18,
    };
  }
  return {
    id: 'chest',
    label: isAr ? 'مستر فامو وصندوق الكنز' : 'Mr. Famo Treasure Chest',
    subtitle: isAr ? '1,000 – 4,999 عملة' : '1,000 – 4,999 coins',
    badge: isAr ? 'كلاسيكي 🎁' : 'Classic 🎁',
    assetUrl: COIN_DROP_ASSETS.chest,
    gradientClass: 'from-amber-400 via-orange-400 to-yellow-400',
    surfaceClass:
      'border-amber-400/70 bg-gradient-to-r from-amber-950/90 via-orange-950/85 to-amber-950/90',
    ringClass: 'ring-amber-400/70',
    coinCount: 14,
  };
}

export function getCoinDropRemainingSeconds(drop, nowMs = Date.now()) {
  if (!drop || drop.status !== 'active' || !drop.expires_at) return 0;
  const expiresMs = Date.parse(drop.expires_at);
  if (!Number.isFinite(expiresMs)) return 0;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
}

export function isCoinDropActive(drop, nowMs = Date.now()) {
  if (!drop) return false;
  if (drop.status !== 'active') return false;
  if (Number(drop.remaining_coins || 0) <= 0) return false;
  if (Number(drop.claimed_count || 0) >= Number(drop.max_claims || 0)) return false;
  return getCoinDropRemainingSeconds(drop, nowMs) > 0;
}

export function formatDropCountdown(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
