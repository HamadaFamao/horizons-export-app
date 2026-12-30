-- 20261230020000_celebrity_ad_collabs_and_important_inbox.sql
-- 1. Extend notifications_type_check with celebrity collaboration types
-- 2. Create creator_celebrity_ad_profiles (10k followers + 100h live + 100h video watch hours opt-in)
-- 3. Create ad_agency_celebrity_collaborations (video-ad delegation invites + 3-point consent & terms)
-- 4. Helper famo_private.compute_creator_celebrity_metrics(uuid)
-- 5. RPCs for celebrity eligibility, discovery, invites, responses, term updates (auto-notify), cancel & list
-- 6. Update get_ad_agency_public_offers to return celebrity_creators & celebrity_creators_count
-- 7. RPCs for dedicated Important Invitations & Notices Inbox

BEGIN;

-- =========================================================================
-- 1. Extend notifications_type_check
-- =========================================================================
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
    'agency_invite'::text,
    'digital_seller_request'::text,
    'digital_seller_reviewed'::text,
    'ad_creator_application'::text,
    'ad_creator_application_reviewed'::text,
    'ad_client_delegated'::text,
    'ad_celebrity_collab_invite'::text,
    'ad_celebrity_collab_responded'::text,
    'ad_celebrity_terms_updated'::text
  ])
);

-- =========================================================================
-- 2. Optional Celebrity Auto-Nomination Profile
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.creator_celebrity_ad_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  is_opted_in boolean NOT NULL DEFAULT false,
  min_ad_price_coins bigint CHECK (min_ad_price_coins IS NULL OR min_ad_price_coins >= 0),
  min_ad_duration_seconds integer CHECK (min_ad_duration_seconds IS NULL OR min_ad_duration_seconds > 0),
  max_ad_duration_seconds integer CHECK (max_ad_duration_seconds IS NULL OR max_ad_duration_seconds >= COALESCE(min_ad_duration_seconds, 1)),
  bio_note text,
  is_eligible_override boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.creator_celebrity_ad_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS celebrity_ad_profiles_owner_all ON public.creator_celebrity_ad_profiles;
CREATE POLICY celebrity_ad_profiles_owner_all
  ON public.creator_celebrity_ad_profiles
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false))
  WITH CHECK (user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false));

DROP POLICY IF EXISTS celebrity_ad_profiles_opted_in_read ON public.creator_celebrity_ad_profiles;
CREATE POLICY celebrity_ad_profiles_opted_in_read
  ON public.creator_celebrity_ad_profiles
  FOR SELECT
  TO authenticated
  USING (is_opted_in = true);

-- =========================================================================
-- 3. Celebrity Video-Ad Collaboration Invites & Agreements
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.ad_agency_celebrity_collaborations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id uuid NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
  creator_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status = ANY (ARRAY['pending'::text, 'active'::text, 'declined'::text, 'revoked'::text, 'cancelled'::text])
  ),
  invite_message text,
  consent_video_ad_requests boolean NOT NULL DEFAULT false,
  show_in_agency_roster boolean NOT NULL DEFAULT false,
  min_ad_price_coins bigint CHECK (min_ad_price_coins IS NULL OR min_ad_price_coins >= 0),
  min_ad_duration_seconds integer CHECK (min_ad_duration_seconds IS NULL OR min_ad_duration_seconds > 0),
  max_ad_duration_seconds integer CHECK (max_ad_duration_seconds IS NULL OR max_ad_duration_seconds >= COALESCE(min_ad_duration_seconds, 1)),
  terms_note text,
  accepted_at timestamptz,
  declined_at timestamptz,
  revoked_at timestamptz,
  terms_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_celebrity_collab_open
  ON public.ad_agency_celebrity_collaborations (agency_id, creator_user_id)
  WHERE status IN ('pending', 'active');

