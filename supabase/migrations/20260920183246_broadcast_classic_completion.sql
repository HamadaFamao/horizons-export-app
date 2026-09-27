begin;
set local lock_timeout='5s';
alter table famo_private.broadcast_channels add column cover_url text,
 add column background text not null default 'none' check(background in ('none','blur','office','studio','family-room'));

-- One authoritative roster for Joined users, including Guests, with real support
-- totals from the existing Gift ledger. External Preview is not an in-room user.
create or replace function famo_private.broadcast_audience(a uuid,b famo_private.broadcasts,p_offset int default 0)
returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(x order by x.interaction_score desc,x.confirmed_gift_value desc,x.level desc,x.rank_join_at,x.user_id),'[]') from (
 select m.user_id,m.identity,m.role,m.moderator,m.seat,m.joined_at,m.chat_muted,m.mic_blocked,pr.first_seen_at,coalesce(m.joined_at,pr.first_seen_at) rank_join_at,
 q.name,q.avatar_url,q.profile_id,coalesce(w.level,0) level,
 (select count(*) from famo_private.broadcast_chat bc where bc.broadcast_id=b.id and bc.sender_id=m.user_id and bc.deleted_at is null) interaction_score,
 (select coalesce(sum(sg.coins_spent),0) from public.sent_gifts sg where sg.broadcast_id=b.id and sg.sender_id=m.user_id) confirmed_gift_value
 from famo_private.broadcast_members m join famo_private.broadcast_presence pr using(broadcast_id,user_id)
 join public.profiles q on q.id=m.user_id left join public.wallets w on w.user_id=m.user_id
 where m.broadcast_id=b.id and m.admitted and m.joined_at is not null and pr.connected
 and famo_private.broadcast_allowed(m.user_id,b) and famo_private.collaboration_allowed(a,m.user_id)
 and b.state<>'ended' and b.observed_at>clock_timestamp()-interval '30 seconds'
 order by interaction_score desc,confirmed_gift_value desc,level desc,rank_join_at,m.user_id limit 100 offset greatest(0,p_offset))x;
$$;
create index broadcast_chat_sender_activity on famo_private.broadcast_chat(broadcast_id,sender_id) where deleted_at is null;

