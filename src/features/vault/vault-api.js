import { supabase } from '@/lib/customSupabaseClient';
import { normalizeVaultGiftCode } from './model';

const KNOWN_VAULT_ERROR_CODES = [
  'authentication_required',
  'staff_loyalty_ineligible',
  'loyalty_track_disabled',
  'loyalty_activity_requirement_unmet',
  'kyc_verification_required',
  'already_entered_loyalty_round',
  'age_restriction_18_plus',
  'age_verification_required',
  'invalid_main_pick_count',
  'invalid_main_pick_range',
  'invalid_star_pick_range',
  'price_changed',
  'premium_round_limit_reached',
  'insufficient_coins',
  'recipient_not_found',
  'cannot_gift_self',
  'gift_code_not_found',
  'gift_code_already_claimed',
  'gift_code_revoked',
  'gift_code_expired',
  'cannot_redeem_own_gift_code',
  'admin_permission_required',
  'cannot_resize_pool_with_entries',
  'round_not_open',
  'vault_not_active',
];

const ERROR_CODE_ALIASES = {
  not_authenticated: 'authentication_required',
  jwt_expired: 'authentication_required',
  'jwt expired': 'authentication_required',
  'auth session missing': 'authentication_required',
  famo_vault_one_loyalty_per_round_idx: 'already_entered_loyalty_round',
  cannot_gift_to_self: 'cannot_gift_self',
  gift_code_not_unclaimed: 'gift_code_already_claimed',
  round_not_found: 'round_not_open',
};

function dispatchWalletUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('famo-wallet-updated'));
  }
}

function parseNumericId(value) {
  const digits = String(value ?? '').replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function buildPickPayload(pickedMain, pickedStar) {
  return {
    picked_main: Array.isArray(pickedMain) ? pickedMain.map(Number) : [],
    picked_star: pickedStar != null && pickedStar !== '' ? Number(pickedStar) : null,
  };
}

async function callVaultRpc(fnName, op, input = {}) {
  const { data, error } = await supabase.rpc(fnName, {
    p_op: op,
    p_input: input,
  });
  if (error) throw error;
  return data;
}

export function mapVaultErrorKey(err) {
  const raw =
    typeof err === 'string'
      ? err
      : err?.message || err?.error_description || err?.error || err?.details || err?.hint || '';
  const text = String(raw || '').trim();
  if (!text) return 's3.vault.errors.generic';

  const lower = text.toLowerCase();
  if (ERROR_CODE_ALIASES[lower]) {
    return `s3.vault.errors.${ERROR_CODE_ALIASES[lower]}`;
  }

  for (const code of KNOWN_VAULT_ERROR_CODES) {
    if (lower === code || lower.includes(code)) {
      return `s3.vault.errors.${code}`;
    }
  }

  for (const [alias, mapped] of Object.entries(ERROR_CODE_ALIASES)) {
    if (lower.includes(alias)) {
      return `s3.vault.errors.${mapped}`;
    }
  }

  return 's3.vault.errors.generic';
}

export const vaultRead = {
  getOverview() {
    return callVaultRpc('weekly_vault_read', 'overview', {});
  },

  previewGiftCode(code) {
    const normalized = normalizeVaultGiftCode(code);
    if (!normalized) {
      return Promise.resolve({ found: false, valid: false, code: '' });
    }
    return callVaultRpc('weekly_vault_read', 'preview_gift_code', { code: normalized });
  },

  async lookupRecipient(profileId) {
    const numericId = parseNumericId(profileId);
    if (!numericId) {
      return { found: false };
    }
    const { data, error } = await supabase.rpc('lookup_recipient_by_profile_id', {
      p_profile_id: numericId,
    });
    if (error) throw error;
    return data || { found: false };
  },
};

export const vaultAction = {
  enterLoyaltyFree({ pickedMain, pickedStar, dedicationTo } = {}) {
    return callVaultRpc('weekly_vault_action', 'enter_loyalty_free', {
      ...buildPickPayload(pickedMain, pickedStar),
      dedication_to: dedicationTo || null,
    });
  },

  async buyPremiumEntry({ pickedMain, pickedStar, dedicationTo, expectedPriceCoins } = {}) {
    const data = await callVaultRpc('weekly_vault_action', 'buy_premium_entry', {
      ...buildPickPayload(pickedMain, pickedStar),
      dedication_to: dedicationTo || null,
      expected_price_coins: expectedPriceCoins != null ? Number(expectedPriceCoins) : null,
    });
    dispatchWalletUpdated();
    return data;
  },

  async giftEntryToFriend({
    recipientProfileId,
    pickedMain,
    pickedStar,
    dedicationTo,
    giftMessage,
  } = {}) {
    const data = await callVaultRpc('weekly_vault_action', 'gift_entry_to_friend', {
      ...buildPickPayload(pickedMain, pickedStar),
      recipient_profile_id: parseNumericId(recipientProfileId),
      dedication_to: dedicationTo || null,
      gift_message: giftMessage || null,
    });
    dispatchWalletUpdated();
    return data;
  },

  async createGiftCode({ dedicationTo, giftMessage } = {}) {
    const data = await callVaultRpc('weekly_vault_action', 'create_gift_code', {
      dedication_to: dedicationTo || null,
      gift_message: giftMessage || null,
    });
    dispatchWalletUpdated();
    return data;
  },

  redeemGiftCode({ code, pickedMain, pickedStar } = {}) {
    return callVaultRpc('weekly_vault_action', 'redeem_gift_code', {
      ...buildPickPayload(pickedMain, pickedStar),
      code: normalizeVaultGiftCode(code),
    });
  },
};

export const vaultAdmin = {
  getDashboard() {
    return callVaultRpc('weekly_vault_admin', 'dashboard', {});
  },

  saveConfig(payload = {}) {
    return callVaultRpc('weekly_vault_admin', 'update_config', payload);
  },

  async runDrawNow(roundId) {
    const data = await callVaultRpc('weekly_vault_admin', 'run_draw_now', {
      round_id: roundId || null,
    });
    const settled = data?.settled_round;
    if (Number(settled?.coins_paid || 0) > 0 || Number(settled?.gems_paid || 0) > 0) {
      dispatchWalletUpdated();
    }
    return data;
  },

  async revokeGiftCode(giftCodeId, refundCoins = true) {
    const data = await callVaultRpc('weekly_vault_admin', 'revoke_gift_code', {
      gift_code_id: giftCodeId,
      refund_coins: Boolean(refundCoins),
    });
    if (refundCoins && data?.refunded) {
      dispatchWalletUpdated();
    }
    return data;
  },
};
