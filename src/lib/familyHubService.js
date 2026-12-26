import { supabase } from '@/lib/supabaseClient';

function buildFamilyHubError(code, message) {
  const err = new Error(message || code || 'family_hub_rpc_failed');
  err.code = code || 'family_hub_rpc_failed';
  return err;
}

async function callFamilyHubRpc(fnName, params) {
  const { data, error } =
    params === undefined
      ? await supabase.rpc(fnName)
      : await supabase.rpc(fnName, params);
  if (error) {
    throw buildFamilyHubError(error.code || fnName, error.message);
  }
  if (data && !Array.isArray(data) && data.success === false) {
    throw buildFamilyHubError(data.error || fnName, data.message || data.error);
  }
  return data;
}

export async function getFamilyMemberGemsLedger({
  agencyId,
  memberUserId,
  cycleMonth = null,
  limit = 80,
}) {
  return callFamilyHubRpc('get_family_member_gems_ledger', {
    p_agency_id: agencyId,
    p_member_user_id: memberUserId,
    p_cycle_month: cycleMonth || null,
    p_limit: limit,
  });
}

export async function getMyGemsWalletLedger({ cycleMonth = null, limit = 80 } = {}) {
  return callFamilyHubRpc('get_my_gems_wallet_ledger', {
    p_cycle_month: cycleMonth || null,
    p_limit: limit,
  });
}

export async function syncMyLeaderCommissionToWallet() {
  return callFamilyHubRpc('sync_my_leader_commission_to_wallet', undefined);
}

export async function getFamilyHubInsights({ agencyId, cycleMonth = null }) {
  return callFamilyHubRpc('get_family_hub_insights', {
    p_agency_id: agencyId,
    p_cycle_month: cycleMonth || null,
  });
}

export async function listFamilyMeetingMessages({ familyId, meetingId, limit = 200 }) {
  return callFamilyHubRpc('list_family_meeting_messages', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_limit: limit,
  });
}

export async function sendFamilyMeetingMessage({ familyId, meetingId, content }) {
  return callFamilyHubRpc('send_family_meeting_message', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_content: content,
  });
}

export async function toggleFamilyMeetingHand({
  familyId,
  meetingId,
  raised,
  targetUserId = null,
}) {
  return callFamilyHubRpc('toggle_family_meeting_hand', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_raised: Boolean(raised),
    p_target_user_id: targetUserId || null,
  });
}

export async function familyMeetingUnmuteMember({ familyId, meetingId, targetUserId }) {
  return callFamilyHubRpc('family_meeting_unmute_member', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_target_user_id: targetUserId,
  });
}

export async function getFamilyRecordingQuota(familyId) {
  return callFamilyHubRpc('get_family_recording_quota', { p_family_id: familyId });
}

export async function purchaseFamilyRecordingHour(familyId) {
  return callFamilyHubRpc('purchase_family_recording_hour', { p_family_id: familyId });
}

export async function saveFamilyMeetingRecording({
  familyId,
  meetingId,
  storagePath,
  durationSeconds,
  sizeBytes = 0,
}) {
  return callFamilyHubRpc('save_family_meeting_recording', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_storage_path: storagePath,
    p_duration_seconds: durationSeconds,
    p_size_bytes: sizeBytes,
  });
}

export async function listFamilyMeetingSavedRecordings({ familyId, meetingId }) {
  return callFamilyHubRpc('list_family_meeting_saved_recordings', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
  });
}

export async function listFamilyMeetingAttachments({ familyId, meetingId }) {
  return callFamilyHubRpc('list_family_meeting_attachments', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
  });
}

export async function addFamilyMeetingAttachment({
  familyId,
  meetingId,
  fileName,
  mimeType,
  sizeBytes,
  fileUrl,
  storagePath,
}) {
  return callFamilyHubRpc('add_family_meeting_attachment', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_file_name: fileName,
    p_mime_type: mimeType,
    p_size_bytes: sizeBytes,
    p_file_url: fileUrl,
    p_storage_path: storagePath,
  });
}

export async function deleteFamilyMeetingAttachment({ familyId, attachmentId }) {
  return callFamilyHubRpc('delete_family_meeting_attachment', {
    p_family_id: familyId,
    p_attachment_id: attachmentId,
  });
}

export async function getFamilyMeetingSummary({ familyId, meetingId }) {
  return callFamilyHubRpc('get_family_meeting_summary', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
  });
}

export async function upsertFamilyMeetingSummary({
  familyId,
  meetingId,
  summaryText,
  keyPoints,
}) {
  return callFamilyHubRpc('upsert_family_meeting_summary', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_summary_text: summaryText,
    p_key_points: keyPoints,
  });
}

export async function syncFamilyMeetingPresence({
  familyId,
  meetingId,
  action,
  targetUserId = null,
}) {
  return callFamilyHubRpc('family_meeting_presence_sync', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_action: action,
    p_target_user_id: targetUserId || null,
  });
}

export async function sendFamilyMeetingInviteBlast({
  familyId,
  meetingId,
  meetingTitle = '',
}) {
  return callFamilyHubRpc('send_family_meeting_invite_blast', {
    p_family_id: familyId,
    p_meeting_id: meetingId,
    p_meeting_title: meetingTitle || null,
  });
}
