-- Phase 11: Enhanced Target Economics v2 + 18 Exclusive 1-of-1 Championship Cosmetics + Grand All-Gifts Championship
-- Executed in a single idempotent transaction.

BEGIN;

-- =====================================================================
-- 1. Schema Upgrades for Multi-Series & Coin-Value Scoring
-- =====================================================================
ALTER TABLE famo_competitions.series
  DROP CONSTRAINT IF EXISTS series_competition_type_check;
ALTER TABLE famo_competitions.series
  ADD CONSTRAINT series_competition_type_check
  CHECK (competition_type IN ('weekly_gift', 'weekly_all_gifts'));

ALTER TABLE famo_competitions.cycles
  ALTER COLUMN featured_gift_id DROP NOT NULL;

ALTER TABLE famo_competitions.accepted_gift_entries
  ADD COLUMN IF NOT EXISTS coin_value bigint NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'accepted_gift_entries_coin_value_check'
      AND conrelid = 'famo_competitions.accepted_gift_entries'::regclass
  ) THEN
    ALTER TABLE famo_competitions.accepted_gift_entries
      ADD CONSTRAINT accepted_gift_entries_coin_value_check CHECK (coin_value >= 0);
  END IF;
END $$;

ALTER TABLE famo_competitions.accepted_gift_entries DISABLE TRIGGER accepted_entry_guard;
UPDATE famo_competitions.accepted_gift_entries e
SET coin_value = COALESCE(g.cost, 0)::bigint * e.quantity::bigint
FROM public.gift_catalog g
WHERE g.id = e.gift_id
  AND e.coin_value = 0
  AND COALESCE(g.cost, 0) > 0;
ALTER TABLE famo_competitions.accepted_gift_entries ENABLE TRIGGER accepted_entry_guard;

-- =====================================================================
-- 2. Cycle, Gift Acceptance, Ranking & Publication Guards
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.guard_cycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_comp_type text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = new.timezone) THEN
    RAISE EXCEPTION 'competition_timezone_invalid';
  END IF;

  SELECT s.competition_type INTO v_comp_type
  FROM famo_competitions.series s
  WHERE s.id = new.series_id;

  IF v_comp_type = 'weekly_gift' AND new.featured_gift_id IS NULL THEN
    RAISE EXCEPTION 'competition_eligible_gift_required';
  END IF;
  IF v_comp_type = 'weekly_all_gifts' AND new.featured_gift_id IS NOT NULL THEN
    RAISE EXCEPTION 'competition_draft_invalid';
  END IF;

  IF tg_op = 'INSERT' THEN
    IF new.state <> 'draft' THEN
      RAISE EXCEPTION 'competition_must_start_draft';
    END IF;
    IF new.cancellation_reason IS NOT NULL THEN
      RAISE EXCEPTION 'competition_cancellation_history_immutable';
    END IF;
  END IF;

  IF tg_op = 'INSERT'
     OR new.starts_at IS DISTINCT FROM old.starts_at
     OR new.ends_at IS DISTINCT FROM old.ends_at
     OR new.series_id IS DISTINCT FROM old.series_id THEN
    PERFORM 1 FROM famo_competitions.series WHERE id = new.series_id FOR UPDATE;
  END IF;

  IF EXISTS (
    SELECT 1 FROM famo_competitions.cycles c
    WHERE c.series_id = new.series_id
      AND c.id <> new.id
      AND c.cancellation_reason IS NULL
      AND new.cancellation_reason IS NULL
      AND NOT (c.is_trial AND c.state = 'settled')
      AND tstzrange(c.starts_at, c.ends_at, '[)') && tstzrange(new.starts_at, new.ends_at, '[)')
  ) THEN
    RAISE EXCEPTION 'competition_cycle_overlap';
  END IF;

  IF tg_op = 'UPDATE' THEN
    IF new.is_trial IS DISTINCT FROM old.is_trial THEN
      RAISE EXCEPTION 'competition_trial_identity_immutable';
    END IF;
    IF new.id <> old.id
       OR new.series_id <> old.series_id
       OR new.cycle_date <> old.cycle_date
       OR new.created_at <> old.created_at THEN
      RAISE EXCEPTION 'competition_identity_immutable';
    END IF;

    IF old.state <> 'draft'
       AND (to_jsonb(new) - ARRAY['state', 'revision', 'updated_at', 'cancellation_reason'])
           IS DISTINCT FROM (to_jsonb(old) - ARRAY['state', 'revision', 'updated_at', 'cancellation_reason']) THEN
      RAISE EXCEPTION 'competition_config_frozen';
    END IF;

    IF new.state <> old.state THEN
      IF NOT (
        (old.state = 'draft' AND new.state IN ('scheduled', 'cancelled'))
        OR (old.state = 'scheduled' AND new.state IN ('active', 'settlement_pending', 'cancelled'))
        OR (old.state = 'active' AND new.state IN ('settlement_pending', 'cancelled'))
        OR (old.state = 'settlement_pending' AND new.state IN ('settled', 'cancelled'))
        OR (old.state IN ('settled', 'cancelled') AND new.state = 'archived')
      ) THEN
        RAISE EXCEPTION 'competition_transition_invalid';
      END IF;

      IF new.state = 'scheduled' THEN
        IF new.is_trial THEN
          PERFORM famo_competitions.require_trial_publication(new.id);
        ELSE
          IF NOT EXISTS (
            SELECT 1
            FROM famo_competitions.official_publications op
            JOIN famo_competitions.acceptance_windows w ON w.competition_id = op.competition_id
            WHERE op.competition_id = new.id AND w.closed_at IS NULL
          ) THEN
            RAISE EXCEPTION 'competition_official_publication_required' USING ERRCODE = '42501';
          END IF;
        END IF;
      END IF;

      IF new.state = 'active' AND NOT (clock_timestamp() >= new.starts_at AND clock_timestamp() < new.ends_at) THEN
        RAISE EXCEPTION 'competition_activation_time_invalid';
      END IF;

      IF new.state = 'settlement_pending'
         AND clock_timestamp() < new.ends_at
         AND NOT (new.is_trial AND famo_competitions.trial_stop_proof(new.id, 'award'))
         AND NOT (NOT new.is_trial AND EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = new.id)) THEN
        RAISE EXCEPTION 'competition_not_ended';
      END IF;

      IF new.state = 'settled' THEN
        IF new.is_trial THEN
          IF NOT famo_competitions.trial_stop_proof(new.id, 'award') THEN
            RAISE EXCEPTION 'competition_stop_decision_required';
          END IF;
        ELSE
          IF NOT EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = new.id) THEN
            RAISE EXCEPTION 'competition_settlement_proof_required';
          END IF;
        END IF;
      END IF;

      IF new.state = 'cancelled' THEN
        IF new.is_trial THEN
          IF current_user <> 'postgres' OR auth.uid() IS NOT NULL THEN
            PERFORM famo_competition_admin.require_settings_access();
          END IF;
          IF NOT famo_competitions.trial_stop_proof(new.id, 'cancel') THEN
            RAISE EXCEPTION 'competition_stop_decision_required';
          END IF;
          IF new.cancellation_reason IS DISTINCT FROM 'trial_cancelled_without_rewards' THEN
            RAISE EXCEPTION 'competition_trial_cancel_required';
          END IF;
        ELSE
          IF old.state NOT IN ('draft', 'scheduled', 'active', 'settlement_pending') THEN
            RAISE EXCEPTION 'competition_cancellation_policy_required';
          END IF;
          IF current_user <> 'postgres' OR auth.uid() IS NOT NULL THEN
            PERFORM famo_competition_admin.require_settings_access();
          END IF;
        END IF;

        IF nullif(btrim(new.cancellation_reason), '') IS NULL THEN
          RAISE EXCEPTION 'competition_cancellation_reason_required';
        END IF;
      END IF;
    ELSIF new.cancellation_reason IS DISTINCT FROM old.cancellation_reason THEN
      RAISE EXCEPTION 'competition_cancellation_history_immutable';
    END IF;

    IF old.state IN ('settled', 'archived', 'cancelled') AND new.state = old.state THEN
      RAISE EXCEPTION 'competition_history_immutable';
    END IF;

    new.revision := old.revision + 1;
    new.updated_at := clock_timestamp();
  END IF;

  RETURN new;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.guard_accepted_entry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  c famo_competitions.cycles;
  s famo_competitions.series;
  u famo_gift_acceptance.units;
  a timestamptz;
  v_cost bigint;
BEGIN
  IF tg_op <> 'INSERT' THEN
    RAISE EXCEPTION 'competition_history_immutable';
  END IF;

  SELECT * INTO STRICT c FROM famo_competitions.cycles WHERE id = new.competition_id;
  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = c.series_id;
  SELECT * INTO STRICT u FROM famo_gift_acceptance.units WHERE source_kind = new.source_kind AND source_id = new.source_id;
  SELECT accepted_at INTO STRICT a FROM famo_gift_acceptance.groups WHERE id = u.group_id;
  SELECT COALESCE(cost, 0)::bigint INTO STRICT v_cost FROM public.gift_catalog WHERE id = u.gift_id;

  IF (new.group_id, new.gift_id, new.sender_id, new.recipient_id, new.quantity, new.coin_value, new.accepted_at) IS DISTINCT FROM
     (u.group_id, u.gift_id, u.sender_id, u.recipient_id, u.quantity, v_cost * u.quantity::bigint, a)
     OR NOT famo_competitions.acceptance_in_window(c.starts_at, c.ends_at, a)
     OR c.state NOT IN ('scheduled', 'active', 'settlement_pending')
     OR c.cancellation_reason IS NOT NULL
     OR exists(SELECT 1 FROM famo_competitions.acceptance_windows WHERE competition_id = c.id AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'competition_acceptance_mismatch';
  END IF;

  IF s.competition_type = 'weekly_gift' THEN
    IF new.gift_id IS DISTINCT FROM c.featured_gift_id THEN
      RAISE EXCEPTION 'competition_acceptance_mismatch';
    END IF;
  ELSIF s.competition_type = 'weekly_all_gifts' THEN
    IF v_cost <= 0 THEN
      RAISE EXCEPTION 'competition_acceptance_mismatch';
    END IF;
  ELSE
    RAISE EXCEPTION 'competition_acceptance_mismatch';
  END IF;

  RETURN new;
END
$function$;

CREATE OR REPLACE FUNCTION famo_gift_acceptance.finish_group()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  win record;
  sampled timestamptz;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'gift_acceptance_requires_read_committed';
  END IF;
  IF NOT exists(SELECT 1 FROM famo_gift_acceptance.groups WHERE id = new.id AND accepted_at IS NULL) THEN
    RETURN NULL;
  END IF;
  IF NOT exists(SELECT 1 FROM famo_gift_acceptance.units WHERE group_id = new.id) THEN
    RAISE EXCEPTION 'gift_acceptance_empty';
  END IF;

  -- Acquire every applicable competition gate in deterministic order
  FOR win IN
    SELECT w.competition_id
    FROM famo_competitions.acceptance_windows w
    JOIN famo_competitions.cycles c ON c.id = w.competition_id
    JOIN famo_competitions.series s ON s.id = c.series_id
    WHERE w.closed_at IS NULL
      AND c.cancellation_reason IS NULL
      AND c.state IN ('scheduled', 'active', 'settlement_pending')
      AND exists (
        SELECT 1
        FROM famo_gift_acceptance.units u
        JOIN public.gift_catalog g ON g.id = u.gift_id
        WHERE u.group_id = new.id
          AND (
            (s.competition_type = 'weekly_gift' AND u.gift_id = c.featured_gift_id)
            OR (s.competition_type = 'weekly_all_gifts' AND COALESCE(g.cost, 0) > 0)
          )
      )
    ORDER BY w.competition_id
  LOOP
    PERFORM pg_advisory_xact_lock_shared(famo_competitions.acceptance_lock_key(win.competition_id));
  END LOOP;

  sampled := clock_timestamp();
  UPDATE famo_gift_acceptance.groups SET accepted_at = sampled WHERE id = new.id;

  INSERT INTO famo_competitions.accepted_gift_entries(
    competition_id, source_kind, source_id, group_id, gift_id, sender_id, recipient_id, quantity, coin_value, accepted_at
  )
  SELECT
    c.id,
    u.source_kind,
    u.source_id,
    u.group_id,
    u.gift_id,
    u.sender_id,
    u.recipient_id,
    u.quantity,
    COALESCE(g.cost, 0)::bigint * u.quantity::bigint,
    sampled
  FROM famo_gift_acceptance.units u
  JOIN public.gift_catalog g ON g.id = u.gift_id
  JOIN famo_competitions.cycles c ON (
    (c.featured_gift_id IS NOT NULL AND c.featured_gift_id = u.gift_id)
    OR (c.featured_gift_id IS NULL AND COALESCE(g.cost, 0) > 0)
  )
  JOIN famo_competitions.series s ON s.id = c.series_id
  JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
  WHERE u.group_id = new.id
    AND w.closed_at IS NULL
    AND c.cancellation_reason IS NULL
    AND c.state IN ('scheduled', 'active', 'settlement_pending')
    AND (
      (s.competition_type = 'weekly_gift' AND u.gift_id = c.featured_gift_id)
      OR (s.competition_type = 'weekly_all_gifts' AND COALESCE(g.cost, 0) > 0)
    )
    AND famo_competitions.acceptance_in_window(c.starts_at, c.ends_at, sampled);

  RETURN NULL;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.accepted_ranking(p_id uuid, p_mode text)
RETURNS TABLE(user_id uuid, score bigint, rank bigint, last_accepted_at timestamp with time zone, rule_id uuid)
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  v_type text;
BEGIN
  IF p_mode NOT IN ('sender', 'receiver') OR p_mode IS NULL THEN
    RAISE EXCEPTION 'competition_mode_invalid';
  END IF;
  PERFORM famo_competitions.require_staff_policy();

  SELECT s.competition_type INTO STRICT v_type
  FROM famo_competitions.cycles c
  JOIN famo_competitions.series s ON s.id = c.series_id
  WHERE c.id = p_id;

  RETURN QUERY WITH totals AS (
    SELECT
      CASE WHEN p_mode = 'sender' THEN e.sender_id ELSE e.recipient_id END AS participant,
      sum(CASE WHEN v_type = 'weekly_all_gifts' THEN e.coin_value ELSE e.quantity::bigint END)::bigint AS units,
      max(e.accepted_at) AS reached
    FROM famo_competitions.accepted_gift_entries e
    WHERE e.competition_id = p_id
      AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.recipient_id, e.accepted_at)
    GROUP BY 1
  ), ranked AS (
    SELECT *, row_number() OVER (ORDER BY units DESC, reached, participant) AS position
    FROM totals
  )
  SELECT r.participant, r.units, r.position, r.reached, t.id
  FROM ranked r
  LEFT JOIN famo_competitions.reward_tiers t
    ON t.competition_id = p_id
   AND t.mode = p_mode
   AND r.position BETWEEN t.rank_from AND t.rank_to
  ORDER BY r.position;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.create_cycle_before_defaults(p_series uuid, p_cycle_date date, p_override bigint DEFAULT NULL::bigint)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  s famo_competitions.series;
  existing famo_competitions.cycles;
  chosen public.gift_catalog;
  previous_gift bigint;
  previous_order integer;
  first_at timestamptz;
  last_at timestamptz;
  cid uuid;
