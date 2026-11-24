export const USD_PER_GEM_ESTIMATE = 0.0007;

export const FORBIDDEN_TERMS_RE = /\b(lotto|lottery|flax|casino|gambling|raffle)\b/i;

export const THEME_PRESETS = {
  winter_advent: {
    key: 'winter_advent',
    labelEn: 'Winter Advent',
    labelAr: 'مفاجآت الشتاء',
    defaultDays: 24,
    defaultSlug: 'winter-advent-2026',
  },
  ramadan_lanterns: {
    key: 'ramadan_lanterns',
    labelEn: 'Ramadan Lanterns',
    labelAr: 'فوانيس رمضان',
    defaultDays: 30,
    defaultSlug: 'ramadan-lanterns',
  },
  custom: {
    key: 'custom',
    labelEn: 'Custom Season',
    labelAr: 'موسم مخصص',
    defaultDays: 24,
    defaultSlug: 'custom-season',
  },
};

export const DEFAULT_WINTER_SYMBOLS = [
  {
    key: 'candy_cane',
    count_required: 3,
    label_en: 'Candy Cane',
    label_ar: 'عصا الحلوى',
    premium_coins: 1500,
    premium_vip_tier: 0,
    premium_vip_days: 0,
    loyalty_gems: 300,
  },
  {
    key: 'pine_tree',
    count_required: 4,
    label_en: 'Winter Pine',
    label_ar: 'شجرة الصنوبر',
    premium_coins: 3000,
    premium_vip_tier: 0,
    premium_vip_days: 0,
    loyalty_gems: 600,
  },
  {
    key: 'snowflake',
    count_required: 5,
    label_en: 'Crystal Snowflake',
    label_ar: 'ندفة الثلج',
    premium_coins: 6000,
    premium_vip_tier: 0,
    premium_vip_days: 0,
    loyalty_gems: 1200,
  },
  {
    key: 'snowman',
    count_required: 6,
    label_en: 'Festive Snowman',
    label_ar: 'رجل الثلج',
    premium_coins: 12000,
    premium_vip_tier: 1,
    premium_vip_days: 3,
    loyalty_gems: 2500,
  },
  {
    key: 'golden_bell',
    count_required: 7,
    label_en: 'Winter Bell',
    label_ar: 'الجرس الذهبي',
    premium_coins: 25000,
    premium_vip_tier: 1,
    premium_vip_days: 7,
    loyalty_gems: 5000,
  },
  {
    key: 'reindeer',
    count_required: 8,
    label_en: 'Northern Reindeer',
    label_ar: 'غزال الشمال',
    premium_coins: 50000,
    premium_vip_tier: 2,
    premium_vip_days: 10,
    loyalty_gems: 10000,
  },
  {
    key: 'bauble',
    count_required: 9,
    label_en: 'Sparkling Ornament',
    label_ar: 'زينة مضيئة',
    premium_coins: 100000,
    premium_vip_tier: 2,
    premium_vip_days: 15,
    loyalty_gems: 20000,
  },
  {
    key: 'north_star',
    count_required: 10,
    label_en: 'Polar Star',
    label_ar: 'نجمة القطب',
    premium_coins: 200000,
    premium_vip_tier: 3,
    premium_vip_days: 20,
    loyalty_gems: 40000,
  },
  {
    key: 'gift_box',
    count_required: 11,
    label_en: 'Royal Gift Box',
    label_ar: 'صندوق الهدايا',
    premium_coins: 400000,
    premium_vip_tier: 3,
    premium_vip_days: 30,
    loyalty_gems: 80000,
  },
  {
    key: 'santa_grand',
    count_required: 12,
    label_en: 'Grand Winter Crown',
    label_ar: 'التاج الشتوي الكبير',
    premium_coins: 1000000,
    premium_vip_tier: 4,
    premium_vip_days: 30,
    loyalty_gems: 150000,
  },
];

