export const MIN_COIN_DROP_AMOUNT = 1000;
export const MAX_COIN_DROP_AMOUNT = 1000000;
export const COIN_DROP_GLOBAL_BANNER_MIN_COINS = 5000;
export const COIN_DROP_DURATION_SECONDS = 60;
export const COIN_DROP_AMOUNT_PRESETS = [1000, 2500, 5000, 10000, 25000, 50000];
export const COIN_DROP_SLOTS_PRESETS = [5, 10, 20, 30, 50];

export const COIN_DROP_TIER_ORDER = ['chest', 'plane', 'eagle'];

export const COIN_DROP_ASSETS = {
  chest: '/gifts/coin-drop/mr-famo-chest.svg',
  plane: '/gifts/coin-drop/golden-plane.svg',
  eagle: '/gifts/coin-drop/golden-eagle.svg',
  coin: '/gifts/coin-drop/famo-coin.svg',
};

export const DEFAULT_COIN_DROP_TIERS = {
  chest: {
    tier: 'chest',
    name_en: 'Mr. Famo Treasure Chest',
    name_ar: 'مستر فامو وصندوق الكنز',
    badge_en: 'Classic 🎁',
    badge_ar: 'كلاسيكي 🎁',
    min_coins: 1000,
    icon_url: COIN_DROP_ASSETS.chest,
    coin_icon_url: COIN_DROP_ASSETS.coin,
    animation_asset_url: '',
    animation_asset_type: '',
    animation_duration_ms: 4800,
    blend_mode: 'screen',
    alpha_layout: 'none',
    sound_key: '',
    coin_count: 14,
    metadata: {},
    is_active: true,
  },
  plane: {
    tier: 'plane',
    name_en: 'Golden Plane',
    name_ar: 'الطائرة الذهبية',
    badge_en: 'Deluxe ✈️',
    badge_ar: 'فخم ✈️',
    min_coins: 5000,
    icon_url: COIN_DROP_ASSETS.plane,
    coin_icon_url: COIN_DROP_ASSETS.coin,
    animation_asset_url: '',
    animation_asset_type: '',
    animation_duration_ms: 5500,
    blend_mode: 'screen',
    alpha_layout: 'none',
    sound_key: '',
    coin_count: 18,
    metadata: {},
    is_active: true,
  },
  eagle: {
    tier: 'eagle',
    name_en: 'Royal Golden Eagle',
    name_ar: 'النسر الذهبي الملكي',
    badge_en: 'Legendary 🦅',
    badge_ar: 'أسطوري 🦅',
    min_coins: 25000,
    icon_url: COIN_DROP_ASSETS.eagle,
    coin_icon_url: COIN_DROP_ASSETS.coin,
    animation_asset_url: '',
    animation_asset_type: '',
    animation_duration_ms: 6500,
    blend_mode: 'screen',
    alpha_layout: 'none',
    sound_key: '',
    coin_count: 24,
    metadata: {},
    is_active: true,
  },
};

export function resolveCoinDropTier(totalCoins) {
  const amount = Number(totalCoins) || 0;
  if (amount >= 25000) return 'eagle';
  if (amount >= 5000) return 'plane';
  return 'chest';
}

