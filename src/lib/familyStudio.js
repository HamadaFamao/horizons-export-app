import i18n from '@/i18n';

export const FAMILY_STUDIO_PATH = '/profile?space=family-studio';

// The meeting destination opens its foundation; other rooms remain previews.
export const studioSpaces = [
  {
    id: 'meeting',
    icon: 'Video',
    get title() { return i18n.t('s4.familyCore.studioSpaces.meeting.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.meeting.description'); },
    tone: 'clay',
    featured: true,
  },
  {
    id: 'screen',
    icon: 'Monitor',
    get title() { return i18n.t('s4.familyCore.studioSpaces.screen.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.screen.description'); },
    tone: 'sage',
    featured: true,
  },
  {
    id: 'files',
    icon: 'FolderOpen',
    get title() { return i18n.t('s4.familyCore.studioSpaces.files.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.files.description'); },
    tone: 'sand',
  },
  {
    id: 'notes',
    icon: 'FileText',
    get title() { return i18n.t('s4.familyCore.studioSpaces.notes.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.notes.description'); },
    tone: 'sage',
  },
  {
    id: 'announcements',
    icon: 'Pin',
    get title() { return i18n.t('s4.familyCore.studioSpaces.announcements.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.announcements.description'); },
    tone: 'rose',
  },
  {
    id: 'members',
    icon: 'Users',
    get title() { return i18n.t('s4.familyCore.studioSpaces.members.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.members.description'); },
    tone: 'sage',
  },
  {
    id: 'sessions',
    icon: 'CalendarDays',
    get title() { return i18n.t('s4.familyCore.studioSpaces.sessions.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.sessions.description'); },
    tone: 'sand',
  },
  {
    id: 'archive',
    icon: 'Archive',
    get title() { return i18n.t('s4.familyCore.studioSpaces.archive.title'); },
    get description() { return i18n.t('s4.familyCore.studioSpaces.archive.description'); },
    tone: 'rose',
  },
];
