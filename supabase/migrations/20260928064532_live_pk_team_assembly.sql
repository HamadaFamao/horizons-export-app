-- Stage A only: four Public original Hosts, no Ready/battle/media entrypoint.
begin;
set local lock_timeout='5s';
alter table famo_private.live_pk_config add column team_assembly_enabled boolean not null default false;
alter table famo_private.live_pk_sessions add column mode text not null default '1v1' check(mode in('1v1','team2v2'));
do $$declare c record;begin
 for c in select conname from pg_constraint where conrelid='famo_private.live_pk_sessions'::regclass and contype='c' and pg_get_constraintdef(oid) like '%state%invited%' loop
  execute format('alter table famo_private.live_pk_sessions drop constraint %I',c.conname);
 end loop;
end$$;
alter table famo_private.live_pk_sessions add constraint live_pk_mode_state check(
 (mode='1v1' and state in('invited','setup','countdown','battle','result','cancelled')) or
 (mode='team2v2' and state in('assembling','assembled','cancelled')));
create table famo_private.live_pk_team_slots(
 pk_id uuid not null references famo_private.live_pk_sessions(id),slot text not null check(slot in('A1','A2','B1','B2')),
 host_id uuid references public.profiles(id),broadcast_id uuid references famo_private.broadcasts(id),
 status text not null default 'empty' check(status in('empty','pending','accepted','declined','expired')),
 invitation_id uuid,invitation_revision bigint,expires_at timestamptz,accepted_at timestamptz,
 primary key(pk_id,slot),unique(pk_id,host_id),unique(pk_id,broadcast_id),unique(invitation_id),
 check((host_id is null)=(broadcast_id is null)),check(status='empty' or host_id is not null)
);
alter table famo_private.live_pk_team_slots enable row level security;
revoke all on famo_private.live_pk_team_slots from public,anon,authenticated,service_role;

create function famo_private.live_pk_team_enabled(a uuid) returns boolean language sql stable security definer set search_path='' as $$
 select famo_private.live_pk_enabled(a) and coalesce((select team_assembly_enabled from famo_private.live_pk_config where singleton),false)
 and exists(select 1 from public.profiles where id=a and not coalesce(is_blocked,false))
 and exists(select 1 from auth.users where id=a and deleted_at is null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=clock_timestamp()));
$$;
create function famo_private.live_pk_team_eligible(a uuid,bid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(famo_private.live_pk_team_enabled(a) and famo_private.live_pk_team_enabled(b.host_id)
 and famo_private.live_pk_eligible(a,b,true) and famo_private.live_pk_eligible(b.host_id,b,true)
 and exists(select 1 from famo_private.live_pk_preferences where host_id=b.host_id and accept_challenges)
 and exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=b.host_id and role='host' and admitted and not media_suspended)
 and exists(select 1 from famo_private.broadcast_contexts where actor_id=b.host_id and broadcast_id=b.id and phase='active')
 and not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and admitted and (role='guest' or seat is not null))
 and b.main_stage_user_id is null,false) from famo_private.broadcasts b where b.id=bid;
$$;
-- All PK commands already take this ordering lock; actor conflicts also cover 1v1.
create function famo_private.live_pk_reservation_actor_fence() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(7220922,1);
 if exists(select 1 from famo_private.live_pk_reservations r join famo_private.broadcasts b on b.id=r.broadcast_id
 where r.pk_id<>new.pk_id and b.host_id=(select host_id from famo_private.broadcasts where id=new.broadcast_id)) then raise exception 'pk_reserved';end if;
 return new;
end$$;
create trigger live_pk_reservation_actor_fence before insert or update on famo_private.live_pk_reservations for each row execute function famo_private.live_pk_reservation_actor_fence();

create function famo_private.live_pk_team_cancel(p uuid,why text) returns void language plpgsql security definer set search_path='' as $$
begin
 update famo_private.live_pk_sessions set state='cancelled',reason=why,closed_at=clock_timestamp(),revision=revision+1,
 result=jsonb_build_object('version',1,'pk_id',p,'outcome','cancelled','reason',why,'winner',null,'finished_at',clock_timestamp())
 where id=p and mode='team2v2' and result is null;
 if found then delete from famo_private.live_pk_reservations where pk_id=p;end if;
