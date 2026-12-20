// Display-only summary. Legacy gift bodies do not prove a settled transaction.
import { CHAT_ATTACHMENT_PREFIX, parseChatAttachmentBody } from './chatAttachments.js';

const GIFT_PREFIX = 'SENT_GIFT_JSON:';
const VOICE_PREFIX = 'VOICE_MESSAGE:';

export function messagePreview(body) {
  if (typeof body !== 'string') return '';
  if (body.startsWith(VOICE_PREFIX)) return '🎙️ Voice message';
  if (body.startsWith(CHAT_ATTACHMENT_PREFIX)) {
    const parsed = parseChatAttachmentBody(body);
    if (!parsed) return '📎 Attachment';
    if (parsed.kind === 'image') {
      return parsed.caption ? `📷 ${parsed.caption}` : `📷 ${parsed.name || 'Photo'}`;
    }
    return `📎 ${parsed.name || 'File'}`;
  }
  if (!body.startsWith(GIFT_PREFIX)) return body;
  const fallback = '🎁 Gift message';
  if (body.length > 16384) return fallback;
  try {
    const payload = JSON.parse(body.slice(GIFT_PREFIX.length));
    if (!payload || Array.isArray(payload) || typeof payload.giftName !== 'string') return fallback;
    const name = payload.giftName.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!name || name === 'Gift' || name.includes(GIFT_PREFIX)) return fallback;
    return fallback + ' · ' + Array.from(name).slice(0, 80).join('');
  } catch { return fallback; }
}

// Only existing public Gift images on Famo's asset host; never arbitrary message URLs.
export function giftMessageIcon(body) {
  if (typeof body !== 'string' || !body.startsWith(GIFT_PREFIX) || body.length > 16384) return null;
  try {
    const { iconUrl } = JSON.parse(body.slice(GIFT_PREFIX.length));
    if (typeof iconUrl !== 'string' || iconUrl.length > 2048) return null;
    const url = new URL(iconUrl);
    if (url.origin !== 'https://wymywyrdahtahkfxxkkt.supabase.co' || url.username || url.password || url.search || url.hash) return null;
    if (!url.pathname.startsWith('/storage/v1/object/public/Gifts/') || !/\.(png|webp|jpe?g|gif|avif)$/i.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}
