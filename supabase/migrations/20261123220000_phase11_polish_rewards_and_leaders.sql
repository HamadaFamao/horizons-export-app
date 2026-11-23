-- Phase 11 Polish: Original Store Artwork in reward_catalog() + #1 Live Leaders in competition_public_read('list')
-- Safe & additive migration; idempotent CREATE OR REPLACE definitions.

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
    'name', coalesce(nullif(sci.name_en, ''), r.display_name),
    'name_en', coalesce(nullif(sci.name_en, ''), r.display_name),
    'name_ar', nullif(sci.name_ar, ''),
    'subtype', sci.subtype,
    'tone', sci.tone,
    'style_meta', sci.style_meta,
    'image_url', coalesce(
      nullif(sci.image_url, ''),
      (
        SELECT a->>'uri'
        FROM jsonb_array_elements(r.asset_manifest->'assets') a
        WHERE a->>'role' = 'thumbnail'
          AND a->>'mime' IN ('image/png', 'image/webp', 'image/jpeg', 'image/svg+xml')
        LIMIT 1
      )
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
  LEFT JOIN public.store_catalog_items sci
    ON sci.virtual_item_id = i.id
   AND sci.is_active = true
  WHERE i.status = 'active'
    AND i.family IN ('vehicle', 'accessory', 'profile-frame', 'badge', 'title', 'chat-bubble')
$function$;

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

  SELECT p.id, p.profile_id, p.name, p.avatar_url
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_visible := famo_competitions.is_public_winner_visible(v_profile.id, p_viewer);

  RETURN jsonb_build_object(
    'user_id', CASE WHEN v_visible THEN v_profile.id ELSE NULL END,
    'profile_id', CASE WHEN v_visible THEN v_profile.profile_id ELSE NULL END,
    'display_name', CASE WHEN v_visible THEN v_profile.name ELSE NULL END,
    'avatar_url', CASE WHEN v_visible THEN v_profile.avatar_url ELSE NULL END,
    'visible', v_visible,
    'rank', 1,
    'score', v_score::text
  );
END
$function$;

REVOKE ALL ON FUNCTION famo_competitions.public_top_leader(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION famo_competitions.public_top_leader(uuid, text, uuid) TO service_role;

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
