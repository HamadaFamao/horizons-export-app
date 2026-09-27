BEGIN;
SET LOCAL lock_timeout='5s';
-- Preserve existing daily amounts/streak formulas; serialize claims for each user.
CREATE OR REPLACE FUNCTION public.claim_daily_reward(p_user_id uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public, pg_temp
AS $function$
DECLARE
  reward_rec record;
  today date := current_date;
  yesterday date := current_date - 1;
  points_to_add integer := 5; -- Base daily points
  new_streak integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;

  -- Get current rewards state for the user
  SELECT * INTO reward_rec FROM rewards WHERE user_id = p_user_id;

  -- If no reward entry, create one
  IF reward_rec IS NULL THEN
    INSERT INTO rewards (user_id, points, streak_days, last_streak_at)
    VALUES (p_user_id, points_to_add, 1, today);

    INSERT INTO reward_history (user_id, type, delta, meta)
    VALUES (p_user_id, 'daily_login', points_to_add, jsonb_build_object('streak', 1));

    RETURN json_build_object('ok', true, 'points_added', points_to_add, 'streak', 1, 'already_claimed', false);
  END IF;

  -- بدل RAISE EXCEPTION: رجّع JSON عادي
  IF reward_rec.last_streak_at = today THEN
    RETURN json_build_object(
      'ok', true,
      'already_claimed', true,
      'points_added', 0,
      'streak', reward_rec.streak_days
    );
  END IF;

  -- Calculate streak
  IF reward_rec.last_streak_at = yesterday THEN
    new_streak := reward_rec.streak_days + 1;
  ELSE
    new_streak := 1; -- Reset streak
  END IF;

  -- Add bonus points for streak (cap bonus at +5)
  points_to_add := points_to_add + LEAST(new_streak - 1, 5);

  -- Update rewards table
  UPDATE rewards
  SET
    points = rewards.points + points_to_add,
    streak_days = new_streak,
    last_streak_at = today
  WHERE user_id = p_user_id;

  -- Log history
  INSERT INTO reward_history (user_id, type, delta, meta)
  VALUES (p_user_id, 'daily_login', points_to_add, jsonb_build_object('streak', new_streak));

  RETURN json_build_object('ok', true, 'points_added', points_to_add, 'streak', new_streak, 'already_claimed', false);

EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object('ok', false, 'error', SQLERRM);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.claim_agency_daily_reward()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public, pg_temp
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_xp_amount int := 50; -- Fixed daily amount (XP ONLY)
    v_already_claimed boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM public.profiles WHERE id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'profile_not_found'; END IF;

    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
    END IF;

    -- Check if claimed
    SELECT EXISTS (
        SELECT 1 FROM public.daily_rewards 
        WHERE agency_user_id = v_user_id 
          AND date_claimed = current_date
    ) INTO v_already_claimed;

    IF v_already_claimed THEN
        RETURN jsonb_build_object('success', false, 'error', 'already_claimed');
    END IF;

    -- Insert record
    INSERT INTO public.daily_rewards (agency_user_id, reward_type, reward_amount, date_claimed)
    VALUES (v_user_id, 'xp', v_xp_amount, current_date);

    -- Grant XP ONLY (using wallets table as standard for user stats)
    UPDATE public.wallets
    SET xp = COALESCE(xp, 0) + v_xp_amount,
        updated_at = now()
    WHERE user_id = v_user_id;

    -- Verify update
    IF NOT FOUND THEN
       -- Handle case where wallet might not exist for some reason (rare for agents)
       INSERT INTO public.wallets (user_id, xp, coins, gems, level, created_at, updated_at, gems_on_hold)
       VALUES (v_user_id, v_xp_amount, 0, 0, 1, now(), now(), 0);
    END IF;

    INSERT INTO public.wallet_events(user_id,event_type,description,meta)
    VALUES(v_user_id,'agency_daily_reward','Daily XP reward',jsonb_build_object('xp',v_xp_amount,'date',current_date));
    RETURN jsonb_build_object('success', true, 'xp', v_xp_amount);
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', SQLERRM);
END;
$function$
;
REVOKE ALL ON FUNCTION public.claim_daily_reward(uuid),public.claim_agency_daily_reward() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_daily_reward(uuid),public.claim_agency_daily_reward() TO authenticated;
ALTER TABLE public.daily_rewards ENABLE ROW LEVEL SECURITY;
CREATE POLICY phase_a_daily_rewards_read ON public.daily_rewards FOR SELECT TO authenticated
USING(agency_user_id=auth.uid() OR public.is_admin(auth.uid()));
REVOKE INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER ON public.rewards,public.reward_history,public.daily_rewards FROM PUBLIC,anon,authenticated;
DO $block$
DECLARE t text; c record;
BEGIN
  FOREACH t IN ARRAY ARRAY['rewards','reward_history','daily_rewards'] LOOP
    FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=t LOOP
      EXECUTE format('REVOKE INSERT(%I),UPDATE(%I),REFERENCES(%I) ON public.%I FROM PUBLIC,anon,authenticated',c.column_name,c.column_name,c.column_name,t);
    END LOOP;
  END LOOP;
END;
$block$;
COMMIT;
