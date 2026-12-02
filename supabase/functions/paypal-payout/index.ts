import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function cleanStr(val: unknown): string {
  return String(val ?? '').trim();
}

interface PayPalCreds {
  enabled: boolean;
  mode: 'live' | 'sandbox';
  clientId: string;
  clientSecret: string;
  currency: string;
}

let cachedToken: {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
} | null = null;

async function resolvePayPalCredentials(serviceClient: ReturnType<typeof createClient>): Promise<PayPalCreds> {
  const { data: dbCfg } = await serviceClient.rpc('service_get_paypal_credentials');
  const envClientId = cleanStr(Deno.env.get('PAYPAL_CLIENT_ID'));
  const envClientSecret = cleanStr(Deno.env.get('PAYPAL_CLIENT_SECRET'));
  const envMode = cleanStr(Deno.env.get('PAYPAL_MODE')).toLowerCase();

  const clientId = cleanStr(dbCfg?.client_id) || envClientId;
  const clientSecret = cleanStr(dbCfg?.client_secret) || envClientSecret;
  const rawMode = cleanStr(dbCfg?.mode).toLowerCase() || (envMode === 'sandbox' ? 'sandbox' : 'live');
  const mode: 'live' | 'sandbox' = rawMode === 'sandbox' ? 'sandbox' : 'live';
  const currency = cleanStr(dbCfg?.currency).toUpperCase() || 'USD';

  const dbEnabled = dbCfg?.enabled === true;
  const envFallbackEnabled = !dbCfg?.client_id && Boolean(envClientId && envClientSecret);

  return {
    enabled: (dbEnabled || envFallbackEnabled) && Boolean(clientId && clientSecret),
    mode,
    clientId,
    clientSecret,
    currency,
  };
}

function getPayPalBaseUrl(mode: 'live' | 'sandbox'): string {
  return mode === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
}

