begin;
set local lock_timeout='5s';
alter table famo_private.broadcast_channels add column welcome_message text not null default 'Welcome to the Live 👋 Say hello!' check(char_length(welcome_message)<=500);
create table famo_private.broadcast_emoji_events(id bigint generated always as identity primary key,broadcast_id uuid not null references famo_private.broadcasts(id),user_id uuid not null references public.profiles(id),request_id uuid not null,emoji text not null check(emoji in ('fist','imp_smile','kissing_cl','kissing_he','biting_lip','blush','clap','dancer','donkey','grin_sweat','grinning','happy_cry','heart_eye','heart_eyes','heart_face','heart_hand','joy','kiss','kissing','laughing','loudly','money_face','partying_fa','peeking','pensive','rage','rofl','rose','salute','see_no_e','shushing','sleep','smile','sneeze','star_struck','sunglass','thermom','thinking','revolving_heart','wink','yawn','yum','zany_face','zipper_face','clinking_short','running','alarm_clock','bomb','bottle','clinking')),created_at timestamptz not null default clock_timestamp(),unique(broadcast_id,user_id,request_id));
create index broadcast_emoji_recent on famo_private.broadcast_emoji_events(broadcast_id,created_at desc);
alter table famo_private.broadcast_emoji_events enable row level security;
revoke all on famo_private.broadcast_emoji_events from public,anon,authenticated;
-- Reuse the existing authorized signal row/channel without waking media observers.
alter table public.broadcast_signals add column emoji_revision uuid not null default gen_random_uuid();
create function famo_private.broadcast_emoji_signal() returns trigger language plpgsql security definer set search_path='' as $$begin
 insert into public.broadcast_signals(broadcast_id) values(new.broadcast_id)
 on conflict(broadcast_id) do update set emoji_revision=gen_random_uuid();return new;
end$$;
revoke all on function famo_private.broadcast_emoji_signal() from public,anon,authenticated,service_role;
create trigger broadcast_emoji_signal after insert on famo_private.broadcast_emoji_events for each row execute function famo_private.broadcast_emoji_signal();
alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_parity_base_api;
revoke all on function famo_private.broadcast_parity_base_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts;m famo_private.broadcast_members;r jsonb;boundary timestamptz;history boolean;item jsonb;output jsonb='[]';old famo_private.broadcast_emoji_events;
begin
 if p_action not in ('chat_read','welcome_save','emoji_send','host_navigation_start','host_navigation_end') then return famo_private.broadcast_parity_base_api(p_actor,p_action,p_body);end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 perform famo_private.broadcast_parity_base_api(p_actor,'read',p_body);
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
 if not b.qa_test then raise exception 'broadcast_disabled';end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
 if p_action in ('host_navigation_start','host_navigation_end') then
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  if not coalesce(m.admitted,false) or m.identity is distinct from p_body->>'identity' then raise exception 'broadcast_changed';end if;
  if b.state not in ('live','reconnecting') or b.host_away or m.media_suspended then raise exception 'broadcast_not_started';end if;
  if p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  if p_action='host_navigation_start' and b.host_navigation_until is null then
   update famo_private.broadcasts set host_navigation_until=clock_timestamp()+interval '3 minutes',host_navigation_request=(p_body->>'requestId')::uuid where id=b.id;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,p_actor,'navigation_start',jsonb_build_object('transport_state',b.state));
  elsif p_action='host_navigation_end' and b.host_navigation_request=(p_body->>'requestId')::uuid then
   -- Provider observation must confirm the returned Host before removing grace.
   if not b.host_connected or b.state<>'live' then raise exception 'broadcast_media_unavailable';end if;
   update famo_private.broadcasts set host_navigation_until=null,host_navigation_request=null where id=b.id;
   insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,p_actor,'navigation_end','{}');
  end if;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='welcome_save' then
  if b.host_id<>p_actor then raise exception 'broadcast_host_required';end if;
  if jsonb_typeof(p_body->'text') is distinct from 'string' or char_length(p_body->>'text')>500 then raise exception 'broadcast_invalid';end if;
  update famo_private.broadcast_channels set welcome_message=p_body->>'text' where id=b.channel_id;
  return jsonb_build_object('welcome',p_body->>'text');
 end if;
 boundary=case when b.host_id=p_actor then b.started_at else m.joined_at end;
 if p_action='emoji_send' then
  if not coalesce(m.admitted,false) or boundary is null then raise exception 'broadcast_join_required';end if;
  if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
  if m.chat_muted then raise exception 'broadcast_chat_muted';end if;
  if p_body->>'requestId' is null or p_body->>'emoji' is null then raise exception 'broadcast_invalid';end if;
  select * into old from famo_private.broadcast_emoji_events where broadcast_id=b.id and user_id=p_actor and request_id=(p_body->>'requestId')::uuid;
  if found then
   if old.emoji<>p_body->>'emoji' then raise exception 'broadcast_invalid';end if;
   return jsonb_build_object('ok',true,'replayed',true);
  end if;
  if exists(select 1 from famo_private.broadcast_emoji_events where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-interval '800 milliseconds') then raise exception 'broadcast_rate_limit';end if;
  insert into famo_private.broadcast_emoji_events(broadcast_id,user_id,request_id,emoji) values(b.id,p_actor,(p_body->>'requestId')::uuid,p_body->>'emoji');
  return jsonb_build_object('ok',true);
 end if;
 history=coalesce((p_body->>'history')::boolean,false);
 if history and not (p_actor=b.host_id or (coalesce(m.admitted,false) and m.joined_at is not null and m.moderator)) then raise exception 'broadcast_host_required';end if;
 r=famo_private.broadcast_parity_base_api(p_actor,p_action,p_body);
 for item in select value from jsonb_array_elements(r->'messages') loop
  if history or (boundary is not null and (item->>'created_at')::timestamptz>=boundary) then
   if not history and item->'reply' is not null and not exists(select 1 from famo_private.broadcast_chat where id=(item->'reply'->>'id')::bigint and created_at>=boundary) then item=item||jsonb_build_object('reply',null);end if;
   output=output||jsonb_build_array(item);
  end if;
 end loop;
 return jsonb_build_object('joinedAt',boundary,'messages',output,'welcome',(select welcome_message from famo_private.broadcast_channels where id=b.channel_id),'emojiEvents',case when boundary is null then '[]'::jsonb else coalesce((select jsonb_agg(x) from (select e.id,e.emoji,e.created_at from famo_private.broadcast_emoji_events e where e.broadcast_id=b.id and e.created_at>=boundary and e.created_at>clock_timestamp()-interval '5 seconds' and famo_private.collaboration_allowed(p_actor,e.user_id) order by e.id desc limit 20)x),'[]') end);
end $$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
-- Ephemeral reactions cannot outlive End. Normal reads never expose old events.
create function famo_private.broadcast_emoji_cleanup() returns trigger language plpgsql set search_path='' as $$begin if new.state='ended' then delete from famo_private.broadcast_emoji_events where broadcast_id=new.id;end if;return new;end$$;
revoke all on function famo_private.broadcast_emoji_cleanup() from public,anon,authenticated,service_role;
create trigger broadcast_emoji_end after update of state on famo_private.broadcasts for each row when(new.state='ended') execute function famo_private.broadcast_emoji_cleanup();
commit;
