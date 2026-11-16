import { sharePath, shareText } from './contentShare.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function sharedContent(value) {
  if (!value || !['post', 'room', 'studio', 'profile', 'live', 'business'].includes(value.kind)) return null;
  const id = String(value.id ?? '');
  if (!(value.kind === 'room' || value.kind === 'studio' || value.kind === 'live' || value.kind === 'business' ? uuid : /^[1-9][0-9]{0,17}$/).test(id)) return null;
  return { version: 1, kind: value.kind, id };
}

// Recognize only our old generated envelope, never arbitrary links in a message.
export function messageAttachment(message) {
  const explicit = sharedContent(message.shared_content);
  if (explicit) {
    const fallback = shareText(explicit, 'https://getfamo.com');
    return { content: explicit, text: message.body?.endsWith(fallback) ? message.body.slice(0, -fallback.length).trim() : '' };
  }
  const match = /^(Famo post|Famo room|Famo Podcast invitation|Famo profile|Famo Business Page)\nhttps:\/\/getfamo\.com\/(post|rooms|creator\/session|user|business)\/([^\s/]+)$/.exec(message.body || '');
  if (!match) return null;
  const kind = { post: 'post', rooms: 'room', 'creator/session': 'studio', user: 'profile', business: 'business' }[match[2]];
  const content = sharedContent({ kind, id: match[3] });
  return content && shareText(content, 'https://getfamo.com') === message.body ? { content, text: '' } : null;
}

export { sharePath };
export const sharedLabel = kind => ({ post: 'Post', room: 'Voice Room', studio: 'Podcast', profile: 'Profile', live: 'Live', business: 'Business Page' }[kind] || 'Famo content');
export function mergeMessage(messages, message) {
  const list = Array.isArray(messages) ? messages : [];
  return list.some(item => String(item.id) === String(message.id)) ? list : [...list, message];
}
