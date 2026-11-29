-- Optimize public.competition_public_read('list') to return only current/pending cycles
-- plus the next 1 upcoming scheduled cycle per series (excluding settled/archived history,
-- which is served exclusively by hall_of_fame), eliminating duplicate banners and cutting DB time.

BEGIN;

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
  v_part_override integer := NULL;
BEGIN
  PERFORM set_config('response.headers', '[{"Cache-Control":"no-store"}]', true);

  IF jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR octet_length(p_input::text) > 1024 THEN
    RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
  END IF;

  IF auth.role() = 'authenticated' THEN
    actor := famo_competitions.require_viewer_readonly();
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
        famo_competitions.public_cycle_and_leader(base.id, actor) AS enriched_value,
        base.sort_bucket,
        base.sort_at
      FROM (
        SELECT
          c.id,
          CASE
            WHEN c.state = 'active' THEN 0
            WHEN c.state = 'scheduled' AND c.starts_at <= statement_timestamp() THEN 0
            ELSE 2
          END AS sort_bucket,
          -extract(epoch FROM c.starts_at) AS sort_at
        FROM famo_competitions.cycles c
        LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
        LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
        WHERE c.cancellation_reason IS NULL
          AND (
            c.state IN ('active', 'settlement_pending')
            OR (c.state = 'scheduled' AND c.starts_at <= statement_timestamp())
          )
          AND (
            op.competition_id IS NOT NULL
            OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
          )
        UNION ALL
        SELECT
          nxt.id,
          1 AS sort_bucket,
          extract(epoch FROM nxt.starts_at) AS sort_at
        FROM (
          SELECT DISTINCT ON (c.series_id)
            c.id,
            c.starts_at
          FROM famo_competitions.cycles c
          LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
          LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
          WHERE c.cancellation_reason IS NULL
            AND c.state = 'scheduled'
            AND c.starts_at > statement_timestamp()
            AND (
              op.competition_id IS NOT NULL
              OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
            )
          ORDER BY c.series_id, c.starts_at ASC
        ) nxt
      ) base
    ) x
    WHERE x.enriched_value IS NOT NULL;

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
              'scoring_unit', CASE
                WHEN s.competition_type = 'weekly_all_gifts' THEN 'coins'
                WHEN s.competition_type = 'weekly_gift' THEN 'gifts'
                ELSE 'points'
              END,
              'title', c.title,
              'cycle_date', c.cycle_date,
              'starts_at', c.starts_at,
              'ends_at', c.ends_at,
              'gift_snapshot', c.gift_snapshot,
              'settled_at', cs.settled_at,
              'winners_count', cs.winner_count,
              'sender_podium', CASE WHEN s.competition_type IN ('weekly_gift', 'weekly_all_gifts') THEN famo_competitions.public_hof_podium(c.id, 'sender', actor) ELSE '[]'::jsonb END,
              'receiver_podium', CASE WHEN s.competition_type IN ('weekly_gift', 'weekly_all_gifts') THEN famo_competitions.public_hof_podium(c.id, 'receiver', actor) ELSE '[]'::jsonb END,
              'room_podium', CASE WHEN s.competition_type = 'daily_voice_rooms' THEN famo_competitions.public_hof_podium(c.id, 'room', actor) ELSE '[]'::jsonb END,
              'broadcaster_podium', CASE WHEN s.competition_type LIKE 'broadcaster_%' THEN famo_competitions.public_hof_podium(c.id, 'broadcaster', actor) ELSE '[]'::jsonb END,
              'creator_podium', CASE WHEN s.competition_type LIKE 'video_creator_%' THEN famo_competitions.public_hof_podium(c.id, 'creator', actor) ELSE '[]'::jsonb END
            ) AS entry
          FROM famo_competitions.cycles c
          JOIN famo_competitions.series s ON s.id = c.series_id
          JOIN famo_competitions.cycle_settlements cs ON cs.competition_id = c.id
          WHERE c.state IN ('settled', 'archived')
            AND c.cancellation_reason IS NULL
          ORDER BY c.ends_at DESC
          LIMIT 30
        ) h
      ), '[]'::jsonb)
    ) INTO result;

  ELSIF p_op = 'detail' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'mode'))
       OR p_input->>'competitionId' IS NULL THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := (p_input->>'competitionId')::uuid;
    cycle := famo_competitions.public_cycle_with_counts(cid, NULL);
    IF cycle IS NULL THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;
    result := jsonb_build_object('competition', cycle, 'reward_catalog', famo_competition_admin.reward_catalog());

  ELSIF p_op = 'leaderboard' THEN
    IF EXISTS (SELECT 1 FROM jsonb_object_keys(p_input) k WHERE k NOT IN ('competitionId', 'mode'))
       OR p_input->>'competitionId' IS NULL THEN
      RAISE EXCEPTION 'competition_request_invalid' USING ERRCODE = '22023';
    END IF;
    cid := (p_input->>'competitionId')::uuid;

    IF NOT EXISTS (
      SELECT 1
      FROM famo_competitions.cycles c
      JOIN famo_competitions.acceptance_windows w ON w.competition_id = c.id
      LEFT JOIN famo_competitions.official_publications op ON op.competition_id = c.id
      LEFT JOIN famo_competitions.trial_publications tp ON tp.competition_id = c.id
      WHERE c.id = cid
        AND c.state <> 'draft'
        AND (
          op.competition_id IS NOT NULL
          OR (tp.competition_id IS NOT NULL AND c.state <> 'cancelled')
        )
    ) THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;

    IF actor IS NULL THEN
      RAISE EXCEPTION 'competition_session_invalid' USING ERRCODE = '28000';
    END IF;

    mode := p_input->>'mode';
    IF mode IS NULL OR mode NOT IN ('sender', 'receiver', 'room', 'broadcaster', 'creator') THEN
      RAISE EXCEPTION 'competition_board_unavailable' USING ERRCODE = 'PT404';
    END IF;

    IF EXISTS (SELECT 1 FROM famo_competitions.cycles c WHERE c.id = cid AND c.state = 'cancelled') THEN
      RAISE EXCEPTION 'competition_board_unavailable' USING ERRCODE = 'PT404';
    END IF;

    board := famo_competitions.accepted_leaderboard(cid, mode, actor);
    IF mode IN ('room', 'creator') AND (board ? '_participants_count') THEN
      v_part_override := (board->>'_participants_count')::integer;
    END IF;
    board := board - '_participants_count';

    cycle := famo_competitions.public_cycle_with_counts(cid, v_part_override);
    IF cycle IS NULL THEN
      RAISE EXCEPTION 'competition_not_found' USING ERRCODE = 'PT404';
    END IF;

    IF mode IN ('room', 'broadcaster', 'creator') THEN
      result := board || jsonb_build_object(
        'competition', cycle,
        'state', cycle->>'state',
        'rewards_granted', cycle->'rewards_granted',
        'rewards_completed_at', cycle->'rewards_completed_at'
      );
    ELSE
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
    PERFORM famo_competitions.require_viewer_readonly();
  END IF;

  RETURN result || jsonb_build_object('available', true, 'user_id', actor, 'server_time', clock_timestamp());
EXCEPTION
  WHEN serialization_failure OR deadlock_detected OR lock_not_available THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'competition_busy_retry';
END
$function$;

REVOKE ALL ON FUNCTION public.competition_public_read(text, jsonb) FROM PUBLIC, service_role;
GRANT EXECUTE ON FUNCTION public.competition_public_read(text, jsonb) TO anon, authenticated;

COMMIT;
