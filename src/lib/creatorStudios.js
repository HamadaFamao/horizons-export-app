import i18n from '@/i18n';

const STUDIO_DEFS = [
  { id: 'podcast', type: 'video', color: '#a36543', photo: '1668605335608-0b74662e45e2' },
  { id: 'story', type: 'text', color: '#815ba0', photo: '1455390582262-044cdead277a' },
  { id: 'gaming', type: 'video', color: '#4d66ac', photo: '1542751371-adc38448a05e' },
  { id: 'music', type: 'video', color: '#487c73', photo: '1511379938547-c1f69419868d' },
  { id: 'live', type: 'video', color: '#9c496e', photo: '1493225457124-a3eb161ffa5f' },
  { id: 'cooking', type: 'photo', color: '#a56535', photo: '1556911220-bff31c812dba' },
  { id: 'travel', type: 'photo', color: '#477e92', photo: '1488646953014-85cb44e25828' },
  { id: 'daily', type: 'photo', color: '#88724e', photo: '1511988617509-a57c8a288659' },
  { id: 'funny', type: 'video', color: '#ae7638', photo: '1529156069898-49953e39b3ac' },
  { id: 'competitions', type: 'video', color: '#80704b', photo: '1461896836934-ffe607ba8211' },
];

export const creatorStudios = STUDIO_DEFS.map(({ id, type, color, photo }) => ({
  id,
  type,
  color,
  photo,
  get label() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_name`);
  },
  get en() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_name`);
  },
  get ar() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_name`);
  },
  get headline() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_headline`);
  },
  get arabicHeadline() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_headline`);
  },
  get hint() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_hint`);
  },
  get arabicHint() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_hint`);
  },
  get alt() {
    return i18n.t(`studio_ai.creator_studios.studio_${id}_alt`);
  },
}));

export const studioById = (id) => creatorStudios.find((studio) => studio.id === id) || creatorStudios[1];