BEGIN
  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = p_series FOR UPDATE;
  IF p_cycle_date IS NULL OR extract(dow FROM p_cycle_date)::integer <> s.week_day THEN
    RAISE EXCEPTION 'competition_week_anchor_invalid';
  END IF;

  SELECT * INTO existing
  FROM famo_competitions.cycles
  WHERE series_id = p_series AND NOT is_trial AND cycle_date = p_cycle_date;

  IF found THEN
    IF p_override IS NOT NULL AND p_override IS DISTINCT FROM existing.featured_gift_id THEN
      RAISE EXCEPTION 'competition_cycle_request_conflict';
    END IF;
    RETURN existing.id;
  END IF;

  first_at := (p_cycle_date + s.start_local) AT TIME ZONE s.timezone;
  last_at := (p_cycle_date + 7 + s.start_local) AT TIME ZONE s.timezone;

  IF s.competition_type = 'weekly_all_gifts' THEN
    INSERT INTO famo_competitions.cycles(
      series_id, cycle_date, title, timezone, starts_at, ends_at, featured_gift_id, gift_snapshot
    )
    VALUES (
      s.id,
      p_cycle_date,
      s.title || ' · ' || to_char(p_cycle_date, 'DD Mon YYYY'),
      s.timezone,
      first_at,
      last_at,
      NULL,
      '{}'::jsonb
    )
    RETURNING id INTO cid;

    INSERT INTO famo_competitions.reward_tiers(competition_id, mode, rank_from, rank_to)
    VALUES
      (cid, 'sender', 1, 1), (cid, 'sender', 2, 2), (cid, 'sender', 3, 3),
      (cid, 'receiver', 1, 1), (cid, 'receiver', 2, 2), (cid, 'receiver', 3, 3);

    RETURN cid;
  END IF;

  SELECT featured_gift_id INTO previous_gift
  FROM famo_competitions.cycles
  WHERE series_id = p_series
    AND NOT is_trial
    AND starts_at < first_at
    AND state <> 'cancelled'
  ORDER BY starts_at DESC
  LIMIT 1;

  SELECT rotation_order INTO previous_order
  FROM famo_competitions.gift_pool
  WHERE series_id = p_series AND gift_id = previous_gift;

  SELECT g.* INTO chosen
  FROM famo_competitions.gift_pool p
  JOIN public.gift_catalog g ON g.id = p.gift_id
  WHERE p.series_id = p_series
    AND p.enabled
    AND g.is_active
    AND (p_override IS NULL OR g.id = p_override)
  ORDER BY
    CASE
      WHEN p.gift_id = previous_gift THEN 2
      WHEN previous_order IS NULL OR (p.rotation_order, p.gift_id) > (previous_order, previous_gift) THEN 0
      ELSE 1
    END,
    p.rotation_order,
    p.gift_id
  LIMIT 1;

  IF NOT found THEN
    RAISE EXCEPTION 'competition_eligible_gift_required';
  END IF;

  INSERT INTO famo_competitions.cycles(
    series_id, cycle_date, title, timezone, starts_at, ends_at, featured_gift_id, gift_snapshot
  )
  VALUES (
    s.id,
    p_cycle_date,
    s.title || ' · ' || to_char(p_cycle_date, 'DD Mon YYYY'),
    s.timezone,
    first_at,
    last_at,
    chosen.id,
    jsonb_build_object(
      'id', chosen.id,
      'name_en', chosen.name_en,
      'name_ar', COALESCE(chosen.name_ar, chosen.name_en),
      'icon_url', chosen.icon_url,
      'cost', chosen.cost
    )
  )
  RETURNING id INTO cid;

  INSERT INTO famo_competitions.reward_tiers(competition_id, mode, rank_from, rank_to)
  VALUES (cid, 'sender', 1, 1), (cid, 'sender', 2, 2), (cid, 'sender', 3, 3), (cid, 'sender', 4, 10);

  RETURN cid;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.create_cycle(p_series uuid, p_cycle_date date, p_override bigint DEFAULT NULL::bigint)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_series famo_competitions.series;
  settings famo_competitions.weekly_defaults;
  cid uuid;
  existed boolean;
  base_title text;
