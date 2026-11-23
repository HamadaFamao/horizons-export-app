-- ============================================================================
-- Phase 11: Competitions & Championships Production Launch,
--           Automated Weekly Rotation (< 1000 Coins General Gifts),
--           Auto-Freeze & Auto-Settlement (pg_cron),
--           Official Winner System Messages & Profile Achievements
-- ============================================================================

-- 1. Production Tables & Indexes
CREATE TABLE IF NOT EXISTS famo_competitions.official_publications (
  competition_id uuid PRIMARY KEY REFERENCES famo_competitions.cycles(id) ON DELETE CASCADE,
  actor_id uuid NULL,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  coins_budget bigint NOT NULL DEFAULT 0 CHECK (coins_budget >= 0),
  auto_published boolean NOT NULL DEFAULT false,
  auto_settle boolean NOT NULL DEFAULT true,
  context jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS famo_competitions.cycle_settlements (
  competition_id uuid PRIMARY KEY REFERENCES famo_competitions.cycles(id) ON DELETE CASCADE,
  settled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id uuid NULL,
  mode text NOT NULL CHECK (mode IN ('auto', 'manual')),
  winner_count integer NOT NULL DEFAULT 0,
  grant_count integer NOT NULL DEFAULT 0,
  coins_granted bigint NOT NULL DEFAULT 0,
  coins_budget bigint NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS famo_competitions.official_awards (
  grant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES famo_competitions.cycles(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('sender', 'receiver')),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL REFERENCES famo_competitions.reward_tiers(id),
  reward_ordinal integer NOT NULL CHECK (reward_ordinal > 0),
  rank bigint NOT NULL CHECK (rank > 0),
  score bigint NOT NULL CHECK (score > 0),
  reward jsonb NOT NULL,
  context jsonb NOT NULL,
  receipt jsonb NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (competition_id, mode, user_id, rule_id, reward_ordinal)
);

CREATE INDEX IF NOT EXISTS official_awards_competition_idx
  ON famo_competitions.official_awards (competition_id, mode, rank);

CREATE TABLE IF NOT EXISTS famo_competitions.achievement_awards_log (
  competition_id uuid NOT NULL REFERENCES famo_competitions.cycles(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('sender', 'receiver')),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rank integer NOT NULL CHECK (rank > 0),
  score bigint NOT NULL CHECK (score > 0),
  rewards jsonb NOT NULL DEFAULT '[]'::jsonb,
  cycle_title text NOT NULL,
  cycle_date date NULL,
  gift_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  awarded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (competition_id, mode, user_id)
);

CREATE INDEX IF NOT EXISTS achievement_awards_log_user_idx
  ON famo_competitions.achievement_awards_log (user_id, awarded_at DESC);

CREATE TABLE IF NOT EXISTS public.user_championship_achievements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  series_code text NOT NULL,
  competition_type text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('sender', 'receiver')),
  achievement_key text NOT NULL,
  title_en text NOT NULL,
  title_ar text NOT NULL,
  win_count integer NOT NULL DEFAULT 1 CHECK (win_count > 0),
  best_rank integer NOT NULL CHECK (best_rank > 0),
  gold_count integer NOT NULL DEFAULT 0 CHECK (gold_count >= 0),
  silver_count integer NOT NULL DEFAULT 0 CHECK (silver_count >= 0),
  bronze_count integer NOT NULL DEFAULT 0 CHECK (bronze_count >= 0),
  top10_count integer NOT NULL DEFAULT 0 CHECK (top10_count >= 0),
  last_competition_id uuid NULL REFERENCES famo_competitions.cycles(id),
  last_cycle_title text NULL,
  last_gift_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_rank integer NULL,
  last_score bigint NULL,
  first_won_at timestamptz NOT NULL DEFAULT now(),
  last_won_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, achievement_key)
);

CREATE INDEX IF NOT EXISTS user_championship_achievements_user_idx
  ON public.user_championship_achievements (user_id, win_count DESC, best_rank ASC);

ALTER TABLE public.user_championship_achievements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own championship achievements" ON public.user_championship_achievements;
CREATE POLICY "Users can view their own championship achievements"
  ON public.user_championship_achievements
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE INSERT, UPDATE, DELETE ON public.user_championship_achievements FROM anon, authenticated;
GRANT SELECT ON public.user_championship_achievements TO authenticated;

CREATE TABLE IF NOT EXISTS famo_competitions.automation_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ran_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  activated_count integer NOT NULL DEFAULT 0,
  settled_count integer NOT NULL DEFAULT 0,
  created_count integer NOT NULL DEFAULT 0,
  published_count integer NOT NULL DEFAULT 0,
  error_text text NULL
);

-- Keep history immutable on official settlement tables
DROP TRIGGER IF EXISTS official_publications_immutable ON famo_competitions.official_publications;
CREATE TRIGGER official_publications_immutable
  BEFORE UPDATE OR DELETE ON famo_competitions.official_publications
  FOR EACH ROW EXECUTE FUNCTION famo_competitions.deny_history_change();

DROP TRIGGER IF EXISTS cycle_settlements_immutable ON famo_competitions.cycle_settlements;
CREATE TRIGGER cycle_settlements_immutable
  BEFORE UPDATE OR DELETE ON famo_competitions.cycle_settlements
  FOR EACH ROW EXECUTE FUNCTION famo_competitions.deny_history_change();

DROP TRIGGER IF EXISTS official_awards_immutable ON famo_competitions.official_awards;
CREATE TRIGGER official_awards_immutable
  BEFORE UPDATE OR DELETE ON famo_competitions.official_awards
  FOR EACH ROW EXECUTE FUNCTION famo_competitions.deny_history_change();

DROP TRIGGER IF EXISTS achievement_awards_log_immutable ON famo_competitions.achievement_awards_log;
CREATE TRIGGER achievement_awards_log_immutable
  BEFORE UPDATE OR DELETE ON famo_competitions.achievement_awards_log
  FOR EACH ROW EXECUTE FUNCTION famo_competitions.deny_history_change();

-- 2. Upgrade Guard Triggers for Official Production Lifecycle
CREATE OR REPLACE FUNCTION famo_competitions.guard_cycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = new.timezone) THEN
    RAISE EXCEPTION 'competition_timezone_invalid';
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

CREATE OR REPLACE FUNCTION famo_competitions.guard_weekly_calendar()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_auto boolean := false;
BEGIN
  IF new.is_trial THEN
    IF new.timezone <> 'Europe/Oslo'
       OR new.ends_at IS DISTINCT FROM (new.cycle_date + 7 + time '00:00') AT TIME ZONE 'Europe/Oslo'
       OR new.starts_at < (new.cycle_date + time '00:00') AT TIME ZONE 'Europe/Oslo' THEN
      RAISE EXCEPTION 'competition_trial_calendar_invalid';
    END IF;
    IF tg_op = 'UPDATE' AND new.defaults_revision IS DISTINCT FROM old.defaults_revision THEN
      RAISE EXCEPTION 'competition_defaults_origin_immutable';
    END IF;
    RETURN new;
  END IF;

  IF EXISTS (SELECT 1 FROM famo_competitions.weekly_defaults WHERE series_id = new.series_id) THEN
    IF new.timezone <> 'Europe/Oslo'
       OR extract(isodow FROM new.cycle_date) <> 1
       OR new.starts_at IS DISTINCT FROM (new.cycle_date + time '00:00') AT TIME ZONE 'Europe/Oslo'
       OR new.ends_at IS DISTINCT FROM (new.cycle_date + 7 + time '00:00') AT TIME ZONE 'Europe/Oslo' THEN
      RAISE EXCEPTION 'competition_oslo_week_required';
    END IF;

    IF tg_op = 'UPDATE' AND old.state = 'draft' AND new.state IN ('scheduled', 'active') THEN
      SELECT COALESCE(op.auto_published, false) INTO v_auto
      FROM famo_competitions.official_publications op
      WHERE op.competition_id = new.id;

      IF v_auto AND NOT COALESCE((SELECT launch_enabled FROM famo_competitions.weekly_defaults WHERE series_id = new.series_id), false) THEN
        RAISE EXCEPTION 'competition_launch_paused';
      END IF;
    END IF;

    IF tg_op = 'UPDATE' AND new.defaults_revision IS DISTINCT FROM old.defaults_revision THEN
      RAISE EXCEPTION 'competition_defaults_origin_immutable';
    END IF;
  END IF;

  RETURN new;
END
$function$;

-- 3. Fix gift_snapshot cost, cycle title formatting, and catalog reward availability
CREATE OR REPLACE FUNCTION famo_competitions.create_cycle_before_defaults(
  p_series uuid,
  p_cycle_date date,
  p_override bigint DEFAULT NULL::bigint
)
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
    IF p_override IS NOT NULL AND p_override <> existing.featured_gift_id THEN
      RAISE EXCEPTION 'competition_cycle_request_conflict';
    END IF;
    RETURN existing.id;
  END IF;

  first_at := (p_cycle_date + s.start_local) AT TIME ZONE s.timezone;
  last_at := (p_cycle_date + 7 + s.start_local) AT TIME ZONE s.timezone;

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

