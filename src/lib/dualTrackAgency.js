import { supabase } from '@/lib/supabaseClient';

export const AGENCY_TRACKS = {
  CREATOR_MANAGEMENT: 'creator_management',
  AD_AGENCY: 'ad_agency',
  HYBRID: 'hybrid',
};

export const DEFAULT_DUAL_TRACK_CONFIG = {
  creator_referral_rate_pct: 5,
  creator_referral_window_days: 90,
  ad_agency_commission_pct: 8,
  ad_agency_new_client_referral_rate_pct: 5,
  ad_agency_new_client_window_days: 90,
  promo_card_presets_coins: [5000, 15000, 30000, 50000, 100000],
};

export const ALL_AD_FORMATS = [
  'promoted_post',
  'promoted_room_live',
  'banner',
  'carousel_shelf',
];

export function normalizeAgencyTrack(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === AGENCY_TRACKS.HYBRID) return AGENCY_TRACKS.HYBRID;
  if (normalized === AGENCY_TRACKS.AD_AGENCY) return AGENCY_TRACKS.AD_AGENCY;
  return AGENCY_TRACKS.CREATOR_MANAGEMENT;
}

export function hasCreatorTrack(agencyOrType) {
  if (agencyOrType && typeof agencyOrType === 'object') {
    if (typeof agencyOrType.supportsCreatorManagement === 'boolean') {
      return agencyOrType.supportsCreatorManagement;
    }
    if (typeof agencyOrType.supports_creator_management === 'boolean') {
      return agencyOrType.supports_creator_management;
    }
    const track = normalizeAgencyTrack(
      agencyOrType.agencyType ?? agencyOrType.agency_type ?? agencyOrType.family_type
    );
    return track === AGENCY_TRACKS.CREATOR_MANAGEMENT || track === AGENCY_TRACKS.HYBRID;
  }
  const track = normalizeAgencyTrack(agencyOrType);
  return track === AGENCY_TRACKS.CREATOR_MANAGEMENT || track === AGENCY_TRACKS.HYBRID;
}

export function hasAdAgencyTrack(agencyOrType) {
  if (agencyOrType && typeof agencyOrType === 'object') {
    if (typeof agencyOrType.supportsAdAgency === 'boolean') {
      return agencyOrType.supportsAdAgency;
    }
    if (typeof agencyOrType.supports_ad_agency === 'boolean') {
      return agencyOrType.supports_ad_agency;
    }
    const track = normalizeAgencyTrack(
      agencyOrType.agencyType ?? agencyOrType.agency_type ?? agencyOrType.family_type
    );
    return track === AGENCY_TRACKS.AD_AGENCY || track === AGENCY_TRACKS.HYBRID;
  }
  const track = normalizeAgencyTrack(agencyOrType);
  return track === AGENCY_TRACKS.AD_AGENCY || track === AGENCY_TRACKS.HYBRID;
}

export function computeSponsorshipBreakdown(
  budgetCoins,
  platformFeePct = 15,
  agencySplitPct = 10
) {
  const rawBudget = Number(budgetCoins);
  const budget = Number.isFinite(rawBudget) ? Math.max(0, Math.floor(rawBudget)) : 0;
  const rawFee = Number(platformFeePct);
  const feePct = Number.isFinite(rawFee) ? Math.min(30, Math.max(0, rawFee)) : 15;
  const rawSplit = Number(agencySplitPct);
  const splitPct = Number.isFinite(rawSplit)
    ? Math.round(Math.min(50, Math.max(0, rawSplit)) * 100) / 100
    : 10;

  const platformFeeCoins = Math.floor((budget * feePct) / 100);
  const netPool = Math.max(0, budget - platformFeeCoins);
  const agencyCoins = Math.floor((netPool * splitPct) / 100);
  const creatorCoins = Math.max(0, netPool - agencyCoins);

  return {
    budgetCoins: budget,
    platformFeePct: feePct,
    agencySplitPct: splitPct,
    platformFeeCoins,
    netPool,
    agencyCoins,
    creatorCoins,
  };
}

