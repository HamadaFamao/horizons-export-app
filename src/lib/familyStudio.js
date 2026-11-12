export const FAMILY_STUDIO_PATH = '/profile?space=family-studio';

// The meeting destination opens its foundation; other rooms remain previews.
export const studioSpaces = [
  { id: 'meeting', icon: 'Video', title: 'Start Meeting', ar: 'ابدأوا لقاء', description: 'A little time together. A whole world of possibilities.', arDescription: 'وقت يجمعكم، ويفتح لكم باب لأفكار كتير.', tone: 'clay', featured: true },
  { id: 'screen', icon: 'Monitor', title: 'Screen Sharing', ar: 'مشاركة الشاشة', description: 'Let everyone see what you have in mind.', arDescription: 'خلّوا الكل يشوف الفكرة اللي في بالكم.', tone: 'sage', featured: true },
  { id: 'files', icon: 'FolderOpen', title: 'Shared Files', ar: 'ملفاتنا المشتركة', description: 'A home for the things you make together.', arDescription: 'مكان لكل حاجة بتعملوها سوا.', tone: 'sand' },
  { id: 'notes', icon: 'FileText', title: 'Meeting Notes', ar: 'ملاحظات اللقاء', description: 'Keep the little thoughts that become big ideas.', arDescription: 'احتفظوا بالأفكار الصغيرة اللي ممكن تكبر.', tone: 'sage' },
  { id: 'announcements', icon: 'Pin', title: 'Announcements', ar: 'إعلانات العيلة', description: 'Make room for the news that matters.', arDescription: 'مساحة لكل جديد يهم عيلتكم.', tone: 'rose' },
  { id: 'members', icon: 'Users', title: 'Members Online', ar: 'المتواجدون من العيلة', description: 'Find your people, when the time is right.', arDescription: 'لاقوا بعض في الوقت المناسب.', tone: 'sage' },
  { id: 'sessions', icon: 'CalendarDays', title: 'Upcoming Sessions', ar: 'لقاءاتنا الجاية', description: 'Make time for your next shared chapter.', arDescription: 'خلّوا وقت للفصل الجاي من حكايتكم.', tone: 'sand' },
  { id: 'archive', icon: 'Archive', title: 'Archive', ar: 'الأرشيف', description: 'The ideas and moments worth coming back to.', arDescription: 'الأفكار واللحظات اللي تستاهل ترجعوا لها.', tone: 'rose' },
];