export function getCoinDropTierMeta(tier, isAr = false, tierConfigs = null) {
  const normalized = tier === 'eagle' || tier === 'plane' ? tier : 'chest';
  const base = DEFAULT_COIN_DROP_TIERS[normalized];
  const cfg = tierConfigs && typeof tierConfigs === 'object' ? tierConfigs[normalized] : null;

  const animationAssetUrl = String(cfg?.animation_asset_url || '').trim();
  const coinCountRaw = Number(cfg?.coin_count);
  const coinCount = Number.isFinite(coinCountRaw)
    ? Math.max(6, Math.min(40, Math.round(coinCountRaw)))
    : base.coin_count;
  const durationRaw = Number(cfg?.animation_duration_ms);
  const animationDurationMs = Number.isFinite(durationRaw)
    ? Math.max(1500, Math.min(15000, Math.round(durationRaw)))
    : base.animation_duration_ms;

  const defaultLabel = isAr ? base.name_ar : base.name_en;
  const label = isAr
    ? String(cfg?.name_ar || '').trim() || defaultLabel
    : String(cfg?.name_en || '').trim() || defaultLabel;

  const defaultBadge = isAr ? base.badge_ar : base.badge_en;
  const badge = isAr
    ? String(cfg?.badge_ar || '').trim() || defaultBadge
    : String(cfg?.badge_en || '').trim() || defaultBadge;

  const assetUrl = String(cfg?.icon_url || '').trim() || base.icon_url;
  const coinIconUrl = String(cfg?.coin_icon_url || '').trim() || COIN_DROP_ASSETS.coin;
  const blendMode = cfg?.blend_mode === 'normal' ? 'normal' : 'screen';
  const alphaLayout = cfg?.alpha_layout === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none';
  const soundKey = String(cfg?.sound_key || '').trim();
  const animationAssetType = String(cfg?.animation_asset_type || '').trim();

  if (normalized === 'eagle') {
    return {
      id: 'eagle',
      label,
      name_en: String(cfg?.name_en || '').trim() || base.name_en,
      name_ar: String(cfg?.name_ar || '').trim() || base.name_ar,
      subtitle: isAr ? '25,000 عملة فأكثر' : '25,000+ coins',
      badge,
      assetUrl,
      coinIconUrl,
      animationAssetUrl,
      animationAssetType,
      animationDurationMs,
      blendMode,
      alphaLayout,
      soundKey,
      hasCustomAnimation: Boolean(animationAssetUrl),
      gradientClass: 'from-amber-400 via-yellow-300 to-orange-500',
      surfaceClass:
        'border-amber-400/80 bg-gradient-to-r from-amber-950/90 via-yellow-900/80 to-orange-950/90',
      ringClass: 'ring-amber-300/80',
      coinCount,
    };
  }
  if (normalized === 'plane') {
    return {
      id: 'plane',
      label,
      name_en: String(cfg?.name_en || '').trim() || base.name_en,
      name_ar: String(cfg?.name_ar || '').trim() || base.name_ar,
      subtitle: isAr ? '5,000 – 24,999 عملة' : '5,000 – 24,999 coins',
      badge,
      assetUrl,
      coinIconUrl,
      animationAssetUrl,
      animationAssetType,
      animationDurationMs,
      blendMode,
      alphaLayout,
      soundKey,
      hasCustomAnimation: Boolean(animationAssetUrl),
      gradientClass: 'from-sky-400 via-amber-300 to-yellow-500',
      surfaceClass:
        'border-amber-300/75 bg-gradient-to-r from-slate-900/90 via-amber-950/85 to-slate-900/90',
      ringClass: 'ring-sky-300/70',
      coinCount,
    };
  }
  return {
    id: 'chest',
    label,
    name_en: String(cfg?.name_en || '').trim() || base.name_en,
    name_ar: String(cfg?.name_ar || '').trim() || base.name_ar,
    subtitle: isAr ? '1,000 – 4,999 عملة' : '1,000 – 4,999 coins',
    badge,
    assetUrl,
    coinIconUrl,
    animationAssetUrl,
    animationAssetType,
    animationDurationMs,
    blendMode,
    alphaLayout,
    soundKey,
    hasCustomAnimation: Boolean(animationAssetUrl),
    gradientClass: 'from-amber-400 via-orange-400 to-yellow-400',
    surfaceClass:
      'border-amber-400/70 bg-gradient-to-r from-amber-950/90 via-orange-950/85 to-amber-950/90',
    ringClass: 'ring-amber-400/70',
    coinCount,
  };
}

export function buildCoinDropGiftPresentation(tierMeta, drop = null) {
  if (!tierMeta) return null;
  const id = drop?.id ? `coin-drop-${drop.id}` : `coin-drop-preview-${tierMeta.id}`;
  const soundKey = tierMeta.soundKey || '';
  return {
    id,
    code: `COIN_DROP_${String(tierMeta.id || 'chest').toUpperCase()}`,
    name: tierMeta.label || tierMeta.name_en || 'Coin Drop',
    name_en: tierMeta.name_en || tierMeta.label || 'Coin Drop',
    name_ar: tierMeta.name_ar || tierMeta.label || 'مطر العملات',
    icon_url: tierMeta.assetUrl || COIN_DROP_ASSETS.chest,
    animation_asset_url: tierMeta.animationAssetUrl || tierMeta.assetUrl || '',
    animation_asset_type: tierMeta.animationAssetType || '',
    animation_type: 'fullscreen',
    effect_level: 'large',
    animation_duration_ms: tierMeta.animationDurationMs || 5500,
    sound_key: soundKey,
    metadata: {
      presentation: {
        blend_mode: tierMeta.blendMode === 'normal' ? 'normal' : 'screen',
        alpha_layout: tierMeta.alphaLayout === 'sbs_rgb_alpha' ? 'sbs_rgb_alpha' : 'none',
      },
      ...(soundKey ? { sound_url: soundKey } : {}),
    },
  };
}

export function parseSafeTimestampMs(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (!value) return null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

export function computeServerClockOffsetMs(serverNowIso, clientNowMs = Date.now()) {
  const serverMs = parseSafeTimestampMs(serverNowIso);
  if (serverMs === null || !Number.isFinite(clientNowMs)) return 0;
  return serverMs - clientNowMs;
}

export function getCoinDropRemainingSeconds(drop, nowMs = Date.now()) {
  if (!drop || drop.status !== 'active' || !drop.expires_at) return 0;
  const expiresMs = parseSafeTimestampMs(drop.expires_at);
  if (expiresMs === null) return 0;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 1000));
}

export function isCoinDropActive(drop, nowMs = Date.now()) {
  if (!drop) return false;
  if (drop.status !== 'active') return false;
  if (Number(drop.remaining_coins || 0) <= 0) return false;
  if (Number(drop.claimed_count || 0) >= Number(drop.max_claims || 0)) return false;
  return getCoinDropRemainingSeconds(drop, nowMs) > 0;
}

