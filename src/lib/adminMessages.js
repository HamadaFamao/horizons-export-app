export const ADMIN_MESSAGE_BUCKET = 'admin-content';
export const FAMO_SYSTEM_LOGO = '/branding/famo-mark-approved-transparent.png';
export const FAMO_READ_EVENT = 'famo-system-read';

// System Inbox never reads or writes private-chat tables.
export async function loadFamoMessages(client, userId, { before, recipientId, limit = 50, signMedia = true } = {}) {
  if (!userId) return [];
  let query = client.from('admin_messages')
    .select('id,title,content,media_path,sent_at,created_at,message_recipients!inner(id,is_read,read_at)')
    .eq('message_recipients.user_id', userId).eq('status', 'sent')
    .contains('delivery_method', ['in_app'])
    .order('sent_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).limit(limit);
  if (before?.sent_at) query = query.or(`sent_at.lt.${before.sent_at},and(sent_at.eq.${before.sent_at},id.lt.${before.message_id}),sent_at.is.null`);
  else if (before) query = query.is('sent_at', null).lt('id', before.message_id);
  if (recipientId) query = query.eq('message_recipients.id', recipientId);
  const { data, error } = await query;
  if (error) throw error;
  return Promise.all((data || []).map(async message => {
    const recipient = message.message_recipients[0];
    let mediaUrl = null;
    if (signMedia && message.media_path) {
      try {
        const signed = await client.storage.from(ADMIN_MESSAGE_BUCKET).createSignedUrl(message.media_path, 3600);
        mediaUrl = signed.data?.signedUrl || null;
      } catch { /* Keep text available; the screen provides attachment retry. */ }
    }
    return { ...message, message_id: message.id, id: recipient.id, is_read: recipient.is_read,
      created_at: message.sent_at || message.created_at, mediaUrl };
  }));
}

export async function markFamoMessagesRead(client, userId, ids) {
  if (!userId || !ids.length) return;
  const { error } = await client.from('message_recipients')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId).eq('is_read', false).in('id', ids);
  if (error) throw error;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(FAMO_READ_EVENT));
}
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' };

export function validateAdminAttachment(file) {
  if (!file) return;
  if (file.size === 0) throw new Error('The selected file is empty. Please choose another file.');
  if (!TYPES[file.type]) throw new Error('Unsupported file format. Use JPG/PNG/WebP/GIF images or MP4/WebM/MOV videos.');
  const limit = file.type.startsWith('video/') ? 100 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > limit) throw new Error(`File size exceeds ${limit / 1024 / 1024}MB.`);
}

// Keep the same request ID after an uncertain network result: retry cannot duplicate delivery.
export async function submitAdminMessage(client, { requestId, userId, file, ...message }) {
  validateAdminAttachment(file);
  let mediaPath = null;
  if (file) {
    mediaPath = `admin-messages/${userId}/${requestId}.${TYPES[file.type]}`;
    const { error } = await client.storage.from(ADMIN_MESSAGE_BUCKET).upload(mediaPath, file, { upsert: false, contentType: file.type });
    // A previous attempt may already have uploaded this immutable object.
    if (error && String(error.statusCode) !== '409' && error.message !== 'The resource already exists') {
      throw new Error(`File upload failed: ${error.message}`);
    }
  }
  const { data, error } = await client.rpc('send_admin_system_message', {
    p_request_id: requestId,
    p_title: message.title || null,
    p_content: message.content,
    p_media_path: mediaPath,
    p_message_types: message.messageTypes,
    p_delivery_methods: message.deliveryMethods,
    p_segments: message.segments,
    p_scheduled_at: message.scheduledAt || null,
  });
  if (error) throw new Error(error.message || 'Could not send message. You can safely retry.');
  if (!data?.success) throw new Error(data?.error || 'Server did not confirm saving the message.');
  return data;
}

export async function loadAdminNotifications(client) {
  const { data, error } = await client.rpc('get_my_admin_system_messages');
  if (error) throw error;
  const rows = await Promise.all((data?.messages || []).map(async (row) => {
    let mediaUrl = null;
    let mediaError = false;
    if (row.media_path) {
      try {
        const signed = await client.storage.from(ADMIN_MESSAGE_BUCKET).createSignedUrl(row.media_path, 3600);
        mediaUrl = signed.data?.signedUrl || null;
      } catch {
        // A failed attachment must not hide the text or other notifications.
      }
      mediaError = !mediaUrl;
    }
    return { ...row, id: `admin:${row.id}`, recipient_id: row.id, type: 'admin_system', actor_name: 'Famo', actor_avatar: FAMO_SYSTEM_LOGO, mediaUrl, mediaError };
  }));
  return { rows, unread: data?.unread || 0 };
}
