export const FAMILY_CHAT_PATH = '/profile?space=family-chat';
export const maySend = context => !!context?.role && (!context.moderators_only || ['leader', 'moderator'].includes(context.role));
export const mayDelete = (context, message, profileId) => !!context?.role && !message.deleted_at && (String(message.sender_profile_id) === String(profileId) || ['leader', 'moderator'].includes(context.role));
export function mentionSuggestions(text, members) {
  const match = text.match(/(?:^|\s)@([^@\n]*)$/u);
  if (!match) return [];
  const query = match[1].toLocaleLowerCase();
  return members.filter(m => (m.name || '').toLocaleLowerCase().includes(query) || String(m.profile_id).startsWith(query)).slice(0, 8);
}
export function insertMention(text, member) {
  return text.replace(/@[^@\n]*$/u, `@${member.name || member.profile_id} `);
}
export function replyPreview(message) {
  if (!message) return 'Earlier message';
  if (message.deleted_at) return 'Message deleted';
  return message.content?.slice(0, 120) || ({ image: 'Photo', audio: 'Voice message', file: 'Attachment' }[message.content_type]) || 'Message';
}

export function familyChatError(error, fallback = 'Please try again.') {
  return ({ moderators_only: 'Only the Family Leader and Moderators can send messages right now.',
    family_membership_required: 'Your Family access has changed. Please reopen Headquarters.',
    reply_unavailable: 'That message is no longer available. Cancel the reply and try again.',
    mention_not_family_member: 'A mentioned person is no longer in this Family. Please update the mention.',
    message_too_long: 'Please keep your message within 4,000 characters.',
    message_delete_not_allowed: 'Your role no longer allows deleting this message.' })[error?.message] || fallback;
}
