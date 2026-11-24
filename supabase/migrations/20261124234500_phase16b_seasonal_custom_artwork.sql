-- Phase 16B: Custom Seasonal Cover & Symbol Artwork + Prepaid External Coupon Preview Enrichment

ALTER TABLE famo_seasonal.seasons
  ADD COLUMN IF NOT EXISTS cover_image_url text;

CREATE OR REPLACE FUNCTION famo_seasonal.season_public_summary(p_season famo_seasonal.seasons, p_today date)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public', 'famo_seasonal', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'id', p_season.id,
    'slug', p_season.slug,
    'theme_preset', p_season.theme_preset,
    'cover_image_url', NULLIF(btrim(COALESCE(p_season.cover_image_url, '')), ''),
    'title_en', p_season.title_en,
    'title_ar', p_season.title_ar,
    'subtitle_en', p_season.subtitle_en,
    'subtitle_ar', p_season.subtitle_ar,
    'status', p_season.status,
    'starts_on', p_season.starts_on::text,
    'ends_on', (p_season.starts_on + (p_season.days_count - 1))::text,
    'claim_deadline', (p_season.starts_on + (p_season.days_count - 1) + p_season.claim_deadline_days)::text,
    'days_count', p_season.days_count,
    'timezone', p_season.timezone,
    'claim_deadline_days', p_season.claim_deadline_days,
    'today_in_tz', p_today::text,
    'days_until_start', GREATEST(0, (p_season.starts_on - p_today)),
    'current_day_number', CASE
      WHEN p_today < p_season.starts_on THEN 0
      ELSE LEAST(p_season.days_count, (p_today - p_season.starts_on) + 1)
    END,
    'premium_price_coins', p_season.premium_price_coins,
    'max_premium_cards_per_user', p_season.max_premium_cards_per_user,
    'loyalty_enabled', p_season.loyalty_enabled,
    'loyalty_min_activity_days', p_season.loyalty_min_activity_days,
    'loyalty_max_gems_budget', p_season.loyalty_max_gems_budget,
    'premium_max_coins_budget', p_season.premium_max_coins_budget,
    'symbols_config', p_season.symbols_config,
    'instant_win_config', p_season.instant_win_config,
    'revision', p_season.revision
  );
$function$;

CREATE OR REPLACE FUNCTION famo_seasonal.build_public_odds(p_season famo_seasonal.seasons)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'famo_seasonal', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_track text;
  v_out jsonb := '{}'::jsonb;
  v_slots jsonb;
  v_rows jsonb;
  v_slot jsonb;
  v_sym jsonb;
  v_total integer;
  v_rem integer;
  v_pool_total integer;
  v_pool_rem integer;
BEGIN
  FOREACH v_track IN ARRAY ARRAY['premium', 'loyalty_free'] LOOP
    v_slots := COALESCE(p_season.prize_pool_deck->v_track, '[]'::jsonb);
    v_rows := '[]'::jsonb;
    v_pool_total := 0;
    v_pool_rem := 0;
    FOR v_slot IN SELECT value FROM jsonb_array_elements(v_slots) LOOP
      v_total := GREATEST(0, COALESCE((v_slot->>'total_slots')::integer, 0));
      v_rem := GREATEST(0, v_total - COALESCE((v_slot->>'allocated_slots')::integer, 0));
      v_pool_total := v_pool_total + v_total;
      v_pool_rem := v_pool_rem + v_rem;
      IF (v_slot->>'kind') IN ('symbol', 'instant') THEN
        v_sym := NULL;
        IF (v_slot->>'kind') = 'symbol' THEN
          SELECT value INTO v_sym
          FROM jsonb_array_elements(p_season.symbols_config) AS value
          WHERE value->>'key' = v_slot->>'symbol_key'
          LIMIT 1;
        END IF;
        v_rows := v_rows || jsonb_build_array(
          jsonb_build_object(
            'kind', v_slot->>'kind',
            'symbol_key', v_slot->>'symbol_key',
            'image_url', NULLIF(btrim(COALESCE(v_sym->>'image_url', '')), ''),
            'instant_amount', COALESCE((v_slot->>'instant_amount')::integer, 0),
            'total_slots', v_total,
            'remaining_slots', v_rem,
            'label_en', COALESCE(v_sym->>'label_en', NULL),
            'label_ar', COALESCE(v_sym->>'label_ar', NULL),
            'count_required', COALESCE((v_sym->>'count_required')::integer, NULL),
            'premium_coins', COALESCE((v_sym->>'premium_coins')::integer, COALESCE((v_slot->>'instant_amount')::integer, 0)),
            'premium_vip_tier', COALESCE((v_sym->>'premium_vip_tier')::integer, 0),
            'premium_vip_days', COALESCE((v_sym->>'premium_vip_days')::integer, 0),
            'loyalty_gems', COALESCE((v_sym->>'loyalty_gems')::integer, COALESCE((v_slot->>'instant_amount')::integer, 0))
          )
        );
      END IF;
    END LOOP;
    v_out := jsonb_set(
      v_out,
      ARRAY[v_track],
      jsonb_build_object(
        'total_deck_cards', v_pool_total,
        'remaining_deck_cards', v_pool_rem,
        'prizes', v_rows
      ),
      true
    );
  END LOOP;
  RETURN v_out;
