-- Deploy disabled, publish compatible frontend, then activate separately.
set lock_timeout = '3s';
create table famo_private.quality_gate_config (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  existing_before timestamptz not null default now()
);
alter table famo_private.quality_gate_config enable row level security;
revoke all on famo_private.quality_gate_config from public, anon, authenticated;
insert into famo_private.quality_gate_config default values;

create function famo_private.quality_enabled() returns boolean
language sql stable security definer set search_path='' as $$
  select enabled from famo_private.quality_gate_config where singleton;
$$;
create function famo_private.quality_complete(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.profiles p where p.id=p_user
    and nullif(btrim(p.name),'') is not null
    and nullif(btrim(p.avatar_url),'') is not null);
$$;
create function famo_private.quality_existing(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users u cross join famo_private.quality_gate_config c
    where u.id=p_user and u.created_at<c.existing_before);
$$;
create function famo_private.quality_can_browse() returns boolean
language sql stable security definer set search_path='' as $$
  select not famo_private.quality_enabled() or auth.uid() is null
    or famo_private.quality_complete(auth.uid()) or famo_private.quality_existing(auth.uid());
$$;
create function famo_private.quality_can_read_profile(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select not famo_private.quality_enabled() or p_user=auth.uid()
    or (famo_private.quality_can_browse() and (famo_private.quality_complete(p_user)
      or exists(select 1 from public.profiles p where p.id=auth.uid() and (p.isadmin or p.staff_role is not null))));
$$;
create function famo_private.quality_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'authentication_required' using errcode='42501'; end if;
  return (select jsonb_build_object('enabled',famo_private.quality_enabled(),
    'complete',famo_private.quality_complete(auth.uid()),'existing',famo_private.quality_existing(auth.uid()),
    'name',p.name,'avatar_url',p.avatar_url,'profile_exists',p.id is not null)
    from (select auth.uid() id) u left join public.profiles p on p.id=u.id);
end $$;
create function public.profile_quality_status() returns jsonb
language sql stable security invoker set search_path='' as $$ select famo_private.quality_status(); $$;

-- Quality is checked on writes, including legacy SECURITY DEFINER callers.
-- This is independent of the deferred general posts privacy/RLS milestone.
create function famo_private.guard_quality_create() returns trigger
language plpgsql security definer set search_path='' as $$
declare target_id uuid;
begin
  if not famo_private.quality_enabled() then return new; end if;
  -- Membership departure and unrelated metadata updates must remain possible.
  if tg_op='UPDATE' then
    if to_jsonb(new)->>'left_at' is not null or
       (to_jsonb(old)->>'left_at' is null and to_jsonb(old)->>'user_id'=to_jsonb(new)->>'user_id'
        and to_jsonb(old)->>'agency_id'=to_jsonb(new)->>'agency_id') then return new; end if;
  end if;
  target_id := (to_jsonb(new)->>tg_argv[0])::uuid;
  if not famo_private.quality_complete(target_id)
     or (auth.uid() is not null and not famo_private.quality_complete(auth.uid())) then
    raise exception 'profile_quality_required' using errcode='23514';
  end if;
  if tg_table_name='live_rooms' and nullif(btrim(to_jsonb(new)->>'avatar_url'),'') is null then
    raise exception 'room_cover_required' using errcode='23514';
  end if;
  return new;
end $$;
create trigger quality_post_create before insert on public.posts for each row execute function famo_private.guard_quality_create('user_id');
create trigger quality_photo_create before insert on public.photos for each row execute function famo_private.guard_quality_create('user_id');
create trigger quality_room_create before insert on public.live_rooms for each row execute function famo_private.guard_quality_create('owner_user_id');
create trigger quality_family_join before insert or update on public.agency_memberships for each row execute function famo_private.guard_quality_create('user_id');

create policy quality_profile_read on public.profiles as restrictive for select to anon,authenticated
using (famo_private.quality_can_read_profile(id));

revoke all on function famo_private.quality_enabled(),famo_private.quality_complete(uuid),famo_private.quality_existing(uuid),famo_private.quality_can_browse(),famo_private.quality_can_read_profile(uuid),famo_private.quality_status(),famo_private.guard_quality_create(),public.profile_quality_status() from public,anon,authenticated;
grant execute on function famo_private.quality_can_read_profile(uuid),famo_private.quality_can_browse(),famo_private.quality_enabled(),famo_private.quality_complete(uuid) to anon,authenticated;
grant execute on function famo_private.quality_status(),public.profile_quality_status() to authenticated;

-- Existing definitions preserved except quality predicates and directory fields.
CREATE OR REPLACE FUNCTION public.search_profiles_rpc(p_query text DEFAULT NULL::text, p_min_age integer DEFAULT NULL::integer, p_max_age integer DEFAULT NULL::integer, p_gender text DEFAULT NULL::text, p_living_in text DEFAULT NULL::text, p_interests text[] DEFAULT NULL::text[], p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(profile_id bigint, name text, avatar_url text, age integer, gender text, living_in text, "from" text, country_code text, is_active boolean, last_seen timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
    RETURN QUERY
    SELECT 
        p.profile_id,
        p.name,
        p.avatar_url,
        p.age,
        p.gender,
        p.living_in,
        p."from",
        p.living_in_code as country_code,
        (NOT COALESCE(p.is_blocked, false)) as is_active,
        p.last_seen
    FROM profiles p
    WHERE 
        famo_private.quality_can_browse()
        AND (not famo_private.quality_enabled() or famo_private.quality_complete(p.id))
        AND -- Exclude blocked/inactive users
        (p.is_blocked IS FALSE OR p.is_blocked IS NULL)
        
        -- Text Search (Name)
        AND (
            p_query IS NULL 
            OR p_query = '' 
            OR p.name ILIKE '%' || p_query || '%'
            -- OR p.search_tsv @@ plainto_tsquery('simple', p_query) -- Optional: deeper search
        )
        
        -- Age Filters
        AND (p_min_age IS NULL OR p.age >= p_min_age)
        AND (p_max_age IS NULL OR p.age <= p_max_age)
        
        -- Gender Filter
        AND (p_gender IS NULL OR p_gender = 'all' OR p.gender = p_gender)
        
        -- Location Filter
        AND (
            p_living_in IS NULL 
            OR p_living_in = ''
            OR p.living_in ILIKE '%' || p_living_in || '%'
            OR p.living_in_code = p_living_in
        )
        
        -- Interests Filter (contains any)
        AND (
            p_interests IS NULL 
            OR p_interests = ARRAY[]::text[]
            OR p.interests && p_interests
        )
    ORDER BY p.last_seen DESC NULLS LAST, p.created_at DESC
    LIMIT p_limit
    OFFSET p_offset;
END;
$function$
;
CREATE OR REPLACE FUNCTION famo_private.family_role(p_family uuid, p_user uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when a.owner_user_id = p_user then 'leader'
    when exists(select 1 from public.agency_memberships m where m.agency_id=a.id and m.user_id=p_user and m.left_at is null) then
      case when exists(select 1 from public.agency_chat_admins r where r.agency_id=a.id and r.user_id=p_user and r.is_active=true and r.revoked_at is null)
        then 'moderator' else 'member' end
    else null end
  from public.agencies a where a.id=p_family and a.is_active=true and a.banned_at is null and p_user is not null
    and (not famo_private.quality_enabled() or famo_private.quality_complete(p_user));
$function$
;
CREATE OR REPLACE FUNCTION famo_private.admin_rooms_directory(p_search text, p_filters jsonb, p_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not famo_private.can_manage_rooms() then raise exception 'room_management_required' using errcode='42501'; end if;
 if p_page is null or p_page<0 or p_page>100000 or p_filters is null or jsonb_typeof(p_filters)<>'object' then
   raise exception 'invalid_directory_request' using errcode='22023';
 end if;
 return (
 with matching as (
   select r.created_at,r.id,to_jsonb(r)-array['pin_hash','lock_pin'] || jsonb_build_object(
     'owner',jsonb_build_object('id',p.id,'name',p.name,'profile_id',p.profile_id,'avatar_url',p.avatar_url),
     'participant_count',presence.n) as item
   from public.live_rooms r join public.profiles p on p.id=r.owner_user_id
   cross join lateral (select count(*) n from public.live_room_participants a
     where a.room_id=r.id and a.left_at is null and a.last_seen_at>now()-interval '2 minutes'
     and not coalesce(a.is_banned,false)) presence
   where (coalesce(p_search,'')='' or r.title ilike '%'||p_search||'%' or p.name ilike '%'||p_search||'%'
     or r.public_room_id::text=p_search or r.id::text=p_search or p.profile_id::text=p_search)
   and (coalesce(p_filters->>'quality','')='' 
     or (p_filters->>'quality'='profile' and nullif(btrim(p.avatar_url),'') is null)
     or (p_filters->>'quality'='cover' and nullif(btrim(r.avatar_url),'') is null)
     or (p_filters->>'quality'='ready' and famo_private.quality_complete(p.id) and nullif(btrim(r.avatar_url),'') is not null)
     or (p_filters->>'quality'='attention' and (not famo_private.quality_complete(p.id) or nullif(btrim(r.avatar_url),'') is null)))
   and (coalesce(p_filters->>'status','')='' or r.status=p_filters->>'status')
   and (coalesce(p_filters->>'visibility','')='' or r.visibility=p_filters->>'visibility')
   and (coalesce(p_filters->>'category','')='' or r.category=p_filters->>'category')
   and (coalesce(p_filters->>'owner','')='' or p.name ilike '%'||(p_filters->>'owner')||'%' or p.profile_id::text=p_filters->>'owner')
   and (coalesce(p_filters->>'presence','')='' or (p_filters->>'presence'='online' and presence.n>0)
     or (p_filters->>'presence'='offline' and presence.n=0))
   and (coalesce(p_filters->>'missing','')='' or (p_filters->>'missing'='cover' and nullif(btrim(r.avatar_url),'') is null)
     or (p_filters->>'missing'='background' and nullif(btrim(r.background_url),'') is null))
 ), paged as (
   select * from matching order by
     case when p_filters->>'sort'='oldest' then created_at end asc,
     case when coalesce(p_filters->>'sort','newest')<>'oldest' then created_at end desc,id
   limit 20 offset p_page*20
 )
 select jsonb_build_object('count',(select count(*) from matching),'rooms',coalesce((select jsonb_agg(item) from paged),'[]'::jsonb))
 );
end $function$
;
create or replace view public.v_profiles_discover as SELECT profile_id,
    name,
    gender,
    age,
    avatar_url,
    living_in,
    "from",
    created_at
   FROM profiles pr
  WHERE famo_private.quality_can_browse() AND (not famo_private.quality_enabled() OR famo_private.quality_complete(pr.id)) AND (COALESCE(is_blocked, false) = false)
  ORDER BY created_at DESC NULLS LAST;
create or replace view public.v_user_profile_with_wallet as SELECT p.id,
    p.profile_id,
    p.name,
    p.gender,
    p.age,
    p."from",
    p.bio,
    p.interests,
    p.plan,
    p.verified,
    p.last_seen,
    p.settings,
    p.referral_code,
    p.referred_by,
    p.created_at,
    p.updated_at,
    p.avatar_url,
    p.isadmin,
    p.occupation,
    p.lookingfor,
    p.living_in,
    p.country,
    p.search_tsv,
    p.marital_status,
    p.from_country_code,
    p.living_in_country_code,
    p.living_in_code,
    p.from_code,
    p.marital,
    p.is_active_at,
    p.is_blocked,
    p.vip_number,
    p.is_vip,
    p.vip_until,
    p.last_seen_at,
    p.is_agent,
    p.staff_role,
    w.coins,
    w.gems,
    w.level,
    w.xp
   FROM (profiles p
     LEFT JOIN wallets w ON ((w.user_id = p.id))) WHERE famo_private.quality_can_read_profile(p.id);
create or replace view public.vw_discover as SELECT profile_id,
    name,
    gender,
    age,
    avatar_url,
    living_in,
    created_at
   FROM profiles p WHERE famo_private.quality_can_browse() AND (not famo_private.quality_enabled() OR famo_private.quality_complete(p.id));
