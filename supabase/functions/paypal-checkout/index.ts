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

interface PayPalCreds {
  enabled: boolean;
  mode: 'live' | 'sandbox';
  clientId: string;
  clientSecret: string;
  currency: string;
}

// Warm-instance OAuth2 token cache (~50 minutes TTL vs PayPal 9h expiry)
let cachedToken: {
  cacheKey: string;
  accessToken: string;
  appId: string;
  scope: string;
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
    return {
      ok: true as const,
      accessToken: cachedToken.accessToken,
      appId: cachedToken.appId,
      scope: cachedToken.scope,
    };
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
      status: resp.status,
      error: body?.error_description || body?.error || `PayPal OAuth error (${resp.status})`,
    };
  }

  const ttlMs = Math.max(60, Math.min(3000, Number(body.expires_in || 3000) - 300)) * 1000;
  cachedToken = {
    cacheKey,
    accessToken: String(body.access_token),
    appId: String(body.app_id || ''),
    scope: String(body.scope || ''),
    expiresAtMs: nowMs + ttlMs,
  };

  return {
    ok: true as const,
    accessToken: cachedToken.accessToken,
    appId: cachedToken.appId,
    scope: cachedToken.scope,
  };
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
  const action = cleanStr(body?.action || 'get-config').toLowerCase();

  try {
    if (action === 'get-config') {
      return jsonResponse({
        ok: true,
        enabled: creds.enabled,
        mode: creds.mode,
        clientId: creds.enabled ? creds.clientId : '',
        currency: creds.currency,
      });
    }

    if (action === 'test-connection') {
      const { error: permErr } = await userClient.rpc('admin_get_economy_gateway_settings');
      if (permErr) {
        return jsonResponse({ ok: false, error: 'admin_permission_required' }, 403);
      }

      if (!creds.clientId || !creds.clientSecret) {
        return jsonResponse({
          ok: false,
          error: 'paypal_credentials_missing',
          detail: 'Save both PayPal Client ID and PayPal Client Secret before testing.',
        }, 400);
      }

      const tokenRes = await fetchPayPalAccessToken(creds, true);
      if (!tokenRes.ok) {
        return jsonResponse({
          ok: false,
          error: 'paypal_auth_failed',
          detail: tokenRes.error,
          mode: creds.mode,
        }, 400);
      }

      return jsonResponse({
        ok: true,
        mode: creds.mode,
        appId: tokenRes.appId,
        enabled: creds.enabled,
      });
    }

    if (!creds.enabled) {
      return jsonResponse({
        ok: false,
        error: 'paypal_not_configured',
        detail: 'PayPal checkout is currently disabled or credentials are not yet configured.',
      }, 400);
    }

    if (action === 'create-order') {
      const orderKind = cleanStr(body?.orderKind);
      const itemKey = cleanStr(body?.itemKey);
      const recipientProfileIdRaw = body?.recipientProfileId;
      const giftMessage = cleanStr(body?.giftMessage).slice(0, 180) || null;
      const returnUrl = cleanStr(body?.returnUrl);
      const cancelUrl = cleanStr(body?.cancelUrl);

      if (!['coin_pack', 'vip_plan', 'store_item', 'agent_package', 'partner_deposit'].includes(orderKind) || !itemKey) {
        return jsonResponse({ ok: false, error: 'invalid_order_request' }, 400);
      }

      // Parallelize recipient resolution, item catalog lookup, and PayPal OAuth2 token acquisition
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

      const [recRes, itemRes, tokenRes] = await Promise.all([
        recipientPromise,
        itemLookupPromise,
        fetchPayPalAccessToken(creds),
      ]);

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
            return jsonResponse({
              ok: false,
              error: 'custom_amount_out_of_range',
              detail: 'Custom recharge amount must be between $1.00 and $2,000.00 USD.',
            }, 400);
          }
          // Derive credited coins strictly from calibrated server USD rate to prevent tampering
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

        if (reqDays !== null && (!Number.isFinite(reqDays) || reqDays <= 0)) {
          return jsonResponse({ ok: false, error: 'invalid_store_duration_option' }, 400);
        }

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
          if (!matched && reqDays === null) {
            matched = durationOpts[0];
          }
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
        const grossUsd = Math.ceil(((netDepositUsd + 0.30) / (1 - 0.044)) * 100) / 100;
        const feeUsd = Math.max(0, Number((grossUsd - netDepositUsd).toFixed(2)));
        amountUsd = grossUsd;
        recipientUserId = user.id;
        description = `FAMO Refundable Partner Deposit (${cleanStr(dep.reference_code)}) + Fee`;
        depositMeta = {
          deposit_id: String(dep.id),
          reference_code: cleanStr(dep.reference_code),
          net_deposit_usd: netDepositUsd,
          fee_usd: feeUsd,
          deposit_payment_method: 'paypal',
          expected_charge_currency: creds.currency,
          expected_charge_amount: Number(grossUsd.toFixed(2)),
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

      if (!tokenRes.ok) {
        return jsonResponse({ ok: false, error: 'paypal_auth_failed', detail: tokenRes.error }, 502);
      }

      const { data: orderRow, error: insertErr } = await serviceClient
        .from('payment_orders')
        .insert({
          buyer_user_id: user.id,
          recipient_user_id: recipientUserId,
          order_kind: orderKind,
          item_key: itemKey,
          amount_usd: Number(amountUsd.toFixed(2)),
          currency: creds.currency,
          coins_to_credit: coinsToCredit,
          vip_tier: vipTier,
          vip_days: vipDays,
          virtual_item_id: virtualItemId,
          agent_package_id: agentPackageId,
          store_duration_days: storeDurationDays,
          gift_message: giftMessage,
          metadata: orderKind === 'store_item' ? { store_duration_resolved: true } : depositMeta,
          provider: 'paypal',
          status: 'created',
        })
        .select('*')
        .single();

      if (insertErr || !orderRow) {
        return jsonResponse({ ok: false, error: insertErr?.message || 'order_create_failed' }, 500);
      }

      const appContext: Record<string, string> = {
        brand_name: 'Famo',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
      };
      if (isAllowedRedirectUrl(returnUrl) && isAllowedRedirectUrl(cancelUrl)) {
        appContext.return_url = returnUrl;
        appContext.cancel_url = cancelUrl;
      }

      const baseUrl = getPayPalBaseUrl(creds.mode);
      const ppResp = await fetch(`${baseUrl}/v2/checkout/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenRes.accessToken}`,
          'Content-Type': 'application/json',
          'PayPal-Request-Id': orderRow.id,
        },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [
            {
              custom_id: orderRow.id,
              reference_id: orderKind,
              description: description.slice(0, 120),
              amount: {
                currency_code: creds.currency,
                value: amountUsd.toFixed(2),
              },
            },
          ],
          application_context: appContext,
        }),
      });

      const ppData = await ppResp.json().catch(() => ({}));
      if (!ppResp.ok || !ppData?.id) {
        await serviceClient
          .from('payment_orders')
          .update({ status: 'failed', metadata: { paypal_create_error: ppData } })
          .eq('id', orderRow.id);
        return jsonResponse({
          ok: false,
          error: 'paypal_order_create_failed',
          detail: ppData?.details?.[0]?.description || ppData?.message || 'Could not initialize PayPal order.',
        }, 502);
      }

      await serviceClient
        .from('payment_orders')
        .update({ provider_order_id: ppData.id })
        .eq('id', orderRow.id);

      const approveLink = Array.isArray(ppData?.links)
        ? ppData.links.find((l: { rel?: string; href?: string }) => l.rel === 'approve')?.href || null
        : null;

      return jsonResponse({
        ok: true,
        orderId: ppData.id,
        internalOrderId: orderRow.id,
        approveUrl: approveLink,
        amountUsd: Number(amountUsd.toFixed(2)),
        currency: creds.currency,
      });
    }

    if (action === 'capture-order' || action === 'reconcile-order') {
      const providerOrderId = cleanStr(body?.orderId);
      if (!providerOrderId) {
        return jsonResponse({ ok: false, error: 'missing_order_id' }, 400);
      }

      const { data: orderRow } = await serviceClient
        .from('payment_orders')
        .select('*')
        .eq('provider_order_id', providerOrderId)
        .maybeSingle();

      if (!orderRow) {
        return jsonResponse({ ok: false, error: 'payment_order_not_found' }, 404);
      }

      if (orderRow.buyer_user_id !== user.id) {
        const { error: permErr } = await userClient.rpc('admin_get_economy_gateway_settings');
        if (permErr) {
          return jsonResponse({ ok: false, error: 'forbidden' }, 403);
        }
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

      const tokenRes = await fetchPayPalAccessToken(creds);
      if (!tokenRes.ok) {
        return jsonResponse({ ok: false, error: 'paypal_auth_failed', detail: tokenRes.error }, 502);
      }

      const baseUrl = getPayPalBaseUrl(creds.mode);
      let ppData: Record<string, unknown> = {};

      if (action === 'reconcile-order') {
        const inspectResp = await fetch(
          `${baseUrl}/v2/checkout/orders/${encodeURIComponent(providerOrderId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${tokenRes.accessToken}` },
          }
        );
        ppData = (await inspectResp.json().catch(() => ({}))) as Record<string, unknown>;
        if (!inspectResp.ok) {
          return jsonResponse({
            ok: false,
            error: 'paypal_reconcile_failed',
            detail: (ppData?.message as string) || 'Could not inspect PayPal order.',
          }, 400);
        }
        if (cleanStr(ppData?.status).toUpperCase() === 'APPROVED') {
          const capResp = await fetch(
            `${baseUrl}/v2/checkout/orders/${encodeURIComponent(providerOrderId)}/capture`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${tokenRes.accessToken}`,
                'Content-Type': 'application/json',
              },
            }
          );
          ppData = (await capResp.json().catch(() => ({}))) as Record<string, unknown>;
        } else if (cleanStr(ppData?.status).toUpperCase() !== 'COMPLETED') {
          return jsonResponse({
            ok: false,
            error: 'paypal_payment_incomplete',
            detail: `PayPal status is ${ppData?.status || 'CREATED'}.`,
          }, 400);
        }
      } else {
        const capResp = await fetch(
          `${baseUrl}/v2/checkout/orders/${encodeURIComponent(providerOrderId)}/capture`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${tokenRes.accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        );

        ppData = (await capResp.json().catch(() => ({}))) as Record<string, unknown>;

        if (
          !capResp.ok &&
          (ppData?.details as Array<{ issue?: string }> | undefined)?.some?.((d) => d.issue === 'ORDER_ALREADY_CAPTURED')
        ) {
          const inspectResp = await fetch(
            `${baseUrl}/v2/checkout/orders/${encodeURIComponent(providerOrderId)}`,
            {
              method: 'GET',
              headers: { Authorization: `Bearer ${tokenRes.accessToken}` },
            }
          );
          ppData = (await inspectResp.json().catch(() => ({}))) as Record<string, unknown>;
        } else if (!capResp.ok) {
          await serviceClient
            .from('payment_orders')
            .update({ metadata: { paypal_capture_error: ppData } })
            .eq('id', orderRow.id);
          return jsonResponse({
            ok: false,
            error: 'paypal_capture_failed',
            detail:
              (ppData?.details as Array<{ description?: string }> | undefined)?.[0]?.description ||
              (ppData?.message as string) ||
              'Payment capture did not succeed.',
          }, 400);
        }
      }

      const capture = ppData?.purchase_units?.[0]?.payments?.captures?.[0];
      if (ppData?.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') {
        return jsonResponse({
          ok: false,
          error: 'paypal_payment_incomplete',
          detail: `PayPal status is ${ppData?.status || 'UNKNOWN'} / capture ${capture?.status || 'UNKNOWN'}.`,
        }, 400);
      }

      const capturedValue = Number(capture?.amount?.value);
      const capturedCurrency = cleanStr(capture?.amount?.currency_code).toUpperCase();

      const rawMeta = {
        paypal_status: ppData.status,
        capture_status: capture.status,
        payer_email: ppData?.payer?.email_address || null,
        payer_id: ppData?.payer?.payer_id || null,
      };

      const { data: fulfillment, error: fulfillErr } =
        orderRow.order_kind === 'partner_deposit'
          ? await serviceClient.rpc('service_fulfill_partner_deposit_order', {
              p_order_id: orderRow.id,
              p_provider: 'paypal',
              p_provider_order_id: providerOrderId,
              p_provider_capture_id: String(capture.id),
              p_captured_amount: capturedValue,
              p_captured_currency: capturedCurrency,
              p_raw_meta: rawMeta,
            })
          : await serviceClient.rpc('service_fulfill_paypal_order', {
              p_order_id: orderRow.id,
              p_provider_order_id: providerOrderId,
              p_provider_capture_id: String(capture.id),
              p_captured_usd: capturedValue,
              p_captured_currency: capturedCurrency,
              p_raw_meta: rawMeta,
            });

      if (fulfillErr) {
        return jsonResponse({ ok: false, error: fulfillErr.message }, 500);
      }

      return jsonResponse({
        ok: true,
        fulfillment,
      });
    }

    return jsonResponse({ ok: false, error: 'unknown_action' }, 400);
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'unexpected_error' },
      500
    );
  }
});