export function clampRatePct(value, max = 15) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const upper = Number.isFinite(Number(max)) ? Math.max(0, Number(max)) : 15;
  return Math.min(upper, Math.max(0, num));
}

export function clampWindowDays(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 90;
  return Math.min(90, Math.max(30, Math.round(num)));
}

export function computeCommissionCoins(amountCoins, ratePct) {
  const amount = Math.max(0, Number(amountCoins) || 0);
  return Math.floor((amount * clampRatePct(ratePct)) / 100);
}

export function computePromoCardAvailable(card) {
  const total = Number(card?.total_coins || 0);
  const spent = Number(card?.spent_coins || 0);
  const reserved = Number(card?.reserved_coins || 0);
  const refunded = Number(card?.refunded_coins || 0);
  if (!Number.isFinite(total)) return 0;
  return Math.max(
    0,
    total -
      (Number.isFinite(spent) ? spent : 0) -
      (Number.isFinite(reserved) ? reserved : 0) -
      (Number.isFinite(refunded) ? refunded : 0)
  );
}

function normalizeOrigin(origin) {
  const fallback =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://getfamo.com';
  return String(origin || fallback).replace(/\/+$/, '');
}

export function buildReferralShareUrl(origin, referralCode) {
  const code = String(referralCode || '').trim();
  if (!code) return '';
  return `${normalizeOrigin(origin)}/?ref=${encodeURIComponent(code)}`;
}

export function buildDelegationShareUrl(origin, inviteToken, referralCode = '') {
  const token = String(inviteToken || '').trim();
  if (!token) return '';
  const ref = String(referralCode || '').trim();
  return `${normalizeOrigin(origin)}/ads?tab=delegations&delegate=${encodeURIComponent(token)}${
    ref ? `&ref=${encodeURIComponent(ref)}` : ''
  }`;
}

export function buildAdAgencyApplyUrl(origin, agencyCode, referredByProfileId = null) {
  const code = String(agencyCode || '').trim();
  if (!code) return '';
  const ref = referredByProfileId ? String(referredByProfileId).trim() : '';
  return `${normalizeOrigin(origin)}/ad-agency/apply/${encodeURIComponent(code)}${
    ref && /^\d+$/.test(ref) ? `?by=${encodeURIComponent(ref)}` : ''
  }`;
}

export function buildAdAgencyOffersUrl(origin, codeOrId) {
  const key = String(codeOrId || '').trim();
  if (!key) return '';
  return `${normalizeOrigin(origin)}/ad-agency/offers/${encodeURIComponent(key)}`;
}

export async function getAdAgencyPublicOffers(codeOrId) {
  return callDualTrackRpc(
    'get_ad_agency_public_offers',
    { p_code_or_id: String(codeOrId || '').trim() },
    'get_ad_agency_public_offers_failed'
  );
}

export async function listMyAdAgencyPackages(agencyId) {
  return callDualTrackRpc(
    'list_my_ad_agency_packages',
    { p_agency_id: agencyId },
    'list_my_ad_agency_packages_failed'
  );
}

export async function upsertAdAgencyPackage(agencyId, payload = {}) {
  return callDualTrackRpc(
    'upsert_ad_agency_package',
    {
      p_agency_id: agencyId,
      p_payload: payload || {},
    },
    'upsert_ad_agency_package_failed'
  );
}

export async function deleteAdAgencyPackage(packageId) {
  return callDualTrackRpc(
    'delete_ad_agency_package',
    { p_package_id: packageId },
    'delete_ad_agency_package_failed'
  );
}

export async function updateAdAgencyOffersProfile(agencyId, headline, intro) {
  return callDualTrackRpc(
    'update_ad_agency_offers_profile',
    {
      p_agency_id: agencyId,
      p_headline: String(headline || '').trim(),
      p_intro: String(intro || '').trim(),
    },
    'update_ad_agency_offers_profile_failed'
  );
}

export async function getMyCelebrityAdEligibility() {
  return callDualTrackRpc(
    'get_my_celebrity_ad_eligibility',
    undefined,
    'get_my_celebrity_ad_eligibility_failed'
  );
}

