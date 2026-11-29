-- Priority 1 (Urgent): Eliminate Supabase Security Advisor `auth_users_exposed` on public.v_users_admin
-- Move view into non-exposed private schema `famo_private` and expose gated SECURITY DEFINER RPCs for AdminUsers.jsx

CREATE OR REPLACE VIEW famo_private.v_users_admin
WITH (security_barrier = true) AS
SELECT
  p.id AS user_uuid,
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
  (
    SELECT count(*) AS count
      FROM public.photos ph
     WHERE ph.user_id = p.id
  ) AS photos_count,
  COALESCE(
    (
      SELECT json_agg(
        json_build_object(
          'id', ph.id,
          'url', ph.url,
          'is_primary', ph.is_primary,
          'is_public', ph.is_public,
          'caption', ph.caption,
          'created_at', ph.created_at
        )
      ) AS json_agg
      FROM (
        SELECT photos.id,
               photos.user_id,
               photos.profile_id,
               photos.url,
               photos.caption,
               photos.is_primary,
               photos.is_public,
               photos.created_at
          FROM public.photos
         WHERE photos.user_id = p.id
         ORDER BY photos.is_primary DESC, photos.created_at
      ) ph
    ),
    '[]'::json
  ) AS photos
FROM public.profiles p
LEFT JOIN auth.users au ON au.id = p.id
LEFT JOIN public.countries cf ON cf.code = p.from_code
LEFT JOIN public.countries cl ON cl.code = p.living_in_code
WHERE (SELECT famo_private.require_user_management_access());

REVOKE ALL ON famo_private.v_users_admin FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_users_email_counts_secure()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_all bigint := 0;
  v_with_email bigint := 0;
  v_without_email bigint := 0;