CREATE OR REPLACE FUNCTION famo_competitions.create_cycle(
  p_series uuid,
  p_cycle_date date,
  p_override bigint DEFAULT NULL::bigint
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  settings famo_competitions.weekly_defaults;
  cid uuid;
  existed boolean;
  base_title text;
BEGIN
  PERFORM 1 FROM famo_competitions.series WHERE id = p_series FOR UPDATE;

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
    base_title := COALESCE(nullif(btrim(settings.configuration->>'title'), ''), 'Weekly Gift Championship');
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

CREATE OR REPLACE FUNCTION famo_competition_admin.reward_catalog()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id,
    'code', i.code,
    'family', i.family,
    'revision', r.revision,
    'kind', CASE i.family
      WHEN 'chat-bubble' THEN 'accessory'
      WHEN 'profile-frame' THEN 'profile_frame'
      WHEN 'badge' THEN 'title_badge'
      WHEN 'title' THEN 'title_badge'
      ELSE i.family
    END,
    'name', r.display_name,
    'image_url', (
      SELECT a->>'uri'
      FROM jsonb_array_elements(r.asset_manifest->'assets') a
      WHERE a->>'role' = 'thumbnail'
        AND a->>'mime' IN ('image/png', 'image/webp', 'image/jpeg')
      LIMIT 1
    ),
    'acquisition', CASE
      WHEN 'reward-only' = ANY(r.availability) THEN 'reward'
      WHEN 'vip' = ANY(r.availability) THEN 'vip'
      WHEN 'general' = ANY(r.availability) THEN 'coins'
      ELSE null
    END,
    'grant_available', EXISTS (
      SELECT 1 FROM famo_private.cosmetic_slots s
      WHERE s.item_id = i.id AND s.revision = r.revision
    )
  ) ORDER BY i.code), '[]'::jsonb)
  FROM famo_private.virtual_items i
  JOIN LATERAL (
    SELECT v.* FROM famo_private.virtual_item_revisions v
    WHERE v.item_id = i.id
    ORDER BY revision DESC
    LIMIT 1
  ) r ON true
  WHERE i.status = 'active'
    AND i.family IN ('vehicle', 'accessory', 'profile-frame', 'badge', 'title', 'chat-bubble')
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.save(p_series uuid, p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  d jsonb := p_input->'draft';
  prior famo_competitions.cycles;
  g public.gift_catalog;
  next_pool jsonb;
  old_pool jsonb;
  t jsonb;
  ids uuid[];
  used uuid[] := '{}';
  tier_id uuid;
  tiers jsonb := '[]';
BEGIN
  IF d->>'state' IS DISTINCT FROM 'draft'
     OR d->>'competition_type' IS DISTINCT FROM 'weekly_gift'
     OR jsonb_typeof(d->'title') IS DISTINCT FROM 'string'
     OR length(btrim(d->>'title')) NOT BETWEEN 1 AND 160
     OR jsonb_typeof(d->'eligibility_text') IS DISTINCT FROM 'string'
     OR coalesce(d->>'timezone', '') = ''
     OR coalesce(d->>'starts_at', '') !~ '^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$'
     OR coalesce(d->>'ends_at', '') !~ '^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:\d{2})$'
     OR (d->>'starts_at')::timestamptz >= (d->>'ends_at')::timestamptz
     OR coalesce(d->>'leaderboard_display_limit', '') !~ '^\d+$'
     OR (d->>'leaderboard_display_limit')::integer NOT BETWEEN 50 AND 200
     OR coalesce(d->>'featured_gift_id', '') !~ '^\d+$'
     OR (d->>'featured_gift_id')::bigint < 1
     OR (d->>'gift_override_id' IS NOT NULL AND d->>'gift_override_id' <> d->>'featured_gift_id')
     OR jsonb_typeof(d->'banner') IS DISTINCT FROM 'object'
     OR coalesce(d->'banner'->>'image_url', '') ~ '[[:space:]\\]'
     OR (coalesce(d->'banner'->>'image_url', '') <> '' AND d->'banner'->>'image_url' !~ '^(https://[^/@]+(/|$)|/[^/])')
     OR jsonb_typeof(d->'reward_tiers') IS DISTINCT FROM 'array'
     OR jsonb_typeof(d->'gift_pool') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'expectedPool') IS DISTINCT FROM 'array'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^\d+$'
     OR (p_input->>'expectedRevision')::integer NOT BETWEEN 1 AND 2147483646 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(d->'reward_tiers') > 20000 OR jsonb_array_length(d->'gift_pool') > 10000 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  FOR t IN SELECT value FROM jsonb_array_elements(d->'gift_pool') UNION ALL SELECT value FROM jsonb_array_elements(p_input->'expectedPool') LOOP
    IF coalesce(t->>'gift_id', '') !~ '^\d+$'
       OR (t->>'gift_id')::bigint NOT BETWEEN 1 AND 9007199254740991
       OR jsonb_typeof(t->'enabled') IS DISTINCT FROM 'boolean'
       OR coalesce(t->>'rotation_order', '') !~ '^-?\d+$'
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

  PERFORM 1 FROM famo_competitions.series WHERE id = p_series FOR UPDATE;
  IF NOT found THEN RAISE NO_DATA_FOUND; END IF;

  SELECT * INTO STRICT prior FROM famo_competitions.cycles WHERE series_id = p_series AND id = (d->>'id')::uuid FOR UPDATE;
  IF prior.state <> 'draft' THEN RAISE EXCEPTION 'competition_config_frozen'; END IF;
  IF prior.revision <> (p_input->>'expectedRevision')::integer THEN
    RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = '40001';
  END IF;
  IF d->>'series_id' IS DISTINCT FROM p_series::text OR d->>'cycle_date' IS DISTINCT FROM prior.cycle_date::text THEN
    RAISE EXCEPTION 'competition_cycle_identity_immutable';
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

  SELECT array_agg(id) INTO ids FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  FOR t IN SELECT value FROM jsonb_array_elements(d->'reward_tiers') LOOP
    IF coalesce(t->>'mode', '') NOT IN ('sender', 'receiver')
       OR coalesce(t->>'rank_from', '') !~ '^\d+$'
       OR coalesce(t->>'rank_to', '') !~ '^\d+$'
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
      featured_gift_id = g.id,
      gift_snapshot = jsonb_build_object(
        'id', g.id,
        'name_en', g.name_en,
        'name_ar', COALESCE(g.name_ar, g.name_en),
        'icon_url', g.icon_url,
        'cost', g.cost
      ),
      banner = jsonb_build_object(
        'image_url', coalesce(d->'banner'->>'image_url', ''),
        'alt', coalesce(d->'banner'->>'alt', '')
      ),
      eligibility_text = d->>'eligibility_text',
      leaderboard_display_limit = (d->>'leaderboard_display_limit')::integer
  WHERE id = prior.id;

  DELETE FROM famo_competitions.gift_pool WHERE series_id = p_series;
  INSERT INTO famo_competitions.gift_pool
  SELECT p_series, p.gift_id, p.enabled, p.rotation_order
  FROM jsonb_to_recordset(next_pool) p(gift_id bigint, enabled boolean, rotation_order integer);

  DELETE FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
  SELECT t.id, prior.id, t.mode, t.rank_from, t.rank_to, t.rewards
  FROM jsonb_to_recordset(tiers) t(id uuid, mode text, rank_from integer, rank_to integer, rewards jsonb)
  ORDER BY t.mode, t.rank_from;

  RETURN jsonb_build_object('draft', famo_competition_admin.cycle(p_series, prior.id) || jsonb_build_object('gift_pool', next_pool));
END
$function$;

-- 4. Cosmetic Grant Internal (Safe for both Admin & pg_cron) + Vehicle fix in Trial Stop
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