export async function upsertMyCelebrityAdProfile(payload = {}) {
  return callDualTrackRpc(
    'upsert_my_celebrity_ad_profile',
    { p_payload: payload || {} },
    'upsert_my_celebrity_ad_profile_failed'
  );
}

export async function listDiscoverableCelebrityCreators(agencyId, search = '') {
  return callDualTrackRpc(
    'list_discoverable_celebrity_creators',
    {
      p_agency_id: agencyId,
      p_search: search ? String(search).trim() : null,
    },
    'list_discoverable_celebrity_creators_failed'
  );
}

export async function sendAdAgencyCelebrityInvite({
  agencyId,
  creatorProfileId,
  message = null,
} = {}) {
  const num = Number(creatorProfileId);
  if (!Number.isFinite(num) || num <= 0) {
    throw buildRpcError('invalid_creator_profile_id', 'Valid creator profile ID is required');
  }
  return callDualTrackRpc(
    'send_ad_agency_celebrity_invite',
    {
      p_agency_id: agencyId,
      p_creator_profile_id: Math.trunc(num),
      p_message: message ? String(message).trim() : null,
    },
    'send_ad_agency_celebrity_invite_failed'
  );
}

export async function respondAdAgencyCelebrityInvite(collabId, decision, payload = {}) {
  return callDualTrackRpc(
    'respond_ad_agency_celebrity_invite',
    {
      p_collab_id: collabId,
      p_decision: String(decision || '').trim().toLowerCase(),
      p_payload: payload || {},
    },
    'respond_ad_agency_celebrity_invite_failed'
  );
}

export async function updateAdAgencyCelebrityTerms(collabId, payload = {}) {
  return callDualTrackRpc(
    'update_ad_agency_celebrity_terms',
    {
      p_collab_id: collabId,
      p_payload: payload || {},
    },
    'update_ad_agency_celebrity_terms_failed'
  );
}

export async function cancelAdAgencyCelebrityInvite(collabId) {
  return callDualTrackRpc(
    'cancel_ad_agency_celebrity_invite',
    { p_collab_id: collabId },
    'cancel_ad_agency_celebrity_invite_failed'
  );
}

export async function listAdAgencyCelebrityCollaborations(agencyId) {
  return callDualTrackRpc(
    'list_ad_agency_celebrity_collaborations',
    { p_agency_id: agencyId },
    'list_ad_agency_celebrity_collaborations_failed'
  );
}

export async function getMyImportantInboxSummary() {
  return callDualTrackRpc(
    'get_my_important_inbox_summary',
    undefined,
    'get_my_important_inbox_summary_failed'
  );
}

export async function listMyImportantInvitations(limit = 60) {
  return callDualTrackRpc(
    'list_my_important_invitations',
    { p_limit: Math.max(10, Math.min(100, Number(limit) || 60)) },
    'list_my_important_invitations_failed'
  );
}

export async function markMyImportantNotificationsRead(ids = null) {
  return callDualTrackRpc(
    'mark_my_important_notifications_read',
    { p_ids: Array.isArray(ids) && ids.length > 0 ? ids : null },
    'mark_my_important_notifications_read_failed'
  );
}

export async function submitAdAgencyClientRequest(agencyId, payload = {}) {
  return callDualTrackRpc(
    'submit_ad_agency_client_request',
    {
      p_agency_id: agencyId,
      p_payload: payload || {},
    },
    'submit_ad_agency_client_request_failed'
  );
}

export async function listAdAgencyClientRequests(agencyId) {
  return callDualTrackRpc(
    'list_ad_agency_client_requests',
    { p_agency_id: agencyId },
    'list_ad_agency_client_requests_failed'
  );
}

export async function updateAdAgencyClientRequestStatus(requestId, status, replyNote = null) {
  return callDualTrackRpc(
    'update_ad_agency_client_request_status',
    {
      p_request_id: requestId,
      p_status: String(status || '').trim().toLowerCase(),
      p_reply_note: replyNote ? String(replyNote).trim() : null,
    },
    'update_ad_agency_client_request_status_failed'
  );
}

