-- 20261228010000_ad_agency_team_unique_names_and_delegation_cards.sql
-- 1. Rename duplicate Zenith agency (#2) -> "Zentth plus" & enforce unique active agency names
-- 2. Add multi-role Ad Agency team tables (ad_agency_team_members, ad_agency_team_invites)
--    so designers/creators/family leaders can collaborate with any Ad Agency without leaving their Creator Family
-- 3. Add famo_private.is_ad_agency_operator helper and wire into Ad Studio RPCs + agency chat access
-- 4. Upgrade delegation invites to include clickable URL + direct public.notifications row
-- 5. Migrate existing pending pure-Ad-Agency invites into ad_agency_team_invites + notify invited users

BEGIN;

-- Ensure notifications_type_check allows agency & ad-team notification types
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (
  type = ANY (ARRAY[
    'friend_request'::text,
    'friend_accepted'::text,
    'follow'::text,
    'post_like'::text,
    'post_comment'::text,
    'post_save'::text,
    'post_gift'::text,
    'post_share'::text,
    'post_repost'::text,
    'comment_reply'::text,
    'gift_received'::text,
    'live_invitation'::text,
    'room_invite'::text,
    'achievement'::text,
    'kyc_verified'::text,
    'kyc_rejected'::text,
    'family_request_approved'::text,
    'family_request_rejected'::text,
    'ad_approved'::text,
    'ad_rejected'::text,
    'monetization_unlocked'::text,
    'system_notice'::text,
    'ad_team_invite'::text,
    'ad_team_invite_accepted'::text,
    'ad_delegation_invite'::text,
    'agency_invite'::text
  ])
);

-- =========================================================================
-- 1. Deduplicate "Zenith" & enforce unique active agency names
-- =========================================================================
UPDATE public.agencies
SET name = 'Zentth plus',
    updated_at = now()
WHERE id = '5b8220b9-d317-436c-8e27-b28f58cb3310'
  AND lower(btrim(name)) = 'zenith';

CREATE UNIQUE INDEX IF NOT EXISTS ux_agencies_unique_active_name
  ON public.agencies (lower(btrim(name)))
  WHERE is_active = true;

CREATE OR REPLACE FUNCTION public.admin_create_agency(
  p_name text,
  p_owner_user_id uuid,
  p_agency_type text DEFAULT 'creator_management'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_agency_id uuid;
  v_code text;
  v_try int := 0;
  v_name text := btrim(COALESCE(p_name, ''));
  v_raw text := lower(btrim(COALESCE(p_agency_type, '')));
  v_track text := CASE WHEN v_raw = 'hybrid' THEN 'hybrid' WHEN v_raw = 'ad_agency' THEN 'ad_agency' ELSE 'creator_management' END;
  v_ref_code text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  IF v_name = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'name_required');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.agencies
    WHERE is_active = true AND lower(btrim(name)) = lower(v_name)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_name_already_exists');
  END IF;
  IF p_owner_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_owner_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_not_found');
  END IF;
  IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = p_owner_user_id AND left_at IS NULL) THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_already_in_family');
  END IF;

  LOOP
    v_try := v_try + 1;
    IF v_try > 50 THEN RAISE EXCEPTION 'failed_to_generate_unique_code'; END IF;
    v_code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.agencies WHERE agency_code = v_code)
          AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE referral_code = v_code);
  END LOOP;

  INSERT INTO public.agencies (
    name, owner_user_id, agency_code, agency_type,
    supports_creator_management, supports_ad_agency,
    referral_enabled, is_active, created_at, updated_at
  )
  VALUES (
    v_name, p_owner_user_id, v_code, v_track,
    (v_track IN ('creator_management', 'hybrid')),
    (v_track IN ('ad_agency', 'hybrid')),
    true, true, now(), now()
  )
  RETURNING id INTO v_agency_id;

  INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method, joined_at)
  VALUES (v_agency_id, p_owner_user_id, 'owner', 'self', now())
  ON CONFLICT DO NOTHING;

  UPDATE public.profiles SET is_agent = true WHERE id = p_owner_user_id;
  v_ref_code := famo_private.ensure_user_referral_code(p_owner_user_id);

  RETURN jsonb_build_object(
    'success', true,
    'agency_id', v_agency_id,
    'agency_code', v_code,
    'agency_type', v_track,
    'referral_code', v_ref_code,
    'owner_user_id', p_owner_user_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_agency(p_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_name text := btrim(COALESCE(p_name, ''));
  v_agency_id uuid;
begin
  if v_user_id is null then
    return jsonb_build_object('success', false, 'error', 'not_authenticated');
  end if;

  if v_name = '' then
    return jsonb_build_object('success', false, 'error', 'name_required');
  end if;

  if exists (
    select 1 from public.agencies
    where is_active = true and lower(btrim(name)) = lower(v_name)
  ) then
    return jsonb_build_object('success', false, 'error', 'agency_name_already_exists');
  end if;

  insert into public.agencies(name, owner_user_id)
  values (v_name, v_user_id)
  returning id into v_agency_id;

  insert into public.agency_memberships(agency_id, user_id, joined_at)
  values (v_agency_id, v_user_id, now());

  return jsonb_build_object('success', true, 'agency_id', v_agency_id);
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_family_creation_request(
  p_proposed_name text,
  p_description text DEFAULT NULL::text,
  p_country_code text DEFAULT NULL::text,
  p_logo_url text DEFAULT NULL::text,
  p_agency_type text DEFAULT 'creator_management'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_name text := btrim(COALESCE(p_proposed_name, ''));
  v_raw_track text := lower(btrim(COALESCE(p_agency_type, '')));
  v_track text := CASE
    WHEN v_raw_track = 'hybrid' THEN 'hybrid'
    WHEN v_raw_track = 'ad_agency' THEN 'ad_agency'
    ELSE 'creator_management'
  END;
  v_prof public.profiles%rowtype;
  v_cfg jsonb;
  v_fee integer;
  v_wallet public.wallets%rowtype;
  v_req_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid FOR UPDATE;
  IF NOT FOUND OR COALESCE(v_prof.is_blocked, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'account_unavailable');
  END IF;
  IF NOT (COALESCE(v_prof.verified, false) AND (v_prof.verified_until IS NULL OR v_prof.verified_until > now())) THEN
    RETURN jsonb_build_object('success', false, 'error', 'kyc_verification_required');
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_family_name');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.agencies
    WHERE is_active = true AND lower(btrim(name)) = lower(v_name)
  ) OR EXISTS (
    SELECT 1 FROM public.family_creation_requests
    WHERE status = 'pending' AND lower(btrim(proposed_name)) = lower(v_name)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_name_already_exists');
  END IF;
  IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_uid AND left_at IS NULL)
     OR EXISTS (SELECT 1 FROM public.agencies WHERE owner_user_id = v_uid AND is_active = true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_in_family');
  END IF;
  IF EXISTS (SELECT 1 FROM public.family_creation_requests WHERE requester_user_id = v_uid AND status = 'pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'family_request_already_pending');
  END IF;

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_fee := COALESCE((v_cfg #>> '{kyc_fees,family_creation_coins}')::integer, 5000);

  PERFORM public.ensure_wallet(v_uid);
  SELECT * INTO v_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
  IF COALESCE(v_wallet.coins, 0) < v_fee THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_coins', 'required_coins', v_fee);
  END IF;

  IF v_fee > 0 THEN
    UPDATE public.wallets SET coins = coins - v_fee, updated_at = now() WHERE user_id = v_uid;
  END IF;

  INSERT INTO public.family_creation_requests (
    requester_user_id, proposed_name, description, country_code, logo_url, fee_coins, escrow_status, status, agency_type
  )
  VALUES (
    v_uid, v_name, NULLIF(btrim(COALESCE(p_description, '')), ''),
    NULLIF(upper(left(btrim(COALESCE(p_country_code, '')), 2)), ''),
    NULLIF(btrim(COALESCE(p_logo_url, '')), ''),
    v_fee, 'held', 'pending', v_track
  )
  RETURNING id INTO v_req_id;

  INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
  VALUES (
    v_uid,
    'family_creation_escrow',
    -v_fee,
    'Family creation request escrow #' || v_req_id,
    jsonb_build_object('request_id', v_req_id, 'proposed_name', v_name, 'agency_type', v_track)
  );

  RETURN jsonb_build_object('success', true, 'request_id', v_req_id, 'fee_coins', v_fee, 'agency_type', v_track);
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_family_creation_request(
  p_request_id uuid,
  p_decision text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_req public.family_creation_requests%rowtype;
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_agency_id uuid;
  v_code text;
  v_track text;
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;
  IF v_dec NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_req FROM public.family_creation_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'request_not_found'); END IF;
  IF v_req.status <> 'pending' THEN RETURN jsonb_build_object('success', false, 'error', 'request_already_reviewed'); END IF;

  v_track := CASE
    WHEN v_req.agency_type = 'hybrid' THEN 'hybrid'
    WHEN v_req.agency_type = 'ad_agency' THEN 'ad_agency'
    ELSE 'creator_management'
  END;

  IF v_dec = 'approved' THEN
    IF EXISTS (
      SELECT 1 FROM public.agencies
      WHERE is_active = true AND lower(btrim(name)) = lower(btrim(v_req.proposed_name))
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'agency_name_already_exists');
    END IF;
    IF EXISTS (SELECT 1 FROM public.agency_memberships WHERE user_id = v_req.requester_user_id AND left_at IS NULL) THEN
      RETURN jsonb_build_object('success', false, 'error', 'requester_already_in_family');
    END IF;

    v_code := 'FAMO-' || upper(substr(gen_random_uuid()::text, 1, 6));
    INSERT INTO public.agencies (
      name, owner_user_id, is_active, agency_code, agency_type,
      supports_creator_management, supports_ad_agency,
      description, country_code, logo_url, referral_enabled
    )
    VALUES (
      btrim(v_req.proposed_name), v_req.requester_user_id, true, v_code,
      v_track,
      (v_track IN ('creator_management', 'hybrid')),
      (v_track IN ('ad_agency', 'hybrid')),
      v_req.description, v_req.country_code, v_req.logo_url, true
    )
    RETURNING id INTO v_agency_id;

    INSERT INTO public.agency_memberships (agency_id, user_id, role, withdrawal_method)
    VALUES (v_agency_id, v_req.requester_user_id, 'owner', 'self');

    UPDATE public.profiles SET is_agent = true WHERE id = v_req.requester_user_id;
    PERFORM famo_private.ensure_user_referral_code(v_req.requester_user_id);

    UPDATE public.family_creation_requests SET
      status = 'approved', escrow_status = 'finalized', created_agency_id = v_agency_id,
      admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_req.requester_user_id,
      'family_request_approved',
      'agency',
      'Family Request Approved',
      'Congratulations! Your ' || CASE
        WHEN v_track = 'hybrid' THEN 'Full-Service Agency'
        WHEN v_track = 'ad_agency' THEN 'Advertising Agency'
        ELSE 'Creator Management Family'
      END || ' "' || btrim(v_req.proposed_name) || '" has been approved.'
    );
  ELSE
    IF v_req.escrow_status = 'held' AND v_req.fee_coins > 0 THEN
      PERFORM public.ensure_wallet(v_req.requester_user_id);
      UPDATE public.wallets SET coins = coins + v_req.fee_coins, updated_at = now() WHERE user_id = v_req.requester_user_id;
      INSERT INTO public.wallet_events (user_id, event_type, coins_delta, description, meta)
      VALUES (
        v_req.requester_user_id, 'family_creation_refund', v_req.fee_coins,
        'Automatic 100% Coin refund for rejected family request #' || p_request_id,
        jsonb_build_object('request_id', p_request_id, 'admin_id', v_actor)
      );
    END IF;

    UPDATE public.family_creation_requests SET
      status = 'rejected',
      escrow_status = CASE WHEN v_req.escrow_status = 'held' THEN 'refunded' ELSE v_req.escrow_status END,
      admin_note = p_note, reviewed_by = v_actor, reviewed_at = now()
    WHERE id = p_request_id;

    PERFORM famo_private.send_official_system_notification(
      v_actor,
      v_req.requester_user_id,
      'family_request_rejected',
      'agency',
      'Family Creation Update',
      COALESCE(
        'Your request for "' || v_req.proposed_name || '" was not approved and 100% of your escrowed Coins (' || v_req.fee_coins || ') were refunded. Note: ' || NULLIF(btrim(p_note), ''),
        'Your request for "' || v_req.proposed_name || '" was not approved and 100% of your escrowed Coins (' || v_req.fee_coins || ') were refunded.'
      )
    );
  END IF;

  RETURN jsonb_build_object('success', true, 'decision', v_dec, 'agency_id', v_agency_id, 'agency_type', v_track);
END;
$function$;

-- =========================================================================
-- 2. Multi-role Ad Agency team tables (zero conflict with agency_memberships)
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.ad_agency_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_role text NOT NULL DEFAULT 'designer'
    CHECK (team_role IN ('designer', 'campaign_manager', 'account_manager', 'creator_partner')),
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_ad_agency_team_active_member
  ON public.ad_agency_team_members (agency_id, user_id)
  WHERE left_at IS NULL;

CREATE INDEX IF NOT EXISTS ix_ad_agency_team_members_user
  ON public.ad_agency_team_members (user_id)
  WHERE left_at IS NULL;

ALTER TABLE public.ad_agency_team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_agency_team_members_select ON public.ad_agency_team_members;
CREATE POLICY ad_agency_team_members_select
  ON public.ad_agency_team_members
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.agencies a
      WHERE a.id = ad_agency_team_members.agency_id
        AND a.owner_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.ad_agency_team_members self_m
      WHERE self_m.agency_id = ad_agency_team_members.agency_id
        AND self_m.user_id = auth.uid()
        AND self_m.left_at IS NULL
    )
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

CREATE TABLE IF NOT EXISTS public.ad_agency_team_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  invited_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  team_role text NOT NULL DEFAULT 'designer'
    CHECK (team_role IN ('designer', 'campaign_manager', 'account_manager', 'creator_partner')),
  note text NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_ad_agency_team_pending_invite
  ON public.ad_agency_team_invites (agency_id, invited_user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS ix_ad_agency_team_invites_user
  ON public.ad_agency_team_invites (invited_user_id)
  WHERE status = 'pending';

ALTER TABLE public.ad_agency_team_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ad_agency_team_invites_select ON public.ad_agency_team_invites;
CREATE POLICY ad_agency_team_invites_select
  ON public.ad_agency_team_invites
  FOR SELECT
  USING (
    invited_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.agencies a
      WHERE a.id = ad_agency_team_invites.agency_id
        AND a.owner_user_id = auth.uid()
    )
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

GRANT SELECT ON public.ad_agency_team_members TO authenticated;
GRANT SELECT ON public.ad_agency_team_invites TO authenticated;

-- =========================================================================
-- 3. Operator helper + Ad Agency team RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION famo_private.is_ad_agency_operator(p_agency_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.agencies a
    WHERE a.id = p_agency_id
      AND COALESCE(a.is_active, false) = true
      AND a.banned_at IS NULL
      AND (
        a.owner_user_id = p_user_id
        OR EXISTS (
          SELECT 1 FROM public.agency_memberships m
          WHERE m.agency_id = a.id AND m.user_id = p_user_id AND m.left_at IS NULL
        )
        OR EXISTS (
          SELECT 1 FROM public.ad_agency_team_members tm
          WHERE tm.agency_id = a.id AND tm.user_id = p_user_id AND tm.left_at IS NULL
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.send_ad_agency_team_invite(
  p_agency_id uuid,
  p_invited_profile_id bigint,
  p_team_role text DEFAULT 'designer'::text,
  p_note text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_invited_user_id uuid;
  v_role text := lower(btrim(COALESCE(p_team_role, 'designer')));
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_invite_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_role NOT IN ('designer', 'campaign_manager', 'account_manager', 'creator_partner') THEN
    v_role := 'designer';
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = p_agency_id
    AND is_active = true
    AND banned_at IS NULL;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_not_found');
  END IF;

  IF v_agency.owner_user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_agency_owner');
  END IF;

  IF NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_track_required');
  END IF;

  SELECT p.id INTO v_invited_user_id
  FROM public.profiles p
  WHERE p.profile_id = p_invited_profile_id
  LIMIT 1;

  IF v_invited_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'profile_not_found');
  END IF;

  IF v_invited_user_id = v_uid OR v_invited_user_id = v_agency.owner_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_invite_self');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ad_agency_team_members tm
    WHERE tm.agency_id = v_agency.id AND tm.user_id = v_invited_user_id AND tm.left_at IS NULL
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'already_in_ad_team');
  END IF;

  -- Upsert pending invite (never blocks Creator Family members or leaders!)
  UPDATE public.ad_agency_team_invites
  SET invited_by = v_uid,
      team_role = v_role,
      note = v_note,
      created_at = now(),
      responded_at = NULL
  WHERE agency_id = v_agency.id
    AND invited_user_id = v_invited_user_id
    AND status = 'pending'
  RETURNING id INTO v_invite_id;

  IF v_invite_id IS NULL THEN
    INSERT INTO public.ad_agency_team_invites (
      agency_id, invited_user_id, invited_by, team_role, note, status
    )
    VALUES (
      v_agency.id, v_invited_user_id, v_uid, v_role, v_note, 'pending'
    )
    RETURNING id INTO v_invite_id;
  END IF;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_invited_user_id,
    'ad_team_invite',
    'ad_agency_team_invite',
    'Ad Agency Team Invitation',
    'Agency "' || v_agency.name || '" invited you to join its Advertising Team (without leaving your Creator Family).' ||
    CASE WHEN v_note IS NOT NULL THEN E'\nNote: ' || v_note ELSE '' END ||
    E'\nReview and accept or decline here: https://getfamo.com/profile?space=family-hq#ad-team-invites'
  );

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
  VALUES (
    v_invited_user_id,
    v_uid,
    'ad_team_invite',
    'ad_agency_team_invite',
    'Agency "' || v_agency.name || '" invited you to join its Advertising Team (you stay in your Creator Family).'
  );

  RETURN jsonb_build_object(
    'success', true,
    'invite_id', v_invite_id,
    'agency_id', v_agency.id,
    'agency_name', v_agency.name,
    'team_role', v_role
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.send_ad_agency_team_invite(uuid, bigint, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.send_agency_invite_by_profile_id(p_invited_profile_id bigint)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
declare
  v_agency public.agencies%rowtype;
  v_invited_user_id uuid;
  v_ad_res jsonb;
begin
  if auth.uid() is null then
    return 'not_authenticated';
  end if;

  select a.*
    into v_agency
  from public.agencies a
  where a.owner_user_id = auth.uid()
    and a.is_active = true
    and a.banned_at is null
  order by a.created_at desc
  limit 1;

  if not found then
    select a.*
      into v_agency
    from public.agency_memberships am
    join public.agencies a on a.id = am.agency_id and a.is_active = true and a.banned_at is null
    where am.user_id = auth.uid()
      and am.left_at is null
    limit 1;
  end if;

  if v_agency.id is null then
    return 'no_active_agency';
  end if;

  -- Pure Ad Agency routes team invites into ad_agency_team_invites so Creator Family members can collaborate
  if coalesce(v_agency.supports_ad_agency, v_agency.agency_type in ('ad_agency', 'hybrid'))
     and not coalesce(v_agency.supports_creator_management, v_agency.agency_type in ('creator_management', 'hybrid')) then
    v_ad_res := public.send_ad_agency_team_invite(v_agency.id, p_invited_profile_id, 'designer', null);
    if coalesce((v_ad_res->>'success')::boolean, false) then
      return 'sent';
    end if;
    return coalesce(v_ad_res->>'error', 'invite_failed');
  end if;

  select p.id
    into v_invited_user_id
  from public.profiles p
  where p.profile_id = p_invited_profile_id;

  if v_invited_user_id is null then
    return 'profile_not_found';
  end if;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('n1-agency-invite:'||v_agency.id::text||':'||v_invited_user_id::text,0));
  if exists (
    select 1 from public.agency_invites
    where agency_id = v_agency.id
      and invited_user_id = v_invited_user_id
      and status = 'pending'
  ) then
    return 'already_invited';
  end if;

  insert into public.agency_invites (
    agency_id, invited_by, invited_user_id, status, created_at
  )
  values (
    v_agency.id, auth.uid(), v_invited_user_id, 'pending', now()
  );

  insert into public.notifications (user_id, actor_id, type, entity_type, message)
  values (
    v_invited_user_id,
    auth.uid(),
    'agency_invite',
    'agency_invite',
    'Agency "' || v_agency.name || '" invited you to join.'
  );

  return 'sent';
end;
$function$;

CREATE OR REPLACE FUNCTION public.list_my_ad_team_memberships_and_invites()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'memberships', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', tm.id,
          'agency_id', a.id,
          'agency_name', a.name,
          'agency_code', a.agency_code,
          'agency_type', a.agency_type,
          'logo_url', a.logo_url,
          'owner_user_id', a.owner_user_id,
          'team_role', tm.team_role,
          'joined_at', tm.joined_at,
          'owner', jsonb_build_object('id', op.id, 'profile_id', op.profile_id, 'name', op.name, 'avatar_url', op.avatar_url)
        ) ORDER BY tm.joined_at DESC
      )
      FROM public.ad_agency_team_members tm
      JOIN public.agencies a ON a.id = tm.agency_id AND a.is_active = true AND a.banned_at IS NULL
      LEFT JOIN public.profiles op ON op.id = a.owner_user_id
      WHERE tm.user_id = v_uid
        AND tm.left_at IS NULL
    ), '[]'::jsonb),
    'pending_invites', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ti.id,
          'agency_id', a.id,
          'agency_name', a.name,
          'agency_code', a.agency_code,
          'agency_type', a.agency_type,
          'logo_url', a.logo_url,
          'team_role', ti.team_role,
          'note', ti.note,
          'status', ti.status,
          'created_at', ti.created_at,
          'inviter', jsonb_build_object('id', ip.id, 'profile_id', ip.profile_id, 'name', ip.name, 'avatar_url', ip.avatar_url)
        ) ORDER BY ti.created_at DESC
      )
      FROM public.ad_agency_team_invites ti
      JOIN public.agencies a ON a.id = ti.agency_id AND a.is_active = true AND a.banned_at IS NULL
      LEFT JOIN public.profiles ip ON ip.id = ti.invited_by
      WHERE ti.invited_user_id = v_uid
        AND ti.status = 'pending'
    ), '[]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.respond_ad_agency_team_invite(p_invite_id uuid, p_decision text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_inv public.ad_agency_team_invites%rowtype;
  v_agency public.agencies%rowtype;
  v_prof public.profiles%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF v_dec NOT IN ('accept', 'decline') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  SELECT * INTO v_inv
  FROM public.ad_agency_team_invites
  WHERE id = p_invite_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invite_not_found');
  END IF;
  IF v_inv.invited_user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_inv.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'invite_not_pending', 'status', v_inv.status);
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_inv.agency_id;
  SELECT * INTO v_prof FROM public.profiles WHERE id = v_uid;

  IF v_dec = 'decline' THEN
    UPDATE public.ad_agency_team_invites
    SET status = 'declined', responded_at = now()
    WHERE id = v_inv.id;
    RETURN jsonb_build_object('success', true, 'status', 'declined');
  END IF;

  IF v_agency.id IS NULL OR NOT COALESCE(v_agency.is_active, false) OR v_agency.banned_at IS NOT NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.ad_agency_team_members
    WHERE agency_id = v_inv.agency_id AND user_id = v_uid AND left_at IS NULL
  ) THEN
    INSERT INTO public.ad_agency_team_members (agency_id, user_id, team_role, invited_by, joined_at)
    VALUES (v_inv.agency_id, v_uid, v_inv.team_role, v_inv.invited_by, now());
  END IF;

  UPDATE public.ad_agency_team_invites
  SET status = 'accepted', responded_at = now()
  WHERE id = v_inv.id;

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
  VALUES (
    v_agency.owner_user_id,
    v_uid,
    'ad_team_invite_accepted',
    'ad_agency_team',
    COALESCE(v_prof.name, 'User #' || COALESCE(v_prof.profile_id::text, '')) ||
      ' joined "' || v_agency.name || '" Advertising Team.'
  );

  RETURN jsonb_build_object(
    'success', true,
    'status', 'accepted',
    'agency_id', v_agency.id,
    'agency_name', v_agency.name,
    'team_role', v_inv.team_role
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.list_ad_agency_team(p_agency_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_is_owner boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = p_agency_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_not_found');
  END IF;

  v_is_owner := (v_agency.owner_user_id = v_uid);

  IF NOT v_is_owner AND NOT famo_private.is_ad_agency_operator(p_agency_id, v_uid) AND NOT COALESCE(public.is_admin(v_uid), false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_owner', v_is_owner,
    'members', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', tm.id,
          'user_id', tm.user_id,
          'team_role', tm.team_role,
          'joined_at', tm.joined_at,
          'name', p.name,
          'profile_id', p.profile_id,
          'avatar_url', p.avatar_url,
          'creator_family_name', (
            SELECT fa.name
            FROM public.agency_memberships fm
            JOIN public.agencies fa ON fa.id = fm.agency_id AND fa.is_active = true
            WHERE fm.user_id = tm.user_id AND fm.left_at IS NULL
            LIMIT 1
          )
        ) ORDER BY tm.joined_at DESC
      )
      FROM public.ad_agency_team_members tm
      JOIN public.profiles p ON p.id = tm.user_id
      WHERE tm.agency_id = p_agency_id AND tm.left_at IS NULL
    ), '[]'::jsonb),
    'pending_invites', CASE WHEN v_is_owner THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', ti.id,
          'invited_user_id', ti.invited_user_id,
          'team_role', ti.team_role,
          'note', ti.note,
          'created_at', ti.created_at,
          'name', p.name,
          'profile_id', p.profile_id,
          'avatar_url', p.avatar_url
        ) ORDER BY ti.created_at DESC
      )
      FROM public.ad_agency_team_invites ti
      JOIN public.profiles p ON p.id = ti.invited_user_id
      WHERE ti.agency_id = p_agency_id AND ti.status = 'pending'
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.remove_ad_agency_team_member(p_agency_id uuid, p_member_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_agency FROM public.agencies WHERE id = p_agency_id;
  IF NOT FOUND OR v_agency.owner_user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_agency_owner');
  END IF;
  UPDATE public.ad_agency_team_members
  SET left_at = now()
  WHERE agency_id = p_agency_id AND user_id = p_member_user_id AND left_at IS NULL;
  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.leave_ad_agency_team(p_agency_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  UPDATE public.ad_agency_team_members
  SET left_at = now()
  WHERE agency_id = p_agency_id AND user_id = v_uid AND left_at IS NULL;
  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.revoke_ad_agency_team_invite(p_invite_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_inv public.ad_agency_team_invites%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  SELECT * INTO v_inv FROM public.ad_agency_team_invites WHERE id = p_invite_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'invite_not_found');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.agencies WHERE id = v_inv.agency_id AND owner_user_id = v_uid
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_agency_owner');
  END IF;
  UPDATE public.ad_agency_team_invites
  SET status = 'revoked', responded_at = now()
  WHERE id = p_invite_id AND status = 'pending';
  RETURN jsonb_build_object('success', true);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_my_ad_team_memberships_and_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_ad_agency_team_invite(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_ad_agency_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_ad_agency_team_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_ad_agency_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_ad_agency_team_invite(uuid) TO authenticated;

-- =========================================================================
-- 4. Chat access & Ad Studio RPCs for ad_agency_team_members
-- =========================================================================
CREATE OR REPLACE FUNCTION famo_private.chat_role(p_chat uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT COALESCE(
    famo_private.family_role(c.agency_id, auth.uid()),
    CASE WHEN EXISTS (
      SELECT 1
      FROM public.ad_agency_team_members tm
      JOIN public.agencies a ON a.id = tm.agency_id AND a.is_active = true AND a.banned_at IS NULL
      WHERE tm.agency_id = c.agency_id
        AND tm.user_id = auth.uid()
        AND tm.left_at IS NULL
    ) THEN 'member' ELSE NULL END
  )
  FROM public.agency_chats c
  WHERE c.id = p_chat;
$function$;

CREATE OR REPLACE FUNCTION public.can_access_agency_chat(p_chat_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
AS $function$
  with chat as (
    select agency_id
    from public.agency_chats
    where id = p_chat_id
  )
  select exists (
    select 1
    from chat
    join public.agency_memberships m
      on m.agency_id = chat.agency_id
    where m.user_id = auth.uid()
      and m.left_at is null
  )
  or exists (
    select 1
    from chat
    join public.ad_agency_team_members tm
      on tm.agency_id = chat.agency_id
    where tm.user_id = auth.uid()
      and tm.left_at is null
  )
  or exists (
    select 1
    from chat
    join public.agencies a
      on a.id = chat.agency_id
    where a.owner_user_id = auth.uid()
  )
  or exists (
    select 1
    from chat
    join public.agency_chat_admins ca
      on ca.agency_id = chat.agency_id
    where ca.user_id = auth.uid()
      and ca.is_active = true
      and ca.revoked_at is null
  );
$function$;

CREATE OR REPLACE FUNCTION public.send_agency_message(
  p_chat_id uuid,
  p_content_type text,
  p_content text DEFAULT NULL::text,
  p_attachment_url text DEFAULT NULL::text,
  p_reply_to_message_id bigint DEFAULT NULL::bigint,
  p_mentions jsonb DEFAULT NULL::jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
declare
  v_user uuid := auth.uid();
  v_my_profile_id bigint;
  v_agency uuid;
  v_msg_id bigint;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  select profile_id into v_my_profile_id
  from public.profiles
  where id = v_user;

  if v_my_profile_id is null then
    raise exception 'profile_id_missing';
  end if;

  select agency_id into v_agency
  from public.agency_chats
  where id = p_chat_id;

  if v_agency is null then
    raise exception 'chat_not_found';
  end if;

  if not famo_private.is_ad_agency_operator(v_agency, v_user) then
    raise exception 'not_a_member';
  end if;

  if p_content_type is null or length(trim(p_content_type)) = 0 then
    raise exception 'content_type_required';
  end if;

  insert into public.agency_messages (
    chat_id, sender_profile_id, content_type, content, attachment_url, reply_to_message_id, mentions
  )
  values (
    p_chat_id, v_my_profile_id, p_content_type, p_content, p_attachment_url, p_reply_to_message_id, p_mentions
  )
  returning id into v_msg_id;

  return v_msg_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.ad_agency_cancel_delegation_invite(p_delegation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_del
  FROM public.ad_agency_delegations
  WHERE id = p_delegation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_not_found');
  END IF;

  IF v_del.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_del.status);
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = v_del.agency_id;

  IF NOT FOUND
     OR NOT COALESCE(v_agency.is_active, false)
     OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;

  IF NOT famo_private.is_ad_agency_operator(v_agency.id, v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  UPDATE public.ad_agency_delegations
  SET status = 'revoked',
      updated_at = now()
  WHERE id = p_delegation_id;

  RETURN jsonb_build_object(
    'success', true,
    'delegation_id', p_delegation_id,
    'status', 'revoked'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.agency_publish_business_page_post(
  p_delegation_id uuid,
  p_business_page_id uuid,
  p_caption text,
  p_visibility text DEFAULT 'public'::text,
  p_media_url text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_bp public.business_pages%rowtype;
  v_vis text := COALESCE(NULLIF(lower(btrim(p_visibility)), ''), 'public');
  v_media text := NULLIF(btrim(COALESCE(p_media_url, '')), '');
  v_has_image boolean := false;
  v_url text;
  v_final_caption text;
  v_post_id bigint;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;
  IF NULLIF(btrim(COALESCE(p_caption, '')), '') IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'caption_required'); END IF;
  IF v_vis NOT IN ('public', 'followers', 'friends', 'private') THEN v_vis := 'public'; END IF;

  IF v_media IS NOT NULL AND v_media ~* '^https?://' THEN
    v_has_image := true;
  ELSE
    v_media := NULL;
  END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = p_delegation_id;
  IF NOT FOUND OR v_del.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active'); END IF;
  IF NOT COALESCE((v_del.scopes->>'publish_posts')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'scope_publish_posts_denied');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_del.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;
  IF NOT famo_private.is_ad_agency_operator(v_agency.id, v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF v_del.business_page_id IS NOT NULL AND p_business_page_id IS DISTINCT FROM v_del.business_page_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'delegation_locked_to_business_page');
  END IF;

  SELECT * INTO v_bp FROM public.business_pages
  WHERE id = p_business_page_id AND owner_user_id = v_del.client_user_id AND COALESCE(is_active, true) = true;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found'); END IF;

  v_url := 'https://getfamo.com/business/' || COALESCE(NULLIF(btrim(v_bp.slug), ''), v_bp.id::text);
  v_final_caption := left(btrim(p_caption), 1950) || E'\n' || v_url;

  INSERT INTO public.posts (user_id, type, caption, media_url, visibility, moderation_status, business_page_id)
  VALUES (
    v_del.client_user_id,
    CASE WHEN v_has_image THEN 'image' ELSE 'text' END,
    left(v_final_caption, 2200),
    v_media,
    v_vis,
    'approved',
    v_bp.id
  )
  RETURNING id INTO v_post_id;

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_del.client_user_id, 'agency_post_published', 'post', 'Business Post Published by Agency',
    'Agency "' || v_agency.name || '" published a new post on your Business Page "' || v_bp.name || '".'
  );

  RETURN jsonb_build_object('success', true, 'post_id', v_post_id, 'url', v_url, 'media_url', v_media);
END;
$function$;

CREATE OR REPLACE FUNCTION public.agency_create_delegated_campaign(p_promo_card_id uuid, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.delegated_promo_cards%rowtype;
  v_del public.ad_agency_delegations%rowtype;
  v_agency public.agencies%rowtype;
  v_format text := lower(btrim(COALESCE(p_payload->>'format', '')));
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_page_id uuid := NULLIF(btrim(COALESCE(p_payload->>'business_page_id', '')), '')::uuid;
  v_geo_scope text := lower(btrim(COALESCE(p_payload->>'geo_scope', 'single_country')));
  v_days integer := COALESCE((p_payload->>'duration_days')::integer, 7);
  v_countries text[];
  v_cards jsonb := COALESCE(p_payload->'cards', '[]'::jsonb);
  v_quote jsonb;
  v_total integer;
  v_avail integer;
  v_camp_id uuid;
  v_card_item jsonb;
  v_idx integer := 0;
  v_post_id bigint := NULLIF(btrim(COALESCE(p_payload->>'target_post_id', '')), '')::bigint;
  v_room_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_room_id', '')), '')::uuid;
  v_bcast_id uuid := NULLIF(btrim(COALESCE(p_payload->>'target_broadcast_id', '')), '')::uuid;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  SELECT * INTO v_card FROM public.delegated_promo_cards WHERE id = p_promo_card_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'promo_card_not_found'); END IF;
  IF v_card.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'promo_card_not_active'); END IF;

  SELECT * INTO v_del FROM public.ad_agency_delegations WHERE id = v_card.delegation_id FOR UPDATE;
  IF NOT FOUND OR v_del.status <> 'active' THEN RETURN jsonb_build_object('success', false, 'error', 'delegation_not_active'); END IF;
  IF NOT COALESCE((v_del.scopes->>'manage_campaigns')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'scope_manage_campaigns_denied');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_card.agency_id;
  IF NOT FOUND OR NOT v_agency.is_active OR v_agency.banned_at IS NOT NULL
     OR NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'agency_unavailable');
  END IF;
  IF NOT famo_private.is_ad_agency_operator(v_agency.id, v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  IF char_length(v_title) < 2 OR char_length(v_title) > 100 THEN RETURN jsonb_build_object('success', false, 'error', 'invalid_campaign_title'); END IF;
  IF NOT (v_format = ANY(v_card.allowed_formats)) THEN RETURN jsonb_build_object('success', false, 'error', 'format_not_allowed_on_card'); END IF;

  v_page_id := COALESCE(v_page_id, v_card.business_page_id);
  IF v_card.business_page_id IS NOT NULL AND v_page_id IS DISTINCT FROM v_card.business_page_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'promo_card_locked_to_business_page');
  END IF;
  IF v_page_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.business_pages WHERE id = v_page_id AND owner_user_id = v_card.client_user_id AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
  END IF;

  IF v_format = 'carousel_shelf' THEN
    IF jsonb_typeof(v_cards) <> 'array' OR jsonb_array_length(v_cards) < 2 OR jsonb_array_length(v_cards) > 6 THEN
      RETURN jsonb_build_object('success', false, 'error', 'carousel_requires_2_to_6_cards');
    END IF;
  ELSIF v_format = 'promoted_post' THEN
    IF v_post_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.posts WHERE id = v_post_id AND user_id = v_card.client_user_id AND is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_post');
    END IF;
  ELSIF v_format = 'promoted_room_live' THEN
    IF v_room_id IS NULL AND v_bcast_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'room_or_live_required'); END IF;
    IF v_room_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.live_rooms WHERE id = v_room_id AND owner_user_id = v_card.client_user_id AND is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_room');
    END IF;
    IF v_bcast_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM famo_private.broadcasts WHERE id = v_bcast_id AND host_id = v_card.client_user_id AND state <> 'ended'
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_target_broadcast');
    END IF;
  ELSIF v_format = 'banner' THEN
    IF NULLIF(btrim(COALESCE(p_payload->>'banner_image_url', '')), '') IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'banner_image_required');
    END IF;
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_ad_format');
  END IF;

  SELECT COALESCE(array_agg(upper(left(btrim(val), 2))), '{}'::text[])
  INTO v_countries
  FROM jsonb_array_elements_text(COALESCE(p_payload->'target_countries', '[]'::jsonb)) AS val
  WHERE length(btrim(val)) >= 2;

  v_quote := public.calculate_ad_campaign_quote(v_format, v_days, v_geo_scope);
  v_total := (v_quote->>'total_cost_coins')::integer;
  v_avail := GREATEST(0, v_card.total_coins - v_card.spent_coins - v_card.reserved_coins - v_card.refunded_coins);

  IF v_avail < v_total THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_promo_card_balance', 'required_coins', v_total, 'available_coins', v_avail);
  END IF;

  UPDATE public.delegated_promo_cards SET reserved_coins = reserved_coins + v_total, updated_at = now() WHERE id = v_card.id;

  INSERT INTO public.ad_campaigns (
    advertiser_user_id, business_page_id, format, title, subtitle, disclosure_label,
    target_post_id, target_room_id, target_broadcast_id, banner_image_url,
    cta_type, cta_label, cta_target, geo_scope, target_countries,
    duration_days, daily_rate_coins, geo_multiplier, total_cost_coins, escrow_status, status,
    delegated_agency_id, delegation_id, promo_card_id, launched_by_user_id
  )
  VALUES (
    v_card.client_user_id, v_page_id, v_format, v_title,
    NULLIF(btrim(COALESCE(p_payload->>'subtitle', '')), ''),
    COALESCE(NULLIF(btrim(COALESCE(p_payload->>'disclosure_label', '')), ''), 'Partner Spotlight'),
    v_post_id, v_room_id, v_bcast_id,
    NULLIF(btrim(COALESCE(p_payload->>'banner_image_url', '')), ''),
    CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room', 'live') THEN p_payload->>'cta_type' ELSE 'url' END,
    NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
    NULLIF(btrim(COALESCE(p_payload->>'cta_target', '')), ''),
    v_geo_scope, v_countries,
    (v_quote->>'duration_days')::integer,
    (v_quote->>'daily_rate_coins')::integer,
    (v_quote->>'geo_multiplier')::numeric,
    v_total, 'held', 'pending',
    v_agency.id, v_del.id, v_card.id, v_uid
  )
  RETURNING id INTO v_camp_id;

  IF v_format = 'carousel_shelf' THEN
    FOR v_card_item IN SELECT * FROM jsonb_array_elements(v_cards) LOOP
      v_idx := v_idx + 1;
      INSERT INTO public.ad_campaign_cards (
        campaign_id, sort_order, image_url, title, description, price_label, cta_type, cta_label, cta_target
      )
      VALUES (
        v_camp_id, v_idx, COALESCE(v_card_item->>'image_url', ''), btrim(COALESCE(v_card_item->>'title', '')),
        NULLIF(btrim(COALESCE(v_card_item->>'description', '')), ''),
        NULLIF(btrim(COALESCE(v_card_item->>'price_label', '')), ''),
        CASE WHEN COALESCE(v_card_item->>'cta_type', '') IN ('url', 'business_page', 'chat', 'post', 'room') THEN v_card_item->>'cta_type' ELSE 'url' END,
        COALESCE(NULLIF(btrim(COALESCE(v_card_item->>'cta_label', '')), ''), 'Learn More'),
        COALESCE(NULLIF(btrim(COALESCE(v_card_item->>'cta_target', '')), ''), '/business')
      );
    END LOOP;
  END IF;

  PERFORM famo_private.send_official_system_notification(
    v_uid, v_card.client_user_id, 'ad_submitted_by_agency', 'ad_campaign', 'Campaign Submitted via Agency',
    'Agency "' || v_agency.name || '" submitted campaign "' || v_title || '" (' || v_total::text || ' Coins) using Promo Card #' || v_card.card_code || '.'
  );

  RETURN jsonb_build_object('success', true, 'campaign_id', v_camp_id, 'total_cost_coins', v_total, 'promo_card_code', v_card.card_code);
END;
$function$;

-- Replace get_my_agency_growth_hub() -> get_my_agency_growth_hub(p_agency_id uuid DEFAULT NULL)
DROP FUNCTION IF EXISTS public.get_my_agency_growth_hub();

CREATE OR REPLACE FUNCTION public.get_my_agency_growth_hub(p_agency_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_is_leader boolean := false;
  v_cfg jsonb;
  v_dt jsonb;
  v_ref_code text;
  v_ref_rate numeric(5,2);
  v_win_days integer;
  v_ad_rate numeric(5,2);
  v_has_ad boolean := false;
  v_referrals jsonb := '[]'::jsonb;
  v_ref_earnings jsonb := '[]'::jsonb;
  v_delegations jsonb := '[]'::jsonb;
  v_cards jsonb := '[]'::jsonb;
  v_campaigns jsonb := '[]'::jsonb;
  v_commissions jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'not_authenticated'); END IF;

  IF p_agency_id IS NOT NULL THEN
    IF NOT famo_private.is_ad_agency_operator(p_agency_id, v_uid) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    SELECT * INTO v_agency FROM public.agencies WHERE id = p_agency_id AND is_active = true AND banned_at IS NULL;
  ELSE
    SELECT a.* INTO v_agency
    FROM public.agencies a
    WHERE a.is_active = true
      AND a.banned_at IS NULL
      AND (
        a.owner_user_id = v_uid
        OR EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL)
        OR EXISTS (SELECT 1 FROM public.ad_agency_team_members tm WHERE tm.agency_id = a.id AND tm.user_id = v_uid AND tm.left_at IS NULL)
      )
    ORDER BY
      (a.owner_user_id = v_uid) DESC,
      EXISTS (SELECT 1 FROM public.agency_memberships m WHERE m.agency_id = a.id AND m.user_id = v_uid AND m.left_at IS NULL) DESC,
      a.created_at DESC
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'error', 'not_in_agency'); END IF;

  v_is_leader := (v_agency.owner_user_id = v_uid);
  v_has_ad := COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid'));

  SELECT config INTO v_cfg FROM public.phase6_platform_config WHERE id = 1;
  v_dt := COALESCE(v_cfg->'dual_track_agencies', '{}'::jsonb);

  IF v_agency.agency_type = 'ad_agency' THEN
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'ad_agency_new_client_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'ad_agency_new_client_window_days')::integer, 90)));
  ELSE
    v_ref_rate := COALESCE(v_agency.custom_referral_rate_pct, (v_dt->>'creator_referral_rate_pct')::numeric, 5);
    v_win_days := GREATEST(30, LEAST(90, COALESCE((v_dt->>'creator_referral_window_days')::integer, 90)));
  END IF;
  v_ad_rate := GREATEST(0, LEAST(15, COALESCE(v_agency.custom_ad_commission_pct, (v_dt->>'ad_agency_commission_pct')::numeric, 8)));

  IF v_is_leader THEN
    v_ref_code := famo_private.ensure_user_referral_code(v_agency.owner_user_id);

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', r.id, 'referred_user_id', r.referred_user_id,
        'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url,
        'source_track', r.source_track, 'commission_rate', r.commission_rate,
        'window_days', r.window_days, 'is_active', r.is_active,
        'expires_at', r.expires_at, 'created_at', r.created_at,
        'total_earned_coins', COALESCE((SELECT sum(e.commission_coins) FROM public.agency_referral_earnings e WHERE e.agent_user_id = v_agency.owner_user_id AND e.referred_user_id = r.referred_user_id AND e.status = 'paid'), 0)
      ) ORDER BY r.created_at DESC
    ), '[]'::jsonb)
    INTO v_referrals
    FROM public.agency_referrals r
    JOIN public.profiles p ON p.id = r.referred_user_id
    WHERE r.agent_user_id = v_agency.owner_user_id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(e) || jsonb_build_object(
        'referred_user', jsonb_build_object('id', p.id, 'profile_id', p.profile_id, 'name', p.name, 'avatar_url', p.avatar_url)
      ) ORDER BY e.created_at DESC
    ), '[]'::jsonb)
    INTO v_ref_earnings
    FROM (SELECT * FROM public.agency_referral_earnings WHERE agent_user_id = v_agency.owner_user_id ORDER BY created_at DESC LIMIT 60) e
    JOIN public.profiles p ON p.id = e.referred_user_id;
  ELSE
    SELECT referral_code INTO v_ref_code FROM public.profiles WHERE id = v_agency.owner_user_id;
  END IF;

  IF v_has_ad THEN
    SELECT COALESCE(jsonb_agg(
      to_jsonb(d) || jsonb_build_object(
        'client', CASE WHEN cp.id IS NULL THEN NULL ELSE jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name, 'avatar_url', cp.avatar_url) END,
        'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END,
        'client_pages', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', cbp.id, 'name', cbp.name, 'slug', cbp.slug) ORDER BY cbp.created_at DESC) FROM public.business_pages cbp WHERE cbp.owner_user_id = d.client_user_id AND cbp.is_active = true), '[]'::jsonb),
        'client_posts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', po.id, 'caption', left(po.caption, 80), 'type', po.type) ORDER BY po.created_at DESC) FROM (SELECT id, caption, type, created_at FROM public.posts WHERE user_id = d.client_user_id AND is_active = true ORDER BY created_at DESC LIMIT 20) po), '[]'::jsonb),
        'client_rooms', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', lr.id, 'title', lr.title) ORDER BY lr.created_at DESC) FROM public.live_rooms lr WHERE lr.owner_user_id = d.client_user_id AND lr.is_active = true), '[]'::jsonb),
        'client_broadcasts', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', br.id, 'title', br.title, 'state', br.state) ORDER BY br.created_at DESC) FROM famo_private.broadcasts br WHERE br.host_id = d.client_user_id AND br.state <> 'ended'), '[]'::jsonb)
      ) ORDER BY d.created_at DESC
    ), '[]'::jsonb)
    INTO v_delegations
    FROM public.ad_agency_delegations d
    LEFT JOIN public.profiles cp ON cp.id = d.client_user_id
    LEFT JOIN public.business_pages bp ON bp.id = d.business_page_id
    WHERE d.agency_id = v_agency.id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(cd) || jsonb_build_object(
        'available_coins', GREATEST(0, cd.total_coins - cd.spent_coins - cd.reserved_coins - cd.refunded_coins),
        'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name, 'avatar_url', cp.avatar_url),
        'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END
      ) ORDER BY cd.created_at DESC
    ), '[]'::jsonb)
    INTO v_cards
    FROM public.delegated_promo_cards cd
    JOIN public.profiles cp ON cp.id = cd.client_user_id
    LEFT JOIN public.business_pages bp ON bp.id = cd.business_page_id
    WHERE cd.agency_id = v_agency.id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(c) || jsonb_build_object(
        'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name),
        'business_page', CASE WHEN bp.id IS NULL THEN NULL ELSE jsonb_build_object('id', bp.id, 'name', bp.name, 'slug', bp.slug) END,
        'promo_card_code', pc.card_code
      ) ORDER BY c.created_at DESC
    ), '[]'::jsonb)
    INTO v_campaigns
    FROM public.ad_campaigns c
    JOIN public.profiles cp ON cp.id = c.advertiser_user_id
    LEFT JOIN public.business_pages bp ON bp.id = c.business_page_id
    LEFT JOIN public.delegated_promo_cards pc ON pc.id = c.promo_card_id
    WHERE c.delegated_agency_id = v_agency.id;

    SELECT COALESCE(jsonb_agg(
      to_jsonb(cm) || jsonb_build_object(
        'client', jsonb_build_object('id', cp.id, 'profile_id', cp.profile_id, 'name', cp.name),
        'campaign_title', ac.title,
        'promo_card_code', pc.card_code
      ) ORDER BY cm.created_at DESC
    ), '[]'::jsonb)
    INTO v_commissions
    FROM public.ad_agency_commissions cm
    JOIN public.profiles cp ON cp.id = cm.client_user_id
    JOIN public.ad_campaigns ac ON ac.id = cm.campaign_id
    LEFT JOIN public.delegated_promo_cards pc ON pc.id = cm.promo_card_id
    WHERE cm.agency_id = v_agency.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_leader', v_is_leader,
    'agency', jsonb_build_object(
      'id', v_agency.id,
      'name', v_agency.name,
      'agency_code', v_agency.agency_code,
      'agency_type', v_agency.agency_type,
      'supports_creator_management', COALESCE(v_agency.supports_creator_management, v_agency.agency_type IN ('creator_management', 'hybrid')),
      'supports_ad_agency', v_has_ad,
      'specialty_tag', COALESCE(v_agency.specialty_tag, 'general'),
      'division_id', v_agency.division_id,
      'referral_enabled', COALESCE(v_agency.referral_enabled, true),
      'referral_code', v_ref_code,
      'effective_referral_rate_pct', v_ref_rate,
      'effective_window_days', v_win_days,
      'effective_ad_commission_pct', v_ad_rate
    ),
    'referrals', v_referrals,
    'referral_earnings', v_ref_earnings,
    'delegations', v_delegations,
    'promo_cards', v_cards,
    'delegated_campaigns', v_campaigns,
    'ad_commissions', v_commissions
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_agency_growth_hub(uuid) TO authenticated;

