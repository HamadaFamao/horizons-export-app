-- Phase 1: Audio & Music Copyright Policy (60s user clip cap, staff-only global approval, DMCA auto-mute)

alter table public.platform_audio_tracks
  add column if not exists global_review_status text not null default 'none',
  add column if not exists rights_confirmed boolean not null default false;

create or replace function public.register_user_audio_track(
  p_title text,
  p_audio_url text,
  p_artist_name text default null::text,
  p_original_source text default null::text,
  p_source_url text default null::text,
  p_duration_sec integer default 0,
  p_visibility text default 'personal'::text,
  p_category text default 'community'::text,
  p_cover_url text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_title text := left(btrim(coalesce(p_title, '')), 180);
  v_audio_url text := split_part(btrim(coalesce(p_audio_url, '')), '?', 1);
  v_is_staff boolean := famo_private.p4_is_staff();
  v_req_global boolean := (lower(btrim(coalesce(p_visibility, 'personal'))) = 'global');
  v_vis text := case
    when v_is_staff and v_req_global then 'global'
    else 'personal'
  end;
  v_review text := case
    when v_is_staff and v_req_global then 'approved'
    when v_req_global then 'pending'
    else 'none'
  end;
  v_cat text := lower(btrim(coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'community')));
  v_dur int;
  v_prof public.profiles%rowtype;
  v_artist text;
  v_orig_source text;
  v_src_url text := nullif(left(btrim(coalesce(p_source_url, '')), 1000), '');
  v_cover text := nullif(left(btrim(coalesce(p_cover_url, '')), 1000), '');
  v_host text;
  v_track public.platform_audio_tracks%rowtype;
  v_save_cnt bigint;
  v_item jsonb;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  if v_title = '' then
    raise exception 'title_required' using errcode = '22023';
  end if;

  if v_audio_url = '' or strpos(v_audio_url, '..') > 0 then
    raise exception 'invalid_audio_url' using errcode = '22023';
  end if;

  select value into v_host
    from public.app_settings
   where key = 'post_storage_public_host';
  v_host := coalesce(v_host, 'wymywyrdahtahkfxxkkt.supabase.co');

  if v_audio_url !~ ('^https://' || replace(v_host, '.', '\.') || '/storage/v1/object/public/room-songs/user-audio/' || v_uid::text || '/.+$') then
    raise exception 'invalid_audio_storage_path' using errcode = '42501';
  end if;

  select * into v_prof from public.profiles where id = v_uid;
  if not found or coalesce(v_prof.is_blocked, false) then
    raise exception 'account_unavailable' using errcode = '42501';
  end if;

  if v_cat not in ('ambient', 'upbeat', 'arabic', 'chill', 'gaming', 'sfx', 'community', 'pop', 'hiphop', 'classical', 'electronic', 'podcast', 'other') then
    v_cat := 'community';
  end if;

  if not v_is_staff and v_cat <> 'podcast' and coalesce(p_duration_sec, 0) > 65 then
    raise exception 'audio_clip_duration_exceeded' using errcode = '22023';
  end if;

  v_dur := case
    when coalesce(p_duration_sec, 0) <= 0 then 30
    when not v_is_staff and v_cat = 'podcast' then least(p_duration_sec, 1800)
    when not v_is_staff then least(p_duration_sec, 65)
    else least(p_duration_sec, 7200)
  end;

  v_artist := left(
    coalesce(
      nullif(btrim(coalesce(p_artist_name, '')), ''),
      nullif(btrim(coalesce(p_original_source, '')), ''),
      nullif(btrim(coalesce(v_prof.name, '')), ''),
      'Famo Creator'
    ),
    140
  );

  v_orig_source := left(
    coalesce(
      nullif(btrim(coalesce(p_original_source, '')), ''),
      nullif(btrim(coalesce(p_artist_name, '')), ''),
      nullif(btrim(coalesce(v_prof.name, '')), ''),
      'مكتبة المستخدم'
    ),
    200
  );

  insert into public.platform_audio_tracks (
    title,
    artist_name,
    original_source,
    source_url,
    category,
    track_kind,
    audio_url,
    cover_url,
    duration_sec,
    visibility,
    global_review_status,
    rights_confirmed,
    license_type,
    copyright_holder,
    attribution_text,
    allowed_in_rooms,
    allowed_in_posts,
    allowed_for_commercial,
    is_active,
    is_muted_dmca,
    uploaded_by
  )
  values (
    v_title,
    v_artist,
    v_orig_source,
    v_src_url,
    v_cat,
    case when v_cat = 'sfx' then 'sfx' else 'music' end,
    v_audio_url,
    v_cover,
    v_dur,
    v_vis,
    v_review,
    true,
    'user_uploaded',
    coalesce(nullif(btrim(coalesce(v_prof.name, '')), ''), 'Famo Creator'),
    'Uploaded by ' || coalesce(nullif(btrim(coalesce(v_prof.name, '')), ''), 'Famo Creator'),
    true,
    true,
    true,
    true,
    false,
    v_uid
  )
  on conflict (audio_url) do update
  set
    title = excluded.title,
    artist_name = excluded.artist_name,
    original_source = excluded.original_source,
    source_url = coalesce(excluded.source_url, public.platform_audio_tracks.source_url),
    cover_url = coalesce(excluded.cover_url, public.platform_audio_tracks.cover_url),
    duration_sec = excluded.duration_sec,
    visibility = excluded.visibility,
    global_review_status = excluded.global_review_status,
    rights_confirmed = true,
    category = excluded.category,
    is_active = true
  where public.platform_audio_tracks.uploaded_by = v_uid
  returning * into v_track;

  if v_track.id is null then
    raise exception 'audio_url_conflict' using errcode = '23505';
  end if;

  insert into public.user_saved_audio_tracks (user_id, track_id)
  values (v_uid, v_track.id)
  on conflict (user_id, track_id) do nothing;

  select count(*)::bigint
    into v_save_cnt
    from public.user_saved_audio_tracks
   where track_id = v_track.id;

  update public.platform_audio_tracks
     set save_count = v_save_cnt
   where id = v_track.id;

  v_item := jsonb_build_object(
    'id', v_track.id,
    'title', v_track.title,
    'title_ar', v_track.title_ar,
    'artist_name', v_track.artist_name,
    'original_source', v_track.original_source,
    'source_url', v_track.source_url,
    'category', v_track.category,
    'track_kind', v_track.track_kind,
    'audio_url', v_track.audio_url,
    'cover_url', v_track.cover_url,
    'duration_sec', v_track.duration_sec,
    'visibility', v_track.visibility,
    'global_review_status', v_track.global_review_status,
    'license_type', v_track.license_type,
    'attribution_text', v_track.attribution_text,
    'allowed_in_rooms', v_track.allowed_in_rooms,
    'allowed_in_posts', v_track.allowed_in_posts,
    'play_count', v_track.play_count,
    'save_count', v_save_cnt,
    'uploaded_by', v_uid,
    'publisher_name', coalesce(nullif(btrim(v_prof.name), ''), 'Famo Creator'),
    'publisher_username', coalesce(nullif(btrim(v_prof.settings->>'username'), ''), v_prof.profile_id::text),
    'publisher_avatar', v_prof.avatar_url,
    'is_saved_by_me', true,
    'is_owned_by_me', true,
    'created_at', v_track.created_at
  );

  return v_item || jsonb_build_object(
    'ok', true,
    'success', true,
    'track_id', v_track.id,
    'pending_review', (v_track.global_review_status = 'pending'),
    'track', v_item
  );
