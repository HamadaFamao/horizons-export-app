do $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon; create role authenticated; create role service_role bypassrls; end if; end$$;
create schema auth; create schema famo_private;
grant usage on schema public,famo_private to anon,authenticated,service_role;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.role',true),'')$$;
create table auth.users(id uuid primary key,email varchar(255),banned_until timestamptz,raw_user_meta_data jsonb);
create sequence public.profile_id_seq start 200000;
create table public.profiles("id" uuid,"profile_id" bigint,"name" text,"gender" text,"age" integer,"from" text,"bio" text,"interests" text[],"plan" text,"verified" boolean,"last_seen" timestamp with time zone,"settings" jsonb,"referral_code" text,"referred_by" text,"created_at" timestamp with time zone,"updated_at" timestamp with time zone,"avatar_url" text,"isadmin" boolean,"occupation" text,"lookingfor" text,"living_in" text,"country" text,"search_tsv" tsvector,"marital_status" text,"from_country_code" text,"living_in_country_code" text,"living_in_code" text,"from_code" text,staff_role text,admin_role text,is_blocked boolean,is_agent boolean,is_vip boolean,vip_number bigint,vip_until timestamptz);
alter table public.profiles add primary key(id);
alter table public.profiles alter column profile_id set default nextval('public.profile_id_seq');
create unique index on public.profiles(profile_id);
create table public.countries(code text,name_en text);
create table public.photos(id uuid,user_id uuid,profile_id bigint,url text,caption text,is_primary boolean,is_public boolean,created_at timestamptz);
create table public.user_bans(user_id uuid,is_active boolean,banned_until timestamptz);
create table public.staff_user_permissions(user_id uuid primary key,can_manage_agencies boolean,can_manage_withdrawals boolean,can_manage_rooms boolean,can_manage_users boolean,can_manage_banners boolean,can_send_notifications boolean,can_manage_finance boolean,can_manage_gifts boolean,can_manage_rewards boolean,can_manage_plans boolean,can_manage_coins boolean,can_manage_reports boolean,can_manage_settings boolean,can_manage_seed boolean,can_manage_tools boolean,can_manage_staff boolean,updated_at timestamptz,updated_by uuid);
create table public.admin_role_permissions(role text primary key,can_manage_agencies boolean,can_manage_withdrawals boolean,can_manage_rooms boolean,can_manage_users boolean,can_manage_banners boolean,can_send_notifications boolean,can_manage_finance boolean,can_manage_gifts boolean,can_manage_rewards boolean,can_manage_plans boolean,can_manage_coins boolean,can_manage_reports boolean,can_manage_settings boolean,can_manage_seed boolean,can_manage_tools boolean,can_manage_staff boolean);
create function public.is_staff_member() returns boolean language sql stable as $$select false$$;
CREATE OR REPLACE FUNCTION public.admin_update_staff_permissions(p_user_id uuid, p_can_manage_agencies boolean DEFAULT NULL::boolean, p_can_manage_withdrawals boolean DEFAULT NULL::boolean, p_can_manage_rooms boolean DEFAULT NULL::boolean, p_can_manage_users boolean DEFAULT NULL::boolean, p_can_manage_banners boolean DEFAULT NULL::boolean, p_can_send_notifications boolean DEFAULT NULL::boolean, p_can_manage_finance boolean DEFAULT NULL::boolean, p_can_manage_gifts boolean DEFAULT NULL::boolean, p_can_manage_rewards boolean DEFAULT NULL::boolean, p_can_manage_plans boolean DEFAULT NULL::boolean, p_can_manage_coins boolean DEFAULT NULL::boolean, p_can_manage_reports boolean DEFAULT NULL::boolean, p_can_manage_settings boolean DEFAULT NULL::boolean, p_can_manage_seed boolean DEFAULT NULL::boolean, p_can_manage_tools boolean DEFAULT NULL::boolean, p_can_manage_staff boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  INSERT INTO staff_user_permissions (
    user_id,
    can_manage_agencies, can_manage_withdrawals, can_manage_rooms,
    can_manage_users, can_manage_banners, can_send_notifications,
    can_manage_finance, can_manage_gifts, can_manage_rewards,
    can_manage_plans, can_manage_coins, can_manage_reports,
    can_manage_settings, can_manage_seed, can_manage_tools,
    can_manage_staff, updated_at, updated_by
  )
  VALUES (
    p_user_id,
    p_can_manage_agencies, p_can_manage_withdrawals, p_can_manage_rooms,
    p_can_manage_users, p_can_manage_banners, p_can_send_notifications,
    p_can_manage_finance, p_can_manage_gifts, p_can_manage_rewards,
    p_can_manage_plans, p_can_manage_coins, p_can_manage_reports,
    p_can_manage_settings, p_can_manage_seed, p_can_manage_tools,
    p_can_manage_staff, now(), auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    can_manage_agencies    = EXCLUDED.can_manage_agencies,
    can_manage_withdrawals = EXCLUDED.can_manage_withdrawals,
    can_manage_rooms       = EXCLUDED.can_manage_rooms,
    can_manage_users       = EXCLUDED.can_manage_users,
    can_manage_banners     = EXCLUDED.can_manage_banners,
    can_send_notifications = EXCLUDED.can_send_notifications,
    can_manage_finance     = EXCLUDED.can_manage_finance,
    can_manage_gifts       = EXCLUDED.can_manage_gifts,
    can_manage_rewards     = EXCLUDED.can_manage_rewards,
    can_manage_plans       = EXCLUDED.can_manage_plans,
    can_manage_coins       = EXCLUDED.can_manage_coins,
    can_manage_reports     = EXCLUDED.can_manage_reports,
    can_manage_settings    = EXCLUDED.can_manage_settings,
    can_manage_seed        = EXCLUDED.can_manage_seed,
    can_manage_tools       = EXCLUDED.can_manage_tools,
    can_manage_staff       = EXCLUDED.can_manage_staff,
    updated_at             = now(),
    updated_by             = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_staff_permissions(p_user_id uuid, p_can_manage_agencies boolean DEFAULT NULL::boolean, p_can_manage_withdrawals boolean DEFAULT NULL::boolean, p_can_manage_rooms boolean DEFAULT NULL::boolean, p_can_manage_users boolean DEFAULT NULL::boolean, p_can_manage_banners boolean DEFAULT NULL::boolean, p_can_send_notifications boolean DEFAULT NULL::boolean, p_can_manage_finance boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  INSERT INTO staff_user_permissions (
    user_id, can_manage_agencies, can_manage_withdrawals, can_manage_rooms,
    can_manage_users, can_manage_banners, can_send_notifications, can_manage_finance,
    updated_at, updated_by
  )
  VALUES (
    p_user_id, p_can_manage_agencies, p_can_manage_withdrawals, p_can_manage_rooms,
    p_can_manage_users, p_can_manage_banners, p_can_send_notifications, p_can_manage_finance,
    now(), auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    can_manage_agencies    = EXCLUDED.can_manage_agencies,
    can_manage_withdrawals = EXCLUDED.can_manage_withdrawals,
    can_manage_rooms       = EXCLUDED.can_manage_rooms,
    can_manage_users       = EXCLUDED.can_manage_users,
    can_manage_banners     = EXCLUDED.can_manage_banners,
    can_send_notifications = EXCLUDED.can_send_notifications,
    can_manage_finance     = EXCLUDED.can_manage_finance,
    updated_at             = now(),
    updated_by             = auth.uid();

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_profile_staff_authority()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'UPDATE' and new.staff_role is not distinct from old.staff_role
    and new.isadmin is not distinct from old.isadmin
    and new.admin_role is not distinct from old.admin_role then return new; end if;
  if tg_op = 'INSERT' and new.admin_role is null and new.staff_role is null and coalesce(new.isadmin, false) = false then return new; end if;
  -- Trusted service operations and direct database maintenance retain access.
  if auth.role() = 'service_role' or (auth.uid() is null
    and coalesce(current_setting('role', true), 'none') in ('none', 'postgres', 'supabase_admin'))
  then return new; end if;
  if not exists (select 1 from public.profiles where id = auth.uid()
    and (staff_role = 'manager' or isadmin = true))
  then raise exception 'staff_authority_change_requires_manager' using errcode = '42501'; end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.is_admin(p_user_id uuid DEFAULT auth.uid())
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_is_admin boolean;
  v_admin_role text;
  v_staff_role text;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT isadmin, admin_role, staff_role
  INTO v_is_admin, v_admin_role, v_staff_role
  FROM public.profiles WHERE id = p_user_id;

  IF COALESCE(v_is_admin, false) THEN
    RETURN true;
  END IF;

  IF v_admin_role IN ('admin', 'manager') THEN
    RETURN true;
  END IF;

  IF v_staff_role IN ('admin', 'manager') THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$function$;

create view public.v_staff_users as  SELECT p.id,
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
    sup.user_id IS NOT NULL AS has_individual_permissions
   FROM profiles p
     LEFT JOIN admin_role_permissions rp ON rp.role = p.staff_role
     LEFT JOIN staff_user_permissions sup ON sup.user_id = p.id
  WHERE p.staff_role IS NOT NULL;
alter table public.admin_role_permissions enable row level security;
grant all on public.admin_role_permissions to postgres;
grant select,maintain on public.admin_role_permissions to anon,authenticated;
grant all on public.admin_role_permissions to service_role;
alter table public.staff_user_permissions enable row level security;
grant all on public.staff_user_permissions to postgres;
grant select,maintain on public.staff_user_permissions to anon,authenticated;
grant all on public.staff_user_permissions to service_role;
create policy "managers can manage staff permissions" on public.staff_user_permissions for ALL to public using (is_staff_member()) with check (is_staff_member());
grant all on function public.admin_update_staff_permissions(uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean) to public,postgres,anon,authenticated,service_role;
grant all on function public.admin_update_staff_permissions(uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean) to public,postgres,anon,authenticated,service_role;
grant all on function public.guard_profile_staff_authority() to public,postgres,anon,authenticated,service_role;
grant all on function public.is_admin(uuid) to public,postgres,anon,authenticated,service_role;
create table public._profiles_orphans_backup("id" uuid,"profile_id" bigint,"name" text,"gender" text,"age" integer,"from" text,"bio" text,"interests" text[],"plan" text,"verified" boolean,"last_seen" timestamp with time zone,"settings" jsonb,"referral_code" text,"referred_by" text,"created_at" timestamp with time zone,"updated_at" timestamp with time zone,"avatar_url" text,"isadmin" boolean,"occupation" text,"lookingfor" text,"living_in" text,"country" text,"search_tsv" tsvector,"marital_status" text,"from_country_code" text,"living_in_country_code" text,"living_in_code" text,"from_code" text);
grant all on public._profiles_orphans_backup to postgres,anon,authenticated,service_role;
create table public.trigger_debug_logs("id" bigint,"event_type" text,"user_id" uuid,"details" text,"error_message" text,"created_at" timestamp with time zone);
grant all on public.trigger_debug_logs to postgres,anon,authenticated,service_role;
create view public.v_users_admin as  SELECT p.id AS user_uuid,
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
          WHERE ph.user_id = p.id) AS photos_count,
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
                  WHERE photos.user_id = p.id
                  ORDER BY photos.is_primary DESC, photos.created_at) ph), '[]'::json) AS photos
   FROM profiles p
     LEFT JOIN auth.users au ON au.id = p.id
     LEFT JOIN countries cf ON cf.code = p.from_code
     LEFT JOIN countries cl ON cl.code = p.living_in_code;
