-- LOCAL ONLY. Requires accepted Identity and approved Gift activity candidates.
create schema famo_room_stream;
revoke all on schema famo_room_stream from public,anon,authenticated,service_role;
grant usage on schema famo_room_stream to authenticated;
create table public.approved_room_events(id uuid primary key default gen_random_uuid(),recorded_at timestamptz not null default clock_timestamp());
alter table public.approved_room_events enable row level security;
alter table public.approved_room_events force row level security;
revoke all on public.approved_room_events from public,anon,authenticated,service_role;
grant select on public.approved_room_events to authenticated;
create table famo_room_stream.events(
 id uuid primary key references public.approved_room_events(id) on delete cascade,
 room_id uuid not null, source text not null, operation text not null, row_key jsonb not null,
 actor_id uuid, command jsonb, recorded_at timestamptz not null default clock_timestamp());
create index room_stream_recent on famo_room_stream.events(room_id,recorded_at desc,id);
alter table famo_room_stream.events enable row level security;
create table famo_room_stream.receipts(actor_id uuid not null,request_id uuid not null,room_id uuid not null,
 input jsonb not null,result jsonb not null,created_at timestamptz not null default clock_timestamp(),primary key(actor_id,request_id));
alter table famo_room_stream.receipts enable row level security;
create table public.room_music_state(room_id uuid primary key references public.live_rooms(id) on delete cascade,
 song_id uuid references public.room_songs(id) on delete set null,started_by uuid,playing boolean not null default false,updated_at timestamptz not null default clock_timestamp());
alter table public.room_music_state enable row level security;
revoke all on public.room_music_state from public,anon,authenticated,service_role;
grant select on public.room_music_state to authenticated;
create function famo_room_stream.allowed(p_room uuid) returns boolean language sql stable security definer set search_path='' as $$
 select famo_activity.session_ok() and public.room_admission_access(p_room);
$$;
create function famo_room_stream.event_allowed(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_room_stream.events e where e.id=p_id and famo_room_stream.allowed(e.room_id));
$$;
create policy approved_room_read on public.approved_room_events for select to authenticated using(famo_room_stream.event_allowed(id));
create policy approved_room_music_read on public.room_music_state for select to authenticated using(famo_room_stream.allowed(room_id));
create function famo_room_stream.emit(p_room uuid,p_source text,p_op text,p_key jsonb,p_actor uuid default null,p_command jsonb default null)
 returns uuid language plpgsql security invoker set search_path='' as $$
declare eid uuid:=gen_random_uuid();
begin
 insert into public.approved_room_events(id) values(eid);
 insert into famo_room_stream.events(id,room_id,source,operation,row_key,actor_id,command)
 values(eid,p_room,p_source,p_op,p_key,p_actor,p_command);
 return eid;
end $$;
-- A trigger runs only after the existing RPC/ACL/RLS/guard accepted its source mutation.
create function famo_room_stream.capture() returns trigger language plpgsql security definer set search_path='' as $$
declare rowdata jsonb; rid uuid; keydata jsonb;
begin
 if tg_op='DELETE' then rowdata:=to_jsonb(old);else rowdata:=to_jsonb(new);end if;
 if tg_op='UPDATE' and (to_jsonb(new)-array['last_seen_at','last_seen','updated_at'])=(to_jsonb(old)-array['last_seen_at','last_seen','updated_at']) then return new;end if;
 if tg_argv[0]='id' then rid:=(rowdata->>'id')::uuid;
 elsif tg_argv[0]='room_id' then rid:=(rowdata->>'room_id')::uuid;
 else
  execute format('select room_id from public.%I where id=$1',tg_argv[0]) into rid using (rowdata->>tg_argv[1])::uuid;
 end if;
 if rid is null then return null;end if;
 select jsonb_object_agg(k,rowdata->k) into keydata from unnest(string_to_array(tg_argv[2],',')) k;
 perform famo_room_stream.emit(rid,tg_table_name,tg_op,keydata);
 return null;
end $$;
create function famo_room_stream.manifest(p_room uuid,p_id uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not famo_room_stream.allowed(p_room) then raise exception 'room_admission_or_session_required' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(e) order by e.recorded_at,e.id),'[]'::jsonb) into result from (
  select id,source,operation,row_key,command,recorded_at from famo_room_stream.events e
  where e.room_id=p_room and (p_id is null or e.id=p_id) and e.recorded_at>statement_timestamp()-interval '5 minutes'
    and (e.actor_id is null or famo_private.connections_allowed(auth.uid(),e.actor_id))
  order by e.recorded_at desc,e.id desc limit 200
 ) e;
 return result;
