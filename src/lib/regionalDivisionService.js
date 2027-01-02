import { supabase } from '@/lib/supabaseClient';

/**
 * Pure helper to preview a regional division commission in whole Coins.
 * Mirrors SQL `floor(base_coins * rate_pct / 100.0)` with a 0..15% clamp.
 */
export function computeDivisionCommissionPreview(baseCoins, ratePct) {
  const numericBase = Number(baseCoins);
  const numericRate = Number(ratePct);
  const safeBase = Number.isFinite(numericBase) ? Math.max(0, numericBase) : 0;
  const safeRate = Number.isFinite(numericRate)
    ? Math.min(15, Math.max(0, numericRate))
    : 0;
  return Math.floor((safeBase * safeRate) / 100);
}

function buildDivisionRpcError(code, message, payload = null) {
  const err = new Error(message || code || 'regional_division_rpc_failed');
  err.code = code || 'regional_division_rpc_failed';
  if (payload && typeof payload === 'object') {
    err.payload = payload;
  }
  return err;
}

async function callDivisionRpc(fnName, params, fallbackCode) {
  const { data, error } =
    params === undefined
      ? await supabase.rpc(fnName)
      : await supabase.rpc(fnName, params);

  if (error) {
    throw buildDivisionRpcError(error.code || fallbackCode || fnName, error.message);
  }
  if (data && !Array.isArray(data) && data.success === false) {
    throw buildDivisionRpcError(
      data.error || fallbackCode || fnName,
      data.message || data.error,
      data
    );
  }
  return data;
}

/**
 * Fetch the signed-in partner's scoped Regional Division portal data.
 * Returns `{ success: true, has_access: false }` when the user has no division assignment.
 */
export async function getMyRegionalDivisionPortal() {
  const { data, error } = await supabase.rpc('get_my_regional_division_portal');
  if (error) {
    throw buildDivisionRpcError(
      error.code || 'get_regional_division_portal_failed',
      error.message
    );
  }
  return data || { success: false, has_access: false };
}

/**
 * Admin HQ: list all regional divisions with KPIs, staff roster, and recent earnings.
 */
export async function adminListRegionalDivisions() {
  const data = await callDivisionRpc(
    'admin_list_regional_divisions',
    undefined,
    'admin_list_regional_divisions_failed'
  );
  return Array.isArray(data) ? data : [];
}

/**
 * Admin HQ: create or update a regional division.
 */
export async function adminUpsertRegionalDivision(payload) {
  const cleanPayload = payload && typeof payload === 'object' ? payload : {};
  const data = await callDivisionRpc(
    'admin_upsert_regional_division',
    { p_payload: cleanPayload },
    'admin_upsert_regional_division_failed'
  );
  return data ?? {};
}

/**
 * Admin HQ: assign (or unassign with divisionId = null) an agency or recharge agent to a division.
 */
export async function adminAssignEntityToDivision({
  divisionId = null,
  entityType,
  entityId,
}) {
  const cleanType = String(entityType || '').trim().toLowerCase();
  if (cleanType !== 'agency' && cleanType !== 'recharge_agent') {
    throw buildDivisionRpcError('invalid_entity_type', 'Invalid entity type');
  }
  const cleanEntityId =
    entityId === null || entityId === undefined ? '' : String(entityId).trim();
  if (!cleanEntityId) {
    throw buildDivisionRpcError('entity_id_required', 'Entity ID is required');
  }

  const data = await callDivisionRpc(
    'admin_assign_entity_to_division',
    {
      p_division_id: divisionId || null,
      p_entity_type: cleanType,
      p_entity_id: cleanEntityId,
    },
    'admin_assign_entity_to_division_failed'
  );
  return data ?? {};
}

/**
 * Admin HQ: add, update role, or toggle active status for a regional division staff member.
 */
export async function adminManageDivisionStaff({
  divisionId,
  profileId,
  role = 'coordinator',
  isActive = true,
}) {
  const parsedProfileId = Number(profileId);
  if (!divisionId) {
    throw buildDivisionRpcError('division_id_required', 'Division ID is required');
  }
  if (!Number.isFinite(parsedProfileId) || parsedProfileId <= 0) {
    throw buildDivisionRpcError('invalid_profile_id', 'Valid Profile ID is required');
  }

  const data = await callDivisionRpc(
    'admin_manage_division_staff',
    {
      p_division_id: divisionId,
      p_profile_id: Math.trunc(parsedProfileId),
      p_role: role || 'coordinator',
      p_is_active: Boolean(isActive),
    },
    'admin_manage_division_staff_failed'
  );
  return data ?? {};
}

/**
 * Admin HQ: reverse a paid division commission earning and claw back Coins from director wallet.
 */