async function fetchPayPalAccessToken(creds: PayPalCreds, forceRefresh = false) {
  const cacheKey = `${creds.mode}:${creds.clientId}`;
  const nowMs = Date.now();
  if (!forceRefresh && cachedToken && cachedToken.cacheKey === cacheKey && nowMs < cachedToken.expiresAtMs) {
    return { ok: true as const, accessToken: cachedToken.accessToken };
  }

  const baseUrl = getPayPalBaseUrl(creds.mode);
  const auth = btoa(`${creds.clientId}:${creds.clientSecret}`);
  const resp = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  const body = await resp.json().catch(() => ({}));
  if (!resp.ok || !body?.access_token) {
    return {
      ok: false as const,
      error: body?.error_description || body?.error || `PayPal OAuth error (${resp.status})`,
    };
  }

  const ttlMs = Math.max(60, Math.min(3000, Number(body.expires_in || 3000) - 300)) * 1000;
  cachedToken = {
    cacheKey,
    accessToken: String(body.access_token),
    expiresAtMs: nowMs + ttlMs,
  };

  return { ok: true as const, accessToken: cachedToken.accessToken };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
  }

  const supabaseUrl = cleanStr(Deno.env.get('SUPABASE_URL'));
  const supabaseAnonKey = cleanStr(Deno.env.get('SUPABASE_ANON_KEY'));
  const serviceRoleKey = cleanStr(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: 'server_misconfigured' }, 500);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const serviceClient = createClient(supabaseUrl, serviceRoleKey);

  const [{ data: authData, error: authErr }, creds] = await Promise.all([
    userClient.auth.getUser(),
    resolvePayPalCredentials(serviceClient),
  ]);

  const user = authData?.user;
  if (authErr || !user) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const body = await req.json().catch(() => ({}));
  const requestId = Number(body?.requestId ?? body?.request_id ?? 0);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    return jsonResponse({ ok: false, error: 'invalid_request_id' }, 400);
  }

  const { data: details, error: detailsErr } = await userClient.rpc('admin_get_request_splits_details', {
    p_request_id: requestId,
  });

  if (detailsErr || !details?.success) {
    const isForbidden = String(detailsErr?.code || detailsErr?.message || '').includes('admin_required');
    return jsonResponse(
      { ok: false, error: detailsErr?.message || details?.error || 'admin_permission_required' },
      isForbidden ? 403 : 400
    );
  }

  if (details.status !== 'approved') {
    return jsonResponse({
      ok: false,
      code: 'request_not_approved',
      error: `Request #${requestId} must be in approved status first (current: ${details.status}).`,
    });
  }

  // Idempotency guard: prevent double PayPal Payout for the same withdrawal request
  if (details.direct_payout_batch_id) {
    return jsonResponse({
      ok: true,
      replayed: true,
      batch_id: details.direct_payout_batch_id,
      payout_status: details.direct_payout_status || 'PENDING',
    });
  }

  const splits = Array.isArray(details.splits) ? details.splits : [];
  const paypalSplits = splits.filter(
    (s: Record<string, unknown>) =>
      s?.payout_method === 'paypal' &&
      s?.status === 'approved' &&
      cleanStr((s?.payout_details as Record<string, unknown>)?.paypal_email).includes('@')
  );

  if (paypalSplits.length === 0) {
    return jsonResponse({
      ok: false,
      code: 'no_approved_paypal_split',
      error: 'No approved PayPal split with a valid PayPal email was found on this request.',
    });
  }

  if (!creds.clientId || !creds.clientSecret) {
    return jsonResponse({
      ok: false,
      code: 'paypal_credentials_missing',
      error: 'PayPal API credentials are not configured in Admin Economy Settings.',
    });
  }

  const tokenRes = await fetchPayPalAccessToken(creds);
  if (!tokenRes.ok) {
    return jsonResponse({
      ok: false,
      code: 'paypal_auth_failed',
      error: tokenRes.error,
    });
  }

  const totalUsd = paypalSplits.reduce(
    (sum: number, s: Record<string, unknown>) => sum + Math.max(0, Number(s?.payout_usd || 0)),
    0
  );
  const roundedTotal = Math.round(totalUsd * 100) / 100;
  if (!(roundedTotal > 0)) {
    return jsonResponse({
      ok: false,
      code: 'invalid_payout_amount',
      error: 'Calculated PayPal payout USD amount is 0.',
    });
  }

  const items = paypalSplits.map((s: Record<string, unknown>) => {
    const email = cleanStr((s.payout_details as Record<string, unknown>)?.paypal_email).toLowerCase();
    const usdVal = Math.max(0.01, Math.round(Number(s.payout_usd || 0) * 100) / 100);
    return {
      recipient_type: 'EMAIL',
      amount: {
        value: usdVal.toFixed(2),
        currency: creds.currency || 'USD',
      },
      note: `Famo Withdrawal #${requestId}`,
      sender_item_id: `famo-wd-${requestId}-split-${s.split_id}`,
      receiver: email,
    };
  });

  const baseUrl = getPayPalBaseUrl(creds.mode);
  const payoutResp = await fetch(`${baseUrl}/v1/payments/payouts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenRes.accessToken}`,
      'Content-Type': 'application/json',
      'PayPal-Request-Id': `famo-wd-payout-${requestId}`,
    },
    body: JSON.stringify({
      sender_batch_header: {
        sender_batch_id: `famo-wd-${requestId}`,
        email_subject: 'You have received a payout from Famo!',
        email_message: `Your Famo withdrawal request #${requestId} has been processed.`,
      },
      items,
    }),
  });

  const payoutBody = await payoutResp.json().catch(() => ({}));

  if (!payoutResp.ok || !payoutBody?.batch_header?.payout_batch_id) {
    const errName = cleanStr(payoutBody?.name).toUpperCase();
    const errMsg = cleanStr(
      payoutBody?.message || payoutBody?.error_description || payoutBody?.details?.[0]?.issue || `PayPal API ${payoutResp.status}`
    );
    const isPerm =
      errName.includes('AUTHORIZATION') ||
      errName.includes('PERMISSION') ||
      payoutResp.status === 403;

    return jsonResponse({
      ok: false,
      code: isPerm ? 'paypal_payouts_not_enabled' : 'paypal_payout_failed',
      error: isPerm
        ? `PayPal Payouts API permission is not yet enabled on your PayPal Business account (${errMsg}). Please pay manually and click Mark Paid, or enable Payouts in PayPal Dashboard.`
        : errMsg,
      paypal_name: errName || null,
    });
  }

  const batchId = cleanStr(payoutBody.batch_header.payout_batch_id);
  const batchStatus = cleanStr(payoutBody.batch_header.batch_status || 'PENDING');

  // Settle each approved PayPal split via existing transactional RPC
  for (const s of paypalSplits) {
    const { error: markErr } = await userClient.rpc('admin_mark_direct_split_paid', {
      p_split_id: s.split_id,
      p_note: `PayPal Direct Payout batch ${batchId}`,
    });
    if (markErr) {
      return jsonResponse(
        {
          ok: false,
          code: 'settlement_rpc_failed',
          batch_id: batchId,
          error: markErr.message,
        },
        500
      );
    }
  }

  await serviceClient
    .from('gem_withdrawal_requests')
    .update({
      direct_payout_provider: 'paypal',
      direct_payout_batch_id: batchId,
      direct_payout_item_id: cleanStr(items[0]?.sender_item_id),
      direct_payout_status: batchStatus,
      direct_payout_response: payoutBody,
      direct_payout_at: new Date().toISOString(),
    })
    .eq('id', requestId);

  return jsonResponse({
    ok: true,
    batch_id: batchId,
    payout_status: batchStatus,
    total_usd: roundedTotal,
    mode: creds.mode,
  });
});