end $$;
create function public.read_approved_room_events(p_room_id uuid,p_id uuid default null) returns jsonb language sql stable security invoker set search_path='' as $$
 select famo_room_stream.manifest(p_room_id,p_id);
$$;
create function public.approved_room_access(p_room_id uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select famo_room_stream.allowed(p_room_id);
$$;
create table famo_room_stream.emoji_catalog(id text primary key);
alter table famo_room_stream.emoji_catalog enable row level security;
create function famo_room_stream.command(p_room uuid,p_request uuid,p_kind text,p_data jsonb)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); prior famo_room_stream.receipts; value jsonb; song public.room_songs; targets jsonb; eid uuid;
begin
 if actor is null or p_request is null or not famo_room_stream.allowed(p_room) then raise exception 'room_admission_or_session_required' using errcode='42501';end if;
 -- Actor serialization bounds spam and prevents concurrent key re-use. No economy locks.
 perform pg_advisory_xact_lock(hashtextextended(actor::text,4621));
 select * into prior from famo_room_stream.receipts where actor_id=actor and request_id=p_request;
 if found then
  if prior.room_id<>p_room or prior.input<>jsonb_build_object('kind',p_kind,'data',p_data) then raise exception 'room_command_key_conflict' using errcode='22023';end if;
  return prior.result;
 end if;
 if (select count(*) from famo_room_stream.receipts where actor_id=actor and created_at>clock_timestamp()-interval '10 seconds')>=20 then raise exception 'room_command_rate_limit';end if;
 if p_kind='music_playing' then
  if not coalesce(public.can_manage_live_room(p_room,actor),false) then raise exception 'room_music_manager_required' using errcode='42501';end if;
  if p_data->>'action'='play' then
   select * into song from public.room_songs where room_id=p_room and id=(p_data->>'song_id')::uuid;
   if not found then raise exception 'room_song_not_found';end if;
  elsif p_data->>'action'<>'stop' or p_data->>'action' is null then raise exception 'invalid_music_action';end if;
  insert into public.room_music_state(room_id,song_id,started_by,playing)
    values(p_room,song.id,actor,p_data->>'action'='play')
    on conflict(room_id) do update set song_id=excluded.song_id,started_by=excluded.started_by,playing=excluded.playing,updated_at=clock_timestamp();
  value:=jsonb_build_object('accepted',true);
 elsif p_kind in('room_emoji','ludo_emoji') then
  if not exists(select 1 from famo_room_stream.emoji_catalog where id=p_data->>'emoji_id') then raise exception 'invalid_room_emoji';end if;
  value:=jsonb_build_object('room_id',p_room,'user_id',actor,'sender_id',actor,'sender_user_id',actor,'emoji_id',p_data->>'emoji_id','emoji',p_data->>'emoji_id',
    'is_on_seat',exists(select 1 from public.live_room_mic_seats where room_id=p_room and user_id=actor),'ts',extract(epoch from clock_timestamp())*1000);
  if p_kind='ludo_emoji' then
   select jsonb_agg(p.user_id) into targets from public.room_ludo_players p join public.room_ludo_sessions s on s.id=p.session_id
   where s.room_id=p_room and s.status in('waiting','playing') and p.left_at is null and p.refunded_at is null and p.user_id<>actor
   and (p_data->>'target_user_id'='all' or p.user_id::text=p_data->>'target_user_id')
   and exists(select 1 from public.room_ludo_players me where me.session_id=s.id and me.user_id=actor and me.left_at is null and me.refunded_at is null);
   if targets is null then raise exception 'invalid_ludo_target';end if;
   value:=value||jsonb_build_object('target_user_ids',targets,'target_user_id',p_data->>'target_user_id');
  end if;
  eid:=famo_room_stream.emit(p_room,p_kind,'INSERT','{}',actor,value);
  value:=jsonb_build_object('accepted',true,'event_id',eid);
 else raise exception 'unsupported_room_command' using errcode='42501';end if;
 insert into famo_room_stream.receipts(actor_id,request_id,room_id,input,result)
 values(actor,p_request,p_room,jsonb_build_object('kind',p_kind,'data',p_data),value);
 return value;
end $$;
create function public.approved_room_command(p_room_id uuid,p_request_id uuid,p_kind text,p_data jsonb)
 returns jsonb language sql security invoker set search_path='' as $$
 select famo_room_stream.command(p_room_id,p_request_id,p_kind,p_data);
$$;

create trigger approved_stream_capture after insert or update or delete on public.live_rooms for each row execute function famo_room_stream.capture('id','','id');

