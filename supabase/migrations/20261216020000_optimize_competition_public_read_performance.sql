-- Optimize famo_competitions public read path so competition_public_read('list')
-- and leaderboards complete in <300ms instead of hitting the 3s-5s anon statement timeout.
-- Replaces per-row PL/pgSQL/search_path-isolated staff_fairness_lab.*_eligible() calls
-- with set-based MATERIALIZED eligible_users CTE joins + covering indexes.

-- 1) Performance indexes
CREATE INDEX IF NOT EXISTS idx_live_room_gift_events_created_at
  ON public.live_room_gift_events (created_at) WHERE coins_spent > 0;

CREATE INDEX IF NOT EXISTS idx_live_room_messages_created_at_active
  ON public.live_room_messages (created_at) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_global_messages_created_at_spent
  ON public.global_messages (created_at) WHERE coins_spent > 0;

CREATE INDEX IF NOT EXISTS idx_staff_periods_user_id
  ON staff_fairness_lab.staff_periods (user_id, started_at, ended_at);

-- 2) Set-based accepted_ranking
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

  RETURN QUERY
  WITH eligible_users AS MATERIALIZED (
    SELECT
      p.id AS user_id,
      COALESCE(sp.max_ended_at, '-infinity'::timestamptz) AS min_eligible_at,
      (sp.user_id IS NOT NULL) AS has_staff_history
    FROM public.profiles p
    LEFT JOIN (
      SELECT sp0.user_id, max(sp0.ended_at) AS max_ended_at
      FROM staff_fairness_lab.staff_periods sp0
      GROUP BY sp0.user_id
    ) sp ON sp.user_id = p.id
    WHERE NOT (
      COALESCE(p.staff_role IN ('manager', 'admin', 'moderator'), false)
      OR COALESCE(p.admin_role IN ('manager', 'admin'), false)
      OR COALESCE(p.isadmin, false)
    )
  ),
  totals AS (
    SELECT
      CASE WHEN p_mode = 'sender' THEN e.sender_id ELSE e.recipient_id END AS participant,
      sum(CASE WHEN v_type = 'weekly_all_gifts' THEN e.coin_value ELSE e.quantity::bigint END)::bigint AS units,
      max(e.accepted_at) AS reached
    FROM famo_competitions.accepted_gift_entries e
    JOIN eligible_users eu_s
      ON eu_s.user_id = e.sender_id
     AND e.accepted_at IS NOT NULL
     AND e.accepted_at >= eu_s.min_eligible_at
     AND (
       NOT eu_s.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu_s.user_id
           AND h.started_at <= e.accepted_at
           AND (h.ended_at IS NULL OR e.accepted_at < h.ended_at)
       )
     )
    JOIN eligible_users eu_r
      ON eu_r.user_id = e.recipient_id
     AND e.accepted_at >= eu_r.min_eligible_at
     AND (
       NOT eu_r.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu_r.user_id
           AND h.started_at <= e.accepted_at
           AND (h.ended_at IS NULL OR e.accepted_at < h.ended_at)
       )
     )
    WHERE e.competition_id = p_id
    GROUP BY 1
  ),
  ranked AS (
    SELECT
      t.participant,
      t.units,
      row_number() OVER (ORDER BY t.units DESC, t.reached, t.participant) AS position,
      t.reached
    FROM totals t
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

-- 3) Set-based room_activity_ranking (single pass over live_room_gift_events)
CREATE OR REPLACE FUNCTION famo_competitions.room_activity_ranking(p_id uuid)
 RETURNS TABLE(room_id uuid, owner_user_id uuid, score bigint, rank bigint, is_qualified boolean, qualified_speakers integer, min_qualified_speakers integer, gift_coins bigint, visitors_count integer, speakers_count integer, chatters_count integer, mvp_user_id uuid, mvp_coins bigint, room_title text, room_avatar_url text, public_room_id bigint, room_level integer, last_activity_at timestamp with time zone, rule_id uuid)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_rules jsonb := '{}'::jsonb;
  v_min_speakers integer := 6;
  v_min_unmuted integer := 600;
  v_visitor_pts integer := 15;
  v_visitor_cap integer := 40;
  v_speaker_pts integer := 25;
  v_speaker_cap integer := 20;
  v_chatter_pts integer := 5;
  v_chatter_cap integer := 60;
  v_eval_at timestamptz;