export async function adminReverseDivisionEarning(earningId, reason = null) {
  if (!earningId) {
    throw buildDivisionRpcError('earning_id_required', 'Earning ID is required');
  }
  const data = await callDivisionRpc(
    'admin_reverse_division_earning',
    {
      p_earning_id: earningId,
      p_reason: reason ? String(reason).trim() : null,
    },
    'admin_reverse_division_earning_failed'
  );
  return data ?? {};
}

/**
 * Regional Division Director: directly transfer/sell Coins (0% platform fee)
 * either to an active Recharge Agent's sellable inventory OR directly to any user's wallet.
 */
export async function regionalDirectorTransferCoins({
  targetType,
  targetProfileId,
  amountCoins,
  note = '',
}) {
  const cleanType = String(targetType || '').trim().toLowerCase();
  if (cleanType !== 'recharge_agent' && cleanType !== 'user') {
    throw buildDivisionRpcError('invalid_target_type', 'Invalid recipient type');
  }
  const parsedProfileId = Number(targetProfileId);
  if (!Number.isInteger(parsedProfileId) || parsedProfileId <= 0) {
    throw buildDivisionRpcError('invalid_target_profile_id', 'Valid Profile ID is required');
  }
  const parsedAmount = Number(amountCoins);
  if (!Number.isInteger(parsedAmount) || parsedAmount < 100) {
    throw buildDivisionRpcError('amount_below_minimum', 'Minimum transfer is 100 Coins');
  }
  const cleanNote = note ? String(note).trim().slice(0, 200) : null;

  const data = await callDivisionRpc(
    'regional_director_transfer_coins',
    {
      p_target_type: cleanType,
      p_target_profile_id: parsedProfileId,
      p_amount_coins: parsedAmount,
      p_note: cleanNote || null,
    },
    'regional_director_transfer_coins_failed'
  );
  return data ?? {};
}

/**
 * Admin HQ: award a competition win bonus to a Regional Division using one of the 6 programmed tiers.
 */
export async function adminAwardDivisionCompetitionBonus({
  divisionId,
  sourceKind,
  baseCoins,
  referenceLabel = null,
  agencyId = null,
}) {
  if (!divisionId) {
    throw buildDivisionRpcError('division_id_required', 'Division ID is required');
  }
  const cleanBase = Math.trunc(Number(baseCoins || 0));
  if (!Number.isFinite(cleanBase) || cleanBase <= 0) {
    throw buildDivisionRpcError('invalid_base_coins', 'Base prize Coins must be greater than zero');
  }
  const data = await callDivisionRpc(
    'admin_award_division_competition_bonus',
    {
      p_division_id: divisionId,
      p_source_kind: String(sourceKind || '').trim().toLowerCase(),
      p_base_coins: cleanBase,
      p_reference_label: referenceLabel ? String(referenceLabel).trim().slice(0, 60) : null,
      p_agency_id: agencyId || null,
    },
    'admin_award_division_competition_bonus_failed'
  );
  return data ?? {};
}

/**
 * Public lookup: returns official Regional Director / Staff badge info for any profile UUID.
 */
export async function getUserRegionalDivisionBadge(userId) {
  if (!userId) return { has_badge: false };
  const { data, error } = await supabase.rpc('get_user_regional_division_badge', {
    p_user_id: userId,
  });
  if (error) return { has_badge: false };
  return data || { has_badge: false };
}

/**
 * Granular permission flags that a Regional Division Director can grant
 * to up to 12 assistants / coordinators.
 */
export const DIVISION_STAFF_PERMISSIONS = [
  {
    key: 'can_view_analytics',
    en: 'View Agency Performance & Analytics',
    ar: 'عرض أداء وأرباح العائلات والوكالات',
  },
  {
    key: 'can_recruit_partners',
    en: 'Generate Partner Recruitment Links',
    ar: 'إنشاء روابط استقطاب وترشيح الوكالات',
  },
  {
    key: 'can_review_withdrawals',
    en: 'Pre-Review Agent Withdrawal Proofs',
    ar: 'مراجعة إيصالات سحب وكلاء الشحن',
  },
  {
    key: 'can_moderate_temp_ban',
    en: 'Issue 5–60 Min Temp Bans (Escalated to HQ)',
    ar: 'الحظر المؤقت 5–60 دقيقة مع إبلاغ الإدارة',
  },
  {
    key: 'can_view_earnings',
    en: 'View Earnings & Cash Withdrawal History',
    ar: 'عرض سجل الأرباح والعمولات',
  },
  {
    key: 'can_review_events',
    en: 'Review & Approve Routed Creator Events',
    ar: 'مراجعة واعتماد الفعاليات المحالة للإدارة',
  },
];

export const MAX_DIVISION_STAFF = 12;

export async function regionalDivisionCreatePartnerOffer(payload) {
  return callDivisionRpc(
    'regional_division_create_partner_offer',
    { p_payload: payload && typeof payload === 'object' ? payload : {} },
    'regional_division_create_partner_offer_failed'
  );
}

