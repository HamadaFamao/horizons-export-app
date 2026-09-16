begin;
set local lock_timeout='5s';
-- Never reinterpret an in-flight legacy spin whose winner was chosen only in a browser.
lock table public.room_spin_sessions in share row exclusive mode;
do $gate$ begin
  if exists(select 1 from public.room_spin_sessions where status='spinning') then
    raise exception 'phase_a_wait_for_existing_spins_to_finish';
  end if;
end $gate$;
alter table public.room_spin_sessions add column selected_winner_id uuid;

create function public.create_spin_session(p_room_id uuid,p_max_players integer,p_entry_cost integer)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare s public.room_spin_sessions%rowtype;
begin
  if auth.uid() is null or public.can_manage_live_room(p_room_id,auth.uid()) is distinct from true
     or public.room_voice_access(p_room_id) is distinct from true then raise exception 'not_authorized' using errcode='42501'; end if;
  -- Existing CHECK constraints define the approved stakes and seat counts.
  insert into public.room_spin_sessions(room_id,created_by,max_players,entry_cost,status)
    values(p_room_id,auth.uid(),p_max_players,p_entry_cost,'waiting') returning * into s;
  return to_jsonb(s);
end;
$fn$;
create function public.start_spin_session(p_session_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare s public.room_spin_sessions%rowtype; winner record;
begin
  select * into s from public.room_spin_sessions where id=p_session_id for update;
  if not found then raise exception 'session_not_found'; end if;
  if auth.uid() is null or public.can_manage_live_room(s.room_id,auth.uid()) is distinct from true
     or public.room_voice_access(s.room_id) is distinct from true then raise exception 'not_authorized' using errcode='42501'; end if;
  if s.status='spinning' and s.selected_winner_id is not null then
    select user_id,seat_number into winner from public.room_spin_players where session_id=s.id and user_id=s.selected_winner_id;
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
$fn$;
create or replace function public.finish_spin_session(p_session_id uuid,p_winner_seat integer)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare s public.room_spin_sessions%rowtype; v_count integer; v_total integer; v_fee integer; v_prize integer; v_seat integer;
begin
  select * into s from public.room_spin_sessions where id=p_session_id for update;
  if not found then return jsonb_build_object('success',false,'error','Session not found'); end if;
  if auth.uid() is null or public.room_voice_access(s.room_id) is distinct from true or
    not (public.can_manage_live_room(s.room_id,auth.uid()) is true or exists(select 1 from public.room_spin_players where session_id=s.id and user_id=auth.uid() and refunded_at is null))
    then raise exception 'not_authorized' using errcode='42501'; end if;
  if s.status='finished' then return jsonb_build_object('success',true,'winner_id',s.winner_id,'winner_coins',s.winner_coins,'replayed',true); end if;
  if s.status is distinct from 'spinning' or s.selected_winner_id is null then raise exception 'session_not_spinning'; end if;
  if clock_timestamp()<s.started_at+interval '5 seconds' then raise exception 'spin_in_progress'; end if;
  select seat_number into v_seat from public.room_spin_players where session_id=s.id and user_id=s.selected_winner_id and refunded_at is null;
  if not found or p_winner_seat is distinct from v_seat then raise exception 'winner_mismatch'; end if;
  select count(*) into v_count from public.room_spin_players where session_id=s.id and refunded_at is null;
  v_total:=s.entry_cost*v_count; v_fee:=v_total*s.platform_fee_percent/100; v_prize:=v_total-v_fee;
  update public.wallets set coins=coins+v_prize,updated_at=clock_timestamp() where user_id=s.selected_winner_id;
  if not found then raise exception 'winner_wallet_missing'; end if;
  insert into public.wallet_events(user_id,event_type,coins_delta,description,meta)
    values(s.selected_winner_id,'spin_winnings',v_prize,'Spin winnings',jsonb_build_object('session_id',s.id,'total_coins',v_total,'platform_fee',v_fee));
  update public.room_spin_sessions set status='finished',winner_id=s.selected_winner_id,winner_coins=v_prize,finished_at=clock_timestamp() where id=s.id;
  return jsonb_build_object('success',true,'winner_id',s.selected_winner_id,'winner_coins',v_prize,'total_coins',v_total,'platform_fee',v_fee,'replayed',false);
end;
$fn$;
revoke all on function public.create_spin_session(uuid,integer,integer),public.start_spin_session(uuid),public.finish_spin_session(uuid,integer) from public,anon;
grant execute on function public.create_spin_session(uuid,integer,integer),public.start_spin_session(uuid),public.finish_spin_session(uuid,integer) to authenticated;
do $acl$ declare t text;c record; begin
  foreach t in array array['room_spin_sessions','room_spin_players'] loop
    execute format('revoke insert,update,delete,truncate,references,trigger on public.%I from public,anon,authenticated',t);
    for c in select attname from pg_attribute where attrelid=('public.'||t)::regclass and attnum>0 and not attisdropped loop
      execute format('revoke insert (%I),update (%I),references (%I) on public.%I from public,anon,authenticated',c.attname,c.attname,c.attname,t);
    end loop;
  end loop;
end $acl$;
CREATE OR REPLACE FUNCTION public.join_spin_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_session room_spin_sessions;
  v_wallet_coins integer;
  v_player_count integer;
  v_seat_number integer;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING errcode='42501'; END IF;
  -- Get session
  SELECT * INTO v_session
  FROM room_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF public.room_voice_access(v_session.room_id) IS DISTINCT FROM true THEN RAISE EXCEPTION 'room_access_denied' USING errcode='42501'; END IF;
  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session already started');
  END IF;

  -- Check already joined
  IF EXISTS (
    SELECT 1 FROM room_spin_players
    WHERE session_id = p_session_id AND user_id = p_user_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already joined');
  END IF;

  -- Check player count
  SELECT COUNT(*) INTO v_player_count
  FROM room_spin_players
  WHERE session_id = p_session_id;

  IF v_player_count >= v_session.max_players THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session is full');
  END IF;

  -- Check wallet
  SELECT coins INTO v_wallet_coins
  FROM wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_wallet_coins IS NULL OR v_wallet_coins < v_session.entry_cost THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not enough coins');
  END IF;

  -- Deduct coins
  UPDATE wallets
  SET coins = coins - v_session.entry_cost
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_missing'; END IF;
  INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta) VALUES(p_user_id,'spin_stake',-v_session.entry_cost,'spin_stake',jsonb_build_object('session_id',p_session_id));

  -- Get next seat number
  v_seat_number := v_player_count + 1;

  -- Add player
  INSERT INTO room_spin_players (session_id, user_id, seat_number)
  VALUES (p_session_id, p_user_id, v_seat_number);

  RETURN jsonb_build_object(
    'success', true,
    'seat_number', v_seat_number,
    'player_count', v_player_count + 1
  );
END;
$function$
;
revoke all on function public.join_spin_session(uuid,uuid) from public,anon;
grant execute on function public.join_spin_session(uuid,uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.leave_spin_session(p_session_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO public, pg_temp
AS $function$
DECLARE
  v_session room_spin_sessions;
BEGIN
  IF auth.uid() IS NULL OR p_user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'not_authorized' USING errcode='42501'; END IF;
  SELECT * INTO v_session
  FROM room_spin_sessions
  WHERE id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Session not found');
  END IF;

  IF public.room_voice_access(v_session.room_id) IS DISTINCT FROM true THEN RAISE EXCEPTION 'room_access_denied' USING errcode='42501'; END IF;
  IF v_session.status != 'waiting' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot leave after start');
  END IF;

  -- Check player exists
  IF NOT EXISTS (
    SELECT 1 FROM room_spin_players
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

  IF NOT FOUND THEN RAISE EXCEPTION 'wallet_missing'; END IF;
  INSERT INTO public.wallet_events(user_id,event_type,coins_delta,description,meta) VALUES(p_user_id,'spin_refund',v_session.entry_cost,'spin_refund',jsonb_build_object('session_id',p_session_id));

  -- Mark as refunded
  UPDATE room_spin_players
  SET refunded_at = now()
  WHERE session_id = p_session_id AND user_id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$function$
;
revoke all on function public.leave_spin_session(uuid,uuid) from public,anon;
grant execute on function public.leave_spin_session(uuid,uuid) to authenticated;

commit;
