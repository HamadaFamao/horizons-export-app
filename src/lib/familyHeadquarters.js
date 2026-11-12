import { FAMILY_EVENTS_PATH } from './familyActivity.js';
import { FAMILY_STUDIO_PATH } from './familyStudio.js';

// Presentation only. Family identity comes from the existing owner profile.
// Never accept a family identity from URL parameters or create an HQ record.
export const FAMILY_HQ_PATH = '/profile?space=family-hq';

export function headquartersFamily(profile) {
  const id = profile?.family_id || profile?.agency_id;
  if (!id) return null;
  const name = profile.family_name?.trim() || profile.agency_name?.trim() || '';
  return { id, name };
}

export const headquartersSpaces = [
  { id: 'chat', icon: 'MessageCircle', name: 'Family Chat', ar: 'دردشة العيلة', description: 'Everyday hellos. Conversations that bring you closer.', arDescription: 'سلام كل يوم، وكلام يقرّبكم من بعض.', tone: 'sage', featured: true, href: '/profile?space=family-chat', live: true },
  { id: 'studio', icon: 'Palette', name: 'Family Studio', ar: 'استوديو العيلة', description: 'Our creative home. A place to build something together.', arDescription: 'بيتنا الإبداعي. مكان نعمل فيه حاجة حلوة سوا.', tone: 'clay', featured: true, href: FAMILY_STUDIO_PATH },
  { id: 'files', icon: 'FolderOpen', name: 'Shared Files', ar: 'ملفاتنا المشتركة', description: 'The things you make. All in one place.', arDescription: 'كل اللي بتعملوه، في مكان واحد.', tone: 'sand' },
  { id: 'announcements', icon: 'Pin', name: 'Announcements', ar: 'إعلانات العيلة', description: 'What matters, where everyone can find it.', arDescription: 'كل جديد يهمكم، في مكان واضح للكل.', tone: 'rose' },
  { id: 'events', href: FAMILY_EVENTS_PATH, live: true, icon: 'CalendarDays', name: 'Events', ar: 'مناسباتنا', description: 'Something to look forward to, together.', arDescription: 'حاجات حلوة تستنوها وتعيشوها سوا.', tone: 'sage' },
  { id: 'notes', icon: 'FileText', name: 'Shared Notes', ar: 'ملاحظاتنا', description: 'Little thoughts. The start of something bigger.', arDescription: 'أفكار صغيرة ممكن تكون بداية لحاجة كبيرة.', tone: 'clay' },
  { id: 'members', icon: 'Users', name: 'Members', ar: 'أفراد العيلة', description: 'The people who make this place yours.', arDescription: 'الناس اللي بيخلّوا المكان ده بيتكم.', tone: 'lavender', href: `${FAMILY_HQ_PATH}#family-section-members`, live: true },
  { id: 'activity', icon: 'Trophy', name: 'Family Activity', ar: 'نشاط العيلة', description: 'Your shared journey, worth celebrating.', arDescription: 'رحلتكم سوا، ولحظات تستاهل تحتفلوا بيها.', tone: 'sand' },
];