function buildRpcError(code, message, payload = null) {
  const err = new Error(message || code || 'dual_track_rpc_failed');
  err.code = code || 'dual_track_rpc_failed';
  if (payload?.required_coins != null) {
    err.requiredCoins = Number(payload.required_coins);
  }
  if (payload?.available_coins != null) {
    err.availableCoins = Number(payload.available_coins);
  }
  if (payload?.min_budget_coins != null) {
    err.minBudgetCoins = Number(payload.min_budget_coins);
  }
  return err;
}

async function callDualTrackRpc(fnName, params, fallbackCode) {
  const { data, error } =
    params === undefined
      ? await supabase.rpc(fnName)
      : await supabase.rpc(fnName, params);

  if (error) {
    throw buildRpcError(error.code || fallbackCode || fnName, error.message);
  }
  if (data && data.success === false) {
    throw buildRpcError(data.error || fallbackCode || fnName, data.message || data.error, data);
  }
  return data ?? {};
}

export async function ensureMyReferralCode() {
  return callDualTrackRpc('ensure_my_referral_code', undefined, 'ensure_referral_code_failed');
}

export async function getMyAgencyGrowthHub(agencyId = null) {
  return callDualTrackRpc(
    'get_my_agency_growth_hub',
    agencyId ? { p_agency_id: agencyId } : undefined,
    'get_agency_growth_hub_failed'
  );
}

export async function adAgencyCreateDelegationInvite({
  clientProfileId = null,
  businessPageId = null,
  scopes = null,
  note = null,
  agencyId = null,
} = {}) {
  let parsedClientProfileId = null;
  if (clientProfileId !== null && clientProfileId !== undefined && String(clientProfileId).trim() !== '') {
    const num = Number(clientProfileId);
    if (!Number.isFinite(num) || num <= 0) {
      throw buildRpcError('invalid_client_profile_id', 'Invalid client profile ID');
    }
    parsedClientProfileId = Math.trunc(num);
  }

  return callDualTrackRpc(
    'ad_agency_create_delegation_invite',
    {
      p_client_profile_id: parsedClientProfileId,
      p_business_page_id: businessPageId || null,
      p_scopes: scopes || null,
      p_note: note ? String(note).trim() : null,
      p_agency_id: agencyId || null,
    },
    'create_delegation_invite_failed'
  );
}

export async function sendAdAgencyTeamInvite({
  agencyId,
  invitedProfileId,
  teamRole = 'designer',
  note = null,
} = {}) {
  const num = Number(invitedProfileId);
  if (!Number.isFinite(num) || num <= 0) {
    throw buildRpcError('invalid_profile_id', 'Valid profile ID is required');
  }
  return callDualTrackRpc(
    'send_ad_agency_team_invite',
    {
      p_agency_id: agencyId,
      p_invited_profile_id: Math.trunc(num),
      p_team_role: String(teamRole || 'designer').trim().toLowerCase(),
      p_note: note ? String(note).trim() : null,
    },
    'send_ad_team_invite_failed'
  );
}

export async function listMyAdTeamMembershipsAndInvites() {
  return callDualTrackRpc(
    'list_my_ad_team_memberships_and_invites',
    undefined,
    'list_ad_team_failed'
  );
}

export async function respondAdAgencyTeamInvite(inviteId, decision = 'accept') {
  return callDualTrackRpc(
    'respond_ad_agency_team_invite',
    {
      p_invite_id: inviteId,
      p_decision: String(decision || 'accept').trim().toLowerCase(),
    },
    'respond_ad_team_invite_failed'
  );
}

export async function listAdAgencyTeam(agencyId) {
  return callDualTrackRpc(
    'list_ad_agency_team',
    { p_agency_id: agencyId },
    'list_ad_agency_team_failed'
  );
}

export async function removeAdAgencyTeamMember(agencyId, memberUserId) {
  return callDualTrackRpc(
    'remove_ad_agency_team_member',
    {
      p_agency_id: agencyId,
      p_member_user_id: memberUserId,
    },
    'remove_ad_team_member_failed'
  );
}