export function isCoinDropClaimableByUser(drop, userId, nowMs = Date.now()) {
  if (!isCoinDropActive(drop, nowMs)) return false;
  if (userId && drop.sender_id === userId) return false;
  const alreadyClaimed = Boolean(drop.my_claim_coins && !drop.my_claim_is_refund);
  return !alreadyClaimed;
}

export function resolveActiveRainDrop(
  activeDrops = [],
  focusedDropId = null,
  userId = null,
  nowMs = Date.now(),
  hiddenRainIds = null
) {
  if (!Array.isArray(activeDrops) || activeDrops.length === 0) return null;
  const isHidden = (id) => {
    if (!hiddenRainIds) return false;
    if (hiddenRainIds instanceof Set) return hiddenRainIds.has(id);
    if (Array.isArray(hiddenRainIds)) return hiddenRainIds.includes(id);
    return false;
  };

  if (focusedDropId) {
    const focused = activeDrops.find((d) => d?.id === focusedDropId);
    if (focused && !isHidden(focused.id) && isCoinDropClaimableByUser(focused, userId, nowMs)) {
      return focused;
    }
  }

  for (const drop of activeDrops) {
    if (drop && !isHidden(drop.id) && isCoinDropClaimableByUser(drop, userId, nowMs)) {
      return drop;
    }
  }
  return null;
}

export function mergeRoomChatTimeline(messages = [], settledCoinDrops = []) {
  const safeMessages = Array.isArray(messages) ? messages : [];
  const safeDrops = Array.isArray(settledCoinDrops) ? settledCoinDrops : [];

  const entries = [];
  let lastValidTs = null;

  for (let i = 0; i < safeMessages.length; i += 1) {
    const m = safeMessages[i];
    if (!m) continue;
    const parsed = parseSafeTimestampMs(m.created_at || m.timestamp);
    if (parsed !== null) {
      lastValidTs = parsed;
    }
    const ts = parsed !== null ? parsed : lastValidTs !== null ? lastValidTs : 0;
    entries.push({
      kind: 'message',
      key: m.id ? `msg:${m.id}` : `msg-idx:${i}`,
      message: m,
      ts,
      order: i,
    });
  }

  for (let i = 0; i < safeDrops.length; i += 1) {
    const drop = safeDrops[i];
    if (!drop) continue;
    const ts = parseSafeTimestampMs(drop.completed_at || drop.expires_at || drop.created_at) ?? 0;
    entries.push({
      kind: 'coin_drop',
      key: `coin-drop:${drop.id}`,
      drop,
      ts,
      order: safeMessages.length + i,
    });
  }

  entries.sort((a, b) => a.ts - b.ts || a.order - b.order);
  return entries.map(({ kind, key, message, drop, ts }) =>
    kind === 'coin_drop' ? { kind, key, drop, ts } : { kind, key, message, ts }
  );
}

export function filterSessionSettledCoinDrops(drops = [], nowMs = Date.now(), sessionFloorMs = null) {
  if (!Array.isArray(drops) || !Number.isFinite(sessionFloorMs) || sessionFloorMs <= 0) {
    return [];
  }
  return drops.filter((d) => {
    if (!d || isCoinDropActive(d, nowMs)) return false;
    const settledAt = parseSafeTimestampMs(d.completed_at || d.expires_at || d.created_at);
    return settledAt !== null && settledAt >= sessionFloorMs;
  });
}

export function buildCoinDropGlobalBannerPayload({
  drop,
  tierConfigs = null,
  isAr = true,
  ts = Date.now(),
} = {}) {
  const totalCoins = Number(drop?.total_coins || 0);
  if (!drop || !drop.id || !Number.isFinite(totalCoins) || totalCoins < COIN_DROP_GLOBAL_BANNER_MIN_COINS) {
    return null;
  }
  const meta = getCoinDropTierMeta(drop.tier, isAr, tierConfigs);
  const surface = drop.surface === 'broadcast' ? 'broadcast' : 'room';
  return {
    event_id: `coin_drop:${drop.id}`,
    id: drop.id,
    banner_kind: 'coin_drop',
    room_id: surface === 'room' ? drop.context_id || null : null,
    broadcast_id: surface === 'broadcast' ? drop.context_id || undefined : undefined,
    sender_id: drop.sender_id || undefined,
    sender_name: drop.sender_name || 'Famo Member',
    sender_avatar: drop.sender_avatar_url || null,
    receiver_name: isAr ? 'الجميع' : 'Everyone',
    receiver_avatar: null,
    gift_code: `COIN_DROP_${String(drop.tier || 'plane').toUpperCase()}`,
    gift_name: `${meta.label} (${totalCoins.toLocaleString()} 🪙)`,
    gift_icon: meta.assetUrl,
    animation_url: meta.animationAssetUrl || meta.assetUrl,
    animation_duration_ms: meta.animationDurationMs,
    coins_spent: totalCoins,
    total_coins: totalCoins,
    coin_drop_tier: drop.tier || 'plane',
    is_to_all: true,
    is_global: true,
    show_in_global_ticker: true,
    ts,
  };
}

export function formatDropCountdown(seconds) {
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
