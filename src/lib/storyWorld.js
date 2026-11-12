// Visual journey only. These choices are not content, drafts or publishing permissions.
export const storyIdeas = [
  {id:'memory', icon:'❤️', en:'A happy memory', ar:'ذكرى حلوة', hint:'A moment you wish you could keep.', arHint:'لحظة نفسك تفضل معاك.'},
  {id:'funny', icon:'😂', en:'Something funny', ar:'حاجة تضحّك', hint:'The laugh you still remember.', arHint:'ضحكة لسه فاكرها.'},
  {id:'adventure', icon:'🌍', en:'An adventure', ar:'مغامرة', hint:'Somewhere life surprised you.', arHint:'مرة الحياة فاجئتك.'},
  {id:'moment', icon:'🎵', en:'A beautiful moment', ar:'لحظة جميلة', hint:'Small things. Big feelings.', arHint:'تفاصيل صغيرة، وإحساس كبير.'},
  {id:'teach', icon:'🎓', en:'Something to teach', ar:'حاجة تعلّمها لغيرك', hint:'Something you know, shared with love.', arHint:'حاجة تعرفها وتحب تشاركها.'},
  {id:'achievement', icon:'🏆', en:'An achievement', ar:'إنجاز', hint:'A little courage brought you here.', arHint:'خطوة شجاعة وصلتك لهنا.'},
  {id:'story', icon:'📖', en:'A story', ar:'حكاية', hint:'Real or imagined. Entirely yours.', arHint:'حقيقية أو من خيالك، دي حكايتك.'},
];
export const storyFormats = [
  {id:'video', en:'Video', ar:'فيديو', hint:'Let the moment move.', arHint:'خلّي اللحظة تتحكي بحركتها.'},
  {id:'photos', en:'Photos', ar:'صور', hint:'A feeling in every picture.', arHint:'إحساس ورا كل صورة.'},
  {id:'voice', en:'Voice', ar:'صوت', hint:'Tell it in your own voice.', arHint:'احكيها بصوتك.'},
  {id:'series', en:'Series', ar:'سلسلة', hint:'A little more with every chapter.', arHint:'حكاية تكبر فصل ورا فصل.'},
];
export function storyJourney(params) {
  const idea = storyIdeas.find(item => item.id === params.get('idea')) || null;
  const format = storyFormats.find(item => item.id === params.get('format')) || null;
  const step = params.get('step') === 'space' && idea && format ? 'space' : params.get('step') === 'way' && idea ? 'way' : 'idea';
  return {idea, format, step};
}
export function storyPath(step, idea, format) {
  const params = new URLSearchParams({world:'story'});
  if (idea) params.set('idea',idea.id);
  if (format) params.set('format',format.id);
  if (step !== 'idea') params.set('step',step);
  return '/create?' + params.toString();
}