BEGIN
  PERFORM famo_competitions.require_staff_policy();

  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_series.competition_type <> 'daily_voice_rooms' THEN
    RETURN;
  END IF;

  SELECT COALESCE(d.configuration->'room_rules', '{}'::jsonb)
  INTO v_rules
  FROM famo_competitions.weekly_defaults d
  WHERE d.series_id = v_series.id;

  v_min_speakers := GREATEST(1, COALESCE((v_rules->>'min_qualified_speakers')::integer, 6));
  v_min_unmuted := GREATEST(60, COALESCE((v_rules->>'min_unmuted_seconds')::integer, 600));
  v_visitor_pts := GREATEST(0, COALESCE((v_rules->>'visitor_points')::integer, 15));
  v_visitor_cap := GREATEST(0, COALESCE((v_rules->>'visitor_cap')::integer, 40));
  v_speaker_pts := GREATEST(0, COALESCE((v_rules->>'speaker_points')::integer, 25));
  v_speaker_cap := GREATEST(0, COALESCE((v_rules->>'speaker_cap')::integer, 20));
  v_chatter_pts := GREATEST(0, COALESCE((v_rules->>'chatter_points')::integer, 5));
  v_chatter_cap := GREATEST(0, COALESCE((v_rules->>'chatter_cap')::integer, 60));

  v_eval_at := LEAST(clock_timestamp(), v_cycle.ends_at);

  RETURN QUERY
  WITH eligible_users AS MATERIALIZED (
    SELECT
      p.id AS user_id,
      COALESCE(sp.max_ended_at, '-infinity'::timestamptz) AS min_eligible_at,
      (sp.user_id IS NOT NULL) AS has_staff_history
    FROM public.profiles p
    LEFT JOIN (
      SELECT sp0.user_id, max(sp0.ended_at) AS max_ended_at
      FROM staff_fairness_lab.staff_periods sp0
      GROUP BY sp0.user_id
    ) sp ON sp.user_id = p.id
    WHERE NOT (
      COALESCE(p.staff_role IN ('manager', 'admin', 'moderator'), false)
      OR COALESCE(p.admin_role IN ('manager', 'admin'), false)
      OR COALESCE(p.isadmin, false)
    )
  ),
  eligible_rooms AS MATERIALIZED (
    SELECT
      r.id AS room_id,
      r.owner_user_id,
      r.title AS room_title,
      r.avatar_url AS room_avatar_url,
      r.public_room_id,
      COALESCE(r.room_level, 1) AS room_level
    FROM public.live_rooms r
    JOIN eligible_users eu
      ON eu.user_id = r.owner_user_id
     AND v_eval_at IS NOT NULL
     AND v_eval_at >= eu.min_eligible_at
     AND (
       NOT eu.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu.user_id
           AND h.started_at <= v_eval_at
           AND (h.ended_at IS NULL OR v_eval_at < h.ended_at)
       )
     )
    WHERE r.is_active = true
      AND r.visibility = 'public'
      AND NOT (coalesce(r.is_locked, false) AND (r.lock_expires_at IS NULL OR r.lock_expires_at > v_eval_at))
  ),
  room_gift_rows AS MATERIALIZED (
    SELECT
      e.room_id,
      e.sender_id,
      GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0)::bigint AS val_coins,
      e.created_at
    FROM public.live_room_gift_events e
    JOIN eligible_rooms er ON er.room_id = e.room_id
    LEFT JOIN public.gift_catalog gc ON gc.id = e.gift_id
    JOIN eligible_users eu_s
      ON eu_s.user_id = e.sender_id
     AND e.created_at IS NOT NULL
     AND e.created_at >= eu_s.min_eligible_at
     AND (
       NOT eu_s.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu_s.user_id
           AND h.started_at <= e.created_at
           AND (h.ended_at IS NULL OR e.created_at < h.ended_at)
       )
     )
    JOIN eligible_users eu_r
      ON eu_r.user_id = e.receiver_id
     AND e.created_at >= eu_r.min_eligible_at
     AND (
       NOT eu_r.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu_r.user_id
           AND h.started_at <= e.created_at
           AND (h.ended_at IS NULL OR e.created_at < h.ended_at)
       )
     )
    WHERE e.created_at >= v_cycle.starts_at
      AND e.created_at < v_cycle.ends_at
      AND e.sender_id <> e.receiver_id
      AND GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0), 0) > 0
  ),
  gift_agg AS (
    SELECT
      rgr.room_id,
      sum(rgr.val_coins)::bigint AS gift_coins,
      max(rgr.created_at) AS last_gift_at
    FROM room_gift_rows rgr
    GROUP BY rgr.room_id
  ),
  global_msg_agg AS (
    SELECT
      gm.room_id,
      sum(GREATEST(COALESCE(gm.coins_spent, 0), 0))::bigint AS global_msg_coins,
      max(gm.created_at) AS last_global_at
    FROM public.global_messages gm
    JOIN eligible_rooms er ON er.room_id = gm.room_id
    JOIN eligible_users eu
      ON eu.user_id = gm.user_id
     AND gm.created_at IS NOT NULL
     AND gm.created_at >= eu.min_eligible_at
     AND (
       NOT eu.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu.user_id
           AND h.started_at <= gm.created_at
           AND (h.ended_at IS NULL OR gm.created_at < h.ended_at)
       )
     )
    WHERE gm.created_at >= v_cycle.starts_at
      AND gm.created_at < v_cycle.ends_at
      AND gm.coins_spent > 0
    GROUP BY gm.room_id
  ),
  tap_agg AS (
    SELECT
      t.room_id,
      sum(t.points_awarded)::bigint AS tap_points,
      max(t.updated_at) AS last_tap_at
    FROM public.live_room_engagement_taps t
    JOIN eligible_rooms er ON er.room_id = t.room_id
    JOIN eligible_users eu
      ON eu.user_id = t.user_id
     AND LEAST(t.updated_at, v_eval_at) IS NOT NULL
     AND LEAST(t.updated_at, v_eval_at) >= eu.min_eligible_at
     AND (
       NOT eu.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu.user_id
           AND h.started_at <= LEAST(t.updated_at, v_eval_at)
           AND (h.ended_at IS NULL OR LEAST(t.updated_at, v_eval_at) < h.ended_at)
       )
     )
    WHERE t.cycle_date = v_cycle.cycle_date
    GROUP BY t.room_id
  ),
  mvp_totals AS (
    SELECT
      rgr.room_id,
      rgr.sender_id,
      sum(rgr.val_coins)::bigint AS total_coins,
      max(rgr.created_at) AS last_at
    FROM room_gift_rows rgr
    GROUP BY rgr.room_id, rgr.sender_id
  ),
  room_mvp AS (
    SELECT DISTINCT ON (m.room_id)
      m.room_id,
      m.sender_id AS mvp_user_id,
      m.total_coins AS mvp_coins
    FROM mvp_totals m
    ORDER BY m.room_id, m.total_coins DESC, m.last_at ASC, m.sender_id ASC
  ),
  visitor_stays AS (
    SELECT
      p.room_id,
      p.user_id,
      max(LEAST(COALESCE(p.left_at, p.last_seen_at, v_eval_at), v_cycle.ends_at)) AS last_seen_at,
      sum(
        GREATEST(0, extract(epoch FROM (
          LEAST(COALESCE(p.left_at, p.last_seen_at, v_eval_at), v_eval_at)
          - GREATEST(p.joined_at, v_cycle.starts_at)
        )))
      ) AS stay_seconds
    FROM public.live_room_participants p
    JOIN eligible_rooms er ON er.room_id = p.room_id
    JOIN eligible_users eu
      ON eu.user_id = p.user_id
     AND p.joined_at IS NOT NULL
     AND p.joined_at >= eu.min_eligible_at
     AND (
       NOT eu.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu.user_id
           AND h.started_at <= p.joined_at
           AND (h.ended_at IS NULL OR p.joined_at < h.ended_at)
       )
     )
    WHERE p.joined_at >= v_cycle.starts_at
      AND p.joined_at < v_cycle.ends_at
      AND NOT coalesce(p.is_banned, false)
    GROUP BY p.room_id, p.user_id
  ),
  visitor_agg AS (
    SELECT
      vs.room_id,
      count(*) FILTER (WHERE vs.stay_seconds >= 180)::integer AS visitors_count,
      max(vs.last_seen_at) FILTER (WHERE vs.stay_seconds >= 180) AS last_visit_at
    FROM visitor_stays vs
    GROUP BY vs.room_id
  ),
  speaker_agg AS (
    SELECT
      u.room_id,
      count(*) FILTER (WHERE u.unmuted_seconds >= 180)::integer AS speakers_count,
      count(*) FILTER (WHERE u.unmuted_seconds >= v_min_unmuted)::integer AS qualified_speakers,
      max(u.last_pulse_at) FILTER (WHERE u.unmuted_seconds >= 180) AS last_pulse_at
    FROM famo_competitions.room_mic_unmuted_seconds u
    JOIN eligible_rooms er ON er.room_id = u.room_id
    JOIN eligible_users eu
      ON eu.user_id = u.user_id
     AND LEAST(u.last_pulse_at, v_eval_at) IS NOT NULL
     AND LEAST(u.last_pulse_at, v_eval_at) >= eu.min_eligible_at
     AND (
       NOT eu.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu.user_id
           AND h.started_at <= LEAST(u.last_pulse_at, v_eval_at)
           AND (h.ended_at IS NULL OR LEAST(u.last_pulse_at, v_eval_at) < h.ended_at)
       )
     )
    WHERE u.cycle_date = v_cycle.cycle_date
    GROUP BY u.room_id
  ),
  chatter_agg AS (
    SELECT
      msg.room_id,
      count(DISTINCT msg.sender_user_id)::integer AS chatters_count,
      max(msg.created_at) AS last_msg_at
    FROM public.live_room_messages msg
    JOIN eligible_rooms er ON er.room_id = msg.room_id
    JOIN eligible_users eu
      ON eu.user_id = msg.sender_user_id
     AND msg.created_at IS NOT NULL
     AND msg.created_at >= eu.min_eligible_at
     AND (
       NOT eu.has_staff_history
       OR NOT EXISTS (
         SELECT 1 FROM staff_fairness_lab.staff_periods h
         WHERE h.user_id = eu.user_id
           AND h.started_at <= msg.created_at
           AND (h.ended_at IS NULL OR msg.created_at < h.ended_at)
       )
     )
    WHERE msg.deleted_at IS NULL
      AND msg.created_at >= v_cycle.starts_at
      AND msg.created_at < v_cycle.ends_at
    GROUP BY msg.room_id
  ),
  combined AS (
    SELECT
      er.room_id,
      er.owner_user_id,
      er.room_title,
      er.room_avatar_url,
      er.public_room_id,
      er.room_level,
      COALESCE(ga.gift_coins, 0)::bigint AS gift_coins,
      COALESCE(va.visitors_count, 0)::integer AS visitors_count,
      COALESCE(sa.speakers_count, 0)::integer AS speakers_count,
      COALESCE(sa.qualified_speakers, 0)::integer AS qualified_speakers,
      COALESCE(ca.chatters_count, 0)::integer AS chatters_count,
      rm.mvp_user_id,
      COALESCE(rm.mvp_coins, 0)::bigint AS mvp_coins,
      (
        COALESCE(ga.gift_coins, 0)::bigint
        + COALESCE(gma.global_msg_coins, 0)::bigint
        + COALESCE(ta.tap_points, 0)::bigint
        + (LEAST(COALESCE(va.visitors_count, 0), v_visitor_cap)::bigint * v_visitor_pts::bigint)
        + (LEAST(COALESCE(sa.speakers_count, 0), v_speaker_cap)::bigint * v_speaker_pts::bigint)
        + (LEAST(COALESCE(ca.chatters_count, 0), v_chatter_cap)::bigint * v_chatter_pts::bigint)
      )::bigint AS total_score,
      (COALESCE(sa.qualified_speakers, 0) >= v_min_speakers) AS is_qualified,
      NULLIF(GREATEST(
        COALESCE(ga.last_gift_at, '-infinity'::timestamptz),
        COALESCE(gma.last_global_at, '-infinity'::timestamptz),
        COALESCE(ta.last_tap_at, '-infinity'::timestamptz),
        COALESCE(va.last_visit_at, '-infinity'::timestamptz),
        COALESCE(sa.last_pulse_at, '-infinity'::timestamptz),
        COALESCE(ca.last_msg_at, '-infinity'::timestamptz)
      ), '-infinity'::timestamptz) AS last_activity_at
    FROM eligible_rooms er
    LEFT JOIN gift_agg ga ON ga.room_id = er.room_id
    LEFT JOIN global_msg_agg gma ON gma.room_id = er.room_id
    LEFT JOIN tap_agg ta ON ta.room_id = er.room_id
    LEFT JOIN room_mvp rm ON rm.room_id = er.room_id
    LEFT JOIN visitor_agg va ON va.room_id = er.room_id
    LEFT JOIN speaker_agg sa ON sa.room_id = er.room_id
    LEFT JOIN chatter_agg ca ON ca.room_id = er.room_id
  ),
  dedup_owners AS (
    SELECT DISTINCT ON (c0.owner_user_id)
      c0.*
    FROM combined c0
    WHERE c0.total_score > 0
    ORDER BY c0.owner_user_id, c0.is_qualified DESC, c0.total_score DESC, c0.last_activity_at ASC NULLS LAST, c0.room_id ASC
  ),
  ranked AS (
    SELECT
      d0.*,
      row_number() OVER (
        ORDER BY d0.is_qualified DESC, d0.total_score DESC, d0.last_activity_at ASC NULLS LAST, d0.room_id ASC
      ) AS position
    FROM dedup_owners d0
  )
  SELECT
    r0.room_id,
    r0.owner_user_id,
    r0.total_score AS score,
    r0.position AS rank,
    r0.is_qualified,
    r0.qualified_speakers,
    v_min_speakers AS min_qualified_speakers,
    r0.gift_coins,
    r0.visitors_count,
    r0.speakers_count,
    r0.chatters_count,
    r0.mvp_user_id,
    r0.mvp_coins,
    r0.room_title,
    r0.room_avatar_url,
    r0.public_room_id,
    r0.room_level,
    COALESCE(r0.last_activity_at, v_cycle.starts_at) AS last_activity_at,
    t.id AS rule_id
  FROM ranked r0
  LEFT JOIN famo_competitions.reward_tiers t
    ON t.competition_id = p_id
   AND t.mode = 'room'
   AND r0.is_qualified = true
   AND r0.position BETWEEN t.rank_from AND t.rank_to
  ORDER BY r0.position ASC;
