// Display-only summary. Legacy gift bodies do not prove a settled transaction.
import { CHAT_ATTACHMENT_PREFIX, parseChatAttachmentBody } from './chatAttachments.js';

const GIFT_PREFIX = 'SENT_GIFT_JSON:';
const VOICE_PREFIX = 'VOICE_MESSAGE:';

function sanitizeGiftText(value, maxLen = 80) {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.includes(GIFT_PREFIX)) return '';
  return Array.from(cleaned).slice(0, maxLen).join('');
}

function safeGiftIconUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2048) return null;
  try {
    const url = new URL(rawUrl);
    if (
      url.origin !== 'https://wymywyrdahtahkfxxkkt.supabase.co' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    if (
      !url.pathname.startsWith('/storage/v1/object/public/Gifts/') ||
      !/\.(png|webp|jpe?g|gif|avif)$/i.test(url.pathname)
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

export function parseGiftMessagePayload(body) {
  if (typeof body !== 'string' || !body.startsWith(GIFT_PREFIX) || body.length > 16384) {
    return null;
  }
  try {
    const payload = JSON.parse(body.slice(GIFT_PREFIX.length));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const giftNameEn = sanitizeGiftText(payload.giftNameEn || payload.giftName);
    const giftNameAr = sanitizeGiftText(payload.giftNameAr);
    const giftName = sanitizeGiftText(payload.giftName) || giftNameEn || giftNameAr || 'Gift';
    const costNum = Number(payload.cost);
    const gemsNum = Number(payload.gemsAwarded);
    return {
      giftId: payload.giftId ?? null,
      giftName,
      giftNameEn: giftNameEn || (giftName !== 'Gift' ? giftName : ''),
      giftNameAr,
      iconUrl: safeGiftIconUrl(payload.iconUrl),
      cost: Number.isFinite(costNum) && costNum > 0 ? Math.round(costNum) : 0,
      gemsAwarded: Number.isFinite(gemsNum) && gemsNum > 0 ? Math.round(gemsNum) : 0,
      sentAt: typeof payload.sentAt === 'string' ? payload.sentAt : null,
    };
  } catch {
    return null;
  }
}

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
  const parsed = parseGiftMessagePayload(body);
  if (!parsed) return fallback;
  const name = parsed.giftName || parsed.giftNameEn || parsed.giftNameAr;
  if (!name || name === 'Gift') return fallback;
  return `${fallback} · ${name}`;
}

// Only existing public Gift images on Famo's asset host; never arbitrary message URLs.
export function giftMessageIcon(body) {
  return parseGiftMessagePayload(body)?.iconUrl || null;
}
