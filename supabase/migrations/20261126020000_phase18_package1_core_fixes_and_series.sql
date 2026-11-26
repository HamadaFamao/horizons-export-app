-- Phase 18 (Package 1): Core Fixes, Post Series, Live Social Circle & Creator Fairness
-- Addresses FAMO-000002, FAMO-000005, FAMO-000010, FAMO-000012, FAMO-000014, FAMO-000015 (6d), FAMO-000016, FAMO-000017.

-- ---------------------------------------------------------------------------
-- 1. FAMO-000012: Backfill missing wallets & ensure Level >= 1 for all accounts
-- ---------------------------------------------------------------------------

INSERT INTO public.wallets (user_id, coins, gems, level, xp)
SELECT p.id, 0, 0, 1, 0
FROM public.profiles p
WHERE NOT EXISTS (
  SELECT 1 FROM public.wallets w WHERE w.user_id = p.id
)
ON CONFLICT (user_id) DO NOTHING;

UPDATE public.wallets
SET level = 1,
    xp = COALESCE(xp, 0),
    updated_at = now()
WHERE level IS NULL OR level <= 0;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (
    id,
    created_at,
    updated_at,
    is_blocked,
    is_agent
  )
  VALUES (
    new.id,
    now(),
    now(),
    false,
    false
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.wallets (
    user_id,
    coins,
    gems,
    level,
    xp
  )
  VALUES (
    new.id,
    0,
    0,
    1,
    0
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$function$;

CREATE OR REPLACE VIEW public.v_user_profile_public AS
SELECT p.id,
  p.profile_id,
  p.name,
  p.gender,
  p.age,
  p."from",
  p.bio,
  p.interests,
  p.plan,
  COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now()) AS verified,
  p.last_seen,
  p.avatar_url,
  p.occupation,
  p.lookingfor,
  p.living_in,
  p.country,
  p.marital_status,
  p.from_country_code,
  p.living_in_country_code,
  p.living_in_code,
  p.from_code,
  p.marital,
  p.is_active_at,
  p.vip_number,
  p.is_vip,
  p.vip_until,
  p.last_seen_at,
  COALESCE(NULLIF(w.level, 0), 1) AS level,
  COALESCE(w.xp, 0) AS xp,
  CASE
    WHEN p.staff_role = ANY (ARRAY['manager'::text, 'admin'::text, 'moderator'::text]) THEN p.staff_role
    WHEN p.isadmin THEN 'admin'::text
    ELSE NULL::text
  END AS public_badge,
  CASE
    WHEN p.staff_role = ANY (ARRAY['manager'::text, 'admin'::text]) THEN p.staff_role
    WHEN p.staff_role IS NOT NULL THEN 'moderator'::text
    ELSE NULL::text
  END AS room_badge,
  p.verified_until
FROM public.profiles p
LEFT JOIN public.wallets w ON w.user_id = p.id
WHERE famo_private.quality_can_read_profile(p.id);

CREATE OR REPLACE VIEW public.v_user_profile_with_wallet AS
SELECT p.id,
  p.profile_id,
  p.name,
  p.gender,
  p.age,
  p."from",
  p.bio,
  p.interests,
  p.plan,
  COALESCE(p.verified, false) AND (p.verified_until IS NULL OR p.verified_until > now()) AS verified,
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
  COALESCE(w.coins, 0) AS coins,
  COALESCE(w.gems, 0) AS gems,
  COALESCE(NULLIF(w.level, 0), 1) AS level,
  COALESCE(w.xp, 0) AS xp,
  p.admin_role,
  p.do_not_disturb,
  p.last_read_agency_at,
  p.verified_until
FROM public.profiles p
LEFT JOIN public.wallets w ON w.user_id = p.id
WHERE p.id = auth.uid() AND famo_private.quality_can_read_profile(p.id);

CREATE OR REPLACE FUNCTION famo_private.p4_author_json(p_uid uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', pr.id,
    'profile_id', pr.profile_id,
    'name', pr.name,
    'avatar_url', pr.avatar_url,
    'verified', (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())),
    'verified_until', pr.verified_until,
    'is_vip', (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())),
    'is_business', COALESCE((pr.settings->>'is_business') IN ('true','t','1'), false),
    'can_receive_post_gifts', public.can_user_receive_post_gifts(pr.id),
    'level', COALESCE(NULLIF(w.level, 0), 1),
    'xp', COALESCE(w.xp, 0)
  )
  FROM public.profiles pr
  LEFT JOIN public.wallets w ON w.user_id = pr.id
  WHERE pr.id = p_uid;
$function$;

