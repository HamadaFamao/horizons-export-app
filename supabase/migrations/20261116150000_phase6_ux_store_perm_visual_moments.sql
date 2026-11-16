-- Phase 6 Post-Testing UX, Store Staff Permission, Visual Content Card & Permissions Defaults
-- 1. Fix staff_user_permissions defaults (NULL inherits role) + add can_manage_store permission
-- 2. Update v_staff_users, has_staff_permission, and admin_update_staff_permissions (20-arg)
-- 3. Gate Store RPCs (premium_id_read/write, premium_auction_read/write) + admin_store_find_recipient with can_manage_store
-- 4. Bootstrap 'Famo Business Pages' card into famo_private.visual_items ('home.explore')

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. STAFF PERMISSIONS: FIX DEFAULTS & ADD can_manage_store
-- ----------------------------------------------------------------------------
ALTER TABLE public.staff_user_permissions
  ADD COLUMN IF NOT EXISTS can_manage_store boolean DEFAULT NULL;

ALTER TABLE public.staff_user_permissions
  ALTER COLUMN can_manage_business_pages SET DEFAULT NULL,
  ALTER COLUMN can_manage_ads_verification SET DEFAULT NULL,
  ALTER COLUMN can_manage_store SET DEFAULT NULL;

ALTER TABLE public.admin_role_permissions
  ADD COLUMN IF NOT EXISTS can_manage_store boolean DEFAULT false;

UPDATE public.admin_role_permissions
SET can_manage_store = true
WHERE role IN ('manager', 'admin', 'super_admin');

-- Fix rows that received DEFAULT false when columns were added in 20261116030000
UPDATE public.staff_user_permissions sup
SET can_manage_business_pages = true,
    can_manage_ads_verification = true,
    can_manage_store = true
FROM public.profiles p
WHERE p.id = sup.user_id
  AND (
    p.staff_role IN ('manager', 'admin', 'super_admin')
    OR COALESCE(p.isadmin, false) = true
    OR p.admin_role IN ('admin', 'manager')
  );

UPDATE public.staff_user_permissions sup
SET can_manage_business_pages = NULL,
    can_manage_ads_verification = NULL,
    can_manage_store = NULL
FROM public.profiles p
WHERE p.id = sup.user_id
  AND p.staff_role = 'moderator'
  AND sup.updated_by IS NULL;

-- ----------------------------------------------------------------------------
-- 2. UPDATE v_staff_users, has_staff_permission & admin_update_staff_permissions
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.v_staff_users AS
SELECT
  p.id,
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
  (sup.user_id IS NOT NULL) AS has_individual_permissions,
  COALESCE(sup.can_manage_business_pages, rp.can_manage_business_pages, false) AS can_manage_business_pages,
  COALESCE(sup.can_manage_ads_verification, rp.can_manage_ads_verification, false) AS can_manage_ads_verification,
  COALESCE(sup.can_manage_store, rp.can_manage_store, false) AS can_manage_store
FROM public.profiles p
LEFT JOIN public.admin_role_permissions rp ON rp.role = p.staff_role
LEFT JOIN public.staff_user_permissions sup ON sup.user_id = p.id
WHERE p.staff_role IS NOT NULL;

