-- Existing Voice Room PK only. No gift/economy changes or historical rewrites.
begin;
set local lock_timeout='5s';

-- Shared by the client-authorized finish RPC and the private expiry worker.
create or replace function famo_private.voice_pk_finalize(p_id uuid) returns json
language plpgsql security definer set search_path='' as $$
declare s public.live_room_pk_sessions%rowtype; v_side text; v_winner uuid;
begin
 select * into s from public.live_room_pk_sessions where id=p_id for update;
 if not found then raise exception 'pk_not_found';end if;
 if s.status='finished' then return json_build_object('success',true,'replayed',true,'pk_session_id',s.id,'winner_side',s.winner_side,'winner_user_id',s.winner_user_id);end if;
 if s.status<>'live' then raise exception 'pk_not_live';end if;
 if s.ends_at is null or s.ends_at>clock_timestamp() then raise exception 'pk_not_finished';end if;
 v_side:=case when coalesce(s.score_a,0)>coalesce(s.score_b,0) then 'A' when coalesce(s.score_b,0)>coalesce(s.score_a,0) then 'B' else 'draw' end;
 if v_side<>'draw' then
  select user_id into v_winner from public.live_room_pk_participants where pk_session_id=s.id and side=v_side order by seat_no nulls last,user_id limit 1;
  if v_winner is null then raise exception 'pk_participant_missing';end if;
 end if;
 update public.live_room_pk_sessions set status='finished',winner_side=v_side,winner_user_id=v_winner where id=s.id;
 return json_build_object('success',true,'pk_session_id',s.id,'winner_side',v_side,'winner_user_id',v_winner);
end $$;
revoke all on function famo_private.voice_pk_finalize(uuid) from public,anon,authenticated,service_role;

create or replace function public.finish_live_room_pk_session(p_pk_session_id uuid,p_winner_side text,p_winner_user_id uuid default null)
returns json language plpgsql security definer set search_path='' as $$
declare s public.live_room_pk_sessions%rowtype;
begin
 select * into s from public.live_room_pk_sessions where id=p_pk_session_id;
 if auth.uid() is null or not found or not coalesce(public.can_manage_live_room(s.room_id,auth.uid()),false)
  or not coalesce(public.room_voice_access(s.room_id),false) then raise exception 'not_authorized' using errcode='42501';end if;
 return famo_private.voice_pk_finalize(p_pk_session_id);
end $$;
revoke all on function public.finish_live_room_pk_session(uuid,text,uuid) from public,anon;

