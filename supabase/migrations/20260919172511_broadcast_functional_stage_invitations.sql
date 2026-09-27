begin;
set local lock_timeout='5s';
do $$declare r record; d text;begin
 for r in select conname,pg_get_constraintdef(oid) definition from pg_constraint where conrelid='public.notifications'::regclass and contype='c' loop
  if position('''room_invite''::text' in r.definition)>0 and position('''live_invitation''::text' in r.definition)=0 then
   d=replace(r.definition,'''room_invite''::text','''live_invitation''::text, ''room_invite''::text');
   execute format('alter table public.notifications drop constraint %I',r.conname);
   execute format('alter table public.notifications add constraint %I %s',r.conname,d);
  end if;
 end loop;
end$$;
-- Bounded notification delivery, separate from Messages and financial rules.
create table famo_private.live_invitation_batches(
 id uuid primary key, sender_id uuid not null references public.profiles(id),
 broadcast_id uuid not null references famo_private.broadcasts(id),
 audience text not null check(audience in ('friends','followers')),
 recipients uuid[] not null default '{}', unavailable integer not null default 0,
 created_at timestamptz not null default clock_timestamp(), sent_at timestamptz, delivered integer
);
create index live_invitation_sender_time on famo_private.live_invitation_batches(sender_id,created_at desc);
create table famo_private.live_invitation_deliveries(
 id bigint generated always as identity primary key,
 batch_id uuid not null references famo_private.live_invitation_batches(id),
 broadcast_id uuid not null references famo_private.broadcasts(id),
 channel_id uuid not null references famo_private.broadcast_channels(id),
 sender_id uuid not null references public.profiles(id),recipient_id uuid not null references public.profiles(id),
 created_at timestamptz not null default clock_timestamp(),unique(broadcast_id,recipient_id)
);
alter table famo_private.live_invitation_batches enable row level security;
alter table famo_private.live_invitation_deliveries enable row level security;
revoke all on famo_private.live_invitation_batches,famo_private.live_invitation_deliveries from public,anon,authenticated,service_role;
alter table famo_private.broadcast_config add column invitation_batch_limit integer not null default 100 check(invitation_batch_limit between 1 and 200),add column invitation_cooldown_seconds integer not null default 300 check(invitation_cooldown_seconds>=60);

create function famo_private.live_invitation_eligible(a uuid,r uuid,b famo_private.broadcasts) returns boolean language sql stable set search_path='' as $$
 select r<>a and famo_private.broadcast_allowed(a,b) and famo_private.broadcast_allowed(r,b)
 and exists(select 1 from auth.users where id=r and deleted_at is null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now()))
 and famo_private.connections_allowed(a,r)
 and exists(select 1 from public.profiles where id=r and not coalesce(is_blocked,false) and not coalesce(do_not_disturb,false));
$$;
revoke all on function famo_private.live_invitation_eligible(uuid,uuid,famo_private.broadcasts) from public,anon,authenticated,service_role;

alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_community_api;
revoke all on function famo_private.broadcast_community_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts;c famo_private.broadcast_channels;m famo_private.broadcast_members;
 batch famo_private.live_invitation_batches;rid uuid;seat_no int;lim int;cooldown int;eligible uuid[];total int;delivery bigint;sent int:=0;target uuid;
begin
 if p_action not in ('invite_group_preview','invite_group_send','live_notifications','channel_moderators','moderator_guest_join') then
  return famo_private.broadcast_community_api(p_actor,p_action,p_body);
 end if;
 if p_actor is null or not famo_private.broadcast_qa_allowed(p_actor) or not exists(select 1 from public.profiles where id=p_actor and not coalesce(is_blocked,false)) then raise exception 'broadcast_unavailable';end if;
 if p_action='live_notifications' then
  return jsonb_build_object('items',(select coalesce(jsonb_agg(x),'[]') from (
   select d.id,nc.id channel_id,d.broadcast_id,d.created_at,s.name sender_name,h.name host_name,
   s.id=h.id sender_is_host,nc.title channel_title,nb.title live_title,h.avatar_url, nb.cover_url,
   case when nb.state='ended' then 'ended' else nb.state end state
   from famo_private.live_invitation_deliveries d join famo_private.broadcasts nb on nb.id=d.broadcast_id
   join famo_private.broadcast_channels nc on nc.id=d.channel_id join public.profiles s on s.id=d.sender_id join public.profiles h on h.id=nb.host_id
   where d.recipient_id=p_actor and famo_private.connections_allowed(p_actor,d.sender_id)
    and famo_private.channel_allowed(p_actor,nc) and famo_private.broadcast_allowed(p_actor,nb)
   order by d.created_at desc limit 30
  )x));
 end if;
 if p_action='channel_moderators' then
  select * into c from famo_private.broadcast_channels where id=(p_body->>'channelId')::uuid;
  if c.owner_id is distinct from p_actor then raise exception 'broadcast_host_required';end if;
  return jsonb_build_object('moderators',(select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'avatar_url',p.avatar_url,'profile_id',p.profile_id,
   'present',exists(select 1 from famo_private.broadcast_presence pr join famo_private.broadcasts bb on bb.id=pr.broadcast_id where bb.channel_id=c.id and bb.state<>'ended' and pr.user_id=p.id and pr.connected and pr.last_seen_at>clock_timestamp()-interval '30 seconds'))),'[]') from public.profiles p where p.id=any(c.moderator_ids)));
 end if;
 if p_action='invite_group_send' then
  select * into batch from famo_private.live_invitation_batches where id=(p_body->>'requestId')::uuid and sender_id=p_actor;
  if batch.id is null then raise exception 'broadcast_invitation_changed';end if;
  target=batch.broadcast_id;
 else target=(p_body->>'broadcastId')::uuid;end if;
 -- Same lifecycle lock order as all existing Stage operations.
 select * into b from famo_private.broadcasts where id=target for update;
 if b.id is null or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
 select * into c from famo_private.broadcast_channels where id=b.channel_id;
 if p_action='moderator_guest_join' then
  if b.state not in ('live','reconnecting') or not coalesce((c.settings->>'guests_enabled')::boolean,true) then raise exception 'broadcast_not_started';end if;
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if not(p_actor=any(c.moderator_ids)) or not coalesce(m.moderator and m.admitted and m.joined_at is not null,false) then raise exception 'broadcast_host_required';end if;
  if m.role='guest' then return famo_private.broadcast_state(p_actor,b.id);end if;
  if not exists(select 1 from famo_private.broadcast_presence where broadcast_id=b.id and user_id=p_actor and connected and last_seen_at>clock_timestamp()-interval '30 seconds') then raise exception 'broadcast_join_required';end if;
  select n into seat_no from generate_series(1,4)n where not exists(select 1 from famo_private.broadcast_members where broadcast_id=b.id and admitted and seat=n) order by n limit 1;
  if seat_no is null then raise exception 'broadcast_full';end if;
  perform famo_private.broadcast_change_media(b.id,p_actor,'guest',seat_no,m.mic_blocked);
  update famo_private.broadcast_guest_requests set status='cancelled',answered_at=clock_timestamp() where broadcast_id=b.id and user_id=p_actor and status='pending';
  insert into famo_private.broadcast_social_audit(broadcast_id,actor_id,target_id,action) values(b.id,p_actor,p_actor,'moderator_guest_join');
  return famo_private.broadcast_state(p_actor,b.id);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('live-invites:'||p_actor::text,0));
 select invitation_batch_limit,invitation_cooldown_seconds into lim,cooldown from famo_private.broadcast_config;
 if p_action='invite_group_preview' then
  if p_body->>'audience' not in ('friends','followers') or p_body->>'audience' is null or p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  select * into batch from famo_private.live_invitation_batches where id=(p_body->>'requestId')::uuid;
  if batch.id is not null then
   if batch.sender_id<>p_actor or batch.broadcast_id<>b.id or batch.audience<>p_body->>'audience' then raise exception 'broadcast_invalid';end if;
   return jsonb_build_object('requestId',batch.id,'eligible',cardinality(batch.recipients),'unavailable',batch.unavailable);
  end if;
  if b.state not in ('live','reconnecting') or c.id is null then raise exception 'broadcast_not_started';end if;
  if exists(select 1 from famo_private.live_invitation_batches where sender_id=p_actor and created_at>clock_timestamp()-interval '5 seconds') then raise exception 'broadcast_rate_limit';end if;
  select count(*),coalesce(array_agg(f.follower_id) filter(where famo_private.live_invitation_eligible(p_actor,f.follower_id,b) and not exists(select 1 from famo_private.live_invitation_deliveries where broadcast_id=b.id and recipient_id=f.follower_id)),'{}') into total,eligible
  from public.user_follows f where f.following_id=p_actor and (p_body->>'audience'='followers' or famo_private.connections_mutual(p_actor,f.follower_id));
  if cardinality(eligible)>lim then raise exception 'broadcast_invitation_batch_limit';end if;
  insert into famo_private.live_invitation_batches(id,sender_id,broadcast_id,audience,recipients,unavailable) values((p_body->>'requestId')::uuid,p_actor,b.id,p_body->>'audience',eligible,total-cardinality(eligible)) returning * into batch;
  return jsonb_build_object('requestId',batch.id,'eligible',cardinality(eligible),'unavailable',batch.unavailable);
 end if;
 select * into batch from famo_private.live_invitation_batches where id=batch.id for update;
 if batch.sent_at is not null then return jsonb_build_object('delivered',batch.delivered,'replayed',true);end if;
 if b.state not in ('live','reconnecting') or batch.created_at<clock_timestamp()-interval '5 minutes' then raise exception 'broadcast_invitation_changed';end if;
 if exists(select 1 from famo_private.live_invitation_batches where sender_id=p_actor and sent_at>clock_timestamp()-make_interval(secs=>cooldown)) then raise exception 'broadcast_rate_limit';end if;
 foreach rid in array batch.recipients loop
  if not famo_private.live_invitation_eligible(p_actor,rid,b) then continue;end if;
  delivery=null;
  insert into famo_private.live_invitation_deliveries(batch_id,broadcast_id,channel_id,sender_id,recipient_id) values(batch.id,b.id,c.id,p_actor,rid) on conflict(broadcast_id,recipient_id) do nothing returning id into delivery;
  if delivery is not null then
   insert into public.notifications(user_id,actor_id,type,entity_type,entity_id) values(rid,p_actor,'live_invitation','live_invitation',delivery);
   sent=sent+1;
  end if;
 end loop;
 update famo_private.live_invitation_batches set sent_at=clock_timestamp(),delivered=sent where id=batch.id;
 return jsonb_build_object('delivered',sent,'unavailable',cardinality(batch.recipients)-sent);
end$$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
create or replace function public.broadcast_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb language sql set search_path='' as $$select famo_private.broadcast_api(p_actor,p_action,p_body);$$;
commit;