export async function leaveAdAgencyTeam(agencyId) {
  return callDualTrackRpc(
    'leave_ad_agency_team',
    { p_agency_id: agencyId },
    'leave_ad_team_failed'
  );
}

export async function revokeAdAgencyTeamInvite(inviteId) {
  return callDualTrackRpc(
    'revoke_ad_agency_team_invite',
    { p_invite_id: inviteId },
    'revoke_ad_team_invite_failed'
  );
}

export async function getAdAgencyApplicationInfo(agencyCode) {
  return callDualTrackRpc(
    'get_ad_agency_application_info',
    { p_agency_code: String(agencyCode || '').trim() },
    'get_ad_agency_application_info_failed'
  );
}

export async function submitAdAgencyCreatorApplication(agencyCode, payload = {}) {
  return callDualTrackRpc(
    'submit_ad_agency_creator_application',
    {
      p_agency_code: String(agencyCode || '').trim(),
      p_payload: payload || {},
    },
    'submit_ad_agency_creator_application_failed'
  );
}

export async function listAdAgencyCreatorApplications(agencyId) {
  return callDualTrackRpc(
    'list_ad_agency_creator_applications',
    { p_agency_id: agencyId },
    'list_ad_agency_creator_applications_failed'
  );
}

export async function reviewAdAgencyCreatorApplication(applicationId, decision, note = null) {
  return callDualTrackRpc(
    'review_ad_agency_creator_application',
    {
      p_application_id: applicationId,
      p_decision: String(decision || '').trim().toLowerCase(),
      p_note: note ? String(note).trim() : null,
    },
    'review_ad_agency_creator_application_failed'
  );
}

export async function clientAuthorizeAdAgency({
  agencyId,
  businessPageId = null,
  scopes = null,
  note = null,
} = {}) {
  return callDualTrackRpc(
    'client_authorize_ad_agency',
    {
      p_agency_id: agencyId,
      p_business_page_id: businessPageId || null,
      p_scopes: scopes || null,
      p_note: note ? String(note).trim() : null,
    },
    'client_authorize_ad_agency_failed'
  );
}

export async function getMyAgencyPendingCounts(agencyId = null) {
  return callDualTrackRpc(
    'get_my_agency_pending_counts',
    agencyId ? { p_agency_id: agencyId } : undefined,
    'get_my_agency_pending_counts_failed'
  );
}

export async function getDelegationInvitePreview(inviteToken) {
  const token = String(inviteToken || '').trim();
  if (!token) {
    throw buildRpcError('invalid_token', 'Invite token is required');
  }
  return callDualTrackRpc(
    'get_delegation_invite_preview',
    { p_invite_token: token },
    'get_delegation_preview_failed'
  );
}

export async function clientRespondDelegation({
  delegationId = null,
  inviteToken = null,
  decision = 'accept',
  businessPageId = null,
  scopes = null,
} = {}) {
  return callDualTrackRpc(
    'client_respond_delegation',
    {
      p_delegation_id: delegationId || null,
      p_invite_token: inviteToken ? String(inviteToken).trim() : null,
      p_decision: decision || 'accept',
      p_business_page_id: businessPageId || null,
      p_scopes: scopes || null,
    },
    'respond_delegation_failed'
  );
}

export async function clientRevokeDelegation(delegationId) {
  return callDualTrackRpc(
    'client_revoke_delegation',
    { p_delegation_id: delegationId },
    'revoke_delegation_failed'
  );
}

export async function clientPurchasePromoCard({
  delegationId,
  totalCoins,
  businessPageId = null,
  allowedFormats = null,
  objectiveNote = null,
}) {
  return callDualTrackRpc(
    'client_purchase_promo_card',
    {
      p_delegation_id: delegationId,
      p_total_coins: Math.round(Number(totalCoins || 0)),
      p_business_page_id: businessPageId || null,
      p_allowed_formats:
        Array.isArray(allowedFormats) && allowedFormats.length > 0 ? allowedFormats : null,
      p_objective_note: objectiveNote ? String(objectiveNote).trim() : null,
    },
    'purchase_promo_card_failed'
  );
}

