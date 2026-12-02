-- Phase 3 (FAMO-000023): Full Demo Accounts Control Center + Famo Crush Demo Enrollment FK Fix
-- 100% Additive & Idempotent

-- ---------------------------------------------------------------------------
-- 1. Fix Famo Crush "Create Game Profile" for No-Email Test Accounts
--    All 231 no-email test profiles live in public.profiles without auth.users rows.
-- ---------------------------------------------------------------------------
ALTER TABLE famo_private.dating_reserved_ids
  DROP CONSTRAINT IF EXISTS dating_reserved_ids_user_id_fkey,
  ADD CONSTRAINT dating_reserved_ids_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE famo_private.dating_profiles
  DROP CONSTRAINT IF EXISTS dating_profiles_user_id_fkey,
  ADD CONSTRAINT dating_profiles_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- 2. Extend demo_visitor_settings with Online Presence & Active Circle Policy
-- ---------------------------------------------------------------------------
ALTER TABLE public.demo_visitor_settings
  ADD COLUMN IF NOT EXISTS online_presence_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS online_min_count integer NOT NULL DEFAULT 12,
  ADD COLUMN IF NOT EXISTS online_max_count integer NOT NULL DEFAULT 28,
  ADD COLUMN IF NOT EXISTS online_rotation_minutes integer NOT NULL DEFAULT 8,
  ADD COLUMN IF NOT EXISTS show_in_active_circle boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS online_last_tick_at timestamptz;

INSERT INTO public.demo_visitor_settings (id, enabled)
VALUES (1, false)
ON CONFLICT (id) DO NOTHING;

