-- Package 5.6C: Persist vertical padding/thickness (`padY`) and lower min `scale` (`0.65`) for text_layer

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
  v_pady numeric;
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
        'paused', coalesce((v_raw->>'paused')::boolean, false),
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
      v_sc := least(1.45, greatest(0.65, coalesce(nullif(v_raw->>'scale', '')::numeric, 1)));
      v_pady := least(18, greatest(1, coalesce(nullif(v_raw->>'padY', '')::numeric, 6)));
      v_text := jsonb_build_object(
        'templateId', case when (v_raw->>'templateId') in ('chat_bubble', 'royal_gold', 'neon_pulse', 'breaking_news', 'glass_minimal') then v_raw->>'templateId' else 'chat_bubble' end,
        'fontId', case when (v_raw->>'fontId') in ('cairo', 'tajawal', 'changa', 'amiri', 'aref', 'mono') then v_raw->>'fontId' else 'cairo' end,
        'textColor', case when coalesce(v_raw->>'textColor', '') ~ '^#[0-9a-fA-F]{6}$' then lower(v_raw->>'textColor') else '#ffffff' end,
        'title', left(trim(v_raw->>'title'), 140),
        'subtitle', left(trim(coalesce(v_raw->>'subtitle', '')), 180),
        'x', round(v_x, 4),
        'y', round(v_y, 4),
        'scale', round(v_sc, 2),
        'padY', round(v_pady, 1)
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
