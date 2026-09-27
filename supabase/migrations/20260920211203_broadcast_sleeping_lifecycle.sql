begin;
set local lock_timeout='5s';
-- Confirmed Sleeping survives transport disconnect. All durations remain unchanged.
create or replace function famo_private.broadcast_navigation_expire() returns void language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts; m famo_private.broadcast_members;
begin
 for b in select * from famo_private.broadcasts where state in ('live','reconnecting') and not host_away and host_navigation_until<=clock_timestamp() for update loop
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=b.host_id;
  insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
  update famo_private.broadcast_members set media_suspended=true,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=b.host_id;
  update famo_private.broadcasts set host_navigation_until=null,host_navigation_request=null,state='live',disconnect_deadline=null,host_away=true,away_started_at=clock_timestamp(),away_deadline=clock_timestamp()+make_interval(secs=>cfg.away_max_seconds),away_returned_at=null,host_connected=false,lease_id=null,lease_until=null from famo_private.broadcast_config cfg where id=b.id;
  insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,b.host_id,'navigation_timeout',jsonb_build_object('media_revoked',true));
 end loop;
end $$;
revoke all on function famo_private.broadcast_navigation_expire() from public,anon,authenticated,service_role;
create or replace function famo_private.broadcast_expire() returns void
language plpgsql set search_path='' as $$
declare b record;
begin
 perform famo_private.broadcast_navigation_expire();
 for b in select id,state,host_away from famo_private.broadcasts where state<>'ended' and (
 (host_away and away_deadline<=clock_timestamp()) or
 (not host_away and host_navigation_until is null and state='reconnecting' and disconnect_deadline<=clock_timestamp()) or
 (state='preparing' and created_at<clock_timestamp()-interval '30 minutes')) for update skip locked loop
 perform famo_private.broadcast_end(b.id,case when b.host_away then 'away_timeout' when b.state='preparing' then 'preparation_expired' else 'host_timeout' end);
 end loop;
end $$;
commit;
