-- Immediate operational rollback: disable enforcement without losing authored data.
update famo_private.quality_gate_config set enabled=false where singleton;
-- Full schema rollback after the compatible frontend is withdrawn:
drop policy quality_profile_read on public.profiles;
drop trigger quality_post_create on public.posts;
drop trigger quality_photo_create on public.photos;
drop trigger quality_room_create on public.live_rooms;
drop trigger quality_family_join on public.agency_memberships;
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
        -- Exclude blocked/inactive users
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
  from public.agencies a where a.id=p_family and a.is_active=true and a.banned_at is null and p_user is not null;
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
     'owner',jsonb_build_object('id',p.id,'name',p.name,'profile_id',p.profile_id),
     'participant_count',presence.n) as item
   from public.live_rooms r join public.profiles p on p.id=r.owner_user_id
   cross join lateral (select count(*) n from public.live_room_participants a
     where a.room_id=r.id and a.left_at is null and a.last_seen_at>now()-interval '2 minutes'
     and not coalesce(a.is_banned,false)) presence
   where (coalesce(p_search,'')='' or r.title ilike '%'||p_search||'%' or p.name ilike '%'||p_search||'%'
     or r.public_room_id::text=p_search or r.id::text=p_search or p.profile_id::text=p_search)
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
create or replace view public.v_profiles_discover as  SELECT profile_id,
    name,
    gender,
    age,
    avatar_url,
    living_in,
    "from",
    created_at
   FROM profiles pr
  WHERE (COALESCE(is_blocked, false) = false)
  ORDER BY created_at DESC NULLS LAST;
create or replace view public.v_user_profile_with_wallet as  SELECT p.id,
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
     LEFT JOIN wallets w ON ((w.user_id = p.id)));
create or replace view public.vw_discover as  SELECT profile_id,
    name,
    gender,
    age,
    avatar_url,
    living_in,
    created_at
   FROM profiles p;
drop function public.profile_quality_status();
drop function famo_private.quality_status(),famo_private.guard_quality_create();
drop function famo_private.quality_can_read_profile(uuid);
drop function famo_private.quality_can_browse();
drop function famo_private.quality_existing(uuid),famo_private.quality_complete(uuid),famo_private.quality_enabled();
drop table famo_private.quality_gate_config;
-- No profile, room, membership, photo or post data is deleted.
