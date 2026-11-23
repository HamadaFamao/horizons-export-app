-- Phase 11 Fix Pass 2:
-- Part A: Allow Admins to add/edit rewards (including Vehicles & Accessories) on active/scheduled cycles + optional sync to upcoming & defaults.
-- Part B: Competition Alias Mode (custom alternative photo + alias name + strict profile visit block across leaderboard/podium/top-leaders).

-- =====================================================================
-- PART A: Live Cycle & Upcoming Rewards Editing for Competition Admins
-- =====================================================================

CREATE OR REPLACE FUNCTION famo_competitions.guard_tier()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  cid uuid;
  current_state text;
  allow_live text := current_setting('famo.allow_live_reward_edit', true);
BEGIN
  cid := CASE WHEN tg_op = 'DELETE' THEN old.competition_id ELSE new.competition_id END;
  IF tg_op = 'UPDATE' AND (new.id <> old.id OR new.competition_id <> old.competition_id) THEN
    RAISE EXCEPTION 'competition_rule_identity_immutable';
  END IF;

  SELECT state INTO current_state
  FROM famo_competitions.cycles
  WHERE id = cid
  FOR UPDATE;

  IF NOT (
    current_state = 'draft'
    OR (current_state IN ('scheduled', 'active') AND allow_live = '1')
  ) THEN
    RAISE EXCEPTION 'competition_config_frozen';
  END IF;

  IF tg_op <> 'DELETE' AND EXISTS (
    SELECT 1
    FROM famo_competitions.reward_tiers t
    WHERE t.competition_id = cid
      AND t.mode = new.mode
      AND t.id <> new.id
      AND int8range(t.rank_from, t.rank_to::bigint + 1, '[)')
          && int8range(new.rank_from, new.rank_to::bigint + 1, '[)')
  ) THEN
    RAISE EXCEPTION 'competition_reward_tiers_overlap';
  END IF;

  IF tg_op = 'DELETE' THEN
    RETURN old;
  END IF;
  RETURN new;
END
$function$;