BEGIN
  PERFORM famo_private.require_user_management_access();

  SELECT
    count(*),
    count(*) FILTER (WHERE NULLIF(btrim(COALESCE(au.email, '')), '') IS NOT NULL),
    count(*) FILTER (WHERE NULLIF(btrim(COALESCE(au.email, '')), '') IS NULL)
    INTO v_all, v_with_email, v_without_email
    FROM public.profiles p
    LEFT JOIN auth.users au ON au.id = p.id;

  RETURN jsonb_build_object(
    'all', v_all,
    'with_email', v_with_email,
    'without_email', v_without_email
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_users_email_counts_secure() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_users_email_counts_secure() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_users_secure(
  p_tab text DEFAULT 'all',
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_tab text := lower(COALESCE(NULLIF(btrim(p_tab), ''), 'all'));
  v_search text := NULLIF(btrim(COALESCE(p_search, '')), '');
  v_search_like text;
  v_search_profile_id bigint := NULL;
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
  v_total bigint := 0;
  v_rows jsonb := '[]'::jsonb;
BEGIN
  PERFORM famo_private.require_user_management_access();

  IF v_search IS NOT NULL THEN
    v_search_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    IF v_search ~ '^\d{1,12}$' THEN
      v_search_profile_id := v_search::bigint;
    END IF;
  END IF;

  SELECT count(*)
    INTO v_total
    FROM famo_private.v_users_admin u
   WHERE (
     v_tab = 'all'
     OR (v_tab = 'with_email' AND NULLIF(btrim(COALESCE(u.email, '')), '') IS NOT NULL)
     OR (v_tab = 'without_email' AND NULLIF(btrim(COALESCE(u.email, '')), '') IS NULL)
   )
     AND (
       v_search IS NULL
       OR COALESCE(u.name, '') ILIKE v_search_like ESCAPE '\'
       OR COALESCE(u.email, '') ILIKE v_search_like ESCAPE '\'
       OR (v_search_profile_id IS NOT NULL AND u.profile_id = v_search_profile_id)
     );

  SELECT COALESCE(jsonb_agg(row_json ORDER BY profile_created_at DESC NULLS LAST), '[]'::jsonb)
    INTO v_rows
    FROM (
      SELECT
        u.profile_created_at,
        jsonb_build_object(
          'user_uuid', u.user_uuid,
          'email', u.email,
          'profile_id', u.profile_id,
          'name', u.name,
          'gender', u.gender,
          'age', u.age,
          'bio', u.bio,
          'occupation', u.occupation,
          'avatar_url', u.avatar_url,
          'marital_status', u.marital_status,
          'lookingfor', u.lookingfor,
          'interests', u.interests,
          'staff_role', u.staff_role,
          'from_code', u.from_code,
          'living_in_code', u.living_in_code,
          'is_vip', u.is_vip,
          'vip_number', u.vip_number,
          'plan', u.plan,
          'verified', u.verified,
          'isadmin', u.isadmin,
          'from_country', u.from_country,
          'living_in_country', u.living_in_country,
          'profile_created_at', u.profile_created_at,
          'photos_count', u.photos_count,
          'photos', u.photos
        ) AS row_json
      FROM famo_private.v_users_admin u
      WHERE (
        v_tab = 'all'
        OR (v_tab = 'with_email' AND NULLIF(btrim(COALESCE(u.email, '')), '') IS NOT NULL)
        OR (v_tab = 'without_email' AND NULLIF(btrim(COALESCE(u.email, '')), '') IS NULL)
      )
        AND (
          v_search IS NULL
          OR COALESCE(u.name, '') ILIKE v_search_like ESCAPE '\'
          OR COALESCE(u.email, '') ILIKE v_search_like ESCAPE '\'
          OR (v_search_profile_id IS NOT NULL AND u.profile_id = v_search_profile_id)
        )
      ORDER BY u.profile_created_at DESC NULLS LAST
      LIMIT v_limit
      OFFSET v_offset
    ) q;

  RETURN jsonb_build_object(
    'total_count', v_total,
    'rows', COALESCE(v_rows, '[]'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_users_secure(text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users_secure(text, text, integer, integer) TO authenticated;

REVOKE ALL ON public.v_users_admin FROM PUBLIC, anon, authenticated;
DROP VIEW IF EXISTS public.v_users_admin;

-- Priority 2 (High): Reduce Disk IO burn by short-circuiting idle voice_worker_enqueue ticks before scanning/inserting net._http_response
CREATE OR REPLACE FUNCTION famo_private.voice_worker_enqueue(p_interactive boolean DEFAULT false)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
SET lock_timeout TO '100ms'
AS $function$
DECLARE
  c famo_private.voice_worker_control;
  used integer;
  secret text;
  jwt text;
  request_id bigint;
  day_utc date := (clock_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
  IF NOT pg_try_advisory_xact_lock(1717654067, 1) THEN
    RETURN 'in_flight';
  END IF;

  SELECT * INTO c FROM famo_private.voice_worker_control WHERE singleton;
  IF NOT c.enabled THEN RETURN 'disabled'; END IF;
  IF c.daily_limit = 0 THEN RETURN 'budget_hold'; END IF;
  IF c.last_request_at > clock_timestamp() - (CASE WHEN p_interactive THEN interval '1 second' ELSE interval '4 seconds' END) THEN
    RETURN 'cooldown';
  END IF;

  -- Fast idle short-circuit before scanning net._http_response:
  -- When no voice contexts/operations exist and last_healthy_at is fresh within 25s
  -- (well under voice_safety_status 45s fail-closed window), skip HTTP wakeups and net._http_response reads/writes.
  IF NOT p_interactive
     AND NOT EXISTS (
       SELECT 1
         FROM famo_private.voice_media_contexts
        WHERE current_context OR state IN ('RETIRE_REQUESTED', 'RETIRE_PENDING')
     )
     AND NOT EXISTS (
       SELECT 1
         FROM famo_private.voice_media_operations
        WHERE state IN ('PENDING', 'DISPATCHED')
           OR (kind = 'REMOVE' AND state = 'UNKNOWN' AND attempt < 3)
     )
     AND c.last_healthy_at > clock_timestamp() - interval '25 seconds'
  THEN
    RETURN 'idle';
  END IF;

  IF c.last_request_id IS NOT NULL AND c.last_request_at > clock_timestamp() - interval '25 seconds'
     AND NOT EXISTS (
       SELECT 1 FROM net._http_response
        WHERE created >= c.last_request_at - interval '5 minutes'
          AND id = c.last_request_id
     )
  THEN
    RETURN 'in_flight';
  END IF;

  IF c.last_request_id IS NOT NULL AND c.last_request_at > clock_timestamp() - interval '30 seconds' THEN
    IF EXISTS (
      SELECT 1 FROM net._http_response
       WHERE created >= c.last_request_at - interval '5 minutes'
         AND id = c.last_request_id
         AND (status_code IS NULL OR status_code >= 400 OR timed_out)
    ) THEN
      RETURN 'failure_backoff';
    END IF;
  END IF;

  INSERT INTO famo_private.voice_worker_usage(day, requests) VALUES (day_utc, 0) ON CONFLICT DO NOTHING;
  SELECT requests INTO used FROM famo_private.voice_worker_usage WHERE day = day_utc FOR UPDATE NOWAIT;
  IF used >= c.daily_limit THEN RETURN 'budget_hold'; END IF;

  SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE name = 'voice_media_worker_request_secret';
  SELECT decrypted_secret INTO jwt FROM vault.decrypted_secrets WHERE name = 'voice_media_worker_gateway_jwt';
  IF c.endpoint IS NULL OR secret IS NULL OR jwt IS NULL THEN RETURN 'configuration_hold'; END IF;

  SELECT net.http_post(
    url := c.endpoint,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || jwt,
      'x-voice-media-worker', secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  ) INTO request_id;

  UPDATE famo_private.voice_worker_usage SET requests = requests + 1 WHERE day = day_utc;
  PERFORM 1 FROM famo_private.voice_worker_control WHERE singleton FOR UPDATE NOWAIT;
  UPDATE famo_private.voice_worker_control
     SET last_request_at = clock_timestamp(),
         last_request_id = request_id
   WHERE singleton;

  RETURN 'queued';
EXCEPTION WHEN lock_not_available THEN
  RETURN 'lock_busy';
END;
$function$;
