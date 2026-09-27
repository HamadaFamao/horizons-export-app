-- Additive chat metadata. Existing send limits, access and moderation remain authoritative.
alter table famo_private.broadcast_chat add column reply_to bigint references famo_private.broadcast_chat(id), add column mentions uuid[] not null default '{}';
-- Presentation of bounded internal navigation; never a media/access grant.
alter table famo_private.broadcasts add column host_navigation_until timestamptz, add column host_navigation_request uuid;
create function famo_private.broadcast_navigation_expire() returns void language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts; m famo_private.broadcast_members;
begin
 for b in select * from famo_private.broadcasts where state='live' and not host_away and host_navigation_until<=clock_timestamp() for update loop
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=b.host_id;
  insert into famo_private.broadcast_media_jobs(broadcast_id,kind,identities) values(b.id,'remove',jsonb_build_array(m.identity));
  update famo_private.broadcast_members set media_suspended=true,identity=gen_random_uuid()::text where broadcast_id=b.id and user_id=b.host_id;
  update famo_private.broadcasts set host_navigation_until=null,host_navigation_request=null,host_away=true,away_started_at=clock_timestamp(),away_deadline=clock_timestamp()+make_interval(secs=>cfg.away_max_seconds),away_returned_at=null,host_connected=false,lease_id=null,lease_until=null from famo_private.broadcast_config cfg where id=b.id;
  insert into famo_private.broadcast_channel_audit(channel_id,session_id,actor_id,action,details) values(b.channel_id,b.id,b.host_id,'navigation_timeout',jsonb_build_object('media_revoked',true));
 end loop;
end $$;
revoke all on function famo_private.broadcast_navigation_expire() from public,anon,authenticated,service_role;
do $$ declare d text; begin
 d=pg_get_functiondef('famo_private.broadcast_expire()'::regprocedure);
 if strpos(d,'begin')=0 then raise exception 'Unexpected expiry baseline';end if;
 d=regexp_replace(d,'begin','begin perform famo_private.broadcast_navigation_expire();');execute d;
end $$;
create table famo_private.broadcast_chat_reactions (
 broadcast_id uuid not null references famo_private.broadcasts(id), message_id bigint not null references famo_private.broadcast_chat(id),
 user_id uuid not null references public.profiles(id), emoji text check(emoji in ('👍','❤️','👎')), updated_at timestamptz not null default clock_timestamp(),
 primary key(message_id,user_id)
);
alter table famo_private.broadcast_chat_reactions enable row level security;
revoke all on famo_private.broadcast_chat_reactions from public,anon,authenticated;
-- No direct client access. The existing service gateway authenticates the actor.
create trigger broadcast_reaction_signal after insert or update on famo_private.broadcast_chat_reactions for each row execute function famo_private.broadcast_signal();
alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_interaction_base_api;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts; m famo_private.broadcast_members; msg famo_private.broadcast_chat; parent famo_private.broadcast_chat;
 result jsonb; item jsonb; output jsonb='[]'; ids uuid[]; target uuid; reaction text; current_reaction famo_private.broadcast_chat_reactions;