end;
$function$;

create or replace function public.publish_audio_track_to_global(
  p_track_id uuid,
  p_original_source text default null::text,
  p_artist_name text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_is_staff boolean := famo_private.p4_is_staff();
  v_track public.platform_audio_tracks%rowtype;
  v_count bigint;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select * into v_track
    from public.platform_audio_tracks
   where id = p_track_id
     and is_active = true
     and is_muted_dmca = false
   for update;

  if not found then
    raise exception 'track_not_found' using errcode = 'P0002';
  end if;

  if v_track.uploaded_by is distinct from v_uid and not v_is_staff then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.platform_audio_tracks
     set visibility = case when v_is_staff then 'global' else 'personal' end,
         global_review_status = case when v_is_staff then 'approved' else 'pending' end,
         original_source = coalesce(
           nullif(btrim(coalesce(p_original_source, '')), ''),
           nullif(btrim(coalesce(original_source, '')), ''),
           artist_name
         ),
         artist_name = coalesce(
           nullif(btrim(coalesce(p_artist_name, '')), ''),
           artist_name
         )
   where id = p_track_id
   returning * into v_track;

  insert into public.user_saved_audio_tracks (user_id, track_id)
  values (v_uid, p_track_id)
  on conflict (user_id, track_id) do nothing;

  select count(*)::bigint
    into v_count
    from public.user_saved_audio_tracks
   where track_id = p_track_id;

  update public.platform_audio_tracks
     set save_count = v_count
   where id = p_track_id;

  return jsonb_build_object(
    'ok', true,
    'success', true,
    'track_id', v_track.id,
    'visibility', v_track.visibility,
    'global_review_status', v_track.global_review_status,
    'pending_review', (v_track.global_review_status = 'pending'),
    'original_source', v_track.original_source,
    'artist_name', v_track.artist_name,
    'save_count', v_count
  );
end;
$function$;

create or replace function public.get_audio_library(
  p_scope text default 'global'::text,
  p_search text default null::text,
  p_category text default null::text,
  p_surface text default 'all'::text,
  p_limit integer default 80,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_scope text := lower(btrim(coalesce(nullif(btrim(coalesce(p_scope, '')), ''), 'global')));
  v_surface text := lower(btrim(coalesce(nullif(btrim(coalesce(p_surface, '')), ''), 'all')));
  v_cat text := nullif(lower(btrim(coalesce(p_category, ''))), '');
  v_search text := nullif(btrim(coalesce(p_search, '')), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 80), 250));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_result jsonb;