export async function clientRefundPromoCard(cardId) {
  return callDualTrackRpc(
    'client_refund_promo_card',
    { p_card_id: cardId },
    'refund_promo_card_failed'
  );
}

export async function agencyCreateDelegatedCampaign(promoCardId, payload) {
  return callDualTrackRpc(
    'agency_create_delegated_campaign',
    {
      p_promo_card_id: promoCardId,
      p_payload: payload || {},
    },
    'create_delegated_campaign_failed'
  );
}

export async function adAgencyCancelDelegationInvite(delegationId) {
  return callDualTrackRpc(
    'ad_agency_cancel_delegation_invite',
    { p_delegation_id: delegationId },
    'cancel_delegation_invite_failed'
  );
}

export async function agencyPublishBusinessPagePost({
  delegationId,
  businessPageId,
  caption,
  visibility = 'public',
  mediaUrl = null,
}) {
  return callDualTrackRpc(
    'agency_publish_business_page_post',
    {
      p_delegation_id: delegationId,
      p_business_page_id: businessPageId,
      p_caption: String(caption || ''),
      p_visibility: visibility || 'public',
      p_media_url: mediaUrl ? String(mediaUrl).trim() : null,
    },
    'publish_business_page_post_failed'
  );
}

export async function getMyClientDelegations() {
  return callDualTrackRpc('get_my_client_delegations', undefined, 'get_client_delegations_failed');
}

export async function adminGetDualTrackOverview() {
  return callDualTrackRpc(
    'admin_get_dual_track_overview',
    undefined,
    'admin_get_dual_track_overview_failed'
  );
}

export async function adminUpdateAgencyTrack({
  agencyId,
  agencyType,
  referralEnabled = true,
  customReferralRatePct = null,
  customAdCommissionPct = null,
  specialtyTag = null,
}) {
  const parseNullableRate = (val) => {
    if (val === '' || val === null || val === undefined) return null;
    return clampRatePct(val);
  };
  const normalizedSpecialty = specialtyTag ? String(specialtyTag).trim().toLowerCase() : null;

  return callDualTrackRpc(
    'admin_update_agency_track',
    {
      p_agency_id: agencyId,
      p_agency_type: normalizeAgencyTrack(agencyType),
      p_referral_enabled: Boolean(referralEnabled),
      p_custom_referral_rate_pct: parseNullableRate(customReferralRatePct),
      p_custom_ad_commission_pct: parseNullableRate(customAdCommissionPct),
      ...(normalizedSpecialty ? { p_specialty_tag: normalizedSpecialty } : {}),
    },
    'admin_update_agency_track_failed'
  );
}

export async function adminReverseReferralCommission(earningId, reason = null) {
  return callDualTrackRpc(
    'admin_reverse_referral_commission',
    {
      p_earning_id: Number(earningId),
      p_reason: reason ? String(reason).trim() : null,
    },
    'admin_reverse_referral_commission_failed'
  );
}

export async function adminReverseAdAgencyCommission(commissionId, reason = null) {
  return callDualTrackRpc(
    'admin_reverse_ad_agency_commission',
    {
      p_commission_id: commissionId,
      p_reason: reason ? String(reason).trim() : null,
    },
    'admin_reverse_ad_commission_failed'
  );
}

export async function createCreatorSponsorshipBrief({
  agencyId,
  creatorProfileId,
  title,
  deliverableDetails,
  deliverableType = 'custom',
  agreedBudgetCoins,
  agencySplitPct = 10,
  businessPageId = null,
} = {}) {
  const parsedCreatorId = Number(creatorProfileId);
  if (!Number.isFinite(parsedCreatorId) || parsedCreatorId <= 0) {
    throw buildRpcError('invalid_creator_profile_id', 'Valid creator profile ID is required');
  }
  return callDualTrackRpc(
    'create_creator_sponsorship_brief',
    {
      p_agency_id: agencyId,
      p_creator_profile_id: Math.trunc(parsedCreatorId),
      p_title: String(title || '').trim(),
      p_deliverable_details: String(deliverableDetails || '').trim(),
      p_deliverable_type: String(deliverableType || 'custom').trim().toLowerCase(),
      p_agreed_budget_coins: Math.round(Number(agreedBudgetCoins || 0)),
      p_agency_split_pct: Number(agencySplitPct ?? 10),
      p_business_page_id: businessPageId || null,
    },
    'create_creator_sponsorship_brief_failed'
  );
}

