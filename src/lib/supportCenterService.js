import { supabase } from '@/lib/supabaseClient';

const BUCKET = 'support-attachments';

export async function startOrGetSupportConversation(department, forceNew = false) {
  const { data, error } = await supabase.rpc('support_start_or_get_conversation', {
    p_department: department,
    p_force_new: Boolean(forceNew),
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_start_conversation');
  return data;
}

export async function listMySupportConversations() {
  const { data, error } = await supabase.rpc('support_list_my_conversations');
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_list_conversations');
  return Array.isArray(data.conversations) ? data.conversations : [];
}

export async function getSupportConversationDetail(conversationId) {
  const { data, error } = await supabase.rpc('support_get_conversation_detail', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_load_conversation');
  return data;
}

export async function sendSupportUserMessage({
  conversationId,
  body,
  attachmentPath = null,
  attachmentName = null,
}) {
  const { data, error } = await supabase.rpc('support_user_send_message', {
    p_conversation_id: conversationId,
    p_body: body || '',
    p_attachment_path: attachmentPath,
    p_attachment_name: attachmentName,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_send_message');
  return data;
}

export async function sendAiSupportMessage({
  conversationId,
  message,
  language = 'en',
  attachmentPath = null,
  attachmentName = null,
}) {
  const { data, error } = await supabase.functions.invoke('support-ai-assistant', {
    body: {
      conversation_id: conversationId,
      message,
      language,
      attachment_path: attachmentPath,
      attachment_name: attachmentName,
    },
  });
  if (error) throw error;
  if (data?.ok === false) throw new Error(data?.error || 'ai_assistant_error');
  return data;
}

export async function escalateSupportToTicket({
  conversationId,
  subject = null,
  aiSummary = null,
  priority = 'normal',
}) {
  const { data, error } = await supabase.rpc('support_escalate_to_ticket', {
    p_conversation_id: conversationId,
    p_subject: subject,
    p_ai_summary: aiSummary,
    p_priority: priority,
    p_by_ai: false,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_open_ticket');
  return data;
}

export async function rateSupportTicket(conversationId, rating, comment = null) {
  const { data, error } = await supabase.rpc('support_rate_ticket', {
    p_conversation_id: conversationId,
    p_rating: Number(rating),
    p_comment: comment,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_rate_ticket');
  return data;
}

export async function uploadSupportAttachment(file, userId) {
  if (!file || !userId) throw new Error('missing_file_or_user');
  if (file.size > 5 * 1024 * 1024) throw new Error('file_too_large_5mb');
  const ext = String(file.name || 'file').split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const path = `${userId}/${safeName}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || 'application/octet-stream',
  });
  if (error) throw error;
  return { path, name: file.name || safeName };
}

export async function getSignedSupportAttachmentUrl(path) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
  if (error) return null;
  return data?.signedUrl || null;
}

// === Admin Support Desk RPCs ===

export async function adminListSupportTickets({
  department = 'all',
  status = 'all',
  assignedTo = 'all',
  search = '',
} = {}) {
  const { data, error } = await supabase.rpc('admin_support_list_tickets', {
    p_department: department,
    p_status: status,
    p_assigned_to: assignedTo,
    p_search: search || null,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_list_tickets');
  return data;
}

export async function adminGetSupportOpenCount() {
  const { data, error } = await supabase.rpc('admin_support_get_open_count');
  if (error) return 0;
  return Number(data || 0);
}

export async function adminClaimSupportTicket(conversationId) {
  const { data, error } = await supabase.rpc('admin_support_claim_ticket', {
    p_conversation_id: conversationId,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_claim_ticket');
  return data;
}

export async function adminReplySupportTicket({
  conversationId,
  body,
  isInternal = false,
  attachmentPath = null,
  attachmentName = null,
  markResolved = false,
}) {
  const { data, error } = await supabase.rpc('admin_support_reply_ticket', {
    p_conversation_id: conversationId,
    p_body: body || '',
    p_is_internal: Boolean(isInternal),
    p_attachment_path: attachmentPath,
    p_attachment_name: attachmentName,
    p_mark_resolved: Boolean(markResolved),
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_reply_ticket');
  return data;
}

export async function adminTransferSupportTicket({
  conversationId,
  toStaffId,
  note = null,
  newDepartment = null,
}) {
  const { data, error } = await supabase.rpc('admin_support_transfer_ticket', {
    p_conversation_id: conversationId,
    p_to_staff_id: toStaffId,
    p_note: note,
    p_new_department: newDepartment || null,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_transfer_ticket');
  return data;
}

export async function adminUpdateSupportTicketMeta({
  conversationId,
  department = null,
  status = null,
  priority = null,
}) {
  const { data, error } = await supabase.rpc('admin_support_update_ticket_meta', {
    p_conversation_id: conversationId,
    p_department: department,
    p_status: status,
    p_priority: priority,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_update_ticket');
  return data;
}

export async function adminListCommonIssues({ department = 'all', status = 'all' } = {}) {
  const { data, error } = await supabase.rpc('admin_support_list_common_issues', {
    p_department: department,
    p_status: status,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_list_common_issues');
  return Array.isArray(data.issues) ? data.issues : [];
}

export async function adminUpdateCommonIssue({
  issueId,
  status = null,
  department = null,
  assignedStaffId = null,
  resolutionNote = null,
}) {
  const { data, error } = await supabase.rpc('admin_support_update_common_issue', {
    p_issue_id: issueId,
    p_status: status,
    p_department: department,
    p_assigned_staff_id: assignedStaffId,
    p_resolution_note: resolutionNote,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_update_issue');
  return data;
}

export async function adminGetSupportStaffMetrics(period = 'week') {
  const { data, error } = await supabase.rpc('admin_support_staff_metrics', {
    p_period: period,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_load_metrics');
  return Array.isArray(data.metrics) ? data.metrics : [];
}

export async function adminListSupportCannedReplies(department = null) {
  const { data, error } = await supabase.rpc('admin_support_list_canned_replies', {
    p_department: department,
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_list_canned_replies');
  return Array.isArray(data.replies) ? data.replies : [];
}

export async function adminSaveSupportCannedReply({
  id = null,
  department = 'all',
  title = '',
  body = '',
  remove = false,
}) {
  const { data, error } = await supabase.rpc('admin_support_save_canned_reply', {
    p_id: id,
    p_department: department,
    p_title: title,
    p_body: body,
    p_delete: Boolean(remove),
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error || 'failed_to_save_canned_reply');
  return data;
}
