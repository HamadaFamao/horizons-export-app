import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-ms-date, x-ms-content-sha256',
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

function isSeasonalWindowOpen(item: Record<string, unknown>, nowMs = Date.now()): boolean {
  if (!item?.is_seasonal) return true;
  if (item?.season_manual_active) return true;
  const startMs = item?.season_starts_at ? Date.parse(String(item.season_starts_at)) : null;
  const endMs = item?.season_ends_at ? Date.parse(String(item.season_ends_at)) : null;
  if (startMs != null && Number.isFinite(startMs) && endMs != null && Number.isFinite(endMs)) {
    return nowMs >= startMs && nowMs <= endMs;
  }
  if (startMs != null && Number.isFinite(startMs)) return nowMs >= startMs;
  if (endMs != null && Number.isFinite(endMs)) return nowMs <= endMs;
  return false;
}

function isAllowedRedirectUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

interface VippsCreds {
  enabled: boolean;
  mode: 'live' | 'test';
  baseUrl: string;
  msn: string;
  clientId: string;
  clientSecret: string;
  subscriptionKey: string;
  webhookSecret: string;
  currency: string;
  nokPerUsd: number;
  allowedCountries: string[];
  countryMatchMode: string;
}

async function resolveVippsCredentials(serviceClient: ReturnType<typeof createClient>): Promise<VippsCreds> {
  const { data: dbCfg } = await serviceClient.rpc('service_get_vipps_credentials');
  const rawMode = cleanStr(dbCfg?.mode || Deno.env.get('VIPPS_MODE')).toLowerCase();
  const mode: 'live' | 'test' = rawMode === 'live' ? 'live' : 'test';
  const baseUrl = mode === 'live' ? 'https://api.vipps.no' : 'https://apitest.vipps.no';

  const msn = cleanStr(dbCfg?.msn) || cleanStr(Deno.env.get('VIPPS_MSN'));
  const clientId = cleanStr(dbCfg?.client_id) || cleanStr(Deno.env.get('VIPPS_CLIENT_ID'));
  const clientSecret = cleanStr(dbCfg?.client_secret) || cleanStr(Deno.env.get('VIPPS_CLIENT_SECRET'));
  const subscriptionKey = cleanStr(dbCfg?.subscription_key) || cleanStr(Deno.env.get('VIPPS_SUBSCRIPTION_KEY'));
  const webhookSecret = cleanStr(dbCfg?.webhook_secret) || cleanStr(Deno.env.get('VIPPS_WEBHOOK_SECRET'));
  const currency = cleanStr(dbCfg?.currency).toUpperCase() || 'NOK';
  const nokPerUsd = Math.max(1, Number(dbCfg?.nok_per_usd || 10.8));
  const allowedCountries = Array.isArray(dbCfg?.allowed_countries)
    ? dbCfg.allowed_countries.map((c: unknown) => cleanStr(c).toUpperCase()).filter(Boolean)
    : ['NO'];
  const countryMatchMode =
    cleanStr(dbCfg?.country_match_mode).toLowerCase() === 'ip_only' ? 'ip_only' : 'ip_or_profile';

  // Strict DB gate: never auto-enable when DB flag is false
  const enabled =
    dbCfg?.enabled === true && Boolean(msn && clientId && clientSecret && subscriptionKey);

  return {
    enabled,
    mode,
    baseUrl,
    msn,
    clientId,
    clientSecret,
    subscriptionKey,
    webhookSecret,
    currency,
    nokPerUsd,
    allowedCountries,
    countryMatchMode,
  };
}

function vippsSystemHeaders(creds: VippsCreds): Record<string, string> {
  return {
    'Ocp-Apim-Subscription-Key': creds.subscriptionKey,
    'Merchant-Serial-Number': creds.msn,
    'Vipps-System-Name': 'FAMO',
    'Vipps-System-Version': '1.0.0',
    'Vipps-System-Plugin-Name': 'famo-epayment-direct',
    'Vipps-System-Plugin-Version': '1.0.0',
  };
}

