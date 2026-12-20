export const CHAT_ATTACHMENT_PREFIX = 'CHAT_ATTACHMENT_JSON:';
export const MAX_CHAT_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB
export const CHAT_ATTACHMENTS_BUCKET = 'chat-attachments';
export const CHAT_ATTACHMENTS_PUBLIC_ORIGIN =
  'https://wymywyrdahtahkfxxkkt.supabase.co/storage/v1/object/public/chat-attachments/';

export const ALLOWED_CHAT_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

export const ALLOWED_CHAT_FILE_TYPES = [
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-zip-compressed',
];

export const ALLOWED_CHAT_FILE_EXTENSIONS = [
  '.pdf',
  '.txt',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.zip',
];

export function sanitizeAttachmentFilename(rawName = 'file') {
  const cleaned = String(rawName || 'file')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 80);
  return cleaned || 'file';
}

export function validateChatAttachmentFile(file) {
  if (!file) return { ok: false, error: 'missing_file' };
  const size = Number(file.size || 0);
  if (!Number.isFinite(size) || size <= 0) {
    return { ok: false, error: 'empty_file' };
  }
  if (size > MAX_CHAT_ATTACHMENT_BYTES) {
    return { ok: false, error: 'file_too_large' };
  }

  const mime = String(file.type || '').toLowerCase().trim();
  const nameLower = String(file.name || '').toLowerCase().trim();

  if (ALLOWED_CHAT_IMAGE_TYPES.includes(mime)) {
    return { ok: true, kind: 'image' };
  }
  if (/\.(jpe?g|png|webp|gif)$/i.test(nameLower) && (!mime || mime.startsWith('image/'))) {
    return { ok: true, kind: 'image' };
  }

  if (ALLOWED_CHAT_FILE_TYPES.includes(mime)) {
    return { ok: true, kind: 'file' };
  }
  if (ALLOWED_CHAT_FILE_EXTENSIONS.some((ext) => nameLower.endsWith(ext))) {
    return { ok: true, kind: 'file' };
  }

  return { ok: false, error: 'unsupported_file_type' };
}

export function encodeChatAttachmentBody({
  kind = 'file',
  url = '',
  name = '',
  size = 0,
  mime = '',
  caption = '',
}) {
  const payload = {
    kind: kind === 'image' ? 'image' : 'file',
    url: String(url || '').trim(),
    name: String(name || '').trim().slice(0, 140),
    size: Math.max(0, Math.trunc(Number(size) || 0)),
    mime: String(mime || '').trim().slice(0, 120),
    caption: String(caption || '').trim().slice(0, 600),
  };
  return `${CHAT_ATTACHMENT_PREFIX}${JSON.stringify(payload)}`;
}

export function parseChatAttachmentBody(body) {
  if (typeof body !== 'string' || !body.startsWith(CHAT_ATTACHMENT_PREFIX)) {
    return null;
  }
  if (body.length > 16384) return null;
  try {
    const payload = JSON.parse(body.slice(CHAT_ATTACHMENT_PREFIX.length));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const rawUrl = String(payload.url || '').trim();
    if (!rawUrl || !rawUrl.startsWith(CHAT_ATTACHMENTS_PUBLIC_ORIGIN)) {
      return null;
    }
    const parsedUrl = new URL(rawUrl);
    if (
      parsedUrl.origin !== 'https://wymywyrdahtahkfxxkkt.supabase.co' ||
      !parsedUrl.pathname.startsWith('/storage/v1/object/public/chat-attachments/')
    ) {
      return null;
    }
    return {
      kind: payload.kind === 'image' ? 'image' : 'file',
      url: parsedUrl.href,
      name: String(payload.name || (payload.kind === 'image' ? 'Image' : 'File')).slice(0, 140),
      size: Math.max(0, Math.trunc(Number(payload.size) || 0)),
      mime: String(payload.mime || '').slice(0, 120),
      caption: String(payload.caption || '').slice(0, 600),
    };
  } catch {
    return null;
  }
}

export function formatFileSize(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
