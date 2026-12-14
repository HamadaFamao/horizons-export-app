import { supabase } from '@/lib/supabaseClient';
export {
  buildContextReferralOptions,
  buildUserReferralUrl,
  calculateReferralCommissionGems,
} from './userReferralUtils.js';

export async function getMyUserReferralHub() {
  const { data, error } = await supabase.rpc('get_my_user_referral_hub');
  if (error) throw new Error(error.message || 'failed_to_load_referral_hub');
  return data;
}

export async function registerUserReferral(referredUserId, referralCode) {
  const cleanCode = String(referralCode || '').trim();
  if (!referredUserId || !cleanCode) {
    return { success: false, error: 'invalid_referral_code' };
  }
  const { data, error } = await supabase.rpc('register_user_referral', {
    p_referred_user_id: referredUserId,
    p_referral_code: cleanCode,
  });
  if (error) throw new Error(error.message || 'failed_to_register_referral');
  return data;
}

export async function adminGetUserReferralSummary(targetUserId) {
  if (!targetUserId) return null;
  const { data, error } = await supabase.rpc('admin_get_user_referral_summary', {
    p_target_user_id: targetUserId,
  });
  if (error) throw new Error(error.message || 'failed_to_load_admin_referral');
  return data;
}

export async function adminSetUserReferralAccess(targetUserId, enabled, commissionRate = 5) {
  const { data, error } = await supabase.rpc('admin_set_user_referral_access', {
    p_target_user_id: targetUserId,
    p_enabled: Boolean(enabled),
    p_commission_rate: Number(commissionRate ?? 5),
  });
  if (error) throw new Error(error.message || 'failed_to_update_referral_access');
  return data;
}

export async function adminListUserReferrals() {
  const { data, error } = await supabase.rpc('admin_list_user_referrals');
  if (error) throw new Error(error.message || 'failed_to_list_user_referrals');
  return Array.isArray(data?.items) ? data.items : [];
}