-- Ensure Realtime streams settings changes to open voice rooms and live broadcasts
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.demo_visitor_settings;
EXCEPTION WHEN duplicate_object OR undefined_object THEN
  NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Online Presence Rotation Engine & Scheduled Job
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.demo_online_presence_tick(p_force_refresh boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_cutoff timestamptz := v_now - interval '3 minutes';
  v_min integer := 12;
  v_max integer := 28;
  v_target integer := 0;
  v_current integer := 0;
  v_need integer := 0;
  v_excess integer := 0;
  v_rotate_out integer := 0;
  v_final_count integer := 0;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(909031);

  SELECT * INTO v_cfg
  FROM public.demo_visitor_settings
  WHERE id = 1;

  IF NOT FOUND OR NOT COALESCE(v_cfg.online_presence_enabled, false) THEN
    UPDATE public.profiles p
       SET last_seen = v_now - interval '4 hours',
           last_seen_at = v_now - interval '4 hours'
     WHERE famo_private.is_demo_visitor_account(p.id)
       AND (
         COALESCE(p.last_seen_at, '-infinity'::timestamptz) > v_now - interval '3 hours'
         OR COALESCE(p.last_seen, '-infinity'::timestamptz) > v_now - interval '3 hours'
       );

    UPDATE public.demo_visitor_settings
       SET online_last_tick_at = v_now
     WHERE id = 1;

    RETURN jsonb_build_object(
      'enabled', false,
      'online_count', 0,
      'target_count', 0
    );
  END IF;

  v_min := GREATEST(1, LEAST(COALESCE(v_cfg.online_min_count, 12), 120));
  v_max := GREATEST(v_min, LEAST(COALESCE(v_cfg.online_max_count, 28), 120));
  v_target := v_min + floor(random() * (v_max - v_min + 1))::integer;

  -- Refresh currently online accounts slightly or rotate ~25% out naturally
  SELECT count(*)::integer INTO v_current
  FROM public.profiles p
  WHERE famo_private.is_demo_visitor_account(p.id)
    AND COALESCE(p.is_blocked, false) = false
    AND GREATEST(COALESCE(p.last_seen_at, '-infinity'::timestamptz), COALESCE(p.last_seen, '-infinity'::timestamptz)) > v_cutoff;

  IF v_current > v_max THEN
    v_excess := v_current - v_max;
    UPDATE public.profiles p
       SET last_seen = v_now - interval '4 hours',
           last_seen_at = v_now - interval '4 hours'
     WHERE p.id IN (
       SELECT pr.id
       FROM public.profiles pr
       WHERE famo_private.is_demo_visitor_account(pr.id)
         AND GREATEST(COALESCE(pr.last_seen_at, '-infinity'::timestamptz), COALESCE(pr.last_seen, '-infinity'::timestamptz)) > v_cutoff
       ORDER BY GREATEST(COALESCE(pr.last_seen_at, '-infinity'::timestamptz), COALESCE(pr.last_seen, '-infinity'::timestamptz)) ASC
       LIMIT v_excess
     );
  ELSIF v_current > 0 AND (p_force_refresh OR random() < 0.55) THEN
    v_rotate_out := GREATEST(1, floor(v_current * 0.25)::integer);
    UPDATE public.profiles p
       SET last_seen = v_now - interval '4 hours',
           last_seen_at = v_now - interval '4 hours'
     WHERE p.id IN (
       SELECT pr.id
       FROM public.profiles pr
       WHERE famo_private.is_demo_visitor_account(pr.id)
         AND GREATEST(COALESCE(pr.last_seen_at, '-infinity'::timestamptz), COALESCE(pr.last_seen, '-infinity'::timestamptz)) > v_cutoff
       ORDER BY random()
       LIMIT v_rotate_out
     );
  END IF;

  -- Keep remaining online accounts visibly fresh
  UPDATE public.profiles p
     SET last_seen = v_now - (random() * interval '75 seconds'),
         last_seen_at = v_now - (random() * interval '75 seconds')
   WHERE famo_private.is_demo_visitor_account(p.id)
     AND COALESCE(p.is_blocked, false) = false
     AND GREATEST(COALESCE(p.last_seen_at, '-infinity'::timestamptz), COALESCE(p.last_seen, '-infinity'::timestamptz)) > v_cutoff;

  SELECT count(*)::integer INTO v_current
  FROM public.profiles p
  WHERE famo_private.is_demo_visitor_account(p.id)
    AND COALESCE(p.is_blocked, false) = false
    AND GREATEST(COALESCE(p.last_seen_at, '-infinity'::timestamptz), COALESCE(p.last_seen, '-infinity'::timestamptz)) > v_cutoff;

  v_need := GREATEST(0, v_target - v_current);

  IF v_need > 0 THEN
    UPDATE public.profiles p
       SET last_seen = v_now - (random() * interval '90 seconds'),
           last_seen_at = v_now - (random() * interval '90 seconds')
     WHERE p.id IN (
       SELECT pr.id
       FROM public.profiles pr
       WHERE famo_private.is_demo_visitor_account(pr.id)
         AND COALESCE(pr.is_blocked, false) = false
         AND NULLIF(pg_catalog.btrim(coalesce(pr.name, '')), '') IS NOT NULL
         AND pr.name NOT ILIKE '%QA%'
         AND pr.name NOT ILIKE '%test%'
         AND pr.name !~ '[()]'
         AND GREATEST(COALESCE(pr.last_seen_at, '-infinity'::timestamptz), COALESCE(pr.last_seen, '-infinity'::timestamptz)) <= v_cutoff
       ORDER BY (NULLIF(pg_catalog.btrim(coalesce(pr.avatar_url, '')), '') IS NOT NULL) DESC, random()
       LIMIT v_need
     );
  END IF;

  UPDATE public.demo_visitor_settings
     SET online_last_tick_at = v_now
   WHERE id = 1;

  SELECT count(*)::integer INTO v_final_count
  FROM public.profiles p
  WHERE famo_private.is_demo_visitor_account(p.id)
    AND COALESCE(p.is_blocked, false) = false
    AND GREATEST(COALESCE(p.last_seen_at, '-infinity'::timestamptz), COALESCE(p.last_seen, '-infinity'::timestamptz)) > v_cutoff;

  RETURN jsonb_build_object(
    'enabled', true,
    'online_count', v_final_count,
    'target_count', v_target
  );
END;
$function$;

DO $$
DECLARE
  v_jobid integer;
BEGIN
  FOR v_jobid IN SELECT jobid FROM cron.job WHERE jobname = 'famo-demo-online-presence'
  LOOP
    PERFORM cron.unschedule(v_jobid);
  END LOOP;
  PERFORM cron.schedule(
    'famo-demo-online-presence',
    '*/2 * * * *',
    'SELECT famo_private.demo_online_presence_tick(false);'
  );
EXCEPTION WHEN undefined_table OR insufficient_privilege THEN
  NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Update get_active_social_circle with Logical Demo Policy
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_active_social_circle(p_limit integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(COALESCE(p_limit, 30), 1), 60);
  v_allow_demo_circle boolean := false;
  v_people jsonb := '[]'::jsonb;
  v_online_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'online_count', 0, 'people', '[]'::jsonb);
  END IF;

  SELECT (COALESCE(s.online_presence_enabled, false) AND COALESCE(s.show_in_active_circle, true))
    INTO v_allow_demo_circle
    FROM public.demo_visitor_settings s
   WHERE s.id = 1;

  v_allow_demo_circle := COALESCE(v_allow_demo_circle, false);

  WITH friend_ids AS (
    SELECT CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END AS target_id
    FROM public.user_friends f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ),
  follow_ids AS (
    SELECT uf.following_id AS target_id
    FROM public.user_follows uf
    WHERE uf.follower_id = v_uid
  ),
  circle_ids AS (
    SELECT
      target_id,
      EXISTS(SELECT 1 FROM friend_ids fr WHERE fr.target_id = u.target_id) AS is_friend,
      EXISTS(SELECT 1 FROM follow_ids fl WHERE fl.target_id = u.target_id) AS is_following,
      false AS is_suggested
    FROM (
      SELECT target_id FROM friend_ids
      UNION
      SELECT target_id FROM follow_ids
    ) u
    WHERE u.target_id IS NOT NULL AND u.target_id <> v_uid
  ),
  mutual_friend_counts AS (
    SELECT
      CASE WHEN f2.requester_id = fr.target_id THEN f2.addressee_id ELSE f2.requester_id END AS candidate_id,
      count(DISTINCT fr.target_id)::integer AS mutual_count
    FROM friend_ids fr
    JOIN public.user_friends f2
      ON f2.status = 'accepted'
     AND (f2.requester_id = fr.target_id OR f2.addressee_id = fr.target_id)
    GROUP BY 1
  ),
  recent_posts AS (
    SELECT
      p.user_id AS candidate_id,
      count(*)::integer AS recent_post_count,
      COALESCE(sum(least(COALESCE(p.view_count, 0), 3000)), 0)::integer AS total_views
    FROM public.posts p
    WHERE COALESCE(p.is_active, true) = true
      AND COALESCE(p.is_public, true) = true
      AND p.created_at > now() - interval '60 days'
      AND p.user_id IS NOT NULL
      AND p.user_id <> v_uid
    GROUP BY p.user_id
  ),
  follower_totals AS (
    SELECT uf.following_id AS candidate_id, count(*)::integer AS followers_count
    FROM public.user_follows uf
    GROUP BY uf.following_id
  ),
  real_suggested AS (
    SELECT
      pr.id AS target_id,
      false AS is_friend,
      false AS is_following,
      true AS is_suggested,
      0 AS demo_rank
    FROM public.profiles pr
    LEFT JOIN mutual_friend_counts mfc ON mfc.candidate_id = pr.id
    LEFT JOIN recent_posts rp ON rp.candidate_id = pr.id
    LEFT JOIN follower_totals ft ON ft.candidate_id = pr.id
    WHERE pr.id <> v_uid
      AND COALESCE(pr.is_blocked, false) = false
      AND NOT famo_private.is_demo_visitor_account(pr.id)
      AND NOT EXISTS (SELECT 1 FROM circle_ids ci WHERE ci.target_id = pr.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
      AND (
        COALESCE(mfc.mutual_count, 0) > 0
        OR COALESCE(rp.recent_post_count, 0) > 0
        OR COALESCE(ft.followers_count, 0) > 0
        OR GREATEST(pr.last_seen_at, pr.last_seen) > now() - interval '30 days'
        OR EXISTS (
          SELECT 1 FROM famo_private.broadcasts b
          WHERE b.host_id = pr.id AND b.qa_test = false AND b.ended_at IS NULL AND b.state IN ('live', 'reconnecting')
        )
        OR EXISTS (
          SELECT 1 FROM public.live_room_participants lrp
          JOIN public.live_rooms lr ON lr.id = lrp.room_id
          WHERE lrp.user_id = pr.id AND lrp.left_at IS NULL AND COALESCE(lrp.is_banned, false) = false
            AND lrp.last_seen_at > now() - interval '3 minutes'
            AND lr.status = 'active' AND lr.is_active = true AND lr.visibility = 'public'
        )
      )
    ORDER BY
      COALESCE(mfc.mutual_count, 0) DESC,
      (COALESCE(rp.recent_post_count, 0) * 8 + COALESCE(ft.followers_count, 0) * 2 + LEAST(COALESCE(rp.total_views, 0), 3000) / 30) DESC,
      GREATEST(pr.last_seen_at, pr.last_seen) DESC NULLS LAST
    LIMIT 24
  ),
  demo_suggested AS (
    SELECT
      pr.id AS target_id,
      false AS is_friend,
      false AS is_following,
      true AS is_suggested,
      1 AS demo_rank
    FROM public.profiles pr
    WHERE v_allow_demo_circle = true
      AND pr.id <> v_uid
      AND COALESCE(pr.is_blocked, false) = false
      AND famo_private.is_demo_visitor_account(pr.id)
      AND NULLIF(pg_catalog.btrim(coalesce(pr.name, '')), '') IS NOT NULL
      AND pr.name NOT ILIKE '%QA%'
      AND pr.name NOT ILIKE '%test%'
      AND pr.name !~ '[()]'
      AND GREATEST(COALESCE(pr.last_seen_at, '-infinity'::timestamptz), COALESCE(pr.last_seen, '-infinity'::timestamptz)) > now() - interval '3 minutes'
      AND NOT EXISTS (SELECT 1 FROM circle_ids ci WHERE ci.target_id = pr.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
    ORDER BY GREATEST(pr.last_seen_at, pr.last_seen) DESC NULLS LAST
    LIMIT 8
  ),
  combined_ids AS (
    SELECT target_id, is_friend, is_following, is_suggested, 0 AS demo_rank FROM circle_ids
    UNION ALL
    SELECT target_id, is_friend, is_following, is_suggested, demo_rank FROM real_suggested
    UNION ALL
    SELECT target_id, is_friend, is_following, is_suggested, demo_rank FROM demo_suggested
  ),
  enriched AS (
    SELECT
      pr.id AS user_id,
      pr.profile_id,
      COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || COALESCE(pr.profile_id::text, '0')) AS name,
      pr.avatar_url,
      (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())) AS verified,
      (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS is_vip,
      COALESCE(NULLIF(w.level, 0), 1) AS level,
      GREATEST(pr.last_seen_at, pr.last_seen) AS last_active_at,
      ci.is_friend,
      ci.is_following,
      ci.is_suggested,
      ci.demo_rank,
      COALESCE(mfc.mutual_count, 0) AS mutual_count,
      (COALESCE(rp.recent_post_count, 0) * 8 + COALESCE(ft.followers_count, 0) * 2 + LEAST(COALESCE(rp.total_views, 0), 3000) / 30)::integer AS engagement_score,
      (
        SELECT b.id
        FROM famo_private.broadcasts b
        WHERE b.host_id = pr.id
          AND b.qa_test = false
          AND b.ended_at IS NULL
          AND b.state IN ('live', 'reconnecting')
        ORDER BY b.started_at DESC NULLS LAST
        LIMIT 1
      ) AS live_broadcast_id,
      (
        SELECT lr.id
        FROM public.live_room_participants lrp
        JOIN public.live_rooms lr ON lr.id = lrp.room_id
        WHERE lrp.user_id = pr.id
          AND lrp.left_at IS NULL
          AND COALESCE(lrp.is_banned, false) = false
          AND lrp.last_seen_at > now() - interval '3 minutes'
          AND lr.status = 'active'
          AND lr.is_active = true
          AND lr.visibility = 'public'
        ORDER BY lrp.last_seen_at DESC
        LIMIT 1
      ) AS active_room_id
    FROM combined_ids ci
    JOIN public.profiles pr ON pr.id = ci.target_id
    LEFT JOIN public.wallets w ON w.user_id = pr.id
    LEFT JOIN mutual_friend_counts mfc ON mfc.candidate_id = pr.id
    LEFT JOIN recent_posts rp ON rp.candidate_id = pr.id
    LEFT JOIN follower_totals ft ON ft.candidate_id = pr.id
    WHERE COALESCE(pr.is_blocked, false) = false
      AND (NOT famo_private.is_demo_visitor_account(pr.id) OR v_allow_demo_circle)
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
  ),
  scored AS (
    SELECT
      e.*,
      (
        e.live_broadcast_id IS NOT NULL
        OR e.active_room_id IS NOT NULL
        OR (e.last_active_at IS NOT NULL AND e.last_active_at > now() - interval '3 minutes')
      ) AS is_online
    FROM enriched e
    ORDER BY
      (e.live_broadcast_id IS NOT NULL) DESC,
      (e.active_room_id IS NOT NULL) DESC,
      (e.demo_rank = 0) DESC,
      (
        e.live_broadcast_id IS NOT NULL
        OR e.active_room_id IS NOT NULL
        OR (e.last_active_at IS NOT NULL AND e.last_active_at > now() - interval '3 minutes')
      ) DESC,
      (e.is_friend OR e.is_following) DESC,
      e.is_friend DESC,
      e.mutual_count DESC,
      e.engagement_score DESC,
      e.last_active_at DESC NULLS LAST
    LIMIT v_lim
  )
  SELECT
    COALESCE(count(*) FILTER (WHERE is_online), 0)::integer,
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'user_id', user_id,
        'profile_id', profile_id,
        'name', name,
        'avatar_url', avatar_url,
        'verified', verified,
        'is_vip', is_vip,
        'level', level,
        'last_active_at', last_active_at,
        'is_friend', is_friend,
        'is_following', is_following,
        'is_suggested', is_suggested,
        'is_online', is_online,
        'live_broadcast_id', live_broadcast_id,
        'active_room_id', active_room_id
      )
    ), '[]'::jsonb)
  INTO v_online_count, v_people
  FROM scored;

  RETURN jsonb_build_object(
    'success', true,
    'online_count', v_online_count,
    'people', v_people
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Targeted Demo Visits Table & Instant Realtime Support
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.demo_targeted_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  surface text NOT NULL CHECK (surface IN ('voice_room', 'broadcast')),
  context_id uuid NOT NULL,
  target_count integer NOT NULL CHECK (target_count BETWEEN 1 AND 50),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 240),
  starts_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_at timestamptz NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_demo_targeted_active_unique
  ON public.demo_targeted_visits (surface, context_id)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_demo_targeted_active_lookup
  ON public.demo_targeted_visits (surface, context_id, ends_at)
  WHERE is_active = true;