-- ---------------------------------------------------------------------------
-- 2. FAMO-000016: Return authoritative view_count from view RPCs + batch helper
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.increment_post_view_with_cooldown(p_post_id bigint, p_user_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_hours_since_last_view numeric;
  v_owner uuid;
  v_view_count integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT famo_private.shared_post_visible(p_post_id) OR p_user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'post_access_denied' USING ERRCODE = '42501';
  END IF;

  SELECT p.user_id, COALESCE(p.view_count, 0)
  INTO v_owner, v_view_count
  FROM public.posts p
  WHERE p.id = p_post_id;

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'post_not_found');
  END IF;

  IF v_owner IS NOT DISTINCT FROM p_user_id THEN
    RETURN json_build_object(
      'success', true,
      'incremented', false,
      'view_count', v_view_count,
      'message', 'Own post view ignored'
    );
  END IF;

  IF EXISTS (SELECT 1 FROM public.post_views pv WHERE pv.post_id = p_post_id AND pv.user_id = p_user_id) THEN
    SELECT EXTRACT(EPOCH FROM (now() - pv.last_viewed_at)) / 3600.0
    INTO v_hours_since_last_view
    FROM public.post_views pv
    WHERE pv.post_id = p_post_id AND pv.user_id = p_user_id;

    IF v_hours_since_last_view >= 6 THEN
      UPDATE public.post_views
      SET last_viewed_at = now(), view_count = view_count + 1
      WHERE post_id = p_post_id AND user_id = p_user_id;

      UPDATE public.posts
      SET view_count = COALESCE(view_count, 0) + 1
      WHERE id = p_post_id
      RETURNING view_count INTO v_view_count;

      RETURN json_build_object(
        'success', true,
        'incremented', true,
        'view_count', COALESCE(v_view_count, 0),
        'message', 'View counted after 6+ hours'
      );
    ELSE
      RETURN json_build_object(
        'success', true,
        'incremented', false,
        'view_count', COALESCE(v_view_count, 0),
        'message', 'Less than 6 hours - view not counted'
      );
    END IF;
  ELSE
    INSERT INTO public.post_views (post_id, user_id, view_count)
    VALUES (p_post_id, p_user_id, 1);

    UPDATE public.posts
    SET view_count = COALESCE(view_count, 0) + 1
    WHERE id = p_post_id
    RETURNING view_count INTO v_view_count;

    RETURN json_build_object(
      'success', true,
      'incremented', true,
      'view_count', COALESCE(v_view_count, 0),
      'message', 'First view counted'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object('success', false, 'error', SQLERRM);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_post_view_progress(
  p_post_id bigint,
  p_watch_ms integer,
  p_duration_ms integer,
  p_completed boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_watch integer := greatest(0, least(coalesce(p_watch_ms, 0), 21600000));
  v_dur integer := greatest(0, least(coalesce(p_duration_ms, 0), 21600000));
  v_ratio numeric;
  v_completed boolean;
  v_row public.post_views;
  v_counted boolean := false;
  v_view_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'not_authenticated');
  END IF;
  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available');
  END IF;

  SELECT COALESCE(p.view_count, 0) INTO v_view_count FROM public.posts p WHERE p.id = p_post_id;

  IF EXISTS (SELECT 1 FROM public.posts p WHERE p.id = p_post_id AND p.user_id = v_uid) THEN
    RETURN jsonb_build_object('success', true, 'counted', false, 'reason', 'own_post', 'view_count', v_view_count);
  END IF;

  IF (SELECT count(*) FROM public.post_views pv WHERE pv.user_id = v_uid AND pv.last_viewed_at > now() - interval '1 minute') >= 90 THEN
    RETURN jsonb_build_object('success', false, 'error', 'rate_limited', 'view_count', v_view_count);
  END IF;

  v_ratio := CASE WHEN v_dur > 0 THEN least(1::numeric, v_watch::numeric / v_dur) ELSE 0 END;
  v_completed := coalesce(p_completed, false) AND v_ratio >= 0.8;

  PERFORM pg_advisory_xact_lock(hashtextextended(v_uid::text || ':view:' || p_post_id::text, 0));
  SELECT * INTO v_row FROM public.post_views pv WHERE pv.post_id = p_post_id AND pv.user_id = v_uid FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.post_views (post_id, user_id, view_count, watch_ms, duration_ms, completion_ratio, completed)
    VALUES (p_post_id, v_uid, 1, v_watch, v_dur, v_ratio, v_completed);
    UPDATE public.posts SET view_count = coalesce(view_count, 0) + 1 WHERE id = p_post_id RETURNING view_count INTO v_view_count;
    v_counted := true;
  ELSE
    IF v_row.last_viewed_at <= now() - interval '6 hours' THEN
      v_counted := true;
      UPDATE public.posts SET view_count = coalesce(view_count, 0) + 1 WHERE id = p_post_id RETURNING view_count INTO v_view_count;
    END IF;
    UPDATE public.post_views
    SET last_viewed_at = now(),
        view_count = view_count + (CASE WHEN v_counted THEN 1 ELSE 0 END),
        watch_ms = greatest(watch_ms, v_watch),
        duration_ms = greatest(duration_ms, v_dur),
        completion_ratio = greatest(completion_ratio, v_ratio),
        completed = completed OR v_completed
    WHERE id = v_row.id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'counted', v_counted,
    'completion_ratio', v_ratio,
    'view_count', COALESCE(v_view_count, 0)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_posts_view_counts(p_post_ids bigint[])
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(
    jsonb_object_agg(p.id::text, COALESCE(p.view_count, 0)),
    '{}'::jsonb
  )
  FROM public.posts p
  WHERE p.id = ANY((COALESCE(p_post_ids, ARRAY[]::bigint[]))[1:100])
    AND p.is_active = true
    AND famo_private.p4_post_accessible(p.id, auth.uid(), false);
$function$;

REVOKE ALL ON FUNCTION public.get_posts_view_counts(bigint[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_posts_view_counts(bigint[]) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. FAMO-000017: Public Post Likers list RPC (bypasses self-only RLS cleanly)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_post_likers(
  p_post_id bigint,
  p_limit integer DEFAULT 40,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(COALESCE(p_limit, 40), 1), 100);
  v_off integer := greatest(COALESCE(p_offset, 0), 0);
  v_total integer := 0;
  v_likers jsonb := '[]'::jsonb;
BEGIN
  IF p_post_id IS NULL OR p_post_id <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_post_id', 'likers', '[]'::jsonb, 'total_count', 0);
  END IF;

  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, famo_private.p4_is_staff()) THEN
    RETURN jsonb_build_object('success', false, 'error', 'post_not_available', 'likers', '[]'::jsonb, 'total_count', 0);
  END IF;

  SELECT count(*)::integer
  INTO v_total
  FROM public.post_likes pl
  JOIN public.profiles pr ON pr.id = pl.user_id
  WHERE pl.post_id = p_post_id
    AND COALESCE(pr.is_blocked, false) = false
    AND (
      v_uid IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
    );

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'user_id', rows.user_id,
      'profile_id', rows.profile_id,
      'name', rows.name,
      'avatar_url', rows.avatar_url,
      'verified', rows.verified,
      'is_vip', rows.is_vip,
      'vip_tier', rows.vip_tier,
      'level', rows.level,
      'xp', rows.xp,
      'liked_at', rows.liked_at
    ) ORDER BY rows.liked_at DESC
  ), '[]'::jsonb)
  INTO v_likers
  FROM (
    SELECT
      pr.id AS user_id,
      pr.profile_id,
      COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || COALESCE(pr.profile_id::text, '0')) AS name,
      pr.avatar_url,
      (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())) AS verified,
      (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS is_vip,
      famo_private.resolve_active_vip_tier(pr.id) AS vip_tier,
      COALESCE(NULLIF(w.level, 0), 1) AS level,
      COALESCE(w.xp, 0) AS xp,
      pl.created_at AS liked_at
    FROM public.post_likes pl
    JOIN public.profiles pr ON pr.id = pl.user_id
    LEFT JOIN public.wallets w ON w.user_id = pr.id
    WHERE pl.post_id = p_post_id
      AND COALESCE(pr.is_blocked, false) = false
      AND (
        v_uid IS NULL OR NOT EXISTS (
          SELECT 1 FROM public.blocks b
          WHERE (b.blocker = v_uid AND b.blocked = pr.id)
             OR (b.blocker = pr.id AND b.blocked = v_uid)
        )
      )
    ORDER BY pl.created_at DESC
    LIMIT v_lim OFFSET v_off
  ) rows;

  RETURN jsonb_build_object(
    'success', true,
    'post_id', p_post_id,
    'total_count', v_total,
    'likers', v_likers
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_post_likers(bigint, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_post_likers(bigint, integer, integer) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. FAMO-000014: Connected Post / Video Series Schema + Ordered Episodes RPCs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.post_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  description text CHECK (description IS NULL OR char_length(description) <= 600),
  cover_url text,
  is_public boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_series_owner_idx
  ON public.post_series (owner_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.post_series_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  series_id uuid NOT NULL REFERENCES public.post_series(id) ON DELETE CASCADE,
  post_id bigint NOT NULL UNIQUE REFERENCES public.posts(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 1 CHECK (position >= 1),
  added_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_series_items_series_pos_idx
  ON public.post_series_items (series_id, position ASC, added_at ASC);

ALTER TABLE public.post_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_series_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "post_series_read" ON public.post_series;
CREATE POLICY "post_series_read"
  ON public.post_series FOR SELECT
  TO anon, authenticated
  USING (is_public = true OR owner_user_id = auth.uid());

DROP POLICY IF EXISTS "post_series_owner_write" ON public.post_series;
CREATE POLICY "post_series_owner_write"
  ON public.post_series FOR ALL
  TO authenticated
  USING (owner_user_id = auth.uid())
  WITH CHECK (owner_user_id = auth.uid());

DROP POLICY IF EXISTS "post_series_items_read" ON public.post_series_items;
CREATE POLICY "post_series_items_read"
  ON public.post_series_items FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.post_series s
      WHERE s.id = post_series_items.series_id
        AND (s.is_public = true OR s.owner_user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "post_series_items_owner_write" ON public.post_series_items;
CREATE POLICY "post_series_items_owner_write"
  ON public.post_series_items FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.post_series s
      WHERE s.id = post_series_items.series_id
        AND s.owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.post_series s
      WHERE s.id = post_series_items.series_id
        AND s.owner_user_id = auth.uid()
    )
  );

CREATE OR REPLACE FUNCTION public.get_series_detail(p_series_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_series public.post_series%ROWTYPE;
  v_owner record;
  v_items jsonb := '[]'::jsonb;
BEGIN
  IF p_series_id IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT * INTO v_series FROM public.post_series WHERE id = p_series_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF NOT v_series.is_public AND v_series.owner_user_id IS DISTINCT FROM v_uid THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT pr.id, pr.profile_id, COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || pr.profile_id::text) AS name, pr.avatar_url
  INTO v_owner
  FROM public.profiles pr
  WHERE pr.id = v_series.owner_user_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'post_id', p.id,
      'position', row_number_pos,
      'type', p.type,
      'content_kind', p.content_kind,
      'caption', left(COALESCE(p.caption, ''), 140),
      'thumbnail_url', p.thumbnail_url,
      'media_url', p.media_url,
      'duration_seconds', p.duration_seconds,
      'view_count', COALESCE(p.view_count, 0),
      'created_at', p.created_at
    ) ORDER BY row_number_pos ASC
  ), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT
      p.*,
      row_number() OVER (ORDER BY psi.position ASC, psi.added_at ASC, psi.id ASC)::integer AS row_number_pos
    FROM public.post_series_items psi
    JOIN public.posts p ON p.id = psi.post_id
    WHERE psi.series_id = v_series.id
      AND p.is_active = true
      AND famo_private.p4_post_accessible(p.id, v_uid, famo_private.p4_is_staff())
  ) p;

  RETURN jsonb_build_object(
    'found', true,
    'series', jsonb_build_object(
      'id', v_series.id,
      'owner_user_id', v_series.owner_user_id,
      'owner_name', v_owner.name,
      'owner_profile_id', v_owner.profile_id,
      'owner_avatar_url', v_owner.avatar_url,
      'title', v_series.title,
      'description', v_series.description,
      'cover_url', v_series.cover_url,
      'is_public', v_series.is_public,
      'total_items', jsonb_array_length(v_items),
      'created_at', v_series.created_at,
      'updated_at', v_series.updated_at,
      'items', v_items
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_series_detail(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_series_detail(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_post_series_context(p_post_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_series_id uuid;
  v_detail jsonb;
  v_items jsonb;
  v_curr_pos integer := 0;
  v_prev_id bigint := NULL;
  v_next_id bigint := NULL;
  v_idx integer := 0;
  v_elem jsonb;
  v_len integer;
BEGIN
  IF p_post_id IS NULL OR p_post_id <= 0 THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  IF NOT famo_private.p4_post_accessible(p_post_id, v_uid, famo_private.p4_is_staff()) THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  SELECT psi.series_id INTO v_series_id
  FROM public.post_series_items psi
  WHERE psi.post_id = p_post_id
  LIMIT 1;

  IF v_series_id IS NULL THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  v_detail := public.get_series_detail(v_series_id);
  IF NOT COALESCE((v_detail->>'found')::boolean, false) THEN
    RETURN jsonb_build_object('found', false);
  END IF;

  v_items := COALESCE(v_detail->'series'->'items', '[]'::jsonb);
  v_len := jsonb_array_length(v_items);

  FOR v_idx IN 0..(v_len - 1) LOOP
    v_elem := v_items->v_idx;
    IF (v_elem->>'post_id')::bigint = p_post_id THEN
      v_curr_pos := (v_elem->>'position')::integer;
      IF v_idx > 0 THEN
        v_prev_id := ((v_items->(v_idx - 1))->>'post_id')::bigint;
      END IF;
      IF v_idx + 1 < v_len THEN
        v_next_id := ((v_items->(v_idx + 1))->>'post_id')::bigint;
      END IF;
      EXIT;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'found', (v_curr_pos > 0),
    'series', (v_detail->'series') || jsonb_build_object(
      'current_post_id', p_post_id,
      'current_position', v_curr_pos,
      'prev_post_id', v_prev_id,
      'next_post_id', v_next_id
    )
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_post_series_context(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_post_series_context(bigint) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.manage_post_series(
  p_op text,
  p_input jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_op text := btrim(COALESCE(p_op, 'list_mine'));
  v_series public.post_series%ROWTYPE;
  v_series_id uuid;
  v_post_id bigint;
  v_title text;
  v_desc text;
  v_is_public boolean;
  v_pos integer;
  v_max_pos integer;
  v_post_ids bigint[];
  v_list jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'authentication_required' USING ERRCODE = '42501';
  END IF;

  IF v_op = 'list_mine' THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'description', s.description,
        'cover_url', s.cover_url,
        'is_public', s.is_public,
        'updated_at', s.updated_at,
        'items_count', (SELECT count(*)::integer FROM public.post_series_items psi JOIN public.posts p ON p.id = psi.post_id WHERE psi.series_id = s.id AND p.is_active = true),
        'items', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'post_id', psi.post_id,
              'position', psi.position,
              'type', p.type,
              'content_kind', p.content_kind,
              'caption', left(COALESCE(p.caption, ''), 120),
              'thumbnail_url', p.thumbnail_url
            ) ORDER BY psi.position ASC, psi.added_at ASC
          )
          FROM public.post_series_items psi
          JOIN public.posts p ON p.id = psi.post_id
          WHERE psi.series_id = s.id AND p.is_active = true
        ), '[]'::jsonb)
      ) ORDER BY s.updated_at DESC
    ), '[]'::jsonb)
    INTO v_list
    FROM public.post_series s
    WHERE s.owner_user_id = v_uid;

    RETURN jsonb_build_object('success', true, 'series', v_list);

  ELSIF v_op = 'create' THEN
    v_title := left(btrim(COALESCE(p_input->>'title', '')), 120);
    IF char_length(v_title) < 2 THEN
      RAISE EXCEPTION 'series_title_too_short' USING ERRCODE = '22023';
    END IF;
    v_desc := NULLIF(left(btrim(COALESCE(p_input->>'description', '')), 600), '');
    v_is_public := COALESCE((p_input->>'is_public')::boolean, true);

    INSERT INTO public.post_series (owner_user_id, title, description, is_public)
    VALUES (v_uid, v_title, v_desc, v_is_public)
    RETURNING * INTO v_series;

    IF NULLIF(COALESCE(p_input->>'post_id', ''), '') IS NOT NULL THEN
      v_post_id := (p_input->>'post_id')::bigint;
      PERFORM public.manage_post_series('add_post', jsonb_build_object('series_id', v_series.id, 'post_id', v_post_id));
    END IF;

    RETURN jsonb_build_object('success', true, 'series', to_jsonb(v_series));

  ELSIF v_op = 'update' THEN
    v_series_id := (p_input->>'series_id')::uuid;
    SELECT * INTO v_series FROM public.post_series WHERE id = v_series_id AND owner_user_id = v_uid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'series_not_found' USING ERRCODE = 'P0002';
    END IF;

    v_title := COALESCE(NULLIF(left(btrim(COALESCE(p_input->>'title', '')), 120), ''), v_series.title);
    IF char_length(v_title) < 2 THEN
      RAISE EXCEPTION 'series_title_too_short' USING ERRCODE = '22023';
    END IF;

    UPDATE public.post_series
    SET title = v_title,
        description = CASE WHEN p_input ? 'description' THEN NULLIF(left(btrim(COALESCE(p_input->>'description', '')), 600), '') ELSE description END,
        is_public = COALESCE((p_input->>'is_public')::boolean, is_public),
        updated_at = now()
    WHERE id = v_series.id
    RETURNING * INTO v_series;

    RETURN jsonb_build_object('success', true, 'series', to_jsonb(v_series));

  ELSIF v_op = 'delete' THEN
    v_series_id := (p_input->>'series_id')::uuid;
    DELETE FROM public.post_series WHERE id = v_series_id AND owner_user_id = v_uid;
    RETURN jsonb_build_object('success', true);

  ELSIF v_op = 'add_post' THEN
    v_series_id := (p_input->>'series_id')::uuid;
    v_post_id := (p_input->>'post_id')::bigint;

    SELECT * INTO v_series FROM public.post_series WHERE id = v_series_id AND owner_user_id = v_uid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'series_not_found' USING ERRCODE = 'P0002';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.posts p WHERE p.id = v_post_id AND p.user_id = v_uid AND p.is_active = true) THEN
      RAISE EXCEPTION 'post_not_owned_or_missing' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.post_series_items WHERE post_id = v_post_id;

    SELECT COALESCE(MAX(position), 0) INTO v_max_pos FROM public.post_series_items WHERE series_id = v_series_id;
    v_pos := GREATEST(1, COALESCE((p_input->>'position')::integer, v_max_pos + 1));

    INSERT INTO public.post_series_items (series_id, post_id, position)
    VALUES (v_series_id, v_post_id, v_pos);

    -- Normalize positions cleanly 1..N
    WITH ordered AS (
      SELECT id, row_number() OVER (ORDER BY position ASC, added_at DESC, id ASC)::integer AS rn
      FROM public.post_series_items
      WHERE series_id = v_series_id
    )
    UPDATE public.post_series_items psi
    SET position = o.rn
    FROM ordered o
    WHERE psi.id = o.id;

    UPDATE public.post_series SET updated_at = now() WHERE id = v_series_id;
    RETURN public.get_post_series_context(v_post_id);

  ELSIF v_op = 'remove_post' THEN
    v_post_id := (p_input->>'post_id')::bigint;
    SELECT psi.series_id INTO v_series_id
    FROM public.post_series_items psi
    JOIN public.post_series s ON s.id = psi.series_id
    WHERE psi.post_id = v_post_id AND s.owner_user_id = v_uid;

    IF v_series_id IS NULL THEN
      RETURN jsonb_build_object('success', true);
    END IF;

    DELETE FROM public.post_series_items WHERE post_id = v_post_id AND series_id = v_series_id;

    WITH ordered AS (
      SELECT id, row_number() OVER (ORDER BY position ASC, added_at ASC, id ASC)::integer AS rn
      FROM public.post_series_items
      WHERE series_id = v_series_id
    )
    UPDATE public.post_series_items psi
    SET position = o.rn
    FROM ordered o
    WHERE psi.id = o.id;

    UPDATE public.post_series SET updated_at = now() WHERE id = v_series_id;
    RETURN jsonb_build_object('success', true);

  ELSIF v_op = 'reorder' THEN
    v_series_id := (p_input->>'series_id')::uuid;
    SELECT * INTO v_series FROM public.post_series WHERE id = v_series_id AND owner_user_id = v_uid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'series_not_found' USING ERRCODE = 'P0002';
    END IF;

    SELECT COALESCE(array_agg((x)::bigint), ARRAY[]::bigint[])
    INTO v_post_ids
    FROM jsonb_array_elements_text(COALESCE(p_input->'post_ids', '[]'::jsonb)) AS x;

    UPDATE public.post_series_items psi
    SET position = array_position(v_post_ids, psi.post_id)
    WHERE psi.series_id = v_series_id
      AND psi.post_id = ANY(v_post_ids);

    WITH ordered AS (
      SELECT id, row_number() OVER (ORDER BY position ASC, added_at ASC, id ASC)::integer AS rn
      FROM public.post_series_items
      WHERE series_id = v_series_id
    )
    UPDATE public.post_series_items psi
    SET position = o.rn
    FROM ordered o
    WHERE psi.id = o.id;

    UPDATE public.post_series SET updated_at = now() WHERE id = v_series_id;
    RETURN public.get_series_detail(v_series_id);
  ELSE
    RAISE EXCEPTION 'unsupported_series_op' USING ERRCODE = '22023';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.manage_post_series(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_post_series(text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION famo_private.p4_post_card(p_id bigint, p_viewer uuid, p_score numeric DEFAULT NULL::numeric)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'id', p.id,
    'user_id', p.user_id,
    'business_page_id', p.business_page_id,
    'type', p.type,
    'content_kind', p.content_kind,
    'expires_at', p.expires_at,
    'caption', p.caption,
    'media_url', p.media_url,
    'thumbnail_url', p.thumbnail_url,
    'duration_seconds', p.duration_seconds,
    'visibility', p.visibility,
    'created_at', p.created_at,
    'updated_at', p.updated_at,
    'language', p.language,
    'country_code', p.country_code,
    'hashtags', COALESCE(p.hashtags, '{}'::text[]),
    'filter_preset', p.filter_preset,
    'text_overlays', p.text_overlays,
    'trim_start_sec', p.trim_start_sec,
    'trim_end_sec', p.trim_end_sec,
    'audio_track_id', p.audio_track_id,
    'audio_volume', COALESCE(p.audio_volume, 1),
    'original_audio', p.original_audio,
    'moderation_status', p.moderation_status,
    'is_pinned', COALESCE(p.is_pinned, false),
    'is_promoted', p.is_promoted,
    'repost_of', p.repost_of,
    'view_count', COALESCE(p.view_count, 0),
    'like_count', (SELECT count(*) FROM public.post_likes x WHERE x.post_id = p.id),
    'comment_count', (SELECT count(*) FROM public.post_comments x WHERE x.post_id = p.id AND x.is_active),
    'gift_count', (SELECT count(*) FROM public.post_gifts x WHERE x.post_id = p.id),
    'gift_gems', (SELECT COALESCE(sum(x.gems_awarded), 0) FROM public.post_gifts x WHERE x.post_id = p.id),
    'share_count', (SELECT count(*) FROM public.post_shares x WHERE x.post_id = p.id),
    'save_count', (SELECT count(*) FROM public.post_saves x WHERE x.post_id = p.id),
    'repost_count', (SELECT count(*) FROM public.posts rx WHERE rx.repost_of = p.id AND rx.is_active = true),
    'liked', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_likes x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'saved', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.post_saves x WHERE x.post_id = p.id AND x.user_id = p_viewer)),
    'following', (p_viewer IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_follows f WHERE f.follower_id = p_viewer AND f.following_id = p.user_id)),
    'is_mine', (p_viewer IS NOT NULL AND p.user_id = p_viewer),
    'score', p_score,
    'author', famo_private.p4_author_json(p.user_id),
    'series', (
      SELECT jsonb_build_object(
        'id', s.id,
        'title', s.title,
        'position', psi.position,
        'total_items', (
          SELECT count(*)::integer
          FROM public.post_series_items psi2
          JOIN public.posts p2 ON p2.id = psi2.post_id
          WHERE psi2.series_id = s.id AND p2.is_active = true
        )
      )
      FROM public.post_series_items psi
      JOIN public.post_series s ON s.id = psi.series_id
      WHERE psi.post_id = p.id
        AND (s.is_public = true OR s.owner_user_id = p_viewer)
      LIMIT 1
    ),
    'business_page', CASE
      WHEN bp.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', bp.id,
        'slug', bp.slug,
        'name', bp.name,
        'category', bp.category,
        'logo_url', bp.logo_url,
        'is_verified', (COALESCE(bp.is_verified, false) AND (bp.verified_until IS NULL OR bp.verified_until > now())),
        'verified_until', bp.verified_until,
        'cta_type', bp.cta_type,
        'cta_label', bp.cta_label,
        'cta_value', bp.cta_value,
        'owner_user_id', bp.owner_user_id
      )
    END,
    'promotion', (
      SELECT jsonb_build_object(
        'campaign_id', c.id,
        'disclosure_label', c.disclosure_label,
        'cta_type', c.cta_type,
        'cta_label', c.cta_label,
        'cta_target', c.cta_target
      )
      FROM public.ad_campaigns c
      WHERE c.format = 'promoted_post'
        AND c.target_post_id = p.id
        AND c.status = 'active'
        AND (c.ends_at IS NULL OR c.ends_at > now())
      ORDER BY c.created_at DESC
      LIMIT 1
    ),
    'audio', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END,
    'audio_track', CASE
      WHEN t.id IS NULL THEN NULL
      ELSE jsonb_build_object(
        'id', t.id, 'title', t.title, 'title_ar', t.title_ar, 'artist_name', t.artist_name,
        'original_source', COALESCE(NULLIF(pg_catalog.btrim(t.original_source), ''), t.artist_name),
        'source_url', t.source_url, 'visibility', t.visibility, 'license_type', t.license_type,
        'attribution_text', t.attribution_text,
        'audio_url', CASE WHEN t.is_muted_dmca OR NOT t.is_active THEN NULL ELSE t.audio_url END,
        'cover_url', t.cover_url, 'duration_sec', t.duration_sec, 'save_count', t.save_count,
        'is_muted_dmca', t.is_muted_dmca, 'allowed_for_commercial', t.allowed_for_commercial,
        'uploaded_by', t.uploaded_by,
        'publisher_name', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.name), ''), 'Famo Creator') END,
        'publisher_username', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE COALESCE(NULLIF(pg_catalog.btrim(tp.settings->>'username'), ''), tp.profile_id::text) END,
        'publisher_avatar', CASE WHEN t.uploaded_by IS NULL THEN NULL ELSE tp.avatar_url END
      )
    END
  )
  FROM public.posts p
  LEFT JOIN public.business_pages bp ON bp.id = p.business_page_id
  LEFT JOIN public.platform_audio_tracks t ON t.id = p.audio_track_id
  LEFT JOIN public.profiles tp ON tp.id = t.uploaded_by
  WHERE p.id = p_id;