CREATE OR REPLACE FUNCTION famo_competition_admin.update_cycle_rewards(
  p_actor uuid,
  p_series uuid,
  p_input jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  cid uuid;
  expected_rev integer;
  apply_all boolean := false;
  prior famo_competitions.cycles;
  raw_tiers jsonb := p_input->'reward_tiers';
  t jsonb;
  ids uuid[];
  used uuid[] := '{}';
  tier_id uuid;
  clean_tiers jsonb := '[]'::jsonb;
  default_tiers jsonb := '[]'::jsonb;
  v_synced_count integer := 0;
  v_sched famo_competitions.cycles;
BEGIN
  IF coalesce(p_input->>'competitionId', '') !~ '^[0-9a-fA-F-]{36}$'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^\d+$'
     OR jsonb_typeof(raw_tiers) IS DISTINCT FROM 'array'
     OR jsonb_array_length(raw_tiers) > 20000 THEN
    RAISE EXCEPTION 'competition_draft_invalid' USING ERRCODE = '22023';
  END IF;

  IF p_input ? 'applyToUpcomingAndDefaults' THEN
    IF jsonb_typeof(p_input->'applyToUpcomingAndDefaults') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    apply_all := (p_input->>'applyToUpcomingAndDefaults')::boolean;
  END IF;

  cid := (p_input->>'competitionId')::uuid;
  expected_rev := (p_input->>'expectedRevision')::integer;

  PERFORM 1 FROM famo_competitions.series WHERE id = p_series FOR UPDATE;
  IF NOT found THEN
    RAISE NO_DATA_FOUND;
  END IF;

  SELECT * INTO STRICT prior
  FROM famo_competitions.cycles
  WHERE series_id = p_series AND id = cid
  FOR UPDATE;

  IF prior.state NOT IN ('draft', 'scheduled', 'active')
     OR prior.cancellation_reason IS NOT NULL
     OR EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = prior.id) THEN
    RAISE EXCEPTION 'competition_config_frozen';
  END IF;

  IF prior.revision <> expected_rev THEN
    RAISE EXCEPTION 'competition_revision_conflict' USING ERRCODE = '40001';
  END IF;

  SELECT array_agg(id) INTO ids
  FROM famo_competitions.reward_tiers
  WHERE competition_id = prior.id;

  FOR t IN SELECT value FROM jsonb_array_elements(raw_tiers) LOOP
    IF coalesce(t->>'mode', '') NOT IN ('sender', 'receiver')
       OR coalesce(t->>'rank_from', '') !~ '^\d+$'
       OR coalesce(t->>'rank_to', '') !~ '^\d+$'
       OR (t->>'rank_from')::integer NOT BETWEEN 1 AND 10000
       OR (t->>'rank_to')::integer NOT BETWEEN (t->>'rank_from')::integer AND 10000
       OR NOT coalesce(famo_competitions.valid_rewards(t->'rewards'), false) THEN
      RAISE EXCEPTION 'competition_reward_invalid' USING ERRCODE = '22023';
    END IF;

    PERFORM famo_competition_admin.validate_catalog(t->'rewards');

    tier_id := CASE
      WHEN coalesce(t->>'id', '') ~ '^[0-9a-fA-F-]{36}$' THEN (t->>'id')::uuid
      ELSE NULL
    END;
    IF tier_id IS NULL OR NOT coalesce(tier_id = ANY(ids), false) THEN
      tier_id := gen_random_uuid();
    END IF;
    IF tier_id = ANY(used) THEN
      RAISE EXCEPTION 'competition_rule_identity_conflict' USING ERRCODE = '22023';
    END IF;
    used := array_append(used, tier_id);

    clean_tiers := clean_tiers || jsonb_build_array(jsonb_build_object(
      'id', tier_id,
      'mode', t->>'mode',
      'rank_from', (t->>'rank_from')::integer,
      'rank_to', (t->>'rank_to')::integer,
      'rewards', t->'rewards'
    ));

    default_tiers := default_tiers || jsonb_build_array(jsonb_build_object(
      'mode', t->>'mode',
      'rank_from', (t->>'rank_from')::integer,
      'rank_to', (t->>'rank_to')::integer,
      'rewards', t->'rewards'
    ));
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(clean_tiers) WITH ORDINALITY a(v, i),
         jsonb_array_elements(clean_tiers) WITH ORDINALITY b(v, i)
    WHERE a.i < b.i
      AND a.v->>'mode' = b.v->>'mode'
      AND int4range((a.v->>'rank_from')::integer, (a.v->>'rank_to')::integer, '[]')
          && int4range((b.v->>'rank_from')::integer, (b.v->>'rank_to')::integer, '[]')
  ) THEN
    RAISE EXCEPTION 'competition_reward_overlap' USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('famo.allow_live_reward_edit', '1', true);

  DELETE FROM famo_competitions.reward_tiers WHERE competition_id = prior.id;
  INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
  SELECT r.id, prior.id, r.mode, r.rank_from, r.rank_to, r.rewards
  FROM jsonb_to_recordset(clean_tiers) r(id uuid, mode text, rank_from integer, rank_to integer, rewards jsonb)
  ORDER BY r.mode, r.rank_from;

  UPDATE famo_competitions.cycles
  SET updated_at = clock_timestamp()
  WHERE id = prior.id;

  IF apply_all THEN
    UPDATE famo_competitions.weekly_defaults
    SET configuration = jsonb_set(coalesce(configuration, '{}'::jsonb), '{reward_tiers}', default_tiers, true),
        revision = revision + 1,
        updated_by = p_actor,
        updated_at = clock_timestamp()
    WHERE series_id = p_series;

    FOR v_sched IN
      SELECT *
      FROM famo_competitions.cycles c2
      WHERE c2.series_id = p_series
        AND c2.id <> prior.id
        AND c2.state = 'scheduled'
        AND c2.cancellation_reason IS NULL
        AND NOT EXISTS (SELECT 1 FROM famo_competitions.cycle_settlements cs WHERE cs.competition_id = c2.id)
      ORDER BY c2.starts_at ASC
      FOR UPDATE
    LOOP
      DELETE FROM famo_competitions.reward_tiers WHERE competition_id = v_sched.id;
      INSERT INTO famo_competitions.reward_tiers(id, competition_id, mode, rank_from, rank_to, rewards)
      SELECT gen_random_uuid(), v_sched.id, r.mode, r.rank_from, r.rank_to, r.rewards
      FROM jsonb_to_recordset(default_tiers) r(mode text, rank_from integer, rank_to integer, rewards jsonb)
      ORDER BY r.mode, r.rank_from;

      UPDATE famo_competitions.cycles
      SET updated_at = clock_timestamp()
      WHERE id = v_sched.id;

      v_synced_count := v_synced_count + 1;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'draft', famo_competition_admin.cycle(p_series, prior.id) || jsonb_build_object(
      'contract_version', 'gift_acceptance_v1',
      'gift_pool', famo_competition_admin.pool(p_series)
    ),
    'synced_upcoming', v_synced_count
  );
