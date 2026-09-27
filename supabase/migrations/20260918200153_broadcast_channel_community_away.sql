-- Additive Channel community and bounded intentional Away. No economy mutations.
alter table famo_private.broadcast_config add column away_max_seconds integer not null default 900 check(away_max_seconds between 60 and 86400),
 add column ban_duration_presets integer[] not null default array[3600,86400,604800,2592000];
alter table famo_private.broadcasts add column host_away boolean not null default false,
 add column away_started_at timestamptz,add column away_deadline timestamptz,add column away_returned_at timestamptz;
alter table famo_private.broadcast_members add column media_suspended boolean not null default false;
create table famo_private.broadcast_channel_follows(channel_id uuid references famo_private.broadcast_channels(id),user_id uuid references public.profiles(id),created_at timestamptz not null default now(),primary key(channel_id,user_id));
create table famo_private.broadcast_channel_bans(
 id uuid primary key default gen_random_uuid(),channel_id uuid not null references famo_private.broadcast_channels(id),user_id uuid not null references public.profiles(id),
 session_id uuid references famo_private.broadcasts(id),actor_id uuid not null references public.profiles(id),created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz,reason text not null default '' check(length(reason)<=300),revoked_at timestamptz,revoked_by uuid references public.profiles(id));
create index channel_ban_access on famo_private.broadcast_channel_bans(channel_id,user_id) where revoked_at is null;
alter table famo_private.broadcast_bans add column revoked_at timestamptz;
insert into famo_private.broadcast_channel_bans(channel_id,user_id,session_id,actor_id,created_at,reason)
 select b.channel_id,x.user_id,x.broadcast_id,coalesce(x.actor_id,b.host_id),x.created_at,'Legacy session ban'
 from famo_private.broadcast_bans x join famo_private.broadcasts b on b.id=x.broadcast_id where b.channel_id is not null;
create table famo_private.broadcast_channel_audit(id bigint generated always as identity primary key,channel_id uuid not null references famo_private.broadcast_channels(id),session_id uuid references famo_private.broadcasts(id),actor_id uuid references public.profiles(id),target_id uuid references public.profiles(id),action text not null,details jsonb not null default '{}',created_at timestamptz not null default clock_timestamp());
create index channel_audit_session_action on famo_private.broadcast_channel_audit(session_id,action,created_at);
create index channel_follows_user on famo_private.broadcast_channel_follows(user_id,channel_id);
create index channel_favorites_user on famo_private.broadcast_channel_favorites(user_id,channel_id);
do $$declare t text;begin foreach t in array array['broadcast_channel_follows','broadcast_channel_bans','broadcast_channel_audit'] loop
 execute format('alter table famo_private.%I enable row level security',t);execute format('revoke all on famo_private.%I from public,anon,authenticated,service_role',t);end loop;end$$;
create function famo_private.channel_banned(a uuid,cid uuid,bid uuid default null) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from famo_private.broadcast_channel_bans x where x.channel_id=cid and x.user_id=a and x.revoked_at is null and (x.expires_at is null or x.expires_at>now())
 and (x.session_id is null or x.session_id=bid and exists(select 1 from famo_private.broadcasts b where b.id=bid and b.state<>'ended')));
$$;
revoke all on function famo_private.channel_banned(uuid,uuid,uuid) from public,anon,authenticated,service_role;
do $$declare d text;begin
 d=pg_get_functiondef('famo_private.broadcast_allowed(uuid,famo_private.broadcasts)'::regprocedure);
 if strpos(d,'and famo_private.collaboration_allowed(a,b.host_id)')=0 then raise exception 'Authorization baseline mismatch';end if;
 d=replace(d,'and famo_private.collaboration_allowed(a,b.host_id)','and famo_private.collaboration_allowed(a,b.host_id) and not famo_private.channel_banned(a,b.channel_id,b.id)');execute d;
 d=replace(d,'where broadcast_id=b.id and user_id=a)','where broadcast_id=b.id and user_id=a and revoked_at is null)');execute d;
 d=pg_get_functiondef('famo_private.channel_allowed(uuid,famo_private.broadcast_channels)'::regprocedure);
 d=replace(d,'and famo_private.collaboration_allowed(a,c.owner_id)','and famo_private.collaboration_allowed(a,c.owner_id) and not famo_private.channel_banned(a,c.id,(select id from famo_private.broadcasts where channel_id=c.id and state<>''ended'' limit 1))');execute d;
