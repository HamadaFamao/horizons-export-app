import i18n from '@/i18n';
import { FAMILY_EVENTS_PATH } from './familyActivity.js';
import { FAMILY_STUDIO_PATH } from './familyStudio.js';

// Presentation only. Family identity comes from the existing owner profile.
// Never accept a family identity from URL parameters or create an HQ record.
export const FAMILY_HQ_PATH = '/profile?space=family-hq';

export function headquartersFamily(profile) {
  const id = profile?.family_id || profile?.agency_id;
  if (!id) return null;
  const name = profile.family_name?.trim() || profile.agency_name?.trim() || '';
  const agencyType = profile?.family_type || profile?.agency_type || 'creator_management';
  return {
    id,
    name,
    agencyType,
    isLeader: Boolean(profile?.is_family_leader),
    supportsCreatorManagement: profile?.supports_creator_management,
    supportsAdAgency: profile?.supports_ad_agency,
  };
}

export const headquartersSpaces = [
  {
    id: 'chat',
    icon: 'MessageCircle',
    get name() { return i18n.t('s4.familyCore.hqSpaces.chat.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.chat.description'); },
    tone: 'sage',
    featured: true,
    href: '/profile?space=family-chat',
    live: true,
  },
  {
    id: 'studio',
    icon: 'Palette',
    get name() { return i18n.t('s4.familyCore.hqSpaces.studio.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.studio.description'); },
    tone: 'clay',
    featured: true,
    href: FAMILY_STUDIO_PATH,
  },
  {
    id: 'files',
    icon: 'FolderOpen',
    get name() { return i18n.t('s4.familyCore.hqSpaces.files.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.files.description'); },
    tone: 'sand',
  },
  {
    id: 'announcements',
    icon: 'Pin',
    get name() { return i18n.t('s4.familyCore.hqSpaces.announcements.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.announcements.description'); },
    tone: 'rose',
  },
  {
    id: 'events',
    href: FAMILY_EVENTS_PATH,
    live: true,
    icon: 'CalendarDays',
    get name() { return i18n.t('s4.familyCore.hqSpaces.events.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.events.description'); },
    tone: 'sage',
  },
  {
    id: 'notes',
    icon: 'FileText',
    get name() { return i18n.t('s4.familyCore.hqSpaces.notes.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.notes.description'); },
    tone: 'clay',
  },
  {
    id: 'members',
    icon: 'Users',
    get name() { return i18n.t('s4.familyCore.hqSpaces.members.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.members.description'); },
    tone: 'lavender',
    href: `${FAMILY_HQ_PATH}#family-section-members`,
    live: true,
  },
  {
    id: 'activity',
    icon: 'Trophy',
    get name() { return i18n.t('s4.familyCore.hqSpaces.activity.name'); },
    get description() { return i18n.t('s4.familyCore.hqSpaces.activity.description'); },
    tone: 'sand',
  },
];