create trigger approved_stream_capture after insert or update or delete on public.live_room_bans for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_bans as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_follows for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_follows as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_gift_events for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_gift_events as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_messages for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_messages as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_mic_requests for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_mic_requests as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_mic_seats for each row execute function famo_room_stream.capture('room_id','','room_id,seat_no');
create policy approved_stream_admission on public.live_room_mic_seats as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_mutes for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_mutes as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_participants for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_participants as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_pk_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.live_room_pk_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_presence for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_presence as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.live_room_roles for each row execute function famo_room_stream.capture('room_id','','room_id,user_id');
create policy approved_stream_admission on public.live_room_roles as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_songs for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_songs as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_spin_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_spin_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_race_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_race_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_ludo_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_ludo_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_sessions for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.room_trivia_sessions as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.slot_spins for each row execute function famo_room_stream.capture('room_id','','id');
create policy approved_stream_admission on public.slot_spins as restrictive for select to authenticated using(famo_room_stream.allowed(room_id));

create trigger approved_stream_capture after insert or update or delete on public.room_music_state for each row execute function famo_room_stream.capture('room_id','','room_id');

create trigger approved_stream_capture after insert or update or delete on public.room_spin_players for each row execute function famo_room_stream.capture('room_spin_sessions','session_id','id');
create policy approved_stream_admission on public.room_spin_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_spin_sessions where id=room_spin_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_race_players for each row execute function famo_room_stream.capture('room_race_sessions','session_id','id');
create policy approved_stream_admission on public.room_race_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_race_sessions where id=room_race_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_ludo_players for each row execute function famo_room_stream.capture('room_ludo_sessions','session_id','id');
create policy approved_stream_admission on public.room_ludo_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_ludo_sessions where id=room_ludo_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_players for each row execute function famo_room_stream.capture('room_trivia_sessions','session_id','id');
create policy approved_stream_admission on public.room_trivia_players as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_trivia_sessions where id=room_trivia_players.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_teams for each row execute function famo_room_stream.capture('room_trivia_sessions','session_id','id');
create policy approved_stream_admission on public.room_trivia_teams as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_trivia_sessions where id=room_trivia_teams.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.room_trivia_questions for each row execute function famo_room_stream.capture('room_trivia_sessions','session_id','id');
create policy approved_stream_admission on public.room_trivia_questions as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.room_trivia_sessions where id=room_trivia_questions.session_id)));

create trigger approved_stream_capture after insert or update or delete on public.live_room_pk_participants for each row execute function famo_room_stream.capture('live_room_pk_sessions','pk_session_id','id');
create policy approved_stream_admission on public.live_room_pk_participants as restrictive for select to authenticated using(famo_room_stream.allowed((select room_id from public.live_room_pk_sessions where id=live_room_pk_participants.pk_session_id)));

revoke all on all tables in schema famo_room_stream from public,anon,authenticated,service_role;
revoke all on all functions in schema famo_room_stream from public,anon,authenticated,service_role;
grant execute on function famo_room_stream.allowed(uuid),famo_room_stream.event_allowed(uuid),famo_room_stream.manifest(uuid,uuid),famo_room_stream.command(uuid,uuid,text,jsonb) to authenticated;
revoke all on function public.read_approved_room_events(uuid,uuid),public.approved_room_access(uuid),public.approved_room_command(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.read_approved_room_events(uuid,uuid),public.approved_room_access(uuid),public.approved_room_command(uuid,uuid,text,jsonb) to authenticated;
notify pgrst,'reload schema';

-- Only aggregate counts cross this read boundary; never chosen options or answer keys.
create function famo_room_stream.trivia_counts(p_session uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare rid uuid; result jsonb;
begin
 select room_id into rid from public.room_trivia_sessions where id=p_session;
 if rid is null or not famo_room_stream.allowed(rid) then raise exception 'room_admission_or_session_required' using errcode='42501';end if;
 select coalesce(jsonb_agg(jsonb_build_object('user_id',p.user_id,
  'correct',(select count(*) from jsonb_array_elements(coalesce(p.answers,'[]'::jsonb)) a where a->'correct'='true'::jsonb),
  'wrong',(select count(*) from jsonb_array_elements(coalesce(p.answers,'[]'::jsonb)) a where a->'correct'='false'::jsonb))),'[]'::jsonb)
 into result from public.room_trivia_players p where p.session_id=p_session and p.refunded_at is null
 and famo_private.connections_allowed(auth.uid(),p.user_id);
 return result;
end $$;
create function public.approved_trivia_counts(p_session_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
 select famo_room_stream.trivia_counts(p_session_id);
$$;
revoke all on function famo_room_stream.trivia_counts(uuid),public.approved_trivia_counts(uuid) from public,anon,authenticated,service_role;
grant execute on function famo_room_stream.trivia_counts(uuid),public.approved_trivia_counts(uuid) to authenticated;
create index room_music_song_idx on public.room_music_state(song_id);
notify pgrst,'reload schema';
