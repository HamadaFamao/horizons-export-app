begin;
set local lock_timeout='5s';
create or replace function famo_private.live_pk_advance(p uuid) returns void language plpgsql security definer set search_path='' as $$
declare s famo_private.live_pk_sessions;b record; t timestamptz=clock_timestamp();lost boolean=false;
begin
 perform pg_advisory_xact_lock(7220922,1);
 perform 1 from famo_private.broadcasts where id in(select broadcast_id from famo_private.live_pk_sides where pk_id=p) order by id for update;
 select * into s from famo_private.live_pk_sessions where id=p for update;
 if not found or s.result is not null then return;end if;
 if exists(select 1 from famo_private.live_pk_sides q join famo_private.broadcasts closed_b on closed_b.id=q.broadcast_id where q.pk_id=p and closed_b.state='ended' and (s.ends_at is null or coalesce(closed_b.ended_at,t)<s.ends_at)) then
 perform famo_private.live_pk_finish(p,'cancelled','broadcast_closed');return;end if;
 -- Transient absence does not end the round or extend its fixed deadline.
 if s.ends_at is not null and s.ends_at<=t then perform famo_private.live_pk_finish(p,'result','time');return;end if;
 for b in select x.*,q.side,q.unavailable_since from famo_private.live_pk_sides q join famo_private.broadcasts x on x.id=q.broadcast_id where q.pk_id=p loop
  if b.state='ended' then perform famo_private.live_pk_finish(p,'cancelled','broadcast_closed');return;end if;
  if not famo_private.live_pk_access(b.host_id,p,false) then perform famo_private.live_pk_finish(p,'cancelled','access_revoked');return;end if;
  if not b.host_connected or b.host_away or b.observed_at is null or b.observed_at<t-interval '30 seconds' then
   lost=true;
   update famo_private.live_pk_sides set unavailable_since=coalesce(unavailable_since,t),ready=false where pk_id=p and side=b.side;
  else update famo_private.live_pk_sides set unavailable_since=null where pk_id=p and side=b.side;end if;
 end loop;
 if not (select enabled from famo_private.live_pk_config where singleton) then perform famo_private.live_pk_finish(p,'cancelled','disabled');return;end if;
 if s.state='invited' and (s.invite_until<=t or exists(select 1 from famo_private.live_pk_sides q left join famo_private.live_pk_preferences pr on pr.host_id=q.host_id where q.pk_id=p and not coalesce(pr.accept_challenges,false))) then
 perform famo_private.live_pk_finish(p,'cancelled','invitation_expired');return;end if;
 if s.state in('setup','countdown') and s.setup_until<=t then perform famo_private.live_pk_finish(p,'cancelled','setup_expired');return;end if;
 if s.state='countdown' and lost and t<s.starts_at then
 update famo_private.live_pk_sessions set state='setup',starts_at=null,ends_at=null,revision=revision+1 where id=p;
 update famo_private.live_pk_sides set ready=false where pk_id=p;
 elsif s.state='countdown' and t>=s.starts_at then update famo_private.live_pk_sessions set state='battle',revision=revision+1 where id=p;end if;
end$$;

commit;
