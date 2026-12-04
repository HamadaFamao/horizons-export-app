-- Package 6.0: Your Space (مساحتك)
-- 1. Restaurant quick actions (menu_url, booking_url, directions_url) + Auto-expiring Schedule Events
-- 2. Page Ownership Transfer Invites with 0%-fee Coin settlement & Buyer choice to keep/remove previous designer
-- 3. Exclusive Owner Lifecycle Controls (Pause / Reactivate & Confirm-by-Name Permanent Delete)

-- ---------------------------------------------------------------------------
-- 1. Restaurant / Quick Action columns on business_pages
-- ---------------------------------------------------------------------------
ALTER TABLE public.business_pages
  ADD COLUMN IF NOT EXISTS menu_url text,
  ADD COLUMN IF NOT EXISTS booking_url text,
  ADD COLUMN IF NOT EXISTS directions_url text;

-- Refresh save_business_page to store menu_url, booking_url, directions_url
CREATE OR REPLACE FUNCTION public.save_business_page(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_name text := btrim(COALESCE(p_payload->>'name', ''));
  v_category text := lower(btrim(COALESCE(p_payload->>'category', 'other')));
  v_slug text;
  v_existing public.business_pages%rowtype;
  v_saved public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF char_length(v_name) < 2 OR char_length(v_name) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page_name');
  END IF;
  IF v_category NOT IN ('restaurant_cafe', 'store', 'creative_content', 'services', 'real_estate', 'tech', 'fashion', 'beauty', 'education', 'entertainment', 'other') THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_category');
  END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.business_pages WHERE id = v_id FOR UPDATE;
    IF NOT FOUND OR (
      v_existing.owner_user_id <> v_uid
      AND NOT COALESCE(public.is_admin(v_uid), false)
      AND NOT public.business_page_can_manage(v_id, v_uid, 'edit')
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
    END IF;

    UPDATE public.business_pages SET
      name = v_name,
      category = v_category,
      tagline = NULLIF(btrim(COALESCE(p_payload->>'tagline', '')), ''),
      bio = NULLIF(btrim(COALESCE(p_payload->>'bio', '')), ''),
      logo_url = COALESCE(NULLIF(btrim(COALESCE(p_payload->>'logo_url', '')), ''), logo_url),
      cover_url = COALESCE(NULLIF(btrim(COALESCE(p_payload->>'cover_url', '')), ''), cover_url),
      country_code = NULLIF(upper(left(btrim(COALESCE(p_payload->>'country_code', '')), 2)), ''),
      city = NULLIF(btrim(COALESCE(p_payload->>'city', '')), ''),
      address = NULLIF(btrim(COALESCE(p_payload->>'address', '')), ''),
      working_hours = NULLIF(btrim(COALESCE(p_payload->>'working_hours', '')), ''),
      website_url = NULLIF(btrim(COALESCE(p_payload->>'website_url', '')), ''),
      phone = NULLIF(btrim(COALESCE(p_payload->>'phone', '')), ''),
      email = NULLIF(btrim(COALESCE(p_payload->>'email', '')), ''),
      menu_url = NULLIF(btrim(COALESCE(p_payload->>'menu_url', '')), ''),
      booking_url = NULLIF(btrim(COALESCE(p_payload->>'booking_url', '')), ''),
      directions_url = NULLIF(btrim(COALESCE(p_payload->>'directions_url', '')), ''),
      cta_type = CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE cta_type END,
      cta_label = NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      cta_value = NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), ''),
      updated_at = now()
    WHERE id = v_id
    RETURNING * INTO v_saved;
  ELSE
    v_slug := regexp_replace(lower(COALESCE(NULLIF(btrim(p_payload->>'slug'), ''), v_name)), '[^a-z0-9]+', '-', 'g');
    v_slug := trim(both '-' FROM v_slug);
    IF v_slug = '' OR char_length(v_slug) < 2 THEN
      v_slug := 'biz';
    END IF;
    v_slug := left(v_slug, 40) || '-' || substr(gen_random_uuid()::text, 1, 6);

    INSERT INTO public.business_pages (
      owner_user_id, slug, name, category, tagline, bio, logo_url, cover_url,
      country_code, city, address, working_hours, website_url, phone, email,
      menu_url, booking_url, directions_url,
      cta_type, cta_label, cta_value
    )
    VALUES (
      v_uid,
      v_slug,
      v_name,
      v_category,
      NULLIF(btrim(COALESCE(p_payload->>'tagline', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'bio', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'logo_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'cover_url', '')), ''),
      NULLIF(upper(left(btrim(COALESCE(p_payload->>'country_code', '')), 2)), ''),
      NULLIF(btrim(COALESCE(p_payload->>'city', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'address', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'working_hours', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'website_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'phone', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'email', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'menu_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'booking_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'directions_url', '')), ''),
      CASE WHEN COALESCE(p_payload->>'cta_type', '') IN ('chat', 'website', 'phone', 'email', 'store') THEN p_payload->>'cta_type' ELSE 'chat' END,
      NULLIF(btrim(COALESCE(p_payload->>'cta_label', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'cta_value', '')), '')
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'page', to_jsonb(v_saved));
END;
$$;

-- Restrict paused pages (is_active = false) visibility to owner & admins only
CREATE OR REPLACE FUNCTION public.get_business_page_detail(p_slug_or_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_owner jsonb;
  v_mod public.business_page_moderators%rowtype;
  v_is_owner boolean := false;
  v_viewer_role text := NULL;
  v_is_following boolean := false;
  v_active_verified boolean := false;
  v_can_renew boolean := false;
  v_mods_count integer := 0;
  v_unread_count integer := 0;
  v_visitor_unread_count integer := 0;
  v_can_publish boolean := false;
  v_can_reply boolean := false;
  v_can_analytics boolean := false;
  v_can_edit boolean := false;
  v_can_team boolean := false;
BEGIN
  SELECT * INTO v_page
  FROM public.business_pages bp
  WHERE (bp.slug = p_slug_or_id OR bp.id::text = p_slug_or_id)
    AND (
      bp.is_active = true
      OR bp.owner_user_id = v_uid
      OR COALESCE(public.is_admin(v_uid), false)
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;

  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now()))
  ) INTO v_owner
  FROM public.profiles pr WHERE pr.id = v_page.owner_user_id;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.business_page_followers f
      WHERE f.page_id = v_page.id AND f.user_id = v_uid
    ) INTO v_is_following;

    v_is_owner := (v_uid = v_page.owner_user_id);

    IF v_is_owner THEN
      v_viewer_role := 'owner';
      v_can_publish := true;
      v_can_reply := true;
      v_can_analytics := true;
      v_can_edit := true;
      v_can_team := true;
    ELSE
      SELECT * INTO v_mod
      FROM public.business_page_moderators m
      WHERE m.page_id = v_page.id AND m.user_id = v_uid;

      IF FOUND THEN
        v_viewer_role := v_mod.role;
        v_can_publish := (v_mod.role = 'admin' OR v_mod.can_publish);
        v_can_reply := (v_mod.role = 'admin' OR v_mod.can_reply_messages);
        v_can_analytics := (v_mod.role = 'admin' OR v_mod.can_view_analytics);
        v_can_edit := (v_mod.role = 'admin' OR v_mod.can_edit_page);
        v_can_team := (v_mod.role = 'admin');
      END IF;
    END IF;
  END IF;

  SELECT count(*)::integer INTO v_mods_count
  FROM public.business_page_moderators m
  WHERE m.page_id = v_page.id;

  IF v_can_reply THEN
    SELECT COALESCE(sum(t.unread_by_page), 0)::integer INTO v_unread_count
    FROM public.business_page_threads t
    WHERE t.page_id = v_page.id AND COALESCE(t.is_archived, false) = false;
  ELSIF v_uid IS NOT NULL THEN
    SELECT COALESCE(t.unread_by_visitor, 0)::integer INTO v_visitor_unread_count
    FROM public.business_page_threads t
    WHERE t.page_id = v_page.id
      AND t.visitor_user_id = v_uid
      AND COALESCE(t.is_archived, false) = false
    LIMIT 1;
  END IF;

  v_active_verified := (COALESCE(v_page.is_verified, false) AND (v_page.verified_until IS NULL OR v_page.verified_until > now()));
  v_can_renew := (
    (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NOT NULL)
    OR (NOT v_active_verified AND v_page.verified_until IS NOT NULL)
    OR EXISTS (
      SELECT 1 FROM public.kyc_verification_requests kr
      WHERE kr.business_page_id = v_page.id AND kr.status = 'approved'
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'page', to_jsonb(v_page) || jsonb_build_object(
      'is_verified', v_active_verified,
      'raw_is_verified', COALESCE(v_page.is_verified, false),
      'is_permanent_verification', (COALESCE(v_page.is_verified, false) AND v_page.verified_until IS NULL),
      'can_renew_verification', v_can_renew,
      'owner', v_owner,
      'is_following', v_is_following,
      'is_owner', v_is_owner,
      'is_manager', (v_viewer_role IS NOT NULL),
      'viewer_role', v_viewer_role,
      'viewer_permissions', jsonb_build_object(
        'can_publish', v_can_publish,
        'can_reply_messages', v_can_reply,
        'can_view_analytics', v_can_analytics,
        'can_edit_page', v_can_edit,
        'can_manage_team', v_can_team
      ),
      'moderators_count', v_mods_count,
      'unread_messages_count', v_unread_count,
      'visitor_unread_count', COALESCE(v_visitor_unread_count, 0)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.list_business_pages(
  p_owner_id uuid DEFAULT NULL::uuid,
  p_category text DEFAULT NULL::text,
  p_search text DEFAULT NULL::text,
  p_limit integer DEFAULT 30,
  p_following_only boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(row_json ORDER BY active_verified DESC, followers_count DESC, created_at DESC), '[]'::jsonb)
  FROM (
    SELECT
      (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())) AS active_verified,
      bp.followers_count,
      bp.created_at,
      to_jsonb(bp) || jsonb_build_object(
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
        'raw_is_verified', COALESCE(bp.is_verified, false),
        'owner', jsonb_build_object('id', pr.id, 'profile_id', pr.profile_id, 'name', pr.name, 'avatar_url', pr.avatar_url),
        'is_following', (auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.business_page_followers f WHERE f.page_id = bp.id AND f.user_id = auth.uid())),
        'is_manager', (auth.uid() IS NOT NULL AND public.business_page_can_manage(bp.id, auth.uid(), 'any')),
        'viewer_role', CASE
          WHEN auth.uid() IS NULL THEN NULL
          WHEN bp.owner_user_id = auth.uid() THEN 'owner'
          ELSE (SELECT m.role FROM public.business_page_moderators m WHERE m.page_id = bp.id AND m.user_id = auth.uid() LIMIT 1)
        END
      ) AS row_json
    FROM public.business_pages bp
    JOIN public.profiles pr ON pr.id = bp.owner_user_id
    WHERE (
      bp.is_active = true
      OR (p_owner_id IS NOT NULL AND (bp.owner_user_id = auth.uid() OR COALESCE(public.is_admin(auth.uid()), false)))
    )
      AND (
        p_owner_id IS NULL
        OR bp.owner_user_id = p_owner_id
        OR EXISTS (
          SELECT 1 FROM public.business_page_moderators m
          WHERE m.page_id = bp.id AND m.user_id = p_owner_id AND bp.is_active = true
        )
      )
      AND (p_category IS NULL OR p_category = '' OR p_category = 'all' OR bp.category = p_category)
      AND (
        NOT COALESCE(p_following_only, false)
        OR (
          auth.uid() IS NOT NULL
          AND EXISTS (
            SELECT 1 FROM public.business_page_followers bf
            WHERE bf.page_id = bp.id AND bf.user_id = auth.uid()
          )
        )
      )
      AND (
        p_search IS NULL OR btrim(p_search) = '' OR
        bp.name ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.tagline, '') ILIKE '%' || btrim(p_search) || '%' OR
        COALESCE(bp.city, '') ILIKE '%' || btrim(p_search) || '%'
      )
    ORDER BY active_verified DESC, bp.followers_count DESC, bp.created_at DESC
    LIMIT greatest(1, least(coalesce(p_limit, 30), 100))
  ) q;
$$;

-- ---------------------------------------------------------------------------
-- 2. Auto-expiring Space Schedule Events
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_schedule_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  description text,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  location_note text,
  action_url text,
  image_url text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bp_schedule_events_page_start
  ON public.business_page_schedule_events (page_id, starts_at ASC);

ALTER TABLE public.business_page_schedule_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_schedule_events_select_policy ON public.business_page_schedule_events;
CREATE POLICY bp_schedule_events_select_policy
  ON public.business_page_schedule_events
  FOR SELECT
  USING (
    COALESCE(ends_at, starts_at + interval '3 hours') > now()
    OR (auth.uid() IS NOT NULL AND public.business_page_can_manage(page_id, auth.uid(), 'any'))
  );

CREATE OR REPLACE FUNCTION public.list_business_page_schedule_events(
  p_page_id uuid,
  p_include_past boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_can_manage boolean := false;
  v_rows jsonb;
BEGIN
  IF p_page_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page');
  END IF;

  v_can_manage := (v_uid IS NOT NULL AND public.business_page_can_manage(p_page_id, v_uid, 'any'));

  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(e) || jsonb_build_object(
        'is_expired', (COALESCE(e.ends_at, e.starts_at + interval '3 hours') <= now())
      )
      ORDER BY e.starts_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.business_page_schedule_events e
  WHERE e.page_id = p_page_id
    AND (
      (v_can_manage AND COALESCE(p_include_past, false))
      OR COALESCE(e.ends_at, e.starts_at + interval '3 hours') > now()
    );

  RETURN jsonb_build_object('success', true, 'events', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.upsert_business_page_schedule_event(
  p_page_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event_id uuid := NULLIF(btrim(COALESCE(p_payload->>'id', '')), '')::uuid;
  v_title text := btrim(COALESCE(p_payload->>'title', ''));
  v_starts_raw text := NULLIF(btrim(COALESCE(p_payload->>'starts_at', '')), '');
  v_ends_raw text := NULLIF(btrim(COALESCE(p_payload->>'ends_at', '')), '');
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_saved public.business_page_schedule_events%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_page_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_page');
  END IF;
  IF NOT (
    public.business_page_can_manage(p_page_id, v_uid, 'edit')
    OR public.business_page_can_manage(p_page_id, v_uid, 'publish')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF char_length(v_title) < 2 OR char_length(v_title) > 120 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_event_title');
  END IF;
  IF v_starts_raw IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'starts_at_required');
  END IF;

  v_starts_at := v_starts_raw::timestamptz;
  IF v_ends_raw IS NOT NULL THEN
    v_ends_at := v_ends_raw::timestamptz;
    IF v_ends_at < v_starts_at THEN
      RETURN jsonb_build_object('success', false, 'error', 'invalid_event_range');
    END IF;
  END IF;

  IF v_event_id IS NOT NULL THEN
    UPDATE public.business_page_schedule_events SET
      title = v_title,
      description = NULLIF(btrim(COALESCE(p_payload->>'description', '')), ''),
      starts_at = v_starts_at,
      ends_at = v_ends_at,
      location_note = NULLIF(btrim(COALESCE(p_payload->>'location_note', '')), ''),
      action_url = NULLIF(btrim(COALESCE(p_payload->>'action_url', '')), ''),
      image_url = COALESCE(NULLIF(btrim(COALESCE(p_payload->>'image_url', '')), ''), image_url),
      updated_at = now()
    WHERE id = v_event_id AND page_id = p_page_id
    RETURNING * INTO v_saved;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
    END IF;
  ELSE
    INSERT INTO public.business_page_schedule_events (
      page_id, title, description, starts_at, ends_at, location_note, action_url, image_url, created_by
    )
    VALUES (
      p_page_id,
      v_title,
      NULLIF(btrim(COALESCE(p_payload->>'description', '')), ''),
      v_starts_at,
      v_ends_at,
      NULLIF(btrim(COALESCE(p_payload->>'location_note', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'action_url', '')), ''),
      NULLIF(btrim(COALESCE(p_payload->>'image_url', '')), ''),
      v_uid
    )
    RETURNING * INTO v_saved;
  END IF;

  RETURN jsonb_build_object('success', true, 'event', to_jsonb(v_saved));
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_business_page_schedule_event(p_event_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT page_id INTO v_page_id
  FROM public.business_page_schedule_events
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'event_not_found');
  END IF;

  IF NOT (
    public.business_page_can_manage(v_page_id, v_uid, 'edit')
    OR public.business_page_can_manage(v_page_id, v_uid, 'publish')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;

  DELETE FROM public.business_page_schedule_events WHERE id = p_event_id;
  RETURN jsonb_build_object('success', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Ownership Transfer Invites (0% Platform Fee + Buyer Choice for Mod Role)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_page_ownership_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.business_pages(id) ON DELETE CASCADE,
  from_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  price_coins integer NOT NULL DEFAULT 0 CHECK (price_coins >= 0 AND price_coins <= 50000000),
  note text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  keep_previous_owner_as_mod boolean,
  previous_owner_role text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bp_transfer_one_pending_per_page
  ON public.business_page_ownership_transfers (page_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_bp_transfer_to_user
  ON public.business_page_ownership_transfers (to_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bp_transfer_from_user
  ON public.business_page_ownership_transfers (from_user_id, status, created_at DESC);

ALTER TABLE public.business_page_ownership_transfers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bp_transfers_select_policy ON public.business_page_ownership_transfers;
CREATE POLICY bp_transfers_select_policy
  ON public.business_page_ownership_transfers
  FOR SELECT
  TO authenticated
  USING (
    from_user_id = auth.uid()
    OR to_user_id = auth.uid()
    OR COALESCE(public.is_admin(auth.uid()), false)
  );

CREATE OR REPLACE FUNCTION public.create_business_page_transfer_invite(
  p_page_id uuid,
  p_to_user_id uuid,
  p_price_coins integer DEFAULT 0,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
  v_recipient record;
  v_price integer := COALESCE(p_price_coins, 0);
  v_note text := NULLIF(left(btrim(COALESCE(p_note, '')), 300), '');
  v_sender_name text;
  v_transfer public.business_page_ownership_transfers%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF p_page_id IS NULL OR p_to_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_arguments');
  END IF;
  IF v_price < 0 OR v_price > 50000000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_price_coins');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;
  IF v_page.owner_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_only');
  END IF;
  IF p_to_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'cannot_transfer_to_self');
  END IF;

  SELECT id, profile_id, name, COALESCE(is_blocked, false) AS is_blocked
  INTO v_recipient
  FROM public.profiles
  WHERE id = p_to_user_id;

  IF NOT FOUND OR v_recipient.is_blocked THEN
    RETURN jsonb_build_object('success', false, 'error', 'recipient_not_found');
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET status = 'expired', responded_at = now()
  WHERE page_id = p_page_id AND status = 'pending' AND expires_at <= now();

  IF EXISTS (
    SELECT 1 FROM public.business_page_ownership_transfers
    WHERE page_id = p_page_id AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'pending_transfer_already_exists');
  END IF;

  INSERT INTO public.business_page_ownership_transfers (
    page_id, from_user_id, to_user_id, price_coins, note
  )
  VALUES (
    p_page_id, v_uid, p_to_user_id, v_price, v_note
  )
  RETURNING * INTO v_transfer;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'Owner') INTO v_sender_name
  FROM public.profiles WHERE id = v_uid;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    p_to_user_id,
    'system_notice',
    'business_page_transfer',
    'Ownership Transfer Invite: ' || v_page.name,
    v_sender_name || ' invited you to take ownership of "' || v_page.name || '" for ' ||
      CASE WHEN v_price = 0 THEN '0 Coins (Free)' ELSE v_price::text || ' Famo Coins' END ||
      '. Open Your Space (/business) to review and accept or decline.'
  );

  RETURN jsonb_build_object('success', true, 'transfer', to_jsonb(v_transfer));
END;
$$;

CREATE OR REPLACE FUNCTION public.list_my_business_page_transfers(p_page_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET status = 'expired', responded_at = now()
  WHERE status = 'pending'
    AND expires_at <= now()
    AND (from_user_id = v_uid OR to_user_id = v_uid);

  SELECT COALESCE(
    jsonb_agg(
      to_jsonb(t) || jsonb_build_object(
        'page', jsonb_build_object(
          'id', bp.id,
          'slug', bp.slug,
          'name', bp.name,
          'logo_url', bp.logo_url,
          'category', bp.category,
          'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now()))
        ),
        'from_profile', jsonb_build_object(
          'id', fp.id,
          'profile_id', fp.profile_id,
          'name', fp.name,
          'avatar_url', fp.avatar_url
        ),
        'to_profile', jsonb_build_object(
          'id', tp.id,
          'profile_id', tp.profile_id,
          'name', tp.name,
          'avatar_url', tp.avatar_url
        )
      )
      ORDER BY CASE WHEN t.status = 'pending' THEN 0 ELSE 1 END, t.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_rows
  FROM public.business_page_ownership_transfers t
  JOIN public.business_pages bp ON bp.id = t.page_id
  JOIN public.profiles fp ON fp.id = t.from_user_id
  JOIN public.profiles tp ON tp.id = t.to_user_id
  WHERE (t.from_user_id = v_uid OR t.to_user_id = v_uid)
    AND (p_page_id IS NULL OR t.page_id = p_page_id);

  RETURN jsonb_build_object('success', true, 'transfers', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_business_page_transfer_invite(p_transfer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tr public.business_page_ownership_transfers%rowtype;
  v_page_name text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_tr
  FROM public.business_page_ownership_transfers
  WHERE id = p_transfer_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_found');
  END IF;
  IF v_tr.from_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_tr.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_pending');
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET status = 'cancelled', responded_at = now()
  WHERE id = p_transfer_id;

  SELECT name INTO v_page_name FROM public.business_pages WHERE id = v_tr.page_id;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_tr.to_user_id,
    'system_notice',
    'business_page_transfer',
    'Transfer Invite Cancelled',
    'The ownership transfer invite for "' || COALESCE(v_page_name, 'Space') || '" was cancelled by the sender.'
  );

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.decline_business_page_transfer_invite(p_transfer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tr public.business_page_ownership_transfers%rowtype;
  v_page_name text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_tr
  FROM public.business_page_ownership_transfers
  WHERE id = p_transfer_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_found');
  END IF;
  IF v_tr.to_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_tr.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_pending');
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET status = 'declined', responded_at = now()
  WHERE id = p_transfer_id;

  SELECT name INTO v_page_name FROM public.business_pages WHERE id = v_tr.page_id;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_tr.from_user_id,
    'system_notice',
    'business_page_transfer',
    'Transfer Invite Declined',
    'The ownership transfer invite for "' || COALESCE(v_page_name, 'Space') || '" was declined.'
  );

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_business_page_transfer_invite(
  p_transfer_id uuid,
  p_keep_previous_owner boolean DEFAULT false,
  p_mod_role text DEFAULT 'editor',
  p_can_publish boolean DEFAULT true,
  p_can_reply_messages boolean DEFAULT true,
  p_can_view_analytics boolean DEFAULT true,
  p_can_edit_page boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, famo_private, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tr public.business_page_ownership_transfers%rowtype;
  v_page public.business_pages%rowtype;
  v_buyer_wallet public.wallets%rowtype;
  v_role text := lower(btrim(COALESCE(p_mod_role, 'editor')));
  v_buyer_name text;
  v_coins_after integer := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  IF v_role NOT IN ('admin', 'editor', 'moderator') THEN
    v_role := 'editor';
  END IF;

  SELECT * INTO v_tr
  FROM public.business_page_ownership_transfers
  WHERE id = p_transfer_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_found');
  END IF;
  IF v_tr.to_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authorized');
  END IF;
  IF v_tr.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'transfer_not_pending');
  END IF;
  IF v_tr.expires_at <= now() THEN
    UPDATE public.business_page_ownership_transfers
    SET status = 'expired', responded_at = now()
    WHERE id = p_transfer_id;
    RETURN jsonb_build_object('success', false, 'error', 'transfer_expired');
  END IF;

  SELECT * INTO v_page
  FROM public.business_pages
  WHERE id = v_tr.page_id FOR UPDATE;

  IF NOT FOUND OR v_page.owner_user_id <> v_tr.from_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'page_owner_changed');
  END IF;

  IF v_tr.price_coins > 0 THEN
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_uid, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;
    INSERT INTO public.wallets (user_id, coins, gems, level, xp) VALUES (v_tr.from_user_id, 0, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING;

    -- Deterministic lock ordering prevents deadlocks
    IF v_uid < v_tr.from_user_id THEN
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
      PERFORM 1 FROM public.wallets WHERE user_id = v_tr.from_user_id FOR UPDATE;
    ELSE
      PERFORM 1 FROM public.wallets WHERE user_id = v_tr.from_user_id FOR UPDATE;
      SELECT * INTO v_buyer_wallet FROM public.wallets WHERE user_id = v_uid FOR UPDATE;
    END IF;

    IF COALESCE(v_buyer_wallet.coins, 0) < v_tr.price_coins THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'insufficient_coins',
        'required_coins', v_tr.price_coins,
        'current_coins', COALESCE(v_buyer_wallet.coins, 0)
      );
    END IF;

    UPDATE public.wallets
    SET coins = coins - v_tr.price_coins, updated_at = now()
    WHERE user_id = v_uid;

    UPDATE public.wallets
    SET coins = coins + v_tr.price_coins, updated_at = now()
    WHERE user_id = v_tr.from_user_id;

    v_coins_after := COALESCE(v_buyer_wallet.coins, 0) - v_tr.price_coins;

    INSERT INTO public.wallet_events (user_id, event_type, coins_delta, gems_delta, description, meta)
    VALUES
      (
        v_uid,
        'space_transfer_paid',
        -v_tr.price_coins,
        0,
        'Paid ' || v_tr.price_coins::text || ' Coins for Space ownership: ' || v_page.name,
        jsonb_build_object('page_id', v_page.id, 'page_name', v_page.name, 'seller_id', v_tr.from_user_id, 'transfer_id', v_tr.id, 'platform_fee_coins', 0)
      ),
      (
        v_tr.from_user_id,
        'space_transfer_received',
        v_tr.price_coins,
        0,
        'Received ' || v_tr.price_coins::text || ' Coins (100% net) from Space transfer: ' || v_page.name,
        jsonb_build_object('page_id', v_page.id, 'page_name', v_page.name, 'buyer_id', v_uid, 'transfer_id', v_tr.id, 'platform_fee_coins', 0)
      );
  END IF;

  -- Transfer ownership
  UPDATE public.business_pages
  SET owner_user_id = v_uid, updated_at = now()
  WHERE id = v_page.id;

  -- Clean new owner out of moderators if they were on the team previously
  DELETE FROM public.business_page_moderators
  WHERE page_id = v_page.id AND user_id = v_uid;

  -- Buyer chooses whether previous designer stays as moderator with chosen permissions or leaves completely
  IF COALESCE(p_keep_previous_owner, false) THEN
    INSERT INTO public.business_page_moderators (
      page_id, user_id, role, can_publish, can_reply_messages, can_view_analytics, can_edit_page, added_by
    )
    VALUES (
      v_page.id,
      v_tr.from_user_id,
      v_role,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_publish, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_reply_messages, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_view_analytics, true) END,
      CASE WHEN v_role = 'admin' THEN true ELSE COALESCE(p_can_edit_page, true) END,
      v_uid
    )
    ON CONFLICT (page_id, user_id) DO UPDATE SET
      role = EXCLUDED.role,
      can_publish = EXCLUDED.can_publish,
      can_reply_messages = EXCLUDED.can_reply_messages,
      can_view_analytics = EXCLUDED.can_view_analytics,
      can_edit_page = EXCLUDED.can_edit_page,
      added_by = v_uid,
      updated_at = now();
  ELSE
    DELETE FROM public.business_page_moderators
    WHERE page_id = v_page.id AND user_id = v_tr.from_user_id;
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET
    status = 'accepted',
    keep_previous_owner_as_mod = COALESCE(p_keep_previous_owner, false),
    previous_owner_role = CASE WHEN COALESCE(p_keep_previous_owner, false) THEN v_role ELSE NULL END,
    responded_at = now()
  WHERE id = p_transfer_id;

  SELECT COALESCE(NULLIF(btrim(name), ''), 'New Owner') INTO v_buyer_name
  FROM public.profiles WHERE id = v_uid;

  PERFORM famo_private.send_official_system_notification(
    v_uid,
    v_tr.from_user_id,
    'system_notice',
    'business_page_transfer',
    'Ownership Transferred: ' || v_page.name,
    v_buyer_name || ' accepted ownership of "' || v_page.name || '"' ||
      CASE WHEN v_tr.price_coins > 0 THEN ' and ' || v_tr.price_coins::text || ' Famo Coins have been credited to your wallet (0% fee).' ELSE '.' END
  );

  RETURN jsonb_build_object(
    'success', true,
    'page_id', v_page.id,
    'page_slug', v_page.slug,
    'coins_paid', v_tr.price_coins,
    'coins_after', v_coins_after
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. Exclusive Owner Lifecycle RPCs (Pause/Reactivate & Confirm-by-Name Delete)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.owner_set_business_page_active(
  p_page_id uuid,
  p_is_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;
  IF v_page.owner_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_only');
  END IF;

  UPDATE public.business_pages
  SET is_active = COALESCE(p_is_active, true), updated_at = now()
  WHERE id = p_page_id;

  RETURN jsonb_build_object('success', true, 'is_active', COALESCE(p_is_active, true));
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_delete_business_page(
  p_page_id uuid,
  p_confirm_name text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_page public.business_pages%rowtype;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;

  SELECT * INTO v_page FROM public.business_pages WHERE id = p_page_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'business_page_not_found');
  END IF;
  IF v_page.owner_user_id <> v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'owner_only');
  END IF;
  IF lower(btrim(COALESCE(p_confirm_name, ''))) <> lower(btrim(v_page.name)) THEN
    RETURN jsonb_build_object('success', false, 'error', 'confirmation_name_mismatch');
  END IF;

  UPDATE public.business_page_ownership_transfers
  SET status = 'expired', responded_at = now()
  WHERE page_id = p_page_id AND status = 'pending' AND expires_at <= now();

  IF EXISTS (
    SELECT 1 FROM public.business_page_ownership_transfers
    WHERE page_id = p_page_id AND status = 'pending'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'pending_transfer_exists');
  END IF;

  -- Remove posts published specifically under this Space so they do not detach onto the personal profile
  DELETE FROM public.posts WHERE business_page_id = p_page_id;

  DELETE FROM public.business_pages WHERE id = p_page_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_business_page_schedule_events(uuid, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_business_page_schedule_event(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_business_page_schedule_event(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_business_page_transfer_invite(uuid, uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_business_page_transfers(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_business_page_transfer_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decline_business_page_transfer_invite(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_business_page_transfer_invite(uuid, boolean, text, boolean, boolean, boolean, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_set_business_page_active(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.owner_delete_business_page(uuid, text) TO authenticated;
