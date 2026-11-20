-- Phase 10.13: Allow users to rejoin waiting Spin Wheel rounds after leaving
-- by scoping unique constraints and join/leave/start checks to active (refunded_at IS NULL) rows.

BEGIN;

-- 1. Convert non-partial UNIQUE constraints on room_spin_players to partial unique indexes
--    so refunded rows (refunded_at IS NOT NULL) never block rejoining or burn vacated seats.
ALTER TABLE public.room_spin_players
  DROP CONSTRAINT IF EXISTS room_spin_players_session_id_user_id_key,
  DROP CONSTRAINT IF EXISTS room_spin_players_session_id_seat_number_key;

DROP INDEX IF EXISTS public.room_spin_players_session_id_user_id_key;
DROP INDEX IF EXISTS public.room_spin_players_session_id_seat_number_key;

CREATE UNIQUE INDEX IF NOT EXISTS room_spin_players_session_id_user_id_active_key
  ON public.room_spin_players (session_id, user_id)
  WHERE refunded_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS room_spin_players_session_id_seat_number_active_key
  ON public.room_spin_players (session_id, seat_number)
  WHERE refunded_at IS NULL;

-- 2. Update join_spin_session to filter refunded_at IS NULL and allocate the lowest free active seat
CREATE OR REPLACE FUNCTION public.join_spin_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session public.room_spin_sessions;
  v_wallet_coins integer;
  v_player_count integer;
  v_seat_number integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING errcode = '42501';
  END IF;

  -- Lock session row to serialize concurrent joins/leaves/starts
  SELECT * INTO v_session
  FROM public.room_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF public.room_voice_access(v_session.room_id) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_access_denied' USING errcode = '42501';
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session already started');
  END IF;

  -- Check already joined among active (non-refunded) rows only
  IF EXISTS (
    SELECT 1
    FROM public.room_spin_players
    WHERE session_id = p_session_id
      AND user_id = p_user_id
      AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already joined');
  END IF;

  -- Count active (non-refunded) players
  SELECT COUNT(*) INTO v_player_count
  FROM public.room_spin_players
  WHERE session_id = p_session_id
    AND refunded_at IS NULL;

  IF v_player_count >= v_session.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is full');
  END IF;

  -- Allocate lowest free active seat number (safe even when a lower seat left)
  SELECT s.seat_num INTO v_seat_number
  FROM generate_series(1, v_session.max_players) AS s(seat_num)
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.room_spin_players p
    WHERE p.session_id = p_session_id
      AND p.refunded_at IS NULL
      AND p.seat_number = s.seat_num
  )
  ORDER BY s.seat_num ASC
  LIMIT 1;

  IF v_seat_number IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is full');
  END IF;

  -- Check wallet
  SELECT coins INTO v_wallet_coins
  FROM public.wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_coins IS NULL OR v_wallet_coins < v_session.entry_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  -- Deduct coins
  IF v_session.entry_cost > 0 THEN
    UPDATE public.wallets
    SET coins = coins - v_session.entry_cost
    WHERE user_id = p_user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'wallet_missing';
    END IF;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      p_user_id,
      'spin_stake',
      -v_session.entry_cost,
      'spin_stake',
      jsonb_build_object('session_id', p_session_id)
    );
  END IF;

  -- Add active player row
  INSERT INTO public.room_spin_players (session_id, user_id, seat_number)
  VALUES (p_session_id, p_user_id, v_seat_number);

  RETURN jsonb_build_object(
    'success', true,
    'seat_number', v_seat_number,
    'player_count', v_player_count + 1
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.join_spin_session(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_spin_session(uuid, uuid) TO authenticated;

-- 3. Scope leave_spin_session UPDATE to active row only (preserving prior refunded history rows)
CREATE OR REPLACE FUNCTION public.leave_spin_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_session public.room_spin_sessions;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'not_authorized' USING errcode = '42501';
  END IF;

  SELECT * INTO v_session
  FROM public.room_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF public.room_voice_access(v_session.room_id) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'room_access_denied' USING errcode = '42501';
  END IF;

  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot leave after start');
  END IF;

  -- Check active player row exists
  IF NOT EXISTS (
    SELECT 1
    FROM public.room_spin_players
    WHERE session_id = p_session_id
      AND user_id = p_user_id
      AND refunded_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not in session');
  END IF;

  -- Refund coins
  IF v_session.entry_cost > 0 THEN
    UPDATE public.wallets
    SET coins = coins + v_session.entry_cost
    WHERE user_id = p_user_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'wallet_missing';
    END IF;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
    VALUES (
      p_user_id,
      'spin_refund',
      v_session.entry_cost,
      'spin_refund',
      jsonb_build_object('session_id', p_session_id)
    );
  END IF;

  -- Mark only the active row as refunded
  UPDATE public.room_spin_players
  SET refunded_at = now()
  WHERE session_id = p_session_id
    AND user_id = p_user_id
    AND refunded_at IS NULL;

  RETURN jsonb_build_object('success', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.leave_spin_session(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_spin_session(uuid, uuid) TO authenticated;

-- 4. Ensure start_spin_session replay query also filters refunded_at IS NULL
CREATE OR REPLACE FUNCTION public.start_spin_session(p_session_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.room_spin_sessions%rowtype; winner record;
begin
  select * into s from public.room_spin_sessions where id=p_session_id for update;
  if not found then raise exception 'session_not_found'; end if;
  if auth.uid() is null or public.can_manage_live_room(s.room_id,auth.uid()) is distinct from true
     or public.room_voice_access(s.room_id) is distinct from true then raise exception 'not_authorized' using errcode='42501'; end if;
  if s.status='spinning' and s.selected_winner_id is not null then
    select user_id,seat_number into winner from public.room_spin_players where session_id=s.id and user_id=s.selected_winner_id and refunded_at is null;
    return jsonb_build_object('success',true,'winner_id',winner.user_id,'winner_seat',winner.seat_number,'replayed',true);
  end if;
  if s.status is distinct from 'waiting' then raise exception 'session_already_started'; end if;
  if (select count(*) from public.room_spin_players where session_id=s.id and refunded_at is null)<2 then raise exception 'need_two_players'; end if;
  -- Preserve uniform selection; the browser may animate but cannot choose the payout.
  select user_id,seat_number into winner from public.room_spin_players where session_id=s.id and refunded_at is null
    order by random() limit 1;
  update public.room_spin_sessions set status='spinning',started_at=clock_timestamp(),selected_winner_id=winner.user_id where id=s.id;
  return jsonb_build_object('success',true,'winner_id',winner.user_id,'winner_seat',winner.seat_number,'replayed',false);
end;
$function$;

REVOKE ALL ON FUNCTION public.start_spin_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_spin_session(uuid) TO authenticated;

COMMIT;
