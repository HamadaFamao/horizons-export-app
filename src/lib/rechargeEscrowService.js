import { supabase } from '@/lib/supabaseClient';

export const SAFE_ORDER_CAP_TIERS = [
  250000,
  100000,
  50000,
  25000,
  10000,
  5000,
  2000,
  1000,
];

export const ESCROW_COINS_PER_USD = 1000;
export const ESCROW_HOLD_MINUTES = 20;
export const ESCROW_MIN_COINS = 1000;

const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const MAX_RECEIPT_FILE_BYTES = 15 * 1024 * 1024;

function makeRpcError(data, fallbackCode) {
  const code = data?.error || fallbackCode;
  const err = new Error(code);
  err.code = code;
  if (data?.max_order_coins != null) {
    err.maxOrderCoins = Number(data.max_order_coins);
  }
  return err;
}

/**
 * Computes the privacy-preserving stepped max single-order cap.
 * Never returns an agent's exact available wallet balance.
 */
export function computeSafeOrderCapPreview(availableCoins, agentCap = null) {
  const avail = Math.floor(Number(availableCoins) || 0);
  if (!Number.isFinite(avail) || avail < ESCROW_MIN_COINS) {
    return 0;
  }

  let bound = Math.min(avail, 250000);
  const parsedCap =
    agentCap !== null && agentCap !== undefined && agentCap !== ''
      ? Math.floor(Number(agentCap))
      : null;

  if (parsedCap !== null && Number.isFinite(parsedCap) && parsedCap >= ESCROW_MIN_COINS) {
    bound = Math.min(bound, parsedCap);
  }

  for (const tier of SAFE_ORDER_CAP_TIERS) {
    if (bound >= tier) {
      return tier;
    }
  }
  return 0;
}

/**
 * Fires a browser or mobile PWA Web Notification when permission is granted.
 * Swallows unsupported/blocked environment errors safely.
 */
export function triggerAgentMobileNotification(title, body, enabled = true) {
  if (!enabled) return false;
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (window.Notification.permission !== 'granted') {
    return false;
  }
  try {
    const notification = new window.Notification(String(title || 'Famo'), {
      body: String(body || ''),
      tag: 'famo-recharge-escrow',
    });
    return Boolean(notification);
  } catch {
    return false;
  }
}

export function formatEscrowCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getSecondsUntil(isoTimestamp) {
  if (!isoTimestamp) return 0;
  const targetMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(targetMs)) return 0;
  return Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
}

