import { supabase } from '@/lib/supabaseClient';
import { normalizeGiftCode } from './model';

const KNOWN_SEASONAL_ERROR_CODES = [
  'loyalty_activity_requirement_unmet',
  'price_changed_reconfirm_required',
  'already_claimed_loyalty_card',
  'gift_code_already_redeemed',
  'max_premium_cards_reached',
  'authentication_required',
  'admin_permission_required',
  'staff_loyalty_ineligible',
  'loyalty_track_disabled',
  'gift_code_unavailable',
  'day_not_unlocked_yet',
  'claim_deadline_passed',
  'recipient_not_found',
  'cannot_gift_to_self',
  'insufficient_coins',
  'invalid_gift_code',
  'gift_code_expired',
  'season_not_active',
  'invalid_calendar_day',
  'invalid_season_slug',
  'season_not_found',
  'card_not_found',
];

const ERROR_CODE_ALIASES = {
  empty_gift_code: 'invalid_gift_code',
  gift_code_not_active: 'gift_code_unavailable',
  not_authenticated: 'authentication_required',
  jwt_expired: 'authentication_required',
};

function dispatchWalletUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('famo-wallet-updated'));
  }
}

export function mapSeasonalErrorKey(err) {
  const raw =
    typeof err === 'string'
      ? err
      : err?.message || err?.error_description || err?.error || err?.details || '';
  const text = String(raw || '').trim();
  if (!text) return 's3.seasonal.errors.generic';

  const lower = text.toLowerCase();
  if (ERROR_CODE_ALIASES[lower]) {
    return `s3.seasonal.errors.${ERROR_CODE_ALIASES[lower]}`;
  }

  for (const code of KNOWN_SEASONAL_ERROR_CODES) {
    if (lower === code || lower.includes(code)) {
      return `s3.seasonal.errors.${code}`;
    }
  }

  for (const [alias, mapped] of Object.entries(ERROR_CODE_ALIASES)) {
    if (lower.includes(alias)) {
      return `s3.seasonal.errors.${mapped}`;
    }
  }

  return 's3.seasonal.errors.generic';
}

export const seasonalRead = {
  async listSeasons() {
    const { data, error } = await supabase.rpc('seasonal_calendar_read', {
      p_op: 'list_seasons',
      p_input: {},
    });
    if (error) throw error;
    return data;
  },

  async getSeasonDetail({ slug, seasonId } = {}) {
    const { data, error } = await supabase.rpc('seasonal_calendar_read', {
      p_op: 'season_detail',
      p_input: {
        slug: slug || null,
        season_id: seasonId || null,
      },
    });
    if (error) throw error;
    return data;
  },

  async previewGiftCode(code) {
    const normalized = normalizeGiftCode(code);
    if (!normalized) {
      return { valid: false, error: 'empty_gift_code' };
    }
    const { data, error } = await supabase.rpc('seasonal_calendar_read', {
      p_op: 'preview_gift_code',
      p_input: { code: normalized },
    });
    if (error) throw error;
    return data;
  },

  async lookupRecipient(profileId) {
    const numericId = Number(String(profileId ?? '').replace(/[^\d]/g, ''));
    if (!Number.isFinite(numericId) || numericId <= 0) {
      return { found: false };
    }
    const { data, error } = await supabase.rpc('lookup_recipient_by_profile_id', {
      p_profile_id: numericId,
    });
    if (error) throw error;
    return data || { found: false };
  },
};

