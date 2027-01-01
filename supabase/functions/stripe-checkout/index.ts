import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, stripe-signature',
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

interface StripeCreds {
  enabled: boolean;
  mode: 'live' | 'test';
  publishableKey: string;
  secretKey: string;
  webhookSecret: string;
  currency: string;
  vippsNokEnabled: boolean;
  nokPerUsd: number;
}

async function resolveStripeCredentials(serviceClient: ReturnType<typeof createClient>): Promise<StripeCreds> {
  const { data: dbCfg } = await serviceClient.rpc('service_get_stripe_credentials');
  const rawMode = cleanStr(dbCfg?.mode || Deno.env.get('STRIPE_MODE')).toLowerCase();
  const mode: 'live' | 'test' = rawMode === 'test' ? 'test' : 'live';
  const publishableKey = cleanStr(dbCfg?.publishable_key) || cleanStr(Deno.env.get('STRIPE_PUBLISHABLE_KEY'));
  const secretKey = cleanStr(dbCfg?.secret_key) || cleanStr(Deno.env.get('STRIPE_SECRET_KEY'));
  const webhookSecret = cleanStr(dbCfg?.webhook_secret) || cleanStr(Deno.env.get('STRIPE_WEBHOOK_SECRET'));
  const currency = cleanStr(dbCfg?.currency).toUpperCase() || 'USD';
  const vippsNokEnabled = dbCfg?.vipps_nok_enabled !== false;
  const nokPerUsd = Math.max(1, Number(dbCfg?.nok_per_usd || 10.8));

  const dbEnabled = dbCfg?.enabled === true;
  const envFallbackEnabled = !dbCfg?.secret_key && Boolean(publishableKey && secretKey);

  return {
    enabled: (dbEnabled || envFallbackEnabled) && Boolean(publishableKey && secretKey),
    mode,
    publishableKey,
    secretKey,
    webhookSecret,
    currency,
    vippsNokEnabled,
    nokPerUsd,
  };
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyStripeWebhookSignature(
  rawBody: string,
  sigHeader: string,
  webhookSecret: string
): Promise<boolean> {
  if (!sigHeader || !webhookSecret) return false;
  const parts = sigHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const signatures: string[] = [];
  for (const part of parts) {
    const [k, v] = part.split('=', 2);
    if (k === 't' && v) timestamp = v;
    if (k === 'v1' && v) signatures.push(v);
  }
  if (!timestamp || signatures.length === 0) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(webhookSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sigBytes = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(`${timestamp}.${rawBody}`));
  const expectedHex = Array.from(new Uint8Array(sigBytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  return signatures.some((sig) => timingSafeHexEqual(sig.toLowerCase(), expectedHex.toLowerCase()));
}

async function fulfillStripeSession(
  serviceClient: ReturnType<typeof createClient>,
  session: Record<string, unknown>
) {
  const sessionId = cleanStr(session?.id);
  const metadata = (session?.metadata || {}) as Record<string, unknown>;
  const orderId = cleanStr(metadata?.order_id || session?.client_reference_id);
  const paymentIntent = cleanStr(
    typeof session?.payment_intent === 'string'
      ? session.payment_intent
      : (session?.payment_intent as Record<string, unknown>)?.id
  );
  const captureId = paymentIntent || sessionId;
  const amountTotalMinor = Number(session?.amount_total || 0);
  const capturedCurrency = cleanStr(session?.currency || 'usd').toUpperCase();
  const capturedAmount = Number((amountTotalMinor / 100).toFixed(2));

  const customerDetails = (session?.customer_details || {}) as Record<string, unknown>;
  const isPartnerDeposit = cleanStr(metadata?.order_kind).toLowerCase() === 'partner_deposit';
  const fulfillRpc = isPartnerDeposit
    ? 'service_fulfill_partner_deposit_order'
    : 'service_fulfill_payment_order';

  const { data: fulfillment, error: fulfillErr } = await serviceClient.rpc(
    fulfillRpc,
    {
      p_order_id: orderId || null,
      p_provider: 'stripe',
      p_provider_order_id: sessionId || null,
      p_provider_capture_id: captureId,
      p_captured_amount: capturedAmount,
      p_captured_currency: capturedCurrency,
      p_raw_meta: {
        stripe_session_id: sessionId,
        stripe_payment_intent: paymentIntent || null,
        stripe_payment_status: session?.payment_status || null,
        payer_email: customerDetails?.email || null,
      },
    }
  );

  if (fulfillErr) {
    throw new Error(fulfillErr.message || 'stripe_fulfill_failed');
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
  const creds = await resolveStripeCredentials(serviceClient);

  // 1. Handle signed Stripe Webhooks (no user JWT header; authenticated by Stripe-Signature HMAC)
  const stripeSig = req.headers.get('stripe-signature') ?? '';
  if (stripeSig) {
    const rawBody = await req.text();
    if (!creds.webhookSecret) {
      return jsonResponse({ ok: false, error: 'stripe_webhook_secret_missing' }, 400);
    }
    const valid = await verifyStripeWebhookSignature(rawBody, stripeSig, creds.webhookSecret);
    if (!valid) {
      return jsonResponse({ ok: false, error: 'invalid_stripe_signature' }, 400);
    }

    const event = JSON.parse(rawBody || '{}') as {
      type?: string;
      data?: { object?: Record<string, unknown> };
    };
    const evType = cleanStr(event?.type);
    const obj = event?.data?.object || {};

    if (
      (evType === 'checkout.session.completed' || evType === 'checkout.session.async_payment_succeeded') &&
      cleanStr(obj?.payment_status).toLowerCase() === 'paid'
    ) {
      try {
        const fulfillment = await fulfillStripeSession(serviceClient, obj);
        return jsonResponse({ received: true, fulfilled: true, fulfillment });
      } catch (err) {
        return jsonResponse(
          { received: true, fulfilled: false, error: err instanceof Error ? err.message : 'webhook_fulfill_error' },
          500
        );
      }
    }

    return jsonResponse({ received: true, ignored: evType || 'unknown' });
  }

  // 2. Authenticated Client / Admin Actions
  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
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
        publishableKey: creds.enabled ? creds.publishableKey : '',
        currency: creds.currency,
        vippsNokEnabled: creds.vippsNokEnabled,
        nokPerUsd: creds.nokPerUsd,
      });
    }

    if (action === 'test-connection') {
      const { error: permErr } = await userClient.rpc('admin_get_economy_gateway_settings');
      if (permErr) {
        return jsonResponse({ ok: false, error: 'admin_permission_required' }, 403);
      }

      if (!creds.publishableKey || !creds.secretKey) {
        return jsonResponse({
          ok: false,
          error: 'stripe_credentials_missing',
          detail: 'Save both Stripe Publishable Key and Secret Key before testing.',
        }, 400);
      }

      const balResp = await fetch('https://api.stripe.com/v1/balance', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${creds.secretKey}`,
        },
      });
      const balData = await balResp.json().catch(() => ({}));
      if (!balResp.ok) {
        return jsonResponse({
          ok: false,
          error: 'stripe_auth_failed',
          detail: balData?.error?.message || `Stripe API (${balResp.status})`,
          mode: creds.mode,
        }, 400);
      }

      const availableCurr = Array.isArray(balData?.available) && balData.available[0]?.currency
        ? String(balData.available[0].currency).toUpperCase()
        : creds.currency;

      return jsonResponse({
        ok: true,
        mode: creds.mode,
        livemode: Boolean(balData?.livemode),
        currency: availableCurr,
        enabled: creds.enabled,
        hasWebhookSecret: Boolean(creds.webhookSecret),
      });
    }

    if (!creds.enabled) {
      return jsonResponse({
        ok: false,
        error: 'stripe_not_configured',
        detail: 'Stripe checkout is currently disabled or keys are not configured yet.',
      }, 400);
    }

    if (action === 'create-session') {
      const orderKind = cleanStr(body?.orderKind);
      const itemKey = cleanStr(body?.itemKey);
      const checkoutChannel = cleanStr(body?.checkoutChannel || 'standard').toLowerCase();
      const recipientProfileIdRaw = body?.recipientProfileId;
      const giftMessage = cleanStr(body?.giftMessage).slice(0, 180) || null;
      const returnUrl = cleanStr(body?.returnUrl);
      const cancelUrl = cleanStr(body?.cancelUrl);

      if (!['coin_pack', 'vip_plan', 'store_item', 'agent_package', 'partner_deposit'].includes(orderKind) || !itemKey) {
        return jsonResponse({ ok: false, error: 'invalid_order_request' }, 400);
      }
      if (!isAllowedRedirectUrl(returnUrl) || !isAllowedRedirectUrl(cancelUrl)) {
        return jsonResponse({ ok: false, error: 'invalid_redirect_urls' }, 400);
      }

      const recProfId =
        recipientProfileIdRaw !== null && recipientProfileIdRaw !== undefined && cleanStr(recipientProfileIdRaw) !== ''
          ? Number(recipientProfileIdRaw)
          : null;

      if (recProfId !== null && (!Number.isFinite(recProfId) || recProfId <= 0)) {
        return jsonResponse({ ok: false, error: 'invalid_recipient_profile_id' }, 400);
      }

      const recipientPromise = recProfId !== null
        ? serviceClient.from('profiles').select('id, is_blocked').eq('profile_id', recProfId).maybeSingle()
        : Promise.resolve({ data: null });

      const itemLookupPromise =
        orderKind === 'coin_pack'
          ? itemKey === 'custom'
            ? serviceClient.from('economy_platform_config').select('coins_per_usd').eq('id', 1).maybeSingle()
            : serviceClient.from('coin_packages').select('*').eq('pack_key', itemKey).eq('is_active', true).maybeSingle()
          : orderKind === 'vip_plan'
            ? serviceClient.from('vip_plan_catalog').select('*').eq('plan_key', itemKey).eq('is_active', true).maybeSingle()
            : orderKind === 'store_item'
              ? serviceClient.from('store_catalog_items').select('*').eq('item_code', itemKey).eq('acquisition_mode', 'coins').eq('is_active', true).maybeSingle()
              : orderKind === 'partner_deposit'
                ? serviceClient.from('partner_security_deposits').select('*').eq('id', itemKey).maybeSingle()
                : Promise.all([
                    serviceClient.from('recharge_agents').select('id').eq('user_id', user.id).eq('is_active', true).maybeSingle(),
                    serviceClient.from('recharge_packages').select('*').eq('id', Number(itemKey)).eq('is_active', true).maybeSingle(),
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
          const hasCustomUsd = body?.customUsd !== undefined && body?.customUsd !== null && cleanStr(body.customUsd) !== '';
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
          if (!matched) return jsonResponse({ ok: false, error: 'invalid_store_duration_option' }, 400);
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
        const useVippsFee = checkoutChannel === 'vipps_nok' && creds.vippsNokEnabled;
        const grossUsd = useVippsFee
          ? Math.ceil(((netDepositUsd + 0.30) / (1 - 0.029)) * 100) / 100
          : Math.ceil(((netDepositUsd + 0.30) / (1 - 0.034)) * 100) / 100;
        const feeUsd = Math.max(0, Number((grossUsd - netDepositUsd).toFixed(2)));
        amountUsd = grossUsd;
        recipientUserId = user.id;
        description = `FAMO Refundable Partner Deposit (${cleanStr(dep.reference_code)}) + Processing Fee`;
        depositMeta = {
          deposit_id: String(dep.id),
          reference_code: cleanStr(dep.reference_code),
          net_deposit_usd: netDepositUsd,
          fee_usd: feeUsd,
          deposit_payment_method: useVippsFee ? 'stripe_vipps_nok' : 'stripe_card',
        };
      } else if (orderKind === 'agent_package') {
        if (recipientUserId !== user.id) {
          return jsonResponse({ ok: false, error: 'agent_packages_self_only' }, 400);
        }
        const [agentRes, pkgRes] = itemRes as [
          { data: { id?: number } | null },
          { data: Record<string, unknown> | null },
        ];
        if (!agentRes?.data?.id) return jsonResponse({ ok: false, error: 'not_active_recharge_agent' }, 403);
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

      const useVippsNok = checkoutChannel === 'vipps_nok' && creds.vippsNokEnabled;
      const chargeCurrency = useVippsNok ? 'NOK' : creds.currency || 'USD';
      const chargeAmount = useVippsNok
        ? Number((amountUsd * creds.nokPerUsd).toFixed(2))
        : chargeCurrency === 'NOK'
          ? Number((amountUsd * creds.nokPerUsd).toFixed(2))
          : Number(amountUsd.toFixed(2));
      const unitAmountMinor = Math.max(100, Math.round(chargeAmount * 100));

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
          provider: 'stripe',
          status: 'created',
          metadata: {
            checkout_channel: checkoutChannel,
            expected_charge_currency: chargeCurrency,
            expected_charge_amount: Number((unitAmountMinor / 100).toFixed(2)),
            store_duration_resolved: orderKind === 'store_item',
            ...depositMeta,
          },
        })
        .select('id')
        .single();

      if (insertErr || !orderRow?.id) {
        return jsonResponse({ ok: false, error: insertErr?.message || 'order_create_failed' }, 500);
      }

      const sep = returnUrl.includes('?') ? '&' : '?';
      const successUrlWithSession = `${returnUrl}${sep}session_id={CHECKOUT_SESSION_ID}`;

      const form = new URLSearchParams();
      form.set('mode', 'payment');
      form.set('success_url', successUrlWithSession);
      form.set('cancel_url', cancelUrl);
      form.set('client_reference_id', orderRow.id);
      if (user.email) form.set('customer_email', user.email);
      form.set('line_items[0][quantity]', '1');
      form.set('line_items[0][price_data][currency]', chargeCurrency.toLowerCase());
      form.set('line_items[0][price_data][unit_amount]', String(unitAmountMinor));
      form.set('line_items[0][price_data][product_data][name]', description);
      form.set('metadata[order_id]', orderRow.id);
      form.set('metadata[order_kind]', orderKind);
      form.set('metadata[buyer_user_id]', user.id);

      if (useVippsNok) {
        form.set('payment_method_types[0]', 'vipps');
        form.set('payment_method_types[1]', 'card');
      }

      const stripeResp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      });

      const stripeSession = await stripeResp.json().catch(() => ({}));
      if (!stripeResp.ok || !stripeSession?.id || !stripeSession?.url) {
        await serviceClient
          .from('payment_orders')
          .update({
            status: 'failed',
            metadata: { stripe_create_error: stripeSession },
          })
          .eq('id', orderRow.id);
        return jsonResponse({
          ok: false,
          error: 'stripe_session_failed',
          detail: stripeSession?.error?.message || 'Unable to create Stripe checkout session.',
        }, 400);
      }

      await serviceClient
        .from('payment_orders')
        .update({ provider_order_id: String(stripeSession.id) })
        .eq('id', orderRow.id);

      return jsonResponse({
        ok: true,
        orderId: orderRow.id,
        sessionId: stripeSession.id,
        url: stripeSession.url,
        chargeCurrency,
        chargeAmount: Number((unitAmountMinor / 100).toFixed(2)),
      });
    }

    if (action === 'verify-session') {
      const sessionId = cleanStr(body?.sessionId);
      if (!sessionId) {
        return jsonResponse({ ok: false, error: 'missing_session_id' }, 400);
      }

      const { data: orderRow } = await serviceClient
        .from('payment_orders')
        .select('*')
        .eq('provider', 'stripe')
        .eq('provider_order_id', sessionId)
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
          },
        });
      }

      const sessResp = await fetch(
        `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${creds.secretKey}` },
        }
      );
      const sessData = await sessResp.json().catch(() => ({}));
      if (!sessResp.ok) {
        return jsonResponse({
          ok: false,
          error: 'stripe_session_lookup_failed',
          detail: sessData?.error?.message || 'Unable to verify Stripe payment session.',
        }, 400);
      }

      if (cleanStr(sessData?.payment_status).toLowerCase() !== 'paid') {
        return jsonResponse({
          ok: false,
          error: 'stripe_payment_incomplete',
          detail: `Stripe payment status is ${sessData?.payment_status || 'unpaid'}.`,
        }, 400);
      }

      const fulfillment = await fulfillStripeSession(serviceClient, {
        ...sessData,
        metadata: {
          ...((sessData?.metadata || {}) as Record<string, unknown>),
          order_id: orderRow.id,
          order_kind: orderRow.order_kind,
        },
      });
      return jsonResponse({ ok: true, fulfillment });
    }

    return jsonResponse({ ok: false, error: 'unknown_action' }, 400);
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'unexpected_error' },
      500
    );
  }
});
