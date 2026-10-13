-- LOCAL ONLY: candidate excluded from deployable migrations.
-- Existing Gift settlement bodies, wallet mutations and competition cutoff are unchanged.
create schema famo_activity;
revoke all on schema famo_activity from public,anon,authenticated,service_role;
grant usage on schema famo_activity to authenticated;

-- No identity or room information travels in this Realtime row.
create table public.approved_gift_activity(
 id uuid primary key default gen_random_uuid(),
 recorded_at timestamptz not null default clock_timestamp()
);
create index approved_gift_activity_recent on public.approved_gift_activity(recorded_at desc,id desc);
create table famo_activity.provenance(
 id uuid primary key references public.approved_gift_activity(id),
 kind text not null check(kind in('room','broadcast')),
 source_id bigint not null,
 room_id uuid,
 broadcast_id uuid,
 sent_gift_id bigint not null,
 sender_id uuid not null,
 recipient_id uuid not null,
 gift_id bigint not null,
 coins_spent integer not null check(coins_spent>=5000),
 unique(kind,source_id),
 unique(sent_gift_id),
 check((kind='room' and room_id is not null and broadcast_id is null)
    or (kind='broadcast' and broadcast_id is not null and room_id is null))
);
alter table public.approved_gift_activity enable row level security;
alter table public.approved_gift_activity force row level security;
alter table famo_activity.provenance enable row level security;
alter table famo_activity.provenance force row level security;
revoke all on public.approved_gift_activity from public,anon,authenticated,service_role;
revoke all on famo_activity.provenance from public,anon,authenticated,service_role;
grant select on public.approved_gift_activity to authenticated;

create function famo_activity.session_ok() returns boolean
language plpgsql stable security definer set search_path='' as $f$
declare claims jsonb;
begin
 claims:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
 if claims->>'role' is distinct from 'authenticated' or claims->>'exp' is null
 or (claims->>'exp')::numeric<=extract(epoch from statement_timestamp()) then return false;end if;
 perform famo_identity.require_viewer();
 return true;
exception when others then return false;
end $f$;