export const seasonalAction = {
  async claimFreeLoyaltyCard({ slug, seasonId, dedicationTo } = {}) {
    const { data, error } = await supabase.rpc('seasonal_calendar_action', {
      p_op: 'claim_free_loyalty_card',
      p_input: {
        slug: slug || null,
        season_id: seasonId || null,
        dedication_to: dedicationTo || null,
      },
    });
    if (error) throw error;
    return data;
  },

  async buyPremiumCard({ slug, seasonId, expectedPriceCoins, dedicationTo } = {}) {
    const { data, error } = await supabase.rpc('seasonal_calendar_action', {
      p_op: 'buy_premium_card',
      p_input: {
        slug: slug || null,
        season_id: seasonId || null,
        expected_price_coins:
          expectedPriceCoins != null ? Number(expectedPriceCoins) : null,
        dedication_to: dedicationTo || null,
      },
    });
    if (error) throw error;
    dispatchWalletUpdated();
    return data;
  },

  async giftCardToFriend({
    slug,
    seasonId,
    recipientProfileId,
    dedicationTo,
    giftMessage,
  } = {}) {
    const numericRecipient = Number(
      String(recipientProfileId ?? '').replace(/[^\d]/g, '')
    );
    const { data, error } = await supabase.rpc('seasonal_calendar_action', {
      p_op: 'gift_card_to_friend',
      p_input: {
        slug: slug || null,
        season_id: seasonId || null,
        recipient_profile_id:
          Number.isFinite(numericRecipient) && numericRecipient > 0
            ? numericRecipient
            : null,
        dedication_to: dedicationTo || null,
        gift_message: giftMessage || null,
      },
    });
    if (error) throw error;
    dispatchWalletUpdated();
    return data;
  },

  async createGiftCode({ slug, seasonId, dedicationTo, giftMessage } = {}) {
    const { data, error } = await supabase.rpc('seasonal_calendar_action', {
      p_op: 'create_gift_code',
      p_input: {
        slug: slug || null,
        season_id: seasonId || null,
        dedication_to: dedicationTo || null,
        gift_message: giftMessage || null,
      },
    });
    if (error) throw error;
    dispatchWalletUpdated();
    return data;
  },

  async redeemGiftCode(code) {
    const normalized = normalizeGiftCode(code);
    const { data, error } = await supabase.rpc('seasonal_calendar_action', {
      p_op: 'redeem_gift_code',
      p_input: { code: normalized },
    });
    if (error) throw error;
    return data;
  },

  async scratchDay({ cardId, day } = {}) {
    const { data, error } = await supabase.rpc('seasonal_calendar_action', {
      p_op: 'scratch_day',
      p_input: {
        card_id: cardId,
        day: Number(day),
      },
    });
    if (error) throw error;
    const wonCoins =
      Number(data?.instant_win?.coins || 0) + Number(data?.tier_win?.coins || 0);
    const wonGems =
      Number(data?.instant_win?.gems || 0) + Number(data?.tier_win?.gems || 0);
    if (!data?.already_scratched && (wonCoins > 0 || wonGems > 0)) {
      dispatchWalletUpdated();
    }
    return data;
  },
};

export const seasonalAdmin = {
  async listSeasons() {
    const { data, error } = await supabase.rpc('seasonal_calendar_admin', {
      p_op: 'list_seasons',
      p_input: {},
    });
    if (error) throw error;
    return data;
  },

  async saveSeason(payload = {}) {
    const { data, error } = await supabase.rpc('seasonal_calendar_admin', {
      p_op: 'save_season',
      p_input: payload,
    });
    if (error) throw error;
    return data;
  },

  async toggleStatus(id, status) {
    const { data, error } = await supabase.rpc('seasonal_calendar_admin', {
      p_op: 'toggle_status',
      p_input: { id, status },
    });
    if (error) throw error;
    return data;
  },

  async getEconomicsDetail(id) {
    const { data, error } = await supabase.rpc('seasonal_calendar_admin', {
      p_op: 'economics_detail',
      p_input: { id },
    });
    if (error) throw error;
    return data;
  },

  async revokeGiftCode(giftCodeId, refundCoins = true) {
    const { data, error } = await supabase.rpc('seasonal_calendar_admin', {
      p_op: 'revoke_gift_code',
      p_input: {
        gift_code_id: giftCodeId,
        refund_coins: Boolean(refundCoins),
      },
    });
    if (error) throw error;
    if (refundCoins && data?.refunded) {
      dispatchWalletUpdated();
    }
    return data;
  },
};
