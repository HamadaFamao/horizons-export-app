import i18n from '@/i18n';

const CATEGORY_DEFS = [
  ['', 's1.premium_catalog.cat_all', 'All numbers', ''],
  ['Full repetition', 's1.premium_catalog.cat_repeated', 'Repeated', '77777'],
  ['Alternating pattern', 's1.premium_catalog.cat_alternating', 'Alternating', '1212'],
  ['Sequence', 's1.premium_catalog.cat_sequence', 'Sequence', '12345'],
  ['Partial repetition', 's1.premium_catalog.cat_partial', 'Partial repeat', '11127'],
  ['Selected number', 's1.premium_catalog.cat_selected', 'Selected', '13795'],
];

const TIER_KEYS = {
  'Full repetition': ['s1.premium_catalog.tier_full_repetition', 'Full repetition'],
  'Alternating pattern': ['s1.premium_catalog.tier_alternating_pattern', 'Alternating pattern'],
  Sequence: ['s1.premium_catalog.tier_sequence', 'Sequence'],
  'Partial repetition': ['s1.premium_catalog.tier_partial_repetition', 'Partial repetition'],
  'Selected number': ['s1.premium_catalog.tier_selected_number', 'Selected number'],
};

export const premiumCategories = CATEGORY_DEFS.map(([id, key, fb, example]) => {
  const tuple = [id, '', example];
  Object.defineProperty(tuple, 1, {
    get: () => i18n.t(key, { defaultValue: fb }),
    enumerable: true,
    configurable: false,
  });
  return tuple;
});

export function getPremiumCategories() {
  return CATEGORY_DEFS.map(([id, key, fb, example]) => [
    id,
    i18n.t(key, { defaultValue: fb }),
    example,
  ]);
}

export function getPremiumTierLabel(tier) {
  const entry = TIER_KEYS[tier];
  return entry ? i18n.t(entry[0], { defaultValue: entry[1] }) : String(tier || '');
}

export function normalizeNumberSearch(value) {
  return String(value)
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) - (c <= '٩' ? 1632 : 1776)))
    .replace(/\s/g, '');
}
