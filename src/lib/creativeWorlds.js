// Entrance identities only. No editor capabilities, publishing or backend contracts.
export const creativeWorlds = [
  { id:'story', title:'Story World', ar:'عالم الحكايات', mood:'Turn a little moment into a whole universe.', arMood:'لحظة صغيرة ممكن تفتح عالم كامل.', color:'#8053b9', wash:'#f0e8fb', sky:'#dac6f3', emotion:'Wonder', arEmotion:'خيال' },
  { id:'podcast', title:'Podcast World', ar:'عالم البودكاست', mood:'Some conversations stay with us.', arMood:'فيه كلام بيفضل معانا.', color:'#aa6240', wash:'#fbede2', sky:'#f2cba6', emotion:'Connection', arEmotion:'قرب' },
  { id:'gaming', title:'Gaming World', ar:'عالم الألعاب', mood:'Every adventure needs a player like you.', arMood:'كل مغامرة محتاجة لاعب زيك.', color:'#4566b7', wash:'#e9efff', sky:'#bdcdf8', emotion:'Adventure', arEmotion:'مغامرة' },
  { id:'live', title:'Live World', ar:'عالم اللايف', mood:'A moment feels bigger when it is shared.', arMood:'اللحظة بتحلو لما نعيشها سوا.', color:'#ad4e86', wash:'#fbe7f1', sky:'#edb4d8', emotion:'Presence', arEmotion:'حضور' },
  { id:'cooking', title:'Cooking World', ar:'عالم الطبخ', mood:'A little flavour. A lot of heart.', arMood:'طعم حلو، ومعاه حتة من القلب.', color:'#b16a2c', wash:'#fff1d9', sky:'#f8d893', emotion:'Warmth', arEmotion:'دفا' },
  { id:'music', title:'Music World', ar:'عالم الموسيقى', mood:'Find the sound of your own world.', arMood:'اكتشف الصوت اللي يشبه عالمك.', color:'#4d7d80', wash:'#e5f5f0', sky:'#addcce', emotion:'Rhythm', arEmotion:'إحساس' },
  { id:'travel', title:'Travel World', ar:'عالم السفر', mood:'There is a story beyond the horizon.', arMood:'ورا كل أفق حكاية جديدة.', color:'#3c799b', wash:'#e4f4fc', sky:'#a4d5ee', emotion:'Discovery', arEmotion:'اكتشاف' },
  { id:'daily', title:'Daily Life', ar:'حياتنا كل يوم', mood:'Ordinary days. Extraordinary little things.', arMood:'تفاصيل بسيطة بتخلي اليوم مختلف.', color:'#8b7551', wash:'#f5efdf', sky:'#e0d5ad', emotion:'Belonging', arEmotion:'ونس' },
  { id:'funny', title:'Funny Moments', ar:'لحظات ضحك', mood:'A smile worth passing around.', arMood:'ضحكة حلوة تستاهل تتشارك.', color:'#b77829', wash:'#fff4d6', sky:'#f4d888', emotion:'Joy', arEmotion:'بهجة' },
  { id:'competitions', title:'Competitions', ar:'عالم المنافسات', mood:'Big dreams begin with a little courage.', arMood:'حلم كبير بيبدأ بشوية شجاعة.', color:'#836745', wash:'#f6edde', sky:'#e6cd99', emotion:'Possibility', arEmotion:'طموح' },
];
export const creativeWorldById = id => creativeWorlds.find(world => world.id === id) || null;