END;
$function$;

CREATE OR REPLACE FUNCTION public.seasonal_calendar_read(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_seasonal', 'famo_private', 'staff_fairness_lab', 'famo_withdrawal_pricing', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, ''));
  v_season famo_seasonal.seasons%ROWTYPE;
  v_today date;
  v_seasons_arr jsonb := '[]'::jsonb;
  v_cards_arr jsonb := '[]'::jsonb;
  v_codes_arr jsonb := '[]'::jsonb;
  v_card famo_seasonal.cards%ROWTYPE;
  v_code famo_seasonal.gift_codes%ROWTYPE;
  v_sender_name text;
  v_sender_pid bigint;
  v_wallet_coins integer := 0;
  v_wallet_gems integer := 0;
  v_is_staff boolean := false;
  v_prof_created timestamptz;
  v_has_loyalty boolean := false;
  v_premium_count integer := 0;
  v_code_str text;
  v_my_card_count integer;
  v_top_coins integer := 0;
  v_top_vip_days integer := 0;
  v_rec record;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT COALESCE(w.coins, 0), COALESCE(w.gems, 0)
    INTO v_wallet_coins, v_wallet_gems
    FROM public.wallets w WHERE w.user_id = v_uid;
    v_wallet_coins := COALESCE(v_wallet_coins, 0);
    v_wallet_gems := COALESCE(v_wallet_gems, 0);

    v_is_staff := COALESCE(staff_fairness_lab.current_staff(v_uid), false);
    SELECT p.created_at INTO v_prof_created FROM public.profiles p WHERE p.id = v_uid;
  END IF;

  IF v_op = 'list_seasons' THEN
    FOR v_season IN
      SELECT s.*
      FROM famo_seasonal.seasons s
      WHERE s.status IN ('active', 'scheduled', 'ended')
      ORDER BY
        CASE s.status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
        s.starts_on ASC,
        s.created_at DESC
    LOOP
      v_today := famo_seasonal.season_today(v_season.timezone);
      v_my_card_count := 0;
      IF v_uid IS NOT NULL THEN
        SELECT count(*)::integer INTO v_my_card_count
        FROM famo_seasonal.cards c
        WHERE c.season_id = v_season.id AND c.owner_user_id = v_uid;
      END IF;
      v_seasons_arr := v_seasons_arr || jsonb_build_array(
        famo_seasonal.season_public_summary(v_season, v_today) ||
        jsonb_build_object('my_cards_count', v_my_card_count)
      );
    END LOOP;

    RETURN jsonb_build_object(
      'available', true,
      'server_now', now(),
      'seasons', v_seasons_arr
    );
  ELSIF v_op = 'season_detail' THEN
    SELECT s.*
    INTO v_season
    FROM famo_seasonal.seasons s
    WHERE (
      (NULLIF(btrim(p_input->>'slug'), '') IS NOT NULL AND s.slug = btrim(p_input->>'slug'))
      OR (NULLIF(btrim(p_input->>'season_id'), '') IS NOT NULL AND s.id = (p_input->>'season_id')::uuid)
    )
    AND s.status IN ('active', 'scheduled', 'ended')
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('available', false, 'error', 'season_not_found');
    END IF;

    v_today := famo_seasonal.season_today(v_season.timezone);

    IF v_uid IS NOT NULL THEN
      FOR v_card IN
        SELECT c.*
        FROM famo_seasonal.cards c
        WHERE c.season_id = v_season.id AND c.owner_user_id = v_uid
        ORDER BY
          CASE c.card_tier WHEN 'loyalty_free' THEN 0 WHEN 'gifted' THEN 1 ELSE 2 END,
          c.created_at DESC
      LOOP
        IF v_card.card_tier = 'loyalty_free' THEN
          v_has_loyalty := true;
        ELSE
          v_premium_count := v_premium_count + 1;
        END IF;

        v_sender_name := NULL;
        v_sender_pid := NULL;
        IF v_card.gifted_by_user_id IS NOT NULL THEN
          SELECT COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text), p.profile_id
          INTO v_sender_name, v_sender_pid
          FROM public.profiles p WHERE p.id = v_card.gifted_by_user_id;
        END IF;

        v_cards_arr := v_cards_arr || jsonb_build_array(
          famo_seasonal.sanitize_card(v_card, v_season, v_today, v_sender_name, v_sender_pid)
        );
      END LOOP;

      FOR v_rec IN
        SELECT gc.id, gc.code, gc.dedication_to, gc.gift_message, gc.price_coins_paid,
               gc.status, gc.created_at, gc.redeemed_at, gc.expires_at,
               p.name AS redeemer_name, p.profile_id AS redeemer_profile_id
        FROM famo_seasonal.gift_codes gc
        LEFT JOIN public.profiles p ON p.id = gc.redeemed_by_user_id
        WHERE gc.season_id = v_season.id AND gc.purchased_by_user_id = v_uid
        ORDER BY gc.created_at DESC
        LIMIT 25
      LOOP
        v_codes_arr := v_codes_arr || jsonb_build_array(to_jsonb(v_rec));
      END LOOP;
    END IF;

    RETURN jsonb_build_object(
      'available', true,
      'server_now', now(),
      'season', famo_seasonal.season_public_summary(v_season, v_today),
      'prize_odds', famo_seasonal.build_public_odds(v_season),
      'my_cards', v_cards_arr,
      'my_gift_codes', v_codes_arr,
      'viewer', jsonb_build_object(
        'authenticated', (v_uid IS NOT NULL),
        'is_staff', v_is_staff,
        'loyalty_eligible', (
          v_uid IS NOT NULL
          AND NOT v_is_staff
          AND v_season.loyalty_enabled
          AND NOT v_has_loyalty
          AND (
            v_season.loyalty_min_activity_days = 0
            OR (v_prof_created IS NOT NULL AND v_prof_created <= now() - make_interval(days => v_season.loyalty_min_activity_days))
          )
        ),
        'has_loyalty_card', v_has_loyalty,
        'premium_cards_count', v_premium_count,
        'wallet_coins', v_wallet_coins,
        'wallet_gems', v_wallet_gems
      )
    );
  ELSIF v_op = 'preview_gift_code' THEN
    v_code_str := upper(btrim(COALESCE(p_input->>'code', '')));
    IF v_code_str = '' THEN
      RETURN jsonb_build_object('valid', false, 'error', 'empty_gift_code');
    END IF;

    SELECT gc.* INTO v_code
    FROM famo_seasonal.gift_codes gc
    WHERE upper(gc.code) = v_code_str
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('valid', false, 'error', 'invalid_gift_code');
    END IF;

    SELECT s.* INTO v_season FROM famo_seasonal.seasons s WHERE s.id = v_code.season_id;
    SELECT COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text), p.profile_id
    INTO v_sender_name, v_sender_pid
    FROM public.profiles p WHERE p.id = v_code.purchased_by_user_id;

    SELECT
      COALESCE(MAX((val->>'premium_coins')::integer), 0),
      COALESCE(MAX((val->>'premium_vip_days')::integer), 0)
    INTO v_top_coins, v_top_vip_days
    FROM jsonb_array_elements(COALESCE(v_season.symbols_config, '[]'::jsonb)) AS val;

    RETURN jsonb_build_object(
      'valid', (v_code.status = 'active' AND (v_code.expires_at IS NULL OR v_code.expires_at > now())),
      'status', CASE WHEN v_code.status = 'active' AND v_code.expires_at IS NOT NULL AND v_code.expires_at <= now() THEN 'expired' ELSE v_code.status END,
      'code', v_code.code,
      'season_slug', v_season.slug,
      'season_title_en', v_season.title_en,
      'season_title_ar', v_season.title_ar,
      'theme_preset', v_season.theme_preset,
      'cover_image_url', NULLIF(btrim(COALESCE(v_season.cover_image_url, '')), ''),
      'top_prize_coins', v_top_coins,
      'top_vip_days', v_top_vip_days,
      'dedication_to', v_code.dedication_to,
      'gift_message', v_code.gift_message,
      'sender_name', v_sender_name,
      'sender_profile_id', v_sender_pid
    );
  ELSE
    RAISE EXCEPTION 'unsupported_read_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.seasonal_calendar_admin(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_seasonal', 'famo_private', 'staff_fairness_lab', 'famo_withdrawal_pricing', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, ''));
  v_season famo_seasonal.seasons%ROWTYPE;
  v_code famo_seasonal.gift_codes%ROWTYPE;
  v_seasons_arr jsonb := '[]'::jsonb;
  v_payouts_arr jsonb := '[]'::jsonb;
  v_codes_arr jsonb := '[]'::jsonb;
  v_stats record;
  v_rec record;
  v_slug text;
  v_season_id uuid;
  v_refund boolean := COALESCE((p_input->>'refund_coins')::boolean, true);
  v_usd_per_gem numeric := 0.0007;
