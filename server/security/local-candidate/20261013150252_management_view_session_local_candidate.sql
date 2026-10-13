-- LOCAL ONLY. Additive to the exact complete Competition/Admin checkpoint.
-- Existing role/capability/Family predicates and all projected columns remain unchanged.
do $$begin
 if session_user<>'competition_test' or inet_server_addr() is distinct from '127.0.0.1'::inet
 then raise exception 'management_session_local_only';end if;
end$$;

create function famo_private.management_session_active() returns boolean
language plpgsql stable security definer set search_path='' as $$
declare
 claims jsonb:=auth.jwt(); actor uuid:=auth.uid(); sid uuid;
begin
 -- These claims are supplied by the trusted JWT verifier, never by request parameters.
 if actor is null or claims->>'sub' is distinct from actor::text
 or claims->>'role' is distinct from 'authenticated'
 or coalesce(claims->>'is_anonymous','false')<>'false'
 or jsonb_typeof(claims->'exp') is distinct from 'number'
 or coalesce(claims->>'session_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
 then return false;end if;
 if (claims->>'exp')::numeric<=extract(epoch from statement_timestamp()) then return false;end if;
 sid:=(claims->>'session_id')::uuid;
 -- Statement-snapshot read authorization; Competition writes retain their separate commit fence.
 return exists(
  select 1 from auth.sessions s join auth.users a on a.id=s.user_id
  join public.profiles p on p.id=a.id
  where s.id=sid and s.user_id=actor
   and (s.not_after is null or s.not_after>statement_timestamp())
   and a.deleted_at is null and (a.banned_until is null or a.banned_until<=statement_timestamp())
   and not coalesce(p.is_blocked,false)
   and not exists(select 1 from public.user_bans b where b.user_id=actor and b.is_active
    and (b.banned_until is null or b.banned_until>statement_timestamp()))
   and exists(select 1 from auth.refresh_tokens r where r.session_id=s.id and not r.revoked)
 );
end$$;
alter function famo_private.management_session_active() owner to postgres;
revoke all on function famo_private.management_session_active() from public,anon,authenticated,service_role;
grant execute on function famo_private.management_session_active() to authenticated,service_role;

CREATE OR REPLACE VIEW public.v_users_admin WITH (security_barrier=true,security_invoker=false) AS
SELECT p.id AS user_uuid,
    au.email,
    p.profile_id,
    p.name,
    p.gender,
    p.age,
    p.bio,
    p.occupation,
    p.avatar_url,
    p.marital_status,
    p.lookingfor,
    p.interests,
    p.staff_role,
    p.from_code,
    p.living_in_code,
    p.is_vip,
    p.vip_number,
    p.plan,
    p.verified,
    p.isadmin,
    cf.name_en AS from_country,
    cl.name_en AS living_in_country,
    p.created_at AS profile_created_at,
    ( SELECT count(*) AS count
           FROM photos ph
          WHERE (ph.user_id = p.id)) AS photos_count,
    COALESCE(( SELECT json_agg(json_build_object('id', ph.id, 'url', ph.url, 'is_primary', ph.is_primary, 'is_public', ph.is_public, 'caption', ph.caption, 'created_at', ph.created_at)) AS json_agg
           FROM ( SELECT photos.id,
                    photos.user_id,
                    photos.profile_id,
                    photos.url,
                    photos.caption,
                    photos.is_primary,
                    photos.is_public,
                    photos.created_at
                   FROM photos
                  WHERE (photos.user_id = p.id)
                  ORDER BY photos.is_primary DESC, photos.created_at) ph), '[]'::json) AS photos
   FROM (((profiles p
     LEFT JOIN auth.users au ON ((au.id = p.id)))
     LEFT JOIN countries cf ON ((cf.code = p.from_code)))
     LEFT JOIN countries cl ON ((cl.code = p.living_in_code)))
  WHERE (SELECT famo_private.management_session_active()) AND ( SELECT famo_private.require_user_management_access() AS require_user_management_access);

CREATE OR REPLACE VIEW public.v_staff_users WITH (security_barrier=true,security_invoker=false) AS
SELECT p.id,
    p.name,
    p.avatar_url,
    p.staff_role,
    p.profile_id,
    COALESCE(sup.can_manage_agencies, rp.can_manage_agencies, false) AS can_manage_agencies,
    COALESCE(sup.can_manage_withdrawals, rp.can_manage_withdrawals, false) AS can_manage_withdrawals,
    COALESCE(sup.can_manage_rooms, rp.can_manage_rooms, false) AS can_manage_rooms,
    COALESCE(sup.can_manage_users, rp.can_manage_users, false) AS can_manage_users,
    COALESCE(sup.can_manage_banners, rp.can_manage_banners, false) AS can_manage_banners,
    COALESCE(sup.can_send_notifications, rp.can_send_notifications, false) AS can_send_notifications,
    COALESCE(sup.can_manage_finance, rp.can_manage_finance, false) AS can_manage_finance,
    COALESCE(sup.can_manage_gifts, rp.can_manage_gifts, false) AS can_manage_gifts,
    COALESCE(sup.can_manage_rewards, rp.can_manage_rewards, false) AS can_manage_rewards,
    COALESCE(sup.can_manage_plans, rp.can_manage_plans, false) AS can_manage_plans,
    COALESCE(sup.can_manage_coins, rp.can_manage_coins, false) AS can_manage_coins,
    COALESCE(sup.can_manage_reports, rp.can_manage_reports, false) AS can_manage_reports,
    COALESCE(sup.can_manage_settings, rp.can_manage_settings, false) AS can_manage_settings,
    COALESCE(sup.can_manage_seed, rp.can_manage_seed, false) AS can_manage_seed,
    COALESCE(sup.can_manage_tools, rp.can_manage_tools, false) AS can_manage_tools,
    COALESCE(sup.can_manage_staff, rp.can_manage_staff, false) AS can_manage_staff,
    (sup.user_id IS NOT NULL) AS has_individual_permissions
   FROM ((profiles p
     LEFT JOIN admin_role_permissions rp ON ((rp.role = p.staff_role)))
     LEFT JOIN staff_user_permissions sup ON ((sup.user_id = p.id)))
  WHERE (SELECT famo_private.management_session_active()) AND ((p.staff_role IS NOT NULL) AND (auth.uid() IS NOT NULL) AND ((p.id = auth.uid()) OR is_staff_member()));

CREATE OR REPLACE VIEW public.v_agencies_with_members_count WITH (security_barrier=true,security_invoker=false) AS
SELECT a.id,
    a.name,
    a.owner_user_id,
    a.is_active,
    a.created_at,
    a.agency_code,
    a.banned_at,
    a.ban_reason,
    count(m.id) FILTER (WHERE (m.left_at IS NULL)) AS members_count
   FROM (agencies a
     LEFT JOIN agency_memberships m ON ((m.agency_id = a.id)))
  WHERE (SELECT famo_private.management_session_active()) AND ((auth.uid() IS NOT NULL) AND ((a.owner_user_id = auth.uid()) OR is_staff_member()))
  GROUP BY a.id;