export const DEFAULT_RAMADAN_SYMBOLS = [
  {
    key: 'crescent_candle',
    count_required: 3,
    label_en: 'Hilal Candle',
    label_ar: 'شمعة الهلال',
    premium_coins: 1500,
    premium_vip_tier: 0,
    premium_vip_days: 0,
    loyalty_gems: 300,
  },
  {
    key: 'eid_gift',
    count_required: 4,
    label_en: 'Eidiah Pouch',
    label_ar: 'عيدية رمضان',
    premium_coins: 3500,
    premium_vip_tier: 0,
    premium_vip_days: 0,
    loyalty_gems: 700,
  },
  {
    key: 'tasbih',
    count_required: 5,
    label_en: 'Emerald Beads',
    label_ar: 'مسبحة زمردية',
    premium_coins: 7000,
    premium_vip_tier: 0,
    premium_vip_days: 0,
    loyalty_gems: 1400,
  },
  {
    key: 'arabic_dallah',
    count_required: 6,
    label_en: 'Golden Dallah',
    label_ar: 'دلة الضيافة',
    premium_coins: 15000,
    premium_vip_tier: 1,
    premium_vip_days: 3,
    loyalty_gems: 2800,
  },
  {
    key: 'palm_dates',
    count_required: 7,
    label_en: 'Royal Dates',
    label_ar: 'تمر الضيافة',
    premium_coins: 30000,
    premium_vip_tier: 1,
    premium_vip_days: 7,
    loyalty_gems: 5500,
  },
  {
    key: 'mesaharaty_drum',
    count_required: 8,
    label_en: 'Night Drum',
    label_ar: 'طبلة المسحراتي',
    premium_coins: 60000,
    premium_vip_tier: 2,
    premium_vip_days: 10,
    loyalty_gems: 11000,
  },
  {
    key: 'suhoor_star',
    count_required: 9,
    label_en: 'Dawn Star',
    label_ar: 'نجمة السحور',
    premium_coins: 120000,
    premium_vip_tier: 2,
    premium_vip_days: 15,
    loyalty_gems: 22000,
  },
  {
    key: 'illuminated_mosque',
    count_required: 10,
    label_en: 'Illuminated Dome',
    label_ar: 'قبة الأنوار',
    premium_coins: 240000,
    premium_vip_tier: 3,
    premium_vip_days: 20,
    loyalty_gems: 45000,
  },
  {
    key: 'royal_lantern',
    count_required: 11,
    label_en: 'Royal Fanous',
    label_ar: 'فانوس ملكي',
    premium_coins: 480000,
    premium_vip_tier: 3,
    premium_vip_days: 30,
    loyalty_gems: 85000,
  },
  {
    key: 'golden_crescent',
    count_required: 12,
    label_en: 'Grand Golden Crescent',
    label_ar: 'الهلال الذهبي الكبير',
    premium_coins: 1200000,
    premium_vip_tier: 4,
    premium_vip_days: 30,
    loyalty_gems: 160000,
  },
];

const PREMIUM_SYMBOL_SLOTS_DESC = [2, 5, 10, 20, 40, 80, 160, 300, 600, 1200];
const LOYALTY_SYMBOL_SLOTS_DESC = [1, 2, 4, 6, 12, 25, 50, 90, 160, 300];

