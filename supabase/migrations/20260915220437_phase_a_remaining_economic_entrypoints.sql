-- Close alternate funding/authoritative-result entry points. No economy rate changes.
BEGIN;
SET LOCAL lock_timeout='5s';
-- No frontend, Edge or other stored-function caller remains for this old helper.
-- It previously closed arbitrary owners' funded Cycles without authorization.
REVOKE ALL ON FUNCTION public.close_agency_cycle_after_payment(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.close_agency_cycle_after_payment(uuid,date) TO service_role;

DO $guards$
DECLARE d text;f record;guard text;
BEGIN
 SELECT pg_get_functiondef('public.convert_gems_to_coins(integer)'::regprocedure) INTO d;
 IF strpos(d,'IF p_gems_to_convert <= 0 THEN')=0 THEN RAISE EXCEPTION 'unexpected_conversion_definition';END IF;
 EXECUTE replace(d,'IF p_gems_to_convert <= 0 THEN','IF p_gems_to_convert IS NULL OR p_gems_to_convert <= 0 THEN');
 SELECT pg_get_functiondef('public.close_withdrawal_cycle_with_audit(bigint,text)'::regprocedure) INTO d;
 d:=replace(d,E'\r\n',E'\n');
 IF strpos(d,E'BEGIN\n')=0 THEN RAISE EXCEPTION 'unexpected_cycle_close_definition';END IF;
 guard:=$guard$
 IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 PERFORM 1 FROM public.agency_withdrawal_cycles WHERE id=p_cycle_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.agency_withdrawal_cycles WHERE id=p_cycle_id AND locked_gems>0)
  AND NOT EXISTS(SELECT 1 FROM famo_private.withdrawal_cycle_settlements WHERE cycle_id=p_cycle_id) THEN
  RAISE EXCEPTION 'cycle_has_unsettled_funding';
 END IF;
 $guard$;
 EXECUTE replace(d,E'BEGIN\n',E'BEGIN\n'||guard);
 -- Trigger functions execute only through their configured table triggers.
 FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname IN ('public','famo_private') AND p.prorettype='trigger'::regtype LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',f.signature);
 END LOOP;
END $guards$;
REVOKE ALL ON FUNCTION public.convert_gems_to_coins(integer),public.close_withdrawal_cycle_with_audit(bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.convert_gems_to_coins(integer),public.close_withdrawal_cycle_with_audit(bigint,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.finish_live_room_pk_session(p_pk_session_id uuid,p_winner_side text,p_winner_user_id uuid DEFAULT NULL)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE s public.live_room_pk_sessions%rowtype;v_side text;v_winner uuid;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 SELECT * INTO s FROM public.live_room_pk_sessions WHERE id=p_pk_session_id FOR UPDATE;
 IF NOT FOUND OR NOT coalesce(public.can_manage_live_room(s.room_id,auth.uid()),false)
  OR NOT coalesce(public.room_voice_access(s.room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
 IF s.status='finished' THEN RETURN json_build_object('success',true,'replayed',true,'pk_session_id',s.id,'winner_side',s.winner_side,'winner_user_id',s.winner_user_id);END IF;
 IF s.status<>'live' THEN RAISE EXCEPTION 'pk_not_live';END IF;
 IF s.ends_at IS NULL OR s.ends_at>now() THEN RAISE EXCEPTION 'pk_not_finished';END IF;
 -- Same existing score-comparison rule; browser-supplied winner is never authority.
 v_side:=CASE WHEN coalesce(s.score_a,0)>coalesce(s.score_b,0) THEN 'A' WHEN coalesce(s.score_b,0)>coalesce(s.score_a,0) THEN 'B' ELSE 'draw' END;
 IF v_side<>'draw' THEN
  SELECT user_id INTO v_winner FROM public.live_room_pk_participants WHERE pk_session_id=s.id AND side=v_side ORDER BY seat_no NULLS LAST,user_id LIMIT 1;
  IF v_winner IS NULL THEN RAISE EXCEPTION 'pk_participant_missing';END IF;
 END IF;
 UPDATE public.live_room_pk_sessions SET status='finished',winner_side=v_side,winner_user_id=v_winner WHERE id=s.id;
 RETURN json_build_object('success',true,'pk_session_id',s.id,'winner_side',v_side,'winner_user_id',v_winner);
END $fn$;
REVOKE ALL ON FUNCTION public.finish_live_room_pk_session(uuid,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finish_live_room_pk_session(uuid,text,uuid) TO authenticated;
-- Serialize other existing PK lifecycle operations against trusted gift scoring/finalization.
DO $pk$
DECLARE d text;f record;g text;
BEGIN
 FOR f IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname IN ('create_live_room_pk_session','start_live_room_pk_session','cancel_live_room_pk_session') LOOP
  SELECT pg_get_functiondef(f.oid) INTO d;
  IF f.proname='create_live_room_pk_session' THEN
   g:=$g$IF auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room(p_room_id,auth.uid()),false) OR NOT coalesce(public.room_voice_access(p_room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
   PERFORM 1 FROM public.live_rooms WHERE id=p_room_id FOR UPDATE;
   $g$;
  ELSE
   g:=$g$IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
   PERFORM 1 FROM public.live_room_pk_sessions WHERE id=p_pk_session_id FOR UPDATE;
   IF NOT EXISTS(SELECT 1 FROM public.live_room_pk_sessions WHERE id=p_pk_session_id AND coalesce(public.can_manage_live_room(room_id,auth.uid()),false) AND coalesce(public.room_voice_access(room_id),false)) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';END IF;
   $g$;
  END IF;
  d:=replace(d,E'\r\n',E'\n');
  IF strpos(d,E'BEGIN\n')=0 THEN RAISE EXCEPTION 'unexpected_pk_definition';END IF;
  EXECUTE replace(d,E'BEGIN\n',E'BEGIN\n'||g);
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon',f.oid::regprocedure);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.oid::regprocedure);
 END LOOP;
END $pk$;
COMMIT;