const tokenCache = new Map<string, { accessToken: string; expiresAtMs: number }>();

async function getVippsAccessToken(creds: VippsCreds, forceRefresh = false): Promise<string> {
  const cacheKey = `${creds.mode}:${creds.msn}:${creds.clientId}`;
  if (!forceRefresh) {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expiresAtMs > Date.now() + 120_000) {
      return cached.accessToken;
    }
  }

  const resp = await fetch(`${creds.baseUrl}/accesstoken/get`, {
    method: 'POST',
    headers: {
      ...vippsSystemHeaders(creds),
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
    },
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.access_token) {
    const errMsg = cleanStr(
      data?.error_description || data?.message || data?.title || `Vipps token error (${resp.status})`
    );
    throw new Error(errMsg);
  }

  const expiresInSec = Math.max(300, Number(data.expires_in || 3600));
  tokenCache.set(cacheKey, {
    accessToken: String(data.access_token),
    expiresAtMs: Date.now() + expiresInSec * 1000,
  });
  return String(data.access_token);
}

function timingSafeStrEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function bytesToBase64(bytes: ArrayBuffer): string {
  const arr = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i += 1) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

async function verifyVippsWebhookSignature(
  req: Request,
  rawBody: string,
  webhookSecret: string
): Promise<boolean> {
  if (!webhookSecret) return false;

  const authHeader = cleanStr(req.headers.get('authorization'));
  const xMsDate = cleanStr(req.headers.get('x-ms-date'));
  const xMsContentSha256 = cleanStr(req.headers.get('x-ms-content-sha256'));
  const hostHeader = cleanStr(req.headers.get('host')) || new URL(req.url).host;

  if (!authHeader || !xMsDate || !xMsContentSha256) return false;

  const sigMatch = authHeader.match(/Signature=([^&\s]+)/i);
  const providedSig = sigMatch ? sigMatch[1] : '';
  if (!providedSig) return false;

  const encoder = new TextEncoder();
  const bodyDigest = await crypto.subtle.digest('SHA-256', encoder.encode(rawBody));
  const expectedContentSha256 = bytesToBase64(bodyDigest);
  if (!timingSafeStrEqual(xMsContentSha256, expectedContentSha256)) {
    return false;
  }

  const parsedUrl = new URL(req.url);
  const pathAndQuery = `${parsedUrl.pathname}${parsedUrl.search}`;
  const signedString = `${req.method.toUpperCase()}\n${pathAndQuery}\n${xMsDate};${hostHeader};${xMsContentSha256}`;

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(signedString));
  const expectedSig = bytesToBase64(mac);

  return timingSafeStrEqual(providedSig, expectedSig);
}