END
$function$;

REVOKE ALL ON FUNCTION famo_competition_admin.update_cycle_rewards(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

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
  pool jsonb;
  old_pool jsonb;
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
     OR coalesce(cfg->'banner'->>'image_url', '') ~ '[[:space:]\\]'
     OR (coalesce(cfg->'banner'->>'image_url', '') <> '' AND cfg->'banner'->>'image_url' !~ '^(https://[^/@]+(/|$)|/[^/])')
     OR coalesce(cfg->>'leaderboard_display_limit', '') !~ '^\d+$'
     OR (cfg->>'leaderboard_display_limit')::integer NOT BETWEEN 50 AND 200
     OR jsonb_typeof(cfg->'reward_tiers') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'gift_pool') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_input->'expectedPool') IS DISTINCT FROM 'array'
     OR coalesce(p_input->>'expectedRevision', '') !~ '^\d+$' THEN
    RAISE EXCEPTION 'competition_defaults_invalid' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(cfg->'reward_tiers') > 20000
     OR jsonb_array_length(p_input->'gift_pool') > 10000
     OR jsonb_array_length(p_input->'expectedPool') > 10000 THEN
    RAISE EXCEPTION 'competition_defaults_invalid';
  END IF;

  FOR t IN SELECT value FROM jsonb_array_elements(cfg->'reward_tiers') LOOP
    IF coalesce(t->>'mode', '') NOT IN ('sender', 'receiver')
       OR coalesce(t->>'rank_from', '') !~ '^\d+$'
       OR coalesce(t->>'rank_to', '') !~ '^\d+$'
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

  FOR t IN SELECT value FROM jsonb_array_elements(p_input->'gift_pool') UNION ALL SELECT value FROM jsonb_array_elements(p_input->'expectedPool') LOOP
    IF coalesce(t->>'gift_id', '') !~ '^\d+$'
       OR (t->>'gift_id')::bigint NOT BETWEEN 1 AND 9007199254740991
       OR jsonb_typeof(t->'enabled') IS DISTINCT FROM 'boolean'
       OR coalesce(t->>'rotation_order', '') !~ '^-?\d+$'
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

  SELECT * INTO STRICT s FROM famo_competitions.series WHERE id = p_series FOR UPDATE;
  SELECT * INTO settings FROM famo_competitions.weekly_defaults WHERE series_id = p_series FOR UPDATE;
  IF NOT found THEN
    IF EXISTS (SELECT 1 FROM famo_competitions.cycles WHERE series_id = p_series) THEN
      RAISE EXCEPTION 'competition_existing_calendar_review_required';
    END IF;
    UPDATE famo_competitions.series SET timezone = 'Europe/Oslo', week_day = 1, start_local = '00:00' WHERE id = p_series;
    INSERT INTO famo_competitions.weekly_defaults(series_id) VALUES (p_series) RETURNING * INTO settings;
  END IF;

  IF NOT sync_live AND settings.revision = (p_input->>'expectedRevision')::integer + 1 AND settings.configuration = cfg AND famo_competition_admin.pool(p_series) = pool THEN
    RETURN to_jsonb(settings) || jsonb_build_object('gift_pool', pool);
  END IF;

  IF settings.revision <> (p_input->>'expectedRevision')::integer OR famo_competition_admin.pool(p_series) <> old_pool THEN
    RAISE EXCEPTION 'competition_defaults_conflict' USING ERRCODE = '40001';
  END IF;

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
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('configuration', 'gift_pool', 'expectedRevision', 'expectedPool', 'syncLiveCycles')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.save_defaults(auth.uid(), sid, p_input) - 'updated_by';

  ELSIF p_op = 'update_rewards' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'expectedRevision', 'reward_tiers', 'applyToUpcomingAndDefaults')) THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_competition_admin.update_cycle_rewards(auth.uid(), sid, p_input);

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


-- =====================================================================
-- PART B: Competition Alias Mode (Custom Photo + Alias Name + Profile Visit Block)
-- =====================================================================

ALTER TABLE famo_identity.visibility
  ADD COLUMN IF NOT EXISTS alias_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS alias_name text NULL;

