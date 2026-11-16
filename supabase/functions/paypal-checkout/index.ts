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

async function fetchPayPalAccessToken(creds: PayPalCreds) {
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

  return {
    ok: true as const,
    accessToken: String(body.access_token),
    appId: String(body.app_id || ''),
    scope: String(body.scope || ''),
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

  const { data: authData, error: authErr } = await userClient.auth.getUser();
  const user = authData?.user;
  if (authErr || !user) {
    return jsonResponse({ ok: false, error: 'unauthorized' }, 401);
  }

  const body = await req.json().catch(() => ({}));
  const action = cleanStr(body?.action || 'get-config').toLowerCase();

  try {
    const creds = await resolvePayPalCredentials(serviceClient);

    // -------------------------------------------------------------------------
    // ACTION: get-config (returns ONLY public Client ID & mode — never secret)
    // -------------------------------------------------------------------------
    if (action === 'get-config') {
      return jsonResponse({
        ok: true,
        enabled: creds.enabled,
        mode: creds.mode,
        clientId: creds.enabled ? creds.clientId : '',
        currency: creds.currency,
      });
    }

    // -------------------------------------------------------------------------
    // ACTION: test-connection (admin-only OAuth2 credential verification)
    // -------------------------------------------------------------------------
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

      const tokenRes = await fetchPayPalAccessToken(creds);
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

    // -------------------------------------------------------------------------
    // ACTION: create-order
    // -------------------------------------------------------------------------
    if (action === 'create-order') {
      const orderKind = cleanStr(body?.orderKind);
      const itemKey = cleanStr(body?.itemKey);
      const recipientProfileIdRaw = body?.recipientProfileId;
      const giftMessage = cleanStr(body?.giftMessage).slice(0, 180) || null;

      if (!['coin_pack', 'vip_plan', 'store_item', 'agent_package'].includes(orderKind) || !itemKey) {
        return jsonResponse({ ok: false, error: 'invalid_order_request' }, 400);
      }

      // Resolve target recipient user
      let recipientUserId = user.id;
      if (recipientProfileIdRaw !== null && recipientProfileIdRaw !== undefined && cleanStr(recipientProfileIdRaw) !== '') {
        const recProfId = Number(recipientProfileIdRaw);
        if (!Number.isFinite(recProfId) || recProfId <= 0) {
          return jsonResponse({ ok: false, error: 'invalid_recipient_profile_id' }, 400);
        }
        const { data: recProf } = await serviceClient
          .from('profiles')
          .select('id, is_blocked')
          .eq('profile_id', recProfId)
          .maybeSingle();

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

      if (orderKind === 'coin_pack') {
        const { data: pack } = await serviceClient
          .from('coin_packages')
          .select('*')
          .eq('pack_key', itemKey)
          .eq('is_active', true)
          .maybeSingle();

        if (!pack) return jsonResponse({ ok: false, error: 'coin_pack_not_found' }, 404);
        amountUsd = Number(pack.price_usd);
        coinsToCredit = Number(pack.base_coins) + Number(pack.bonus_coins || 0);
        description = `Famo ${pack.name_en} (${coinsToCredit} Coins)`;
      } else if (orderKind === 'vip_plan') {
        const { data: plan } = await serviceClient
          .from('vip_plan_catalog')
          .select('*')
          .eq('plan_key', itemKey)
          .eq('is_active', true)
          .maybeSingle();

        if (!plan) return jsonResponse({ ok: false, error: 'vip_plan_not_found' }, 404);
        amountUsd = Number(plan.price_usd);
        vipTier = Number(plan.tier_number);
        vipDays = Number(plan.duration_days);
        description = `Famo ${plan.name_en} (${vipDays} days)`;
      } else if (orderKind === 'store_item') {
        const { data: item } = await serviceClient
          .from('store_catalog_items')
          .select('*')
          .eq('item_code', itemKey)
          .eq('acquisition_mode', 'coins')
          .eq('is_active', true)
          .maybeSingle();

        if (!item) return jsonResponse({ ok: false, error: 'store_item_not_found' }, 404);
        amountUsd = Number(item.price_usd || (Number(item.price_coins) / 1000));
        virtualItemId = item.virtual_item_id;
        description = `Famo Store: ${item.name_en}`;
      } else if (orderKind === 'agent_package') {
        if (recipientUserId !== user.id) {
          return jsonResponse({ ok: false, error: 'agent_packages_self_only' }, 400);
        }
        const { data: agentRow } = await serviceClient
          .from('recharge_agents')
          .select('id')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .maybeSingle();

        if (!agentRow?.id) return jsonResponse({ ok: false, error: 'not_active_recharge_agent' }, 403);

        const pkgIdNum = Number(itemKey);
        const { data: pkg } = await serviceClient
          .from('recharge_packages')
          .select('*')
          .eq('id', pkgIdNum)
          .eq('is_active', true)
          .maybeSingle();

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
          gift_message: giftMessage,
          provider: 'paypal',
          status: 'created',
        })
        .select('*')
        .single();

      if (insertErr || !orderRow) {
        return jsonResponse({ ok: false, error: insertErr?.message || 'order_create_failed' }, 500);
      }

      const tokenRes = await fetchPayPalAccessToken(creds);
      if (!tokenRes.ok) {
        await serviceClient
          .from('payment_orders')
          .update({ status: 'failed', metadata: { oauth_error: tokenRes.error } })
          .eq('id', orderRow.id);
        return jsonResponse({ ok: false, error: 'paypal_auth_failed', detail: tokenRes.error }, 502);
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
          application_context: {
            brand_name: 'Famo',
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
          },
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

      return jsonResponse({
        ok: true,
        orderId: ppData.id,
        internalOrderId: orderRow.id,
        amountUsd: Number(amountUsd.toFixed(2)),
        currency: creds.currency,
      });
    }

    // -------------------------------------------------------------------------
    // ACTION: capture-order
    // -------------------------------------------------------------------------
    if (action === 'capture-order') {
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
        return jsonResponse({ ok: false, error: 'forbidden' }, 403);
      }

      if (orderRow.status === 'completed') {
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
          },
        });
      }

      const tokenRes = await fetchPayPalAccessToken(creds);
      if (!tokenRes.ok) {
        return jsonResponse({ ok: false, error: 'paypal_auth_failed', detail: tokenRes.error }, 502);
      }

      const baseUrl = getPayPalBaseUrl(creds.mode);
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

      let ppData = await capResp.json().catch(() => ({}));

      // If order was already captured previously (network retry), fetch authoritative order state
      if (
        !capResp.ok &&
        ppData?.details?.some?.((d: { issue?: string }) => d.issue === 'ORDER_ALREADY_CAPTURED')
      ) {
        const inspectResp = await fetch(
          `${baseUrl}/v2/checkout/orders/${encodeURIComponent(providerOrderId)}`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${tokenRes.accessToken}` },
          }
        );
        ppData = await inspectResp.json().catch(() => ({}));
      } else if (!capResp.ok) {
        await serviceClient
          .from('payment_orders')
          .update({ metadata: { paypal_capture_error: ppData } })
          .eq('id', orderRow.id);
        return jsonResponse({
          ok: false,
          error: 'paypal_capture_failed',
          detail: ppData?.details?.[0]?.description || ppData?.message || 'Payment capture did not succeed.',
        }, 400);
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

      const { data: fulfillment, error: fulfillErr } = await serviceClient.rpc(
        'service_fulfill_paypal_order',
        {
          p_order_id: orderRow.id,
          p_provider_order_id: providerOrderId,
          p_provider_capture_id: String(capture.id),
          p_captured_usd: capturedValue,
          p_captured_currency: capturedCurrency,
          p_raw_meta: {
            paypal_status: ppData.status,
            capture_status: capture.status,
            payer_email: ppData?.payer?.email_address || null,
            payer_id: ppData?.payer?.payer_id || null,
          },
        }
      );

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
