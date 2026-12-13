-- Align Voice Room Engagement Hearts 1:1 with Live Broadcast behavior:
--   1. Scoring rule: 1 point on a participant's 1st tap, +1 point for every additional 100 taps
--      (1 + ((tap_count - 1) / 100)).
--   2. Room Owner and active Moderators ('mod', 'moderator', 'owner', 'admin') cannot inflate points
--      with taps, and can view the full engagement breakdown via get_live_room_engagement_summary.
--   3. Sync live_rooms.like_count with SUM(points_awarded) from live_room_engagement_taps.

CREATE TABLE IF NOT EXISTS public.live_room_engagement_taps (
  room_id uuid NOT NULL REFERENCES public.live_rooms(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tap_count integer NOT NULL DEFAULT 0,
  points_awarded integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id)
);

ALTER TABLE public.live_room_engagement_taps ENABLE ROW LEVEL SECURITY;

-- Reconcile existing rooms so like_count reflects authoritative tap points only
UPDATE public.live_rooms r
   SET like_count = COALESCE(
     (SELECT SUM(t.points_awarded)::bigint FROM public.live_room_engagement_taps t WHERE t.room_id = r.id),
     0
   );

CREATE OR REPLACE FUNCTION public.record_live_room_taps(
  p_room_id uuid,
  p_tap_count integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner_id uuid;
  v_is_active boolean := false;
  v_allowed boolean := false;
  v_is_host_or_mod boolean := false;
  v_delta integer := GREATEST(1, LEAST(25, COALESCE(p_tap_count, 1)));
  v_old_taps integer := 0;
  v_old_points integer := 0;
  v_new_taps integer := 0;
  v_new_points integer := 0;
  v_total_points bigint := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_room_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_required');
  END IF;

  SELECT r.owner_user_id, COALESCE(r.is_active, false)
    INTO v_owner_id, v_is_active
    FROM public.live_rooms r
   WHERE r.id = p_room_id;

  IF NOT FOUND OR NOT v_is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  v_is_host_or_mod := (
    v_uid = v_owner_id
    OR EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = v_uid
         AND rr.role IN ('mod', 'moderator', 'owner', 'admin')
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
    )
  );

  v_allowed := v_is_host_or_mod OR COALESCE(public.room_admission_access(p_room_id), false);
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  -- Owner / moderator clicks never add engagement points
  IF v_is_host_or_mod THEN
    SELECT COALESCE(SUM(t.points_awarded), 0)::bigint
      INTO v_total_points
      FROM public.live_room_engagement_taps t
     WHERE t.room_id = p_room_id;

    RETURN jsonb_build_object(
      'success', true,
      'ignored_host', true,
      'user_taps', 0,
      'user_points', 0,
      'point_delta', 0,
      'total_points', COALESCE(v_total_points, 0),
      'like_count', COALESCE(v_total_points, 0)
    );
  END IF;

  INSERT INTO public.live_room_engagement_taps (room_id, user_id, tap_count, points_awarded, updated_at)
  VALUES (p_room_id, v_uid, 0, 0, now())
  ON CONFLICT (room_id, user_id) DO NOTHING;

  SELECT t.tap_count, t.points_awarded
    INTO v_old_taps, v_old_points
    FROM public.live_room_engagement_taps t
   WHERE t.room_id = p_room_id
     AND t.user_id = v_uid
   FOR UPDATE;

  v_new_taps := COALESCE(v_old_taps, 0) + v_delta;
  -- Exact scoring rule matching Live Broadcast: 1 pt on 1st tap, +1 pt per 100 extra taps
  v_new_points := CASE WHEN v_new_taps >= 1 THEN 1 + ((v_new_taps - 1) / 100) ELSE 0 END;

  UPDATE public.live_room_engagement_taps
     SET tap_count = v_new_taps,
         points_awarded = v_new_points,
         updated_at = now()
   WHERE room_id = p_room_id
     AND user_id = v_uid;

  SELECT COALESCE(SUM(t.points_awarded), 0)::bigint
    INTO v_total_points
    FROM public.live_room_engagement_taps t
   WHERE t.room_id = p_room_id;

  UPDATE public.live_rooms
     SET like_count = COALESCE(v_total_points, 0)
   WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'success', true,
    'ignored_host', false,
    'user_taps', v_new_taps,
    'user_points', v_new_points,
    'point_delta', GREATEST(0, v_new_points - COALESCE(v_old_points, 0)),
    'total_points', COALESCE(v_total_points, 0),
    'like_count', COALESCE(v_total_points, 0)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_live_room_engagement_summary(p_room_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_owner_id uuid;
  v_reset_at timestamptz;
  v_since timestamptz;
  v_can_view_breakdown boolean := false;
  v_allowed boolean := false;
  v_total_points bigint := 0;
  v_my_taps integer := 0;
  v_my_points integer := 0;
  v_breakdown jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_room_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_required');
  END IF;

  SELECT r.owner_user_id, r.gift_counters_reset_at
    INTO v_owner_id, v_reset_at
    FROM public.live_rooms r
   WHERE r.id = p_room_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_not_found');
  END IF;

  v_can_view_breakdown := (
    v_uid = v_owner_id
    OR EXISTS (
      SELECT 1
        FROM public.live_room_roles rr
       WHERE rr.room_id = p_room_id
         AND rr.user_id = v_uid
         AND rr.role IN ('mod', 'moderator', 'owner', 'admin')
         AND COALESCE(rr.is_active, true) = true
         AND rr.revoked_at IS NULL
    )
  );

  v_allowed := v_can_view_breakdown OR COALESCE(public.room_admission_access(p_room_id), false);
  IF NOT v_allowed THEN
    RETURN jsonb_build_object('success', false, 'error', 'room_admission_required');
  END IF;

  SELECT COALESCE(SUM(t.points_awarded), 0)::bigint
    INTO v_total_points
    FROM public.live_room_engagement_taps t
   WHERE t.room_id = p_room_id;

  SELECT COALESCE(t.tap_count, 0), COALESCE(t.points_awarded, 0)
    INTO v_my_taps, v_my_points
    FROM public.live_room_engagement_taps t
   WHERE t.room_id = p_room_id
     AND t.user_id = v_uid;

  IF v_can_view_breakdown THEN
    v_since := GREATEST(COALESCE(v_reset_at, now() - interval '24 hours'), now() - interval '24 hours');

    WITH tap_agg AS (
      SELECT t.user_id, t.tap_count, t.points_awarded
        FROM public.live_room_engagement_taps t
       WHERE t.room_id = p_room_id
    ),
    chat_agg AS (
      SELECT m.sender_user_id AS user_id, count(*)::integer AS chat_count
        FROM public.live_room_messages m
       WHERE m.room_id = p_room_id
         AND m.deleted_at IS NULL
         AND m.sender_user_id IS NOT NULL
         AND m.created_at >= v_since
       GROUP BY m.sender_user_id
    ),
    gift_agg AS (
      SELECT e.sender_id AS user_id,
             count(*)::integer AS gift_count,
             COALESCE(SUM(GREATEST(COALESCE(e.coins_spent, 0), COALESCE(gc.gems_awarded, e.gems_awarded, 0))), 0)::bigint AS gift_coins
        FROM public.live_room_gift_events e
        LEFT JOIN public.gift_catalog gc ON gc.id = e.gift_id
       WHERE e.room_id = p_room_id
         AND e.sender_id IS NOT NULL
         AND e.created_at >= v_since
       GROUP BY e.sender_id
    ),
    combined AS (
      SELECT
        u.user_id,
        COALESCE(t.tap_count, 0) AS tap_count,
        COALESCE(t.points_awarded, 0) AS tap_points,
        COALESCE(ch.chat_count, 0) AS chat_count,
        COALESCE(g.gift_count, 0) AS gift_count,
        COALESCE(g.gift_coins, 0) AS gift_coins
      FROM (
        SELECT user_id FROM tap_agg
        UNION
        SELECT user_id FROM chat_agg
        UNION
        SELECT user_id FROM gift_agg
      ) u
      LEFT JOIN tap_agg t ON t.user_id = u.user_id
      LEFT JOIN chat_agg ch ON ch.user_id = u.user_id
      LEFT JOIN gift_agg g ON g.user_id = u.user_id
      WHERE u.user_id IS DISTINCT FROM v_owner_id
    )
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'user_id', c.user_id,
        'name', COALESCE(NULLIF(trim(p.name), ''), 'User'),
        'avatar_url', p.avatar_url,
        'tap_count', c.tap_count,
        'tap_points', c.tap_points,
        'chat_count', c.chat_count,
        'gift_count', c.gift_count,
        'gift_coins', c.gift_coins
      )
      ORDER BY (c.gift_coins > 0) DESC, c.gift_coins DESC, (c.tap_points + c.chat_count + c.gift_count) DESC, c.tap_count DESC
    ), '[]'::jsonb)
      INTO v_breakdown
      FROM combined c
      LEFT JOIN public.profiles p ON p.id = c.user_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'total_points', COALESCE(v_total_points, 0),
    'my_taps', COALESCE(v_my_taps, 0),
    'my_points', COALESCE(v_my_points, 0),
    'can_view_breakdown', v_can_view_breakdown,
    'breakdown', v_breakdown
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.record_live_room_taps(uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_live_room_engagement_summary(uuid) TO authenticated;