create function famo_activity.can_read(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $f$
 select famo_activity.session_ok() and exists(
 select 1 from famo_activity.provenance p
 join public.approved_gift_activity a using(id)
 join public.gift_catalog g on g.id=p.gift_id
 where p.id=p_id and a.recorded_at>statement_timestamp()-interval '15 seconds'
 and g.is_active and g.show_in_global_ticker
 and famo_identity.account_ok(p.sender_id) and famo_identity.account_ok(p.recipient_id)
 and famo_private.connections_allowed(auth.uid(),p.sender_id)
 and famo_private.connections_allowed(auth.uid(),p.recipient_id)
 and ((p.kind='room' and exists(select 1 from public.live_rooms r where r.id=p.room_id
      and r.status='active' and r.is_active and r.visibility='public' and not r.is_locked
      and not exists(select 1 from public.live_room_bans b where b.room_id=r.id and b.user_id=auth.uid()
       and b.is_active and b.revoked_at is null and (b.banned_until is null or b.banned_until>statement_timestamp()))))
   or (p.kind='broadcast' and exists(select 1 from famo_private.broadcasts b
      where b.id=p.broadcast_id and b.visibility='public' and b.state in('live','reconnecting')
      and famo_private.broadcast_allowed(auth.uid(),b))))
 )
$f$;
create policy approved_activity_read on public.approved_gift_activity
 for select to authenticated using(famo_activity.can_read(id));

-- Extra restriction also protects direct Postgres Changes subscriptions to the original table.
create policy approved_room_gift_session on public.live_room_gift_events
 as restrictive for select to authenticated using(famo_activity.session_ok());

-- Capture only canonical, cross-checked server rows, never a client publication.
-- A rollback removes both records; replaying an existing Gift request does not reinsert them.
create function famo_activity.capture() returns trigger
language plpgsql security invoker set search_path='' as $f$
declare g public.sent_gifts; catalog public.gift_catalog; event_uuid uuid;
 rid uuid; bid uuid; receiver uuid; source_kind text;
begin
 if current_user<>'postgres' then raise exception 'gift_activity_trusted_writer_required' using errcode='42501';end if;
 if tg_table_schema='public' and tg_table_name='live_room_gift_events' then
  source_kind:='room';rid:=new.room_id;receiver:=new.receiver_id;
  if not exists(select 1 from public.live_rooms r where r.id=rid and r.status='active'
    and r.is_active and r.visibility='public' and not r.is_locked) then return new;end if;
 elsif tg_table_schema='famo_private' and tg_table_name='broadcast_gift_events' then
  source_kind:='broadcast';bid:=new.broadcast_id;receiver:=new.recipient_id;
  if not exists(select 1 from famo_private.broadcasts b where b.id=bid
    and b.visibility='public' and b.state in('live','reconnecting')) then return new;end if;
 else raise exception 'gift_activity_invalid_source';end if;
 select * into g from public.sent_gifts where id=new.sent_gift_id;
 if not found or g.sender_id is distinct from new.sender_id or g.recipient_id is distinct from receiver
   or g.broadcast_id is distinct from bid or g.coins_spent<5000 then return new;end if;
 if source_kind='room' then
  if g.gift_id is distinct from new.gift_id or g.coins_spent is distinct from new.coins_spent then return new;end if;
 end if;
 select * into catalog from public.gift_catalog where id=g.gift_id and is_active and show_in_global_ticker;
 if not found then return new;end if;
 if exists(select 1 from famo_activity.provenance where kind=source_kind and source_id=new.id) then return new;end if;
 insert into public.approved_gift_activity default values returning id into event_uuid;
 insert into famo_activity.provenance(id,kind,source_id,room_id,broadcast_id,sent_gift_id,sender_id,recipient_id,gift_id,coins_spent)
 values(event_uuid,source_kind,new.id,rid,bid,g.id,g.sender_id,g.recipient_id,g.gift_id,g.coins_spent);
 return new;
end $f$;
create trigger approved_room_gift_capture after insert on public.live_room_gift_events
 for each row execute function famo_activity.capture();
create trigger approved_broadcast_gift_capture after insert on famo_private.broadcast_gift_events
 for each row execute function famo_activity.capture();

-- Current privacy is resolved at read time. Raw/legacy avatar URLs never leave this adapter.
create function famo_activity.read(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $f$
declare result jsonb;
begin
 if not famo_activity.session_ok() then raise exception 'gift_activity_session_denied' using errcode='42501';end if;
 select coalesce(jsonb_agg(x.payload order by x.recorded_at,x.id),'[]'::jsonb) into result from(
 select a.id,a.recorded_at,jsonb_build_object(
 'event_id','approved:'||a.id::text,'source','server-approved-gift-v1',
 'room_id',p.room_id,'broadcast_id',p.broadcast_id,
 'sender_name',case when famo_identity.can_disclose(p.sender_id) then s.name else 'User' end,
 'receiver_name',case when famo_identity.can_disclose(p.recipient_id) then r.name else 'User' end,
 'sender_avatar',null,'receiver_avatar',null,
 'gift_id',g.id,'gift_name',g.name_en,'gift_icon',g.icon_url,
 'animation_url',coalesce(g.animation_asset_url,g.icon_url),
 'animation_duration_ms',g.animation_duration_ms,
 'quantity',1,'coins_spent',p.coins_spent,'is_global',p.coins_spent>=50000,'is_to_all',false,
 'ts',floor(extract(epoch from a.recorded_at)*1000)) payload
 from public.approved_gift_activity a join famo_activity.provenance p using(id)
 join public.gift_catalog g on g.id=p.gift_id
 join public.profiles s on s.id=p.sender_id join public.profiles r on r.id=p.recipient_id
 where (p_id is null or a.id=p_id) and a.recorded_at>statement_timestamp()-interval '15 seconds' and famo_activity.can_read(a.id)
 order by a.recorded_at desc,a.id desc limit 20
 ) x;
 return result;
end $f$;
create function public.read_approved_gift_activity(p_id uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $f$
 select famo_activity.read(p_id)
$f$;
revoke all on all functions in schema famo_activity from public,anon,authenticated,service_role;
grant execute on function famo_activity.session_ok(),famo_activity.can_read(uuid),famo_activity.read(uuid) to authenticated;
revoke all on function public.read_approved_gift_activity(uuid) from public,anon,authenticated,service_role;
grant execute on function public.read_approved_gift_activity(uuid) to authenticated;
-- Delivered only on commit; the real PostgREST process must discover the new RPC.
notify pgrst,'reload schema';