end$$;

-- Signed intentional Away is a non-renewing server lease, bounded even if the OS
-- kills the app/socket. Missing network alone never creates or extends this lease.
create or replace function famo_private.broadcast_expire() returns void language plpgsql set search_path='' as $$
declare b record;begin
 for b in select id,state,host_away from famo_private.broadcasts where state<>'ended' and (
 (host_away and away_deadline<=clock_timestamp()) or
 (not host_away and state='reconnecting' and disconnect_deadline<=clock_timestamp()) or
 (state='preparing' and created_at<clock_timestamp()-interval '30 minutes')) for update skip locked loop
 perform famo_private.broadcast_end(b.id,case when b.host_away then 'away_timeout' when b.state='preparing' then 'preparation_expired' else 'host_timeout' end);
 end loop;end$$;
do $$declare d text;begin
 d=pg_get_functiondef('famo_private.broadcast_worker(text,jsonb)'::regprocedure);
 if strpos(d,'''micBlocked'',m.mic_blocked')=0 then raise exception 'Worker baseline mismatch';end if;
 d=replace(d,'''micBlocked'',m.mic_blocked','''micBlocked'',m.mic_blocked,''mediaSuspended'',m.media_suspended');
 d=replace(d,'elsif b.state=''live'' and not host_connected_value then','elsif b.state=''live'' and not b.host_away and not host_connected_value then');
 d=replace(d,'if not host_connected_value and b.main_stage_user_id is not null then',$p$
 if host_media and not b.host_away and b.away_returned_at is not null and not exists(
  select 1 from famo_private.broadcast_channel_audit where session_id=b.id and action='media_resumed' and created_at>=b.away_returned_at) then
  insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details)
   values(b.channel_id,b.id,b.host_id,'media_resumed',jsonb_build_object('returned_at',b.away_returned_at,'source','trusted_media_observation'));
 end if;
 if not host_connected_value and b.main_stage_user_id is not null then$p$);
 execute d;
 d=pg_get_functiondef('famo_private.broadcast_end(uuid,text)'::regprocedure);
 d=replace(d,'update famo_private.broadcasts set state=''ended''',$p$insert into famo_private.broadcast_channel_audit(channel_id,session_id,action,details)
 select b.channel_id,b.id,'session_ended',jsonb_build_object('reason',p_reason,'away_started_at',b.away_started_at) where b.channel_id is not null;
 update famo_private.broadcasts set host_away=false,state='ended'$p$);execute d;
 d=pg_get_functiondef('famo_private.broadcast_session_api(uuid,text,jsonb)'::regprocedure);
 d=replace(d,'if not b.host_connected or','if b.host_away or not b.host_connected or');execute d;
end$$;

alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_channel_base_api;
revoke all on function famo_private.broadcast_channel_base_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_private.broadcast_channels;b famo_private.broadcasts;m famo_private.broadcast_members;t famo_private.broadcast_members;
 result jsonb;target uuid;is_owner boolean;is_mod boolean;expiry timestamptz;duration int;banid uuid;entry record;old_identity text;