grant all on public.v_users_admin to postgres,anon,authenticated,service_role;
create table public.counters(key text primary key,value bigint default 0);
grant all on public.counters to postgres,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.next_profile_id()
 RETURNS bigint
 LANGUAGE plpgsql
AS $function$
declare v bigint;
begin
  -- لو المفتاح مش موجود ننشئه عند 200000
  insert into public.counters(key, value)
  values ('profile_id', 200000)
  on conflict (key) do nothing;

  update public.counters
  set value = value + 1
  where key = 'profile_id'
  returning value into v;

  return v;
end;
$function$;

create table public.wallets(user_id uuid primary key,coins integer,gems integer,level integer,updated_at timestamptz);
create table public.rewards(user_id uuid,points integer,level integer,streak_days integer,referral_count integer,updated_at timestamptz);
create table public.reward_history(user_id uuid,type text,delta integer,meta jsonb,created_at timestamptz);
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.profiles (
    id,
    created_at,
    updated_at,
    is_blocked,
    is_agent
  )
  values (
    new.id,
    now(),
    now(),
    false,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$function$;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
CREATE OR REPLACE FUNCTION public.on_auth_user_created()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_profile_id BIGINT;
  v_user_id UUID;
  v_max_attempts INT := 10;
  v_attempt INT := 0;
  v_name TEXT;
BEGIN
  v_user_id := NEW.id;

  -- Get name safely
  v_name := COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1), 'User');

  -- Generate unique 6-digit profile_id
  LOOP
    v_profile_id := (FLOOR(RANDOM() * 900000) + 100000)::BIGINT;
    v_attempt := v_attempt + 1;

    -- Check uniqueness
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE profile_id = v_profile_id) THEN
      EXIT;
    END IF;

    -- Fallback if crowded
    IF v_attempt >= v_max_attempts THEN
      v_profile_id := (FLOOR(RANDOM() * 9000000000) + 1000000000)::BIGINT;
      EXIT;
    END IF;
  END LOOP;

  -- 3. Insert Profile
  BEGIN
    INSERT INTO public.profiles (
      id,
      profile_id,
      name,
      is_blocked,
      is_vip,
      isadmin,
      verified,
      plan,
      created_at,
      updated_at,
      last_seen
    ) VALUES (
      v_user_id,
      v_profile_id,
      v_name,
      FALSE,
      FALSE,
      FALSE,
      FALSE,
      'free',
      NOW(),
      NOW(),
      NOW()
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Error creating profile for user %: %', v_user_id, SQLERRM;
  END;

  -- 4. Insert Wallet with 500 coins bonus
  BEGIN
    INSERT INTO public.wallets (
      user_id,
      coins,
      gems,
      level,
      updated_at
    ) VALUES (
      v_user_id,
      500, -- Signup bonus
      0,
      0,
      NOW()
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Error creating wallet for user %: %', v_user_id, SQLERRM;
  END;

  -- 5. Insert Rewards
  BEGIN
    INSERT INTO public.rewards (
      user_id,
      points,
      level,
      streak_days,
      referral_count,
      updated_at
    ) VALUES (
      v_user_id,
      0,
      1,
      0,
      0,
      NOW()
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Error creating rewards for user %: %', v_user_id, SQLERRM;
  END;

  -- 6. Log signup bonus in history
  BEGIN
    INSERT INTO public.reward_history (
      user_id,
      type,
      delta,
      meta,
      created_at
    ) VALUES (
      v_user_id,
      'signup_bonus',
      500,
      '{"description": "Welcome bonus"}'::jsonb,
      NOW()
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Error creating reward history for user %: %', v_user_id, SQLERRM;
  END;

  RETURN NEW;

EXCEPTION WHEN OTHERS THEN
  -- CRITICAL SAFETY NET: Log error but allow user creation
  RAISE WARNING 'CRITICAL: on_auth_user_created failed for user %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER on_auth_user_created_trigger AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION on_auth_user_created();
CREATE OR REPLACE FUNCTION public.send_gift_secure(p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_coins_spent         integer;
  v_gems_awarded        integer;
  v_sender_wallet       record;
  v_new_xp              integer;
  v_new_level           integer;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_sender_id,p_recipient_id,p_gift_id,NULL,true);
  -- 1) Get gift details
  select cost, gems_awarded
  into v_coins_spent, v_gems_awarded
  from public.gift_catalog
  where id = p_gift_id;

  if not found then
    raise exception 'Gift not found';
  end if;

  -- 2) Lock sender wallet
  select *
  into v_sender_wallet
  from public.wallets
  where user_id = p_sender_id
  for update;

  if v_sender_wallet is null then
    raise exception 'Sender wallet not found';
  end if;

  if v_sender_wallet.coins < v_coins_spent then
    raise exception 'Insufficient coins';
  end if;

  -- 3) Update coins + xp/level
  v_new_xp := coalesce(v_sender_wallet.xp, 0) + v_coins_spent;
  v_new_level := public.calculate_level_from_exp(v_new_xp);

  update public.wallets
  set
    coins = coins - v_coins_spent,
    xp = v_new_xp,
    level = v_new_level,
    updated_at = now()
  where user_id = p_sender_id;

  -- Recipient credit is part of this same transaction; receipt replay stays upstream.
  IF coalesce(v_gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_recipient_id);
    UPDATE public.wallets
    SET gems = gems + v_gems_awarded, updated_at = now()
    WHERE user_id = p_recipient_id;
  END IF;

  -- 4) Insert sent_gifts (preserves Gift message and agency commission triggers)
  insert into public.sent_gifts (
    sender_id,
    recipient_id,
    gift_id,
    coins_spent,
    gems_awarded,
    cost,
    exp_added,
    created_at
  ) values (
    p_sender_id,
    p_recipient_id,
    p_gift_id,
    v_coins_spent,
    v_gems_awarded,
    v_coins_spent,
    v_coins_spent,
    now()
  );

  -- 5) Return
  return jsonb_build_object(
    'success', true,
    'coins_spent', v_coins_spent,
    'gems_awarded', v_gems_awarded
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_quantity integer;
  v_gift record;
BEGIN
  PERFORM famo_private.assert_gift_ingress(p_user_id,p_receiver_id,p_gift_id,p_room_id,false);

  -- A profile-only or deleted recipient cannot receive a gift. Lock the real
  -- account until this transaction ends so concurrent deletion cannot race delivery.
  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',
      'error_code', 'gift_recipient_unavailable');
  END IF;
  -- تحقق من وجود الهدية في الـ Bag
  SELECT quantity INTO v_quantity
  FROM user_bag_items
  WHERE user_id = p_user_id AND gift_id = p_gift_id
  FOR UPDATE;

  IF v_quantity IS NULL OR v_quantity < 1 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');
  END IF;

  -- قلل الكمية
  UPDATE user_bag_items
  SET quantity = quantity - 1
  WHERE user_id = p_user_id AND gift_id = p_gift_id;

  -- جيب بيانات الهدية
  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;

  -- Bag changes acquisition/payment, not the recipient's catalog Gems value.
  IF coalesce(v_gift.gems_awarded, 0) > 0 THEN
    PERFORM public.ensure_wallet(p_receiver_id);
    UPDATE public.wallets
    SET gems = gems + v_gift.gems_awarded, updated_at = now()
    WHERE user_id = p_receiver_id;
  END IF;

  -- سجل حدث الإرسال (زي هدية عادية)
  INSERT INTO live_room_gift_events (
    room_id, sender_id, receiver_id, gift_id,
    coins_spent, gems_awarded, quantity
  ) VALUES (
    p_room_id, p_user_id, p_receiver_id, p_gift_id,
    0, v_gift.gems_awarded, 1
  );

  RETURN jsonb_build_object(
    'success', true,
    'remaining_quantity', v_quantity - 1
  );
END;
$function$;