BEGIN
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = p_series FOR UPDATE;

  IF NOT EXISTS (SELECT 1 FROM famo_competitions.weekly_defaults WHERE series_id = p_series)
     AND NOT EXISTS (SELECT 1 FROM famo_competitions.cycles WHERE series_id = p_series) THEN
    UPDATE famo_competitions.series SET timezone = 'Europe/Oslo', week_day = 1, start_local = '00:00' WHERE id = p_series;
    INSERT INTO famo_competitions.weekly_defaults(series_id) VALUES (p_series);
  END IF;

  SELECT * INTO settings FROM famo_competitions.weekly_defaults WHERE series_id = p_series;
  IF found THEN
    IF p_cycle_date IS NULL OR extract(isodow FROM p_cycle_date) <> 1 THEN
      RAISE EXCEPTION 'competition_oslo_week_required';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM famo_competitions.series
      WHERE id = p_series AND timezone = 'Europe/Oslo' AND week_day = 1 AND start_local = time '00:00'
    ) THEN
      RAISE EXCEPTION 'competition_oslo_week_required';
    END IF;
  END IF;

  existed := EXISTS (
    SELECT 1 FROM famo_competitions.cycles
    WHERE series_id = p_series AND NOT is_trial AND cycle_date = p_cycle_date
  );

  cid := famo_competitions.create_cycle_before_defaults(p_series, p_cycle_date, p_override);

  IF NOT existed AND settings.configuration IS NOT NULL THEN
    base_title := COALESCE(
      nullif(btrim(settings.configuration->>'title'), ''),
      CASE WHEN v_series.competition_type = 'weekly_all_gifts' THEN 'Grand All-Gifts Championship' ELSE 'Weekly Gift Championship' END
    );
    UPDATE famo_competitions.cycles
    SET title = base_title || ' · ' || to_char(p_cycle_date, 'DD Mon YYYY'),
        banner = COALESCE(settings.configuration->'banner', '{"image_url":"","alt":""}'::jsonb),
        eligibility_text = COALESCE(settings.configuration->>'eligibility_text', ''),
        leaderboard_display_limit = LEAST(200, GREATEST(50, COALESCE((settings.configuration->>'leaderboard_display_limit')::integer, 50)))
    WHERE id = cid;

    DELETE FROM famo_competitions.reward_tiers WHERE competition_id = cid;
    INSERT INTO famo_competitions.reward_tiers(competition_id, mode, rank_from, rank_to, rewards)
    SELECT cid, t.mode, t.rank_from, t.rank_to, t.rewards
    FROM jsonb_to_recordset(settings.configuration->'reward_tiers') t(mode text, rank_from integer, rank_to integer, rewards jsonb)
    ORDER BY mode, rank_from;
  END IF;

  RETURN cid;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.publish_cycle_internal(p_cycle_id uuid, p_actor uuid DEFAULT NULL::uuid, p_auto boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_gift public.gift_catalog;
  v_budget bigint := 0;
  v_tiers jsonb;
  v_pub_ctx jsonb;
  v_now timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT found THEN
    RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
  END IF;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_cycle.is_trial THEN
    RAISE EXCEPTION 'competition_trial_not_official';
  END IF;
  IF v_cycle.state <> 'draft' THEN
    RETURN jsonb_build_object('competition_id', v_cycle.id, 'state', v_cycle.state, 'replayed', true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM famo_competitions.reward_tiers WHERE competition_id = v_cycle.id) THEN
    RAISE EXCEPTION 'competition_rewards_incomplete';
  END IF;

  SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
    INTO v_budget
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
  WHERE t.competition_id = v_cycle.id AND x->>'kind' = 'coins';

  SELECT coalesce(jsonb_agg(jsonb_build_object('mode', t.mode, 'rank_from', t.rank_from, 'rank_to', t.rank_to, 'rewards', t.rewards) ORDER BY t.mode, t.rank_from), '[]'::jsonb)
    INTO v_tiers
  FROM famo_competitions.reward_tiers t WHERE t.competition_id = v_cycle.id;

  IF v_series.competition_type = 'weekly_all_gifts' THEN
    UPDATE famo_competitions.cycles
    SET gift_snapshot = '{}'::jsonb
    WHERE id = v_cycle.id AND gift_snapshot IS DISTINCT FROM '{}'::jsonb;

    v_pub_ctx := jsonb_build_object(
      'tiers', v_tiers,
      'competition_type', 'weekly_all_gifts',
      'scoring_unit', 'coins'
    );
  ELSE
    SELECT * INTO v_gift FROM public.gift_catalog WHERE id = v_cycle.featured_gift_id AND is_active;
    IF NOT found THEN
      RAISE EXCEPTION 'competition_gift_inactive';
    END IF;

    UPDATE famo_competitions.cycles
    SET gift_snapshot = jsonb_build_object(
      'id', v_gift.id,
      'name_en', v_gift.name_en,
      'name_ar', COALESCE(v_gift.name_ar, v_gift.name_en),
      'icon_url', v_gift.icon_url,
      'cost', v_gift.cost
    )
    WHERE id = v_cycle.id;

    v_pub_ctx := jsonb_build_object(
      'tiers', v_tiers,
      'gift_id', v_gift.id,
      'gift_cost', v_gift.cost
    );
  END IF;

  INSERT INTO famo_competitions.official_publications(
    competition_id, actor_id, coins_budget, auto_published, auto_settle, context
  )
  VALUES (
    v_cycle.id, p_actor, v_budget, COALESCE(p_auto, false), true, v_pub_ctx
  )
  ON CONFLICT (competition_id) DO NOTHING;

  INSERT INTO famo_competitions.acceptance_windows(competition_id)
  VALUES (v_cycle.id)
  ON CONFLICT (competition_id) DO NOTHING;

  UPDATE famo_competitions.cycles SET state = 'scheduled' WHERE id = v_cycle.id;

  IF v_cycle.starts_at <= v_now AND v_cycle.ends_at > v_now THEN
    UPDATE famo_competitions.cycles SET state = 'active' WHERE id = v_cycle.id;
  END IF;

  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = p_cycle_id;
  RETURN jsonb_build_object('competition_id', v_cycle.id, 'state', v_cycle.state, 'coins_budget', v_budget, 'replayed', false);
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.publication_blockers(p_competition uuid)
RETURNS text[]
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  c famo_competitions.cycles;
  s famo_competitions.series;
  blockers text[] := ARRAY['gift_settlement_authority_not_integrated',
    'competition_staff_authority_not_integrated','competition_reward_adapters_not_implemented'];
BEGIN
  SELECT * INTO STRICT c FROM famo_competitions.cycles WHERE id = p_competition;
  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = c.series_id;

  IF c.state <> 'draft' THEN blockers := array_append(blockers, 'competition_not_draft'); END IF;
  IF c.starts_at <= statement_timestamp() THEN blockers := array_append(blockers, 'competition_start_not_future'); END IF;
  IF s.competition_type = 'weekly_gift' AND NOT EXISTS (SELECT 1 FROM public.gift_catalog WHERE id = c.featured_gift_id AND is_active) THEN
    blockers := array_append(blockers, 'competition_gift_inactive');
  END IF;
  IF EXISTS (SELECT 1 FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND jsonb_array_length(rewards) = 0)
     OR NOT EXISTS (SELECT 1 FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'sender')
     OR NOT EXISTS (SELECT 1 FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = 'receiver') THEN
    blockers := array_append(blockers, 'competition_rewards_incomplete');
  END IF;
  RETURN blockers;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.record_winner_achievement_internal(p_competition_id uuid, p_mode text, p_user_id uuid, p_rank integer, p_score bigint, p_rewards jsonb)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_inserted uuid;
  v_key text;
  v_title_en text;
  v_title_ar text;
BEGIN
  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_competition_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  INSERT INTO famo_competitions.achievement_awards_log(
    competition_id, mode, user_id, rank, score, rewards, cycle_title, cycle_date, gift_snapshot
  )
  VALUES (
    p_competition_id, p_mode, p_user_id, p_rank, p_score, COALESCE(p_rewards, '[]'::jsonb),
    v_cycle.title, v_cycle.cycle_date, v_cycle.gift_snapshot
  )
  ON CONFLICT (competition_id, mode, user_id) DO NOTHING
  RETURNING competition_id INTO v_inserted;

  IF v_inserted IS NULL THEN
    RETURN false;
  END IF;

  v_key := v_series.code || ':' || p_mode;
  IF v_series.competition_type = 'weekly_all_gifts' THEN
    IF p_mode = 'sender' THEN
      v_title_en := 'Grand All-Gifts Champion · Top Senders';
      v_title_ar := 'بطل الهدايا الشاملة · المُرسلون';
    ELSE
      v_title_en := 'Grand All-Gifts Champion · Top Receivers';
      v_title_ar := 'بطل الهدايا الشاملة · المُستقبلون';
    END IF;
  ELSE
    IF p_mode = 'sender' THEN
      v_title_en := 'Weekly Gift Champion · Top Senders';
      v_title_ar := 'بطل الهدايا الأسبوعية · المُرسلون';
    ELSE
      v_title_en := 'Weekly Gift Champion · Top Receivers';
      v_title_ar := 'بطل الهدايا الأسبوعية · المُستقبلون';
    END IF;
  END IF;

  INSERT INTO public.user_championship_achievements(
    user_id, series_code, competition_type, mode, achievement_key,
    title_en, title_ar, win_count, best_rank,
    gold_count, silver_count, bronze_count, top10_count,
    last_competition_id, last_cycle_title, last_gift_snapshot,
    last_rank, last_score, first_won_at, last_won_at
  )
  VALUES (
    p_user_id, v_series.code, v_series.competition_type, p_mode, v_key,
    v_title_en, v_title_ar, 1, p_rank,
    CASE WHEN p_rank = 1 THEN 1 ELSE 0 END,
    CASE WHEN p_rank = 2 THEN 1 ELSE 0 END,
    CASE WHEN p_rank = 3 THEN 1 ELSE 0 END,
    CASE WHEN p_rank BETWEEN 4 AND 10 THEN 1 ELSE 0 END,
    p_competition_id, v_cycle.title, v_cycle.gift_snapshot,
    p_rank, p_score, clock_timestamp(), clock_timestamp()
  )
  ON CONFLICT (user_id, achievement_key) DO UPDATE SET
    win_count = public.user_championship_achievements.win_count + 1,
    best_rank = LEAST(public.user_championship_achievements.best_rank, EXCLUDED.best_rank),
    gold_count = public.user_championship_achievements.gold_count + EXCLUDED.gold_count,
    silver_count = public.user_championship_achievements.silver_count + EXCLUDED.silver_count,
    bronze_count = public.user_championship_achievements.bronze_count + EXCLUDED.bronze_count,
    top10_count = public.user_championship_achievements.top10_count + EXCLUDED.top10_count,
    last_competition_id = EXCLUDED.last_competition_id,
    last_cycle_title = EXCLUDED.last_cycle_title,
    last_gift_snapshot = EXCLUDED.last_gift_snapshot,
    last_rank = EXCLUDED.last_rank,
    last_score = EXCLUDED.last_score,
    last_won_at = clock_timestamp();

  RETURN true;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.automation_tick()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_locked boolean;
  v_now timestamptz := clock_timestamp();
  v_activated integer := 0;
  v_settled integer := 0;
  v_created integer := 0;
  v_published integer := 0;
  v_errors text[] := ARRAY[]::text[];
  v_row record;
  v_series famo_competitions.series;
  v_defaults famo_competitions.weekly_defaults;
  v_monday date;
  v_target_monday date;
  v_offset integer;
  v_cid uuid;
  v_existing famo_competitions.cycles;
  v_pub jsonb;
BEGIN
  v_locked := pg_try_advisory_xact_lock(hashtextextended('famo_competitions_automation_tick', 918273));
  IF NOT v_locked THEN
    RETURN jsonb_build_object('skipped', true, 'reason', 'lock_busy');
  END IF;

  -- Phase A: Activate due scheduled official cycles whose window is now open
  FOR v_row IN
    SELECT c.id
    FROM famo_competitions.cycles c
    JOIN famo_competitions.official_publications op ON op.competition_id = c.id
    WHERE NOT c.is_trial
      AND c.state = 'scheduled'
      AND c.starts_at <= v_now
      AND c.ends_at > v_now
    ORDER BY c.starts_at ASC
    FOR UPDATE OF c SKIP LOCKED
  LOOP
    UPDATE famo_competitions.cycles SET state = 'active' WHERE id = v_row.id;
    v_activated := v_activated + 1;
  END LOOP;

  -- Phase B: Auto-freeze & auto-settle ended official cycles
  FOR v_row IN
    SELECT c.id
    FROM famo_competitions.cycles c
    JOIN famo_competitions.official_publications op ON op.competition_id = c.id
    WHERE NOT c.is_trial
      AND op.auto_settle = true
      AND c.state IN ('scheduled', 'active', 'settlement_pending')
      AND c.ends_at <= v_now
    ORDER BY c.ends_at ASC
  LOOP
    BEGIN
      PERFORM famo_competitions.settle_cycle_internal(v_row.id, NULL, 'auto');
      v_settled := v_settled + 1;
    EXCEPTION WHEN OTHERS THEN
      v_errors := array_append(v_errors, 'settle(' || v_row.id::text || '): ' || SQLERRM);
    END;
  END LOOP;

  -- Phase C: Auto-create & auto-publish upcoming Monday cycles for every configured series
  v_monday := date_trunc('week', v_now AT TIME ZONE 'Europe/Oslo')::date;
  FOR v_series IN
    SELECT * FROM famo_competitions.series ORDER BY code ASC
  LOOP
    SELECT * INTO v_defaults FROM famo_competitions.weekly_defaults WHERE series_id = v_series.id;
    IF NOT found OR COALESCE(v_defaults.launch_enabled, false) IS NOT TRUE OR v_defaults.configuration IS NULL THEN
      CONTINUE;
    END IF;

    FOR v_offset IN 0..4 LOOP
      v_target_monday := v_monday + (v_offset * 7);
      IF ((v_target_monday + 7 + time '00:00') AT TIME ZONE 'Europe/Oslo') <= v_now THEN
        CONTINUE;
      END IF;

      SELECT * INTO v_existing
      FROM famo_competitions.cycles c
      WHERE c.series_id = v_series.id
        AND NOT c.is_trial
        AND c.cycle_date = v_target_monday;

      IF NOT found THEN
        BEGIN
          v_cid := famo_competitions.create_cycle(v_series.id, v_target_monday, NULL);
          v_created := v_created + 1;
          SELECT * INTO v_existing FROM famo_competitions.cycles WHERE id = v_cid;
        EXCEPTION WHEN OTHERS THEN
          v_errors := array_append(v_errors, v_series.code || ':create(' || v_target_monday::text || '): ' || SQLERRM);
          CONTINUE;
        END;
      END IF;

      IF v_existing.id IS NOT NULL AND v_existing.state = 'draft' AND v_existing.cancellation_reason IS NULL THEN
        BEGIN
          v_pub := famo_competitions.publish_cycle_internal(v_existing.id, NULL, true);
          IF NOT COALESCE((v_pub->>'replayed')::boolean, false) THEN
            v_published := v_published + 1;
          END IF;
        EXCEPTION WHEN OTHERS THEN
          v_errors := array_append(v_errors, v_series.code || ':publish(' || v_existing.id::text || '): ' || SQLERRM);
        END;
      END IF;
    END LOOP;
  END LOOP;

  IF v_activated > 0 OR v_settled > 0 OR v_created > 0 OR v_published > 0 OR array_length(v_errors, 1) > 0 THEN
    INSERT INTO famo_competitions.automation_runs(activated_count, settled_count, created_count, published_count, error_text)
    VALUES (v_activated, v_settled, v_created, v_published, nullif(array_to_string(v_errors, ' | '), ''));
  END IF;

  RETURN jsonb_build_object(
    'activated', v_activated,
    'settled', v_settled,
    'created', v_created,
    'published', v_published,
    'errors', to_jsonb(v_errors)
  );
END
$function$;

-- =====================================================================
-- 3. Strict 1-of-1 Exclusivity in Cosmetic Awarding
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_private.grant_competition_cosmetic_internal(p_context jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  prior famo_private.cosmetic_awards;
  r jsonb;
  g famo_private.cosmetic_awards;
  u uuid;
  stamp timestamptz;
  days integer;
  is_exclusive_comp boolean := false;
BEGIN
  u := (p_context->>'user_id')::uuid;

  SELECT t.rewards->((p_context->>'reward_ordinal')::integer - 1) INTO r
  FROM famo_competitions.accepted_results a
  JOIN famo_competitions.reward_tiers t
    ON t.id = a.rule_id AND t.competition_id = a.competition_id AND t.mode = a.mode
  JOIN famo_competitions.acceptance_windows w
    ON w.competition_id = a.competition_id
  WHERE a.competition_id = (p_context->>'competition_id')::uuid
    AND a.user_id = u
    AND a.mode = p_context->>'mode'
    AND a.rule_id = (p_context->>'rule_id')::uuid
    AND a.rank::text = p_context->>'rank'
    AND a.score::text = p_context->>'score'
    AND w.closed_at = (p_context->>'closed_at')::timestamptz
    AND w.closed_at IS NOT NULL
    AND staff_fairness_lab.non_level_competitive_eligible(u, a.last_accepted_at);

  IF r IS NULL OR r IS DISTINCT FROM p_context->'reward' OR p_context->>'contract_version' IS DISTINCT FROM 'gift_acceptance_v1' THEN
    RAISE EXCEPTION 'cosmetic_frozen_context_invalid' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM auth.users WHERE id = u AND deleted_at IS NULL FOR SHARE;
  IF NOT found THEN
    RAISE EXCEPTION 'cosmetic_recipient_unavailable';
  END IF;

  INSERT INTO famo_private.cosmetic_loadouts(user_id) VALUES (u) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM famo_private.cosmetic_loadouts WHERE user_id = u FOR UPDATE;

  SELECT * INTO prior
  FROM famo_private.cosmetic_awards
  WHERE competition_id = (p_context->>'competition_id')::uuid
    AND mode = p_context->>'mode'
    AND user_id = u
    AND rule_id = (p_context->>'rule_id')::uuid
    AND reward_ordinal = (p_context->>'reward_ordinal')::integer;

  IF found THEN
    IF prior.context IS DISTINCT FROM p_context THEN
      RAISE EXCEPTION 'cosmetic_grant_conflict' USING ERRCODE = 'PT409';
    END IF;
    RETURN jsonb_build_object('kind', r->>'kind', 'inventory_award_id', prior.id, 'expires_at', prior.expires_at);
  END IF;

  PERFORM famo_competition_admin.validate_catalog(jsonb_build_array(r));
  PERFORM 1 FROM famo_private.cosmetic_slots
  WHERE item_id = (r->>'item_id')::uuid AND revision = (r->>'revision')::integer;
  IF NOT found THEN
    RAISE EXCEPTION 'cosmetic_adapter_unavailable';
  END IF;

  IF r ? 'duration_days' THEN
    IF coalesce(r->>'duration_days', '') !~ '^[1-9][0-9]{0,3}$' THEN
      RAISE EXCEPTION 'cosmetic_duration_invalid';
    END IF;
    days := (r->>'duration_days')::integer;
  END IF;

  stamp := clock_timestamp();

  -- Enforce strict 1-of-1 exclusivity for competition-only items by revoking previous holder's award
  SELECT ('competition-only' = ANY(vr.availability)) INTO is_exclusive_comp
  FROM famo_private.virtual_item_revisions vr
  WHERE vr.item_id = (r->>'item_id')::uuid
    AND vr.revision = (r->>'revision')::integer;

  IF COALESCE(is_exclusive_comp, false) THEN
    UPDATE famo_private.cosmetic_awards ca
    SET revoked_at = stamp
    WHERE ca.item_id = (r->>'item_id')::uuid
      AND ca.user_id <> u
      AND ca.revoked_at IS NULL
      AND (ca.expires_at IS NULL OR ca.expires_at > stamp);
  END IF;

  INSERT INTO famo_private.cosmetic_awards(
    user_id, competition_id, mode, rule_id, reward_ordinal, item_id, revision, context, granted_at, expires_at
  )
  VALUES (
    u,
    (p_context->>'competition_id')::uuid,
    p_context->>'mode',
    (p_context->>'rule_id')::uuid,
    (p_context->>'reward_ordinal')::integer,
    (r->>'item_id')::uuid,
    (r->>'revision')::integer,
    p_context,
    stamp,
    CASE WHEN days IS NOT NULL THEN stamp + days * interval '24 hours' END
  )
  RETURNING * INTO g;

  RETURN jsonb_build_object('kind', r->>'kind', 'inventory_award_id', g.id, 'expires_at', g.expires_at);
END
$function$;

-- =====================================================================
-- 4. Enhanced Target Economics Function (economics-v2)
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_withdrawal_pricing.cycle_target(p_cycle uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  c famo_competitions.cycles;
  s famo_competitions.series;
  price numeric;
  gems numeric;
  family_gems numeric;
  coin_rate numeric;
  wholesale_coin_rate numeric;
  gem_rate numeric;
  prizes numeric;
  prize_usd numeric;
  gross numeric;
  host_reserve numeric;
  agency_reserve numeric;
  reserve numeric;
  net numeric;
  net_standard numeric;
  target numeric;
  target_standard numeric;
  sent_qty bigint := 0;
  circulated_coins bigint := 0;
  circulated_gems numeric := 0;
  circulated_family_gems numeric := 0;
  sent_gross_usd numeric := 0;
  sent_host_usd numeric := 0;
  sent_agency_usd numeric := 0;
  sent_net_usd numeric := 0;
  net_balance_usd numeric := 0;
  v_status text;
  v_profit_status text;
BEGIN
  SELECT * INTO c FROM famo_competitions.cycles WHERE id = p_cycle;
  IF NOT found THEN
    RETURN NULL;
  END IF;
  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = c.series_id;

  -- User-pack weighted USD/coin rate (falls back to reseller recharge rate only if coin_packages empty)
  SELECT sum(price_usd) / nullif(sum(base_coins + bonus_coins), 0)
    INTO coin_rate
  FROM public.coin_packages
  WHERE is_active = true;

  wholesale_coin_rate := public.get_usd_per_coin_from_packages();
  IF coin_rate IS NULL OR coin_rate <= 0 THEN
    coin_rate := wholesale_coin_rate;
  END IF;

  SELECT max(payout_usd / min_gems)
    INTO gem_rate
  FROM public.agency_payout_tiers
  WHERE is_active AND min_gems > 0 AND payout_usd >= 0;

  SELECT coalesce(sum((r->>'amount')::numeric * (t.rank_to - t.rank_from + 1)), 0)
    INTO prizes
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) r
  WHERE t.competition_id = c.id AND r->>'kind' = 'coins';

  SELECT
    coalesce(sum(e.quantity), 0)::bigint,
    coalesce(sum(e.coin_value), 0)::bigint,
    coalesce(sum(coalesce(g.gems_awarded, 0) * e.quantity), 0),
    coalesce(sum(ceil(coalesce(g.gems_awarded, 0) * 0.20) * e.quantity), 0)
  INTO sent_qty, circulated_coins, circulated_gems, circulated_family_gems
  FROM famo_competitions.accepted_gift_entries e
  LEFT JOIN public.gift_catalog g ON g.id = e.gift_id
  WHERE e.competition_id = c.id;

  IF coin_rate IS NULL OR coin_rate <= 0 OR gem_rate IS NULL THEN
    RETURN jsonb_build_object(
      'version', 'economics-v2',
      'status', 'unavailable',
      'competition_type', s.competition_type,
      'prize_coins', prizes::text,
      'sent_gifts', sent_qty::text,
      'circulated_coins', circulated_coins::text
    );
  END IF;

  prize_usd := prizes * coin_rate;

  -- Multi-gift Championship (weekly_all_gifts) or cycle without featured gift
  IF s.competition_type = 'weekly_all_gifts' OR c.featured_gift_id IS NULL THEN
    sent_gross_usd := circulated_coins * coin_rate;
    sent_host_usd := circulated_gems * gem_rate;
    sent_agency_usd := circulated_family_gems * gem_rate;
    sent_net_usd := sent_gross_usd - (sent_host_usd + sent_agency_usd);
    net_balance_usd := sent_net_usd - prize_usd;
    v_profit_status := CASE
      WHEN prizes = 0 THEN 'zero_coin_prizes'
      WHEN net_balance_usd >= 0 THEN 'covered_profit'
      ELSE 'expense_gap'
    END;

    RETURN jsonb_build_object(
      'version', 'economics-v2',
      'competition_type', s.competition_type,
      'status', CASE WHEN prizes = 0 THEN 'no_coin_prizes' ELSE 'volume_only' END,
      'profit_status', v_profit_status,
      'gift_id', NULL,
      'prize_coins', prizes::text,
      'prize_value_usd', prize_usd::text,
      'sent_gifts', sent_qty::text,
      'circulated_coins', circulated_coins::text,
      'usd_per_coin', coin_rate::text,
      'wholesale_usd_per_coin', wholesale_coin_rate::text,
      'max_usd_per_gem', gem_rate::text,
      'sent_gross_usd', sent_gross_usd::text,
      'sent_withdrawal_usd', sent_host_usd::text,
      'sent_agency_usd', sent_agency_usd::text,
      'sent_net_profit_usd', sent_net_usd::text,
      'net_balance_usd', net_balance_usd::text,
      'coin_rate_source', 'user_coin_packages',
      'all_family_eligible', true
    );
  END IF;

  -- Single featured gift championship (weekly_gift)
  price := COALESCE(nullif(c.gift_snapshot->>'cost', '')::numeric, (SELECT g0.cost FROM public.gift_catalog g0 WHERE g0.id = c.featured_gift_id));
  SELECT g.gems_awarded INTO gems FROM public.gift_catalog g WHERE g.id = c.featured_gift_id;

  IF price IS NULL OR price <= 0 OR gems IS NULL OR gems < 0 THEN
    RETURN jsonb_build_object(
      'version', 'economics-v2',
      'status', 'unavailable',
      'competition_type', s.competition_type,
      'gift_id', c.featured_gift_id::text,
      'prize_coins', prizes::text,
      'sent_gifts', sent_qty::text,
      'circulated_coins', circulated_coins::text
    );
  END IF;

  family_gems := ceil(gems * 0.20);
  gross := price * coin_rate;
  host_reserve := gems * gem_rate;
  agency_reserve := family_gems * gem_rate;
  reserve := (gems + family_gems) * gem_rate;
  net := gross - reserve;
  net_standard := gross - host_reserve;

  target := CASE WHEN net > 0 AND prizes > 0 THEN ceil(prize_usd / net) WHEN prizes = 0 THEN 0 ELSE NULL END;
  target_standard := CASE WHEN net_standard > 0 AND prizes > 0 THEN ceil(prize_usd / net_standard) WHEN prizes = 0 THEN 0 ELSE NULL END;

  sent_gross_usd := sent_qty * gross;
  sent_host_usd := sent_qty * host_reserve;
  sent_agency_usd := sent_qty * agency_reserve;
  sent_net_usd := sent_qty * net;
  net_balance_usd := sent_net_usd - prize_usd;

  v_status := CASE
    WHEN prizes = 0 THEN 'no_coin_prizes'
    WHEN net <= 0 THEN 'non_positive_margin'
    ELSE 'ready'
  END;

  v_profit_status := CASE
    WHEN prizes = 0 THEN 'zero_coin_prizes'
    WHEN net <= 0 THEN 'negative_margin_expense'
    WHEN net_balance_usd >= 0 THEN 'covered_profit'
    ELSE 'expense_gap'
  END;

  RETURN jsonb_build_object(
    'version', 'economics-v2',
    'competition_type', s.competition_type,
    'status', v_status,
    'profit_status', v_profit_status,
    'gift_id', c.featured_gift_id::text,
    'gift_price_coins', price::text,
    'prize_coins', prizes::text,
    'prize_value_usd', prize_usd::text,
    'gift_gems', gems::text,
    'family_reserve_gems', family_gems::text,
    'usd_per_coin', coin_rate::text,
    'wholesale_usd_per_coin', wholesale_coin_rate::text,
    'max_usd_per_gem', gem_rate::text,
    'gross_usd_per_gift', gross::text,
    'host_withdrawal_usd_per_gift', host_reserve::text,
    'agency_reserve_usd_per_gift', agency_reserve::text,
    'withdrawal_reserve_usd_per_gift', reserve::text,
    'net_usd_per_gift', net::text,
    'net_usd_standard_per_gift', net_standard::text,
    'target_gifts', target::text,
    'target_gifts_standard', target_standard::text,
    'sent_gifts', sent_qty::text,
    'circulated_coins', circulated_coins::text,
    'sent_gross_usd', sent_gross_usd::text,
    'sent_withdrawal_usd', sent_host_usd::text,
    'sent_agency_usd', sent_agency_usd::text,
    'sent_net_profit_usd', sent_net_usd::text,
    'net_balance_usd', net_balance_usd::text,
    'coin_rate_source', 'user_coin_packages',
    'gem_basis', 'current_catalog',
    'all_family_eligible', true
  );
END
$function$;

-- =====================================================================
-- 5. Public & Admin RPCs + Identity API Multi-Series Support
-- =====================================================================
CREATE OR REPLACE FUNCTION famo_competitions.public_cycle(p_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', c.id,
    'series_id', c.series_id,
    'competition_type', s.competition_type,
    'scoring_unit', CASE WHEN s.competition_type = 'weekly_all_gifts' THEN 'coins' ELSE 'gifts' END,
    'title', c.title,
    'cycle_date', c.cycle_date,
    'timezone', c.timezone,
    'starts_at', c.starts_at,
    'ends_at', c.ends_at,
    'revision', c.revision,
    'state', CASE
      WHEN c.state = 'active' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
      WHEN c.state = 'scheduled' AND c.starts_at <= statement_timestamp() AND c.ends_at > statement_timestamp() THEN 'active'
      WHEN c.state = 'scheduled' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
      ELSE c.state
    END,
    'featured_gift_id', c.featured_gift_id::text,
    'gift_snapshot', CASE
      WHEN c.featured_gift_id IS NULL THEN COALESCE(c.gift_snapshot, '{}'::jsonb)
      WHEN (c.gift_snapshot ? 'cost') THEN c.gift_snapshot
      ELSE c.gift_snapshot || jsonb_build_object('cost', g.cost)
    END,
    'banner', c.banner,
    'is_trial', c.is_trial,
    'auto_published', COALESCE(op.auto_published, false),
    'auto_settle', COALESCE(op.auto_settle, true),
    'eligibility_text', c.eligibility_text,
    'leaderboard_display_limit', c.leaderboard_display_limit,
    'cancellation_reason', c.cancellation_reason,
    'contract_version', 'gift_acceptance_v1',
    'closed_at', w.closed_at,
    'accepted_gift_quantity', (
      SELECT coalesce(sum(e.quantity), 0)::text
      FROM famo_competitions.accepted_gift_entries e
      WHERE e.competition_id = c.id
    ),
    'accepted_coin_volume', (
      SELECT coalesce(sum(e.coin_value), 0)::text
      FROM famo_competitions.accepted_gift_entries e
      WHERE e.competition_id = c.id
    ),
    'participants_count', (
      SELECT count(DISTINCT participant)
      FROM (
        SELECT e.sender_id AS participant FROM famo_competitions.accepted_gift_entries e
        WHERE e.competition_id = c.id AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.recipient_id, e.accepted_at)
        UNION ALL
        SELECT e.recipient_id AS participant FROM famo_competitions.accepted_gift_entries e
        WHERE e.competition_id = c.id AND staff_fairness_lab.gift_competitive_eligible(e.sender_id, e.recipient_id, e.accepted_at)
      ) p
    ),
    'rewards_granted', (
      c.state IN ('settled', 'archived')
      AND c.cancellation_reason IS NULL
      AND (
        cs.competition_id IS NOT NULL
        OR EXISTS (SELECT 1 FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id AND ts.decision = 'award')
      )
    ),
    'rewards_completed_at', COALESCE(
      cs.settled_at,
      (SELECT (ts.summary->>'completed_at')::timestamptz FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id AND ts.decision = 'award')
    ),
    'stop_decision', (SELECT ts.decision FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id),
    'reward_tiers', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'mode', t.mode,
          'rank_from', t.rank_from,
          'rank_to', t.rank_to,
          'rewards', t.rewards
        ) ORDER BY t.mode, t.rank_from
      )
      FROM famo_competitions.reward_tiers t
      WHERE t.competition_id = c.id
    ), '[]'::jsonb)
  )
  FROM famo_competitions.cycles c
  JOIN famo_competitions.series s ON s.id = c.series_id
  LEFT JOIN public.gift_catalog g ON g.id = c.featured_gift_id
  JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
  LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
  LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
  LEFT JOIN famo_competitions.cycle_settlements cs ON cs.competition_id = c.id
  WHERE c.id = p_id
    AND c.state <> 'draft'
    AND (
      op.competition_id IS NOT NULL
      OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
    )