begin
 if p_action not in ('chat_send','chat_read','chat_react','host_navigation_start','host_navigation_end') then return famo_private.broadcast_interaction_base_api(p_actor,p_action,p_body);end if;
 -- Serialize with End, bans, revoke and concurrent interaction attempts.
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 perform famo_private.broadcast_interaction_base_api(p_actor,'read',p_body);
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
 if not b.qa_test then raise exception 'broadcast_disabled';end if;
 if p_action in ('host_navigation_start','host_navigation_end') then
  select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
  if p_actor<>b.host_id then raise exception 'broadcast_host_required';end if;
  if not coalesce(m.admitted,false) or m.identity is distinct from p_body->>'identity' then raise exception 'broadcast_changed';end if;
  if b.state<>'live' or b.host_away or m.media_suspended then raise exception 'broadcast_not_started';end if;
  if p_body->>'requestId' is null then raise exception 'broadcast_invalid';end if;
  if p_action='host_navigation_start' then
   if b.host_navigation_until is null or (b.host_navigation_until<=clock_timestamp() and b.host_navigation_request<>(p_body->>'requestId')::uuid) then
    update famo_private.broadcasts set host_navigation_until=clock_timestamp()+interval '3 minutes',host_navigation_request=(p_body->>'requestId')::uuid where id=b.id;
   end if;
  elsif b.host_navigation_request=(p_body->>'requestId')::uuid then
   update famo_private.broadcasts set host_navigation_until=null,host_navigation_request=null where id=b.id;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 if p_action='chat_read' then
  result=famo_private.broadcast_interaction_base_api(p_actor,p_action,p_body);
  for item in select value from jsonb_array_elements(result->'messages') loop
   select * into msg from famo_private.broadcast_chat where id=(item->>'id')::bigint;
   if msg.deleted_at is null then
    select * into parent from famo_private.broadcast_chat where id=msg.reply_to and broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,sender_id);
    item=item||jsonb_build_object('reply',case when parent.id is not null then jsonb_build_object('id',parent.id,'name',(select name from public.profiles where id=parent.sender_id),'body',case when parent.deleted_at is null then left(parent.body,160) else 'Message removed' end) else null end,
      'reactions',(select coalesce(jsonb_agg(x),'[]') from (select emoji,count(*) count,bool_or(user_id=p_actor) mine from famo_private.broadcast_chat_reactions where message_id=msg.id and emoji is not null and famo_private.collaboration_allowed(p_actor,user_id) group by emoji)x));
   end if;
   output=output||jsonb_build_array(item);
  end loop;
  return jsonb_build_object('messages',output);
 end if;
 select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
 if b.state not in ('live','reconnecting') then raise exception 'broadcast_not_started';end if;
 if p_actor<>b.host_id and (not coalesce(m.admitted,false) or m.joined_at is null) then raise exception 'broadcast_join_required';end if;
 if coalesce(m.chat_muted,false) then raise exception 'broadcast_chat_muted';end if;
 if p_action='chat_react' then
  select * into msg from famo_private.broadcast_chat where id=(p_body->>'messageId')::bigint and broadcast_id=b.id and deleted_at is null and famo_private.collaboration_allowed(p_actor,sender_id);
  if not found then raise exception 'broadcast_invalid';end if;
  reaction=nullif(p_body->>'emoji','');
  if reaction is not null and reaction not in ('👍','❤️','👎') then raise exception 'broadcast_invalid';end if;
  select * into current_reaction from famo_private.broadcast_chat_reactions where message_id=msg.id and user_id=p_actor;
  if found and current_reaction.emoji is not distinct from reaction then return jsonb_build_object('ok',true);end if;
  if exists(select 1 from famo_private.broadcast_chat_reactions where user_id=p_actor and broadcast_id=b.id and updated_at>clock_timestamp()-interval '1 second') then raise exception 'broadcast_rate_limit';end if;
  insert into famo_private.broadcast_chat_reactions(broadcast_id,message_id,user_id,emoji) values(b.id,msg.id,p_actor,reaction)
   on conflict(message_id,user_id) do update set emoji=excluded.emoji,updated_at=clock_timestamp();
  return jsonb_build_object('ok',true);
 end if;
 -- A retry keeps the original immutable reply/mention context.
 select * into msg from famo_private.broadcast_chat where broadcast_id=b.id and sender_id=p_actor and request_id=(p_body->>'requestId')::uuid;
 if found then return jsonb_build_object('messageId',msg.id);end if;
 if p_body->>'replyTo' is not null then
  select * into parent from famo_private.broadcast_chat where id=(p_body->>'replyTo')::bigint and broadcast_id=b.id and deleted_at is null and famo_private.collaboration_allowed(p_actor,sender_id);
  if not found then raise exception 'broadcast_invalid';end if;
 end if;
 if p_body ? 'mentions' and jsonb_typeof(p_body->'mentions')<>'array' then raise exception 'broadcast_invalid';end if;
 select coalesce(array_agg(distinct value::uuid),'{}') into ids from jsonb_array_elements_text(coalesce(p_body->'mentions','[]'));
 if cardinality(ids)>5 then raise exception 'broadcast_invalid';end if;
 foreach target in array ids loop
   if not famo_private.collaboration_allowed(p_actor,target) or not famo_private.broadcast_allowed(target,b)
    or not ((target=b.host_id and b.host_connected) or exists(select 1 from famo_private.broadcast_members mm join famo_private.broadcast_presence pp using(broadcast_id,user_id)
    where mm.broadcast_id=b.id and mm.user_id=target and mm.admitted and pp.connected)) then raise exception 'broadcast_invalid';end if;
 end loop;
 result=famo_private.broadcast_interaction_base_api(p_actor,'chat_send',p_body);
 update famo_private.broadcast_chat set reply_to=parent.id,mentions=ids where id=(result->>'messageId')::bigint;
 return result;
end $$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
-- Rollback: replace this wrapper with delegation to broadcast_interaction_base_api;
-- keep metadata/reactions for audit. Never restore client table grants.
