// Pure client-side mirror of Famo Crush server-side message moderation (FAMO-000038).
// Server-side enforcement in public.dating_send_message remains the source of truth.

const ARABIC_INDIC_MAP = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '۰': '0',
  '۱': '1',
  '۲': '2',
  '۳': '3',
  '۴': '4',
  '۵': '5',
  '۶': '6',
  '۷': '7',
  '۸': '8',
  '۹': '9',
};

const ARABIC_VARIANT_MAP = {
  أ: 'ا',
  إ: 'ا',
  آ: 'ا',
  ٱ: 'ا',
  ى: 'ي',
  ة: 'ه',
};

export function normalizeModerationText(text) {
  const raw = String(text || '').toLowerCase();
  if (!raw) return '';
  let out = raw.replace(
    /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,
    ''
  );
  out = out.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
  out = out.replace(/[أإآٱىة]/g, (ch) => ARABIC_VARIANT_MAP[ch] ?? ch);
  return out;
}

const URL_EXPLICIT_RE =
  /(https?:\/\/|www\.|t\.me\/|wa\.me\/|youtu\.be\/|bit\.ly\/|linktr\.ee\/|fb\.me\/|ig\.me\/|snapchat\.com\/add\/)/i;
const DOMAIN_RE =
  /\b[a-z0-9][a-z0-9-]{1,}\.(com|net|org|io|me|no|eg|sa|ae|co|app|xyz|info|biz|tv|gg|ly|link|site|online|store|shop|club|live|chat|snap|insta)\b/i;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PLATFORM_HANDLE_RE =
  /(whatsapp|واتساب|واتس|telegram|تيليجرام|تلجرام|snapchat|سناب|instagram|انستا)/i;

export function containsPhoneOrLink(text) {
  const norm = normalizeModerationText(text);
  if (!norm) return false;

  if (URL_EXPLICIT_RE.test(norm) || DOMAIN_RE.test(norm) || EMAIL_RE.test(norm)) {
    return true;
  }

  const compactDigits = norm.replace(/[\s\-_.()/\\]+/g, '');
  if (/\+?[0-9]{7,15}/.test(compactDigits)) {
    return true;
  }

  if (
    PLATFORM_HANDLE_RE.test(norm) &&
    (/@[a-z0-9._]{3,}/i.test(norm) || /[0-9]{5,}/.test(compactDigits))
  ) {
    return true;
  }

  return false;
}

export function findBannedWord(text, bannedWords = []) {
  const norm = normalizeModerationText(text);
  if (!norm || !Array.isArray(bannedWords) || bannedWords.length === 0) return null;

  const padded = ` ${norm.replace(/[^\p{L}\p{N}_]+/gu, ' ')} `;
  for (const item of bannedWords) {
    const rawWord = typeof item === 'string' ? item : item?.word;
    const normWord = normalizeModerationText(rawWord).trim();
    if (!normWord) continue;
    if (padded.includes(` ${normWord} `)) return rawWord;
    if (normWord.length >= 4 && norm.includes(normWord)) return rawWord;
  }
  return null;
}

export function validateCrushOutgoingMessage({
  body = '',
  isFreeMessage = false,
  bannedWords = [],
} = {}) {
  const text = String(body || '').trim();
  if (!text) return { ok: false, error: 'empty_message' };

  const banned = findBannedWord(text, bannedWords);
  if (banned) {
    return { ok: false, error: 'message_contains_banned_word' };
  }

  if (isFreeMessage && containsPhoneOrLink(text)) {
    return { ok: false, error: 'free_message_contact_blocked' };
  }

  return { ok: true, error: null };
}