$function$;

-- ---------------------------------------------------------------------------
-- 5. FAMO-000010: Active Online Social Circle RPC (Friends + Following + Live)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_active_social_circle(p_limit integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'famo_private', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
  v_lim integer := least(greatest(COALESCE(p_limit, 30), 1), 60);
  v_people jsonb := '[]'::jsonb;
  v_online_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', true, 'online_count', 0, 'people', '[]'::jsonb);
  END IF;

  WITH friend_ids AS (
    SELECT CASE WHEN f.requester_id = v_uid THEN f.addressee_id ELSE f.requester_id END AS target_id
    FROM public.user_friends f
    WHERE f.status = 'accepted'
      AND (f.requester_id = v_uid OR f.addressee_id = v_uid)
  ),
  follow_ids AS (
    SELECT uf.following_id AS target_id
    FROM public.user_follows uf
    WHERE uf.follower_id = v_uid
  ),
  circle_ids AS (
    SELECT
      target_id,
      EXISTS(SELECT 1 FROM friend_ids fr WHERE fr.target_id = u.target_id) AS is_friend,
      EXISTS(SELECT 1 FROM follow_ids fl WHERE fl.target_id = u.target_id) AS is_following
    FROM (
      SELECT target_id FROM friend_ids
      UNION
      SELECT target_id FROM follow_ids
    ) u
    WHERE u.target_id IS NOT NULL AND u.target_id <> v_uid
  ),
  enriched AS (
    SELECT
      pr.id AS user_id,
      pr.profile_id,
      COALESCE(NULLIF(btrim(pr.name), ''), 'User #' || COALESCE(pr.profile_id::text, '0')) AS name,
      pr.avatar_url,
      (COALESCE(pr.verified, false) AND (pr.verified_until IS NULL OR pr.verified_until > now())) AS verified,
      (COALESCE(pr.is_vip, false) AND (pr.vip_until IS NULL OR pr.vip_until > now())) AS is_vip,
      COALESCE(NULLIF(w.level, 0), 1) AS level,
      GREATEST(pr.last_seen_at, pr.last_seen) AS last_active_at,
      ci.is_friend,
      ci.is_following,
      (
        SELECT b.id
        FROM famo_private.broadcasts b
        WHERE b.host_id = pr.id
          AND b.qa_test = false
          AND b.ended_at IS NULL
          AND b.state IN ('live', 'reconnecting')
        ORDER BY b.started_at DESC NULLS LAST
        LIMIT 1
      ) AS live_broadcast_id,
      (
        SELECT lr.id
        FROM public.live_room_participants lrp
        JOIN public.live_rooms lr ON lr.id = lrp.room_id
        WHERE lrp.user_id = pr.id
          AND lrp.left_at IS NULL
          AND COALESCE(lrp.is_banned, false) = false
          AND lrp.last_seen_at > now() - interval '3 minutes'
          AND lr.status = 'active'
          AND lr.is_active = true
          AND lr.visibility = 'public'
        ORDER BY lrp.last_seen_at DESC
        LIMIT 1
      ) AS active_room_id
    FROM circle_ids ci
    JOIN public.profiles pr ON pr.id = ci.target_id
    LEFT JOIN public.wallets w ON w.user_id = pr.id
    WHERE COALESCE(pr.is_blocked, false) = false
      AND NOT EXISTS (
        SELECT 1 FROM public.blocks b
        WHERE (b.blocker = v_uid AND b.blocked = pr.id)
           OR (b.blocker = pr.id AND b.blocked = v_uid)
      )
  ),
  scored AS (
    SELECT
      e.*,
      (
        e.live_broadcast_id IS NOT NULL
        OR e.active_room_id IS NOT NULL
        OR (e.last_active_at IS NOT NULL AND e.last_active_at > now() - interval '3 minutes')
      ) AS is_online
    FROM enriched e
    ORDER BY
      (
        e.live_broadcast_id IS NOT NULL
        OR e.active_room_id IS NOT NULL
        OR (e.last_active_at IS NOT NULL AND e.last_active_at > now() - interval '3 minutes')
      ) DESC,
      (e.live_broadcast_id IS NOT NULL) DESC,
      (e.active_room_id IS NOT NULL) DESC,
      e.is_friend DESC,
      e.last_active_at DESC NULLS LAST
    LIMIT v_lim
  )
  SELECT
    COALESCE(count(*) FILTER (WHERE is_online), 0)::integer,
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'user_id', user_id,
        'profile_id', profile_id,
        'name', name,
        'avatar_url', avatar_url,
        'verified', verified,
        'is_vip', is_vip,
        'level', level,
        'last_active_at', last_active_at,
        'is_friend', is_friend,
        'is_following', is_following,
        'is_online', is_online,
        'live_broadcast_id', live_broadcast_id,
        'active_room_id', active_room_id
      )
    ), '[]'::jsonb)
  INTO v_online_count, v_people
  FROM scored;

  RETURN jsonb_build_object(
    'success', true,
    'online_count', v_online_count,
    'people', v_people
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_active_social_circle(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_active_social_circle(integer) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. FAMO-000005 + FAMO-000015 (6d): Deduplicate share_events per (post_id, user_id)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION famo_competitions.creator_activity_ranking(p_id uuid)
RETURNS TABLE(
  creator_id uuid,
  score bigint,
  rank bigint,
  is_qualified boolean,
  videos_count integer,
  unique_engagers integer,
  completed_views integer,
  unique_views integer,
  likes_count integer,
  comments_count integer,
  saves_count integer,
  shares_count integer,
  gift_coins bigint,
  gift_points bigint,
  min_videos_count integer,
  min_unique_engagers integer,
  top_video_id bigint,
  top_video_thumb text,
  top_video_caption text,
  top_video_views integer,
  top_supporter_id uuid,
  top_supporter_coins bigint,
  last_activity_at timestamptz,
  rule_id uuid
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
#variable_conflict use_column
DECLARE
  v_cycle famo_competitions.cycles;
  v_series famo_competitions.series;
  v_rules jsonb := '{}'::jsonb;
  v_min_videos integer := 1;
  v_min_engagers integer := 5;
  v_comp_view_pts integer := 4;
  v_view_pts integer := 1;
  v_like_pts integer := 3;
  v_comment_pts integer := 8;
  v_save_pts integer := 12;
  v_share_pts integer := 15;
  v_gift_weight integer := 20;
  v_gift_cap integer := 500;
  v_eval_at timestamptz;
BEGIN
  PERFORM famo_competitions.require_staff_policy();

  SELECT * INTO STRICT v_cycle FROM famo_competitions.cycles WHERE id = p_id;
  SELECT * INTO STRICT v_series FROM famo_competitions.series WHERE id = v_cycle.series_id;

  IF v_series.competition_type NOT IN ('video_creator_daily', 'video_creator_weekly', 'video_creator_monthly', 'video_creator_yearly') THEN
    RETURN;
  END IF;

  SELECT COALESCE(d.configuration->'creator_rules', '{}'::jsonb)
  INTO v_rules
  FROM famo_competitions.weekly_defaults d
  WHERE d.series_id = v_series.id;

  v_min_videos := GREATEST(1, COALESCE((v_rules->>'min_videos_count')::integer,
    CASE v_series.competition_type
      WHEN 'video_creator_daily' THEN 1
      WHEN 'video_creator_weekly' THEN 2
      WHEN 'video_creator_monthly' THEN 4
      ELSE 12
    END));
  v_min_engagers := GREATEST(1, COALESCE((v_rules->>'min_unique_engagers')::integer,
    CASE v_series.competition_type
      WHEN 'video_creator_daily' THEN 5
      WHEN 'video_creator_weekly' THEN 15
      WHEN 'video_creator_monthly' THEN 40
      ELSE 120
    END));
  v_comp_view_pts := GREATEST(0, COALESCE((v_rules->>'completed_view_points')::integer, 4));
  v_view_pts := GREATEST(0, COALESCE((v_rules->>'view_points')::integer, 1));
  v_like_pts := GREATEST(0, COALESCE((v_rules->>'like_points')::integer, 3));
  v_comment_pts := GREATEST(0, COALESCE((v_rules->>'comment_points')::integer, 8));
  v_save_pts := GREATEST(0, COALESCE((v_rules->>'save_points')::integer, 12));
  v_share_pts := GREATEST(0, COALESCE((v_rules->>'share_points')::integer, 15));
  v_gift_weight := LEAST(200, GREATEST(0, COALESCE((v_rules->>'gift_coin_weight_pct')::integer, 20)));
  v_gift_cap := GREATEST(0, COALESCE((v_rules->>'gift_points_cap_per_cycle')::integer,
    CASE v_series.competition_type
      WHEN 'video_creator_daily' THEN 500
      WHEN 'video_creator_weekly' THEN 2000
      WHEN 'video_creator_monthly' THEN 6000
      ELSE 20000
    END));

  v_eval_at := LEAST(clock_timestamp(), v_cycle.ends_at);

  RETURN QUERY
  WITH eligible_videos AS MATERIALIZED (
    SELECT
      p.id AS post_id,
      p.user_id AS creator_id,
      p.thumbnail_url,
      p.caption,
      COALESCE(p.view_count, 0) AS total_views,
      p.created_at
    FROM public.posts p
    WHERE p.type = 'video'
      AND p.is_public = true
      AND p.is_active = true
      AND COALESCE(p.content_kind, 'moment') <> 'story'
      AND p.repost_of IS NULL
      AND COALESCE(p.moderation_status, 'approved') NOT IN ('removed', 'rejected', 'hidden')
      AND p.hidden_reason IS NULL
      AND p.created_at < v_eval_at
      AND (p.expires_at IS NULL OR p.expires_at > v_cycle.starts_at)
      AND staff_fairness_lab.non_level_competitive_eligible(p.user_id, v_eval_at)
  ),
  published_in_window AS (
    SELECT
      ev.creator_id,
      count(*)::integer AS videos_count,
      max(ev.created_at) AS last_pub_at
    FROM eligible_videos ev
    WHERE ev.created_at >= v_cycle.starts_at
      AND ev.created_at < v_eval_at
    GROUP BY ev.creator_id
  ),
  view_events AS (
    SELECT DISTINCT ON (pv.post_id, pv.user_id)
      pv.post_id,
      ev.creator_id,
      pv.user_id AS engager_id,
      (pv.completed = true OR COALESCE(pv.completion_ratio, 0) >= 0.60) AS is_completed,
      COALESCE(pv.last_viewed_at, pv.created_at) AS evt_at
    FROM public.post_views pv
    JOIN eligible_videos ev ON ev.post_id = pv.post_id
    WHERE pv.user_id IS NOT NULL
      AND pv.user_id <> ev.creator_id
      AND COALESCE(pv.last_viewed_at, pv.created_at) >= v_cycle.starts_at
      AND COALESCE(pv.last_viewed_at, pv.created_at) < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(pv.user_id, COALESCE(pv.last_viewed_at, pv.created_at))
    ORDER BY pv.post_id, pv.user_id, (pv.completed = true OR COALESCE(pv.completion_ratio, 0) >= 0.60) DESC, COALESCE(pv.last_viewed_at, pv.created_at) DESC
  ),
  like_events AS (
    SELECT DISTINCT
      pl.post_id,
      ev.creator_id,
      pl.user_id AS engager_id,
      pl.created_at AS evt_at
    FROM public.post_likes pl
    JOIN eligible_videos ev ON ev.post_id = pl.post_id
    WHERE pl.user_id <> ev.creator_id
      AND pl.created_at >= v_cycle.starts_at
      AND pl.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(pl.user_id, pl.created_at)
  ),
  comment_events AS (
    SELECT DISTINCT ON (pc.post_id, pc.user_id)
      pc.post_id,
      ev.creator_id,
      pc.user_id AS engager_id,
      pc.created_at AS evt_at
    FROM public.post_comments pc
    JOIN eligible_videos ev ON ev.post_id = pc.post_id
    WHERE COALESCE(pc.is_active, true) = true
      AND pc.user_id <> ev.creator_id
      AND pc.created_at >= v_cycle.starts_at
      AND pc.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(pc.user_id, pc.created_at)
    ORDER BY pc.post_id, pc.user_id, pc.created_at DESC
  ),
  save_events AS (
    SELECT DISTINCT
      ps.post_id,
      ev.creator_id,
      ps.user_id AS engager_id,
      ps.created_at AS evt_at
    FROM public.post_saves ps
    JOIN eligible_videos ev ON ev.post_id = ps.post_id
    WHERE ps.user_id <> ev.creator_id
      AND ps.created_at >= v_cycle.starts_at
      AND ps.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(ps.user_id, ps.created_at)
  ),
  share_events AS (
    -- Strict 1 share score per unique (post_id, engager_id) matching views/comments deduplication
    SELECT DISTINCT ON (sh.post_id, sh.user_id)
      sh.post_id,
      ev.creator_id,
      sh.user_id AS engager_id,
      sh.created_at AS evt_at
    FROM public.post_shares sh
    JOIN eligible_videos ev ON ev.post_id = sh.post_id
    WHERE sh.user_id <> ev.creator_id
      AND sh.created_at >= v_cycle.starts_at
      AND sh.created_at < v_eval_at
      AND staff_fairness_lab.non_level_competitive_eligible(sh.user_id, sh.created_at)
    ORDER BY sh.post_id, sh.user_id, sh.created_at ASC
  ),
  gift_events AS (
    SELECT
      pg.post_id,
      ev.creator_id,
      pg.sender_id,
      COALESCE(pg.coins_spent, 0)::bigint AS coins_spent,
      pg.created_at AS evt_at
    FROM public.post_gifts pg
    JOIN eligible_videos ev ON ev.post_id = pg.post_id
    WHERE pg.sender_id <> ev.creator_id
      AND COALESCE(pg.coins_spent, 0) > 0
      AND pg.created_at >= v_cycle.starts_at
      AND pg.created_at < v_eval_at
      AND staff_fairness_lab.gift_competitive_eligible(pg.sender_id, ev.creator_id, pg.created_at)
  ),
  video_scores AS (
    SELECT
      ev.post_id,
      ev.creator_id,
      (
        COALESCE((SELECT count(*) FROM view_events ve WHERE ve.post_id = ev.post_id AND ve.is_completed), 0) * v_comp_view_pts
        + COALESCE((SELECT count(*) FROM view_events ve WHERE ve.post_id = ev.post_id AND NOT ve.is_completed), 0) * v_view_pts
        + COALESCE((SELECT count(*) FROM like_events le WHERE le.post_id = ev.post_id), 0) * v_like_pts
        + COALESCE((SELECT count(*) FROM comment_events ce WHERE ce.post_id = ev.post_id), 0) * v_comment_pts
        + COALESCE((SELECT count(*) FROM save_events se WHERE se.post_id = ev.post_id), 0) * v_save_pts
        + COALESCE((SELECT count(*) FROM share_events she WHERE she.post_id = ev.post_id), 0) * v_share_pts
        + floor(COALESCE((SELECT sum(ge.coins_spent) FROM gift_events ge WHERE ge.post_id = ev.post_id), 0)::numeric * v_gift_weight / 100.0)::bigint
      )::bigint AS vid_score,
      ev.thumbnail_url,
      ev.caption,
      ev.total_views,
      ev.created_at
    FROM eligible_videos ev
  ),
  top_video_per_creator AS (
    SELECT DISTINCT ON (vs.creator_id)
      vs.creator_id,
      vs.post_id AS top_video_id,
      vs.thumbnail_url AS top_video_thumb,
      left(COALESCE(vs.caption, ''), 120) AS top_video_caption,
      vs.total_views AS top_video_views
    FROM video_scores vs
    WHERE vs.vid_score > 0 OR vs.created_at >= v_cycle.starts_at
    ORDER BY vs.creator_id, vs.vid_score DESC, vs.total_views DESC, vs.created_at DESC, vs.post_id DESC
  ),
  view_creator AS (
    SELECT
      ve.creator_id,
      count(*) FILTER (WHERE ve.is_completed)::integer AS completed_views,
      count(*) FILTER (WHERE NOT ve.is_completed)::integer AS basic_views,
      count(*)::integer AS unique_views,
      max(ve.evt_at) AS last_view_at
    FROM view_events ve
    GROUP BY ve.creator_id
  ),
  like_creator AS (
    SELECT creator_id, count(*)::integer AS likes_count, max(evt_at) AS last_like_at
    FROM like_events GROUP BY creator_id
  ),
  comment_creator AS (
    SELECT creator_id, count(*)::integer AS comments_count, max(evt_at) AS last_comment_at
    FROM comment_events GROUP BY creator_id
  ),
  save_creator AS (
    SELECT creator_id, count(*)::integer AS saves_count, max(evt_at) AS last_save_at
    FROM save_events GROUP BY creator_id
  ),
  share_creator AS (
    SELECT creator_id, count(*)::integer AS shares_count, max(evt_at) AS last_share_at
    FROM share_events GROUP BY creator_id
  ),
  gift_creator AS (
    SELECT creator_id, sum(coins_spent)::bigint AS gift_coins, max(evt_at) AS last_gift_at
    FROM gift_events GROUP BY creator_id
  ),
  supporter_totals AS (
    SELECT creator_id, sender_id, sum(coins_spent)::bigint AS total_coins, max(evt_at) AS last_at
    FROM gift_events GROUP BY creator_id, sender_id
  ),
  top_supporter AS (
    SELECT DISTINCT ON (st.creator_id)
      st.creator_id,
      st.sender_id AS top_supporter_id,
      st.total_coins AS top_supporter_coins
    FROM supporter_totals st
    ORDER BY st.creator_id, st.total_coins DESC, st.last_at ASC, st.sender_id ASC
  ),
  engagers_creator AS (
    SELECT u.creator_id, count(DISTINCT u.engager_id)::integer AS unique_engagers
    FROM (
      SELECT creator_id, engager_id FROM view_events
      UNION ALL SELECT creator_id, engager_id FROM like_events
      UNION ALL SELECT creator_id, engager_id FROM comment_events
      UNION ALL SELECT creator_id, engager_id FROM save_events
      UNION ALL SELECT creator_id, engager_id FROM share_events
      UNION ALL SELECT creator_id, sender_id AS engager_id FROM gift_events
    ) u
    GROUP BY u.creator_id
  ),
  all_creators AS (
    SELECT DISTINCT creator_id FROM (
      SELECT creator_id FROM published_in_window
      UNION ALL SELECT creator_id FROM view_creator
      UNION ALL SELECT creator_id FROM like_creator
      UNION ALL SELECT creator_id FROM comment_creator
      UNION ALL SELECT creator_id FROM save_creator
      UNION ALL SELECT creator_id FROM share_creator
      UNION ALL SELECT creator_id FROM gift_creator
    ) s
  ),
  combined AS (
    SELECT
      ac.creator_id,
      COALESCE(pw.videos_count, 0) AS videos_count,
      COALESCE(ec.unique_engagers, 0) AS unique_engagers,
      COALESCE(vc.completed_views, 0) AS completed_views,
      COALESCE(vc.unique_views, 0) AS unique_views,
      COALESCE(vc.basic_views, 0) AS basic_views,
      COALESCE(lc.likes_count, 0) AS likes_count,
      COALESCE(cc.comments_count, 0) AS comments_count,
      COALESCE(svc.saves_count, 0) AS saves_count,
      COALESCE(shc.shares_count, 0) AS shares_count,
      COALESCE(gc.gift_coins, 0)::bigint AS gift_coins,
      LEAST(v_gift_cap::bigint, floor(COALESCE(gc.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint) AS gift_points,
      tvc.top_video_id,
      tvc.top_video_thumb,
      tvc.top_video_caption,
      COALESCE(tvc.top_video_views, 0) AS top_video_views,
      ts.top_supporter_id,
      COALESCE(ts.top_supporter_coins, 0)::bigint AS top_supporter_coins,
      GREATEST(
        COALESCE(pw.last_pub_at, v_cycle.starts_at),
        COALESCE(vc.last_view_at, v_cycle.starts_at),
        COALESCE(lc.last_like_at, v_cycle.starts_at),
        COALESCE(cc.last_comment_at, v_cycle.starts_at),
        COALESCE(svc.last_save_at, v_cycle.starts_at),
        COALESCE(shc.last_share_at, v_cycle.starts_at),
        COALESCE(gc.last_gift_at, v_cycle.starts_at)
      ) AS last_activity_at,
      (COALESCE(pw.videos_count, 0) >= v_min_videos AND COALESCE(ec.unique_engagers, 0) >= v_min_engagers) AS is_qualified,
      (
        COALESCE(vc.completed_views, 0)::bigint * v_comp_view_pts
        + COALESCE(vc.basic_views, 0)::bigint * v_view_pts
        + COALESCE(lc.likes_count, 0)::bigint * v_like_pts
        + COALESCE(cc.comments_count, 0)::bigint * v_comment_pts
        + COALESCE(svc.saves_count, 0)::bigint * v_save_pts
        + COALESCE(shc.shares_count, 0)::bigint * v_share_pts
        + LEAST(v_gift_cap::bigint, floor(COALESCE(gc.gift_coins, 0)::numeric * v_gift_weight / 100.0)::bigint)
        + LEAST(COALESCE(pw.videos_count, 0), 25)::bigint * 2
      ) AS total_score
    FROM all_creators ac
    LEFT JOIN published_in_window pw ON pw.creator_id = ac.creator_id
    LEFT JOIN engagers_creator ec ON ec.creator_id = ac.creator_id
    LEFT JOIN view_creator vc ON vc.creator_id = ac.creator_id
    LEFT JOIN like_creator lc ON lc.creator_id = ac.creator_id
    LEFT JOIN comment_creator cc ON cc.creator_id = ac.creator_id
    LEFT JOIN save_creator svc ON svc.creator_id = ac.creator_id
    LEFT JOIN share_creator shc ON shc.creator_id = ac.creator_id
    LEFT JOIN gift_creator gc ON gc.creator_id = ac.creator_id
    LEFT JOIN top_video_per_creator tvc ON tvc.creator_id = ac.creator_id
    LEFT JOIN top_supporter ts ON ts.creator_id = ac.creator_id
  ),
  ranked AS (
    SELECT
      c.*,
      row_number() OVER (
        ORDER BY c.is_qualified DESC, c.total_score DESC, c.completed_views DESC, c.last_activity_at ASC, c.creator_id ASC
      )::bigint AS rnk
    FROM combined c
    WHERE c.total_score > 0
  )
  SELECT
    rk.creator_id,
    rk.total_score AS score,
    rk.rnk AS rank,
    rk.is_qualified,
    rk.videos_count,
    rk.unique_engagers,
    rk.completed_views,
    rk.unique_views,
    rk.likes_count,
    rk.comments_count,
    rk.saves_count,
    rk.shares_count,
    rk.gift_coins,
    rk.gift_points,
    v_min_videos AS min_videos_count,
    v_min_engagers AS min_unique_engagers,
    rk.top_video_id,
    rk.top_video_thumb,
    rk.top_video_caption,
    rk.top_video_views,
    rk.top_supporter_id,
    rk.top_supporter_coins,
    rk.last_activity_at,
    CASE
      WHEN rk.is_qualified THEN (
        SELECT t.id
        FROM famo_competitions.reward_tiers t
        WHERE t.competition_id = p_id
          AND t.mode = 'creator'
          AND rk.rnk BETWEEN t.rank_from AND t.rank_to
        LIMIT 1
      )
      ELSE NULL
    END AS rule_id
  FROM ranked rk
  ORDER BY rk.rnk;
END;
$function$;
