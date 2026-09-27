-- Review unit: must ship with the remaining Trivia state/score ingress protections.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA IF NOT EXISTS famo_private;
CREATE TABLE famo_private.trivia_financial_finality (
  session_id uuid PRIMARY KEY,
  outcome text NOT NULL CHECK(outcome IN ('settled','refunded')),
  actor_id uuid NOT NULL,
  result jsonb NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE famo_private.trivia_financial_finality ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.trivia_financial_finality FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION famo_private.finish_trivia_session_v1(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, pg_temp
AS $function$
DECLARE
  v_session room_trivia_sessions;
  v_winner_player room_trivia_players;
  v_winner_team room_trivia_teams;
  v_total_coins integer;
  v_platform_fee integer;
  v_host_fee integer;
  v_winner_coins integer;
  v_team_member_count integer;
  v_per_member_coins integer;
BEGIN
  SELECT * INTO v_session
  FROM room_trivia_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  -- Calculate prize pool
  SELECT COUNT(*) * v_session.entry_cost INTO v_total_coins
  FROM room_trivia_players
  WHERE session_id = p_session_id AND refunded_at IS NULL;

  -- 5% platform, 5% host
  v_platform_fee := v_total_coins * 5 / 100;
  v_host_fee := v_total_coins * 5 / 100;
  v_winner_coins := v_total_coins - v_platform_fee - v_host_fee;

  -- Pay host
  IF v_host_fee > 0 AND v_session.host_user_id IS NOT NULL THEN
    UPDATE wallets SET coins = coins + v_host_fee
    WHERE user_id = v_session.host_user_id;
  END IF;

  -- TEAM MODE
  IF v_session.mode = 'team' THEN
    SELECT * INTO v_winner_team
    FROM room_trivia_teams
    WHERE session_id = p_session_id
    ORDER BY total_score DESC
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'No teams found');
    END IF;

    SELECT COUNT(*) INTO v_team_member_count
    FROM room_trivia_players
    WHERE session_id = p_session_id
      AND team_id = v_winner_team.id
      AND refunded_at IS NULL;

    v_per_member_coins := CASE WHEN v_team_member_count > 0
      THEN v_winner_coins / v_team_member_count
      ELSE 0
    END;

    IF v_per_member_coins > 0 THEN
      UPDATE wallets
      SET coins = coins + v_per_member_coins
      WHERE user_id IN (
        SELECT user_id FROM room_trivia_players
        WHERE session_id = p_session_id
          AND team_id = v_winner_team.id
          AND refunded_at IS NULL
      );
    END IF;

    SELECT * INTO v_winner_player
    FROM room_trivia_players
    WHERE session_id = p_session_id
      AND team_id = v_winner_team.id
      AND user_id = v_winner_team.captain_user_id
    LIMIT 1;

    IF NOT FOUND THEN
      SELECT * INTO v_winner_player
      FROM room_trivia_players
      WHERE session_id = p_session_id
        AND team_id = v_winner_team.id
        AND refunded_at IS NULL
      LIMIT 1;
    END IF;

    UPDATE room_trivia_sessions
    SET status = 'finished',
        winner_id = v_winner_player.user_id,
        winner_coins = v_winner_coins,
        finished_at = now()
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true,
      'mode', 'team',
      'winner_team_id', v_winner_team.id,
      'winner_team_name', v_winner_team.name,
      'winner_team_score', v_winner_team.total_score,
      'winner_coins', v_winner_coins,
      'per_member_coins', v_per_member_coins,
      'member_count', v_team_member_count,
      'host_fee', v_host_fee
    );
  END IF;

  -- SOLO MODE
  SELECT * INTO v_winner_player
  FROM room_trivia_players
  WHERE session_id = p_session_id AND refunded_at IS NULL
  ORDER BY score DESC, total_time_ms ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'No players');
  END IF;

  IF v_winner_coins > 0 THEN
    UPDATE wallets SET coins = coins + v_winner_coins
    WHERE user_id = v_winner_player.user_id;
  END IF;

  UPDATE room_trivia_sessions
  SET status = 'finished',
      winner_id = v_winner_player.user_id,
      winner_coins = v_winner_coins,
      finished_at = now()
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true,
    'mode', 'solo',
    'winner_id', v_winner_player.user_id,
    'winner_coins', v_winner_coins,
    'winner_score', v_winner_player.score,
    'host_fee', v_host_fee
  );
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.finish_trivia_session_v1(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.finish_trivia_session(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE
  s public.room_trivia_sessions;
  final famo_private.trivia_financial_finality;
  r jsonb;
  w record;
  before_balances jsonb := '{}'::jsonb;
  delta integer;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'session_not_found'; END IF;
  IF auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room(s.room_id,auth.uid()),false)
    OR NOT coalesce(public.room_voice_access(s.room_id),false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  SELECT * INTO final FROM famo_private.trivia_financial_finality WHERE session_id=s.id;
  IF FOUND THEN
    IF final.outcome='settled' THEN RETURN final.result || '{"replayed":true}'::jsonb; END IF;
    RETURN jsonb_build_object('success',false,'error','session_already_refunded');
  END IF;
  -- Fail closed for legacy final records, even if no new ledger record exists.
  IF s.status IS DISTINCT FROM 'active' OR s.finished_at IS NOT NULL OR s.winner_id IS NOT NULL OR coalesce(s.winner_coins,0)>0 THEN
    RETURN jsonb_build_object('success',false,'error','session_not_settleable');
  END IF;
  IF s.entry_cost IS NULL OR s.entry_cost<0 OR s.current_question<s.total_questions THEN
    RETURN jsonb_build_object('success',false,'error','session_not_complete');
  END IF;
  -- Validate every potential payee before the legacy prize formula runs. This also
  -- prevents its early error return from leaving a partial host payment behind.
  IF EXISTS (SELECT 1 FROM public.room_trivia_players p LEFT JOIN public.wallets payee ON payee.user_id=p.user_id
    WHERE p.session_id=s.id AND p.refunded_at IS NULL AND payee.user_id IS NULL)
    OR (s.host_user_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.wallets WHERE user_id=s.host_user_id)) THEN
    RAISE EXCEPTION 'settlement_wallet_missing';
  END IF;
  FOR w IN SELECT user_id,coins FROM public.wallets WHERE user_id=s.host_user_id OR user_id IN
    (SELECT user_id FROM public.room_trivia_players WHERE session_id=s.id AND refunded_at IS NULL)
    ORDER BY user_id FOR UPDATE LOOP
    before_balances := before_balances || jsonb_build_object(w.user_id::text,w.coins);
  END LOOP;
  r := famo_private.finish_trivia_session_v1(s.id);
  IF NOT coalesce((r->>'success')::boolean,false) THEN RAISE EXCEPTION 'settlement_incomplete'; END IF;
  IF r->>'mode'='team' AND coalesce((r->>'member_count')::integer,0)=0 THEN
    RAISE EXCEPTION 'settlement_has_no_eligible_winner';
  END IF;
  FOR w IN SELECT user_id,coins FROM public.wallets WHERE before_balances ? user_id::text LOOP
    delta := w.coins-(before_balances->>w.user_id::text)::integer;
    IF delta<>0 THEN
      INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
      VALUES(w.user_id,'trivia_settlement',delta,'Trivia settlement',jsonb_build_object('session_id',s.id,'actor_id',auth.uid()));
    END IF;
  END LOOP;
  INSERT INTO famo_private.trivia_financial_finality(session_id,outcome,actor_id,result)
  VALUES(s.id,'settled',auth.uid(),r);
  RETURN r;
END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_trivia_session(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE s public.room_trivia_sessions; final famo_private.trivia_financial_finality; p record; r jsonb;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'session_not_found'; END IF;
  IF auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room(s.room_id,auth.uid()),false)
    OR NOT coalesce(public.room_voice_access(s.room_id),false) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  SELECT * INTO final FROM famo_private.trivia_financial_finality WHERE session_id=s.id;
  IF FOUND THEN
    IF final.outcome='refunded' THEN RETURN final.result || '{"replayed":true}'::jsonb; END IF;
    RETURN jsonb_build_object('success',false,'error','session_already_settled');
  END IF;
  IF s.status IS NULL OR s.status NOT IN ('waiting','active') OR s.finished_at IS NOT NULL
    OR s.winner_id IS NOT NULL OR coalesce(s.winner_coins,0)>0 OR s.entry_cost IS NULL OR s.entry_cost<0 THEN
    RETURN jsonb_build_object('success',false,'error','session_not_refundable');
  END IF;
  FOR p IN SELECT * FROM public.room_trivia_players WHERE session_id=s.id AND refunded_at IS NULL ORDER BY user_id FOR UPDATE LOOP
    IF s.entry_cost>0 THEN
      UPDATE public.wallets SET coins=coins+s.entry_cost WHERE user_id=p.user_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'refund_wallet_missing'; END IF;
      INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
      VALUES(p.user_id,'trivia_refund',s.entry_cost,'Trivia cancellation refund',jsonb_build_object('session_id',s.id,'actor_id',auth.uid()));
    END IF;
    UPDATE public.room_trivia_players SET refunded_at=clock_timestamp() WHERE id=p.id;
  END LOOP;
  UPDATE public.room_trivia_sessions SET status='finished',finished_at=clock_timestamp() WHERE id=s.id;
  r:=jsonb_build_object('success',true,'outcome','refunded','session_id',s.id);
  INSERT INTO famo_private.trivia_financial_finality(session_id,outcome,actor_id,result) VALUES(s.id,'refunded',auth.uid(),r);
  RETURN r;
END;
$function$;
REVOKE ALL ON FUNCTION public.finish_trivia_session(uuid),public.cancel_trivia_session(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finish_trivia_session(uuid),public.cancel_trivia_session(uuid) TO authenticated;
COMMIT;