GRANT SELECT ON public.v_staff_users TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_staff_permission(p_user_id uuid, p_perm text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_row public.v_staff_users%rowtype;
  v_is_admin boolean;
  v_admin_role text;
  v_staff_role text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT isadmin, admin_role, staff_role
  INTO v_is_admin, v_admin_role, v_staff_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF COALESCE(v_is_admin, false)
     OR v_admin_role IN ('admin', 'manager')
     OR v_staff_role IN ('manager', 'super_admin', 'admin') THEN
    RETURN true;
  END IF;

  SELECT * INTO v_row FROM public.v_staff_users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  RETURN CASE p_perm
    WHEN 'can_manage_agencies' THEN COALESCE(v_row.can_manage_agencies, false)
    WHEN 'can_manage_withdrawals' THEN COALESCE(v_row.can_manage_withdrawals, false)
    WHEN 'can_manage_rooms' THEN COALESCE(v_row.can_manage_rooms, false)
    WHEN 'can_manage_users' THEN COALESCE(v_row.can_manage_users, false)
    WHEN 'can_manage_banners' THEN COALESCE(v_row.can_manage_banners, false)
    WHEN 'can_send_notifications' THEN COALESCE(v_row.can_send_notifications, false)
    WHEN 'can_manage_finance' THEN COALESCE(v_row.can_manage_finance, false)
    WHEN 'can_manage_gifts' THEN COALESCE(v_row.can_manage_gifts, false)
    WHEN 'can_manage_rewards' THEN COALESCE(v_row.can_manage_rewards, false)
    WHEN 'can_manage_plans' THEN COALESCE(v_row.can_manage_plans, false)
    WHEN 'can_manage_coins' THEN COALESCE(v_row.can_manage_coins, false)
    WHEN 'can_manage_reports' THEN COALESCE(v_row.can_manage_reports, false)
    WHEN 'can_manage_settings' THEN COALESCE(v_row.can_manage_settings, false)
    WHEN 'can_manage_seed' THEN COALESCE(v_row.can_manage_seed, false)
    WHEN 'can_manage_tools' THEN COALESCE(v_row.can_manage_tools, false)
    WHEN 'can_manage_staff' THEN COALESCE(v_row.can_manage_staff, false)
    WHEN 'can_manage_business_pages' THEN COALESCE(v_row.can_manage_business_pages, false)
    WHEN 'can_manage_ads_verification' THEN COALESCE(v_row.can_manage_ads_verification, false)
    WHEN 'can_manage_store' THEN COALESCE(v_row.can_manage_store, false)
    ELSE false
  END;
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_staff_permission(uuid, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean
);

CREATE OR REPLACE FUNCTION public.admin_update_staff_permissions(
  p_user_id uuid,
  p_can_manage_agencies boolean DEFAULT NULL,
  p_can_manage_withdrawals boolean DEFAULT NULL,
  p_can_manage_rooms boolean DEFAULT NULL,
  p_can_manage_users boolean DEFAULT NULL,
  p_can_manage_banners boolean DEFAULT NULL,
  p_can_send_notifications boolean DEFAULT NULL,
  p_can_manage_finance boolean DEFAULT NULL,
  p_can_manage_gifts boolean DEFAULT NULL,
  p_can_manage_rewards boolean DEFAULT NULL,
  p_can_manage_plans boolean DEFAULT NULL,
  p_can_manage_coins boolean DEFAULT NULL,
  p_can_manage_reports boolean DEFAULT NULL,
  p_can_manage_settings boolean DEFAULT NULL,
  p_can_manage_seed boolean DEFAULT NULL,
  p_can_manage_tools boolean DEFAULT NULL,
  p_can_manage_staff boolean DEFAULT NULL,
  p_can_manage_business_pages boolean DEFAULT NULL,
  p_can_manage_ads_verification boolean DEFAULT NULL,
  p_can_manage_store boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.has_staff_permission(auth.uid(), 'can_manage_staff')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  INSERT INTO public.staff_user_permissions (
    user_id,
    can_manage_agencies, can_manage_withdrawals, can_manage_rooms,
    can_manage_users, can_manage_banners, can_send_notifications,
    can_manage_finance, can_manage_gifts, can_manage_rewards,
    can_manage_plans, can_manage_coins, can_manage_reports,
    can_manage_settings, can_manage_seed, can_manage_tools,
    can_manage_staff, can_manage_business_pages, can_manage_ads_verification,
    can_manage_store,
    updated_at, updated_by
  )
  VALUES (
    p_user_id,
    COALESCE(p_can_manage_agencies, false),
    COALESCE(p_can_manage_withdrawals, false),
    COALESCE(p_can_manage_rooms, false),
    COALESCE(p_can_manage_users, false),
    COALESCE(p_can_manage_banners, false),
    COALESCE(p_can_send_notifications, false),
    COALESCE(p_can_manage_finance, false),
    COALESCE(p_can_manage_gifts, false),
    COALESCE(p_can_manage_rewards, false),
    COALESCE(p_can_manage_plans, false),
    COALESCE(p_can_manage_coins, false),
    COALESCE(p_can_manage_reports, false),
    COALESCE(p_can_manage_settings, false),
    COALESCE(p_can_manage_seed, false),
    COALESCE(p_can_manage_tools, false),
    COALESCE(p_can_manage_staff, false),
    COALESCE(p_can_manage_business_pages, false),
    COALESCE(p_can_manage_ads_verification, false),
    COALESCE(p_can_manage_store, false),
    now(), auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    can_manage_agencies         = COALESCE(p_can_manage_agencies, staff_user_permissions.can_manage_agencies),
    can_manage_withdrawals      = COALESCE(p_can_manage_withdrawals, staff_user_permissions.can_manage_withdrawals),
    can_manage_rooms            = COALESCE(p_can_manage_rooms, staff_user_permissions.can_manage_rooms),
    can_manage_users            = COALESCE(p_can_manage_users, staff_user_permissions.can_manage_users),
    can_manage_banners          = COALESCE(p_can_manage_banners, staff_user_permissions.can_manage_banners),
    can_send_notifications      = COALESCE(p_can_send_notifications, staff_user_permissions.can_send_notifications),
    can_manage_finance          = COALESCE(p_can_manage_finance, staff_user_permissions.can_manage_finance),
    can_manage_gifts            = COALESCE(p_can_manage_gifts, staff_user_permissions.can_manage_gifts),
    can_manage_rewards          = COALESCE(p_can_manage_rewards, staff_user_permissions.can_manage_rewards),
    can_manage_plans            = COALESCE(p_can_manage_plans, staff_user_permissions.can_manage_plans),
    can_manage_coins            = COALESCE(p_can_manage_coins, staff_user_permissions.can_manage_coins),
    can_manage_reports          = COALESCE(p_can_manage_reports, staff_user_permissions.can_manage_reports),
    can_manage_settings         = COALESCE(p_can_manage_settings, staff_user_permissions.can_manage_settings),
    can_manage_seed             = COALESCE(p_can_manage_seed, staff_user_permissions.can_manage_seed),
    can_manage_tools            = COALESCE(p_can_manage_tools, staff_user_permissions.can_manage_tools),
    can_manage_staff            = COALESCE(p_can_manage_staff, staff_user_permissions.can_manage_staff),
    can_manage_business_pages   = COALESCE(p_can_manage_business_pages, staff_user_permissions.can_manage_business_pages),
    can_manage_ads_verification = COALESCE(p_can_manage_ads_verification, staff_user_permissions.can_manage_ads_verification),
    can_manage_store            = COALESCE(p_can_manage_store, staff_user_permissions.can_manage_store),
    updated_at                  = now(),
    updated_by                  = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_staff_permissions(
  uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean,
  boolean, boolean, boolean, boolean
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. STORE PERMISSION ENFORCEMENT ON PREMIUM ID / AUCTION & RECIPIENT LOOKUP
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_store_find_recipient(p_profile_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_store')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF p_profile_id IS NULL OR p_profile_id <= 0 THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_uuid', p.id,
        'profile_id', p.profile_id,
        'name', p.name
      )
    )
    FROM (
      SELECT id, profile_id, name
      FROM public.profiles
      WHERE profile_id = p_profile_id
      LIMIT 2
    ) p
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_store_find_recipient(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.premium_id_read(p_kind text DEFAULT 'store'::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); ts timestamptz:=clock_timestamp(); result jsonb;
begin
 if actor is null then raise exception 'authentication_required';end if;
 if not (select enabled from premium_id_private.settings) then raise exception 'premium_id_unavailable';end if;
 if p_kind='store' then
  select coalesce(jsonb_agg(x order by x->>'number'),'[]'::jsonb) into result from (
   select jsonb_build_object('number',c.number,'tier',premium_id_private.tier(c.number),
    'coins30',premium_id_private.price(c.number,30),'coins365',premium_id_private.price(c.number,365),'priceVersion',1) x
   from premium_id_private.catalog c where c.listed and not c.exclusive
   and not exists(select 1 from premium_id_private.leases l where l.number=c.number and l.reserved_until>ts and l.revoked_at is null and l.released_at is null)
   and not exists(select 1 from premium_id_private.offers o where o.number=c.number and o.consumed_at is null and o.expires_at>ts)
   order by c.number limit 100) s;
 elsif p_kind='mine' then
  select jsonb_build_object('serverNow',ts,'canonicalId',(select profile_id from public.profiles where id=actor),
   'leases',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'number',l.number,'startsAt',l.starts_at,'expiresAt',l.expires_at,'reservedUntil',l.reserved_until,
    'suspended',l.suspended,'active',l.starts_at<=ts and ts<l.expires_at and not l.suspended,'coins30',case when c.exclusive or l.expires_at='infinity'::timestamptz then null else premium_id_private.price(l.number,30) end,
    'coins365',case when c.exclusive or l.expires_at='infinity'::timestamptz then null else premium_id_private.price(l.number,365) end)) from premium_id_private.leases l join premium_id_private.catalog c using(number) where l.user_id=actor and l.reserved_until>ts and l.revoked_at is null and l.released_at is null),'[]'::jsonb),
   'offers',coalesce((select jsonb_agg(jsonb_build_object('id',id,'number',number,'coins',coins,'days',days,'expiresAt',expires_at)) from premium_id_private.offers where user_id=actor and consumed_at is null and expires_at>ts),'[]'::jsonb)) into result;
 elsif p_kind='ownership' then
  if not (public.is_admin(actor) or public.has_staff_permission(actor, 'can_manage_store')) or not famo_private.profile_presentable(actor) then raise exception 'not_authorized';end if;
  select jsonb_build_object('serverNow',ts,'leases',coalesce(jsonb_agg(jsonb_build_object(
    'id',l.id,'number',l.number,'userId',l.user_id,'name',p.name,'originalId',p.profile_id,
    'startsAt',l.starts_at,'expiresAt',l.expires_at,'reservedUntil',l.reserved_until,
    'exclusive',c.exclusive,'listed',c.listed,
    'status',case when l.revoked_at is not null then 'revoked' when l.released_at is not null then 'released'
      when l.reserved_until<=ts then 'expired' when l.expires_at<=ts then 'grace'
      when l.suspended then 'suspended' else 'active' end,
    'source',case when exists(select 1 from premium_id_private.audit a where a.action='award' and a.details->'result'->>'leaseId'=l.id::text) then 'award' else 'purchase' end
   ) order by l.expires_at desc),'[]'::jsonb)) into result
   from premium_id_private.leases l join public.profiles p on p.id=l.user_id join premium_id_private.catalog c on c.number=l.number;
 elsif p_kind='offers' then
  if not (public.is_admin(actor) or public.has_staff_permission(actor, 'can_manage_store')) or not famo_private.profile_presentable(actor) then raise exception 'not_authorized';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'number',o.number,'name',p.name,'originalId',p.profile_id,'days',o.days,'coins',o.coins,'expiresAt',o.expires_at) order by o.expires_at),'[]'::jsonb)
  into result from premium_id_private.offers o join public.profiles p on p.id=o.user_id where o.consumed_at is null and o.expires_at>ts;
 elsif p_kind='admin' then
  if not (public.is_admin(actor) or public.has_staff_permission(actor, 'can_manage_store')) then raise exception 'not_authorized';end if;
  select coalesce(jsonb_agg(to_jsonb(c) order by number),'[]'::jsonb) into result from premium_id_private.catalog c;
 else raise exception 'invalid_action';end if;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION public.premium_id_write(p_action text, p_request_id uuid, p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
<<op>>
declare actor uuid:=auth.uid(); ts timestamptz; payload jsonb; previous premium_id_private.receipts%rowtype;
 c premium_id_private.catalog%rowtype; l premium_id_private.leases%rowtype; o premium_id_private.offers%rowtype;
 n text:=p_data->>'number'; days integer; coins integer; target uuid; result jsonb; lease_id uuid; end_at timestamptz;
begin
 if actor is null then raise exception 'authentication_required';end if;
 if not famo_private.profile_presentable(actor) then raise exception 'account_unavailable';end if;
 if p_data->>'expectedActor' is not null and p_data->>'expectedActor' is distinct from actor::text then raise exception 'account_changed';end if;
 if p_request_id is null or p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'invalid_request';end if;

 perform pg_catalog.pg_advisory_xact_lock(741934,1);
 ts:=clock_timestamp(); -- Re-read after a lock wait, never use a stale transaction timestamp.
 payload:=jsonb_build_object('action',p_action,'data',p_data);
 select * into previous from premium_id_private.receipts r where r.actor=op.actor and r.request_id=p_request_id;
 if found then
  if previous.payload<>payload then raise exception 'request_key_conflict';end if;
  return previous.result;
 end if;
 if not (select enabled and writes_enabled from premium_id_private.settings) then raise exception 'premium_id_writes_paused';end if;
 if p_action in('catalog','offer','release_offer','award','suspend','resume','revoke','end_grace') and not (public.is_admin(actor) or public.has_staff_permission(actor, 'can_manage_store')) then raise exception 'not_authorized';end if;
 if p_action='catalog' then
  perform premium_id_private.tier(n);
  if exists(select 1 from public.profiles where profile_id=n::bigint) then raise exception 'canonical_id_conflict';end if;
  insert into premium_id_private.catalog(number,exclusive,listed)
   values(n,coalesce((p_data->>'exclusive')::boolean,false) or (length(n)=4 and premium_id_private.tier(n)='Full repetition'),coalesce((p_data->>'listed')::boolean,false))
   on conflict(number) do update set exclusive=excluded.exclusive,listed=excluded.listed;
  -- Changing visibility cannot invalidate a previously confirmed quote silently.
  update premium_id_private.offers set consumed_at=ts where number=n and consumed_at is null;
  result:=jsonb_build_object('number',n,'saved',true);
 elsif p_action in('suspend','resume','revoke','end_grace') then
  if length(trim(coalesce(p_data->>'reference',''))) not between 1 and 500 then raise exception 'reference_required';end if;
  select * into l from premium_id_private.leases where id=(p_data->>'leaseId')::uuid for update;
  if not found or l.number is distinct from n or l.user_id::text is distinct from p_data->>'userId' then raise exception 'lease_changed';end if;
  if l.revoked_at is not null or l.released_at is not null or l.reserved_until<=ts then raise exception 'lease_no_longer_current';end if;
  if p_action in('suspend','resume','revoke') and (l.starts_at>ts or l.expires_at<=ts) then raise exception 'lease_not_active';end if;
  if p_action='end_grace' and (l.expires_at>ts or l.reserved_until<=ts) then raise exception 'not_in_grace';end if;
  if p_action='suspend' and l.suspended then raise exception 'already_suspended';end if;
  if p_action='resume' and not l.suspended then raise exception 'not_suspended';end if;
  update premium_id_private.leases set
   suspended=case when p_action='suspend' then true when p_action='resume' then false else suspended end,
   revoked_at=case when p_action='revoke' then ts else revoked_at end,
   released_at=case when p_action in('revoke','end_grace') then ts else released_at end
   where id=l.id;
  if p_action in('revoke','end_grace') then
   update premium_id_private.offers set consumed_at=ts where number=l.number and consumed_at is null;
   update premium_id_private.catalog set listed=not exclusive where number=l.number;
  end if;
  result:=jsonb_build_object('leaseId',l.id,'number',l.number,'userId',l.user_id,'action',p_action,'reference',p_data->>'reference','previous',to_jsonb(l),'changedAt',ts);
 elsif p_action='release_offer' then
  if coalesce(p_data->>'offerId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'invalid_offer';end if;
  update premium_id_private.offers set consumed_at=ts where id=(p_data->>'offerId')::uuid and consumed_at is null and expires_at>ts;
  if not found then raise exception 'offer_unavailable';end if;
  result:=jsonb_build_object('released',true);
 elsif p_action in('purchase','offer','award') then
  select * into c from premium_id_private.catalog where number=n;
  if not found then raise exception 'number_unavailable';end if;
  target:=case when p_action='purchase' then actor else (p_data->>'userId')::uuid end;
  if target is null or not exists(select 1 from public.profiles where id=target) then raise exception 'invalid_recipient';end if;
  days:=(p_data->>'days')::integer;
  if coalesce((p_data->>'permanent')::boolean,false) then
   if p_action<>'award' or days is not null then raise exception 'invalid_term';end if;
  elsif days is null or days<1 or days>365 or (p_action<>'award' and days not in(30,365)) then raise exception 'invalid_term';end if;
  select * into l from premium_id_private.leases where number=n and reserved_until>ts and revoked_at is null and released_at is null order by expires_at desc limit 1;
  if l.id is not null and l.expires_at='infinity'::timestamptz and p_action in('purchase','offer') then raise exception 'permanent_id_no_renewal';end if;
  if l.id is not null and l.suspended then raise exception 'lease_suspended';end if;
  if l.id is not null and (l.user_id<>target or p_action='award') then raise exception 'number_unavailable';end if;
  if p_action='purchase' and l.id is not null and p_data->>'intent' is distinct from 'renew' then raise exception 'existing_premium_id';end if;
  if p_action='purchase' and p_data->>'intent'='renew' and l.id is null then raise exception 'renewal_unavailable';end if;
  if exists(select 1 from premium_id_private.leases where user_id=target and number<>n and reserved_until>ts and revoked_at is null and released_at is null and (expires_at>ts or p_action='award')) then raise exception 'existing_premium_id';end if;
  if p_action='offer' then
   if length(trim(coalesce(p_data->>'reference',''))) not between 1 and 500 then raise exception 'reference_required';end if;
   if exists(select 1 from premium_id_private.offers where number=n and consumed_at is null and expires_at>ts) then raise exception 'number_unavailable';end if;
   coins:=(p_data->>'coins')::integer;
   if coins is null or coins<=0 then raise exception 'invalid_price';end if;
   insert into premium_id_private.offers(number,user_id,coins,days,expires_at,reference,issuer)
    values(n,target,coins,days,ts+interval '24 hours',p_data->>'reference',actor) returning id into lease_id;
   result:=jsonb_build_object('offerId',lease_id,'number',n,'coins',coins,'days',days,'expiresAt',ts+interval '24 hours');
  else
   if p_action='purchase' then
    if p_data->>'offerId' is not null then
     select * into o from premium_id_private.offers where id=(p_data->>'offerId')::uuid and user_id=actor and number=n and consumed_at is null and expires_at>ts;
     if not found or o.days<>days then raise exception 'quote_unavailable';end if;
     coins:=o.coins;
    else
     if c.exclusive or (not c.listed and l.id is null) then raise exception 'number_unavailable';end if;
     if (p_data->>'priceVersion')::integer is distinct from 1 then raise exception 'quote_changed';end if;
     coins:=premium_id_private.price(n,days);
    end if;
    if (p_data->>'expectedCoins')::integer is distinct from coins then raise exception 'quote_changed';end if;
   else
    if length(trim(coalesce(p_data->>'reference',''))) not between 1 and 500 then raise exception 'reference_required';end if;
    -- Admin-only manual Premium ID assignment is not a competition reward.
    -- Competition eligibility and automatic reward routes remain unchanged.
    coins:=0;
   end if;
   if exists(select 1 from premium_id_private.offers where number=n and consumed_at is null and expires_at>ts and id is distinct from o.id) then raise exception 'number_unavailable';end if;
   if coins>0 then
    update public.wallets set coins=wallets.coins-op.coins,updated_at=ts where user_id=actor and wallets.coins>=op.coins;
    if not found then raise exception 'insufficient_coins';end if;
   end if;
   if p_action='purchase' then
    with released as (
     update premium_id_private.leases set released_at=ts
     where user_id=target and number<>n and expires_at<=ts and reserved_until>ts and revoked_at is null and released_at is null
     returning id,number,user_id,expires_at,reserved_until)
    insert into premium_id_private.audit(actor,action,details)
    select op.actor,'grace_released_after_purchase',jsonb_build_object('requestId',p_request_id,'replacement',n,'previous',to_jsonb(released)) from released;
   end if;
   end_at:=case when p_action='award' and coalesce((p_data->>'permanent')::boolean,false) then 'infinity'::timestamptz else greatest(ts,coalesce(l.expires_at,ts))+days*interval '24 hours' end;
   if l.id is null then
    insert into premium_id_private.leases(number,user_id,starts_at,expires_at,reserved_until) values(n,target,ts,end_at,end_at+interval '168 hours') returning id into lease_id;
   else
    lease_id:=l.id;
    update premium_id_private.leases set expires_at=end_at,reserved_until=end_at+interval '168 hours' where id=l.id;
   end if;
   if o.id is not null then update premium_id_private.offers set consumed_at=ts where id=o.id;end if;
   result:=jsonb_build_object('leaseId',lease_id,'number',n,'userId',target,'coins',coins,'expiresAt',end_at,'reservedUntil',end_at+interval '168 hours','requestId',p_request_id);
   if coins>0 then
    insert into public.wallet_events(user_id,event_type,coins_delta,gems_delta,description,meta) values(actor,'premium_id_purchase',-coins,0,'Premium ID purchase or renewal',result);
   end if;
  end if;
 else raise exception 'invalid_action';end if;
 insert into premium_id_private.receipts values(actor,p_request_id,payload,result,ts);
 insert into premium_id_private.audit(actor,action,details) values(actor,p_action,jsonb_build_object('requestId',p_request_id,'result',result));
 return result;
end $function$;

CREATE OR REPLACE FUNCTION public.premium_auction_read(p_admin boolean DEFAULT false, p_number text DEFAULT ''::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); ts timestamptz:=clock_timestamp(); result jsonb;
begin
 if actor is null or not famo_private.profile_presentable(actor) then raise exception 'authentication_required';end if;
 if p_admin and not (public.is_admin(actor) or public.has_staff_permission(actor, 'can_manage_store')) then raise exception 'not_authorized';end if;
 if length(coalesce(p_number,''))>6 then raise exception 'invalid_number';end if;
 select jsonb_build_object(
 'listings',coalesce((select jsonb_agg(jsonb_build_object('number',a.number,'coins',a.start_coins,'days',a.days,'opensAt',a.opens_at,'closesAt',a.closes_at,'visible',a.visible,'closed',a.closed,'version',a.version,
 'lastRejected', (select b.coins from premium_id_private.auction_bids b where b.number=a.number and b.days=a.days and b.status='rejected' and b.reason='price' order by b.decided_at desc,b.id desc limit 1)))
 from premium_id_private.auctions a where p_admin or (a.visible and not a.closed and a.opens_at<=ts and a.closes_at>ts)),'[]'::jsonb),
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'number',b.number,'coins',b.coins,'days',b.days,'status',b.status,'reason',b.reason,'createdAt',b.created_at,'offerId',b.offer_id,'expiresAt',o.expires_at,
 'payable',b.status='accepted' and o.consumed_at is null and o.expires_at>ts,
 'name',case when p_admin then p.name end,'originalId',case when p_admin then p.profile_id end) order by b.created_at desc)
 from (select * from premium_id_private.auction_bids q where (p_admin or q.user_id=actor) and
 (q.status='pending' or exists(select 1 from premium_id_private.offers f where f.id=q.offer_id and f.consumed_at is null and f.expires_at>ts)
 or q.id in(select recent.id from premium_id_private.auction_bids recent where p_admin or recent.user_id=actor order by recent.created_at desc,recent.id desc limit 200))) b join public.profiles p on p.id=b.user_id left join premium_id_private.offers o on o.id=b.offer_id),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(jsonb_build_object('days',x.days,'coins',x.coins)) from
 (select distinct on(b.days) b.days,b.coins from premium_id_private.auction_bids b where b.number=p_number and b.status='rejected' and b.reason='price'
 and (not exists(select 1 from premium_id_private.auctions a where a.number=b.number) or exists(select 1 from premium_id_private.auctions a where a.number=b.number and a.visible and not a.closed and a.closes_at>ts and a.opens_at<=ts))
 order by b.days,b.decided_at desc,b.id desc) x),'[]'::jsonb)) into result;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION public.premium_auction_write(p_action text, p_request_id uuid, p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
<<op>>
declare actor uuid:=auth.uid(); ts timestamptz; previous premium_id_private.auction_receipts%rowtype;
 a premium_id_private.auctions%rowtype; b premium_id_private.auction_bids%rowtype;
 n text:=p_data->>'number'; cost integer; term integer; result jsonb; payload jsonb; accepted jsonb; message_id uuid;
begin
 if actor is null or not famo_private.profile_presentable(actor) then raise exception 'authentication_required';end if;
 if p_data->>'expectedActor' is distinct from actor::text then raise exception 'account_changed';end if;
 if p_request_id is null or p_data is null or jsonb_typeof(p_data)<>'object' then raise exception 'invalid_request';end if;
 perform pg_catalog.pg_advisory_xact_lock(741934,1); -- same lock as checkout/grants
 ts:=clock_timestamp(); payload:=jsonb_build_object('action',p_action,'data',p_data);
 select * into previous from premium_id_private.auction_receipts r where r.actor=op.actor and r.request_id=p_request_id;
 if found then if previous.payload<>payload then raise exception 'request_key_conflict';end if;return previous.result;end if;
 if not (select enabled and writes_enabled from premium_id_private.settings) then raise exception 'premium_id_writes_paused';end if;
 if p_action in('save','visibility','close','accept','reject') and not (public.is_admin(actor) or public.has_staff_permission(actor, 'can_manage_store')) then raise exception 'not_authorized';end if;
 if p_action in('save','visibility','close','submit') then
  perform premium_id_private.tier(n);
  select * into a from premium_id_private.auctions where number=n for update;
 end if;
 if p_action='save' then
  cost:=(p_data->>'coins')::integer;term:=(p_data->>'days')::integer;
  if cost is null or cost<1 or term is null or term not in(30,365) then raise exception 'invalid_price_or_term';end if;
  if a.number is not null and a.version is distinct from (p_data->>'version')::integer then raise exception 'listing_changed';end if;
  if exists(select 1 from premium_id_private.auction_bids where number=n and status='pending') then raise exception 'review_pending_bids_first';end if;
  if exists(select 1 from public.profiles where profile_id=n::bigint) or exists(select 1 from premium_id_private.leases where number=n and reserved_until>ts and revoked_at is null and released_at is null) or exists(select 1 from premium_id_private.offers where number=n and consumed_at is null and expires_at>ts) then raise exception 'number_unavailable';end if;
  if exists(select 1 from premium_id_private.catalog where number=n and listed and not exclusive) then raise exception 'public_store_number';end if;
  insert into premium_id_private.auctions(number,start_coins,days,opens_at,closes_at,visible,updated_by)
  values(n,cost,term,(p_data->>'opensAt')::timestamptz,(p_data->>'closesAt')::timestamptz,coalesce((p_data->>'visible')::boolean,false),actor)
  on conflict(number) do update set start_coins=excluded.start_coins,days=excluded.days,opens_at=excluded.opens_at,closes_at=excluded.closes_at,visible=excluded.visible,closed=false,version=auctions.version+1,updated_by=actor;
  result:=jsonb_build_object('saved',true,'number',n);
 elsif p_action in('visibility','close') then
  if a.number is null or a.version is distinct from (p_data->>'version')::integer then raise exception 'listing_changed';end if;
  update premium_id_private.auctions set visible=case when p_action='visibility' then (p_data->>'visible')::boolean else visible end,closed=case when p_action='close' then true else closed end,version=version+1,updated_by=actor where number=n;
  result:=jsonb_build_object('saved',true,'number',n);
 elsif p_action='submit' then
  cost:=(p_data->>'coins')::integer;term:=(p_data->>'days')::integer;
  if cost is null or cost<1 or term is null or term not in(30,365) then raise exception 'invalid_price_or_term';end if;
  if a.number is not null and (not a.visible or a.closed or ts<a.opens_at or ts>=a.closes_at) then raise exception 'not_accepting_offers';end if;
  if a.number is not null and (term<>a.days or cost<a.start_coins) then raise exception 'offer_below_start_or_term_changed';end if;
  if exists(select 1 from public.profiles where profile_id=n::bigint) or exists(select 1 from premium_id_private.leases where number=n and reserved_until>ts and revoked_at is null and released_at is null) or exists(select 1 from premium_id_private.offers where number=n and consumed_at is null and expires_at>ts) then raise exception 'not_accepting_offers';end if;
  if exists(select 1 from premium_id_private.catalog where number=n and listed and not exclusive) then raise exception 'use_store_checkout';end if;
  if exists(select 1 from premium_id_private.auction_bids where number=n and user_id=actor and status='pending') then raise exception 'offer_already_pending';end if;
  if (select count(*) from premium_id_private.auction_bids where user_id=actor and created_at>ts-interval '1 hour')>=10 then raise exception 'offer_rate_limit';end if;
  insert into premium_id_private.auction_bids(number,user_id,coins,days) values(n,actor,cost,term) returning * into b;
  insert into public.admin_messages(created_by,title,content,message_type,delivery_method,status,sent_at,total_recipients)
  values(actor,'Premium ID offer received','A new offer for Premium ID '||n||' is ready for review in Store administration. No Coins have been charged.',array['notification'],array['in_app'],'sent',ts,(select count(*) from public.profiles p where public.is_admin(p.id) or public.has_staff_permission(p.id, 'can_manage_store'))) returning id into message_id;
  insert into public.message_recipients(message_id,user_id,recipient_segment) select message_id,p.id,'individual' from public.profiles p where public.is_admin(p.id) or public.has_staff_permission(p.id, 'can_manage_store');
  result:=jsonb_build_object('submitted',true,'id',b.id,'number',n);
 elsif p_action in('accept','reject') then
  select * into b from premium_id_private.auction_bids where id=(p_data->>'bidId')::bigint for update;
  if not found or b.status<>'pending' then raise exception 'bid_already_reviewed';end if;
  if b.coins is distinct from (p_data->>'expectedCoins')::integer or b.number is distinct from n then raise exception 'bid_changed';end if;
  if p_action='reject' then
   if coalesce(p_data->>'reason','') not in('price','reserved') then raise exception 'rejection_reason_required';end if;
   update premium_id_private.auction_bids set status='rejected',reason=p_data->>'reason',decided_at=ts,decided_by=actor where id=b.id;
   if p_data->>'reason'='reserved' then
    insert into premium_id_private.auctions(number,start_coins,days,opens_at,closes_at,closed,visible,updated_by)
    values(b.number,b.coins,b.days,ts,ts+interval '1 day',true,false,actor)
    on conflict(number) do update set closed=true,visible=false,version=auctions.version+1,updated_by=actor;
   end if;
  else
   if not famo_private.profile_presentable(b.user_id) then raise exception 'recipient_unavailable';end if;
   if exists(select 1 from public.profiles where profile_id=b.number::bigint) then raise exception 'number_unavailable';end if;
   if exists(select 1 from premium_id_private.catalog where number=b.number and listed and not exclusive) then raise exception 'public_store_number';end if;
   insert into premium_id_private.catalog(number,exclusive,listed) values(b.number,true,false) on conflict(number) do nothing;
   accepted:=public.premium_id_write('offer',p_request_id,jsonb_build_object('expectedActor',actor,'number',b.number,'userId',b.user_id,'days',b.days,'coins',b.coins,'reference','Auction request '||b.id));
   update premium_id_private.offers set expires_at=ts+interval '48 hours' where id=(accepted->>'offerId')::uuid;
   update premium_id_private.auction_bids set status='accepted',decided_at=ts,decided_by=actor,offer_id=(accepted->>'offerId')::uuid where id=b.id;
   update premium_id_private.auctions set closed=true,version=version+1,updated_by=actor where number=b.number;
  end if;
  insert into public.admin_messages(created_by,title,content,message_type,delivery_method,status,sent_at,total_recipients)
  values(actor,case when p_action='accept' then 'Premium ID offer accepted' else 'Premium ID offer declined' end,
   'Premium ID '||b.number||': '||case when p_action='accept' then 'Your offer of '||b.coins||' Coins for '||b.days||' days was accepted. Open Premium ID in the Store and confirm payment within 48 hours (deadline '||(ts+interval '48 hours')::text||'). No Coins have been charged yet.' when p_data->>'reason'='price' then 'Your offer did not meet the required price. You may submit a new offer while requests are open.' else 'This number is not available for sale and is reserved for administration.' end,
   array['notification','chat'],array['in_app'],'sent',ts,1) returning id into message_id;
  insert into public.message_recipients(message_id,user_id,recipient_segment) values(message_id,b.user_id,'individual');
  result:=jsonb_build_object('reviewed',true,'number',b.number,'status',case when p_action='accept' then 'accepted' else 'rejected' end,'offerId',accepted->>'offerId','expiresAt',case when p_action='accept' then ts+interval '48 hours' end);
 else raise exception 'invalid_action';end if;
 insert into premium_id_private.auction_receipts values(actor,p_request_id,payload,result);
 return result;
exception when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation or invalid_datetime_format or datetime_field_overflow then
 raise exception 'invalid_request';
end $function$;

-- ----------------------------------------------------------------------------
-- 4. BOOTSTRAP 'Famo Business Pages' INTO VISUAL CONTENT ('home.explore')
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_asset uuid;
  v_item uuid;
  v_version bigint;
  v_body jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM famo_private.visual_items
    WHERE import_key = 'bootstrap:home.explore:business'
  ) THEN
    INSERT INTO famo_private.visual_assets (name, source, uri, mime_type)
    VALUES ('Famo Business Pages', 'static', '/creator-photos/business.webp', 'image/webp')
    ON CONFLICT (uri) DO NOTHING;

    SELECT id INTO v_asset
    FROM famo_private.visual_assets
    WHERE uri = '/creator-photos/business.webp';

    v_body := jsonb_build_object(
      'key', 'business',
      'type', 'Card',
      'title', 'Famo Business Pages',
      'title_ar', 'صفحات الأعمال',
      'description', 'Launch a verified storefront page or explore local businesses.',
      'description_ar', 'أنشئ صفحة أعمال لمشروعك أو تصفح المتاجر والشركات الموثقة.',
      'cta', 'EXPLORE',
      'cta_ar', 'استكشف الأعمال',
      'destination', '/business',
      'accent', '#f59e0b',
      'asset_id', v_asset,
      'placements', jsonb_build_array(
        jsonb_build_object('location', 'home.explore', 'order', 5)
      )
    );

    PERFORM famo_private.validate_visual(v_body);

    INSERT INTO famo_private.visual_items (name, import_key, draft, phase, visible, archived)
    VALUES ('Famo Business Pages', 'bootstrap:home.explore:business', v_body, 'Published', true, false)
    RETURNING id INTO v_item;

    INSERT INTO famo_private.visual_versions (item_id, number, body)
    VALUES (v_item, 1, v_body)
    RETURNING id INTO v_version;

    UPDATE famo_private.visual_items
    SET published_version = v_version
    WHERE id = v_item;

    INSERT INTO famo_private.visual_placements (item_id, location_key, sort_order)
    VALUES (v_item, 'home.explore', 5);

    INSERT INTO famo_private.visual_audit (item_id, action, revision)
    VALUES (v_item, 'bootstrap', 1);
  ELSE
    SELECT id, draft INTO v_item, v_body
    FROM famo_private.visual_items
    WHERE import_key = 'bootstrap:home.explore:business';
  END IF;

  -- Also ensure any existing 'home' area draft includes this card right away
  IF v_item IS NOT NULL THEN
    UPDATE famo_private.visual_area_drafts
    SET entries = entries || jsonb_build_array(
          jsonb_build_object(
            'id', v_item,
            'base_revision', 1,
            'body', v_body,
            'visible', true,
            'archived', false,
            'pending', false
          )
        ),
        revision = revision + 1,
        updated_at = now()
    WHERE area = 'home'
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(entries) AS existing
        WHERE existing->>'id' = v_item::text
      );
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
