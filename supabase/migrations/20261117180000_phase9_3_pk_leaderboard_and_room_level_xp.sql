-- =============================================================================
-- Phase 9.3: Voice Room PK Scoring (All Real Room Users), Room Activity
-- Leaderboard Fix, & Room XP / Level Progression System
--
-- CRITICAL GUARDRAIL:
--   Does NOT modify any object in schema `staff_fairness_lab` or trigger
--   `staff_fairness_history` on `public.profiles`. Weekly Championships
--   (`famo_competitions.require_staff_policy()`) remain 100% intact.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Fix PK Gift Application Constraints (Support Paid + Bag Gifts Safely)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_pk_def text;
BEGIN
  SELECT pg_catalog.pg_get_constraintdef(c.oid)
    INTO v_pk_def
    FROM pg_catalog.pg_constraint c
   WHERE c.conrelid = 'famo_private.pk_gift_applications'::regclass
     AND c.conname = 'pk_gift_applications_pkey';

  IF v_pk_def IS NOT NULL AND v_pk_def ILIKE '%sent_gift_id%' THEN
    ALTER TABLE famo_private.pk_gift_applications
      DROP CONSTRAINT pk_gift_applications_pkey;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'famo_private'
       AND table_name = 'pk_gift_applications'
       AND column_name = 'sent_gift_id'
       AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE famo_private.pk_gift_applications
      ALTER COLUMN sent_gift_id DROP NOT NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_catalog.pg_constraint c
     WHERE c.conrelid = 'famo_private.pk_gift_applications'::regclass
       AND c.contype = 'p'
  ) THEN
    ALTER TABLE famo_private.pk_gift_applications
      ADD CONSTRAINT pk_gift_applications_pkey
      PRIMARY KEY (pk_session_id, room_gift_event_id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_pk_gift_applications_session_sent_gift
  ON famo_private.pk_gift_applications (pk_session_id, sent_gift_id)
  WHERE sent_gift_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 2. Casual Voice Room PK Trigger, Score RPC, & Finalizer
--    (All real room participants score, regardless of staff_role; demo excluded)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION famo_private.apply_pk_gift_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  gift public.sent_gifts%ROWTYPE;
  v_points bigint := 0;
  v_catalog_cost bigint := 0;
  s RECORD;
BEGIN
  -- Exclude demo visitor simulations from PK competitive totals
  IF famo_private.is_demo_visitor_account(NEW.sender_id)
     OR famo_private.is_demo_visitor_account(NEW.receiver_id) THEN
    RETURN NEW;
  END IF;

  IF NEW.sent_gift_id IS NOT NULL THEN
    SELECT *
      INTO gift
      FROM public.sent_gifts
     WHERE id = NEW.sent_gift_id
       AND sender_id = NEW.sender_id
       AND recipient_id = NEW.receiver_id
       AND gift_id = NEW.gift_id;

    IF NOT FOUND THEN
      RETURN NEW;
    END IF;

    v_points := GREATEST(
      COALESCE(gift.coins_spent, 0),
      COALESCE(NEW.coins_spent, 0),
      COALESCE(NEW.gems_awarded, 0)
    );
  ELSE
    SELECT COALESCE(gc.cost, 0)::bigint
      INTO v_catalog_cost
      FROM public.gift_catalog gc
     WHERE gc.id = NEW.gift_id;

    v_points := GREATEST(
      COALESCE(NEW.coins_spent, 0),
      COALESCE(NEW.gems_awarded, 0),
      COALESCE(v_catalog_cost, 0)
    );
  END IF;

  IF COALESCE(v_points, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  FOR s IN
    SELECT ps.id, pp.side
      FROM public.live_room_pk_sessions ps
      JOIN public.live_room_pk_participants pp
        ON pp.pk_session_id = ps.id
       AND pp.user_id = NEW.receiver_id
     WHERE ps.room_id = NEW.room_id
       AND ps.status = 'live'
       AND (
         ps.started_at IS NULL
         OR NEW.created_at >= ps.started_at
         OR (NEW.created_at = transaction_timestamp() AND clock_timestamp() >= ps.started_at)
       )
       AND (
         ps.ends_at IS NULL
         OR (NEW.created_at <= ps.ends_at AND clock_timestamp() <= ps.ends_at)
       )
     ORDER BY ps.id
     FOR UPDATE OF ps
  LOOP
    INSERT INTO famo_private.pk_gift_applications (
      pk_session_id,
      sent_gift_id,
      room_gift_event_id,
      side,
      coins
    )
    VALUES (
      s.id,
      CASE WHEN NEW.sent_gift_id IS NOT NULL THEN gift.id ELSE NULL END,
      NEW.id,
      s.side,
      v_points
    )
    ON CONFLICT DO NOTHING;

    IF FOUND THEN
      UPDATE public.live_room_pk_sessions
         SET score_a = COALESCE(score_a, 0) + CASE WHEN s.side = 'A' THEN v_points ELSE 0 END,
             score_b = COALESCE(score_b, 0) + CASE WHEN s.side = 'B' THEN v_points ELSE 0 END
       WHERE id = s.id;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_live_room_pk_score(p_pk_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.live_room_pk_sessions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO s
    FROM public.live_room_pk_sessions
   WHERE id = p_pk_session_id;

  IF NOT FOUND OR famo_private.voice_room_admitted(s.room_id) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'pk_session_id', s.id,
    'score_a', COALESCE(s.score_a, 0),
    'score_b', COALESCE(s.score_b, 0)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.voice_pk_finalize(p_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  s public.live_room_pk_sessions%ROWTYPE;
  v_side text;
  v_winner uuid;
BEGIN
  SELECT *
    INTO s
    FROM public.live_room_pk_sessions
   WHERE id = p_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'pk_not_found';
  END IF;

  IF s.status = 'finished' THEN
    RETURN json_build_object(
      'success', true,
      'replayed', true,
      'pk_session_id', s.id,
      'score_a', COALESCE(s.score_a, 0),
      'score_b', COALESCE(s.score_b, 0),
      'winner_side', s.winner_side,
      'winner_user_id', s.winner_user_id
    );
  END IF;

  IF s.status <> 'live' THEN
    RAISE EXCEPTION 'pk_not_live';
  END IF;

  IF s.ends_at IS NULL OR s.ends_at > clock_timestamp() THEN
    RAISE EXCEPTION 'pk_not_finished';
  END IF;

  s.score_a := COALESCE(s.score_a, 0);
  s.score_b := COALESCE(s.score_b, 0);

  v_side := CASE
    WHEN s.score_a > s.score_b THEN 'A'
    WHEN s.score_b > s.score_a THEN 'B'
    ELSE 'draw'
  END;

  IF v_side <> 'draw' THEN
    SELECT pp.user_id
      INTO v_winner
      FROM public.live_room_pk_participants pp
     WHERE pp.pk_session_id = s.id
       AND pp.side = v_side
     ORDER BY pp.seat_no NULLS LAST, pp.user_id
     LIMIT 1;

    IF v_winner IS NULL THEN
      RAISE EXCEPTION 'pk_participant_missing';
    END IF;
  END IF;

  UPDATE public.live_room_pk_sessions
     SET score_a = s.score_a,
         score_b = s.score_b,
         status = 'finished',
         winner_side = v_side,
         winner_user_id = v_winner
   WHERE id = s.id;

  RETURN json_build_object(
    'success', true,
    'pk_session_id', s.id,
    'score_a', s.score_a,
    'score_b', s.score_b,
    'winner_side', v_side,
    'winner_user_id', v_winner
  );
END;
$function$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
         FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'live_room_pk_sessions'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.live_room_pk_sessions;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Fix Room Activity Leaderboard (Include All Real Users in the Room)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_live_room_leaderboard(
  p_room_id uuid,
  p_direction text DEFAULT 'senders'::text,
  p_period text DEFAULT '24h'::text,
  p_respect_reset boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_room public.live_rooms%ROWTYPE;
  v_dir text := lower(pg_catalog.btrim(coalesce(p_direction, 'senders')));
  v_period text := lower(pg_catalog.btrim(coalesce(p_period, '24h')));
  v_since timestamptz := NULL;
  v_is_locked boolean := false;
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_room FROM public.live_rooms WHERE id = p_room_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_is_locked := COALESCE(v_room.is_locked, false)
    AND (v_room.lock_expires_at IS NULL OR v_room.lock_expires_at > clock_timestamp());

  IF v_room.visibility = 'hidden' OR v_is_locked OR NOT COALESCE(v_room.is_active, false) THEN
    IF NOT (
      COALESCE(public.can_access_live_room(p_room_id), false)
      OR v_room.owner_user_id = v_uid
      OR COALESCE(famo_private.can_manage_rooms(), false)
    ) THEN
      RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT COALESCE(public.can_access_live_room_safe(p_room_id), false) THEN
      RAISE EXCEPTION 'room_access_denied' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_dir NOT IN ('senders', 'receivers') THEN
    v_dir := 'senders';
  END IF;

  IF v_period IN ('weekly', '7d') THEN
    v_since := clock_timestamp() - interval '7 days';
  ELSIF v_period IN ('all', 'alltime') THEN
    v_since := NULL;
  ELSE
    v_since := clock_timestamp() - interval '24 hours';
  END IF;

  IF COALESCE(p_respect_reset, true) AND v_room.gift_counters_reset_at IS NOT NULL THEN
    v_since := CASE
      WHEN v_since IS NULL THEN v_room.gift_counters_reset_at
      ELSE greatest(v_since, v_room.gift_counters_reset_at)
    END;
  END IF;

  WITH agg AS (
    SELECT
      CASE WHEN v_dir = 'receivers' THEN e.receiver_id ELSE e.sender_id END AS target_user_id,
      COALESCE(sum(COALESCE(e.coins_spent, 0)), 0)::bigint AS total_coins,
      COALESCE(sum(COALESCE(e.gems_awarded, 0)), 0)::bigint AS total_gems,
      count(*)::bigint AS gifts_count
    FROM public.live_room_gift_events e
    WHERE e.room_id = p_room_id
      AND (v_since IS NULL OR e.created_at >= v_since)
      AND (COALESCE(e.coins_spent, 0) > 0 OR COALESCE(e.gems_awarded, 0) > 0)
      AND NOT famo_private.is_demo_visitor_account(e.sender_id)
      AND NOT famo_private.is_demo_visitor_account(e.receiver_id)
      AND EXISTS (SELECT 1 FROM public.profiles ps WHERE ps.id = e.sender_id)
      AND EXISTS (SELECT 1 FROM public.profiles pr0 WHERE pr0.id = e.receiver_id)
    GROUP BY target_user_id
    ORDER BY
      CASE
        WHEN v_dir = 'receivers' AND COALESCE(sum(e.gems_awarded), 0) > 0
          THEN COALESCE(sum(e.gems_awarded), 0)
        ELSE COALESCE(sum(e.coins_spent), 0)
      END DESC,
      count(*) DESC
    LIMIT 50
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', a.target_user_id,
      'name', COALESCE(NULLIF(pr.name, ''), 'User'),
      'avatar_url', pr.avatar_url,
      'vip_number', CASE
        WHEN COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > clock_timestamp())
          THEN pr.vip_number
        ELSE NULL
      END,
      'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > clock_timestamp())),
      'total_coins', a.total_coins,
      'total_gems', a.total_gems,
      'gifts_count', a.gifts_count
    )
    ORDER BY
      CASE WHEN v_dir = 'receivers' AND a.total_gems > 0 THEN a.total_gems ELSE a.total_coins END DESC,
      a.gifts_count DESC
  ), '[]'::jsonb)
    INTO v_rows
    FROM agg a
    LEFT JOIN public.profiles pr ON pr.id = a.target_user_id;

  RETURN v_rows;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Room Level Progression & XP System (`room_xp` + Triggers + Backfill)
-- ---------------------------------------------------------------------------
ALTER TABLE public.live_rooms
  ADD COLUMN IF NOT EXISTS room_xp bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.calculate_room_level_from_xp(p_xp bigint)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE STRICT
SET search_path TO ''
AS $function$
DECLARE
  v_xp bigint := GREATEST(0, COALESCE(p_xp, 0));
  v_lvl integer := 1;
BEGIN
  IF v_xp < 1000 THEN
    RETURN 1;
  END IF;

  v_lvl := LEAST(
    100,
    GREATEST(
      1,
      FLOOR((1.0 + SQRT(1.0 + (v_xp::numeric / 125.0))) / 2.0)::integer
    )
  );

  WHILE v_lvl < 100 AND v_xp >= (500::bigint * v_lvl * (v_lvl + 1)) LOOP
    v_lvl := v_lvl + 1;
  END LOOP;

  WHILE v_lvl > 1 AND v_xp < (500::bigint * (v_lvl - 1) * v_lvl) LOOP
    v_lvl := v_lvl - 1;
  END LOOP;

  RETURN v_lvl;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.calculate_room_level_from_xp(bigint)
  TO anon, authenticated, service_role;

-- Avoid re-reconciling LiveKit voice media on pure XP / level / timestamp ticks
CREATE OR REPLACE FUNCTION famo_private.invalidate_voice_media()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r uuid;
BEGIN
  IF TG_TABLE_NAME = 'live_room_participants' THEN
    IF TG_OP = 'UPDATE' THEN
      IF (pg_catalog.to_jsonb(OLD) - 'last_seen_at' - 'updated_at')
         IS NOT DISTINCT FROM
         (pg_catalog.to_jsonb(NEW) - 'last_seen_at' - 'updated_at') THEN
        RETURN NULL;
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'live_rooms' THEN
    IF TG_OP = 'UPDATE' THEN
      IF (pg_catalog.to_jsonb(OLD) - 'room_xp' - 'room_level' - 'gift_counters_reset_at' - 'updated_at')
         IS NOT DISTINCT FROM
         (pg_catalog.to_jsonb(NEW) - 'room_xp' - 'room_level' - 'gift_counters_reset_at' - 'updated_at') THEN
        RETURN NULL;
      END IF;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'live_rooms' THEN
    IF TG_OP = 'DELETE' THEN
      r := OLD.id;
    ELSE
      r := NEW.id;
    END IF;
  ELSE
    IF TG_OP = 'DELETE' THEN
      r := OLD.room_id;
    ELSE
      r := NEW.room_id;
    END IF;

    IF TG_OP = 'UPDATE' THEN
      IF OLD.room_id IS DISTINCT FROM NEW.room_id THEN
        PERFORM famo_private.reconcile_voice_media(OLD.room_id);
      END IF;
    END IF;
  END IF;

  PERFORM famo_private.reconcile_voice_media(r);
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.award_live_room_xp(
  p_room_id uuid,
  p_xp_delta bigint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_delta bigint := COALESCE(p_xp_delta, 0);
BEGIN
  IF p_room_id IS NULL OR v_delta <= 0 THEN
    RETURN;
  END IF;

  UPDATE public.live_rooms r
     SET room_xp = GREATEST(0, COALESCE(r.room_xp, 0) + v_delta),
         room_level = GREATEST(
           COALESCE(r.room_level, 1),
           public.calculate_room_level_from_xp(GREATEST(0, COALESCE(r.room_xp, 0) + v_delta))
         )
   WHERE r.id = p_room_id;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.trg_award_room_xp_from_gift()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_xp bigint;
BEGIN
  IF NEW.room_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF famo_private.is_demo_visitor_account(NEW.sender_id) THEN
    RETURN NEW;
  END IF;

  v_xp := GREATEST(
    COALESCE(NEW.coins_spent, 0),
    COALESCE(NEW.gems_awarded, 0),
    10
  )::bigint;

  PERFORM famo_private.award_live_room_xp(NEW.room_id, v_xp);
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION famo_private.trg_award_room_xp_from_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.room_id IS NULL OR NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF famo_private.is_demo_visitor_account(NEW.sender_user_id) THEN
    RETURN NEW;
  END IF;

  PERFORM famo_private.award_live_room_xp(NEW.room_id, 5);
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_room_xp_on_gift ON public.live_room_gift_events;
CREATE TRIGGER trg_room_xp_on_gift
  AFTER INSERT ON public.live_room_gift_events
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.trg_award_room_xp_from_gift();

DROP TRIGGER IF EXISTS trg_room_xp_on_message ON public.live_room_messages;
CREATE TRIGGER trg_room_xp_on_message
  AFTER INSERT ON public.live_room_messages
  FOR EACH ROW
  EXECUTE FUNCTION famo_private.trg_award_room_xp_from_message();

-- Backfill existing rooms' room_xp & room_level from real gifts and chat history
WITH gift_xp AS (
  SELECT
    e.room_id,
    COALESCE(SUM(GREATEST(COALESCE(e.coins_spent, 0), COALESCE(e.gems_awarded, 0), 10)), 0)::bigint AS xp
  FROM public.live_room_gift_events e
  WHERE NOT famo_private.is_demo_visitor_account(e.sender_id)
  GROUP BY e.room_id
),
msg_xp AS (
  SELECT
    m.room_id,
    (COUNT(*) * 5)::bigint AS xp
  FROM public.live_room_messages m
  WHERE m.deleted_at IS NULL
    AND NOT famo_private.is_demo_visitor_account(m.sender_user_id)
  GROUP BY m.room_id
)
UPDATE public.live_rooms r
   SET room_xp = GREATEST(
         COALESCE(r.room_xp, 0),
         500::bigint * (GREATEST(COALESCE(r.room_level, 1), 1) - 1) * GREATEST(COALESCE(r.room_level, 1), 1),
         COALESCE(gx.xp, 0) + COALESCE(mx.xp, 0)
       ),
       room_level = GREATEST(
         COALESCE(r.room_level, 1),
         public.calculate_room_level_from_xp(
           GREATEST(
             COALESCE(r.room_xp, 0),
             500::bigint * (GREATEST(COALESCE(r.room_level, 1), 1) - 1) * GREATEST(COALESCE(r.room_level, 1), 1),
             COALESCE(gx.xp, 0) + COALESCE(mx.xp, 0)
           )
         )
       )
  FROM (SELECT id FROM public.live_rooms) base
  LEFT JOIN gift_xp gx ON gx.room_id = base.id
  LEFT JOIN msg_xp mx ON mx.room_id = base.id
 WHERE r.id = base.id;

-- Expose room_xp in public.voice_rooms_public (preserving exact column order)
CREATE OR REPLACE VIEW public.voice_rooms_public
WITH (security_invoker = true, security_barrier = true)
AS
SELECT
  id,
  owner_user_id,
  title,
  avatar_url,
  is_locked,
  max_mics,
  is_active,
  created_at,
  updated_at,
  mic_mode,
  gift_counters_reset_at,
  public_room_id,
  background_url,
  welcome_message,
  chat_locked,
  lock_expires_at,
  room_level,
  chat_disabled,
  topic,
  description,
  category,
  status,
  visibility,
  room_xp
FROM public.live_rooms;

GRANT SELECT (room_xp) ON public.live_rooms TO anon, authenticated;

REVOKE ALL ON public.voice_rooms_public FROM anon;
GRANT SELECT ON public.voice_rooms_public TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

-- Guarantee Weekly Championships staff fairness policy was untouched
DO $$
BEGIN
  PERFORM famo_competitions.require_staff_policy();
END $$;