export async function regionalDivisionListAgentWithdrawalSplits(status = 'all') {
  const res = await callDivisionRpc(
    'regional_division_list_agent_withdrawal_splits',
    { p_status: status || 'all' },
    'regional_division_list_agent_withdrawal_splits_failed'
  );
  return Array.isArray(res?.splits) ? res.splits : [];
}

export async function regionalDivisionReviewWithdrawalSplit({
  splitId,
  decision,
  verifiedAmountUsd = null,
  note = null,
}) {
  return callDivisionRpc(
    'regional_division_review_withdrawal_split',
    {
      p_split_id: Number(splitId),
      p_decision: String(decision || '').trim().toLowerCase(),
      p_verified_amount_usd:
        verifiedAmountUsd === null || verifiedAmountUsd === '' || verifiedAmountUsd === undefined
          ? null
          : Number(verifiedAmountUsd),
      p_note: note ? String(note).trim() : null,
    },
    'regional_division_review_withdrawal_split_failed'
  );
}

export async function regionalDirectorUpsertStaff({
  profileId,
  role = 'coordinator',
  title = null,
  permissions = {},
  isActive = true,
}) {
  return callDivisionRpc(
    'regional_director_upsert_staff',
    {
      p_profile_id: Math.trunc(Number(profileId)),
      p_role: role || 'coordinator',
      p_title: title ? String(title).trim() : null,
      p_permissions: permissions && typeof permissions === 'object' ? permissions : {},
      p_is_active: Boolean(isActive),
    },
    'regional_director_upsert_staff_failed'
  );
}

export async function regionalDirectorRemoveStaff(staffId) {
  return callDivisionRpc(
    'regional_director_remove_staff',
    { p_staff_id: staffId },
    'regional_director_remove_staff_failed'
  );
}

export async function regionalDirectorRequestCashWithdrawal({
  coinsRequested,
  payoutMethod,
  payoutDetails = {},
  note = null,
}) {
  return callDivisionRpc(
    'regional_director_request_cash_withdrawal',
    {
      p_coins_requested: Math.trunc(Number(coinsRequested)),
      p_payout_method: String(payoutMethod || '').trim().toLowerCase(),
      p_payout_details: payoutDetails && typeof payoutDetails === 'object' ? payoutDetails : {},
      p_note: note ? String(note).trim() : null,
    },
    'regional_director_request_cash_withdrawal_failed'
  );
}

export async function regionalDivisionListModerationTargets(search = '') {
  return callDivisionRpc(
    'regional_division_list_moderation_targets',
    { p_search: String(search || '').trim() },
    'regional_division_list_moderation_targets_failed'
  );
}

export async function regionalDivisionIssueTempBan({
  targetType,
  targetId,
  durationMinutes,
  category = 'local_law_violation',
  reason,
}) {
  return callDivisionRpc(
    'regional_division_issue_temp_ban',
    {
      p_target_type: String(targetType || '').trim().toLowerCase(),
      p_target_id: String(targetId || '').trim(),
      p_duration_minutes: Math.trunc(Number(durationMinutes)),
      p_category: String(category || 'local_law_violation').trim().toLowerCase(),
      p_reason: String(reason || '').trim(),
    },
    'regional_division_issue_temp_ban_failed'
  );
}

export async function adminListRegionalCashWithdrawals(status = 'all') {
  const res = await callDivisionRpc(
    'admin_list_regional_cash_withdrawals',
    { p_status: status || 'all' },
    'admin_list_regional_cash_withdrawals_failed'
  );
  return Array.isArray(res) ? res : [];
}

export async function adminReviewRegionalCashWithdrawal({
  requestId,
  decision,
  adminNote = null,
}) {
  return callDivisionRpc(
    'admin_review_regional_cash_withdrawal',
    {
      p_request_id: Number(requestId),
      p_decision: String(decision || '').trim().toLowerCase(),
      p_admin_note: adminNote ? String(adminNote).trim() : null,
    },
    'admin_review_regional_cash_withdrawal_failed'
  );
}

export async function adminListRegionalModerationActions(status = 'all') {
  const res = await callDivisionRpc(
    'admin_list_regional_moderation_actions',
    { p_status: status || 'all' },
    'admin_list_regional_moderation_actions_failed'
  );
  return Array.isArray(res) ? res : [];
}

export async function adminReviewRegionalModerationAction({
  actionId,
  decision,
  extendHours = null,
  note = null,
}) {
  return callDivisionRpc(
    'admin_review_regional_moderation_action',
    {
      p_action_id: actionId,
      p_decision: String(decision || '').trim().toLowerCase(),
      p_extend_hours: extendHours ? Math.trunc(Number(extendHours)) : null,
      p_note: note ? String(note).trim() : null,
    },
    'admin_review_regional_moderation_action_failed'
  );
}