REVOKE ALL ON FUNCTION famo_private.grant_competition_cosmetic_internal(jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_private.grant_competition_cosmetic(p_context jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  PERFORM famo_competition_admin.require_settings_access();
  IF NOT coalesce(public.is_admin(auth.uid()), false) THEN
    RAISE EXCEPTION 'cosmetic_grant_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN famo_private.grant_competition_cosmetic_internal(p_context);
END
$function$;

-- Also patch competition_trial_stop to support 'vehicle' alongside accessory/profile_frame/title_badge
CREATE OR REPLACE FUNCTION public.competition_trial_stop(p_input jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '3s'
AS $function$
DECLARE
  cid uuid;
  rid uuid;
  decision text;
  actor uuid;
  sid uuid;
  closed timestamptz;
  budget bigint;
  maximum bigint;
  spent bigint := 0;
  c famo_competitions.cycles;
  prior famo_competitions.trial_stops;
  r record;
  p public.profiles;
  after_p public.profiles;
  gid uuid;
  ctx jsonb;
  receipt jsonb;
  before_coins integer;
  after_coins integer;
  amount integer;
  effective integer;
  event_id bigint;
  grants_count integer := 0;
  winners integer := 0;
  summary jsonb;
BEGIN
  PERFORM famo_competition_admin.require_settings_access();
  actor := auth.uid();
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object'
     OR octet_length(p_input::text) > 2048
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'requestId', 'expectedRevision', 'decision')) THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  cid := (p_input->>'competitionId')::uuid;
  rid := (p_input->>'requestId')::uuid;
  decision := p_input->>'decision';

  IF cid IS NULL OR rid IS NULL OR decision IS NULL OR decision NOT IN ('award', 'cancel')
     OR coalesce(p_input->>'expectedRevision', '') !~ '^[0-9]{1,9}$' THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF decision = 'award' AND NOT coalesce(public.is_admin(actor), false) THEN
    RAISE EXCEPTION 'competition_awards_require_authorized_admin' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO STRICT sid FROM famo_competitions.series WHERE code = 'weekly_gift' FOR UPDATE;
  SELECT * INTO prior FROM famo_competitions.trial_stops WHERE competition_id = cid OR request_id = rid;
  IF found THEN
    IF prior.competition_id <> cid OR prior.request_id <> rid OR prior.actor_id <> actor OR prior.request_context IS DISTINCT FROM p_input THEN
      RAISE EXCEPTION 'competition_stop_decision_conflict' USING ERRCODE = 'PT409';
    END IF;
    INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;
    RETURN jsonb_build_object('available', true, 'user_id', actor, 'competition_id', cid, 'decision', prior.decision, 'summary', prior.summary, 'replayed', true);
  END IF;

  PERFORM pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(cid));
  SELECT * INTO c FROM famo_competitions.cycles WHERE id = cid AND series_id = sid AND is_trial FOR UPDATE;
  IF NOT found THEN RAISE EXCEPTION 'competition_trial_not_found' USING ERRCODE = 'PT404'; END IF;
  IF c.revision <> (p_input->>'expectedRevision')::integer THEN RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = 'PT409'; END IF;
  IF c.state NOT IN ('active', 'scheduled', 'settlement_pending') THEN RAISE EXCEPTION 'competition_state_invalid' USING ERRCODE = 'PT409'; END IF;
  IF EXISTS (SELECT 1 FROM famo_competitions.acceptance_windows WHERE competition_id = cid AND closed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'competition_already_closed' USING ERRCODE = 'PT409';
  END IF;

  closed := clock_timestamp();
  IF decision = 'award' THEN
    PERFORM famo_competitions.require_staff_policy();
    PERFORM 1 FROM public.profiles p0 WHERE p0.id IN (
      SELECT sender_id FROM famo_competitions.accepted_gift_entries WHERE competition_id = cid
      UNION SELECT recipient_id FROM famo_competitions.accepted_gift_entries WHERE competition_id = cid
    ) ORDER BY p0.id FOR UPDATE;
    INSERT INTO famo_competitions.accepted_results
    SELECT cid, 'sender', x.* FROM famo_competitions.accepted_ranking(cid, 'sender') x
    UNION ALL SELECT cid, 'receiver', x.* FROM famo_competitions.accepted_ranking(cid, 'receiver') x;
  END IF;

  UPDATE famo_competitions.acceptance_windows SET closed_at = closed WHERE competition_id = cid;

  IF decision = 'award' THEN
    SELECT coins_budget INTO STRICT budget FROM famo_competitions.trial_publications WHERE competition_id = cid;
    SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
      INTO maximum
    FROM famo_competitions.reward_tiers t
    CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
    WHERE t.competition_id = cid AND x->>'kind' = 'coins';
    IF budget <> maximum THEN RAISE EXCEPTION 'competition_reward_budget_conflict'; END IF;

    FOR r IN
      SELECT a.mode, a.user_id, a.rule_id, a.rank, a.score, a.last_accepted_at, n.ordinal::integer ordinal, n.reward
      FROM famo_competitions.accepted_results a
      JOIN famo_competitions.reward_tiers t ON t.id = a.rule_id AND t.competition_id = a.competition_id AND t.mode = a.mode
      CROSS JOIN LATERAL jsonb_array_elements(t.rewards) WITH ORDINALITY n(reward, ordinal)
      WHERE a.competition_id = cid
      ORDER BY a.user_id, a.mode, n.ordinal
    LOOP
      IF NOT staff_fairness_lab.non_level_competitive_eligible(r.user_id, r.last_accepted_at) THEN
        RAISE EXCEPTION 'competition_reward_recipient_ineligible' USING ERRCODE = '42501';
      END IF;
      SELECT * INTO STRICT p FROM public.profiles WHERE id = r.user_id FOR UPDATE;
      PERFORM 1 FROM auth.users WHERE id = r.user_id AND deleted_at IS NULL FOR SHARE;
      IF NOT found THEN RAISE EXCEPTION 'competition_reward_recipient_unavailable'; END IF;

      gid := gen_random_uuid();
      ctx := jsonb_build_object(
        'competition_id', cid, 'mode', r.mode, 'user_id', r.user_id, 'rule_id', r.rule_id,
        'reward_ordinal', r.ordinal, 'rank', r.rank::text, 'score', r.score::text,
        'closed_at', closed, 'reward', r.reward, 'contract_version', 'gift_acceptance_v1'
      );

      IF r.reward->>'kind' = 'coins' THEN
        amount := (r.reward->>'amount')::integer;
        IF amount <= 0 OR spent + amount > budget THEN RAISE EXCEPTION 'competition_reward_budget_exhausted'; END IF;
        PERFORM public.ensure_wallet(r.user_id);
        SELECT coins INTO STRICT before_coins FROM public.wallets WHERE user_id = r.user_id FOR UPDATE;
        PERFORM public.add_reward(r.user_id, amount, 0, 'competition_reward', jsonb_build_object('competition_id', cid, 'grant_id', gid, 'coins', amount, 'funding', 'system_promotional'));
        SELECT coins INTO STRICT after_coins FROM public.wallets WHERE user_id = r.user_id;
        IF after_coins::bigint <> before_coins::bigint + amount THEN RAISE EXCEPTION 'competition_reward_coins_postcondition_failed'; END IF;
        INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
        VALUES (r.user_id, 'competition_reward', amount, 'Weekly Gift Championship reward', jsonb_build_object('competition_id', cid, 'grant_id', gid, 'funding', 'system_promotional', 'actor_id', actor))
        RETURNING id INTO event_id;
        spent := spent + amount;
        receipt := jsonb_build_object('kind', 'coins', 'coins', amount, 'before_coins', before_coins, 'after_coins', after_coins, 'wallet_event_id', event_id::text);
      ELSIF r.reward->>'kind' = 'vip' THEN
        IF (p.vip_until IS NOT NULL AND NOT isfinite(p.vip_until))
           OR (coalesce(p.is_vip, false) AND (p.vip_number IS NULL OR p.vip_number NOT BETWEEN 1 AND 4 OR p.vip_until IS NULL))
           OR (NOT coalesce(p.is_vip, false) AND p.vip_until > transaction_timestamp()) THEN
          RAISE EXCEPTION 'competition_reward_entitlement_inconsistent';
        END IF;
        effective := (r.reward->>'tier')::integer;
        IF p.is_vip AND p.vip_until > transaction_timestamp() THEN effective := greatest(p.vip_number, effective); END IF;
        PERFORM public.activate_vip_plan(r.user_id, effective, (r.reward->>'days')::integer);
        SELECT * INTO STRICT after_p FROM public.profiles WHERE id = r.user_id;
        IF after_p.vip_number <> effective OR NOT after_p.is_vip OR after_p.vip_until IS NULL OR after_p.vip_until < p.vip_until THEN
          RAISE EXCEPTION 'competition_reward_vip_postcondition_failed';
        END IF;
        receipt := jsonb_build_object('kind', 'vip', 'effective_tier', effective, 'before_expiry', p.vip_until, 'after_expiry', after_p.vip_until);
      ELSIF r.reward->>'kind' IN ('accessory', 'profile_frame', 'title_badge', 'vehicle') THEN
        receipt := famo_private.grant_competition_cosmetic(ctx);
      ELSE
        RAISE EXCEPTION 'competition_reward_adapter_unavailable';
      END IF;

      INSERT INTO famo_competitions.trial_awards(grant_id, competition_id, mode, user_id, rule_id, reward_ordinal, context, receipt)
      VALUES (gid, cid, r.mode, r.user_id, r.rule_id, r.ordinal, ctx, receipt || jsonb_build_object('actor_id', actor, 'granted_at', clock_timestamp()));
      grants_count := grants_count + 1;
    END LOOP;

    SELECT count(*) INTO winners FROM famo_competitions.accepted_results WHERE competition_id = cid AND rule_id IS NOT NULL;
  END IF;

  summary := jsonb_build_object(
    'grant_count', grants_count,
    'winner_count', winners,
    'coins_granted', spent::text,
    'coins_budget', coalesce(budget, 0)::text,
    'rewards_granted', decision = 'award',
    'stopped_at', closed,
    'completed_at', CASE WHEN decision = 'award' THEN clock_timestamp() ELSE NULL END
  );

  INSERT INTO famo_competitions.trial_stops(competition_id, request_id, actor_id, decision, request_context, stopped_at, summary)
  VALUES (cid, rid, actor, decision, p_input, closed, summary);

  IF decision = 'cancel' THEN
    UPDATE famo_competitions.cycles SET state = 'cancelled', cancellation_reason = 'trial_cancelled_without_rewards' WHERE id = cid;
  ELSE
    IF c.state <> 'settlement_pending' THEN UPDATE famo_competitions.cycles SET state = 'settlement_pending' WHERE id = cid; END IF;
    UPDATE famo_competitions.cycles SET state = 'settled' WHERE id = cid;
  END IF;

  PERFORM famo_competition_admin.require_settings_access(true);
  IF decision = 'award' AND NOT coalesce(public.is_admin(actor), false) THEN
    RAISE EXCEPTION 'competition_awards_require_authorized_admin' USING ERRCODE = '42501';
  END IF;

  INSERT INTO famo_competition_admin.settings_commit_checks DEFAULT VALUES;
  RETURN jsonb_build_object('available', true, 'user_id', actor, 'competition_id', cid, 'decision', decision, 'summary', summary, 'replayed', false);
EXCEPTION
  WHEN serialization_failure OR deadlock_detected OR lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

-- 5. Official Achievements & Winner System Notifications Helpers
CREATE OR REPLACE FUNCTION famo_competitions.record_winner_achievement_internal(
  p_competition_id uuid,
  p_mode text,
  p_user_id uuid,
  p_rank integer,
  p_score bigint,
  p_rewards jsonb
)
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
  IF p_mode = 'sender' THEN
    v_title_en := 'Weekly Gift Champion · Top Senders';
    v_title_ar := 'بطل الهدايا الأسبوعية · المُرسلون';
  ELSE
    v_title_en := 'Weekly Gift Champion · Top Receivers';
    v_title_ar := 'بطل الهدايا الأسبوعية · المُستقبلون';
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

REVOKE ALL ON FUNCTION famo_competitions.record_winner_achievement_internal(uuid, text, uuid, integer, bigint, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_competitions.format_rewards_summary(p_rewards jsonb)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  v_item jsonb;
  v_parts text[] := ARRAY[]::text[];
  v_name text;
BEGIN
  FOR v_item IN SELECT value FROM jsonb_array_elements(COALESCE(p_rewards, '[]'::jsonb)) LOOP
    IF v_item->>'kind' = 'coins' THEN
      v_parts := array_append(v_parts, to_char((v_item->>'amount')::bigint, 'FM999,999,999') || ' Coins');
    ELSIF v_item->>'kind' = 'vip' THEN
      v_parts := array_append(v_parts, 'VIP ' || (v_item->>'tier') || ' (' || (v_item->>'days') || 'd)');
    ELSE
      SELECT r.display_name INTO v_name
      FROM famo_private.virtual_item_revisions r
      WHERE r.item_id = (v_item->>'item_id')::uuid
        AND r.revision = (v_item->>'revision')::integer
      LIMIT 1;
      v_parts := array_append(
        v_parts,
        COALESCE(v_name, v_item->>'kind') ||
        CASE WHEN v_item ? 'duration_days' THEN ' (' || (v_item->>'duration_days') || 'd)' ELSE '' END
      );
    END IF;
  END LOOP;

  RETURN COALESCE(NULLIF(array_to_string(v_parts, ' + '), ''), 'Championship Honor');
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.notify_winner_internal(
  p_competition_id uuid,
  p_mode text,
  p_user_id uuid,
  p_rank integer,
  p_score bigint,
  p_rewards jsonb,
  p_actor_id uuid DEFAULT NULL::uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_summary text;
  v_body text;
BEGIN
  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_competition_id;
  v_summary := famo_competitions.format_rewards_summary(p_rewards);
  v_body := format(
    'Congratulations! You placed #%s (%s) in "%s" (%s). Rewards credited: %s.',
    p_rank,
    p_mode,
    v_cycle.title,
    COALESCE(to_char(v_cycle.cycle_date, 'YYYY-MM-DD'), to_char(v_cycle.ends_at, 'YYYY-MM-DD')),
    v_summary
  );

  PERFORM famo_private.send_official_system_notification(
    p_actor_id,
    p_user_id,
    'achievement',
    'competition',
    'Championship Reward Awarded',
    v_body
  );
END
$function$;

REVOKE ALL ON FUNCTION famo_competitions.notify_winner_internal(uuid, text, uuid, integer, bigint, jsonb, uuid) FROM PUBLIC, anon, authenticated;

-- 6. Official Publication, Settlement, and Full Automation Tick
CREATE OR REPLACE FUNCTION famo_competitions.publish_cycle_internal(
  p_cycle_id uuid,
  p_actor uuid DEFAULT NULL::uuid,
  p_auto boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_gift public.gift_catalog;
  v_budget bigint := 0;
  v_tiers jsonb;
  v_now timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT found THEN
    RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
  END IF;
  IF v_cycle.is_trial THEN
    RAISE EXCEPTION 'competition_trial_not_official';
  END IF;
  IF v_cycle.state <> 'draft' THEN
    RETURN jsonb_build_object('competition_id', v_cycle.id, 'state', v_cycle.state, 'replayed', true);
  END IF;

  SELECT * INTO v_gift FROM public.gift_catalog WHERE id = v_cycle.featured_gift_id AND is_active;
  IF NOT found THEN
    RAISE EXCEPTION 'competition_gift_inactive';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM famo_competitions.reward_tiers WHERE competition_id = v_cycle.id) THEN
    RAISE EXCEPTION 'competition_rewards_incomplete';
  END IF;

  -- Ensure gift_snapshot includes live cost & localized names while cycle is still in draft
  UPDATE famo_competitions.cycles
  SET gift_snapshot = jsonb_build_object(
    'id', v_gift.id,
    'name_en', v_gift.name_en,
    'name_ar', COALESCE(v_gift.name_ar, v_gift.name_en),
    'icon_url', v_gift.icon_url,
    'cost', v_gift.cost
  )
  WHERE id = v_cycle.id;

  SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
    INTO v_budget
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
  WHERE t.competition_id = v_cycle.id AND x->>'kind' = 'coins';

  SELECT coalesce(jsonb_agg(jsonb_build_object('mode', t.mode, 'rank_from', t.rank_from, 'rank_to', t.rank_to, 'rewards', t.rewards) ORDER BY t.mode, t.rank_from), '[]'::jsonb)
    INTO v_tiers
  FROM famo_competitions.reward_tiers t WHERE t.competition_id = v_cycle.id;

  INSERT INTO famo_competitions.official_publications(
    competition_id, actor_id, coins_budget, auto_published, auto_settle, context
  )
  VALUES (
    v_cycle.id, p_actor, v_budget, COALESCE(p_auto, false), true,
    jsonb_build_object('tiers', v_tiers, 'gift_id', v_gift.id, 'gift_cost', v_gift.cost)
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

REVOKE ALL ON FUNCTION famo_competitions.publish_cycle_internal(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_competitions.settle_cycle_internal(
  p_cycle_id uuid,
  p_actor uuid DEFAULT NULL::uuid,
  p_mode text DEFAULT 'auto'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_prior famo_competitions.cycle_settlements;
  v_window famo_competitions.acceptance_windows;
  v_closed timestamptz;
  v_budget bigint := 0;
  v_spent bigint := 0;
  v_grants_count integer := 0;
  v_winners_count integer := 0;
  v_r record;
  v_w record;
  v_p public.profiles;
  v_after_p public.profiles;
  v_gid uuid;
  v_ctx jsonb;
  v_receipt jsonb;
  v_before_coins integer;
  v_after_coins integer;
  v_amount integer;
  v_effective integer;
  v_days integer;
  v_event_id bigint;
  v_existing_award famo_competitions.official_awards;
  v_ach_inserted boolean;
  v_summary jsonb;
BEGIN
  IF p_mode NOT IN ('auto', 'manual') THEN
    RAISE EXCEPTION 'competition_settlement_mode_invalid';
  END IF;

  PERFORM pg_advisory_xact_lock(famo_competitions.acceptance_lock_key(p_cycle_id));

  SELECT * INTO v_prior FROM famo_competitions.cycle_settlements WHERE competition_id = p_cycle_id;
  IF found THEN
    RETURN jsonb_build_object(
      'competition_id', p_cycle_id,
      'settled_at', v_prior.settled_at,
      'winner_count', v_prior.winner_count,
      'grant_count', v_prior.grant_count,
      'coins_granted', v_prior.coins_granted,
      'summary', v_prior.summary,
      'replayed', true
    );
  END IF;

  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT found THEN
    RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
  END IF;
  IF v_cycle.is_trial THEN
    RAISE EXCEPTION 'competition_use_trial_stop';
  END IF;
  IF v_cycle.state NOT IN ('scheduled', 'active', 'settlement_pending') THEN
    RAISE EXCEPTION 'competition_state_invalid';
  END IF;
  IF p_mode = 'auto' AND clock_timestamp() < v_cycle.ends_at THEN
    RAISE EXCEPTION 'competition_not_ended';
  END IF;

  PERFORM famo_competitions.require_staff_policy();

  INSERT INTO famo_competitions.acceptance_windows(competition_id)
  VALUES (p_cycle_id)
  ON CONFLICT (competition_id) DO NOTHING;

  SELECT * INTO STRICT v_window FROM famo_competitions.acceptance_windows WHERE competition_id = p_cycle_id FOR UPDATE;

  IF v_window.closed_at IS NULL THEN
    PERFORM 1 FROM public.profiles p0
    WHERE p0.id IN (
      SELECT sender_id FROM famo_competitions.accepted_gift_entries WHERE competition_id = p_cycle_id
      UNION
      SELECT recipient_id FROM famo_competitions.accepted_gift_entries WHERE competition_id = p_cycle_id
    )
    ORDER BY p0.id
    FOR UPDATE;

    INSERT INTO famo_competitions.accepted_results
    SELECT p_cycle_id, 'sender', x.* FROM famo_competitions.accepted_ranking(p_cycle_id, 'sender') x
    UNION ALL
    SELECT p_cycle_id, 'receiver', x.* FROM famo_competitions.accepted_ranking(p_cycle_id, 'receiver') x
    ON CONFLICT (competition_id, mode, user_id) DO NOTHING;

    v_closed := clock_timestamp();
    UPDATE famo_competitions.acceptance_windows SET closed_at = v_closed WHERE competition_id = p_cycle_id;
  ELSE
    v_closed := v_window.closed_at;
  END IF;

  SELECT COALESCE((
    SELECT op.coins_budget FROM famo_competitions.official_publications op WHERE op.competition_id = p_cycle_id
  ), (
    SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
    FROM famo_competitions.reward_tiers t
    CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
    WHERE t.competition_id = p_cycle_id AND x->>'kind' = 'coins'
  ), 0) INTO v_budget;

  FOR v_r IN
    SELECT a.mode, a.user_id, a.rule_id, a.rank, a.score, a.last_accepted_at, n.ordinal::integer AS ordinal, n.reward
    FROM famo_competitions.accepted_results a
    JOIN famo_competitions.reward_tiers t
      ON t.id = a.rule_id AND t.competition_id = a.competition_id AND t.mode = a.mode
    CROSS JOIN LATERAL jsonb_array_elements(t.rewards) WITH ORDINALITY n(reward, ordinal)
    WHERE a.competition_id = p_cycle_id
      AND a.rule_id IS NOT NULL
    ORDER BY a.user_id, a.mode, n.ordinal
  LOOP
    SELECT * INTO v_existing_award
    FROM famo_competitions.official_awards oa
    WHERE oa.competition_id = p_cycle_id
      AND oa.mode = v_r.mode
      AND oa.user_id = v_r.user_id
      AND oa.rule_id = v_r.rule_id
      AND oa.reward_ordinal = v_r.ordinal;

    IF found THEN
      v_grants_count := v_grants_count + 1;
      IF v_r.reward->>'kind' = 'coins' THEN
        v_spent := v_spent + (v_r.reward->>'amount')::integer;
      END IF;
      CONTINUE;
    END IF;

    IF NOT staff_fairness_lab.non_level_competitive_eligible(v_r.user_id, v_r.last_accepted_at) THEN
      CONTINUE;
    END IF;

    SELECT * INTO v_p FROM public.profiles WHERE id = v_r.user_id FOR UPDATE;
    IF NOT found THEN CONTINUE; END IF;
    PERFORM 1 FROM auth.users WHERE id = v_r.user_id AND deleted_at IS NULL FOR SHARE;
    IF NOT found THEN CONTINUE; END IF;

    v_gid := gen_random_uuid();
    v_ctx := jsonb_build_object(
      'competition_id', p_cycle_id,
      'mode', v_r.mode,
      'user_id', v_r.user_id,
      'rule_id', v_r.rule_id,
      'reward_ordinal', v_r.ordinal,
      'rank', v_r.rank::text,
      'score', v_r.score::text,
      'closed_at', v_closed,
      'reward', v_r.reward,
      'contract_version', 'gift_acceptance_v1'
    );

    IF v_r.reward->>'kind' = 'coins' THEN
      v_amount := (v_r.reward->>'amount')::integer;
      IF v_amount <= 0 OR v_spent + v_amount > v_budget THEN
        RAISE EXCEPTION 'competition_reward_budget_exhausted';
      END IF;
      PERFORM public.ensure_wallet(v_r.user_id);
      SELECT coins INTO STRICT v_before_coins FROM public.wallets WHERE user_id = v_r.user_id FOR UPDATE;
      PERFORM public.add_reward(
        v_r.user_id,
        v_amount,
        0,
        'competition_reward',
        jsonb_build_object(
          'competition_id', p_cycle_id,
          'grant_id', v_gid,
          'coins', v_amount,
          'mode', v_r.mode,
          'rank', v_r.rank,
          'funding', 'system_promotional'
        )
      );
      SELECT coins INTO STRICT v_after_coins FROM public.wallets WHERE user_id = v_r.user_id;
      IF v_after_coins::bigint <> v_before_coins::bigint + v_amount THEN
        RAISE EXCEPTION 'competition_reward_coins_postcondition_failed';
      END IF;

      INSERT INTO public.wallet_events(user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_r.user_id,
        'competition_reward',
        v_amount,
        v_cycle.title || ' reward (#' || v_r.rank || ' ' || v_r.mode || ')',
        jsonb_build_object(
          'competition_id', p_cycle_id,
          'grant_id', v_gid,
          'mode', v_r.mode,
          'rank', v_r.rank,
          'funding', 'system_promotional',
          'actor_id', p_actor,
          'settlement_mode', p_mode
        )
      )
      RETURNING id INTO v_event_id;

      v_spent := v_spent + v_amount;
      v_receipt := jsonb_build_object(
        'kind', 'coins',
        'coins', v_amount,
        'before_coins', v_before_coins,
        'after_coins', v_after_coins,
        'wallet_event_id', v_event_id::text
      );
    ELSIF v_r.reward->>'kind' = 'vip' THEN
      v_days := (v_r.reward->>'days')::integer;
      v_effective := (v_r.reward->>'tier')::integer;
      IF v_p.is_vip AND v_p.vip_until IS NOT NULL AND v_p.vip_until > clock_timestamp() THEN
        v_effective := greatest(coalesce(v_p.vip_number, 1), v_effective);
      END IF;

      UPDATE public.profiles
      SET is_vip = true,
          plan = 'vip',
          vip_number = v_effective,
          vip_until = (CASE WHEN is_vip = true AND vip_until > clock_timestamp() THEN vip_until ELSE clock_timestamp() END)
                      + make_interval(days => v_days)
      WHERE id = v_r.user_id
      RETURNING * INTO STRICT v_after_p;

      IF v_after_p.vip_number <> v_effective OR NOT v_after_p.is_vip OR v_after_p.vip_until IS NULL THEN
        RAISE EXCEPTION 'competition_reward_vip_postcondition_failed';
      END IF;

      v_receipt := jsonb_build_object(
        'kind', 'vip',
        'effective_tier', v_effective,
        'days', v_days,
        'before_expiry', v_p.vip_until,
        'after_expiry', v_after_p.vip_until
      );
    ELSIF v_r.reward->>'kind' IN ('accessory', 'profile_frame', 'title_badge', 'vehicle') THEN
      v_receipt := famo_private.grant_competition_cosmetic_internal(v_ctx);
    ELSE
      RAISE EXCEPTION 'competition_reward_adapter_unavailable';
    END IF;

    INSERT INTO famo_competitions.official_awards(
      grant_id, competition_id, mode, user_id, rule_id, reward_ordinal,
      rank, score, reward, context, receipt, granted_at
    )
    VALUES (
      v_gid, p_cycle_id, v_r.mode, v_r.user_id, v_r.rule_id, v_r.ordinal,
      v_r.rank, v_r.score, v_r.reward, v_ctx,
      v_receipt || jsonb_build_object('actor_id', p_actor, 'settlement_mode', p_mode),
      clock_timestamp()
    );
    v_grants_count := v_grants_count + 1;
  END LOOP;

  -- Record achievements & send official winner system messages once per winning user+mode
  FOR v_w IN
    SELECT a.mode, a.user_id, a.rank::integer AS rank, a.score, t.rewards
    FROM famo_competitions.accepted_results a
    JOIN famo_competitions.reward_tiers t
      ON t.id = a.rule_id AND t.competition_id = a.competition_id AND t.mode = a.mode
    WHERE a.competition_id = p_cycle_id
      AND a.rule_id IS NOT NULL
      AND staff_fairness_lab.non_level_competitive_eligible(a.user_id, a.last_accepted_at)
    ORDER BY a.mode, a.rank
  LOOP
    v_winners_count := v_winners_count + 1;
    v_ach_inserted := famo_competitions.record_winner_achievement_internal(
      p_cycle_id, v_w.mode, v_w.user_id, v_w.rank, v_w.score, v_w.rewards
    );
    IF v_ach_inserted THEN
      PERFORM famo_competitions.notify_winner_internal(
        p_cycle_id, v_w.mode, v_w.user_id, v_w.rank, v_w.score, v_w.rewards, p_actor
      );
    END IF;
  END LOOP;

  v_summary := jsonb_build_object(
    'grant_count', v_grants_count,
    'winner_count', v_winners_count,
    'coins_granted', v_spent::text,
    'coins_budget', v_budget::text,
    'rewards_granted', true,
    'closed_at', v_closed,
    'completed_at', clock_timestamp(),
    'mode', p_mode
  );

  INSERT INTO famo_competitions.cycle_settlements(
    competition_id, settled_at, actor_id, mode, winner_count, grant_count, coins_granted, coins_budget, summary
  )
  VALUES (
    p_cycle_id, clock_timestamp(), p_actor, p_mode, v_winners_count, v_grants_count, v_spent, v_budget, v_summary
  );

  IF v_cycle.state <> 'settlement_pending' THEN
    UPDATE famo_competitions.cycles SET state = 'settlement_pending' WHERE id = p_cycle_id;
  END IF;
  UPDATE famo_competitions.cycles SET state = 'settled' WHERE id = p_cycle_id;

  RETURN jsonb_build_object(
    'competition_id', p_cycle_id,
    'settled_at', clock_timestamp(),
    'winner_count', v_winners_count,
    'grant_count', v_grants_count,
    'coins_granted', v_spent,
    'summary', v_summary,
    'replayed', false
  );
END
$function$;

REVOKE ALL ON FUNCTION famo_competitions.settle_cycle_internal(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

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

  -- Phase C: Auto-create & auto-publish upcoming Monday cycles (current + next 4 weeks) when launch_enabled = true
  SELECT * INTO v_series FROM famo_competitions.series WHERE code = 'weekly_gift';
  IF found THEN
    SELECT * INTO v_defaults FROM famo_competitions.weekly_defaults WHERE series_id = v_series.id;
    IF found AND COALESCE(v_defaults.launch_enabled, false) = true AND v_defaults.configuration IS NOT NULL THEN
      v_monday := date_trunc('week', v_now AT TIME ZONE 'Europe/Oslo')::date;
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
            v_errors := array_append(v_errors, 'create(' || v_target_monday::text || '): ' || SQLERRM);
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
            v_errors := array_append(v_errors, 'publish(' || v_existing.id::text || '): ' || SQLERRM);
          END;
        END IF;
      END LOOP;
    END IF;
  END IF;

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

REVOKE ALL ON FUNCTION famo_competitions.automation_tick() FROM PUBLIC, anon, authenticated;

-- 7. Upgrade Public Read Functions (Official + Trial Cycles, Real Reward Catalog, Hall of Fame)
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
    'gift_snapshot', c.gift_snapshot || CASE
      WHEN (c.gift_snapshot ? 'cost') THEN '{}'::jsonb
      ELSE jsonb_build_object('cost', g.cost)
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
  JOIN public.gift_catalog g ON g.id = c.featured_gift_id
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

CREATE OR REPLACE FUNCTION famo_competitions.accepted_leaderboard(p_id uuid, p_mode text, p_viewer uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  c famo_competitions.cycles;
  closed timestamptz;
  v_granted boolean := false;
  v_effective_state text;
  answer jsonb;
BEGIN
  IF p_mode NOT IN ('sender', 'receiver') OR p_mode IS NULL THEN
    RAISE EXCEPTION 'competition_mode_invalid';
  END IF;

  SELECT * INTO STRICT c FROM famo_competitions.cycles WHERE id = p_id;
  SELECT closed_at INTO STRICT closed FROM famo_competitions.acceptance_windows WHERE competition_id = p_id;

  v_effective_state := CASE
    WHEN c.state = 'active' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
    WHEN c.state = 'scheduled' AND c.starts_at <= statement_timestamp() AND c.ends_at > statement_timestamp() THEN 'active'
    WHEN c.state = 'scheduled' AND c.ends_at <= statement_timestamp() THEN 'settlement_pending'
    ELSE c.state
  END;

  v_granted := (
    c.state IN ('settled', 'archived')
    AND c.cancellation_reason IS NULL
    AND closed IS NOT NULL
    AND (
      EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c.id)
      OR EXISTS (SELECT 1 FROM famo_competitions.trial_stops ts WHERE ts.competition_id = c.id AND ts.decision = 'award')
    )
  );

  WITH ranked AS MATERIALIZED (
    SELECT * FROM famo_competitions.accepted_ranking(p_id, p_mode) WHERE closed IS NULL
    UNION ALL
    SELECT user_id, score, rank, last_accepted_at, rule_id
    FROM famo_competitions.accepted_results
    WHERE competition_id = p_id AND mode = p_mode AND closed IS NOT NULL
  )
  SELECT jsonb_build_object(
    'contract_version', 'gift_acceptance_v1',
    'server_time', statement_timestamp(),
    'state', v_effective_state,
    'mode', p_mode,
    'final', closed IS NOT NULL,
    'rewards_granted', v_granted,
    'closed_at', closed,
    'leaderboard_display_limit', c.leaderboard_display_limit,
    'winning_positions', coalesce((SELECT sum(rank_to - rank_from + 1) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = p_mode), 0),
    'last_winning_rank', coalesce((SELECT max(rank_to) FROM famo_competitions.reward_tiers WHERE competition_id = c.id AND mode = p_mode), 0),
    'rows', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY rank) FROM ranked r WHERE rank <= c.leaderboard_display_limit), '[]'::jsonb),
    'my_entry', (SELECT to_jsonb(r) FROM ranked r WHERE user_id = p_viewer),
    'winner_tiers', coalesce((SELECT jsonb_agg(to_jsonb(t) ORDER BY rank_from) FROM famo_competitions.reward_tiers t WHERE competition_id = p_id AND mode = p_mode), '[]'::jsonb)
  ) INTO answer;

  RETURN answer;
END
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
      'competitions', coalesce(jsonb_agg(x.value ORDER BY x.sort_bucket, x.sort_at), '[]'::jsonb),
      'reward_catalog', v_catalog
    )
    INTO result
    FROM (
      SELECT
        famo_competitions.public_cycle(c.id) AS value,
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
    ) x
    WHERE x.value IS NOT NULL;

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
              'title', c.title,
              'cycle_date', c.cycle_date,
              'starts_at', c.starts_at,
              'ends_at', c.ends_at,
              'gift_snapshot', c.gift_snapshot,
              'settled_at', cs.settled_at,
              'winners_count', cs.winner_count,
              'sender_podium', coalesce((
                SELECT jsonb_agg(jsonb_build_object(
                  'user_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.id ELSE NULL END,
                  'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.profile_id ELSE NULL END,
                  'display_name', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.name ELSE NULL END,
                  'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.avatar_url ELSE NULL END,
                  'visible', famo_competitions.is_public_winner_visible(p.id, actor),
                  'rank', a.rank,
                  'score', a.score::text
                ) ORDER BY a.rank)
                FROM famo_competitions.accepted_results a
                JOIN public.profiles p ON p.id = a.user_id
                WHERE a.competition_id = c.id AND a.mode = 'sender' AND a.rank <= 3
              ), '[]'::jsonb),
              'receiver_podium', coalesce((
                SELECT jsonb_agg(jsonb_build_object(
                  'user_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.id ELSE NULL END,
                  'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.profile_id ELSE NULL END,
                  'display_name', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.name ELSE NULL END,
                  'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(p.id, actor) THEN p.avatar_url ELSE NULL END,
                  'visible', famo_competitions.is_public_winner_visible(p.id, actor),
                  'rank', a.rank,
                  'score', a.score::text
                ) ORDER BY a.rank)
                FROM famo_competitions.accepted_results a
                JOIN public.profiles p ON p.id = a.user_id
                WHERE a.competition_id = c.id AND a.mode = 'receiver' AND a.rank <= 3
              ), '[]'::jsonb)
            ) AS entry
          FROM famo_competitions.cycles c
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

-- Helper for Hall of Fame public visibility (respects famo_identity.visibility & blocks)
CREATE OR REPLACE FUNCTION famo_competitions.is_public_winner_visible(p_target uuid, p_viewer uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    LEFT JOIN famo_identity.visibility v ON v.user_id = p.id
    WHERE p.id = p_target
      AND NOT COALESCE(p.is_blocked, false)
      AND COALESCE(v.display, 'full') = 'full'
      AND (
        p_viewer = p.id
        OR COALESCE(v.audience, 'everyone') = 'everyone'
      )
      AND (
        p_viewer IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker = p_viewer AND b.blocked = p.id)
             OR (b.blocker = p.id AND b.blocked = p_viewer)
        )
      )
  )