$function$;

CREATE OR REPLACE FUNCTION public.competition_public_read(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '2s'
AS $function$
DECLARE
  actor uuid;
  cid uuid;
  mode text;
  cycle jsonb;
  board jsonb;
  result jsonb;
  v_catalog jsonb;
BEGIN
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text) > 1024 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF auth.role() = 'authenticated' THEN
    actor := famo_competitions.require_viewer();
  END IF;

  IF p_op = 'list' THEN
    IF p_input <> '{}' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    v_catalog := famo_competition_admin.reward_catalog();
    SELECT jsonb_build_object(
      'competitions', coalesce(jsonb_agg(x.enriched_value ORDER BY x.sort_bucket, x.sort_at), '[]'::jsonb),
      'reward_catalog', v_catalog
    )
    INTO result
    FROM (
      SELECT
        CASE
          WHEN base.val IS NOT NULL AND (base.val->>'state') IN ('active', 'settlement_pending', 'settled') THEN
            base.val || jsonb_build_object(
              'top_leaders', jsonb_build_object(
                'sender', famo_competitions.public_top_leader(base.id, 'sender', actor),
                'receiver', famo_competitions.public_top_leader(base.id, 'receiver', actor)
              )
            )
          ELSE base.val
        END AS enriched_value,
        base.sort_bucket,
        base.sort_at
      FROM (
        SELECT
          c.id,
          famo_competitions.public_cycle(c.id) AS val,
          CASE
            WHEN c.state = 'active' THEN 0
            WHEN c.state = 'scheduled' AND c.starts_at <= statement_timestamp() THEN 0
            WHEN c.state = 'scheduled' THEN 1
            WHEN c.state = 'settlement_pending' THEN 2
            ELSE 3
          END AS sort_bucket,
          CASE
            WHEN c.state = 'scheduled' THEN extract(epoch FROM c.starts_at)
            ELSE -extract(epoch FROM c.starts_at)
          END AS sort_at
        FROM famo_competitions.cycles c
        LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
        LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
        WHERE c.state <> 'draft'
          AND c.cancellation_reason IS NULL
          AND (
            op.competition_id IS NOT NULL
            OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
          )
        ORDER BY sort_bucket, sort_at
        LIMIT 200
      ) base
      WHERE base.val IS NOT NULL
    ) x;

  ELSIF p_op = 'hall_of_fame' THEN
    IF p_input <> '{}' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    SELECT jsonb_build_object(
      'cycles', coalesce((
        SELECT jsonb_agg(h.entry ORDER BY h.ends_at DESC)
        FROM (
          SELECT
            c.ends_at,
            jsonb_build_object(
              'id', c.id,
              'competition_type', s.competition_type,
              'scoring_unit', CASE WHEN s.competition_type = 'weekly_all_gifts' THEN 'coins' ELSE 'gifts' END,
              'title', c.title,
              'cycle_date', c.cycle_date,
              'starts_at', c.starts_at,
              'ends_at', c.ends_at,
              'gift_snapshot', c.gift_snapshot,
              'settled_at', cs.settled_at,
              'winners_count', cs.winner_count,
              'sender_podium', famo_competitions.public_hof_podium(c.id, 'sender', actor),
              'receiver_podium', famo_competitions.public_hof_podium(c.id, 'receiver', actor)
            ) AS entry
          FROM famo_competitions.cycles c
          JOIN famo_competitions.series s ON s.id = c.series_id
          JOIN famo_competitions.cycle_settlements cs ON cs.competition_id = c.id
          WHERE c.state IN ('settled', 'archived')
            AND c.cancellation_reason IS NULL
          ORDER BY c.ends_at DESC
          LIMIT 20
        ) h
      ), '[]'::jsonb)
    ) INTO result;

  ELSIF p_op IN ('detail', 'leaderboard') THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'mode'))
       OR p_input->>'competitionId' IS NULL THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := (p_input->>'competitionId')::uuid;
    cycle := famo_competitions.public_cycle(cid);
    IF cycle IS NULL THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;

    IF p_op = 'detail' THEN
      result := jsonb_build_object('competition', cycle, 'reward_catalog', famo_competition_admin.reward_catalog());
    ELSE
      IF actor IS NULL THEN
        RAISE EXCEPTION 'competition_session_invalid' USING ERRCODE = '28000';
      END IF;
      mode := p_input->>'mode';
      IF mode IS NULL OR mode NOT IN ('sender', 'receiver') OR cycle->>'state' = 'cancelled' THEN
        RAISE EXCEPTION 'competition_board_unavailable' USING ERRCODE = 'PT404';
      END IF;
      board := famo_competitions.accepted_leaderboard(cid, mode, actor);
      result := board || jsonb_build_object(
        'competition', cycle,
        'state', cycle->>'state',
        'rewards_granted', cycle->'rewards_granted',
        'rewards_completed_at', cycle->'rewards_completed_at',
        'rows', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'user_id', r->>'user_id',
            'rank', r->>'rank',
            'score', r->>'score',
            'rule_id', r->>'rule_id',
            'last_accepted_at', r->>'last_accepted_at'
          ) ORDER BY (r->>'rank')::bigint)
          FROM jsonb_array_elements(board->'rows') r
        ), '[]'::jsonb),
        'my_entry', CASE
          WHEN board->'my_entry' = 'null'::jsonb OR board->'my_entry' IS NULL THEN NULL
          ELSE jsonb_build_object(
            'user_id', board->'my_entry'->>'user_id',
            'rank', board->'my_entry'->>'rank',
            'score', board->'my_entry'->>'score',
            'rule_id', board->'my_entry'->>'rule_id',
            'last_accepted_at', board->'my_entry'->>'last_accepted_at'
          )
        END
      );
    END IF;
  ELSE
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF actor IS NOT NULL THEN
    PERFORM famo_competitions.require_viewer();
  END IF;

  RETURN result || jsonb_build_object('available', true, 'user_id', actor, 'server_time', clock_timestamp());
EXCEPTION
  WHEN serialization_failure OR deadlock_detected OR lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

CREATE OR REPLACE FUNCTION famo_identity.board_users(p_series uuid, p_cycle uuid, p_mode text)
RETURNS TABLE(user_id uuid)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  board jsonb;
BEGIN
  PERFORM famo_identity.require_viewer();
  IF p_mode NOT IN ('sender', 'receiver') OR NOT EXISTS (
    SELECT 1
    FROM famo_competitions.cycles c
    JOIN famo_competitions.series s ON s.id = c.series_id
    JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
    WHERE c.id = p_cycle
      AND c.state IN ('scheduled', 'active', 'settlement_pending', 'settled', 'archived')
      AND c.cancellation_reason IS NULL
      AND w.contract_version = 'gift_acceptance_v1'
  ) THEN
    RAISE EXCEPTION 'identity_context_missing' USING ERRCODE = 'P0002';
  END IF;
  board := famo_competitions.accepted_leaderboard(p_cycle, p_mode, auth.uid());
  RETURN QUERY SELECT DISTINCT (r->>'user_id')::uuid
  FROM jsonb_array_elements(
    coalesce(board->'rows', '[]') ||
    CASE WHEN board->'my_entry' IS NULL OR board->'my_entry' = 'null'::jsonb THEN '[]'::jsonb ELSE jsonb_build_array(board->'my_entry') END
  ) r;
END
$function$;

CREATE OR REPLACE FUNCTION famo_identity.read_bundle(p_series uuid, p_cycle uuid, p_mode text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := famo_identity.require_viewer();
  board jsonb;
  result jsonb;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('sender', 'receiver') OR NOT EXISTS (
    SELECT 1
    FROM famo_competitions.cycles c
    JOIN famo_competitions.series s ON s.id = c.series_id
    JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
    WHERE c.id = p_cycle
      AND c.state IN ('scheduled', 'active', 'settlement_pending', 'settled', 'archived')
      AND c.cancellation_reason IS NULL
      AND w.contract_version = 'gift_acceptance_v1'
  ) THEN
    RAISE EXCEPTION 'identity_context_missing' USING ERRCODE = 'P0002';
  END IF;

  board := famo_competitions.accepted_leaderboard(p_cycle, p_mode, actor);

  WITH entries AS MATERIALIZED (
    SELECT (r->>'user_id')::uuid AS user_id, (r->>'rank')::bigint AS rank, true AS on_board
    FROM jsonb_array_elements(coalesce(board->'rows', '[]')) r
    UNION ALL
    SELECT (board->'my_entry'->>'user_id')::uuid, (board->'my_entry'->>'rank')::bigint, false
    WHERE board->'my_entry' IS NOT NULL AND board->'my_entry' <> 'null'::jsonb
  ), users AS MATERIALIZED (
    SELECT user_id, min(rank) AS rank, bool_or(on_board) AS on_board
    FROM entries
    GROUP BY user_id
  ), resolved AS MATERIALIZED (
    SELECT
      p.id,
      famo_identity.has_active_alias(p.id) AS is_alias,
      btrim(v.alias_name) AS alias_name,
      p.name AS profile_name,
      u.rank,
      u.on_board,
      famo_identity.profile_avatar_source(p.id) AS source
    FROM users u
    JOIN public.profiles p ON p.id = u.user_id
    LEFT JOIN famo_identity.visibility v ON v.user_id = p.id
  ), visible AS MATERIALIZED (
    SELECT
      r.id,
      CASE WHEN r.is_alias THEN r.alias_name ELSE r.profile_name END AS effective_name,
      r.is_alias AS profile_hidden,
      r.rank,
      r.on_board,
      r.source
    FROM resolved r
    WHERE (
      (
        r.is_alias
        AND famo_identity.account_ok(actor)
        AND famo_identity.account_ok(r.id)
        AND famo_private.connections_allowed(actor, r.id)
        AND nullif(r.alias_name, '') IS NOT NULL
      )
      OR (
        NOT r.is_alias
        AND famo_identity.can_disclose(r.id)
        AND nullif(btrim(r.profile_name), '') IS NOT NULL
        AND length(r.profile_name) <= 160
      )
    )
  ), projected AS MATERIALIZED (
    SELECT
      v.*,
      CASE WHEN source->>'asset_id' IS NOT NULL THEN
        '/competition-identity-media/' || p_cycle::text || '/' || p_mode || '/' || id::text || '/' || (source->>'asset_id') || '.png'
      ELSE NULL END AS avatar_url
    FROM visible v
  )
  SELECT jsonb_build_object(
    'available', true,
    'viewer_id', actor,
    'context', jsonb_build_object('version', 'unified-v1', 'series_id', p_series, 'competition_id', p_cycle, 'mode', p_mode),
    'identities', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', id,
        'visible', true,
        'display_name', effective_name,
        'avatar_url', avatar_url,
        'profile_hidden', profile_hidden
      ) ORDER BY id)
      FROM projected
    ), '[]'::jsonb),
    'media', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', id,
        'rank', rank,
        'avatar_url', avatar_url,
        'source', source
      ) ORDER BY rank)
      FROM projected
      WHERE on_board AND rank BETWEEN 1 AND 3 AND source IS NOT NULL
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END
$function$;