export async function creatorRespondSponsorshipBrief({
  briefId,
  decision,
  note = null,
} = {}) {
  return callDualTrackRpc(
    'creator_respond_sponsorship_brief',
    {
      p_brief_id: briefId,
      p_decision: String(decision || '').trim().toLowerCase(),
      p_note: note ? String(note).trim() : null,
    },
    'creator_respond_sponsorship_brief_failed'
  );
}

export async function creatorSubmitSponsorshipDeliverable({
  briefId,
  deliverableUrl,
  deliverableNote = null,
} = {}) {
  return callDualTrackRpc(
    'creator_submit_sponsorship_deliverable',
    {
      p_brief_id: briefId,
      p_deliverable_url: String(deliverableUrl || '').trim(),
      p_deliverable_note: deliverableNote ? String(deliverableNote).trim() : null,
    },
    'creator_submit_sponsorship_deliverable_failed'
  );
}

export async function approveSponsorshipBrief(briefId) {
  return callDualTrackRpc(
    'approve_sponsorship_brief',
    { p_brief_id: briefId },
    'approve_sponsorship_brief_failed'
  );
}

export async function cancelSponsorshipBrief(briefId) {
  return callDualTrackRpc(
    'cancel_sponsorship_brief',
    { p_brief_id: briefId },
    'cancel_sponsorship_brief_failed'
  );
}

export async function getMySponsorshipBriefs() {
  return callDualTrackRpc(
    'get_my_sponsorship_briefs',
    undefined,
    'get_my_sponsorship_briefs_failed'
  );
}

export async function advertiserCreateVoiceRoomMission({
  title,
  description = null,
  missionType = 'room_watch_60s',
  rewardPerUserCoins,
  maxClaims,
  businessPageId = null,
  roomId = null,
  targetUrl = null,
  hostBonusCoins = 0,
  durationDays = 7,
} = {}) {
  return callDualTrackRpc(
    'advertiser_create_voice_room_mission',
    {
      p_title: String(title || '').trim(),
      p_description: description ? String(description).trim() : null,
      p_mission_type: String(missionType || 'room_watch_60s').trim().toLowerCase(),
      p_reward_per_user_coins: Math.round(Number(rewardPerUserCoins || 0)),
      p_max_claims: Math.round(Number(maxClaims || 0)),
      p_business_page_id: businessPageId || null,
      p_room_id: roomId || null,
      p_target_url: targetUrl ? String(targetUrl).trim() : null,
      p_host_bonus_coins: Math.round(Number(hostBonusCoins || 0)),
      p_duration_days: Math.round(Number(durationDays || 7)),
    },
    'advertiser_create_voice_room_mission_failed'
  );
}

export async function listActiveVoiceRoomMissions(roomId = null) {
  const data = await callDualTrackRpc(
    'list_active_voice_room_missions',
    { p_room_id: roomId || null },
    'list_active_voice_room_missions_failed'
  );
  return Array.isArray(data) ? data : [];
}

export async function claimVoiceRoomPromoMission({
  missionId,
  roomId,
  watchSeconds = 45,
} = {}) {
  return callDualTrackRpc(
    'claim_voice_room_promo_mission',
    {
      p_mission_id: missionId,
      p_room_id: roomId,
      p_watch_seconds: Math.max(0, Math.round(Number(watchSeconds ?? 45))),
    },
    'claim_voice_room_promo_mission_failed'
  );
}

export async function advertiserCancelVoiceRoomMission(missionId) {
  return callDualTrackRpc(
    'advertiser_cancel_voice_room_mission',
    { p_mission_id: missionId },
    'advertiser_cancel_voice_room_mission_failed'
  );
}

export async function listMyVoiceRoomMissions() {
  return callDualTrackRpc(
    'list_my_voice_room_missions',
    undefined,
    'list_my_voice_room_missions_failed'
  );
}
