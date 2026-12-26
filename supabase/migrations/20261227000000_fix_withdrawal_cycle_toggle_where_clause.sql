-- Migration: Fix pg-safeupdate "UPDATE requires a WHERE clause" in admin_toggle_global_withdrawal_cycle
-- Date: 2026-12-27

CREATE OR REPLACE FUNCTION public.admin_toggle_global_withdrawal_cycle(
  p_is_open boolean,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_cycle_month date := date_trunc('month', now())::date;
  v_cfg_id integer;
  v_existing jsonb := '{}'::jsonb;
  v_next jsonb;
  v_clean_note text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_actor IS NULL OR NOT (
    COALESCE(public.is_admin(v_actor), false)
    OR public.has_staff_permission(v_actor, 'can_manage_withdrawals')
    OR public.has_staff_permission(v_actor, 'can_manage_agencies')
  ) THEN
    RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
  END IF;

  SELECT id, COALESCE(config->'withdrawal_cycle', '{}'::jsonb)
  INTO v_cfg_id, v_existing
  FROM public.phase6_platform_config
  ORDER BY id ASC
  LIMIT 1;

  v_next := jsonb_build_object(
    'is_open', COALESCE(p_is_open, false),
    'window_start_day', 1,
    'window_end_day', 7,
    'max_requests_per_cycle', 1,
    'cycle_month', v_cycle_month::text,
    'note', v_clean_note,
    'opened_at', CASE WHEN COALESCE(p_is_open, false) THEN now()::text ELSE v_existing->>'opened_at' END,
    'closed_at', CASE WHEN NOT COALESCE(p_is_open, false) THEN now()::text ELSE NULL END,
    'updated_by', v_actor::text
  );

  IF v_cfg_id IS NOT NULL THEN
    UPDATE public.phase6_platform_config
    SET config = jsonb_set(COALESCE(config, '{}'::jsonb), '{withdrawal_cycle}', v_next, true),
        updated_at = now(),
        updated_by = v_actor
    WHERE id = v_cfg_id;
  ELSE
    INSERT INTO public.phase6_platform_config (id, config, updated_at, updated_by)
    VALUES (1, jsonb_build_object('withdrawal_cycle', v_next), now(), v_actor)
    ON CONFLICT (id) DO UPDATE
    SET config = jsonb_set(COALESCE(public.phase6_platform_config.config, '{}'::jsonb), '{withdrawal_cycle}', v_next, true),
        updated_at = now(),
        updated_by = v_actor;
  END IF;

  RETURN jsonb_build_object('success', true, 'withdrawal_cycle', v_next);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.admin_toggle_global_withdrawal_cycle(boolean, text) TO authenticated;