ALTER TABLE public.demo_targeted_visits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS demo_targeted_visits_select_authenticated ON public.demo_targeted_visits;
CREATE POLICY demo_targeted_visits_select_authenticated
  ON public.demo_targeted_visits
  FOR SELECT
  TO authenticated
  USING (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.demo_targeted_visits;
EXCEPTION WHEN duplicate_object OR undefined_object THEN
  NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. Upgrade Config, Evacuation, Counts & Tick RPCs (Targeted + Random + Online)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_demo_visitor_config()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_pool_count integer := 0;
  v_active_total integer := 0;
  v_active_rooms integer := 0;
  v_active_broadcasts integer := 0;
  v_online_now integer := 0;
  v_targeted_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.demo_visitor_sessions
   WHERE leave_after <= v_now;

  UPDATE public.demo_targeted_visits
     SET is_active = false, updated_at = v_now
   WHERE is_active = true AND ends_at <= v_now;

  INSERT INTO public.demo_visitor_settings (id, enabled)
  VALUES (1, false)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1;

  SELECT count(*)::integer
    INTO v_pool_count
    FROM public.profiles p
   WHERE famo_private.is_demo_visitor_account(p.id)
     AND COALESCE(p.is_blocked, false) = false
     AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
     AND p.name NOT ILIKE '%QA%'
     AND p.name NOT ILIKE '%test%'
     AND p.name !~ '[()]';

  SELECT count(*)::integer
    INTO v_online_now
    FROM public.profiles p
   WHERE famo_private.is_demo_visitor_account(p.id)
     AND COALESCE(p.is_blocked, false) = false
     AND GREATEST(COALESCE(p.last_seen_at, '-infinity'::timestamptz), COALESCE(p.last_seen, '-infinity'::timestamptz)) > v_now - interval '3 minutes';

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE surface = 'voice_room')::integer,
    count(*) FILTER (WHERE surface = 'broadcast')::integer
    INTO v_active_total, v_active_rooms, v_active_broadcasts
    FROM public.demo_visitor_sessions
   WHERE leave_after > v_now;

  SELECT count(*)::integer
    INTO v_targeted_count
    FROM public.demo_targeted_visits
   WHERE is_active = true AND ends_at > v_now;

  RETURN jsonb_build_object(
    'enabled', v_cfg.enabled,
    'apply_to_voice_rooms', v_cfg.apply_to_voice_rooms,
    'apply_to_broadcasts', v_cfg.apply_to_broadcasts,
    'min_visitors_per_surface', v_cfg.min_visitors_per_surface,
    'max_visitors_per_surface', v_cfg.max_visitors_per_surface,
    'min_stay_seconds', v_cfg.min_stay_seconds,
    'max_stay_seconds', v_cfg.max_stay_seconds,
    'online_presence_enabled', COALESCE(v_cfg.online_presence_enabled, false),
    'online_min_count', COALESCE(v_cfg.online_min_count, 12),
    'online_max_count', COALESCE(v_cfg.online_max_count, 28),
    'online_rotation_minutes', COALESCE(v_cfg.online_rotation_minutes, 8),
    'show_in_active_circle', COALESCE(v_cfg.show_in_active_circle, true),
    'online_now_count', v_online_now,
    'online_last_tick_at', v_cfg.online_last_tick_at,
    'active_targeted_visits_count', v_targeted_count,
    'pool_count', v_pool_count,
    'active_sessions_count', v_active_total,
    'voice_room_sessions_count', v_active_rooms,
    'broadcast_sessions_count', v_active_broadcasts,
    'updated_by', v_cfg.updated_by,
    'updated_at', v_cfg.updated_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_demo_visitor_config(p_patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_enabled boolean;
  v_voice boolean;
  v_broadcast boolean;
  v_min_v integer;
  v_max_v integer;
  v_min_stay integer;
  v_max_stay integer;
  v_online_enabled boolean;
  v_online_min integer;
  v_online_max integer;
  v_rotation_min integer;
  v_show_circle boolean;
  v_online_changed boolean := false;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.demo_visitor_settings (id, enabled)
  VALUES (1, false)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1 FOR UPDATE;

  v_enabled := CASE WHEN p_patch ? 'enabled' THEN COALESCE((p_patch->>'enabled')::boolean, false) ELSE v_cfg.enabled END;
  v_voice := CASE WHEN p_patch ? 'apply_to_voice_rooms' THEN COALESCE((p_patch->>'apply_to_voice_rooms')::boolean, true) ELSE v_cfg.apply_to_voice_rooms END;
  v_broadcast := CASE WHEN p_patch ? 'apply_to_broadcasts' THEN COALESCE((p_patch->>'apply_to_broadcasts')::boolean, true) ELSE v_cfg.apply_to_broadcasts END;

  v_min_v := CASE WHEN p_patch ? 'min_visitors_per_surface' THEN COALESCE((p_patch->>'min_visitors_per_surface')::integer, v_cfg.min_visitors_per_surface) ELSE v_cfg.min_visitors_per_surface END;
  v_max_v := CASE WHEN p_patch ? 'max_visitors_per_surface' THEN COALESCE((p_patch->>'max_visitors_per_surface')::integer, v_cfg.max_visitors_per_surface) ELSE v_cfg.max_visitors_per_surface END;
  v_min_v := GREATEST(0, LEAST(v_min_v, 50));
  v_max_v := GREATEST(GREATEST(1, v_min_v), LEAST(v_max_v, 50));

  v_min_stay := CASE WHEN p_patch ? 'min_stay_seconds' THEN COALESCE((p_patch->>'min_stay_seconds')::integer, v_cfg.min_stay_seconds) ELSE v_cfg.min_stay_seconds END;
  v_max_stay := CASE WHEN p_patch ? 'max_stay_seconds' THEN COALESCE((p_patch->>'max_stay_seconds')::integer, v_cfg.max_stay_seconds) ELSE v_cfg.max_stay_seconds END;
  v_min_stay := GREATEST(10, LEAST(v_min_stay, 3600));
  v_max_stay := GREATEST(GREATEST(15, v_min_stay), LEAST(v_max_stay, 7200));

  v_online_enabled := CASE WHEN p_patch ? 'online_presence_enabled' THEN COALESCE((p_patch->>'online_presence_enabled')::boolean, false) ELSE COALESCE(v_cfg.online_presence_enabled, false) END;
  v_online_min := CASE WHEN p_patch ? 'online_min_count' THEN COALESCE((p_patch->>'online_min_count')::integer, COALESCE(v_cfg.online_min_count, 12)) ELSE COALESCE(v_cfg.online_min_count, 12) END;
  v_online_max := CASE WHEN p_patch ? 'online_max_count' THEN COALESCE((p_patch->>'online_max_count')::integer, COALESCE(v_cfg.online_max_count, 28)) ELSE COALESCE(v_cfg.online_max_count, 28) END;
  v_online_min := GREATEST(1, LEAST(v_online_min, 120));
  v_online_max := GREATEST(v_online_min, LEAST(v_online_max, 120));
  v_rotation_min := CASE WHEN p_patch ? 'online_rotation_minutes' THEN COALESCE((p_patch->>'online_rotation_minutes')::integer, COALESCE(v_cfg.online_rotation_minutes, 8)) ELSE COALESCE(v_cfg.online_rotation_minutes, 8) END;
  v_rotation_min := GREATEST(2, LEAST(v_rotation_min, 60));
  v_show_circle := CASE WHEN p_patch ? 'show_in_active_circle' THEN COALESCE((p_patch->>'show_in_active_circle')::boolean, true) ELSE COALESCE(v_cfg.show_in_active_circle, true) END;

  v_online_changed := (
    v_online_enabled IS DISTINCT FROM COALESCE(v_cfg.online_presence_enabled, false)
    OR v_online_min IS DISTINCT FROM COALESCE(v_cfg.online_min_count, 12)
    OR v_online_max IS DISTINCT FROM COALESCE(v_cfg.online_max_count, 28)
  );

  UPDATE public.demo_visitor_settings
     SET enabled = v_enabled,
         apply_to_voice_rooms = v_voice,
         apply_to_broadcasts = v_broadcast,
         min_visitors_per_surface = v_min_v,
         max_visitors_per_surface = v_max_v,
         min_stay_seconds = v_min_stay,
         max_stay_seconds = v_max_stay,
         online_presence_enabled = v_online_enabled,
         online_min_count = v_online_min,
         online_max_count = v_online_max,
         online_rotation_minutes = v_rotation_min,
         show_in_active_circle = v_show_circle,
         updated_by = v_uid,
         updated_at = v_now
   WHERE id = 1;

  -- Immediately clear non-targeted random sessions when disabled
  IF NOT v_enabled THEN
    DELETE FROM public.demo_visitor_sessions s
     WHERE NOT EXISTS (
       SELECT 1 FROM public.demo_targeted_visits tv
       WHERE tv.is_active = true
         AND tv.ends_at > v_now
         AND tv.surface = s.surface
         AND tv.context_id = s.context_id
     );
  ELSE
    IF NOT v_voice THEN
      DELETE FROM public.demo_visitor_sessions s
       WHERE s.surface = 'voice_room'
         AND NOT EXISTS (
           SELECT 1 FROM public.demo_targeted_visits tv
           WHERE tv.is_active = true
             AND tv.ends_at > v_now
             AND tv.surface = 'voice_room'
             AND tv.context_id = s.context_id
         );
    END IF;
    IF NOT v_broadcast THEN
      DELETE FROM public.demo_visitor_sessions s
       WHERE s.surface = 'broadcast'
         AND NOT EXISTS (
           SELECT 1 FROM public.demo_targeted_visits tv
           WHERE tv.is_active = true
             AND tv.ends_at > v_now
             AND tv.surface = 'broadcast'
             AND tv.context_id = s.context_id
         );
    END IF;
  END IF;

  IF v_online_changed THEN
    PERFORM famo_private.demo_online_presence_tick(true);
  END IF;

  RETURN public.get_demo_visitor_config();
END;
$function$;

CREATE OR REPLACE FUNCTION public.trigger_demo_online_refresh()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  PERFORM famo_private.demo_online_presence_tick(true);
  RETURN public.get_demo_visitor_config();
END;
$function$;

CREATE OR REPLACE FUNCTION public.evacuate_demo_visitors(p_surface text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := NULLIF(lower(pg_catalog.btrim(coalesce(p_surface, ''))), '');
  v_now timestamptz := clock_timestamp();
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF v_surface IS NOT NULL AND v_surface NOT IN ('voice_room', 'broadcast') THEN
    RAISE EXCEPTION 'invalid_surface' USING ERRCODE = '22023';
  END IF;

  UPDATE public.demo_targeted_visits
     SET is_active = false,
         ends_at = v_now,
         updated_at = v_now
   WHERE is_active = true
     AND (v_surface IS NULL OR surface = v_surface);

  DELETE FROM public.demo_visitor_sessions
   WHERE v_surface IS NULL OR surface = v_surface;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'evacuated_count', v_count,
    'surface', v_surface
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_active_demo_visitor_counts(p_surface text DEFAULT 'voice_room'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := lower(pg_catalog.btrim(coalesce(p_surface, 'voice_room')));
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_global_allowed boolean := false;
  v_counts jsonb;
BEGIN
  IF v_uid IS NULL OR v_surface NOT IN ('voice_room', 'broadcast') THEN
    RETURN '{}'::jsonb;
  END IF;

  DELETE FROM public.demo_visitor_sessions WHERE leave_after <= v_now;

  UPDATE public.demo_targeted_visits
     SET is_active = false, updated_at = v_now
   WHERE is_active = true AND ends_at <= v_now;

  SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1;
  v_global_allowed := FOUND
    AND COALESCE(v_cfg.enabled, false)
    AND (
      (v_surface = 'voice_room' AND COALESCE(v_cfg.apply_to_voice_rooms, false))
      OR (v_surface = 'broadcast' AND COALESCE(v_cfg.apply_to_broadcasts, false))
    );

  SELECT COALESCE(jsonb_object_agg(context_id::text, cnt), '{}'::jsonb)
    INTO v_counts
    FROM (
      SELECT s.context_id, count(*)::integer AS cnt
        FROM public.demo_visitor_sessions s
       WHERE s.surface = v_surface
         AND s.leave_after > v_now
         AND (
           v_global_allowed
           OR EXISTS (
             SELECT 1 FROM public.demo_targeted_visits tv
              WHERE tv.is_active = true
                AND tv.ends_at > v_now
                AND tv.surface = v_surface
                AND tv.context_id = s.context_id
           )
         )
       GROUP BY s.context_id
    ) t;

  RETURN v_counts;
END;
$function$;

CREATE OR REPLACE FUNCTION public.tick_surface_demo_visitors(p_surface text, p_context_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := lower(pg_catalog.btrim(coalesce(p_surface, '')));
  v_cfg public.demo_visitor_settings%ROWTYPE;
  v_targeted public.demo_targeted_visits%ROWTYPE;
  v_has_targeted boolean := false;
  v_current integer := 0;
  v_min integer := 0;
  v_max integer := 0;
  v_target integer := 0;
  v_need integer := 0;
  v_excess integer := 0;
  v_now timestamptz := clock_timestamp();
  v_visitors jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  IF v_surface NOT IN ('voice_room', 'broadcast') OR p_context_id IS NULL THEN
    RAISE EXCEPTION 'invalid_surface_context' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    hashtextextended(v_surface || ':' || p_context_id::text, 909)
  );

  DELETE FROM public.demo_visitor_sessions
   WHERE leave_after <= v_now;

  UPDATE public.demo_targeted_visits
     SET is_active = false, updated_at = v_now
   WHERE is_active = true AND ends_at <= v_now;

  -- Validate target surface is still active
  IF v_surface = 'voice_room' THEN
    IF NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.id = p_context_id AND r.is_active = true) THEN
      DELETE FROM public.demo_visitor_sessions WHERE surface = 'voice_room' AND context_id = p_context_id;
      UPDATE public.demo_targeted_visits SET is_active = false, updated_at = v_now WHERE surface = 'voice_room' AND context_id = p_context_id AND is_active = true;
      RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
    END IF;
    IF NOT (
      COALESCE(public.room_admission_access(p_context_id), false)
      OR public.is_live_room_owner(p_context_id)
      OR COALESCE(famo_private.can_manage_rooms(), false)
    ) THEN
      RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM famo_private.broadcasts b
       WHERE b.id = p_context_id AND b.state IN ('preparing', 'live', 'reconnecting')
    ) THEN
      DELETE FROM public.demo_visitor_sessions WHERE surface = 'broadcast' AND context_id = p_context_id;
      UPDATE public.demo_targeted_visits SET is_active = false, updated_at = v_now WHERE surface = 'broadcast' AND context_id = p_context_id AND is_active = true;
      RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
    END IF;
  END IF;

  -- Priority 1: Check active Targeted Visit campaign for this room/broadcast
  SELECT * INTO v_targeted
    FROM public.demo_targeted_visits tv
   WHERE tv.surface = v_surface
     AND tv.context_id = p_context_id
     AND tv.is_active = true
     AND tv.ends_at > v_now
   ORDER BY tv.created_at DESC
   LIMIT 1;

  v_has_targeted := FOUND;

  IF NOT v_has_targeted THEN
    SELECT * INTO v_cfg FROM public.demo_visitor_settings WHERE id = 1;
    IF NOT FOUND
       OR NOT COALESCE(v_cfg.enabled, false)
       OR (v_surface = 'voice_room' AND NOT COALESCE(v_cfg.apply_to_voice_rooms, false))
       OR (v_surface = 'broadcast' AND NOT COALESCE(v_cfg.apply_to_broadcasts, false)) THEN
      DELETE FROM public.demo_visitor_sessions
       WHERE surface = v_surface AND context_id = p_context_id;
      RETURN jsonb_build_object('enabled', false, 'visitors', '[]'::jsonb);
    END IF;
    v_min := v_cfg.min_visitors_per_surface;
    v_max := v_cfg.max_visitors_per_surface;
  ELSE
    v_min := v_targeted.target_count;
    v_max := v_targeted.target_count;
  END IF;

  SELECT count(*)::integer
    INTO v_current
    FROM public.demo_visitor_sessions s
   WHERE s.surface = v_surface
     AND s.context_id = p_context_id
     AND s.leave_after > v_now;

  IF v_current > v_max THEN
    v_excess := v_current - v_max;
    DELETE FROM public.demo_visitor_sessions d
     WHERE d.id IN (
       SELECT s.id
         FROM public.demo_visitor_sessions s
        WHERE s.surface = v_surface
          AND s.context_id = p_context_id
        ORDER BY s.entered_at ASC
        LIMIT v_excess
     );
    v_current := v_max;
  END IF;

  v_target := v_min + floor(random() * (v_max - v_min + 1))::integer;

  IF v_current < v_min THEN
    v_need := GREATEST(v_min - v_current, v_target - v_current);
  ELSIF v_current < v_target AND (v_has_targeted OR random() < 0.75) THEN
    v_need := LEAST(CASE WHEN v_has_targeted THEN v_max ELSE 2 END, v_target - v_current);
  END IF;

  IF v_need > 0 THEN
    INSERT INTO public.demo_visitor_sessions (surface, context_id, user_id, entered_at, leave_after)
    SELECT
      v_surface,
      p_context_id,
      c.id,
      v_now,
      CASE
        WHEN v_has_targeted THEN v_targeted.ends_at
        ELSE v_now + make_interval(
          secs => (
            v_cfg.min_stay_seconds
            + floor(random() * (v_cfg.max_stay_seconds - v_cfg.min_stay_seconds + 1))::integer
          )
        )
      END
    FROM (
      SELECT p.id
        FROM public.profiles p
       WHERE famo_private.is_demo_visitor_account(p.id)
         AND COALESCE(p.is_blocked, false) = false
         AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
         AND p.name NOT ILIKE '%QA%'
         AND p.name NOT ILIKE '%test%'
         AND p.name !~ '[()]'
         AND NOT EXISTS (
           SELECT 1 FROM public.demo_visitor_sessions dvs WHERE dvs.user_id = p.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM public.live_room_participants lrp WHERE lrp.user_id = p.id AND lrp.left_at IS NULL
         )
         AND NOT EXISTS (
           SELECT 1 FROM famo_private.broadcasts b WHERE b.host_id = p.id AND b.state IN ('preparing', 'live', 'reconnecting')
         )
         AND (
           v_surface <> 'voice_room'
           OR NOT EXISTS (
             SELECT 1 FROM public.live_room_bans lrb
              WHERE lrb.room_id = p_context_id
                AND lrb.user_id = p.id
                AND lrb.is_active = true
                AND lrb.revoked_at IS NULL
           )
         )
       ORDER BY (NULLIF(pg_catalog.btrim(coalesce(p.avatar_url, '')), '') IS NOT NULL) DESC, random()
       LIMIT v_need
    ) c
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', s.user_id,
      'id', s.user_id,
      'name', COALESCE(NULLIF(p.name, ''), 'Guest'),
      'display_name', COALESCE(NULLIF(p.name, ''), 'Guest'),
      'avatar_url', p.avatar_url,
      'country', p.country,
      'vip_number', CASE WHEN COALESCE(p.is_vip, false) AND (p.vip_until IS NULL OR p.vip_until > v_now) THEN p.vip_number ELSE NULL END,
      'verified', (COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > v_now)),
      'is_demo_visitor', true,
      'entered_at', s.entered_at,
      'leave_after', s.leave_after
    )
    ORDER BY s.entered_at ASC
  ), '[]'::jsonb)
    INTO v_visitors
    FROM public.demo_visitor_sessions s
    JOIN public.profiles p ON p.id = s.user_id
   WHERE s.surface = v_surface
     AND s.context_id = p_context_id
     AND s.leave_after > v_now;

  RETURN jsonb_build_object(
    'enabled', true,
    'targeted', v_has_targeted,
    'visitors', v_visitors
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Admin RPCs for Targeted Demo Visits
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_demo_visit_targets()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_rooms jsonb;
  v_broadcasts jsonb;
  v_targeted jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.demo_visitor_sessions WHERE leave_after <= v_now;
  UPDATE public.demo_targeted_visits
     SET is_active = false, updated_at = v_now
   WHERE is_active = true AND ends_at <= v_now;

  SELECT COALESCE(jsonb_agg(r ORDER BY r.live_count DESC, r.created_at DESC), '[]'::jsonb)
    INTO v_rooms
    FROM (
      SELECT
        lr.id,
        lr.title,
        lr.status,
        lr.visibility,
        lr.created_at,
        pr.name AS host_name,
        pr.profile_id AS host_profile_id,
        (
          SELECT count(*)::integer
          FROM public.live_room_participants lrp
          WHERE lrp.room_id = lr.id
            AND lrp.left_at IS NULL
            AND COALESCE(lrp.last_seen_at, lrp.joined_at) > v_now - interval '3 minutes'
        ) AS live_count,
        (
          SELECT count(*)::integer
          FROM public.demo_visitor_sessions s
          WHERE s.surface = 'voice_room' AND s.context_id = lr.id AND s.leave_after > v_now
        ) AS demo_count
      FROM public.live_rooms lr
      LEFT JOIN public.profiles pr ON pr.id = lr.owner_user_id
      WHERE lr.is_active = true AND COALESCE(lr.status, 'active') = 'active'
      ORDER BY lr.created_at DESC
      LIMIT 40
    ) r;

  SELECT COALESCE(jsonb_agg(b ORDER BY b.live_count DESC, b.created_at DESC), '[]'::jsonb)
    INTO v_broadcasts
    FROM (
      SELECT
        br.id,
        COALESCE(NULLIF(pg_catalog.btrim(br.title), ''), pr.name, 'Live Stream') AS title,
        br.state,
        br.created_at,
        pr.name AS host_name,
        pr.profile_id AS host_profile_id,
        COALESCE(br.viewer_count, 0)::integer AS live_count,
        (
          SELECT count(*)::integer
          FROM public.demo_visitor_sessions s
          WHERE s.surface = 'broadcast' AND s.context_id = br.id AND s.leave_after > v_now
        ) AS demo_count
      FROM famo_private.broadcasts br
      LEFT JOIN public.profiles pr ON pr.id = br.host_id
      WHERE br.state IN ('preparing', 'live', 'reconnecting')
        AND br.ended_at IS NULL
        AND COALESCE(br.qa_test, false) = false
      ORDER BY br.created_at DESC
      LIMIT 30
    ) b;

  SELECT COALESCE(jsonb_agg(t ORDER BY t.created_at DESC), '[]'::jsonb)
    INTO v_targeted
    FROM (
      SELECT
        tv.id,
        tv.surface,
        tv.context_id,
        tv.target_count,
        tv.duration_minutes,
        tv.starts_at,
        tv.ends_at,
        tv.created_at,
        GREATEST(0, floor(extract(epoch FROM (tv.ends_at - v_now)))::integer) AS remaining_seconds,
        CASE
          WHEN tv.surface = 'voice_room' THEN (SELECT lr.title FROM public.live_rooms lr WHERE lr.id = tv.context_id)
          ELSE (SELECT COALESCE(NULLIF(pg_catalog.btrim(br.title), ''), 'Live Stream') FROM famo_private.broadcasts br WHERE br.id = tv.context_id)
        END AS title,
        (
          SELECT count(*)::integer
          FROM public.demo_visitor_sessions s
          WHERE s.surface = tv.surface AND s.context_id = tv.context_id AND s.leave_after > v_now
        ) AS active_demo_count
      FROM public.demo_targeted_visits tv
      WHERE tv.is_active = true AND tv.ends_at > v_now
    ) t;

  RETURN jsonb_build_object(
    'success', true,
    'active_rooms', v_rooms,
    'active_broadcasts', v_broadcasts,
    'targeted_visits', v_targeted
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.upsert_demo_targeted_visit(
  p_surface text,
  p_context_id uuid,
  p_target_count integer DEFAULT 5,
  p_duration_minutes integer DEFAULT 15
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_surface text := lower(pg_catalog.btrim(coalesce(p_surface, '')));
  v_count integer := GREATEST(1, LEAST(COALESCE(p_target_count, 5), 50));
  v_duration integer := GREATEST(1, LEAST(COALESCE(p_duration_minutes, 15), 240));
  v_now timestamptz := clock_timestamp();
  v_ends_at timestamptz := v_now + make_interval(mins => v_duration);
  v_current integer := 0;
  v_need integer := 0;
  v_excess integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF v_surface NOT IN ('voice_room', 'broadcast') OR p_context_id IS NULL THEN
    RAISE EXCEPTION 'invalid_surface_context' USING ERRCODE = '22023';
  END IF;

  IF v_surface = 'voice_room' THEN
    IF NOT EXISTS (SELECT 1 FROM public.live_rooms r WHERE r.id = p_context_id AND r.is_active = true) THEN
      RAISE EXCEPTION 'voice_room_not_active' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM famo_private.broadcasts b WHERE b.id = p_context_id AND b.state IN ('preparing', 'live', 'reconnecting') AND b.ended_at IS NULL) THEN
      RAISE EXCEPTION 'broadcast_not_active' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  UPDATE public.demo_targeted_visits
     SET is_active = false, updated_at = v_now
   WHERE surface = v_surface AND context_id = p_context_id AND is_active = true;

  INSERT INTO public.demo_targeted_visits (
    surface, context_id, target_count, duration_minutes, starts_at, ends_at, is_active, created_by
  )
  VALUES (
    v_surface, p_context_id, v_count, v_duration, v_now, v_ends_at, true, v_uid
  );

  -- Refresh existing session expiry & populate immediately to reach v_count
  UPDATE public.demo_visitor_sessions
     SET leave_after = v_ends_at
   WHERE surface = v_surface AND context_id = p_context_id;

  SELECT count(*)::integer INTO v_current
  FROM public.demo_visitor_sessions
  WHERE surface = v_surface AND context_id = p_context_id AND leave_after > v_now;

  IF v_current > v_count THEN
    v_excess := v_current - v_count;
    DELETE FROM public.demo_visitor_sessions d
     WHERE d.id IN (
       SELECT s.id FROM public.demo_visitor_sessions s
        WHERE s.surface = v_surface AND s.context_id = p_context_id
        ORDER BY s.entered_at ASC
        LIMIT v_excess
     );
  ELSIF v_current < v_count THEN
    v_need := v_count - v_current;
    INSERT INTO public.demo_visitor_sessions (surface, context_id, user_id, entered_at, leave_after)
    SELECT
      v_surface,
      p_context_id,
      c.id,
      v_now,
      v_ends_at
    FROM (
      SELECT p.id
        FROM public.profiles p
       WHERE famo_private.is_demo_visitor_account(p.id)
         AND COALESCE(p.is_blocked, false) = false
         AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
         AND p.name NOT ILIKE '%QA%'
         AND p.name NOT ILIKE '%test%'
         AND p.name !~ '[()]'
         AND NOT EXISTS (SELECT 1 FROM public.demo_visitor_sessions dvs WHERE dvs.user_id = p.id)
         AND NOT EXISTS (SELECT 1 FROM public.live_room_participants lrp WHERE lrp.user_id = p.id AND lrp.left_at IS NULL)
         AND NOT EXISTS (SELECT 1 FROM famo_private.broadcasts b WHERE b.host_id = p.id AND b.state IN ('preparing', 'live', 'reconnecting'))
       ORDER BY (NULLIF(pg_catalog.btrim(coalesce(p.avatar_url, '')), '') IS NOT NULL) DESC, random()
       LIMIT v_need
    ) c
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN public.list_demo_visit_targets();
END;
$function$;

CREATE OR REPLACE FUNCTION public.stop_demo_targeted_visit(
  p_visit_id uuid DEFAULT NULL::uuid,
  p_surface text DEFAULT NULL::text,
  p_context_id uuid DEFAULT NULL::uuid
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_surface text := NULLIF(lower(pg_catalog.btrim(coalesce(p_surface, ''))), '');
  v_ctx uuid := p_context_id;
  v_evacuated integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_visit_id IS NOT NULL THEN
    SELECT tv.surface, tv.context_id
      INTO v_surface, v_ctx
      FROM public.demo_targeted_visits tv
     WHERE tv.id = p_visit_id;

    UPDATE public.demo_targeted_visits
       SET is_active = false, ends_at = v_now, updated_at = v_now
     WHERE id = p_visit_id;
  ELSIF v_surface IS NOT NULL AND v_ctx IS NOT NULL THEN
    UPDATE public.demo_targeted_visits
       SET is_active = false, ends_at = v_now, updated_at = v_now
     WHERE surface = v_surface AND context_id = v_ctx AND is_active = true;
  END IF;

  IF v_surface IS NOT NULL AND v_ctx IS NOT NULL THEN
    DELETE FROM public.demo_visitor_sessions
     WHERE surface = v_surface AND context_id = v_ctx;
    GET DIAGNOSTICS v_evacuated = ROW_COUNT;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'evacuated_count', v_evacuated,
    'targets', public.list_demo_visit_targets()
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 8. Demo Post Engagement: Views, Likes & Language-Matched Comments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.demo_post_engagement_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id bigint NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  views_added integer NOT NULL DEFAULT 0,
  likes_added integer NOT NULL DEFAULT 0,
  comments_added integer NOT NULL DEFAULT 0,
  language text NOT NULL DEFAULT 'ar',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_demo_post_eng_logs_created
  ON public.demo_post_engagement_logs (created_at DESC);

ALTER TABLE public.demo_post_engagement_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.list_demo_engagement_posts(
  p_search text DEFAULT NULL::text,
  p_limit integer DEFAULT 20
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_search text := NULLIF(pg_catalog.btrim(coalesce(p_search, '')), '');
  v_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 20), 40));
  v_posts jsonb;
  v_logs jsonb;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_posts
    FROM (
      SELECT
        p.created_at,
        jsonb_build_object(
          'id', p.id,
          'type', p.type,
          'content_kind', p.content_kind,
          'caption', p.caption,
          'thumbnail_url', p.thumbnail_url,
          'media_url', p.media_url,
          'language', p.language,
          'view_count', COALESCE(p.view_count, 0),
          'likes_count', (SELECT count(*)::integer FROM public.post_likes pl WHERE pl.post_id = p.id),
          'comments_count', (SELECT count(*)::integer FROM public.post_comments pc WHERE pc.post_id = p.id AND COALESCE(pc.is_active, true) = true),
          'author_name', COALESCE(bp.name, pr.name, 'User'),
          'business_page_name', bp.name,
          'created_at', p.created_at
        ) AS row_json
      FROM public.posts p
      LEFT JOIN public.profiles pr ON pr.id = p.user_id
      LEFT JOIN public.business_pages bp ON bp.id = p.business_page_id
      WHERE COALESCE(p.is_active, true) = true
        AND (
          v_search IS NULL
          OR p.id::text = v_search
          OR COALESCE(p.caption, '') ILIKE '%' || v_search || '%'
          OR COALESCE(pr.name, '') ILIKE '%' || v_search || '%'
          OR COALESCE(bp.name, '') ILIKE '%' || v_search || '%'
        )
      ORDER BY p.created_at DESC
      LIMIT v_limit
    ) sub;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at DESC), '[]'::jsonb)
    INTO v_logs
    FROM (
      SELECT
        l.created_at,
        jsonb_build_object(
          'id', l.id,
          'post_id', l.post_id,
          'views_added', l.views_added,
          'likes_added', l.likes_added,
          'comments_added', l.comments_added,
          'language', l.language,
          'created_at', l.created_at
        ) AS row_json
      FROM public.demo_post_engagement_logs l
      ORDER BY l.created_at DESC
      LIMIT 15
    ) lsub;

  RETURN jsonb_build_object(
    'success', true,
    'posts', v_posts,
    'recent_logs', v_logs
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.run_demo_post_engagement(
  p_post_id bigint,
  p_views integer DEFAULT 0,
  p_likes integer DEFAULT 0,
  p_comments integer DEFAULT 0,
  p_language text DEFAULT 'auto'::text,
  p_custom_comments text[] DEFAULT NULL::text[]
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_post public.posts%ROWTYPE;
  v_views integer := GREATEST(0, LEAST(COALESCE(p_views, 0), 5000));
  v_likes integer := GREATEST(0, LEAST(COALESCE(p_likes, 0), 200));
  v_comments integer := GREATEST(0, LEAST(COALESCE(p_comments, 0), 50));
  v_req_lang text := lower(pg_catalog.btrim(coalesce(p_language, 'auto')));
  v_lang text := 'ar';
  v_caption text;
  v_likes_added integer := 0;
  v_comments_added integer := 0;
  v_pool text[];
  v_combined_pool text[];
  v_avail_comments text[];
  v_comment_users uuid[];
  v_pair_count integer := 0;
  v_idx integer := 1;
  v_new_views integer := 0;
  v_new_likes integer := 0;
  v_new_comments integer := 0;
BEGIN
  IF v_uid IS NULL OR NOT (
    COALESCE(public.is_admin(v_uid), false)
    OR COALESCE(public.is_staff_member(), false)
    OR COALESCE(famo_private.can_manage_rooms(), false)
  ) THEN
    RAISE EXCEPTION 'admin_required' USING ERRCODE = '42501';
  END IF;

  IF p_post_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_id_required');
  END IF;

  SELECT * INTO v_post
  FROM public.posts p
  WHERE p.id = p_post_id AND COALESCE(p.is_active, true) = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_found');
  END IF;

  IF v_views = 0 AND v_likes = 0 AND v_comments = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'no_engagement_requested');
  END IF;

  -- Resolve post language
  v_caption := coalesce(v_post.caption, '');
  IF v_req_lang = 'no' THEN
    v_req_lang := 'nb';
  END IF;

  IF v_req_lang IN ('ar', 'en', 'fr', 'tr', 'es', 'de', 'nb') THEN
    v_lang := v_req_lang;
  ELSE
    IF lower(split_part(coalesce(v_post.language, ''), '-', 1)) IN ('ar', 'en', 'fr', 'tr', 'es', 'de', 'nb') THEN
      v_lang := lower(split_part(v_post.language, '-', 1));
    ELSIF lower(split_part(coalesce(v_post.language, ''), '-', 1)) = 'no' THEN
      v_lang := 'nb';
    ELSIF v_caption ~ '[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]' THEN
      v_lang := 'ar';
    ELSIF v_caption ~ '[ğşıİ]' THEN
      v_lang := 'tr';
    ELSIF v_caption ~ '[æøåÆØÅ]' THEN
      v_lang := 'nb';
    ELSIF v_caption ~ '[ñ¿¡]' OR v_caption ~* '\m(hola|gracias|buenos|hermoso|excelente|amigos)\M' THEN
      v_lang := 'es';
    ELSIF v_caption ~ 'ß' OR v_caption ~* '\m(hallo|danke|schön|wunderbar|super|heute|liebe)\M' THEN
      v_lang := 'de';
    ELSIF v_caption ~ '[éèêëàâùûôîïçœ]' OR v_caption ~* '\m(bonjour|merci|magnifique|superbe|bravo|salut)\M' THEN
      v_lang := 'fr';
    ELSIF v_caption ~ '[A-Za-z]' THEN
      v_lang := 'en';
    ELSE
      v_lang := 'ar';
    END IF;
  END IF;

  -- 1) Increment views safely on public.posts
  IF v_views > 0 THEN
    UPDATE public.posts
       SET view_count = COALESCE(view_count, 0) + v_views
     WHERE id = p_post_id;
  END IF;

  -- 2) Insert distinct demo likes
  IF v_likes > 0 THEN
    WITH picked AS (
      SELECT p.id
        FROM public.profiles p
       WHERE famo_private.is_demo_visitor_account(p.id)
         AND COALESCE(p.is_blocked, false) = false
         AND p.id <> v_post.user_id
         AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM public.post_likes pl
            WHERE pl.post_id = p_post_id AND pl.user_id = p.id
         )
       ORDER BY (NULLIF(pg_catalog.btrim(coalesce(p.avatar_url, '')), '') IS NOT NULL) DESC, random()
       LIMIT v_likes
    )
    INSERT INTO public.post_likes (post_id, user_id)
    SELECT p_post_id, picked.id FROM picked
    ON CONFLICT (post_id, user_id) DO NOTHING;

    GET DIAGNOSTICS v_likes_added = ROW_COUNT;
  END IF;

  -- 3) Insert unique, language-matched natural comments
  IF v_comments > 0 THEN
    v_pool := CASE v_lang
      WHEN 'ar' THEN ARRAY[
        'محتوى جميل جداً ومرتب 👏',
        'ما شاء الله، طرح رائع ويستحق الدعم ✨',
        'بالتوفيق دائماً، مستمرين بالإبداع 🔥',
        'حبيت الفكرة والتفاصيل جداً ❤️',
        'لقطة مميزة وتفتح النفس 🌟',
        'شغل احترافي بمعنى الكلمة 👌',
        'رائع، بانتظار الجديد منكم دائماً 🙌',
        'ذوق راقي وأسلوب جميل في العرض ✨',
        'الله يبارك لكم، تجربة جميلة 👏',
        'مبدعين كالعادة بدون مجاملة 💙',
        'كل التوفيق، من أفضل ما شفت اليوم 🔥',
        'تصوير ومحتوى متعوب عليه الصراحة 👍',
        'جميل جداً، استمروا بنفس المستوى 🌟',
        'فكرة حلوة ومفيدة للجميع ❤️',
        'واضح الجهد الكبير، يعطيكم العافية ✨',
        'مشاركة ممتعة ومميزة فعلاً 👌',
        'أبدعتم، أتمنى لكم مزيداً من النجاح 👏',
        'تفاصيل تفتح النفس وهادئة للعين 🌸',
        'بصراحة اختيار موفق وأنيق جداً ✨',
        'تحية كبيرة لكم على هذا الجمال 🔥',
        'أسلوب ملهم وجميل جداً 🙌',
        'ننتظر المزيد من هذه المشاركات الرائعة 💙',
        'تبارك الله، كل شيء متناسق ومميز 👌',
        'شكراً على هذه الطاقة الإيجابية ✨'
      ]
      WHEN 'fr' THEN ARRAY[
        'Superbe contenu, vraiment inspirant ! 👏',
        'Très beau partage, continuez comme ça ✨',
        'J''adore le style et la qualité 🔥',
        'Bravo pour ce travail soigné 👌',
        'Magnifique ! Hâte de voir la suite ❤️',
        'Excellente publication, merci pour le partage 🙌',
        'Vraiment top, plein de réussite 🌟',
        'Un rendu super propre et agréable 👍',
        'C''est exactement ce qu''on aime voir ✨',
        'Félicitations, beaucoup de goût 💙',
        'Belle énergie et super présentation 👏',
        'Très réussi, bonne continuation 🔥'
      ]
      WHEN 'tr' THEN ARRAY[
        'Harika bir paylaşım olmuş, tebrikler! 👏',
        'Çok kaliteli ve özenli görünüyor ✨',
        'Gerçekten beğendim, devamını bekleriz 🔥',
        'Emeğinize sağlık, çok güzel olmuş ❤️',
        'Başarılarının devamını dilerim 🌟',
        'Muhteşem detaylar, çok şık 👌',
        'Bugün gördüğüm en iyi içeriklerden biri 🙌',
        'Tarzı ve sunumu çok hoş olmuş 👍',
        'Tebrikler, harika iş çıkarmışsınız 💙',
        'Çok keyifli ve ilham verici bir paylaşım ✨',
        'Süper görünüyor, bol şans 👏',
        'Gerçekten çok başarılı 🔥'
      ]
      WHEN 'es' THEN ARRAY[
        'Excelente publicación, me encantó 👏',
        'Muy buen contenido, sigan así ✨',
        'Qué gran detalle y calidad 🔥',
        'Hermoso trabajo, felicidades ❤️',
        'Súper inspirador, gracias por compartir 🌟',
        'Increíble estilo y presentación 👌',
        'Mucho éxito, se ve genial 🙌',
        'De lo mejor que he visto hoy 👍',
        'Fantástico resultado, bravo 💙',
        'Qué buena vibra transmite esto ✨',
        'Muy profesional y agradable 👏',
        'Esperando ver más contenido así 🔥'
      ]
      WHEN 'de' THEN ARRAY[
        'Richtig starker Beitrag, gefällt mir sehr 👏',
        'Sehr schön umgesetzt, weiter so ✨',
        'Toller Stil und super Qualität 🔥',
        'Gefällt mir richtig gut ❤️',
        'Beeindruckend, freue mich auf mehr 🌟',
        'Sehr sauber und professionell 👌',
        'Danke fürs Teilen, echt inspirierend 🙌',
        'Wunderbare Details, top Arbeit 👍',
        'Wirklich gelungen, viel Erfolg weiterhin 💙',
        'Richtig angenehme Ausstrahlung ✨',
        'Mega gut gemacht 👏',
        'Eines der besten Highlights heute 🔥'
      ]
      WHEN 'nb' THEN ARRAY[
        'Veldig fint innlegg, likte dette godt 👏',
        'Utrolig gjennomført og inspirerende ✨',
        'Kjempebra innhold, fortsett slik 🔥',
        'Skikkelig stilig og ryddig laget ❤️',
        'Flott presentasjon, gleder meg til mer 🌟',
        'Veldig bra jobbet, tommel opp 👌',
        'Takk for at du deler dette 🙌',
        'Kjempefint resultat og god stemning 👍',
        'Lykke til videre, dette ser supert ut 💙',
        'Skikkelig god kvalitet her ✨',
        'Veldig imponerende, bra jobba 👏',
        'Helt topp innlegg 🔥'
      ]
      ELSE ARRAY[
        'Amazing post, really love the vibe here 👏',
        'Super clean quality and great attention to detail ✨',
        'Keep it up, this looks awesome 🔥',
        'Love the style and energy in this one ❤️',
        'Really inspiring share, wishing you all the best 🌟',
        'Top-notch work, looking forward to seeing more 👌',
        'One of the best posts on my feed today 🙌',
        'Great presentation and super engaging 👍',
        'Love everything about this, well done 💙',
        'Awesome content, keep shining ✨',
        'Really appreciate the effort put into this 👏',
        'So refreshing and nicely done 🔥',
        'Big support from here, looks fantastic ✨',
        'Clean, thoughtful, and very well presented 👌',
        'Can''t wait for the next update 🙌',
        'Truly standout work, keep going 🚀',
        'Such positive energy in this post ❤️',
        'Solid quality every single time 👍',
        'Bravo, this deserves lots of love 🌟',
        'Really enjoyed checking this out 👏',
        'Stylish and super well crafted ✨',
        'Awesome share, thanks for posting 💙',
        'Great work, keep building and creating 🔥',
        'Love seeing content like this on Famo 🙌'
      ]
    END;

    IF p_custom_comments IS NOT NULL AND pg_catalog.array_length(p_custom_comments, 1) > 0 THEN
      SELECT coalesce(array_agg(DISTINCT pg_catalog.btrim(c)), '{}'::text[])
        INTO v_combined_pool
        FROM unnest(p_custom_comments || v_pool) AS c
       WHERE NULLIF(pg_catalog.btrim(c), '') IS NOT NULL;
    ELSE
      v_combined_pool := v_pool;
    END IF;

    SELECT coalesce(array_agg(txt ORDER BY random()), '{}'::text[])
      INTO v_avail_comments
      FROM unnest(v_combined_pool) AS txt
     WHERE NOT EXISTS (
       SELECT 1 FROM public.post_comments pc
        WHERE pc.post_id = p_post_id
          AND COALESCE(pc.is_active, true) = true
          AND pg_catalog.btrim(coalesce(pc.content, '')) = pg_catalog.btrim(txt)
     );

    SELECT coalesce(array_agg(sub.id), '{}'::uuid[])
      INTO v_comment_users
      FROM (
        SELECT p.id
          FROM public.profiles p
         WHERE famo_private.is_demo_visitor_account(p.id)
           AND COALESCE(p.is_blocked, false) = false
           AND p.id <> v_post.user_id
           AND NULLIF(pg_catalog.btrim(coalesce(p.name, '')), '') IS NOT NULL
         ORDER BY
           EXISTS (SELECT 1 FROM public.post_comments pc WHERE pc.post_id = p_post_id AND pc.user_id = p.id) ASC,
           (NULLIF(pg_catalog.btrim(coalesce(p.avatar_url, '')), '') IS NOT NULL) DESC,
           random()
         LIMIT v_comments
      ) sub;

    v_pair_count := LEAST(
      v_comments,
      coalesce(pg_catalog.array_length(v_avail_comments, 1), 0),
      coalesce(pg_catalog.array_length(v_comment_users, 1), 0)
    );

    WHILE v_idx <= v_pair_count LOOP
      INSERT INTO public.post_comments (post_id, user_id, content, is_active, created_at)
      VALUES (
        p_post_id,
        v_comment_users[v_idx],
        v_avail_comments[v_idx],
        true,
        clock_timestamp() - ((v_pair_count - v_idx) * interval '3 seconds')
      );
      v_comments_added := v_comments_added + 1;
      v_idx := v_idx + 1;
    END LOOP;
  END IF;

  INSERT INTO public.demo_post_engagement_logs (
    post_id, views_added, likes_added, comments_added, language, created_by
  )
  VALUES (
    p_post_id, v_views, v_likes_added, v_comments_added, v_lang, v_uid
  );

  SELECT
    COALESCE(p.view_count, 0),
    (SELECT count(*)::integer FROM public.post_likes pl WHERE pl.post_id = p.id),
    (SELECT count(*)::integer FROM public.post_comments pc WHERE pc.post_id = p.id AND COALESCE(pc.is_active, true) = true)
    INTO v_new_views, v_new_likes, v_new_comments
    FROM public.posts p
   WHERE p.id = p_post_id;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', p_post_id,
    'detected_language', v_lang,
    'views_added', v_views,
    'likes_added', v_likes_added,
    'comments_added', v_comments_added,
    'new_view_count', v_new_views,
    'new_likes_count', v_new_likes,
    'new_comments_count', v_new_comments
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 9. Grants
-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.trigger_demo_online_refresh() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.trigger_demo_online_refresh() TO authenticated;

REVOKE ALL ON FUNCTION public.list_demo_visit_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_demo_visit_targets() TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_demo_targeted_visit(text, uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_demo_targeted_visit(text, uuid, integer, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.stop_demo_targeted_visit(uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.stop_demo_targeted_visit(uuid, text, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.list_demo_engagement_posts(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_demo_engagement_posts(text, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.run_demo_post_engagement(bigint, integer, integer, integer, text, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.run_demo_post_engagement(bigint, integer, integer, integer, text, text[]) TO authenticated;

GRANT EXECUTE ON FUNCTION public.get_active_social_circle(integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_demo_visitor_config() TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_demo_visitor_config(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.evacuate_demo_visitors(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_active_demo_visitor_counts(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tick_surface_demo_visitors(text, uuid) TO authenticated;