ALTER TABLE famo_identity.visibility
  DROP CONSTRAINT IF EXISTS visibility_alias_name_check;

ALTER TABLE famo_identity.visibility
  ADD CONSTRAINT visibility_alias_name_check CHECK (
    alias_name IS NULL
    OR (
      length(btrim(alias_name)) BETWEEN 2 AND 40
      AND alias_name !~ E'[\\x00-\\x1f\\x7f\\u202a-\\u202e\\u2066-\\u2069]'
    )
  );

CREATE OR REPLACE FUNCTION famo_identity.has_active_alias(p_target uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT p_target IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM famo_identity.visibility v
      WHERE v.user_id = p_target
        AND v.alias_enabled = true
        AND nullif(btrim(v.alias_name), '') IS NOT NULL
        AND length(btrim(v.alias_name)) BETWEEN 2 AND 40
        AND v.alias_name !~ E'[\\x00-\\x1f\\x7f\\u202a-\\u202e\\u2066-\\u2069]'
    )
    AND famo_identity.has_current_private_avatar(p_target);
$function$;

REVOKE ALL ON FUNCTION famo_identity.has_active_alias(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_identity.my_visibility()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := famo_identity.require_viewer();
  result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'audience', v.audience,
    'display', v.display,
    'revision', v.revision,
    'alias_enabled', v.alias_enabled,
    'alias_name', coalesce(v.alias_name, '')
  )
  INTO result
  FROM famo_identity.visibility v
  WHERE v.user_id = actor;

  RETURN jsonb_build_object(
    'scope', 'competition_identity_only',
    'viewer_id', actor,
    'settings', coalesce(
      result,
      '{"audience":"everyone","display":"full","revision":null,"alias_enabled":false,"alias_name":""}'::jsonb
    ),
    'relationship_contract', 'connections_mutual_follows_v1'
  );
END
$function$;

DROP FUNCTION IF EXISTS famo_identity.set_visibility(text, text);

