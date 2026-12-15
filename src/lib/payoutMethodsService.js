import { supabase } from '@/lib/supabaseClient';

export function validatePayoutSplitDetails(methodCode, details = {}, { agentId = '' } = {}) {
  const code = String(methodCode || '').trim().toLowerCase();
  const d = details && typeof details === 'object' ? details : {};

  if (code === 'recharge_agent') {
    if (!String(agentId || '').trim()) {
      return { valid: false, errorKey: 'recharge_agent_required', message: 'Please select an authorized recharge agent.' };
    }
    return { valid: true, normalized: {} };
  }

  if (code === 'paypal') {
    const email = String(d.paypal_email || '').trim().toLowerCase();
    const confirmEmail = String(d.confirm_email || email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return { valid: false, errorKey: 'invalid_paypal_email', message: 'Enter a valid PayPal email address.' };
    }
    if (d.confirm_email !== undefined && d.confirm_email !== '' && email !== confirmEmail) {
      return { valid: false, errorKey: 'paypal_email_mismatch', message: 'PayPal email confirmation does not match.' };
    }
    return { valid: true, normalized: { paypal_email: email } };
  }

  if (code === 'bank_transfer') {
    const fullName = String(d.full_name || '').trim();
    const country = String(d.country || '').trim();
    const bankName = String(d.bank_name || '').trim();
    const ibanOrAccount = String(d.iban_or_account || '').trim();
    const swift = String(d.swift_optional || '').trim().toUpperCase();

    if (fullName.length < 3) {
      return { valid: false, errorKey: 'bank_name_required', message: 'Enter the full beneficiary name.' };
    }
    if (country.length < 2) {
      return { valid: false, errorKey: 'bank_country_required', message: 'Enter the destination bank country.' };
    }
    if (bankName.length < 2) {
      return { valid: false, errorKey: 'bank_title_required', message: 'Enter the bank or Wise account name.' };
    }
    if (ibanOrAccount.replace(/\s+/g, '').length < 8) {
      return { valid: false, errorKey: 'bank_iban_invalid', message: 'Enter a valid IBAN or bank account number (min 8 chars).' };
    }
    return {
      valid: true,
      normalized: {
        full_name: fullName,
        country,
        bank_name: bankName,
        iban_or_account: ibanOrAccount,
        swift_optional: swift,
      },
    };
  }

  if (code === 'crypto') {
    const network = String(d.network || '').trim().toUpperCase();
    const address = String(d.wallet_address || '').trim();
    if (network !== 'TRC-20' && network !== 'BEP-20') {
      return { valid: false, errorKey: 'crypto_network_required', message: 'Select TRC-20 or BEP-20 network.' };
    }
    if (network === 'TRC-20' && !/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address)) {
      return {
        valid: false,
        errorKey: 'invalid_trc20_address',
        message: 'Invalid TRC-20 USDT address (must start with T and be 34 characters).',
      };
    }
    if (network === 'BEP-20' && !/^0x[a-fA-F0-9]{40}$/.test(address)) {
      return {
        valid: false,
        errorKey: 'invalid_bep20_address',
        message: 'Invalid BEP-20 USDT address (must start with 0x and be 42 characters).',
      };
    }
    return {
      valid: true,
      normalized: {
        network,
        wallet_address: address,
      },
    };
  }

  if (code === 'local_wallet') {
    const countryCode = String(d.country_code || '').trim().toUpperCase();
    const providerCode = String(d.provider_code || '').trim().toLowerCase();
    const holderName = String(d.account_holder_name || '').trim();
    const identifier = String(d.wallet_identifier || '').trim();

    if (!countryCode || !providerCode) {
      return {
        valid: false,
        errorKey: 'local_wallet_provider_required',
        message: 'Select country and local wallet/transfer provider.',
      };
    }
    if (holderName.length < 3) {
      return {
        valid: false,
        errorKey: 'local_wallet_holder_required',
        message: 'Enter the recipient account holder name.',
      };
    }
    if (identifier.length < 5) {
      return {
        valid: false,
        errorKey: 'local_wallet_identifier_invalid',
        message: 'Enter a valid wallet phone number, IPA/CliQ handle, or account number.',
      };
    }
    return {
      valid: true,
      normalized: {
        country_code: countryCode,
        provider_code: providerCode,
        provider_label: String(d.provider_label || providerCode),
        account_holder_name: holderName,
        wallet_identifier: identifier,
      },
    };
  }

  return { valid: false, errorKey: 'unsupported_method', message: 'Unsupported payout method.' };
}

export async function fetchPayoutMethodsConfig(includeHidden = false) {
  const { data, error } = await supabase.rpc('get_payout_methods_config', {
    p_include_hidden: Boolean(includeHidden),
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function adminUpdatePayoutMethodConfig(methodCode, patch = {}) {
  const { data, error } = await supabase.rpc('admin_upsert_payout_method_config', {
    p_method_code: methodCode,
    p_patch: patch,
  });
  if (error) throw error;
  if (data && data.success === false) {
    throw new Error(data.error || 'update_payout_method_failed');
  }
  return data;
}

export async function fetchSavedPayoutMethods() {
  const { data, error } = await supabase
    .from('user_saved_payout_methods')
    .select('*')
    .order('is_default', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

export async function saveUserPayoutMethod({ userId, methodCode, label, payoutDetails, isDefault = false }) {
  if (!userId || !methodCode) return null;
  const { data, error } = await supabase
    .from('user_saved_payout_methods')
    .insert({
      user_id: userId,
      method_code: methodCode,
      label: String(label || methodCode).slice(0, 80),
      payout_details: payoutDetails || {},
      is_default: Boolean(isDefault),
    })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteSavedPayoutMethod(id) {
  const { error } = await supabase
    .from('user_saved_payout_methods')
    .delete()
    .eq('id', id);
  if (error) throw error;
  return true;
}

export async function adminGetRequestSplitsDetails(requestId) {
  const { data, error } = await supabase.rpc('admin_get_request_splits_details', {
    p_request_id: requestId,
  });
  if (error) throw error;
  return data;
}

export async function triggerDirectPayPalPayout(requestId) {
  const { data, error } = await supabase.functions.invoke('paypal-payout', {
    body: { requestId },
  });
  if (error) throw error;
  return data;
}

export async function fetchMyWithdrawalRequests(limit = 20) {
  const { data, error } = await supabase.rpc('get_my_withdrawal_requests', {
    p_limit: Math.max(1, Math.min(50, Number(limit) || 20)),
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}
