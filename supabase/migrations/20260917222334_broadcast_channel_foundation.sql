-- Additive Channel and Stage foundation. Private access remains per Session.
-- Apply only as the reviewed full Backend package, before Cloud verification.
alter table famo_private.broadcasts
 add column stage_layout text not null default 'duo' check(stage_layout in ('solo','duo','split','overlay','trio','grid')),
 add column stage_order uuid[] not null default '{}' check(cardinality(stage_order)<=5);

do $migration$
declare d text;n text;
begin
 d=pg_get_functiondef('famo_private.broadcast_state(uuid,uuid)'::regprocedure);
 n='m.role=''viewer'' and m.joined_at is not null';
 if strpos(d,n)=0 then raise exception 'Unexpected Joined count baseline';end if;
 d=replace(d,n,'m.role in (''viewer'',''guest'') and m.joined_at is not null');
 execute d;
 d=pg_get_functiondef('famo_private.broadcast_session_api(uuid,text,jsonb)'::regprocedure);
 n='elsif p_action in (''stage_delegate'',''stage_reclaim'') then';
 if strpos(d,n)=0 then raise exception 'Unexpected Stage baseline';end if;
 d=replace(d,n,$patch$
 elsif p_action='stage_layout' then
 if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
 if not b.host_connected or b.state<>'live' or b.observed_at<clock_timestamp()-interval '15 seconds' then raise exception 'broadcast_host_disconnected';end if;
 if coalesce(p_body->>'layout','') not in ('solo','duo','split','overlay','trio','grid')
  or jsonb_typeof(coalesce(p_body->'order','null'))<>'array' then raise exception 'broadcast_invalid';end if;
 if jsonb_array_length(p_body->'order')>5 then raise exception 'broadcast_invalid';end if;
 if (select count(*)<>count(distinct value) from jsonb_array_elements_text(p_body->'order'))
  or exists(select 1 from jsonb_array_elements_text(p_body->'order') x where not exists(
   select 1 from famo_private.broadcast_members mm where mm.broadcast_id=b.id and mm.user_id=x.value::uuid and mm.admitted and mm.role in ('host','guest'))) then raise exception 'broadcast_invalid';end if;
 update famo_private.broadcasts set stage_layout=p_body->>'layout',stage_order=array(select value::uuid from jsonb_array_elements_text(p_body->'order')) where id=b.id;
 elsif p_action in ('stage_delegate','stage_reclaim') then
 $patch$);
 execute d;
end$migration$;

-- Stable owner identity; previous saved setup rows already are the same Channel.
create index broadcast_channel_sessions on famo_private.broadcasts(channel_id,created_at desc);
create table famo_private.broadcast_channel_favorites(
 channel_id uuid not null references famo_private.broadcast_channels(id),
 user_id uuid not null references public.profiles(id),created_at timestamptz not null default now(),
 primary key(channel_id,user_id));
alter table famo_private.broadcast_channel_favorites enable row level security;
revoke all on famo_private.broadcast_channel_favorites from public,anon,authenticated,service_role;
-- Metadata authorization never grants a Session token. Private grants stay per Session.
create function famo_private.channel_allowed(a uuid,c famo_private.broadcast_channels) returns boolean
language sql stable set search_path='' as $$
 select famo_private.broadcast_qa_allowed(a) and famo_private.broadcast_qa_allowed(c.owner_id)
 and famo_private.collaboration_allowed(a,c.owner_id)
 and (a=c.owner_id or c.visibility in ('public','unlisted') or exists(
 select 1 from famo_private.broadcasts b where b.channel_id=c.id and b.state<>'ended' and famo_private.broadcast_allowed(a,b)));
