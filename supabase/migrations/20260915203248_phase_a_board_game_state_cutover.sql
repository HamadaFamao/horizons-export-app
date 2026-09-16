BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION public.create_board_game_session(p_game text,p_room_id uuid,p_max_players integer,p_entry_cost integer,p_team_mode boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room(p_room_id,auth.uid()),false) OR NOT coalesce(public.room_voice_access(p_room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF p_game IS NULL OR p_game NOT IN ('ludo','race') OR p_team_mode IS NULL OR p_entry_cost IS NULL OR p_entry_cost NOT IN (100,200,500,1000,5000,10000) OR p_max_players IS NULL THEN RAISE EXCEPTION 'invalid_game_configuration'; END IF;
 IF p_team_mode AND p_max_players<>4 THEN RAISE EXCEPTION 'invalid_team_configuration'; END IF;
 IF p_game='ludo' THEN
  IF p_max_players NOT IN (2,3,4) THEN RAISE EXCEPTION 'invalid_seat_count'; END IF;
  INSERT INTO public.room_ludo_sessions(room_id,created_by,max_players,entry_cost,team_mode,status,platform_fee_percent)
  VALUES(p_room_id,auth.uid(),p_max_players,p_entry_cost,p_team_mode,'waiting',10) RETURNING to_jsonb(room_ludo_sessions.*) INTO v_result;
 ELSE
  IF p_max_players NOT IN (2,4,6,8) THEN RAISE EXCEPTION 'invalid_seat_count'; END IF;
  INSERT INTO public.room_race_sessions(room_id,created_by,max_players,entry_cost,team_mode,status,platform_fee_percent,track_length)
  VALUES(p_room_id,auth.uid(),p_max_players,p_entry_cost,p_team_mode,'waiting',10,100) RETURNING to_jsonb(room_race_sessions.*) INTO v_result;
 END IF;
 RETURN v_result;
END $fn$;
REVOKE ALL ON FUNCTION public.create_board_game_session(text,uuid,integer,integer,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_board_game_session(text,uuid,integer,integer,boolean) TO authenticated;

CREATE FUNCTION public.start_board_game_session(p_game text,p_session_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_session jsonb;v_first uuid;v_count integer;
BEGIN
 IF p_game IS NULL OR p_game NOT IN ('ludo','race') THEN RAISE EXCEPTION 'invalid_game'; END IF;
 EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE','room_'||p_game||'_sessions') INTO v_session USING p_session_id;
 IF v_session IS NULL OR auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room((v_session->>'room_id')::uuid,auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF v_session->>'status'='playing' THEN RETURN v_session; END IF;
 IF v_session->>'status'<>'waiting' THEN RAISE EXCEPTION 'session_financially_final'; END IF;
 EXECUTE format('SELECT count(*) FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL AND left_at IS NULL','room_'||p_game||'_players') INTO v_count USING p_session_id;
 IF v_count<2 THEN RAISE EXCEPTION 'not_enough_players'; END IF;
 IF p_game='ludo' AND (v_session->>'team_mode')::boolean AND v_count<>4 THEN RAISE EXCEPTION 'team_requires_four_players'; END IF;
 EXECUTE format('SELECT user_id FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL AND left_at IS NULL ORDER BY seat_number LIMIT 1','room_'||p_game||'_players') INTO v_first USING p_session_id;
 EXECUTE format('UPDATE public.%I SET status=''playing'',started_at=clock_timestamp(),current_turn_user_id=$2 WHERE id=$1 RETURNING to_jsonb(%I.*)','room_'||p_game||'_sessions','room_'||p_game||'_sessions') INTO v_session USING p_session_id,v_first;
 RETURN v_session;
END $fn$;
REVOKE ALL ON FUNCTION public.start_board_game_session(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.start_board_game_session(text,uuid) TO authenticated;

CREATE FUNCTION public.set_board_game_teams(p_game text,p_session_id uuid,p_assignments jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_session jsonb;v_count integer;v_match integer;v_item jsonb;
BEGIN
 IF p_game IS NULL OR p_game NOT IN ('ludo','race') THEN RAISE EXCEPTION 'invalid_game'; END IF;
 EXECUTE format('SELECT to_jsonb(s) FROM public.%I s WHERE id=$1 FOR UPDATE','room_'||p_game||'_sessions') INTO v_session USING p_session_id;
 IF v_session IS NULL OR auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room((v_session->>'room_id')::uuid,auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF v_session->>'status'<>'waiting' OR NOT coalesce((v_session->>'team_mode')::boolean,false) THEN RAISE EXCEPTION 'teams_cannot_change_now'; END IF;
 IF p_assignments IS NULL OR jsonb_typeof(p_assignments)<>'array' THEN RAISE EXCEPTION 'invalid_team_assignments'; END IF;
 EXECUTE format('SELECT count(*) FROM public.%I WHERE session_id=$1 AND refunded_at IS NULL','room_'||p_game||'_players') INTO v_count USING p_session_id;
 IF jsonb_array_length(p_assignments)<>v_count OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_assignments) x)<>v_count THEN RAISE EXCEPTION 'team_roster_changed'; END IF;
 IF p_game='ludo' AND ((SELECT count(DISTINCT (x->>'seat')::int) FROM jsonb_array_elements(p_assignments) x)<>v_count OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_assignments) x WHERE x->>'seat' IS NULL OR (x->>'seat')::int NOT BETWEEN 1 AND 4)) THEN RAISE EXCEPTION 'invalid_seats'; END IF;
 IF p_game='race' AND (EXISTS(SELECT 1 FROM jsonb_array_elements(p_assignments) x WHERE x->>'team' IS NOT NULL AND x->>'team' NOT IN ('A','B')) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_assignments) x WHERE x->>'team' IS NOT NULL GROUP BY x->>'team' HAVING count(*)>2)) THEN RAISE EXCEPTION 'invalid_teams'; END IF;
 FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
  EXECUTE format('SELECT count(*) FROM public.%I WHERE id=$1 AND session_id=$2 AND refunded_at IS NULL','room_'||p_game||'_players') INTO v_match USING (v_item->>'id')::uuid,p_session_id;
  IF v_match<>1 THEN RAISE EXCEPTION 'team_roster_changed'; END IF;
 END LOOP;
 IF p_game='ludo' THEN
  -- Temporary positions are confined to this transaction, preserving unique seats.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
   UPDATE public.room_ludo_players SET seat_number=100+(v_item->>'seat')::int WHERE id=(v_item->>'id')::uuid;
  END LOOP;
 END IF;
 FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments) LOOP
  IF p_game='ludo' THEN UPDATE public.room_ludo_players SET seat_number=(v_item->>'seat')::int,team_key=CASE WHEN (v_item->>'seat')::int IN (1,3) THEN 'A' ELSE 'B' END WHERE id=(v_item->>'id')::uuid;
  ELSE UPDATE public.room_race_players SET team_key=v_item->>'team' WHERE id=(v_item->>'id')::uuid;
  END IF;
 END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION public.set_board_game_teams(text,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_board_game_teams(text,uuid,jsonb) TO authenticated;

CREATE FUNCTION public.advance_resigned_ludo_turn(p_session_id uuid,p_user_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE v_session public.room_ludo_sessions%rowtype;v_player public.room_ludo_players%rowtype;v_next uuid;
BEGIN
 SELECT * INTO v_session FROM public.room_ludo_sessions WHERE id=p_session_id FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT coalesce(public.room_voice_access(v_session.room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF v_session.status<>'playing' OR v_session.current_turn_user_id IS DISTINCT FROM p_user_id THEN RETURN false; END IF;
 SELECT * INTO v_player FROM public.room_ludo_players WHERE session_id=p_session_id AND user_id=p_user_id AND left_at IS NOT NULL AND refunded_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'player_has_not_resigned'; END IF;
 IF coalesce(v_session.last_roll,0)<=0 THEN RAISE EXCEPTION 'left_turn_requires_roll'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY[v_player.piece1,v_player.piece2,v_player.piece3,v_player.piece4]) p
   WHERE (p=-1 AND v_session.last_roll=6) OR p BETWEEN 0 AND 50 OR (p BETWEEN 52 AND 56 AND p+v_session.last_roll<=57)) THEN
  RAISE EXCEPTION 'left_turn_has_legal_move';
 END IF;
 v_next:=public._ludo_next_player_clockwise(p_session_id,v_player.seat_number,v_session.max_players,v_session.team_mode);
 UPDATE public.room_ludo_sessions SET current_turn_user_id=v_next,last_roll=0,display_roll=NULL,display_roll_user_id=NULL WHERE id=p_session_id;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.advance_resigned_ludo_turn(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.advance_resigned_ludo_turn(uuid,uuid) TO authenticated;

REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.room_ludo_sessions,public.room_ludo_players,public.room_race_sessions,public.room_race_players FROM PUBLIC,anon,authenticated;
DO $acl$ DECLARE t text;c record;BEGIN
 FOREACH t IN ARRAY ARRAY['room_ludo_sessions','room_ludo_players','room_race_sessions','room_race_players'] LOOP
  FOR c IN SELECT attname FROM pg_attribute WHERE attrelid=('public.'||t)::regclass AND attnum>0 AND NOT attisdropped LOOP
   EXECUTE format('REVOKE INSERT(%I),UPDATE(%I),REFERENCES(%I) ON public.%I FROM PUBLIC,anon,authenticated',c.attname,c.attname,c.attname,t);
  END LOOP;
 END LOOP;
END $acl$;
COMMIT;