const ALL_KNOWN_SYMBOLS = [
  ...DEFAULT_WINTER_SYMBOLS,
  ...DEFAULT_RAMADAN_SYMBOLS,
  {
    key: 'seasonal_spark',
    count_required: 0,
    label_en: 'Seasonal Spark',
    label_ar: 'بريق موسمي',
    premium_coins: 0,
    premium_vip_tier: 0,
    premium_vip_days: 0,
    loyalty_gems: 0,
  },
];

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDateUtcMs(dateStr) {
  if (typeof dateStr !== 'string') return null;
  const match = ISO_DATE_RE.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function addIsoDays(dateStr, offsetDays) {
  const baseMs = parseIsoDateUtcMs(dateStr);
  if (baseMs == null) return '';
  const shifted = new Date(baseMs + Number(offsetDays || 0) * 86400000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildDefaultDeck(themePreset = 'winter_advent') {
  const isRamadan = themePreset === 'ramadan_lanterns';
  const symbols = isRamadan ? DEFAULT_RAMADAN_SYMBOLS : DEFAULT_WINTER_SYMBOLS;
  const descKeys = [...symbols].reverse().map((s) => s.key);

  const premiumSymbols = descKeys.map((symbolKey, index) => ({
    kind: 'symbol',
    symbol_key: symbolKey,
    total_slots: PREMIUM_SYMBOL_SLOTS_DESC[index] ?? 10,
    allocated_slots: 0,
  }));

  const loyaltySymbols = descKeys.map((symbolKey, index) => ({
    kind: 'symbol',
    symbol_key: symbolKey,
    total_slots: LOYALTY_SYMBOL_SLOTS_DESC[index] ?? 5,
    allocated_slots: 0,
  }));

  const premiumInstants = isRamadan
    ? [
        { kind: 'instant', instant_amount: 5000, total_slots: 180, allocated_slots: 0 },
        { kind: 'instant', instant_amount: 2500, total_slots: 450, allocated_slots: 0 },
        { kind: 'instant', instant_amount: 1000, total_slots: 1000, allocated_slots: 0 },
        { kind: 'instant', instant_amount: 500, total_slots: 2000, allocated_slots: 0 },
        { kind: 'none', total_slots: 3953, allocated_slots: 0 },
      ]
    : [
        { kind: 'instant', instant_amount: 5000, total_slots: 150, allocated_slots: 0 },
        { kind: 'instant', instant_amount: 2500, total_slots: 400, allocated_slots: 0 },
        { kind: 'instant', instant_amount: 1000, total_slots: 900, allocated_slots: 0 },
        { kind: 'instant', instant_amount: 500, total_slots: 1800, allocated_slots: 0 },
        { kind: 'none', total_slots: 4333, allocated_slots: 0 },
      ];

  const loyaltyInstants = [
    { kind: 'instant', instant_amount: 1000, total_slots: 40, allocated_slots: 0 },
    { kind: 'instant', instant_amount: 500, total_slots: 100, allocated_slots: 0 },
    { kind: 'instant', instant_amount: 250, total_slots: 250, allocated_slots: 0 },
    { kind: 'instant', instant_amount: 100, total_slots: 600, allocated_slots: 0 },
    { kind: 'none', total_slots: 8360, allocated_slots: 0 },
  ];

  return {
    premium: [...premiumSymbols, ...premiumInstants],
    loyalty_free: [...loyaltySymbols, ...loyaltyInstants],
  };
}

export function normalizeGiftCode(raw) {
  if (raw == null) return '';
  return String(raw)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

export function formatSeasonTitle(season, isAr = false) {
  if (!season) return '';
  if (isAr) {
    return season.title_ar || season.title_en || season.title || '';
  }
  return season.title_en || season.title_ar || season.title || '';
}

export function formatSeasonSubtitle(season, isAr = false) {
  if (!season) return '';
  if (isAr) {
    return season.subtitle_ar || season.subtitle_en || season.subtitle || '';
  }
  return season.subtitle_en || season.subtitle_ar || season.subtitle || '';
}

export function formatSymbolLabel(symbol, isAr = false) {
  if (!symbol) return '';
  if (typeof symbol === 'string') {
    const found = ALL_KNOWN_SYMBOLS.find((item) => item.key === symbol);
    if (found) {
      return isAr ? found.label_ar : found.label_en;
    }
    return symbol;
  }
  if (isAr) {
    return (
      symbol.label_ar ||
      symbol.labelAr ||
      symbol.label_en ||
      symbol.labelEn ||
      formatSymbolLabel(symbol.key || symbol.symbol_key, true) ||
      ''
    );
  }
  return (
    symbol.label_en ||
    symbol.labelEn ||
    symbol.label_ar ||
    symbol.labelAr ||
    formatSymbolLabel(symbol.key || symbol.symbol_key, false) ||
    ''
  );
}

export function computeDayUnlockInfo(season, day, todayStr) {
  const daysCount = Math.max(
    1,
    Math.min(
      31,
      Number(
        season?.days_count ||
          THEME_PRESETS[season?.theme_preset]?.defaultDays ||
          24
      )
    )
  );
  const dayNum = Math.max(1, Math.min(31, Number(day) || 1));
  const unlockDateStr = addIsoDays(season?.starts_on, dayNum - 1);
  const claimDeadlineDays = Math.max(1, Number(season?.claim_deadline_days ?? 14));
  const computedDeadline = addIsoDays(
    season?.starts_on,
    daysCount - 1 + claimDeadlineDays
  );
  const claimDeadlineStr =
    parseIsoDateUtcMs(season?.claim_deadline) != null
      ? season.claim_deadline
      : computedDeadline;

  const today =
    parseIsoDateUtcMs(todayStr) != null
      ? todayStr.trim()
      : parseIsoDateUtcMs(season?.today_in_tz) != null
        ? season.today_in_tz.trim()
        : new Date().toISOString().slice(0, 10);

  let status = 'locked';
  if (unlockDateStr) {
    if (today < unlockDateStr) {
      status = 'locked';
    } else if (
      (claimDeadlineStr && today > claimDeadlineStr) ||
      season?.status === 'archived' ||
      season?.status === 'draft'
    ) {
      status = 'expired';
    } else {
      status = 'ready';
    }
  }

  const isRamadanLastTen =
    season?.theme_preset === 'ramadan_lanterns' &&
    dayNum >= Math.max(1, daysCount - 9);

  return {
    day: dayNum,
    unlockDateStr,
    status,
    isRamadanLastTen,
  };
}

export function summarizeOddsTable(prizeOdds, track = 'premium') {
  const deckKey = track === 'loyalty_free' ? 'loyalty_free' : 'premium';
  const section =
    (prizeOdds && prizeOdds[deckKey]) ||
    (prizeOdds && Array.isArray(prizeOdds.prizes) ? prizeOdds : null) ||
    {};

  const rawPrizes = Array.isArray(section.prizes) ? section.prizes : [];
  const totalCards =
    section.total_deck_cards != null
      ? Math.max(0, Number(section.total_deck_cards) || 0)
      : section.totalCards != null
        ? Math.max(0, Number(section.totalCards) || 0)
        : rawPrizes.reduce((sum, r) => sum + Math.max(0, Number(r?.total_slots || 0)), 0);

  const remainingCards =
    section.remaining_deck_cards != null
      ? Math.max(0, Number(section.remaining_deck_cards) || 0)
      : section.remainingCards != null
        ? Math.max(0, Number(section.remainingCards) || 0)
        : rawPrizes.reduce(
            (sum, r) =>
              sum + Math.max(0, Number(r?.remaining_slots ?? r?.total_slots ?? 0)),
            0
          );

  const rows = rawPrizes.map((row) => {
    const totalSlots = Math.max(0, Number(row?.total_slots || 0));
    const remainingSlots = Math.max(
      0,
      Number(row?.remaining_slots ?? totalSlots)
    );
    const oddsRatioText =
      totalCards > 0 && totalSlots > 0
        ? `1 : ${Math.max(1, Math.round(totalCards / totalSlots))}`
        : '—';

    if (deckKey === 'loyalty_free') {
      const gems = Math.max(0, Number(row?.loyalty_gems ?? row?.instant_amount ?? 0));
      return {
        ...row,
        total_slots: totalSlots,
        remaining_slots: remainingSlots,
        oddsRatioText,
        coins: 0,
        gems,
        vipTier: 0,
        vipDays: 0,
        premium_coins: 0,
        premium_vip_tier: 0,
        premium_vip_days: 0,
        loyalty_gems: gems,
      };
    }

    const coins = Math.max(0, Number(row?.premium_coins ?? row?.instant_amount ?? 0));
    const vipTier = Math.max(0, Number(row?.premium_vip_tier || 0));
    const vipDays = Math.max(0, Number(row?.premium_vip_days || 0));
    return {
      ...row,
      total_slots: totalSlots,
      remaining_slots: remainingSlots,
      oddsRatioText,
      coins,
      gems: 0,
      vipTier,
      vipDays,
      premium_coins: coins,
      premium_vip_tier: vipTier,
      premium_vip_days: vipDays,
      loyalty_gems: 0,
    };
  });

  return {
    totalCards,
    remainingCards,
    rows,
  };
}

export function isSafeHybridCompliantPayout(
  cardTier,
  { coins = 0, gems = 0, vipDays = 0 } = {}
) {
  const c = Number(coins);
  const g = Number(gems);
  const v = Number(vipDays);
  if (!Number.isFinite(c) || !Number.isFinite(g) || !Number.isFinite(v)) {
    return false;
  }
  if (c < 0 || g < 0 || v < 0) {
    return false;
  }
  if ((cardTier === 'premium' || cardTier === 'gifted') && g > 0) {
    return false;
  }
  return true;
}

export function estimateMaxUsdReserve(gemsBudget, usdPerGem = USD_PER_GEM_ESTIMATE) {
  const gems = Math.max(0, Number(gemsBudget) || 0);
  const rate = Math.max(0, Number(usdPerGem) || 0);
  return Math.round(gems * rate * 100) / 100;
}

export function buildDemoScratchWindows(themePreset = 'winter_advent', symbolsConfig = null) {
  const fallbackSymbols =
    themePreset === 'ramadan_lanterns' ? DEFAULT_RAMADAN_SYMBOLS : DEFAULT_WINTER_SYMBOLS;
  const symbols =
    Array.isArray(symbolsConfig) && symbolsConfig.length > 0
      ? symbolsConfig
      : fallbackSymbols;

  const firstSymbol = symbols[0] || fallbackSymbols[0];
  const symbolKey = firstSymbol.key || 'candy_cane';
  const countRequired = Math.max(2, Number(firstSymbol.count_required || 3));

  return [
    {
      day: 1,
      label: 'Window 1 · 3-of-4 Instant Match',
      corners: [1000, 1000, 500, 1000],
      instantWinAmount: 1000,
      symbolKey,
      demoKind: 'instant_win',
      countRequired,
    },
    {
      day: 2,
      label: 'Window 2 · Near-Miss & Symbol Collect',
      corners: [2500, 500, 2500, 5000],
      instantWinAmount: 0,
      symbolKey,
      demoKind: 'near_miss',
      countRequired,
    },
    {
      day: 3,
      label: `Window 3 · ${countRequired}x Symbol Collection Complete`,
      corners: [500, 1000, 2500, 5000],
      instantWinAmount: 0,
      symbolKey,
      demoKind: 'symbol_complete',
      countRequired,
    },
  ];
}

export function formatCountdownParts(
  startsOnDateStr,
  todayStr,
  nowMs = Date.now()
) {
  if (!startsOnDateStr) {
    return { started: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  const startsDateMs = parseIsoDateUtcMs(startsOnDateStr);
  const todayDateMs = parseIsoDateUtcMs(todayStr);

  if (startsDateMs != null && todayDateMs != null && todayDateMs >= startsDateMs) {
    return { started: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  const targetMs =
    startsDateMs != null ? startsDateMs : Date.parse(String(startsOnDateStr));
  if (!Number.isFinite(targetMs)) {
    return { started: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  const refNow = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  let diffMs = targetMs - refNow;

  if (diffMs <= 0) {
    if (startsDateMs != null && todayDateMs != null && todayDateMs < startsDateMs) {
      diffMs = startsDateMs - todayDateMs;
    } else {
      return { started: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    }
  }

  const totalSeconds = Math.max(0, Math.floor(diffMs / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    started: false,
    days,
    hours,
    minutes,
    seconds,
  };
}