-- =========================================================================
-- 5. Upgrade ad_agency_create_delegation_invite with p_agency_id, clickable link & direct notification
-- =========================================================================
DROP FUNCTION IF EXISTS public.ad_agency_create_delegation_invite(bigint, uuid, jsonb, text);

CREATE OR REPLACE FUNCTION public.ad_agency_create_delegation_invite(
  p_client_profile_id bigint DEFAULT NULL::bigint,
  p_business_page_id uuid DEFAULT NULL::uuid,
  p_scopes jsonb DEFAULT NULL::jsonb,
  p_note text DEFAULT NULL::text,
  p_agency_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_client_id uuid;
  v_origin text := CASE WHEN p_client_profile_id IS NULL THEN 'external_link' ELSE 'in_app' END;
  v_token text := replace(gen_random_uuid()::text || substr(gen_random_uuid()::text, 1, 8), '-', '');
  v_scopes jsonb := jsonb_build_object(
    'manage_campaigns', COALESCE((p_scopes->>'manage_campaigns')::boolean, true),
    'publish_posts', COALESCE((p_scopes->>'publish_posts')::boolean, true),
    'view_analytics', COALESCE((p_scopes->>'view_analytics')::boolean, true)
  );
  v_del_id uuid;
  v_ref_code text;
  v_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_agency_id IS NOT NULL THEN
    IF NOT famo_private.is_ad_agency_operator(p_agency_id, v_uid) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;
    SELECT * INTO v_agency FROM public.agencies WHERE id = p_agency_id AND is_active = true AND banned_at IS NULL;
  ELSE
    SELECT a.* INTO v_agency
    FROM public.agencies a
    WHERE a.is_active = true
      AND a.banned_at IS NULL
      AND COALESCE(a.supports_ad_agency, a.agency_type IN ('ad_agency', 'hybrid'))
      AND famo_private.is_ad_agency_operator(a.id, v_uid)
    ORDER BY (a.owner_user_id = v_uid) DESC, a.created_at DESC
    LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_in_agency');
  END IF;
  IF NOT COALESCE(v_agency.supports_ad_agency, v_agency.agency_type IN ('ad_agency', 'hybrid')) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_track_required');
  END IF;

  IF p_client_profile_id IS NOT NULL THEN
    SELECT id INTO v_client_id FROM public.profiles WHERE profile_id = p_client_profile_id LIMIT 1;
    IF v_client_id IS NULL THEN RETURN jsonb_build_object('success', false, 'error', 'client_not_found'); END IF;
    IF v_client_id = v_uid OR v_client_id = v_agency.owner_user_id
       OR EXISTS (
         SELECT 1 FROM public.agency_memberships m
         WHERE m.agency_id = v_agency.id AND m.user_id = v_client_id AND m.left_at IS NULL
       )
       OR EXISTS (
         SELECT 1 FROM public.ad_agency_team_members tm
         WHERE tm.agency_id = v_agency.id AND tm.user_id = v_client_id AND tm.left_at IS NULL
       ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'team_member_cannot_be_client');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.ad_agency_delegations
      WHERE agency_id = v_agency.id AND client_user_id = v_client_id AND status IN ('pending', 'active')
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'delegation_already_exists');
    END IF;
    IF p_business_page_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.business_pages WHERE id = p_business_page_id AND owner_user_id = v_client_id AND is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_business_page');
    END IF;
  END IF;

  v_ref_code := famo_private.ensure_user_referral_code(v_agency.owner_user_id);

  INSERT INTO public.ad_agency_delegations (
    agency_id, client_user_id, business_page_id, invite_token, origin, status, scopes, invited_by, note, expires_at
  )
  VALUES (
    v_agency.id, v_client_id, p_business_page_id, v_token, v_origin, 'pending', v_scopes, v_uid,
    v_note, now() + interval '30 days'
  )
  RETURNING id INTO v_del_id;

  IF v_client_id IS NOT NULL THEN
    PERFORM famo_private.send_official_system_notification(
      v_uid,
      v_client_id,
      'ad_delegation_invite',
      'ad_agency_delegation',
      'Ad Agency Delegation Request',
      'Agency "' || v_agency.name || '" invited you to authorize ad management.' ||
        CASE WHEN v_note IS NOT NULL THEN E'\nNote: ' || v_note ELSE '' END ||
        E'\nReview and accept or decline here: https://getfamo.com/ads?tab=delegations&delegate=' || v_token
    );

    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
    VALUES (
      v_client_id,
      v_uid,
      'ad_delegation_invite',
      'ad_agency_delegation',
      'Agency "' || v_agency.name || '" invited you to authorize ad management. Tap to accept or decline.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'delegation_id', v_del_id,
    'invite_token', v_token,
    'referral_code', v_ref_code,
    'origin', v_origin,
    'agency_id', v_agency.id,
    'agency_name', v_agency.name
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.ad_agency_create_delegation_invite(bigint, uuid, jsonb, text, uuid) TO authenticated;

-- =========================================================================
-- 6. Migrate any existing pending pure-Ad-Agency invites into ad_agency_team_invites
-- =========================================================================
DO $$
DECLARE
  r record;
  v_new_id uuid;
BEGIN
  FOR r IN
    SELECT ai.*, a.name AS agency_name
    FROM public.agency_invites ai
    JOIN public.agencies a ON a.id = ai.agency_id
    WHERE ai.status = 'pending'
      AND a.agency_type = 'ad_agency'
      AND a.is_active = true
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.ad_agency_team_invites ti
      WHERE ti.agency_id = r.agency_id
        AND ti.invited_user_id = r.invited_user_id
        AND ti.status = 'pending'
    ) THEN
      INSERT INTO public.ad_agency_team_invites (
        agency_id, invited_user_id, invited_by, team_role, status, created_at
      )
      VALUES (
        r.agency_id, r.invited_user_id, r.invited_by, 'designer', 'pending', COALESCE(r.created_at, now())
      )
      RETURNING id INTO v_new_id;

      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, message)
      VALUES (
        r.invited_user_id,
        r.invited_by,
        'ad_team_invite',
        'ad_agency_team_invite',
        'Agency "' || r.agency_name || '" invited you to join its Advertising Team (you stay in your Creator Family).'
      );
    END IF;

    UPDATE public.agency_invites
    SET status = 'cancelled', updated_at = now()
    WHERE id = r.id;
  END LOOP;
END $$;

COMMIT;
