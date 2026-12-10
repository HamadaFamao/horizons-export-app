-- Enrich broadcast discover payloads with category, channel_id, studio_mode, guest_count, and pk_mode
-- while preserving existing behavior (including sent_gift_id in giftEvents and channel/cover handling).

CREATE OR REPLACE FUNCTION famo_private.broadcast_parity_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts; c famo_private.broadcast_channels; m famo_private.broadcast_members; result jsonb; cover text; background_value text;
begin
 if p_action in ('enter','preview_join') then
  select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
  if not found or not famo_private.broadcast_classic_scope(b) or not famo_private.broadcast_allowed(p_actor,b) then raise exception 'broadcast_unavailable';end if;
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
  if not famo_private.broadcast_classic_allowed(p_actor) then raise exception 'broadcast_unavailable';end if;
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
  result=jsonb_build_object('broadcasts',(select coalesce(jsonb_agg(x.item||jsonb_build_object(
   'host_id',bb.host_id,
   'channel_id',bb.channel_id,
   'category',coalesce(nullif(bb.category,''),cc.category),
   'cover_url',coalesce(bb.cover_url,cc.cover_url),
   'studio_mode',coalesce(bb.stage_presentation->>'mode','classic'),
   'max_guest_seats',coalesce(bb.max_guest_seats,4),
   'guest_count',(select count(*)::int from famo_private.broadcast_members gm where gm.broadcast_id=bb.id and gm.admitted and gm.role='guest' and gm.seat is not null),
   'pk_mode',(select case
    when exists(select 1 from famo_private.live_pk_team_slots ts join famo_private.live_pk_sessions ps on ps.id=ts.pk_id where ts.broadcast_id=bb.id and ts.status='accepted' and ps.state in ('battle','team_countdown','media_pending')) then 'team2v2'
    when exists(select 1 from famo_private.live_pk_sides ls join famo_private.live_pk_sessions ps on ps.id=ls.pk_id where ls.broadcast_id=bb.id and ps.state in ('battle','countdown')) then '1v1'
    else null
   end)
  )),'[]')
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
  if famo_private.broadcast_classic_scope(b) and famo_private.broadcast_allowed(p_actor,b) then
   result=result||jsonb_build_object('giftEvents',(select coalesce(jsonb_agg(x order by x.id),'[]') from (
    select e.id,e.sent_gift_id,e.recipient_id,e.sender_id,e.created_at,sg.gift_id,sg.coins_spent,p.name sender_name,r.name recipient_name,
     g.name_en gift_name,g.icon_url,g.animation_asset_url animation_url,g.effect_level,g.animation_type
    from famo_private.broadcast_gift_events e join public.sent_gifts sg on sg.id=e.sent_gift_id
    join public.gift_catalog g on g.id=sg.gift_id join public.profiles p on p.id=e.sender_id join public.profiles r on r.id=e.recipient_id
    where e.broadcast_id=b.id and famo_private.collaboration_allowed(p_actor,e.sender_id) and famo_private.collaboration_allowed(p_actor,e.recipient_id)
    order by e.id desc limit 20)x));
  end if;
 end if;
 return result;
end $function$;