CREATE INDEX IF NOT EXISTS ix_celebrity_collab_creator
  ON public.ad_agency_celebrity_collaborations (creator_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_celebrity_collab_agency_roster
  ON public.ad_agency_celebrity_collaborations (agency_id, status, show_in_agency_roster);

ALTER TABLE public.ad_agency_celebrity_collaborations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS celebrity_collab_select ON public.ad_agency_celebrity_collaborations;
CREATE POLICY celebrity_collab_select
  ON public.ad_agency_celebrity_collaborations
  FOR SELECT
  TO authenticated
  USING (
    creator_user_id = auth.uid()
    OR famo_private.is_ad_agency_operator(agency_id, auth.uid())
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

-- =========================================================================
-- 4. Metrics Helper (10,000 followers + 100h live + 100h video watch hours)
-- =========================================================================
CREATE OR REPLACE FUNCTION famo_private.compute_creator_celebrity_metrics(p_user_id uuid)
RETURNS TABLE (
  followers_count bigint,
  live_broadcast_hours numeric,
  video_watch_hours numeric,
  is_eligible boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
  WITH m AS (
    SELECT
      (SELECT count(*)::bigint FROM public.user_follows uf WHERE uf.following_id = p_user_id) AS f_cnt,
      (SELECT round(COALESCE(sum(EXTRACT(EPOCH FROM (COALESCE(b.ended_at, now()) - b.started_at))), 0)::numeric / 3600.0, 2)
       FROM famo_private.broadcasts b
       WHERE b.host_id = p_user_id AND b.started_at IS NOT NULL) AS live_hrs,
      (SELECT round(COALESCE(sum(
         CASE
           WHEN COALESCE(pv.watch_ms, 0) > 0 THEN pv.watch_ms::numeric
           WHEN COALESCE(pv.completed, false) = true AND COALESCE(pv.duration_ms, 0) > 0 THEN pv.duration_ms::numeric
           ELSE 0
         END
       ), 0) / 3600000.0, 2)
       FROM public.post_views pv
       JOIN public.posts p ON p.id = pv.post_id
       WHERE p.user_id = p_user_id
         AND p.type = 'video'
         AND p.is_active = true
         AND pv.user_id IS DISTINCT FROM p_user_id) AS vid_hrs,
      EXISTS (
        SELECT 1 FROM public.creator_celebrity_ad_profiles cp
        WHERE cp.user_id = p_user_id AND cp.is_eligible_override = true
      ) AS has_override
  )
  SELECT
    m.f_cnt,
    m.live_hrs,
    m.vid_hrs,
    ((m.f_cnt >= 10000 AND m.live_hrs >= 100 AND m.vid_hrs >= 100) OR m.has_override) AS eligible
  FROM m;
$function$;

-- =========================================================================
-- 5. Celebrity Ad Eligibility & Collaboration RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_my_celebrity_ad_eligibility()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_metrics record;
  v_profile jsonb := NULL;
  v_collabs jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_metrics FROM famo_private.compute_creator_celebrity_metrics(v_uid);

  SELECT to_jsonb(cp) INTO v_profile
  FROM public.creator_celebrity_ad_profiles cp
  WHERE cp.user_id = v_uid;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY (row_obj->>'status' = 'pending') DESC, row_obj->>'created_at' DESC), '[]'::jsonb)
  INTO v_collabs
  FROM (
    SELECT jsonb_build_object(
      'id', c.id,
      'agency_id', c.agency_id,
      'agency_name', a.name,
      'agency_code', a.agency_code,
      'agency_logo_url', a.logo_url,
      'owner_user_id', a.owner_user_id,
      'owner_name', op.name,
      'owner_profile_id', op.profile_id,
      'status', c.status,
      'invite_message', c.invite_message,
      'consent_video_ad_requests', c.consent_video_ad_requests,
      'show_in_agency_roster', c.show_in_agency_roster,
      'min_ad_price_coins', c.min_ad_price_coins,
      'min_ad_duration_seconds', c.min_ad_duration_seconds,
      'max_ad_duration_seconds', c.max_ad_duration_seconds,
      'terms_note', c.terms_note,
      'accepted_at', c.accepted_at,
      'declined_at', c.declined_at,
      'revoked_at', c.revoked_at,
      'terms_updated_at', c.terms_updated_at,
      'created_at', c.created_at
    ) AS row_obj
    FROM public.ad_agency_celebrity_collaborations c
    JOIN public.agencies a ON a.id = c.agency_id
    LEFT JOIN public.profiles op ON op.id = a.owner_user_id
    WHERE c.creator_user_id = v_uid
  ) sub;

  RETURN jsonb_build_object(
    'success', true,
    'metrics', jsonb_build_object(
      'followers_count', COALESCE(v_metrics.followers_count, 0),
      'live_broadcast_hours', COALESCE(v_metrics.live_broadcast_hours, 0),
      'video_watch_hours', COALESCE(v_metrics.video_watch_hours, 0)
    ),
    'thresholds', jsonb_build_object(
      'min_followers', 10000,
      'min_live_hours', 100,
      'min_video_watch_hours', 100
    ),
    'is_eligible', COALESCE(v_metrics.is_eligible, false),
    'profile', v_profile,
    'collaborations', v_collabs
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_celebrity_ad_eligibility() TO authenticated;

CREATE OR REPLACE FUNCTION public.upsert_my_celebrity_ad_profile(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_metrics record;
  v_opt_in boolean := COALESCE((p_payload->>'is_opted_in')::boolean, false);
  v_min_price_raw text := btrim(COALESCE(p_payload->>'min_ad_price_coins', ''));
  v_min_price bigint := NULL;
  v_min_dur_raw text := btrim(COALESCE(p_payload->>'min_ad_duration_seconds', ''));
  v_min_dur integer := NULL;
  v_max_dur_raw text := btrim(COALESCE(p_payload->>'max_ad_duration_seconds', ''));
  v_max_dur integer := NULL;
  v_bio text := NULLIF(left(btrim(COALESCE(p_payload->>'bio_note', '')), 400), '');
  v_row public.creator_celebrity_ad_profiles%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_metrics FROM famo_private.compute_creator_celebrity_metrics(v_uid);

  IF v_opt_in AND NOT COALESCE(v_metrics.is_eligible, false) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'not_eligible_yet',
      'message', 'Requires 10,000 followers, 100 live broadcast hours, and 100 video watch hours.'
    );
  END IF;

  IF v_min_price_raw <> '' THEN
    v_min_price := GREATEST(0, floor(v_min_price_raw::numeric)::bigint);
  END IF;
  IF v_min_dur_raw <> '' THEN
    v_min_dur := GREATEST(1, floor(v_min_dur_raw::numeric)::integer);
  END IF;
  IF v_max_dur_raw <> '' THEN
    v_max_dur := GREATEST(COALESCE(v_min_dur, 1), floor(v_max_dur_raw::numeric)::integer);
  END IF;

  INSERT INTO public.creator_celebrity_ad_profiles (
    user_id, is_opted_in, min_ad_price_coins, min_ad_duration_seconds, max_ad_duration_seconds, bio_note, updated_at
  ) VALUES (
    v_uid, v_opt_in, v_min_price, v_min_dur, v_max_dur, v_bio, now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    is_opted_in = EXCLUDED.is_opted_in,
    min_ad_price_coins = EXCLUDED.min_ad_price_coins,
    min_ad_duration_seconds = EXCLUDED.min_ad_duration_seconds,
    max_ad_duration_seconds = EXCLUDED.max_ad_duration_seconds,
    bio_note = EXCLUDED.bio_note,
    updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('success', true, 'profile', to_jsonb(v_row), 'is_eligible', COALESCE(v_metrics.is_eligible, false));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.upsert_my_celebrity_ad_profile(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_discoverable_celebrity_creators(p_agency_id uuid, p_search text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_q text := btrim(COALESCE(p_search, ''));
  v_esc text := regexp_replace(v_q, '([%_\\])', '\\\1', 'g');
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_operator(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT COALESCE(jsonb_agg(item_obj), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'user_id', cp.user_id,
      'profile_id', pr.profile_id,
      'name', pr.name,
      'avatar_url', pr.avatar_url,
      'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())),
      'min_ad_price_coins', cp.min_ad_price_coins,
      'min_ad_duration_seconds', cp.min_ad_duration_seconds,
      'max_ad_duration_seconds', cp.max_ad_duration_seconds,
      'bio_note', cp.bio_note,
      'followers_count', m.followers_count,
      'live_broadcast_hours', m.live_broadcast_hours,
      'video_watch_hours', m.video_watch_hours,
      'collab_status', c.status,
      'collab_id', c.id
    ) AS item_obj
    FROM public.creator_celebrity_ad_profiles cp
    JOIN public.profiles pr ON pr.id = cp.user_id
    CROSS JOIN LATERAL famo_private.compute_creator_celebrity_metrics(cp.user_id) m
    LEFT JOIN public.ad_agency_celebrity_collaborations c
      ON c.agency_id = p_agency_id
     AND c.creator_user_id = cp.user_id
     AND c.status IN ('pending', 'active')
    WHERE cp.is_opted_in = true
      AND m.is_eligible = true
      AND COALESCE(pr.is_blocked, false) = false
      AND (
        v_q = ''
        OR pr.name ILIKE '%' || v_esc || '%' ESCAPE '\'
        OR pr.profile_id::text = v_q
      )
    ORDER BY m.followers_count DESC, cp.updated_at DESC
    LIMIT 60
  ) sub;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_discoverable_celebrity_creators(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.send_ad_agency_celebrity_invite(
  p_agency_id uuid,
  p_creator_profile_id bigint,
  p_message text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_agency public.agencies%rowtype;
  v_target public.profiles%rowtype;
  v_msg text := NULLIF(left(btrim(COALESCE(p_message, '')), 600), '');
  v_row public.ad_agency_celebrity_collaborations%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_manager(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies
  WHERE id = p_agency_id
    AND is_active = true
    AND banned_at IS NULL
    AND (
      COALESCE(supports_ad_agency, false) = true
      OR lower(COALESCE(agency_type, '')) IN ('ad_agency', 'hybrid')
    )
  LIMIT 1;

  IF v_agency.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE profile_id = p_creator_profile_id
  LIMIT 1;

  IF v_target.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'creator_not_found', 'message', 'No creator profile found with that ID.');
  END IF;

  IF v_target.id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_invite_self', 'message', 'You cannot invite yourself.');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.ad_agency_celebrity_collaborations c
    WHERE c.agency_id = p_agency_id
      AND c.creator_user_id = v_target.id
      AND c.status IN ('pending', 'active')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'collab_already_exists', 'message', 'A pending or active invitation already exists for this creator.');
  END IF;

  INSERT INTO public.ad_agency_celebrity_collaborations (
    agency_id, creator_user_id, invited_by, status, invite_message
  ) VALUES (
    p_agency_id, v_target.id, v_uid, 'pending', v_msg
  )
  RETURNING * INTO v_row;

  INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
  VALUES (
    v_target.id,
    v_uid,
    'ad_celebrity_collab_invite',
    'celebrity_ad_collab',
    v_row.id::text,
    format('وكالة "%s" تدعوك لتعاون إعلانات الفيديو كمبدع/مشهور. راجع الدعوة وشروط الموافقة من مركز الدعوات الهامة.', v_agency.name)
  );

  RETURN jsonb_build_object('success', true, 'collaboration', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.send_ad_agency_celebrity_invite(uuid, bigint, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_ad_agency_celebrity_invite(
  p_collab_id uuid,
  p_decision text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_dec text := lower(btrim(COALESCE(p_decision, '')));
  v_row public.ad_agency_celebrity_collaborations%rowtype;
  v_agency public.agencies%rowtype;
  v_creator public.profiles%rowtype;
  v_consent boolean := COALESCE((p_payload->>'consent_video_ad_requests')::boolean, false);
  v_roster boolean := COALESCE((p_payload->>'show_in_agency_roster')::boolean, false);
  v_min_price_raw text := btrim(COALESCE(p_payload->>'min_ad_price_coins', ''));
  v_min_price bigint := NULL;
  v_min_dur_raw text := btrim(COALESCE(p_payload->>'min_ad_duration_seconds', ''));
  v_min_dur integer := NULL;
  v_max_dur_raw text := btrim(COALESCE(p_payload->>'max_ad_duration_seconds', ''));
  v_max_dur integer := NULL;
  v_note text := NULLIF(left(btrim(COALESCE(p_payload->>'terms_note', '')), 500), '');
  v_recipient uuid;
  v_msg text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_row
  FROM public.ad_agency_celebrity_collaborations
  WHERE id = p_collab_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'collab_not_found');
  END IF;

  IF v_row.creator_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_row.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_pending', 'status', v_row.status);
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_row.agency_id;
  SELECT * INTO v_creator FROM public.profiles WHERE id = v_uid;

  IF v_dec = 'accept' THEN
    IF NOT v_consent THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'consent_required',
        'message', 'You must agree to receive video ad requests to accept.'
      );
    END IF;

    IF v_min_price_raw <> '' THEN
      v_min_price := GREATEST(0, floor(v_min_price_raw::numeric)::bigint);
    END IF;
    IF v_min_dur_raw <> '' THEN
      v_min_dur := GREATEST(1, floor(v_min_dur_raw::numeric)::integer);
    END IF;
    IF v_max_dur_raw <> '' THEN
      v_max_dur := GREATEST(COALESCE(v_min_dur, 1), floor(v_max_dur_raw::numeric)::integer);
    END IF;

    UPDATE public.ad_agency_celebrity_collaborations
    SET status = 'active',
        consent_video_ad_requests = true,
        show_in_agency_roster = v_roster,
        min_ad_price_coins = v_min_price,
        min_ad_duration_seconds = v_min_dur,
        max_ad_duration_seconds = v_max_dur,
        terms_note = v_note,
        accepted_at = now(),
        terms_updated_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_msg := format('وافق "%s" (#%s) على دعوة تعاون إعلانات الفيديو مع وكالة "%s".', COALESCE(v_creator.name, 'Creator'), COALESCE(v_creator.profile_id::text, ''), COALESCE(v_agency.name, ''));
  ELSIF v_dec = 'decline' THEN
    UPDATE public.ad_agency_celebrity_collaborations
    SET status = 'declined',
        declined_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_msg := format('رفض "%s" (#%s) دعوة تعاون إعلانات الفيديو مع وكالة "%s".', COALESCE(v_creator.name, 'Creator'), COALESCE(v_creator.profile_id::text, ''), COALESCE(v_agency.name, ''));
  ELSE
    RETURN jsonb_build_object('success', false, 'error', 'invalid_decision');
  END IF;

  FOR v_recipient IN
    SELECT DISTINCT uid FROM (
      SELECT v_agency.owner_user_id AS uid
      UNION ALL
      SELECT aca.user_id AS uid
      FROM public.agency_chat_admins aca
      WHERE aca.agency_id = v_agency.id
        AND COALESCE(aca.is_active, true) = true
        AND aca.revoked_at IS NULL
    ) r WHERE uid IS NOT NULL AND uid <> v_uid
  LOOP
    INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
    VALUES (v_recipient, v_uid, 'ad_celebrity_collab_responded', 'celebrity_ad_collab', v_row.id::text, v_msg);
  END LOOP;

  RETURN jsonb_build_object('success', true, 'collaboration', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.respond_ad_agency_celebrity_invite(uuid, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_ad_agency_celebrity_terms(
  p_collab_id uuid,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.ad_agency_celebrity_collaborations%rowtype;
  v_agency public.agencies%rowtype;
  v_creator public.profiles%rowtype;
  v_revoke boolean := COALESCE((p_payload->>'revoke')::boolean, false);
  v_roster boolean;
  v_min_price bigint;
  v_min_dur integer;
  v_max_dur integer;
  v_note text;
  v_changed boolean := false;
  v_recipient uuid;
  v_msg text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_row
  FROM public.ad_agency_celebrity_collaborations
  WHERE id = p_collab_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'collab_not_found');
  END IF;

  IF v_row.creator_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  IF v_row.status <> 'active' THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_active');
  END IF;

  SELECT * INTO v_agency FROM public.agencies WHERE id = v_row.agency_id;
  SELECT * INTO v_creator FROM public.profiles WHERE id = v_uid;

  IF v_revoke THEN
    UPDATE public.ad_agency_celebrity_collaborations
    SET status = 'revoked',
        show_in_agency_roster = false,
        revoked_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_changed := true;
    v_msg := format('أنهى "%s" (#%s) تعاون إعلانات الفيديو مع وكالة "%s".', COALESCE(v_creator.name, 'Creator'), COALESCE(v_creator.profile_id::text, ''), COALESCE(v_agency.name, ''));
  ELSE
    v_roster := COALESCE((p_payload->>'show_in_agency_roster')::boolean, v_row.show_in_agency_roster);
    v_min_price := CASE
      WHEN p_payload ? 'min_ad_price_coins' THEN
        CASE WHEN btrim(COALESCE(p_payload->>'min_ad_price_coins', '')) = '' THEN NULL
             ELSE GREATEST(0, floor((p_payload->>'min_ad_price_coins')::numeric)::bigint) END
      ELSE v_row.min_ad_price_coins
    END;
    v_min_dur := CASE
      WHEN p_payload ? 'min_ad_duration_seconds' THEN
        CASE WHEN btrim(COALESCE(p_payload->>'min_ad_duration_seconds', '')) = '' THEN NULL
             ELSE GREATEST(1, floor((p_payload->>'min_ad_duration_seconds')::numeric)::integer) END
      ELSE v_row.min_ad_duration_seconds
    END;
    v_max_dur := CASE
      WHEN p_payload ? 'max_ad_duration_seconds' THEN
        CASE WHEN btrim(COALESCE(p_payload->>'max_ad_duration_seconds', '')) = '' THEN NULL
             ELSE GREATEST(COALESCE(v_min_dur, 1), floor((p_payload->>'max_ad_duration_seconds')::numeric)::integer) END
      ELSE v_row.max_ad_duration_seconds
    END;
    v_note := CASE
      WHEN p_payload ? 'terms_note' THEN NULLIF(left(btrim(COALESCE(p_payload->>'terms_note', '')), 500), '')
      ELSE v_row.terms_note
    END;

    v_changed := (
      v_roster IS DISTINCT FROM v_row.show_in_agency_roster
      OR v_min_price IS DISTINCT FROM v_row.min_ad_price_coins
      OR v_min_dur IS DISTINCT FROM v_row.min_ad_duration_seconds
      OR v_max_dur IS DISTINCT FROM v_row.max_ad_duration_seconds
      OR v_note IS DISTINCT FROM v_row.terms_note
    );

    UPDATE public.ad_agency_celebrity_collaborations
    SET show_in_agency_roster = v_roster,
        min_ad_price_coins = v_min_price,
        min_ad_duration_seconds = v_min_dur,
        max_ad_duration_seconds = v_max_dur,
        terms_note = v_note,
        terms_updated_at = now(),
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;

    v_msg := format(
      'عدّل "%s" (#%s) شروط إعلانات الفيديو مع وكالة "%s"%s%s.',
      COALESCE(v_creator.name, 'Creator'),
      COALESCE(v_creator.profile_id::text, ''),
      COALESCE(v_agency.name, ''),
      CASE WHEN v_min_price IS NOT NULL THEN format(' · حد أدنى للسعر: %s عملة', v_min_price) ELSE '' END,
      CASE WHEN v_min_dur IS NOT NULL OR v_max_dur IS NOT NULL THEN format(' · المدة: %s-%s ثانية', COALESCE(v_min_dur::text, '—'), COALESCE(v_max_dur::text, '—')) ELSE '' END
    );
  END IF;

  IF v_changed THEN
    FOR v_recipient IN
      SELECT DISTINCT uid FROM (
        SELECT v_agency.owner_user_id AS uid
        UNION ALL
        SELECT aca.user_id AS uid
        FROM public.agency_chat_admins aca
        WHERE aca.agency_id = v_agency.id
          AND COALESCE(aca.is_active, true) = true
          AND aca.revoked_at IS NULL
      ) r WHERE uid IS NOT NULL AND uid <> v_uid
    LOOP
      INSERT INTO public.notifications (user_id, actor_id, type, entity_type, entity_id, message)
      VALUES (v_recipient, v_uid, 'ad_celebrity_terms_updated', 'celebrity_ad_collab', v_row.id::text, v_msg);
    END LOOP;
  END IF;

  RETURN jsonb_build_object('success', true, 'collaboration', to_jsonb(v_row), 'notified_agency', v_changed);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.update_ad_agency_celebrity_terms(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_ad_agency_celebrity_invite(p_collab_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.ad_agency_celebrity_collaborations%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_row
  FROM public.ad_agency_celebrity_collaborations
  WHERE id = p_collab_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'collab_not_found');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_manager(v_row.agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  UPDATE public.ad_agency_celebrity_collaborations
  SET status = CASE WHEN status = 'pending' THEN 'cancelled' ELSE 'revoked' END,
      show_in_agency_roster = false,
      revoked_at = now(),
      updated_at = now()
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('success', true, 'collaboration', to_jsonb(v_row));
END;
$function$;

GRANT EXECUTE ON FUNCTION public.cancel_ad_agency_celebrity_invite(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_ad_agency_celebrity_collaborations(p_agency_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF NOT (
    famo_private.is_ad_agency_operator(p_agency_id, v_uid)
    OR COALESCE(public.is_admin(v_uid), false)
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'forbidden');
  END IF;

  SELECT COALESCE(jsonb_agg(item_obj ORDER BY (item_obj->>'status' = 'active') DESC, (item_obj->>'status' = 'pending') DESC, item_obj->>'created_at' DESC), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT jsonb_build_object(
      'id', c.id,
      'agency_id', c.agency_id,
      'creator_user_id', c.creator_user_id,
      'profile_id', pr.profile_id,
      'name', pr.name,
      'avatar_url', pr.avatar_url,
      'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())),
      'followers_count', m.followers_count,
      'live_broadcast_hours', m.live_broadcast_hours,
      'video_watch_hours', m.video_watch_hours,
      'status', c.status,
      'invite_message', c.invite_message,
      'consent_video_ad_requests', c.consent_video_ad_requests,
      'show_in_agency_roster', c.show_in_agency_roster,
      'min_ad_price_coins', c.min_ad_price_coins,
      'min_ad_duration_seconds', c.min_ad_duration_seconds,
      'max_ad_duration_seconds', c.max_ad_duration_seconds,
      'terms_note', c.terms_note,
      'accepted_at', c.accepted_at,
      'terms_updated_at', c.terms_updated_at,
      'created_at', c.created_at
    ) AS item_obj
    FROM public.ad_agency_celebrity_collaborations c
    JOIN public.profiles pr ON pr.id = c.creator_user_id
    CROSS JOIN LATERAL famo_private.compute_creator_celebrity_metrics(c.creator_user_id) m
    WHERE c.agency_id = p_agency_id
  ) sub;

  RETURN jsonb_build_object('success', true, 'items', v_items);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_ad_agency_celebrity_collaborations(uuid) TO authenticated;

-- =========================================================================
-- 6. Update get_ad_agency_public_offers to include celebrity_creators
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_ad_agency_public_offers(p_code_or_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_key text := btrim(COALESCE(p_code_or_id, ''));
  v_agency public.agencies%rowtype;
  v_owner jsonb := NULL;
  v_packages jsonb := '[]'::jsonb;
  v_spaces jsonb := '[]'::jsonb;
  v_celebs jsonb := '[]'::jsonb;
  v_active_clients integer := 0;
  v_approved_spaces integer := 0;
  v_active_packages integer := 0;
  v_celebs_count integer := 0;
  v_viewer_delegation jsonb := NULL;
BEGIN
  IF v_key = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  SELECT * INTO v_agency
  FROM public.agencies a
  WHERE a.is_active = true
    AND a.banned_at IS NULL
    AND (
      COALESCE(a.supports_ad_agency, false) = true
      OR lower(COALESCE(a.agency_type, '')) IN ('ad_agency', 'hybrid')
    )
    AND (
      lower(btrim(COALESCE(a.agency_code, ''))) = lower(v_key)
      OR a.id::text = v_key
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'ad_agency_not_found');
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
  ) INTO v_owner
  FROM public.profiles pr
  WHERE pr.id = v_agency.owner_user_id;

  SELECT count(*)::integer INTO v_active_clients
  FROM public.ad_agency_delegations d
  WHERE d.agency_id = v_agency.id
    AND d.status = 'active';

  SELECT count(*)::integer INTO v_approved_spaces
  FROM public.business_pages bp
  WHERE bp.affiliated_agency_id = v_agency.id
    AND bp.is_active = true
    AND COALESCE(bp.is_unlisted, false) = false
    AND bp.digital_seller_status = 'approved';

  SELECT COALESCE(jsonb_agg(pkg_row), '[]'::jsonb), count(*)::integer
  INTO v_packages, v_active_packages
  FROM (
    SELECT jsonb_build_object(
      'id', p.id,
      'agency_id', p.agency_id,
      'title', p.title,
      'category', p.category,
      'tagline', p.tagline,
      'description', p.description,
      'features', COALESCE(p.features, '[]'::jsonb),
      'price_coins', p.price_coins,
      'price_label', p.price_label,
      'delivery_time', p.delivery_time,
      'is_featured', p.is_featured,
      'sort_order', p.sort_order,
      'updated_at', p.updated_at
    ) AS pkg_row
    FROM public.ad_agency_service_packages p
    WHERE p.agency_id = v_agency.id
      AND p.is_active = true
    ORDER BY p.is_featured DESC, p.sort_order ASC, p.created_at DESC
  ) sub;

  SELECT COALESCE(jsonb_agg(sp_row), '[]'::jsonb)
  INTO v_spaces
  FROM (
    SELECT jsonb_build_object(
      'id', bp.id,
      'slug', bp.slug,
      'name', bp.name,
      'logo_url', bp.logo_url,
      'cover_url', bp.cover_url,
      'category', bp.category,
      'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
      'digital_sales_coins_total', COALESCE(bp.digital_sales_coins_total, 0),
      'digital_seller_status', bp.digital_seller_status
    ) AS sp_row
    FROM public.business_pages bp
    WHERE bp.affiliated_agency_id = v_agency.id
      AND bp.is_active = true
      AND COALESCE(bp.is_unlisted, false) = false
      AND bp.digital_seller_status = 'approved'
    ORDER BY COALESCE(bp.digital_sales_coins_total, 0) DESC, bp.created_at DESC
    LIMIT 24
  ) sub2;

  SELECT COALESCE(jsonb_agg(cb_row), '[]'::jsonb), count(*)::integer
  INTO v_celebs, v_celebs_count
  FROM (
    SELECT jsonb_build_object(
      'id', pr.id,
      'profile_id', pr.profile_id,
      'name', pr.name,
      'avatar_url', pr.avatar_url,
      'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())),
      'followers_count', (SELECT count(*)::bigint FROM public.user_follows uf WHERE uf.following_id = pr.id),
      'min_ad_price_coins', c.min_ad_price_coins,
      'min_ad_duration_seconds', c.min_ad_duration_seconds,
      'max_ad_duration_seconds', c.max_ad_duration_seconds,
      'terms_note', c.terms_note
    ) AS cb_row
    FROM public.ad_agency_celebrity_collaborations c
    JOIN public.profiles pr ON pr.id = c.creator_user_id
    WHERE c.agency_id = v_agency.id
      AND c.status = 'active'
      AND c.show_in_agency_roster = true
      AND COALESCE(pr.is_blocked, false) = false
    ORDER BY c.accepted_at DESC NULLS LAST, c.created_at DESC
    LIMIT 30
  ) sub3;

  IF v_uid IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', d.id,
      'status', d.status,
      'business_page_id', d.business_page_id,
      'scopes', d.scopes
    ) INTO v_viewer_delegation
    FROM public.ad_agency_delegations d
    WHERE d.agency_id = v_agency.id
      AND d.client_user_id = v_uid
      AND d.status IN ('pending', 'active')
    ORDER BY (d.status = 'active') DESC, d.created_at DESC
    LIMIT 1;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'agency', jsonb_build_object(
      'id', v_agency.id,
      'name', v_agency.name,
      'agency_code', v_agency.agency_code,
      'logo_url', v_agency.logo_url,
      'tagline', v_agency.tagline,
      'description', v_agency.description,
      'country_code', v_agency.country_code,
      'agency_type', v_agency.agency_type,
      'offers_headline', v_agency.offers_headline,
      'offers_intro', v_agency.offers_intro,
      'owner_user_id', v_agency.owner_user_id,
      'owner', v_owner,
      'stats', jsonb_build_object(
        'active_clients_count', v_active_clients,
        'approved_spaces_count', v_approved_spaces,
        'active_packages_count', v_active_packages,
        'celebrity_creators_count', v_celebs_count
      )
    ),
    'packages', v_packages,
    'affiliated_spaces', v_spaces,
    'celebrity_creators', v_celebs,
    'viewer_delegation', v_viewer_delegation
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_ad_agency_public_offers(text) TO anon, authenticated;

-- =========================================================================
-- 7. Dedicated Important Invitations & Notices Inbox RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_my_important_inbox_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_unread integer := 0;
  v_pending_celeb integer := 0;
  v_pending_team integer := 0;
  v_pending_del integer := 0;
  v_pending_fam integer := 0;
  v_latest jsonb := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT count(*)::integer INTO v_unread
  FROM public.notifications n
  WHERE n.user_id = v_uid
    AND n.is_read = false
    AND n.type = ANY (v_important_types);

  SELECT count(*)::integer INTO v_pending_celeb
  FROM public.ad_agency_celebrity_collaborations
  WHERE creator_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_team
  FROM public.ad_agency_team_invites
  WHERE invited_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_del
  FROM public.ad_agency_delegations
  WHERE client_user_id = v_uid AND status = 'pending';

  SELECT count(*)::integer INTO v_pending_fam
  FROM public.agency_invites
  WHERE invited_user_id = v_uid AND status = 'pending' AND (expires_at IS NULL OR expires_at > now());

  SELECT jsonb_build_object(
    'id', n.id,
    'type', n.type,
    'message', n.message,
    'entity_type', n.entity_type,
    'entity_id', n.entity_id,
    'is_read', n.is_read,
    'created_at', n.created_at
  ) INTO v_latest
  FROM public.notifications n
  WHERE n.user_id = v_uid
    AND n.type = ANY (v_important_types)
  ORDER BY n.created_at DESC
  LIMIT 1;

  RETURN jsonb_build_object(
    'success', true,
    'unread_count', v_unread,
    'pending_action_count', (v_pending_celeb + v_pending_team + v_pending_del + v_pending_fam),
    'total_badge', GREATEST(v_unread, v_pending_celeb + v_pending_team + v_pending_del + v_pending_fam),
    'latest_item', v_latest
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_my_important_inbox_summary() TO authenticated;

CREATE OR REPLACE FUNCTION public.list_my_important_invitations(p_limit integer DEFAULT 60)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := LEAST(100, GREATEST(10, COALESCE(p_limit, 60)));
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_notifs jsonb := '[]'::jsonb;
  v_celeb jsonb := '[]'::jsonb;
  v_team jsonb := '[]'::jsonb;
  v_del jsonb := '[]'::jsonb;
  v_fam jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj), '[]'::jsonb) INTO v_notifs
  FROM (
    SELECT jsonb_build_object(
      'id', n.id,
      'type', n.type,
      'entity_type', n.entity_type,
      'entity_id', n.entity_id,
      'message', n.message,
      'is_read', n.is_read,
      'created_at', n.created_at,
      'actor_id', n.actor_id,
      'actor_name', ap.name,
      'actor_avatar_url', ap.avatar_url,
      'actor_profile_id', ap.profile_id
    ) AS row_obj
    FROM public.notifications n
    LEFT JOIN public.profiles ap ON ap.id = n.actor_id
    WHERE n.user_id = v_uid
      AND n.type = ANY (v_important_types)
    ORDER BY n.created_at DESC
    LIMIT v_lim
  ) sub;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'agency_id', c.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'owner_name', op.name,
    'owner_profile_id', op.profile_id,
    'status', c.status,
    'invite_message', c.invite_message,
    'created_at', c.created_at
  ) ORDER BY c.created_at DESC), '[]'::jsonb) INTO v_celeb
  FROM public.ad_agency_celebrity_collaborations c
  JOIN public.agencies a ON a.id = c.agency_id
  LEFT JOIN public.profiles op ON op.id = a.owner_user_id
  WHERE c.creator_user_id = v_uid AND c.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', ti.id,
    'agency_id', ti.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'team_role', ti.team_role,
    'note', ti.note,
    'created_at', ti.created_at
  ) ORDER BY ti.created_at DESC), '[]'::jsonb) INTO v_team
  FROM public.ad_agency_team_invites ti
  JOIN public.agencies a ON a.id = ti.agency_id
  WHERE ti.invited_user_id = v_uid AND ti.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', d.id,
    'agency_id', d.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'note', d.note,
    'scopes', d.scopes,
    'created_at', d.created_at
  ) ORDER BY d.created_at DESC), '[]'::jsonb) INTO v_del
  FROM public.ad_agency_delegations d
  JOIN public.agencies a ON a.id = d.agency_id
  WHERE d.client_user_id = v_uid AND d.status = 'pending';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', fi.id,
    'agency_id', fi.agency_id,
    'agency_name', a.name,
    'agency_code', a.agency_code,
    'agency_logo_url', a.logo_url,
    'created_at', fi.created_at,
    'expires_at', fi.expires_at
  ) ORDER BY fi.created_at DESC), '[]'::jsonb) INTO v_fam
  FROM public.agency_invites fi
  JOIN public.agencies a ON a.id = fi.agency_id
  WHERE fi.invited_user_id = v_uid AND fi.status = 'pending'
    AND (fi.expires_at IS NULL OR fi.expires_at > now());

  RETURN jsonb_build_object(
    'success', true,
    'notifications', v_notifs,
    'pending_celebrity_invites', v_celeb,
    'pending_ad_team_invites', v_team,
    'pending_delegations', v_del,
    'pending_family_invites', v_fam
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.list_my_important_invitations(integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_my_important_notifications_read(p_ids bigint[] DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_important_types text[] := ARRAY[
    'ad_celebrity_collab_invite',
    'ad_celebrity_collab_responded',
    'ad_celebrity_terms_updated',
    'ad_team_invite',
    'ad_team_invite_accepted',
    'ad_delegation_invite',
    'ad_client_delegated',
    'ad_creator_application',
    'ad_creator_application_reviewed',
    'digital_seller_request',
    'digital_seller_reviewed',
    'agency_invite',
    'kyc_verified',
    'kyc_rejected',
    'family_request_approved',
    'family_request_rejected',
    'ad_approved',
    'ad_rejected',
    'monetization_unlocked',
    'system_notice'
  ];
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF p_ids IS NOT NULL AND array_length(p_ids, 1) > 0 THEN
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND id = ANY (p_ids);
  ELSE
    UPDATE public.notifications
    SET is_read = true
    WHERE user_id = v_uid
      AND is_read = false
      AND type = ANY (v_important_types);
  END IF;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'marked_count', v_count);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.mark_my_important_notifications_read(bigint[]) TO authenticated;

COMMIT;