CREATE OR REPLACE FUNCTION famo_identity.finish_bundle(p_series uuid, p_cycle uuid, p_mode text, p_projection jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := famo_identity.require_viewer();
  board jsonb;
  result jsonb;
  item jsonb;
  descriptor jsonb;
  uuid_pattern CONSTANT text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
BEGIN
  IF jsonb_typeof(p_projection) IS DISTINCT FROM 'object'
     OR NOT (p_projection ?& ARRAY['context', 'viewer_id', 'media'])
     OR p_projection - ARRAY['context', 'viewer_id', 'media'] <> '{}'::jsonb
     OR p_projection->'context' IS DISTINCT FROM jsonb_build_object('version', 'unified-v1', 'series_id', p_series, 'competition_id', p_cycle, 'mode', p_mode)
     OR p_projection->'viewer_id' IS DISTINCT FROM to_jsonb(actor)
     OR jsonb_typeof(p_projection->'media') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_projection->'media') > 3 OR pg_column_size(p_projection) > 16384 THEN
    RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(p_projection->'media') LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
       OR NOT (item ?& ARRAY['user_id', 'rank', 'avatar_url', 'source'])
       OR item - ARRAY['user_id', 'rank', 'avatar_url', 'source'] <> '{}'::jsonb
       OR jsonb_typeof(item->'user_id') IS DISTINCT FROM 'string' OR (item->>'user_id') !~ uuid_pattern
       OR jsonb_typeof(item->'rank') IS DISTINCT FROM 'number' OR (item->>'rank') !~ '^[1-3]$'
       OR jsonb_typeof(item->'avatar_url') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item->'source') IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
    END IF;
    descriptor := item->'source';
    IF jsonb_typeof(descriptor->'kind') IS DISTINCT FROM 'string' OR descriptor->>'kind' NOT IN ('profile', 'private')
       OR jsonb_typeof(descriptor->'asset_id') IS DISTINCT FROM 'string' OR (descriptor->>'asset_id') !~ uuid_pattern THEN
      RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
    END IF;
    IF descriptor->>'kind' = 'profile' THEN
      IF NOT (descriptor ?& ARRAY['kind', 'asset_id', 'reference'])
         OR descriptor - ARRAY['kind', 'asset_id', 'reference'] <> '{}'::jsonb
         OR jsonb_typeof(descriptor->'reference') IS DISTINCT FROM 'string'
         OR length(descriptor->>'reference') NOT BETWEEN 1 AND 2048 THEN
        RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
      END IF;
    ELSE
      IF NOT (descriptor ?& ARRAY['kind', 'asset_id', 'object_key', 'sha256'])
         OR descriptor - ARRAY['kind', 'asset_id', 'object_key', 'sha256'] <> '{}'::jsonb
         OR jsonb_typeof(descriptor->'object_key') IS DISTINCT FROM 'string' OR length(descriptor->>'object_key') NOT BETWEEN 1 AND 200
         OR jsonb_typeof(descriptor->'sha256') IS DISTINCT FROM 'string' OR (descriptor->>'sha256') !~ '^[0-9a-f]{64}$' THEN
        RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF item->>'avatar_url' IS DISTINCT FROM '/competition-identity-media/' || p_cycle::text || '/' || p_mode || '/' || (item->>'user_id') || '/' || (descriptor->>'asset_id') || '.png' THEN
      RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF (SELECT count(*) <> count(DISTINCT value->>'user_id') OR count(*) <> count(DISTINCT value->>'rank') FROM jsonb_array_elements(p_projection->'media')) THEN
    RAISE EXCEPTION 'identity_projection_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_mode IS NULL OR p_mode NOT IN ('sender', 'receiver') OR NOT EXISTS (
    SELECT 1
    FROM famo_competitions.cycles c
    JOIN famo_competitions.series s ON s.id = c.series_id
    JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
    WHERE c.id = p_cycle
      AND c.state IN ('scheduled', 'active', 'settlement_pending', 'settled', 'archived')
      AND c.cancellation_reason IS NULL
      AND w.contract_version = 'gift_acceptance_v1'
  ) THEN
    RAISE EXCEPTION 'identity_context_missing' USING ERRCODE = 'P0002';
  END IF;

  board := famo_competitions.accepted_leaderboard(p_cycle, p_mode, actor);

  WITH entries AS MATERIALIZED (
    SELECT (r->>'user_id')::uuid AS user_id, (r->>'rank')::bigint AS rank, true AS on_board
    FROM jsonb_array_elements(coalesce(board->'rows', '[]')) r
    UNION ALL
    SELECT (board->'my_entry'->>'user_id')::uuid, (board->'my_entry'->>'rank')::bigint, false
    WHERE board->'my_entry' IS NOT NULL AND board->'my_entry' <> 'null'::jsonb
  ), users AS MATERIALIZED (
    SELECT user_id, min(rank) AS rank, bool_or(on_board) AS on_board
    FROM entries
    GROUP BY user_id
  ), resolved AS MATERIALIZED (
    SELECT
      p.id,
      famo_identity.has_active_alias(p.id) AS is_alias,
      btrim(v.alias_name) AS alias_name,
      p.name AS profile_name,
      u.rank,
      u.on_board,
      famo_identity.profile_avatar_source(p.id) AS source
    FROM users u
    JOIN public.profiles p ON p.id = u.user_id
    LEFT JOIN famo_identity.visibility v ON v.user_id = p.id
  ), visible AS MATERIALIZED (
    SELECT
      r.id,
      CASE WHEN r.is_alias THEN r.alias_name ELSE r.profile_name END AS effective_name,
      r.is_alias AS profile_hidden,
      r.rank,
      r.on_board,
      r.source
    FROM resolved r
    WHERE (
      (
        r.is_alias
        AND famo_identity.account_ok(actor)
        AND famo_identity.account_ok(r.id)
        AND famo_private.connections_allowed(actor, r.id)
        AND nullif(r.alias_name, '') IS NOT NULL
      )
      OR (
        NOT r.is_alias
        AND famo_identity.can_disclose(r.id)
        AND nullif(btrim(r.profile_name), '') IS NOT NULL
        AND length(r.profile_name) <= 160
      )
    )
  ), media_checked AS MATERIALIZED (
    SELECT v.id, v.rank, m.value AS original, v.source
    FROM visible v
    JOIN jsonb_array_elements(p_projection->'media') m ON (m.value->>'user_id')::uuid = v.id
    WHERE v.on_board AND v.rank BETWEEN 1 AND 3
  ), projected AS MATERIALIZED (
    SELECT v.*, (v.source->>'asset_id')::uuid AS final_asset
    FROM visible v
  )
  SELECT jsonb_build_object(
    'available', true,
    'viewer_id', actor,
    'context', jsonb_build_object('version', 'unified-v1', 'series_id', p_series, 'competition_id', p_cycle, 'mode', p_mode),
    'identities', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', id,
        'visible', true,
        'display_name', effective_name,
        'avatar_url', CASE WHEN final_asset IS NOT NULL THEN '/competition-identity-media/' || p_cycle::text || '/' || p_mode || '/' || id::text || '/' || final_asset::text || '.png' ELSE NULL END,
        'profile_hidden', profile_hidden
      ) ORDER BY id)
      FROM projected
    ), '[]'::jsonb),
    'media', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', id,
        'rank', rank,
        'avatar_url', '/competition-identity-media/' || p_cycle::text || '/' || p_mode || '/' || id::text || '/' || (source->>'asset_id') || '.png',
        'source', source
      ) ORDER BY rank)
      FROM media_checked
      WHERE source IS NOT NULL AND source = original->'source'
    ), '[]'::jsonb)
  ) INTO result;

  RETURN result;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.cycle(p_series uuid, p_cycle uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT to_jsonb(c) || jsonb_build_object(
    'competition_type', s.competition_type,
    'scoring_unit', CASE WHEN s.competition_type = 'weekly_all_gifts' THEN 'coins' ELSE 'gifts' END,
    'gift_override_id', NULL,
    'target_economics', famo_withdrawal_pricing.cycle_target(c.id),
    'accepted_gift_quantity', (
      SELECT coalesce(sum(e.quantity), 0)::text
      FROM famo_competitions.accepted_gift_entries e
      WHERE e.competition_id = c.id
    ),
    'accepted_coin_volume', (
      SELECT coalesce(sum(e.coin_value), 0)::text
      FROM famo_competitions.accepted_gift_entries e
      WHERE e.competition_id = c.id
    ),
    'reward_tiers', coalesce((
      SELECT jsonb_agg(to_jsonb(t) - 'competition_id' ORDER BY t.mode, t.rank_from)
      FROM famo_competitions.reward_tiers t
      WHERE t.competition_id = c.id
    ), '[]')
  )
  FROM famo_competitions.cycles c
  JOIN famo_competitions.series s ON s.id = c.series_id
  WHERE c.id = p_cycle AND c.series_id = p_series
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.save(p_series uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  d jsonb := p_input->'draft';
  v_series famo_competitions.series;
  prior famo_competitions.cycles;
  g public.gift_catalog;
  next_pool jsonb := '[]'::jsonb;
  old_pool jsonb := '[]'::jsonb;
  t jsonb;
  ids uuid[];
  used uuid[] := '{}';
  tier_id uuid;
  tiers jsonb := '[]';
BEGIN
  SELECT * INTO v_series FROM famo_competitions.series WHERE id = p_series FOR UPDATE;
  IF NOT found THEN
    RAISE NO_DATA_FOUND;
  END IF;

  IF d->>'state' IS DISTINCT FROM 'draft'
     OR d->>'competition_type' IS DISTINCT FROM v_series.competition_type
     OR jsonb_typeof(d->'title') IS DISTINCT FROM 'string'
     OR length(btrim(d->>'title')) NOT BETWEEN 1 AND 160
     OR jsonb_typeof(d->'eligibility_text') IS DISTINCT FROM 'string'
     OR coalesce(d->>'timezone', '') = ''
     OR coalesce(d->>'starts_at', '') !~ '^d{4}-d{2}-d{2}T.*(Z|[+-]d{2}:d{2})$'
     OR coalesce(d->>'ends_at', '') !~ '^d{4}-d{2}-d{2}T.*(Z|[+-]d{2}:d{2})$'
     OR (d->>'starts_at')::timestamptz >= (d->>'ends_at')::timestamptz
     OR coalesce(d->>'leaderboard_display_limit', '') !~ '^d+$'
     OR (d->>'leaderboard_display_limit')::integer NOT BETWEEN 50 AND 200
     OR jsonb_typeof(d->'banner') IS DISTINCT FROM 'object'
     OR coalesce(d->'banner'->>'image_url', '') ~ '[[:space:]\]'
     OR (coalesce(d->'banner'->>'image_url', '') <> '' AND d->'banner'->>'image_url' !~ '^(https://[^/@]+(/|$)|/[^/])')
     OR jsonb_typeof(d->'reward_tiers') IS DISTINCT FROM 'array'
     OR jsonb_typeof(d->'gift_pool') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'expectedPool') IS DISTINCT FROM 'array'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^d+$'
     OR (p_input->>'expectedRevision')::integer NOT BETWEEN 1 AND 2147483646 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_series.competition_type = 'weekly_gift' THEN
    IF coalesce(d->>'featured_gift_id', '') !~ '^d+$'
       OR (d->>'featured_gift_id')::bigint < 1
       OR (d->>'gift_override_id' IS NOT NULL AND d->>'gift_override_id' <> d->>'featured_gift_id') THEN
      RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF jsonb_array_length(d->'reward_tiers') > 20000 OR jsonb_array_length(d->'gift_pool') > 10000 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT prior FROM famo_competitions.cycles WHERE series_id = p_series AND id = (d->>'id')::uuid FOR UPDATE;
  IF prior.state <> 'draft' THEN RAISE EXCEPTION 'competition_config_frozen'; END IF;
  IF prior.revision <> (p_input->>'expectedRevision')::integer THEN
    RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = '40001';
  END IF;
  IF d->>'series_id' IS DISTINCT FROM p_series::text OR d->>'cycle_date' IS DISTINCT FROM prior.cycle_date::text THEN
    RAISE EXCEPTION 'competition_cycle_identity_immutable';
  END IF;

  IF v_series.competition_type = 'weekly_gift' THEN
    FOR t IN SELECT value FROM jsonb_array_elements(d->'gift_pool') UNION ALL SELECT value FROM jsonb_array_elements(p_input->'expectedPool') LOOP
      IF coalesce(t->>'gift_id', '') !~ '^d+$'
         OR (t->>'gift_id')::bigint NOT BETWEEN 1 AND 9007199254740991
         OR jsonb_typeof(t->'enabled') IS DISTINCT FROM 'boolean'
         OR coalesce(t->>'rotation_order', '') !~ '^-?d+$'
         OR (t->>'rotation_order')::bigint NOT BETWEEN -2147483648 AND 2147483647 THEN
        RAISE EXCEPTION 'competition_pool_invalid' USING ERRCODE = '22023';
      END IF;
    END LOOP;

    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO next_pool FROM jsonb_array_elements(d->'gift_pool') v;
    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO old_pool FROM jsonb_array_elements(p_input->'expectedPool') v;

    IF EXISTS (SELECT 1 FROM jsonb_array_elements(next_pool) v GROUP BY v->>'gift_id' HAVING count(*) > 1)
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(old_pool) v GROUP BY v->>'gift_id' HAVING count(*) > 1) THEN
      RAISE EXCEPTION 'competition_pool_invalid' USING ERRCODE = '22023';
    END IF;
    IF famo_competition_admin.pool(p_series) <> old_pool THEN
      RAISE EXCEPTION 'competition_pool_conflict' USING ERRCODE = '40001';
    END IF;

    PERFORM 1 FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(next_pool) v) ORDER BY id FOR SHARE;
    IF (SELECT count(*) FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(next_pool) v)) <> jsonb_array_length(next_pool) THEN
      RAISE EXCEPTION 'competition_pool_gift_missing';
    END IF;

    SELECT * INTO g FROM public.gift_catalog WHERE id = (d->>'featured_gift_id')::bigint;
    IF NOT coalesce(g.is_active, false) OR NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(next_pool) v WHERE (v->>'gift_id')::bigint = g.id AND (v->>'enabled')::boolean
    ) THEN
      RAISE EXCEPTION 'competition_eligible_gift_required';
    END IF;
  END IF;

  SELECT array_agg(id) INTO ids FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  FOR t IN SELECT value FROM jsonb_array_elements(d->'reward_tiers') LOOP
    IF coalesce(t->>'mode', '') NOT IN ('sender', 'receiver')
       OR coalesce(t->>'rank_from', '') !~ '^d+$'
       OR coalesce(t->>'rank_to', '') !~ '^d+$'
       OR (t->>'rank_from')::integer NOT BETWEEN 1 AND 10000
       OR (t->>'rank_to')::integer NOT BETWEEN (t->>'rank_from')::integer AND 10000
       OR NOT coalesce(famo_competitions.valid_rewards(t->'rewards'), false) THEN
      RAISE EXCEPTION 'competition_reward_invalid';
    END IF;
    PERFORM famo_competition_admin.validate_catalog(t->'rewards');
    tier_id := CASE WHEN coalesce(t->>'id', '') ~ '^[0-9a-fA-F-]{36}$' THEN (t->>'id')::uuid ELSE NULL END;
    IF tier_id IS NULL OR NOT coalesce(tier_id = ANY(ids), false) THEN tier_id := gen_random_uuid(); END IF;
    IF tier_id = ANY(used) THEN RAISE EXCEPTION 'competition_rule_identity_conflict'; END IF;
    used := array_append(used, tier_id);
    tiers := tiers || jsonb_build_array(jsonb_build_object(
      'id', tier_id,
      'mode', t->>'mode',
      'rank_from', (t->>'rank_from')::integer,
      'rank_to', (t->>'rank_to')::integer,
      'rewards', t->'rewards'
    ));
  END LOOP;

  UPDATE famo_competitions.cycles
  SET title = btrim(d->>'title'),
      timezone = d->>'timezone',
      starts_at = (d->>'starts_at')::timestamptz,
      ends_at = (d->>'ends_at')::timestamptz,
      featured_gift_id = CASE WHEN v_series.competition_type = 'weekly_gift' THEN g.id ELSE NULL END,
      gift_snapshot = CASE
        WHEN v_series.competition_type = 'weekly_gift' THEN jsonb_build_object(
          'id', g.id,
          'name_en', g.name_en,
          'name_ar', COALESCE(g.name_ar, g.name_en),
          'icon_url', g.icon_url,
          'cost', g.cost
        )
        ELSE '{}'::jsonb
      END,
      banner = jsonb_build_object(
        'image_url', coalesce(d->'banner'->>'image_url', ''),
        'alt', coalesce(d->'banner'->>'alt', '')
      ),
      eligibility_text = d->>'eligibility_text',
      leaderboard_display_limit = (d->>'leaderboard_display_limit')::integer
  WHERE id = prior.id;

  IF v_series.competition_type = 'weekly_gift' THEN
    DELETE FROM famo_competitions.gift_pool WHERE series_id = p_series;
    INSERT INTO famo_competitions.gift_pool
    SELECT p_series, p.gift_id, p.enabled, p.rotation_order
    FROM jsonb_to_recordset(next_pool) p(gift_id bigint, enabled boolean, rotation_order integer);
  END IF;

  DELETE FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
  SELECT t.id, prior.id, t.mode, t.rank_from, t.rank_to, t.rewards
  FROM jsonb_to_recordset(tiers) t(id uuid, mode text, rank_from integer, rank_to integer, rewards jsonb)
  ORDER BY t.mode, t.rank_from;

  RETURN jsonb_build_object('draft', famo_competition_admin.cycle(p_series, prior.id) || jsonb_build_object('gift_pool', next_pool));