async function fetchVippsPayment(
  creds: VippsCreds,
  accessToken: string,
  reference: string
): Promise<Record<string, unknown>> {
  const resp = await fetch(`${creds.baseUrl}/epayment/v1/payments/${encodeURIComponent(reference)}`, {
    method: 'GET',
    headers: {
      ...vippsSystemHeaders(creds),
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(cleanStr(data?.detail || data?.title || data?.message || `Vipps lookup (${resp.status})`));
  }
  return data as Record<string, unknown>;
}

async function captureAndFulfillVippsOrder(
  serviceClient: ReturnType<typeof createClient>,
  creds: VippsCreds,
  accessToken: string,
  orderRow: Record<string, unknown>,
  reference: string,
  paymentData: Record<string, unknown>
) {
  const meta = (orderRow.metadata || {}) as Record<string, unknown>;
  const chargeCurrency = cleanStr(meta?.expected_charge_currency || creds.currency || 'NOK').toUpperCase();
  const expectedAmount = Number(
    meta?.expected_charge_amount ??
      (chargeCurrency === 'NOK' ? Number(orderRow.amount_usd || 0) * creds.nokPerUsd : Number(orderRow.amount_usd || 0))
  );
  const expectedMinor = Math.max(100, Math.round(expectedAmount * 100));

  const aggregate = (paymentData?.aggregate || {}) as Record<string, Record<string, unknown>>;
  const capturedMinor = Number(aggregate?.capturedAmount?.value || 0);
  let pspReference = cleanStr(paymentData?.pspReference);

  if (capturedMinor < expectedMinor) {
    const capResp = await fetch(
      `${creds.baseUrl}/epayment/v1/payments/${encodeURIComponent(reference)}/capture`,
      {
        method: 'POST',
        headers: {
          ...vippsSystemHeaders(creds),
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `capture-${reference}`,
        },
        body: JSON.stringify({
          modificationAmount: {
            currency: chargeCurrency,
            value: expectedMinor,
          },
        }),
      }
    );
    const capData = await capResp.json().catch(() => ({}));
    if (!capResp.ok) {
      throw new Error(cleanStr(capData?.detail || capData?.title || capData?.message || `Vipps capture (${capResp.status})`));
    }
    pspReference = cleanStr(capData?.pspReference) || pspReference;
  }

  const captureId = pspReference || `vipps-cap-${reference}`;
  const fulfillRpc =
    cleanStr(orderRow.order_kind).toLowerCase() === 'partner_deposit'
      ? 'service_fulfill_partner_deposit_order'
      : 'service_fulfill_payment_order';
  const { data: fulfillment, error: fulfillErr } = await serviceClient.rpc(
    fulfillRpc,
    {
      p_order_id: orderRow.id,
      p_provider: 'vipps',
      p_provider_order_id: reference,
      p_provider_capture_id: captureId,
      p_captured_amount: Number((expectedMinor / 100).toFixed(2)),
      p_captured_currency: chargeCurrency,
      p_raw_meta: {
        vipps_reference: reference,
        vipps_psp_reference: captureId,
        vipps_state: 'CAPTURED',
        vipps_mode: creds.mode,
      },
    }
  );

  if (fulfillErr) {
    throw new Error(fulfillErr.message || 'vipps_fulfill_failed');
  }
  return fulfillment;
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

  const serviceClient = createClient(supabaseUrl, serviceRoleKey);
  const creds = await resolveVippsCredentials(serviceClient);

  // 1. Handle signed Vipps Webhooks (HMAC-SHA256 + x-ms-date + x-ms-content-sha256)
  const rawAuthHeader = cleanStr(req.headers.get('authorization'));
  const hasVippsHmac =
    rawAuthHeader.toUpperCase().startsWith('HMAC-SHA256 ') &&
    Boolean(req.headers.get('x-ms-date')) &&
    Boolean(req.headers.get('x-ms-content-sha256'));

  if (hasVippsHmac) {
    const rawBody = await req.text();
    if (!creds.webhookSecret) {
      return jsonResponse({ ok: false, error: 'vipps_webhook_secret_missing' }, 400);
    }
    const valid = await verifyVippsWebhookSignature(req, rawBody, creds.webhookSecret);
    if (!valid) {
      return jsonResponse({ ok: false, error: 'invalid_vipps_signature' }, 401);
    }

    const event = JSON.parse(rawBody || '{}') as Record<string, unknown>;
    const eventName = cleanStr(event?.name || event?.eventType).toLowerCase();
    const reference = cleanStr(event?.reference);

    if (!reference) {
      return jsonResponse({ received: true, ignored: 'missing_reference' });
    }

    const { data: orderRow } = await serviceClient
      .from('payment_orders')
      .select('*')
      .eq('provider', 'vipps')
      .eq('provider_order_id', reference)
      .maybeSingle();

    if (!orderRow) {
      return jsonResponse({ received: true, ignored: 'order_not_found' });
    }

    if (
      eventName === 'epayments.payment.authorized.v1' ||
      eventName === 'epayments.payment.captured.v1'
    ) {
      try {
        const token = await getVippsAccessToken(creds);
        const paymentData = await fetchVippsPayment(creds, token, reference);
        const fulfillment = await captureAndFulfillVippsOrder(
          serviceClient,
          creds,
          token,
          orderRow as Record<string, unknown>,
          reference,
          paymentData
        );
        return jsonResponse({ received: true, fulfilled: true, fulfillment });
      } catch (err) {
        return jsonResponse(
          {
            received: true,
            fulfilled: false,
            error: err instanceof Error ? err.message : 'vipps_webhook_fulfill_error',
          },
          500
        );
      }
    }

    if (
      eventName === 'epayments.payment.aborted.v1' ||
      eventName === 'epayments.payment.expired.v1' ||
      eventName === 'epayments.payment.terminated.v1'
    ) {
      if (orderRow.status !== 'completed') {
        await serviceClient
          .from('payment_orders')
          .update({
            status: 'failed',
            metadata: {
              ...((orderRow.metadata || {}) as Record<string, unknown>),
              vipps_state: eventName.split('.')[2]?.toUpperCase() || 'ABORTED',
            },
          })
          .eq('id', orderRow.id);
      }
      return jsonResponse({ received: true, markedFailed: true, event: eventName });
    }

    return jsonResponse({ received: true, ignored: eventName || 'unknown' });
  }

  // 2. Authenticated Client / Admin Actions
  if (!rawAuthHeader.startsWith('Bearer ')) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: rawAuthHeader } },
  });

  const { data: authData, error: authErr } = await userClient.auth.getUser();
  const user = authData?.user;
  if (authErr || !user) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const body = await req.json().catch(() => ({}));
  const action = cleanStr(body?.action || 'get-config').toLowerCase();

  try {
    if (action === 'get-config') {
      return jsonResponse({
        ok: true,
        enabled: creds.enabled,
        mode: creds.mode,
        currency: creds.currency,
        nokPerUsd: creds.nokPerUsd,
        allowedCountries: creds.allowedCountries,
        countryMatchMode: creds.countryMatchMode,
      });
    }

    if (action === 'test-connection') {
      const { error: permErr } = await userClient.rpc('admin_get_economy_gateway_settings');
      if (permErr) {
        return jsonResponse({ ok: false, error: 'admin_permission_required' }, 403);
      }

      if (!creds.msn || !creds.clientId || !creds.clientSecret || !creds.subscriptionKey) {
        return jsonResponse(
          {
            ok: false,
            error: 'vipps_credentials_missing',
            detail:
              'Save Merchant Serial Number (MSN), Client ID, Client Secret, and Subscription Key before testing.',
          },
          400
        );
      }

      try {
        await getVippsAccessToken(creds, true);
      } catch (err) {
        return jsonResponse(
          {
            ok: false,
            error: 'vipps_auth_failed',
            detail: err instanceof Error ? err.message : 'Unable to obtain Vipps access token',
            mode: creds.mode,
          },
          400
        );
      }

      return jsonResponse({
        ok: true,
        mode: creds.mode,
        msn: creds.msn,
        currency: creds.currency,
        enabled: creds.enabled,
        hasWebhookSecret: Boolean(creds.webhookSecret),
      });
    }

    if (!creds.enabled) {
      return jsonResponse(
        {
          ok: false,
          error: 'vipps_not_configured',
          detail: 'Vipps Direct checkout is currently disabled or keys are not configured yet.',
        },
        400
      );
    }

    if (action === 'create-payment') {
      const orderKind = cleanStr(body?.orderKind);
      const itemKey = cleanStr(body?.itemKey);
      const recipientProfileIdRaw = body?.recipientProfileId;
      const giftMessage = cleanStr(body?.giftMessage).slice(0, 180) || null;
      const returnUrl = cleanStr(body?.returnUrl);

      if (!['coin_pack', 'vip_plan', 'store_item', 'agent_package', 'partner_deposit'].includes(orderKind) || !itemKey) {
        return jsonResponse({ ok: false, error: 'invalid_order_request' }, 400);
      }
      if (!isAllowedRedirectUrl(returnUrl)) {
        return jsonResponse({ ok: false, error: 'invalid_redirect_urls' }, 400);
      }

      const recProfId =
        recipientProfileIdRaw !== null &&
        recipientProfileIdRaw !== undefined &&
        cleanStr(recipientProfileIdRaw) !== ''
          ? Number(recipientProfileIdRaw)
          : null;

      if (recProfId !== null && (!Number.isFinite(recProfId) || recProfId <= 0)) {
        return jsonResponse({ ok: false, error: 'invalid_recipient_profile_id' }, 400);
      }

      const recipientPromise =
        recProfId !== null
          ? serviceClient
              .from('profiles')
              .select('id, is_blocked')
              .eq('profile_id', recProfId)
              .maybeSingle()
          : Promise.resolve({ data: null });

      const itemLookupPromise =
        orderKind === 'coin_pack'
          ? itemKey === 'custom'
            ? serviceClient
                .from('economy_platform_config')
                .select('coins_per_usd')
                .eq('id', 1)
                .maybeSingle()
            : serviceClient
                .from('coin_packages')
                .select('*')
                .eq('pack_key', itemKey)
                .eq('is_active', true)
                .maybeSingle()
          : orderKind === 'vip_plan'
            ? serviceClient
                .from('vip_plan_catalog')
                .select('*')
                .eq('plan_key', itemKey)
                .eq('is_active', true)
                .maybeSingle()
            : orderKind === 'store_item'
              ? serviceClient
                  .from('store_catalog_items')
                  .select('*')
                  .eq('item_code', itemKey)
                  .eq('acquisition_mode', 'coins')
                  .eq('is_active', true)
                  .maybeSingle()
              : orderKind === 'partner_deposit'
                ? serviceClient
                    .from('partner_security_deposits')
                    .select('*')
                    .eq('id', itemKey)
                    .maybeSingle()
                : Promise.all([
                    serviceClient
                      .from('recharge_agents')
                      .select('id')
                      .eq('user_id', user.id)
                      .eq('is_active', true)
                      .maybeSingle(),
                    serviceClient
                      .from('recharge_packages')
                      .select('*')
                      .eq('id', Number(itemKey))
                      .eq('is_active', true)
                      .maybeSingle(),
                  ]);

      const [recRes, itemRes] = await Promise.all([recipientPromise, itemLookupPromise]);

      let recipientUserId = user.id;
      if (recProfId !== null) {
        const recProf = (recRes as { data: { id?: string; is_blocked?: boolean } | null })?.data;
        if (!recProf?.id || recProf.is_blocked) {
          return jsonResponse({ ok: false, error: 'recipient_not_found' }, 404);
        }
        recipientUserId = recProf.id;
      }

      let amountUsd = 0;
      let description = '';
      let coinsToCredit = 0;
      let vipTier: number | null = null;
      let vipDays: number | null = null;
      let virtualItemId: string | null = null;
      let agentPackageId: number | null = null;
      let storeDurationDays: number | null = null;
      let depositMeta: Record<string, unknown> = {};

      if (orderKind === 'coin_pack') {
        if (itemKey === 'custom') {
          const cfg = (itemRes as { data: { coins_per_usd?: number } | null })?.data;
          const coinsPerUsd = Math.max(100, Number(cfg?.coins_per_usd || 1000));
          const hasCustomUsd =
            body?.customUsd !== undefined &&
            body?.customUsd !== null &&
            cleanStr(body.customUsd) !== '';
          if (hasCustomUsd) {
            amountUsd = Math.round(Number(body.customUsd) * 100) / 100;
          } else {
            const rawCoins = Math.floor(Number(body?.customCoins || 0));
            amountUsd = Math.ceil((rawCoins / coinsPerUsd) * 100) / 100;
          }
          if (!Number.isFinite(amountUsd) || amountUsd < 1.0 || amountUsd > 2000.0) {
            return jsonResponse({ ok: false, error: 'custom_amount_out_of_range' }, 400);
          }
          coinsToCredit = Math.round(amountUsd * coinsPerUsd);
          description = `Famo Custom Coin Recharge (${coinsToCredit} Coins)`;
        } else {
          const pack = (itemRes as { data: Record<string, unknown> | null })?.data;
          if (!pack) return jsonResponse({ ok: false, error: 'coin_pack_not_found' }, 404);
          amountUsd = Number(pack.price_usd);
          coinsToCredit = Number(pack.base_coins) + Number(pack.bonus_coins || 0);
          description = `Famo ${pack.name_en} (${coinsToCredit} Coins)`;
        }
      } else if (orderKind === 'vip_plan') {
        const plan = (itemRes as { data: Record<string, unknown> | null })?.data;
        if (!plan) return jsonResponse({ ok: false, error: 'vip_plan_not_found' }, 404);
        amountUsd = Number(plan.price_usd);
        vipTier = Number(plan.tier_number);
        vipDays = Number(plan.duration_days);
        description = `Famo ${plan.name_en} (${vipDays} days)`;
      } else if (orderKind === 'store_item') {
        const item = (itemRes as { data: Record<string, unknown> | null })?.data;
        if (!item) return jsonResponse({ ok: false, error: 'store_item_not_found' }, 404);
        if (!isSeasonalWindowOpen(item)) {
          return jsonResponse({ ok: false, error: 'store_item_season_closed' }, 400);
        }
        const rawReqDays = body?.storeDurationDays;
        const reqDays =
          rawReqDays === null || rawReqDays === undefined || cleanStr(rawReqDays) === ''
            ? null
            : Math.trunc(Number(rawReqDays));
        const durationOpts = Array.isArray(item.duration_options)
          ? (item.duration_options as Array<Record<string, unknown>>)
          : [];
        if (durationOpts.length > 0) {
          let matched = durationOpts.find((opt) => {
            const optDays =
              opt?.days === null || opt?.days === undefined || cleanStr(opt.days) === ''
                ? null
                : Math.trunc(Number(opt.days));
            return reqDays === null ? optDays === null : optDays === reqDays;
          });
          if (!matched && reqDays === null) matched = durationOpts[0];
          if (!matched) {
            return jsonResponse({ ok: false, error: 'invalid_store_duration_option' }, 400);
          }
          storeDurationDays =
            matched.days === null || matched.days === undefined || cleanStr(matched.days) === ''
              ? null
              : Math.trunc(Number(matched.days));
          const tierCoins = Number(matched.price_coins || item.price_coins || 0);
          amountUsd = Number(matched.price_usd || (tierCoins > 0 ? tierCoins / 1000 : 0));
        } else {
          storeDurationDays =
            item.default_duration_days != null && Number(item.default_duration_days) > 0
              ? Math.trunc(Number(item.default_duration_days))
              : null;
          amountUsd = Number(item.price_usd || Number(item.price_coins) / 1000);
        }
        virtualItemId = String(item.virtual_item_id);
        description = `Famo Store: ${item.name_en}${storeDurationDays ? ` (${storeDurationDays}d)` : ''}`;
      } else if (orderKind === 'partner_deposit') {
        const dep = (itemRes as { data: Record<string, unknown> | null })?.data;
        if (!dep?.id) return jsonResponse({ ok: false, error: 'deposit_not_found' }, 404);
        if (cleanStr(dep.user_id) !== user.id) {
          return jsonResponse({ ok: false, error: 'forbidden' }, 403);
        }
        if (!['awaiting_payment', 'proof_submitted'].includes(cleanStr(dep.status))) {
          return jsonResponse({ ok: false, error: 'deposit_not_payable' }, 400);
        }
        const netDepositUsd = Number(dep.net_deposit_usd);
        if (!Number.isFinite(netDepositUsd) || netDepositUsd < 10 || netDepositUsd > 50000) {
          return jsonResponse({ ok: false, error: 'invalid_deposit_amount' }, 400);
        }
        const grossUsd = Math.ceil(((netDepositUsd + 0.25) / (1 - 0.025)) * 100) / 100;
        const feeUsd = Math.max(0, Number((grossUsd - netDepositUsd).toFixed(2)));
        amountUsd = grossUsd;
        recipientUserId = user.id;
        description = `FAMO Partner Deposit (${cleanStr(dep.reference_code)}) + Processing Fee`;
        depositMeta = {
          deposit_id: String(dep.id),
          reference_code: cleanStr(dep.reference_code),
          net_deposit_usd: netDepositUsd,
          fee_usd: feeUsd,
          deposit_payment_method: 'vipps',
        };
      } else if (orderKind === 'agent_package') {
        if (recipientUserId !== user.id) {
          return jsonResponse({ ok: false, error: 'agent_packages_self_only' }, 400);
        }
        const [agentRes, pkgRes] = itemRes as [
          { data: { id?: number } | null },
          { data: Record<string, unknown> | null },
        ];
        if (!agentRes?.data?.id) {
          return jsonResponse({ ok: false, error: 'not_active_recharge_agent' }, 403);
        }
        const pkg = pkgRes?.data;
        if (!pkg) return jsonResponse({ ok: false, error: 'agent_package_not_found' }, 404);
        amountUsd = Number(pkg.price_usd);
        const base = Number(pkg.base_coins);
        const bonusPct = Number(pkg.bonus_percentage || 0);
        coinsToCredit = base + Math.floor((base * bonusPct) / 100);
        agentPackageId = Number(pkg.id);
        description = `Famo Wholesale Agent Package: ${pkg.name} (${coinsToCredit} Coins)`;
      }

      if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
        return jsonResponse({ ok: false, error: 'invalid_amount' }, 400);
      }

      const chargeCurrency = creds.currency || 'NOK';
      const chargeAmount =
        chargeCurrency === 'NOK'
          ? Number((amountUsd * creds.nokPerUsd).toFixed(2))
          : Number(amountUsd.toFixed(2));
      const amountMinor = Math.max(100, Math.round(chargeAmount * 100));

      const { data: orderRow, error: insertErr } = await serviceClient
        .from('payment_orders')
        .insert({
          buyer_user_id: user.id,
          recipient_user_id: recipientUserId,
          order_kind: orderKind,
          item_key: itemKey,
          amount_usd: Number(amountUsd.toFixed(2)),
          currency: 'USD',
          coins_to_credit: coinsToCredit,
          vip_tier: vipTier,
          vip_days: vipDays,
          virtual_item_id: virtualItemId,
          agent_package_id: agentPackageId,
          store_duration_days: storeDurationDays,
          gift_message: giftMessage,
          provider: 'vipps',
          status: 'created',
          metadata: {
            checkout_channel: 'vipps_direct',
            expected_charge_currency: chargeCurrency,
            expected_charge_amount: Number((amountMinor / 100).toFixed(2)),
            nok_per_usd: creds.nokPerUsd,
            store_duration_resolved: orderKind === 'store_item',
            ...depositMeta,
          },
        })
        .select('id')
        .single();

      if (insertErr || !orderRow?.id) {
        return jsonResponse({ ok: false, error: insertErr?.message || 'order_create_failed' }, 500);
      }

      const reference = `famo-${orderRow.id}`;
      await serviceClient
        .from('payment_orders')
        .update({ provider_order_id: reference })
        .eq('id', orderRow.id);

      const sep = returnUrl.includes('?') ? '&' : '?';
      const returnUrlWithRef = `${returnUrl}${sep}reference=${encodeURIComponent(reference)}`;

      const token = await getVippsAccessToken(creds);
      const vippsResp = await fetch(`${creds.baseUrl}/epayment/v1/payments`, {
        method: 'POST',
        headers: {
          ...vippsSystemHeaders(creds),
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `create-${reference}`,
        },
        body: JSON.stringify({
          amount: {
            currency: chargeCurrency,
            value: amountMinor,
          },
          paymentMethod: {
            type: 'WALLET',
          },
          reference,
          userFlow: 'WEB_REDIRECT',
          returnUrl: returnUrlWithRef,
          paymentDescription: description.slice(0, 100),
        }),
      });

      const vippsData = await vippsResp.json().catch(() => ({}));
      if (!vippsResp.ok || !vippsData?.redirectUrl) {
        await serviceClient
          .from('payment_orders')
          .update({
            status: 'failed',
            metadata: {
              checkout_channel: 'vipps_direct',
              expected_charge_currency: chargeCurrency,
              expected_charge_amount: Number((amountMinor / 100).toFixed(2)),
              vipps_create_error: vippsData,
            },
          })
          .eq('id', orderRow.id);
        return jsonResponse(
          {
            ok: false,
            error: 'vipps_payment_create_failed',
            detail:
              cleanStr(vippsData?.detail || vippsData?.title || vippsData?.message) ||
              'Unable to create Vipps payment.',
          },
          400
        );
      }

      return jsonResponse({
        ok: true,
        orderId: orderRow.id,
        reference,
        redirectUrl: vippsData.redirectUrl,
        chargeCurrency,
        chargeAmount: Number((amountMinor / 100).toFixed(2)),
      });
    }

    if (action === 'verify-payment') {
      const reference = cleanStr(body?.reference);
      if (!reference) {
        return jsonResponse({ ok: false, error: 'missing_reference' }, 400);
      }

      const { data: orderRow } = await serviceClient
        .from('payment_orders')
        .select('*')
        .eq('provider', 'vipps')
        .eq('provider_order_id', reference)
        .maybeSingle();

      if (!orderRow) {
        return jsonResponse({ ok: false, error: 'payment_order_not_found' }, 404);
      }

      if (orderRow.buyer_user_id !== user.id) {
        return jsonResponse({ ok: false, error: 'forbidden' }, 403);
      }

      if (orderRow.status === 'completed') {
        const meta = (orderRow.metadata || {}) as Record<string, unknown>;
        return jsonResponse({
          ok: true,
          status: 'completed',
          alreadyCompleted: true,
          fulfillment: {
            ok: true,
            already_completed: true,
            order_id: orderRow.id,
            order_kind: orderRow.order_kind,
            coins_credited: orderRow.coins_to_credit,
            vip_tier: orderRow.vip_tier,
            recipient_user_id: orderRow.recipient_user_id,
            award_id: meta?.award_id || null,
            slot: meta?.slot || null,
            expires_at: meta?.expires_at || null,
            duration_days: orderRow.store_duration_days ?? null,
            stashed_in_bag: Boolean(meta?.stashed_in_bag),
            voucher_id: meta?.voucher_id || null,
            plan_name: meta?.plan_name || null,
          },
        });
      }

      const token = await getVippsAccessToken(creds);
      const paymentData = await fetchVippsPayment(creds, token, reference);
      const paymentState = cleanStr(paymentData?.state).toUpperCase();

      if (paymentState === 'CREATED') {
        return jsonResponse({ ok: true, status: 'pending', state: paymentState });
      }

      if (
        paymentState === 'ABORTED' ||
        paymentState === 'EXPIRED' ||
        paymentState === 'TERMINATED'
      ) {
        if (orderRow.status !== 'failed') {
          await serviceClient
            .from('payment_orders')
            .update({
              status: 'failed',
              metadata: {
                ...((orderRow.metadata || {}) as Record<string, unknown>),
                vipps_state: paymentState,
              },
            })
            .eq('id', orderRow.id);
        }
        return jsonResponse({ ok: true, status: 'cancelled', state: paymentState });
      }

      if (paymentState !== 'AUTHORIZED') {
        return jsonResponse({
          ok: true,
          status: 'pending',
          state: paymentState || 'UNKNOWN',
        });
      }

      const fulfillment = await captureAndFulfillVippsOrder(
        serviceClient,
        creds,
        token,
        orderRow as Record<string, unknown>,
        reference,
        paymentData
      );
      return jsonResponse({ ok: true, status: 'completed', state: 'CAPTURED', fulfillment });
    }

    return jsonResponse({ ok: false, error: 'unknown_action' }, 400);
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'unexpected_error' },
      500
    );
  }
});
