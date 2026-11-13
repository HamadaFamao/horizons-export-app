import i18n from '@/i18n';

const STORY_IDEA_DEFS = [
  { id: 'memory', icon: '❤️' },
  { id: 'funny', icon: '😂' },
  { id: 'adventure', icon: '🌍' },
  { id: 'moment', icon: '🎵' },
  { id: 'teach', icon: '🎓' },
  { id: 'achievement', icon: '🏆' },
  { id: 'story', icon: '📖' },
];

const STORY_FORMAT_DEFS = [
  { id: 'video' },
  { id: 'photos' },
  { id: 'voice' },
  { id: 'series' },
];

export const storyIdeas = STORY_IDEA_DEFS.map(({ id, icon }) => ({
  id,
  icon,
  get label() {
    return i18n.t(`studio_ai.story_world.idea_${id}_title`);
  },
  get hint() {
    return i18n.t(`studio_ai.story_world.idea_${id}_hint`);
  },
  get en() {
    return i18n.t(`studio_ai.story_world.idea_${id}_title`);
  },
  get ar() {
    return i18n.t(`studio_ai.story_world.idea_${id}_title`);
  },
  get arHint() {
    return i18n.t(`studio_ai.story_world.idea_${id}_hint`);
  },
}));

export const storyFormats = STORY_FORMAT_DEFS.map(({ id }) => ({
  id,
  get label() {
    return i18n.t(`studio_ai.story_world.format_${id}_title`);
  },
  get hint() {
    return i18n.t(`studio_ai.story_world.format_${id}_hint`);
  },
  get en() {
    return i18n.t(`studio_ai.story_world.format_${id}_title`);
  },
  get ar() {
    return i18n.t(`studio_ai.story_world.format_${id}_title`);
  },
  get arHint() {
    return i18n.t(`studio_ai.story_world.format_${id}_hint`);
  },
}));

export function storyJourney(params) {
  const idea = storyIdeas.find((item) => item.id === params.get('idea')) || null;
  const format = storyFormats.find((item) => item.id === params.get('format')) || null;
  const step =
    params.get('step') === 'space' && idea && format
      ? 'space'
      : params.get('step') === 'way' && idea
        ? 'way'
        : 'idea';
  return { idea, format, step };
}

export function storyPath(step, idea, format) {
  const params = new URLSearchParams({ world: 'story' });
  if (idea) params.set('idea', idea.id);
  if (format) params.set('format', format.id);
  if (step !== 'idea') params.set('step', step);
  return `/create?${params.toString()}`;
}

export function buildStoryAiPrompt(idea, format) {
  if (!idea) return i18n.t('studio_ai.story_world.default_ai_prompt');
  return i18n.t('studio_ai.story_world.composed_ai_prompt', {
    idea: idea.label,
    hint: idea.hint,
    format: format ? format.label : i18n.t('studio_ai.story_world.format_video_title'),
  });
}