end$$;
create function famo_private.live_pk_team_revise(p uuid) returns void language plpgsql security definer set search_path='' as $$
declare v bigint;begin
 update famo_private.live_pk_sessions set revision=revision+1 where id=p and mode='team2v2' and result is null returning revision into v;
 update famo_private.live_pk_team_slots set invitation_id=gen_random_uuid(),invitation_revision=v where pk_id=p and status='pending';
end$$;
create function famo_private.live_pk_team_advance(p uuid) returns void language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions;x record;y record;changed boolean=false;begin
 perform pg_advisory_xact_lock(7220922,1);
 select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;
 if not found or s.result is not null then return;end if;
 if s.setup_until<=clock_timestamp() or not famo_private.live_pk_team_enabled(s.invited_by) then perform famo_private.live_pk_team_cancel(p,'assembly_expired');return;end if;
 for x in select q.*,b.state from famo_private.live_pk_team_slots q join famo_private.broadcasts b on b.id=q.broadcast_id where q.pk_id=p and q.status='accepted' loop
  if x.state='ended' or not famo_private.live_pk_team_enabled(x.host_id) or not famo_private.broadcast_allowed(x.host_id,(select b from famo_private.broadcasts b where id=x.broadcast_id)) then
   perform famo_private.live_pk_team_cancel(p,'access_revoked');return;
  end if;
  for y in select broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending') loop
   if not coalesce(famo_private.broadcast_allowed(x.host_id,(select b from famo_private.broadcasts b where id=y.broadcast_id)),false) then perform famo_private.live_pk_team_cancel(p,'access_revoked');return;end if;
  end loop;
 end loop;
 update famo_private.live_pk_team_slots set status='expired' where pk_id=p and status='pending' and expires_at<=clock_timestamp();
 if found then perform famo_private.live_pk_team_revise(p);end if;
end$$;
alter function famo_private.live_pk_advance(uuid) rename to live_pk_team_base_advance;
create function famo_private.live_pk_advance(p uuid) returns void language plpgsql security definer set search_path='' as $$begin
 if exists(select 1 from famo_private.live_pk_sessions where id=p and mode='team2v2') then perform famo_private.live_pk_team_advance(p);
 else perform famo_private.live_pk_team_base_advance(p);end if;
end$$;
create or replace function famo_private.broadcast_pk_guests_restricted(bid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.live_pk_reservations r join famo_private.live_pk_sessions p on p.id=r.pk_id where r.broadcast_id=bid and p.result is null
 and (p.mode='1v1' and p.state in('setup','countdown','battle') or p.mode='team2v2' and p.state in('assembling','assembled')));