begin
 if p_actor is null then raise exception 'broadcast_unavailable';end if;
 if not famo_private.broadcast_qa_allowed(p_actor) then
  if p_action in ('channel_collections','channel_follow','channel_bans','channel_ban','channel_unban','host_away','host_return','guest_suspend') then raise exception 'broadcast_unavailable';end if;
  return famo_private.broadcast_channel_base_api(p_actor,p_action,p_body);
 end if;
 perform famo_private.broadcast_expire();
 if p_action='audience_ban' then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
  if b.channel_id is not null then
   perform famo_private.broadcast_api(p_actor,'channel_ban',p_body||jsonb_build_object('channelId',b.channel_id,'scope','session'));
   return famo_private.broadcast_state(p_actor,b.id);
  end if;
 end if;
 if p_action='channel_collections' then
  return jsonb_build_object('channels',(select coalesce(jsonb_agg(famo_private.broadcast_api(p_actor,'channel_read',jsonb_build_object('channelId',ch.id))->'channel'),'[]')
  from famo_private.broadcast_channels ch where famo_private.channel_allowed(p_actor,ch) and
  (exists(select 1 from famo_private.broadcast_channel_follows where channel_id=ch.id and user_id=p_actor) or exists(select 1 from famo_private.broadcast_channel_favorites where channel_id=ch.id and user_id=p_actor))));
 end if;
 if p_action in ('host_away','host_return','guest_suspend') then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
  if b.state='ended' then raise exception 'broadcast_ended';end if;
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if not coalesce(m.admitted,false) or p_body->>'identity' is distinct from m.identity then raise exception 'broadcast_changed';end if;
  if p_action='guest_suspend' then
   if m.role='guest' then return famo_private.broadcast_channel_base_api(p_actor,'guest_leave',p_body);end if;
   return famo_private.broadcast_state(p_actor,b.id);
  end if;
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if b.host_away=(p_action='host_away') then return famo_private.broadcast_state(p_actor,b.id);end if;
  old_identity=m.identity;
  insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(old_identity));
  update famo_private.broadcast_members set media_suspended=(p_action='host_away'),identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=p_actor;
  if p_action='host_away' then
   update famo_private.broadcasts set host_away=true,away_started_at=clock_timestamp(),away_deadline=clock_timestamp()+make_interval(secs=>cfg.away_max_seconds),away_returned_at=null,
    state='live',disconnect_deadline=null,main_stage_user_id=null,host_connected=false,lease_id=null,lease_until=null from famo_private.broadcast_config cfg where id=b.id;
  else
   update famo_private.broadcasts set host_away=false,away_returned_at=clock_timestamp(),state='live',disconnect_deadline=null,lease_id=null,lease_until=null where id=b.id;
  end if;
  insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,p_actor,p_action,jsonb_build_object('identity_rotated',true));
  return famo_private.broadcast_state(p_actor,b.id);
 end if;
 if p_action in ('channel_follow','channel_bans','channel_ban','channel_unban') then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'channelId')::uuid;
  if not found or not famo_private.channel_allowed(p_actor,c) then raise exception 'broadcast_unavailable';end if;
  if p_action='channel_follow' then
   if coalesce((p_body->>'enabled')::boolean,false) then insert into famo_private.broadcast_channel_follows(channel_id,user_id) values(c.id,p_actor) on conflict do nothing;
   else delete from famo_private.broadcast_channel_follows where channel_id=c.id and user_id=p_actor;end if;
   return famo_private.broadcast_api(p_actor,'channel_read',p_body);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(c.owner_id::text,908));
  select * into b from famo_private.broadcasts where channel_id=c.id and state<>'ended' for update;
  is_owner=p_actor=c.owner_id;
  is_mod=not is_owner and b.id is not null and (p_body->>'broadcastId')::uuid=b.id and famo_private.broadcast_allowed(p_actor,b)
   and exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor and admitted and moderator and joined_at is not null);
  if not is_owner and not coalesce(is_mod,false) then raise exception 'broadcast_host_required';end if;
  if p_action='channel_bans' then
   return jsonb_build_object('presets',(select to_jsonb(ban_duration_presets) from famo_private.broadcast_config),'bans',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') from
    (select cb.*,p.name,p.avatar_url,actor.name banned_by,case when cb.revoked_at is not null then 'revoked' when cb.expires_at<=now() or cb.session_id is not null and exists(select 1 from famo_private.broadcasts where id=cb.session_id and state='ended') then 'expired' else 'active' end status
     from famo_private.broadcast_channel_bans cb join public.profiles p on p.id=cb.user_id join public.profiles actor on actor.id=cb.actor_id where cb.channel_id=c.id order by cb.created_at desc limit 200)x));
  end if;
  if p_action='channel_unban' then
   select * into entry from famo_private.broadcast_channel_bans where id=(p_body->>'banId')::uuid and channel_id=c.id for update;
   if not found then raise exception 'broadcast_invalid';end if;target=entry.user_id;
  else target=(p_body->>'userId')::uuid;end if;
  if target is null or target=c.owner_id or target=p_actor or not exists(select 1 from public.profiles where id=target) then raise exception 'broadcast_invalid';end if;
  if not is_owner and (target=any(c.moderator_ids) or exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and user_id=target and moderator)) then raise exception 'broadcast_host_required';end if;
  if p_action='channel_unban' then
   if entry.revoked_at is null then
    update famo_private.broadcast_channel_bans set revoked_at=clock_timestamp(),revoked_by=p_actor where id=entry.id;
    update famo_private.broadcast_bans set revoked_at=clock_timestamp() where broadcast_id=entry.session_id and user_id=target and revoked_at is null;
    insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,target_id,action,details) values(c.id,b.id,p_actor,target,'unban',jsonb_build_object('banId',entry.id));
   end if;
  else
   if length(coalesce(p_body->>'reason',''))>300 then raise exception 'broadcast_invalid';end if;
   if p_body->>'scope' not in ('session','timed','permanent') or p_body->>'scope' is null then raise exception 'broadcast_invalid';end if;
   if p_body->>'scope'='session' and b.id is null then raise exception 'broadcast_ended';end if;
   if p_body->>'scope'='timed' then
    duration=(p_body->>'durationSeconds')::int;
    if duration is null or not duration=any((select ban_duration_presets from famo_private.broadcast_config)::integer[]) then raise exception 'broadcast_invalid';end if;
    expiry=clock_timestamp()+make_interval(secs=>duration);
   end if;
   update famo_private.broadcast_channel_bans set revoked_at=clock_timestamp(),revoked_by=p_actor where channel_id=c.id and user_id=target and revoked_at is null;
   insert into famo_private.broadcast_channel_bans(channel_id,user_id,session_id,actor_id,expires_at,reason)
    values(c.id,target,case when p_body->>'scope'='session' then b.id end,p_actor,expiry,coalesce(p_body->>'reason','')) returning id into banid;
   if b.id is not null then
    select * into t from famo_private.broadcast_members where broadcast_id=b.id and user_id=target;
    if t.user_id is not null then
     insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(t.identity));
     update famo_private.broadcast_members set admitted=false,joined_at=null,moderator=false,role='viewer',seat=null,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=target;
     update famo_private.broadcast_presence set connected=false where broadcast_id=b.id and user_id=target;
     update famo_private.broadcasts set main_stage_user_id=case when main_stage_user_id=target then null else main_stage_user_id end,lease_id=null,lease_until=null where id=b.id;
     update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=target and status='pending';
    end if;
   end if;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,target_id,action,details) values(c.id,b.id,p_actor,target,'ban',jsonb_build_object('banId',banid,'scope',p_body->>'scope','expires',expiry,'reason',p_body->>'reason'));
  end if;
  return jsonb_build_object('moderationSaved',true);
 end if;
 result=famo_private.broadcast_channel_base_api(p_actor,p_action,p_body);
 if result ? 'channel' then
  result=jsonb_set(result,'{channel}',(result->'channel')||jsonb_build_object('following',exists(select 1 from famo_private.broadcast_channel_follows where channel_id=(result#>>'{channel,id}')::uuid and user_id=p_actor)));
 end if;
 return result;
end$$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
create or replace function public.broadcast_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language sql set search_path='' as $$select famo_private.broadcast_api(p_actor,p_action,p_body);$$;
-- Away is a lifecycle change; heartbeat/observation updates remain signal-free.
create trigger channel_away_signal after update of host_away on famo_private.broadcasts for each row when(old.host_away is distinct from new.host_away) execute function famo_private.channel_signal();
comment on column famo_private.broadcast_config.away_max_seconds is 'Single trusted configurable maximum intentional Away lease. Default 900 seconds; never refreshed by a heartbeat. Does not replace unexpected-disconnect recovery.';
