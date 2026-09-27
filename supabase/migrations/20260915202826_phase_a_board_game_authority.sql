-- Ludo/Race security boundary. Existing board movement and prize formula bodies
-- are retained privately; API callers must pass actor/context/state validation.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE public.room_ludo_sessions,public.room_race_sessions IN SHARE ROW EXCLUSIVE MODE;
DO $check$ BEGIN
 IF EXISTS(SELECT 1 FROM public.room_ludo_sessions WHERE status IN ('waiting','playing')) OR EXISTS(SELECT 1 FROM public.room_race_sessions WHERE status IN ('waiting','playing')) THEN
  RAISE EXCEPTION 'phase_a_requires_legacy_board_sessions_finished';
 END IF;
END $check$;
CREATE TABLE famo_private.board_game_finality(
 game text NOT NULL CHECK(game IN ('ludo','race')),session_id uuid NOT NULL,
 actor_id uuid NOT NULL,result jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(game,session_id)
);
ALTER TABLE famo_private.board_game_finality ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON famo_private.board_game_finality FROM PUBLIC,anon,authenticated;

CREATE FUNCTION famo_private.board_game_action(p_game text,p_action text,p_session uuid,p_user uuid,p_piece integer DEFAULT NULL,p_team text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 v_actor uuid:=auth.uid();v_session jsonb;v_player jsonb;v_result jsonb;v_users uuid[];v_user uuid;
 v_before jsonb:='{}';v_coins integer;v_manager boolean;v_peer_count integer;v_name text;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE='42501'; END IF;
 IF p_game IS NULL OR p_game NOT IN ('ludo','race') OR p_action IS NULL OR p_action NOT IN ('join','leave','cancel','resign','roll','move','finish_team') THEN RAISE EXCEPTION 'invalid_game_action'; END IF;
 IF p_game='race' AND p_action IN ('move','finish_team') THEN RAISE EXCEPTION 'invalid_game_action'; END IF;
 EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE','room_'||p_game||'_sessions') INTO v_session USING p_session;
 IF v_session IS NULL THEN RAISE EXCEPTION 'session_not_found'; END IF;
 IF NOT coalesce(public.room_voice_access((v_session->>'room_id')::uuid),false) THEN RAISE EXCEPTION 'room_access_denied' USING ERRCODE='42501'; END IF;
 v_manager:=coalesce(public.can_manage_live_room((v_session->>'room_id')::uuid,v_actor),false);
 EXECUTE format('SELECT to_jsonb(p) FROM public.%I p WHERE session_id=$1 AND user_id=$2 AND refunded_at IS NULL','room_'||p_game||'_players') INTO v_player USING p_session,p_user;
 IF p_action IN ('join','leave','cancel') AND p_user IS DISTINCT FROM v_actor THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF p_action='cancel' AND NOT v_manager THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF p_action IN ('resign','roll','move') THEN
  IF v_player IS NULL THEN RAISE EXCEPTION 'player_not_active'; END IF;
  IF p_user IS DISTINCT FROM v_actor THEN
   IF p_action='resign' THEN
    -- Preserve the existing 45-second disconnected-player watchdog, but verify on the server.
    IF EXISTS(SELECT 1 FROM public.live_room_participants WHERE room_id=(v_session->>'room_id')::uuid AND user_id=p_user AND left_at IS NULL AND last_seen_at>clock_timestamp()-interval '45 seconds') THEN RAISE EXCEPTION 'player_still_connected' USING ERRCODE='42501'; END IF;
   ELSIF p_game<>'ludo' OR NOT coalesce((v_session->>'team_mode')::boolean,false) OR v_player->>'left_at' IS NULL THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
   END IF;
  END IF;
 END IF;
 IF p_action='finish_team' THEN
  IF p_team IS NULL OR p_team NOT IN ('A','B') OR NOT coalesce((v_session->>'team_mode')::boolean,false) THEN RAISE EXCEPTION 'invalid_team'; END IF;
  SELECT count(*) INTO v_peer_count FROM public.room_ludo_players WHERE session_id=p_session AND refunded_at IS NULL AND left_at IS NULL
   AND seat_number IN (CASE WHEN p_team='A' THEN 2 ELSE 1 END,CASE WHEN p_team='A' THEN 4 ELSE 3 END);
  IF v_peer_count<>0 THEN RAISE EXCEPTION 'opposing_team_still_active'; END IF;
 END IF;
 IF v_session->>'status' NOT IN ('waiting','playing') OR EXISTS(SELECT 1 FROM famo_private.board_game_finality WHERE game=p_game AND session_id=p_session) THEN
  RETURN jsonb_build_object('success',false,'error','session_financially_final');
 END IF;
 IF (v_session->>'entry_cost')::integer<0 OR (v_session->>'platform_fee_percent')::integer NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'invalid_game_configuration'; END IF;
 IF p_action IN ('roll','move') THEN
  IF v_session->>'status'<>'playing' OR (v_session->>'current_turn_user_id')::uuid IS DISTINCT FROM p_user THEN RAISE EXCEPTION 'not_your_turn'; END IF;
  IF v_player->>'left_at' IS NOT NULL AND (p_game<>'ludo' OR NOT coalesce((v_session->>'team_mode')::boolean,false)) THEN RAISE EXCEPTION 'player_resigned'; END IF;
  IF p_game='ludo' AND p_action='roll' AND coalesce((v_session->>'last_roll')::int,0)>0 THEN
   RETURN jsonb_build_object('success',true,'replayed',true,'roll',(v_session->>'last_roll')::int,'turn_passed',false);
  END IF;
 END IF;
 IF p_action='cancel' AND p_game='ludo' AND v_session->>'status'='playing' AND v_player IS NULL THEN RAISE EXCEPTION 'forfeit_requires_player'; END IF;
 -- Lock every possible payer/payee before the preserved formula runs. Missing
 -- wallets or audit failures abort the whole operation, never partial settlement.
 EXECUTE format('SELECT array_agg(DISTINCT user_id ORDER BY user_id) FROM (SELECT user_id FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL UNION SELECT $2::uuid) q','room_'||p_game||'_players') INTO v_users USING p_session,CASE WHEN p_action='join' THEN p_user END;
 FOREACH v_user IN ARRAY coalesce(v_users,'{}'::uuid[]) LOOP
  IF v_user IS NULL THEN CONTINUE; END IF;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id=v_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'game_wallet_missing'; END IF;
  v_before:=v_before||jsonb_build_object(v_user::text,v_coins);
 END LOOP;
 v_name:=CASE p_action
  WHEN 'join' THEN 'join_'||p_game||'_session'
  WHEN 'leave' THEN 'leave_'||p_game||'_session'
  WHEN 'cancel' THEN 'cancel_'||p_game||'_session'
  WHEN 'resign' THEN 'resign_'||p_game||'_game'
  WHEN 'roll' THEN CASE WHEN p_game='ludo' THEN 'get_ludo_roll' ELSE 'roll_race_dice' END
  WHEN 'move' THEN 'move_ludo_piece' WHEN 'finish_team' THEN 'finish_ludo_team_game' END;
 IF p_action='move' THEN EXECUTE format('SELECT famo_private.%I($1,$2,$3)',v_name) INTO v_result USING p_session,p_user,p_piece;
 ELSIF p_action='finish_team' THEN EXECUTE format('SELECT famo_private.%I($1,$2)',v_name) INTO v_result USING p_session,p_team;
 ELSE EXECUTE format('SELECT famo_private.%I($1,$2)',v_name) INTO v_result USING p_session,p_user;
 END IF;
 IF NOT coalesce((v_result->>'success')::boolean,false) THEN RAISE EXCEPTION '%',coalesce(v_result->>'error','game_action_failed'); END IF;
 FOREACH v_user IN ARRAY coalesce(v_users,'{}'::uuid[]) LOOP
  IF v_user IS NULL THEN CONTINUE; END IF;
  SELECT coins INTO v_coins FROM public.wallets WHERE user_id=v_user;
  IF v_coins IS DISTINCT FROM (v_before->>v_user::text)::integer THEN
   INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
   VALUES(v_user,p_game||'_'||p_action,v_coins-(v_before->>v_user::text)::integer,'Board game financial action',jsonb_build_object('session_id',p_session,'actor_id',v_actor));
  END IF;
 END LOOP;
 EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1','room_'||p_game||'_sessions') INTO v_session USING p_session;
 IF v_session->>'status' IN ('finished','cancelled') THEN
  INSERT INTO famo_private.board_game_finality(game,session_id,actor_id,result) VALUES(p_game,p_session,v_actor,v_result);
 END IF;
 RETURN v_result;
END $fn$;
REVOKE ALL ON FUNCTION famo_private.board_game_action(text,text,uuid,uuid,integer,text) FROM PUBLIC,anon,authenticated;
-- Preserved formula bodies and public wrappers follow below.

CREATE OR REPLACE FUNCTION famo_private.join_ludo_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session room_ludo_sessions;
  v_wallet_coins integer;
  v_player_count integer;
  v_seat_number integer;
  v_colors text[] := ARRAY['#ef4444','#3b82f6','#22c55e','#f59e0b'];
BEGIN
  SELECT * INTO v_session
  FROM room_ludo_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game already started');
  END IF;

  IF EXISTS (
    SELECT 1 FROM room_ludo_players
    WHERE session_id = p_session_id AND user_id = p_user_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already joined');
  END IF;

  SELECT COUNT(*) INTO v_player_count
  FROM room_ludo_players
  WHERE session_id = p_session_id;

  IF v_player_count >= v_session.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is full');
  END IF;

  SELECT coins INTO v_wallet_coins
  FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF v_wallet_coins < v_session.entry_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  UPDATE wallets SET coins = coins - v_session.entry_cost
  WHERE user_id = p_user_id;

  v_seat_number := v_player_count + 1;

  INSERT INTO room_ludo_players (
    session_id, user_id, seat_number, color,
    piece1, piece2, piece3, piece4, pieces_finished
  )
  VALUES (
    p_session_id, p_user_id, v_seat_number,
    v_colors[v_seat_number],
    -1, -1, -1, -1, 0
  );

  RETURN jsonb_build_object(
    'success', true,
    'seat_number', v_seat_number,
    'color', v_colors[v_seat_number]
  );
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.join_ludo_session(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.join_ludo_session(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('ludo','join',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.join_ludo_session(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.join_ludo_session(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.leave_ludo_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_session room_ludo_sessions;
  v_other_user_id uuid;
  v_total_coins integer;
  v_platform_fee integer;
  v_winner_coins integer;
begin
  select * into v_session
  from room_ludo_sessions
  where id = p_session_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Session not found');
  end if;

  if not exists (
    select 1
    from room_ludo_players
    where session_id = p_session_id
      and user_id = p_user_id
      and refunded_at is null
  ) then
    return jsonb_build_object('success', false, 'error', 'Not in session');
  end if;

  -- قبل بدء اللعبة: refund عادي
  if v_session.status = 'waiting' then
    update wallets
    set coins = coins + v_session.entry_cost
    where user_id = p_user_id;

    update room_ludo_players
    set refunded_at = now()
    where session_id = p_session_id
      and user_id = p_user_id;

    return jsonb_build_object('success', true, 'mode', 'refund');
  end if;

  -- أثناء اللعب: يعتبر انسحاب وخسارة، والخصم يفوز
  if v_session.status = 'playing' then
    select user_id into v_other_user_id
    from room_ludo_players
    where session_id = p_session_id
      and refunded_at is null
      and user_id <> p_user_id
    order by seat_number asc
    limit 1;

    if v_other_user_id is null then
      return jsonb_build_object('success', false, 'error', 'Opponent not found');
    end if;

    select count(*) * v_session.entry_cost into v_total_coins
    from room_ludo_players
    where session_id = p_session_id
      and refunded_at is null;

    v_platform_fee := v_total_coins * v_session.platform_fee_percent / 100;
    v_winner_coins := v_total_coins - v_platform_fee;

    update wallets
    set coins = coins + v_winner_coins
    where user_id = v_other_user_id;

    update room_ludo_players
    set refunded_at = now()
    where session_id = p_session_id
      and user_id = p_user_id;

    update room_ludo_sessions
    set status = 'finished',
        winner_id = v_other_user_id,
        winner_coins = v_winner_coins,
        finished_at = now(),
        last_roll = 0
    where id = p_session_id;

    return jsonb_build_object(
      'success', true,
      'mode', 'forfeit',
      'winner_id', v_other_user_id,
      'winner_coins', v_winner_coins
    );
  end if;

  return jsonb_build_object('success', false, 'error', 'Cannot leave now');
end;
$function$
;
REVOKE ALL ON FUNCTION famo_private.leave_ludo_session(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.leave_ludo_session(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('ludo','leave',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.leave_ludo_session(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.leave_ludo_session(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.cancel_ludo_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_session room_ludo_sessions;
  v_player record;
  v_other_user_id uuid;
  v_total_coins integer;
  v_platform_fee integer;
  v_winner_coins integer;
begin
  select * into v_session
  from room_ludo_sessions
  where id = p_session_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Session not found');
  end if;

  if v_session.status not in ('waiting', 'playing') then
    return jsonb_build_object('success', false, 'error', 'Cannot cancel');
  end if;

  -- لو waiting: refund للجميع
  if v_session.status = 'waiting' then
    for v_player in
      select user_id from room_ludo_players
      where session_id = p_session_id and refunded_at is null
    loop
      update wallets
      set coins = coins + v_session.entry_cost
      where user_id = v_player.user_id;

      update room_ludo_players
      set refunded_at = now()
      where session_id = p_session_id
        and user_id = v_player.user_id;
    end loop;

    update room_ludo_sessions
    set status = 'cancelled',
        cancelled_at = now()
    where id = p_session_id;

    return jsonb_build_object('success', true, 'mode', 'refund_all');
  end if;

  -- لو playing: من ألغى يعتبر خاسر، والآخر يفوز
  if v_session.status = 'playing' then
    select user_id into v_other_user_id
    from room_ludo_players
    where session_id = p_session_id
      and refunded_at is null
      and user_id <> p_user_id
    order by seat_number asc
    limit 1;

    if v_other_user_id is null then
      return jsonb_build_object('success', false, 'error', 'Opponent not found');
    end if;

    select count(*) * v_session.entry_cost into v_total_coins
    from room_ludo_players
    where session_id = p_session_id
      and refunded_at is null;

    v_platform_fee := v_total_coins * v_session.platform_fee_percent / 100;
    v_winner_coins := v_total_coins - v_platform_fee;

    update wallets
    set coins = coins + v_winner_coins
    where user_id = v_other_user_id;

    update room_ludo_players
    set refunded_at = now()
    where session_id = p_session_id
      and user_id = p_user_id;

    update room_ludo_sessions
    set status = 'finished',
        winner_id = v_other_user_id,
        winner_coins = v_winner_coins,
        finished_at = now(),
        last_roll = 0
    where id = p_session_id;

    return jsonb_build_object(
      'success', true,
      'mode', 'forfeit',
      'winner_id', v_other_user_id,
      'winner_coins', v_winner_coins
    );
  end if;

  return jsonb_build_object('success', false, 'error', 'Cannot cancel');
end;
$function$
;
REVOKE ALL ON FUNCTION famo_private.cancel_ludo_session(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.cancel_ludo_session(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('ludo','cancel',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.cancel_ludo_session(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cancel_ludo_session(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.resign_ludo_game(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session record;
  v_player record;
  v_active_count integer := 0;
  v_winner_id uuid := null;
  v_next_turn_user_id uuid := null;
  v_total_players integer := 0;
  v_total_prize integer := 0;
  v_team_a_count integer := 0;
  v_team_b_count integer := 0;
BEGIN
  SELECT * INTO v_session FROM public.room_ludo_sessions
  WHERE id = p_session_id AND status = 'playing' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not active');
  END IF;

  SELECT * INTO v_player FROM public.room_ludo_players
  WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  UPDATE public.room_ludo_players SET left_at = now()
  WHERE session_id = p_session_id AND user_id = p_user_id;

  -- Team mode
  IF COALESCE(v_session.team_mode, false) = true AND v_session.max_players = 4 THEN
    SELECT COUNT(*) INTO v_team_a_count FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL AND seat_number IN (1,3);
    SELECT COUNT(*) INTO v_team_b_count FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL AND seat_number IN (2,4);

    IF v_team_a_count = 0 AND v_team_b_count > 0 THEN
      RETURN famo_private.finish_ludo_team_game(p_session_id, 'B');
    END IF;
    IF v_team_b_count = 0 AND v_team_a_count > 0 THEN
      RETURN famo_private.finish_ludo_team_game(p_session_id, 'A');
    END IF;
    -- Only terminate without a winner when both teams are empty.
    IF v_team_a_count = 0 AND v_team_b_count = 0 THEN
    UPDATE public.room_ludo_sessions
    SET status = 'finished', current_turn_user_id = null, finished_at = now()
    WHERE id = p_session_id;
    RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', true, 'winner_id', null, 'winner_coins', 0);
    END IF;

  ELSE
    -- Classic mode
    SELECT COUNT(*) INTO v_active_count FROM public.room_ludo_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL;

    -- 1 player left = they win
    IF v_active_count = 1 THEN
      SELECT user_id INTO v_winner_id FROM public.room_ludo_players
      WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL LIMIT 1;

      SELECT COUNT(*) INTO v_total_players FROM public.room_ludo_players
      WHERE session_id = p_session_id AND refunded_at IS NULL;

      IF COALESCE(v_session.entry_cost, 0) > 0 THEN
        v_total_prize := floor((v_session.entry_cost * v_total_players)::numeric * 0.9);
        UPDATE public.wallets SET coins = coins + v_total_prize WHERE user_id = v_winner_id;
      END IF;

      UPDATE public.room_ludo_sessions
      SET status = 'finished', winner_id = v_winner_id,
          winner_coins = v_total_prize, current_turn_user_id = null, finished_at = now()
      WHERE id = p_session_id;

      RETURN jsonb_build_object(
        'success', true, 'resigned', true, 'game_ended', true,
        'winner_id', v_winner_id::text, 'winner_coins', v_total_prize
      );
    END IF;

    -- 0 players left = no winner, just close
    IF v_active_count = 0 THEN
      UPDATE public.room_ludo_sessions
      SET status = 'finished', current_turn_user_id = null, finished_at = now()
      WHERE id = p_session_id;
      RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', true, 'winner_id', null, 'winner_coins', 0);
    END IF;
  END IF;

  -- Game continues — pass turn if this player had it
  IF v_session.current_turn_user_id = p_user_id THEN
    v_next_turn_user_id := _ludo_next_player_clockwise(
      p_session_id, v_player.seat_number,
      COALESCE(v_session.max_players, 4),
      COALESCE(v_session.team_mode, false)
    );
    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_turn_user_id, last_roll = 0,
        display_roll = 0, display_roll_user_id = null
    WHERE id = p_session_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', false);
END;
$function$
;;
REVOKE ALL ON FUNCTION famo_private.resign_ludo_game(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.resign_ludo_game(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('ludo','resign',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.resign_ludo_game(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resign_ludo_game(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.get_ludo_roll(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session public.room_ludo_sessions;
  v_player public.room_ludo_players;
  v_roll integer;
  v_consecutive_sixes integer;
  v_next_player_id uuid;
  v_no_movable_piece boolean;
  v_p1 integer; v_p2 integer; v_p3 integer; v_p4 integer;
BEGIN
  SELECT * INTO v_session
  FROM public.room_ludo_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND OR v_session.status != 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not active');
  END IF;

  IF v_session.current_turn_user_id != p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not your turn');
  END IF;

  SELECT * INTO v_player
  FROM public.room_ludo_players
  WHERE session_id = p_session_id
    AND user_id = p_user_id
    AND refunded_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  IF COALESCE(v_session.team_mode, false) = false
     AND v_player.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player resigned');
  END IF;

  v_roll := floor(random() * 6 + 1)::integer;
  v_consecutive_sixes := COALESCE(v_session.consecutive_sixes, 0);

  IF v_roll = 6 THEN
    v_consecutive_sixes := v_consecutive_sixes + 1;
  ELSE
    v_consecutive_sixes := 0;
  END IF;

  v_p1 := COALESCE(v_player.piece1, -1);
  v_p2 := COALESCE(v_player.piece2, -1);
  v_p3 := COALESCE(v_player.piece3, -1);
  v_p4 := COALESCE(v_player.piece4, -1);

  v_no_movable_piece := NOT (
    (v_p1 = -1 AND v_roll = 6) OR (v_p1 BETWEEN 0 AND 50) OR (v_p1 BETWEEN 52 AND 56 AND v_p1 + v_roll <= 57) OR
    (v_p2 = -1 AND v_roll = 6) OR (v_p2 BETWEEN 0 AND 50) OR (v_p2 BETWEEN 52 AND 56 AND v_p2 + v_roll <= 57) OR
    (v_p3 = -1 AND v_roll = 6) OR (v_p3 BETWEEN 0 AND 50) OR (v_p3 BETWEEN 52 AND 56 AND v_p3 + v_roll <= 57) OR
    (v_p4 = -1 AND v_roll = 6) OR (v_p4 BETWEEN 0 AND 50) OR (v_p4 BETWEEN 52 AND 56 AND v_p4 + v_roll <= 57)
  );

  v_next_player_id := _ludo_next_player_clockwise(
    p_session_id,
    v_player.seat_number,
    COALESCE(v_session.max_players, 4),
    COALESCE(v_session.team_mode, false)
  );

  IF v_roll = 6 AND v_consecutive_sixes >= 3 THEN
    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        consecutive_sixes = 0, last_roll = 0,
        display_roll = v_roll, display_roll_user_id = p_user_id
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true, 'roll', v_roll,
      'triple_six', true, 'extra_turn', false,
      'turn_passed', true, 'next_turn_user_id', v_next_player_id
    );
  END IF;

  IF v_no_movable_piece THEN
    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_player_id,
        consecutive_sixes = 0, last_roll = 0,
        display_roll = v_roll, display_roll_user_id = p_user_id
    WHERE id = p_session_id;

    RETURN jsonb_build_object(
      'success', true, 'roll', v_roll,
      'triple_six', false, 'extra_turn', false,
      'all_in_home', true, 'turn_passed', true,
      'next_turn_user_id', v_next_player_id
    );
  END IF;

  UPDATE public.room_ludo_sessions
  SET consecutive_sixes = v_consecutive_sixes,
      last_roll = v_roll,
      display_roll = v_roll,
      display_roll_user_id = p_user_id
  WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true, 'roll', v_roll,
    'triple_six', false, 'extra_turn', v_roll = 6,
    'all_in_home', false, 'turn_passed', false
  );
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.get_ludo_roll(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.get_ludo_roll(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('ludo','roll',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.get_ludo_roll(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_ludo_roll(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.move_ludo_piece(p_session_id uuid, p_user_id uuid, p_piece_number integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session public.room_ludo_sessions;
  v_player public.room_ludo_players;
  v_roll integer;
  v_piece_pos integer;
  v_new_pos integer;
  v_next_player_id uuid;
  v_total_coins integer;
  v_winner_coins integer;
  v_platform_fee integer;
  v_pieces_finished integer;
  v_bumped_player record;
  v_safe_squares integer[] := ARRAY[0,8,13,21,26,34,39,47];
  v_bumped boolean := false;
  v_player_color_idx integer;
  v_player_abs_track_pos integer;
  v_other_color_idx integer;
  v_start_positions integer[] := ARRAY[39, 26, 13, 0];
  v_max_players integer;
  v_seat_to_color integer[];
  v_arrow integer := 50;
  v_target integer;
  v_steps_past_arrow integer;
  v_extra_turn_count integer := 0;
  v_opp_stack integer;
BEGIN
  SELECT * INTO v_session FROM public.room_ludo_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.status != 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not active');
  END IF;
  IF v_session.current_turn_user_id != p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not your turn');
  END IF;

  v_max_players := COALESCE(v_session.max_players, 4);
  IF v_max_players = 2 THEN v_seat_to_color := ARRAY[0, 2, -1, -1];
  ELSIF v_max_players = 3 THEN v_seat_to_color := ARRAY[0, 1, 2, -1];
  ELSE v_seat_to_color := ARRAY[0, 1, 2, 3];
  END IF;

  SELECT * INTO v_player FROM public.room_ludo_players
  WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'Player not found'); END IF;
  IF COALESCE(v_session.team_mode, false) = false AND v_player.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player resigned');
  END IF;

  v_roll := COALESCE(v_session.last_roll, 0);
  IF v_roll = 0 THEN RETURN jsonb_build_object('success', false, 'error', 'Roll first'); END IF;

  v_piece_pos := CASE p_piece_number
    WHEN 1 THEN v_player.piece1 WHEN 2 THEN v_player.piece2
    WHEN 3 THEN v_player.piece3 WHEN 4 THEN v_player.piece4 ELSE -999 END;

  IF v_piece_pos = -999 THEN RETURN jsonb_build_object('success', false, 'error', 'Invalid piece'); END IF;
  IF v_piece_pos = 57 THEN RETURN jsonb_build_object('success', false, 'error', 'Already finished'); END IF;
  IF v_piece_pos = -1 AND v_roll != 6 THEN RETURN jsonb_build_object('success', false, 'error', 'Need 6'); END IF;

  -- Position calculation
  IF v_piece_pos = -1 AND v_roll = 6 THEN
    v_new_pos := 0;
  ELSIF v_piece_pos >= 0 AND v_piece_pos <= v_arrow THEN
    v_target := v_piece_pos + v_roll;
    IF v_target <= v_arrow THEN
      v_new_pos := v_target;
    ELSE
      v_steps_past_arrow := v_target - v_arrow;
      v_new_pos := 51 + v_steps_past_arrow;
      IF v_new_pos > 57 THEN RETURN jsonb_build_object('success', false, 'error', 'Overshoot'); END IF;
    END IF;
  ELSIF v_piece_pos >= 52 AND v_piece_pos <= 56 THEN
    v_target := v_piece_pos + v_roll;
    IF v_target <= 56 THEN v_new_pos := v_target;
    ELSIF v_target = 57 THEN v_new_pos := 57;
    ELSE RETURN jsonb_build_object('success', false, 'error', 'Overshoot'); END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'Invalid position');
  END IF;

  -- Apply move
  EXECUTE format('UPDATE public.room_ludo_players SET piece%s = $1, last_roll = $2 WHERE session_id = $3 AND user_id = $4', p_piece_number)
  USING v_new_pos, v_roll, p_session_id, p_user_id;

  SELECT
    (CASE WHEN piece1 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece2 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece3 = 57 THEN 1 ELSE 0 END) +
    (CASE WHEN piece4 = 57 THEN 1 ELSE 0 END)
  INTO v_pieces_finished FROM public.room_ludo_players
  WHERE session_id = p_session_id AND user_id = p_user_id;

  UPDATE public.room_ludo_players SET pieces_finished = v_pieces_finished
  WHERE session_id = p_session_id AND user_id = p_user_id;

  -- Win check
  IF v_pieces_finished = 4 THEN
    SELECT COUNT(*) * v_session.entry_cost INTO v_total_coins
    FROM public.room_ludo_players WHERE session_id = p_session_id AND refunded_at IS NULL;
    v_platform_fee := v_total_coins * v_session.platform_fee_percent / 100;
    v_winner_coins := v_total_coins - v_platform_fee;
    UPDATE public.wallets SET coins = coins + v_winner_coins WHERE user_id = p_user_id;
    UPDATE public.room_ludo_sessions
    SET status = 'finished', winner_id = p_user_id, winner_coins = v_winner_coins,
        finished_at = now(), last_roll = 0, extra_turns = 0
    WHERE id = p_session_id;
    RETURN jsonb_build_object('success', true, 'roll', v_roll, 'new_pos', v_new_pos,
      'piece_number', p_piece_number, 'winner', true, 'winner_coins', v_winner_coins, 'extra_turn', true);
  END IF;

  -- Count extra turns
  IF v_roll = 6 THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  IF v_new_pos = 57 THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;

  -- ═══ BUMP DETECTION (FIXED) ═══════════════════════════════════════════
  -- Only check bump on outer track (pos 0-50)
  v_player_color_idx := v_seat_to_color[v_player.seat_number];
  IF v_new_pos >= 0 AND v_new_pos <= 50 AND v_player_color_idx >= 0 THEN
    -- Convert current player's logical pos to absolute track position
    v_player_abs_track_pos := mod(v_new_pos + v_start_positions[v_player_color_idx + 1], 52);

    -- Only bump on non-safe squares
    IF NOT (v_player_abs_track_pos = ANY(v_safe_squares)) THEN
      FOR v_bumped_player IN
        SELECT * FROM public.room_ludo_players
        WHERE session_id = p_session_id AND user_id != p_user_id
          AND refunded_at IS NULL AND left_at IS NULL
          AND (COALESCE(v_session.team_mode, false) = false OR team_key != v_player.team_key)
      LOOP
        v_other_color_idx := v_seat_to_color[v_bumped_player.seat_number];
        IF v_other_color_idx < 0 THEN CONTINUE; END IF;

        -- Count how many pieces of this opponent are on the same absolute track position
        SELECT COUNT(*) INTO v_opp_stack
        FROM unnest(ARRAY[
          CASE WHEN v_bumped_player.piece1 BETWEEN 0 AND 50
               AND mod(v_bumped_player.piece1 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos
               THEN 1 END,
          CASE WHEN v_bumped_player.piece2 BETWEEN 0 AND 50
               AND mod(v_bumped_player.piece2 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos
               THEN 1 END,
          CASE WHEN v_bumped_player.piece3 BETWEEN 0 AND 50
               AND mod(v_bumped_player.piece3 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos
               THEN 1 END,
          CASE WHEN v_bumped_player.piece4 BETWEEN 0 AND 50
               AND mod(v_bumped_player.piece4 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos
               THEN 1 END
        ]) AS val WHERE val IS NOT NULL;

        -- Stack of 2+ = safe, skip
        IF v_opp_stack >= 2 THEN CONTINUE; END IF;

        -- Bump matching pieces back to base
        IF v_bumped_player.piece1 BETWEEN 0 AND 50 AND
           mod(v_bumped_player.piece1 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece1 = -1 WHERE session_id = p_session_id AND user_id = v_bumped_player.user_id;
          v_bumped := true;
        END IF;
        IF v_bumped_player.piece2 BETWEEN 0 AND 50 AND
           mod(v_bumped_player.piece2 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece2 = -1 WHERE session_id = p_session_id AND user_id = v_bumped_player.user_id;
          v_bumped := true;
        END IF;
        IF v_bumped_player.piece3 BETWEEN 0 AND 50 AND
           mod(v_bumped_player.piece3 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece3 = -1 WHERE session_id = p_session_id AND user_id = v_bumped_player.user_id;
          v_bumped := true;
        END IF;
        IF v_bumped_player.piece4 BETWEEN 0 AND 50 AND
           mod(v_bumped_player.piece4 + v_start_positions[v_other_color_idx + 1], 52) = v_player_abs_track_pos THEN
          UPDATE public.room_ludo_players SET piece4 = -1 WHERE session_id = p_session_id AND user_id = v_bumped_player.user_id;
          v_bumped := true;
        END IF;
      END LOOP;
    END IF;
  END IF;
  -- ═══ END BUMP DETECTION ═══════════════════════════════════════════════

  IF v_bumped THEN v_extra_turn_count := v_extra_turn_count + 1; END IF;
  v_extra_turn_count := v_extra_turn_count + COALESCE(v_session.extra_turns, 0);

  IF v_extra_turn_count > 0 THEN
    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = p_user_id, last_roll = 0, extra_turns = v_extra_turn_count - 1
    WHERE id = p_session_id;
    RETURN jsonb_build_object('success', true, 'roll', v_roll, 'new_pos', v_new_pos,
      'piece_number', p_piece_number, 'winner', false,
      'extra_turn', true, 'bumped', v_bumped,
      'extra_turns_remaining', v_extra_turn_count - 1,
      'next_turn_user_id', p_user_id);
  ELSE
    v_next_player_id := _ludo_next_player_clockwise(p_session_id, v_player.seat_number,
      v_max_players, COALESCE(v_session.team_mode, false));
    UPDATE public.room_ludo_sessions
    SET current_turn_user_id = v_next_player_id, last_roll = 0, extra_turns = 0
    WHERE id = p_session_id;
    RETURN jsonb_build_object('success', true, 'roll', v_roll, 'new_pos', v_new_pos,
      'piece_number', p_piece_number, 'winner', false,
      'extra_turn', false, 'bumped', v_bumped,
      'extra_turns_remaining', 0,
      'next_turn_user_id', v_next_player_id);
  END IF;
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.move_ludo_piece(uuid, uuid, integer) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.move_ludo_piece(p_session_id uuid, p_user_id uuid, p_piece_number integer) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('ludo','move',p_session_id,p_user_id,p_piece_number,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.move_ludo_piece(uuid, uuid, integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.move_ludo_piece(uuid, uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.finish_ludo_team_game(p_session_id uuid, p_winning_team text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
declare
  v_session record;
  v_total_players integer := 0;
  v_total_prize integer := 0;
  v_winning_player_count integer := 0;
  v_each_winner_coins integer := 0;
  v_winner_id uuid := null;
  v_winner_ids jsonb := '[]'::jsonb;
begin
  select *
  into v_session
  from public.room_ludo_sessions
  where id = p_session_id
    and status = 'playing'
  for update;

  if not found then
    return jsonb_build_object(
      'success', false,
      'error', 'Session not active or already finished'
    );
  end if;

  if coalesce(v_session.team_mode, false) is distinct from true
     or v_session.max_players <> 4 then
    return jsonb_build_object(
      'success', false,
      'error', 'Session is not in team mode'
    );
  end if;

  if p_winning_team not in ('A', 'B') then
    return jsonb_build_object(
      'success', false,
      'error', 'Invalid winning team'
    );
  end if;

  select count(*)
  into v_total_players
  from public.room_ludo_players
  where session_id = p_session_id
    and refunded_at is null;

  select count(*)
  into v_winning_player_count
  from public.room_ludo_players
  where session_id = p_session_id
    and refunded_at is null
    and left_at is null
    and seat_number in (
      case when p_winning_team = 'A' then 1 else 2 end,
      case when p_winning_team = 'A' then 3 else 4 end
    );

  if v_winning_player_count <= 0 then
    return jsonb_build_object(
      'success', false,
      'error', 'No active players found in winning team'
    );
  end if;

  v_total_prize := floor((v_session.entry_cost * v_total_players)::numeric * 0.9);
  v_each_winner_coins := floor(v_total_prize::numeric / v_winning_player_count);

  select user_id
  into v_winner_id
  from public.room_ludo_players
  where session_id = p_session_id
    and refunded_at is null
    and left_at is null
    and seat_number in (
      case when p_winning_team = 'A' then 1 else 2 end,
      case when p_winning_team = 'A' then 3 else 4 end
    )
  order by seat_number
  limit 1;

  select jsonb_agg(user_id::text)
  into v_winner_ids
  from public.room_ludo_players
  where session_id = p_session_id
    and refunded_at is null
    and left_at is null
    and seat_number in (
      case when p_winning_team = 'A' then 1 else 2 end,
      case when p_winning_team = 'A' then 3 else 4 end
    );

  update public.wallets
  set coins = coins + v_each_winner_coins
  where user_id in (
    select user_id
    from public.room_ludo_players
    where session_id = p_session_id
      and refunded_at is null
      and left_at is null
      and seat_number in (
        case when p_winning_team = 'A' then 1 else 2 end,
        case when p_winning_team = 'A' then 3 else 4 end
      )
  );

  update public.room_ludo_sessions
  set status = 'finished',
      winner_team = p_winning_team,
      winner_id = v_winner_id,
      winner_coins = v_each_winner_coins,
      current_turn_user_id = null
  where id = p_session_id;

  return jsonb_build_object(
    'success', true,
    'game_ended', true,
    'winner_team', p_winning_team,
    'winner_id', v_winner_id::text,
    'winner_ids', coalesce(v_winner_ids, '[]'::jsonb),
    'total_prize', v_total_prize,
    'per_player_prize', v_each_winner_coins,
    'winner_coins', v_each_winner_coins
  );
end;
$function$
;
REVOKE ALL ON FUNCTION famo_private.finish_ludo_team_game(uuid, text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.finish_ludo_team_game(p_session_id uuid, p_winning_team text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('ludo','finish_team',p_session_id,auth.uid(),NULL,p_winning_team) $wrapper$;
REVOKE ALL ON FUNCTION public.finish_ludo_team_game(uuid, text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finish_ludo_team_game(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.join_race_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session room_race_sessions;
  v_wallet_coins integer;
  v_player_count integer;
  v_seat_number integer;
  v_colors text[] := ARRAY['#f43f5e','#f97316','#eab308','#22c55e','#06b6d4','#8b5cf6','#ec4899','#14b8a6'];
BEGIN
  SELECT * INTO v_session
  FROM room_race_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game already started');
  END IF;

  IF EXISTS (
    SELECT 1 FROM room_race_players
    WHERE session_id = p_session_id AND user_id = p_user_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already joined');
  END IF;

  SELECT COUNT(*) INTO v_player_count
  FROM room_race_players
  WHERE session_id = p_session_id;

  IF v_player_count >= v_session.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is full');
  END IF;

  SELECT coins INTO v_wallet_coins
  FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF v_wallet_coins < v_session.entry_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  UPDATE wallets SET coins = coins - v_session.entry_cost
  WHERE user_id = p_user_id;

  v_seat_number := v_player_count + 1;

  INSERT INTO room_race_players (session_id, user_id, seat_number, color, position)
  VALUES (p_session_id, p_user_id, v_seat_number, 
          v_colors[v_seat_number], 0);

  RETURN jsonb_build_object(
    'success', true,
    'seat_number', v_seat_number
  );
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.join_race_session(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.join_race_session(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('race','join',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.join_race_session(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.join_race_session(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.leave_race_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session room_race_sessions;
BEGIN
  SELECT * INTO v_session
  FROM room_race_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot leave after start');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM room_race_players
    WHERE session_id = p_session_id 
      AND user_id = p_user_id
      AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not in session');
  END IF;

  -- Refund coins
  UPDATE wallets
  SET coins = coins + v_session.entry_cost
  WHERE user_id = p_user_id;

  -- Mark as refunded
  UPDATE room_race_players
  SET refunded_at = now()
  WHERE session_id = p_session_id AND user_id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.leave_race_session(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.leave_race_session(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('race','leave',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.leave_race_session(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.leave_race_session(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.cancel_race_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session room_race_sessions;
  v_player record;
BEGIN
  SELECT * INTO v_session
  FROM room_race_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF v_session.status NOT IN ('waiting', 'playing') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot cancel');
  END IF;

  -- Refund all players
  FOR v_player IN
    SELECT user_id FROM room_race_players
    WHERE session_id = p_session_id AND refunded_at IS NULL
  LOOP
    UPDATE wallets SET coins = coins + v_session.entry_cost
    WHERE user_id = v_player.user_id;

    UPDATE room_race_players SET refunded_at = now()
    WHERE session_id = p_session_id AND user_id = v_player.user_id;
  END LOOP;

  UPDATE room_race_sessions
  SET status = 'cancelled', cancelled_at = now()
  WHERE id = p_session_id;

  RETURN jsonb_build_object('success', true);
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.cancel_race_session(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.cancel_race_session(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('race','cancel',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.cancel_race_session(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.cancel_race_session(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.resign_race_game(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session room_race_sessions;
  v_player room_race_players;
  v_active_count integer;
  v_winner_id uuid;
  v_total_coins integer;
  v_platform_fee integer;
  v_winner_coins integer;
  v_next_turn uuid;
BEGIN
  SELECT * INTO v_session FROM room_race_sessions
  WHERE id = p_session_id AND status = 'playing' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not active');
  END IF;

  SELECT * INTO v_player FROM room_race_players
  WHERE session_id = p_session_id AND user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  UPDATE room_race_players SET left_at = now()
  WHERE session_id = p_session_id AND user_id = p_user_id;

  SELECT COUNT(*) INTO v_active_count FROM room_race_players
  WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL;

  IF v_active_count <= 1 THEN
    IF v_active_count = 1 THEN
      SELECT user_id INTO v_winner_id FROM room_race_players
      WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL LIMIT 1;
      SELECT COUNT(*) * v_session.entry_cost INTO v_total_coins
      FROM room_race_players WHERE session_id = p_session_id AND refunded_at IS NULL;
      v_platform_fee := CASE WHEN v_session.entry_cost > 0
        THEN v_total_coins * v_session.platform_fee_percent / 100 ELSE 0 END;
      v_winner_coins := v_total_coins - v_platform_fee;
      IF v_session.entry_cost > 0 THEN
        UPDATE wallets SET coins = coins + v_winner_coins WHERE user_id = v_winner_id;
      END IF;
      UPDATE room_race_sessions
      SET status = 'finished', winner_id = v_winner_id,
          winner_coins = v_winner_coins, finished_at = now()
      WHERE id = p_session_id;
      RETURN jsonb_build_object(
        'success', true, 'resigned', true, 'game_ended', true,
        'winner_id', v_winner_id::text, 'winner_coins', v_winner_coins
      );
    ELSE
      UPDATE room_race_sessions SET status = 'finished', finished_at = now() WHERE id = p_session_id;
      RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', true, 'winner_id', null);
    END IF;
  END IF;

  IF v_session.current_turn_user_id = p_user_id THEN
    SELECT user_id INTO v_next_turn FROM room_race_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL
      AND seat_number > v_player.seat_number ORDER BY seat_number ASC LIMIT 1;
    IF v_next_turn IS NULL THEN
      SELECT user_id INTO v_next_turn FROM room_race_players
      WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL
      ORDER BY seat_number ASC LIMIT 1;
    END IF;
    UPDATE room_race_sessions SET current_turn_user_id = v_next_turn WHERE id = p_session_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'resigned', true, 'game_ended', false);
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.resign_race_game(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.resign_race_game(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('race','resign',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.resign_race_game(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.resign_race_game(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.roll_race_dice(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public,pg_temp
AS $function$
DECLARE
  v_session room_race_sessions;
  v_player room_race_players;
  v_roll integer;
  v_new_position integer;
  v_final_position integer;
  v_next_player_id uuid;
  v_total_coins integer;
  v_platform_fee integer;
  v_winner_coins integer;
  v_bumped_player record;
  v_special_event text := '';
  v_steps_left integer;
  v_ladders int[][] := ARRAY[[4,14],[9,31],[20,38],[28,84],[40,59],[51,67]];
  v_snakes  int[][] := ARRAY[[17,7],[54,34],[62,19],[64,60],[87,24],[93,73]];
  i int;
BEGIN
  SELECT * INTO v_session FROM room_race_sessions WHERE id = p_session_id FOR UPDATE;
  IF NOT FOUND OR v_session.status != 'playing' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not active');
  END IF;
  IF v_session.current_turn_user_id != p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not your turn');
  END IF;

  SELECT * INTO v_player FROM room_race_players
  WHERE session_id = p_session_id AND user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Player not found');
  END IF;

  v_roll := floor(random() * 6 + 1)::integer;

  v_steps_left := v_session.track_length - v_player.position;
  IF v_roll > v_steps_left THEN
    SELECT user_id INTO v_next_player_id FROM room_race_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL
      AND seat_number > v_player.seat_number ORDER BY seat_number ASC LIMIT 1;
    IF v_next_player_id IS NULL THEN
      SELECT user_id INTO v_next_player_id FROM room_race_players
      WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL
      ORDER BY seat_number ASC LIMIT 1;
    END IF;
    UPDATE room_race_sessions SET current_turn_user_id = v_next_player_id WHERE id = p_session_id;
    RETURN jsonb_build_object(
      'success', true, 'roll', v_roll,
      'new_position', v_player.position, 'final_position', v_player.position,
      'special_event', 'overshoot', 'winner', false,
      'next_turn_user_id', v_next_player_id
    );
  END IF;

  v_new_position := v_player.position + v_roll;
  v_final_position := v_new_position;

  FOR i IN 1..array_length(v_ladders, 1) LOOP
    IF v_new_position = v_ladders[i][1] THEN
      v_final_position := v_ladders[i][2]; v_special_event := 'ladder'; EXIT;
    END IF;
  END LOOP;

  IF v_special_event = '' THEN
    FOR i IN 1..array_length(v_snakes, 1) LOOP
      IF v_new_position = v_snakes[i][1] THEN
        v_final_position := v_snakes[i][2]; v_special_event := 'snake'; EXIT;
      END IF;
    END LOOP;
  END IF;

  FOR v_bumped_player IN
    SELECT rp.user_id, rp.team_key FROM room_race_players rp
    WHERE rp.session_id = p_session_id AND rp.user_id != p_user_id
      AND rp.refunded_at IS NULL AND rp.position = v_final_position
      AND (COALESCE(v_session.team_mode, false) = false
           OR rp.team_key IS NULL OR rp.team_key != v_player.team_key)
  LOOP
    UPDATE room_race_players SET position = 0
    WHERE session_id = p_session_id AND user_id = v_bumped_player.user_id;
    IF v_special_event = '' THEN v_special_event := 'bump';
    ELSE v_special_event := v_special_event || ',bump'; END IF;
  END LOOP;

  UPDATE room_race_players SET position = v_final_position, last_roll = v_roll
  WHERE session_id = p_session_id AND user_id = p_user_id;

  IF v_final_position >= v_session.track_length THEN
    SELECT COUNT(*) * v_session.entry_cost INTO v_total_coins
    FROM room_race_players WHERE session_id = p_session_id AND refunded_at IS NULL;
    v_platform_fee := CASE WHEN v_session.entry_cost > 0
      THEN v_total_coins * v_session.platform_fee_percent / 100 ELSE 0 END;
    v_winner_coins := v_total_coins - v_platform_fee;
    IF v_session.entry_cost > 0 THEN
      UPDATE wallets SET coins = coins + v_winner_coins WHERE user_id = p_user_id;
    END IF;
    UPDATE room_race_sessions
    SET status = 'finished', winner_id = p_user_id,
        winner_coins = v_winner_coins, finished_at = now()
    WHERE id = p_session_id;
    RETURN jsonb_build_object(
      'success', true, 'roll', v_roll,
      'new_position', v_new_position, 'final_position', v_final_position,
      'special_event', v_special_event, 'winner', true, 'winner_coins', v_winner_coins
    );
  END IF;

  SELECT user_id INTO v_next_player_id FROM room_race_players
  WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL
    AND seat_number > v_player.seat_number ORDER BY seat_number ASC LIMIT 1;
  IF v_next_player_id IS NULL THEN
    SELECT user_id INTO v_next_player_id FROM room_race_players
    WHERE session_id = p_session_id AND refunded_at IS NULL AND left_at IS NULL
    ORDER BY seat_number ASC LIMIT 1;
  END IF;
  UPDATE room_race_sessions SET current_turn_user_id = v_next_player_id WHERE id = p_session_id;

  RETURN jsonb_build_object(
    'success', true, 'roll', v_roll,
    'new_position', v_new_position, 'final_position', v_final_position,
    'special_event', v_special_event, 'winner', false,
    'next_turn_user_id', v_next_player_id
  );
END;
$function$
;
REVOKE ALL ON FUNCTION famo_private.roll_race_dice(uuid, uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.roll_race_dice(p_session_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path='' AS $wrapper$ SELECT famo_private.board_game_action('race','roll',p_session_id,p_user_id,NULL,NULL) $wrapper$;
REVOKE ALL ON FUNCTION public.roll_race_dice(uuid, uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.roll_race_dice(uuid, uuid) TO authenticated;

-- Alternate legacy combined-roll path has no current client/Edge caller.
REVOKE ALL ON FUNCTION public.roll_ludo_dice(uuid,uuid,integer) FROM PUBLIC,anon,authenticated;
-- Direct game-state grants are removed only with the companion creation/start/team RPC integration.
COMMIT;
