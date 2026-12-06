-- Package 5.6: Broadcast Studio Overlays (Media Layer, Fixed Text Templates, Draggable Poll Position) & Repeat Emoji Pacing

CREATE OR REPLACE FUNCTION famo_private.broadcast_music_parity_base_api(p_actor uuid, p_action text, p_body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b famo_private.broadcasts;m famo_private.broadcast_members;r jsonb;boundary timestamptz;msg_boundary timestamptz;history boolean;item jsonb;output jsonb='[]';old famo_private.broadcast_emoji_events;
begin
 if p_action not in ('chat_read','welcome_save','emoji_send','host_navigation_start','host_navigation_end') then return famo_private.broadcast_parity_base_api(p_actor,p_action,p_body);end if;
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid for update;
 perform famo_private.broadcast_parity_base_api(p_actor,'read',p_body);
 select * into b from famo_private.broadcasts where id=(p_body->>'broadcastId')::uuid;
 if not famo_private.broadcast_classic_scope(b) then raise exception 'broadcast_disabled';end if;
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
  if exists(select 1 from famo_private.broadcast_emoji_events where broadcast_id=b.id and user_id=p_actor and created_at>clock_timestamp()-(case when b.qa_test and b.stage_presentation->>'mode'='classic' and (select qa_creation_only from famo_private.broadcast_config where singleton) and exists(select 1 from famo_private.broadcast_qa_accounts q where q.user_id=p_actor and q.expires_at>now()) then interval '100 milliseconds' else interval '220 milliseconds' end)) then raise exception 'broadcast_rate_limit';end if;
  insert into famo_private.broadcast_emoji_events(broadcast_id,user_id,request_id,emoji) values(b.id,p_actor,(p_body->>'requestId')::uuid,p_body->>'emoji');
  return jsonb_build_object('ok',true);
 end if;
 history=coalesce((p_body->>'history')::boolean,false);
 if history and not (p_actor=b.host_id or (coalesce(m.admitted,false) and m.joined_at is not null and m.moderator)) then raise exception 'broadcast_host_required';end if;
 msg_boundary=case when coalesce(b.chat_history_visible,true) and coalesce(m.admitted,false) then coalesce(b.started_at,b.created_at) else boundary end;
 r=famo_private.broadcast_parity_base_api(p_actor,p_action,p_body);
 for item in select value from jsonb_array_elements(r->'messages') loop
  if history or (msg_boundary is not null and (item->>'created_at')::timestamptz>=msg_boundary) then
   if not history and item->'reply' is not null and not exists(select 1 from famo_private.broadcast_chat where id=(item->'reply'->>'id')::bigint and created_at>=msg_boundary) then item=item||jsonb_build_object('reply',null);end if;
   output=output||jsonb_build_array(item);
  end if;
 end loop;
 return jsonb_build_object(
   'joinedAt',msg_boundary,
   'slowModeSeconds',coalesce(b.slow_mode_seconds,0),
   'chatHistoryVisible',coalesce(b.chat_history_visible,true),
   'messages',output,
   'welcome',(select welcome_message from famo_private.broadcast_channels where id=b.channel_id),
   'emojiEvents',case when boundary is null then '[]'::jsonb else coalesce((select jsonb_agg(x) from (select e.id,e.emoji,e.created_at from famo_private.broadcast_emoji_events e where e.broadcast_id=b.id and e.created_at>=boundary and e.created_at>clock_timestamp()-interval '5 seconds' and famo_private.collaboration_allowed(p_actor,e.user_id) order by e.id desc limit 20)x),'[]') end
 );
end $function$;

create table if not exists public.broadcast_studio_overlays (
  broadcast_id uuid primary key references famo_private.broadcasts(id) on delete cascade,
  media_layer jsonb,
  text_layer jsonb,
  poll_pos jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

alter table public.broadcast_studio_overlays enable row level security;

grant select on public.broadcast_studio_overlays to authenticated;

drop policy if exists broadcast_studio_overlays_select_authenticated on public.broadcast_studio_overlays;
create policy broadcast_studio_overlays_select_authenticated
  on public.broadcast_studio_overlays
  for select
  to authenticated
  using (
    exists (
      select 1
      from famo_private.broadcasts b
      where b.id = broadcast_id
        and (
          b.visibility <> 'private'
          or b.host_id = auth.uid()
          or exists (
            select 1
            from famo_private.broadcast_members m
            where m.broadcast_id = b.id
              and m.user_id = auth.uid()
              and coalesce(m.admitted, false)
          )
        )
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'broadcast_studio_overlays'
    ) then
      alter publication supabase_realtime add table public.broadcast_studio_overlays;
    end if;
  end if;
end $$;

create or replace function public.get_broadcast_studio_overlays(p_broadcast_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_b famo_private.broadcasts;
  v_m famo_private.broadcast_members;
  v_row public.broadcast_studio_overlays;
begin
  if v_actor is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_b from famo_private.broadcasts where id = p_broadcast_id;
  if not found then
    return jsonb_build_object('media_layer', null, 'text_layer', null, 'poll_pos', null);
  end if;
  if v_b.visibility = 'private' and v_b.host_id <> v_actor then
    select * into v_m from famo_private.broadcast_members where broadcast_id = v_b.id and user_id = v_actor;
    if not found or not coalesce(v_m.admitted, false) then
      raise exception 'broadcast_access_denied';
    end if;
  end if;

  select * into v_row from public.broadcast_studio_overlays where broadcast_id = p_broadcast_id;
  if not found then
    return jsonb_build_object('media_layer', null, 'text_layer', null, 'poll_pos', null, 'updated_at', null);
  end if;
  return jsonb_build_object(
    'media_layer', v_row.media_layer,
    'text_layer', v_row.text_layer,
    'poll_pos', v_row.poll_pos,
    'updated_at', v_row.updated_at
  );
end;
$$;

create or replace function public.save_broadcast_studio_overlays(p_broadcast_id uuid, p_patch jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_b famo_private.broadcasts;
  v_m famo_private.broadcast_members;
  v_existing public.broadcast_studio_overlays;
  v_media jsonb;
  v_text jsonb;
  v_poll jsonb;
  v_raw jsonb;
  v_x numeric;
  v_y numeric;
  v_w numeric;
  v_op numeric;
  v_sc numeric;
  v_row public.broadcast_studio_overlays;
begin
  if v_actor is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_b from famo_private.broadcasts where id = p_broadcast_id for update;
  if not found then
    raise exception 'broadcast_not_found';
  end if;

  if v_b.host_id <> v_actor then
    select * into v_m from famo_private.broadcast_members where broadcast_id = v_b.id and user_id = v_actor;
    if not found or not coalesce(v_m.admitted, false) or not coalesce(v_m.moderator, false) or v_m.joined_at is null then
      raise exception 'broadcast_host_required';
    end if;
  end if;

  select * into v_existing from public.broadcast_studio_overlays where broadcast_id = p_broadcast_id;
  v_media := v_existing.media_layer;
  v_text := v_existing.text_layer;
  v_poll := v_existing.poll_pos;

  if p_patch ? 'media_layer' then
    v_raw := p_patch->'media_layer';
    if v_raw is null or jsonb_typeof(v_raw) = 'null' then
      v_media := null;
    elsif jsonb_typeof(v_raw) = 'object' and length(trim(coalesce(v_raw->>'url', ''))) between 8 and 1000 then
      v_x := least(0.95, greatest(0.05, coalesce(nullif(v_raw->>'x', '')::numeric, 0.5)));
      v_y := least(0.90, greatest(0.10, coalesce(nullif(v_raw->>'y', '')::numeric, 0.34)));
      v_w := least(75, greatest(18, coalesce(nullif(v_raw->>'widthPct', '')::numeric, 38)));
      v_op := least(1, greatest(0.25, coalesce(nullif(v_raw->>'opacity', '')::numeric, 1)));
      v_media := jsonb_build_object(
        'url', trim(v_raw->>'url'),
        'kind', case when lower(coalesce(v_raw->>'kind', 'image')) = 'video' then 'video' else 'image' end,
        'x', round(v_x, 4),
        'y', round(v_y, 4),
        'widthPct', round(v_w, 1),
        'opacity', round(v_op, 2),
        'muted', coalesce((v_raw->>'muted')::boolean, true),
        'loop', coalesce((v_raw->>'loop')::boolean, true),
        'name', left(trim(coalesce(v_raw->>'name', '')), 120)
      );
    else
      raise exception 'broadcast_invalid';
    end if;
  end if;

  if p_patch ? 'text_layer' then
    v_raw := p_patch->'text_layer';
    if v_raw is null or jsonb_typeof(v_raw) = 'null' then
      v_text := null;
    elsif jsonb_typeof(v_raw) = 'object' and length(trim(coalesce(v_raw->>'title', ''))) between 1 and 140 then
      v_x := least(0.95, greatest(0.05, coalesce(nullif(v_raw->>'x', '')::numeric, 0.5)));
      v_y := least(0.90, greatest(0.10, coalesce(nullif(v_raw->>'y', '')::numeric, 0.24)));
      v_sc := least(1.45, greatest(0.75, coalesce(nullif(v_raw->>'scale', '')::numeric, 1)));
      v_text := jsonb_build_object(
        'templateId', case when (v_raw->>'templateId') in ('chat_bubble', 'royal_gold', 'neon_pulse', 'breaking_news', 'glass_minimal') then v_raw->>'templateId' else 'chat_bubble' end,
        'title', left(trim(v_raw->>'title'), 140),
        'subtitle', left(trim(coalesce(v_raw->>'subtitle', '')), 180),
        'x', round(v_x, 4),
        'y', round(v_y, 4),
        'scale', round(v_sc, 2)
      );
    else
      raise exception 'broadcast_invalid';
    end if;
  end if;

  if p_patch ? 'poll_pos' then
    v_raw := p_patch->'poll_pos';
    if v_raw is null or jsonb_typeof(v_raw) = 'null' then
      v_poll := null;
    elsif jsonb_typeof(v_raw) = 'object' then
      v_x := least(0.92, greatest(0.02, coalesce(nullif(v_raw->>'x', '')::numeric, 0.04)));
      v_y := least(0.86, greatest(0.12, coalesce(nullif(v_raw->>'y', '')::numeric, 0.22)));
      v_poll := jsonb_build_object(
        'x', round(v_x, 4),
        'y', round(v_y, 4)
      );
    else
      raise exception 'broadcast_invalid';
    end if;
  end if;

  insert into public.broadcast_studio_overlays (broadcast_id, media_layer, text_layer, poll_pos, updated_by, updated_at)
  values (p_broadcast_id, v_media, v_text, v_poll, v_actor, now())
  on conflict (broadcast_id) do update
    set media_layer = excluded.media_layer,
        text_layer = excluded.text_layer,
        poll_pos = excluded.poll_pos,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
  returning * into v_row;

  return jsonb_build_object(
    'media_layer', v_row.media_layer,
    'text_layer', v_row.text_layer,
    'poll_pos', v_row.poll_pos,
    'updated_at', v_row.updated_at
  );
end;
$$;

grant execute on function public.get_broadcast_studio_overlays(uuid) to authenticated;
grant execute on function public.save_broadcast_studio_overlays(uuid, jsonb) to authenticated;