$$;
create function famo_private.live_pk_team_snapshot(a uuid,bid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare ids uuid[];begin
 select array_agg(distinct q.pk_id) into ids from famo_private.live_pk_team_slots q join famo_private.live_pk_sessions s on s.id=q.pk_id
 where q.host_id=a and q.broadcast_id=bid and q.status in('pending','accepted') and s.result is null;
 return jsonb_build_object('server_time',clock_timestamp(),'enabled',famo_private.live_pk_team_enabled(a),'assemblies',coalesce((select jsonb_agg(to_jsonb(s)||jsonb_build_object('slots',
 (select jsonb_agg(to_jsonb(q)||jsonb_build_object('name',h.name,'avatar_url',h.avatar_url,'level',coalesce(w.level,0),
 'viewer_count',(select count(*) from famo_private.broadcast_members m where m.broadcast_id=q.broadcast_id and m.admitted and m.role='viewer')) order by q.slot)
 from famo_private.live_pk_team_slots q left join public.profiles h on h.id=q.host_id left join public.wallets w on w.user_id=q.host_id where q.pk_id=s.id)) order by s.created_at)
 from famo_private.live_pk_sessions s where s.id=any(ids)),'[]'::jsonb));
end$$;
create function famo_private.live_pk_team_command(a uuid,action text,body jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare bid uuid=(body->>'broadcastId')::uuid;p uuid=(body->>'pkId')::uuid;req uuid=(body->>'requestId')::uuid;
 b famo_private.broadcasts;s famo_private.live_pk_sessions;q famo_private.live_pk_team_slots;prior famo_private.live_pk_commands;
 target uuid;slotname text=body->>'slot';x record;y record;answer jsonb;
begin
 if not famo_private.live_pk_team_enabled(a) then raise exception 'pk_unavailable';end if;
 perform pg_advisory_xact_lock(7220922,1);
 perform famo_private.live_pk_expire();
 select * into b from famo_private.broadcasts where id=bid;
 if b.host_id is distinct from a or not famo_private.broadcast_allowed(a,b) then raise exception 'pk_host_required';end if;
 if action='team_read' then return famo_private.live_pk_team_snapshot(a,bid);end if;
 if not coalesce(famo_private.live_pk_team_eligible(a,bid),false) and action<>'team_cancel' then raise exception 'pk_host_unavailable';end if;
 if action='team_discover' then
  if p is not null and not exists(select 1 from famo_private.live_pk_sessions where id=p and mode='team2v2' and invited_by=a and state='assembling' and result is null) then raise exception 'pk_unavailable';end if;
  return jsonb_build_object('candidates',coalesce((select jsonb_agg(to_jsonb(z)) from (select r.id broadcast_id,r.host_id,h.name,h.avatar_url,coalesce(w.level,0) level,
   (select count(*) from famo_private.broadcast_members m where m.broadcast_id=r.id and m.admitted and m.role='viewer') viewer_count
   from famo_private.broadcasts r join public.profiles h on h.id=r.host_id left join public.wallets w on w.user_id=r.host_id
   where r.host_id<>a and famo_private.live_pk_team_eligible(a,r.id) and famo_private.live_pk_team_eligible(r.host_id,bid)
   and not exists(select 1 from famo_private.live_pk_reservations rr join famo_private.broadcasts rb on rb.id=rr.broadcast_id where rb.host_id=r.host_id)
   and not exists(select 1 from famo_private.live_pk_team_slots t where t.pk_id=p and t.host_id=r.host_id and t.status in('pending','accepted'))
   and not exists(select 1 from famo_private.live_pk_team_slots t where t.pk_id=p and t.status in('pending','accepted') and
    (not coalesce(famo_private.live_pk_team_eligible(t.host_id,r.id),false) or not coalesce(famo_private.live_pk_team_eligible(r.host_id,t.broadcast_id),false)))
   order by r.started_at desc limit 30)z),'[]'::jsonb));
 end if;
 if req is null then raise exception 'pk_request_required';end if;
 select * into prior from famo_private.live_pk_commands where actor_id=a and request_id=req;
 if found then if prior.command<>action or prior.payload<>body then raise exception 'pk_request_conflict';end if;return prior.response;end if;
 if action='team_create' then
  if exists(select 1 from famo_private.live_pk_reservations r join famo_private.broadcasts rb on rb.id=r.broadcast_id where rb.host_id=a) then raise exception 'pk_reserved';end if;
  insert into famo_private.live_pk_sessions(state,mode,invited_by,duration_seconds,setup_until) values('assembling','team2v2',a,60,clock_timestamp()+interval '5 minutes') returning id into p;
  insert into famo_private.live_pk_team_slots(pk_id,slot) values(p,'A1'),(p,'A2'),(p,'B1'),(p,'B2');
  update famo_private.live_pk_team_slots set host_id=a,broadcast_id=bid,status='accepted',accepted_at=clock_timestamp() where pk_id=p and slot='A1';
  insert into famo_private.live_pk_reservations values(bid,p);
 else
  select * into s from famo_private.live_pk_sessions where id=p and mode='team2v2' for update;
  if not found or s.result is not null then raise exception 'pk_closed';end if;
  if (body->>'revision')::bigint is distinct from s.revision then raise exception 'pk_changed';end if;
  if action='team_cancel' then
   if not exists(select 1 from famo_private.live_pk_team_slots where pk_id=p and broadcast_id=bid and host_id=a and status='accepted') then raise exception 'pk_unavailable';end if;
   perform famo_private.live_pk_team_cancel(p,'cancel');
  elsif action='team_invite' then
   if s.state<>'assembling' or s.invited_by<>a or slotname not in('A2','B1','B2') then raise exception 'pk_invalid';end if;
   select * into q from famo_private.live_pk_team_slots where pk_id=p and slot=slotname;
   if q.status not in('empty','declined','expired') then raise exception 'pk_slot_occupied';end if;
   target=(body->>'rivalId')::uuid;
   if target=bid or not coalesce(famo_private.live_pk_team_eligible(a,target),false) then raise exception 'pk_rival_unavailable';end if;
   for x in select host_id,broadcast_id from famo_private.live_pk_team_slots where pk_id=p and status in('accepted','pending') loop
    if x.broadcast_id=target or x.host_id=(select host_id from famo_private.broadcasts where id=target) or not coalesce(famo_private.live_pk_team_eligible(x.host_id,target),false)
    or not coalesce(famo_private.live_pk_team_eligible((select host_id from famo_private.broadcasts where id=target),x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
   end loop;
   if exists(select 1 from famo_private.live_pk_reservations rr join famo_private.broadcasts rb on rb.id=rr.broadcast_id where rb.host_id=(select host_id from famo_private.broadcasts where id=target)) then raise exception 'pk_reserved';end if;
   update famo_private.live_pk_team_slots set host_id=(select host_id from famo_private.broadcasts where id=target),broadcast_id=target,status='pending',expires_at=clock_timestamp()+interval '60 seconds',accepted_at=null where pk_id=p and slot=slotname;
   perform famo_private.live_pk_team_revise(p);
  elsif action in('team_accept','team_decline') then
   select * into q from famo_private.live_pk_team_slots where pk_id=p and slot=slotname and invitation_id=(body->>'invitationId')::uuid;
   if s.state<>'assembling' or q.host_id is distinct from a or q.broadcast_id is distinct from bid or q.status<>'pending' or q.invitation_revision<>s.revision or q.expires_at<=clock_timestamp() then raise exception 'pk_invitation_changed';end if;
   if action='team_accept' then
    for x in select * from famo_private.live_pk_team_slots where pk_id=p and status in('pending','accepted') loop
     perform famo_private.broadcast_require_solo(x.broadcast_id);
     for y in select host_id from famo_private.live_pk_team_slots where pk_id=p and status in('pending','accepted') loop
      if not coalesce(famo_private.live_pk_team_eligible(y.host_id,x.broadcast_id),false) then raise exception 'pk_rival_unavailable';end if;
     end loop;
    end loop;
    insert into famo_private.live_pk_reservations values(bid,p);
    update famo_private.live_pk_team_slots set status='accepted',accepted_at=clock_timestamp() where pk_id=p and slot=slotname;
   else update famo_private.live_pk_team_slots set status='declined' where pk_id=p and slot=slotname;end if;
   perform famo_private.live_pk_team_revise(p);
   if (select count(*) from famo_private.live_pk_team_slots where pk_id=p and status='accepted')=4 then update famo_private.live_pk_sessions set state='assembled' where id=p;end if;
  else raise exception 'pk_invalid';end if;
 end if;
 answer=famo_private.live_pk_team_snapshot(a,bid);
 insert into famo_private.live_pk_commands(actor_id,request_id,command,payload,response) values(a,req,action,body,answer);
 return answer;
end$$;
alter function public.live_pk_gateway(uuid,text,jsonb) rename to live_pk_team_base_gateway;
alter function public.live_pk_team_base_gateway(uuid,text,jsonb) set schema famo_private;
create function public.live_pk_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$begin
 if p_action in('team_read','team_discover','team_create','team_invite','team_accept','team_decline','team_cancel') then
  if jsonb_typeof(p_body)<>'object' or length(p_body::text)>4096 then raise exception 'pk_invalid';end if;
  return famo_private.live_pk_team_command(p_actor,p_action,p_body);
 end if;
 return famo_private.live_pk_team_base_gateway(p_actor,p_action,p_body);
end$$;
-- No new client/helper grants; same authenticated Edge gateway remains authority.
do $$declare f record;begin for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where
 (n.nspname='famo_private' and p.proname like 'live_pk_team_%') or (n.nspname='famo_private' and p.proname in('live_pk_reservation_actor_fence','live_pk_advance','broadcast_pk_guests_restricted')) loop
 execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);end loop;end$$;
revoke all on function public.live_pk_gateway(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.live_pk_gateway(uuid,text,jsonb) to service_role;
-- This flag never bypasses the existing account-specific QA eligibility check.
update famo_private.live_pk_config set team_assembly_enabled=true where singleton;
commit;