$$;
revoke all on function famo_private.channel_allowed(uuid,famo_private.broadcast_channels) from public,anon,authenticated,service_role;
create table public.broadcast_channel_signals(channel_id uuid primary key references famo_private.broadcast_channels(id),revision uuid not null default gen_random_uuid());
alter table public.broadcast_channel_signals enable row level security;
revoke all on public.broadcast_channel_signals from public,anon,authenticated;
grant select on public.broadcast_channel_signals to authenticated;
create function famo_private.channel_signal_allowed(cid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from famo_private.broadcast_channels c where c.id=cid and famo_private.channel_allowed(auth.uid(),c));
$$;
revoke all on function famo_private.channel_signal_allowed(uuid) from public,anon;
grant execute on function famo_private.channel_signal_allowed(uuid) to authenticated;
create policy channel_signal_read on public.broadcast_channel_signals for select to authenticated using(famo_private.channel_signal_allowed(channel_id));
alter publication supabase_realtime add table public.broadcast_channel_signals;
create function famo_private.channel_signal() returns trigger language plpgsql security definer set search_path='' as $$
declare cid uuid;
begin
 if tg_table_name='broadcast_channels' then cid=new.id;
 elsif tg_table_name='broadcast_access' then select channel_id into cid from famo_private.broadcasts where id=new.broadcast_id;
 else cid=new.channel_id;
 end if;
 if cid is not null then insert into public.broadcast_channel_signals(channel_id) values(cid) on conflict(channel_id) do update set revision=gen_random_uuid();end if;
 return new;
end$$;
revoke all on function famo_private.channel_signal() from public,anon,authenticated,service_role;
create trigger channel_metadata_signal after insert or update on famo_private.broadcast_channels for each row execute function famo_private.channel_signal();
-- No presence/heartbeat/lease updates: only lifecycle edges invalidate Channel readers.
create trigger channel_session_created after insert on famo_private.broadcasts for each row execute function famo_private.channel_signal();
create trigger channel_session_signal after update of state on famo_private.broadcasts for each row when(old.state is distinct from new.state) execute function famo_private.channel_signal();
create trigger channel_access_signal after insert or update on famo_private.broadcast_access for each row execute function famo_private.channel_signal();
insert into public.broadcast_channel_signals(channel_id) select id from famo_private.broadcast_channels;

alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_setup_api;
revoke all on function famo_private.broadcast_setup_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c famo_private.broadcast_channels;b famo_private.broadcasts;result jsonb;target uuid;enabled boolean;
begin
 if p_action in ('live_resolve','live_summary') then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'broadcastId')::uuid;
  if c.id is not null then
   if not famo_private.channel_allowed(p_actor,c) then raise exception 'broadcast_unavailable';end if;
   return famo_private.broadcast_api(p_actor,'channel_read',jsonb_build_object('channelId',c.id));
  end if;
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
  if not found or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
  select * into c from famo_private.broadcast_channels where id=b.channel_id;
  if c.id is not null and famo_private.channel_allowed(p_actor,c) then return famo_private.broadcast_api(p_actor,'channel_read',jsonb_build_object('channelId',c.id));end if;
  return jsonb_build_object('legacy',true,'broadcastId',b.id,'title',b.title,'state',b.state,'host',(select jsonb_build_object('id',id,'name',name,'avatar_url',avatar_url) from public.profiles where id=b.host_id));
 end if;
 if p_action in ('channel_read','channel_favorite','channel_moderator') then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'channelId')::uuid;
  if not found or not famo_private.channel_allowed(p_actor,c) then raise exception 'broadcast_unavailable';end if;
  if p_action='channel_favorite' then
   if coalesce((p_body->>'enabled')::boolean,false) then insert into famo_private.broadcast_channel_favorites(channel_id,user_id) values(c.id,p_actor) on conflict do nothing;
   else delete from famo_private.broadcast_channel_favorites where channel_id=c.id and user_id=p_actor;end if;
  elsif p_action='channel_moderator' then
   if p_actor<>c.owner_id then raise exception 'broadcast_host_required';end if;
   perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));
   select * into c from famo_private.broadcast_channels where id=c.id for update;
   target=(p_body->>'userId')::uuid;enabled=coalesce((p_body->>'enabled')::boolean,false);
   if target=c.owner_id or not famo_private.broadcast_qa_allowed(target) or not famo_private.collaboration_allowed(c.owner_id,target) then raise exception 'broadcast_unavailable';end if;
   update famo_private.broadcast_channels set moderator_ids=case when enabled then array(select distinct unnest(c.moderator_ids||target)) else array_remove(c.moderator_ids,target) end,updated_at=clock_timestamp() where id=c.id returning * into c;
   -- Permanent removal revokes current moderation too, without changing media role.
   if not enabled then
    for b in select * from famo_private.broadcasts where channel_id=c.id and state<>'ended' for update loop
     update famo_private.broadcast_members set moderator=false where broadcast_id=b.id and user_id=target;
     update famo_private.broadcast_moderator_defaults set applied_at=clock_timestamp() where broadcast_id=b.id and user_id=target;
     insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,p_actor,target,'channel_moderator_removed');
    end loop;
   end if;
  end if;
  select * into b from famo_private.broadcasts where channel_id=c.id and state<>'ended' order by created_at desc limit 1;
  return jsonb_build_object('channel',jsonb_build_object('id',c.id,'owner_id',c.owner_id,'title',c.title,'category',c.category,'visibility',c.visibility,
   'host',(select jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url,'profile_id',p.profile_id) from public.profiles p where p.id=c.owner_id),
   'favorite',exists(select 1 from famo_private.broadcast_channel_favorites where channel_id=c.id and user_id=p_actor),
   'moderatorIds',case when p_actor=c.owner_id then to_jsonb(c.moderator_ids) else null end,
   'session',case when b.id is not null and famo_private.broadcast_allowed(p_actor,b) and (b.state in ('live','reconnecting') or p_actor=c.owner_id) then jsonb_build_object('id',b.id,'state',b.state) else null end));
 end if;
 if p_action='moderator_set' and coalesce((p_body->>'permanent')::boolean,false) then perform pg_advisory_xact_lock(hashtextextended(p_actor::text,908));end if;
 result=famo_private.broadcast_setup_api(p_actor,p_action,p_body);
 if p_action='moderator_set' and coalesce((p_body->>'permanent')::boolean,false) then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
  if b.host_id<>p_actor or b.channel_id is null then raise exception 'broadcast_host_required';end if;
  perform famo_private.broadcast_api(p_actor,'channel_moderator',jsonb_build_object('channelId',b.channel_id,'userId',p_body->>'userId','enabled',p_body->'enabled'));
  result=famo_private.broadcast_state(p_actor,b.id);
 end if;
 if p_action='discover' then
  return jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x.item||jsonb_build_object('channel_id',discovered.channel_id)),'[]') from jsonb_array_elements(result->'broadcasts') x(item) join famo_private.broadcasts discovered on discovered.id=(x.item->>'id')::uuid));
 end if;
 return result;
end$$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
create or replace function public.broadcast_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language sql set search_path='' as $$select famo_private.broadcast_api(p_actor,p_action,p_body);$$;
comment on table famo_private.broadcast_channels is 'Persistent Live Channel identity and defaults. Viewing permission is independently checked for each Broadcast Session; favorites and moderators never bypass Private access.';

-- Invitation metadata is returned only through the existing authorized query.
do $$declare d text;begin
 d=pg_get_functiondef('famo_private.broadcast_session_api(uuid,text,jsonb)'::regprocedure);
 if strpos(d,'bi.title,p.name,p.avatar_url,ri.created_at')=0 then raise exception 'Invitation metadata baseline changed';end if;
 d=replace(d,'bi.title,p.name,p.avatar_url,ri.created_at','bi.title,bi.state live_state,bi.channel_id,bi.host_id,p.name,p.avatar_url,ri.created_at');
 execute d;
end$$;