END
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.save_defaults(p_actor uuid, p_series uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  cfg jsonb := p_input->'configuration';
  settings famo_competitions.weekly_defaults;
  s famo_competitions.series;
  t jsonb;
  pool jsonb := '[]'::jsonb;
  old_pool jsonb := '[]'::jsonb;
  sync_live boolean := false;
  v_live famo_competitions.cycles;
BEGIN
  IF p_input ? 'syncLiveCycles' THEN
    IF jsonb_typeof(p_input->'syncLiveCycles') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
    END IF;
    sync_live := (p_input->>'syncLiveCycles')::boolean;
  END IF;

  IF jsonb_typeof(cfg) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(cfg) k WHERE k NOT IN ('title', 'banner', 'eligibility_text', 'leaderboard_display_limit', 'reward_tiers'))
     OR jsonb_typeof(cfg->'title') IS DISTINCT FROM 'string' OR length(btrim(cfg->>'title')) NOT BETWEEN 1 AND 160
     OR jsonb_typeof(cfg->'eligibility_text') IS DISTINCT FROM 'string'
     OR jsonb_typeof(cfg->'banner') IS DISTINCT FROM 'object'
     OR jsonb_typeof(cfg->'banner'->'image_url') IS DISTINCT FROM 'string'
     OR jsonb_typeof(cfg->'banner'->'alt') IS DISTINCT FROM 'string'
     OR coalesce(cfg->'banner'->>'image_url', '') ~ '[[:space:]\]'
     OR (coalesce(cfg->'banner'->>'image_url', '') <> '' AND cfg->'banner'->>'image_url' !~ '^(https://[^/@]+(/|$)|/[^/])')
     OR coalesce(cfg->>'leaderboard_display_limit', '') !~ '^d+$'
     OR (cfg->>'leaderboard_display_limit')::integer NOT BETWEEN 50 AND 200
     OR jsonb_typeof(cfg->'reward_tiers') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'gift_pool') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'expectedPool') IS DISTINCT FROM 'array'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^d+$' THEN
    RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(cfg->'reward_tiers') > 20000
     OR jsonb_array_length(p_input->'gift_pool') > 10000
     OR jsonb_array_length(p_input->'expectedPool') > 10000 THEN
    RAISE EXCEPTION 'competition_defaults_invalid';
  END IF;

  FOR t IN SELECT value FROM jsonb_array_elements(cfg->'reward_tiers') LOOP
    IF coalesce(t->>'mode', '') NOT IN ('sender', 'receiver')
       OR coalesce(t->>'rank_from', '') !~ '^d+$'
       OR coalesce(t->>'rank_to', '') !~ '^d+$'
       OR (t->>'rank_from')::integer NOT BETWEEN 1 AND 10000
       OR (t->>'rank_to')::integer NOT BETWEEN (t->>'rank_from')::integer AND 10000
       OR NOT coalesce(famo_competitions.valid_rewards(t->'rewards'), false) THEN
      RAISE EXCEPTION 'competition_reward_invalid';
    END IF;
    PERFORM famo_competition_admin.validate_catalog(t->'rewards');
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(cfg->'reward_tiers') WITH ORDINALITY a(v, i),
         jsonb_array_elements(cfg->'reward_tiers') WITH ORDINALITY b(v, i)
    WHERE a.i < b.i
      AND a.v->>'mode' = b.v->>'mode'
      AND int4range((a.v->>'rank_from')::integer, (a.v->>'rank_to')::integer, '[]')
          && int4range((b.v->>'rank_from')::integer, (b.v->>'rank_to')::integer, '[]')
  ) THEN
    RAISE EXCEPTION 'competition_reward_overlap';
  END IF;

  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = p_series FOR UPDATE;

  IF s.competition_type = 'weekly_gift' THEN
    FOR t IN SELECT value FROM jsonb_array_elements(p_input->'gift_pool') UNION ALL SELECT value FROM jsonb_array_elements(p_input->'expectedPool') LOOP
      IF coalesce(t->>'gift_id', '') !~ '^d+$'
         OR (t->>'gift_id')::bigint NOT BETWEEN 1 AND 9007199254740991
         OR jsonb_typeof(t->'enabled') IS DISTINCT FROM 'boolean'
         OR coalesce(t->>'rotation_order', '') !~ '^-?d+$'
         OR (t->>'rotation_order')::bigint NOT BETWEEN -2147483648 AND 2147483647 THEN
        RAISE EXCEPTION 'competition_pool_invalid';
      END IF;
    END LOOP;

    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO pool FROM jsonb_array_elements(p_input->'gift_pool') v;
    SELECT coalesce(jsonb_agg(jsonb_build_object('gift_id', (v->>'gift_id')::bigint, 'enabled', (v->>'enabled')::boolean, 'rotation_order', (v->>'rotation_order')::integer) ORDER BY (v->>'gift_id')::bigint), '[]')
      INTO old_pool FROM jsonb_array_elements(p_input->'expectedPool') v;

    IF EXISTS (SELECT 1 FROM jsonb_array_elements(pool) v GROUP BY v->>'gift_id' HAVING count(*) > 1) THEN
      RAISE EXCEPTION 'competition_pool_invalid';
    END IF;
  END IF;

  SELECT * INTO settings FROM famo_competitions.weekly_defaults WHERE series_id = p_series FOR UPDATE;
  IF NOT found THEN
    IF EXISTS (SELECT 1 FROM famo_competitions.cycles WHERE series_id = p_series) THEN
      RAISE EXCEPTION 'competition_existing_calendar_review_required';
    END IF;
    UPDATE famo_competitions.series SET timezone = 'Europe/Oslo', week_day = 1, start_local = '00:00' WHERE id = p_series;
    INSERT INTO famo_competitions.weekly_defaults(series_id) VALUES (p_series) RETURNING * INTO settings;
  END IF;

  IF NOT sync_live AND settings.revision = (p_input->>'expectedRevision')::integer + 1 AND settings.configuration = cfg AND (s.competition_type <> 'weekly_gift' OR famo_competition_admin.pool(p_series) = pool) THEN
    RETURN to_jsonb(settings) || jsonb_build_object('gift_pool', pool);
  END IF;

  IF settings.revision <> (p_input->>'expectedRevision')::integer OR (s.competition_type = 'weekly_gift' AND famo_competition_admin.pool(p_series) <> old_pool) THEN
    RAISE EXCEPTION 'competition_defaults_conflict' USING ERRCODE = '40001';
  END IF;

  IF s.competition_type = 'weekly_gift' THEN
    PERFORM 1 FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(pool) v) ORDER BY id FOR SHARE;
    IF (SELECT count(*) FROM public.gift_catalog WHERE id IN (SELECT (v->>'gift_id')::bigint FROM jsonb_array_elements(pool) v)) <> jsonb_array_length(pool) THEN
      RAISE EXCEPTION 'competition_pool_gift_missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(pool) v JOIN public.gift_catalog g ON g.id = (v->>'gift_id')::bigint WHERE (v->>'enabled')::boolean AND g.is_active) THEN
      RAISE EXCEPTION 'competition_eligible_gift_required';
    END IF;

    DELETE FROM famo_competitions.gift_pool WHERE series_id = p_series;
    INSERT INTO famo_competitions.gift_pool
    SELECT p_series, p.gift_id, p.enabled, p.rotation_order
    FROM jsonb_to_recordset(pool) p(gift_id bigint, enabled boolean, rotation_order integer);
  END IF;

  UPDATE famo_competitions.weekly_defaults
  SET revision = revision + 1,
      configuration = cfg,
      updated_by = p_actor,
      updated_at = clock_timestamp()
  WHERE series_id = p_series
  RETURNING * INTO settings;

  IF sync_live THEN
    PERFORM set_config('famo.allow_live_reward_edit', '1', true);
    FOR v_live IN
      SELECT *
      FROM famo_competitions.cycles c2
      WHERE c2.series_id = p_series
        AND c2.state IN ('active', 'scheduled')
        AND c2.cancellation_reason IS NULL
        AND NOT EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c2.id)
      ORDER BY c2.starts_at ASC
      FOR UPDATE
    LOOP
      DELETE FROM famo_competitions.reward_tiers WHERE competition_id = v_live.id;
      INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
      SELECT gen_random_uuid(), v_live.id, r.mode, r.rank_from, r.rank_to, r.rewards
      FROM jsonb_to_recordset(cfg->'reward_tiers') r(mode text, rank_from integer, rank_to integer, rewards jsonb)
      ORDER BY r.mode, r.rank_from;

      UPDATE famo_competitions.cycles
      SET updated_at = clock_timestamp()
      WHERE id = v_live.id;
    END LOOP;
  END IF;

  RETURN to_jsonb(settings) || jsonb_build_object('gift_pool', pool);
END
$function$;

CREATE OR REPLACE FUNCTION public.competition_admin_settings(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '2s'
AS $function$
DECLARE
  sid uuid;
  v_series famo_competitions.series;
  v_series_code text;
  cid uuid;
  result jsonb;
  v_enabled boolean;
  v_max_cost integer;
  v_admin boolean;
  v_permissions jsonb;
BEGIN
  PERFORM famo_competition_admin.require_settings_access();
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF p_op IS NULL
     OR p_op NOT IN ('permissions', 'workspace', 'defaults', 'drafts', 'save', 'update_rewards', 'toggle_launch', 'sync_general_pool')
     OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
     OR octet_length(p_input::text) > 256000 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  v_admin := coalesce(public.is_admin(auth.uid()), false);
  v_permissions := jsonb_build_object(
    'can_view_competitions', true,
    'can_manage_competitions', true,
    'can_publish_competitions', true,
    'can_review_competition_results', true
  );

  v_series_code := CASE
    WHEN COALESCE(p_input->>'seriesCode', '') IN ('grand-gifts', 'weekly_all_gifts') THEN 'weekly_all_gifts'
    ELSE 'weekly_gift'
  END;

  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE code = v_series_code;
  sid := v_series.id;

  IF p_op = 'permissions' THEN
    IF p_input <> '{}' THEN RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023'; END IF;
    result := jsonb_build_object(
      'user_id', auth.uid(),
      'session_id', (current_setting('request.jwt.claims')::jsonb)->>'session_id',
      'permissions', v_permissions
    );

  ELSIF p_op = 'workspace' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    SELECT jsonb_build_object(
      'available', true,
      'user_id', auth.uid(),
      'server_time', clock_timestamp(),
      'can_edit_drafts', true,
      'permissions', v_permissions,
      'series', to_jsonb(s),
      'contract_version', 'gift_acceptance_v1',
      'operations_available', true,
      'settings_only', false,
      'trial_operations_available', (s.competition_type = 'weekly_gift'),
      'trial_awards_available', (v_admin AND s.competition_type = 'weekly_gift'),
      'official_awards_available', v_admin,
      'weekly_settings', (SELECT to_jsonb(d) - 'updated_by' FROM famo_competitions.weekly_defaults d WHERE d.series_id = s.id),
      'gift_pool', CASE WHEN s.competition_type = 'weekly_gift' THEN famo_competition_admin.pool(s.id) ELSE '[]'::jsonb END,
      'reward_catalog', famo_competition_admin.reward_catalog(),
      'gift_catalog', CASE
        WHEN s.competition_type = 'weekly_gift' THEN coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', g.id,
            'name_en', g.name_en,
            'name_ar', COALESCE(g.name_ar, g.name_en),
            'icon_url', g.icon_url,
            'cost', g.cost,
            'category', g.category,
            'is_active', g.is_active,
            'is_vip_only', coalesce(g.is_vip_only, false),
            'is_exclusive', coalesce(g.is_exclusive, false),
            'is_room_gift_enabled', coalesce(g.is_room_gift_enabled, false),
            'is_profile_gift_enabled', coalesce(g.is_profile_gift_enabled, false)
          ) ORDER BY g.cost ASC, g.id ASC)
          FROM public.gift_catalog g
        ), '[]'::jsonb)
        ELSE '[]'::jsonb
      END,
      'competitions', coalesce((
        SELECT jsonb_agg(
          famo_competition_admin.cycle(s.id, c.id) || jsonb_build_object(
            'contract_version', 'gift_acceptance_v1',
            'official_published', EXISTS (SELECT 1 FROM famo_competitions.official_publications op WHERE op.competition_id = c.id),
            'auto_published', COALESCE((SELECT op.auto_published FROM famo_competitions.official_publications op WHERE op.competition_id = c.id), false),
            'settled_summary', (SELECT cs.summary FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c.id)
          )
          ORDER BY c.starts_at DESC, c.id
        )
        FROM famo_competitions.cycles c
        WHERE c.series_id = s.id
      ), '[]'::jsonb),
      'last_automation_run', (
        SELECT to_jsonb(r) FROM famo_competitions.automation_runs r ORDER BY r.id DESC LIMIT 1
      )
    )
    INTO result
    FROM famo_competitions.series s
    WHERE s.id = sid;

  ELSIF p_op = 'defaults' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'configuration', 'gift_pool', 'expectedRevision', 'expectedPool', 'syncLiveCycles')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.save_defaults(auth.uid(), sid, p_input - 'seriesCode') - 'updated_by';

  ELSIF p_op = 'update_rewards' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'competitionId', 'expectedRevision', 'reward_tiers', 'applyToUpcomingAndDefaults')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.update_cycle_rewards(auth.uid(), sid, p_input - 'seriesCode');

  ELSIF p_op = 'drafts' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'cycleDate', 'overrideId'))
       OR coalesce(p_input->>'cycleDate', '') !~ '^d{4}-d{2}-d{2}$' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := famo_competitions.create_cycle(sid, (p_input->>'cycleDate')::date, CASE WHEN v_series.competition_type = 'weekly_gift' THEN (p_input->>'overrideId')::bigint ELSE NULL END);
    result := jsonb_build_object(
      'draft', famo_competition_admin.cycle(sid, cid) || jsonb_build_object('contract_version', 'gift_acceptance_v1', 'gift_pool', CASE WHEN v_series.competition_type = 'weekly_gift' THEN famo_competition_admin.pool(sid) ELSE '[]'::jsonb END)
    );

  ELSIF p_op = 'toggle_launch' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'enabled'))
       OR jsonb_typeof(p_input->'enabled') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    v_enabled := (p_input->>'enabled')::boolean;
    UPDATE famo_competitions.weekly_defaults
    SET launch_enabled = v_enabled,
        updated_by = auth.uid(),
        updated_at = clock_timestamp()
    WHERE series_id = sid;

    IF v_enabled THEN
      PERFORM famo_competitions.automation_tick();
    END IF;

    SELECT jsonb_build_object(
      'user_id', auth.uid(),
      'weekly_settings', (SELECT to_jsonb(d) - 'updated_by' FROM famo_competitions.weekly_defaults d WHERE d.series_id = sid)
    ) INTO result;

  ELSIF p_op = 'sync_general_pool' THEN
    IF v_series.competition_type <> 'weekly_gift' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    v_max_cost := LEAST(100000, GREATEST(1, COALESCE((p_input->>'maxCost')::integer, 999)));
    DELETE FROM famo_competitions.gift_pool WHERE series_id = sid;
    WITH eligible AS (
      SELECT
        g.id,
        row_number() OVER (ORDER BY
          CASE WHEN g.cost BETWEEN 150 AND 499 THEN 0 WHEN g.cost BETWEEN 50 AND 149 THEN 1 WHEN g.cost BETWEEN 500 AND 999 THEN 2 ELSE 3 END,
          g.cost ASC,
          g.id ASC
        ) - 1 AS rot_order
      FROM public.gift_catalog g
      WHERE g.is_active = true
        AND g.cost > 0
        AND g.cost <= v_max_cost
        AND coalesce(g.category, 'general') = 'general'
        AND NOT coalesce(g.is_vip_only, false)
        AND NOT coalesce(g.is_exclusive, false)
        AND NOT coalesce(g.bag_only, false)
        AND NOT coalesce(g.is_lucky, false)
        AND coalesce(g.is_room_gift_enabled, false) = true
        AND coalesce(g.is_profile_gift_enabled, false) = true
        AND nullif(btrim(coalesce(g.name_ar, '')), '') IS NOT NULL
    )
    INSERT INTO famo_competitions.gift_pool(series_id, gift_id, enabled, rotation_order)
    SELECT sid, id, true, rot_order::integer FROM eligible;

    SELECT jsonb_build_object(
      'user_id', auth.uid(),
      'gift_pool', famo_competition_admin.pool(sid)
    ) INTO result;

  ELSE
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('seriesCode', 'draft', 'expectedRevision', 'expectedPool')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.save(sid, p_input - 'seriesCode');
    result := jsonb_set(result, '{draft,contract_version}', '"gift_acceptance_v1"');
  END IF;

  INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;
  RETURN result || jsonb_build_object('user_id', auth.uid());