begin
  if v_scope in ('mine', 'personal', 'my', 'saved') and v_uid is null then
    return '[]'::jsonb;
  end if;

  if v_cat = 'all' then
    v_cat := null;
  end if;

  select coalesce(jsonb_agg(r.item order by r.rn), '[]'::jsonb)
    into v_result
  from (
    select
      row_number() over (
        order by
          case when v_scope in ('mine', 'personal', 'my', 'saved')
               then extract(epoch from coalesce(s_me.created_at, t.created_at))
               else 0
          end desc,
          case when v_scope not in ('mine', 'personal', 'my', 'saved') and t.track_kind = 'music'
               then 0
               else 1
          end asc,
          t.save_count desc,
          t.play_count desc,
          t.created_at desc,
          t.title asc
      ) as rn,
      jsonb_build_object(
        'id', t.id,
        'title', t.title,
        'title_ar', t.title_ar,
        'artist_name', t.artist_name,
        'original_source', coalesce(nullif(btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url,
        'category', t.category,
        'track_kind', t.track_kind,
        'audio_url', t.audio_url,
        'cover_url', t.cover_url,
        'duration_sec', t.duration_sec,
        'visibility', t.visibility,
        'global_review_status', t.global_review_status,
        'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'allowed_in_rooms', t.allowed_in_rooms,
        'allowed_in_posts', t.allowed_in_posts,
        'allowed_for_commercial', t.allowed_for_commercial,
        'play_count', t.play_count,
        'save_count', t.save_count,
        'uploaded_by', t.uploaded_by,
        'publisher_name', case
          when t.uploaded_by is null then null
          else coalesce(nullif(btrim(pr.name), ''), 'Famo Creator')
        end,
        'publisher_username', case
          when t.uploaded_by is null then null
          else coalesce(nullif(btrim(pr.settings->>'username'), ''), pr.profile_id::text)
        end,
        'publisher_avatar', case
          when t.uploaded_by is null then null
          else pr.avatar_url
        end,
        'is_saved_by_me', (s_me.user_id is not null),
        'is_owned_by_me', (v_uid is not null and t.uploaded_by = v_uid),
        'created_at', t.created_at
      ) as item
    from public.platform_audio_tracks t
    left join public.profiles pr
      on pr.id = t.uploaded_by
    left join public.user_saved_audio_tracks s_me
      on s_me.track_id = t.id
     and s_me.user_id = v_uid
    where t.is_active = true
      and t.is_muted_dmca = false
      and case
            when v_scope in ('mine', 'personal', 'my', 'saved')
              then (t.uploaded_by = v_uid or s_me.user_id is not null)
            when v_scope = 'community'
              then (t.visibility = 'global' and t.uploaded_by is not null)
            when v_scope = 'official'
              then (t.visibility = 'global' and t.uploaded_by is null)
            when v_scope = 'all'
              then (t.visibility = 'global' or (v_uid is not null and (t.uploaded_by = v_uid or s_me.user_id is not null)))
            else (t.visibility = 'global')
          end
      and case v_surface
            when 'posts' then t.allowed_in_posts = true
            when 'rooms' then t.allowed_in_rooms = true
            else (t.allowed_in_posts = true or t.allowed_in_rooms = true)
          end
      and (
        v_cat is null
        or (v_cat = 'music' and t.track_kind = 'music')
        or (v_cat = 'sfx' and (t.category = 'sfx' or t.track_kind = 'sfx'))
        or (v_cat = 'official' and t.uploaded_by is null)
        or (v_cat = 'community' and (t.category = 'community' or t.uploaded_by is not null))
        or t.category = v_cat
      )
      and (
        v_search is null
        or t.title ilike '%' || v_search || '%'
        or coalesce(t.title_ar, '') ilike '%' || v_search || '%'
        or t.artist_name ilike '%' || v_search || '%'
        or coalesce(t.original_source, '') ilike '%' || v_search || '%'
        or t.category ilike '%' || v_search || '%'
        or coalesce(pr.name, '') ilike '%' || v_search || '%'
        or coalesce(pr.settings->>'username', '') ilike '%' || v_search || '%'
      )
  ) r
  where r.rn > v_offset
    and r.rn <= v_offset + v_limit;

  return v_result;
end;
$function$;

create or replace function public.submit_audio_copyright_report(
  p_rights_holder text,
  p_details text,
  p_track_id uuid default null::uuid,
  p_room_id uuid default null::uuid,
  p_post_id uuid default null::uuid,
  p_evidence_url text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_rights_holder text := left(btrim(coalesce(p_rights_holder, '')), 300);
  v_details text := left(btrim(coalesce(p_details, '')), 4000);
  v_evidence_url text := nullif(left(btrim(coalesce(p_evidence_url, '')), 1000), '');
  v_track_id uuid := null;
  v_report_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  if v_rights_holder = '' then
    raise exception 'rights_holder_required' using errcode = '22023';
  end if;

  if v_details = '' then
    raise exception 'claim_details_required' using errcode = '22023';
  end if;

  if v_evidence_url is not null and v_evidence_url !~* '^https?://' then
    raise exception 'invalid_evidence_url' using errcode = '22023';
  end if;

  if p_track_id is not null then
    select pat.id
      into v_track_id
      from public.platform_audio_tracks pat
     where pat.id = p_track_id;
  end if;

  insert into public.audio_copyright_reports (
    reporter_id,
    track_id,
    room_id,
    post_id,
    rights_holder_name,
    claim_details,
    evidence_url,
    status
  )
  values (
    v_uid,
    v_track_id,
    p_room_id,
    p_post_id,
    v_rights_holder,
    v_details,
    v_evidence_url,
    'pending'
  )
  returning id into v_report_id;

  if v_track_id is not null then
    update public.platform_audio_tracks
       set is_muted_dmca = true,
           visibility = 'personal',
           global_review_status = 'rejected'
     where id = v_track_id
       and uploaded_by is not null;
  end if;

  return jsonb_build_object(
    'success', true,
    'report_id', v_report_id,
    'status', 'pending'
  );
end;
$function$;
