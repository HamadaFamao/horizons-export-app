-- Requires Phase A economy ingress hardening before deployment: an API caller
-- must not be able to fabricate sent_gifts or invoke an unauthenticated gift RPC.
begin;
set local lock_timeout='5s';
create table famo_private.pk_gift_applications (
  pk_session_id uuid not null references public.live_room_pk_sessions(id),
  sent_gift_id bigint not null references public.sent_gifts(id),
  room_gift_event_id bigint not null references public.live_room_gift_events(id),
  side text not null check(side in ('A','B')),
  coins bigint not null check(coins>0),
  created_at timestamptz not null default now(),
  primary key(pk_session_id,sent_gift_id)
);
alter table famo_private.pk_gift_applications enable row level security;
revoke all on famo_private.pk_gift_applications from public,anon,authenticated;

create function famo_private.apply_pk_gift_event() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
  gift public.sent_gifts%rowtype;
  s record;
begin
  select * into gift from public.sent_gifts where id=new.sent_gift_id
    and sender_id=new.sender_id and recipient_id=new.receiver_id and gift_id=new.gift_id;
  -- Do not infer authoritative value from client display payloads or quantity.
  if not found or gift.coins_spent<=0 then return new; end if;
  for s in select ps.id,pp.side from public.live_room_pk_sessions ps
    join public.live_room_pk_participants pp on pp.pk_session_id=ps.id and pp.user_id=new.receiver_id
    where ps.room_id=new.room_id and ps.status='live'
      and new.created_at>=ps.started_at and new.created_at<=ps.ends_at
      and gift.created_at>=ps.started_at and gift.created_at<=ps.ends_at
    order by ps.id for update of ps loop
    insert into famo_private.pk_gift_applications(pk_session_id,sent_gift_id,room_gift_event_id,side,coins)
      values(s.id,gift.id,new.id,s.side,gift.coins_spent) on conflict do nothing;
    if found then
      update public.live_room_pk_sessions set
        score_a=score_a+case when s.side='A' then gift.coins_spent else 0 end,
        score_b=score_b+case when s.side='B' then gift.coins_spent else 0 end
        where id=s.id;
    end if;
  end loop;
  return new;
end;
$fn$;
revoke all on function famo_private.apply_pk_gift_event() from public,anon,authenticated;
create trigger phase_a_pk_gift after insert on public.live_room_gift_events
  for each row execute function famo_private.apply_pk_gift_event();

revoke all on function public.increment_live_room_pk_score(uuid,text,bigint) from public,anon,authenticated;
create function public.get_live_room_pk_score(p_pk_session_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $fn$
declare s public.live_room_pk_sessions%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  select * into s from public.live_room_pk_sessions where id=p_pk_session_id;
  if not found or public.room_voice_access(s.room_id) is distinct from true then
    raise exception 'room_access_denied' using errcode='42501';
  end if;
  return jsonb_build_object('success',true,'pk_session_id',s.id,'score_a',s.score_a,'score_b',s.score_b);
end;
$fn$;
revoke all on function public.get_live_room_pk_score(uuid) from public,anon;
grant execute on function public.get_live_room_pk_score(uuid) to authenticated;

do $acl$
declare t text; c record;
begin
  foreach t in array array['live_room_pk_sessions','live_room_pk_participants','live_room_gift_events'] loop
    execute format('revoke insert,update,delete,truncate,references,trigger on public.%I from public,anon,authenticated',t);
    for c in select attname from pg_attribute where attrelid=('public.'||t)::regclass and attnum>0 and not attisdropped loop
      execute format('revoke insert (%I), update (%I), references (%I) on public.%I from public,anon,authenticated',c.attname,c.attname,c.attname,t);
    end loop;
  end loop;
end;
$acl$;
commit;