EXCEPTION
  WHEN serialization_failure OR deadlock_detected THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_conflict_reload';
  WHEN lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

CREATE OR REPLACE FUNCTION public.competition_admin_operations(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '3s'
AS $function$
DECLARE
  actor uuid := auth.uid();
  cid uuid;
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_pub famo_competitions.official_publications;
  v_settle famo_competitions.cycle_settlements;
  v_win famo_competitions.acceptance_windows;
  v_admin boolean;
  v_max_coins bigint;
  v_accepted_qty bigint;
  v_accepted_coins bigint;
  v_unique_senders integer;
  v_unique_receivers integer;
  v_awards jsonb;
  v_events jsonb;
  v_res jsonb;
  v_reason text;
BEGIN
  PERFORM famo_competition_admin.require_settings_access();
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF p_op IS NULL
     OR p_op NOT IN ('status', 'publish', 'settle', 'cancel', 'archive', 'run_automation')
     OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
     OR octet_length(p_input::text) > 8192 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  v_admin := coalesce(public.is_admin(actor), false);

  IF p_op = 'run_automation' THEN
    IF NOT v_admin THEN
      RAISE EXCEPTION 'competition_awards_require_authorized_admin' USING ERRCODE = '42501';
    END IF;
    v_res := famo_competitions.automation_tick();
    INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;
    RETURN jsonb_build_object('available', true, 'user_id', actor, 'automation', v_res);
  END IF;

  IF p_input->>'competitionId' IS NULL THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;
  cid := (p_input->>'competitionId')::uuid;

  IF p_op = 'publish' THEN
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF p_input ? 'expectedRevision' AND v_cycle.revision <> (p_input->>'expectedRevision')::integer THEN
      RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = '40001';
    END IF;
    v_res := famo_competitions.publish_cycle_internal(cid, actor, false);

  ELSIF p_op = 'settle' THEN
    IF NOT v_admin THEN
      RAISE EXCEPTION 'competition_awards_require_authorized_admin' USING ERRCODE = '42501';
    END IF;
    v_res := famo_competitions.settle_cycle_internal(cid, actor, 'manual');

  ELSIF p_op = 'cancel' THEN
    v_reason := coalesce(nullif(btrim(p_input->>'reason'), ''), 'cancelled_by_admin');
    PERFORM pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(cid));
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF v_cycle.is_trial THEN RAISE EXCEPTION 'competition_use_trial_stop'; END IF;
    IF v_cycle.state NOT IN ('draft', 'scheduled', 'active', 'settlement_pending') THEN
      RAISE EXCEPTION 'competition_state_invalid';
    END IF;
    UPDATE famo_competitions.acceptance_windows SET closed_at = clock_timestamp() WHERE competition_id = cid AND closed_at IS NULL;
    UPDATE famo_competitions.cycles SET state = 'cancelled', cancellation_reason = v_reason WHERE id = cid;
    v_res := jsonb_build_object('competition_id', cid, 'state', 'cancelled');

  ELSIF p_op = 'archive' THEN
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF v_cycle.state NOT IN ('settled', 'cancelled') THEN
      RAISE EXCEPTION 'competition_state_invalid';
    END IF;
    UPDATE famo_competitions.cycles SET state = 'archived' WHERE id = cid;
    v_res := jsonb_build_object('competition_id', cid, 'state', 'archived');
  END IF;

  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid;
  IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  SELECT * INTO v_pub FROM famo_competitions.official_publications WHERE competition_id = cid;
  SELECT * INTO v_settle FROM famo_competitions.cycle_settlements WHERE competition_id = cid;
  SELECT * INTO v_win FROM famo_competitions.acceptance_windows WHERE competition_id = cid;

  SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
    INTO v_max_coins
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
  WHERE t.competition_id = cid AND x->>'kind' = 'coins';

  SELECT coalesce(sum(quantity), 0), coalesce(sum(coin_value), 0), count(DISTINCT sender_id), count(DISTINCT recipient_id)
    INTO v_accepted_qty, v_accepted_coins, v_unique_senders, v_unique_receivers
  FROM famo_competitions.accepted_gift_entries
  WHERE competition_id = cid;

  IF v_cycle.is_trial THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'grant_id', ta.grant_id,
      'mode', ta.mode,
      'user_id', ta.user_id,
      'user_name', p.name,
      'profile_id', p.profile_id,
      'rank', (ta.context->>'rank')::integer,
      'score', ta.context->>'score',
      'reward', ta.context->'reward',
      'state', 'granted',
      'granted_at', ta.receipt->>'granted_at'
    ) ORDER BY ta.mode, (ta.context->>'rank')::integer, ta.reward_ordinal), '[]'::jsonb)
    INTO v_awards
    FROM famo_competitions.trial_awards ta
    LEFT JOIN public.profiles p ON p.id = ta.user_id
    WHERE ta.competition_id = cid;
  ELSE
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'grant_id', oa.grant_id,
      'mode', oa.mode,
      'user_id', oa.user_id,
      'user_name', p.name,
      'profile_id', p.profile_id,
      'rank', oa.rank,
      'score', oa.score::text,
      'reward', oa.reward,
      'state', 'granted',
      'granted_at', oa.granted_at
    ) ORDER BY oa.mode, oa.rank, oa.reward_ordinal), '[]'::jsonb)
    INTO v_awards
    FROM famo_competitions.official_awards oa
    LEFT JOIN public.profiles p ON p.id = oa.user_id
    WHERE oa.competition_id = cid;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'operation', coalesce(old_state, 'created') || ' → ' || new_state,
    'occurred_at', occurred_at
  ) ORDER BY id ASC), '[]'::jsonb)
  INTO v_events
  FROM famo_competitions.audit
  WHERE competition_id = cid;

  INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;

  RETURN jsonb_build_object(
    'available', true,
    'user_id', actor,
    'server_time', clock_timestamp(),
    'competition_id', v_cycle.id,
    'competition_type', v_series.competition_type,
    'scoring_unit', CASE WHEN v_series.competition_type = 'weekly_all_gifts' THEN 'coins' ELSE 'gifts' END,
    'state', v_cycle.state,
    'revision', v_cycle.revision,
    'is_trial', v_cycle.is_trial,
    'starts_at', v_cycle.starts_at,
    'ends_at', v_cycle.ends_at,
    'closed_at', v_win.closed_at,
    'configured_maximum', v_max_coins::text,
    'accepted_gift_quantity', v_accepted_qty::text,
    'accepted_coin_volume', v_accepted_coins::text,
    'unique_senders', v_unique_senders,
    'unique_receivers', v_unique_receivers,
    'official_publication', CASE WHEN v_pub.competition_id IS NOT NULL THEN to_jsonb(v_pub) ELSE NULL END,
    'settlement', CASE WHEN v_settle.competition_id IS NOT NULL THEN to_jsonb(v_settle) ELSE NULL END,
    'can_publish', (NOT v_cycle.is_trial AND v_cycle.state = 'draft'),
    'can_settle', (NOT v_cycle.is_trial AND v_admin AND v_cycle.state IN ('scheduled', 'active', 'settlement_pending') AND v_settle.competition_id IS NULL),
    'can_cancel', (NOT v_cycle.is_trial AND v_cycle.state IN ('draft', 'scheduled', 'active', 'settlement_pending')),
    'can_archive', (v_cycle.state IN ('settled', 'cancelled')),
    'awards', v_awards,
    'events', v_events,
    'operation_result', v_res
  );
EXCEPTION
  WHEN serialization_failure OR deadlock_detected OR lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

-- =====================================================================
-- 6. Seed 18 Exclusive 1-of-1 Championship Cosmetics (Reward Only)
-- =====================================================================

