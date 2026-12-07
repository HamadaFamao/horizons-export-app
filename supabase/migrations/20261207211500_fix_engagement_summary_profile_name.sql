-- Fix profile name column in get_broadcast_engagement_summary (public.profiles uses `name`, not `full_name`/`username`).

CREATE OR REPLACE FUNCTION public.get_broadcast_engagement_summary(
  p_broadcast_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_host_id uuid;
  v_total_points bigint := 0;
  v_my_taps integer := 0;
  v_my_points integer := 0;
  v_seat_gifts jsonb := '{}'::jsonb;
  v_public_ranking jsonb := '[]'::jsonb;
  v_host_breakdown jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_broadcast_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'missing_broadcast_id');
  END IF;

  SELECT host_id INTO v_host_id
  FROM famo_private.broadcasts
  WHERE id = p_broadcast_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'broadcast_not_found');
  END IF;

  SELECT COALESCE(SUM(points_awarded), 0)::bigint
  INTO v_total_points
  FROM public.broadcast_engagement_taps
  WHERE broadcast_id = p_broadcast_id;

  SELECT COALESCE(tap_count, 0), COALESCE(points_awarded, 0)
  INTO v_my_taps, v_my_points
  FROM public.broadcast_engagement_taps
  WHERE broadcast_id = p_broadcast_id AND user_id = v_uid;

  SELECT COALESCE(jsonb_object_agg(recipient_id::text, total_coins), '{}'::jsonb)
  INTO v_seat_gifts
  FROM (
    SELECT sg.recipient_id, COALESCE(SUM(COALESCE(sg.coins_spent, sg.cost, 0)), 0)::bigint AS total_coins
    FROM public.sent_gifts sg
    WHERE sg.broadcast_id = p_broadcast_id AND sg.recipient_id IS NOT NULL
    GROUP BY sg.recipient_id
  ) seat_agg;

  WITH tap_agg AS (
    SELECT t.user_id, t.tap_count, t.points_awarded
    FROM public.broadcast_engagement_taps t
    WHERE t.broadcast_id = p_broadcast_id
  ),
  chat_agg AS (
    SELECT c.sender_id AS user_id, count(*)::integer AS chat_count
    FROM famo_private.broadcast_chat c
    WHERE c.broadcast_id = p_broadcast_id AND c.deleted_at IS NULL AND c.sender_id IS NOT NULL
    GROUP BY c.sender_id
  ),
  gift_agg AS (
    SELECT sg.sender_id AS user_id,
           count(*)::integer AS gift_count,
           COALESCE(SUM(COALESCE(sg.coins_spent, sg.cost, 0)), 0)::bigint AS gift_coins
    FROM public.sent_gifts sg
    WHERE sg.broadcast_id = p_broadcast_id AND sg.sender_id IS NOT NULL
    GROUP BY sg.sender_id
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
    WHERE u.user_id IS DISTINCT FROM v_host_id
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', c.user_id,
      'gift_coins', c.gift_coins,
      'engagement_rank', (c.chat_count * 3 + c.tap_count)
    )
    ORDER BY (c.gift_coins > 0) DESC, c.gift_coins DESC, (c.chat_count * 3 + c.tap_count) DESC, c.user_id
  ), '[]'::jsonb)
  INTO v_public_ranking
  FROM combined c;

  IF v_uid = v_host_id THEN
    WITH tap_agg AS (
      SELECT t.user_id, t.tap_count, t.points_awarded
      FROM public.broadcast_engagement_taps t
      WHERE t.broadcast_id = p_broadcast_id
    ),
    chat_agg AS (
      SELECT c.sender_id AS user_id, count(*)::integer AS chat_count
      FROM famo_private.broadcast_chat c
      WHERE c.broadcast_id = p_broadcast_id AND c.deleted_at IS NULL AND c.sender_id IS NOT NULL
      GROUP BY c.sender_id
    ),
    gift_agg AS (
      SELECT sg.sender_id AS user_id,
             count(*)::integer AS gift_count,
             COALESCE(SUM(COALESCE(sg.coins_spent, sg.cost, 0)), 0)::bigint AS gift_coins
      FROM public.sent_gifts sg
      WHERE sg.broadcast_id = p_broadcast_id AND sg.sender_id IS NOT NULL
      GROUP BY sg.sender_id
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
      WHERE u.user_id IS DISTINCT FROM v_host_id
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
    INTO v_host_breakdown
    FROM combined c
    LEFT JOIN public.profiles p ON p.id = c.user_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'total_points', COALESCE(v_total_points, 0),
    'my_taps', COALESCE(v_my_taps, 0),
    'my_points', COALESCE(v_my_points, 0),
    'seat_gifts', v_seat_gifts,
    'public_ranking', v_public_ranking,
    'host_breakdown', v_host_breakdown
  );
END;
$function$;