BEGIN
  IF v_uid IS NULL OR NOT public.has_staff_permission(v_uid, 'can_manage_rewards') THEN
    RAISE EXCEPTION 'admin_permission_required' USING ERRCODE = '42501';
  END IF;

  IF v_op = 'list_seasons' THEN
    FOR v_season IN
      SELECT s.*
      FROM famo_seasonal.seasons s
      ORDER BY
        CASE s.status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'draft' THEN 2 WHEN 'ended' THEN 3 ELSE 4 END,
        s.starts_on DESC,
        s.created_at DESC
    LOOP
      SELECT
        count(*) FILTER (WHERE card_tier = 'loyalty_free')::integer AS loyalty_cards,
        count(*) FILTER (WHERE card_tier IN ('premium', 'gifted'))::integer AS premium_cards,
        COALESCE(sum(price_coins_paid), 0)::bigint AS cards_coins_revenue
      INTO v_stats
      FROM famo_seasonal.cards
      WHERE season_id = v_season.id;

      SELECT
        count(*) FILTER (WHERE status = 'active')::integer AS active_codes,
        count(*) FILTER (WHERE status = 'redeemed')::integer AS redeemed_codes,
        COALESCE(sum(price_coins_paid) FILTER (WHERE status <> 'revoked'), 0)::bigint AS codes_coins_revenue
      INTO v_rec
      FROM famo_seasonal.gift_codes
      WHERE season_id = v_season.id;

      v_seasons_arr := v_seasons_arr || jsonb_build_array(
        to_jsonb(v_season) || jsonb_build_object(
          'stats', jsonb_build_object(
            'loyalty_cards', COALESCE(v_stats.loyalty_cards, 0),
            'premium_cards', COALESCE(v_stats.premium_cards, 0),
            'active_gift_codes', COALESCE(v_rec.active_codes, 0),
            'redeemed_gift_codes', COALESCE(v_rec.redeemed_codes, 0),
            'total_coins_collected', COALESCE(v_stats.cards_coins_revenue, 0) + COALESCE(v_rec.codes_coins_revenue, 0),
            'loyalty_max_usd_estimate', round((v_season.loyalty_max_gems_budget::numeric * v_usd_per_gem), 2),
            'loyalty_paid_usd_estimate', round((v_season.loyalty_gems_paid::numeric * v_usd_per_gem), 2),
            'usd_per_gem', v_usd_per_gem
          )
        )
      );
    END LOOP;

    RETURN jsonb_build_object(
      'available', true,
      'usd_per_gem', v_usd_per_gem,
      'seasons', v_seasons_arr
    );

  ELSIF v_op = 'save_season' THEN
    v_season_id := NULLIF(btrim(COALESCE(p_input->>'id', '')), '')::uuid;
    v_slug := lower(regexp_replace(btrim(COALESCE(p_input->>'slug', '')), '[^a-z0-9\-]+', '-', 'g'));
    v_slug := trim(BOTH '-' FROM v_slug);
    IF v_slug = '' THEN
      RAISE EXCEPTION 'invalid_season_slug' USING ERRCODE = '22023';
    END IF;

    IF v_season_id IS NOT NULL THEN
      UPDATE famo_seasonal.seasons
      SET slug = v_slug,
          theme_preset = COALESCE(NULLIF(p_input->>'theme_preset', ''), theme_preset),
          cover_image_url = CASE
            WHEN p_input ? 'cover_image_url' THEN NULLIF(btrim(COALESCE(p_input->>'cover_image_url', '')), '')
            ELSE cover_image_url
          END,
          title_en = COALESCE(NULLIF(btrim(p_input->>'title_en'), ''), title_en),
          title_ar = COALESCE(NULLIF(btrim(p_input->>'title_ar'), ''), title_ar),
          subtitle_en = COALESCE(p_input->>'subtitle_en', subtitle_en),
          subtitle_ar = COALESCE(p_input->>'subtitle_ar', subtitle_ar),
          status = COALESCE(NULLIF(p_input->>'status', ''), status),
          starts_on = COALESCE((p_input->>'starts_on')::date, starts_on),
          days_count = GREATEST(1, LEAST(31, COALESCE((p_input->>'days_count')::integer, days_count))),
          timezone = COALESCE(NULLIF(btrim(p_input->>'timezone'), ''), timezone),
          claim_deadline_days = GREATEST(1, LEAST(90, COALESCE((p_input->>'claim_deadline_days')::integer, claim_deadline_days))),
          premium_price_coins = GREATEST(100, COALESCE((p_input->>'premium_price_coins')::integer, premium_price_coins)),
          max_premium_cards_per_user = GREATEST(1, LEAST(100, COALESCE((p_input->>'max_premium_cards_per_user')::integer, max_premium_cards_per_user))),
          loyalty_enabled = COALESCE((p_input->>'loyalty_enabled')::boolean, loyalty_enabled),
          loyalty_min_activity_days = GREATEST(0, COALESCE((p_input->>'loyalty_min_activity_days')::integer, loyalty_min_activity_days)),
          loyalty_max_gems_budget = GREATEST(0, COALESCE((p_input->>'loyalty_max_gems_budget')::bigint, loyalty_max_gems_budget)),
          premium_max_coins_budget = GREATEST(0, COALESCE((p_input->>'premium_max_coins_budget')::bigint, premium_max_coins_budget)),
          symbols_config = COALESCE(p_input->'symbols_config', symbols_config),
          instant_win_config = COALESCE(p_input->'instant_win_config', instant_win_config),
          prize_pool_deck = COALESCE(p_input->'prize_pool_deck', prize_pool_deck),
          revision = revision + 1,
          updated_by = v_uid,
          updated_at = now()
      WHERE id = v_season_id
      RETURNING * INTO v_season;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'season_not_found' USING ERRCODE = 'P0002';
      END IF;
    ELSE
      INSERT INTO famo_seasonal.seasons (
        slug, theme_preset, cover_image_url, title_en, title_ar, subtitle_en, subtitle_ar,
        status, starts_on, days_count, timezone, claim_deadline_days,
        premium_price_coins, max_premium_cards_per_user,
        loyalty_enabled, loyalty_min_activity_days, loyalty_max_gems_budget,
        premium_max_coins_budget, symbols_config, instant_win_config, prize_pool_deck,
        created_by, updated_by
      )
      VALUES (
        v_slug,
        COALESCE(NULLIF(p_input->>'theme_preset', ''), 'winter_advent'),
        NULLIF(btrim(COALESCE(p_input->>'cover_image_url', '')), ''),
        COALESCE(NULLIF(btrim(p_input->>'title_en'), ''), 'FAMO Seasonal Calendar'),
        COALESCE(NULLIF(btrim(p_input->>'title_ar'), ''), 'نتيجة FAMO الموسمية'),
        COALESCE(p_input->>'subtitle_en', ''),
        COALESCE(p_input->>'subtitle_ar', ''),
        COALESCE(NULLIF(p_input->>'status', ''), 'draft'),
        COALESCE((p_input->>'starts_on')::date, current_date),
        GREATEST(1, LEAST(31, COALESCE((p_input->>'days_count')::integer, 24))),
        COALESCE(NULLIF(btrim(p_input->>'timezone'), ''), 'Europe/Oslo'),
        GREATEST(1, LEAST(90, COALESCE((p_input->>'claim_deadline_days')::integer, 14))),
        GREATEST(100, COALESCE((p_input->>'premium_price_coins')::integer, 2500)),
        GREATEST(1, LEAST(100, COALESCE((p_input->>'max_premium_cards_per_user')::integer, 10))),
        COALESCE((p_input->>'loyalty_enabled')::boolean, true),
        GREATEST(0, COALESCE((p_input->>'loyalty_min_activity_days')::integer, 0)),
        GREATEST(0, COALESCE((p_input->>'loyalty_max_gems_budget')::bigint, 1000000)),
        GREATEST(0, COALESCE((p_input->>'premium_max_coins_budget')::bigint, 25000000)),
        COALESCE(p_input->'symbols_config', '[]'::jsonb),
        COALESCE(p_input->'instant_win_config', '{}'::jsonb),
        COALESCE(p_input->'prize_pool_deck', '{"premium":[],"loyalty_free":[]}'::jsonb),
        v_uid,
        v_uid
      )
      RETURNING * INTO v_season;
    END IF;

    RETURN jsonb_build_object('success', true, 'season', to_jsonb(v_season));

  ELSIF v_op = 'toggle_status' THEN
    v_season_id := (p_input->>'id')::uuid;
    UPDATE famo_seasonal.seasons
    SET status = p_input->>'status',
        revision = revision + 1,
        updated_by = v_uid,
        updated_at = now()
    WHERE id = v_season_id
    RETURNING * INTO v_season;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'season_not_found' USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object('success', true, 'season', to_jsonb(v_season));

  ELSIF v_op = 'economics_detail' THEN
    v_season_id := (p_input->>'id')::uuid;
    SELECT s.* INTO v_season FROM famo_seasonal.seasons s WHERE s.id = v_season_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'season_not_found' USING ERRCODE = 'P0002';
    END IF;

    FOR v_rec IN
      SELECT pp.id, pp.card_tier, pp.win_kind, pp.day_number, pp.symbol_key,
             pp.coins_awarded, pp.gems_awarded, pp.vip_tier_awarded, pp.vip_days_awarded, pp.created_at,
             COALESCE(NULLIF(btrim(p.name), ''), 'User #' || p.profile_id::text) AS user_name,
             p.profile_id AS user_profile_id
      FROM famo_seasonal.prize_payouts pp
      LEFT JOIN public.profiles p ON p.id = pp.user_id
      WHERE pp.season_id = v_season_id
      ORDER BY pp.created_at DESC
      LIMIT 40
    LOOP
      v_payouts_arr := v_payouts_arr || jsonb_build_array(to_jsonb(v_rec));
    END LOOP;

    FOR v_rec IN
      SELECT gc.id, gc.code, gc.dedication_to, gc.gift_message, gc.price_coins_paid,
             gc.status, gc.created_at, gc.redeemed_at, gc.expires_at,
             COALESCE(NULLIF(btrim(pb.name), ''), 'User #' || pb.profile_id::text) AS buyer_name,
             pb.profile_id AS buyer_profile_id,
             COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || pr.profile_id::text) AS redeemer_name,
             pr.profile_id AS redeemer_profile_id
      FROM famo_seasonal.gift_codes gc
      LEFT JOIN public.profiles pb ON pb.id = gc.purchased_by_user_id
      LEFT JOIN public.profiles pr ON pr.id = gc.redeemed_by_user_id
      WHERE gc.season_id = v_season_id
      ORDER BY gc.created_at DESC
      LIMIT 40
    LOOP
      v_codes_arr := v_codes_arr || jsonb_build_array(to_jsonb(v_rec));
    END LOOP;

    RETURN jsonb_build_object(
      'available', true,
      'recent_payouts', v_payouts_arr,
      'recent_gift_codes', v_codes_arr
    );

  ELSIF v_op = 'revoke_gift_code' THEN
    SELECT gc.* INTO v_code
    FROM famo_seasonal.gift_codes gc
    WHERE gc.id = (p_input->>'gift_code_id')::uuid
    FOR UPDATE;

    IF NOT FOUND OR v_code.status <> 'active' THEN
      RAISE EXCEPTION 'gift_code_not_active' USING ERRCODE = '22023';
    END IF;

    UPDATE famo_seasonal.gift_codes
    SET status = 'revoked'
    WHERE id = v_code.id;

    IF v_refund AND v_code.price_coins_paid > 0 THEN
      INSERT INTO public.wallets (user_id, coins, gems, level, xp)
      VALUES (v_code.purchased_by_user_id, 0, 0, 1, 0)
      ON CONFLICT (user_id) DO NOTHING;

      UPDATE public.wallets
      SET coins = coins + v_code.price_coins_paid, updated_at = now()
      WHERE user_id = v_code.purchased_by_user_id;

      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
      VALUES (
        v_code.purchased_by_user_id,
        'seasonal_gift_code_refund',
        v_code.price_coins_paid,
        0,
        'Refunded revoked seasonal gift code ' || v_code.code,
        jsonb_build_object('gift_code_id', v_code.id, 'code', v_code.code, 'revoked_by', v_uid)
      );
    END IF;

    RETURN jsonb_build_object('success', true, 'refunded', v_refund);
  ELSE
    RAISE EXCEPTION 'unsupported_admin_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;