CREATE OR REPLACE FUNCTION famo_identity.set_visibility(
  p_audience text,
  p_display text,
  p_alias_enabled boolean DEFAULT NULL,
  p_alias_name text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := famo_identity.require_viewer();
  v_audience text := coalesce(nullif(p_audience, ''), 'everyone');
  v_display text := coalesce(nullif(p_display, ''), 'full');
  v_alias_enabled boolean := coalesce(p_alias_enabled, false);
  v_alias_name text := nullif(btrim(coalesce(p_alias_name, '')), '');
BEGIN
  IF v_audience NOT IN ('everyone', 'friends', 'mutual', 'nobody')
     OR v_display NOT IN ('full', 'hidden') THEN
    RAISE EXCEPTION 'identity_policy_invalid' USING ERRCODE = '22023';
  END IF;

  IF v_alias_name IS NOT NULL AND (
    length(v_alias_name) < 2
    OR length(v_alias_name) > 40
    OR v_alias_name ~ E'[\\x00-\\x1f\\x7f\\u202a-\\u202e\\u2066-\\u2069]'
  ) THEN
    RAISE EXCEPTION 'identity_alias_name_required' USING ERRCODE = '22023';
  END IF;

  IF v_alias_enabled THEN
    IF v_alias_name IS NULL THEN
      RAISE EXCEPTION 'identity_alias_name_required' USING ERRCODE = '22023';
    END IF;
    IF NOT famo_identity.has_current_private_avatar(actor) THEN
      RAISE EXCEPTION 'identity_alias_photo_required' USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO famo_identity.visibility(user_id, audience, display, alias_enabled, alias_name)
  VALUES (actor, v_audience, v_display, v_alias_enabled, v_alias_name)
  ON CONFLICT (user_id) DO UPDATE
    SET audience = excluded.audience,
        display = excluded.display,
        alias_enabled = excluded.alias_enabled,
        alias_name = excluded.alias_name,
        revision = gen_random_uuid(),
        updated_at = clock_timestamp();

  RETURN famo_identity.my_visibility();
END
$function$;

REVOKE ALL ON FUNCTION famo_identity.set_visibility(text, text, boolean, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION famo_identity.delete_avatar(p_key uuid, p_expected uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := famo_identity.media_lock();
  cmd famo_identity.media_commands;
  rev uuid;
  result jsonb;
BEGIN
  IF p_key IS NULL THEN
    RAISE EXCEPTION 'identity_delete_invalid' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO cmd
  FROM famo_identity.media_commands
  WHERE user_id = actor AND request_key = p_key
  FOR UPDATE;

  IF found THEN
    IF cmd.kind <> 'delete' OR cmd.expected_revision IS DISTINCT FROM p_expected THEN
      RAISE EXCEPTION 'identity_request_conflict' USING ERRCODE = '40001';
    END IF;
    RETURN cmd.receipt;
  END IF;

  SELECT revision INTO rev FROM famo_identity.media_heads WHERE user_id = actor;
  IF rev IS DISTINCT FROM p_expected THEN
    RAISE EXCEPTION 'identity_revision_conflict' USING ERRCODE = '40001';
  END IF;

  IF (SELECT count(*) FROM famo_identity.media_commands WHERE user_id = actor AND created_at > clock_timestamp() - interval '1 hour') >= 30 THEN
    RAISE EXCEPTION 'identity_upload_limit' USING ERRCODE = '54000';
  END IF;

  INSERT INTO famo_identity.media_commands(user_id, request_key, kind, expected_revision, state)
  VALUES (actor, p_key, 'delete', p_expected, 'done')
  RETURNING * INTO cmd;

  UPDATE famo_identity.media_commands
  SET state = 'obsolete', cleanup_after = clock_timestamp()
  WHERE user_id = actor AND state = 'active';

  DELETE FROM famo_identity.avatars WHERE user_id = actor;

  UPDATE famo_identity.visibility
  SET alias_enabled = false,
      revision = gen_random_uuid(),
      updated_at = clock_timestamp()
  WHERE user_id = actor AND alias_enabled = true;

  INSERT INTO famo_identity.media_heads VALUES (actor, cmd.revision)
  ON CONFLICT (user_id) DO UPDATE SET revision = excluded.revision;

  result := jsonb_build_object('viewer_id', actor, 'revision', cmd.revision, 'asset_id', null, 'operation', 'delete');
  UPDATE famo_identity.media_commands SET receipt = result WHERE user_id = actor AND request_key = p_key;
  RETURN result;
END
$function$;

CREATE OR REPLACE FUNCTION famo_identity.profile_avatar_source(p_target uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  ref text;
  result jsonb;
BEGIN
  IF famo_identity.has_active_alias(p_target)
     AND famo_identity.account_ok(auth.uid())
     AND famo_identity.account_ok(p_target)
     AND famo_private.connections_allowed(auth.uid(), p_target) THEN
    SELECT jsonb_build_object(
      'kind', 'private',
      'asset_id', a.asset_id,
      'object_key', a.object_key,
      'sha256', a.sha256
    )
    INTO result
    FROM famo_identity.avatars a
    WHERE a.user_id = p_target;
    IF result IS NOT NULL THEN
      RETURN result;
    END IF;
  END IF;

  IF NOT famo_identity.profile_photo_visible(p_target) THEN
    RETURN NULL;
  END IF;

  SELECT nullif(btrim(p.avatar_url), '') INTO ref
  FROM public.profiles p
  WHERE p.id = p_target;

  IF length(ref) <= 2048
     AND ref ~ '^https://wymywyrdahtahkfxxkkt[.]supabase[.]co/storage/v1/object/public/profile-photos/[a-zA-Z0-9_/.~-]+[.](png|jpg|jpeg|webp)([?](t|v|cacheBuster)=[0-9]+)?$'
     AND ref !~ '/[.]{1,2}(/|[?]|$)'
     AND EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'profile-photos' AND public) THEN
    RETURN jsonb_build_object('kind', 'profile', 'asset_id', md5('profile:' || ref)::uuid, 'reference', ref);
  END IF;

  IF ref IS NULL AND famo_identity.has_current_private_avatar(p_target) THEN
    SELECT jsonb_build_object('kind', 'private', 'asset_id', a.asset_id, 'object_key', a.object_key, 'sha256', a.sha256)
    INTO result
    FROM famo_identity.avatars a
    WHERE a.user_id = p_target;
  END IF;

  RETURN result;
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
    SELECT 1 FROM famo_competitions.cycles c
    JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
    WHERE c.id = p_cycle AND c.series_id = p_series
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
    SELECT 1 FROM famo_competitions.cycles c
    JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
    WHERE c.id = p_cycle AND c.series_id = p_series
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

CREATE OR REPLACE FUNCTION famo_identity.read_identities(p_series uuid, p_cycle uuid, p_mode text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  actor uuid := famo_identity.require_viewer();
  result jsonb;
BEGIN
  WITH resolved AS MATERIALIZED (
    SELECT
      p.id,
      famo_identity.has_active_alias(p.id) AS is_alias,
      btrim(v.alias_name) AS alias_name,
      p.name AS profile_name,
      famo_identity.profile_avatar_source(p.id) AS source
    FROM famo_identity.board_users(p_series, p_cycle, p_mode) u
    JOIN public.profiles p ON p.id = u.user_id
    LEFT JOIN famo_identity.visibility v ON v.user_id = p.id
  ), visible AS MATERIALIZED (
    SELECT
      r.id,
      CASE WHEN r.is_alias THEN r.alias_name ELSE r.profile_name END AS effective_name,
      r.is_alias AS profile_hidden,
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
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'user_id', p.id,
    'visible', true,
    'display_name', p.effective_name,
    'profile_hidden', p.profile_hidden,
    'avatar_url', CASE WHEN p.source->>'asset_id' IS NOT NULL THEN
      '/competition-identity-media/' || p_cycle::text || '/' || p_mode || '/' || p.id::text || '/' || (p.source->>'asset_id') || '.png'
    ELSE NULL END
  ) ORDER BY p.id), '[]'::jsonb)
  INTO result
  FROM visible p;

  RETURN jsonb_build_object('available', true, 'viewer_id', actor, 'identities', result);
END
$function$;

CREATE OR REPLACE FUNCTION famo_identity_api.request(
  p_actor uuid,
  p_session uuid,
  p_exp timestamp with time zone,
  p_series uuid,
  p_op text,
  p_input jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  result jsonb;
  allowed text[];
  worker_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
BEGIN
  IF session_user <> 'authenticator' THEN
    RAISE EXCEPTION 'member_connection_denied' USING ERRCODE = '42501';
  END IF;
  IF p_op IS NULL OR p_input IS NULL OR jsonb_typeof(p_input) <> 'object' OR p_series IS NULL THEN
    RAISE EXCEPTION 'member_request_invalid' USING ERRCODE = '22023';
  END IF;

  allowed := CASE p_op
    WHEN 'bundle' THEN ARRAY['cycle', 'mode']
    WHEN 'bundle_finish' THEN ARRAY['cycle', 'mode', 'projection']
    WHEN 'identities' THEN ARRAY['cycle', 'mode']
    WHEN 'avatar_object' THEN ARRAY['cycle', 'mode', 'target', 'asset']
    WHEN 'owner_avatar_object' THEN ARRAY['asset']
    WHEN 'visibility' THEN ARRAY[]::text[]
    WHEN 'set_visibility' THEN ARRAY['audience', 'display', 'alias_enabled', 'alias_name']
    WHEN 'avatar' THEN ARRAY[]::text[]
    WHEN 'begin_upload' THEN ARRAY['key', 'expected', 'inputSha', 'sha']
    WHEN 'finish_upload' THEN ARRAY['key', 'asset']
    WHEN 'delete_avatar' THEN ARRAY['key', 'expected']
    ELSE NULL
  END;

  IF allowed IS NULL THEN
    RAISE EXCEPTION 'member_operation_denied' USING ERRCODE = '42501';
  END IF;
  IF p_input - allowed <> '{}'::jsonb THEN
    RAISE EXCEPTION 'member_request_invalid' USING ERRCODE = '22023';
  END IF;

  PERFORM famo_media_auth.require_worker('identity', worker_claims);
  PERFORM famo_identity_server.check_member(p_actor, p_session, p_exp);

  IF p_op = 'bundle' THEN
    result := famo_identity.read_bundle(p_series, (p_input->>'cycle')::uuid, p_input->>'mode');
  ELSIF p_op = 'bundle_finish' THEN
    result := famo_identity.finish_bundle(p_series, (p_input->>'cycle')::uuid, p_input->>'mode', p_input->'projection');
  ELSIF p_op = 'identities' THEN
    result := famo_identity.read_identities(p_series, (p_input->>'cycle')::uuid, p_input->>'mode');
  ELSIF p_op = 'avatar_object' THEN
    result := famo_identity.read_avatar_object(p_series, (p_input->>'cycle')::uuid, p_input->>'mode', (p_input->>'target')::uuid, (p_input->>'asset')::uuid);
  ELSIF p_op = 'owner_avatar_object' THEN
    result := famo_identity.read_my_avatar_object((p_input->>'asset')::uuid);
  ELSIF p_op = 'visibility' THEN
    result := famo_identity.my_visibility();
  ELSIF p_op = 'set_visibility' THEN
    IF (p_input ? 'alias_enabled' AND jsonb_typeof(p_input->'alias_enabled') IS DISTINCT FROM 'boolean')
       OR (p_input ? 'alias_name' AND jsonb_typeof(p_input->'alias_name') IS DISTINCT FROM 'string') THEN
      RAISE EXCEPTION 'member_request_invalid' USING ERRCODE = '22023';
    END IF;
    result := famo_identity.set_visibility(
      p_input->>'audience',
      p_input->>'display',
      CASE WHEN p_input ? 'alias_enabled' THEN (p_input->>'alias_enabled')::boolean ELSE NULL END,
      CASE WHEN p_input ? 'alias_name' THEN p_input->>'alias_name' ELSE NULL END
    );
  ELSIF p_op = 'avatar' THEN
    result := famo_identity.my_avatar();
  ELSIF p_op = 'begin_upload' THEN
    result := famo_identity.begin_avatar_upload((p_input->>'key')::uuid, (p_input->>'expected')::uuid, p_input->>'inputSha', p_input->>'sha');
  ELSIF p_op = 'finish_upload' THEN
    result := famo_identity.finish_avatar_upload((p_input->>'key')::uuid, (p_input->>'asset')::uuid);
  ELSIF p_op = 'delete_avatar' THEN
    result := famo_identity.delete_avatar((p_input->>'key')::uuid, (p_input->>'expected')::uuid);
  END IF;

  IF p_op IN ('avatar', 'visibility', 'set_visibility') THEN
    result := result || jsonb_build_object('session_id', p_session);
  END IF;

  INSERT INTO famo_identity_server.commit_checks(purpose, worker_claims, actor, session_id, expires_at)
  VALUES ('identity', worker_claims, p_actor, p_session, p_exp);

  RETURN result;
EXCEPTION
  WHEN serialization_failure THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'identity_conflict_reload';
END
$function$;

CREATE OR REPLACE FUNCTION famo_identity_api.public_alias_avatar(p_asset uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  worker_claims jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  result jsonb;
BEGIN
  IF session_user <> 'authenticator' THEN
    RAISE EXCEPTION 'member_connection_denied' USING ERRCODE = '42501';
  END IF;
  PERFORM famo_media_auth.require_worker('identity', worker_claims);

  IF p_asset IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT jsonb_build_object(
    'object_key', a.object_key,
    'sha256', a.sha256
  )
  INTO result
  FROM famo_identity.avatars a
  JOIN famo_identity.visibility v ON v.user_id = a.user_id
  JOIN public.profiles p ON p.id = a.user_id
  WHERE a.asset_id = p_asset
    AND NOT coalesce(p.is_blocked, false)
    AND v.alias_enabled = true
    AND nullif(btrim(v.alias_name), '') IS NOT NULL
    AND length(btrim(v.alias_name)) BETWEEN 2 AND 40
    AND famo_identity.has_current_private_avatar(a.user_id);

  RETURN result;
END
$function$;

REVOKE ALL ON FUNCTION famo_identity_api.public_alias_avatar(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_identity_api.public_alias_avatar(uuid) TO famo_media_worker;

-- Update public_top_leader and competition_public_read('hall_of_fame') so Alias Mode
-- shows the alternative name & photo on carousel / Hall of Fame AND hides user_id / profile_id.
CREATE OR REPLACE FUNCTION famo_competitions.public_top_leader(p_id uuid, p_mode text, p_viewer uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_closed timestamptz;
  v_user_id uuid;
  v_score bigint;
  v_profile record;
  v_visible boolean := false;
  v_alias boolean := false;
  v_alias_name text;
  v_alias_asset uuid;
BEGIN
  IF p_id IS NULL OR p_mode IS NULL OR p_mode NOT IN ('sender', 'receiver') THEN
    RETURN NULL;
  END IF;

  SELECT aw.closed_at
  INTO v_closed
  FROM famo_competitions.acceptance_windows aw
  WHERE aw.competition_id = p_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_closed IS NULL THEN
    SELECT r.user_id, r.score
    INTO v_user_id, v_score
    FROM famo_competitions.accepted_ranking(p_id, p_mode) r
    WHERE r.rank = 1
    LIMIT 1;
  ELSE
    SELECT a.user_id, a.score
    INTO v_user_id, v_score
    FROM famo_competitions.accepted_results a
    WHERE a.competition_id = p_id
      AND a.mode = p_mode
      AND a.rank = 1
    LIMIT 1;
  END IF;

  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT p.id, p.profile_id, p.name, p.avatar_url, coalesce(p.is_blocked, false) AS is_blocked
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF NOT FOUND OR v_profile.is_blocked THEN
    RETURN NULL;
  END IF;

  IF p_viewer IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.blocks b
    WHERE (b.blocker = p_viewer AND b.blocked = v_profile.id)
       OR (b.blocker = v_profile.id AND b.blocked = p_viewer)
  ) THEN
    RETURN jsonb_build_object(
      'user_id', NULL,
      'profile_id', NULL,
      'display_name', NULL,
      'avatar_url', NULL,
      'visible', false,
      'profile_hidden', true,
      'rank', 1,
      'score', v_score::text
    );
  END IF;

  v_alias := famo_identity.has_active_alias(v_profile.id);
  IF v_alias THEN
    SELECT btrim(v.alias_name), a.asset_id
    INTO v_alias_name, v_alias_asset
    FROM famo_identity.visibility v
    JOIN famo_identity.avatars a ON a.user_id = v.user_id
    WHERE v.user_id = v_profile.id;

    RETURN jsonb_build_object(
      'user_id', NULL,
      'profile_id', NULL,
      'display_name', v_alias_name,
      'avatar_url', '/api/competitions/identity/alias-avatar/' || v_alias_asset::text || '.png',
      'visible', true,
      'profile_hidden', true,
      'rank', 1,
      'score', v_score::text
    );
  END IF;

  v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);

  RETURN jsonb_build_object(
    'user_id', CASE WHEN v_visible THEN v_profile.id ELSE NULL END,
    'profile_id', CASE WHEN v_visible THEN v_profile.profile_id ELSE NULL END,
    'display_name', CASE WHEN v_visible THEN v_profile.name ELSE NULL END,
    'avatar_url', CASE WHEN v_visible THEN v_profile.avatar_url ELSE NULL END,
    'visible', v_visible,
    'profile_hidden', false,
    'rank', 1,
    'score', v_score::text
  );
END
$function$;

CREATE OR REPLACE FUNCTION famo_competitions.public_hof_podium(p_id uuid, p_mode text, p_viewer uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT coalesce(jsonb_agg(
    CASE
      WHEN coalesce(p.is_blocked, false) OR (
        p_viewer IS NOT NULL AND EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker = p_viewer AND b.blocked = p.id)
             OR (b.blocker = p.id AND b.blocked = p_viewer)
        )
      ) THEN jsonb_build_object(
        'user_id', NULL,
        'profile_id', NULL,
        'display_name', NULL,
        'avatar_url', NULL,
        'visible', false,
        'profile_hidden', true,
        'rank', a.rank,
        'score', a.score::text
      )
      WHEN famo_identity.has_active_alias(p.id) THEN jsonb_build_object(
        'user_id', NULL,
        'profile_id', NULL,
        'display_name', btrim(v.alias_name),
        'avatar_url', '/api/competitions/identity/alias-avatar/' || av.asset_id::text || '.png',
        'visible', true,
        'profile_hidden', true,
        'rank', a.rank,
        'score', a.score::text
      )
      ELSE jsonb_build_object(
        'user_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.id ELSE NULL END,
        'profile_id', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.profile_id ELSE NULL END,
        'display_name', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.name ELSE NULL END,
        'avatar_url', CASE WHEN famo_competitions.is_public_winner_visible(p.id, p_viewer) THEN p.avatar_url ELSE NULL END,
        'visible', famo_competitions.is_public_winner_visible(p.id, p_viewer),
        'profile_hidden', false,
        'rank', a.rank,
        'score', a.score::text
      )
    END
    ORDER BY a.rank
  ), '[]'::jsonb)
  FROM famo_competitions.accepted_results a
  JOIN public.profiles p ON p.id = a.user_id
  LEFT JOIN famo_identity.visibility v ON v.user_id = p.id
  LEFT JOIN famo_identity.avatars av ON av.user_id = p.id
  WHERE a.competition_id = p_id
    AND a.mode = p_mode
    AND a.rank <= 3;
$function$;

REVOKE ALL ON FUNCTION famo_competitions.public_hof_podium(uuid, text, uuid) FROM PUBLIC, anon, authenticated;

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
