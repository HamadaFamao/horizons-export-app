import i18n from '@/i18n';

const WORLD_DEFS = [
  { id: 'story', color: '#8053b9', wash: '#f0e8fb', sky: '#dac6f3' },
  { id: 'podcast', color: '#aa6240', wash: '#fbede2', sky: '#f2cba6' },
  { id: 'gaming', color: '#4566b7', wash: '#e9efff', sky: '#bdcdf8' },
  { id: 'live', color: '#ad4e86', wash: '#fbe7f1', sky: '#edb4d8' },
  { id: 'cooking', color: '#b16a2c', wash: '#fff1d9', sky: '#f8d893' },
  { id: 'music', color: '#4d7d80', wash: '#e5f5f0', sky: '#addcce' },
  { id: 'travel', color: '#3c799b', wash: '#e4f4fc', sky: '#a4d5ee' },
  { id: 'daily', color: '#8b7551', wash: '#f5efdf', sky: '#e0d5ad' },
  { id: 'funny', color: '#b77829', wash: '#fff4d6', sky: '#f4d888' },
  { id: 'competitions', color: '#836745', wash: '#f6edde', sky: '#e6cd99' },
];

export const creativeWorlds = WORLD_DEFS.map(({ id, color, wash, sky }) => ({
  id,
  color,
  wash,
  sky,
  get title() {
    return i18n.t(`studio_ai.creative_worlds.world_${id}_title`);
  },
  get ar() {
    return i18n.t(`studio_ai.creative_worlds.world_${id}_title`);
  },
  get mood() {
    return i18n.t(`studio_ai.creative_worlds.world_${id}_mood`);
  },
  get arMood() {
    return i18n.t(`studio_ai.creative_worlds.world_${id}_mood`);
  },
  get emotion() {
    return i18n.t(`studio_ai.creative_worlds.world_${id}_emotion`);
  },
  get arEmotion() {
    return i18n.t(`studio_ai.creative_worlds.world_${id}_emotion`);
  },
}));

export const creativeWorldById = (id) => creativeWorlds.find((world) => world.id === id) || null;