alter function famo_private.broadcast_api(uuid,text,jsonb) rename to broadcast_completion_base_api;
revoke all on function famo_private.broadcast_completion_base_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
create function famo_private.broadcast_api(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare b famo_private.broadcasts; c famo_private.broadcast_channels; m famo_private.broadcast_members; result jsonb; cover text; background_value text;
begin
 if p_action in ('enter','preview_join') then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if not found or not b.qa_test or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
  if p_action='preview_join' then
   select * into m from famo_private.broadcast_members where broadcast_id=b.id and user_id=p_actor;
   if b.visibility<>'public' or b.state<>'live' or b.host_id=p_actor
    or (coalesce(m.admitted,false) and (m.role<>'viewer' or m.joined_at is not null)) then raise exception 'broadcast_preview_unavailable';end if;
  end if;
  result=famo_private.broadcast_completion_base_api(p_actor,'join',p_body);
  if p_action='enter' and b.host_id<>p_actor then result=famo_private.broadcast_completion_base_api(p_actor,'join_audience',p_body);end if;
  return result;
 end if;
 if p_action='presentation_save' then
  if not famo_private.broadcast_qa_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
  -- Match the existing Broadcast -> Channel lock order.
  if p_body->>'broadcastId' is not null then
   select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
   if not found or b.host_id<>p_actor or b.state='ended' or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_host_required';end if;
  end if;
  select * into c from famo_private.broadcast_channels where id=coalesce(b.channel_id,(p_body->>'channelId')::uuid) and owner_id=p_actor for update;
  if not found then raise exception 'broadcast_host_required';end if;
  cover=nullif(p_body->>'coverUrl','');background_value=coalesce(p_body->>'background',c.background);
  if background_value not in ('none','blur','office','studio','family-room') then raise exception 'broadcast_invalid';end if;
  if cover is not null and (length(cover)>1024 or cover !~ ('^https://wymywyrdahtahkfxxkkt\.supabase\.co/storage/v1/object/public/live-covers/'||p_actor::text||'/[a-zA-Z0-9_-]+\.webp$')) then raise exception 'broadcast_invalid_cover';end if;
  if p_body->>'scope'='session' then
   if b.id is null then raise exception 'broadcast_invalid';end if;
   update famo_private.broadcasts set cover_url=cover where id=b.id;
  else
   update famo_private.broadcast_channels set cover_url=case when p_body ? 'coverUrl' then cover else cover_url end,background=background_value,updated_at=clock_timestamp() where id=c.id;
  end if;
  return jsonb_build_object('ok',true);
 end if;
 result=famo_private.broadcast_completion_base_api(p_actor,p_action,p_body);
 if p_action='discover' then
  result=jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x.item||jsonb_build_object('host_id',bb.host_id,'cover_url',coalesce(bb.cover_url,cc.cover_url))),'[]')
   from jsonb_array_elements(result->'broadcasts') x(item) join famo_private.broadcasts bb on bb.id=(x.item->>'id')::uuid left join famo_private.broadcast_channels cc on cc.id=bb.channel_id));
 end if;
 if p_action='live_notifications' then
  result=jsonb_set(result,'{items}',(select coalesce(jsonb_agg(x.item||jsonb_build_object('cover_url',coalesce(bb.cover_url,cc.cover_url))),'[]')
   from jsonb_array_elements(result->'items') x(item) join famo_private.broadcasts bb on bb.id=(x.item->>'broadcast_id')::uuid left join famo_private.broadcast_channels cc on cc.id=bb.channel_id));
 end if;
 if result ? 'channel' and result->'channel'<>'null'::jsonb then
  select * into c from famo_private.broadcast_channels where id=(result#>>'{channel,id}')::uuid;
  result=jsonb_set(result,'{channel}',result->'channel'||jsonb_build_object('cover_url',c.cover_url,'background',c.background));
  if result#>>'{channel,session,id}' is not null then
   select * into b from famo_private.broadcasts where id=(result#>>'{channel,session,id}')::uuid;
   result=jsonb_set(result,'{channel,session}',result#>'{channel,session}'||jsonb_build_object('cover_url',coalesce(b.cover_url,c.cover_url)));
  end if;
 end if;
 if result ? 'broadcast' and result->'broadcast'<>'null'::jsonb then
  select * into b from famo_private.broadcasts where id=(result#>>'{broadcast,id}')::uuid;
  select * into c from famo_private.broadcast_channels where id=b.channel_id;
  result=result||jsonb_build_object('channelCover',c.cover_url,'background',c.background);
  if b.qa_test and famo_private.broadcast_allowed(p_actor,b) then
   result=result||jsonb_build_object('giftEvents',(select coalesce(jsonb_agg(x order by x.id),'[]') from (
    select e.id,e.recipient_id,e.sender_id,e.created_at,sg.gift_id,sg.coins_spent,p.name sender_name,r.name recipient_name,
     g.name_en gift_name,g.icon_url,g.animation_asset_url animation_url,g.effect_level,g.animation_type
    from famo_private.broadcast_gift_events e join public.sent_gifts sg on sg.id=e.sent_gift_id
    join public.gift_catalog g on g.id=sg.gift_id join public.profiles p on p.id=e.sender_id join public.profiles r on r.id=e.recipient_id
    where e.broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,e.sender_id) and famo_private.collaboration_allowed(p_actor,e.recipient_id)
    order by e.id desc limit 20)x));
  end if;
 end if;
 return result;
end $$;
revoke all on function famo_private.broadcast_api(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function famo_private.broadcast_api(uuid,text,jsonb) to service_role;
create or replace function public.broadcast_gateway(p_actor uuid,p_action text,p_body jsonb default '{}') returns jsonb
language sql security invoker set search_path='' as $$select famo_private.broadcast_api(p_actor,p_action,p_body)$$;
revoke all on function public.broadcast_gateway(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.broadcast_gateway(uuid,text,jsonb) to service_role;
commit;