-- gc-s1-vehicle-v1: Solaris Imperial Chariot (عربة سولاريس الإمبراطورية)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000101'::uuid, 'gc-s1-vehicle-v1', 'vehicle', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000101'::uuid,
  1,
  'Solaris Imperial Chariot',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Solaris Imperial Chariot). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s1-chariot.png","mime":"image/png","width":480,"height":480,"bytes":35102,"sha256":"9fd754086ce5e874f93888475226119009589aca4dab649aa1a232f68f9b3605"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000101'::uuid, 1, 'vehicle')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s1-vehicle-v1',
  '11110001-7401-4a01-9c01-000000000101'::uuid,
  1,
  'vehicle',
  'vehicle',
  'Solaris Imperial Chariot',
  'عربة سولاريس الإمبراطورية',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  901,
  'gold',
  '/accessories/grand-championship/gc-s1-chariot.svg',
  '{"motion":"celestial_flight","accent":"#f59e0b","blend_mode":"screen"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s1-frame-v1: Emperor's Solar Crown (إطار تاج الإمبراطور)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000102'::uuid, 'gc-s1-frame-v1', 'profile-frame', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000102'::uuid,
  1,
  'Emperor''s Solar Crown',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Emperor''s Solar Crown). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s1-crown.png","mime":"image/png","width":480,"height":480,"bytes":57519,"sha256":"641e25f16b379034929ebe92ffde985362c64ed698e6e95cfb18d87c099f4ad5"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000102'::uuid, 1, 'frame')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s1-frame-v1',
  '11110001-7401-4a01-9c01-000000000102'::uuid,
  1,
  'frame',
  'avatar_frame',
  'Emperor''s Solar Crown',
  'إطار تاج الإمبراطور',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  902,
  'gold',
  '/accessories/grand-championship/gc-s1-crown.svg',
  '{"frame_style":"classic_minimal"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s1-badge-v1: Emperor of Generosity (إمبراطور العطاء)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000103'::uuid, 'gc-s1-badge-v1', 'badge', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000103'::uuid,
  1,
  'Emperor of Generosity',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Emperor of Generosity). Never purchasable.',
  ARRAY['profile','chat','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s1-emperor.png","mime":"image/png","width":480,"height":480,"bytes":47056,"sha256":"61da8f8d5302ec5d82f78a61526be310f10398ffd6730d342ba28a6a176a7e35"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000103'::uuid, 1, 'badge')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s1-badge-v1',
  '11110001-7401-4a01-9c01-000000000103'::uuid,
  1,
  'badge',
  'badge',
  'Emperor of Generosity',
  'إمبراطور العطاء',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  903,
  'gold',
  '/accessories/grand-championship/gc-s1-emperor.svg',
  '{}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s2-vehicle-v1: Sapphire Sovereign Jet (طائرة الياقوت الملكية)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000201'::uuid, 'gc-s2-vehicle-v1', 'vehicle', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000201'::uuid,
  1,
  'Sapphire Sovereign Jet',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Sapphire Sovereign Jet). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s2-jet.png","mime":"image/png","width":480,"height":480,"bytes":19735,"sha256":"261251aa0177e94df1e6a64364645cc53c8318114568a4bd37dbe8ec6b5b4bce"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000201'::uuid, 1, 'vehicle')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s2-vehicle-v1',
  '11110001-7401-4a01-9c01-000000000201'::uuid,
  1,
  'vehicle',
  'vehicle',
  'Sapphire Sovereign Jet',
  'طائرة الياقوت الملكية',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  904,
  'sapphire',
  '/accessories/grand-championship/gc-s2-jet.svg',
  '{"motion":"sky_descent","accent":"#38bdf8","blend_mode":"screen"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s2-frame-v1: Sapphire Platinum Halo (إطار هالة الياقوت)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000202'::uuid, 'gc-s2-frame-v1', 'profile-frame', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000202'::uuid,
  1,
  'Sapphire Platinum Halo',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Sapphire Platinum Halo). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s2-halo.png","mime":"image/png","width":480,"height":480,"bytes":53834,"sha256":"3551b6eab2c90072a0de4f2420e6819bdc335d9c53e855703368adfb8896ef91"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000202'::uuid, 1, 'frame')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s2-frame-v1',
  '11110001-7401-4a01-9c01-000000000202'::uuid,
  1,
  'frame',
  'avatar_frame',
  'Sapphire Platinum Halo',
  'إطار هالة الياقوت',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  905,
  'sapphire',
  '/accessories/grand-championship/gc-s2-halo.svg',
  '{"frame_style":"classic_minimal"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s2-badge-v1: Prince of Giving (أمير الكرم)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000203'::uuid, 'gc-s2-badge-v1', 'badge', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000203'::uuid,
  1,
  'Prince of Giving',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Prince of Giving). Never purchasable.',
  ARRAY['profile','chat','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s2-prince.png","mime":"image/png","width":480,"height":480,"bytes":44050,"sha256":"92f46241d1e12626a6641aa3bf95cc3d3b742f1f5be97224ef4c573b43d189b2"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000203'::uuid, 1, 'badge')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s2-badge-v1',
  '11110001-7401-4a01-9c01-000000000203'::uuid,
  1,
  'badge',
  'badge',
  'Prince of Giving',
  'أمير الكرم',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  906,
  'sapphire',
  '/accessories/grand-championship/gc-s2-prince.svg',
  '{}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s3-vehicle-v1: Crimson Phoenix Hypercar (فينيكس القرمزية الفائقة)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000301'::uuid, 'gc-s3-vehicle-v1', 'vehicle', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000301'::uuid,
  1,
  'Crimson Phoenix Hypercar',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Crimson Phoenix Hypercar). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s3-phoenix.png","mime":"image/png","width":480,"height":480,"bytes":23395,"sha256":"a104fa597d0968638d7a3e774727f94f25ca50ba131f4c13b0df255a64340cc6"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000301'::uuid, 1, 'vehicle')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s3-vehicle-v1',
  '11110001-7401-4a01-9c01-000000000301'::uuid,
  1,
  'vehicle',
  'vehicle',
  'Crimson Phoenix Hypercar',
  'فينيكس القرمزية الفائقة',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  907,
  'bronze',
  '/accessories/grand-championship/gc-s3-phoenix.svg',
  '{"motion":"hyper_drift","accent":"#f97316","blend_mode":"screen"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s3-frame-v1: Molten Phoenix Wreath (إطار إكليل الفينيكس)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000302'::uuid, 'gc-s3-frame-v1', 'profile-frame', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000302'::uuid,
  1,
  'Molten Phoenix Wreath',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Molten Phoenix Wreath). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s3-wreath.png","mime":"image/png","width":480,"height":480,"bytes":53762,"sha256":"7439c1bb33dfc35dc4f6698741534c31872a5611de5c623c226b44de62bba8d9"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000302'::uuid, 1, 'frame')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s3-frame-v1',
  '11110001-7401-4a01-9c01-000000000302'::uuid,
  1,
  'frame',
  'avatar_frame',
  'Molten Phoenix Wreath',
  'إطار إكليل الفينيكس',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  908,
  'bronze',
  '/accessories/grand-championship/gc-s3-wreath.svg',
  '{"frame_style":"classic_minimal"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-s3-badge-v1: Knight of Gifts (فارس الهدايا)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000303'::uuid, 'gc-s3-badge-v1', 'badge', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000303'::uuid,
  1,
  'Knight of Gifts',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Knight of Gifts). Never purchasable.',
  ARRAY['profile','chat','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-s3-knight.png","mime":"image/png","width":480,"height":480,"bytes":47971,"sha256":"d53f39b734ecc1729c0ad665738a8faa38c378b884f7bbbbbd660d9d6b10fecb"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000303'::uuid, 1, 'badge')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-s3-badge-v1',
  '11110001-7401-4a01-9c01-000000000303'::uuid,
  1,
  'badge',
  'badge',
  'Knight of Gifts',
  'فارس الهدايا',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  909,
  'bronze',
  '/accessories/grand-championship/gc-s3-knight.svg',
  '{}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r1-vehicle-v1: Celestial Swan Coach (عربة البجعة السماوية)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000401'::uuid, 'gc-r1-vehicle-v1', 'vehicle', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000401'::uuid,
  1,
  'Celestial Swan Coach',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Celestial Swan Coach). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r1-coach.png","mime":"image/png","width":480,"height":480,"bytes":25587,"sha256":"e5c8907ccbf36c6ee9f7890100ce255bc32b8880da55af5a53b10122705a751b"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000401'::uuid, 1, 'vehicle')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r1-vehicle-v1',
  '11110001-7401-4a01-9c01-000000000401'::uuid,
  1,
  'vehicle',
  'vehicle',
  'Celestial Swan Coach',
  'عربة البجعة السماوية',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  910,
  'rose',
  '/accessories/grand-championship/gc-r1-coach.svg',
  '{"motion":"royal_glide","accent":"#f472b6","blend_mode":"screen"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r1-frame-v1: Sovereign Rose Tiara (إطار تاج النجم المتوّج)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000402'::uuid, 'gc-r1-frame-v1', 'profile-frame', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000402'::uuid,
  1,
  'Sovereign Rose Tiara',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Sovereign Rose Tiara). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r1-tiara.png","mime":"image/png","width":480,"height":480,"bytes":59284,"sha256":"d4984bfbfeb2f7601e79f2f21899b12fb20253408043a0698909ae7e5f547d5f"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000402'::uuid, 1, 'frame')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r1-frame-v1',
  '11110001-7401-4a01-9c01-000000000402'::uuid,
  1,
  'frame',
  'avatar_frame',
  'Sovereign Rose Tiara',
  'إطار تاج النجم المتوّج',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  911,
  'rose',
  '/accessories/grand-championship/gc-r1-tiara.svg',
  '{"frame_style":"classic_minimal"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r1-badge-v1: Sovereign Star (نجم فامو المتوّج)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000403'::uuid, 'gc-r1-badge-v1', 'badge', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000403'::uuid,
  1,
  'Sovereign Star',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Sovereign Star). Never purchasable.',
  ARRAY['profile','chat','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r1-sovereign.png","mime":"image/png","width":480,"height":480,"bytes":48370,"sha256":"a539c17a72056a411c8df8264e6a744e31afcd2d561745739ddaf6ece71d4a79"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000403'::uuid, 1, 'badge')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r1-badge-v1',
  '11110001-7401-4a01-9c01-000000000403'::uuid,
  1,
  'badge',
  'badge',
  'Sovereign Star',
  'نجم فامو المتوّج',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  912,
  'rose',
  '/accessories/grand-championship/gc-r1-sovereign.svg',
  '{}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r2-vehicle-v1: Amethyst Astral Pegasus (بيغاسوس الجمشت السماوي)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000501'::uuid, 'gc-r2-vehicle-v1', 'vehicle', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000501'::uuid,
  1,
  'Amethyst Astral Pegasus',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Amethyst Astral Pegasus). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r2-pegasus.png","mime":"image/png","width":480,"height":480,"bytes":20077,"sha256":"38c3af08dbfdda4a810ffbd62a96da5c0b88f73878159476c8514b423bc72feb"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000501'::uuid, 1, 'vehicle')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r2-vehicle-v1',
  '11110001-7401-4a01-9c01-000000000501'::uuid,
  1,
  'vehicle',
  'vehicle',
  'Amethyst Astral Pegasus',
  'بيغاسوس الجمشت السماوي',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  913,
  'violet',
  '/accessories/grand-championship/gc-r2-pegasus.svg',
  '{"motion":"cyber_warp","accent":"#a855f7","blend_mode":"screen"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r2-frame-v1: Amethyst Crystal Prism (إطار بلورة الجمشت)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000502'::uuid, 'gc-r2-frame-v1', 'profile-frame', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000502'::uuid,
  1,
  'Amethyst Crystal Prism',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Amethyst Crystal Prism). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r2-prism.png","mime":"image/png","width":480,"height":480,"bytes":53922,"sha256":"e18b9bd046b06e594b23a9a16474aba44f97c1343d8e6b6eecf1492d05fcb13a"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000502'::uuid, 1, 'frame')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r2-frame-v1',
  '11110001-7401-4a01-9c01-000000000502'::uuid,
  1,
  'frame',
  'avatar_frame',
  'Amethyst Crystal Prism',
  'إطار بلورة الجمشت',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  914,
  'violet',
  '/accessories/grand-championship/gc-r2-prism.svg',
  '{"frame_style":"classic_minimal"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r2-badge-v1: Radiant Icon (أيقونة الأسبوع)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000503'::uuid, 'gc-r2-badge-v1', 'badge', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000503'::uuid,
  1,
  'Radiant Icon',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Radiant Icon). Never purchasable.',
  ARRAY['profile','chat','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r2-icon.png","mime":"image/png","width":480,"height":480,"bytes":45588,"sha256":"62c367828859ed3d1440932ddc077dd18b870272184ca456e4f2c43cc6e9b463"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000503'::uuid, 1, 'badge')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r2-badge-v1',
  '11110001-7401-4a01-9c01-000000000503'::uuid,
  1,
  'badge',
  'badge',
  'Radiant Icon',
  'أيقونة الأسبوع',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  915,
  'violet',
  '/accessories/grand-championship/gc-r2-icon.svg',
  '{}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r3-vehicle-v1: Emerald Mirage Yacht (يخت سراب الزمرد)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000601'::uuid, 'gc-r3-vehicle-v1', 'vehicle', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000601'::uuid,
  1,
  'Emerald Mirage Yacht',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Emerald Mirage Yacht). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r3-yacht.png","mime":"image/png","width":480,"height":480,"bytes":19497,"sha256":"4d5c7780a206a39a17d085bbf9539c9ef63481026be910ea65751ab281ba7a93"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000601'::uuid, 1, 'vehicle')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r3-vehicle-v1',
  '11110001-7401-4a01-9c01-000000000601'::uuid,
  1,
  'vehicle',
  'vehicle',
  'Emerald Mirage Yacht',
  'يخت سراب الزمرد',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  916,
  'emerald',
  '/accessories/grand-championship/gc-r3-yacht.svg',
  '{"motion":"ocean_wave","accent":"#10b981","blend_mode":"screen"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r3-frame-v1: Emerald Laurel Aura (إطار غار الزمرد)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000602'::uuid, 'gc-r3-frame-v1', 'profile-frame', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000602'::uuid,
  1,
  'Emerald Laurel Aura',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Emerald Laurel Aura). Never purchasable.',
  ARRAY['profile','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r3-laurel.png","mime":"image/png","width":480,"height":480,"bytes":56426,"sha256":"5701a44458b7db862c7dceba4c4c864b29e1aa1e4f96b14feeb270e45ebf116b"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000602'::uuid, 1, 'frame')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r3-frame-v1',
  '11110001-7401-4a01-9c01-000000000602'::uuid,
  1,
  'frame',
  'avatar_frame',
  'Emerald Laurel Aura',
  'إطار غار الزمرد',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  917,
  'emerald',
  '/accessories/grand-championship/gc-r3-laurel.svg',
  '{"frame_style":"classic_minimal"}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- gc-r3-badge-v1: Rising Luminary (نجم الصعود)
INSERT INTO famo_private.virtual_items (id, code, family, gift_id, status)
VALUES ('11110001-7401-4a01-9c01-000000000603'::uuid, 'gc-r3-badge-v1', 'badge', NULL, 'active')
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_private.virtual_item_revisions (
  item_id, revision, display_name, description, surfaces, availability,
  presentation, interaction, asset_manifest, source_rights
)
VALUES (
  '11110001-7401-4a01-9c01-000000000603'::uuid,
  1,
  'Rising Luminary',
  'Exclusive Grand All-Gifts Championship 1-of-1 reward (Rising Luminary). Never purchasable.',
  ARRAY['profile','chat','voice-room','inventory']::text[],
  ARRAY['reward-only','competition-only','never-purchasable']::text[],
  'static',
  'single',
  '{"schemaVersion":1,"assets":[{"id":"thumbnail","role":"thumbnail","variant":"universal","uri":"/accessories/grand-championship/gc-r3-luminary.png","mime":"image/png","width":480,"height":480,"bytes":47434,"sha256":"0c809242821f1a9d6d786c7dcec712fc5207172f50fa6ff86b01df863d7ed4b2"}]}'::jsonb,
  'Original FAMO Grand Championship artwork created for the platform; source SVG & PNG retained in repository.'
)
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO famo_private.cosmetic_slots (item_id, revision, slot)
VALUES ('11110001-7401-4a01-9c01-000000000603'::uuid, 1, 'badge')
ON CONFLICT (item_id, revision) DO NOTHING;

INSERT INTO public.store_catalog_items (
  item_code, virtual_item_id, revision, slot, subtype, name_en, name_ar,
  acquisition_mode, price_coins, price_usd, min_vip_tier, is_active, sort_order,
  tone, image_url, style_meta
)
VALUES (
  'gc-r3-badge-v1',
  '11110001-7401-4a01-9c01-000000000603'::uuid,
  1,
  'badge',
  'badge',
  'Rising Luminary',
  'نجم الصعود',
  'reward',
  NULL,
  NULL,
  NULL,
  true,
  918,
  'emerald',
  '/accessories/grand-championship/gc-r3-luminary.svg',
  '{}'::jsonb
)
ON CONFLICT (item_code) DO UPDATE SET
  virtual_item_id = EXCLUDED.virtual_item_id,
  slot = EXCLUDED.slot,
  subtype = EXCLUDED.subtype,
  name_en = EXCLUDED.name_en,
  name_ar = EXCLUDED.name_ar,
  acquisition_mode = 'reward',
  price_coins = NULL,
  price_usd = NULL,
  min_vip_tier = NULL,
  is_active = true,
  sort_order = EXCLUDED.sort_order,
  tone = EXCLUDED.tone,
  image_url = EXCLUDED.image_url,
  style_meta = EXCLUDED.style_meta,
  updated_at = now();

-- =====================================================================
-- 7. Seed Grand All-Gifts Weekly Championship Series, Defaults & Cycles
-- =====================================================================
INSERT INTO famo_competitions.series (id, code, competition_type, title, timezone, week_day, start_local)
VALUES (
  'c06f87f7-fcc7-4565-91b3-353b22674263'::uuid,
  'weekly_all_gifts',
  'weekly_all_gifts',
  'Grand All-Gifts Championship',
  'Europe/Oslo',
  1,
  '00:00:00'
)
ON CONFLICT (code) DO NOTHING;

INSERT INTO famo_competitions.weekly_defaults (series_id, revision, configuration, launch_enabled)
VALUES (
  'c06f87f7-fcc7-4565-91b3-353b22674263'::uuid,
  1,
  '{"title":"Grand All-Gifts Championship","banner":{"image_url":"","alt":""},"eligibility_text":"All paid gifts sent or received across Famo count automatically by total coin value. Free gifts are excluded. Top 3 Senders & Top 3 Receivers win exclusive 1-of-1 championship Vehicle, Frame & Badge sets for 7 days.","leaderboard_display_limit":50,"reward_tiers":[{"mode":"sender","rank_from":1,"rank_to":1,"rewards":[{"kind":"vehicle","item_id":"11110001-7401-4a01-9c01-000000000101","revision":1,"duration_days":7},{"kind":"profile_frame","item_id":"11110001-7401-4a01-9c01-000000000102","revision":1,"duration_days":7},{"kind":"title_badge","item_id":"11110001-7401-4a01-9c01-000000000103","revision":1,"duration_days":7}]},{"mode":"sender","rank_from":2,"rank_to":2,"rewards":[{"kind":"vehicle","item_id":"11110001-7401-4a01-9c01-000000000201","revision":1,"duration_days":7},{"kind":"profile_frame","item_id":"11110001-7401-4a01-9c01-000000000202","revision":1,"duration_days":7},{"kind":"title_badge","item_id":"11110001-7401-4a01-9c01-000000000203","revision":1,"duration_days":7}]},{"mode":"sender","rank_from":3,"rank_to":3,"rewards":[{"kind":"vehicle","item_id":"11110001-7401-4a01-9c01-000000000301","revision":1,"duration_days":7},{"kind":"profile_frame","item_id":"11110001-7401-4a01-9c01-000000000302","revision":1,"duration_days":7},{"kind":"title_badge","item_id":"11110001-7401-4a01-9c01-000000000303","revision":1,"duration_days":7}]},{"mode":"receiver","rank_from":1,"rank_to":1,"rewards":[{"kind":"vehicle","item_id":"11110001-7401-4a01-9c01-000000000401","revision":1,"duration_days":7},{"kind":"profile_frame","item_id":"11110001-7401-4a01-9c01-000000000402","revision":1,"duration_days":7},{"kind":"title_badge","item_id":"11110001-7401-4a01-9c01-000000000403","revision":1,"duration_days":7}]},{"mode":"receiver","rank_from":2,"rank_to":2,"rewards":[{"kind":"vehicle","item_id":"11110001-7401-4a01-9c01-000000000501","revision":1,"duration_days":7},{"kind":"profile_frame","item_id":"11110001-7401-4a01-9c01-000000000502","revision":1,"duration_days":7},{"kind":"title_badge","item_id":"11110001-7401-4a01-9c01-000000000503","revision":1,"duration_days":7}]},{"mode":"receiver","rank_from":3,"rank_to":3,"rewards":[{"kind":"vehicle","item_id":"11110001-7401-4a01-9c01-000000000601","revision":1,"duration_days":7},{"kind":"profile_frame","item_id":"11110001-7401-4a01-9c01-000000000602","revision":1,"duration_days":7},{"kind":"title_badge","item_id":"11110001-7401-4a01-9c01-000000000603","revision":1,"duration_days":7}]}]}'::jsonb,
  true
)
ON CONFLICT (series_id) DO UPDATE SET
  configuration = EXCLUDED.configuration,
  launch_enabled = true,
  revision = GREATEST(famo_competitions.weekly_defaults.revision, 1),
  updated_at = clock_timestamp();

-- Launch current active cycle & next 4 weeks automatically
SELECT famo_competitions.automation_tick();

-- Backfill paid gifts already accepted in the current active Grand All-Gifts week window
INSERT INTO famo_competitions.accepted_gift_entries (
  competition_id, source_kind, source_id, group_id, gift_id, sender_id, recipient_id, quantity, coin_value, accepted_at
)
SELECT
  c.id,
  u.source_kind,
  u.source_id,
  u.group_id,
  u.gift_id,
  u.sender_id,
  u.recipient_id,
  u.quantity,
  COALESCE(g.cost, 0)::bigint * u.quantity::bigint,
  gr.accepted_at
FROM famo_competitions.cycles c
JOIN famo_competitions.series s ON s.id = c.series_id
JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
JOIN famo_gift_acceptance.groups gr ON gr.accepted_at IS NOT NULL
JOIN famo_gift_acceptance.units u ON u.group_id = gr.id
JOIN public.gift_catalog g ON g.id = u.gift_id
WHERE s.code = 'weekly_all_gifts'
  AND c.state = 'active'
  AND c.cancellation_reason IS NULL
  AND w.closed_at IS NULL
  AND COALESCE(g.cost, 0) > 0
  AND famo_competitions.acceptance_in_window(c.starts_at, c.ends_at, gr.accepted_at)
ON CONFLICT (competition_id, source_kind, source_id) DO NOTHING;

COMMIT;