create or replace function public.create_and_start_live_room_pk(p_room_id uuid,p_mode text,p_duration_seconds integer,p_participants jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.live_rooms%rowtype; a uuid:=auth.uid(); item record; n integer; ca integer; cb integer; sid uuid; ts timestamptz;
begin
 if a is null then raise exception 'not_authorized' using errcode='42501';end if;
 -- Room first: serializes starts and room-close cancellation.
 select * into r from public.live_rooms where id=p_room_id for update;
 if not found or not coalesce(public.can_manage_live_room(p_room_id,a),false) or not coalesce(public.room_voice_access(p_room_id),false) then
  raise exception 'not_authorized' using errcode='42501';end if;
 if r.status is distinct from 'active' or r.is_active is distinct from true then raise exception 'room_closed';end if;
 -- Serialize current role revocation and participant/seat changes with validation.
 perform 1 from public.live_room_roles where room_id=p_room_id and user_id=a for share;
 if not coalesce(public.can_manage_live_room(p_room_id,a),false) then raise exception 'not_authorized' using errcode='42501';end if;
 perform 1 from public.live_room_participants where room_id=p_room_id and user_id=a and left_at is null and not is_banned for share;
 if not found then raise exception 'room_membership_required';end if;
 if p_mode not in ('1v1','2v2','3v3') or p_mode is null then raise exception 'invalid_pk_mode';end if;
 if p_duration_seconds is null or p_duration_seconds<30 then raise exception 'invalid_pk_duration';end if;
 if p_participants is null or jsonb_typeof(p_participants)<>'array' then raise exception 'invalid_pk_participants';end if;
 n:=case p_mode when '1v1' then 1 when '2v2' then 2 else 3 end;
 select count(*) filter(where x.side='A'),count(*) filter(where x.side='B') into ca,cb
 from jsonb_to_recordset(p_participants) x(user_id uuid,seat_no integer,side text);
 if jsonb_array_length(p_participants)<>2*n or ca<>n or cb<>n or
  (select count(distinct x.user_id)<>2*n or count(distinct x.seat_no)<>2*n from jsonb_to_recordset(p_participants) x(user_id uuid,seat_no integer,side text)) then
  raise exception 'invalid_pk_sides';end if;
 for item in select * from jsonb_to_recordset(p_participants) x(user_id uuid,seat_no integer,side text) order by seat_no loop
  perform 1 from public.live_room_participants where room_id=p_room_id and user_id=item.user_id and left_at is null and not is_banned for share;
  if not found then raise exception 'pk_participant_unavailable';end if;
  perform 1 from public.live_room_mic_seats where room_id=p_room_id and seat_no=item.seat_no and user_id=item.user_id for share;
  if not found then raise exception 'pk_seat_changed';end if;
 end loop;
 if exists(select 1 from public.live_room_pk_sessions where room_id=p_room_id and status in ('pending','live')) then raise exception 'pk_already_active';end if;
 ts:=clock_timestamp();
 insert into public.live_room_pk_sessions(room_id,mode,status,created_by,title,started_at,ends_at,seat_a,seat_b)
 values(p_room_id,case when p_mode='1v1' then '1v1' else 'team' end,'live',a,p_mode||' PK Battle',ts,ts+make_interval(secs=>p_duration_seconds),
 (select min(x.seat_no) from jsonb_to_recordset(p_participants) x(seat_no integer,side text) where side='A'),
 (select min(x.seat_no) from jsonb_to_recordset(p_participants) x(seat_no integer,side text) where side='B')) returning id into sid;
 insert into public.live_room_pk_participants(pk_session_id,user_id,side,seat_no)
 select sid,x.user_id,x.side,x.seat_no from jsonb_to_recordset(p_participants) x(user_id uuid,side text,seat_no integer);
 return jsonb_build_object('success',true,'pk_session_id',sid,'started_at',ts,'ends_at',ts+make_interval(secs=>p_duration_seconds));
end $$;
revoke all on function public.create_and_start_live_room_pk(uuid,text,integer,jsonb) from public,anon;
grant execute on function public.create_and_start_live_room_pk(uuid,text,integer,jsonb) to authenticated;
-- Retire the obsolete split creation entry point; the product now uses the atomic RPC.
revoke execute on function public.create_live_room_pk_session(uuid,text,text,text,jsonb) from public,anon,authenticated;

create or replace function famo_private.voice_pk_expire() returns integer
language plpgsql security definer set search_path='' as $$
declare s record; n integer:=0;
begin
 for s in select id from public.live_room_pk_sessions where status='live' and ends_at<=clock_timestamp() order by ends_at,id limit 100 for update skip locked loop
  perform famo_private.voice_pk_finalize(s.id);n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function famo_private.voice_pk_expire() from public,anon,authenticated,service_role;

create or replace function famo_private.voice_pk_room_closed() returns trigger
language plpgsql security definer set search_path='' as $$
declare s record;
begin
 if new.status='active' and new.is_active then return new;end if;
 for s in select * from public.live_room_pk_sessions where room_id=new.id and status in ('pending','live') order by id for update loop
  if s.status='live' and s.ends_at<=clock_timestamp() then perform famo_private.voice_pk_finalize(s.id);
  else update public.live_room_pk_sessions set status='cancelled',cancelled_reason='Room closed' where id=s.id;end if;
 end loop;
 return new;
end $$;
revoke all on function famo_private.voice_pk_room_closed() from public,anon,authenticated,service_role;
drop trigger if exists voice_pk_room_closed on public.live_rooms;
create trigger voice_pk_room_closed after update of status,is_active on public.live_rooms
 for each row when (old.status is distinct from new.status or old.is_active is distinct from new.is_active)
 execute function famo_private.voice_pk_room_closed();

-- Named scheduling is an upsert for this owner. Never modify other jobs.
select cron.schedule('famo-voice-room-pk-expiry','10 seconds','select famo_private.voice_pk_expire();');
do $$begin
 if (select count(*) from cron.job where jobname='famo-voice-room-pk-expiry')<>1 then raise exception 'duplicate_pk_schedule';end if;
end $$;
commit;
