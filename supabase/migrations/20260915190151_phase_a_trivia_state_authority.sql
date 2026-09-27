BEGIN;
SET LOCAL lock_timeout='5s';
-- Legacy sessions may already contain unaudited browser refunds or partial payouts.
-- Do not adopt them silently. Finish/review them before this coordinated cutover.
LOCK TABLE public.room_trivia_sessions IN SHARE ROW EXCLUSIVE MODE;
DO $block$ BEGIN
  IF EXISTS(SELECT 1 FROM public.room_trivia_sessions WHERE status IN ('waiting','active')) THEN
    RAISE EXCEPTION 'phase_a_wait_for_legacy_trivia_sessions_to_finish';
  END IF;
END $block$;

CREATE OR REPLACE FUNCTION public.create_trivia_session(p_room_id uuid,p_entry_cost integer,p_time_per_question integer,
 p_points_per_question integer,p_mode text,p_questions jsonb,p_teams jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE s public.room_trivia_sessions; q jsonb; t jsonb; i integer:=0;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room(p_room_id,auth.uid()),false)
    OR NOT coalesce(public.room_voice_access(p_room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  IF p_entry_cost IS NULL OR p_entry_cost<0 OR p_time_per_question IS NULL OR p_time_per_question<=0
    OR p_points_per_question IS NULL OR p_points_per_question<=0 OR p_mode IS NULL OR p_mode NOT IN ('solo','team')
    OR p_questions IS NULL OR jsonb_typeof(p_questions)<>'array' OR jsonb_array_length(p_questions)=0 THEN
    RAISE EXCEPTION 'invalid_trivia_configuration';
  END IF;
  INSERT INTO public.room_trivia_sessions(room_id,created_by,entry_cost,time_per_question,points_per_question,total_questions,mode,status)
  VALUES(p_room_id,auth.uid(),p_entry_cost,p_time_per_question,p_points_per_question,jsonb_array_length(p_questions),p_mode,'waiting') RETURNING * INTO s;
  FOR q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    i:=i+1;
    IF nullif(btrim(q->>'question_text'),'') IS NULL OR nullif(q->>'option_a','') IS NULL
      OR nullif(q->>'option_b','') IS NULL OR nullif(q->>'option_c','') IS NULL OR nullif(q->>'option_d','') IS NULL THEN
      RAISE EXCEPTION 'invalid_trivia_question';
    END IF;
    INSERT INTO public.room_trivia_questions(session_id,question_order,question_text,option_a,option_b,option_c,option_d,correct_answer)
    VALUES(s.id,i,q->>'question_text',q->>'option_a',q->>'option_b',q->>'option_c',q->>'option_d',q->>'correct_answer');
  END LOOP;
  IF p_mode='team' THEN
    IF p_teams IS NULL OR jsonb_typeof(p_teams)<>'array' OR jsonb_array_length(p_teams)=0 THEN RAISE EXCEPTION 'invalid_trivia_teams'; END IF;
    FOR t IN SELECT value FROM jsonb_array_elements(p_teams) LOOP
      IF nullif(btrim(t->>'name'),'') IS NULL OR coalesce((t->>'max_members')::integer,0)<=0 THEN RAISE EXCEPTION 'invalid_trivia_team'; END IF;
      INSERT INTO public.room_trivia_teams(session_id,name,color,max_members)
      VALUES(s.id,t->>'name',coalesce(t->>'color','#6366f1'),(t->>'max_members')::integer);
    END LOOP;
  END IF;
  RETURN jsonb_build_object('success',true,'session',to_jsonb(s));
END;
$function$;

CREATE OR REPLACE FUNCTION public.advance_trivia_question(p_session_id uuid,p_question_order integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE s public.room_trivia_sessions;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'session_not_found'; END IF;
  IF auth.uid() IS NULL OR NOT coalesce(public.can_manage_live_room(s.room_id,auth.uid()),false)
    OR NOT coalesce(public.room_voice_access(s.room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  IF s.status IS NULL OR s.status NOT IN ('waiting','active') OR s.finished_at IS NOT NULL THEN RAISE EXCEPTION 'session_finished'; END IF;
  IF s.status='active' AND s.current_question=p_question_order THEN RETURN jsonb_build_object('success',true,'replayed',true); END IF;
  IF p_question_order IS NULL OR p_question_order<>coalesce(s.current_question,0)+1 OR p_question_order>s.total_questions
    OR NOT EXISTS(SELECT 1 FROM public.room_trivia_players WHERE session_id=s.id AND refunded_at IS NULL) THEN
    RAISE EXCEPTION 'invalid_question_transition';
  END IF;
  UPDATE public.room_trivia_sessions SET status='active',current_question=p_question_order,question_started_at=clock_timestamp() WHERE id=s.id;
  RETURN jsonb_build_object('success',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_trivia_questions(p_session_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE s public.room_trivia_sessions; result jsonb;
BEGIN
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id=p_session_id;
  IF auth.uid() IS NULL OR NOT FOUND OR NOT coalesce(public.room_voice_access(s.room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  -- The client only needs question presentation. Never send the answer key.
  SELECT coalesce(jsonb_agg(to_jsonb(q)-'correct_answer' ORDER BY q.question_order),'[]'::jsonb)
    INTO result FROM public.room_trivia_questions q WHERE q.session_id=s.id;
  RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_trivia_answer(p_session_id uuid,p_user_id uuid,p_question_order integer,p_answer text,p_time_taken_ms integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE s public.room_trivia_sessions; p public.room_trivia_players; q public.room_trivia_questions;
  prior jsonb; correct boolean; points integer; elapsed integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND OR NOT coalesce(public.room_voice_access(s.room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO p FROM public.room_trivia_players WHERE session_id=s.id AND user_id=auth.uid() AND refunded_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'player_not_joined'; END IF;
  SELECT value INTO prior FROM jsonb_array_elements(coalesce(p.answers,'[]'::jsonb)) WHERE (value->>'q')::integer=p_question_order LIMIT 1;
  IF FOUND THEN RETURN jsonb_build_object('success',true,'replayed',true,'is_correct',prior->'correct','points',prior->'points','time_ms',prior->'time_ms'); END IF;
  IF s.status IS DISTINCT FROM 'active' OR s.finished_at IS NOT NULL OR s.current_question IS DISTINCT FROM p_question_order
    OR s.question_started_at IS NULL OR clock_timestamp()>s.question_started_at+make_interval(secs=>s.time_per_question)
    OR p_answer IS NULL OR p_answer NOT IN ('A','B','C','D') THEN RAISE EXCEPTION 'answer_not_eligible'; END IF;
  SELECT * INTO q FROM public.room_trivia_questions WHERE session_id=s.id AND question_order=p_question_order;
  IF NOT FOUND THEN RAISE EXCEPTION 'question_not_found'; END IF;
  -- Preserve score and time tie-break rules; elapsed time is measured by the server.
  elapsed:=greatest(0,floor(extract(epoch FROM (clock_timestamp()-s.question_started_at))*1000)::integer);
  correct:=q.correct_answer=p_answer;
  points:=CASE WHEN correct THEN coalesce(s.points_per_question,100) ELSE 0 END;
  UPDATE public.room_trivia_players SET score=coalesce(score,0)+points,total_time_ms=coalesce(total_time_ms,0)+elapsed,
    answers=coalesce(answers,'[]'::jsonb)||jsonb_build_object('q',p_question_order,'a',p_answer,'correct',correct,'points',points,'time_ms',elapsed)
    WHERE id=p.id;
  IF p.team_id IS NOT NULL AND points>0 THEN UPDATE public.room_trivia_teams SET total_score=coalesce(total_score,0)+points WHERE id=p.team_id AND session_id=s.id; END IF;
  RETURN jsonb_build_object('success',true,'is_correct',correct,'correct_answer',q.correct_answer,'points',points,'time_ms',elapsed);
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_trivia_session(p_session_id uuid,p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE s public.room_trivia_sessions; p public.room_trivia_players;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO s FROM public.room_trivia_sessions WHERE id=p_session_id FOR UPDATE;
  IF NOT FOUND OR s.status IS DISTINCT FROM 'waiting' OR NOT coalesce(public.room_voice_access(s.room_id),false) THEN
    RETURN jsonb_build_object('success',false,'error','Cannot leave now');
  END IF;
  SELECT * INTO p FROM public.room_trivia_players WHERE session_id=s.id AND user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND OR p.refunded_at IS NOT NULL THEN RETURN jsonb_build_object('success',true,'replayed',true); END IF;
  IF s.entry_cost<0 OR s.entry_cost IS NULL THEN RAISE EXCEPTION 'invalid_entry_cost'; END IF;
  IF s.entry_cost>0 THEN
    UPDATE public.wallets SET coins=coins+s.entry_cost WHERE user_id=auth.uid();
    IF NOT FOUND THEN RAISE EXCEPTION 'refund_wallet_missing'; END IF;
    INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
    VALUES(auth.uid(),'trivia_refund',s.entry_cost,'Left waiting Trivia session',jsonb_build_object('session_id',s.id));
  END IF;
  UPDATE public.room_trivia_players SET refunded_at=clock_timestamp() WHERE id=p.id;
  RETURN jsonb_build_object('success',true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.join_trivia_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path=public,pg_temp
AS $function$
DECLARE
  v_session room_trivia_sessions;
  v_player room_trivia_players;
  v_seat integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_session
  FROM room_trivia_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Session not found'); END IF;
  IF NOT coalesce(public.room_voice_access(v_session.room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  IF v_session.entry_cost IS NULL OR v_session.entry_cost<0 THEN RAISE EXCEPTION 'invalid_entry_cost'; END IF;
  IF EXISTS(SELECT 1 FROM public.room_trivia_players WHERE session_id=p_session_id AND user_id=p_user_id AND refunded_at IS NOT NULL) THEN
    RETURN jsonb_build_object('success',false,'error','This entry has already been refunded');
  END IF;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game already started');
  END IF;

  -- Check already joined
  SELECT * INTO v_player
  FROM room_trivia_players
  WHERE session_id = p_session_id AND user_id = p_user_id;

  IF FOUND THEN
    RETURN jsonb_build_object('success', true, 'already_joined', true);
  END IF;

  -- Check max players
  IF (SELECT COUNT(*) FROM room_trivia_players 
      WHERE session_id = p_session_id AND refunded_at IS NULL) >= v_session.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game is full');
  END IF;

  -- Deduct coins if entry cost
  IF v_session.entry_cost > 0 THEN
    UPDATE wallets SET coins = coins - v_session.entry_cost
    WHERE user_id = p_user_id AND coins >= v_session.entry_cost;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
    END IF;
  END IF;

  IF v_session.entry_cost>0 THEN
    INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
    VALUES(p_user_id,'trivia_stake',-v_session.entry_cost,'Joined Trivia session',jsonb_build_object('session_id',p_session_id));
  END IF;
  -- Get next seat
  SELECT COALESCE(MAX(seat_number), 0) + 1 INTO v_seat
  FROM room_trivia_players
  WHERE session_id = p_session_id;

  INSERT INTO room_trivia_players(session_id, user_id, seat_number)
  VALUES (p_session_id, p_user_id, v_seat);

  RETURN jsonb_build_object('success', true, 'seat_number', v_seat);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.join_trivia_team(p_session_id uuid, p_user_id uuid, p_team_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path=public,pg_temp
AS $function$
DECLARE
  v_session room_trivia_sessions;
  v_team room_trivia_teams;
  v_player room_trivia_players;
  v_team_count integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO v_session
  FROM room_trivia_sessions
  WHERE id = p_session_id FOR UPDATE;

  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Session not found'); END IF;
  IF NOT coalesce(public.room_voice_access(v_session.room_id),false) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  IF v_session.entry_cost IS NULL OR v_session.entry_cost<0 THEN RAISE EXCEPTION 'invalid_entry_cost'; END IF;
  IF EXISTS(SELECT 1 FROM public.room_trivia_players WHERE session_id=p_session_id AND user_id=p_user_id AND refunded_at IS NOT NULL) THEN
    RETURN jsonb_build_object('success',false,'error','This entry has already been refunded');
  END IF;
  IF NOT FOUND OR v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Game not available');
  END IF;

  SELECT * INTO v_team
  FROM room_trivia_teams
  WHERE id = p_team_id AND session_id = p_session_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Team not found');
  END IF;

  -- Check team capacity
  SELECT COUNT(*) INTO v_team_count
  FROM room_trivia_players
  WHERE session_id = p_session_id
    AND team_id = p_team_id
    AND refunded_at IS NULL;

  IF v_team_count >= v_team.max_members THEN
    RETURN jsonb_build_object('success', false, 'error', 'Team is full');
  END IF;

  -- Check already in session
  SELECT * INTO v_player
  FROM room_trivia_players
  WHERE session_id = p_session_id AND user_id = p_user_id AND refunded_at IS NULL;

  IF FOUND THEN
    -- Already joined - just update team
    UPDATE room_trivia_players
    SET team_id = p_team_id
    WHERE session_id = p_session_id AND user_id = p_user_id;
    RETURN jsonb_build_object('success', true, 'updated', true);
  END IF;

  -- Deduct coins
  IF v_session.entry_cost > 0 THEN
    UPDATE wallets SET coins = coins - v_session.entry_cost
    WHERE user_id = p_user_id AND coins >= v_session.entry_cost;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
    END IF;
  END IF;

  IF v_session.entry_cost>0 THEN
    INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta)
    VALUES(p_user_id,'trivia_stake',-v_session.entry_cost,'Joined Trivia session',jsonb_build_object('session_id',p_session_id));
  END IF;
  -- Get next seat
  INSERT INTO room_trivia_players(session_id, user_id, team_id, seat_number)
  VALUES (
    p_session_id,
    p_user_id,
    p_team_id,
    (SELECT COALESCE(MAX(seat_number), 0) + 1 FROM room_trivia_players WHERE session_id = p_session_id)
  );

  RETURN jsonb_build_object('success', true);
END;
$function$
;
REVOKE ALL ON FUNCTION public.create_trivia_session(uuid,integer,integer,integer,text,jsonb,jsonb),public.advance_trivia_question(uuid,integer),public.get_trivia_questions(uuid),public.submit_trivia_answer(uuid,uuid,integer,text,integer),public.leave_trivia_session(uuid,uuid),public.join_trivia_session(uuid,uuid),public.join_trivia_team(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.create_trivia_session(uuid,integer,integer,integer,text,jsonb,jsonb),public.advance_trivia_question(uuid,integer),public.get_trivia_questions(uuid),public.submit_trivia_answer(uuid,uuid,integer,text,integer),public.leave_trivia_session(uuid,uuid),public.join_trivia_session(uuid,uuid),public.join_trivia_team(uuid,uuid,uuid) TO authenticated;
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.room_trivia_sessions,public.room_trivia_players,public.room_trivia_teams,public.room_trivia_questions FROM PUBLIC,anon,authenticated;
REVOKE SELECT ON public.room_trivia_questions FROM PUBLIC,anon,authenticated;
-- Correct answers in another player's answer history must not leak the active key.
REVOKE SELECT ON public.room_trivia_players FROM PUBLIC,anon,authenticated;
REVOKE SELECT(answers) ON public.room_trivia_players FROM PUBLIC,anon,authenticated;
GRANT SELECT(id,session_id,user_id,seat_number,score,joined_at,refunded_at,total_time_ms,team_id) ON public.room_trivia_players TO authenticated;
DO $block$
DECLARE t text;c record;
BEGIN
 FOREACH t IN ARRAY ARRAY['room_trivia_sessions','room_trivia_players','room_trivia_teams','room_trivia_questions'] LOOP
  FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=t LOOP
   EXECUTE format('REVOKE INSERT(%I),UPDATE(%I),REFERENCES(%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,c.column_name,c.column_name,t);
   IF t='room_trivia_questions' THEN EXECUTE format('REVOKE SELECT(%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,t); END IF;
  END LOOP;
 END LOOP;
END $block$;
COMMIT;
