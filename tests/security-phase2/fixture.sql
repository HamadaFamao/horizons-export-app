-- Disposable synthetic local fixture; no Production data.
create schema auth; create schema famo_private; create schema extensions;
create extension pgcrypto with schema extensions;
do $$begin create role anon nologin; exception when duplicate_object then null;end$$;
do $$begin create role authenticated nologin; exception when duplicate_object then null;end$$;
do $$begin create role service_role nologin bypassrls; exception when duplicate_object then null;end$$;
grant usage on schema public,auth,famo_private to anon,authenticated,service_role;
create table auth.users(id uuid primary key,email character varying(255),banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_setting('role',true))$$;
set check_function_bodies=off;
create table public."_profiles_orphans_backup" ("id" uuid,
"profile_id" bigint,
"name" text,
"gender" text,
"age" integer,
"from" text,
"bio" text,
"interests" text[],
"plan" text,
"verified" boolean,
"last_seen" timestamp with time zone,
"settings" jsonb,
"referral_code" text,
"referred_by" text,
"created_at" timestamp with time zone,
"updated_at" timestamp with time zone,
"avatar_url" text,
"isadmin" boolean,
"occupation" text,
"lookingfor" text,
"living_in" text,
"country" text,
"search_tsv" tsvector,
"marital_status" text,
"from_country_code" text,
"living_in_country_code" text,
"living_in_code" text,
"from_code" text);
alter table public."_profiles_orphans_backup" add unique(id);
create table public."admin_role_permissions" ("role" text,
"can_manage_agencies" boolean default false,
"can_manage_withdrawals" boolean default false,
"can_manage_rooms" boolean default false,
"can_manage_users" boolean default false,
"can_manage_banners" boolean default false,
"can_send_notifications" boolean default false,
"can_manage_finance" boolean default false,
"created_at" timestamp with time zone default now(),
"can_manage_gifts" boolean default false,
"can_manage_rewards" boolean default false,
"can_manage_plans" boolean default false,
"can_manage_coins" boolean default false,
"can_manage_reports" boolean default false,
"can_manage_settings" boolean default false,
"can_manage_seed" boolean default false,
"can_manage_tools" boolean default false,
"can_manage_staff" boolean default false,
"can_manage_notifications" boolean default false);
create table public."agencies" ("id" uuid default gen_random_uuid(),
"name" text,
"owner_user_id" uuid,
"is_active" boolean default true,
"created_at" timestamp with time zone default now(),
"updated_at" timestamp with time zone default now(),
"agency_code" text,
"banned_at" timestamp with time zone,
"banned_by" uuid,
"ban_reason" text);
alter table public."agencies" add unique(id);
create sequence if not exists public."agency_gift_events_id_seq";
create table public."agency_gift_events" ("id" bigint default nextval('agency_gift_events_id_seq'::regclass) not null,
"agency_id" uuid not null,
"client_user_id" uuid not null,
"sent_gift_id" bigint not null,
"gift_id" bigint not null,
"coins_spent" integer not null,
"display_gems" integer not null,
"economic_usd" numeric(18,6) not null,
"net_usd" numeric(18,6) not null,
"agency_usd" numeric(18,6) not null,
"created_at" timestamp with time zone not null);
alter table public."agency_gift_events" add unique(id);
create sequence if not exists public."agency_memberships_id_seq";
create table public."agency_memberships" ("id" bigint default nextval('agency_memberships_id_seq'::regclass),
"agency_id" uuid,
"user_id" uuid,
"joined_at" timestamp with time zone default now(),
"left_at" timestamp with time zone,
"role" text default 'member'::text,
"withdrawal_method" text default 'agent'::text,
"withdrawal_note" text,
"gems_at_join" integer default 0,
"carried_over_gems" integer default 0);
alter table public."agency_memberships" add unique(id);
create table public."agency_referral_earnings" ("id" bigint,
"agent_user_id" uuid,
"referred_user_id" uuid,
"recharge_amount_coins" integer,
"commission_coins" integer,
"commission_rate" numeric(5,2),
"created_at" timestamp with time zone default now());
alter table public."agency_referral_earnings" add unique(id);
create table public."agency_referrals" ("id" bigint,
"agent_user_id" uuid,
"referred_user_id" uuid,
"referral_code" text,
"commission_rate" numeric(5,2) default 5.00,
"expires_at" timestamp with time zone,
"is_active" boolean default true,
"created_at" timestamp with time zone default now());
alter table public."agency_referrals" add unique(id);
create sequence if not exists public."agency_withdrawal_cycles_id_seq";
create table public."agency_withdrawal_cycles" ("id" bigint default nextval('agency_withdrawal_cycles_id_seq'::regclass),
"agency_user_id" uuid,
"cycle_month" date,
"locked_gems" integer default 0,
"locked_usd" numeric,
"opened_by" uuid,
"opened_at" timestamp with time zone default now(),
"note" text,
"status" text default 'open'::text,
"agent_earned_gems" integer default 0,
"agent_earned_usd" numeric(18,6) default 0,
"members_gems" integer default 0,
"deadline" timestamp with time zone);
alter table public."agency_withdrawal_cycles" add unique(id);
create table public."audit_log" ("id" bigint,
"entity_type" text,
"entity_id" text,
"action" text,
"old_value" jsonb,
"new_value" jsonb,
"changed_by" uuid,
"changed_at" timestamp with time zone default now(),
"reason" text);
alter table public."audit_log" add unique(id);
create table public."counters" ("key" text not null,
"value" bigint default 100001 not null);
create table public."countries" ("code" text,
"name_en" text,
"name_ar" text,
"flag" text);
create sequence if not exists public."gem_to_coin_conversions_id_seq";
create table public."gem_to_coin_conversions" ("id" bigint default nextval('gem_to_coin_conversions_id_seq'::regclass) not null,
"user_id" uuid not null,
"gems_before" integer not null,
"gems_converted" integer not null,
"gems_after" integer not null,
"coins_before" integer not null,
"coins_added" integer not null,
"coins_after" integer not null,
"rate" numeric(10,4) default 0.1 not null,
"created_at" timestamp with time zone default now() not null);
alter table public."gem_to_coin_conversions" add unique(id);
create sequence if not exists public."gem_withdrawal_requests_id_seq";
create table public."gem_withdrawal_requests" ("id" bigint default nextval('gem_withdrawal_requests_id_seq'::regclass),
"user_id" uuid,
"gems_requested" integer,
"status" text default 'pending'::text,
"created_at" timestamp with time zone default now(),
"processed_at" timestamp with time zone,
"admin_note" text,
"payout_method" text,
"recharge_agent_id" bigint,
"payout_usd" numeric(10,2),
"payout_coins" integer,
"processed_by" uuid,
"paid_by_recharge_agent_user_id" uuid,
"paid_at" timestamp with time zone,
"payment_proof" jsonb,
"compensated" boolean default false,
"compensated_at" timestamp with time zone,
"compensation_tx_id" bigint,
"payout_details" jsonb,
"batch_id" uuid,
"user_note" text,
"paid_proof_url" text,
"paid_proof_note" text,
"paid_marked_at" timestamp with time zone,
"paid_marked_by" uuid,
"agent_paid_status" text default 'unpaid'::text,
"cycle_month" date default (date_trunc('month'::text, now()))::date,
"cycle_id" bigint,
"payout_batch_id" bigint);
alter table public."gem_withdrawal_requests" add unique(id);
create sequence if not exists public."gift_catalog_id_seq";
create table public."gift_catalog" ("id" bigint default nextval('gift_catalog_id_seq'::regclass),
"code" text,
"name_en" text,
"name_ar" text,
"icon_url" text,
"cost" integer default 0,
"gems_awarded" integer default 0,
"reward_level" integer default 0,
"is_active" boolean default true,
"sort_order" integer default 0,
"created_at" timestamp with time zone default now(),
"chat_unlock_hours" integer default 0,
"animation_type" text default 'floating'::text,
"animation_asset_url" text,
"animation_asset_type" text default 'css'::text,
"animation_duration_ms" integer default 3000,
"effect_level" text default 'small'::text,
"show_in_room_chat" boolean default true,
"show_in_room_overlay" boolean default true,
"show_in_global_ticker" boolean default false,
"is_room_gift_enabled" boolean default true,
"overlay_image_url" text,
"ticker_image_url" text,
"priority" integer default 0,
"sound_key" text,
"metadata" jsonb default '{}'::jsonb,
"category" text default 'general'::text,
"is_vip_only" boolean default false,
"is_lucky" boolean default false,
"lucky_multipliers" integer[] default '{0,1,2,3,5}'::integer[],
"bag_only" boolean default false,
"is_exclusive" boolean default false,
"exclusive_user_id" uuid,
"exclusive_valid_until" timestamp with time zone,
"display_size" text default 'small'::text,
"is_profile_gift_enabled" boolean default true);
alter table public."gift_catalog" add unique(id);
create sequence if not exists public."gifts_id_seq";
create table public."gifts" ("id" bigint default nextval('gifts_id_seq'::regclass),
"sender_id" uuid,
"receiver_id" uuid,
"gift_type" text,
"coins_spent" integer default 0,
"created_at" timestamp with time zone default now());
alter table public."gifts" add unique(id);
create table public."photos" ("id" uuid default gen_random_uuid(),
"user_id" uuid,
"profile_id" bigint,
"url" text,
"caption" text,
"is_primary" boolean default false,
"is_public" boolean default true,
"created_at" timestamp with time zone default now());
alter table public."photos" add unique(id);
create sequence if not exists public."profile_id_seq";
create table public."profiles" ("id" uuid,
"profile_id" bigint default nextval('profile_id_seq'::regclass),
"name" text,
"gender" text,
"age" integer,
"from" text,
"bio" text,
"interests" text[],
"plan" text default 'free'::text,
"verified" boolean default false,
"last_seen" timestamp with time zone default now(),
"settings" jsonb default '{"language": "en", "showLastSeen": true, "profileVisibility": "public", "blurPhotosForNonMatches": false}'::jsonb,
"referral_code" text,
"referred_by" text,
"created_at" timestamp with time zone default now(),
"updated_at" timestamp with time zone,
"avatar_url" text,
"isadmin" boolean default false,
"occupation" text,
"lookingfor" text,
"living_in" text,
"country" text,
"search_tsv" tsvector,
"marital_status" text,
"from_country_code" text,
"living_in_country_code" text,
"living_in_code" text,
"from_code" text,
"marital" text,
"is_active_at" timestamp with time zone,
"is_blocked" boolean default false,
"vip_number" bigint,
"is_vip" boolean default false,
"vip_until" timestamp with time zone,
"last_seen_at" timestamp with time zone default now(),
"is_agent" boolean default false,
"last_read_agency_at" timestamp with time zone default now(),
"admin_role" text,
"do_not_disturb" boolean default false,
"staff_role" text);
alter table public."profiles" add unique(id);
create table public."recharge_agent_topups" ("id" bigint,
"agent_user_id" uuid,
"agent_profile_id" bigint,
"amount" integer,
"reason" text,
"created_at" timestamp with time zone default now());
alter table public."recharge_agent_topups" add unique(id);
create sequence if not exists public."recharge_agent_transfers_id_seq";
create table public."recharge_agent_transfers" ("id" bigint default nextval('recharge_agent_transfers_id_seq'::regclass),
"agent_user_id" uuid,
"agent_profile_id" bigint,
"client_user_id" uuid,
"client_profile_id" bigint,
"amount" integer,
"note" text,
"created_at" timestamp with time zone default now());
alter table public."recharge_agent_transfers" add unique(id);
create table public."recharge_agents" ("id" bigint,
"name" text,
"country_code" text,
"contact_info" text,
"is_active" boolean default true,
"created_at" timestamp with time zone default now(),
"updated_at" timestamp with time zone default now(),
"user_id" uuid,
"profile_id" bigint);
alter table public."recharge_agents" add unique(id);
create sequence if not exists public."reward_history_id_seq";
create table public."reward_history" ("id" bigint default nextval('reward_history_id_seq'::regclass),
"user_id" uuid,
"type" text,
"delta" integer,
"meta" jsonb,
"created_at" timestamp with time zone default now(),
"coins_delta" integer default 0,
"gems_delta" integer default 0,
"user_profile_id" bigint,
"source_profile_id" bigint);
alter table public."reward_history" add unique(id);
create sequence if not exists public."sent_gifts_id_seq";
create table public."sent_gifts" ("id" bigint default nextval('sent_gifts_id_seq'::regclass),
"sender_id" uuid,
"recipient_id" uuid,
"gift_id" bigint,
"message" text,
"coins_spent" integer,
"gems_awarded" integer,
"created_at" timestamp with time zone default now(),
"cost" integer default 0,
"exp_added" integer default 0,
"broadcast_id" uuid,
"channel_id" uuid);
alter table public."sent_gifts" add unique(id);
create table public."staff_user_permissions" ("user_id" uuid,
"can_manage_agencies" boolean,
"can_manage_withdrawals" boolean,
"can_manage_rooms" boolean,
"can_manage_users" boolean,
"can_manage_banners" boolean,
"can_send_notifications" boolean,
"can_manage_finance" boolean,
"updated_at" timestamp with time zone default now(),
"updated_by" uuid,
"can_manage_gifts" boolean,
"can_manage_rewards" boolean,
"can_manage_plans" boolean,
"can_manage_coins" boolean,
"can_manage_reports" boolean,
"can_manage_settings" boolean,
"can_manage_seed" boolean,
"can_manage_tools" boolean,
"can_manage_staff" boolean,
"can_manage_notifications" boolean default false);
create sequence if not exists public."trigger_debug_logs_id_seq";
create table public."trigger_debug_logs" ("id" bigint default nextval('trigger_debug_logs_id_seq'::regclass) not null,
"event_type" text,
"user_id" uuid,
"details" text,
"error_message" text,
"created_at" timestamp with time zone default now());
alter table public."trigger_debug_logs" add unique(id);
create sequence if not exists public."user_bans_id_seq";
create table public."user_bans" ("id" bigint default nextval('user_bans_id_seq'::regclass),
"user_id" uuid,
"banned_by" uuid,
"banned_until" timestamp with time zone,
"reason" text,
"is_active" boolean default true,
"created_at" timestamp with time zone default now());
alter table public."user_bans" add unique(id);
create sequence if not exists public."wallet_events_id_seq";
create table public."wallet_events" ("id" bigint default nextval('wallet_events_id_seq'::regclass),
"user_id" uuid,
"event_type" text,
"coins_delta" integer default 0,
"gems_delta" integer default 0,
"description" text,
"meta" jsonb default '{}'::jsonb,
"created_at" timestamp with time zone default now());
alter table public."wallet_events" add unique(id);
create table public."wallets" ("user_id" uuid,
"coins" integer default 0,
"updated_at" timestamp with time zone default now(),
"gems" integer default 0,
"level" integer default 1,
"xp" integer default 0,
"exp" integer default 0,
"created_at" timestamp with time zone default now(),
"is_vip" boolean default false,
"gems_on_hold" integer default 0);
create table public."withdrawal_history" ("id" bigint generated by default as identity not null,
"request_id" bigint,
"agency_user_id" uuid,
"cycle_id" bigint,
"gems_requested" integer,
"gems_approved" integer,
"gems_paid" integer,
"status" text,
"created_at" timestamp with time zone default now(),
"archived_at" timestamp with time zone default now());
alter table public."withdrawal_history" add unique(id);
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION famo_private.require_user_management_access()\n RETURNS boolean\n LANGUAGE plpgsql\n STABLE SECURITY DEFINER\n SET search_path TO ''\nAS $function$\nbegin\n -- No caller-supplied actor/role/capability. Match current AdminLayout + v_staff_users.\n if auth.uid() is null or not exists (\n   select 1 from public.profiles p\n   join auth.users a on a.id=p.id\n   left join public.staff_user_permissions s on s.user_id=p.id\n   left join public.admin_role_permissions r on r.role=p.staff_role\n   where p.id=auth.uid()\n     and not coalesce(p.is_blocked,false)\n     and (a.banned_until is null or a.banned_until<=now())\n     and not exists(select 1 from public.user_bans b where b.user_id=p.id\n       and b.is_active and (b.banned_until is null or b.banned_until>now()))\n     and (p.isadmin=true or p.staff_role='manager'\n       or (p.staff_role is not null and coalesce(s.can_manage_users,r.can_manage_users,false)))\n ) then raise exception 'user_management_not_authorized' using errcode='42501'; end if;\n return true;\nend $function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.admin_deduct_coins_from_recharge_agent(p_profile_id bigint, p_amount integer, p_reason text DEFAULT NULL::text)\n RETURNS jsonb\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public', 'pg_temp'\nAS $function$\r\nDECLARE\r\n  v_user_id uuid;\r\n  v_current_balance integer;\r\nBEGIN\n  IF auth.uid() IS NULL OR NOT coalesce(public.is_admin(auth.uid()) OR public.is_staff_member(),false) THEN\n    RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501';\n  END IF;\r\n  IF NOT (public.is_admin(auth.uid()) OR public.is_staff_member()) THEN\r\n    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');\r\n  END IF;\r\n\r\n  IF p_amount IS NULL OR p_amount <= 0 THEN\r\n    RETURN jsonb_build_object('success', false, 'error', 'amount_must_be_positive');\r\n  END IF;\r\n\r\n  SELECT ra.user_id INTO v_user_id\r\n  FROM recharge_agents ra\r\n  JOIN profiles p ON p.id = ra.user_id\r\n  WHERE p.profile_id = p_profile_id AND ra.is_active = true\r\n  LIMIT 1;\r\n\r\n  IF v_user_id IS NULL THEN\r\n    RETURN jsonb_build_object('success', false, 'error', 'recharge_agent_not_found');\r\n  END IF;\r\n\r\n  PERFORM 1 FROM public.recharge_agents WHERE user_id=v_user_id FOR UPDATE;\n  v_current_balance := public.get_recharge_agent_available_balance(v_user_id);\r\n  IF v_current_balance < p_amount THEN\r\n    RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance',\r\n      'current_balance', v_current_balance);\r\n  END IF;\r\n\r\n  -- خصم بـ topup سالب\r\n  INSERT INTO recharge_agent_topups(agent_user_id, agent_profile_id, amount, reason)\r\n  VALUES (v_user_id, p_profile_id, -p_amount,\r\n    COALESCE(p_reason, 'Admin manual deduction'));\r\n\r\n  INSERT INTO wallet_events(user_id, event_type, coins_delta, description, meta)\r\n  VALUES (\r\n    v_user_id, 'admin_recharge_agent_deduct', -p_amount,\r\n    COALESCE(p_reason, 'Admin manual recharge agent deduction'),\r\n    jsonb_build_object('admin_id', auth.uid(), 'profile_id', p_profile_id)\r\n  );\r\n\r\n  RETURN jsonb_build_object('success', true, 'amount', -p_amount,\r\n    'new_balance', v_current_balance - p_amount);\r\nEND;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.admin_get_wallet_info(p_profile_id bigint)\n RETURNS jsonb\n LANGUAGE plpgsql\n STABLE SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\nDECLARE\r\n  v_user_id uuid;\r\n  v_wallet record;\r\n  v_agent_balance integer := 0;\r\n  v_agent_name text;\r\n  v_country_code text;\r\n  v_is_agent boolean := false;\r\nBEGIN\r\n  IF NOT (public.is_admin(auth.uid()) OR public.is_staff_member()) THEN\r\n    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');\r\n  END IF;\r\n\r\n  SELECT id INTO v_user_id FROM profiles WHERE profile_id = p_profile_id;\r\n  IF v_user_id IS NULL THEN\r\n    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');\r\n  END IF;\r\n\r\n  SELECT * INTO v_wallet FROM wallets WHERE user_id = v_user_id;\r\n\r\n  SELECT ra.name, ra.country_code INTO v_agent_name, v_country_code\r\n  FROM recharge_agents ra\r\n  WHERE ra.user_id = v_user_id AND ra.is_active = true\r\n  LIMIT 1;\r\n\r\n  IF v_agent_name IS NOT NULL THEN\r\n    v_is_agent := true;\r\n    -- نستخدم نفس المنطق الصح\r\n    v_agent_balance := public.get_recharge_agent_available_balance(v_user_id);\r\n  END IF;\r\n\r\n  RETURN jsonb_build_object(\r\n    'success', true,\r\n    'user_id', v_user_id,\r\n    'coins', COALESCE(v_wallet.coins, 0),\r\n    'gems', COALESCE(v_wallet.gems, 0),\r\n    'is_agent', v_is_agent,\r\n    'agent_name', v_agent_name,\r\n    'agent_country', v_country_code,\r\n    'agent_balance', GREATEST(v_agent_balance, 0)\r\n  );\r\nEND;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.convert_gems_to_coins(p_gems_to_convert integer)\n RETURNS jsonb\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\nDECLARE\r\n    v_user_id uuid;\r\n    v_wallet public.wallets%ROWTYPE;\r\n    v_coins_to_add integer;\r\n    v_rate numeric := 0.1; -- 10 gems = 1 coin, so 1 gem = 0.1 coin\r\nBEGIN\r\n    -- 1. Authentication check\r\n    v_user_id := auth.uid();\r\n    IF v_user_id IS NULL THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');\r\n    END IF;\r\n\r\n    -- 2. Validate input\r\n    IF p_gems_to_convert IS NULL OR p_gems_to_convert <= 0 THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Amount must be positive');\r\n    END IF;\r\n\r\n    IF p_gems_to_convert < 1000 THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Minimum conversion is 1000 gems');\r\n    END IF;\r\n\r\n    IF p_gems_to_convert % 10 <> 0 THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Gems must be a multiple of 10');\r\n    END IF;\r\n\r\n    -- 3. Lock wallet row for update\r\n    SELECT *\r\n    INTO v_wallet\r\n    FROM public.wallets\r\n    WHERE user_id = v_user_id\r\n    FOR UPDATE;\r\n\r\n    IF v_wallet IS NULL THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');\r\n    END IF;\r\n\r\n    -- 4. Check sufficient balance\r\n    IF v_wallet.gems < p_gems_to_convert THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Insufficient gems');\r\n    END IF;\r\n\r\n    -- 5. Calculate coins to add\r\n    v_coins_to_add := p_gems_to_convert / 10;\r\n\r\n    -- 6. Update wallet\r\n    UPDATE public.wallets\r\n    SET \r\n        gems = gems - p_gems_to_convert,\r\n        coins = coins + v_coins_to_add,\r\n        updated_at = now()\r\n    WHERE user_id = v_user_id;\r\n\r\n    -- 7. Log conversion (قبل/بعد)\r\n    INSERT INTO public.gem_to_coin_conversions (\r\n        user_id,\r\n        gems_before,\r\n        gems_converted,\r\n        gems_after,\r\n        coins_before,\r\n        coins_added,\r\n        coins_after,\r\n        rate,\r\n        created_at\r\n    )\r\n    VALUES (\r\n        v_user_id,\r\n        v_wallet.gems,\r\n        p_gems_to_convert,\r\n        v_wallet.gems - p_gems_to_convert,\r\n        v_wallet.coins,\r\n        v_coins_to_add,\r\n        v_wallet.coins + v_coins_to_add,\r\n        v_rate,\r\n        now()\r\n    );\r\n\r\n    -- 8. Return success\r\n    RETURN jsonb_build_object(\r\n        'success', true, \r\n        'gems_spent', p_gems_to_convert, \r\n        'coins_added', v_coins_to_add\r\n    );\r\n\r\nEXCEPTION WHEN OTHERS THEN\r\n    RETURN jsonb_build_object('success', false, 'error', SQLERRM);\r\nEND;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.convert_gems_to_coins_test(p_user_id uuid, p_gems_to_convert integer)\n RETURNS jsonb\n LANGUAGE plpgsql\nAS $function$\r\nDECLARE\r\n    v_wallet public.wallets%ROWTYPE;\r\n    v_coins_to_add integer;\r\n    v_rate numeric := 0.1;\r\nBEGIN\r\n    IF p_gems_to_convert < 1000 THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Minimum conversion is 1000 gems');\r\n    END IF;\r\n\r\n    SELECT * INTO v_wallet\r\n    FROM public.wallets\r\n    WHERE user_id = p_user_id\r\n    FOR UPDATE;\r\n\r\n    IF v_wallet IS NULL THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');\r\n    END IF;\r\n\r\n    IF v_wallet.gems < p_gems_to_convert THEN\r\n        RETURN jsonb_build_object('success', false, 'error', 'Insufficient gems');\r\n    END IF;\r\n\r\n    v_coins_to_add := p_gems_to_convert / 10;\r\n\r\n    UPDATE public.wallets\r\n    SET \r\n        gems = gems - p_gems_to_convert,\r\n        coins = coins + v_coins_to_add,\r\n        updated_at = now()\r\n    WHERE user_id = p_user_id;\r\n\r\n    INSERT INTO public.gem_to_coin_conversions (\r\n        user_id, gems_before, gems_converted, gems_after,\r\n        coins_before, coins_added, coins_after, rate, created_at\r\n    )\r\n    VALUES (\r\n        p_user_id,\r\n        v_wallet.gems,\r\n        p_gems_to_convert,\r\n        v_wallet.gems - p_gems_to_convert,\r\n        v_wallet.coins,\r\n        v_coins_to_add,\r\n        v_wallet.coins + v_coins_to_add,\r\n        v_rate,\r\n        now()\r\n    );\r\n\r\n    RETURN jsonb_build_object(\r\n        'success', true,\r\n        'gems_spent', p_gems_to_convert,\r\n        'coins_added', v_coins_to_add\r\n    );\r\nEND;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.debug_agent_client_earnings(p_agent_id uuid)\n RETURNS TABLE(client_id uuid, client_profile_id bigint, client_name text, client_avatar_url text, client_agent_gems integer, last_earning_at timestamp with time zone)\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  WITH my_agency AS (\r\n    SELECT id\r\n    FROM public.agencies\r\n    WHERE owner_user_id = p_agent_id\r\n    LIMIT 1\r\n  )\r\n  SELECT\r\n    p.id AS client_id,\r\n    p.profile_id AS client_profile_id,\r\n    p.name AS client_name,\r\n    p.avatar_url AS client_avatar_url,\r\n    COALESCE(SUM(e.display_gems), 0)::int AS client_agent_gems,\r\n    MAX(e.created_at) AS last_earning_at\r\n  FROM public.agency_memberships m\r\n  JOIN my_agency a ON a.id = m.agency_id\r\n  JOIN public.profiles p ON p.id = m.user_id\r\n  LEFT JOIN public.agency_gift_events e\r\n    ON e.agency_id = m.agency_id\r\n   AND e.client_user_id = m.user_id\r\n  WHERE m.left_at IS NULL\r\n  GROUP BY p.id, p.profile_id, p.name, p.avatar_url\r\n  ORDER BY last_earning_at DESC NULLS LAST, client_name;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.debug_recharge_agent_balance(p_user_id uuid)\n RETURNS TABLE(agent_user_id uuid, total_topups bigint, total_transfers bigint, available_balance bigint)\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  select\r\n    p_user_id as agent_user_id,\r\n    coalesce((select sum(t.amount)::bigint from public.recharge_agent_topups t where t.agent_user_id = p_user_id), 0) as total_topups,\r\n    coalesce((select sum(x.amount)::bigint from public.recharge_agent_transfers x where x.agent_user_id = p_user_id), 0) as total_transfers,\r\n    (\r\n      coalesce((select sum(t.amount)::bigint from public.recharge_agent_topups t where t.agent_user_id = p_user_id), 0)\r\n      -\r\n      coalesce((select sum(x.amount)::bigint from public.recharge_agent_transfers x where x.agent_user_id = p_user_id), 0)\r\n    ) as available_balance;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.ensure_wallet(p_user_id uuid)\n RETURNS wallets\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\ndeclare\n  v_wallet public.wallets%rowtype;\nbegin\n  select * into v_wallet\n  from public.wallets\n  where user_id = p_user_id;\n\n  if not found then\n    insert into public.wallets (\n      user_id, \n      coins, \n      gems, \n      gems_on_hold, \n      level, \n      xp, \n      created_at, \n      updated_at\n    )\n    values (\n      p_user_id, \n      0, \n      0, \n      0, -- Initialize gems_on_hold\n      1, \n      0, \n      now(), \n      now()\n    )\n    returning * into v_wallet;\n  end if;\n\n  return v_wallet;\nend;\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_agent_client_balances()\n RETURNS TABLE(client_id uuid, client_profile_id bigint, client_name text, client_avatar_url text, client_gem_balance integer, client_agent_gems integer, last_earning_at timestamp with time zone)\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  with agent as (\r\n    select id, profile_id\r\n    from public.profiles\r\n    where id = auth.uid()\r\n  )\r\n  select\r\n    cp.id as client_id,\r\n    c.client_profile_id,\r\n    cp.name as client_name,\r\n    cp.avatar_url as client_avatar_url,\r\n    coalesce(w.gems, 0) as client_gem_balance,\r\n    coalesce(c.total_gems_from_client, 0)::integer as client_agent_gems,\r\n    c.last_earning_at\r\n  from public.v_agent_client_earnings c\r\n  join agent a\r\n    on a.profile_id = c.agent_profile_id\r\n  join public.profiles cp\r\n    on cp.profile_id = c.client_profile_id\r\n  left join public.wallets w\r\n    on w.user_id = cp.id\r\n  order by client_gem_balance desc;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_agent_client_earnings()\n RETURNS TABLE(client_id uuid, client_profile_id bigint, client_name text, client_avatar_url text, client_agent_gems integer, last_earning_at timestamp with time zone)\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  select *\r\n  from public.debug_agent_client_earnings(auth.uid());\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_agent_gem_totals()\n RETURNS TABLE(total_client_gems integer, agent_wallet_gems integer, total_available_gems integer)\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  with agent as (\r\n    select id, profile_id\r\n    from public.profiles\r\n    where id = auth.uid()\r\n  ),\r\n  client_rows as (\r\n    select\r\n      sum(coalesce(w.gems, 0))::integer as total_client_gems\r\n    from public.v_agent_client_earnings c\r\n    join agent a\r\n      on a.profile_id = c.agent_profile_id\r\n    join public.profiles cp\r\n      on cp.profile_id = c.client_profile_id\r\n    left join public.wallets w\r\n      on w.user_id = cp.id\r\n  ),\r\n  agent_wallet as (\r\n    select\r\n      coalesce(w.gems, 0)::integer as agent_wallet_gems\r\n    from agent a\r\n    left join public.wallets w\r\n      on w.user_id = a.id\r\n  )\r\n  select\r\n    c.total_client_gems,\r\n    a.agent_wallet_gems,\r\n    c.total_client_gems + a.agent_wallet_gems as total_available_gems\r\n  from client_rows c, agent_wallet a;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_recharge_agent_available_balance(p_user_id uuid)\n RETURNS integer\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  select\r\n      coalesce((\r\n        select sum(t.amount)\r\n        from public.recharge_agent_topups t\r\n        where t.agent_user_id = p_user_id\r\n      ), 0)\r\n    -\r\n      coalesce((\r\n        select sum(tr.amount)\r\n        from public.recharge_agent_transfers tr\r\n        where tr.agent_user_id = p_user_id\r\n      ), 0);\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_recharge_agent_balance(p_user_id uuid)\n RETURNS integer\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  select coalesce(sum(amount), 0)::integer\r\n  from public.recharge_agent_topups\r\n  where agent_user_id = p_user_id;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_recharge_agent_balance_for_current_user()\n RETURNS integer\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\n  select public.get_recharge_agent_available_balance(auth.uid());\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_user_agency_id_at(p_user_id uuid, p_time timestamp with time zone)\n RETURNS uuid\n LANGUAGE sql\n STABLE\nAS $function$\r\n  select m.agency_id\r\n  from public.agency_memberships m\r\n  where m.user_id = p_user_id\r\n    and m.joined_at <= p_time\r\n    and (m.left_at is null or m.left_at > p_time)\r\n  order by m.joined_at desc\r\n  limit 1;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.get_wallet_activity(p_user_id uuid)\n RETURNS TABLE(activity_type text, coins_change integer, gems_change integer, description text, created_at timestamp with time zone)\n LANGUAGE sql\n SECURITY DEFINER\n SET search_path TO 'public', 'pg_temp'\nAS $function$\n  (\n    -- Wallet Events (Generic)\n    select\n      we.event_type as activity_type,\n      we.coins_delta as coins_change,\n      we.gems_delta as gems_change,\n      coalesce(we.description, we.event_type) as description,\n      we.created_at\n    from public.wallet_events we\n    where we.user_id = p_user_id\n  )\n  union all\n  (\n    -- Gems -> Coins\n    select\n      'gems_to_coins'::text,\n      c.coins_added,\n      -c.gems_converted,\n      ('Converted ' || c.gems_converted || ' gems to ' || c.coins_added || ' coins')::text,\n      c.created_at\n    from public.gem_to_coin_conversions c\n    where c.user_id = p_user_id\n  )\n  union all\n  (\n    -- Withdrawal Requests (Requester view)\n    select\n      'withdrawal'::text,\n      0,\n      -w.gems_requested,\n      case \n        when w.status = 'paid' then 'Withdrawal Paid #' || w.id\n        when w.status = 'rejected' then 'Withdrawal Rejected #' || w.id\n        else 'Withdrawal Request #' || w.id || ' (' || w.status || ')'\n      end as description,\n      w.created_at\n    from public.gem_withdrawal_requests w\n    where w.user_id = p_user_id\n  )\n  union all\n  (\n    -- Recharge Agent Topups (Compensation specifically)\n    select\n      'agent_compensation'::text,\n      t.amount as coins_change,\n      0 as gems_change,\n      t.reason as description,\n      t.created_at\n    from public.recharge_agent_topups t\n    where t.agent_user_id = p_user_id \n      and t.reason LIKE 'Compensation for withdrawal request #%'\n  )\n  order by created_at desc;\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.is_admin(p_user_id uuid DEFAULT auth.uid())\n RETURNS boolean\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public', 'pg_temp'\nAS $function$\r\nDECLARE\r\n  v_is_admin boolean;\r\n  v_admin_role text;\r\n  v_staff_role text;\r\nBEGIN\r\n  IF p_user_id IS NULL THEN\r\n    RETURN false;\r\n  END IF;\r\n\r\n  SELECT isadmin, admin_role, staff_role\r\n  INTO v_is_admin, v_admin_role, v_staff_role\r\n  FROM public.profiles WHERE id = p_user_id;\r\n\r\n  IF COALESCE(v_is_admin, false) THEN\r\n    RETURN true;\r\n  END IF;\r\n\r\n  IF v_admin_role IN ('admin', 'manager') THEN\r\n    RETURN true;\r\n  END IF;\r\n\r\n  IF v_staff_role IN ('admin', 'manager') THEN\r\n    RETURN true;\r\n  END IF;\r\n\r\n  RETURN false;\r\nEND;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.is_staff_member()\n RETURNS boolean\n LANGUAGE sql\n STABLE SECURITY DEFINER\nAS $function$\r\n  SELECT EXISTS (\r\n    SELECT 1 FROM profiles\r\n    WHERE profiles.id = auth.uid()\r\n    AND (\r\n      profiles.staff_role IN ('moderator', 'manager', 'admin')\r\n      OR profiles.isadmin = true\r\n    )\r\n  );\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.log_withdrawal_request_audit(p_request_id bigint, p_reason text)\n RETURNS void\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\nDECLARE\n    v_req public.gem_withdrawal_requests%ROWTYPE;\nBEGIN\n    SELECT * INTO v_req FROM public.gem_withdrawal_requests WHERE id = p_request_id;\n    IF FOUND THEN\n        -- Insert into history archive (Rule 1 & 3)\n        INSERT INTO public.withdrawal_history (\n            request_id, agency_user_id, cycle_id, gems_requested, status, created_at\n        ) VALUES (\n            v_req.id, v_req.user_id, v_req.cycle_id, v_req.gems_requested, v_req.status, now()\n        );\n        \n        -- Insert into generic audit\n        INSERT INTO public.audit_log (\n            entity_type, entity_id, action, new_value, changed_by, reason\n        ) VALUES (\n            'gem_withdrawal_request',\n            p_request_id::text,\n            'CREATE',\n            to_jsonb(v_req),\n            auth.uid(),\n            p_reason\n        );\n    END IF;\nEND;\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.next_profile_id()\n RETURNS bigint\n LANGUAGE plpgsql\nAS $function$\r\ndeclare v bigint;\r\nbegin\r\n  -- لو المفتاح مش موجود ننشئه عند 200000\r\n  insert into public.counters(key, value)\r\n  values ('profile_id', 200000)\r\n  on conflict (key) do nothing;\r\n\r\n  update public.counters\r\n  set value = value + 1\r\n  where key = 'profile_id'\r\n  returning value into v;\r\n\r\n  return v;\r\nend;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.recharge_agent_send_coins(p_client_profile_id bigint, p_amount integer, p_note text)\n RETURNS json\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public', 'pg_temp'\nAS $function$\r\ndeclare\r\n  v_agent_user_id     uuid := auth.uid();\r\n  v_agent_profile_id  bigint;\r\n  v_client_user_id    uuid;\r\n  v_available_balance integer;\r\n  -- referral\r\n  v_referral          record;\r\n  v_commission_coins  integer;\r\nbegin\r\n  if v_agent_user_id is null then\r\n    return json_build_object('success', false, 'error', 'not_authenticated');\r\n  end if;\r\n\r\n  if p_amount IS NULL OR p_amount <= 0 then\r\n    return json_build_object('success', false, 'error', 'amount_must_be_positive');\r\n  end if;\r\n\r\n  select profile_id\r\n    into v_agent_profile_id\r\n  from public.recharge_agents\r\n  where user_id = v_agent_user_id\r\n    and is_active = true FOR UPDATE;\r\n\r\n  if v_agent_profile_id is null then\r\n    return json_build_object('success', false, 'error', 'not_a_recharge_agent');\r\n  end if;\r\n\r\n  select id\r\n    into v_client_user_id\r\n  from public.profiles\r\n  where profile_id = p_client_profile_id;\r\n\r\n  if v_client_user_id is null then\r\n    return json_build_object('success', false, 'error', 'client_not_found');\r\n  end if;\r\n\r\n  v_available_balance := public.get_recharge_agent_available_balance(v_agent_user_id);\r\n\r\n  if v_available_balance < p_amount then\r\n    return json_build_object('success', false, 'error', 'insufficient_recharge_balance');\r\n  end if;\r\n\r\n  perform public.ensure_wallet(v_client_user_id);\r\n\r\n  -- إضافة الكوينز للعميل\r\n  update public.wallets\r\n  set coins = coins + p_amount,\r\n      updated_at = now()\r\n  where user_id = v_client_user_id;\r\n\r\n  insert into public.recharge_agent_transfers(\r\n    agent_user_id,\r\n    agent_profile_id,\r\n    client_user_id,\r\n    client_profile_id,\r\n    amount,\r\n    note\r\n  )\r\n  values (\r\n    v_agent_user_id,\r\n    v_agent_profile_id,\r\n    v_client_user_id,\r\n    p_client_profile_id,\r\n    p_amount,\r\n    coalesce(p_note, '')\r\n  );\r\n\r\n  -- Ledger للعميل\r\n  insert into public.wallet_events(user_id, event_type, coins_delta, description, meta)\r\n  values (\r\n    v_client_user_id,\r\n    'recharge_agent_transfer_in',\r\n    p_amount,\r\n    'Recharge from shipping agent',\r\n    jsonb_build_object(\r\n      'agent_user_id', v_agent_user_id,\r\n      'agent_profile_id', v_agent_profile_id,\r\n      'amount', p_amount,\r\n      'note', coalesce(p_note,'')\r\n    )\r\n  );\r\n\r\n  -- Ledger للوكيل\r\n  insert into public.wallet_events(user_id, event_type, coins_delta, description, meta)\r\n  values (\r\n    v_agent_user_id,\r\n    'recharge_agent_transfer_out',\r\n    -p_amount,\r\n    'Sent coins to client',\r\n    jsonb_build_object(\r\n      'client_user_id', v_client_user_id,\r\n      'client_profile_id', p_client_profile_id,\r\n      'amount', p_amount,\r\n      'note', coalesce(p_note,'')\r\n    )\r\n  );\r\n\r\n  -- ✅ Referral Commission\r\n  -- دور على وكيل عائلة عنده referral نشط لهذا العميل\r\n  SELECT ar.* INTO v_referral\r\n  FROM public.agency_referrals ar\r\n  WHERE ar.referred_user_id = v_client_user_id\r\n    AND ar.is_active = true\r\n    AND ar.expires_at > NOW()\r\n  LIMIT 1;\r\n\r\n  IF FOUND THEN\r\n    -- احسب الكوينز\r\n    v_commission_coins := FLOOR(p_amount * v_referral.commission_rate / 100);\r\n\r\n    IF v_commission_coins > 0 THEN\r\n      -- أضف الكوينز لوكيل العائلة\r\n      UPDATE public.wallets\r\n      SET coins = coins + v_commission_coins,\r\n          updated_at = NOW()\r\n      WHERE user_id = v_referral.agent_user_id;\n      IF NOT FOUND THEN RAISE EXCEPTION 'commission_wallet_missing'; END IF;\r\n\r\n      -- سجّل الكسب\r\n      INSERT INTO public.agency_referral_earnings (\r\n        agent_user_id,\r\n        referred_user_id,\r\n        recharge_amount_coins,\r\n        commission_coins,\r\n        commission_rate\r\n      )\r\n      VALUES (\r\n        v_referral.agent_user_id,\r\n        v_client_user_id,\r\n        p_amount,\r\n        v_commission_coins,\r\n        v_referral.commission_rate\r\n      );\r\n\r\n      -- Ledger لوكيل العائلة\r\n      INSERT INTO public.wallet_events(\r\n        user_id, event_type, coins_delta, description, meta\r\n      )\r\n      VALUES (\r\n        v_referral.agent_user_id,\r\n        'referral_commission',\r\n        v_commission_coins,\r\n        'Referral commission from recharge',\r\n        jsonb_build_object(\r\n          'referred_user_id', v_client_user_id,\r\n          'recharge_amount', p_amount,\r\n          'commission_rate', v_referral.commission_rate\r\n        )\r\n      );\r\n    END IF;\r\n  END IF;\r\n\r\n  return json_build_object('success', true);\r\nend;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.send_gift_secure(p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid)\n RETURNS jsonb\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public', 'pg_temp'\nAS $function$\r\ndeclare\r\n  v_coins_spent         integer;\r\n  v_gems_awarded        integer;\r\n  v_sender_wallet       record;\r\n  v_new_xp              integer;\r\n  v_new_level           integer;\r\nBEGIN\n  PERFORM famo_private.assert_gift_ingress(p_sender_id,p_recipient_id,p_gift_id,NULL,true);\r\n  -- 1) Get gift details\r\n  select cost, gems_awarded\r\n  into v_coins_spent, v_gems_awarded\r\n  from public.gift_catalog\r\n  where id = p_gift_id;\r\n\r\n  if not found then\r\n    raise exception 'Gift not found';\r\n  end if;\r\n\r\n  -- 2) Lock sender wallet\r\n  select *\r\n  into v_sender_wallet\r\n  from public.wallets\r\n  where user_id = p_sender_id\r\n  for update;\r\n\r\n  if v_sender_wallet is null then\r\n    raise exception 'Sender wallet not found';\r\n  end if;\r\n\r\n  if v_sender_wallet.coins < v_coins_spent then\r\n    raise exception 'Insufficient coins';\r\n  end if;\r\n\r\n  -- 3) Update coins + xp/level\r\n  v_new_xp := coalesce(v_sender_wallet.xp, 0) + v_coins_spent;\r\n  v_new_level := public.calculate_level_from_exp(v_new_xp);\r\n\r\n  update public.wallets\r\n  set\r\n    coins = coins - v_coins_spent,\r\n    xp = v_new_xp,\r\n    level = v_new_level,\r\n    updated_at = now()\r\n  where user_id = p_sender_id;\r\n\r\n  -- Recipient credit is part of this same transaction; receipt replay stays upstream.\n  IF coalesce(v_gems_awarded, 0) > 0 THEN\n    PERFORM public.ensure_wallet(p_recipient_id);\n    UPDATE public.wallets\n    SET gems = gems + v_gems_awarded, updated_at = now()\n    WHERE user_id = p_recipient_id;\n  END IF;\n\n  -- 4) Insert sent_gifts (preserves Gift message and agency commission triggers)\r\n  insert into public.sent_gifts (\r\n    sender_id,\r\n    recipient_id,\r\n    gift_id,\r\n    coins_spent,\r\n    gems_awarded,\r\n    cost,\r\n    exp_added,\r\n    created_at\r\n  ) values (\r\n    p_sender_id,\r\n    p_recipient_id,\r\n    p_gift_id,\r\n    v_coins_spent,\r\n    v_gems_awarded,\r\n    v_coins_spent,\r\n    v_coins_spent,\r\n    now()\r\n  );\r\n\r\n  -- 5) Return\r\n  return jsonb_build_object(\r\n    'success', true,\r\n    'coins_spent', v_coins_spent,\r\n    'gems_awarded', v_gems_awarded\r\n  );\r\nend;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.sent_gifts_agent_commission()\n RETURNS trigger\n LANGUAGE plpgsql\n SECURITY DEFINER\nAS $function$\r\ndeclare\r\n  v_recipient_profile public.profiles%rowtype;\r\n  v_agent_id uuid;\r\n  v_total_gems numeric;\r\n  v_agent_gems integer;\r\nbegin\r\n  -- لو مفيش جواهر فى الهدية يبقى مفيش عمولة\r\n  if NEW.gems_awarded is null or NEW.gems_awarded <= 0 then\r\n    return NEW;\r\n  end if;\r\n\r\n  -- نجيب بروفايل المستقبل\r\n  select *\r\n  into v_recipient_profile\r\n  from public.profiles\r\n  where id = NEW.recipient_id;\r\n\r\n  -- لو معندوش بروفايل أو مش منتسب لوكالة نرجع من غير حاجة\r\n  if not found or v_recipient_profile.referred_by is null then\r\n    return NEW;\r\n  end if;\r\n\r\n  -- نجيب الوكيل عن طريق referral_code المخزّن فى referred_by\r\n  select id\r\n  into v_agent_id\r\n  from public.profiles\r\n  where referral_code = v_recipient_profile.referred_by\r\n    and is_agent = true\r\n  limit 1;\r\n\r\n  -- لو ملقيناش وكيل مطابق نرجع من غير حاجة\r\n  if not found then\r\n    return NEW;\r\n  end if;\r\n\r\n  -- حساب الجواهر الكلية والعمولة:\r\n  -- المستقبل بياخد 50% من إجمالى الجواهر\r\n  v_total_gems := round(NEW.gems_awarded::numeric / 0.5);\r\n  -- الوكيل 30% من الإجمالى\r\n  v_agent_gems := round(v_total_gems * 0.3);\r\n\r\n  if v_agent_gems <= 0 then\r\n    return NEW;\r\n  end if;\r\n\r\n  -- نحدّث محفظة الوكيل\r\n  update public.wallets\r\n  set gems = coalesce(gems, 0) + v_agent_gems,\r\n      updated_at = now()\r\n  where user_id = v_agent_id;\r\n\r\n  -- لو الوكيل معندوش محفظة، نعمله واحدة جديدة\r\n  if not found then\r\n    insert into public.wallets (\r\n      user_id,\r\n      coins,\r\n      gems,\r\n      level,\r\n      xp,\r\n      exp,\r\n      created_at,\r\n      updated_at,\r\n      is_vip\r\n    ) values (\r\n      v_agent_id,\r\n      0,\r\n      v_agent_gems,\r\n      1,\r\n      0,\r\n      0,\r\n      now(),\r\n      now(),\r\n      false\r\n    );\r\n  end if;\r\n\r\n  return NEW;\r\nend;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.trg_update_members_gems_on_conversion()\n RETURNS trigger\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public'\nAS $function$\r\ndeclare\r\n  v_agency_id uuid;\r\n  v_agency_user_id uuid;\r\n  v_cycle_month date;\r\n  v_gems_converted integer;\r\nbegin\r\n  -- جيب كام gems اتحولت\r\n  v_gems_converted := NEW.gems_converted;\r\n  if v_gems_converted <= 0 then\r\n    return new;\r\n  end if;\r\n\r\n  -- إيجاد الوكالة\r\n  v_agency_id := public.get_user_agency_id_at(\r\n    NEW.user_id,\r\n    now()\r\n  );\r\n  if v_agency_id is null then\r\n    return new;\r\n  end if;\r\n\r\n  -- إيجاد owner الوكالة\r\n  select owner_user_id into v_agency_user_id\r\n  from public.agencies\r\n  where id = v_agency_id;\r\n\r\n  if v_agency_user_id is null then\r\n    return new;\r\n  end if;\r\n\r\n  -- تحقق إن العضو via agent\r\n  if not exists (\r\n    select 1 from public.agency_memberships\r\n    where user_id = NEW.user_id\r\n      and agency_id = v_agency_id\r\n      and left_at is null\r\n      and coalesce(withdrawal_method, 'agent') = 'agent'\r\n  ) then\r\n    return new;\r\n  end if;\r\n\r\n  v_cycle_month := date_trunc('month', now())::date;\r\n\r\n  -- نقص من members_gems\r\n  update public.agency_withdrawal_cycles\r\n  set members_gems = GREATEST(0, members_gems - v_gems_converted)\r\n  where agency_user_id = v_agency_user_id\r\n    and cycle_month = v_cycle_month\r\n    and status = 'open';\r\n\r\n  return new;\r\nend;\r\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
do $restore$ begin execute ($def$"CREATE OR REPLACE FUNCTION public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid)\n RETURNS jsonb\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO 'public', 'pg_temp'\nAS $function$\nDECLARE\n  v_quantity integer;\n  v_gift record;\nBEGIN\n  PERFORM famo_private.assert_gift_ingress(p_user_id,p_receiver_id,p_gift_id,p_room_id,false);\n\n  -- A profile-only or deleted recipient cannot receive a gift. Lock the real\n  -- account until this transaction ends so concurrent deletion cannot race delivery.\n  PERFORM 1 FROM auth.users WHERE id = p_receiver_id FOR KEY SHARE;\n  IF NOT FOUND THEN\n    RETURN jsonb_build_object('success', false, 'error', 'gift_recipient_unavailable',\n      'error_code', 'gift_recipient_unavailable');\n  END IF;\n  -- تحقق من وجود الهدية في الـ Bag\n  SELECT quantity INTO v_quantity\n  FROM user_bag_items\n  WHERE user_id = p_user_id AND gift_id = p_gift_id\n  FOR UPDATE;\n\n  IF v_quantity IS NULL OR v_quantity < 1 THEN\n    RETURN jsonb_build_object('success', false, 'error', 'Gift not in bag or out of stock');\n  END IF;\n\n  -- قلل الكمية\n  UPDATE user_bag_items\n  SET quantity = quantity - 1\n  WHERE user_id = p_user_id AND gift_id = p_gift_id;\n\n  -- جيب بيانات الهدية\n  SELECT * INTO v_gift FROM gift_catalog WHERE id = p_gift_id;\n\n  -- Bag changes acquisition/payment, not the recipient's catalog Gems value.\n  IF coalesce(v_gift.gems_awarded, 0) > 0 THEN\n    PERFORM public.ensure_wallet(p_receiver_id);\n    UPDATE public.wallets\n    SET gems = gems + v_gift.gems_awarded, updated_at = now()\n    WHERE user_id = p_receiver_id;\n  END IF;\n\n  -- سجل حدث الإرسال (زي هدية عادية)\n  INSERT INTO live_room_gift_events (\n    room_id, sender_id, receiver_id, gift_id,\n    coins_spent, gems_awarded, quantity\n  ) VALUES (\n    p_room_id, p_user_id, p_receiver_id, p_gift_id,\n    0, v_gift.gems_awarded, 1\n  );\n\n  RETURN jsonb_build_object(\n    'success', true,\n    'remaining_quantity', v_quantity - 1\n  );\nEND;\n$function$\n"$def$::jsonb #>> '{}');end $restore$;
create view public.v_agent_referrals as  SELECT a.profile_id AS agent_profile_id,
    a.name AS agent_name,
    c.profile_id AS client_profile_id,
    c.name AS client_name,
    c.created_at AS client_created_at
   FROM profiles a
     JOIN profiles c ON c.referred_by = a.referral_code
  WHERE a.referral_code IS NOT NULL
  ORDER BY a.profile_id, c.created_at DESC;
create view public.v_agent_client_earnings as  SELECT ar.agent_profile_id,
    ar.client_profile_id,
    ar.client_name,
    COALESCE(sum(rh.gems_delta), 0::bigint) AS total_gems_from_client,
    max(rh.created_at) AS last_earning_at
   FROM v_agent_referrals ar
     LEFT JOIN reward_history rh ON rh.user_profile_id = ar.agent_profile_id AND rh.source_profile_id = ar.client_profile_id AND rh.type = 'gift_agent_share'::text
  GROUP BY ar.agent_profile_id, ar.client_profile_id, ar.client_name
  ORDER BY ar.agent_profile_id, (COALESCE(sum(rh.gems_delta), 0::bigint)) DESC;
create view public.v_agency_member_dashboard as  WITH active_members AS (
         SELECT am.agency_id,
            am.user_id,
            am.joined_at,
            am.left_at
           FROM agency_memberships am
          WHERE am.left_at IS NULL
        ), gifts AS (
         SELECT m_1.agency_id,
            m_1.user_id,
            COALESCE(sum(age.display_gems), 0::bigint) AS gifts_total,
            COALESCE(sum(
                CASE
                    WHEN age.created_at >= date_trunc('month'::text, now()) AND age.created_at < (date_trunc('month'::text, now()) + '1 mon'::interval) THEN age.display_gems
                    ELSE 0
                END), 0::bigint) AS gifts_this_month,
            max(age.created_at) AS last_gift_at
           FROM active_members m_1
             LEFT JOIN agency_gift_events age ON age.agency_id = m_1.agency_id AND age.client_user_id = m_1.user_id AND age.created_at >= m_1.joined_at
          GROUP BY m_1.agency_id, m_1.user_id
        ), conversions AS (
         SELECT m_1.agency_id,
            m_1.user_id,
            COALESCE(sum(gc.gems_converted), 0::bigint) AS converted_total,
            COALESCE(sum(
                CASE
                    WHEN gc.created_at >= date_trunc('month'::text, now()) AND gc.created_at < (date_trunc('month'::text, now()) + '1 mon'::interval) THEN gc.gems_converted
                    ELSE 0
                END), 0::bigint) AS converted_this_month,
            count(gc.id) AS conversions_total,
            count(gc.id) FILTER (WHERE gc.created_at >= date_trunc('month'::text, now()) AND gc.created_at < (date_trunc('month'::text, now()) + '1 mon'::interval)) AS conversions_this_month,
            max(gc.created_at) AS last_conversion_at
           FROM active_members m_1
             LEFT JOIN gem_to_coin_conversions gc ON gc.user_id = m_1.user_id AND gc.created_at >= m_1.joined_at
          GROUP BY m_1.agency_id, m_1.user_id
        )
 SELECT m.agency_id,
    m.user_id,
    m.joined_at,
    p.profile_id,
    p.name AS display_name,
    p.avatar_url,
    GREATEST(g.gifts_this_month - c.converted_this_month, 0::bigint) AS gems_this_month,
    c.conversions_this_month,
    GREATEST(g.gifts_total - c.converted_total, 0::bigint) AS gems_total,
    c.conversions_total,
    GREATEST(COALESCE(g.last_gift_at, '1970-01-01 00:00:00+00'::timestamp with time zone), COALESCE(c.last_conversion_at, '1970-01-01 00:00:00+00'::timestamp with time zone), m.joined_at) AS last_activity_at,
    c.last_conversion_at
   FROM active_members m
     LEFT JOIN profiles p ON p.id = m.user_id
     LEFT JOIN gifts g ON g.agency_id = m.agency_id AND g.user_id = m.user_id
     LEFT JOIN conversions c ON c.agency_id = m.agency_id AND c.user_id = m.user_id
  ORDER BY (GREATEST(g.gifts_this_month - c.converted_this_month, 0::bigint)) DESC, m.joined_at DESC;
create view public.v_users_admin with (security_barrier=true) as  SELECT p.id AS user_uuid,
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
     LEFT JOIN countries cl ON cl.code = p.living_in_code
  WHERE ( SELECT famo_private.require_user_management_access() AS require_user_management_access);
revoke all on table public."_profiles_orphans_backup" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."_profiles_orphans_backup" to service_role;
alter table public."_profiles_orphans_backup" enable row level security;
revoke all on table public."admin_role_permissions" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."admin_role_permissions" to anon;
grant SELECT,MAINTAIN on table public."admin_role_permissions" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."admin_role_permissions" to service_role;
alter table public."admin_role_permissions" enable row level security;
revoke all on table public."agencies" from public,anon,authenticated,service_role;
grant INSERT,SELECT,DELETE,MAINTAIN on table public."agencies" to anon;
grant INSERT,SELECT,DELETE,MAINTAIN on table public."agencies" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."agencies" to service_role;
alter table public."agencies" enable row level security;
revoke all on table public."agency_gift_events" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."agency_gift_events" to anon;
grant SELECT,MAINTAIN on table public."agency_gift_events" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."agency_gift_events" to service_role;
revoke all on table public."agency_memberships" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."agency_memberships" to anon;
grant SELECT,MAINTAIN on table public."agency_memberships" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."agency_memberships" to service_role;
alter table public."agency_memberships" enable row level security;
revoke all on table public."agency_referral_earnings" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."agency_referral_earnings" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."agency_referral_earnings" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."agency_referral_earnings" to service_role;
alter table public."agency_referral_earnings" enable row level security;
revoke all on table public."agency_referrals" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."agency_referrals" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."agency_referrals" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."agency_referrals" to service_role;
alter table public."agency_referrals" enable row level security;
revoke all on table public."agency_withdrawal_cycles" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."agency_withdrawal_cycles" to anon;
grant SELECT,MAINTAIN on table public."agency_withdrawal_cycles" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."agency_withdrawal_cycles" to service_role;
alter table public."agency_withdrawal_cycles" enable row level security;
revoke all on table public."audit_log" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."audit_log" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."audit_log" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."audit_log" to service_role;
alter table public."audit_log" enable row level security;
revoke all on table public."counters" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."counters" to anon;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."counters" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."counters" to service_role;
revoke all on table public."countries" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."countries" to anon;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."countries" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."countries" to service_role;
alter table public."countries" enable row level security;
revoke all on table public."gem_to_coin_conversions" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."gem_to_coin_conversions" to anon;
grant SELECT,MAINTAIN on table public."gem_to_coin_conversions" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."gem_to_coin_conversions" to service_role;
revoke all on table public."gem_withdrawal_requests" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."gem_withdrawal_requests" to anon;
grant SELECT,MAINTAIN on table public."gem_withdrawal_requests" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."gem_withdrawal_requests" to service_role;
alter table public."gem_withdrawal_requests" enable row level security;
revoke all on table public."gift_catalog" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."gift_catalog" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."gift_catalog" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."gift_catalog" to service_role;
alter table public."gift_catalog" enable row level security;
revoke all on table public."gifts" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."gifts" to anon;
grant SELECT,MAINTAIN on table public."gifts" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."gifts" to service_role;
alter table public."gifts" enable row level security;
revoke all on table public."photos" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."photos" to anon;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."photos" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."photos" to service_role;
alter table public."photos" enable row level security;
revoke all on table public."profiles" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."profiles" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."profiles" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."profiles" to service_role;
alter table public."profiles" enable row level security;
revoke all on table public."recharge_agent_topups" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."recharge_agent_topups" to anon;
grant SELECT,MAINTAIN on table public."recharge_agent_topups" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."recharge_agent_topups" to service_role;
alter table public."recharge_agent_topups" enable row level security;
revoke all on table public."recharge_agent_transfers" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."recharge_agent_transfers" to anon;
grant SELECT,MAINTAIN on table public."recharge_agent_transfers" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."recharge_agent_transfers" to service_role;
alter table public."recharge_agent_transfers" enable row level security;
revoke all on table public."recharge_agents" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."recharge_agents" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."recharge_agents" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."recharge_agents" to service_role;
alter table public."recharge_agents" enable row level security;
revoke all on table public."reward_history" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."reward_history" to anon;
grant SELECT,MAINTAIN on table public."reward_history" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."reward_history" to service_role;
alter table public."reward_history" enable row level security;
revoke all on table public."sent_gifts" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."sent_gifts" to anon;
grant SELECT,MAINTAIN on table public."sent_gifts" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."sent_gifts" to service_role;
alter table public."sent_gifts" enable row level security;
revoke all on table public."staff_user_permissions" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."staff_user_permissions" to anon;
grant SELECT,MAINTAIN on table public."staff_user_permissions" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."staff_user_permissions" to service_role;
alter table public."staff_user_permissions" enable row level security;
revoke all on table public."trigger_debug_logs" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."trigger_debug_logs" to service_role;
alter table public."trigger_debug_logs" enable row level security;
revoke all on table public."user_bans" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."user_bans" to anon;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."user_bans" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."user_bans" to service_role;
alter table public."user_bans" enable row level security;
revoke all on table public."v_agency_member_dashboard" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agency_member_dashboard" to anon;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agency_member_dashboard" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agency_member_dashboard" to service_role;
revoke all on table public."v_agent_client_earnings" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agent_client_earnings" to anon;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agent_client_earnings" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agent_client_earnings" to service_role;
revoke all on table public."v_agent_referrals" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agent_referrals" to anon;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agent_referrals" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_agent_referrals" to service_role;
revoke all on table public."v_users_admin" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."v_users_admin" to service_role;
grant SELECT on table public."v_users_admin" to authenticated;
revoke all on table public."wallet_events" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."wallet_events" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."wallet_events" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."wallet_events" to service_role;
alter table public."wallet_events" enable row level security;
revoke all on table public."wallets" from public,anon,authenticated,service_role;
grant SELECT,MAINTAIN on table public."wallets" to anon;
grant SELECT,MAINTAIN on table public."wallets" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."wallets" to service_role;
alter table public."wallets" enable row level security;
revoke all on table public."withdrawal_history" from public,anon,authenticated,service_role;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."withdrawal_history" to anon;
grant INSERT,SELECT,UPDATE,DELETE,MAINTAIN on table public."withdrawal_history" to authenticated;
grant INSERT,SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN on table public."withdrawal_history" to service_role;
revoke all on function famo_private.require_user_management_access() from public,anon,authenticated,service_role;
grant EXECUTE on function famo_private.require_user_management_access() to authenticated;
grant EXECUTE on function famo_private.require_user_management_access() to service_role;
revoke all on function public.admin_deduct_coins_from_recharge_agent(p_profile_id bigint, p_amount integer, p_reason text) from public,anon,authenticated,service_role;
grant EXECUTE on function public.admin_deduct_coins_from_recharge_agent(p_profile_id bigint, p_amount integer, p_reason text) to authenticated;
grant EXECUTE on function public.admin_deduct_coins_from_recharge_agent(p_profile_id bigint, p_amount integer, p_reason text) to service_role;
revoke all on function public.admin_get_wallet_info(p_profile_id bigint) from anon,authenticated,service_role;
grant EXECUTE on function public.admin_get_wallet_info(p_profile_id bigint) to anon;
grant EXECUTE on function public.admin_get_wallet_info(p_profile_id bigint) to authenticated;
grant EXECUTE on function public.admin_get_wallet_info(p_profile_id bigint) to service_role;
revoke all on function public.convert_gems_to_coins(p_gems_to_convert integer) from public,anon,authenticated,service_role;
grant EXECUTE on function public.convert_gems_to_coins(p_gems_to_convert integer) to authenticated;
grant EXECUTE on function public.convert_gems_to_coins(p_gems_to_convert integer) to service_role;
revoke all on function public.convert_gems_to_coins_test(p_user_id uuid, p_gems_to_convert integer) from public,anon,authenticated,service_role;
grant EXECUTE on function public.convert_gems_to_coins_test(p_user_id uuid, p_gems_to_convert integer) to service_role;
revoke all on function public.debug_agent_client_earnings(p_agent_id uuid) from anon,authenticated,service_role;
grant EXECUTE on function public.debug_agent_client_earnings(p_agent_id uuid) to anon;
grant EXECUTE on function public.debug_agent_client_earnings(p_agent_id uuid) to authenticated;
grant EXECUTE on function public.debug_agent_client_earnings(p_agent_id uuid) to service_role;
revoke all on function public.debug_recharge_agent_balance(p_user_id uuid) from anon,authenticated,service_role;
grant EXECUTE on function public.debug_recharge_agent_balance(p_user_id uuid) to anon;
grant EXECUTE on function public.debug_recharge_agent_balance(p_user_id uuid) to authenticated;
grant EXECUTE on function public.debug_recharge_agent_balance(p_user_id uuid) to service_role;
revoke all on function public.ensure_wallet(p_user_id uuid) from public,anon,authenticated,service_role;
grant EXECUTE on function public.ensure_wallet(p_user_id uuid) to service_role;
revoke all on function public.get_agent_client_balances() from anon,authenticated,service_role;
grant EXECUTE on function public.get_agent_client_balances() to anon;
grant EXECUTE on function public.get_agent_client_balances() to authenticated;
grant EXECUTE on function public.get_agent_client_balances() to service_role;
revoke all on function public.get_agent_client_earnings() from anon,authenticated,service_role;
grant EXECUTE on function public.get_agent_client_earnings() to anon;
grant EXECUTE on function public.get_agent_client_earnings() to authenticated;
grant EXECUTE on function public.get_agent_client_earnings() to service_role;
revoke all on function public.get_agent_gem_totals() from anon,authenticated,service_role;
grant EXECUTE on function public.get_agent_gem_totals() to anon;
grant EXECUTE on function public.get_agent_gem_totals() to authenticated;
grant EXECUTE on function public.get_agent_gem_totals() to service_role;
revoke all on function public.get_recharge_agent_available_balance(p_user_id uuid) from anon,authenticated,service_role;
grant EXECUTE on function public.get_recharge_agent_available_balance(p_user_id uuid) to anon;
grant EXECUTE on function public.get_recharge_agent_available_balance(p_user_id uuid) to authenticated;
grant EXECUTE on function public.get_recharge_agent_available_balance(p_user_id uuid) to service_role;
revoke all on function public.get_recharge_agent_balance(p_user_id uuid) from anon,authenticated,service_role;
grant EXECUTE on function public.get_recharge_agent_balance(p_user_id uuid) to anon;
grant EXECUTE on function public.get_recharge_agent_balance(p_user_id uuid) to authenticated;
grant EXECUTE on function public.get_recharge_agent_balance(p_user_id uuid) to service_role;
revoke all on function public.get_recharge_agent_balance_for_current_user() from anon,authenticated,service_role;
grant EXECUTE on function public.get_recharge_agent_balance_for_current_user() to anon;
grant EXECUTE on function public.get_recharge_agent_balance_for_current_user() to authenticated;
grant EXECUTE on function public.get_recharge_agent_balance_for_current_user() to service_role;
revoke all on function public.get_user_agency_id_at(p_user_id uuid, p_time timestamp with time zone) from anon,authenticated,service_role;
grant EXECUTE on function public.get_user_agency_id_at(p_user_id uuid, p_time timestamp with time zone) to anon;
grant EXECUTE on function public.get_user_agency_id_at(p_user_id uuid, p_time timestamp with time zone) to authenticated;
grant EXECUTE on function public.get_user_agency_id_at(p_user_id uuid, p_time timestamp with time zone) to service_role;
revoke all on function public.get_wallet_activity(p_user_id uuid) from anon,authenticated,service_role;
grant EXECUTE on function public.get_wallet_activity(p_user_id uuid) to anon;
grant EXECUTE on function public.get_wallet_activity(p_user_id uuid) to authenticated;
grant EXECUTE on function public.get_wallet_activity(p_user_id uuid) to service_role;
revoke all on function public.is_admin(p_user_id uuid) from anon,authenticated,service_role;
grant EXECUTE on function public.is_admin(p_user_id uuid) to anon;
grant EXECUTE on function public.is_admin(p_user_id uuid) to authenticated;
grant EXECUTE on function public.is_admin(p_user_id uuid) to service_role;
revoke all on function public.is_staff_member() from anon,authenticated,service_role;
grant EXECUTE on function public.is_staff_member() to anon;
grant EXECUTE on function public.is_staff_member() to authenticated;
grant EXECUTE on function public.is_staff_member() to service_role;
revoke all on function public.log_withdrawal_request_audit(p_request_id bigint, p_reason text) from anon,authenticated,service_role;
grant EXECUTE on function public.log_withdrawal_request_audit(p_request_id bigint, p_reason text) to anon;
grant EXECUTE on function public.log_withdrawal_request_audit(p_request_id bigint, p_reason text) to authenticated;
grant EXECUTE on function public.log_withdrawal_request_audit(p_request_id bigint, p_reason text) to service_role;
revoke all on function public.next_profile_id() from anon,authenticated,service_role;
grant EXECUTE on function public.next_profile_id() to anon;
grant EXECUTE on function public.next_profile_id() to authenticated;
grant EXECUTE on function public.next_profile_id() to service_role;
revoke all on function public.recharge_agent_send_coins(p_client_profile_id bigint, p_amount integer, p_note text) from public,anon,authenticated,service_role;
grant EXECUTE on function public.recharge_agent_send_coins(p_client_profile_id bigint, p_amount integer, p_note text) to authenticated;
grant EXECUTE on function public.recharge_agent_send_coins(p_client_profile_id bigint, p_amount integer, p_note text) to service_role;
revoke all on function public.send_gift_secure(p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid) from public,anon,authenticated,service_role;
grant EXECUTE on function public.send_gift_secure(p_gift_id bigint, p_recipient_id uuid, p_sender_id uuid) to service_role;
revoke all on function public.sent_gifts_agent_commission() from public,anon,authenticated,service_role;
grant EXECUTE on function public.sent_gifts_agent_commission() to service_role;
revoke all on function public.trg_update_members_gems_on_conversion() from public,anon,authenticated,service_role;
grant EXECUTE on function public.trg_update_members_gems_on_conversion() to service_role;
revoke all on function public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid) from public,anon,authenticated,service_role;
grant EXECUTE on function public.use_bag_gift(p_user_id uuid, p_gift_id bigint, p_receiver_id uuid, p_room_id uuid) to service_role;
alter table public."agency_gift_events" add constraint "agency_gift_events_agency_id_fkey" FOREIGN KEY (agency_id) REFERENCES agencies(id) ON DELETE CASCADE;
alter table public."agency_gift_events" add constraint "agency_gift_events_client_user_id_fkey" FOREIGN KEY (client_user_id) REFERENCES profiles(id) ON DELETE CASCADE;
alter table public."agency_gift_events" add constraint "agency_gift_events_gift_id_fkey" FOREIGN KEY (gift_id) REFERENCES gift_catalog(id) ON DELETE RESTRICT;
alter table public."agency_gift_events" add constraint "agency_gift_events_sent_gift_id_fkey" FOREIGN KEY (sent_gift_id) REFERENCES sent_gifts(id) ON DELETE CASCADE;
alter table public."gem_to_coin_conversions" add constraint "gem_to_coin_conversions_user_fk" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."withdrawal_history" add constraint "withdrawal_history_agency_user_id_fkey" FOREIGN KEY (agency_user_id) REFERENCES profiles(id);
CREATE TRIGGER trg_gems_conversion_update_agency AFTER INSERT ON public.gem_to_coin_conversions FOR EACH ROW EXECUTE FUNCTION trg_update_members_gems_on_conversion();
grant usage,select on all sequences in schema public to service_role;