END
$function$;

-- 4) Branching PL/pgSQL public_cycle_with_counts (evaluates ONLY the matching competition_type branch + set-based eligibility)
CREATE OR REPLACE FUNCTION famo_competitions.public_cycle_with_counts(p_id uuid, p_participants_override integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rec record;
  v_is_future boolean := false;
  v_qty bigint := 0;
  v_coins bigint := 0;
  v_participants integer := 0;
  v_eff_state text;
  v_horizon text;
  v_scoring_unit text;
  v_room_rules jsonb := NULL;
  v_broadcast_rules jsonb := NULL;
  v_creator_rules jsonb := NULL;
  v_gift_snapshot jsonb;
  v_rewards_granted boolean := false;
  v_rewards_completed_at timestamptz := NULL;
  v_stop_decision text := NULL;
  v_reward_tiers jsonb := '[]'::jsonb;
BEGIN
  SELECT
    c.id,
    c.series_id,
    s.competition_type,
    c.title,
    c.cycle_date,
    c.timezone,
    c.starts_at,
    c.ends_at,
    c.revision,
    c.state,
    c.featured_gift_id,
    c.gift_snapshot,
    d.configuration,
    c.banner,
    c.is_trial,
    COALESCE(op.auto_published, false) AS auto_published,
    COALESCE(op.auto_settle, true) AS auto_settle,
    c.eligibility_text,
    c.leaderboard_display_limit,
    c.cancellation_reason,
    w.closed_at,
    g.cost AS catalog_cost,
    cs.competition_id AS settled_comp_id,
    cs.settled_at AS settled_at
  INTO v_rec
  FROM famo_competitions.cycles c
  JOIN famo_competitions.series s ON s.id = c.series_id
  LEFT JOIN famo_competitions.weekly_defaults d ON d.series_id = s.id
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
    );

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_is_future := (v_rec.state = 'scheduled' AND v_rec.starts_at > statement_timestamp());

  -- Branch strictly by competition_type so unrelated activity tables are never scanned
  IF NOT v_is_future THEN
    IF v_rec.competition_type = 'daily_voice_rooms' THEN
      WITH eligible_users AS MATERIALIZED (
        SELECT
          p.id AS user_id,
          COALESCE(sp.max_ended_at, '-infinity'::timestamptz) AS min_eligible_at,
          (sp.user_id IS NOT NULL) AS has_staff_history
        FROM public.profiles p
        LEFT JOIN (
          SELECT sp0.user_id, max(sp0.ended_at) AS max_ended_at
          FROM staff_fairness_lab.staff_periods sp0
          GROUP BY sp0.user_id
        ) sp ON sp.user_id = p.id
        WHERE NOT (
          COALESCE(p.staff_role IN ('manager', 'admin', 'moderator'), false)
          OR COALESCE(p.admin_role IN ('manager', 'admin'), false)
          OR COALESCE(p.isadmin, false)
        )
      )
      SELECT
        coalesce(sum(COALESCE(e.quantity, 1)), 0)::bigint,
        coalesce(sum(e.coins_spent), 0)::bigint
      INTO v_qty, v_coins
      FROM public.live_room_gift_events e
      JOIN eligible_users eu_s
        ON eu_s.user_id = e.sender_id
       AND e.created_at IS NOT NULL
       AND e.created_at >= eu_s.min_eligible_at
       AND (
         NOT eu_s.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_s.user_id
             AND h.started_at <= e.created_at
             AND (h.ended_at IS NULL OR e.created_at < h.ended_at)
         )
       )
      JOIN eligible_users eu_r
        ON eu_r.user_id = e.receiver_id
       AND e.created_at >= eu_r.min_eligible_at
       AND (
         NOT eu_r.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_r.user_id
             AND h.started_at <= e.created_at
             AND (h.ended_at IS NULL OR e.created_at < h.ended_at)
         )
       )
      WHERE e.created_at >= v_rec.starts_at
        AND e.created_at < v_rec.ends_at
        AND e.coins_spent > 0
        AND e.sender_id <> e.receiver_id;

    ELSIF v_rec.competition_type LIKE 'broadcaster_%' THEN
      WITH eligible_users AS MATERIALIZED (
        SELECT
          p.id AS user_id,
          COALESCE(sp.max_ended_at, '-infinity'::timestamptz) AS min_eligible_at,
          (sp.user_id IS NOT NULL) AS has_staff_history
        FROM public.profiles p
        LEFT JOIN (
          SELECT sp0.user_id, max(sp0.ended_at) AS max_ended_at
          FROM staff_fairness_lab.staff_periods sp0
          GROUP BY sp0.user_id
        ) sp ON sp.user_id = p.id
        WHERE NOT (
          COALESCE(p.staff_role IN ('manager', 'admin', 'moderator'), false)
          OR COALESCE(p.admin_role IN ('manager', 'admin'), false)
          OR COALESCE(p.isadmin, false)
        )
      )
      SELECT
        count(bge.id)::bigint,
        coalesce(sum(sg.coins_spent), 0)::bigint
      INTO v_qty, v_coins
      FROM famo_private.broadcast_gift_events bge
      JOIN famo_private.broadcasts b ON b.id = bge.broadcast_id
      JOIN public.sent_gifts sg ON sg.id = bge.sent_gift_id
      JOIN eligible_users eu_s
        ON eu_s.user_id = bge.sender_id
       AND bge.created_at IS NOT NULL
       AND bge.created_at >= eu_s.min_eligible_at
       AND (
         NOT eu_s.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_s.user_id
             AND h.started_at <= bge.created_at
             AND (h.ended_at IS NULL OR bge.created_at < h.ended_at)
         )
       )
      JOIN eligible_users eu_r
        ON eu_r.user_id = bge.recipient_id
       AND bge.created_at >= eu_r.min_eligible_at
       AND (
         NOT eu_r.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_r.user_id
             AND h.started_at <= bge.created_at
             AND (h.ended_at IS NULL OR bge.created_at < h.ended_at)
         )
       )
      WHERE b.visibility = 'public'
        AND NOT COALESCE(b.qa_test, false)
        AND bge.created_at >= v_rec.starts_at
        AND bge.created_at < v_rec.ends_at
        AND sg.coins_spent > 0
        AND bge.sender_id <> bge.recipient_id;

    ELSIF v_rec.competition_type LIKE 'video_creator_%' THEN
      WITH eligible_users AS MATERIALIZED (
        SELECT
          p.id AS user_id,
          COALESCE(sp.max_ended_at, '-infinity'::timestamptz) AS min_eligible_at,
          (sp.user_id IS NOT NULL) AS has_staff_history
        FROM public.profiles p
        LEFT JOIN (
          SELECT sp0.user_id, max(sp0.ended_at) AS max_ended_at
          FROM staff_fairness_lab.staff_periods sp0
          GROUP BY sp0.user_id
        ) sp ON sp.user_id = p.id
        WHERE NOT (
          COALESCE(p.staff_role IN ('manager', 'admin', 'moderator'), false)
          OR COALESCE(p.admin_role IN ('manager', 'admin'), false)
          OR COALESCE(p.isadmin, false)
        )
      )
      SELECT
        count(pg.id)::bigint,
        coalesce(sum(pg.coins_spent), 0)::bigint
      INTO v_qty, v_coins
      FROM public.post_gifts pg
      JOIN public.posts p ON p.id = pg.post_id
      JOIN eligible_users eu_s
        ON eu_s.user_id = pg.sender_id
       AND pg.created_at IS NOT NULL
       AND pg.created_at >= eu_s.min_eligible_at
       AND (
         NOT eu_s.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_s.user_id
             AND h.started_at <= pg.created_at
             AND (h.ended_at IS NULL OR pg.created_at < h.ended_at)
         )
       )
      JOIN eligible_users eu_r
        ON eu_r.user_id = p.user_id
       AND pg.created_at >= eu_r.min_eligible_at
       AND (
         NOT eu_r.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_r.user_id
             AND h.started_at <= pg.created_at
             AND (h.ended_at IS NULL OR pg.created_at < h.ended_at)
         )
       )
      WHERE p.type = 'video'
        AND p.is_public = true
        AND p.is_active = true
        AND COALESCE(p.content_kind, 'moment') <> 'story'
        AND p.repost_of IS NULL
        AND pg.created_at >= v_rec.starts_at
        AND pg.created_at < v_rec.ends_at
        AND pg.coins_spent > 0
        AND pg.sender_id <> p.user_id;

    ELSE
      SELECT
        coalesce(sum(e.quantity), 0)::bigint,
        coalesce(sum(e.coin_value), 0)::bigint
      INTO v_qty, v_coins
      FROM famo_competitions.accepted_gift_entries e
      WHERE e.competition_id = v_rec.id;
    END IF;
  END IF;

  -- Participants count (uses override when supplied by public_cycle_and_leader)
  IF p_participants_override IS NOT NULL THEN
    v_participants := p_participants_override;
  ELSIF v_is_future THEN
    v_participants := 0;
  ELSIF v_rec.competition_type = 'daily_voice_rooms' THEN
    IF v_rec.closed_at IS NOT NULL THEN
      SELECT count(*)::integer INTO v_participants
      FROM famo_competitions.room_cycle_snapshots rs
      WHERE rs.competition_id = v_rec.id;
    ELSE
      SELECT count(*)::integer INTO v_participants
      FROM famo_competitions.room_activity_ranking(v_rec.id);
    END IF;
  ELSIF v_rec.competition_type LIKE 'broadcaster_%' THEN
    IF v_rec.closed_at IS NOT NULL THEN
      SELECT count(*)::integer INTO v_participants
      FROM famo_competitions.broadcaster_cycle_snapshots bs
      WHERE bs.competition_id = v_rec.id;
    ELSE
      WITH eligible_users AS MATERIALIZED (
        SELECT
          p.id AS user_id,
          COALESCE(sp.max_ended_at, '-infinity'::timestamptz) AS min_eligible_at,
          (sp.user_id IS NOT NULL) AS has_staff_history
        FROM public.profiles p
        LEFT JOIN (
          SELECT sp0.user_id, max(sp0.ended_at) AS max_ended_at
          FROM staff_fairness_lab.staff_periods sp0
          GROUP BY sp0.user_id
        ) sp ON sp.user_id = p.id
        WHERE NOT (
          COALESCE(p.staff_role IN ('manager', 'admin', 'moderator'), false)
          OR COALESCE(p.admin_role IN ('manager', 'admin'), false)
          OR COALESCE(p.isadmin, false)
        )
      )
      SELECT count(DISTINCT b.host_id)::integer INTO v_participants
      FROM famo_private.broadcasts b
      JOIN eligible_users eu
        ON eu.user_id = b.host_id
       AND GREATEST(b.started_at, v_rec.starts_at) IS NOT NULL
       AND GREATEST(b.started_at, v_rec.starts_at) >= eu.min_eligible_at
       AND (
         NOT eu.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu.user_id
             AND h.started_at <= GREATEST(b.started_at, v_rec.starts_at)
             AND (h.ended_at IS NULL OR GREATEST(b.started_at, v_rec.starts_at) < h.ended_at)
         )
       )
      WHERE b.visibility = 'public'
        AND NOT COALESCE(b.qa_test, false)
        AND b.started_at IS NOT NULL
        AND b.started_at < v_rec.ends_at
        AND COALESCE(b.ended_at, v_rec.ends_at) > v_rec.starts_at;
    END IF;
  ELSIF v_rec.competition_type LIKE 'video_creator_%' THEN
    IF v_rec.closed_at IS NOT NULL THEN
      SELECT count(*)::integer INTO v_participants
      FROM famo_competitions.creator_cycle_snapshots cs
      WHERE cs.competition_id = v_rec.id;
    ELSE
      SELECT count(*)::integer INTO v_participants
      FROM famo_competitions.creator_activity_ranking(v_rec.id);
    END IF;
  ELSE
    WITH eligible_users AS MATERIALIZED (
      SELECT
        p.id AS user_id,
        COALESCE(sp.max_ended_at, '-infinity'::timestamptz) AS min_eligible_at,
        (sp.user_id IS NOT NULL) AS has_staff_history
      FROM public.profiles p
      LEFT JOIN (
        SELECT sp0.user_id, max(sp0.ended_at) AS max_ended_at
        FROM staff_fairness_lab.staff_periods sp0
        GROUP BY sp0.user_id
      ) sp ON sp.user_id = p.id
      WHERE NOT (
        COALESCE(p.staff_role IN ('manager', 'admin', 'moderator'), false)
        OR COALESCE(p.admin_role IN ('manager', 'admin'), false)
        OR COALESCE(p.isadmin, false)
      )
    ),
    valid_e AS MATERIALIZED (
      SELECT e.sender_id, e.recipient_id
      FROM famo_competitions.accepted_gift_entries e
      JOIN eligible_users eu_s
        ON eu_s.user_id = e.sender_id
       AND e.accepted_at IS NOT NULL
       AND e.accepted_at >= eu_s.min_eligible_at
       AND (
         NOT eu_s.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_s.user_id
             AND h.started_at <= e.accepted_at
             AND (h.ended_at IS NULL OR e.accepted_at < h.ended_at)
         )
       )
      JOIN eligible_users eu_r
        ON eu_r.user_id = e.recipient_id
       AND e.accepted_at >= eu_r.min_eligible_at
       AND (
         NOT eu_r.has_staff_history
         OR NOT EXISTS (
           SELECT 1 FROM staff_fairness_lab.staff_periods h
           WHERE h.user_id = eu_r.user_id
             AND h.started_at <= e.accepted_at
             AND (h.ended_at IS NULL OR e.accepted_at < h.ended_at)
         )
       )
      WHERE e.competition_id = v_rec.id
    )
    SELECT count(DISTINCT participant)::integer INTO v_participants
    FROM (
      SELECT sender_id AS participant FROM valid_e
      UNION ALL
      SELECT recipient_id AS participant FROM valid_e
    ) p;
  END IF;

  v_horizon := CASE
    WHEN v_rec.competition_type IN ('broadcaster_daily', 'video_creator_daily') THEN 'daily'
    WHEN v_rec.competition_type IN ('broadcaster_weekly', 'video_creator_weekly') THEN 'weekly'
    WHEN v_rec.competition_type IN ('broadcaster_monthly', 'video_creator_monthly') THEN 'monthly'
    WHEN v_rec.competition_type IN ('broadcaster_yearly', 'video_creator_yearly') THEN 'yearly'
    ELSE NULL
  END;

  v_scoring_unit := CASE
    WHEN v_rec.competition_type = 'weekly_all_gifts' THEN 'coins'
    WHEN v_rec.competition_type = 'weekly_gift' THEN 'gifts'
    ELSE 'points'
  END;

  v_eff_state := CASE
    WHEN v_rec.state = 'active' AND v_rec.ends_at <= statement_timestamp() THEN 'settlement_pending'
    WHEN v_rec.state = 'scheduled' AND v_rec.starts_at <= statement_timestamp() AND v_rec.ends_at > statement_timestamp() THEN 'active'
    WHEN v_rec.state = 'scheduled' AND v_rec.ends_at <= statement_timestamp() THEN 'settlement_pending'
    ELSE v_rec.state
  END;

  v_gift_snapshot := CASE
    WHEN v_rec.featured_gift_id IS NULL THEN COALESCE(v_rec.gift_snapshot, '{}'::jsonb)
    WHEN (v_rec.gift_snapshot ? 'cost') THEN v_rec.gift_snapshot
    ELSE v_rec.gift_snapshot || jsonb_build_object('cost', v_rec.catalog_cost)
  END;

  IF v_rec.competition_type = 'daily_voice_rooms' THEN
    v_room_rules := COALESCE(
      v_rec.configuration->'room_rules',
      '{"min_qualified_speakers":6,"min_unmuted_seconds":600,"visitor_points":15,"visitor_cap":40,"speaker_points":25,"speaker_cap":20,"chatter_points":5,"chatter_cap":60}'::jsonb
    );
  END IF;

  IF v_rec.competition_type LIKE 'broadcaster_%' THEN
    v_broadcast_rules := COALESCE(
      v_rec.configuration->'broadcast_rules',
      jsonb_build_object(
        'min_broadcast_minutes', CASE v_rec.competition_type WHEN 'broadcaster_daily' THEN 15 WHEN 'broadcaster_weekly' THEN 60 WHEN 'broadcaster_monthly' THEN 240 ELSE 1200 END,
        'min_unique_viewers', CASE v_rec.competition_type WHEN 'broadcaster_daily' THEN 5 WHEN 'broadcaster_weekly' THEN 15 WHEN 'broadcaster_monthly' THEN 40 ELSE 120 END,
        'min_viewer_seconds', 120,
        'viewer_points', 10,
        'viewer_cap_per_broadcast', 40,
        'chatter_points', 8,
        'chatter_cap_per_broadcast', 50,
        'emoji_points', 3,
        'emoji_cap_per_broadcast', 60,
        'follower_points', 20,
        'follower_cap_per_cycle', CASE v_rec.competition_type WHEN 'broadcaster_daily' THEN 40 WHEN 'broadcaster_weekly' THEN 150 WHEN 'broadcaster_monthly' THEN 500 ELSE 2000 END,
        'pk_win_points', 100,
        'pk_win_cap_per_cycle', CASE v_rec.competition_type WHEN 'broadcaster_daily' THEN 20 WHEN 'broadcaster_weekly' THEN 60 WHEN 'broadcaster_monthly' THEN 150 ELSE 500 END,
        'gift_coin_weight_pct', 20,
        'gift_points_cap_per_cycle', CASE v_rec.competition_type WHEN 'broadcaster_daily' THEN 500 WHEN 'broadcaster_weekly' THEN 2000 WHEN 'broadcaster_monthly' THEN 6000 ELSE 20000 END
      )
    );
  END IF;

  IF v_rec.competition_type LIKE 'video_creator_%' THEN
    v_creator_rules := COALESCE(
      v_rec.configuration->'creator_rules',
      jsonb_build_object(
        'min_videos_count', CASE v_rec.competition_type WHEN 'video_creator_daily' THEN 1 WHEN 'video_creator_weekly' THEN 2 WHEN 'video_creator_monthly' THEN 4 ELSE 12 END,
        'min_unique_engagers', CASE v_rec.competition_type WHEN 'video_creator_daily' THEN 5 WHEN 'video_creator_weekly' THEN 15 WHEN 'video_creator_monthly' THEN 40 ELSE 120 END,
        'completed_view_points', 4,
        'view_points', 1,
        'like_points', 3,
        'comment_points', 8,
        'save_points', 12,
        'share_points', 15,
        'gift_coin_weight_pct', 20,
        'gift_points_cap_per_cycle', CASE v_rec.competition_type WHEN 'video_creator_daily' THEN 500 WHEN 'video_creator_weekly' THEN 2000 WHEN 'video_creator_monthly' THEN 6000 ELSE 20000 END
      )
    );
  END IF;

  v_rewards_granted := (
    v_rec.state IN ('settled', 'archived')
    AND v_rec.cancellation_reason IS NULL
    AND (
      v_rec.settled_comp_id IS NOT NULL
      OR EXISTS (SELECT 1 FROM famo_competitions.trial_stops ts WHERE ts.competition_id = v_rec.id AND ts.decision = 'award')
    )
  );

  v_rewards_completed_at := COALESCE(
    v_rec.settled_at,
    (SELECT (ts.summary->>'completed_at')::timestamptz FROM famo_competitions.trial_stops ts WHERE ts.competition_id = v_rec.id AND ts.decision = 'award')
  );

  SELECT ts.decision INTO v_stop_decision
  FROM famo_competitions.trial_stops ts
  WHERE ts.competition_id = v_rec.id;

  SELECT coalesce(jsonb_agg(
    jsonb_build_object(
      'id', t.id,
      'mode', t.mode,
      'rank_from', t.rank_from,
      'rank_to', t.rank_to,
      'rewards', t.rewards
    ) ORDER BY t.mode, t.rank_from
  ), '[]'::jsonb)
  INTO v_reward_tiers
  FROM famo_competitions.reward_tiers t
  WHERE t.competition_id = v_rec.id;

  RETURN jsonb_build_object(
    'id', v_rec.id,
    'series_id', v_rec.series_id,
    'competition_type', v_rec.competition_type,
    'horizon', v_horizon,
    'scoring_unit', v_scoring_unit,
    'title', v_rec.title,
    'cycle_date', v_rec.cycle_date,
    'timezone', v_rec.timezone,
    'starts_at', v_rec.starts_at,
    'ends_at', v_rec.ends_at,
    'revision', v_rec.revision,
    'state', v_eff_state,
    'featured_gift_id', v_rec.featured_gift_id::text,
    'gift_snapshot', v_gift_snapshot,
    'room_rules', v_room_rules,
    'broadcast_rules', v_broadcast_rules,
    'creator_rules', v_creator_rules,
    'banner', v_rec.banner,
    'is_trial', v_rec.is_trial,
    'auto_published', v_rec.auto_published,
    'auto_settle', v_rec.auto_settle,
    'eligibility_text', v_rec.eligibility_text,
    'leaderboard_display_limit', v_rec.leaderboard_display_limit,
    'cancellation_reason', v_rec.cancellation_reason,
    'contract_version', 'gift_acceptance_v1',
    'closed_at', v_rec.closed_at,
    'accepted_gift_quantity', v_qty::text,
    'accepted_coin_volume', v_coins::text,
    'participants_count', v_participants,
    'rewards_granted', v_rewards_granted,
    'rewards_completed_at', v_rewards_completed_at,
    'stop_decision', v_stop_decision,
    'reward_tiers', v_reward_tiers
  );
END
$function$;
