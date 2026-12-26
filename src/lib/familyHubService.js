import { supabase } from '@/lib/supabaseClient';

function buildFamilyHubError(code, message) {
  const err = new Error(message || code || 'family_hub_rpc_failed');
  err.code = code || 'family_hub_rpc_failed';
  return err;
}

async function callFamilyHubRpc(fnName, params) {
  const { data, error } = await supabase.rpc(fnName, params);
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
  limit = 60,
}) {
  return callFamilyHubRpc('get_family_member_gems_ledger', {
    p_agency_id: agencyId,
    p_member_user_id: memberUserId,
    p_cycle_month: cycleMonth || null,
    p_limit: limit,
  });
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