$function$;

-- Re-create public_cycle? No, notice hall_of_fame calls is_public_winner_visible created right after it (PL/pgSQL resolves at runtime, and we can grant nothing to public on it).
REVOKE ALL ON FUNCTION famo_competitions.is_public_winner_visible(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- 8. Public RPC for Profile Achievements (Own & Visitor Profiles)
CREATE OR REPLACE FUNCTION public.get_user_championship_achievements(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_viewer uuid := auth.uid();
  v_blocked boolean := false;
  v_achievements jsonb := '[]'::jsonb;
  v_history jsonb := '[]'::jsonb;
  v_totals jsonb;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object(
      'visible', false,
      'totals', jsonb_build_object('total_wins', 0, 'gold_count', 0, 'silver_count', 0, 'bronze_count', 0, 'top10_count', 0),
      'achievements', '[]'::jsonb,
      'history', '[]'::jsonb
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user_id AND NOT COALESCE(p.is_blocked, false)) THEN
    RETURN jsonb_build_object(
      'visible', false,
      'totals', jsonb_build_object('total_wins', 0, 'gold_count', 0, 'silver_count', 0, 'bronze_count', 0, 'top10_count', 0),
      'achievements', '[]'::jsonb,
      'history', '[]'::jsonb
    );
  END IF;

  IF v_viewer IS NOT NULL AND v_viewer <> p_user_id THEN
    SELECT EXISTS (
      SELECT 1 FROM public.blocks b
      WHERE (b.blocker = v_viewer AND b.blocked = p_user_id)
         OR (b.blocker = p_user_id AND b.blocked = v_viewer)
    ) INTO v_blocked;

    IF v_blocked THEN
      RETURN jsonb_build_object(
        'visible', false,
        'totals', jsonb_build_object('total_wins', 0, 'gold_count', 0, 'silver_count', 0, 'bronze_count', 0, 'top10_count', 0),
        'achievements', '[]'::jsonb,
        'history', '[]'::jsonb
      );
    END IF;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'series_code', a.series_code,
    'competition_type', a.competition_type,
    'mode', a.mode,
    'achievement_key', a.achievement_key,
    'title_en', a.title_en,
    'title_ar', a.title_ar,
    'win_count', a.win_count,
    'best_rank', a.best_rank,
    'gold_count', a.gold_count,
    'silver_count', a.silver_count,
    'bronze_count', a.bronze_count,
    'top10_count', a.top10_count,
    'last_competition_id', a.last_competition_id,
    'last_cycle_title', a.last_cycle_title,
    'last_gift_snapshot', a.last_gift_snapshot,
    'last_rank', a.last_rank,
    'last_score', a.last_score,
    'first_won_at', a.first_won_at,
    'last_won_at', a.last_won_at
  ) ORDER BY a.win_count DESC, a.best_rank ASC, a.last_won_at DESC), '[]'::jsonb)
  INTO v_achievements
  FROM public.user_championship_achievements a
  WHERE a.user_id = p_user_id;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'competition_id', l.competition_id,
    'mode', l.mode,
    'rank', l.rank,
    'score', l.score,
    'rewards', l.rewards,
    'cycle_title', l.cycle_title,
    'cycle_date', l.cycle_date,
    'gift_snapshot', l.gift_snapshot,
    'awarded_at', l.awarded_at
  ) ORDER BY l.awarded_at DESC), '[]'::jsonb)
  INTO v_history
  FROM (
    SELECT * FROM famo_competitions.achievement_awards_log
    WHERE user_id = p_user_id
    ORDER BY awarded_at DESC
    LIMIT 24
  ) l;

  SELECT jsonb_build_object(
    'total_wins', coalesce(sum(win_count), 0),
    'gold_count', coalesce(sum(gold_count), 0),
    'silver_count', coalesce(sum(silver_count), 0),
    'bronze_count', coalesce(sum(bronze_count), 0),
    'top10_count', coalesce(sum(top10_count), 0)
  )
  INTO v_totals
  FROM public.user_championship_achievements
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object(
    'visible', true,
    'totals', v_totals,
    'achievements', v_achievements,
    'history', v_history
  );