export async function listPublicRechargeAgentsWithTrust(countryCode = null) {
  const { data, error } = await supabase.rpc('list_public_recharge_agents', {
    p_country_code: countryCode ? String(countryCode).trim() : null,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function setRechargeAgentAvailability({
  status,
  paymentInstructions = null,
  maxSingleOrderCoins = null,
}) {
  const { data, error } = await supabase.rpc('recharge_agent_set_availability', {
    p_status: status,
    p_payment_instructions:
      paymentInstructions === undefined ? null : paymentInstructions,
    p_max_single_order_coins:
      maxSingleOrderCoins === undefined || maxSingleOrderCoins === null
        ? null
        : Number(maxSingleOrderCoins),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw makeRpcError(data, 'availability_update_failed');
  }
  return data;
}

export async function createRechargeEscrowOrder({
  agentId,
  coinsAmount,
  recipientProfileId = null,
  buyerNote = null,
}) {
  const cleanRecipient = recipientProfileId
    ? Number(String(recipientProfileId).replace(/[^\d]/g, ''))
    : null;
  const { data, error } = await supabase.rpc('buyer_create_recharge_escrow_order', {
    p_agent_id: Number(agentId),
    p_coins_amount: Math.floor(Number(coinsAmount)),
    p_recipient_profile_id:
      cleanRecipient && Number.isFinite(cleanRecipient) && cleanRecipient > 0
        ? cleanRecipient
        : null,
    p_buyer_note: buyerNote ? String(buyerNote).trim() : null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw makeRpcError(data, 'create_escrow_order_failed');
  }
  return data;
}

export async function submitRechargeEscrowProof({
  orderId,
  proofUrl = null,
  paymentReference = null,
  buyerNote = null,
}) {
  const { data, error } = await supabase.rpc('buyer_submit_recharge_escrow_proof', {
    p_order_id: orderId,
    p_proof_url: proofUrl ? String(proofUrl).trim() : null,
    p_payment_reference: paymentReference ? String(paymentReference).trim() : null,
    p_buyer_note: buyerNote ? String(buyerNote).trim() : null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw makeRpcError(data, 'submit_escrow_proof_failed');
  }
  return data;
}

export async function cancelRechargeEscrowOrder(orderId) {
  const { data, error } = await supabase.rpc('buyer_cancel_recharge_escrow_order', {
    p_order_id: orderId,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw makeRpcError(data, 'cancel_escrow_order_failed');
  }
  return data;
}

export async function releaseRechargeEscrowOrder({ orderId, agentNote = null }) {
  const { data, error } = await supabase.rpc('agent_release_recharge_escrow_order', {
    p_order_id: orderId,
    p_agent_note: agentNote ? String(agentNote).trim() : null,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw makeRpcError(data, 'release_escrow_order_failed');
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('famo-wallet-updated'));
  }
  return data;
}

export async function disputeRechargeEscrowOrder({ orderId, reason }) {
  const { data, error } = await supabase.rpc('dispute_recharge_escrow_order', {
    p_order_id: orderId,
    p_reason: String(reason || '').trim(),
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw makeRpcError(data, 'dispute_escrow_order_failed');
  }
  return data;
}

export async function getMyRechargeEscrowOrders(role = 'buyer') {
  const { data, error } = await supabase.rpc('get_my_recharge_escrow_orders', {
    p_role: role || 'buyer',
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw makeRpcError(data, 'load_escrow_orders_failed');
  }
  return Array.isArray(data?.orders) ? data.orders : [];
}

function inferReceiptExt(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  return 'jpg';
}

export async function uploadRechargeEscrowReceipt(userId, file) {
  if (!userId) throw new Error('not_authenticated');
  if (!file) throw new Error('file_required');

  const mime = String(file.type || '').toLowerCase();
  if (mime && !ALLOWED_RECEIPT_MIME_TYPES.has(mime)) {
    const err = new Error('invalid_receipt_image_type');
    err.code = 'invalid_receipt_image_type';
    throw err;
  }
  if (Number(file.size || 0) > MAX_RECEIPT_FILE_BYTES) {
    const err = new Error('receipt_file_too_large');
    err.code = 'receipt_file_too_large';
    throw err;
  }

  const ext = inferReceiptExt(file);
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${userId}/escrow-receipts/${Date.now()}-${rand}.${ext}`;

  const { error } = await supabase.storage
    .from('business-assets')
    .upload(path, file, {
      contentType: file.type || 'image/jpeg',
      upsert: false,
    });
  if (error) throw error;

  const { data: pub } = supabase.storage.from('business-assets').getPublicUrl(path);
  return {
    path,
    publicUrl: pub?.publicUrl || '',
  };
}

export function formatEscrowError(err, t) {
  const code = err?.code || err?.message || '';
  const map = {
    not_authenticated: t('phase21.escrow.errors.not_authenticated', {
      defaultValue: 'Please sign in to continue.',
    }),
    invalid_coins_amount: t('phase21.escrow.errors.invalid_coins_amount', {
      defaultValue: 'Order amount must be at least 1,000 Coins.',
    }),
    agent_not_found: t('phase21.escrow.errors.agent_not_found', {
      defaultValue: 'This recharge agent is currently unavailable.',
    }),
    cannot_order_from_self: t('phase21.escrow.errors.cannot_order_from_self', {
      defaultValue: 'You cannot create an escrow order with your own agent account.',
    }),
    agent_offline: t('phase21.escrow.errors.agent_offline', {
      defaultValue: 'This agent is currently offline and not accepting holds.',
    }),
    recipient_not_found: t('phase21.escrow.errors.recipient_not_found', {
      defaultValue: 'No user was found with that Famo Profile ID.',
    }),
    too_many_active_holds: t('phase21.escrow.errors.too_many_active_holds', {
      defaultValue: 'You already have 2 active escrow holds. Complete or cancel one first.',
    }),
    agent_out_of_stock: t('phase21.escrow.errors.agent_out_of_stock', {
      defaultValue: 'This agent is temporarily out of Coin stock.',
    }),
    exceeds_max_order_cap: t('phase21.escrow.errors.exceeds_max_order_cap', {
      defaultValue: 'Requested amount exceeds this agent’s current single-order cap ({{cap}} Coins).',
      cap: Number(err?.maxOrderCoins || 0).toLocaleString(),
    }),
    escrow_hold_expired: t('phase21.escrow.errors.escrow_hold_expired', {
      defaultValue: 'The 20-minute Coin hold expired before payment proof was submitted.',
    }),
    cannot_cancel_after_payment_submitted: t('phase21.escrow.errors.cannot_cancel_after_payment', {
      defaultValue: 'Cannot cancel after payment proof has been submitted. Use Report Issue if needed.',
    }),
    dispute_reason_required: t('phase21.escrow.errors.dispute_reason_required', {
      defaultValue: 'Please enter a short dispute reason (at least 4 characters).',
    }),
    invalid_order_status: t('phase21.escrow.errors.invalid_order_status', {
      defaultValue: 'This order status can no longer be modified.',
    }),
    invalid_receipt_image_type: t('phase21.escrow.errors.invalid_receipt_image_type', {
      defaultValue: 'Please upload a PNG, JPG, WEBP, or GIF receipt image.',
    }),
    receipt_file_too_large: t('phase21.escrow.errors.receipt_file_too_large', {
      defaultValue: 'Receipt image must be 15 MB or smaller.',
    }),
  };

  return map[code] || err?.message || t('phase21.escrow.errors.generic', {
    defaultValue: 'Could not complete escrow action. Please try again.',
  });
}
