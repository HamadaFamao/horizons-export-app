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