END
$function$;

GRANT EXECUTE ON FUNCTION public.get_user_championship_achievements(uuid) TO authenticated, anon;

-- 9. Upgrade Admin Settings & New Production Operations RPC
CREATE OR REPLACE FUNCTION public.competition_admin_settings(p_op text, p_input jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '2s'
AS $function$
DECLARE
  sid uuid;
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
     OR p_op NOT IN ('permissions', 'workspace', 'defaults', 'drafts', 'save', 'toggle_launch', 'sync_general_pool')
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

  SELECT id INTO STRICT sid FROM famo_competitions.series WHERE code = 'weekly_gift';

  IF p_op = 'permissions' THEN
    IF p_input <> '{}' THEN RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023'; END IF;
    result := jsonb_build_object(
      'user_id', auth.uid(),
      'session_id', (current_setting('request.jwt.claims')::jsonb)->>'session_id',
      'permissions', v_permissions
    );

  ELSIF p_op = 'workspace' THEN
    IF p_input <> '{}' THEN RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023'; END IF;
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
      'trial_operations_available', true,
      'trial_awards_available', v_admin,
      'official_awards_available', v_admin,
      'weekly_settings', (SELECT to_jsonb(d) - 'updated_by' FROM famo_competitions.weekly_defaults d WHERE d.series_id = s.id),
      'gift_pool', famo_competition_admin.pool(s.id),
      'reward_catalog', famo_competition_admin.reward_catalog(),
      'gift_catalog', coalesce((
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
      ), '[]'::jsonb),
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
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('configuration', 'gift_pool', 'expectedRevision', 'expectedPool')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.save_defaults(auth.uid(), sid, p_input) - 'updated_by';

  ELSIF p_op = 'drafts' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('cycleDate', 'overrideId'))
       OR coalesce(p_input->>'cycleDate', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := famo_competitions.create_cycle(sid, (p_input->>'cycleDate')::date, (p_input->>'overrideId')::bigint);
    result := jsonb_build_object(
      'draft', famo_competition_admin.cycle(sid, cid) || jsonb_build_object('contract_version', 'gift_acceptance_v1', 'gift_pool', famo_competition_admin.pool(sid))
    );

  ELSIF p_op = 'toggle_launch' THEN
    IF jsonb_typeof(p_input->'enabled') IS DISTINCT FROM 'boolean' THEN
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
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('draft', 'expectedRevision', 'expectedPool')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.save(sid, p_input);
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
  sid uuid;
  cid uuid;
  v_cycle famo_competitions.cycles;
  v_pub famo_competitions.official_publications;
  v_settle famo_competitions.cycle_settlements;
  v_win famo_competitions.acceptance_windows;
  v_admin boolean;
  v_max_coins bigint;
  v_accepted_qty bigint;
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
  SELECT id INTO STRICT sid FROM famo_competitions.series WHERE code = 'weekly_gift';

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
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid AND series_id = sid FOR UPDATE;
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
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid AND series_id = sid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF v_cycle.is_trial THEN RAISE EXCEPTION 'competition_use_trial_stop'; END IF;
    IF v_cycle.state NOT IN ('draft', 'scheduled', 'active', 'settlement_pending') THEN
      RAISE EXCEPTION 'competition_state_invalid';
    END IF;
    UPDATE famo_competitions.acceptance_windows SET closed_at = clock_timestamp() WHERE competition_id = cid AND closed_at IS NULL;
    UPDATE famo_competitions.cycles SET state = 'cancelled', cancellation_reason = v_reason WHERE id = cid;
    v_res := jsonb_build_object('competition_id', cid, 'state', 'cancelled');

  ELSIF p_op = 'archive' THEN
    SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid AND series_id = sid FOR UPDATE;
    IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;
    IF v_cycle.state NOT IN ('settled', 'cancelled') THEN
      RAISE EXCEPTION 'competition_state_invalid';
    END IF;
    UPDATE famo_competitions.cycles SET state = 'archived' WHERE id = cid;
    v_res := jsonb_build_object('competition_id', cid, 'state', 'archived');
  END IF;

  -- Build full status response
  SELECT * INTO v_cycle FROM famo_competitions.cycles WHERE id = cid AND series_id = sid;
  IF NOT found THEN RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404'; END IF;

  SELECT * INTO v_pub FROM famo_competitions.official_publications WHERE competition_id = cid;
  SELECT * INTO v_settle FROM famo_competitions.cycle_settlements WHERE competition_id = cid;
  SELECT * INTO v_win FROM famo_competitions.acceptance_windows WHERE competition_id = cid;

  SELECT coalesce(sum((t.rank_to::bigint - t.rank_from + 1) * (x->>'amount')::bigint), 0)
    INTO v_max_coins
  FROM famo_competitions.reward_tiers t
  CROSS JOIN LATERAL jsonb_array_elements(t.rewards) x
  WHERE t.competition_id = cid AND x->>'kind' = 'coins';

  SELECT coalesce(sum(quantity), 0), count(DISTINCT sender_id), count(DISTINCT recipient_id)
    INTO v_accepted_qty, v_unique_senders, v_unique_receivers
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
    'state', v_cycle.state,
    'revision', v_cycle.revision,
    'is_trial', v_cycle.is_trial,
    'starts_at', v_cycle.starts_at,
    'ends_at', v_cycle.ends_at,
    'closed_at', v_win.closed_at,
    'configured_maximum', v_max_coins::text,
    'accepted_gift_quantity', v_accepted_qty::text,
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

GRANT EXECUTE ON FUNCTION public.competition_admin_operations(text, jsonb) TO authenticated;

-- 10. Cleanup Old Stuck Trial & Stale Draft, Populate < 1000 Coins General Gift Pool,
--     Configure Production Weekly Defaults, Activate Automation & Launch Live Cycles!
DO $$
DECLARE
  v_series_id uuid := 'b05f87f7-fcc7-4565-91b3-353b22674262';
  v_trial_id uuid := '0a0226f9-89a7-4c54-ae57-2302b4c82cd5';
  v_stale_draft_id uuid := 'e71aa720-98de-4709-a20d-394ac1366733';
  v_admin_actor uuid := '28e8666b-f7b0-434e-92f6-3106267f4663';
  v_closed_at timestamptz := clock_timestamp();
  v_trial_state text;
  v_draft_state text;
  v_tiers jsonb;
BEGIN
  -- 10A. Cleanly close stuck Ruby Heart trial cycle without rewards
  SELECT state INTO v_trial_state FROM famo_competitions.cycles WHERE id = v_trial_id;
  IF v_trial_state IN ('scheduled', 'active', 'settlement_pending') THEN
    UPDATE famo_competitions.acceptance_windows
    SET closed_at = COALESCE(closed_at, v_closed_at)
    WHERE competition_id = v_trial_id;

    SELECT COALESCE(closed_at, v_closed_at) INTO v_closed_at
    FROM famo_competitions.acceptance_windows
    WHERE competition_id = v_trial_id;

    INSERT INTO famo_competitions.trial_stops(
      competition_id, request_id, actor_id, decision, request_context, stopped_at, summary
    )
    VALUES (
      v_trial_id,
      gen_random_uuid(),
      v_admin_actor,
      'cancel',
      jsonb_build_object('competitionId', v_trial_id, 'decision', 'cancel', 'reason', 'phase11_prelaunch_cleanup'),
      v_closed_at,
      jsonb_build_object(
        'coins_budget', '0',
        'coins_granted', '0',
        'completed_at', NULL,
        'grant_count', 0,
        'rewards_granted', false,
        'stopped_at', v_closed_at,
        'winner_count', 0
      )
    )
    ON CONFLICT (competition_id) DO NOTHING;

    UPDATE famo_competitions.cycles
    SET state = 'cancelled',
        cancellation_reason = 'trial_cancelled_without_rewards'
    WHERE id = v_trial_id;
  END IF;

  -- 10B. Cleanly cancel & archive stale 19 Oct 2026 draft
  SELECT state INTO v_draft_state FROM famo_competitions.cycles WHERE id = v_stale_draft_id;
  IF v_draft_state = 'draft' THEN
    UPDATE famo_competitions.cycles
    SET state = 'cancelled',
        cancellation_reason = 'superseded_prelaunch_draft'
    WHERE id = v_stale_draft_id;
    UPDATE famo_competitions.cycles
    SET state = 'archived'
    WHERE id = v_stale_draft_id;
  ELSIF v_draft_state IN ('cancelled', 'settled') THEN
    UPDATE famo_competitions.cycles
    SET state = 'archived'
    WHERE id = v_stale_draft_id;
  END IF;

  -- 10C. Populate gift_pool with ALL active general gifts under 1000 coins
  DELETE FROM famo_competitions.gift_pool WHERE series_id = v_series_id;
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
      AND g.cost < 1000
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
  SELECT v_series_id, id, true, rot_order::integer
  FROM eligible;

  -- 10D. Update weekly_defaults with balanced, verified reward tiers & enable automatic launch!
  v_tiers := jsonb_build_array(
    jsonb_build_object(
      'mode', 'sender', 'rank_from', 1, 'rank_to', 1,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'coins', 'amount', 10000),
        jsonb_build_object('kind', 'vip', 'tier', 4, 'days', 7),
        jsonb_build_object('kind', 'accessory', 'item_id', '7f29be12-fbdf-44c9-a08b-8b00f29fbed8', 'revision', 1, 'duration_days', 7)
      )
    ),
    jsonb_build_object(
      'mode', 'sender', 'rank_from', 2, 'rank_to', 2,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'coins', 'amount', 7000),
        jsonb_build_object('kind', 'vip', 'tier', 3, 'days', 7),
        jsonb_build_object('kind', 'accessory', 'item_id', 'd07d2391-223d-422e-a3a9-ea12fd6a46fb', 'revision', 1, 'duration_days', 7)
      )
    ),
    jsonb_build_object(
      'mode', 'sender', 'rank_from', 3, 'rank_to', 3,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'coins', 'amount', 4000),
        jsonb_build_object('kind', 'vip', 'tier', 2, 'days', 7),
        jsonb_build_object('kind', 'accessory', 'item_id', '0ea2e1b0-1667-4f72-ad68-00725de9af20', 'revision', 1, 'duration_days', 7)
      )
    ),
    jsonb_build_object(
      'mode', 'sender', 'rank_from', 4, 'rank_to', 10,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'coins', 'amount', 1500),
        jsonb_build_object('kind', 'vip', 'tier', 1, 'days', 7)
      )
    ),
    jsonb_build_object(
      'mode', 'receiver', 'rank_from', 1, 'rank_to', 1,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'vip', 'tier', 4, 'days', 7),
        jsonb_build_object('kind', 'accessory', 'item_id', '9155a104-f8f9-425a-a9da-285fed5a5a1a', 'revision', 1, 'duration_days', 7)
      )
    ),
    jsonb_build_object(
      'mode', 'receiver', 'rank_from', 2, 'rank_to', 2,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'vip', 'tier', 3, 'days', 7),
        jsonb_build_object('kind', 'accessory', 'item_id', 'd26f476d-15f8-4730-a0b7-3276494c8225', 'revision', 1, 'duration_days', 7)
      )
    ),
    jsonb_build_object(
      'mode', 'receiver', 'rank_from', 3, 'rank_to', 3,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'vip', 'tier', 2, 'days', 7)
      )
    ),
    jsonb_build_object(
      'mode', 'receiver', 'rank_from', 4, 'rank_to', 10,
      'rewards', jsonb_build_array(
        jsonb_build_object('kind', 'vip', 'tier', 1, 'days', 7)
      )
    )
  );

  UPDATE famo_competitions.weekly_defaults
  SET revision = revision + 1,
      launch_enabled = true,
      updated_by = v_admin_actor,
      updated_at = clock_timestamp(),
      configuration = jsonb_build_object(
        'title', 'Weekly Gift Championship',
        'banner', jsonb_build_object('image_url', '', 'alt', ''),
        'leaderboard_display_limit', 50,
        'eligibility_text', 'النقاط = عدد هدايا الأسبوع المؤهلة التي قبلها السيرفر بنجاح خلال وقت البطولة. تتجدد الهدية تلقائياً كل اثنين 00:00 بتوقيت أوسلو، ويتم تجميد النتائج وصرف الجوائز وإشعار الفائزين تلقائياً عند انتهاء الدورة. ترتيب المُرسلين والمُستقبلين مستقل، وحسابات Staff لا تشارك. / Score = eligible featured gifts accepted by the server during the cycle. Cycles rotate every Monday 00:00 Europe/Oslo with automated settlement, winner notifications, and profile achievements. Sender and Receiver leaderboards are separate. Staff accounts do not compete.',
        'reward_tiers', v_tiers
      )
  WHERE series_id = v_series_id;
END
$$;

-- 11. Schedule pg_cron Automation Job (Every Minute) & Trigger Initial Tick Now
DO $$
DECLARE
  v_job record;
BEGIN
  FOR v_job IN SELECT jobid FROM cron.job WHERE jobname = 'famo-competitions-automation' LOOP
    PERFORM cron.unschedule(v_job.jobid);
  END LOOP;

  PERFORM cron.schedule(
    'famo-competitions-automation',
    '* * * * *',
    $cron$SET statement_timeout='25s'; SELECT famo_competitions.automation_tick();$cron$
  );
END
$$;

SELECT famo_competitions.automation_tick();
